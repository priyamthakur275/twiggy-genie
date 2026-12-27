import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { Clock, CloudRain, Heart, Leaf, MapPin, MessageSquare, Plug, Search, Star, Sun, Tag, Wallet, Zap } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type DishData, type OrderData, type RestaurantData, type SearchData, type Weather } from "../api";
import { fetchSearchCached, peekSearch, prefetchMenu, profileCacheScope } from "../lib/cache";
import type { DishCartMeta } from "../lib/cartOptimistic";
import { baseName, DishPic } from "./DishPic";
import { DishTile } from "./DishRow";
import { Genie } from "./Genie";
import { STATUS_TEXT } from "./OrderTrack";
import { LoadingCards, RestaurantCard } from "./RestaurantCard";
import { allergenName, DIET_NAMES, LoadFailed, page, primaryButton, quietButton, Rail, rupees, useAgain } from "./ui";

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

/** Curated craving tiles using real verified Wikimedia photos. */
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

const HERO_INTENTS = [
  "Veg dinner under ₹350",
  "Jain options open now",
  "Something quick, in 30 mins",
];

interface HomePanelProps {
  firstName: string;
  isGuest?: boolean;
  profile: PublicProfile;
  cart: CartData | null;
  orders: OrderData[];
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number, meta?: DishCartMeta) => void;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onReorder: (order: OrderData) => void;
  onBrowse: (start: BrowseStart) => void;
  onOpenMenu: (restaurantId: string) => void;
  onAskGenie: (message: string) => void;
  onPrefillGenie: (message: string) => void;
  onChangeAddress: () => void;
  onSeeOrders: () => void;
  onConnect: () => void;
}

const CHEAP = 150;
const HOME_ALL_FILTERS = { limit: "50" };
const HOME_CHEAP_FILTERS = { limit: "50", max_price: String(CHEAP) };

const STEPS = [
  ["Say it your way", "English, Hindi, or Hinglish. Type or speak with Genie."],
  ["We check it for you", "Your diet, allergies, budget and the restaurant's opening hours."],
  ["Wait for your reply", "You see the full bill, delivery time and address first."],
];

/** The greeting headline for the time of day in India. */
function mealNow(date: Date) {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: "Asia/Kolkata" }).format(date));
  if (hour >= 5 && hour < 11) return "What's for breakfast";
  if (hour >= 11 && hour < 16) return "What's for lunch";
  if (hour >= 16 && hour < 19) return "Time for a snack";
  if (hour >= 19 && hour < 23) return "What's for dinner";
  return "Hungry this late";
}

