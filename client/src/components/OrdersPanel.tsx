import { useRef, useState } from "react";
import { api, ApiError, type OrderData } from "../api";
import { baseName, DishPic } from "./DishPic";
import { Genie } from "./Genie";
import { GenieStrip } from "./GenieStrip";
import { OrderTrack } from "./OrderTrack";
import { Notice, primaryButton, quietButton, rupees } from "./ui";

const PAST_SHOWN = 10;

const day = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

/** An order in progress already shows its number in the bar above, so `numbered` is off there. */
function OrderHead({ order, numbered = true }: { order: OrderData; numbered?: boolean }) {
  const names = [...new Set(order.items.map((i) => baseName(i.name)))].slice(0, 3);
  return (
    <div className="flex flex-wrap items-start gap-3">
      <span className="flex shrink-0 -space-x-8">
        {names.map((name) => (
          <DishPic key={name} name={name} restaurant={order.restaurant_name} className="h-14 w-14 rounded-xl ring-2 ring-white" />
        ))}
      </span>
      <div className="min-w-0 flex-1">
        <h4 className="text-base leading-tight font-bold text-ink sm:text-lg">{order.restaurant_name}</h4>
        <p className="num mt-0.5 text-xs text-soft">
          {day(order.placed_at)}
          {numbered && <> · <span className="whitespace-nowrap">{order.order_id}</span></>}
        </p>
        <p className="mt-1 text-sm leading-snug text-ink">{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
      </div>
      <p className="num shrink-0 text-base font-extrabold text-ink sm:text-lg">{rupees(order.total_amount)}</p>
    </div>
  );
}

function Bill({ order }: { order: OrderData }) {
  return (
    <details>
      <summary className="min-h-9 cursor-pointer py-1 text-sm font-semibold text-leaf hover:text-leaf-dark">Bill and address</summary>
      <ul className="num mt-1 space-y-1 text-sm text-ink">
        {order.items.map((i) => (
          <li key={i.dish_id} className="flex justify-between gap-4">
            <span>
              {i.quantity} × {i.name} at {rupees(i.unit_price)}
            </span>
            <span className="font-semibold">{rupees(i.line_total)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-4 border-t border-line pt-1.5 font-bold">
          <span>Total, no delivery fee or tax</span>
          <span>{rupees(order.total_amount)}</span>
        </li>
      </ul>
      <p className="mt-1.5 text-xs text-soft">
        {order.status === "DELIVERED" ? "Delivered to" : "For"} {order.delivery_address}
      </p>
    </details>
  );
}

interface OrdersPanelProps {
  onAskGenie: (message: string) => void;
  asks: string[];
  orders: OrderData[];
  onReorder: (order: OrderData) => void;
  onOrdersChanged: () => void;
  onAnnounce: (msg: string) => void;
  onBrowse: () => void;
}

export function OrdersPanel({
  orders,
  onReorder,
  onOrdersChanged,
  onAnnounce,
  onBrowse,
  onAskGenie,
  asks,
}: OrdersPanelProps) {
  const [cancelTarget, setCancelTarget] = useState<OrderData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  function openCancel(order: OrderData) {
    setCancelTarget(order);
    cancelDialogRef.current?.showModal();
  }

  async function confirmCancel() {
    if (!cancelTarget) return;
    setError(null);
    try {
      await api.cancelOrder(cancelTarget.order_id, "Cancelled from web app");
      onAnnounce(`Order ${cancelTarget.order_id} cancelled.`);
      cancelDialogRef.current?.close();
      setCancelTarget(null);
      await onOrdersChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not cancel this order.");
      cancelDialogRef.current?.close();
    }
  }

  const isPast = (o: OrderData) => o.status === "DELIVERED" || o.status === "CANCELLED";
  const moving = orders.filter((o) => !isPast(o));
  const past = orders.filter(isPast);

  return (
    <section aria-labelledby="orders-title" className="mx-auto max-w-5xl">
      <h2 id="orders-title" className="sign text-2xl sm:text-[2.2rem]">
        Your orders
      </h2>
      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {orders.length === 0 && (
        <div className="mnc-shadow-sm mt-6 flex flex-col items-center rounded-3xl border border-line bg-white px-5 py-12 text-center">
          <Genie className="h-14 w-14" />
          <p className="mt-4 max-w-[46ch] text-base text-soft">
            Nothing here yet. When you place an order, you can track it live from kitchen to doorstep.
          </p>
          <button type="button" onClick={onBrowse} className={`${primaryButton} mt-5 min-h-11 px-6`}>
            Find something to eat
          </button>
        </div>
      )}

      {moving.length > 0 && (
        <section aria-labelledby="moving-title" className="mt-5">
          <h3 id="moving-title" className="sign text-lg sm:text-xl">
            In progress
          </h3>
          <ul className="mt-3 space-y-5">
            {moving.map((order) => (
              <li key={order.order_id} className="mnc-card overflow-hidden rounded-2xl border border-line border-t-[3px] border-t-brand-bright bg-white">
                <div className="flex flex-wrap items-center justify-between gap-2 bg-obsidian px-5 py-2.5 text-white">
                  <span className="micro-label inline-flex items-center gap-2 text-emerald-300">
                    <span aria-hidden="true" className="pulse-live h-2 w-2 rounded-full bg-emerald-400" />
                    Live order updates
                  </span>
                  <span className="num flex items-center gap-2 text-xs text-stone-200">
                    <code className="rounded bg-white/10 px-2 py-0.5 font-mono font-semibold text-white">{order.order_id}</code>
                    <span className="hidden sm:inline">~{order.eta_minutes} min est.</span>
                  </span>
                </div>
                <div className="p-5 sm:p-6">
                  <OrderHead order={order} numbered={false} />
                  <div className="mt-5 border-t border-dashed border-line pt-5">
                    <OrderTrack order={order} />
                  </div>
                  <p className="num mt-4 text-xs text-soft">
                    Simulated demo lifecycle — a real delivery to {order.delivery_address} would take about {order.eta_minutes} min.
                  </p>
                  <div className="mt-3 flex items-start justify-between gap-4 border-t border-dashed border-line pt-3">
                    <div className="min-w-0 flex-1">
                      <Bill order={order} />
                    </div>
                    {order.cancellable && (
                      <button
                        type="button"
                        onClick={() => openCancel(order)}
                        className="min-h-10 shrink-0 rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-chilli hover:border-chilli hover:bg-red-50"
                      >
                        Cancel order
                      </button>
                    )}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {orders.length > 0 && (
        <div className="mt-6">
          <GenieStrip
            mood={moving.length > 0 ? "happy" : "ready"}
            title={moving.length > 0 ? "I am watching your order." : "Hungry again?"}
            asks={asks}
            placeholder={moving.length > 0 ? "Ask about your order" : "Order the same as last time"}
            onAsk={onAskGenie}
          />
        </div>
      )}

      {past.length > 0 && (
        <section aria-labelledby="past-title" className="mt-9">
          <h3 id="past-title" className="sign text-lg sm:text-xl">
            Past orders
          </h3>
          <ul className="mt-3 grid items-start gap-4 xl:grid-cols-2">
            {past.slice(0, showAll ? undefined : PAST_SHOWN).map((order) => (
              <li key={order.order_id} className="mnc-shadow-sm rounded-2xl border border-line bg-white p-4">
                <OrderHead order={order} />
                <div className="mt-2.5 border-t border-line pt-2.5">
                  <Bill order={order} />
                  <div className="mt-2 flex items-center justify-between gap-4">
                    <span
                      className={`inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold ${
                        order.status === "CANCELLED"
                          ? "bg-red-50 text-chilli"
                          : "bg-jain-bg text-jain"
                      }`}
                    >
                      {order.status === "CANCELLED" ? "Cancelled" : "Delivered"}
                    </span>
                    <button
                      type="button"
                      aria-label={`Reorder ${order.order_id} from ${order.restaurant_name}`}
                      onClick={() => onReorder(order)}
                      className="inline-flex min-h-10 items-center justify-center rounded-xl border border-leaf/40 bg-white px-4 text-sm font-bold text-leaf hover:border-leaf hover:bg-leaf-pale"
                    >
                      Reorder
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {past.length > PAST_SHOWN && !showAll && (
            <button type="button" onClick={() => setShowAll(true)} className={`${quietButton} mt-5`}>
              Show {past.length - PAST_SHOWN} older {past.length - PAST_SHOWN === 1 ? "order" : "orders"}
            </button>
          )}
        </section>
      )}

      <dialog ref={cancelDialogRef} aria-labelledby="cancel-dialog-title" className="m-auto w-[min(92vw,26rem)] rounded-2xl border border-line bg-white p-6 text-ink">
        <h2 id="cancel-dialog-title" className="sign text-xl">
          Cancel this order?
        </h2>
        <p className="mt-2 text-sm text-soft">
          {cancelTarget?.restaurant_name} will stop preparing order {cancelTarget?.order_id}. You cannot undo this.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => cancelDialogRef.current?.close()} className={quietButton}>
            Keep order
          </button>
          <button
            type="button"
            onClick={() => void confirmCancel()}
            className="min-h-11 rounded-xl bg-chilli px-4 text-sm font-semibold text-white hover:bg-red-900"
          >
            Cancel order
          </button>
        </div>
      </dialog>
    </section>
  );
}
