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
  onChange: (quantity: number) => void;
}

const allergyLine = (dish: DishData) =>
  dish.allergens.length > 0 ? `Contains ${dish.allergens.map(allergenName).join(", ")}` : "No listed allergens";

function Facts({ dish }: { dish: DishData }) {
  return (
    <p className="num flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[0.95rem] text-soft">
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
  );
}

/** One line of a menu. */
export function DishRow({ dish, restaurant, restaurantName, inCart, busy, listName, photo, onChange }: DishProps) {
  return (
    <li className="flex items-center gap-4 py-4">
      {photo && <DishPic name={dish.name} restaurant={restaurant ?? restaurantName} className="h-20 w-20 shrink-0 self-start rounded-xl sm:h-24 sm:w-24" />}
      <div className="min-w-0 flex-1">
        <VegMark type={dish.veg_type} />
        <p className="mt-1.5 text-lg leading-snug font-bold sm:text-xl">{dish.name}</p>
        {restaurantName && <p className="text-[0.95rem] text-soft">{restaurantName}</p>}
        <p className="num mt-0.5 text-lg font-semibold">{rupees(dish.price)}</p>
        <div className="mt-1.5">
          <Facts dish={dish} />
        </div>
        <p className="mt-0.5 text-[0.95rem] text-soft">{allergyLine(dish)}</p>
      </div>
      <div className="w-26 shrink-0 sm:w-28">
        <AddButton dishName={dish.name} inCart={inCart} busy={busy} listName={listName} onChange={onChange} />
      </div>
    </li>
  );
}

/** One dish as a picture card, for rows that slide sideways. */
export function DishTile({ dish, restaurant, restaurantName, inCart, busy, onChange }: DishProps) {
  return (
    <li className="card flex w-52 shrink-0 snap-start flex-col sm:w-56">
      <span className="card-media block overflow-hidden rounded-2xl">
        <DishPic name={dish.name} big restaurant={restaurant ?? restaurantName} className="zoom h-38 w-full" />
      </span>
      <div className="mt-2.5 flex flex-1 flex-col px-0.5">
        <p className="flex items-start gap-2 leading-snug font-bold">
          <span className="mt-0.5">
            <VegMark type={dish.veg_type} />
          </span>
          {dish.name}
        </p>
        {restaurantName && <p className="truncate text-[0.95rem] text-soft">{restaurantName}</p>}
        <div className="mt-1">
          <Facts dish={dish} />
        </div>
        <p className="mb-2.5 text-[0.95rem] text-soft">{allergyLine(dish)}</p>
        <div className="mt-auto flex items-center justify-between gap-3">
          <strong className="num text-lg">{rupees(dish.price)}</strong>
          <div className="w-26">
            <AddButton dishName={dish.name} inCart={inCart} busy={busy} onChange={onChange} />
          </div>
        </div>
      </div>
    </li>
  );
}
