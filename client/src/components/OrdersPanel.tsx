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

function OrderHead({ order }: { order: OrderData }) {
  const names = [...new Set(order.items.map((i) => baseName(i.name)))].slice(0, 3);
  return (
    <div className="flex items-start gap-4">
      <span className="flex shrink-0 -space-x-9">
        {names.map((name) => (
          <DishPic key={name} name={name} restaurant={order.restaurant_name} className="h-16 w-16 rounded-xl ring-2 ring-white" />
        ))}
      </span>
      <div className="min-w-0 flex-1">
        <h4 className="text-xl leading-tight font-bold">{order.restaurant_name}</h4>
        <p className="num text-[0.95rem] text-soft">
          {day(order.placed_at)}, <span className="whitespace-nowrap">{order.order_id}</span>
        </p>
        <p className="mt-1 leading-snug">{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
      </div>
      <p className="num text-xl font-bold">{rupees(order.total_amount)}</p>
    </div>
  );
}

function Bill({ order }: { order: OrderData }) {
  return (
    <details>
      <summary className="min-h-10 cursor-pointer py-1.5 font-semibold text-leaf">Bill and address</summary>
      <ul className="num mt-1 space-y-1">
        {order.items.map((i) => (
          <li key={i.dish_id} className="flex justify-between gap-4">
            <span>
              {i.quantity} × {i.name} at {rupees(i.unit_price)}
            </span>
            <span>{rupees(i.line_total)}</span>
          </li>
        ))}
        <li className="flex justify-between gap-4 border-t border-line pt-1 font-semibold">
          <span>Total, no delivery fee or tax</span>
          <span>{rupees(order.total_amount)}</span>
        </li>
      </ul>
      <p className="mt-1 text-soft">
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
      setError(
        err instanceof ApiError ? err.message : "Could not cancel this order."
      );
      cancelDialogRef.current?.close();
    }
  }

  const isPast = (o: OrderData) => o.status === "DELIVERED" || o.status === "CANCELLED";
  const moving = orders.filter((o) => !isPast(o));
  const past = orders.filter(isPast);

  return (
    <section aria-labelledby="orders-title" className="mx-auto max-w-5xl">
      <h2 id="orders-title" className="sign text-3xl sm:text-[2.6rem]">
        Your orders
      </h2>
      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {orders.length === 0 && (
        <div className="mt-6 flex flex-col items-center rounded-3xl bg-cream px-5 py-10 text-center">
          <Genie className="h-40 w-40" />
          <p className="mt-5 max-w-[48ch] text-lg">
            Nothing here yet. When you place an order, you can watch it move from the kitchen to your door.
          </p>
          <button type="button" onClick={onBrowse} className={`${primaryButton} mt-5 min-h-12 px-6 text-lg`}>
            Find something to eat
          </button>
        </div>
      )}

      {moving.length > 0 && (
        <section aria-labelledby="moving-title" className="mt-5">
          <h3 id="moving-title" className="sign text-2xl">
            In progress
          </h3>
          <ul className="mt-3 space-y-5">
            {moving.map((order) => (
              <li key={order.order_id} className="rounded-2xl border-2 border-leaf bg-white p-4 sm:p-6">
                <OrderHead order={order} />
                <div className="mt-6">
                  <OrderTrack order={order} />
                </div>
                <p className="num mt-4 text-[0.95rem] text-soft">
                  A real delivery to {order.delivery_address} would take about {order.eta_minutes} min. This demo moves faster.
                </p>
                <div className="mt-2 flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    <Bill order={order} />
                  </div>
                  {order.cancellable && (
                    <button type="button" onClick={() => openCancel(order)} className="min-h-11 shrink-0 rounded-lg border border-chilli/50 bg-white px-4 font-semibold text-chilli hover:border-chilli hover:bg-red-50">
                      Cancel order
                    </button>
                  )}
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
          <h3 id="past-title" className="sign text-2xl">
            Past orders
          </h3>
          <ul className="mt-3 grid items-start gap-4 xl:grid-cols-2">
            {past.slice(0, showAll ? undefined : PAST_SHOWN).map((order) => (
              <li key={order.order_id} className="rounded-2xl border border-line bg-white p-4">
                <OrderHead order={order} />
                <div className="mt-2">
                  <Bill order={order} />
                  <div className="mt-1 flex items-center justify-between gap-4">
                    <p className={`font-semibold ${order.status === "CANCELLED" ? "text-chilli" : "text-veg"}`}>
                      {order.status === "CANCELLED" ? "Cancelled" : "Delivered"}
                    </p>
                    <button type="button" aria-label={`Reorder ${order.order_id} from ${order.restaurant_name}`} onClick={() => onReorder(order)} className={quietButton}>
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

      <dialog ref={cancelDialogRef} aria-labelledby="cancel-dialog-title" className="m-auto w-[min(92vw,26rem)] rounded-xl bg-white p-6 text-ink">
        <h2 id="cancel-dialog-title" className="sign text-2xl">
          Cancel this order?
        </h2>
        <p className="mt-2 text-soft">
          {cancelTarget?.restaurant_name} will stop preparing order {cancelTarget?.order_id}. You cannot undo this.
        </p>
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" autoFocus onClick={() => cancelDialogRef.current?.close()} className={quietButton}>
            Keep order
          </button>
          <button
            type="button"
            onClick={() => void confirmCancel()}
            className="min-h-11 rounded-lg bg-chilli px-4 font-semibold text-white hover:bg-red-900"
          >
            Cancel order
          </button>
        </div>
      </dialog>
    </section>
  );
}
