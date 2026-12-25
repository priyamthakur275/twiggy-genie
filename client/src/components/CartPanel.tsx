import { useEffect, useRef, useState } from "react";
import { ORDER_PENDING_TEXT, placeOrderProblem } from "@twiggy/shared";
import { MapPin, Minus, Plus, Trash2 } from "lucide-react";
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

  // Focus moves to the summary, not to its button, so a held Enter key cannot place the order.
  const summary = useRef<HTMLDivElement>(null);
  const waitingFor = (secondStep ?? preview)?.confirmation_id;
  useEffect(() => {
    if (!waitingFor) return;
    summary.current?.focus({ preventScroll: true });
    // Centred, because on a phone the bottom bar covers the last lines of the page.
    summary.current?.scrollIntoView({ block: "center" });
  }, [waitingFor]);

  // After the summary is closed, the keyboard goes back to the button that opened it.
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

  // Genie can change the cart while a summary is open. An old summary must not stay on screen.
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
        <h2 className="sign text-2xl">Your order slip</h2>
        <p className="mt-2 max-w-[34ch]">It is empty. Ask Genie for something, or pick a dish from a restaurant.</p>
        <div aria-hidden="true" className="slip-rule mt-6 space-y-7 pt-7 pb-4">
          <div className="slip-rule" />
          <div className="slip-rule" />
        </div>
      </section>
    );
  }

  const waiting = secondStep ?? preview;
  const stepper = "flex h-9 w-9 items-center justify-center rounded-md hover:bg-turmeric aria-disabled:opacity-50";

  return (
    <section aria-label="Your cart" className="slip px-5 pt-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="sign text-2xl">{cart.restaurant?.name}</h2>
          <p className="num mt-1">
            {cart.eta_minutes ? `Arrives in about ${cart.eta_minutes} min` : cart.restaurant?.cuisine}
          </p>
        </div>
        <button type="button" onClick={handleClear} disabled={busy} className="min-h-10 shrink-0 font-medium underline underline-offset-4">
          Clear
        </button>
      </div>

      <ul className="slip-rule mt-4">
        {cart.items.map((item) => (
          <li key={item.dish_id} className="flex items-center gap-2.5 border-b border-slip-line py-2">
            <VegMark type={item.veg_type} />
            {/* A new number lights up this part only, so the buttons stay and keep the focus. */}
            <div key={item.quantity} className="written min-w-0 flex-1 rounded">
              <p className="leading-tight font-semibold">{item.name}</p>
              <p className="num text-[0.95rem]">
                {rupees(item.line_total)}
                {item.quantity > 1 && <span className="text-soft"> ({rupees(item.unit_price)} each)</span>}
              </p>
            </div>
            <div className="num flex shrink-0 items-center font-semibold">
              <button
                type="button"
                aria-disabled={busy}
                aria-label={item.quantity === 1 ? `Remove ${item.name}` : `One less ${item.name}`}
                onClick={() => void updateQty(item.dish_id, item.quantity - 1)}
                className={stepper}
              >
                {item.quantity === 1 ? <Trash2 aria-hidden="true" className="h-4 w-4" /> : <Minus aria-hidden="true" className="h-4 w-4" />}
              </button>
              <span className="w-6 text-center" aria-label={`Quantity ${item.quantity}`}>
                {item.quantity}
              </span>
              <button
                type="button"
                aria-disabled={busy}
                aria-label={`One more ${item.name}`}
                onClick={() => void updateQty(item.dish_id, item.quantity + 1)}
                className={stepper}
              >
                <Plus aria-hidden="true" className="h-4 w-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>

      <p className="num mt-4 flex items-baseline justify-between">
        <span>Total</span>
        <strong className="sign text-3xl">{rupees(cart.total_amount)}</strong>
      </p>
      <p className="text-[0.95rem]">No delivery fee or tax added.</p>
      <BudgetBar order={cart} />
      <p className="mt-2.5 flex gap-2">
        <MapPin aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-leaf" />
        <span className="min-w-0 break-words">{cart.delivery_address}</span>
      </p>

      <div className="slip-rule mt-4 pt-3">
        <SafetyChecks order={preview ?? cart} unfolded={roomy} />
      </div>

      <p className="mt-2 text-[0.95rem] text-soft">
        Allergies are checked against what each restaurant lists. If an allergy is serious, ask the restaurant too.
      </p>

      {/* On a short screen the slip scrolls, and this part stays in view, above the bottom bar on a phone. */}
      <div className="sticky bottom-[calc(5.9rem+env(safe-area-inset-bottom))] mt-2 space-y-2 bg-slip pt-2 lg:bottom-0 lg:-mb-6 lg:pb-6">
        {!secondStep && <TwoYeses order={preview ?? cart} />}
        {error && <Notice tone="error">{error}</Notice>}
        {secondStep && (
          <div role="alert" className="rounded-lg border-l-4 border-chilli bg-white px-3 py-2">
            <p className="font-bold">Not ordered yet. Please confirm once more.</p>
            <p className="num text-[0.95rem]">{readableRupees(secondStep.warnings.join(" "))}</p>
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
            <button type="button" disabled={busy} onClick={() => void handleConfirm(waiting.confirmation_id)} className={`${orderButton} w-full text-lg`}>
              {busy ? "Placing your order…" : `${secondStep ? "Yes, I am sure. Pay" : "Place order for"} ${rupees(waiting.total_amount)}`}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={keepEditing}
              className="min-h-11 w-full font-medium underline underline-offset-4"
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
            className={`${orderButton} w-full text-lg`}
          >
            {busy ? "Checking…" : "Review order"}
          </button>
        )}
      </div>
    </section>
  );
}
