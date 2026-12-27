import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Search, Users } from "lucide-react";
import type { PublicProfile } from "@twiggy/shared";
import { ApiError, type CartData, type DishData, type MenuData } from "../api";
import { fetchMenuCached, peekMenu, profileCacheScope } from "../lib/cache";
import type { DishCartMeta } from "../lib/cartOptimistic";
import { useDebouncedValue } from "../lib/useDebouncedValue";
import { baseName, DishPic } from "./DishPic";
import { DishRow } from "./DishRow";
import { GenieStrip } from "./GenieStrip";
import { FavouriteButton } from "./RestaurantCard";
import { chip, field, LoadFailed, Notice, PhotoNote, Rating, useAgain } from "./ui";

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
  onDishQuantity: (dishId: string, quantity: number, meta?: DishCartMeta) => void;
  favourites: string[];
  onToggleFavourite: (restaurantId: string) => void;
  onStartGroup: (restaurantId: string) => void;
  onAskGenie: (message: string) => void;
  onBack: () => void;
}

export function MenuPanel(props: MenuPanelProps) {
  const { restaurantId, start, profile, cart, addingDish, onDishQuantity, favourites, onToggleFavourite, onStartGroup, onAskGenie, onBack, onNamed, asks } = props;
  const scope = profileCacheScope(profile);
  const [menuState, setMenuState] = useState<{ scope: string; restaurantId: string; data: MenuData } | null>(() => {
    const cached = peekMenu(restaurantId, scope);
    return cached ? { scope, restaurantId, data: cached.data } : null;
  });
  const [query, setQuery] = useState(start?.query ?? "");
  const debouncedQuery = useDebouncedValue(query, 120);
  const [filters, setFilters] = useState<string[]>(start?.diet === "veg" ? ["Veg"] : start?.diet === "jain" ? ["Jain"] : []);
  const [section, setSection] = useState("");
  const [expandedGroups, setExpandedGroups] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [attempt, again] = useAgain(error !== null);
  const body = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLUListElement>(null);

  const menu = menuState && menuState.scope === scope && menuState.restaurantId === restaurantId ? menuState.data : null;
  const menuRef = useRef(menu);
  menuRef.current = menu;
  const expandedRef = useRef(expandedGroups);
  expandedRef.current = expandedGroups;

  useEffect(() => {
    setExpandedGroups([]);
  }, [restaurantId]);

  useEffect(() => {
    let current = true;
    const cached = peekMenu(restaurantId, scope);
    if (cached) {
      setMenuState({ scope, restaurantId, data: cached.data });
      onNamed(cached.data.restaurant.name);
      setError(null);
      if (!cached.stale && attempt === 0) {
        return () => {
          current = false;
        };
      }
    } else {
      setError(null);
    }

    fetchMenuCached(restaurantId, scope, attempt > 0).then(
      (next) => {
        if (!current) return;
        setMenuState({ scope, restaurantId, data: next });
        onNamed(next.restaurant.name);
        setError(null);
      },
      (err) => {
        if (!current) return;
        if (!cached) {
          setError(err instanceof ApiError ? err.message : "Could not load this menu right now. Try again.");
        }
      }
    );
    return () => {
      current = false;
    };
  }, [restaurantId, scope, attempt]);

  const wanted = debouncedQuery.trim().toLowerCase();
  const all = menu?.dishes ?? [];
  const matches = useMemo(
    () => (wanted ? all.filter((d) => d.name.toLowerCase().includes(wanted)) : all),
    [all, wanted]
  );
  const searched = matches.length > 0 ? matches : all;
  const dishes = useMemo(
    () => searched.filter((d) => DISH_FILTERS.every(([label, fits]) => !filters.includes(label) || fits(d))),
    [searched, filters]
  );
  const names = useMemo(
    () => [...new Set(dishes.map((d) => baseName(d.name)))].sort((a, b) => a.localeCompare(b)),
    [dishes]
  );
  const groupedDishes = useMemo(() => {
    const map = new Map<string, DishData[]>();
    for (const d of dishes) {
      const name = baseName(d.name);
      const list = map.get(name);
      if (list) list.push(d);
      else map.set(name, [d]);
    }
    for (const list of map.values()) list.sort((a, b) => a.price - b.price);
    return map;
  }, [dishes]);

  const topThreeIdsRef = useRef(new Map<string, Set<string>>());
  topThreeIdsRef.current = useMemo(() => {
    const map = new Map<string, Set<string>>();
    for (const [name, group] of groupedDishes) {
      map.set(name, new Set(group.slice(0, 3).map((d) => d.dish_id)));
    }
    return map;
  }, [groupedDishes]);

  const cartQtyMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const item of cart?.items ?? []) map.set(item.dish_id, item.quantity);
    return map;
  }, [cart?.items]);

  const handleDishChange = useCallback(
    (dish: DishData, quantity: number) => {
      const groupName = baseName(dish.name);
      const topIds = topThreeIdsRef.current.get(groupName);
      if (topIds && !topIds.has(dish.dish_id) && !expandedRef.current.includes(groupName)) {
        setExpandedGroups((prev) => (prev.includes(groupName) ? prev : [...prev, groupName]));
      }
      const r = menuRef.current?.restaurant;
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

  if (!menu) {
    return (
      <section aria-label="Menu">
        {error ? (
          <>
            <button type="button" onClick={onBack} className="inline-flex min-h-10 items-center gap-1.5 text-sm font-semibold text-soft underline-offset-4 hover:text-ink hover:underline">
              <ArrowLeft aria-hidden="true" className="h-4 w-4" />
              All restaurants
            </button>
            <div className="mt-3">
              <LoadFailed message={error} onAgain={again} />
            </div>
          </>
        ) : (
          <div key="loading" role="status" className="working space-y-4">
            <span className="sr-only">Opening the menu…</span>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
              <div className="relative h-[15.5rem] rounded-2xl bg-steel p-4 sm:col-span-2 sm:h-[13rem] sm:p-5">
                <button
                  type="button"
                  onClick={onBack}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/25 bg-white/95 px-3 text-xs font-bold text-ink shadow-sm hover:bg-white sm:text-sm"
                >
                  <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                  All restaurants
                </button>
              </div>
              <div className="hidden h-[13rem] flex-col gap-1.5 sm:flex">
                <div className="shimmer min-h-0 flex-1 rounded-2xl" />
                <div className="shimmer min-h-0 flex-1 rounded-2xl" />
              </div>
            </div>
            {[0, 1, 2].map((i) => (
              <div key={i} className="shimmer h-28 rounded-2xl" />
            ))}
          </div>
        )}
      </section>
    );
  }

  const { restaurant } = menu;
  const rawPics = [...new Set(all.map((d) => baseName(d.name)))];
  const mainPic = rawPics[0] ?? "";
  const sideTop = rawPics[1] ?? mainPic;
  const sideBottom = rawPics[2] ?? mainPic;
  const setBoth = () => {
    setQuery("");
    setFilters([]);
  };

  return (
    <section aria-labelledby="menu-title">
      {/* Asymmetric 3-photo Bento Hero with 6px (gap-1.5) crisp gutters and floating frosted pills */}
      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
        <div className="relative h-[15.5rem] overflow-hidden rounded-2xl bg-obsidian text-white sm:col-span-2 sm:h-[13rem]">
          <div aria-hidden="true" className={`absolute inset-0 ${restaurant.is_open ? "" : "grayscale"}`}>
            <DishPic name={mainPic} big now priority="high" restaurant={restaurant.name} className="h-full w-full" />
          </div>
          <div aria-hidden="true" className="absolute inset-0 bg-linear-to-t from-black/90 via-black/65 to-black/20" />

          <div className="relative flex h-full flex-col justify-between p-4 sm:px-5 sm:py-4">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={onBack}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-white/25 bg-white/95 px-3 text-xs font-bold text-ink shadow-sm hover:bg-white sm:text-sm"
              >
                <ArrowLeft aria-hidden="true" className="h-3.5 w-3.5" />
                All restaurants
              </button>
              <div className="sm:hidden">
                <FavouriteButton
                  name={restaurant.name}
                  saved={favourites.includes(restaurant.restaurant_id)}
                  onToggle={() => onToggleFavourite(restaurant.restaurant_id)}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-end justify-between gap-3 pt-4">
              <div className="min-w-0">
                <h2 id="menu-title" className="sign text-2xl text-white sm:text-[2.25rem]">
                  {restaurant.name}
                </h2>
                <p className="num mt-2 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-white sm:text-sm">
                  <strong className="font-semibold">{restaurant.cuisine}</strong>
                  <Rating value={restaurant.rating} />
                  <span>{restaurant.distance_km} km</span>
                  <span>
                    <strong className="font-semibold">{restaurant.is_open ? "Open now" : "Closed now"}</strong> · {restaurant.open_hours.replace("-", " to ")}
                  </span>
                </p>
              </div>
              {restaurant.is_open && (
                <button
                  type="button"
                  onClick={() => onStartGroup(restaurant.restaurant_id)}
                  className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-full border border-white/25 bg-white/95 px-3.5 text-xs font-bold text-ink shadow-sm hover:bg-white sm:text-sm"
                >
                  <Users aria-hidden="true" className="h-3.5 w-3.5 text-leaf" />
                  Order with friends
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="hidden h-[13rem] flex-col gap-1.5 sm:flex">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-steel">
            <div aria-hidden="true" className={`h-full w-full ${restaurant.is_open ? "" : "grayscale"}`}>
              <DishPic name={sideTop} big now restaurant={restaurant.name} className="h-full w-full" />
            </div>
            <FavouriteButton
              name={restaurant.name}
              saved={favourites.includes(restaurant.restaurant_id)}
              onToggle={() => onToggleFavourite(restaurant.restaurant_id)}
              className="absolute top-3 right-3"
            />
          </div>
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-2xl bg-steel">
            <div aria-hidden="true" className={`h-full w-full ${restaurant.is_open ? "" : "grayscale"}`}>
              <DishPic name={sideBottom} big restaurant={restaurant.name} className="h-full w-full" />
            </div>
          </div>
        </div>
      </div>

      {restaurant.is_open && (
        <div className="mt-3">
          <GenieStrip
            compact
            title="Cannot decide? I know this menu."
            asks={asks}
            placeholder="Filling, under ₹250"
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

      {/* Sticky frosted white search and Veg/Jain filter bar */}
      <div className="sticky top-14 z-20 -mx-4 mt-3 flex flex-col gap-1.5 border-b border-line bg-white/95 px-3 py-1.5 shadow-2xs sm:mx-0 sm:rounded-t-xl sm:px-3 lg:top-16 lg:z-10 lg:flex-row lg:items-center">
        <div className="flex flex-col gap-1.5 lg:flex-1 lg:flex-row lg:items-center lg:gap-2">
          <label className="relative block lg:w-64 lg:shrink-0">
            <span className="sr-only">Search this menu</span>
            <Search aria-hidden="true" className="absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-soft" />
            <input id="menu-search" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search this menu" className={`${field} scroll-mt-24 !min-h-11 h-11 pl-10`} />
          </label>
          <div role="group" aria-label="Show only" className="no-bar flex gap-1.5 overflow-x-auto">
            {DISH_FILTERS.filter(([label]) => label !== "Veg" || profile.diet === "nonveg" || profile.diet === "eggetarian").map(([label]) => {
              const on = filters.includes(label);
              return (
                <button key={label} type="button" aria-pressed={on} onClick={() => setFilters(on ? filters.filter((f) => f !== label) : [...filters, label])} className={`${chip(on)} min-h-11`}>
                  {label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {names.length > 1 && (
        <nav aria-label="Menu sections" className="-mx-4 flex border-b border-line bg-white/95 sm:mx-0 sm:rounded-b-xl lg:sticky lg:top-[7.35rem] lg:z-10">
          <button
            type="button"
            aria-label="Go to the menu search"
            onClick={() => {
              const input = document.getElementById("menu-search");
              input?.focus({ preventScroll: true });
              input?.scrollIntoView({ block: "center" });
            }}
            className="flex min-h-11 w-11 shrink-0 items-center justify-center border-r border-line hover:bg-steel lg:hidden"
          >
            <Search aria-hidden="true" className="h-4 w-4" />
          </button>
          <ul ref={tabs} className="no-bar relative flex min-w-0 flex-1 gap-1 overflow-x-auto px-2">
            {names.map((name) => {
              const here = (section || names[0]) === name;
              const categoryCount = dishes.filter((d) => baseName(d.name) === name).length;
              return (
                <li key={name} aria-current={here} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => body.current?.querySelector(`[aria-label="${name}"]`)?.scrollIntoView({ behavior: "smooth" })}
                    className={`flex min-h-11 items-center gap-2 border-b-[3px] px-2.5 text-sm font-bold ${
                      here ? "border-brand-bright bg-leaf-pale/60 text-leaf" : "border-transparent text-soft hover:text-ink"
                    }`}
                  >
                    <DishPic name={name} restaurant={restaurant.name} className="aspect-square h-7 w-7 rounded-full" />
                    <span>{name}</span>
                    <span className={`num rounded-full px-1.5 py-0.5 text-[0.7rem] leading-none font-bold ${here ? "bg-leaf/15 text-leaf" : "bg-steel text-soft"}`}>
                      {categoryCount}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {menu.filtered_out_count > 0 && (
        <p className="mt-2.5 text-sm text-soft">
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

      <div ref={body} className="mt-3 space-y-5">
        {names.map((name) => {
          const group = groupedDishes.get(name) ?? [];
          const autoShowAll = Boolean(wanted) || filters.length > 0 || names.length === 1;
          const isExpanded = expandedGroups.includes(name);
          const listId = `menu-group-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          const visible =
            group.length <= 3 || autoShowAll || isExpanded
              ? group
              : group.filter(
                  (d, idx) => idx < 3 || (cartQtyMap.get(d.dish_id) ?? 0) > 0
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
              className="mnc-card scroll-mt-30 rounded-2xl border border-line bg-white px-4 pt-3.5 pb-3 sm:px-6 lg:scroll-mt-48"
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
                    inCart={cartQtyMap.get(d.dish_id) ?? 0}
                    busy={addingDish === d.dish_id || !restaurant.is_open}
                    onChange={handleDishChange}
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
