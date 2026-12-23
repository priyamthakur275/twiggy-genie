import { Check } from "lucide-react";
import type { OrderData } from "../api";

const STAGES = [
  ["PLACED", "Placed"],
  ["ACCEPTED", "Accepted"],
  ["PREPARING", "Cooking"],
  ["OUT_FOR_DELIVERY", "On the way"],
  ["DELIVERED", "Delivered"],
] as const;

const NOW: Record<OrderData["status"], string> = {
  PLACED: "Waiting for the restaurant to accept",
  ACCEPTED: "The restaurant has accepted your order",
  PREPARING: "Your food is being cooked",
  OUT_FOR_DELIVERY: "Your food is on the way",
  DELIVERED: "Delivered. Enjoy your meal!",
  CANCELLED: "This order was cancelled",
};

/** The five steps of one order. It moves by itself, because the server pushes each change. */
export function OrderTrack({ order }: { order: OrderData }) {
  const reached = STAGES.findIndex(([status]) => status === order.status);
  return (
    <div>
      <p role="status" className="font-semibold">
        {NOW[order.status]}
      </p>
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
