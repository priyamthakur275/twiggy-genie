import type { ReactNode } from "react";

/**
 * Drawn food, seen from above. The dataset has no photos, and a stock photo would
 * claim to show a dish that nobody has photographed.
 */
type Kind = "rice" | "curry" | "noodles" | "dosa" | "idli" | "vada" | "sweets" | "square" | "puri" | "bun" | "flat" | "salad" | "roll" | "fried" | "thali";

const DISHES: Record<string, [Kind, string, string]> = {
  "Egg Biryani": ["rice", "#eebd55", "#fff6df"],
  "Hyderabadi Chicken Biryani": ["rice", "#e9ab3c", "#a14c1e"],
  "Mutton Biryani": ["rice", "#dd9a35", "#6f2f18"],
  "Paneer Biryani": ["rice", "#efbf57", "#fff3d6"],
  "Veg Dum Biryani": ["rice", "#efc050", "#4f9a3a"],
  "Egg Fried Rice": ["rice", "#f3d98b", "#ffc21a"],
  "Schezwan Fried Rice": ["rice", "#dd6b35", "#4f9a3a"],
  "Jeera Rice": ["rice", "#f7efd8", "#7a4a22"],
  "Lemon Rice": ["rice", "#f7d74a", "#4f9a3a"],
  "Millet Khichdi": ["rice", "#dfc06a", "#d1572c"],
  "Rava Upma": ["rice", "#f3e3b4", "#4f9a3a"],
  "Chilli Paneer": ["curry", "#b8391d", "#fff1cf"],
  "Kung Pao Chicken": ["curry", "#97391b", "#dc9a4b"],
  "Veg Manchurian": ["curry", "#7c3516", "#b8632a"],
  "Butter Chicken": ["curry", "#e2742b", "#f3b076"],
  "Dal Makhani": ["curry", "#6d2f1b", "#96492c"],
  "Kadai Paneer": ["curry", "#c4501f", "#fff1cf"],
  "Paneer Butter Masala": ["curry", "#e5752a", "#fff1cf"],
  "Rogan Josh": ["curry", "#9c2616", "#5c1c10"],
  "Chettinad Chicken": ["curry", "#7b341a", "#b56a35"],
  "Crab Masala": ["curry", "#c9481d", "#f08a4b"],
  "Prawn Curry": ["curry", "#e08a2c", "#f7a48a"],
  "Veg Hakka Noodles": ["noodles", "#e6b04e", "#4f9a3a"],
  "Masala Dosa": ["dosa", "#dd9a3c", "#f7efd8"],
  "Mysore Masala Dosa": ["dosa", "#c96a28", "#d8412a"],
  "Idli Sambar": ["idli", "#fdfaf0", "#d1762c"],
  "Medu Vada": ["vada", "#c47a2c", "#f7efd8"],
  "Gulab Jamun": ["sweets", "#7f3316", "#eec277"],
  "Rasmalai": ["sweets", "#f8df8f", "#fdf3d2"],
  "Fruit Custard": ["salad", "#f9dd86", "#d8412a"],
  "Chocolate Brownie": ["square", "#4d2413", "#77402a"],
  "Peanut Chikki": ["square", "#b8702a", "#e9bf80"],
  "Paneer Tikka Salad": ["salad", "#6bab46", "#e2742b"],
  "Quinoa Salad": ["salad", "#7fb558", "#d8412a"],
  "Sprouts Chaat": ["salad", "#a5bf56", "#d8412a"],
  "Bhel Puri": ["salad", "#e6b75e", "#4f9a3a"],
  "Grilled Chicken Bowl": ["salad", "#7fb558", "#b56a35"],
  "Pani Puri": ["puri", "#e3aa4b", "#5f8f35"],
  "Dabeli": ["bun", "#e0a04a", "#9c3a1c"],
  "Pav Bhaji": ["bun", "#e3a852", "#c9481d"],
  "Vada Pav": ["bun", "#e3a852", "#c98a2c"],
  "Chole Bhature": ["bun", "#edbb68", "#8a4a22"],
  "Aloo Paratha": ["flat", "#e6b768", "#a86a2a"],
  "Chicken Kathi Roll": ["roll", "#e9bd74", "#b5482a"],
  "Fish Fry": ["fried", "#cf7a2c", "#f7d74a"],
  "Veg Thali": ["thali", "#e2742b", "#6bab46"],
};

