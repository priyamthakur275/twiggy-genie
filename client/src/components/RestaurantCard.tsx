import { Heart, Star } from "lucide-react";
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
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/75 bg-white/88 text-ink shadow-sm backdrop-blur-md hover:bg-white ${className}`}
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

/** Obsidian × Alabaster flagship restaurant card: 16:10 photo, emerald rating pill, vignette price tag, crisp white body. */
export function RestaurantCard({ restaurant: r, saved, onOpen, onToggleSaved, className = "" }: RestaurantCardProps) {
  const names = [...new Set(r.matching_dishes.map((d) => baseName(d.name)))];
  // Kitchens of one cuisine cook the same dishes, so each card starts from another one.
  const cover = names[Number(r.restaurant_id.slice(1)) % names.length] ?? CUISINE_DISH[r.cuisine] ?? "";
  return (
    <li className={`card card-media mnc-card relative flex flex-col overflow-hidden rounded-2xl border border-black/[0.06] bg-white ${className}`}>
      <div className={`relative overflow-hidden bg-steel ${r.is_open ? "" : "opacity-65 grayscale"}`}>
        <DishPic name={cover} big restaurant={r.name} className="zoom aspect-[16/10] w-full" />
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/80 via-black/30 to-transparent" />
        <p className="num absolute bottom-2.5 left-3 text-xs font-extrabold tracking-wide text-white uppercase drop-shadow-xs sm:text-sm">
          From {rupees(r.min_dish_price)}
        </p>
      </div>

      {r.is_open ? (
        <span className="num absolute top-2.5 left-2.5 inline-flex items-center gap-1 rounded-full bg-rating px-2.5 py-1 text-xs leading-none font-bold text-white shadow-sm">
          <Star aria-hidden="true" className="h-3 w-3 fill-current" />
          <span className="sr-only">Rated</span>
          <span>{r.rating}</span>
          <span aria-hidden="true" className="opacity-70">·</span>
          <span>{r.eta_minutes} mins</span>
        </span>
      ) : (
        <p className="absolute top-2.5 left-2.5 rounded-full bg-obsidian/90 px-2.5 py-1 text-xs leading-none font-bold text-white shadow-sm backdrop-blur-xs">
          Closed now
        </p>
      )}

      <FavouriteButton name={r.name} saved={saved} onToggle={onToggleSaved} className="absolute top-2.5 right-2.5" />

      <div className={`flex flex-1 flex-col p-3.5 ${r.is_open ? "" : "text-soft"}`}>
        <button
          type="button"
          onClick={onOpen}
          className="block max-w-full truncate text-left text-xl leading-snug font-bold tracking-[-0.015em] text-ink after:absolute after:inset-0 after:rounded-2xl"
        >
          {r.name}
        </button>
        <p className="mt-0.5 truncate text-sm font-medium text-soft">
          {r.cuisine}: {names.slice(0, 3).join(", ")}
        </p>
        <p className="num mt-1 flex items-center gap-1.5 truncate text-xs font-medium text-muted">
          <span>{r.city}</span>
          <span aria-hidden="true">·</span>
          <span>{r.distance_km} km</span>
        </p>
      </div>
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
          <div key={i} className="working overflow-hidden rounded-2xl border border-line bg-white">
            <div className="shimmer aspect-[16/10]" />
            <div className="space-y-2 p-3.5">
              <div className="shimmer h-5 w-2/3 rounded-md" />
              <div className="shimmer h-4 w-1/2 rounded-md" />
              <div className="shimmer h-3 w-1/3 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Clean 3-column flagship grid on desktop. */
export const cardGrid = "grid grid-cols-1 gap-x-5 gap-y-6 @xl:grid-cols-2 @4xl:grid-cols-3";
