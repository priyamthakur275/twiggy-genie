/** Bespoke 32×32 Twiggy location-pin emblem uniting a serving cloche dome + leaf-twig curve in negative space. */
export function TwiggyMark({ className = "h-8 w-8" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={`shrink-0 ${className}`}>
      {/* Bold rounded location-pin silhouette */}
      <path
        d="M16 1.5C9.373 1.5 4 6.82 4 13.38c0 7.12 7.82 14.22 10.95 16.7a1.7 1.7 0 0 0 2.1 0C20.18 27.6 28 20.5 28 13.38 28 6.82 22.627 1.5 16 1.5Z"
        fill="#C83E0A"
      />
      {/* Negative-space leaf-twig curve sprouting above the cloche */}
      <path
        d="M16 9.3c.05-2.05 1.7-3.45 3.65-3.3-.2 1.95-1.58 3.28-3.65 3.3Z"
        fill="#FFFFFF"
      />
      <path
        d="M16 9.45V7.9"
        stroke="#FFFFFF"
        strokeWidth="1.45"
        strokeLinecap="round"
      />
      {/* Negative-space serving cloche dome */}
      <path
        d="M9.6 16.45a6.4 6.4 0 0 1 12.8 0v.45H9.6v-.45Z"
        fill="#FFFFFF"
      />
      {/* Cloche platter rim */}
      <rect x="8.1" y="17.8" width="15.8" height="2" rx="1" fill="#FFFFFF" />
    </svg>
  );
}

interface TwiggyLogoProps {
  tone?: "light" | "dark";
  compact?: boolean;
  className?: string;
}

/** Custom geometric Twiggy Genie wordmark: emblem + lowercase "twiggy" + micro "GENIE" pill. */
export function TwiggyLogo({ tone = "light", compact = false, className = "" }: TwiggyLogoProps) {
  const dark = tone === "dark";
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap ${className}`}>
      <TwiggyMark className="h-8 w-8 shrink-0" />
      <span className="inline-flex items-center gap-1.5">
        <span
          className={`text-[1.35rem] leading-none font-extrabold tracking-[-0.04em] ${
            dark ? "text-white" : "text-[#111827]"
          }`}
        >
          twiggy
        </span>
        {!compact && (
          <span
            className={`hidden rounded-md px-1.5 py-[0.18rem] text-[10px] leading-none font-bold tracking-[0.08em] uppercase min-[360px]:inline-block ${
              dark ? "bg-white/15 text-stone-200" : "bg-[#F1F3F6] text-[#475569]"
            }`}
          >
            GENIE
          </span>
        )}
      </span>
    </span>
  );
}