/** The dish that stands for a cuisine. */
export const CUISINE_DISH: Record<string, string> = {
  Biryani: "Veg Dum Biryani",
  Chinese: "Veg Hakka Noodles",
  Desserts: "Gulab Jamun",
  Healthy: "Quinoa Salad",
  "North Indian": "Paneer Butter Masala",
  Seafood: "Fish Fry",
  "South Indian": "Masala Dosa",
  "Street Food": "Pani Puri",
};

/** "Rasmalai (Large)" is a size of "Rasmalai". */
export const baseName = (dish: string) => dish.replace(/ \(.*/, "");

// Fixed spots inside the bowl: x, y and turn.
const SPOTS = [
  [22, 24, 20], [36, 20, 70], [44, 30, 130], [40, 43, 15], [27, 42, 95], [19, 34, 150], [32, 32, 45],
] as const;
const GRAINS = Array.from({ length: 46 }, (_, i) => {
  const r = 21.5 * Math.sqrt((i + 0.5) / 46);
  const a = i * 2.4;
  return [32 + r * Math.cos(a), 32 + r * Math.sin(a), (i * 67) % 180] as const;
});

const bowl = (fill: string, inside: ReactNode) => (
  <>
    <circle cx="32" cy="32" r="26" fill="#fff" />
    <circle cx="32" cy="32" r="24" fill={fill} />
    {inside}
  </>
);
const chunks = (fill: string, size = 7) =>
  SPOTS.map(([x, y, turn]) => (
    <rect key={x} x={x - size / 2} y={y - size / 2} width={size} height={size} rx="1.6" fill={fill} transform={`rotate(${turn} ${x} ${y})`} />
  ));
const leaves = SPOTS.slice(1, 5).map(([x, y, turn]) => (
  <ellipse key={x} cx={x + 5} cy={y + 5} rx="2.6" ry="1.2" fill="#3f8a34" transform={`rotate(${turn} ${x + 5} ${y + 5})`} />
));
const dip = (x: number, y: number, r: number, fill: string) => (
  <>
    <circle cx={x} cy={y} r={r} fill="#fff" />
    <circle cx={x} cy={y} r={r - 1.6} fill={fill} />
  </>
);

const DRAW: Record<Kind, (main: string, extra: string) => ReactNode> = {
  rice: (main, extra) =>
    bowl(main, (
      <>
        {GRAINS.map(([x, y, turn], i) => (
          <rect key={i} x={x - 2.2} y={y - 0.8} width="4.4" height="1.6" rx="0.8" fill={i % 4 ? "#fffdf4" : "#fff"} opacity={i % 3 ? 0.75 : 0.95} transform={`rotate(${turn} ${x} ${y})`} />
        ))}
        {SPOTS.slice(0, 5).map(([x, y]) => <circle key={x} cx={x} cy={y} r="3.1" fill={extra} />)}
        {leaves}
      </>
    )),
  curry: (main, extra) =>
    bowl(main, (
      <>
        {chunks(extra)}
        <path d="M17 38c7 6 20 7 29-3" fill="none" stroke="#fff" strokeOpacity="0.7" strokeWidth="1.8" strokeLinecap="round" />
        {leaves}
      </>
    )),
  noodles: (main, extra) =>
    bowl("#c98a30", (
      <>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => (
          <path key={i} d={`M${12 + Math.abs(i - 3) * 2} ${18 + i * 4.6}q5-6 10 0t10 0 10 0 ${10 - Math.abs(i - 3) * 3} 0`} fill="none" stroke={main} strokeWidth="3" strokeLinecap="round" />
        ))}
        {SPOTS.slice(0, 5).map(([x, y, turn]) => (
          <rect key={x} x={x - 4} y={y - 1} width="8" height="2.2" rx="1" fill={x % 2 ? "#e2622b" : extra} transform={`rotate(${turn} ${x} ${y})`} />
        ))}
      </>
    )),
  dosa: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="27" fill="#3f8a34" />
      <path d="M32 5v54" stroke="#6bab46" strokeWidth="2" />
      <rect x="4" y="24" width="56" height="15" rx="7.5" fill={main} transform="rotate(-24 32 32)" />
      <path d="M12 38 52 20M15 43 55 25" stroke="#fff" strokeOpacity="0.35" strokeWidth="1.8" strokeLinecap="round" />
      {dip(20, 18, 7, extra)}
      {dip(45, 47, 7.5, "#d1762c")}
    </>
  ),
  idli: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="27" fill="#3f8a34" />
      {[[22, 22], [43, 23], [22, 43]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <circle cx={x} cy={y} r="10" fill="#e6dfc8" />
          <circle cx={x} cy={y} r="8.4" fill={main} />
        </g>
      ))}
      {dip(43, 44, 9.5, extra)}
    </>
  ),
  vada: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="27" fill="#3f8a34" />
      {[[22, 22], [43, 24], [23, 43]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="6.6" fill="none" stroke={main} strokeWidth="6.4" />
      ))}
      {dip(44, 45, 8.5, extra)}
    </>
  ),
  sweets: (main, extra) =>
    bowl(extra, (
      <>
        {([[24, 25], [41, 26], [32, 41]] as const).map(([x, y]) => (
          <g key={x}>
            <circle cx={x} cy={y} r="8.6" fill={main} />
            <path d={`M${x - 5} ${y - 2.5}q2-3.6 5.4-3.6`} fill="none" stroke="#fff" strokeOpacity="0.6" strokeWidth="1.6" strokeLinecap="round" />
            <path d={`M${x} ${y + 1}l3 1.4M${x - 3} ${y + 3}l2.6-1`} stroke="#5f8f35" strokeWidth="1.6" strokeLinecap="round" />
          </g>
        ))}
      </>
    )),
  square: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" />
      {[[20, 21, -8], [36, 19, 6], [27, 37, 4]].map(([x, y, turn]) => (
        <g key={x} transform={`rotate(${turn} ${x} ${y})`}>
          <rect x={x! - 5} y={y! - 4} width="16" height="15" rx="2" fill={main} />
          <path d={`M${x! - 2} ${y}h4M${x! + 4} ${y! + 3}h4M${x} ${y! + 7}h5`} stroke={extra} strokeWidth="2.2" strokeLinecap="round" />
        </g>
      ))}
    </>
  ),
  puri: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" />
      {[[32, 15], [47, 26], [42, 44], [22, 44], [17, 26]].map(([x, y]) => (
        <g key={`${x}${y}`}>
          <circle cx={x} cy={y} r="8" fill={main} />
          <circle cx={x} cy={y} r="4.2" fill={extra} />
        </g>
      ))}
      {dip(32, 31, 7, "#7a9a2f")}
    </>
  ),
  bun: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" />
      {dip(24, 26, 14, extra)}
      <rect x="20.5" y="22.5" width="6" height="6" rx="1" fill="#ffe27a" transform="rotate(20 24 26)" />
      {[[45, 25], [38, 44]].map(([x, y]) => (
        <g key={x}>
          <rect x={x! - 8.5} y={y! - 7.5} width="17" height="15" rx="6" fill={main} />
          <path d={`M${x! - 4} ${y! - 3}q4-2.6 8 0`} fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ))}
    </>
  ),
  flat: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" />
      <circle cx="31" cy="32" r="21" fill={main} />
      {SPOTS.map(([x, y]) => <ellipse key={x} cx={x} cy={y} rx="3.2" ry="2.2" fill={extra} opacity="0.75" />)}
      <rect x="29" y="29" width="7" height="7" rx="1.2" fill="#ffe27a" transform="rotate(14 32 32)" />
    </>
  ),
  salad: (main, extra) =>
    bowl("#eef3dc", (
      <>
        {GRAINS.slice(0, 30).map(([x, y, turn], i) => (
          <ellipse key={i} cx={x} cy={y} rx="5" ry="2.8" fill={main} opacity={i % 2 ? 0.8 : 1} transform={`rotate(${turn} ${x} ${y})`} />
        ))}
        {SPOTS.map(([x, y], i) => <circle key={x} cx={x} cy={y} r="3.4" fill={i % 3 === 2 ? "#fff6df" : extra} />)}
      </>
    )),
  roll: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" />
      {[[25, 27], [37, 39]].map(([x, y]) => (
        <g key={x} transform={`rotate(-38 ${x} ${y})`}>
          <rect x={x! - 19} y={y! - 6.5} width="38" height="13" rx="6.5" fill={main} />
          <circle cx={x! + 14} cy={y} r="5" fill={extra} />
          <circle cx={x! + 13} cy={y! - 1} r="1.7" fill="#6bab46" />
          <path d={`M${x! - 11} ${y! - 6}v12`} stroke="#a86a2a" strokeOpacity="0.5" strokeWidth="2" />
        </g>
      ))}
    </>
  ),
  fried: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="26" fill="#fff" />
      {[[27, 24, -20], [35, 39, -12]].map(([x, y, turn]) => (
        <g key={x} transform={`rotate(${turn} ${x} ${y})`}>
          <path d={`M${x! - 17} ${y}q10-12 25-3l8-5q-2 8 0 14l-8-4q-14 8-25-2z`} fill={main} />
          <path d={`M${x! - 8} ${y! - 4}l3 7M${x! - 1} ${y! - 5}l3 8`} stroke="#7b341a" strokeWidth="1.8" strokeLinecap="round" />
        </g>
      ))}
      <path d="M44 14a8 8 0 0 1 8 12z" fill={extra} />
    </>
  ),
  thali: (main, extra) => (
    <>
      <circle cx="32" cy="32" r="27" fill="#fff" />
      {dip(22, 19, 8, main)}
      {dip(42, 19, 8, extra)}
      {dip(50, 36, 7, "#7f3316")}
      {dip(14, 36, 7, "#f7d74a")}
      <circle cx="32" cy="43" r="11" fill="#e6b768" />
      <circle cx="29" cy="41" r="2" fill="#a86a2a" />
      <circle cx="36" cy="46" r="2" fill="#a86a2a" />
    </>
  ),
};

