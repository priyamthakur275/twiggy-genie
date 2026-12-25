import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Clock, CloudRain, Heart, Leaf, MapPin, MessageSquare, Plug, Search, Star, Sun, Tag, Wallet, Zap } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type OrderData, type SearchData, type Weather } from "../api";
import { CuisineRow } from "./CuisineRow";
import { baseName, DishPic } from "./DishPic";
import { Genie } from "./Genie";
import { DishTile } from "./DishRow";
import { LeafTable, type ServedDish } from "./LeafTable";
import { STATUS_TEXT } from "./OrderTrack";
import { LoadingCards, RestaurantCard } from "./RestaurantCard";
import { allergenName, DIET_NAMES, LoadFailed, page, PhotoNote, primaryButton, quietButton, Rail, rupees, useAgain } from "./ui";

/** Filters that a tap on the home page sets in the restaurant list. */
export type BrowseStart = Partial<
  Record<"query" | "cuisine" | "min_rating" | "max_price" | "max_eta_minutes" | "sort", string>
> & { open_only?: boolean };

const QUICK_FILTERS: Array<{ label: string; start: BrowseStart; Icon: typeof Clock }> = [
  { label: "Open now", start: { open_only: true }, Icon: Clock },
  { label: "Top rated 4.3+", start: { min_rating: "4.3" }, Icon: Star },
  { label: "Under ₹200", start: { max_price: "200" }, Icon: Tag },
  { label: "Fastest delivery", start: { sort: "time" }, Icon: Zap },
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
  ["You say it your way", "In English, Hindi or Hinglish. Type it or speak it."],
  ["Genie finds and checks", "Diet, allergies, budget and time are checked by the server, not guessed by the AI."],
  ["Nothing happens without your yes", "You see the dishes, the total and the address first."],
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
      className={`inline-flex min-h-11 items-center gap-2 rounded-t-xl px-4 font-semibold ${mode === id ? "bg-white text-ink" : "text-white/85 hover:text-white"}`}
    >
      <Icon aria-hidden="true" className="h-4 w-4" />
      {label}
    </button>
  );

  return (
    <form role="search" onSubmit={submit} className="relative mt-11 max-w-2xl sm:mt-9">
      {/* Genie looks over the box that talks to it. */}
      <Genie className="pointer-events-none absolute right-1 bottom-[3.55rem] h-22 w-20 sm:right-6 sm:h-28 sm:w-28" />
      {tab("ask", "Ask Genie", MessageSquare)}
      {tab("search", "Search menus", Search)}
      <div className={`relative flex items-center gap-2 rounded-xl bg-white p-2 focus-within:ring-2 focus-within:ring-turmeric ${asking ? "rounded-tl-none" : ""}`}>
        <input
          type={asking ? "text" : "search"}
          aria-label={asking ? "Ask Genie for food" : "Search dishes or restaurants"}
          maxLength={asking ? 2000 : 100}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={asking ? "Something spicy under ₹300" : "Dosa, biryani or a restaurant"}
          className="min-h-12 min-w-0 flex-1 bg-transparent px-2.5 text-lg text-ink !shadow-none !outline-none placeholder:text-soft sm:px-3"
        />
        <button type="submit" className="min-h-12 shrink-0 rounded-lg bg-turmeric px-5 text-lg font-bold text-ink hover:brightness-95 sm:px-7">
          {asking ? "Ask" : "Search"}
        </button>
      </div>
    </form>
  );
}

