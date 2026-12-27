import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { House, MessageSquare, Package, ReceiptText, Store } from "lucide-react";
import { isGuestEmail, type PublicProfile, type PublicUser } from "@twiggy/shared";
import {
  api,
  ApiError,
  followOrder,
  getStoredToken,
  onLoginExpired,
  setStoredToken,
  type AuthResponse,
  type CartData,
  type OrderData,
} from "./api";
import { clearClientCache } from "./lib/cache";
import { CartMutationQueue, type DishCartMeta } from "./lib/cartOptimistic";
import { AuthScreen } from "./components/AuthScreen";
import { BrowsePanel } from "./components/BrowsePanel";
import { CartPanel } from "./components/CartPanel";
import { CartSide } from "./components/CartSide";
import { ChatPanel, startersFor } from "./components/ChatPanel";
import { FloatingCartBar } from "./components/FloatingCartBar";
import { Genie } from "./components/Genie";
import { Header } from "./components/Header";
import { HomePanel, type BrowseStart } from "./components/HomePanel";
import { MenuPanel, type MenuStart } from "./components/MenuPanel";
import { STATUS_TEXT } from "./components/OrderTrack";
import { TwiggyLogo } from "./components/TwiggyLogo";
import { page, primaryButton, quietButton } from "./components/ui";

const ConnectPanel = lazy(() => import("./components/ConnectPanel").then((m) => ({ default: m.ConnectPanel })));
const GroupPanel = lazy(() => import("./components/GroupPanel").then((m) => ({ default: m.GroupPanel })));
const HelpPanel = lazy(() => import("./components/HelpPanel").then((m) => ({ default: m.HelpPanel })));
const OrdersPanel = lazy(() => import("./components/OrdersPanel").then((m) => ({ default: m.OrdersPanel })));
const ProfileDialog = lazy(() => import("./components/ProfileDialog").then((m) => ({ default: m.ProfileDialog })));

function SectionSkeleton({ label, rows = 3 }: { label: string; rows?: number }) {
  return (
    <section role="status" aria-label={label} className="working mx-auto max-w-5xl space-y-4">
      <span className="sr-only">{label}</span>
      <div className="shimmer h-9 w-56 rounded-xl" />
      <div className="shimmer h-4 w-80 max-w-full rounded-lg" />
      <div className="space-y-4 pt-2">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="mnc-shadow-sm rounded-2xl border border-line bg-white p-5">
            <div className="shimmer h-5 w-1/3 rounded-md" />
            <div className="shimmer mt-3 h-4 w-2/3 rounded-md" />
            <div className="shimmer mt-4 h-10 w-full rounded-xl" />
          </div>
        ))}
      </div>
    </section>
  );
}

const VIEWS = [
  ["home", "Home", House],
  ["genie", "Genie", MessageSquare],
  ["browse", "Restaurants", Store],
  ["cart", "Cart", ReceiptText],
  ["orders", "Orders", Package],
] as const;
type View = (typeof VIEWS)[number][0] | "menu" | "group" | "connect" | "help";
/** On a phone Genie sits in the middle, under the thumb. */
const PHONE_ORDER = [VIEWS[0], VIEWS[2], VIEWS[1], VIEWS[3], VIEWS[4]];

