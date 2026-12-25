export type GenieMood = "ready" | "thinking" | "happy" | "sorry";

/** Sleek minimal monochrome dining-cloche (service bell) SVG for Genie concierge. */
export function ClocheIcon({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="M12 5.2v1.6" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
      <circle cx="12" cy="4.4" r="1.2" fill="currentColor" />
      <path
        d="M4.6 15.8a7.4 7.4 0 0 1 14.8 0"
        stroke="currentColor"
        strokeWidth="1.9"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path d="M3 18.2h18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Genie concierge icon: minimal monochrome dining-cloche (service bell).
 * Set `bare` to render the icon directly on dark surfaces without an extra badge box.
 */
export function Genie({
  mood = "ready",
  bare = false,
  className = "h-10 w-10",
}: {
  mood?: GenieMood;
  bare?: boolean;
  className?: string;
}) {
  if (bare) return <ClocheIcon className={`text-white ${className}`} />;

  const bg =
    mood === "happy"
      ? "#166534"
      : mood === "sorry"
        ? "#334155"
        : mood === "thinking"
          ? "#1C1917"
          : "#1C1917";
  const ring = mood === "thinking" ? "ring-2 ring-leaf/60" : "";
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl text-white ${ring} ${className}`}
      style={{ backgroundColor: bg }}
    >
      <ClocheIcon className="h-[58%] w-[58%]" />
    </span>
  );
}
