import { useEffect, useState } from "react";
import { ArrowLeft, Heart, MessageSquare, Search, Star, Users } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type DishData, type MenuData, type RestaurantData, type SearchData } from "../api";
import { baseName, CUISINE_DISH, DishPic } from "./DishPic";
import { DishRow } from "./DishRow";
import type { BrowseStart } from "./HomePanel";
import { FavouriteButton, LoadingCards, RestaurantCard } from "./RestaurantCard";
import { allergenName, chip, CUISINES, DIET_NAMES, field, Notice, quietButton } from "./ui";

const NO_FILTERS = { query: "", cuisine: "", diet: "", max_price: "", min_rating: "", max_eta_minutes: "", spice_min: "" };

const SORTS: Record<string, [label: string, order: (a: RestaurantData, b: RestaurantData) => number]> = {
  rating: ["Sort: rating", (a, b) => b.rating - a.rating || a.eta_minutes - b.eta_minutes],
  time: ["Sort: delivery time", (a, b) => a.eta_minutes - b.eta_minutes],
  price: ["Sort: lowest price", (a, b) => a.min_dish_price - b.min_dish_price],
  distance: ["Sort: distance", (a, b) => a.distance_km - b.distance_km],
};

/** Stricter diets than your own. The server never lets a filter relax the saved diet. */
const STRICTER: Record<PublicProfile["diet"], Array<[diet: string, label: string]>> = {
  nonveg: [["veg", "Veg only"], ["eggetarian", "Veg and egg"], ["jain", "Jain only"]],
  eggetarian: [["veg", "Veg only"], ["jain", "Jain only"]],
  veg: [["jain", "Jain only"]],
  jain: [],
};

const DISH_FILTERS: Array<[label: string, fits: (d: DishData) => boolean]> = [
  ["Rated 4+", (d) => d.rating >= 4],
  ["Under ₹200", (d) => d.price < 200],
  ["Not spicy", (d) => d.spice_level === 0],
  ["Spicy", (d) => d.spice_level >= 3],
  ["Veg", (d) => d.veg_type === "veg"],
  ["Jain", (d) => d.veg_type === "veg" && d.jain_friendly],
];

interface BrowsePanelProps {
  /** A search or a restaurant picked on the home page. */
  start: BrowseStart | null;
  profile: PublicProfile;
  cart: CartData | null;
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number) => void;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onStartGroup: (restaurantId: string) => void;
  onAskGenie: (message: string) => void;
}

const problem = (err: unknown) => (err instanceof ApiError ? err.message : "Could not reach the server. Try again.");

