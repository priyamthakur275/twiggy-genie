import { memo, useCallback } from "react";
import { Clock, Star } from "lucide-react";
import type { DishData } from "../api";
import { AddButton } from "./AddButton";
import { DishPic } from "./DishPic";
import { allergenName, rupees, Spice, VegMark } from "./ui";

interface DishProps {
  dish: DishData;
  /** Shown under the dish. */
  restaurantName?: string;
  /** Decides the photo when the name is not shown. */
  restaurant?: string;
  inCart: number;
  busy: boolean;
  /** Where the dish goes: the cart, or a group order. */
  listName?: string;
  /** Off where the heading above already shows the food. */
  photo?: boolean;
  onChange: (dish: DishData, quantity: number, restaurantName?: string) => void;
}

const allergyLine = (dish: DishData) =>
  dish.allergens.length > 0 ? `Contains ${dish.allergens.map(allergenName).join(", ")}` : "No listed allergens";

function Facts({ dish, showJain = true }: { dish: DishData; showJain?: boolean }) {
  return (
    <div className="num flex flex-wrap items-center gap-1.5 text-xs text-soft">
      <span className="inline-flex items-center gap-1 rounded-md bg-steel px-2 py-0.5 font-semibold text-ink">
        <Star aria-hidden="true" className="h-3 w-3 fill-rating text-rating" />
        <span className="sr-only">Rated</span>
        {dish.rating}
      </span>
      <span className="inline-flex items-center gap-1 rounded-md bg-steel px-2 py-0.5 font-medium">
        <Clock aria-hidden="true" className="h-3 w-3" />
        {dish.eta_minutes} min
      </span>
      <span className="inline-flex items-center gap-1 rounded-md bg-steel px-2 py-0.5 font-medium">
        <Spice level={dish.spice_level} />
      </span>
      {showJain && dish.jain_friendly && (
        <span className="rounded-md bg-jain-bg px-2 py-0.5 font-bold text-jain">Jain</span>
      )}
    </div>
  );
}

/** Classic Swiggy split layout: left details & micro-pills, right 128×116 photo with overlapping white ADD pill. */
export const DishRow = memo(function DishRow({ dish, restaurant, restaurantName, inCart, busy, listName, photo, onChange }: DishProps) {
  const handleChange = useCallback(
    (quantity: number) => onChange(dish, quantity, restaurant ?? restaurantName),
    [onChange, dish, restaurant, restaurantName]
  );
  return (
    <li className="flex items-start justify-between gap-4 py-5">
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <VegMark type={dish.veg_type} />
          {dish.jain_friendly && (
            <span className="rounded-md bg-jain-bg px-1.5 py-0.5 text-[0.7rem] leading-none font-bold tracking-wide text-jain">
              JAIN
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[1.0625rem] leading-snug font-extrabold tracking-[-0.01em] text-ink">{dish.name}</p>
        {restaurantName && <p className="text-sm font-medium text-soft">{restaurantName}</p>}
        <p className="num mt-1 text-base font-extrabold text-ink">{rupees(dish.price)}</p>
        <div className="mt-2">
          <Facts dish={dish} showJain={false} />
        </div>
        <p className="mt-1.5 text-xs font-medium text-muted">{allergyLine(dish)}</p>
      </div>
      {photo ? (
        <div className="relative w-32 shrink-0 pb-4">
          <div className="h-[116px] w-32 overflow-hidden rounded-2xl bg-steel shadow-[0_3px_12px_rgba(2,6,12,0.08)]">
            <DishPic name={dish.name} big restaurant={restaurant ?? restaurantName} className="h-[116px] w-32" />
          </div>
          <div className="absolute right-2 bottom-0 left-2">
            <AddButton dishName={dish.name} inCart={inCart} busy={busy} listName={listName} onChange={handleChange} />
          </div>
        </div>
      ) : (
        <div className="w-26 shrink-0 self-center sm:w-28">
          <AddButton dishName={dish.name} inCart={inCart} busy={busy} listName={listName} onChange={handleChange} />
        </div>
      )}
    </li>
  );
});

/** One dish as a sleek elevated mini-card for horizontal shelves and Genie search results. */
export const DishTile = memo(function DishTile({ dish, restaurant, restaurantName, inCart, busy, onChange }: DishProps) {
  const handleChange = useCallback(
    (quantity: number) => onChange(dish, quantity, restaurant ?? restaurantName),
    [onChange, dish, restaurant, restaurantName]
  );
  return (
    <li className="card flex w-54 shrink-0 snap-start flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-[0_2px_10px_rgba(2,6,12,0.05)] hover:shadow-[0_12px_28px_-10px_rgba(2,6,12,0.16)] sm:w-58">
      <span className="block overflow-hidden bg-steel">
        <DishPic name={dish.name} big restaurant={restaurant ?? restaurantName} className="zoom h-36 w-full" />
      </span>
      <div className="flex flex-1 flex-col p-3.5">
        <p className="flex items-start gap-1.5 text-sm leading-snug font-extrabold text-ink">
          <span className="mt-0.5 shrink-0">
            <VegMark type={dish.veg_type} />
          </span>
          <span className="line-clamp-2">{dish.name}</span>
        </p>
        {restaurantName && <p className="mt-0.5 truncate text-xs font-medium text-soft">{restaurantName}</p>}
        <div className="mt-2">
          <Facts dish={dish} />
        </div>
        <p className="mt-1.5 mb-3 text-xs font-medium text-muted">{allergyLine(dish)}</p>
        <div className="mt-auto flex items-center justify-between gap-2.5 border-t border-dashed border-line pt-2.5">
          <strong className="num text-base font-extrabold text-ink">{rupees(dish.price)}</strong>
          <div className="w-24">
            <AddButton dishName={dish.name} inCart={inCart} busy={busy} onChange={handleChange} />
          </div>
        </div>
      </div>
    </li>
  );
});
