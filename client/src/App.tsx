import { useCallback, useEffect, useRef, useState } from "react";
import { House, LogOut, MessageSquare, Package, ReceiptText, Store } from "lucide-react";
import type { PublicProfile, PublicUser } from "@twiggy/shared";
import {
  api,
  ApiError,
  followOrder,
  getStoredToken,
  setStoredToken,
  type AuthResponse,
  type CartData,
  type OrderData,
} from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { BrowsePanel } from "./components/BrowsePanel";
import { CartPanel } from "./components/CartPanel";
import { ChatPanel } from "./components/ChatPanel";
import { GroupPanel } from "./components/GroupPanel";
import { HomePanel, type BrowseStart } from "./components/HomePanel";
import { STATUS_TEXT } from "./components/OrderTrack";
import { OrdersPanel } from "./components/OrdersPanel";
import { ProfileDialog } from "./components/ProfileDialog";
import { allergenName, DIET_NAMES, primaryButton, quietButton, rupees } from "./components/ui";

const VIEWS = [
  ["home", "Home", House],
  ["genie", "Genie", MessageSquare],
  ["browse", "Restaurants", Store],
  ["cart", "Cart", ReceiptText],
  ["orders", "Orders", Package],
] as const;
type View = (typeof VIEWS)[number][0] | "group";

