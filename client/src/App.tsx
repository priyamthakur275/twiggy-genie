import React, { useCallback, useEffect, useState } from "react";
import {
  LogOut,
  MessageSquare,
  Package,
  ShoppingBag,
  User,
} from "lucide-react";
import type { PublicProfile, PublicUser } from "@twiggy/shared";
import {
  api,
  getStoredToken,
  setStoredToken,
  type AuthResponse,
  type CartData,
  type OrderData,
} from "./api";
import { AuthScreen } from "./components/AuthScreen";
import { CartPanel } from "./components/CartPanel";
import { ChatPanel } from "./components/ChatPanel";
import { OrdersPanel } from "./components/OrdersPanel";
import { ProfileDialog } from "./components/ProfileDialog";

export function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [booting, setBooting] = useState(true);
  const [aiConfigured, setAiConfigured] = useState<boolean | null>(null);
  const [cart, setCart] = useState<CartData | null>(null);
  const [orders, setOrders] = useState<OrderData[]>([]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sideTab, setSideTab] = useState<"cart" | "orders">("cart");
  const [mobileTab, setMobileTab] = useState<"chat" | "cart" | "orders">("chat");
  const [statusMessage, setStatusMessage] = useState("");

  const refreshCartAndOrders = useCallback(async () => {
    try {
      const [c, o] = await Promise.all([api.getCart(), api.listOrders()]);
      setCart(c);
      setOrders(o.orders);
    } catch {
      // handled silently on background refresh after actions
    }
  }, []);

  useEffect(() => {
    // Check session ONCE on mount (zero idle polling).
    const token = getStoredToken();
    fetch("/api/health")
      .then((r) => r.json())
      .then((h) => setAiConfigured(Boolean(h.ai_configured)))
      .catch(() => {});

    if (!token) {
      setBooting(false);
      return;
    }

    api
      .getMe()
      .then((me) => {
        setUser(me.user);
        setProfile(me.profile);
        return refreshCartAndOrders();
      })
      .catch(() => {
        setStoredToken(null);
      })
      .finally(() => setBooting(false));
  }, [refreshCartAndOrders]);

  function handleAuthenticated(res: AuthResponse) {
    setStoredToken(res.token);
    setUser(res.user);
    setProfile(res.profile);
    void refreshCartAndOrders();
  }

  async function handleLogout() {
    await api.logout().catch(() => {});
    setStoredToken(null);
    setUser(null);
    setProfile(null);
    setCart(null);
    setOrders([]);
  }

  if (booting) {
    return (
      <main className="flex min-h-screen items-center justify-center text-sm text-stone-500">
        Loading Twiggy Genie…
      </main>
    );
  }

  if (!user || !profile) {
    return <AuthScreen onAuthenticated={handleAuthenticated} />;
  }

  return (
    <div className="min-h-screen bg-[#faf8f5] text-stone-900">
      {/* Centralized polite live region for accessibility */}
      <div role="status" aria-live="polite" className="sr-only">
        {statusMessage}
      </div>

      <header className="sticky top-0 z-10 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="font-display shrink-0 text-xl font-semibold text-stone-900">
              Twiggy Genie
            </h1>
            <div className="hidden min-w-0 flex-wrap items-center gap-1.5 sm:flex">
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                {profile.city}
              </span>
              <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium capitalize text-emerald-800">
                {profile.diet}
              </span>
              {profile.allergens.length > 0 && (
                <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
                  No {profile.allergens.join(", ")}
                </span>
              )}
              <span className="rounded-full bg-stone-100 px-2.5 py-0.5 text-xs font-medium text-stone-700">
                ₹{profile.default_budget}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={() => setProfileOpen(true)}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-medium text-stone-800 hover:bg-stone-50"
            >
              <User className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Profile</span>
            </button>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Log out"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Mobile tab bar */}
      <nav
        aria-label="Workspace sections"
        className="sticky top-[61px] z-10 grid grid-cols-3 border-b border-stone-200 bg-white lg:hidden"
      >
        <button
          type="button"
          onClick={() => setMobileTab("chat")}
          className={`flex min-h-12 items-center justify-center gap-1.5 text-xs font-medium ${
            mobileTab === "chat"
              ? "border-b-2 border-[#c84b31] text-[#c84b31]"
              : "text-stone-600"
          }`}
        >
          <MessageSquare className="h-4 w-4" aria-hidden="true" />
          Chat
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("cart")}
          className={`flex min-h-12 items-center justify-center gap-1.5 text-xs font-medium ${
            mobileTab === "cart"
              ? "border-b-2 border-[#c84b31] text-[#c84b31]"
              : "text-stone-600"
          }`}
        >
          <ShoppingBag className="h-4 w-4" aria-hidden="true" />
          Cart{cart && cart.item_count > 0 ? ` (${cart.item_count})` : ""}
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("orders")}
          className={`flex min-h-12 items-center justify-center gap-1.5 text-xs font-medium ${
            mobileTab === "orders"
              ? "border-b-2 border-[#c84b31] text-[#c84b31]"
              : "text-stone-600"
          }`}
        >
          <Package className="h-4 w-4" aria-hidden="true" />
          Orders{orders.length > 0 ? ` (${orders.length})` : ""}
        </button>
      </nav>

      <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 py-4 lg:grid-cols-[1.45fr_1fr]">
        <div className={mobileTab === "chat" ? "block" : "hidden lg:block"}>
          <ChatPanel
            aiConfigured={aiConfigured}
            onCartOrOrdersChanged={() => void refreshCartAndOrders()}
          />
        </div>

        <aside
          aria-label="Cart and orders"
          className={
            mobileTab === "cart" || mobileTab === "orders"
              ? "block space-y-3"
              : "hidden space-y-3 lg:block"
          }
        >
          <div className="hidden grid-cols-2 rounded-xl bg-stone-200/70 p-1 lg:grid">
            <button
              type="button"
              onClick={() => setSideTab("cart")}
              className={`min-h-10 rounded-lg text-xs font-semibold ${
                sideTab === "cart"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              Cart{cart && cart.item_count > 0 ? ` (${cart.item_count})` : ""}
            </button>
            <button
              type="button"
              onClick={() => setSideTab("orders")}
              className={`min-h-10 rounded-lg text-xs font-semibold ${
                sideTab === "orders"
                  ? "bg-white text-stone-900 shadow-xs"
                  : "text-stone-600 hover:text-stone-900"
              }`}
            >
              Orders{orders.length > 0 ? ` (${orders.length})` : ""}
            </button>
          </div>

          <div
            className={
              mobileTab === "cart"
                ? "block"
                : sideTab === "cart"
                  ? "hidden lg:block"
                  : "hidden"
            }
          >
            <CartPanel
              cart={cart}
              loading={false}
              onCartChanged={(c) => setCart(c)}
              onOrderPlaced={async () => {
                await refreshCartAndOrders();
                setSideTab("orders");
                setMobileTab("orders");
              }}
              onAnnounce={setStatusMessage}
            />
          </div>

          <div
            className={
              mobileTab === "orders"
                ? "block"
                : sideTab === "orders"
                  ? "hidden lg:block"
                  : "hidden"
            }
          >
            <OrdersPanel
              orders={orders}
              onOrdersChanged={refreshCartAndOrders}
              onAnnounce={setStatusMessage}
            />
          </div>
        </aside>
      </main>

      <ProfileDialog
        open={profileOpen}
        user={user}
        profile={profile}
        onClose={() => setProfileOpen(false)}
        onSaved={(nextUser, nextProfile) => {
          setUser(nextUser);
          setProfile(nextProfile);
          void refreshCartAndOrders();
          setStatusMessage("Profile updated. Open confirmations invalidated.");
        }}
      />
    </div>
  );
}