/** Crisp white elevated Ask Genie / Search bar inside the light Swiggy-style Home hero. */
function AskBox({ onAskGenie, onBrowse }: Pick<HomePanelProps, "onAskGenie" | "onBrowse">) {
  const [mode, setMode] = useState<"ask" | "search">("ask");
  const [text, setText] = useState("");
  const asking = mode === "ask";

  function submit(e: FormEvent) {
    e.preventDefault();
    const wanted = text.trim();
    if (!asking) onBrowse({ query: wanted });
    else if (wanted) onAskGenie(wanted);
    else onAskGenie("Show me top rated dishes open now");
  }

  const tab = (id: "ask" | "search", label: string, Icon: typeof Search) => (
    <button
      type="button"
      aria-pressed={mode === id}
      onClick={() => setMode(id)}
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-bold tracking-wide transition-colors ${
        mode === id
          ? "bg-leaf text-white shadow-xs"
          : "text-ink/75 hover:bg-steel hover:text-ink"
      }`}
    >
      <Icon aria-hidden="true" className="h-3.5 w-3.5" />
      {label}
    </button>
  );

  return (
    <form role="search" onSubmit={submit} className="relative mt-4 max-w-2xl sm:mt-5">
      <div className="mb-2 inline-flex gap-1 rounded-full border border-line bg-white p-1 shadow-2xs">
        {tab("ask", "Ask Genie", MessageSquare)}
        {tab("search", "Search", Search)}
      </div>
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-white p-1.5 shadow-[0_8px_28px_-8px_rgba(40,44,63,0.16)] focus-within:border-brand-bright focus-within:ring-2 focus-within:ring-brand-bright/20">
        <span aria-hidden="true" className="ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-obsidian">
          <Genie bare className="h-5 w-5" />
        </span>
        <input
          type={asking ? "text" : "search"}
          aria-label={asking ? "Ask Genie for food" : "Search dishes or restaurants"}
          maxLength={asking ? 2000 : 100}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={asking ? "Dosa, biryani, veg dinner…" : "Search dosa, biryani, or a restaurant…"}
          className="min-h-12 min-w-0 flex-1 bg-transparent px-1.5 text-base text-ink !shadow-none !outline-none placeholder:text-muted sm:text-[1.05rem]"
        />
        <button
          type="submit"
          className="min-h-11 shrink-0 rounded-xl bg-leaf px-4 text-sm font-bold text-white shadow-sm hover:bg-leaf-dark sm:px-6 sm:text-base"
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
    <li className="mnc-card flex w-[19rem] shrink-0 snap-start items-center gap-3.5 rounded-2xl border border-line bg-white p-3.5 sm:w-[24rem]">
      <span onClick={onOpen} className="shrink-0 cursor-pointer">
        <DishPic name={dish} restaurant={name} className="h-20 w-20 rounded-xl sm:h-22 sm:w-22" />
      </span>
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
  const scope = profileCacheScope(profile);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const [data, setData] = useState<{ scope: string; all: SearchData; cheap: SearchData } | null>(() => {
    const a = peekSearch(HOME_ALL_FILTERS, scope);
    const c = peekSearch(HOME_CHEAP_FILTERS, scope);
    return a && c ? { scope, all: a.data, cheap: c.data } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [attempt, again] = useAgain(error !== null);
  const [weather, setWeather] = useState<Weather | null>(null);

  const all = data?.scope === scope ? data.all : null;
  const cheap = data?.scope === scope ? data.cheap : null;

  useEffect(() => {
    let current = true;
    const cachedAll = peekSearch(HOME_ALL_FILTERS, scope);
    const cachedCheap = peekSearch(HOME_CHEAP_FILTERS, scope);
    if (cachedAll && cachedCheap) {
      setData({ scope, all: cachedAll.data, cheap: cachedCheap.data });
      setError(null);
      if (!cachedAll.stale && !cachedCheap.stale && attempt === 0) {
        return () => {
          current = false;
        };
      }
    } else {
      setError(null);
    }

    const force = attempt > 0;
    Promise.all([
      fetchSearchCached(HOME_ALL_FILTERS, scope, force),
      fetchSearchCached(HOME_CHEAP_FILTERS, scope, force),
    ]).then(
      ([everything, affordable]) => {
        if (!current) return;
        setData({ scope, all: everything, cheap: affordable });
        setError(null);
      },
      (err) => {
        if (!current) return;
        if (!(cachedAll && cachedCheap)) {
          setError(err instanceof ApiError ? err.message : "Could not load restaurants right now. Try again.");
        }
      }
    );
    return () => {
      current = false;
    };
  }, [scope, attempt]);

  useEffect(() => {
    let current = true;
    setWeather(null);
    api.getWeather().then((r) => current && setWeather(r.weather), () => {});
    return () => {
      current = false;
    };
  }, [profile.city]);

  const handlePrefetch = useCallback((restaurantId: string) => {
    prefetchMenu(restaurantId, scopeRef.current);
  }, []);

  const question = useMemo(() => mealNow(new Date()), []);
  const open = all?.restaurants ?? [];
  const topRated = useMemo(() => {
    const candidates = open.filter((r) => r.rating >= 4.3);
    return [...(candidates.length > 0 ? candidates : open)]
      .sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes)
      .slice(0, 8);
  }, [open]);
  const fastest = useMemo(
    () => [...open].sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating).slice(0, 8),
    [open]
  );
  const pocketFriendly = useMemo(
    () =>
      open
        .filter((r) => r.min_dish_price <= 200)
        .sort((a, b) => a.min_dish_price - b.min_dish_price || b.rating - a.rating)
        .slice(0, 8),
    [open]
  );

  const heroPhoto = profile.diet === "veg" || profile.diet === "jain" ? "Paneer Biryani" : "Hyderabadi Chicken Biryani";

  // Each kind of dish once, from the kitchen that makes it best.
  const cheapDishes = useMemo(
    () =>
      (cheap?.restaurants ?? [])
        .flatMap((r) => r.matching_dishes.map((dish) => ({ dish, restaurant: r.name, source: r })))
        .sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price)
        .filter(({ dish }, i, list) => list.findIndex((x) => baseName(x.dish.name) === baseName(dish.name)) === i)
        .slice(0, 10),
    [cheap]
  );

  const cheapSourceMap = useMemo(() => {
    const map = new Map<string, RestaurantData>();
    for (const item of cheapDishes) map.set(item.dish.dish_id, item.source);
    return map;
  }, [cheapDishes]);
  const cheapSourceMapRef = useRef(cheapSourceMap);
  cheapSourceMapRef.current = cheapSourceMap;

  const handleTileChange = useCallback(
    (dish: DishData, quantity: number) => {
      const r = cheapSourceMapRef.current.get(dish.dish_id);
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

  const past = useMemo(
    () =>
      orders
        .filter((o) => o.status !== "CANCELLED" && o.restaurant_city === profile.city)
        .filter((o, i, list) => list.findIndex((x) => x.restaurant_id === o.restaurant_id) === i)
        .slice(0, 6),
    [orders, profile.city]
  );
  const saved = useMemo(
    () => open.filter((r) => favourites.includes(r.restaurant_id) && !past.some((o) => o.restaurant_id === r.restaurant_id)),
    [open, favourites, past]
  );
  const moving = useMemo(
    () => orders.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED"),
    [orders]
  );

  const shelf = (title: string, restaurants: typeof open, onSeeAll?: () => void) =>
    restaurants.length > 0 && (
      <Rail title={title} onSeeAll={onSeeAll}>
        {restaurants.map((r) => (
          <RestaurantCard
            key={r.restaurant_id}
            restaurant={r}
            saved={favourites.includes(r.restaurant_id)}
            onOpen={onOpenMenu}
            onToggleSaved={onToggleFavourite}
            onPrefetch={handlePrefetch}
            className="w-[17rem] shrink-0 snap-start sm:w-[18.5rem]"
          />
        ))}
      </Rail>
    );

  return (
    <div>
      {/* Crisp Swiggy-inspired Light Warm Hero */}
      <section aria-labelledby="home-title" className="relative overflow-hidden border-b border-line bg-linear-to-b from-[#fff3e8] via-[#fffaf5] to-white text-ink">
        <div className={`${page} relative grid items-center gap-8 pt-5 pb-6 sm:pt-6 sm:pb-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:pt-8 lg:pb-9`}>
          <div className="max-w-2xl min-w-0">
            <button
              type="button"
              onClick={props.onChangeAddress}
              className="num flex w-full items-center gap-3 rounded-full border border-line bg-white px-3.5 py-2 text-left text-xs font-medium text-ink shadow-2xs hover:border-brand-bright sm:w-fit sm:max-w-full sm:text-sm"
            >
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-leaf" />
                  <span className="truncate font-semibold">{profile.address.includes(profile.city) ? profile.address : `${profile.address}, ${profile.city}`}</span>
                </span>
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <Leaf aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-veg" />
                  <span className="truncate">
                    {DIET_NAMES[profile.diet]}
                    {profile.allergens.length > 0 && `, no ${profile.allergens.map(allergenName).join(", no ")}`}
                  </span>
                </span>
                <span className="flex items-center gap-1 text-soft">
                  <Wallet aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
                  Up to {rupees(profile.default_budget)}
                </span>
              </span>
              <span className="shrink-0 font-bold text-leaf">Change</span>
            </button>

            <h2 id="home-title" className="sign mt-4 [overflow-wrap:anywhere] text-[clamp(1.9rem,4.2vw,3.1rem)] text-ink">
              {isGuest ? `${question}?` : `${question}, ${firstName}?`}
            </h2>

            <p className="num mt-1.5 min-h-6 text-sm text-soft sm:text-base">
              {weather ? (
                <>
                  {weather.raining ? <CloudRain aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-0.15em] text-leaf" /> : <Sun aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-0.15em] text-leaf" />}
                  {weather.temperature_c}°C{weather.raining && ", raining"} in {profile.city} ·{" "}
                  <a href={weather.source.url} target="_blank" rel="noreferrer" className="font-semibold text-ink underline underline-offset-4 hover:text-leaf">
                    {weather.source.name}
                  </a>
                </>
              ) : (
                "Only dishes that fit your diet. Genie shows the summary and waits for your reply."
              )}
            </p>

            <AskBox onAskGenie={onAskGenie} onBrowse={onBrowse} />

            <ul aria-label="Things to ask Genie" className="mt-3 flex flex-wrap gap-2 sm:mt-3.5">
              {HERO_INTENTS.map((ask) => (
                <li key={ask}>
                  <button
                    type="button"
                    onClick={() => onAskGenie(ask)}
                    className="min-h-9 rounded-full border border-line bg-white px-3.5 py-1.5 text-left text-xs font-semibold text-ink shadow-2xs hover:border-brand-bright hover:bg-leaf-pale hover:text-leaf sm:text-sm"
                  >
                    {ask}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div aria-hidden="true" className="relative hidden lg:block">
            <div className="pointer-events-none absolute -inset-4 rounded-[2rem] bg-radial from-brand-bright/20 via-brand-bright/5 to-transparent blur-xl" />
            <div className="relative overflow-hidden rounded-3xl border border-white bg-white p-2 shadow-[0_24px_56px_-18px_rgba(40,44,63,0.24)] ring-1 ring-line/70">
              <DishPic name={heroPhoto} big now priority="high" className="aspect-[4/3] w-full rounded-2xl" />
            </div>
          </div>
        </div>
      </section>

      <div className={`${page} space-y-10 pt-8 pb-16`}>
        {/* Swiggy-inspired borderless circular "What's on your mind?" strip + single-row filter pills */}
        <div className="space-y-5">
          <section aria-label="What's on your mind?">
            <h3 className="sign mb-3.5 text-xl sm:text-2xl">What&apos;s on your mind?</h3>
            <ul className="no-bar relative -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1 sm:-mx-1 sm:gap-5 sm:px-1">
              {CRAVINGS.map(({ label, photo, start }) => (
                <li key={label} className="flex shrink-0 snap-start justify-center lg:flex-1">
                  <button
                    type="button"
                    onClick={() => onBrowse(start)}
                    className="card flex w-22 flex-col items-center rounded-2xl px-1 pt-1 pb-1.5 text-center sm:w-26"
                  >
                    <span className="block overflow-hidden rounded-full bg-steel shadow-[0_4px_14px_rgba(2,6,12,0.08)]">
                      <DishPic name={photo} big className="zoom aspect-square h-18 w-18 rounded-full sm:h-22 sm:w-22" />
                    </span>
                    <span className="mt-2.5 text-xs leading-tight font-bold text-ink sm:text-sm">{label}</span>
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
                    className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink shadow-2xs hover:border-ink hover:bg-steel"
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
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-semibold shadow-2xs ${
                profile.diet === "veg" || profile.diet === "jain"
                  ? "border-veg bg-emerald-50 text-veg"
                  : "border-line bg-white text-ink hover:border-veg hover:bg-emerald-50 hover:text-veg"
              }`}
            >
              <Leaf aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-veg" />
              Veg only
            </button>
          </div>
        </div>

        <hr className="border-line" />

        {moving.length > 0 && (
          <button
            type="button"
            onClick={props.onSeeOrders}
            className="flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl border border-orange-200 bg-leaf-pale px-5 text-left text-base font-bold text-ink shadow-2xs hover:border-brand-bright"
          >
            <span className="flex items-center gap-2.5">
              <span aria-hidden="true" className="pulse-live h-2.5 w-2.5 rounded-full bg-veg" />
              {moving.length === 1 ? `${moving[0]!.restaurant_name}: ${STATUS_TEXT[moving[0]!.status]}` : `You have ${moving.length} orders in progress`}
            </span>
            <span className="shrink-0 font-bold text-leaf underline underline-offset-4">Track</span>
          </button>
        )}

        {error && <LoadFailed message={error} onAgain={again} />}
        {!all && !error && <LoadingCards count={6} />}
        {all && open.length === 0 && (
          <div className="mnc-shadow-sm space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6">
            <p className="max-w-[60ch] text-base text-soft">{all.empty_reason}</p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={() => props.onPrefillGenie("What's good and open right now?")}
                className={primaryButton}
              >
                Ask Genie for ideas
              </button>
              <button type="button" onClick={() => onBrowse({})} className={quietButton}>
                See all restaurants
              </button>
            </div>
            <div>
              <p className="micro-label mb-2 text-muted">Popular picks</p>
              <ul aria-label="Popular searches" className="flex flex-wrap gap-2">
                {CRAVINGS.slice(0, 4).map(({ label, start }) => (
                  <li key={label}>
                    <button
                      type="button"
                      onClick={() => onBrowse(start)}
                      className="min-h-9 rounded-full border border-line bg-ivory px-3.5 text-sm font-semibold text-ink hover:border-obsidian hover:bg-obsidian hover:text-white"
                    >
                      {label}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          </div>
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

        {shelf(`Top rated in ${profile.city}`, topRated, () => onBrowse({ min_rating: "4.3" }))}

        {cheapDishes.length > 0 && (
          <div className="rounded-3xl bg-cream px-4 py-6 sm:px-7 sm:py-7">
            <Rail title={`Under ₹${CHEAP}`} note="No delivery fee added.">
              {cheapDishes.map(({ dish, restaurant }) => (
                <DishTile
                  key={dish.dish_id}
                  dish={dish}
                  restaurantName={restaurant}
                  inCart={cart?.items.find((i) => i.dish_id === dish.dish_id)?.quantity ?? 0}
                  busy={addingDish === dish.dish_id}
                  onChange={handleTileChange}
                />
              ))}
            </Rail>
          </div>
        )}

        {shelf("Fastest to your door", fastest, () => onBrowse({ sort: "time" }))}

        {shelf("Pocket-friendly picks", pocketFriendly, () => onBrowse({ max_price: "200" }))}

        {open.length > 0 && (
          <button type="button" onClick={() => onBrowse({})} className={`${quietButton} min-h-12 w-full text-base sm:w-auto sm:px-7`}>
            See all restaurants in {profile.city}
          </button>
        )}

        <section aria-labelledby="how-title" className="mnc-card rounded-3xl border border-line bg-white px-5 py-7 sm:px-8 sm:py-8">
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

        <section aria-labelledby="connect-band" className="flex flex-col items-start justify-between gap-5 rounded-3xl border border-orange-200 bg-leaf-pale px-6 py-8 text-ink sm:px-9 lg:flex-row lg:items-center">
          <div className="flex-1">
            <h3 id="connect-band" className="sign text-2xl sm:text-3xl">
              Order from Claude, Cursor, or your own assistant
            </h3>
            <p className="mt-2 max-w-[60ch] text-base text-soft">
              Already use Claude or Cursor? Connect Twiggy and order from there. It still asks before it orders.
            </p>
          </div>
          <button type="button" onClick={props.onConnect} className={`${primaryButton} min-h-12 shrink-0 px-6 text-base`}>
            <Plug aria-hidden="true" className="h-4 w-4" />
            Connect an assistant
          </button>
        </section>
      </div>
    </div>
  );
}
