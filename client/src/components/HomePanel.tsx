import { useEffect, useState, type FormEvent } from "react";
import { ArrowUp, MapPin, Search } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type OrderData, type RestaurantData, type SearchData, type Weather } from "../api";
import { CUISINE_DISH, DishPic } from "./DishPic";
import { DishRow } from "./DishRow";
import { STATUS_TEXT } from "./OrderTrack";
import { LoadingCards, RestaurantCard } from "./RestaurantCard";
import { CUISINES, field, Notice, primaryButton, quietButton } from "./ui";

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
  onDishQuantity: (dishId: string, quantity: number) => void;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onReorder: (order: OrderData) => void;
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

/** Something to ask Genie because of the weather, when the weather stands out. */
function weatherAsk({ temperature_c, raining }: Weather): string | null {
  if (raining) return "It's raining. Something hot and crispy?";
  if (temperature_c >= 32) return "It's hot outside. Something light or sweet?";
  if (temperature_c < 20) return "It's chilly. Something warm and spicy?";
  return null;
}

interface ShelfProps {
  title: string;
  restaurants: RestaurantData[];
  favourites: string[];
  onOpen: (id: string) => void;
  onToggleFavourite: (id: string) => void;
}

function Shelf({ title, restaurants, favourites, onOpen, onToggleFavourite }: ShelfProps) {
  if (restaurants.length === 0) return null;
  return (
    <section aria-label={title} className="mt-9">
      <h3 className="sign text-2xl">{title}</h3>
      <ul className="mt-3 grid gap-3 sm:grid-cols-2">
        {restaurants.map((r) => (
          <RestaurantCard
            key={r.restaurant_id}
            restaurant={r}
            saved={favourites.includes(r.restaurant_id)}
            onOpen={() => onOpen(r.restaurant_id)}
            onToggleSaved={() => onToggleFavourite(r.restaurant_id)}
          />
        ))}
      </ul>
    </section>
  );
}

export function HomePanel(props: HomePanelProps) {
  const { firstName, profile, cart, orders, addingDish, onDishQuantity, favourites, onToggleFavourite, onBrowse, onAskGenie } = props;
  const [all, setAll] = useState<SearchData | null>(null);
  const [cheap, setCheap] = useState<SearchData | null>(null);
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [weather, setWeather] = useState<Weather | null>(null);

  useEffect(() => {
    let current = true;
    // The old city's food must not stay on screen under the new city's name.
    setAll(null);
    setCheap(null);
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

  useEffect(() => {
    let current = true;
    setWeather(null);
    api.getWeather().then((r) => current && setWeather(r.weather), () => {});
    return () => {
      current = false;
    };
  }, [profile.city]);

  const { greeting, asks: mealAsks } = mealNow(new Date());
  const forWeather = weather && weatherAsk(weather);
  const asks = forWeather ? [forWeather, ...mealAsks] : mealAsks;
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

  const shelf = { favourites, onToggleFavourite, onOpen: (id: string) => onBrowse({ restaurantId: id }) };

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
        {weather && (
          <p className="num mt-2 text-white/85">
            {weather.temperature_c}°C{weather.raining && " and raining"} in {profile.city},{" "}
            <a href={weather.source.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
              {weather.source.name}
            </a>
          </p>
        )}
        <form role="search" onSubmit={search} className="mt-5 flex max-w-xl gap-2">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Search dishes or restaurants</span>
            <Search aria-hidden="true" className="absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-soft" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search dosa or biryani" className={`${field} pl-10`} />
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
            <span>{moving.length === 1 ? `${moving[0]!.restaurant_name}: ${STATUS_TEXT[moving[0]!.status]}` : `You have ${moving.length} orders in progress`}</span>
            <span className="shrink-0 underline underline-offset-4">Track</span>
          </button>
        )}

        {error && <Notice tone="error">{error}</Notice>}
        {!all && !error && <LoadingCards count={6} />}
        {all && open.length === 0 && <p className="text-lg">{all.empty_reason}</p>}

        {cuisines.length > 0 && (
          <section aria-label="Food categories">
            <h3 className="sign text-2xl">What are you in the mood for?</h3>
            <ul className="no-bar mt-3 flex gap-2 overflow-x-auto pb-1 sm:gap-4">
              {cuisines.map((c) => (
                <li key={c.name} className="shrink-0">
                  <button type="button" onClick={() => onBrowse({ filters: { cuisine: c.name } })} className="flex w-27 flex-col items-center rounded-xl px-1 py-2 text-center hover:bg-leaf-pale sm:w-32">
                    <DishPic name={CUISINE_DISH[c.name] ?? ""} className="h-22 w-22 sm:h-26 sm:w-26" />
                    <span className="mt-2 leading-tight font-bold">{c.name}</span>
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
                  <DishPic name={o.items[0]?.name ?? ""} className="h-14 w-14" />
                  <div className="min-w-0 flex-1">
                    <button type="button" aria-label={`Open the menu of ${o.restaurant_name}`} onClick={() => onBrowse({ restaurantId: o.restaurant_id })} className="text-left font-bold underline-offset-4 hover:underline">
                      {o.restaurant_name}
                    </button>
                    <p className="truncate text-[0.95rem] text-soft">{o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")}</p>
                  </div>
                  <button type="button" aria-label={`Reorder from ${o.restaurant_name}`} onClick={() => props.onReorder(o)} className={`${primaryButton} shrink-0`}>
                    Reorder
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <Shelf title="Your favourites" restaurants={open.filter((r) => favourites.includes(r.restaurant_id))} {...shelf} />
        <Shelf title="Top rated near you" restaurants={best} {...shelf} />

        {cheapDishes.length > 0 && (
          <section aria-label={`Dishes under ₹${CHEAP}`} className="mt-9">
            <h3 className="sign text-2xl">Under ₹{CHEAP}</h3>
            <ul className="mt-2 divide-y divide-line border-y border-line xl:grid xl:grid-cols-2 xl:gap-x-10">
              {cheapDishes.map(({ dish, restaurant }) => (
                <DishRow key={dish.dish_id} dish={dish} restaurantName={restaurant} inCart={cart?.items.find((i) => i.dish_id === dish.dish_id)?.quantity ?? 0} busy={addingDish === dish.dish_id} onChange={(quantity) => onDishQuantity(dish.dish_id, quantity)} />
              ))}
            </ul>
          </section>
        )}

        <Shelf title="Quickest to reach you" restaurants={fastest} {...shelf} />

        {open.length > 0 && (
          <button type="button" onClick={() => onBrowse({})} className={`${quietButton} mt-7 w-full sm:w-auto`}>
            See all restaurants in {profile.city}
          </button>
        )}
      </div>
    </section>
  );
}
