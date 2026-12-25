import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Clock, CloudRain, Heart, Leaf, MapPin, MessageSquare, Plug, Search, Star, Sun, Tag, Wallet, Zap } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type OrderData, type SearchData, type Weather } from "../api";
import { baseName, DishPic } from "./DishPic";
import { DishTile } from "./DishRow";
import { STATUS_TEXT } from "./OrderTrack";
import { LoadingCards, RestaurantCard } from "./RestaurantCard";
import { allergenName, DIET_NAMES, LoadFailed, page, PhotoNote, primaryButton, quietButton, Rail, Rating, rupees, useAgain } from "./ui";

/** Filters that a tap on the home page sets in the restaurant list. */
export type BrowseStart = Partial<
  Record<"query" | "cuisine" | "diet" | "min_rating" | "max_price" | "max_eta_minutes" | "sort", string>
> & { open_only?: boolean };

const QUICK_FILTERS: Array<{ label: string; start: BrowseStart; Icon: typeof Clock }> = [
  { label: "Open now", start: { open_only: true }, Icon: Clock },
  { label: "Top rated 4.3+", start: { min_rating: "4.3" }, Icon: Star },
  { label: "Under ₹200", start: { max_price: "200" }, Icon: Tag },
  { label: "Fastest delivery", start: { sort: "time" }, Icon: Zap },
];

/** Signature Swiggy "What's on your mind?" craving tiles using verified Wikimedia photos. */
const CRAVINGS: Array<{ label: string; photo: string; start: BrowseStart }> = [
  { label: "Dosa", photo: "Masala Dosa", start: { query: "Dosa" } },
  { label: "Biryani", photo: "Paneer Biryani", start: { cuisine: "Biryani" } },
  { label: "Paneer", photo: "Paneer Butter Masala", start: { query: "Paneer" } },
  { label: "Chaat", photo: "Sprouts Chaat", start: { query: "Chaat" } },
  { label: "Sweets", photo: "Gulab Jamun", start: { cuisine: "Desserts" } },
  { label: "Rolls", photo: "Chicken Kathi Roll", start: { query: "Roll" } },
  { label: "North Indian", photo: "Dal Makhani", start: { cuisine: "North Indian" } },
  { label: "South Indian", photo: "Idli Sambar", start: { cuisine: "South Indian" } },
];

interface HomePanelProps {
  firstName: string;
  isGuest?: boolean;
  profile: PublicProfile;
  cart: CartData | null;
  orders: OrderData[];
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number) => void;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onReorder: (order: OrderData) => void;
  onBrowse: (start: BrowseStart) => void;
  onOpenMenu: (restaurantId: string) => void;
  onAskGenie: (message: string) => void;
  onChangeAddress: () => void;
  onSeeOrders: () => void;
  onConnect: () => void;
}

const CHEAP = 150;

const STEPS = [
  ["Say it your way", "English, Hindi, or Hinglish. Type or speak to Genie."],
  ["Verified by code", "Diet, allergies, budget, and opening hours are enforced by the backend."],
  ["Order on your yes", "See the full itemized bill, ETA, and address before anything is placed."],
];

/** The question and two things to ask Genie, for the time of day in India. */
function mealNow(date: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(date));
  if (hour >= 5 && hour < 11) return { question: "What's for breakfast", asks: ["A light breakfast under ₹200", "South Indian breakfast that arrives fast"] };
  if (hour >= 11 && hour < 16) return { question: "What's for lunch", asks: ["A filling lunch under ₹250", "Something healthy for lunch"] };
  if (hour >= 16 && hour < 19) return { question: "Time for a snack", asks: ["An evening snack, something crispy", "Kuch meetha chahiye, ₹150 ke andar"] };
  if (hour >= 19 && hour < 23) return { question: "What's for dinner", asks: ["Dinner for two, nothing too heavy", "Something spicy under ₹300 in 30 minutes"] };
  return { question: "Hungry this late", asks: ["A late-night bite that arrives fast", "Kuch meetha chahiye, ₹150 ke andar"] };
}

/** Something to ask Genie because of the weather, when the weather stands out. */
function weatherAsk({ temperature_c, raining }: Weather): string | null {
  if (raining) return "It's raining. Something hot and crispy?";
  if (temperature_c >= 32) return "It's hot outside. Something light or sweet?";
  if (temperature_c < 20) return "It's chilly. Something warm and spicy?";
  return null;
}

