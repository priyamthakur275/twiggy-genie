import { CUISINE_DISH, DishPic } from "./DishPic";
import { CUISINES } from "./ui";

interface CuisineRowProps {
  /** Open restaurants of each cuisine. A cuisine with none is left out. */
  counts?: Record<string, number>;
  selected?: string;
  onPick: (cuisine: string) => void;
}

/** The eight cuisines of the dataset as crisp circular photo tiles. */
export function CuisineRow({ counts, selected, onPick }: CuisineRowProps) {
  const small = !counts;
  return (
    <ul aria-label="Cuisines" className="no-bar relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-1 sm:gap-3 sm:px-1">
      {CUISINES.filter((c) => !counts || counts[c]).map((c) => (
        <li key={c} className="flex shrink-0 justify-center lg:flex-1">
          <button
            type="button"
            aria-pressed={selected === undefined ? undefined : selected === c}
            onClick={() => onPick(c)}
            className={`card mnc-shadow-sm flex flex-col items-center rounded-2xl border px-1.5 pt-2 pb-2 text-center ${
              small ? "w-22 sm:w-26" : "w-26 sm:w-32"
            } ${selected === c ? "border-leaf bg-leaf-pale ring-1 ring-leaf/30" : "border-black/[0.06] bg-white hover:border-stone-300"}`}
          >
            <span
              className={`block overflow-hidden rounded-full border-2 ${
                selected === c ? "border-leaf" : "border-white shadow-sm"
              }`}
            >
              <DishPic
                name={CUISINE_DISH[c] ?? ""}
                className={`zoom rounded-full ${small ? "h-16 w-16 sm:h-18 sm:w-18" : "h-22 w-22 sm:h-28 sm:w-28"}`}
              />
            </span>
            <span
              className={`mt-2 leading-tight ${
                selected === c ? "font-bold text-leaf" : "font-semibold text-ink"
              } ${small ? "text-xs sm:text-sm" : "text-sm sm:text-[0.95rem]"}`}
            >
              {c}
            </span>
            {counts && <span className="num mt-0.5 text-xs text-soft">{counts[c]} open</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
