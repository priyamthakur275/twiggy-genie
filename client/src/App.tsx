import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronRight, House, MessageSquare, Package, ReceiptText, Store } from "lucide-react";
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
import { AuthScreen } from "./components/AuthScreen";
import { BrowsePanel } from "./components/BrowsePanel";
import { CartPanel } from "./components/CartPanel";
import { CartSide } from "./components/CartSide";
import { ChatPanel, startersFor } from "./components/ChatPanel";
import { ConnectPanel } from "./components/ConnectPanel";
import { GroupPanel } from "./components/GroupPanel";
import { Genie } from "./components/Genie";
import { Header } from "./components/Header";
import { HomePanel, type BrowseStart } from "./components/HomePanel";
import { MenuPanel, type MenuStart } from "./components/MenuPanel";
import { STATUS_TEXT } from "./components/OrderTrack";
import { OrdersPanel } from "./components/OrdersPanel";
import { ProfileDialog } from "./components/ProfileDialog";
import { page, primaryButton, quietButton, rupees } from "./components/ui";

const VIEWS = [
  ["home", "Home", House],
  ["genie", "Genie", MessageSquare],
  ["browse", "Restaurants", Store],
  ["cart", "Cart", ReceiptText],
  ["orders", "Orders", Package],
] as const;
type View = (typeof VIEWS)[number][0] | "menu" | "group" | "connect";
/** On a phone Genie sits in the middle, under the thumb. */
const PHONE_ORDER = [VIEWS[0], VIEWS[2], VIEWS[1], VIEWS[3], VIEWS[4]];

