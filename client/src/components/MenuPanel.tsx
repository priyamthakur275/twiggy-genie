import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Search, Users } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { api, ApiError, type CartData, type DishData, type MenuData } from "../api";
import { baseName, DishPic } from "./DishPic";
import { DishRow } from "./DishRow";
import { GenieStrip } from "./GenieStrip";
import { FavouriteButton } from "./RestaurantCard";
import { chip, field, LoadFailed, Notice, PhotoNote, quietButton, Rating, useAgain } from "./ui";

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
  /** Tells the page around it which restaurant this is, so that Genie can offer the right questions. */
  onNamed: (name: string) => void;
  asks: string[];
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
  const { restaurantId, start, profile, cart, addingDish, onDishQuantity, favourites, onToggleFavourite, onStartGroup, onAskGenie, onBack, onNamed, asks } = props;
  const [menu, setMenu] = useState<MenuData | null>(null);
  const [query, setQuery] = useState(start?.query ?? "");
  const [filters, setFilters] = useState<string[]>(start?.diet === "veg" ? ["Veg"] : start?.diet === "jain" ? ["Jain"] : []);
  const [section, setSection] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, again] = useAgain(error !== null);
  const body = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLUListElement>(null);

  useEffect(() => {
    setExpandedGroups([]);
  }, [restaurantId]);

  useEffect(() => {
    let current = true;
    setMenu(null);
    setError(null);
    api.getMenu(restaurantId).then(
      (next) => {
        if (!current) return;
        setMenu(next);
        onNamed(next.restaurant.name);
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
  const searched = matches.length > 0 ? matches : all;
  const dishes = searched.filter((d) => DISH_FILTERS.every(([label, fits]) => !filters.includes(label) || fits(d)));
  const names = [...new Set(dishes.map((d) => baseName(d.name)))].sort((a, b) => a.localeCompare(b));
  const shownNames = names.join("|");

  useEffect(() => {
    const spy = new IntersectionObserver(
      (seen) => {
        const top = seen.find((s) => s.isIntersecting);
        if (top) setSection(top.target.getAttribute("aria-label") ?? "");
      },
      { rootMargin: "-250px 0px -60% 0px" }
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
    <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-soft underline-offset-4 hover:text-ink hover:underline">
      <ArrowLeft aria-hidden="true" className="h-4 w-4" />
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
      <div className="mnc-card relative mt-1 overflow-hidden rounded-2xl bg-ink text-white">
        <div aria-hidden="true" className={`absolute inset-0 flex ${restaurant.is_open ? "" : "grayscale"}`}>
          {pictures.map((name) => (
            <DishPic key={name} name={name} big now restaurant={restaurant.name} className="h-full min-w-0 flex-1" />
          ))}
        </div>
        <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-black/85 via-black/55 to-black/15" />
        <div className="relative flex flex-wrap items-end justify-between gap-x-6 gap-y-4 px-5 pt-22 pb-5 sm:px-7 sm:pt-26 sm:pb-6">
          <div className="min-w-0">
            <h2 id="menu-title" className="sign text-2xl text-white sm:text-[2.3rem]">
              {restaurant.name}
            </h2>
            <p className="num mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-white/95">
              <strong className="font-semibold">{restaurant.cuisine}</strong>
              <Rating value={restaurant.rating} />
              <span>{restaurant.distance_km} km away</span>
              <span>
                <strong className="font-semibold">{restaurant.is_open ? "Open now" : "Closed now"}</strong> · {restaurant.open_hours.replace("-", " to ")}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {restaurant.is_open && (
              <button type="button" onClick={() => onStartGroup(restaurant.restaurant_id)} className={quietButton}>
                <Users aria-hidden="true" className="h-4 w-4" />
                Order with friends
              </button>
            )}
            <FavouriteButton name={restaurant.name} saved={favourites.includes(restaurant.restaurant_id)} onToggle={() => onToggleFavourite(restaurant.restaurant_id)} />
          </div>
        </div>
      </div>

      {restaurant.is_open && (
        <div className="mt-4">
          <GenieStrip
            title="Cannot decide? I know this menu."
            asks={asks}
            placeholder="Filling, not spicy, under ₹250"
            about={(text) => `${text}, from ${restaurant.name}`}
            onAsk={onAskGenie}
          />
        </div>
      )}

      {!restaurant.is_open && (
        <div className="mt-5">
          <Notice tone="info">This restaurant is closed right now and cannot take orders.</Notice>
        </div>
      )}

      {/* Sticky frosted white search and diet filter bar on desktop and mobile */}
      <div className="sticky top-16 z-10 -mx-4 mt-4 flex flex-col gap-2 border-b border-line bg-white/[0.94] px-4 py-2 backdrop-blur-md sm:mx-0 sm:rounded-t-xl sm:px-3 lg:flex-row lg:items-center">
        <p className="truncate text-sm font-extrabold text-ink lg:hidden">{restaurant.name}</p>
        <div className="flex flex-col gap-2 lg:flex-1 lg:flex-row lg:items-center">
          <label className="relative block lg:w-64 lg:shrink-0">
            <span className="sr-only">Search this menu</span>
            <Search aria-hidden="true" className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-soft" />
            <input id="menu-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this menu" className={`${field} scroll-mt-24 min-h-10 pl-10`} />
          </label>
          <div role="group" aria-label="Show only" className="no-bar flex gap-2 overflow-x-auto py-0.5">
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
      </div>

      {names.length > 1 && (
        <nav aria-label="Menu sections" className="-mx-4 flex border-b border-line bg-white/95 backdrop-blur-md sm:mx-0 sm:rounded-b-xl lg:sticky lg:top-[7.5rem] lg:z-10">
          <button
            type="button"
            aria-label="Go to the menu search"
            onClick={() => {
              const input = document.getElementById("menu-search");
              input?.focus({ preventScroll: true });
              input?.scrollIntoView({ block: "center" });
            }}
            className="flex w-12 shrink-0 items-center justify-center border-r border-line hover:bg-steel lg:hidden"
          >
            <Search aria-hidden="true" className="h-4 w-4" />
          </button>
          <ul ref={tabs} className="no-bar relative flex min-w-0 flex-1 gap-1 overflow-x-auto px-2">
            {names.map((name) => {
              const here = (section || names[0]) === name;
              return (
                <li key={name} aria-current={here} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => body.current?.querySelector(`[aria-label="${name}"]`)?.scrollIntoView({ behavior: "smooth" })}
                    className={`flex min-h-13 items-center gap-2 border-b-2 px-2.5 text-sm font-semibold ${
                      here ? "border-leaf text-leaf" : "border-transparent text-soft hover:text-ink"
                    }`}
                  >
                    <DishPic name={name} restaurant={restaurant.name} className="h-7 w-7 rounded-full" />
                    {name}
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {menu.filtered_out_count > 0 && (
        <p className="mt-4 text-sm text-soft">
          {menu.filtered_out_count} {menu.filtered_out_count === 1 ? "dish is" : "dishes are"} hidden because of your diet or allergies.
        </p>
      )}
      {wanted && matches.length === 0 && all.length > 0 && <p className="mt-3 text-sm text-ink">No dish here is called “{query.trim()}”. Showing the full menu.</p>}
      {all.length === 0 && <p className="py-6 text-base text-soft">{menu.empty_reason}</p>}
      {all.length > 0 && dishes.length === 0 && <p className="mt-4 text-base text-soft">No dish here fits these filters.</p>}
      {dishes.length < all.length && (
        <button type="button" onClick={setBoth} className="mt-2 min-h-10 text-sm font-semibold text-leaf underline underline-offset-4">
          Show all {all.length} dishes
        </button>
      )}

      <div ref={body} className="mt-5 space-y-5">
        {names.map((name) => {
          const group = dishes.filter((d) => baseName(d.name) === name).sort((a, b) => a.price - b.price);
          const autoShowAll = Boolean(wanted) || filters.length > 0 || names.length === 1;
          const isExpanded = expandedGroups.includes(name);
          const listId = `menu-group-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          const visible =
            group.length <= 3 || autoShowAll || isExpanded
              ? group
              : group.filter(
                  (d, idx) =>
                    idx < 3 || (cart?.items.find((i) => i.dish_id === d.dish_id)?.quantity ?? 0) > 0
                );
          const canToggle = !autoShowAll && group.length > 3 && (isExpanded || visible.length < group.length);
          const toggleGroup = () =>
            setExpandedGroups((prev) =>
              prev.includes(name) ? prev.filter((item) => item !== name) : [...prev, name]
            );
          return (
            <section
              key={name}
              aria-label={name}
              className="mnc-shadow-sm scroll-mt-30 rounded-2xl border border-line bg-white px-4 pt-5 pb-3 sm:px-6 lg:scroll-mt-48"
            >
              <div className="flex items-center justify-between gap-3">
                <h3 className="sign text-lg sm:text-xl">
                  {name} <span className="num font-sans text-sm font-medium text-soft">({group.length})</span>
                </h3>
              </div>
              <ul id={listId} className="mt-1 divide-y divide-line">
                {visible.map((d) => (
                  <DishRow
                    key={d.dish_id}
                    photo
                    dish={d}
                    restaurant={restaurant.name}
                    inCart={cart?.items.find((i) => i.dish_id === d.dish_id)?.quantity ?? 0}
                    busy={addingDish === d.dish_id || !restaurant.is_open}
                    onChange={(quantity) => {
                      if (!isExpanded && !group.slice(0, 3).includes(d)) toggleGroup();
                      onDishQuantity(d.dish_id, quantity);
                    }}
                  />
                ))}
              </ul>
              {canToggle && (
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  aria-controls={listId}
                  onClick={toggleGroup}
                  className="mb-1 inline-flex min-h-10 items-center rounded-lg px-2 text-sm font-semibold text-leaf underline underline-offset-4 hover:bg-leaf-pale"
                >
                  {isExpanded ? "Show fewer choices" : `Show all ${group.length} choices`}
                </button>
              )}
            </section>
          );
        })}
      </div>
      <PhotoNote />
    </section>
  );
}
