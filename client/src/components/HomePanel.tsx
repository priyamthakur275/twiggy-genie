import { useEffect, useState, type FormEvent } from "react";
import { ArrowUp, Clock, MapPin, Search, Star } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type OrderData, type RestaurantData, type SearchData } from "../api";
import { DishRow } from "./DishRow";
import { CUISINES, field, Notice, quietButton, rupees } from "./ui";

/** Where a tap on the home page leads in the restaurant list. */
export interface BrowseStart {
  filters?: Partial<Record<"query" | "cuisine" | "max_price" | "max_eta_minutes" | "min_rating", string>>;
  restaurantId?: string;
}

interface HomePanelProps {
  firstName: string;
  profile: PublicProfile;
  cart: CartData | null;
  orders: OrderData[];
  addingDish: string | null;
  onAddDish: (dishId: string) => void;
  onBrowse: (start: BrowseStart) => void;
  onAskGenie: (message: string) => void;
  onChangeAddress: () => void;
  onSeeOrders: () => void;
}

const CHEAP = 150;

/** The greeting and three things to ask Genie, for the time of day in India. */
function mealNow(date: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(date));
  if (hour >= 5 && hour < 11) return { greeting: "Good morning", asks: ["A light breakfast under ₹200", "South Indian breakfast that arrives fast"] };
  if (hour >= 11 && hour < 16) return { greeting: "Good afternoon", asks: ["A filling lunch under ₹250", "Something healthy for lunch"] };
  if (hour >= 16 && hour < 19) return { greeting: "Good evening", asks: ["An evening snack, something crispy", "Kuch meetha chahiye, ₹150 ke andar"] };
  if (hour >= 19) return { greeting: "Good evening", asks: ["Dinner for two, nothing too heavy", "Something spicy under ₹300 in 30 minutes"] };
  return { greeting: "Up late", asks: ["A late-night bite that arrives fast", "Kuch meetha chahiye, ₹150 ke andar"] };
}

