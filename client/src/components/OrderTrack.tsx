import { useEffect, useState } from "react";
import { Bike, ChefHat, House, ReceiptText, Store } from "lucide-react";
import type { OrderData } from "../api";

const STAGES = [
  ["PLACED", "Placed", ReceiptText],
  ["ACCEPTED", "Accepted", Store],
  ["PREPARING", "Cooking", ChefHat],
  ["OUT_FOR_DELIVERY", "On the way", Bike],
  ["DELIVERED", "Delivered", House],
] as const;

export const STATUS_TEXT: Record<OrderData["status"], string> = {
  PLACED: "Waiting for the restaurant to accept",
  ACCEPTED: "The restaurant has accepted your order",
  PREPARING: "Your food is being cooked",
  OUT_FOR_DELIVERY: "Your food is on the way",
  DELIVERED: "Delivered. Enjoy your meal!",
  CANCELLED: "This order was cancelled",
};

/** Counts down to the next step. Reads the clock only while an order is moving. */
function NextStep({ at }: { at: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((new Date(at).getTime() - now) / 1000));
  return (
    <p className="num rounded-full bg-leaf-pale px-2.5 py-1 text-xs font-bold text-leaf">
      {seconds > 0 ? `Next step in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Updating…"}
    </p>
  );
}

/** Crisp horizontal 5-step progress tracker pushed live by the server. */
export function OrderTrack({ order }: { order: OrderData }) {
  const reached = STAGES.findIndex(([status]) => status === order.status);
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p role="status" className="text-base font-bold text-ink">
          {STATUS_TEXT[order.status]}
        </p>
        {order.next_stage_at && <NextStep at={order.next_stage_at} />}
      </div>
      {reached >= 0 && (
        <ol className="mt-5 grid grid-cols-5">
          {STAGES.map(([status, label, Icon], i) => {
            const done = i <= reached;
            const current = i === reached && order.status !== "DELIVERED";
            return (
              <li key={status} aria-current={current ? "step" : undefined} className="relative px-0.5 text-center">
                {i > 0 && (
                  <span aria-hidden="true" className="absolute top-[1.15rem] right-1/2 h-1 w-full bg-line">
                    <span className={`block h-full origin-left bg-rating transition-transform duration-700 ${done ? "" : "scale-x-0"}`} />
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 mx-auto flex h-9 w-9 items-center justify-center rounded-full sm:h-10 sm:w-10 ${
                    current
                      ? "pop pulse-live bg-leaf text-white ring-4 ring-leaf-pale"
                      : done
                        ? "bg-rating text-white"
                        : "bg-steel text-soft"
                  }`}
                >
                  <Icon className="h-4 w-4 sm:h-5 sm:w-5" />
                </span>
                <span className={`mt-2 block text-[0.62rem] leading-tight sm:text-sm ${done ? "font-bold text-ink" : "text-soft"}`}>
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
