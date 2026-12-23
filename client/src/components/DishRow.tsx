import { Clock, Minus, Plus, Star } from "lucide-react";
import type { DishData } from "../api";
import { DishPic } from "./DishPic";
import { allergenName, rupees, Spice, VegMark } from "./ui";

interface DishRowProps {
  dish: DishData;
  restaurantName?: string;
  inCart: number;
  busy: boolean;
  /** Where the dish goes: the cart, or a group order. */
  listName?: string;
  onChange: (quantity: number) => void;
}

export function DishRow({ dish, restaurantName, inCart, busy, listName = "cart", onChange }: DishRowProps) {
  const step = "flex h-10 w-9 items-center justify-center hover:bg-leaf-dark disabled:opacity-50";
  return (
    <li className="flex items-start gap-3 py-4">
      <div className="min-w-0 flex-1">
        <p className="flex items-start gap-2 text-lg leading-snug font-semibold">
          <span className="mt-1">
            <VegMark type={dish.veg_type} />
          </span>
          <span className="min-w-0">{dish.name}</span>
        </p>
        {restaurantName && <p className="text-[0.95rem] text-soft">{restaurantName}</p>}
        <p className="num mt-0.5 font-bold">{rupees(dish.price)}</p>
        <p className="num mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.95rem] text-soft">
          <span className="inline-flex items-center gap-1">
            <Star aria-hidden="true" className="h-3.5 w-3.5 fill-current" />
            <span className="sr-only">Rated</span>
            {dish.rating}
          </span>
          <span className="inline-flex items-center gap-1">
            <Clock aria-hidden="true" className="h-3.5 w-3.5" />
            {dish.eta_minutes} min
          </span>
          <Spice level={dish.spice_level} />
          {dish.jain_friendly && <span>Jain</span>}
        </p>
        <p className="mt-0.5 text-[0.95rem] text-soft">
          {dish.allergens.length > 0
            ? `Contains ${dish.allergens.map(allergenName).join(", ")}`
            : "No listed allergens"}
        </p>
      </div>
      <div className="flex w-27 shrink-0 flex-col items-center">
        <DishPic name={dish.name} className="h-22 w-22" />
        {inCart > 0 ? (
          <div className="num -mt-4 flex w-full items-center justify-between overflow-hidden rounded-lg bg-leaf font-bold text-white">
            <button type="button" disabled={busy} aria-label={`One less ${dish.name}`} onClick={() => onChange(inCart - 1)} className={step}>
              <Minus aria-hidden="true" className="h-4 w-4" />
            </button>
            <span aria-label={`${inCart} in ${listName}`}>{inCart}</span>
            <button type="button" disabled={busy} aria-label={`One more ${dish.name}`} onClick={() => onChange(inCart + 1)} className={step}>
              <Plus aria-hidden="true" className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={busy}
            onClick={() => onChange(1)}
            aria-label={`Add ${dish.name} to ${listName}`}
            className="-mt-4 h-10 w-full rounded-lg border-2 border-leaf bg-white font-bold text-leaf hover:bg-leaf hover:text-white disabled:border-line disabled:text-soft disabled:hover:bg-white"
          >
            Add
          </button>
        )}
      </div>
    </li>
  );
}