const dishNames = (r: RestaurantData) =>
  [...new Set(r.matching_dishes.map((d) => d.name.replace(/ \(.*/, "")))].slice(0, 2).join(", ");

function Shelf({ title, restaurants, onOpen }: { title: string; restaurants: RestaurantData[]; onOpen: (id: string) => void }) {
  return (
    <section aria-label={title} className="mt-9">
      <h3 className="sign text-2xl">{title}</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {restaurants.map((r) => (
          <li key={r.restaurant_id} className="relative flex flex-col rounded-xl border border-line p-4 hover:border-leaf">
            <button type="button" onClick={() => onOpen(r.restaurant_id)} className="text-left text-xl leading-tight font-bold after:absolute after:inset-0">
              {r.name}
            </button>
            <p className="text-soft">{r.cuisine}</p>
            <p className="mt-1 line-clamp-1 flex-1 text-[0.95rem]">{dishNames(r)}</p>
            <p className="num mt-3 flex flex-wrap items-center gap-x-4 text-[0.95rem]">
              <span className="inline-flex items-center gap-1 font-semibold">
                <Star aria-hidden="true" className="h-4 w-4 fill-turmeric text-ink" />
                <span className="sr-only">Rated</span>
                {r.rating}
              </span>
              <span className="inline-flex items-center gap-1 text-soft">
                <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                {r.eta_minutes} min
              </span>
              <span className="text-soft">from {rupees(r.min_dish_price)}</span>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function HomePanel(props: HomePanelProps) {
  const { firstName, profile, cart, orders, addingDish, onAddDish, onBrowse, onAskGenie } = props;
  const [all, setAll] = useState<SearchData | null>(null);
  const [cheap, setCheap] = useState<SearchData | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    Promise.all([api.search({ limit: "50" }), api.search({ limit: "50", max_price: String(CHEAP) })]).then(
      ([everything, affordable]) => {
        if (!current) return;
        setAll(everything);
        setCheap(affordable);
        setError(null);
      },
      (err) => current && setError(err instanceof ApiError ? err.message : "Could not reach the server. Try again.")
    );
    return () => {
      current = false;
    };
  }, [profile]);

  const { greeting, asks } = mealNow(new Date());
  const open = all?.restaurants ?? [];
  const best = [...open].sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes).slice(0, 4);
  const fastest = [...open].sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating).slice(0, 4);
  const cuisines = CUISINES.map((name) => ({ name, count: open.filter((r) => r.cuisine === name).length })).filter((c) => c.count > 0);
  // One dish from each restaurant, so the list is not all from one kitchen.
  const cheapDishes = (cheap?.restaurants ?? [])
    .flatMap((r) => r.matching_dishes.slice(0, 1).map((dish) => ({ dish, restaurant: r.name })))
    .sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price)
    .slice(0, 6);
  const again = orders
    .filter((o) => o.status !== "CANCELLED" && o.restaurant_city === profile.city)
    .filter((o, i, list) => list.findIndex((x) => x.restaurant_id === o.restaurant_id) === i)
    .slice(0, 3);
  const moving = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");

  function search(e: FormEvent) {
    e.preventDefault();
    onBrowse({ filters: { query: query.trim() } });
  }

  return (
    <section aria-labelledby="home-title" className="bg-white lg:rounded-xl">
      <div className="bg-leaf px-4 py-6 text-white sm:px-7 sm:py-8 lg:rounded-t-xl">
        <button type="button" onClick={props.onChangeAddress} className="flex min-h-11 max-w-full items-center gap-2 text-left text-white/85 hover:text-white">
          <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-turmeric" />
          <span className="truncate">{profile.address.includes(profile.city) ? profile.address : `${profile.address}, ${profile.city}`}</span>
          <span className="shrink-0 font-semibold underline underline-offset-4">Change</span>
        </button>
        <h2 id="home-title" className="sign mt-3 text-[clamp(2rem,5vw,3.1rem)] text-turmeric">
          {greeting}, {firstName}
        </h2>
        <form role="search" onSubmit={search} className="mt-5 flex max-w-xl gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search dishes or restaurants</span>
            <Search aria-hidden="true" className="absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-soft" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dosa, biryani, kulfi" className={`${field} pl-10`} />
          </label>
          <button type="submit" className="min-h-12 rounded-lg bg-turmeric px-5 font-semibold text-ink hover:brightness-95">
            Search
          </button>
        </form>
        <p className="mt-5 text-white/85">Or just tell Genie what you want:</p>
        <ul className="mt-2 flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap">
          {asks.map((ask) => (
            <li key={ask}>
              <button type="button" onClick={() => onAskGenie(ask)} className="flex min-h-11 items-center gap-2 rounded-full border border-white/35 px-4 text-left font-medium hover:border-turmeric hover:bg-leaf-dark">
                {ask}
                <ArrowUp aria-hidden="true" className="h-4 w-4 shrink-0 rotate-45 text-turmeric" />
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div className="px-4 pt-5 pb-7 sm:px-7">
        {moving.length > 0 && (
          <button type="button" onClick={props.onSeeOrders} className="mb-5 flex min-h-12 w-full items-center justify-between gap-3 rounded-lg bg-turmeric px-4 text-left font-semibold">
            <span>{moving.length === 1 ? `Your order from ${moving[0]!.restaurant_name} is on its way` : `${moving.length} orders are on their way`}</span>
            <span className="shrink-0 underline underline-offset-4">Track</span>
          </button>
        )}

        {error && <Notice tone="error">{error}</Notice>}
        {!all && !error && <p className="working text-soft">Finding food near you…</p>}
        {all && open.length === 0 && <p className="text-lg">{all.empty_reason}</p>}

        {cuisines.length > 0 && (
          <section aria-label="Food categories">
            <h3 className="sign text-2xl">What are you in the mood for?</h3>
            <ul className="mt-3 flex flex-wrap gap-2">
              {cuisines.map((c) => (
                <li key={c.name} className="grow basis-36">
                  <button type="button" onClick={() => onBrowse({ filters: { cuisine: c.name } })} className="h-full w-full rounded-xl bg-leaf-pale px-4 py-3 text-left hover:bg-turmeric">
                    <span className="sign block text-lg">{c.name}</span>
                    <span className="num text-sm text-soft">{c.count} open now</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {again.length > 0 && (
          <section aria-label="Order again" className="mt-9">
            <h3 className="sign text-2xl">Order again</h3>
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {again.map((o) => (
                <li key={o.restaurant_id} className="flex items-center justify-between gap-3 py-3">
                  <div className="min-w-0">
                    <p className="font-bold">{o.restaurant_name}</p>
                    <p className="truncate text-[0.95rem] text-soft">{o.items.map((i) => i.name).join(", ")}</p>
                  </div>
                  <button type="button" aria-label={`Open the menu of ${o.restaurant_name}`} onClick={() => onBrowse({ restaurantId: o.restaurant_id })} className={`${quietButton} shrink-0`}>
                    Open menu
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {best.length > 0 && <Shelf title="Top rated near you" restaurants={best} onOpen={(id) => onBrowse({ restaurantId: id })} />}

        {cheapDishes.length > 0 && (
          <section aria-label={`Dishes under ₹${CHEAP}`} className="mt-9">
            <h3 className="sign text-2xl">Under ₹{CHEAP}</h3>
            <ul className="mt-2 divide-y divide-line border-y border-line xl:grid xl:grid-cols-2 xl:gap-x-10">
              {cheapDishes.map(({ dish, restaurant }) => (
                <DishRow key={dish.dish_id} dish={dish} restaurantName={restaurant} inCart={cart?.items.find((i) => i.dish_id === dish.dish_id)?.quantity ?? 0} busy={addingDish === dish.dish_id} onAdd={() => onAddDish(dish.dish_id)} />
              ))}
            </ul>
          </section>
        )}

        {fastest.length > 0 && <Shelf title="Quickest to reach you" restaurants={fastest} onOpen={(id) => onBrowse({ restaurantId: id })} />}

        {open.length > 0 && (
          <button type="button" onClick={() => onBrowse({})} className={`${quietButton} mt-7 w-full sm:w-auto`}>
            See all restaurants in {profile.city}
          </button>
        )}
      </div>
    </section>
  );
}
