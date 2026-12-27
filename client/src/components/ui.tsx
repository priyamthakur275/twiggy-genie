import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Flame, Star } from "lucide-react";
import type { Allergen, Diet } from "@twiggy/shared";
import { Genie } from "./Genie";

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
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-leaf px-4 font-semibold text-white shadow-sm hover:bg-leaf-dark disabled:cursor-not-allowed disabled:opacity-50";
export const orderButton =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-leaf px-5 font-bold text-white shadow-sm hover:bg-leaf-dark disabled:cursor-not-allowed disabled:opacity-50";
export const quietButton =
  "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-line bg-white px-4 font-semibold text-ink hover:border-ink/30 hover:bg-steel/60 disabled:cursor-not-allowed disabled:opacity-50";
/** A filter pill that is on or off. */
export const chip = (on: boolean) =>
  `min-h-10 shrink-0 rounded-full border px-3.5 text-[0.95rem] font-semibold ${on ? "border-ink bg-ink text-white" : "border-line bg-white text-ink hover:border-ink/35 hover:bg-steel"}`;
export const field =
  "min-h-12 w-full rounded-xl border border-line bg-white px-3.5 text-ink placeholder:text-soft hover:border-ink/35";

/** The width and side space that every page shares. */
export const page = "mx-auto w-full max-w-[82rem] px-4 sm:px-6 lg:px-8";

/** A dropdown that sits in a row of filter chips. It turns deep ink when active. */
export function PillSelect({ label, value, options, on, onChange }: { label: string; value: string; options: Array<[value: string, text: string]>; on: boolean; onChange: (value: string) => void }) {
  return (
    <span className="relative shrink-0">
      <select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} className={`${chip(on)} field-sizing-content appearance-none pr-9`}>
        {options.map(([v, text]) => (
          <option key={v} value={v} className="bg-white text-ink">
            {text}
          </option>
        ))}
      </select>
      <ChevronDown aria-hidden="true" className={`pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 ${on ? "text-white" : "text-soft"}`} />
    </span>
  );
}

export function Rating({ value }: { value: number }) {
  return (
    <span className="num inline-flex items-center gap-1 rounded-md bg-rating px-1.5 py-0.5 text-[0.875rem] leading-5 font-bold text-white">
      <span className="sr-only">Rated</span>
      {value}
      <Star aria-hidden="true" className="h-3 w-3 fill-current" />
    </span>
  );
}

