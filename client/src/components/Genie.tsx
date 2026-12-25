export type GenieMood = "ready" | "thinking" | "happy" | "sorry";

/** Sleek geometric Twiggy Genie brand emblem (replaces legacy cartoon mascot). */
export function Genie({ mood = "ready", className = "h-10 w-10" }: { mood?: GenieMood; className?: string }) {
  const bg =
    mood === "sorry"
      ? "#0F172A"
      : mood === "happy"
        ? "#166534"
        : mood === "thinking"
          ? "#0F172A"
          : "#C83E0A";
  const accent = mood === "thinking" ? "#FDBA74" : "#FFFFFF";
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="40" height="40" rx="11" fill={bg} />
      <path
        d="M20 8.5 23.4 16.6 31.5 20 23.4 23.4 20 31.5 16.6 23.4 8.5 20 16.6 16.6Z"
        fill={accent}
      />
      <circle cx="29.5" cy="10.5" r="2.2" fill={accent} opacity="0.7" />
    </svg>
  );
}