/** True when the hash in the address bar names a real view. */
function isKnownHash(hash: string): boolean {
  if (!hash || hash === "#") return true;
  const match = hash.match(/^#(\w+)(?:=([\w-]+))?$/);
  if (!match) return false;
  const [, name = "", id = ""] = match;
  if ((name === "menu" || name === "group") && id) return true;
  if (name === "connect" || name === "help") return true;
  return !id && VIEWS.some(([v]) => v === name);
}

/** The page in the address bar. A group link looks like /#group=CODE and a menu like /#menu=ID. */
function readAddress(): { view: View; id: string } {
  const [, name = "", id = ""] = window.location.hash.match(/^#(\w+)(?:=([\w-]+))?$/) ?? [];
  if ((name === "menu" || name === "group") && id) return { view: name, id };
  if (name === "connect" || name === "help") return { view: name, id: "" };
  return { view: VIEWS.find(([v]) => v === name)?.[0] ?? "home", id: "" };
}

/** Pages that keep the order slip beside them on a computer. */
const WITH_SLIP: View[] = ["genie", "menu", "group", "cart"];

const isMoving = (order: OrderData) => order.status !== "DELIVERED" && order.status !== "CANCELLED";

export function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [booting, setBooting] = useState(true);
  /** Logged in, but the server gave no answer. That is not a reason to ask for the password. */
  const [unreachable, setUnreachable] = useState(false);
  const [offline, setOffline] = useState(!navigator.onLine);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [{ view, id: openId }, setPlace] = useState(readAddress);
  const [groupCode, setGroupCode] = useState(() => (view === "group" ? openId : null));
  const [browseStart, setBrowseStart] = useState<BrowseStart | null>(null);
  const [menuStart, setMenuStart] = useState<MenuStart | null>(null);
  const [loginNote, setLoginNote] = useState("");
  const [ask, setAsk] = useState<string | null>(null);
  const [draftAsk, setDraftAsk] = useState<string | null>(null);
  /** Genie beside the page that is open. */
  const [genieOpen, setGenieOpen] = useState(false);
  const [menuName, setMenuName] = useState("");
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [addingDish, setAddingDish] = useState<string | null>(null);
  const [addProblem, setAddProblem] = useState<string | null>(null);
  const [switchTo, setSwitchTo] = useState<{ dishId: string } | { orderId: string } | null>(null);
  const [orderNews, setOrderNews] = useState<OrderData | null>(null);
  const [favourites, setFavourites] = useState<string[]>([]);
  /** How far down each page was, so that Back returns to the same spot. */
  const scrolls = useRef(new Map<string, number>());
  const place = view + openId;
  const placeOnScreen = useRef(place);
  const mainPart = useRef<HTMLElement>(null);
  const switchDialog = useRef<HTMLDialogElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);
  const profileRef = useRef<PublicProfile | null>(null);
  profileRef.current = profile;
  const favouritesRef = useRef<string[]>([]);
  favouritesRef.current = favourites;
  const cartQueueRef = useRef<CartMutationQueue | null>(null);
  if (!cartQueueRef.current) {
    cartQueueRef.current = new CartMutationQueue((next) => setCart(next));
  }

  const refresh = useCallback(async () => {
    try {
      const [nextCart, list] = await Promise.all([api.getCart(), api.listOrders()]);
      cartQueueRef.current?.syncConfirmed(nextCart, profileRef.current);
      setOrders(list.orders);
    } catch {
      // The panels keep what they had. The action that asked for this shows its own error.
    }
  }, []);

  // Loaded again on every visit, because this page has to be right when an answer was lost.
  const seesOrders = user !== null && view === "orders";
  useEffect(() => {
    if (seesOrders) void refresh();
  }, [seesOrders, refresh]);

  const start = useCallback(() => {
    setUnreachable(false);
    if (!getStoredToken()) return setBooting(false);
    setBooting(true);
    api
      .getMe()
      .then((me) => {
        setUser(me.user);
        setProfile(me.profile);
        return refresh();
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) setStoredToken(null);
        else setUnreachable(true);
      })
      .finally(() => setBooting(false));
  }, [refresh]);

  useEffect(() => {
    const look = () => {
      setOffline(!navigator.onLine);
      if (navigator.onLine && getStoredToken()) void refresh();
    };
    window.addEventListener("online", look);
    window.addEventListener("offline", look);
    return () => {
      window.removeEventListener("online", look);
      window.removeEventListener("offline", look);
    };
  }, [refresh]);

  useEffect(() => {
    const normalizeHash = () => {
      if (window.location.hash && !isKnownHash(window.location.hash)) {
        window.history.replaceState(null, "", "#home");
      }
    };
    const onHash = () => {
      normalizeHash();
      const next = readAddress();
      setPlace(next);
      if (next.view === "group") setGroupCode(next.id);
    };
    normalizeHash();
    const onScroll = () => {
      scrolls.current.set(placeOnScreen.current, window.scrollY);
    };
    window.history.scrollRestoration = "manual";
    window.addEventListener("hashchange", onHash);
    window.addEventListener("scroll", onScroll, { passive: true });
    const stopWatching = onLoginExpired(() => {
      clearClientCache();
      cartQueueRef.current?.replaceConfirmed(null);
      setStoredToken(null);
      setUser(null);
      setProfile(null);
      setOrders([]);
      setLoginNote("Please log in again.");
    });
    // Checked once. The page never polls, so an open tab costs the database nothing.
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setAiConfigured(Boolean(h.ai_configured)))
      .catch(() => {});
    start();
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("scroll", onScroll);
      stopWatching();
    };
  }, [start]);

  const userId = user?.id;
  useEffect(() => {
    setFavourites([]);
    if (userId) api.getFavourites().then((r) => setFavourites(r.restaurant_ids), () => {});
  }, [userId]);

  // The server pushes each new stage of the orders that are still moving.
  const moving = orders.filter(isMoving).slice(0, 3).map((o) => o.order_id).join(" ");
  useEffect(() => {
    if (!moving) return;
    const stop = new AbortController();
    const seen = new Map<string, OrderData["status"]>();
    for (const id of moving.split(" ")) {
      followOrder(
        id,
        (next) => {
          // The first message repeats the status this page already shows.
          if (seen.has(id) && seen.get(id) !== next.status) setOrderNews(next);
          seen.set(id, next.status);
          setOrders((all) => all.map((o) => (o.order_id === next.order_id ? next : o)));
        },
        stop.signal
      ).catch(() => {
        // Offline or logged out. The order list is read again on the next action.
      });
    }
    return () => stop.abort();
  }, [moving]);

  useEffect(() => {
    if (!orderNews) return;
    const timer = setTimeout(() => setOrderNews(null), 8000);
    return () => clearTimeout(timer);
  }, [orderNews]);

  useEffect(() => {
    const name = view === "menu" ? "Menu" : view === "group" ? "Group order" : view === "connect" ? "Connect an assistant" : view === "help" ? "Help" : VIEWS.find(([id]) => id === view)![1];
    document.title = user && view !== "home" ? `${name} - Twiggy Genie` : "Twiggy Genie: order food by asking";
  }, [view, user]);

  function go(next: View, id = "") {
    scrolls.current.set(next + id, 0);
    if (next + id === place) window.scrollTo({ top: 0 });
    window.location.hash = `#${next}${id && `=${id}`}`;
  }

  // A new page starts at the top. Back returns to where that page was left.
  useLayoutEffect(() => {
    const top = scrolls.current.get(place) ?? 0;
    placeOnScreen.current = place;
    window.scrollTo({ top });
  }, [place]);

  // The full chat page and the panel are the same chat, so only one of them shows.
  useEffect(() => {
    if (view === "genie" || view === "home") setGenieOpen(false);
  }, [view]);

  // Global keyboard shortcuts: `/` focuses search, `Escape` closes the floating Genie drawer.
  useEffect(() => {
    if (!user) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (genieOpen && !document.querySelector("dialog[open]")) {
          e.preventDefault();
          setGenieOpen(false);
          setTimeout(() => launcher.current?.focus());
        }
        return;
      }
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const candidates = [
        "#menu-search",
        'section[aria-labelledby="browse-title"] input[type="search"]',
        "#header-search-input",
        'section[aria-labelledby="home-title"] input',
      ];
      for (const selector of candidates) {
        const el = document.querySelector<HTMLInputElement>(selector);
        if (el && el.offsetParent !== null) {
          e.preventDefault();
          el.focus();
          return;
        }
      }
      e.preventDefault();
      window.location.hash = "#browse";
      setTimeout(() => document.querySelector<HTMLInputElement>('section[aria-labelledby="browse-title"] input[type="search"]')?.focus(), 100);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [user, genieOpen]);

  function browse(start: BrowseStart | null) {
    setBrowseStart(start);
    go("browse");
  }

  const openMenu = useCallback((id: string, start: MenuStart | null = null) => {
    setMenuStart(start);
    go("menu", id);
  }, []);

  async function startGroup(restaurantId: string) {
    setAddProblem(null);
    try {
      const group = await api.startGroup(restaurantId);
      go("group", group.code);
    } catch (err) {
      setAddProblem(err instanceof ApiError ? err.message : "The group order was not started. Try again.");
    }
  }

  function handleAuthenticated(res: AuthResponse) {
    clearClientCache();
    cartQueueRef.current?.replaceConfirmed(null);
    setStoredToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    profileRef.current = res.profile;
    setLoginNote("");
    void refresh();
    window.scrollTo({ top: 0 });
  }

  async function handleLogout() {
    setProfileOpen(false);
    await api.logout().catch(() => {});
    clearClientCache();
    cartQueueRef.current?.replaceConfirmed(null);
    setStoredToken(null);
    setUser(null);
    setProfile(null);
    setOrders([]);
    setOrderNews(null);
    window.location.hash = "";
  }

  const handleDishQuantity = useCallback((dishId: string, quantity: number, meta?: DishCartMeta) => {
    setAddProblem(null);
    const optimistic = cartQueueRef.current!.enqueue(dishId, quantity, {
      profile: profileRef.current,
      meta,
      onSuccess: () => {
        setAddingDish((cur) => (cur === dishId ? null : cur));
        setAnnouncement(quantity > 0 ? "Your cart is updated." : "Removed from your cart.");
      },
      onError: (err) => {
        setAddingDish((cur) => (cur === dishId ? null : cur));
        if (err instanceof ApiError && err.code === "DIFFERENT_RESTAURANT") {
          setSwitchTo({ dishId });
          switchDialog.current?.showModal();
        } else {
          setAddProblem(err instanceof ApiError ? err.message : "The cart was not changed. Try again.");
        }
      },
    });
    if (!optimistic) {
      setAddingDish(dishId);
    }
  }, []);

  const addDish = useCallback((dishId: string, replaceCart = false) => {
    setAddingDish(dishId);
    setAddProblem(null);
    cartQueueRef.current!.enqueue(dishId, 1, {
      profile: profileRef.current,
      replaceCart,
      onSuccess: () => {
        setAddingDish((cur) => (cur === dishId ? null : cur));
        setAnnouncement("Added to your cart.");
      },
      onError: (err) => {
        setAddingDish((cur) => (cur === dishId ? null : cur));
        if (err instanceof ApiError && err.code === "DIFFERENT_RESTAURANT") {
          setSwitchTo({ dishId });
          switchDialog.current?.showModal();
        } else {
          setAddProblem(err instanceof ApiError ? err.message : "The dish was not added. Try again.");
        }
      },
    });
  }, []);

  const handleCartPanelQuantity = useCallback((dishId: string, quantity: number, onError: (msg: string) => void) => {
    setAddProblem(null);
    cartQueueRef.current!.enqueue(dishId, quantity, {
      profile: profileRef.current,
      onSuccess: () => {
        setAnnouncement("Your cart is updated.");
      },
      onError: (err) => {
        onError(err instanceof ApiError ? err.message : "Could not update cart.");
      },
    });
  }, []);

  const waitForCartIdle = useCallback(() => cartQueueRef.current!.waitForIdle(), []);

  async function reorder(orderId: string) {
    setAddProblem(null);
    try {
      const { cart: next, left_out } = await api.reorder(orderId);
      cartQueueRef.current?.replaceConfirmed(next);
      setAnnouncement("Your past order is in the cart. Review it to order.");
      if (left_out.length > 0) setAddProblem(`Left out, because of your diet or allergies: ${left_out.join(", ")}.`);
      go("cart");
    } catch (err) {
      setAddProblem(err instanceof ApiError ? err.message : "The order was not added. Try again.");
    }
  }

  function askReorder(order: OrderData) {
    if (!cart?.item_count) return void reorder(order.order_id);
    setSwitchTo({ orderId: order.order_id });
    switchDialog.current?.showModal();
  }

  const toggleFavourite = useCallback(async (restaurantId: string) => {
    try {
      const saved = !favouritesRef.current.includes(restaurantId);
      setFavourites((await api.setFavourite(restaurantId, saved)).restaurant_ids);
    } catch (err) {
      setAddProblem(err instanceof ApiError ? err.message : "The favourite was not saved. Try again.");
    }
  }, []);

  if (booting) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-ivory">
        <Genie mood="thinking" className="float h-14 w-14" />
        <p className="sign text-2xl text-ink">Twiggy Genie</p>
      </main>
    );
  }
  if (unreachable) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-ivory px-5 text-center text-ink">
        <Genie mood="sorry" className="h-16 w-16" />
        <h1 className="sign mt-5 text-3xl text-ink">Twiggy does not answer</h1>
        <p className="mt-3 max-w-[40ch] text-base text-soft">You are still logged in, and your cart is safe. Check your connection, or try again in a minute.</p>
        <button type="button" onClick={start} className={`${primaryButton} mt-6 min-h-12 px-7 text-base`}>
          Try again
        </button>
      </main>
    );
  }
  if (!user || !profile) return <AuthScreen onAuthenticated={handleAuthenticated} joiningGroup={view === "group"} note={loginNote} />;

  const count = cart?.item_count ?? 0;
  const badge = (id: View) => (id === "cart" ? count : id === "orders" ? orders.filter(isMoving).length : 0);
  const dishProps = { cart, addingDish, onDishQuantity: handleDishQuantity };
  const saveProps = { favourites, onToggleFavourite: toggleFavourite };
  const beside = genieOpen && view !== "genie" && view !== "home";
  const askGenie = (message: string) => {
    setAsk(message);
    // The answer opens next to what the question was about.
    if (view === "home") go("genie");
    else setGenieOpen(true);
  };
  const prefillGenie = (message: string) => {
    setDraftAsk(message);
    if (view === "home") go("genie");
    else setGenieOpen(true);
    setTimeout(() => document.getElementById("chat-input")?.focus());
  };
  const openGenie = () => {
    if (view === "home") return go("genie");
    setGenieOpen(true);
    setTimeout(() => document.getElementById("chat-input")?.focus());
  };
  const closeGenie = () => {
    setGenieOpen(false);
    setTimeout(() => launcher.current?.focus());
  };
  const isMovingNow = orders.some(isMoving);
  const pageAsks =
    view === "menu" && menuName
      ? [`What is best at ${menuName}?`, `Something light from ${menuName}`, `The cheapest meal at ${menuName}`]
      : view === "cart" && cart?.restaurant
        ? ["Show my order summary", "Make it cheaper", `Add a dessert from ${cart.restaurant.name}`]
        : view === "orders" && isMovingNow
          ? ["Where is my order?", "When will it arrive?", "Order my usual"]
          : startersFor(orders, new Date().getHours()).slice(0, 3);
  const cartBar = count > 0 && !beside && ["home", "browse", "menu"].includes(view);
  const hasSlip = WITH_SLIP.includes(view) && !(view === "cart" && count === 0);
  // The panel has its own cart line, so the slip steps aside, except on the cart page itself.
  const withSlip = hasSlip && (!beside || view === "cart");
  const tab = view === "menu" ? "browse" : view;
  const firstName = user.name.split(" ")[0]!;
  // A guest who has typed a name is greeted by it.
  const isGuest = isGuestEmail(user.email) && user.name === "Guest";
  const openProfile = () => {
    setProfileMounted(true);
    setProfileOpen(true);
  };

  return (
    <div className={`flex min-h-dvh flex-col ${cartBar ? "pb-[calc(11.5rem+env(safe-area-inset-bottom))] lg:pb-24" : "pb-[calc(7rem+env(safe-area-inset-bottom))] lg:pb-0"}`}>
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <button
        type="button"
        onClick={() => mainPart.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40 focus:rounded-xl focus:bg-leaf focus:px-4 focus:py-3 focus:font-bold focus:text-white"
      >
        Skip the menu
      </button>

      <Header
        name={firstName}
        profile={profile}
        cart={cart}
        links={[
          ...VIEWS.filter(([id]) => id !== "cart").map(([id, label]) => ({ id, label, active: tab === id, badge: badge(id) })),
          { id: "connect", label: "Connect", active: view === "connect", badge: 0 },
        ]}
        onGo={(id) => (id === "browse" ? browse(null) : go(id as View))}
        onSearch={(query) => browse({ query })}
        onOpenGenie={openGenie}
        onOpenProfile={openProfile}
      />

      {offline && (
        <p role="status" className="sticky top-14 z-20 border-b border-orange-200 bg-leaf-pale px-4 py-2 text-center text-sm font-semibold text-ink lg:top-16">
          You are offline. Your cart is safe, and this page goes on when you are back.
        </p>
      )}

      <main ref={mainPart} tabIndex={-1} className={`flex-1 !shadow-none !outline-none ${beside ? "lg:pr-[28.5rem]" : ""}`}>
        {view === "home" && (
          <HomePanel
            {...dishProps}
            {...saveProps}
            firstName={firstName}
            isGuest={isGuest}
            profile={profile}
            orders={orders}
            onBrowse={browse}
            onOpenMenu={openMenu}
            onAskGenie={askGenie}
            onPrefillGenie={prefillGenie}
            onReorder={askReorder}
            onChangeAddress={openProfile}
            onSeeOrders={() => go("orders")}
            onConnect={() => go("connect")}
          />
        )}
        <div
          className={`${view === "home" ? "hidden" : "grid"} grid-cols-[minmax(0,1fr)] items-start gap-6 ${view === "genie" ? "mx-auto max-w-[86rem] lg:px-8 lg:py-5" : view === "menu" ? `${page} py-4 lg:py-4` : `${page} py-5 lg:py-7`} ${!withSlip ? "" : beside ? "2xl:grid-cols-[minmax(0,1fr)_23.5rem] 2xl:gap-8" : "lg:grid-cols-[minmax(0,1fr)_23.5rem] lg:gap-8"}`}
        >
          <div className="min-w-0">
            {/* These two stay in the page: a reply keeps coming, and Back finds the same list. */}
            <div
              role={beside ? "complementary" : undefined}
              aria-label={beside ? "Genie" : undefined}
              onKeyDown={(e) => beside && e.key === "Escape" && closeGenie()}
              className={
                view === "genie"
                  ? "block"
                  : beside
                    ? "beside fixed inset-x-0 top-14 bottom-0 z-30 overflow-hidden bg-dock shadow-2xl lg:top-20 lg:right-4 lg:bottom-4 lg:left-auto lg:z-10 lg:w-[27rem] lg:rounded-2xl lg:border lg:border-white/10 lg:shadow-[0_24px_60px_rgba(20,17,15,0.45)]"
                    : "hidden"
              }
            >
              <ChatPanel
                {...dishProps}
                beside={beside}
                onClose={closeGenie}
                onFullPage={() => go("genie")}
                onOpenCart={() => {
                  if (window.innerWidth < 1024) setGenieOpen(false);
                  go("cart");
                }}
                pageAsks={pageAsks}
                ask={ask}
                onAsked={() => setAsk(null)}
                draft={draftAsk}
                onDraftApplied={() => setDraftAsk(null)}
                firstName={firstName}
                isGuest={isGuest}
                aiConfigured={aiConfigured}
                profile={profile}
                orders={orders}
                waitForCartIdle={waitForCartIdle}
                onCartOrOrdersChanged={() => void refresh()}
              />
            </div>
            {(view === "browse" || (view === "menu" && menuStart)) && (
              <div className={view === "browse" ? "block" : "hidden"}>
                {groupCode && (
                  <a href={`#group=${groupCode}`} className="mb-5 block rounded-xl bg-leaf px-5 py-3.5 text-base font-bold text-white shadow-sm hover:bg-leaf-dark">
                    Back to your group order
                  </a>
                )}
                <BrowsePanel key={JSON.stringify(browseStart)} start={browseStart} {...saveProps} profile={profile} onOpenMenu={openMenu} onAskGenie={askGenie} onPrefillGenie={prefillGenie} asks={pageAsks} />
              </div>
            )}
            {view === "menu" && (
              <MenuPanel
                key={openId}
                restaurantId={openId}
                start={menuStart}
                {...dishProps}
                {...saveProps}
                profile={profile}
                onAskGenie={askGenie}
                onNamed={setMenuName}
                asks={pageAsks}
                onStartGroup={(id) => void startGroup(id)}
                onBack={() => (menuStart ? window.history.back() : browse(null))}
              />
            )}
            {view === "cart" && (
              <CartSide
                {...dishProps}
                profile={profile}
                onChangeAddress={openProfile}
                onOpenMenu={openMenu}
                onBrowse={() => browse(null)}
                onOpenGenie={openGenie}
                onAskGenie={askGenie}
                asks={pageAsks}
              />
            )}
            {view === "group" && groupCode && (
              <Suspense fallback={<SectionSkeleton label="Opening group order…" rows={2} />}>
                <GroupPanel
                  key={groupCode}
                  code={groupCode}
                  cartHasItems={count > 0}
                  onFinished={(nextCart) => {
                    cartQueueRef.current?.replaceConfirmed(nextCart);
                    setGroupCode(null);
                    setAnnouncement("Everyone's dishes are in your cart.");
                    go("cart");
                  }}
                />
              </Suspense>
            )}
            {view === "orders" && (
              <Suspense fallback={<SectionSkeleton label="Loading your orders…" rows={2} />}>
                <OrdersPanel orders={orders} onReorder={askReorder} onOrdersChanged={refresh} onAnnounce={setAnnouncement} onBrowse={() => browse(null)} onAskGenie={askGenie} asks={pageAsks} />
              </Suspense>
            )}
            {view === "connect" && (
              <Suspense fallback={<SectionSkeleton label="Loading assistant setup…" rows={3} />}>
                <ConnectPanel />
              </Suspense>
            )}
            {view === "help" && (
              <Suspense fallback={<SectionSkeleton label="Loading help…" rows={3} />}>
                <HelpPanel onBrowse={() => browse(null)} onConnect={() => go("connect")} />
              </Suspense>
            )}
          </div>
          <aside
            aria-label="Cart"
            className={`${withSlip ? (view === "cart" ? "order-first lg:order-none" : "hidden lg:block") : "hidden"} no-bar ${view === "cart" ? "" : "lg:sticky lg:top-21 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto"}`}
          >
            <CartPanel
              roomy={view === "cart" && window.innerWidth >= 1024}
              cart={cart}
              onCartChanged={(next) => cartQueueRef.current?.replaceConfirmed(next)}
              onSetQuantity={handleCartPanelQuantity}
              waitForCartIdle={waitForCartIdle}
              onOrderPlaced={async () => {
                await refresh();
                go("orders");
              }}
              onOrderPending={(message) => {
                // If the order exists, the cart is empty now, so the message cannot be in the cart.
                setAddProblem(message);
                void refresh();
              }}
              onAnnounce={setAnnouncement}
            />
          </aside>
        </div>
      </main>

      {/* Hide duplicate floating Ask Genie pill on Home, Genie dock, Cart, Connect, Group, and populated Orders */}
      {!["home", "genie", "cart", "connect", "group", "help"].includes(view) && !(view === "orders" && orders.length > 0) && !beside && (
        <button
          ref={launcher}
          type="button"
          onClick={openGenie}
          className="group fixed right-6 bottom-6 z-20 hidden items-center gap-2.5 rounded-full bg-obsidian py-2.5 pr-5 pl-3.5 text-sm font-bold text-white shadow-[0_12px_32px_rgba(20,17,15,0.38)] ring-2 ring-brand-bright/70 hover:bg-stone-900 lg:flex"
        >
          <Genie bare className="h-5 w-5" />
          <span>Ask Genie</span>
          <span aria-hidden="true" className="pulse-live h-2 w-2 rounded-full bg-emerald-400" />
        </button>
      )}

      {orderNews && view !== "orders" && !addProblem && (
        <div role="status" className="toast-in fixed inset-x-4 bottom-44 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-charcoal px-4 py-3 text-sm text-white shadow-xl lg:bottom-6">
          <p className="min-w-0 flex-1">
            <strong className="block truncate">{orderNews.restaurant_name}</strong>
            <span className="text-stone-300">{STATUS_TEXT[orderNews.status]}</span>
          </p>
          <button
            type="button"
            onClick={() => {
              setOrderNews(null);
              go("orders");
            }}
            className="min-h-10 font-bold text-orange-300 hover:text-white"
          >
            Track
          </button>
        </div>
      )}

      {addProblem && (
        <div role="alert" className="toast-in fixed inset-x-4 bottom-44 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-2xl bg-charcoal px-4 py-3 text-sm text-white shadow-xl lg:bottom-6">
          <p className="flex-1">{addProblem}</p>
          <button type="button" onClick={() => setAddProblem(null)} className="min-h-10 font-bold text-orange-300 hover:text-white">
            Close
          </button>
        </div>
      )}

      {view === "home" && (
        <footer className="obsidian-glow border-t border-white/10 bg-obsidian text-stone-300">
          <div className={`${page} py-12`}>
            <div className="grid gap-10 md:grid-cols-[1.4fr_0.8fr_1.1fr]">
              <div>
                <TwiggyLogo tone="dark" />
                <p className="mt-3 max-w-[38ch] text-sm leading-relaxed text-stone-300">
                  Tell Genie what you feel like eating. It finds food that fits your diet, allergies and budget.
                </p>
              </div>
              <div>
                <h2 className="micro-label text-white">Explore</h2>
                <ul className="mt-3 space-y-2 text-sm">
                  {([
                    ["home", "Home"],
                    ["genie", "Genie"],
                    ["browse", "Restaurants"],
                    ["orders", "Orders"],
                    ["connect", "Connect"],
                    ["help", "Help"],
                  ] as const).map(([target, label]) => (
                    <li key={target}>
                      <button
                        type="button"
                        onClick={() => (target === "browse" ? browse(null) : go(target))}
                        className="text-stone-300 underline-offset-4 hover:text-white hover:underline"
                      >
                        {label}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <h2 className="micro-label text-white">Cities</h2>
                <ul className="mt-3 space-y-2 text-sm text-stone-300">
                  {["Bengaluru", "Chennai", "Delhi", "Hyderabad", "Mumbai", "Pune"].map((city) => (
                    <li key={city}>{city}</li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-10 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-5 text-xs text-stone-300">
              <p>This is a demo with sample restaurants. No payment is taken and no food is delivered.</p>
              <a href="/photos.html" className="text-stone-200 underline underline-offset-4 hover:text-white">
                Photo credits
              </a>
            </div>
          </div>
        </footer>
      )}

      {cartBar && cart && <FloatingCartBar cart={cart} onOpenCart={() => go("cart")} />}

      <nav
        aria-label="Main"
        className="fixed inset-x-3 bottom-[calc(0.65rem+env(safe-area-inset-bottom))] z-20 mx-auto grid max-w-md grid-cols-5 rounded-full border border-black/10 bg-white/95 px-1.5 shadow-[0_12px_32px_rgba(20,17,15,0.18)] backdrop-blur-md lg:hidden"
      >
        {PHONE_ORDER.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => (id === "browse" ? browse(null) : go(id))}
            className={`relative flex min-h-15 flex-col items-center justify-center gap-0.5 rounded-full text-[0.7rem] font-semibold ${
              tab === id ? "text-leaf" : "text-soft"
            }`}
          >
            {id === "genie" ? (
              <span className="-mt-6 flex h-12 w-12 items-center justify-center rounded-full bg-obsidian shadow-[0_8px_22px_rgba(20,17,15,0.4)] ring-2 ring-leaf/80 outline-4 outline-white">
                <Genie bare className="h-6 w-6" />
              </span>
            ) : (
              <Icon aria-hidden="true" className="h-5 w-5" />
            )}
            {label}
            {badge(id) > 0 && (
              <span key={badge(id)} className="badge-pop num absolute top-1 left-1/2 ml-2 min-w-5 rounded-full bg-leaf px-1 text-center text-[0.68rem] leading-5 font-bold text-white">
                {badge(id)}
              </span>
            )}
          </button>
        ))}
      </nav>

      <dialog ref={switchDialog} aria-labelledby="switch-title" className="m-auto w-[min(92vw,26rem)] rounded-xl bg-white p-6 text-ink">
        <h2 id="switch-title" className="sign text-2xl">
          Start a new cart?
        </h2>
        <p className="mt-2 text-soft">
          {switchTo && "orderId" in switchTo ? "Reordering replaces" : "One order can come from one restaurant. Adding this dish removes"} your items from {cart?.restaurant?.name}.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => switchDialog.current?.close()} className={quietButton}>
            Keep my cart
          </button>
          <button
            type="button"
            onClick={() => {
              switchDialog.current?.close();
              if (!switchTo) return;
              if ("orderId" in switchTo) void reorder(switchTo.orderId);
              else addDish(switchTo.dishId, true);
            }}
            className={primaryButton}
          >
            Start new cart
          </button>
        </div>
      </dialog>

      {profileMounted && (
        <Suspense fallback={null}>
          <ProfileDialog
            open={profileOpen}
            user={user}
            profile={profile}
            onClose={() => setProfileOpen(false)}
            onConnect={() => {
              setProfileOpen(false);
              go("connect");
            }}
            onLogout={() => void handleLogout()}
            onSaved={(nextUser, nextProfile) => {
              clearClientCache();
              profileRef.current = nextProfile;
              setUser(nextUser);
              setProfile(nextProfile);
              void refresh();
              setAnnouncement("Your profile is saved.");
            }}
          />
        </Suspense>
      )}
    </div>
  );
}