/** A restaurant you have ordered from or saved. */
function UsualCard({ dish, name, line, onOpen, children }: { dish: string; name: string; line: string; onOpen: () => void; children: ReactNode }) {
  return (
    <li className="flex w-[19rem] shrink-0 snap-start items-center gap-4 rounded-2xl border border-line bg-white p-4 sm:w-[25.4rem]">
      <DishPic name={dish} restaurant={name} className="h-24 w-24 shrink-0 rounded-xl" />
      <div className="min-w-0 flex-1">
        <button type="button" aria-label={`Open the menu of ${name}`} onClick={onOpen} className="max-w-full truncate text-left text-xl leading-tight font-bold underline-offset-4 hover:underline">
          {name}
        </button>
        <p className="mb-2 truncate text-soft">{line}</p>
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
    // The old city's food must not stay on screen under the new city's name.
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
  const counts: Record<string, number> = {};
  for (const r of open) counts[r.cuisine] = (counts[r.cuisine] ?? 0) + 1;

  // The leaf shows different kinds of food, each from the best open restaurant that has it.
  const served: ServedDish[] = [];
  for (const r of best) {
    const dish = r.matching_dishes[0];
    if (dish && !served.some((s) => baseName(s.dish.name) === baseName(dish.name))) {
      served.push({ dish, restaurantId: r.restaurant_id, restaurantName: r.name });
    }
  }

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
      <section aria-labelledby="home-title" className="overflow-hidden bg-leaf text-white">
        <div className={`${page} grid items-center gap-x-6 pt-4 pb-7 lg:grid-cols-[1.25fr_1fr] lg:pt-6 lg:pb-7`}>
          <div className="relative z-10 min-w-0">
            {/* What every search on this page already respects: where, what and how much. */}
            <button type="button" onClick={props.onChangeAddress} className="num flex w-full items-start gap-4 rounded-xl bg-leaf-dark px-3.5 py-2 text-left text-[0.95rem] hover:brightness-125 sm:w-fit sm:max-w-full">
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-0.5">
              <span className="flex min-w-0 max-w-full items-center gap-1.5">
                <MapPin aria-hidden="true" className="h-4 w-4 shrink-0 text-turmeric" />
                <span className="truncate">{profile.address.includes(profile.city) ? profile.address : `${profile.address}, ${profile.city}`}</span>
              </span>
              <span className="flex min-w-0 max-w-full items-center gap-1.5">
                <Leaf aria-hidden="true" className="h-4 w-4 shrink-0 text-turmeric" />
                <span className="truncate">
                  {DIET_NAMES[profile.diet]}
                  {profile.allergens.length > 0 && `, no ${profile.allergens.map(allergenName).join(", no ")}`}
                </span>
              </span>
              <span className="flex items-center gap-1.5">
                <Wallet aria-hidden="true" className="h-4 w-4 shrink-0 text-turmeric" />
                Usually up to {rupees(profile.default_budget)}
              </span>
              </span>
              <span className="shrink-0 font-semibold underline underline-offset-4">Change</span>
            </button>
            <h2 id="home-title" className="sign mt-4 [overflow-wrap:anywhere] text-[clamp(2.1rem,4.6vw,3.6rem)] text-turmeric">
              {isGuest ? `${question}?` : `${question}, ${firstName}?`}
            </h2>
            {/* One line from the start, so the page does not move when the weather arrives. */}
            <p className="num mt-2 min-h-7 text-white/85 sm:text-lg">
              {weather ? (
                <>
                  {weather.raining ? <CloudRain aria-hidden="true" className="mr-1.5 inline h-5 w-5 align-[-0.2em] text-turmeric" /> : <Sun aria-hidden="true" className="mr-1.5 inline h-5 w-5 align-[-0.2em] text-turmeric" />}
                  {weather.temperature_c}°C{weather.raining && ", raining"} in {profile.city} (
                  <a href={weather.source.url} target="_blank" rel="noreferrer" className="underline underline-offset-4">
                    {weather.source.name}
                  </a>
                  )
                </>
              ) : (
                "Every dish below fits you."
              )}
            </p>
            <AskBox onAskGenie={onAskGenie} onBrowse={onBrowse} />
            <ul
              aria-label="Quick filters"
              className="no-bar -mx-4 mt-3 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:max-w-2xl sm:flex-wrap sm:px-0"
            >
              {QUICK_FILTERS.map(({ label, start, Icon }) => (
                <li key={label} className="shrink-0 snap-start">
                  <button
                    type="button"
                    onClick={() => onBrowse(start)}
                    className="inline-flex min-h-11 items-center gap-1.5 whitespace-nowrap rounded-full border border-white/30 bg-leaf-dark/75 px-3.5 text-[0.95rem] font-semibold text-white transition-colors hover:border-turmeric hover:bg-leaf-dark"
                  >
                    <Icon aria-hidden="true" className="h-4 w-4 shrink-0 text-turmeric" />
                    {label}
                  </button>
                </li>
              ))}
            </ul>
            <ul aria-label="Things to ask Genie" className="mt-2.5 flex flex-col items-start gap-2 sm:flex-row sm:flex-wrap">
              {asks.map((ask) => (
                <li key={ask}>
                  <button type="button" onClick={() => onAskGenie(ask)} className="min-h-11 rounded-full border border-white/40 px-4 py-1.5 text-left font-medium hover:border-turmeric hover:bg-leaf-dark">
                    {ask}
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="-mr-10 mt-3 -mb-20 sm:mx-auto sm:mt-0 sm:-mb-24 sm:w-[31rem] lg:my-0 lg:-mr-16 lg:ml-0 lg:w-auto">
            <LeafTable served={served} onOpen={onOpenMenu} />
          </div>
        </div>
      </section>

      <div className={`${page} space-y-10 pt-6 pb-14`}>
        {moving.length > 0 && (
          <button type="button" onClick={props.onSeeOrders} className="flex min-h-14 w-full items-center justify-between gap-3 rounded-xl bg-turmeric px-5 text-left text-lg font-semibold">
            <span>{moving.length === 1 ? `${moving[0]!.restaurant_name}: ${STATUS_TEXT[moving[0]!.status]}` : `You have ${moving.length} orders in progress`}</span>
            <span className="shrink-0 underline underline-offset-4">Track</span>
          </button>
        )}

        {error && <LoadFailed message={error} onAgain={again} />}
        {!all && !error && <LoadingCards count={8} />}
        {all && open.length === 0 && <p className="text-lg">{all.empty_reason}</p>}

        {open.length > 0 && (
          <section aria-label="Food categories">
            <h3 className="sign mb-3 text-2xl sm:text-[1.7rem]">What are you in the mood for?</h3>
            <CuisineRow counts={counts} onPick={(cuisine) => onBrowse({ cuisine })} />
          </section>
        )}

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
          <div className="rounded-3xl bg-cream px-4 py-6 sm:px-7 sm:py-8">
          <Rail title={`Under ₹${CHEAP}`} note="No delivery fee or tax is added to any price.">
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
          <button type="button" onClick={() => onBrowse({})} className={`${quietButton} min-h-12 w-full text-lg sm:w-auto sm:px-7`}>
            See all restaurants in {profile.city}
          </button>
        )}

        <section aria-labelledby="how-title" className="rounded-3xl bg-leaf-pale px-5 py-7 sm:px-9 sm:py-8">
          <h3 id="how-title" className="sign text-2xl sm:text-[1.7rem]">
            How Genie orders for you
          </h3>
          <ol className="mt-5 grid gap-5 sm:grid-cols-3 sm:gap-8">
            {STEPS.map(([title, text], i) => (
              <li key={title} className="flex gap-3.5">
                <span aria-hidden="true" className="num sign flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-leaf text-lg text-turmeric">
                  {i + 1}
                </span>
                <div>
                  <h4 className="text-xl leading-tight font-bold">{title}</h4>
                  <p className="mt-1 text-soft">{text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="connect-band" className="flex flex-col items-start justify-between gap-5 rounded-2xl bg-leaf-pale px-5 py-7 sm:px-9 sm:py-9 lg:flex-row lg:items-center">
          <Genie mood="happy" className="hidden h-32 w-32 sm:block" />
          <div className="flex-1">
            <h3 id="connect-band" className="sign text-2xl sm:text-3xl">
              Order from Claude, Cursor or your own assistant
            </h3>
            <p className="mt-2 max-w-[60ch] text-lg">
              Twiggy is an MCP server. Your assistant gets the same menus, cart and safety checks, and it still cannot order until you say yes.
            </p>
          </div>
          <button type="button" onClick={props.onConnect} className={`${primaryButton} min-h-12 shrink-0 px-6 text-lg`}>
            <Plug aria-hidden="true" className="h-5 w-5" />
            Connect an assistant
          </button>
        </section>
        <div>
          <p className="text-soft">Twiggy Genie is a contest demo. The restaurants, prices and deliveries are sample data, and nobody is charged.</p>
          <div className="-mt-8">
            <PhotoNote />
          </div>
        </div>
      </div>
    </div>
  );
}
