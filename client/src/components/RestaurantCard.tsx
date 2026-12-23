import { Clock, Heart, Star } from "lucide-react";
import type { RestaurantData } from "../api";
import { baseName, CUISINE_DISH, DishPic } from "./DishPic";
import { rupees } from "./ui";

export function FavouriteButton({ name, saved, onToggle, className = "" }: { name: string; saved: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Save ${name} as a favourite`}
      onClick={onToggle}
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full hover:bg-steel ${className}`}
    >
      <Heart aria-hidden="true" className={`h-5 w-5 ${saved ? "fill-chilli text-chilli" : "text-soft"}`} />
    </button>
  );
}

interface RestaurantCardProps {
  restaurant: RestaurantData;
  saved: boolean;
  onOpen: () => void;
  onToggleSaved: () => void;
}

/** One restaurant. The whole card opens the menu, and the heart sits on top of it. */
export function RestaurantCard({ restaurant: r, saved, onOpen, onToggleSaved }: RestaurantCardProps) {
  const names = [...new Set(r.matching_dishes.map((d) => baseName(d.name)))];
  return (
    <li className="relative flex gap-3 rounded-xl border border-line p-3 hover:border-leaf sm:gap-4 sm:p-4">
      <DishPic name={names[0] ?? CUISINE_DISH[r.cuisine] ?? ""} className={`h-20 w-20 ${r.is_open ? "" : "grayscale"}`} />
      <div className="min-w-0 flex-1">
        <button type="button" onClick={onOpen} className="block max-w-[calc(100%-2.25rem)] text-left text-lg leading-tight font-bold after:absolute after:inset-0">
          {r.name}
        </button>
        <p className="text-[0.95rem] text-soft">
          {r.cuisine}
          {!r.is_open && <strong className="ml-2 font-semibold text-chilli">Closed now</strong>}
        </p>
        <p className="line-clamp-1 text-[0.95rem]">{names.slice(0, 3).join(", ")}</p>
        <p className="num mt-1.5 flex flex-wrap items-center gap-x-3 text-[0.95rem] text-soft">
          <span className="inline-flex items-center gap-1 font-semibold text-ink">
            <Star aria-hidden="true" className="h-4 w-4 fill-turmeric" />
            <span className="sr-only">Rated</span>
            {r.rating}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            {r.eta_minutes} min
          </span>
          <span>from {rupees(r.min_dish_price)}</span>
        </p>
      </div>
      <FavouriteButton name={r.name} saved={saved} onToggle={onToggleSaved} className="absolute top-1.5 right-1.5" />
    </li>
  );
}

/** Grey shapes while restaurants load, so the page does not jump. */
export function LoadingCards({ count }: { count: number }) {
  return (
    <div role="status" className="grid gap-3 sm:grid-cols-2">
      <span className="sr-only">Finding restaurants…</span>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="working h-28 rounded-xl bg-steel" />
      ))}
    </div>
  );
}