/** A group link looks like /#group=CODE. */
const groupFromAddress = () => window.location.hash.match(/^#group=([\w-]+)$/)?.[1] ?? null;

const viewFromAddress = (): View =>
  groupFromAddress() ? "group" : VIEWS.find(([id]) => `#${id}` === window.location.hash)?.[0] ?? "home";

const isMoving = (order: OrderData) => order.status !== "DELIVERED" && order.status !== "CANCELLED";

export function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [view, setView] = useState<View>(viewFromAddress);
  const [groupCode, setGroupCode] = useState(groupFromAddress);
  const [browseStart, setBrowseStart] = useState<BrowseStart | null>(null);
  const [ask, setAsk] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const [addingDish, setAddingDish] = useState<string | null>(null);
  const [addProblem, setAddProblem] = useState<string | null>(null);
  const [switchTo, setSwitchTo] = useState<{ dishId: string } | { orderId: string } | null>(null);
  const [orderNews, setOrderNews] = useState<OrderData | null>(null);
  const [favourites, setFavourites] = useState<string[]>([]);
  const switchDialog = useRef<HTMLDialogElement>(null);

  const refresh = useCallback(async () => {
    try {
      const [nextCart, list] = await Promise.all([api.getCart(), api.listOrders()]);
      setCart(nextCart);
      setOrders(list.orders);
    } catch {
      // The panels keep what they had. The action that asked for this shows its own error.
    }
  }, []);

  useEffect(() => {
    const onHash = () => {
      setView(viewFromAddress());
      setGroupCode((last) => groupFromAddress() ?? last);
    };
    window.addEventListener("hashchange", onHash);
    // Checked once. The page never polls, so an open tab costs the database nothing.
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setAiConfigured(Boolean(h.ai_configured)))
      .catch(() => {});
    if (getStoredToken()) {
      api
        .getMe()
        .then((me) => {
          setUser(me.user);
          setProfile(me.profile);
          return refresh();
        })
        .catch((err) => {
          if (err instanceof ApiError && err.status === 401) setStoredToken(null);
        })
        .finally(() => setBooting(false));
    } else {
      setBooting(false);
    }
    return () => window.removeEventListener("hashchange", onHash);
  }, [refresh]);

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

  function go(next: View, start: BrowseStart | null = null) {
    setBrowseStart(start);
    window.location.hash = next;
    window.scrollTo({ top: 0 });
  }

  async function startGroup(restaurantId: string) {
    setAddProblem(null);
    try {
      const group = await api.startGroup(restaurantId);
      window.location.hash = `group=${group.code}`;
      window.scrollTo({ top: 0 });
    } catch (err) {
      setAddProblem(err instanceof ApiError ? err.message : "The group order was not started. Try again.");
    }
  }

  function handleAuthenticated(res: AuthResponse) {
    setStoredToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    void refresh();
    window.scrollTo({ top: 0 });
  }

  async function handleLogout() {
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
    return <main className="flex min-h-dvh items-center justify-center bg-leaf"><p className="sign working text-3xl text-turmeric">Twiggy Genie</p></main>;
  }
  if (!user || !profile) return <AuthScreen onAuthenticated={handleAuthenticated} joiningGroup={view === "group"} />;

  const count = cart?.item_count ?? 0;
  const badge = (id: View) => (id === "cart" ? count : id === "orders" ? orders.filter(isMoving).length : 0);
  const dishProps = { cart, addingDish, onDishQuantity: (id: string, quantity: number) => void setDishQuantity(id, quantity) };
  const saveProps = { favourites, onToggleFavourite: (id: string) => void toggleFavourite(id) };
  const askGenie = (message: string) => {
    setAsk(message);
    go("genie");
  };
  const cartBar = count > 0 && view !== "cart" && view !== "genie" && view !== "group";
  const shown = (id: View) => (view === id ? "block" : id === "home" && view === "cart" ? "hidden lg:block" : "hidden");

  return (
    <div className={`min-h-dvh ${cartBar ? "pb-[calc(8.5rem+env(safe-area-inset-bottom))]" : "pb-[calc(4.25rem+env(safe-area-inset-bottom))]"} lg:pb-0`}>
      <p role="status" className="sr-only">
        {announcement}
      </p>

      <header className="sticky top-0 z-20 bg-leaf text-white">
        <div className="mx-auto flex h-16 max-w-[88rem] items-center gap-3 px-4 lg:px-6">
          <h1 className="sign shrink-0 text-xl text-turmeric sm:text-2xl">Twiggy Genie</h1>
          <nav aria-label="Main" className="ml-6 hidden h-full lg:flex">
            {VIEWS.filter(([id]) => id !== "cart").map(([id, label]) => {
              const active = view === id || (id === "home" && view === "cart");
              return (
                <button
                  key={id}
                  type="button"
                  aria-current={active ? "page" : undefined}
                  onClick={() => go(id)}
                  className={`border-b-4 px-4 pt-1 text-lg font-medium ${active ? "border-turmeric" : "border-transparent text-white/80 hover:text-white"}`}
                >
                  {label}
                  {badge(id) > 0 && <span className="num ml-2 rounded-full bg-turmeric px-2 text-sm font-bold text-ink">{badge(id)}</span>}
                </button>
              );
            })}
          </nav>
          <button
            type="button"
            onClick={() => setProfileOpen(true)}
            aria-label="Change your food profile"
            className="ml-auto min-h-11 min-w-0 rounded-lg px-3 text-right leading-tight hover:bg-leaf-dark"
          >
            <span className="block truncate font-semibold">
              {DIET_NAMES[profile.diet]}
              <span className="hidden sm:inline"> in {profile.city}</span>
            </span>
            <span className="num block truncate text-sm text-white/80">
              {profile.allergens.length > 0 ? `No ${profile.allergens.map(allergenName).join(", ")}` : `Budget ${rupees(profile.default_budget)}`}
            </span>
          </button>
          <button type="button" onClick={() => void handleLogout()} aria-label="Log out" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg hover:bg-leaf-dark">
            <LogOut aria-hidden="true" className="h-5 w-5" />
          </button>
        </div>
      </header>

      <main className="mx-auto grid max-w-[88rem] grid-cols-[minmax(0,1fr)] items-start gap-5 lg:grid-cols-[minmax(0,1fr)_23.5rem] lg:px-6 lg:py-5">
        <div className={view === "cart" ? "hidden lg:block" : ""}>
          {(view === "home" || view === "cart") && (
            <div className={shown("home")}>
              <HomePanel
                {...dishProps}
                firstName={user.name.split(" ")[0]!}
                profile={profile}
                orders={orders}
                onBrowse={(start) => go("browse", start)}
                onAskGenie={askGenie}
                {...saveProps}
                onReorder={askReorder}
                onChangeAddress={() => setProfileOpen(true)}
                onSeeOrders={() => go("orders")}
              />
            </div>
          )}
          <div className={view === "genie" ? "block" : "hidden"}>
            <ChatPanel
              {...dishProps}
              ask={ask}
              onAsked={() => setAsk(null)}
              firstName={user.name.split(" ")[0]!}
              aiConfigured={aiConfigured}
              orders={orders}
              onCartOrOrdersChanged={() => void refresh()}
            />
          </div>
          {view === "browse" && groupCode && (
            <a href={`#group=${groupCode}`} className="mx-4 my-3 block rounded-lg bg-turmeric px-4 py-3 font-semibold lg:mx-0 lg:mt-0">
              Back to your group order
            </a>
          )}
          {view === "browse" && <BrowsePanel key={JSON.stringify(browseStart)} start={browseStart} {...dishProps} {...saveProps} profile={profile} onAskGenie={askGenie} onStartGroup={(id) => void startGroup(id)} />}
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
          {view === "orders" && <OrdersPanel orders={orders} onReorder={askReorder} onOrdersChanged={refresh} onAnnounce={setAnnouncement} />}
        </div>
        <aside
          aria-label="Cart"
          className={`${view === "cart" ? "block" : "hidden lg:block"} p-4 lg:sticky lg:top-21 lg:max-h-[calc(100dvh-6.5rem)] lg:overflow-y-auto lg:p-0 no-bar`}
        >
          <CartPanel
            cart={cart}
            onCartChanged={setCart}
            onOrderPlaced={async () => {
              await refresh();
              go("orders");
            }}
            onAnnounce={setAnnouncement}
          />
        </aside>
      </main>

      {orderNews && view !== "orders" && !addProblem && (
        <div role="status" className="fixed inset-x-4 bottom-36 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-lg bg-ink px-4 py-3 text-white lg:bottom-6">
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
        <div role="alert" className="fixed inset-x-4 bottom-36 z-30 mx-auto flex max-w-lg items-center gap-3 rounded-lg bg-ink px-4 py-3 text-white lg:bottom-6">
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
          className="num fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 flex min-h-14 items-center justify-between gap-3 rounded-xl bg-turmeric px-4 text-left font-bold shadow-lg lg:hidden"
        >
          <span className="min-w-0 truncate">
            {count} {count === 1 ? "item" : "items"}, {rupees(cart!.total_amount)}
            <span className="block truncate text-sm font-medium">{cart!.restaurant?.name}</span>
          </span>
          <span className="shrink-0 underline underline-offset-4">View cart</span>
        </button>
      )}

      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-20 grid grid-cols-5 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] lg:hidden">
        {VIEWS.map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            aria-current={view === id ? "page" : undefined}
            onClick={() => go(id)}
            className={`relative flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-medium ${view === id ? "text-leaf shadow-[inset_0_4px_0_var(--color-leaf)]" : "text-soft"}`}
          >
            <Icon aria-hidden="true" className="h-5 w-5" />
            {label}
            {badge(id) > 0 && (
              <span className="num absolute top-1.5 left-1/2 ml-2 min-w-5 rounded-full bg-turmeric px-1 text-center text-xs leading-5 font-bold text-ink">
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
