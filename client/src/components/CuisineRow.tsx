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
    <ul aria-label="Cuisines" className="no-bar relative -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:-mx-1 sm:gap-3.5 sm:px-1">
      {CUISINES.filter((c) => !counts || counts[c]).map((c) => (
        <li key={c} className="flex shrink-0 justify-center lg:flex-1">
          <button
            type="button"
            aria-pressed={selected === undefined ? undefined : selected === c}
            onClick={() => onPick(c)}
            className={`card flex flex-col items-center rounded-2xl px-1.5 pt-1 pb-1.5 text-center ${
              small ? "w-21 sm:w-25" : "w-26 sm:w-30"
            }`}
          >
            <span
              className={`block overflow-hidden rounded-full ring-2 ring-offset-2 ${
                selected === c ? "ring-brand-bright" : "ring-transparent hover:ring-line"
              }`}
            >
              <DishPic
                name={CUISINE_DISH[c] ?? ""}
                className={`zoom aspect-square rounded-full ${small ? "h-16 w-16 sm:h-18 sm:w-18" : "h-22 w-22 sm:h-24 sm:w-24"}`}
              />
            </span>
            <span
              className={`mt-2 leading-tight ${
                selected === c ? "font-extrabold text-leaf" : "font-bold text-ink"
              } ${small ? "text-xs sm:text-sm" : "text-sm"}`}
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
