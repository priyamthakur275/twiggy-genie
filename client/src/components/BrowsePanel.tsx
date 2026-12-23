import { useEffect, useState } from "react";
import { ArrowLeft, Clock, Search, Star, Users } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type MenuData, type SearchData } from "../api";
import { DishRow } from "./DishRow";
import type { BrowseStart } from "./HomePanel";
import { allergenName, DIET_NAMES, CUISINES, field, Notice, quietButton, rupees } from "./ui";

const NO_FILTERS = { query: "", cuisine: "", max_price: "", min_rating: "", max_eta_minutes: "", spice_min: "" };

interface BrowsePanelProps {
  /** A search or a restaurant picked on the home page. */
  start: BrowseStart | null;
  profile: PublicProfile;
  cart: CartData | null;
  addingDish: string | null;
  onAddDish: (dishId: string) => void;
  onStartGroup: (restaurantId: string) => void;
}

const problem = (err: unknown) => (err instanceof ApiError ? err.message : "Could not reach the server. Try again.");

export function BrowsePanel({ start, profile, cart, addingDish, onAddDish, onStartGroup }: BrowsePanelProps) {
  const [filters, setFilters] = useState({ ...NO_FILTERS, ...start?.filters });
  const [found, setFound] = useState<SearchData | null>(null);
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [menuQuery, setMenuQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const filtered = Object.values(filters).some(Boolean);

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
      window.scrollTo({ top: 0 });
    } catch (err) {
      setError(problem(err));
    }
  }

  useEffect(() => {
    if (start?.restaurantId) void openMenu(start.restaurantId);
  }, []);

  const set = (name: keyof typeof NO_FILTERS) => (value: string) => setFilters((f) => ({ ...f, [name]: value }));
  const quantityOf = (dishId: string) => cart?.items.find((i) => i.dish_id === dishId)?.quantity ?? 0;

  if (menu) {
    const { restaurant } = menu;
    const wanted = menuQuery.trim().toLowerCase();
    const shown = menu.dishes.filter((d) => d.name.toLowerCase().includes(wanted));
    const dishes = shown.length > 0 ? shown : menu.dishes;
    return (
      <section aria-labelledby="menu-title" className="bg-white px-4 py-4 sm:px-7 sm:py-6 lg:rounded-xl">
        <button type="button" onClick={() => setMenu(null)} className={quietButton}>
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          All restaurants
        </button>
        <h2 id="menu-title" className="sign mt-5 text-3xl sm:text-4xl">
          {restaurant.name}
        </h2>
        <p className="num mt-2 text-soft">
          {restaurant.cuisine}, rated {restaurant.rating}, {restaurant.distance_km} km away, open {restaurant.open_hours}
        </p>
        {!restaurant.is_open && (
          <div className="mt-4">
            <Notice tone="info">This restaurant is closed right now and cannot take orders.</Notice>
          </div>
        )}
        {restaurant.is_open && (
          <button type="button" onClick={() => onStartGroup(restaurant.restaurant_id)} className={`${quietButton} mt-4`}>
            <Users aria-hidden="true" className="h-4 w-4" />
            Order with friends
          </button>
        )}
        {menu.filtered_out_count > 0 && (
          <p className="mt-4 font-medium">
            {menu.filtered_out_count} {menu.filtered_out_count === 1 ? "dish is" : "dishes are"} hidden because of your diet or allergies.
          </p>
        )}
        {wanted && shown.length > 0 && shown.length < menu.dishes.length && (
          <button type="button" onClick={() => setMenuQuery("")} className="mt-2 min-h-10 font-semibold text-leaf underline underline-offset-4">
            Show all {menu.dishes.length} dishes
          </button>
        )}
        {error && <Notice tone="error">{error}</Notice>}
        <ul className="mt-3 divide-y divide-line border-t border-line xl:grid xl:grid-cols-2 xl:gap-x-10">
          {dishes.map((d) => (
            <DishRow
              key={d.dish_id}
              dish={d}
              inCart={quantityOf(d.dish_id)}
              busy={addingDish === d.dish_id || !restaurant.is_open}
              onAdd={() => onAddDish(d.dish_id)}
            />
          ))}
        </ul>
        {menu.dishes.length === 0 && <p className="py-6">{menu.empty_reason}</p>}
      </section>
    );
  }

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
          <input
            type="search"
            value={filters.query}
            onChange={(e) => set("query")(e.target.value)}
            placeholder="Search dosa, biryani, kulfi"
            className={`${field} pl-10`}
          />
        </label>
        <div role="group" aria-label="Cuisine" className="no-bar flex gap-2 overflow-x-auto py-1 sm:flex-wrap">
          {CUISINES.map((c) => {
            const on = filters.cuisine === c;
            return (
              <button
                key={c}
                type="button"
                aria-pressed={on}
                onClick={() => set("cuisine")(on ? "" : c)}
                className={`min-h-11 shrink-0 rounded-full border px-4 font-medium ${on ? "border-leaf bg-leaf text-white" : "border-line hover:border-leaf"}`}
              >
                {c}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {choice("max_price", "Any price", [["150", "Under ₹150"], ["250", "Under ₹250"], ["400", "Under ₹400"]])}
          {choice("max_eta_minutes", "Any time", [["30", "Within 30 min"], ["45", "Within 45 min"], ["60", "Within 60 min"]])}
          {choice("min_rating", "Any rating", [["4", "Rated 4+"], ["4.5", "Rated 4.5+"]])}
          {choice("spice_min", "Any spice", [["2", "A little spicy"], ["3", "Spicy"], ["4", "Very spicy"]])}
        </div>
      </div>

      <div className="mt-5" aria-live="polite">
        {error ? (
          <Notice tone="error">{error}</Notice>
        ) : !found ? (
          <p className="working text-soft">Finding restaurants…</p>
        ) : found.total === 0 ? (
          <div className="space-y-3 border-t border-line py-6">
            <p className="text-lg">{found.empty_reason}</p>
            {filtered && (
              <button type="button" onClick={() => setFilters(NO_FILTERS)} className={quietButton}>
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <>
            <p className="num flex min-h-10 items-center justify-between text-soft">
              {found.total} {found.total === 1 ? "restaurant" : "restaurants"}
              {filtered && (
                <button type="button" onClick={() => setFilters(NO_FILTERS)} className="min-h-10 font-semibold text-leaf underline underline-offset-4">
                  Clear filters
                </button>
              )}
            </p>
            <ul className="divide-y divide-line border-y border-line">
              {found.restaurants.map((r) => (
                <li key={r.restaurant_id} className="relative py-4 hover:bg-steel/60 sm:-mx-3 sm:px-3">
                  <div className="flex items-start justify-between gap-4">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => void openMenu(r.restaurant_id)}
                        className="text-left text-xl leading-tight font-bold after:absolute after:inset-0"
                      >
                        {r.name}
                      </button>
                      <p className="mt-0.5 text-soft">
                        {r.cuisine}
                        {!r.is_open && <strong className="ml-2 font-semibold text-chilli">Closed now</strong>}
                      </p>
                      <p className="mt-1.5 line-clamp-1 text-[0.95rem]">
                        {[...new Set(r.matching_dishes.map((d) => d.name.replace(/ \(.*/, "")))].slice(0, 3).join(", ")}
                      </p>
                    </div>
                    <div className="num shrink-0 space-y-1 text-right text-[0.95rem]">
                      <p className="flex items-center justify-end gap-1 font-semibold">
                        <Star aria-hidden="true" className="h-4 w-4 fill-turmeric text-ink" />
                        <span className="sr-only">Rated</span>
                        {r.rating}
                      </p>
                      <p className="flex items-center justify-end gap-1 text-soft">
                        <Clock aria-hidden="true" className="h-3.5 w-3.5" />
                        {r.eta_minutes} min
                      </p>
                      <p className="text-soft">from {rupees(r.min_dish_price)}</p>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
