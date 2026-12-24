import { useEffect, useRef, useState } from "react";
import { ArrowLeft, MessageSquare, Search, Users } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type DishData, type MenuData } from "../api";
import { baseName, DishPic, PlateScene } from "./DishPic";
import { DishRow } from "./DishRow";
import { FavouriteButton } from "./RestaurantCard";
import { chip, field, LoadFailed, Notice, quietButton, Rating, useAgain } from "./ui";

const DISH_FILTERS: Array<[label: string, fits: (d: DishData) => boolean]> = [
  ["Rated 4+", (d) => d.rating >= 4],
  ["Under ₹200", (d) => d.price < 200],
  ["Not spicy", (d) => d.spice_level === 0],
  ["Spicy", (d) => d.spice_level >= 3],
  ["Veg", (d) => d.veg_type === "veg"],
  ["Jain", (d) => d.veg_type === "veg" && d.jain_friendly],
];

/** What the restaurant list was filtered by when this menu was opened. */
export interface MenuStart {
  query: string;
  diet: string;
}

interface MenuPanelProps {
  restaurantId: string;
  start: MenuStart | null;
  profile: PublicProfile;
  cart: CartData | null;
  addingDish: string | null;
  onDishQuantity: (dishId: string, quantity: number) => void;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onStartGroup: (restaurantId: string) => void;
  onAskGenie: (message: string) => void;
  onBack: () => void;
}