/** The page in the address bar. A group link looks like /#group=CODE and a menu like /#menu=ID. */
function readAddress(): { view: View; id: string } {
  const [, name = "", id = ""] = window.location.hash.match(/^#(\w+)(?:=([\w-]+))?$/) ?? [];
  if ((name === "menu" || name === "group") && id) return { view: name, id };
  if (name === "connect") return { view: "connect", id: "" };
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
  /** Genie beside the page that is open. */
  const [genieOpen, setGenieOpen] = useState(false);
  const [menuName, setMenuName] = useState("");
  /** The top of the home page already has a box for Genie, so the button waits until that is gone. */
  const [farDown, setFarDown] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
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

  const refresh = useCallback(async () => {
    try {
      const [nextCart, list] = await Promise.all([api.getCart(), api.listOrders()]);
      setCart(nextCart);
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
    const onHash = () => {
      const next = readAddress();
      setPlace(next);
      if (next.view === "group") setGroupCode(next.id);
    };
    const onScroll = () => {
      scrolls.current.set(placeOnScreen.current, window.scrollY);
      setFarDown(window.scrollY > 480);
    };
    window.history.scrollRestoration = "manual";
    window.addEventListener("hashchange", onHash);
    window.addEventListener("scroll", onScroll, { passive: true });
    const stopWatching = onLoginExpired(() => {
      setStoredToken(null);
      setUser(null);
      setProfile(null);
      setCart(null);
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
    const name = view === "menu" ? "Menu" : view === "group" ? "Group order" : view === "connect" ? "Connect an assistant" : VIEWS.find(([id]) => id === view)![1];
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

  function browse(start: BrowseStart | null) {
    setBrowseStart(start);
    go("browse");
  }

  function openMenu(id: string, start: MenuStart | null = null) {
    setMenuStart(start);
    go("menu", id);
  }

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
    setStoredToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    setLoginNote("");
    void refresh();
    window.scrollTo({ top: 0 });
  }

  async function handleLogout() {
    setProfileOpen(false);
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    setProfile(null);
    setCart(null);
    setOrders([]);
    setOrderNews(null);
    window.location.hash = "";
  }

  async function addDish(dishId: string, replaceCart = false) {
    setAddingDish(dishId);
    setAddProblem(null);
    try {
      setCart(await api.addToCart(dishId, replaceCart));
      setAnnouncement("Added to your cart.");
    } catch (err) {
      if (err instanceof ApiError && err.code === "DIFFERENT_RESTAURANT") {
        setSwitchTo({ dishId });
        switchDialog.current?.showModal();
      } else {
        setAddProblem(err instanceof ApiError ? err.message : "The dish was not added. Try again.");
      }
    } finally {
      setAddingDish(null);
    }
  }

  async function setDishQuantity(dishId: string, quantity: number) {
    if (!cart?.items.some((i) => i.dish_id === dishId)) return addDish(dishId);
    setAddingDish(dishId);
    setAddProblem(null);
    try {
      setCart(quantity > 0 ? await api.updateCartItem(dishId, quantity) : await api.removeCartItem(dishId));
      setAnnouncement("Your cart is updated.");
    } catch (err) {
      setAddProblem(err instanceof ApiError ? err.message : "The cart was not changed. Try again.");
    } finally {
      setAddingDish(null);
    }
  }

  async function reorder(orderId: string) {
    setAddProblem(null);
    try {
      const { cart: next, left_out } = await api.reorder(orderId);
      setCart(next);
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

  async function toggleFavourite(restaurantId: string) {
    try {
      setFavourites((await api.setFavourite(restaurantId, !favourites.includes(restaurantId))).restaurant_ids);
    } catch (err) {
      setAddProblem(err instanceof ApiError ? err.message : "The favourite was not saved. Try again.");
    }
  }

  if (booting) {
    return <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-leaf"><Genie mood="thinking" className="float h-28 w-28" /><p className="sign text-4xl text-turmeric">Twiggy Genie</p></main>;
  }
  if (unreachable) {
    return (
      <main className="flex min-h-dvh flex-col items-center justify-center bg-leaf px-5 text-center text-white">
        <Genie mood="sorry" className="h-36 w-36" />
        <h1 className="sign mt-5 text-4xl text-turmeric">Twiggy does not answer</h1>
        <p className="mt-3 max-w-[40ch] text-lg">You are still logged in, and your cart is safe. Check your connection, or try again in a minute.</p>
        <button type="button" onClick={start} className="mt-6 min-h-12 rounded-lg bg-turmeric px-7 text-lg font-bold text-ink hover:brightness-95">
          Try again
        </button>
      </main>
    );
  }
  if (!user || !profile) return <AuthScreen onAuthenticated={handleAuthenticated} joiningGroup={view === "group"} note={loginNote} />;

  const count = cart?.item_count ?? 0;
  const badge = (id: View) => (id === "cart" ? count : id === "orders" ? orders.filter(isMoving).length : 0);
  const dishProps = { cart, addingDish, onDishQuantity: (id: string, quantity: number) => void setDishQuantity(id, quantity) };
  const saveProps = { favourites, onToggleFavourite: (id: string) => void toggleFavourite(id) };
  const beside = genieOpen && view !== "genie" && view !== "home";
  const askGenie = (message: string) => {
    setAsk(message);
    // The answer opens next to what the question was about.
    if (view === "home") go("genie");
    else setGenieOpen(true);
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
  const cartBar = count > 0 && !beside && !["cart", "genie", "group"].includes(view);
  const hasSlip = WITH_SLIP.includes(view) && !(view === "cart" && count === 0);
  // The panel has its own cart line, so the slip steps aside, except on the cart page itself.
  const withSlip = hasSlip && (!beside || view === "cart");
  const tab = view === "menu" ? "browse" : view;
  const firstName = user.name.split(" ")[0]!;
  // A guest who has typed a name is greeted by it.
  const isGuest = isGuestEmail(user.email) && user.name === "Guest";
  const openProfile = () => setProfileOpen(true);

  return (
    <div className={`flex min-h-dvh flex-col ${cartBar ? "pb-[calc(10rem+env(safe-area-inset-bottom))]" : "pb-[calc(5.75rem+env(safe-area-inset-bottom))]"} lg:pb-0`}>
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <button
        type="button"
        onClick={() => mainPart.current?.focus()}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-40 focus:rounded-lg focus:bg-turmeric focus:px-4 focus:py-3 focus:font-bold"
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
        onOpenProfile={openProfile}
      />

      {offline && (
        <p role="status" className="sticky top-16 z-20 bg-turmeric px-4 py-2 text-center font-semibold">
          You are offline. Your cart is safe, and this page goes on when you are back.
        </p>
      )}

      <main ref={mainPart} tabIndex={-1} className={`flex-1 !shadow-none !outline-none ${beside ? "lg:pr-[27rem]" : ""}`}>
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
            onReorder={askReorder}
            onChangeAddress={openProfile}
            onSeeOrders={() => go("orders")}
            onConnect={() => go("connect")}
          />
        )}
        <div
          className={`${view === "home" ? "hidden" : "grid"} grid-cols-[minmax(0,1fr)] items-start gap-6 ${view === "genie" ? "mx-auto max-w-[86rem] lg:px-8 lg:py-5" : `${page} py-5 lg:py-7`} ${!withSlip ? "" : beside ? "2xl:grid-cols-[minmax(0,1fr)_23.5rem] 2xl:gap-8" : "lg:grid-cols-[minmax(0,1fr)_23.5rem] lg:gap-8"}`}
        >
          <div className="min-w-0">
            {/* These two stay in the page: a reply keeps coming, and Back finds the same list. */}
            <div
              role={beside ? "complementary" : undefined}
              aria-label={beside ? "Genie" : undefined}
              onKeyDown={(e) => beside && e.key === "Escape" && closeGenie()}
              className={view === "genie" ? "block" : beside ? "beside fixed inset-x-0 top-16 bottom-0 z-30 border-line bg-ivory lg:left-auto lg:z-10 lg:w-[27rem] lg:border-l lg:bg-white" : "hidden"}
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
                firstName={firstName}
                isGuest={isGuest}
                aiConfigured={aiConfigured}
                profile={profile}
                orders={orders}
                onCartOrOrdersChanged={() => void refresh()}
              />
            </div>
            {(view === "browse" || (view === "menu" && menuStart)) && (
              <div className={view === "browse" ? "block" : "hidden"}>
                {groupCode && (
                  <a href={`#group=${groupCode}`} className="mb-5 block rounded-xl bg-turmeric px-5 py-3.5 text-lg font-semibold">
                    Back to your group order
                  </a>
                )}
                <BrowsePanel key={JSON.stringify(browseStart)} start={browseStart} {...saveProps} profile={profile} onOpenMenu={openMenu} onAskGenie={askGenie} asks={pageAsks} />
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
              <GroupPanel
                key={groupCode}
                code={groupCode}
                cartHasItems={count > 0}
                onFinished={(nextCart) => {
                  setCart(nextCart);
                  setGroupCode(null);
                  setAnnouncement("Everyone's dishes are in your cart.");
                  go("cart");
                }}
              />
            )}
            {view === "orders" && <OrdersPanel orders={orders} onReorder={askReorder} onOrdersChanged={refresh} onAnnounce={setAnnouncement} onBrowse={() => browse(null)} onAskGenie={askGenie} asks={pageAsks} />}
            {view === "connect" && <ConnectPanel />}
          </div>
          <aside
            aria-label="Cart"
            className={`${withSlip ? (view === "cart" ? "order-first lg:order-none" : "hidden lg:block") : "hidden"} no-bar ${view === "cart" ? "" : "lg:sticky lg:top-21 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto"}`}
          >
            <CartPanel
              roomy={view === "cart" && window.innerWidth >= 1024}
              cart={cart}
              onCartChanged={setCart}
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

      {view !== "genie" && !beside && (view !== "home" || farDown) && (
        <button
          ref={launcher}
          type="button"
          onClick={openGenie}
          className="group fixed right-6 bottom-6 z-20 hidden items-center gap-1 rounded-full bg-leaf py-1.5 pr-5 pl-2 text-lg font-bold text-white shadow-[0_6px_20px_rgb(7_54_36/0.35)] ring-2 ring-turmeric hover:bg-leaf-dark lg:flex"
        >
          <Genie className="h-13 w-13" />
          Ask Genie
        </button>
      )}

      {orderNews && view !== "orders" && !addProblem && (
        <div role="status" className="fixed inset-x-4 bottom-44 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-lg bg-ink px-4 py-3 text-white lg:bottom-6">
          <p className="min-w-0 flex-1">
            <strong className="block truncate">{orderNews.restaurant_name}</strong>
            {STATUS_TEXT[orderNews.status]}
          </p>
          <button
            type="button"
            onClick={() => {
              setOrderNews(null);
              go("orders");
            }}
            className="min-h-10 font-semibold text-turmeric"
          >
            Track
          </button>
        </div>
      )}

      {addProblem && (
        <div role="alert" className="fixed inset-x-4 bottom-44 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-lg bg-ink px-4 py-3 text-white lg:bottom-6">
          <p className="flex-1">{addProblem}</p>
          <button type="button" onClick={() => setAddProblem(null)} className="min-h-10 font-semibold text-turmeric">
            Close
          </button>
        </div>
      )}

      {cartBar && (
        <button
          type="button"
          onClick={() => go("cart")}
          className="rise num fixed inset-x-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] z-20 mx-auto flex min-h-15 max-w-xl items-center gap-3 rounded-xl bg-turmeric py-1.5 pr-2 pl-4 text-left font-bold shadow-[0_6px_18px_rgb(7_54_36/0.3)] ring-1 ring-ink/15 lg:hidden"
        >
          <ReceiptText aria-hidden="true" className="h-6 w-6 shrink-0" />
          <span key={cart!.version} className="pop min-w-0 flex-1 truncate">
            {count} {count === 1 ? "item" : "items"}, {rupees(cart!.total_amount)}
            <span className="block truncate text-sm font-medium">{cart!.restaurant?.name}</span>
          </span>
          <span className="flex shrink-0 items-center gap-0.5 rounded-lg bg-ink py-2 pr-2 pl-3 text-turmeric">
            View cart
            <ChevronRight aria-hidden="true" className="h-5 w-5" />
          </span>
        </button>
      )}

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {PHONE_ORDER.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-current={tab === id ? "page" : undefined}
            onClick={() => (id === "browse" ? browse(null) : go(id))}
            className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-medium ${tab === id ? "text-leaf shadow-[inset_0_4px_0_var(--color-leaf)]" : "text-soft"}`}
          >
            {id === "genie" ? (
              <span className="-mt-7 flex h-14 w-14 items-center justify-center rounded-full bg-leaf ring-4 ring-white">
                <Genie className="h-11 w-11" />
              </span>
            ) : (
              <Icon aria-hidden="true" className="h-5 w-5" />
            )}
            {label}
            {badge(id) > 0 && (
              <span key={badge(id)} className="badge-pop num absolute top-1.5 left-1/2 ml-2 min-w-5 rounded-full bg-turmeric px-1 text-center text-xs leading-5 font-bold text-ink">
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
              else void addDish(switchTo.dishId, true);
            }}
            className={primaryButton}
          >
            Start new cart
          </button>
        </div>
      </dialog>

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
          setUser(nextUser);
          setProfile(nextProfile);
          void refresh();
          setAnnouncement("Your profile is saved.");
        }}
      />
    </div>
  );
}
