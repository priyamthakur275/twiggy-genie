import { MapPin, ShieldCheck } from "lucide-react";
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

/** Elevated pure-white Checks passed / Needs confirmation card popping sharply against the Obsidian dock. */
export function OrderSummary({ order, expiresAt, warnings, onYes, onChange }: OrderSummaryProps) {
  const verified = order.safety_receipt.eligible && !warnings;
  return (
    <section
      aria-label="Order summary"
      className="max-w-xl overflow-hidden rounded-2xl border border-line bg-white text-ink shadow-[0_14px_40px_rgba(0,0,0,0.42)]"
    >
      <div className={`flex items-center justify-between gap-2 border-b px-4 py-2 text-xs font-bold sm:px-5 ${verified ? "border-emerald-200 bg-jain-bg text-jain" : "border-red-200 bg-red-50 text-red-900"}`}>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          {verified ? "Checks passed" : "Needs confirmation"}
        </span>
        <span className="num font-semibold">{order.item_count} {order.item_count === 1 ? "item" : "items"}</span>
      </div>

      <div className="flex items-start justify-between gap-3 border-b border-dashed border-line px-4 py-3 sm:px-5">
        <div className="min-w-0">
          <p className="micro-label text-muted">Order preview</p>
          <h2 className="sign mt-0.5 truncate text-lg text-ink sm:text-xl">{order.restaurant?.name}</h2>
        </div>
        {order.eta_minutes !== null && (
          <p className="num shrink-0 rounded-full border border-line bg-ivory px-2.5 py-1 text-xs font-bold text-ink">
            About {order.eta_minutes} min
          </p>
        )}
      </div>

      <div className="px-4 py-3 sm:px-5 sm:py-3.5">
        <ul className="divide-y divide-dashed divide-line">
          {order.items.map((item) => (
            <li key={item.dish_id} className="num flex items-start gap-2.5 py-2">
              <span className="mt-1">
                <VegMark type={item.veg_type} />
              </span>
              <span className="min-w-0 flex-1 text-sm leading-snug text-ink sm:text-[0.95rem]">
                <strong className="font-bold">{item.quantity} ×</strong> {item.name}
              </span>
              <span className="text-sm font-bold text-ink sm:text-[0.95rem]">{rupees(item.line_total)}</span>
            </li>
          ))}
        </ul>

        <div className="mt-2.5 flex items-baseline justify-between gap-3 border-t border-dashed border-line pt-2.5">
          <span className="text-sm font-medium text-ink">
            Total <span className="text-soft">· no delivery fee or tax</span>
          </span>
          <strong className="sign num text-2xl text-ink">{rupees(order.total_amount)}</strong>
        </div>

        <p className="mt-2 flex gap-2 text-xs text-soft sm:text-sm">
          <MapPin aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-leaf" />
          <span className="min-w-0 break-words">{order.delivery_address}</span>
        </p>

        <div className="mt-3 space-y-2 border-t border-dashed border-line pt-3">
          <SafetyChecks order={order} />
          <p className="text-[0.72rem] leading-tight text-soft">Checked against listed ingredients.</p>
          {warnings ? (
            <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-red-950">
              <p className="text-sm font-bold">Not ordered yet. Please confirm once more.</p>
              <p className="num mt-0.5 text-xs">{readableRupees(warnings.join(" "))}</p>
            </div>
          ) : (
            <TwoYeses order={order} />
          )}
          <HeldFor until={expiresAt} />
          <div className="grid gap-2 pt-0.5">
            <button type="button" className={`${orderButton} min-h-11 w-full text-sm sm:text-base`} onClick={onYes}>
              {warnings ? `Yes, I am sure. Pay ${rupees(order.total_amount)}` : `Yes, place order for ${rupees(order.total_amount)}`}
            </button>
            <button type="button" className={`${quietButton} min-h-10 w-full text-sm`} onClick={onChange}>
              Change something
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
