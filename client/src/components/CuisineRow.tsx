import { CUISINE_DISH, DishPic } from "./DishPic";
import { CUISINES } from "./ui";

interface CuisineRowProps {
  /** Open restaurants of each cuisine. A cuisine with none is left out. */
  counts?: Record<string, number>;
  selected?: string;
  onPick: (cuisine: string) => void;
}

/** The eight cuisines of the dataset. */
export function CuisineRow({ counts, selected, onPick }: CuisineRowProps) {
  const small = !counts;
  return (
    <ul aria-label="Cuisines" className="no-bar relative -mx-4 flex gap-1 overflow-x-auto px-4 py-1 sm:-mx-1 sm:gap-3 sm:px-1">
      {CUISINES.filter((c) => !counts || counts[c]).map((c) => (
        <li key={c} className="flex shrink-0 justify-center lg:flex-1">
          <button
            type="button"
            aria-pressed={selected === undefined ? undefined : selected === c}
            onClick={() => onPick(c)}
            className={`card flex flex-col items-center rounded-2xl px-1 pt-2 pb-1.5 text-center ${small ? "w-23 sm:w-28" : "w-27 sm:w-34"} ${selected === c ? "bg-leaf-pale" : ""}`}
          >
            <DishPic name={CUISINE_DISH[c] ?? ""} className={`zoom rounded-full ${small ? "h-17 w-17 sm:h-19 sm:w-19" : "h-24 w-24 sm:h-32 sm:w-32"}`} />
            <span className={`mt-2.5 leading-tight ${selected === c ? "font-bold text-leaf" : "font-semibold"} ${small ? "text-[0.95rem]" : "text-lg"}`}>{c}</span>
            {counts && <span className="num text-[0.95rem] text-soft">{counts[c]} open</span>}
          </button>
        </li>
      ))}
    </ul>
  );
}
