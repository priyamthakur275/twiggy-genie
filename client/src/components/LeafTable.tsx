import type { DishData } from "../api";
import { DishPic } from "./DishPic";
import { rupees } from "./ui";

export interface ServedDish {
  dish: DishData;
  restaurantId: string;
  restaurantName: string;
}

const LEAF = "M-30 300C40 90 330-10 560 50c120 32 200 110 250 190-60 130-220 230-430 226C180 462 20 420-30 300z";

// Where each plate sits on the leaf: left and top of its middle, and its width, in percent.
const PLACES = [
  [21, 57, 30],
  [50, 33, 32],
  [77, 58, 28],
  [48, 81, 25],
] as const;

/** Food that is open right now, served on a banana leaf. Each plate opens its menu. */
export function LeafTable({ served, onOpen }: { served: ServedDish[]; onOpen: (restaurantId: string) => void }) {
  return (
    <div className="relative aspect-[36/25] w-full">
      <svg viewBox="0 0 720 500" aria-hidden="true" className="absolute inset-0 h-full w-full overflow-visible">
        <clipPath id="leaf-edge">
          <path d={LEAF} />
        </clipPath>
        <path d={LEAF} fill="#073624" opacity="0.55" transform="translate(6 16)" />
        <path d={LEAF} fill="#3f8f3c" />
        <path d="M-30 300C120 270 520 220 810 240c-60 130-220 230-430 226C180 462 20 420-30 300z" fill="#357d35" />
        <path d="M-60 306C120 268 520 218 812 240" fill="none" stroke="#a8cf6f" strokeWidth="7" strokeLinecap="round" />
        <g clipPath="url(#leaf-edge)" fill="none" stroke="#a8cf6f" strokeOpacity="0.32" strokeWidth="2.5">
          {[60, 130, 200, 270, 340, 410, 480, 550, 620, 690].map((x, i) => {
            const y = 285 - i * 5.6;
            return <path key={x} d={`M${x} ${y}q34-70 92-${118 + (i < 5 ? i * 12 : (9 - i) * 14)}M${x} ${y}q50 60 100 ${96 + (i < 5 ? i * 12 : (9 - i) * 12)}`} />;
          })}
        </g>
      </svg>
      <ul aria-label="Open now, best rated">
        {served.slice(0, PLACES.length).map((s, i) => {
          // Below a computer's width the page cuts the leaf short, and the fourth plate would lose its name.
          const [left, top, width] = PLACES[i]!;
          return (
            <li key={s.dish.dish_id} className={`absolute -translate-x-1/2 -translate-y-1/2 ${i === 3 ? "max-lg:hidden" : ""}`} style={{ left: `${left}%`, top: `${top}%`, width: `${width}%` }}>
              <button type="button" onClick={() => onOpen(s.restaurantId)} className="card block w-full rounded-full">
                <span className="block rounded-full bg-[#e8eeeb] p-[5%] shadow-[0_10px_18px_rgb(7_54_36/0.45),inset_0_2px_3px_#fff,inset_0_-3px_5px_#93a69c]">
                  <span className="block overflow-hidden rounded-full">
                    <DishPic name={s.dish.name} restaurant={s.restaurantName} big now className="zoom aspect-square w-full" />
                  </span>
                </span>
                <span className="num absolute bottom-[2%] left-1/2 -translate-x-1/2 rounded-lg bg-white px-2.5 py-1 text-center text-sm leading-tight whitespace-nowrap text-ink xl:text-base">
                  <strong className="font-bold">{s.dish.name.replace(/ \(.*/, "")}</strong> {rupees(s.dish.price)}
                  <span className="sr-only"> from {s.restaurantName}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