/** A row of cards that slides sideways, by finger on a phone and by arrows on a computer. */
export function Rail({
  title,
  note,
  onSeeAll,
  seeAllLabel = "See all",
  children,
}: {
  title: string;
  note?: string;
  onSeeAll?: () => void;
  seeAllLabel?: string;
  children: ReactNode;
}) {
  const row = useRef<HTMLUListElement>(null);
  const [can, setCan] = useState({ back: false, on: false });

  useEffect(() => {
    const el = row.current;
    if (!el) return;
    const look = () => setCan({ back: el.scrollLeft > 4, on: el.scrollLeft + el.clientWidth < el.scrollWidth - 4 });
    look();
    const sizes = new ResizeObserver(look);
    sizes.observe(el);
    el.addEventListener("scroll", look, { passive: true });
    return () => {
      sizes.disconnect();
      el.removeEventListener("scroll", look);
    };
  }, [children]);

  const slide = (way: 1 | -1) => row.current?.scrollBy({ left: way * row.current.clientWidth * 0.8, behavior: "smooth" });
  const arrow = "flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-ink hover:bg-steel disabled:opacity-35 disabled:hover:bg-white";
  return (
    <section aria-label={title}>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <h3 className="sign text-xl sm:text-2xl">{title}</h3>
          {note && <p className="mt-0.5 text-[0.95rem] text-soft">{note}</p>}
        </div>
        {(onSeeAll || can.back || can.on) && (
          <div className="flex shrink-0 items-center gap-2">
            {onSeeAll && (
              <button
                type="button"
                onClick={onSeeAll}
                aria-label={`See all in ${title}`}
                className="inline-flex min-h-10 items-center gap-0.5 rounded-full px-2.5 text-sm font-bold text-leaf hover:bg-leaf-pale hover:text-leaf-dark"
              >
                {seeAllLabel}
                <ChevronRight aria-hidden="true" className="h-4 w-4" />
              </button>
            )}
            {(can.back || can.on) && (
              <div className="hidden shrink-0 gap-2 sm:flex">
                <button type="button" disabled={!can.back} onClick={() => slide(-1)} aria-label={`Back in ${title}`} className={arrow}>
                  <ChevronLeft aria-hidden="true" className="h-4 w-4" />
                </button>
                <button type="button" disabled={!can.on} onClick={() => slide(1)} aria-label={`More in ${title}`} className={arrow}>
                  <ChevronRight aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>
      <ul ref={row} className="no-bar relative -mx-4 mt-4 flex snap-x scroll-px-4 gap-4 overflow-x-auto px-4 pt-1 pb-3 sm:-mx-1 sm:scroll-px-1 sm:gap-5 sm:px-1">
        {children}
      </ul>
    </section>
  );
}

/** The mark on every Indian food packet: green dot for veg, amber dot for egg, red triangle for non-veg. */
export function VegMark({ type }: { type: "veg" | "egg" | "nonveg" }) {
  const color = { veg: "text-veg", egg: "text-amber-700", nonveg: "text-nonveg" }[type];
  const label = { veg: "Vegetarian", egg: "Contains egg", nonveg: "Non-vegetarian" }[type];
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label={label} className={`h-4 w-4 shrink-0 ${color}`}>
      <rect x="1" y="1" width="14" height="14" rx="2" fill="#fff" stroke="currentColor" strokeWidth="1.6" />
      {type === "nonveg" ? (
        <path d="M8 4.2 12 11.4H4z" fill="currentColor" />
      ) : (
        <circle cx="8" cy="8" r="3.4" fill="currentColor" />
      )}
    </svg>
  );
}

export function Spice({ level }: { level: number }) {
  if (level < 1) return <span>Mild</span>;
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
      className={`rounded-xl border px-3.5 py-2.5 text-[0.95rem] ${
        tone === "error" ? "border-red-200 bg-red-50 text-red-950" : "border-orange-200 bg-leaf-pale text-ink"
      }`}
    >
      {children}
    </div>
  );
}

/** Counts up to load something again: when the user asks, and when the connection comes back after a failure. */
export function useAgain(failed: boolean): [count: number, again: () => void] {
  const [count, setCount] = useState(0);
  const again = useCallback(() => setCount((c) => c + 1), []);
  useEffect(() => {
    if (!failed) return;
    window.addEventListener("online", again);
    return () => window.removeEventListener("online", again);
  }, [failed, again]);
  return [count, again];
}

/** In place of a page that could not be loaded. */
export function LoadFailed({ message, onAgain }: { message: string; onAgain: () => void }) {
  return (
    <div role="alert" className="mnc-shadow-sm flex flex-col items-start gap-4 rounded-2xl border border-line bg-white p-5 sm:flex-row sm:items-center">
      <Genie mood="sorry" className="h-12 w-12" />
      <p className="min-w-0 flex-1 text-base font-medium">{message}</p>
      <button type="button" onClick={onAgain} className={primaryButton}>
        Try again
      </button>
    </div>
  );
}

/** 5-bar CSS emerald-to-amber acoustic voice equalizer. */
export function VoiceEqualizer({ active = false, compact = false }: { active?: boolean; compact?: boolean }) {
  return (
    <span
      aria-hidden="true"
      data-active={active ? "true" : "false"}
      className={`voice-eq shrink-0 ${compact ? "!h-3" : ""}`}
    >
      <span className="voice-eq-bar" />
      <span className="voice-eq-bar" />
      <span className="voice-eq-bar" />
      <span className="voice-eq-bar" />
      <span className="voice-eq-bar" />
    </span>
  );
}

function bold(text: string, tone: "light" | "dark" = "light") {
  const strongClass = tone === "dark" ? "font-semibold text-white" : "font-semibold text-ink";
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/).map((part, i) =>
    /^(\*\*|`)/.test(part) ? (
      <strong key={i} className={strongClass}>
        {part.replace(/^(\*\*|`)|(\*\*|`)$/g, "")}
      </strong>
    ) : (
      part.replace(/\*([^*]+)\*/g, "$1")
    )
  );
}

/** Shows the bold text and lists that models write. It never inserts HTML, so replies stay plain text. */
export function RichText({ text, tone = "light" }: { text: string; tone?: "light" | "dark" }) {
  const bulletColor = tone === "dark" ? "text-stone-400" : "text-soft";
  return (
    <div className="space-y-1.5 break-words">
      {text
        .split("\n")
        .filter((line) => line.trim())
        .map((line, i) => {
          const item = line.match(/^(\s*)([-*•]|\d+\.)\s+(.*)$/);
          if (!item) return <p key={i}>{bold(line.replace(/^#+\s*/, ""), tone)}</p>;
          return (
            <p key={i} className={`flex gap-2 ${item[1] ? "ml-5" : ""}`}>
              <span aria-hidden="true" className={`num shrink-0 ${bulletColor}`}>
                {/\d/.test(item[2]!) ? item[2] : "•"}
              </span>
              <span className="min-w-0">{bold(item[3]!, tone)}</span>
            </p>
          );
        })}
    </div>
  );
}

/** Says what the photos are, wherever a page is full of them. */
export function PhotoNote() {
  return (
    <p className="mt-10 text-sm text-soft">
      Photos are representative examples from Wikimedia Commons.{" "}
      <a href="/photos.html" className="font-medium underline underline-offset-4 hover:text-ink">
        Photo credits
      </a>
    </p>
  );
}
