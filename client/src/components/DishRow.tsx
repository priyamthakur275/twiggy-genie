import { Clock, Plus, Star } from "lucide-react";
import type { DishData } from "../api";
import { allergenName, rupees, Spice, VegMark } from "./ui";

interface DishRowProps {
  dish: DishData;
  restaurantName?: string;
  inCart: number;
  busy: boolean;
  /** Where the dish goes: the cart, or a group order. */
  listName?: string;
  onAdd: () => void;
}

export function DishRow({ dish, restaurantName, inCart, busy, listName = "cart", onAdd }: DishRowProps) {
  return (
    <li className="flex items-start gap-3 py-3">
      <span className="mt-0.5">
        <VegMark type={dish.veg_type} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="leading-snug font-semibold">{dish.name}</p>
        {restaurantName && <p className="text-[0.95rem] text-soft">{restaurantName}</p>}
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
      <div className="shrink-0 text-right">
        <p className="num mb-1.5 text-lg leading-none font-bold">{rupees(dish.price)}</p>
        <button
          type="button"
          disabled={busy}
          onClick={onAdd}
          aria-label={`Add ${dish.name} to ${listName}${inCart ? `, ${inCart} already added` : ""}`}
          className="num inline-flex min-h-10 items-center gap-1 rounded-lg border-2 border-leaf bg-white px-3 font-semibold text-leaf hover:bg-leaf hover:text-white disabled:opacity-50"
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          {inCart ? `${inCart} ${listName === "cart" ? "in cart" : "added"}` : "Add"}
        </button>
      </div>
    </li>
  );
}
