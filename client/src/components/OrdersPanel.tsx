import { useRef, useState } from "react";
import { api, ApiError, type OrderData } from "../api";
import { OrderTrack } from "./OrderTrack";
import { Notice, quietButton, rupees } from "./ui";

interface OrdersPanelProps {
  orders: OrderData[];
  onReorder: (order: OrderData) => void;
  onOrdersChanged: () => void;
  onAnnounce: (msg: string) => void;
}

export function OrdersPanel({
  orders,
  onReorder,
  onOrdersChanged,
  onAnnounce,
}: OrdersPanelProps) {
  const [cancelTarget, setCancelTarget] = useState<OrderData | null>(null);
  const [error, setError] = useState<string | null>(null);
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

  const day = (iso: string) =>
    new Date(iso).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

  return (
    <section aria-labelledby="orders-title" className="bg-white px-4 py-5 sm:px-7 sm:py-6 lg:rounded-xl">
      <h2 id="orders-title" className="sign text-3xl sm:text-4xl">
        Your orders
      </h2>
      {error && (
        <div className="mt-4">
          <Notice tone="error">{error}</Notice>
        </div>
      )}
      {orders.length === 0 ? (
        <p className="mt-3 max-w-[48ch] text-lg text-soft">
          Nothing here yet. When you place an order, you can watch it move from the kitchen to your door.
        </p>
      ) : (
        <ul className="mt-5 divide-y divide-line border-t border-line">
          {orders.map((order) => (
            <li key={order.order_id} className="py-5">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <h3 className="text-xl leading-tight font-bold">{order.restaurant_name}</h3>
                  <p className="num text-soft">
                    {day(order.placed_at)}, {order.order_id}
                  </p>
                </div>
                <p className="num text-xl font-bold">{rupees(order.total_amount)}</p>
              </div>
              <p className="mt-2">{order.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
              <details className="mt-1">
                <summary className="min-h-9 cursor-pointer py-1 font-medium text-leaf">Bill and address</summary>
                <ul className="num mt-1 max-w-xl space-y-1">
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
              {order.status === "DELIVERED" || order.status === "CANCELLED" ? (
                <div className="mt-2 flex items-center justify-between gap-3">
                  <p className={`font-semibold ${order.status === "CANCELLED" ? "text-chilli" : "text-veg"}`}>
                    {order.status === "CANCELLED" ? "Cancelled" : "Delivered"}
                  </p>
                  <button type="button" aria-label={`Reorder ${order.order_id} from ${order.restaurant_name}`} onClick={() => onReorder(order)} className={quietButton}>
                    Reorder
                  </button>
                </div>
              ) : (
                <div className="mt-4 max-w-xl">
                  <OrderTrack order={order} />
                  <p className="num mt-3 text-[0.95rem] text-soft">
                    A real delivery to {order.delivery_address} would take about {order.eta_minutes} min. This demo moves faster.
                  </p>
                </div>
              )}
              {order.cancellable && (
                <button type="button" onClick={() => openCancel(order)} className="mt-2 min-h-10 font-semibold text-chilli underline underline-offset-4">
                  Cancel order
                </button>
              )}
            </li>
          ))}
        </ul>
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