export function BrowsePanel(props: BrowsePanelProps) {
  const { start, profile, cart, addingDish, onDishQuantity, favourites, onToggleFavourite, onStartGroup, onAskGenie } = props;
  const [filters, setFilters] = useState({ ...NO_FILTERS, ...start?.filters });
  const [sort, setSort] = useState("rating");
  const [openOnly, setOpenOnly] = useState(false);
  const [savedOnly, setSavedOnly] = useState(false);
  const [found, setFound] = useState<SearchData | null>(null);
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const [dishFilters, setDishFilters] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const filtered = openOnly || savedOnly || Object.values(filters).some(Boolean);

  // The old city's restaurants must not stay on screen under the new city's name.
  useEffect(() => setFound(null), [profile]);

  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => {
      const used = Object.fromEntries(Object.entries(filters).filter(([, value]) => value.trim()));
      api.search({ ...used, include_closed: "true", limit: "50" }).then(
        (result) => {
          if (!current) return;
          setFound(result);
          setError(null);
        },
        (err) => current && setError(problem(err))
      );
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [filters, profile]);

  async function openMenu(id: string) {
    setError(null);
    try {
      setMenu(await api.getMenu(id));
      setMenuQuery(filters.query);
      setDishFilters(filters.diet === "veg" ? ["Veg"] : filters.diet === "jain" ? ["Jain"] : []);
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(problem(err));
    }
  }

  useEffect(() => {
    if (start?.restaurantId) void openMenu(start.restaurantId);
  }, []);

  // A saved diet or allergy must change an open menu too.
  useEffect(() => {
    if (menu) api.getMenu(menu.restaurant.restaurant_id).then(setMenu, (err) => setError(problem(err)));
  }, [profile]);

  const set = (name: keyof typeof NO_FILTERS) => (value: string) => setFilters((f) => ({ ...f, [name]: value }));

  function clearAll() {
    setFilters(NO_FILTERS);
    setOpenOnly(false);
    setSavedOnly(false);
  }

  if (menu) {
    const { restaurant } = menu;
    const wanted = menuQuery.trim().toLowerCase();
    const matches = menu.dishes.filter((d) => d.name.toLowerCase().includes(wanted));
    // A restaurant can match a search by its cuisine, and then no dish has the word in its name.
    const searched = matches.length > 0 ? matches : menu.dishes;
    const dishes = searched.filter((d) => DISH_FILTERS.every(([label, fits]) => !dishFilters.includes(label) || fits(d)));
    const sections = [...new Set(dishes.map((d) => baseName(d.name)))]
      .map((name) => ({ name, dishes: dishes.filter((d) => baseName(d.name) === name).sort((a, b) => a.price - b.price) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const narrowed = dishes.length < menu.dishes.length;
    return (
      <section aria-labelledby="menu-title" className="bg-white lg:rounded-xl">
        <div className="bg-leaf px-4 py-4 text-white sm:px-7 sm:py-6 lg:rounded-t-xl">
          <button type="button" onClick={() => setMenu(null)} className="inline-flex min-h-11 items-center gap-2 font-medium underline-offset-4 hover:underline">
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            All restaurants
          </button>
          <div className="mt-2 flex items-center gap-4">
            <div className="min-w-0 flex-1">
              <h2 id="menu-title" className="sign text-3xl text-turmeric sm:text-4xl">
                {restaurant.name}
              </h2>
              <p className="mt-1.5 text-lg">{restaurant.cuisine}</p>
              <p className="num mt-1 flex flex-wrap items-center gap-x-4 text-white/85">
                <span className="inline-flex items-center gap-1 font-semibold text-white">
                  <Star aria-hidden="true" className="h-4 w-4 fill-turmeric text-turmeric" />
                  <span className="sr-only">Rated</span>
                  {restaurant.rating}
                </span>
                <span>{restaurant.distance_km} km away</span>
                <span>Open {restaurant.open_hours}</span>
              </p>
            </div>
            <DishPic name={CUISINE_DISH[restaurant.cuisine] ?? ""} className="h-20 w-20 sm:h-28 sm:w-28" />
          </div>
        </div>
        <div className="px-4 pt-4 pb-6 sm:px-7">
          {!restaurant.is_open && <Notice tone="info">This restaurant is closed right now and cannot take orders.</Notice>}
          <div className="flex flex-wrap items-center gap-2">
            {restaurant.is_open && (
              <>
                <button type="button" onClick={() => onAskGenie(`What should I eat at ${restaurant.name}?`)} className={quietButton}>
                  <MessageSquare aria-hidden="true" className="h-4 w-4" />
                  Ask Genie to pick
                </button>
                <button type="button" onClick={() => onStartGroup(restaurant.restaurant_id)} className={quietButton}>
                  <Users aria-hidden="true" className="h-4 w-4" />
                  Order with friends
                </button>
              </>
            )}
            <FavouriteButton name={restaurant.name} saved={favourites.includes(restaurant.restaurant_id)} onToggle={() => onToggleFavourite(restaurant.restaurant_id)} />
          </div>
          <label className="relative mt-4 block">
            <span className="sr-only">Search this menu</span>
            <Search aria-hidden="true" className="absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-soft" />
            <input type="search" value={menuQuery} onChange={(e) => setMenuQuery(e.target.value)} placeholder="Search this menu" className={`${field} pl-10`} />
          </label>
          <div role="group" aria-label="Show only" className="no-bar mt-2 flex gap-2 overflow-x-auto py-1 sm:flex-wrap">
            {DISH_FILTERS.filter(([label]) => label !== "Veg" || profile.diet === "nonveg" || profile.diet === "eggetarian").map(([label]) => {
              const on = dishFilters.includes(label);
              return (
                <button key={label} type="button" aria-pressed={on} onClick={() => setDishFilters(on ? dishFilters.filter((f) => f !== label) : [...dishFilters, label])} className={chip(on)}>
                  {label}
                </button>
              );
            })}
          </div>
          {menu.filtered_out_count > 0 && (
            <p className="mt-3 text-soft">
              {menu.filtered_out_count} {menu.filtered_out_count === 1 ? "dish is" : "dishes are"} hidden because of your diet or allergies.
            </p>
          )}
          {wanted && matches.length === 0 && menu.dishes.length > 0 && <p className="mt-3">No dish here is called “{menuQuery.trim()}”. This is the whole menu.</p>}
          {error && <Notice tone="error">{error}</Notice>}
          {menu.dishes.length === 0 && <p className="py-6">{menu.empty_reason}</p>}
          {menu.dishes.length > 0 && dishes.length === 0 && <p className="mt-4 text-lg">No dish here fits these filters.</p>}
          {narrowed && (
            <button
              type="button"
              onClick={() => {
                setMenuQuery("");
                setDishFilters([]);
              }}
              className="mt-2 min-h-10 font-semibold text-leaf underline underline-offset-4"
            >
              Show all {menu.dishes.length} dishes
            </button>
          )}
          {sections.map((s) => (
            <section key={s.name} aria-label={s.name} className="mt-6">
              <h3 className="sign border-b-2 border-ink pb-2 text-xl">
                {s.name} <span className="num font-sans text-base font-normal text-soft">{s.dishes.length}</span>
              </h3>
              <ul className="divide-y divide-line xl:grid xl:grid-cols-2 xl:gap-x-10">
                {s.dishes.map((d) => (
                  <DishRow
                    key={d.dish_id}
                    dish={d}
                    inCart={cart?.items.find((i) => i.dish_id === d.dish_id)?.quantity ?? 0}
                    busy={addingDish === d.dish_id || !restaurant.is_open}
                    onChange={(quantity) => onDishQuantity(d.dish_id, quantity)}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </section>
    );
  }

  const shown = (found?.restaurants ?? [])
    .filter((r) => (!openOnly || r.is_open) && (!savedOnly || favourites.includes(r.restaurant_id)))
    // Open restaurants come first, because a closed one cannot take an order.
    .sort((a, b) => Number(b.is_open) - Number(a.is_open) || SORTS[sort]![1](a, b));

  const choice = (name: keyof typeof NO_FILTERS, label: string, options: Array<[string, string]>) => (
    <label className="min-w-0">
      <span className="sr-only">{label}</span>
      <select value={filters[name]} onChange={(e) => set(name)(e.target.value)} className={`${field} ${filters[name] ? "!border-leaf font-semibold" : ""}`}>
        <option value="">{label}</option>
        {options.map(([value, text]) => (
          <option key={value} value={value}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );

  return (
    <section aria-labelledby="browse-title" className="bg-white px-4 py-5 sm:px-7 sm:py-6 lg:rounded-xl">
      <h2 id="browse-title" className="sign text-3xl sm:text-4xl">
        Restaurants in {profile.city}
      </h2>
      <p className="mt-2 text-soft">
        Showing only dishes that fit you: {DIET_NAMES[profile.diet]}
        {profile.allergens.length > 0 && `, no ${profile.allergens.map(allergenName).join(", no ")}`}.
      </p>

      <div role="search" className="mt-5 space-y-2">
        <label className="relative block">
          <span className="sr-only">Search dishes or restaurants</span>
          <Search aria-hidden="true" className="absolute top-1/2 left-3 h-5 w-5 -translate-y-1/2 text-soft" />
          <input type="search" value={filters.query} onChange={(e) => set("query")(e.target.value)} placeholder="Search dosa or biryani" className={`${field} pl-10`} />
        </label>
        <div role="group" aria-label="Cuisine" className="no-bar flex gap-2 overflow-x-auto py-1 sm:flex-wrap">
          {CUISINES.map((c) => (
            <button key={c} type="button" aria-pressed={filters.cuisine === c} onClick={() => set("cuisine")(filters.cuisine === c ? "" : c)} className={chip(filters.cuisine === c)}>
              {c}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {choice("max_price", "Any price", [["150", "Up to ₹150"], ["250", "Up to ₹250"], ["400", "Up to ₹400"]])}
          {choice("max_eta_minutes", "Any time", [["30", "Within 30 min"], ["45", "Within 45 min"], ["60", "Within 60 min"]])}
          {choice("min_rating", "Any rating", [["4", "Rated 4+"], ["4.5", "Rated 4.5+"]])}
          {choice("spice_min", "Any spice", [["2", "A little spicy"], ["3", "Spicy"], ["4", "Very spicy"]])}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)} className={chip(openOnly)}>
            Open now
          </button>
          {STRICTER[profile.diet].map(([diet, label]) => (
            <button key={diet} type="button" aria-pressed={filters.diet === diet} onClick={() => set("diet")(filters.diet === diet ? "" : diet)} className={chip(filters.diet === diet)}>
              {label}
            </button>
          ))}
          <button type="button" aria-pressed={savedOnly} onClick={() => setSavedOnly(!savedOnly)} className={`${chip(savedOnly)} inline-flex items-center gap-1.5`}>
            <Heart aria-hidden="true" className="h-4 w-4" />
            Favourites
          </button>
          <select aria-label="Sort restaurants" value={sort} onChange={(e) => setSort(e.target.value)} className="min-h-11 rounded-full border border-line bg-white px-3 font-medium sm:ml-auto">
            {Object.entries(SORTS).map(([value, [label]]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="mt-5" aria-live="polite">
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : !found ? (
          <LoadingCards count={6} />
        ) : (
          <>
            <p className="num mb-2 flex min-h-10 items-center justify-between text-soft">
              {shown.length} {shown.length === 1 ? "restaurant" : "restaurants"}
              {filtered && (
                <button type="button" onClick={clearAll} className="min-h-10 font-semibold text-leaf underline underline-offset-4">
                  Clear filters
                </button>
              )}
            </p>
            {shown.length === 0 && (
              <p className="text-lg">
                {found.empty_reason ??
                  (savedOnly && favourites.length === 0
                    ? "You have no favourites yet. Tap the heart on a restaurant to save it here."
                    : "No restaurant fits all of these filters.")}
              </p>
            )}
            <ul className="grid gap-3 sm:grid-cols-2">
              {shown.map((r) => (
                <RestaurantCard
                  key={r.restaurant_id}
                  restaurant={r}
                  saved={favourites.includes(r.restaurant_id)}
                  onOpen={() => void openMenu(r.restaurant_id)}
                  onToggleSaved={() => onToggleFavourite(r.restaurant_id)}
                />
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
