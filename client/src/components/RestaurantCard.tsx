import { memo, useCallback, useEffect, useRef } from "react";
import { Heart, Star } from "lucide-react";
import type { RestaurantData } from "../api";
import { baseName, CUISINE_DISH, deterministicHash, DishPic } from "./DishPic";
import { rupees } from "./ui";

export function FavouriteButton({ name, saved, onToggle, className = "" }: { name: string; saved: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-pressed={saved}
      aria-label={`Save ${name} as a favourite`}
      onClick={onToggle}
      className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/80 bg-white/95 text-ink shadow-sm hover:bg-white ${className}`}
    >
      <Heart aria-hidden="true" className={`h-4 w-4 ${saved ? "pop fill-chilli text-chilli" : "text-ink"}`} />
    </button>
  );
}

interface RestaurantCardProps {
  restaurant: RestaurantData;
  saved: boolean;
  onOpen: (restaurantId: string) => void;
  onToggleSaved: (restaurantId: string) => void;
  onPrefetch?: (restaurantId: string) => void;
  className?: string;
}

const PREFETCH_DELAY_MS = 120;

/** Swiggy-inspired borderless photo-forward restaurant card. */
export const RestaurantCard = memo(function RestaurantCard({
  restaurant: r,
  saved,
  onOpen,
  onToggleSaved,
  onPrefetch,
  className = "",
}: RestaurantCardProps) {
  const names = [...new Set(r.matching_dishes.map((d) => baseName(d.name)))].sort();
  // Kitchens of one cuisine cook the same dishes, so hash the restaurant identity for diverse adjacent covers.
  const cover = names.length > 0 ? names[deterministicHash(`${r.restaurant_id}:${r.name}`) % names.length]! : (CUISINE_DISH[r.cuisine] ?? "");
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const cancelPrefetch = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedulePrefetch = useCallback(() => {
    if (!onPrefetch) return;
    cancelPrefetch();
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      onPrefetch(r.restaurant_id);
    }, PREFETCH_DELAY_MS);
  }, [onPrefetch, r.restaurant_id, cancelPrefetch]);

  useEffect(() => cancelPrefetch, [cancelPrefetch]);

  const handleOpen = useCallback(() => onOpen(r.restaurant_id), [onOpen, r.restaurant_id]);
  const handleToggle = useCallback(() => onToggleSaved(r.restaurant_id), [onToggleSaved, r.restaurant_id]);

  return (
    <li
      onPointerEnter={(e) => {
        if (e.pointerType !== "touch") schedulePrefetch();
      }}
      onPointerLeave={cancelPrefetch}
      className={`card relative flex flex-col ${className}`}
    >
      <div className={`card-media relative aspect-[16/10] w-full overflow-hidden rounded-2xl bg-steel shadow-[0_2px_10px_rgba(2,6,12,0.08)] ${r.is_open ? "" : "opacity-65 grayscale"}`}>
        <DishPic name={cover} big restaurant={r.name} className="zoom h-full w-full" />
        <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/85 via-black/30 to-transparent" />
        <p className="num absolute bottom-2.5 left-3.5 text-sm font-black tracking-tight text-white uppercase drop-shadow-xs sm:text-[0.95rem]">
          From {rupees(r.min_dish_price)}
        </p>
        {!r.is_open && (
          <p className="absolute top-2.5 left-2.5 rounded-full bg-[#14110F]/90 px-2.5 py-1 text-xs leading-none font-bold text-white shadow-sm">
            Closed now
          </p>
        )}
      </div>

      <FavouriteButton name={r.name} saved={saved} onToggle={handleToggle} className="absolute top-2.5 right-2.5 z-10" />

      <div className={`flex flex-1 flex-col px-1 pt-2.5 ${r.is_open ? "" : "text-soft"}`}>
        <button
          type="button"
          onClick={handleOpen}
          onFocus={schedulePrefetch}
          onBlur={cancelPrefetch}
          className="stretched block max-w-full truncate text-left text-xl leading-snug font-extrabold tracking-[-0.015em] text-ink after:absolute after:inset-0 after:rounded-2xl"
        >
          {r.name}
        </button>
        <p className="num mt-0.5 flex items-center gap-1.5 text-sm font-bold text-ink">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-rating text-white">
            <Star aria-hidden="true" className="h-2.5 w-2.5 fill-current" />
          </span>
          <span className="sr-only">Rated</span>
          <span>{r.rating}</span>
          <span aria-hidden="true" className="text-muted">•</span>
          <span>{r.eta_minutes} mins</span>
        </p>
        <p className="mt-0.5 truncate text-sm font-medium text-soft">
          {r.cuisine}: {names.slice(0, 3).join(", ")}
        </p>
        <p className="num truncate text-xs font-medium text-muted">
          {r.city} · {r.distance_km} km
        </p>
      </div>
    </li>
  );
});

/** Shapes of the cards to come, so the page does not jump when they load. */
export function LoadingCards({ count }: { count: number }) {
  return (
    <div role="status" className="@container">
      <div className={cardGrid}>
        <span className="sr-only">Finding restaurants…</span>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="working">
            <div className="shimmer aspect-[16/10] rounded-2xl" />
            <div className="space-y-2 px-1 pt-2.5">
              <div className="shimmer h-5 w-2/3 rounded-md" />
              <div className="shimmer h-4 w-1/3 rounded-md" />
              <div className="shimmer h-3.5 w-1/2 rounded-md" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Clean 3-column flagship grid on desktop. */
export const cardGrid = "grid grid-cols-1 gap-x-6 gap-y-8 @xl:grid-cols-2 @4xl:grid-cols-3";
