import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heart, Search } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { ApiError, type RestaurantData, type SearchData } from "../api";
import { fetchSearchCached, peekSearch, prefetchMenu, profileCacheScope, searchCacheKey } from "../lib/cache";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { CuisineRow } from "./CuisineRow";
import { GenieStrip } from "./GenieStrip";
import type { BrowseStart } from "./HomePanel";
import type { MenuStart } from "./MenuPanel";
import { cardGrid, LoadingCards, RestaurantCard } from "./RestaurantCard";
import { allergenName, chip, CUISINES, DIET_NAMES, field, LoadFailed, PillSelect, primaryButton, quietButton, useAgain } from "./ui";

const NO_FILTERS = { query: "", cuisine: "", diet: "", max_price: "", min_rating: "", max_eta_minutes: "", spice_min: "" };

type PopularPick = { label: string; query?: string; cuisine?: string };

/** City-verified popular dishes and cuisines from the real dataset. */
const POPULAR_PICKS: Record<PublicProfile["city"], PopularPick[]> = {
  Bengaluru: [
    { label: "Dosa", query: "Dosa" },
    { label: "Paneer", query: "Paneer" },
    { label: "South Indian", cuisine: "South Indian" },
    { label: "North Indian", cuisine: "North Indian" },
  ],
  Mumbai: [
    { label: "Dosa", query: "Dosa" },
    { label: "Biryani", cuisine: "Biryani" },
    { label: "South Indian", cuisine: "South Indian" },
    { label: "Street Food", cuisine: "Street Food" },
  ],
  Delhi: [
    { label: "Paneer", query: "Paneer" },
    { label: "North Indian", cuisine: "North Indian" },
    { label: "Chinese", cuisine: "Chinese" },
    { label: "Street Food", cuisine: "Street Food" },
  ],
  Hyderabad: [
    { label: "Dosa", query: "Dosa" },
    { label: "Biryani", cuisine: "Biryani" },
    { label: "South Indian", cuisine: "South Indian" },
    { label: "Healthy", cuisine: "Healthy" },
  ],
  Chennai: [
    { label: "Dosa", query: "Dosa" },
    { label: "Biryani", cuisine: "Biryani" },
    { label: "South Indian", cuisine: "South Indian" },
    { label: "North Indian", cuisine: "North Indian" },
  ],
  Pune: [
    { label: "Dosa", query: "Dosa" },
    { label: "Paneer", query: "Paneer" },
    { label: "South Indian", cuisine: "South Indian" },
    { label: "North Indian", cuisine: "North Indian" },
  ],
};

