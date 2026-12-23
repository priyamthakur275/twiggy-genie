import type { ReactNode } from "react";
import { Flame } from "lucide-react";
import type { Allergen, Diet } from "@twiggy/shared";

export const CUISINES = [
  "Biryani", "Chinese", "Desserts", "Healthy", "North Indian", "Seafood", "South Indian", "Street Food",
];

export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;

export const DIET_NAMES: Record<Diet, string> = {
  veg: "Vegetarian",
  jain: "Jain",
  eggetarian: "Eggetarian",
  nonveg: "Non-veg",
};

export const allergenName = (allergen: Allergen) => allergen.replace("_", " ");

export const primaryButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg bg-leaf px-4 font-semibold text-white hover:bg-leaf-dark disabled:cursor-not-allowed disabled:opacity-50";
export const orderButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-lg bg-ink px-4 font-semibold text-turmeric hover:bg-leaf-dark disabled:cursor-not-allowed disabled:opacity-50";
export const quietButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-line bg-white px-4 font-medium text-ink hover:border-leaf disabled:cursor-not-allowed disabled:opacity-50";
/** A filter that is on or off. */
export const chip = (on: boolean) =>
  `min-h-11 shrink-0 rounded-full border px-4 font-medium ${on ? "border-leaf bg-leaf text-white" : "border-line bg-white hover:border-leaf"}`;
export const field =
  "min-h-12 w-full rounded-lg border border-line bg-white px-3 text-ink placeholder:text-soft hover:border-leaf";

/** The mark on every Indian food packet: green dot for veg, brown triangle for non-veg. */
export function VegMark({ type }: { type: "veg" | "egg" | "nonveg" }) {
  const color = { veg: "text-veg", egg: "text-amber-700", nonveg: "text-nonveg" }[type];
  const label = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" }[type];
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={`h-4 w-4 shrink-0 ${color}`}>
      <rect x="1" y="1" width="14" height="14" rx="1.5" fill="#fff" stroke="currentColor" strokeWidth="1.8" />
      {type === "nonveg" ? (
        <path d="M8 4.2 12 11.4H4z" fill="currentColor" />
      ) : (
        <circle cx="8" cy="8" r="3.4" fill="currentColor" />
      )}
    </svg>
  );
}

export function Spice({ level }: { level: number }) {
  if (level < 1) return <span>Not spicy</span>;
  return (
    <span role="img" aria-label={`Spice level ${level} of 5`} className="inline-flex text-chilli">
      {Array.from({ length: level }, (_, i) => (
        <Flame key={i} aria-hidden="true" className="-mr-0.5 h-3.5 w-3.5 fill-current" />
      ))}
    </span>
  );
}

export function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return (
    <div
      role={tone === "error" ? "alert" : "note"}
      className={`rounded-lg border-l-4 px-3 py-2 text-[0.95rem] ${
        tone === "error" ? "border-chilli bg-red-50 text-red-950" : "border-turmeric bg-amber-50 text-ink"
      }`}
    >
      {children}
    </div>
  );
}

function bold(text: string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) =>
    /^(\*\*|`)/.test(part) ? (
      <strong key={i} className="font-semibold">
        {part.replace(/^(\*\*|`)|(\*\*|`)$/g, "")}
      </strong>
    ) : (
      part.replace(/\*([^*]+)\*/g, "$1")
    )
  );
}

/** Shows the bold text and lists that models write. It never inserts HTML, so replies stay plain text. */
export function RichText({ text }: { text: string }) {
  return (
    <div className="space-y-1.5 break-words">
      {text
        .split("\n")
        .filter((line) => line.trim())
        .map((line, i) => {
          const item = line.match(/^(\s*)([-*•]|\d+\.)\s+(.*)$/);
          if (!item) return <p key={i}>{bold(line.replace(/^#+\s*/, ""))}</p>;
          return (
            <p key={i} className={`flex gap-2 ${item[1] ? "ml-5" : ""}`}>
              <span aria-hidden="true" className="num shrink-0 text-soft">
                {/\d/.test(item[2]!) ? item[2] : "•"}
              </span>
              <span className="min-w-0">{bold(item[3]!)}</span>
            </p>
          );
        })}
    </div>
  );
}
