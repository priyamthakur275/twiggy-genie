import { Heart } from "lucide-react";
import type { RestaurantData } from "../api";
import { baseName, CUISINE_DISH, DishPic } from "./DishPic";
import { Rating, rupees } from "./ui";

export function FavouriteButton({ name, saved, onToggle, className = "" }: { name: string; saved: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Save ${name} as a favourite`}
      onClick={onToggle}
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/60 bg-white/90 text-ink shadow-sm backdrop-blur-sm hover:bg-white ${className}`}
    >
      <Heart aria-hidden="true" className={`h-4 w-4 ${saved ? "pop fill-chilli text-chilli" : "text-ink"}`} />
    </button>
  );
}

interface RestaurantCardProps {
  restaurant: RestaurantData;
  saved: boolean;
  onOpen: () => void;
  onToggleSaved: () => void;
  className?: string;
}

/** One restaurant card with Swiggy-style photo overlay, rating pill, and crisp elevation. */
export function RestaurantCard({ restaurant: r, saved, onOpen, onToggleSaved, className = "" }: RestaurantCardProps) {
  const names = [...new Set(r.matching_dishes.map((d) => baseName(d.name)))];
  // Kitchens of one cuisine cook the same dishes, so each card starts from another one.
  const cover = names[Number(r.restaurant_id.slice(1)) % names.length] ?? CUISINE_DISH[r.cuisine] ?? "";
  return (
    <li className={`card relative ${className}`}>
      <div className={`card-media relative overflow-hidden rounded-2xl bg-steel ${r.is_open ? "" : "opacity-65 grayscale"}`}>
        <DishPic name={cover} big restaurant={r.name} className="zoom aspect-[16/10] w-full" />
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/75 via-black/25 to-transparent" />
        <p className="num absolute bottom-2.5 left-3 text-sm font-extrabold tracking-wide text-white uppercase">
          From {rupees(r.min_dish_price)}
        </p>
      </div>
      {!r.is_open && (
        <p className="absolute top-3 left-3 rounded-md bg-ink/90 px-2 py-0.5 text-xs font-bold text-white backdrop-blur-xs">
          Closed now
        </p>
      )}
      <div className={`mt-2.5 px-0.5 ${r.is_open ? "" : "text-soft"}`}>
        <button
          type="button"
          onClick={onOpen}
          className="block max-w-full truncate text-left text-xl leading-snug font-bold text-ink after:absolute after:inset-0 after:rounded-2xl"
        >
          {r.name}
        </button>
        <p className="num mt-1 flex items-center gap-2 text-sm font-semibold text-ink">
          <Rating value={r.rating} />
          <span>{r.eta_minutes} min</span>
          <span aria-hidden="true" className="text-line">•</span>
          <span className="font-normal text-soft">{r.distance_km} km</span>
        </p>
        <p className="mt-1 truncate text-sm text-soft">
          {r.cuisine}: {names.slice(0, 3).join(", ")}
        </p>
      </div>
      <FavouriteButton name={r.name} saved={saved} onToggle={onToggleSaved} className="absolute top-2.5 right-2.5" />
    </li>
  );
}

/** Shapes of the cards to come, so the page does not jump when they load. */
export function LoadingCards({ count }: { count: number }) {
  return (
    <div role="status" className="@container">
      <div className={cardGrid}>
        <span className="sr-only">Finding restaurants…</span>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="working">
            <div className="aspect-[16/10] rounded-2xl bg-steel" />
            <div className="mt-3 h-5 w-2/3 rounded-md bg-steel" />
            <div className="mt-2 h-4 w-1/2 rounded-md bg-steel" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Counts columns by the space there is, because Genie can be open beside the page. */
export const cardGrid = "grid grid-cols-1 gap-x-5 gap-y-7 @xl:grid-cols-2 @4xl:grid-cols-3 @6xl:grid-cols-4";
