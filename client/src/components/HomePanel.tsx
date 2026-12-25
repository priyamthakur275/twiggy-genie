import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Clock, CloudRain, Heart, Leaf, MapPin, MessageSquare, Plug, Search, Star, Sun, Tag, Wallet, Zap } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type OrderData, type SearchData, type Weather } from "../api";
import { baseName, DishPic } from "./DishPic";
import { DishTile } from "./DishRow";
import { Genie } from "./Genie";
import { STATUS_TEXT } from "./OrderTrack";
import { LoadingCards, RestaurantCard } from "./RestaurantCard";
import { allergenName, DIET_NAMES, LoadFailed, page, primaryButton, quietButton, Rail, rupees, useAgain, VoiceEqualizer } from "./ui";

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
  "Biryani in 30 mins",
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
  onPrefillGenie: (message: string) => void;
  onChangeAddress: () => void;
  onSeeOrders: () => void;
  onConnect: () => void;
}

const CHEAP = 150;

const STEPS = [
  ["Say it your way", "English, Hindi, or Hinglish. Type or speak with Genie."],
  ["Verified by code", "Diet, allergies, budget, and opening hours are enforced by the backend."],
  ["Order on your yes", "See the full itemized bill, ETA, and address before anything is placed."],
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

/** Elevated glassmorphic Obsidian Genie Command Bar inside the Home editorial hero. */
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
      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold tracking-wide transition-colors ${
        mode === id
          ? "bg-white text-obsidian shadow-xs"
          : "text-stone-300 hover:bg-white/10 hover:text-white"
      }`}
    >
      <Icon aria-hidden="true" className={`h-3.5 w-3.5 ${mode === id ? "text-leaf" : ""}`} />
      {label}
    </button>
  );

  return (
    <form role="search" onSubmit={submit} className="relative mt-4 max-w-2xl sm:mt-5">
      <div className="mb-2 flex flex-nowrap items-center justify-between gap-2">
        <div className="inline-flex shrink-0 gap-1 rounded-full border border-white/10 bg-white/[0.06] p-1 backdrop-blur-md">
          {tab("ask", "Ask Genie", MessageSquare)}
          {tab("search", "Search", Search)}
        </div>
        <button
          type="button"
          onClick={() => onAskGenie("What's popular and safe for me right now?")}
          className="glass-pill inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 text-xs font-semibold text-stone-100 hover:border-emerald-400/50 hover:bg-white/12"
        >
          <VoiceEqualizer active compact />
          <span className="hidden min-[360px]:inline">Voice on</span>
          <span className="min-[360px]:hidden">Voice</span>
        </button>
      </div>
      <div className="flex items-center gap-2 rounded-2xl border border-white/15 bg-white/[0.09] p-1.5 shadow-[0_16px_44px_-12px_rgba(0,0,0,0.55)] ring-1 ring-inset ring-white/[0.06] backdrop-blur-xl focus-within:border-orange-400/70 focus-within:bg-white/[0.12]">
        <span aria-hidden="true" className="ml-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
          <Genie bare className="h-5 w-5" />
        </span>
        <input
          type={asking ? "text" : "search"}
          aria-label={asking ? "Ask Genie for food" : "Search dishes or restaurants"}
          maxLength={asking ? 2000 : 100}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={asking ? "Ask for veg dinner, dosa, biryani…" : "Search dosa, biryani, or a restaurant…"}
          className="min-h-12 min-w-0 flex-1 bg-transparent px-1.5 text-base text-white !shadow-none !outline-none placeholder:text-stone-300/85 sm:text-[1.05rem]"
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

  const question = mealNow(new Date());
  const open = all?.restaurants ?? [];
  const best = [...open].sort((a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes);
  const fastest = [...open].sort((a, b) => a.eta_minutes - b.eta_minutes || b.rating - a.rating).slice(0, 8);

  const heroPhoto = profile.diet === "veg" || profile.diet === "jain" ? "Paneer Biryani" : "Hyderabadi Chicken Biryani";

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
      {/* Compact Dark Obsidian Editorial Hero with atmospheric glow & curated food photography */}
      <section aria-labelledby="home-title" className="obsidian-glow relative overflow-hidden bg-obsidian text-white">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 lg:inset-y-0 lg:right-0 lg:left-auto lg:w-[56%]">
          <DishPic name={heroPhoto} big now className="h-full w-full opacity-25 lg:opacity-65" />
          <div className="absolute inset-0 bg-linear-to-r from-obsidian via-obsidian/78 to-obsidian/35 lg:to-transparent" />
          <div className="absolute inset-0 bg-linear-to-t from-obsidian via-transparent to-obsidian/45" />
        </div>

        <div className={`${page} relative pt-5 pb-6 sm:pt-6 sm:pb-8 lg:pt-9 lg:pb-10`}>
          <div className="max-w-2xl min-w-0">
            <button
              type="button"
              onClick={props.onChangeAddress}
              className="num flex w-full items-center gap-3 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-2 text-left text-xs font-medium text-stone-100 ring-1 ring-inset ring-white/[0.05] backdrop-blur-md hover:border-white/30 hover:bg-white/[0.12] sm:w-fit sm:max-w-full sm:text-sm"
            >
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5">
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-orange-300" />
                  <span className="truncate">{profile.address.includes(profile.city) ? profile.address : `${profile.address}, ${profile.city}`}</span>
                </span>
                <span className="flex min-w-0 max-w-full items-center gap-1">
                  <Leaf aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                  <span className="truncate">
                    {DIET_NAMES[profile.diet]}
                    {profile.allergens.length > 0 && `, no ${profile.allergens.map(allergenName).join(", no ")}`}
                  </span>
                </span>
                <span className="flex items-center gap-1">
                  <Wallet aria-hidden="true" className="h-3.5 w-3.5 shrink-0 text-stone-300" />
                  Up to {rupees(profile.default_budget)}
                </span>
              </span>
              <span className="shrink-0 font-bold text-orange-300">Change</span>
            </button>

            <h2 id="home-title" className="sign mt-5 [overflow-wrap:anywhere] text-[clamp(2rem,4.4vw,3.3rem)] text-white">
              {isGuest ? `${question}?` : `${question}, ${firstName}?`}
            </h2>

            <p className="num mt-2 min-h-6 text-sm text-stone-300 sm:text-base">
              {weather ? (
                <>
                  {weather.raining ? <CloudRain aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-0.15em] text-orange-300" /> : <Sun aria-hidden="true" className="mr-1.5 inline h-4 w-4 align-[-0.15em] text-orange-300" />}
                  {weather.temperature_c}°C{weather.raining && ", raining"} in {profile.city} ·{" "}
                  <a href={weather.source.url} target="_blank" rel="noreferrer" className="text-stone-200 underline underline-offset-4 hover:text-white">
                    {weather.source.name}
                  </a>
                </>
              ) : (
                "Every dish shown is code-verified against your saved diet, allergies, and budget."
              )}
            </p>

            <AskBox onAskGenie={onAskGenie} onBrowse={onBrowse} />

            <ul aria-label="Things to ask Genie" className="mt-3 flex flex-wrap gap-2 sm:mt-3.5">
              {HERO_INTENTS.map((ask) => (
                <li key={ask}>
                  <button
                    type="button"
                    onClick={() => onAskGenie(ask)}
                    className="glass-pill min-h-9 rounded-full px-3.5 py-1.5 text-left text-xs font-semibold text-stone-100 hover:border-orange-300/60 hover:bg-white/15 sm:text-sm"
                  >
                    {ask}
                  </button>
                </li>
              ))}
            </ul>

            <p className="num mt-4 hidden flex-wrap items-center gap-x-3 gap-y-1 text-xs font-medium text-stone-300 sm:flex">
              <span>6 Indian cities</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>120 restaurants</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>3,000 dishes</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span>8 MCP tools</span>
              <span aria-hidden="true" className="text-stone-400">·</span>
              <span className="text-emerald-300">Code-verified safety</span>
            </p>
          </div>
        </div>
      </section>

      <div className={`${page} space-y-9 pt-7 pb-14`}>
        {/* Tactile elevated pure-white "What's on your mind?" craving tiles + single-row filter pills */}
        <div className="space-y-5">
          <section aria-label="What's on your mind?">
            <h3 className="sign mb-3.5 text-xl sm:text-2xl">What&apos;s on your mind?</h3>
            <ul className="no-bar relative -mx-4 flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-1.5 sm:-mx-1 sm:gap-3.5 sm:px-1">
              {CRAVINGS.map(({ label, photo, start }) => (
                <li key={label} className="flex shrink-0 snap-start justify-center lg:flex-1">
                  <button
                    type="button"
                    onClick={() => onBrowse(start)}
                    className="card mnc-card flex w-24 flex-col items-center rounded-2xl border border-black/[0.06] bg-white px-2 pt-2.5 pb-2.5 text-center sm:w-28"
                  >
                    <span className="block overflow-hidden rounded-full border-2 border-white bg-steel shadow-sm">
                      <DishPic name={photo} big className="zoom h-16 w-16 rounded-full sm:h-20 sm:w-20" />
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
                    className="inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-full border border-line bg-white px-3.5 text-sm font-semibold text-ink shadow-xs hover:border-obsidian hover:bg-obsidian hover:text-white"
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
                  ? "border-obsidian bg-obsidian text-white"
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
            className="obsidian-surface flex min-h-14 w-full items-center justify-between gap-3 rounded-2xl px-5 text-left text-base font-semibold text-white hover:bg-stone-900"
          >
            <span className="flex items-center gap-2.5">
              <span aria-hidden="true" className="pulse-live h-2.5 w-2.5 rounded-full bg-emerald-400" />
              {moving.length === 1 ? `${moving[0]!.restaurant_name}: ${STATUS_TEXT[moving[0]!.status]}` : `You have ${moving.length} orders in progress`}
            </span>
            <span className="shrink-0 font-bold text-orange-300 underline underline-offset-4">Track</span>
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

        {shelf(`Top rated in ${profile.city}`, best.slice(0, 8))}

        {cheapDishes.length > 0 && (
          <div className="mnc-card rounded-3xl border border-line bg-white px-4 py-6 sm:px-7 sm:py-7">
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

        <section aria-labelledby="connect-band" className="obsidian-surface flex flex-col items-start justify-between gap-5 rounded-3xl px-6 py-8 text-white sm:px-9 lg:flex-row lg:items-center">
          <div className="flex-1">
            <p className="micro-label text-orange-300">MCP Server · 8 Verified Tools</p>
            <h3 id="connect-band" className="sign mt-2 text-2xl sm:text-3xl">
              Order from Claude, Cursor, or your own assistant
            </h3>
            <p className="mt-2 max-w-[60ch] text-base text-stone-300">
              Every assistant gets the exact same menus, cart, and server-side safety guardrails — and cannot place an order until you say yes.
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