/** One box with two uses: ask Genie in your own words, or search the menus by name. */
function AskBox({ onAskGenie, onBrowse }: Pick<HomePanelProps, "onAskGenie" | "onBrowse">) {
  const [mode, setMode] = useState<"ask" | "search">("ask");
  const [text, setText] = useState("");
  const asking = mode === "ask";

  function submit(e: FormEvent) {
    e.preventDefault();
    const wanted = text.trim();
    if (!asking) onBrowse({ query: wanted });
    else if (wanted) onAskGenie(wanted);
  }

  const tab = (id: "ask" | "search", label: string, Icon: typeof Search) => (
    <button
      type="button"
      aria-pressed={mode === id}
      onClick={() => setMode(id)}
      className={`inline-flex min-h-10 items-center gap-1.5 rounded-t-xl border border-b-0 px-4 text-sm font-semibold ${
        mode === id
          ? "border-line bg-white text-ink"
          : "border-transparent bg-transparent text-soft hover:text-ink"
      }`}
    >
      <Icon aria-hidden="true" className={`h-4 w-4 ${mode === id ? "text-leaf" : ""}`} />
      {label}
    </button>
  );

  return (
    <form role="search" onSubmit={submit} className="relative mt-5 max-w-2xl">
      <div className="flex gap-1">
        {tab("ask", "Ask Genie", MessageSquare)}
        {tab("search", "Search menus", Search)}
      </div>
      <div
        className={`mnc-card relative flex items-center gap-2 rounded-2xl border border-line bg-white p-1.5 focus-within:border-leaf focus-within:ring-2 focus-within:ring-leaf/20 ${
          asking ? "rounded-tl-none" : ""
        }`}
      >
        <input
          type={asking ? "text" : "search"}
          aria-label={asking ? "Ask Genie for food" : "Search dishes or restaurants"}
          maxLength={asking ? 2000 : 100}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={asking ? "Something spicy under ₹300 in 30 min" : "Dosa, biryani or a restaurant"}
          className="min-h-12 min-w-0 flex-1 bg-transparent px-3 text-base text-ink !shadow-none !outline-none placeholder:text-soft sm:text-lg"
        />
        <button
          type="submit"
          className="min-h-12 shrink-0 rounded-xl bg-leaf px-5 text-base font-bold text-white hover:bg-leaf-dark sm:px-7"
        >
          {asking ? "Ask" : "Search"}
        </button>
      </div>
    </form>
  );
}

/** A restaurant you have ordered from or saved. */
function UsualCard({ dish, name, line, onOpen, children }: { dish: string; name: string; line: string; onOpen: () => void; children: ReactNode }) {
  return (
    <li className="mnc-shadow-sm flex w-[19rem] shrink-0 snap-start items-center gap-3.5 rounded-2xl border border-line bg-white p-3.5 sm:w-[24rem]">
      <DishPic name={dish} restaurant={name} className="h-20 w-20 shrink-0 rounded-xl sm:h-22 sm:w-22" />
      <div className="min-w-0 flex-1">
        <button type="button" aria-label={`Open the menu of ${name}`} onClick={onOpen} className="max-w-full truncate text-left text-lg leading-tight font-bold text-ink underline-offset-4 hover:underline">
          {name}
        </button>
        <p className="mb-2 truncate text-sm text-soft">{line}</p>
        {children}
      </div>
    </li>
  );
}

