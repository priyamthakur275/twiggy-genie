import { useEffect, useRef, useState } from "react";
import { ORDER_PENDING_TEXT, placeOrderProblem } from "@twiggy/shared";
import { MapPin, Minus, Plus, ShieldCheck, Trash2 } from "lucide-react";
import {
  api,
  ApiError,
  type CartData,
  type PlaceOrderResponse,
  type PreviewData,
} from "../api";
import { BudgetBar, HeldFor, readableRupees, SafetyChecks, TwoYeses } from "./OrderCheck";
import { Notice, orderButton, rupees, VegMark } from "./ui";

interface CartPanelProps {
  /** On the cart page of a computer there is room for every check. */
  roomy: boolean;
  cart: CartData | null;
  onCartChanged: (cart: CartData) => void;
  onOrderPlaced: (orderId: string) => void;
  /** The answer was lost, so nobody knows whether there is an order. */
  onOrderPending: (message: string) => void;
  onAnnounce: (msg: string) => void;
}

export function CartPanel({
  roomy,
  cart,
  onCartChanged,
  onOrderPlaced,
  onOrderPending,
  onAnnounce,
}: CartPanelProps) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewData | null>(null);
  const [secondStep, setSecondStep] = useState<
    Extract<PlaceOrderResponse, { placed: false }> | null
  >(null);

  const summary = useRef<HTMLDivElement>(null);
  const waitingFor = (secondStep ?? preview)?.confirmation_id;
  useEffect(() => {
    if (!waitingFor) return;
    summary.current?.focus({ preventScroll: true });
    summary.current?.scrollIntoView({ block: "center" });
  }, [waitingFor]);

  const review = useRef<HTMLButtonElement>(null);
  const goBack = useRef(false);
  useEffect(() => {
    if (!waitingFor && goBack.current) review.current?.focus({ preventScroll: true });
    goBack.current = false;
  }, [waitingFor]);

  function keepEditing() {
    goBack.current = true;
    setPreview(null);
    setSecondStep(null);
  }

  useEffect(() => {
    setPreview(null);
    setSecondStep(null);
  }, [cart?.version]);

  async function updateQty(dishId: string, nextQty: number) {
    if (busy) return;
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
      onAnnounce("Everything is checked. Press Place order to confirm.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not preview order.");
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
        onAnnounce("Not ordered yet. Please confirm once more.");
      } else {
        setPreview(null);
        setSecondStep(null);
        onOrderPlaced(res.order_id);
        onAnnounce(`Order ${res.order_id} placed.`);
      }
    } catch (err) {
      const problem = placeOrderProblem(err instanceof ApiError ? err : null);
      if (problem === ORDER_PENDING_TEXT) onOrderPending(problem);
      else setError(problem);
      setPreview(null);
      setSecondStep(null);
    } finally {
      setBusy(false);
    }
  }

  if (!cart || cart.items.length === 0) {
    return (
      <section aria-label="Your cart" className="slip px-5 pt-5">
        <h2 className="sign text-xl">Your bill</h2>
        <p className="mt-2 max-w-[34ch] text-sm text-soft">
          It is empty. Ask Genie for something, or add a dish from any restaurant.
        </p>
        <ul className="mt-4 space-y-2 border-t border-dashed border-line py-4 text-sm text-soft">
          {["Your diet and allergies are checked", "The full price is shown before you order", "Genie shows the summary and waits for your reply"].map((promise) => (
            <li key={promise} className="flex items-start gap-2">
              <ShieldCheck aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-jain" />
              {promise}
            </li>
          ))}
        </ul>
      </section>
    );
  }

  const waiting = secondStep ?? preview;
  const stepper = "flex h-8 w-8 items-center justify-center rounded-lg text-ink hover:bg-steel aria-disabled:opacity-50";
  const verified = cart.safety_receipt.eligible && !cart.over_budget && !cart.requires_high_value_approval;

  return (
    <section aria-label="Your cart" className="mnc-card rounded-2xl border border-black/[0.08] bg-white">
      <div className={`flex items-center justify-between gap-2 rounded-t-2xl border-b px-5 py-2 text-xs font-bold ${verified ? "border-emerald-200 bg-jain-bg text-jain" : "border-red-200 bg-red-50 text-red-900"}`}>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {!cart.safety_receipt.eligible ? "Needs attention" : verified ? "Checks passed" : "Needs two confirmations"}
        </span>
        <span className="num font-semibold">{cart.item_count} {cart.item_count === 1 ? "item" : "items"}</span>
      </div>
      <div className="px-5 pt-4 pb-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="micro-label text-muted">Order summary</p>
          <h2 className="sign mt-0.5 text-xl text-ink">{cart.restaurant?.name}</h2>
          <p className="num mt-0.5 text-xs text-soft">
            {cart.eta_minutes ? `Arrives in about ${cart.eta_minutes} min` : cart.restaurant?.cuisine}
          </p>
        </div>
        <button type="button" onClick={handleClear} disabled={busy} className="min-h-9 shrink-0 text-sm font-semibold text-soft underline underline-offset-4 hover:text-chilli">
          Clear
        </button>
      </div>

      <ul className="mt-4 divide-y divide-line border-t border-line">
        {cart.items.map((item) => (
          <li key={item.dish_id} className="flex items-center gap-2.5 py-3">
            <VegMark type={item.veg_type} />
            <div key={item.quantity} className="written min-w-0 flex-1 rounded-md px-1">
              <p className="text-sm leading-tight font-semibold text-ink">{item.name}</p>
              <p className="num text-xs text-soft">
                <strong className="font-bold text-ink">{rupees(item.line_total)}</strong>
                {item.quantity > 1 && ` (${rupees(item.unit_price)} each)`}
              </p>
            </div>
            <div className="num flex shrink-0 items-center rounded-lg border border-[#d4d5d9] bg-white font-extrabold shadow-[0_2px_6px_rgba(40,44,63,0.08)]">
              <button
                type="button"
                aria-disabled={busy}
                aria-label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
                onClick={() => void updateQty(item.dish_id, item.quantity - 1)}
                className={stepper}
              >
                {item.quantity === 1 ? <Trash2 aria-hidden="true" className="h-3.5 w-3.5 text-chilli" /> : <Minus aria-hidden="true" className="h-3.5 w-3.5" />}
              </button>
              <span className="w-6 text-center text-sm text-veg" aria-label={`Quantity ${item.quantity}`}>
                {item.quantity}
              </span>
              <button
                type="button"
                aria-disabled={busy}
                aria-label={`One more ${item.name}`}
                onClick={() => void updateQty(item.dish_id, item.quantity + 1)}
                className={stepper}
              >
                <Plus aria-hidden="true" className="h-3.5 w-3.5 text-veg" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <dl className="num mt-3 space-y-1.5 border-t border-dashed border-line pt-3 text-xs text-soft">
        <div className="flex justify-between">
          <dt>Item total</dt>
          <dd className="font-semibold text-ink">{rupees(cart.subtotal)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Delivery fee</dt>
          <dd className="font-semibold text-rating">{cart.delivery_fee === 0 ? "₹0" : rupees(cart.delivery_fee)}</dd>
        </div>
        <div className="flex justify-between">
          <dt>Taxes &amp; charges</dt>
          <dd className="font-semibold text-rating">{cart.tax_amount === 0 ? "₹0" : rupees(cart.tax_amount)}</dd>
        </div>
      </dl>
      <div className="mt-2.5 flex items-baseline justify-between border-t border-dashed border-line pt-2.5">
        <span className="text-sm font-semibold text-ink">To pay</span>
        <strong className="sign num text-2xl text-ink">{rupees(cart.total_amount)}</strong>
      </div>
      <BudgetBar order={cart} />
      <p className="mt-3 flex gap-2 text-sm text-soft">
        <MapPin aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-leaf" />
        <span className="min-w-0 break-words">{cart.delivery_address}</span>
      </p>

      <div className="mt-3.5 border-t border-line pt-3.5">
        <SafetyChecks order={preview ?? cart} unfolded={roomy} />
      </div>

      <p className="mt-2.5 text-xs text-soft">
        Allergies are checked against listed ingredients. If an allergy is severe, confirm with the restaurant too.
      </p>

      <div className="sticky bottom-[calc(6.75rem+env(safe-area-inset-bottom))] mt-3 space-y-2 rounded-b-2xl bg-white pt-2 pb-1 lg:bottom-0">
        {!secondStep && <TwoYeses order={preview ?? cart} />}
        {error && <Notice tone="error">{error}</Notice>}
        {secondStep && (
          <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-950">
            <p className="text-sm font-bold">Not ordered yet. Please confirm once more.</p>
            <p className="num text-xs">{readableRupees(secondStep.warnings.join(" "))}</p>
          </div>
        )}
        {waiting ? (
          <div
            ref={summary}
            role="group"
            aria-label="Confirm your order"
            tabIndex={-1}
            onKeyDown={(e) => e.key === "Escape" && !busy && keepEditing()}
            className="space-y-2 outline-none"
          >
            <HeldFor until={waiting.expires_at} />
            <button type="button" disabled={busy} onClick={() => void handleConfirm(waiting.confirmation_id)} className={`${orderButton} w-full text-base`}>
              {busy ? "Placing your order…" : `${secondStep ? "Yes, I am sure. Pay" : "Place order for"} ${rupees(waiting.total_amount)}`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={keepEditing}
              className="min-h-10 w-full text-sm font-semibold text-soft underline underline-offset-4 hover:text-ink"
            >
              Keep editing
            </button>
          </div>
        ) : (
          <button
            ref={review}
            type="button"
            disabled={busy || !cart.safety_receipt.eligible}
            onClick={() => void handlePreview()}
            className={`${orderButton} w-full text-base`}
          >
            {busy ? "Checking…" : "Review order"}
          </button>
        )}
      </div>
      </div>
    </section>
  );
}
