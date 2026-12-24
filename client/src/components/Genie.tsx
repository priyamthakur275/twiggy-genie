export type GenieMood = "ready" | "thinking" | "happy" | "sorry";

const EYES: Record<GenieMood, string> = {
  ready: "M52 45v3M68 45v3",
  thinking: "M54 42v3M70 42v3",
  happy: "M49 47q3-5 6 0M65 47q3-5 6 0",
  sorry: "M52 46v3M68 46v3M48 40l6-2M72 40l-6-2",
};
const MOUTH: Record<GenieMood, string> = {
  ready: "M54 55q6 5 12 0",
  thinking: "M57 56h6",
  happy: "M53 54q7 9 14 0z",
  sorry: "M55 58q5-4 10 0",
};
const ARMS: Record<GenieMood, string> = {
  ready: "M45 74q-13 2-15 11M75 74q13 2 15-10",
  thinking: "M45 74q-13 4-12 13M76 75q9-3 -5-13",
  happy: "M45 73q-15-4-17-18M75 73q15-4 17-18",
  sorry: "M46 75q-9 6-9 13M74 75q9 6 9 13",
};

/** Our own Genie: turmeric steam that rises from a steel tiffin and wears a banana-leaf turban. */
export function Genie({ mood = "ready", className = "h-24 w-24" }: { mood?: GenieMood; className?: string }) {
  return (
    <svg viewBox="0 0 120 128" aria-hidden="true" className={`shrink-0 ${className}`}>
      <ellipse cx="60" cy="123" rx="34" ry="4" fill="#10231a" opacity="0.14" />
      <path d="M46 101C36 90 38 71 48 66h24c10 5 12 24 2 35z" fill="#ffc21a" />
      <path d="M52 100c-5-9-4-22 2-30" fill="none" stroke="#ffdf80" strokeWidth="4" strokeLinecap="round" />
      <path d={ARMS[mood]} fill="none" stroke="#f0ab00" strokeWidth="7" strokeLinecap="round" />
      <circle cx="60" cy="47" r="21" fill="#ffd35c" />
      <circle cx="46.500" cy="52" r="3.500" fill="#f08a4b" opacity="0.6" />
      <circle cx="73.500" cy="52" r="3.500" fill="#f08a4b" opacity="0.6" />
      <path d={EYES[mood]} fill="none" stroke="#10231a" strokeWidth="3.600" strokeLinecap="round" />
      <path d={MOUTH[mood]} fill={mood === "happy" ? "#96341c" : "none"} stroke="#10231a" strokeWidth="2.600" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M37 40C34 22 47 13 62 14c15 0 24 11 21 26-14-8-31-8-46 0z" fill="#2f7d3a" />
      <path d="M40 34c10-10 25-14 40-9M44 25c8-6 17-8 27-7" fill="none" stroke="#a8cf6f" strokeWidth="2.400" strokeLinecap="round" />
      <path d="M62 15C62 5 71 1 82 4c-2 9-9 14-20 11z" fill="#3f8f3c" />
      <circle cx="60" cy="33" r="4.200" fill="#c4161c" stroke="#fff0b3" strokeWidth="1.800" />
      <rect x="35" y="97" width="50" height="24" rx="5" fill="#dfe8e4" />
      <rect x="32" y="93" width="56" height="8" rx="4" fill="#b9c8c1" />
      <path d="M37 110h46" stroke="#b9c8c1" strokeWidth="2.500" />
      <path d="M41 104v13" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path d="M33 99v14M87 99v14" stroke="#7d9289" strokeWidth="4" strokeLinecap="round" />
    </svg>
  );
}
