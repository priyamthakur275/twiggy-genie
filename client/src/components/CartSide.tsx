import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MapPin } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import type { CartData, DishData } from "../api";
import { fetchMenuCached, peekMenu, profileCacheScope } from "../lib/cache";
import type { DishCartMeta } from "../lib/cartOptimistic";
import { baseName } from "./DishPic";
import { DishTile } from "./DishRow";
import { Genie } from "./Genie";
import { GenieStrip } from "./GenieStrip";
import { primaryButton, quietButton, Rail } from "./ui";

interface CartSideProps {
  cart: CartData | null;
  profile: PublicProfile;
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number, meta?: DishCartMeta) => void;
  onChangeAddress: () => void;
  onOpenMenu: (restaurantId: string) => void;
  onBrowse: () => void;
  onOpenGenie: () => void;
  onAskGenie: (message: string) => void;
  asks: string[];
}

/** Next to the bill card: delivery destination and extra dishes from the same kitchen. */
export function CartSide(props: CartSideProps) {
  const { cart, profile, addingDish, onDishQuantity } = props;
  const scope = profileCacheScope(profile);
  const restaurant = cart?.restaurant;
  const restaurantRef = useRef(restaurant);
  restaurantRef.current = restaurant;
  const restaurantId = restaurant?.restaurant_id ?? "";
  const [menuState, setMenuState] = useState<{ scope: string; restaurantId: string; dishes: DishData[] } | null>(() => {
    if (!restaurantId) return null;
    const cached = peekMenu(restaurantId, scope);
    return cached ? { scope, restaurantId, dishes: cached.data.dishes } : null;
  });

  useEffect(() => {
    let current = true;
    if (!restaurantId) {
      setMenuState(null);
      return;
    }
    const cached = peekMenu(restaurantId, scope);
    if (cached) {
      setMenuState({ scope, restaurantId, dishes: cached.data.dishes });
      if (!cached.stale) return;
    }
    fetchMenuCached(restaurantId, scope).then(
      (m) => current && setMenuState({ scope, restaurantId, dishes: m.dishes }),
      () => {}
    );
    return () => {
      current = false;
    };
  }, [restaurantId, scope]);

  const handleTileChange = useCallback(
    (dish: DishData, quantity: number) => {
      const r = restaurantRef.current;
      onDishQuantity(dish.dish_id, quantity, {
        dish,
        restaurant: r
          ? {
              restaurant_id: r.restaurant_id,
              name: r.name,
              city: r.city,
              cuisine: r.cuisine,
              rating: r.rating,
              open_hours: r.open_hours,
              is_open: r.is_open,
            }
          : undefined,
      });
    },
    [onDishQuantity]
  );

  const menu = menuState && menuState.scope === scope && menuState.restaurantId === restaurantId ? menuState.dishes : [];
  const more = useMemo(() => {
    if (!cart || cart.items.length === 0) return [];
    const have = new Set(cart.items.map((i) => baseName(i.name)));
    return [...menu]
      .filter((d) => !have.has(baseName(d.name)))
      .sort((a, b) => b.rating - a.rating || a.price - b.price)
      .filter((d, i, list) => list.findIndex((x) => baseName(x.name) === baseName(d.name)) === i)
      .slice(0, 8);
  }, [menu, cart?.items]);

  if (!cart || !restaurant || cart.items.length === 0) {
    return (
      <section aria-labelledby="empty-title" className="mnc-shadow-sm mx-auto flex max-w-xl flex-col items-center rounded-3xl border border-line bg-white px-6 py-12 text-center">
        <Genie className="h-14 w-14" />
        <h2 id="empty-title" className="sign mt-5 text-2xl sm:text-3xl">
          Your cart is empty
        </h2>
        <p className="mt-2 text-base text-soft">Pick a dish from a restaurant, or ask Genie for suggestions that fit your profile.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <button type="button" onClick={props.onBrowse} className={`${primaryButton} min-h-11 px-6`}>
            See restaurants
          </button>
          <button type="button" onClick={props.onOpenGenie} className={`${quietButton} min-h-11 px-6`}>
            Ask Genie
          </button>
        </div>
      </section>
    );
  }

  const inCart = (id: string) => cart.items.find((i) => i.dish_id === id)?.quantity ?? 0;

  return (
    <div className="min-w-0 space-y-7">
      <h2 className="sr-only sign lg:not-sr-only lg:!mb-4 lg:text-[2.2rem]">Your cart</h2>
      <section aria-labelledby="to-title" className="mnc-shadow-sm flex items-start gap-3.5 rounded-2xl border border-line bg-white p-4 sm:p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-leaf-pale text-leaf">
          <MapPin aria-hidden="true" className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id="to-title" className="text-base font-bold text-ink">
            Delivering to
          </h3>
          <p className="mt-0.5 text-sm text-soft break-words">{cart.delivery_address}</p>
          <button type="button" onClick={props.onChangeAddress} className="mt-1 min-h-9 text-sm font-semibold text-leaf underline underline-offset-4 hover:text-leaf-dark">
            Change address
          </button>
        </div>
      </section>
      <GenieStrip title="Change something? Just say it." asks={props.asks} placeholder="Make the dosa two, and add a sweet" onAsk={props.onAskGenie} />
      {more.length > 0 && (
        <Rail title={`More from ${restaurant.name}`}>
          {more.map((d) => (
            <DishTile key={d.dish_id} dish={d} restaurant={restaurant.name} inCart={inCart(d.dish_id)} busy={addingDish === d.dish_id} onChange={handleTileChange} />
          ))}
        </Rail>
      )}
      <button type="button" onClick={() => props.onOpenMenu(restaurant.restaurant_id)} className={quietButton}>
        See the full menu
      </button>
    </div>
  );
}
