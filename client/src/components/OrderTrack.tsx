import { useEffect, useState } from "react";
import { Check } from "lucide-react";
import type { OrderData } from "../api";

const STAGES = [
  ["PLACED", "Placed"],
  ["ACCEPTED", "Accepted"],
  ["PREPARING", "Cooking"],
  ["OUT_FOR_DELIVERY", "On the way"],
  ["DELIVERED", "Delivered"],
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
    <p className="num text-[0.95rem] text-soft">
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
        <p role="status" className="font-semibold">
          {STATUS_TEXT[order.status]}
        </p>
        {order.next_stage_at && <NextStep at={order.next_stage_at} />}
      </div>
      {reached >= 0 && (
        <ol className="mt-3 grid grid-cols-5">
          {STAGES.map(([status, label], i) => {
            const done = i <= reached;
            const current = i === reached && order.status !== "DELIVERED";
            return (
              <li key={status} aria-current={current ? "step" : undefined} className="relative text-center">
                {i > 0 && (
                  <span
                    aria-hidden="true"
                    className={`absolute top-2.5 right-1/2 h-1 w-full ${done ? "bg-leaf" : "bg-line"}`}
                  />
                )}
                <span
                  aria-hidden="true"
                  className={`relative z-10 mx-auto flex h-6 w-6 items-center justify-center rounded-full ${
                    current ? "bg-turmeric ring-4 ring-leaf" : done ? "bg-leaf text-white" : "bg-line"
                  }`}
                >
                  {done && !current && <Check className="h-4 w-4" strokeWidth={3} />}
                </span>
                <span className={`mt-1.5 block text-sm leading-tight ${done ? "font-medium" : "text-soft"}`}>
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
