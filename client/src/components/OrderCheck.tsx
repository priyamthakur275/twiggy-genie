import { useEffect, useState } from "react";
import { AlertTriangle, Check, ChevronDown } from "lucide-react";
import type { CartData, PreviewData } from "../api";
import { rupees } from "./ui";

/** A cart, or the summary made from it. Both carry the same checks from the server. */
export type Checked = Pick<CartData, "item_count" | "total_amount" | "budget_limit" | "over_budget" | "requires_high_value_approval" | "eta_minutes" | "safety_receipt"> & {
  restaurant: { name: string } | null;
  high_value_threshold?: PreviewData["high_value_threshold"];
};

/** The server writes ₹2176. People read ₹2,176. */
export const readableRupees = (text: string) => text.replace(/₹(\d{4,})/g, (_, digits: string) => rupees(Number(digits)));

/** Plain wording for the checks. The checks themselves run on the server. */
function checkText(order: Checked, check: Checked["safety_receipt"]["checks"][number]): string {
  if (!check.passed) return check.key === "budget" ? `Over your usual ${rupees(order.budget_limit)}` : readableRupees(check.detail);
  const passed: Record<string, string> = {
    diet: "Every dish fits your diet",
    budget: `Within your usual ${rupees(order.budget_limit)}`,
    restaurant: `${order.restaurant?.name} is open`,
    eta: `Reaches you in about ${order.eta_minutes} min`,
    quantity: `${order.item_count} ${order.item_count === 1 ? "item" : "items"}, within the limit of 50 each`,
  };
  return passed[check.key] ?? check.detail;
}

/** What the server checked. A problem always shows. Passed checks expand cleanly. */
export function SafetyChecks({ order, unfolded = false }: { order: Checked; unfolded?: boolean }) {
  const checks = order.safety_receipt.checks.filter((c) => c.key !== "confirmation");
  const passed = checks.filter((c) => c.passed);
  const problems = checks.filter((c) => !c.passed);
  return (
    <div className="text-sm">
      {problems.map((check) => (
        <p key={check.key} className="mb-1.5 flex gap-2 font-semibold text-chilli">
          <AlertTriangle aria-label="Needs attention" className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{checkText(order, check)}</span>
        </p>
      ))}
      <details open={unfolded} className="group rounded-xl border border-emerald-200 bg-jain-bg px-3 py-2">
        <summary className="flex min-h-7 cursor-pointer list-none items-center gap-2 font-semibold text-jain [&::-webkit-details-marker]:hidden">
          <Check aria-hidden="true" className="h-4 w-4 shrink-0" strokeWidth={3} />
          {passed.length} safety {passed.length === 1 ? "check" : "checks"} passed
          <ChevronDown aria-hidden="true" className="ml-auto h-4 w-4 shrink-0 transition-transform group-open:rotate-180" />
        </summary>
        <ul className="mt-1.5 space-y-1 pl-6 text-ink">
          {passed.map((check) => (
            <li key={check.key}>{checkText(order, check)}</li>
          ))}
        </ul>
      </details>
    </div>
  );
}

/** Says before the first yes that this order asks for a second one, and why. */
export function TwoYeses({ order }: { order: Checked }) {
  const why = [
    order.over_budget && `over your usual ${rupees(order.budget_limit)}`,
    order.requires_high_value_approval && `above ${rupees(order.high_value_threshold ?? 2000)}`,
  ].filter(Boolean);
  if (why.length === 0) return null;
  return (
    <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-950">
      <strong>We will ask you twice.</strong> This order is {why.join(" and ")}.
    </p>
  );
}

/** Counts down the time a summary stays valid. The server decides; this only shows it. */
export function HeldFor({ until }: { until: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.floor((new Date(until).getTime() - now) / 1000));
  if (seconds === 0) return <p className="text-sm font-medium text-chilli">By this device's clock, this summary has run out. If the order is refused, make a new one.</p>;
  return (
    <p className="num text-xs font-medium text-soft">
      Checked and ready. This price holds for <strong className="text-ink">{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")}</strong>.
    </p>
  );
}

/** Sleek budget progress bar. */
export function BudgetBar({ order }: { order: Checked }) {
  if (order.budget_limit <= 0) return null;
  const part = Math.min(100, (order.total_amount / order.budget_limit) * 100);
  return (
    <div className="mt-3">
      <div aria-hidden="true" className="h-2 overflow-hidden rounded-full bg-steel">
        <div
          className={`h-full rounded-full transition-[width] duration-500 ${order.over_budget ? "bg-chilli" : "bg-veg"}`}
          style={{ width: `${part}%` }}
        />
      </div>
      <p className={`num mt-1.5 text-xs font-semibold ${order.over_budget ? "text-chilli" : "text-soft"}`}>
        {order.over_budget
          ? `${rupees(order.total_amount - order.budget_limit)} over your usual ${rupees(order.budget_limit)}`
          : `${rupees(order.budget_limit - order.total_amount)} left of your usual ${rupees(order.budget_limit)}`}
      </p>
    </div>
  );
}
