import { MapPin } from "lucide-react";
import type { CartData, PreviewData } from "../api";
import { HeldFor, readableRupees, SafetyChecks, TwoYeses } from "./OrderCheck";
import { orderButton, quietButton, rupees, VegMark } from "./ui";

interface OrderSummaryProps {
  /** The summary itself, or the cart when Genie asks for the second yes. */
  order: PreviewData | CartData;
  expiresAt: string;
  /** Set when the first yes was given and a second one is needed. */
  warnings?: string[];
  onYes: () => void;
  onChange: () => void;
}

/** What Genie is about to order, in full, with the one button that orders it. */
export function OrderSummary({ order, expiresAt, warnings, onYes, onChange }: OrderSummaryProps) {
  return (
    <section aria-label="Order summary" className="slip max-w-xl px-4 pt-4 sm:px-5">
      <div className="flex items-start justify-between gap-3">
        <h2 className="sign min-w-0 text-xl sm:text-2xl">{order.restaurant?.name}</h2>
        {order.eta_minutes !== null && <p className="num shrink-0 pt-0.5 font-semibold">About {order.eta_minutes} min</p>}
      </div>
      <ul className="slip-rule mt-3">
        {order.items.map((item) => (
          <li key={item.dish_id} className="num flex items-start gap-2.5 border-b border-slip-line py-2">
            <span className="mt-1">
              <VegMark type={item.veg_type} />
            </span>
            <span className="min-w-0 flex-1 leading-snug">
              <strong>{item.quantity} ×</strong> {item.name}
            </span>
            <span className="font-semibold">{rupees(item.line_total)}</span>
          </li>
        ))}
      </ul>
      <p className="num mt-3 flex items-baseline justify-between gap-3">
        <span>
          Total <span className="text-[0.95rem] text-soft">no delivery fee or tax</span>
        </span>
        <strong className="sign text-2xl">{rupees(order.total_amount)}</strong>
      </p>
      <p className="mt-1.5 flex gap-2">
        <MapPin aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-leaf" />
        <span className="min-w-0 break-words">{order.delivery_address}</span>
      </p>
      <div className="slip-rule mt-3 space-y-2.5 pt-2.5">
        <SafetyChecks order={order} />
        {warnings ? (
          <div role="alert" className="rounded-lg border-l-4 border-chilli bg-white px-3 py-2">
            <p className="font-bold">Not ordered yet. Please confirm once more.</p>
            <p className="num text-[0.95rem]">{readableRupees(warnings.join(" "))}</p>
          </div>
        ) : (
          <TwoYeses order={order} />
        )}
        <HeldFor until={expiresAt} />
        <div className="grid gap-2 sm:grid-cols-[1fr_auto]">
          <button type="button" className={`${orderButton} text-lg`} onClick={onYes}>
            {warnings ? `Yes, I am sure. Pay ${rupees(order.total_amount)}` : `Yes, place order for ${rupees(order.total_amount)}`}
          </button>
          <button type="button" className={`${quietButton} min-h-12`} onClick={onChange}>
            Change something
          </button>
        </div>
      </div>
    </section>
  );
}