const SORTS: Record<string, [label: string, order: (a: RestaurantData, b: RestaurantData) => number]> = {
  rating: ["Rating: High to Low", (a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes],
  time: ["Delivery time", (a, b) => a.eta_minutes - b.eta_minutes],
  price: ["Price: Low to High", (a, b) => a.min_dish_price - b.min_dish_price],
  distance: ["Nearest first", (a, b) => a.distance_km - b.distance_km],
};

/** Stricter diets than your own. The server never lets a filter relax the saved diet. */
const STRICTER: Record<PublicProfile["diet"], Array<[diet: string, label: string]>> = {
  nonveg: [["veg", "Veg only"], ["eggetarian", "Veg + egg"], ["jain", "Jain"]],
  eggetarian: [["veg", "Veg only"], ["jain", "Jain"]],
  veg: [["jain", "Jain"]],
  jain: [],
};

interface BrowsePanelProps {
  /** A search or a cuisine picked on the home page. */
  start: BrowseStart | null;
  profile: PublicProfile;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onOpenMenu: (restaurantId: string, start: MenuStart) => void;
  onAskGenie: (message: string) => void;
  onPrefillGenie: (message: string) => void;
  asks: string[];
}

export function BrowsePanel({ start, profile, favourites, onToggleFavourite, onOpenMenu, onAskGenie, onPrefillGenie, asks }: BrowsePanelProps) {
  const [filters, setFilters] = useState({
    ...NO_FILTERS,
    query: start?.query ?? "",
    cuisine: start?.cuisine ?? "",
    diet: start?.diet ?? "",
    min_rating: start?.min_rating ?? "",
    max_price: start?.max_price ?? "",
    max_eta_minutes: start?.max_eta_minutes ?? "",
  });
  const [sort, setSort] = useState(start?.sort && start.sort in SORTS ? start.sort : "rating");
  const [openOnly, setOpenOnly] = useState(Boolean(start?.open_only));
  const [savedOnly, setSavedOnly] = useState(false);
  const scope = profileCacheScope(profile);
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const debouncedQuery = useDebouncedValue(filters.query, 130);
  const requestFilters = useMemo(() => {
    const merged = { ...filters, query: debouncedQuery };
    const used = Object.fromEntries(Object.entries(merged).filter(([, value]) => value.trim()));
    return { ...used, include_closed: "true", limit: "50" };
  }, [filters, debouncedQuery]);
  const requestKey = useMemo(() => searchCacheKey(requestFilters), [requestFilters]);

  const [foundState, setFoundState] = useState<{ scope: string; data: SearchData } | null>(() => {
    const cached = peekSearch(requestFilters, scope);
    return cached ? { scope, data: cached.data } : null;
  });
  const [error, setError] = useState<string | null>(null);
  const [attempt, again] = useAgain(error !== null);
  const filtered = openOnly || savedOnly || sort !== "rating" || Object.values(filters).some(Boolean);
  const filtersRef = useRef(filters);
  filtersRef.current = filters;

  const found = foundState?.scope === scope ? foundState.data : null;

  useEffect(() => {
    let current = true;
    const cached = peekSearch(requestFilters, scope);
    if (cached) {
      setFoundState({ scope, data: cached.data });
      setError(null);
      if (!cached.stale && attempt === 0) {
        return () => {
          current = false;
        };
      }
    } else {
      setError(null);
    }

    fetchSearchCached(requestFilters, scope, attempt > 0).then(
      (result) => {
        if (!current) return;
        setFoundState({ scope, data: result });
        setError(null);
      },
      (err) => {
        if (!current) return;
        if (!cached) {
          setError(err instanceof ApiError ? err.message : "Could not load restaurants right now. Try again.");
        }
      }
    );
    return () => {
      current = false;
    };
  }, [requestKey, requestFilters, scope, attempt]);

  const handleOpenMenu = useCallback(
    (restaurantId: string) => {
      onOpenMenu(restaurantId, { query: filtersRef.current.query, diet: filtersRef.current.diet });
    },
    [onOpenMenu]
  );

  const handlePrefetch = useCallback((restaurantId: string) => {
    prefetchMenu(restaurantId, scopeRef.current);
  }, []);

  const set = (name: keyof typeof NO_FILTERS) => (value: string) => setFilters((f) => ({ ...f, [name]: value }));
  const toggle = (name: keyof typeof NO_FILTERS, value: string) => set(name)(filters[name] === value ? "" : value);

  function clearAll() {
    setFilters(NO_FILTERS);
    setSort("rating");
    setOpenOnly(false);
    setSavedOnly(false);
  }

  function applyPopularPick(pick: PopularPick) {
    setSort("rating");
    setOpenOnly(false);
    setSavedOnly(false);
    setFilters({ ...NO_FILTERS, query: pick.query ?? "", cuisine: pick.cuisine ?? "" });
  }

  const trimmedQuery = filters.query.trim();
  const popularPicks = POPULAR_PICKS[profile.city];

  const renderRecovery = (compact = false) => (
    <div
      className={
        compact
          ? "mnc-shadow-sm mt-6 flex flex-col gap-3 rounded-2xl border border-line bg-white p-4 sm:p-5"
          : "mnc-shadow-sm mb-4 space-y-4 rounded-2xl border border-line bg-white p-5 sm:p-6"
      }
    >
      <p className={compact ? "text-sm font-semibold text-ink" : "max-w-[60ch] text-base text-soft"}>
        {compact
          ? "Looking for more options?"
          : (found?.empty_reason ??
            (savedOnly && favourites.length === 0
              ? "You have no favourites yet. Tap the heart on a restaurant to save it here."
              : "No restaurant fits all of these filters."))}
      </p>
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => onPrefillGenie(trimmedQuery || "What's good and open right now?")}
          className={primaryButton}
        >
          {trimmedQuery ? `Ask Genie for "${trimmedQuery}"` : "Ask Genie for ideas"}
        </button>
        <button type="button" onClick={clearAll} className={quietButton}>
          Clear search
        </button>
      </div>
      <div>
        <p className="micro-label mb-2 text-muted">Popular searches</p>
        <ul aria-label="Popular searches" className="flex flex-wrap gap-2">
          {popularPicks.map((pick) => (
            <li key={pick.label}>
              <button
                type="button"
                onClick={() => applyPopularPick(pick)}
                className="min-h-9 rounded-full border border-line bg-ivory px-3.5 text-sm font-semibold text-ink hover:border-obsidian hover:bg-obsidian hover:text-white"
              >
                {pick.label}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );

  const shown = (found?.restaurants ?? [])
    .filter((r) => (!openOnly || r.is_open) && (!savedOnly || favourites.includes(r.restaurant_id)))
    // Open restaurants come first, because a closed one cannot take an order.
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || SORTS[sort]![1](a, b));

  const pill = (name: keyof typeof NO_FILTERS, label: string, options: Array<[string, string]>) => (
    <PillSelect label={label} value={filters[name]} on={Boolean(filters[name])} onChange={set(name)} options={[["", label], ...options]} />
  );

  return (
    <section aria-labelledby="browse-title">
      <div className="flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
        <div>
          <h2 id="browse-title" className="sign text-2xl sm:text-[2.2rem]">
            Restaurants in {profile.city}
          </h2>
          <p className="mt-1.5 text-base text-soft">
            Only dishes that fit you: {DIET_NAMES[profile.diet].toLowerCase()}
            {profile.allergens.length > 0 && `, no ${profile.allergens.map(allergenName).join(", no ")}`}.
          </p>
        </div>
        <label className="relative block lg:w-[26rem]">
          <span className="sr-only">Search dishes or restaurants</span>
          <Search aria-hidden="true" className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-soft" />
          <input type="search" value={filters.query} onChange={(e) => set("query")(e.target.value)} placeholder="Dosa, biryani or a restaurant" className={`${field} pl-10`} />
        </label>
      </div>

      <div className="mt-3.5">
        <GenieStrip compact title="Tell me what you feel like eating." asks={asks} placeholder="Something crispy" onAsk={onAskGenie} />
      </div>

      <div className="mt-3.5">
        <CuisineRow selected={filters.cuisine} onPick={(c) => toggle("cuisine", c)} />
      </div>

      <div role="group" aria-label="Filters" className="no-bar sticky top-14 z-10 -mx-4 mt-1.5 flex gap-2 overflow-x-auto border-b border-line bg-white/95 px-4 py-2.5 sm:-mx-6 sm:px-6 lg:top-16 lg:mx-0 lg:flex-wrap lg:gap-1.5 lg:px-0">
        <PillSelect label="Sort restaurants" value={sort} on={false} onChange={setSort} options={Object.entries(SORTS).map(([value, [label]]) => [value, label])} />
        <button type="button" aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)} className={chip(openOnly)}>
          Open now
        </button>
        <button
          type="button"
          aria-pressed={filters.min_rating === "4.3"}
          onClick={() => toggle("min_rating", "4.3")}
          className={chip(filters.min_rating === "4.3")}
        >
          Top rated 4.3+
        </button>
        <button
          type="button"
          aria-pressed={sort === "time"}
          onClick={() => setSort(sort === "time" ? "rating" : "time")}
          className={chip(sort === "time")}
        >
          Fastest
        </button>
        <button
          type="button"
          aria-pressed={filters.max_price === "200"}
          onClick={() => toggle("max_price", "200")}
          className={chip(filters.max_price === "200")}
        >
          Under ₹200
        </button>
        {STRICTER[profile.diet].map(([diet, label]) => (
          <button key={diet} type="button" aria-pressed={filters.diet === diet} onClick={() => toggle("diet", diet)} className={chip(filters.diet === diet)}>
            {label}
          </button>
        ))}
        {pill("cuisine", "Any cuisine", CUISINES.map((c) => [c, c]))}
        {pill("max_eta_minutes", "Any time", [["30", "Within 30 min"], ["45", "Within 45 min"], ["60", "Within 60 min"]])}
        {pill("max_price", "Any price", [["150", "Up to ₹150"], ["200", "Up to ₹200"], ["250", "Up to ₹250"], ["400", "Up to ₹400"]])}
        {pill("min_rating", "Any rating", [["4", "Rated 4+"], ["4.3", "Rated 4.3+"], ["4.5", "Rated 4.5+"]])}
        {pill("spice_min", "Any spice", [["2", "A little spicy"], ["3", "Spicy"], ["4", "Very spicy"]])}
        <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)} className={`${chip(savedOnly)} inline-flex items-center gap-1.5`}>
          <Heart aria-hidden="true" className="h-3.5 w-3.5" />
          Favourites
        </button>
      </div>

      <div className="mt-4">
        {error ? (
          <LoadFailed message={error} onAgain={again} />
        ) : !found ? (
          <LoadingCards count={8} />
        ) : (
          <>
            <p className="num mb-3 flex min-h-9 items-center gap-4 text-sm text-soft">
              <span role="status" className="font-semibold text-ink">
                {shown.length} {shown.length === 1 ? "restaurant" : "restaurants"} in {profile.city}
              </span>
              {filtered && (
                <button type="button" onClick={clearAll} className="min-h-9 font-semibold text-leaf underline underline-offset-4 hover:text-leaf-dark">
                  Clear filters
                </button>
              )}
            </p>
            {shown.length === 0 && renderRecovery(false)}
            <div className="@container">
              <ul className={cardGrid}>
                {shown.map((r) => (
                  <RestaurantCard
                    key={r.restaurant_id}
                    restaurant={r}
                    saved={favourites.includes(r.restaurant_id)}
                    onOpen={handleOpenMenu}
                    onToggleSaved={onToggleFavourite}
                    onPrefetch={handlePrefetch}
                  />
                ))}
              </ul>
            </div>
            {trimmedQuery && shown.length > 0 && shown.length <= 2 && renderRecovery(true)}
          </>
        )}
      </div>
    </section>
  );
}
