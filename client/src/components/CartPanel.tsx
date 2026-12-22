import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingBag,
  Trash2,
  XCircle,
} from "lucide-react";
import {
  api,
  ApiError,
  type CartData,
  type PlaceOrderResponse,
  type PreviewData,
} from "../api";

interface CartPanelProps {
  cart: CartData | null;
  loading: boolean;
  onCartChanged: (cart: CartData) => void;
  onOrderPlaced: (orderId: string) => void;
  onAnnounce: (msg: string) => void;
}

export function CartPanel({
  cart,
  loading,
  onCartChanged,
  onOrderPlaced,
  onAnnounce,
}: CartPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [secondStep, setSecondStep] = useState<
    Extract<PlaceOrderResponse, { placed: false }> | null
  >(null);

  // Genie can change the cart while a summary is open. An old summary must not stay on screen.
  useEffect(() => {
    setPreview(null);
    setSecondStep(null);
  }, [cart?.version]);

  async function updateQty(dishId: string, nextQty: number) {
    setError(null);
    setPreview(null);
    setSecondStep(null);
    setBusy(true);
    try {
      const updated =
        nextQty <= 0
          ? await api.removeCartItem(dishId)
          : await api.updateCartItem(dishId, nextQty);
      onCartChanged(updated);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not update cart.");
    } finally {
      setBusy(false);
    }
  }

  async function handleClear() {
    setError(null);
    setPreview(null);
    setSecondStep(null);
    setBusy(true);
    try {
      const updated = await api.clearCart();
      onCartChanged(updated);
      onAnnounce("Cart cleared.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not clear cart.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePreview() {
    setError(null);
    setSecondStep(null);
    setBusy(true);
    try {
      const data = await api.previewOrder();
      setPreview(data);
      onAnnounce("Order summary ready. Review and confirm to place.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not preview order."
      );
    } finally {
      setBusy(false);
    }
  }

  async function handleConfirm(confirmationId: string) {
    setError(null);
    setBusy(true);
    try {
      const res = await api.placeOrder(confirmationId);
      if (!res.placed) {
        setPreview(null);
        setSecondStep(res);
        onAnnounce("Second confirmation required before placing this order.");
      } else {
        setPreview(null);
        setSecondStep(null);
        onOrderPlaced(res.order_id);
        onAnnounce(`Order ${res.order_id} placed.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not place order.");
      setPreview(null);
      setSecondStep(null);
    } finally {
      setBusy(false);
    }
  }

  if (loading && !cart) {
    return (
      <div className="rounded-2xl border border-stone-200 bg-white p-5 text-sm text-stone-500">
        Loading cart…
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <section
        aria-label="Shopping cart"
        className="rounded-2xl border border-stone-200 bg-white p-6 text-center"
      >
        <ShoppingBag
          className="mx-auto h-8 w-8 text-stone-300"
          aria-hidden="true"
        />
        <h2 className="mt-2 text-sm font-semibold text-stone-800">
          Your cart is empty
        </h2>
        <p className="mt-1 text-xs text-stone-500">
          Ask Genie to find dishes matching your diet and budget.
        </p>
      </section>
    );
  }

  return (
    <section
      aria-label="Shopping cart and safety receipt"
      className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-start justify-between gap-2 border-b border-stone-100 pb-3">
        <div>
          <h2 className="text-sm font-semibold text-stone-900">
            {cart.restaurant?.name ?? "Your Cart"}
          </h2>
          {cart.restaurant && (
            <p className="text-xs text-stone-500">
              {cart.restaurant.cuisine} · {cart.restaurant.city}
              {cart.eta_minutes ? ` · ~${cart.eta_minutes} min` : ""}
            </p>
          )}
        </div>
        <button
          type="button"
          onClick={handleClear}
          disabled={busy}
          className="min-h-8 rounded-lg px-2 text-xs font-medium text-stone-500 hover:bg-stone-100 hover:text-stone-800"
        >
          Clear
        </button>
      </div>

      <ul className="space-y-2.5">
        {cart.items.map((item) => (
          <li
            key={item.dish_id}
            className="flex items-center justify-between gap-2 rounded-xl border border-stone-100 bg-stone-50/70 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-stone-900">
                {item.name}
              </p>
              <p className="text-xs text-stone-500">
                ₹{item.unit_price} each · {item.veg_type}
                {item.jain_friendly ? " · jain" : ""}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1">
              <button
                type="button"
                disabled={busy}
                aria-label={`Decrease quantity of ${item.name}`}
                onClick={() => void updateQty(item.dish_id, item.quantity - 1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
              >
                {item.quantity === 1 ? (
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <Minus className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
              <span className="w-6 text-center text-xs font-semibold">
                {item.quantity}
              </span>
              <button
                type="button"
                disabled={busy}
                aria-label={`Increase quantity of ${item.name}`}
                onClick={() => void updateQty(item.dish_id, item.quantity + 1)}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-100"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <div className="space-y-1 border-t border-stone-100 pt-3 text-xs text-stone-600">
        <div className="flex justify-between">
          <span>Subtotal</span>
          <span>₹{cart.subtotal}</span>
        </div>
        <div className="flex justify-between">
          <span>Delivery fee</span>
          <span>₹0</span>
        </div>
        <div className="flex justify-between">
          <span>Taxes</span>
          <span>Included</span>
        </div>
        <div className="flex justify-between pt-1 text-sm font-semibold text-stone-900">
          <span>Total payable</span>
          <span>₹{cart.total_amount}</span>
        </div>
      </div>

      {cart.warnings.length > 0 && (
        <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
          {cart.warnings.map((w, idx) => (
            <p key={idx} className="flex items-start gap-1.5">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{w}</span>
            </p>
          ))}
        </div>
      )}

      {/* Twiggy Trust Layer — Order Assurance / Safety Receipt */}
      <div className="rounded-xl border border-stone-200 bg-stone-50/70 p-3">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-stone-800">
          <ShieldCheck className="h-4 w-4 text-emerald-700" aria-hidden="true" />
          <span>Order Assurance Receipt</span>
        </div>
        <ul className="space-y-1.5 text-xs">
          {(preview?.safety_receipt ?? cart.safety_receipt).checks.map((chk) => (
            <li key={chk.key} className="flex items-start gap-2">
              {chk.passed ? (
                <CheckCircle2
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-700"
                  aria-hidden="true"
                />
              ) : (
                <XCircle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600"
                  aria-hidden="true"
                />
              )}
              <span>
                <strong className="font-medium text-stone-900">
                  {chk.label}:
                </strong>{" "}
                <span className="text-stone-600">{chk.detail}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {secondStep ? (
        <div className="space-y-2.5 rounded-xl border-2 border-amber-400 bg-amber-50 p-3.5">
          <p className="text-xs font-semibold text-amber-950">
            Second confirmation required — NO order placed yet
          </p>
          <p className="text-xs text-amber-900">{secondStep.warnings.join(" ")}</p>
          <p className="text-xs text-amber-900">
            Total: <strong>₹{secondStep.total_amount}</strong> to{" "}
            {secondStep.delivery_address}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setSecondStep(null)}
              className="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white text-xs font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm(secondStep.confirmation_id)}
              className="min-h-10 flex-1 rounded-xl bg-amber-700 px-3 text-xs font-semibold text-white hover:bg-amber-800"
            >
              {busy ? "Placing…" : `Confirm ₹${secondStep.total_amount}`}
            </button>
          </div>
        </div>
      ) : preview ? (
        <div className="space-y-2.5 rounded-xl border-2 border-[#c84b31]/50 bg-[#fdf0ec]/60 p-3.5">
          <p className="text-xs font-semibold text-stone-900">
            Confirm order summary
          </p>
          <p className="text-xs text-stone-700">
            <strong>₹{preview.total_amount}</strong> · {preview.item_count} item(s) ·
            ETA ~{preview.eta_minutes} min
          </p>
          <p className="text-xs text-stone-600">
            Deliver to: {preview.delivery_address}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setPreview(null)}
              className="min-h-10 flex-1 rounded-xl border border-stone-300 bg-white text-xs font-medium text-stone-700"
            >
              Edit cart
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleConfirm(preview.confirmation_id)}
              className="min-h-10 flex-1 rounded-xl bg-[#c84b31] px-3 text-xs font-semibold text-white hover:bg-[#b03f27]"
            >
              {busy ? "Checking…" : `Confirm ₹${preview.total_amount}`}
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={busy || !cart.safety_receipt.eligible}
          onClick={() => void handlePreview()}
          className="min-h-12 w-full rounded-xl bg-[#c84b31] px-4 text-sm font-semibold text-white transition hover:bg-[#b03f27] disabled:opacity-50"
        >
          {busy ? "Validating…" : `Preview Order · ₹${cart.total_amount}`}
        </button>
      )}
    </section>
  );
}