export function HomePanel(props: HomePanelProps) {
  const { firstName, isGuest, profile, cart, orders, addingDish, onDishQuantity, favourites, onToggleFavourite, onBrowse, onOpenMenu, onAskGenie } = props;
  const [all, setAll] = useState<SearchData | null>(null);
  const [cheap, setCheap] = useState<SearchData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, again] = useAgain(error !== null);
  const [weather, setWeather] = useState<Weather | null>(null);

  useEffect(() => {
    let current = true;
    setAll(null);
    setCheap(null);
    setError(null);
    Promise.all([api.search({ limit: "50" }), api.search({ limit: "50", max_price: String(CHEAP) })]).then(
      ([everything, affordable]) => {
        if (!current) return;
        setAll(everything);
        setCheap(affordable);
      },
      (err) => current && setError(err instanceof ApiError ? err.message : "Could not reach the server. Try again.")
    );
    return () => {
      current = false;
    };
  }, [profile, attempt]);

  useEffect(() => {
    let current = true;
    setWeather(null);
    api.getWeather().then((r) => current && setWeather(r.weather), () => {});
    return () => {
      current = false;
    };
  }, [profile.city]);

  const { question, asks: mealAsks } = mealNow(new Date());
  const forWeather = weather && weatherAsk(weather);
  const asks = forWeather ? [forWeather, mealAsks[0]!] : mealAsks;
  const open = all?.restaurants ?? [];
  const best = [...open].sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
  const fastest = [...open].sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating).slice(0, 8);

  // Compact desktop showcase of real open dishes (distinct dish names).
  const featured = best
    .reduce<Array<{ dish: (typeof best)[number]["matching_dishes"][number]; restaurantId: string; restaurantName: string; eta: number; rating: number }>>((acc, r) => {
      const dish = r.matching_dishes[0];
      if (dish && acc.length < 4 && !acc.some((x) => baseName(x.dish.name) === baseName(dish.name))) {
        acc.push({ dish, restaurantId: r.restaurant_id, restaurantName: r.name, eta: r.eta_minutes, rating: r.rating });
      }
      return acc;
    }, []);

  // Each kind of dish once, from the kitchen that makes it best.
  const cheapDishes = (cheap?.restaurants ?? [])
    .flatMap((r) => r.matching_dishes.map((dish) => ({ dish, restaurant: r.name })))
    .sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price)
    .filter(({ dish }, i, list) => list.findIndex((x) => baseName(x.dish.name) === baseName(dish.name)) === i)
    .slice(0, 10);
  const past = orders
    .filter((o) => o.status !== "CANCELLED" && o.restaurant_city === profile.city)
    .filter((o, i, list) => list.findIndex((x) => x.restaurant_id === o.restaurant_id) === i)
    .slice(0, 6);
  const saved = open.filter((r) => favourites.includes(r.restaurant_id) && !past.some((o) => o.restaurant_id === r.restaurant_id));
  const moving = orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED");

  const shelf = (title: string, restaurants: typeof open) =>
    restaurants.length > 0 && (
      <Rail title={title}>
        {restaurants.map((r) => (
          <RestaurantCard
            key={r.restaurant_id}
            restaurant={r}
            saved={favourites.includes(r.restaurant_id)}
            onOpen={() => onOpenMenu(r.restaurant_id)}
            onToggleSaved={() => onToggleFavourite(r.restaurant_id)}
            className="w-[17rem] shrink-0 snap-start sm:w-[18.5rem]"
          />
        ))}
      </Rail>
    );

  return (
    <div>
      <section aria-labelledby="home-title" className="overflow-hidden border-b border-line bg-linear-to-br from-leaf-pale via-white to-white">
        <div className={`${page} grid items-center gap-8 pt-6 pb-8 lg:grid-cols-[1.25fr_0.95fr] lg:pt-8 lg:pb-10`}>
          <div className="min-w-0">
            <button
              type="button"
              onClick={props.onChangeAddress}
              className="num flex w-full items-center gap-3 rounded-full border border-line bg-white px-3.5 py-2 text-left text-sm font-medium text-ink shadow-xs hover:border-ink/25 sm:w-fit sm:max-w-full"
            >
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-leaf" />
                  <span className="truncate">{profile.address.includes(profile.city) ? profile.address : `${profile.address}, ${profile.city}`}</span>
                </span>
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <Leaf aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-veg" />
                  <span className="truncate">
                    {DIET_NAMES[profile.diet]}
                    {profile.allergens.length > 0 && `, no ${profile.allergens.map(allergenName).join(", no ")}`}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <Wallet aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-soft" />
                  Up to {rupees(profile.default_budget)}
                </span>
              </span>
              <span className="shrink-0 font-bold text-leaf">Change</span>
            </button>

            <h2 id="home-title" className="sign mt-5 [overflow-wrap:anywhere] text-[clamp(2rem,4.2vw,3.2rem)] text-ink">
              {isGuest ? `${question}?` : `${question}, ${firstName}?`}
            </h2>

            <p className="num mt-2 min-h-6 text-base text-soft">
              {weather ? (
                <>
                  {weather.raining ? <CloudRain aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-0.15em] text-leaf" /> : <Sun aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-0.15em] text-leaf" />}
                  {weather.temperature_c}°C{weather.raining && ", raining"} in {profile.city} ·{" "}
                  <a href={weather.source.url} target="_blank" rel="noreferrer" className="underline underline-offset-4 hover:text-ink">
                    {weather.source.name}
                  </a>
                </>
              ) : (
                "Every dish shown matches your saved diet and allergies."
              )}
            </p>

            <AskBox onAskGenie={onAskGenie} onBrowse={onBrowse} />

            <ul aria-label="Things to ask Genie" className="mt-3 flex flex-wrap gap-2">
              {asks.map((ask) => (
                <li key={ask}>
                  <button
                    type="button"
                    onClick={() => onAskGenie(ask)}
                    className="min-h-10 rounded-full bg-steel px-3.5 py-1.5 text-left text-sm font-medium text-ink hover:bg-charcoal hover:text-white"
                  >
                    {ask}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="hidden grid-cols-2 gap-3.5 lg:grid">
            {featured.length > 0
              ? featured.map(({ dish, restaurantId, restaurantName, eta, rating }) => (
                  <button
                    key={dish.dish_id}
                    type="button"
                    onClick={() => onOpenMenu(restaurantId)}
                    className="card mnc-shadow-sm group overflow-hidden rounded-2xl border border-line bg-white text-left"
                  >
                    <div className="relative overflow-hidden">
                      <DishPic name={dish.name} big now restaurant={restaurantName} className="zoom aspect-[16/10] w-full" />
                      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1/2 bg-linear-to-t from-black/70 to-transparent" />
                      <span className="num absolute bottom-2 left-2.5 text-xs font-extrabold tracking-wide text-white uppercase">
                        {rupees(dish.price)}
                      </span>
                    </div>
                    <div className="p-3">
                      <p className="truncate text-sm font-bold text-ink">{baseName(dish.name)}</p>
                      <p className="num mt-1 flex items-center justify-between gap-2 text-xs text-soft">
                        <span className="truncate">{restaurantName}</span>
                        <span className="shrink-0 font-semibold">{eta} min</span>
                      </p>
                      <div className="mt-1.5">
                        <Rating value={rating} />
                      </div>
                    </div>
                  </button>
                ))
              : [0, 1, 2, 3].map((i) => (
                  <div key={i} aria-hidden="true" className="working overflow-hidden rounded-2xl border border-line bg-white">
                    <div className="aspect-[16/10] w-full bg-steel" />
                    <div className="space-y-2 p-3">
                      <div className="h-4 w-2/3 rounded bg-steel" />
                      <div className="h-3 w-1/2 rounded bg-steel" />
                      <div className="h-5 w-12 rounded bg-steel" />
                    </div>
                  </div>
                ))}
          </div>
        </div>
      </section>

      <div className={`${page} space-y-9 pt-6 pb-14`}>
        {/* Signature Swiggy "What's on your mind?" circular real-photo strip + single-row filter pills */}
        <div className="space-y-4">
          <section aria-label="What's on your mind?">
            <h3 className="sign mb-3 text-xl sm:text-2xl">What&apos;s on your mind?</h3>
            <ul className="no-bar relative -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-2 overflow-x-auto px-4 py-1 sm:-mx-1 sm:gap-4 sm:px-1">
              {CRAVINGS.map(({ label, photo, start }) => (
                <li key={label} className="flex shrink-0 snap-start justify-center lg:flex-1">
                  <button
                    type="button"
                    onClick={() => onBrowse(start)}
                    className="card flex w-22 flex-col items-center rounded-2xl px-1 pt-1 pb-2 text-center sm:w-28"
                  >
                    <span className="block overflow-hidden rounded-full border-2 border-white bg-steel shadow-sm">
                      <DishPic name={photo} big className="zoom h-18 w-18 rounded-full sm:h-24 sm:w-24" />
                    </span>
                    <span className="mt-2 text-xs leading-tight font-bold text-ink sm:text-sm">{label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <div className="no-bar -mx-4 flex items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
            <ul aria-label="Quick filters" className="flex shrink-0 items-center gap-2">
              {QUICK_FILTERS.map(({ label, start, Icon }) => (
                <li key={label} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => onBrowse(start)}
                    className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink shadow-xs hover:border-ink hover:bg-ink hover:text-white"
                  >
                    <Icon aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-leaf" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
            <button
              type="button"
              aria-pressed={profile.diet === "veg" || profile.diet === "jain"}
              onClick={() => onBrowse({ diet: "veg" })}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold shadow-xs ${
                profile.diet === "veg" || profile.diet === "jain"
                  ? "border-ink bg-ink text-white"
                  : "border-line bg-white text-ink hover:border-veg hover:bg-emerald-50 hover:text-veg"
              }`}
            >
              <Leaf aria-hidden="true" className={`h-3.5 w-3.5 shrink-0 ${profile.diet === "veg" || profile.diet === "jain" ? "text-emerald-300" : "text-veg"}`} />
              Pure Veg
            </button>
          </div>
        </div>

        {moving.length > 0 && (
          <button
            type="button"
            onClick={props.onSeeOrders}
            className="mnc-card flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl bg-charcoal px-5 text-left text-base font-semibold text-white hover:bg-stone-800"
          >
            <span className="flex items-center gap-2.5">
              <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-leaf" />
              {moving.length === 1 ? `${moving[0]!.restaurant_name}: ${STATUS_TEXT[moving[0]!.status]}` : `You have ${moving.length} orders in progress`}
            </span>
            <span className="shrink-0 font-bold text-orange-300 underline underline-offset-4">Track</span>
          </button>
        )}

        {error && <LoadFailed message={error} onAgain={again} />}
        {!all && !error && <LoadingCards count={6} />}
        {all && open.length === 0 && <p className="text-base text-soft">{all.empty_reason}</p>}

        {past.length > 0 && (
          <Rail title="Order again">
            {past.map((o) => (
              <UsualCard key={o.restaurant_id} dish={o.items[0]?.name ?? ""} name={o.restaurant_name} line={o.items.map((i) => `${i.quantity} × ${i.name}`).join(", ")} onOpen={() => onOpenMenu(o.restaurant_id)}>
                <button type="button" aria-label={`Reorder from ${o.restaurant_name}`} onClick={() => props.onReorder(o)} className={primaryButton}>
                  Reorder
                </button>
              </UsualCard>
            ))}
          </Rail>
        )}

        {saved.length > 0 && (
          <Rail title="Your favourites">
            {saved.map((r) => (
              <UsualCard key={r.restaurant_id} dish={r.matching_dishes[0]?.name ?? ""} name={r.name} line={`${r.cuisine}, ${r.eta_minutes} min`} onOpen={() => onOpenMenu(r.restaurant_id)}>
                <button type="button" aria-label={`See the menu of ${r.name}`} onClick={() => onOpenMenu(r.restaurant_id)} className={quietButton}>
                  <Heart aria-hidden="true" className="h-4 w-4 fill-chilli text-chilli" />
                  See menu
                </button>
              </UsualCard>
            ))}
          </Rail>
        )}

        {shelf(`Top rated in ${profile.city}`, best.slice(0, 8))}

        {cheapDishes.length > 0 && (
          <div className="rounded-3xl border border-line bg-white px-4 py-6 shadow-xs sm:px-7 sm:py-7">
            <Rail title={`Under ₹${CHEAP}`} note="Final menu price — zero delivery fee or hidden tax.">
              {cheapDishes.map(({ dish, restaurant }) => (
                <DishTile
                  key={dish.dish_id}
                  dish={dish}
                  restaurantName={restaurant}
                  inCart={cart?.items.find((i) => i.dish_id === dish.dish_id)?.quantity ?? 0}
                  busy={addingDish === dish.dish_id}
                  onChange={(quantity) => onDishQuantity(dish.dish_id, quantity)}
                />
              ))}
            </Rail>
          </div>
        )}

        {shelf("Quickest to reach you", fastest)}

        {open.length > 0 && (
          <button type="button" onClick={() => onBrowse({})} className={`${quietButton} min-h-12 w-full text-base sm:w-auto sm:px-7`}>
            See all restaurants in {profile.city}
          </button>
        )}

        <section aria-labelledby="how-title" className="rounded-3xl border border-line bg-white px-5 py-7 shadow-xs sm:px-8 sm:py-8">
          <h3 id="how-title" className="sign text-xl sm:text-2xl">
            How Genie orders for you
          </h3>
          <ol className="mt-5 grid gap-6 sm:grid-cols-3">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3.5">
                <span aria-hidden="true" className="num flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-leaf-pale text-sm font-extrabold text-leaf">
                  0{i + 1}
                </span>
                <div>
                  <h4 className="text-base leading-snug font-bold text-ink">{title}</h4>
                  <p className="mt-1 text-sm text-soft">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="connect-band" className="flex flex-col items-start justify-between gap-5 rounded-3xl bg-ink px-6 py-8 text-white sm:px-9 lg:flex-row lg:items-center">
          <div className="flex-1">
            <p className="text-xs font-bold tracking-wider text-orange-300 uppercase">MCP Server · 8 Verified Tools</p>
            <h3 id="connect-band" className="sign mt-2 text-2xl sm:text-3xl">
              Order from Claude, Cursor, or your own assistant
            </h3>
            <p className="mt-2 max-w-[60ch] text-base text-slate-300">
              Every assistant gets the exact same menus, cart, and server-side safety guardrails — and cannot place an order until you say yes.
            </p>
          </div>
          <button type="button" onClick={props.onConnect} className={`${primaryButton} min-h-12 shrink-0 px-6 text-base`}>
            <Plug aria-hidden="true" className="h-4 w-4" />
            Connect an assistant
          </button>
        </section>
        <div>
          <p className="text-sm text-soft">Twiggy Genie is a contest demo. Restaurants, prices, and deliveries use sample data; nobody is charged.</p>
          <div className="-mt-8">
            <PhotoNote />
          </div>
        </div>
      </div>
    </div>
  );
}
