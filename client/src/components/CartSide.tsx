import { useEffect, useState } from "react";
import { MapPin } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, type CartData, type DishData } from "../api";
import { baseName } from "./DishPic";
import { DishTile } from "./DishRow";
import { Genie } from "./Genie";
import { GenieStrip } from "./GenieStrip";
import { primaryButton, quietButton, Rail } from "./ui";

interface CartSideProps {
  cart: CartData | null;
  profile: PublicProfile;
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number) => void;
  onChangeAddress: () => void;
  onOpenMenu: (restaurantId: string) => void;
  onBrowse: () => void;
  onOpenGenie: () => void;
  onAskGenie: (message: string) => void;
  asks: string[];
}

/** Next to the order slip: where it goes, and what else the same kitchen makes. */
export function CartSide(props: CartSideProps) {
  const { cart, profile, addingDish, onDishQuantity } = props;
  const [menu, setMenu] = useState<DishData[]>([]);
  const restaurant = cart?.restaurant;

  useEffect(() => {
    let current = true;
    setMenu([]);
    if (restaurant?.restaurant_id) api.getMenu(restaurant.restaurant_id).then((m) => current && setMenu(m.dishes), () => {});
    return () => {
      current = false;
    };
  }, [restaurant?.restaurant_id, profile]);

  if (!cart || !restaurant || cart.items.length === 0) {
    return (
      <section aria-labelledby="empty-title" className="mx-auto flex max-w-xl flex-col items-center py-10 text-center">
        <Genie className="h-44 w-44" />
        <h2 id="empty-title" className="sign mt-7 text-3xl sm:text-4xl">
          Your cart is empty
        </h2>
        <p className="mt-2 text-lg text-soft">Pick a dish from a restaurant, or tell Genie what you feel like eating.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={props.onBrowse} className={`${primaryButton} min-h-12 px-6 text-lg`}>
            See restaurants
          </button>
          <button type="button" onClick={props.onOpenGenie} className={`${quietButton} min-h-12 px-6 text-lg`}>
            Ask Genie
          </button>
        </div>
      </section>
    );
  }

  const inCart = (id: string) => cart.items.find((i) => i.dish_id === id)?.quantity ?? 0;
  const have = new Set(cart.items.map((i) => baseName(i.name)));
  // The best version of each kind of dish that is not on the slip yet.
  const more = [...menu]
    .filter((d) => !have.has(baseName(d.name)))
    .sort((a, b) => b.rating - a.rating || a.price - b.price)
    .filter((d, i, list) => list.findIndex((x) => baseName(x.name) === baseName(d.name)) === i)
    .slice(0, 8);

  return (
    <div className="min-w-0 space-y-9">
      <h2 className="sr-only sign lg:not-sr-only lg:!mb-5 lg:text-[2.6rem]">Your cart</h2>
      <section aria-labelledby="to-title" className="flex items-start gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <MapPin aria-hidden="true" className="mt-1 h-6 w-6 shrink-0 text-leaf" />
        <div className="min-w-0 flex-1">
          <h3 id="to-title" className="text-xl font-bold">
            Delivering to
          </h3>
          <p className="text-lg break-words">{cart.delivery_address}</p>
          <button type="button" onClick={props.onChangeAddress} className="min-h-10 font-semibold text-leaf underline underline-offset-4">
            Change address
          </button>
        </div>
      </section>
      <GenieStrip title="Want to change something? Just say it." asks={props.asks} placeholder="Make the dosa two, and add a sweet" onAsk={props.onAskGenie} />
      {more.length > 0 && (
        <Rail title={`More from ${restaurant.name}`}>
          {more.map((d) => (
            <DishTile key={d.dish_id} dish={d} restaurant={restaurant.name} inCart={inCart(d.dish_id)} busy={addingDish === d.dish_id} onChange={(quantity) => onDishQuantity(d.dish_id, quantity)} />
          ))}
        </Rail>
      )}
      <button type="button" onClick={() => props.onOpenMenu(restaurant.restaurant_id)} className={quietButton}>
        See the full menu
      </button>
    </div>
  );
}
