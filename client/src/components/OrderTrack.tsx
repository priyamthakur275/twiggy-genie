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
    <p className="num text-soft">
      {seconds > 0 ? `Next step in ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Moving to the next step…"}
    </p>
  );
}

/** The five steps of one order. It moves by itself, because the server pushes each change. */
export function OrderTrack({ order }: { order: OrderData }) {
  const reached = STAGES.findIndex(([status]) => status === order.status);
  return (
    <div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <p role="status" className="text-lg font-bold">
          {STATUS_TEXT[order.status]}
        </p>
        {order.next_stage_at && <NextStep at={order.next_stage_at} />}
      </div>
      {reached >= 0 && (
        <ol className="mt-4 grid grid-cols-5">
          {STAGES.map(([status, label, Icon], i) => {
            const done = i <= reached;
            const current = i === reached && order.status !== "DELIVERED";
            return (
              <li key={status} aria-current={current ? "step" : undefined} className="relative text-center">
                {i > 0 && (
                  <span aria-hidden="true" className="absolute top-[1.1rem] right-1/2 h-1 w-full bg-line">
                    <span className={`block h-full origin-left bg-leaf transition-transform duration-700 ${done ? "" : "scale-x-0"}`} />
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 mx-auto flex h-10 w-10 items-center justify-center rounded-full ${
                    current ? "pop bg-turmeric ring-4 ring-leaf" : done ? "bg-leaf text-white" : "bg-line text-soft"
                  }`}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <span className={`mt-2 block text-sm leading-tight sm:text-base ${done ? "font-semibold" : "text-soft"}`}>{label}</span>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
