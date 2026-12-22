import React, { useRef, useState } from "react";
import { PackageCheck, RefreshCw } from "lucide-react";
import { api, ApiError, type OrderData } from "../api";

interface OrdersPanelProps {
  orders: OrderData[];
  onOrdersChanged: () => void;
  onAnnounce: (msg: string) => void;
}

const STAGES = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export function OrdersPanel({
  orders,
  onOrdersChanged,
  onAnnounce,
}: OrdersPanelProps) {
  const [refreshing, setRefreshing] = useState(false);
  const [cancelTarget, setCancelTarget] = useState<OrderData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cancelDialogRef = useRef<HTMLDialogElement>(null);

  async function handleRefresh() {
    setRefreshing(true);
    setError(null);
    try {
      await onOrdersChanged();
      onAnnounce("Order statuses refreshed.");
    } finally {
      setRefreshing(false);
    }
  }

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

  return (
    <section
      aria-label="Orders"
      className="space-y-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-stone-900">Your Orders</h2>
        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={refreshing}
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-stone-200 px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800"
        >
          {error}
        </div>
      )}

      {orders.length === 0 ? (
        <div className="py-6 text-center">
          <PackageCheck
            className="mx-auto h-8 w-8 text-stone-300"
            aria-hidden="true"
          />
          <p className="mt-2 text-xs text-stone-500">
            No orders placed yet. Confirm a cart preview to track delivery here.
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {orders.map((order) => {
            const idx = STAGES.indexOf(
              order.status as (typeof STAGES)[number]
            );
            return (
              <li
                key={order.order_id}
                className="rounded-xl border border-stone-200 bg-stone-50/70 p-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-stone-900">
                      {order.order_id} · {order.restaurant_name}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      ₹{order.total_amount} · ETA ~{order.eta_minutes}m ·{" "}
                      {order.delivery_address}
                    </p>
                  </div>
                  <span
                    className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                      order.status === "CANCELLED"
                        ? "bg-red-100 text-red-800"
                        : order.status === "DELIVERED"
                          ? "bg-emerald-100 text-emerald-800"
                          : "bg-amber-100 text-amber-900"
                    }`}
                  >
                    {order.status.replaceAll("_", " ")}
                  </span>
                </div>

                {order.status !== "CANCELLED" && (
                  <div
                    className="mt-2.5 grid grid-cols-5 gap-1"
                    aria-label={`Order progress: ${order.status}`}
                  >
                    {STAGES.map((stage, i) => (
                      <div
                        key={stage}
                        title={stage.replaceAll("_", " ")}
                        className={`h-1.5 rounded-full ${
                          i <= idx ? "bg-[#c84b31]" : "bg-stone-200"
                        }`}
                      />
                    ))}
                  </div>
                )}

                <ul className="mt-2 space-y-0.5 text-[11px] text-stone-600">
                  {order.items.map((item) => (
                    <li key={item.dish_id}>
                      {item.quantity}× {item.name} (₹{item.line_total})
                    </li>
                  ))}
                </ul>

                {order.cancellable && (
                  <button
                    type="button"
                    onClick={() => openCancel(order)}
                    className="mt-2.5 min-h-9 w-full rounded-lg border border-red-200 bg-white text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Cancel order
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <dialog
        ref={cancelDialogRef}
        aria-labelledby="cancel-dialog-title"
        className="m-auto w-[min(92vw,24rem)] rounded-2xl border border-stone-200 bg-white p-5 text-stone-900 shadow-xl"
      >
        <h1 id="cancel-dialog-title" className="text-base font-semibold">
          Cancel this order?
        </h1>
        <p className="mt-1.5 text-sm text-stone-600">
          Order {cancelTarget?.order_id} will be permanently cancelled and will
          not be delivered.
        </p>
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            autoFocus
            onClick={() => cancelDialogRef.current?.close()}
            className="min-h-10 rounded-xl border border-stone-300 px-4 text-sm font-medium text-stone-700"
          >
            Keep order
          </button>
          <button
            type="button"
            onClick={() => void confirmCancel()}
            className="min-h-10 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700"
          >
            Cancel order
          </button>
        </div>
      </dialog>
    </section>
  );
}