export function MenuPanel(props: MenuPanelProps) {
  const { restaurantId, start, profile, cart, addingDish, onDishQuantity, favourites, onToggleFavourite, onStartGroup, onAskGenie, onBack } = props;
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [query, setQuery] = useState(start?.query ?? "");
  const [filters, setFilters] = useState<string[]>(start?.diet === "veg" ? ["Veg"] : start?.diet === "jain" ? ["Jain"] : []);
  const [section, setSection] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [attempt, again] = useAgain(error !== null);
  const body = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLUListElement>(null);

  // Read again when the profile changes, because a new diet or allergy changes the menu.
  useEffect(() => {
    let current = true;
    // Dishes of the old diet must not stay on screen while the new menu is on its way.
    setMenu(null);
    setError(null);
    api.getMenu(restaurantId).then(
      (next) => {
        if (!current) return;
        setMenu(next);
      },
      (err) => current && setError(err instanceof ApiError ? err.message : "Could not reach the server. Try again.")
    );
    return () => {
      current = false;
    };
  }, [restaurantId, profile, attempt]);

  const wanted = query.trim().toLowerCase();
  const all = menu?.dishes ?? [];
  const matches = all.filter((d) => d.name.toLowerCase().includes(wanted));
  // A restaurant can match a search by its cuisine, and then no dish has the word in its name.
  const searched = matches.length > 0 ? matches : all;
  const dishes = searched.filter((d) => DISH_FILTERS.every(([label, fits]) => !filters.includes(label) || fits(d)));
  const names = [...new Set(dishes.map((d) => baseName(d.name)))].sort((a, b) => a.localeCompare(b));
  const shownNames = names.join("|");

  // Marks the section that is being read in the row of tabs.
  useEffect(() => {
    const spy = new IntersectionObserver(
      (seen) => {
        const top = seen.find((s) => s.isIntersecting);
        if (top) setSection(top.target.getAttribute("aria-label") ?? "");
      },
      { rootMargin: "-190px 0px -65% 0px" }
    );
    body.current?.querySelectorAll("section").forEach((s) => spy.observe(s));
    return () => spy.disconnect();
  }, [shownNames]);

  useEffect(() => {
    const row = tabs.current;
    const tab = row?.querySelector<HTMLElement>("[aria-current=true]");
    if (row && tab) row.scrollTo({ left: tab.offsetLeft - row.clientWidth / 2 + tab.clientWidth / 2, behavior: "smooth" });
  }, [section]);

  const back = (
    <button type="button" onClick={onBack} className="inline-flex min-h-11 items-center gap-2 font-semibold underline-offset-4 hover:underline">
      <ArrowLeft aria-hidden="true" className="h-5 w-5" />
      All restaurants
    </button>
  );

  if (!menu) {
    return (
      <section aria-label="Menu">
        {back}
        {error ? (
          <div className="mt-3">
            <LoadFailed message={error} onAgain={again} />
          </div>
        ) : (
          // Its own key: a shared element would carry the loading animation over, and Chrome counts that as a jump.
          <div key="loading" role="status" className="working mt-2 space-y-4">
            <span className="sr-only">Opening the menu…</span>
            <div className="h-52 rounded-2xl bg-steel" />
            {[0, 1, 2].map((i) => (
              <div key={i} className="h-28 rounded-2xl bg-steel" />
            ))}
          </div>
        )}
      </section>
    );
  }

  const { restaurant } = menu;
  const pictures = [...new Set(all.map((d) => baseName(d.name)))].slice(0, 3);
  const setBoth = () => {
    setQuery("");
    setFilters([]);
  };

  return (
    <section aria-labelledby="menu-title">
      {back}
      <div className="mt-1 grid overflow-hidden rounded-2xl bg-leaf text-white sm:grid-cols-[1fr_17rem]">
        <PlateScene names={pictures} className={`h-36 sm:order-last sm:h-full sm:min-h-56 ${restaurant.is_open ? "" : "grayscale"}`} />
        <div className="p-5 sm:p-7">
          <h2 id="menu-title" className="sign text-3xl text-turmeric sm:text-[2.6rem]">
            {restaurant.name}
          </h2>
          <p className="mt-2 text-lg">{restaurant.cuisine}</p>
          <p className="num mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-white/90">
            <Rating value={restaurant.rating} />
            <span>{restaurant.distance_km} km away</span>
            <span>
              <strong>{restaurant.is_open ? "Open now" : "Closed now"}</strong>, usual hours {restaurant.open_hours.replace("-", " to ")}
            </span>
          </p>
          <div className="mt-5 flex flex-wrap items-center gap-2">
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
        </div>
      </div>

      <div className="mt-5 space-y-2">
        {!restaurant.is_open && <Notice tone="info">This restaurant is closed right now and cannot take orders.</Notice>}
        <label className="relative block">
          <span className="sr-only">Search this menu</span>
          <Search aria-hidden="true" className="absolute top-1/2 left-3.5 h-5 w-5 -translate-y-1/2 text-soft" />
          <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this menu" className={`${field} pl-11`} />
        </label>
        <div role="group" aria-label="Show only" className="no-bar -mx-4 flex gap-2 overflow-x-auto px-4 py-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {DISH_FILTERS.filter(([label]) => label !== "Veg" || profile.diet === "nonveg" || profile.diet === "eggetarian").map(([label]) => {
            const on = filters.includes(label);
            return (
              <button key={label} type="button" aria-pressed={on} onClick={() => setFilters(on ? filters.filter((f) => f !== label) : [...filters, label])} className={chip(on)}>
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {names.length > 1 && (
        <nav aria-label="Menu sections" className="sticky top-16 z-10 -mx-4 mt-3 border-b border-line bg-ivory sm:mx-0">
          <ul ref={tabs} className="no-bar relative flex gap-1 overflow-x-auto px-4 sm:px-0">
            {names.map((name) => {
              const here = (section || names[0]) === name;
              return (
                <li key={name} aria-current={here} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => body.current?.querySelector(`[aria-label="${name}"]`)?.scrollIntoView({ behavior: "smooth" })}
                    className={`flex min-h-15 items-center gap-2 border-b-4 px-2.5 font-semibold ${here ? "border-leaf text-leaf" : "border-transparent text-soft hover:text-ink"}`}
                  >
                    <DishPic name={name} className="h-9 w-9" />
                    {name}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {menu.filtered_out_count > 0 && (
        <p className="mt-4 text-soft">
          {menu.filtered_out_count} {menu.filtered_out_count === 1 ? "dish is" : "dishes are"} hidden because of your diet or allergies.
        </p>
      )}
      {wanted && matches.length === 0 && all.length > 0 && <p className="mt-3">No dish here is called “{query.trim()}”. This is the whole menu.</p>}
      {all.length === 0 && <p className="py-6 text-lg">{menu.empty_reason}</p>}
      {all.length > 0 && dishes.length === 0 && <p className="mt-4 text-lg">No dish here fits these filters.</p>}
      {dishes.length < all.length && (
        <button type="button" onClick={setBoth} className="mt-2 min-h-10 font-semibold text-leaf underline underline-offset-4">
          Show all {all.length} dishes
        </button>
      )}

      <div ref={body}>
        {names.map((name) => {
          const group = dishes.filter((d) => baseName(d.name) === name).sort((a, b) => a.price - b.price);
          return (
            <section key={name} aria-label={name} className="scroll-mt-34 pt-7">
              <h3 className="sign text-2xl">
                {name} <span className="num font-sans text-base font-normal text-soft">{group.length}</span>
              </h3>
              <ul className="mt-1 divide-y divide-line xl:grid xl:grid-cols-2 xl:gap-x-10">
                {group.map((d) => (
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
          );
        })}
      </div>
    </section>
  );
}