/** The tablecloth under each kind of plate, picked so that the food stands out. */
const CLOTH: Record<Kind, string> = {
  rice: "#bfe0d2", curry: "#f9dc98", noodles: "#f4bfa8", dosa: "#ffd566", idli: "#f5c3a4", vada: "#ffde8a", sweets: "#f3bfcb", square: "#ecd2b6",
  puri: "#c9e2b8", bun: "#bcdcdf", flat: "#f3bfa9", salad: "#f8dd84", roll: "#cfe3bd", fried: "#b5dadd", thali: "#ffd566",
};

export function DishPic({ name, className = "h-16 w-16" }: { name: string; className?: string }) {
  const [kind, main, extra] = DISHES[baseName(name)] ?? ["curry", "#c4501f", "#fff1cf"];
  return (
    <svg viewBox="0 0 64 64" aria-hidden="true" className={`shrink-0 overflow-visible ${className}`}>
      <circle cx="33" cy="34.6" r="30" fill="#10231a" opacity="0.16" />
      <circle cx="32" cy="32" r="30" fill="#aebdb6" />
      <circle cx="32" cy="32" r="28.6" fill="#f4f7f5" />
      {DRAW[kind](main, extra)}
      {/* Light on the steel rim, and the shade it throws inside the plate. */}
      <path d="M3.7 24.4A29.3 29.3 0 0 1 24.4 3.7" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="1" strokeLinecap="round" />
      <path d="M60.3 39.6A29.3 29.3 0 0 1 39.6 60.3" fill="none" stroke="#7f948a" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
      <path d="M8 32a24 24 0 0 1 48 0 24.6 24.6 0 0 0-48 0z" fill="#10231a" opacity="0.1" />
    </svg>
  );
}

/** Up to three plates on a cloth, cut off by the edges like a table seen from above. */
export function PlateScene({ names, className = "" }: { names: string[]; className?: string }) {
  const [first = "", second, third] = names;
  const side = "absolute aspect-square w-[46%]";
  return (
    <span
      aria-hidden="true"
      className={`relative block overflow-hidden bg-leaf-pale ${className}`}
      style={{ background: CLOTH[DISHES[baseName(first)]?.[0] ?? "curry"] }}
    >
      {second && <DishPic name={second} className={`${side} -top-[18%] -left-[15%]`} />}
      {third && <DishPic name={third} className={`${side} -right-[15%] -bottom-[20%]`} />}
      <DishPic name={first} className="plate absolute top-1/2 left-1/2 aspect-square h-[84%] -translate-x-1/2 -translate-y-1/2" />
    </span>
  );
}
