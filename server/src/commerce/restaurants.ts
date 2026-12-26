import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  ALLERGEN_DISCLAIMER,
  type Allergen,
  type City,
  type Diet,
  type SearchRestaurantsInput,
  type VegType,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { dishes, restaurants } from "../db/schema.js";
import { matchesWords, queryWordsFor, searchWords, spiceInQuery } from "./words.js";
import type { AuthContext } from "../auth/service.js";
import { CommerceError } from "./errors.js";
import {
  calculateTravelMinutes,
  effectiveDiet,
  getConflictingAllergens,
  isDishAllowedForDiet,
  isWithinOpenHoursIst,
  type CommerceConfig,
} from "./rules.js";

export interface PublicDish {
  dish_id: string;
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  allergen_note: string;
}

export interface RestaurantSearchItem {
  restaurant_id: string;
  id: string;
  name: string;
  city: City;
  cuisine: string;
  // NOTE: `description` is intentionally omitted to prevent prompt injection
  // payloads from reaching LLMs or external MCP clients (H-03 / D-04).
  rating: number;
  open_hours: string;
  is_open: boolean;
  within_open_hours_ist: boolean;
  price_band: number;
  distance_km: number;
  road_distance_km: number;
  travel_minutes: number;
  eta_minutes: number;
  eta_estimated: boolean;
  safe_dish_count: number;
  min_dish_price: number;
  matching_dishes: PublicDish[];
}

export interface SearchRestaurantsResult {
  restaurants: RestaurantSearchItem[];
  total: number;
  empty_reason: string | null;
  applied_filters: {
    city: City;
    cuisine: string | null;
    query: string | null;
    diet: Diet;
    excluded_allergens: Allergen[];
    max_price: number | null;
    min_rating: number | null;
    max_eta_minutes: number | null;
    spice_min: number | null;
    spice_max: number | null;
    include_closed: boolean;
  };
  allergen_disclaimer: string;
}

export interface MenuResult {
  restaurant: {
    restaurant_id: string;
    id: string;
    name: string;
    city: City;
    cuisine: string;
    // NOTE: `description` intentionally omitted (H-03 / D-04).
    rating: number;
    open_hours: string;
    is_open: boolean;
    within_open_hours_ist: boolean;
    price_band: number;
    distance_km: number;
    road_distance_km: number;
    travel_minutes: number;
    eta_estimated: boolean;
  };
  dishes: PublicDish[];
  total_menu_dishes: number;
  safe_dish_count: number;
  filtered_out_count: number;
  applied_diet: Diet;
  excluded_allergens: Allergen[];
  empty_reason: string | null;
  allergen_disclaimer: string;
}

function buildAllergenNote(allergens: Allergen[]): string {
  return allergens.length === 0
    ? "No listed allergens in dataset"
    : `Listed allergens: ${allergens.join(", ")}`;
}

interface MenuWords {
  /** Words in dish and cuisine names. */
  food: Set<string>;
  /** The food words, and the words in restaurant names. */
  all: Set<string>;
  /** The cuisine names, in small letters. */
  cuisines: string[];
}

const menuWords = new WeakMap<DbClient, Promise<MenuWords>>();

/** The words the menus use. Read once, because the menus do not change while the server runs. */
function allMenuWords(db: DbClient): Promise<MenuWords> {
  let words = menuWords.get(db);
  if (!words) {
    words = Promise.all([
      db.selectDistinct({ name: dishes.name }).from(dishes),
      db.selectDistinct({ name: restaurants.cuisine }).from(restaurants),
      db.select({ name: restaurants.name }).from(restaurants),
    ]).then(([dishNames, cuisines, restaurantNames]) => {
      const food = [...dishNames, ...cuisines].flatMap((row) => searchWords(row.name));
      return {
        food: new Set(food),
        all: new Set([...food, ...restaurantNames.flatMap((row) => searchWords(row.name))]),
        cuisines: cuisines.map((row) => row.name.toLowerCase()),
      };
    });
    // A failed read must not be remembered.
    words.catch(() => menuWords.delete(db));
    menuWords.set(db, words);
  }
  return words;
}

/** The words of a message that name a dish or a cuisine on the menus. */
export async function foodWordsIn(db: DbClient, message: string): Promise<string[]> {
  const words = await allMenuWords(db);
  return [...new Set(queryWordsFor(message, words.all).filter((word) => words.food.has(word)))];
}

/**
 * Assistants sometimes send a dish as the cuisine: "Dosa". No restaurant has that cuisine, so the
 * search found nothing and the user was told that nobody sells dosa. Search for it as a dish.
 */
function withDishAsQuery(input: SearchRestaurantsInput, cuisines: string[]): SearchRestaurantsInput {
  const cuisine = input.cuisine?.trim().toLowerCase();
  if (!cuisine || cuisines.some((name) => name.includes(cuisine))) return input;
  return { ...input, cuisine: undefined, query: [input.query, input.cuisine].filter(Boolean).join(" ") };
}

/** "Spicy dosa" means dosa with a spice level. A level that the assistant sent itself always wins. */
function withSpiceAsFilter(input: SearchRestaurantsInput): SearchRestaurantsInput {
  const { query, spice } = spiceInQuery(input.query ?? "");
  if (!spice) return input;
  const chosen = input.spice_min !== undefined || input.spice_max !== undefined;
  return { ...input, query: query || undefined, ...(!chosen && (spice === "spicy" ? { spice_min: 3 } : { spice_max: 2 })) };
}

export async function searchRestaurants(
  db: DbClient,
  auth: AuthContext,
  asked: SearchRestaurantsInput,
  config: CommerceConfig,
  now: Date = new Date()
): Promise<SearchRestaurantsResult> {
  const words = await allMenuWords(db);
  const input = withSpiceAsFilter(withDishAsQuery(asked, words.cuisines));
  const city = input.city ?? auth.profile.city;
  const activeDiet = effectiveDiet(
    auth.profile.diet,
    input.veg_only ? "veg" : input.diet
  );
  const excludedAllergens = auth.profile.allergens;
  const cuisineNeedle = input.cuisine?.trim().toLowerCase() ?? null;
  const queryWords = input.query ? queryWordsFor(input.query, words.all) : [];
  // "Biryani" asks for a food. "Biryani Express" asks for a restaurant.
  const asksForFood = queryWords.length > 0 && queryWords.every((word) => words.food.has(word));

  const conditions = [eq(restaurants.city, city)];
  if (!input.include_closed) {
    conditions.push(eq(restaurants.isOpen, true));
  }

  const candidateRestaurants = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      openHours: restaurants.openHours,
      isOpen: restaurants.isOpen,
      priceBand: restaurants.priceBand,
    })
    .from(restaurants)
    .where(and(...conditions));

  const appliedFilters: SearchRestaurantsResult["applied_filters"] = {
    city,
    cuisine: input.cuisine ?? null,
    // Null when no word of it could be searched for, so nobody claims that "crispy" was checked.
    query: queryWords.length > 0 ? (input.query ?? null) : null,
    diet: activeDiet,
    excluded_allergens: excludedAllergens,
    max_price: input.max_price ?? null,
    min_rating: input.min_rating ?? null,
    max_eta_minutes: input.max_eta_minutes ?? null,
    spice_min: input.spice_min ?? null,
    spice_max: input.spice_max ?? null,
    include_closed: input.include_closed ?? false,
  };

  if (candidateRestaurants.length === 0) {
    return {
      restaurants: [],
      total: 0,
      empty_reason: `No ${input.include_closed ? "" : "open "}restaurants found in ${city}.`,
      applied_filters: appliedFilters,
      allergen_disclaimer: ALLERGEN_DISCLAIMER,
    };
  }

  const filteredByRestaurantMeta = candidateRestaurants.filter((r) => {
    if (cuisineNeedle && !r.cuisine.toLowerCase().includes(cuisineNeedle)) {
      return false;
    }
    if (input.min_rating !== undefined && r.rating < input.min_rating) {
      return false;
    }
    return true;
  });

  if (filteredByRestaurantMeta.length === 0) {
    const reasons: string[] = [];
    if (cuisineNeedle) reasons.push(`cuisine "${input.cuisine}"`);
    if (input.min_rating !== undefined) reasons.push(`rating >= ${input.min_rating}`);
    return {
      restaurants: [],
      total: 0,
      empty_reason: `No open restaurants in ${city} match ${reasons.join(" and ")}.`,
      applied_filters: appliedFilters,
      allergen_disclaimer: ALLERGEN_DISCLAIMER,
    };
  }

  const restaurantIds = filteredByRestaurantMeta.map((r) => r.id);
  const allDishes = await db
    .select()
    .from(dishes)
    .where(inArray(dishes.restaurantId, restaurantIds));

  const dishesByRestaurant = new Map<string, (typeof allDishes)[number][]>();
  for (const d of allDishes) {
    const list = dishesByRestaurant.get(d.restaurantId);
    if (list) list.push(d);
    else dishesByRestaurant.set(d.restaurantId, [d]);
  }

  // Restaurant names mislead: "Dosa Junction 7" sells desserts. A name only counts when the
  // search is not just food words, and no dish or cuisine in the city matches it.
  const cuisineOf = new Map(filteredByRestaurantMeta.map((r) => [r.id, r.cuisine]));
  const someDishMatches = allDishes.some((d) =>
    matchesWords(queryWords, `${d.name} ${cuisineOf.get(d.restaurantId)}`)
  );

  const results: RestaurantSearchItem[] = [];
  let hadSafeDietAllergenDishes = false;
  let blockedByAllergenOrDiet = 0;
  let blockedByPrice = 0;
  let blockedByEta = 0;
  let blockedBySpice = 0;
  let blockedByQuery = 0;
  let safeQueryMatches = 0;
  let unsafeQueryMatches = 0;
  const unsafeReasons = new Set<string>();

  for (const r of filteredByRestaurantMeta) {
    const rDishes = dishesByRestaurant.get(r.id) ?? [];
    const travel = calculateTravelMinutes(r, auth.profile, config);
    const restaurantMatchesQuery =
      matchesWords(queryWords, r.cuisine) ||
      (!asksForFood && !someDishMatches && matchesWords(queryWords, r.name));

    const matching: PublicDish[] = [];
    for (const d of rDishes) {
      const matchesQuery =
        restaurantMatchesQuery || matchesWords(queryWords, `${d.name} ${r.cuisine}`);
      const dietOk = isDishAllowedForDiet(d, activeDiet);
      const allergenConflicts = getConflictingAllergens(
        d.allergens,
        excludedAllergens
      );
      if (!dietOk || allergenConflicts.length > 0) {
        blockedByAllergenOrDiet++;
        if (matchesQuery) {
          unsafeQueryMatches++;
          if (!dietOk) unsafeReasons.add(`not allowed on a ${activeDiet} diet`);
          for (const a of allergenConflicts) unsafeReasons.add(`contains ${a}`);
        }
        continue;
      }

      hadSafeDietAllergenDishes = true;

      if (!matchesQuery) {
        blockedByQuery++;
        continue;
      }
      safeQueryMatches++;
      if (input.max_price !== undefined && d.price > input.max_price) {
        blockedByPrice++;
        continue;
      }
      const dishEta = d.prepMinutes + travel.travel_minutes;
      if (input.max_eta_minutes !== undefined && dishEta > input.max_eta_minutes) {
        blockedByEta++;
        continue;
      }
      if (input.spice_min !== undefined && d.spiceLevel < input.spice_min) {
        blockedBySpice++;
        continue;
      }
      if (input.spice_max !== undefined && d.spiceLevel > input.spice_max) {
        blockedBySpice++;
        continue;
      }

      matching.push({
        dish_id: d.id,
        id: d.id,
        restaurant_id: d.restaurantId,
        name: d.name,
        veg_type: d.vegType,
        jain_friendly: d.jainFriendly,
        spice_level: d.spiceLevel,
        allergens: d.allergens,
        price: d.price,
        prep_minutes: d.prepMinutes,
        eta_minutes: dishEta,
        rating: d.rating,
        allergen_note: buildAllergenNote(d.allergens),
      });
    }

    if (matching.length === 0) continue;

    matching.sort((a, b) => b.rating - a.rating || a.price - b.price);
    const minEta = Math.min(...matching.map((d) => d.eta_minutes));
    const minPrice = Math.min(...matching.map((d) => d.price));

    results.push({
      restaurant_id: r.id,
      id: r.id,
      name: r.name,
      city: r.city,
      cuisine: r.cuisine,
      rating: r.rating,
      open_hours: r.openHours,
      is_open: r.isOpen,
      within_open_hours_ist: isWithinOpenHoursIst(r.openHours, now),
      price_band: r.priceBand,
      distance_km: travel.distance_km,
      road_distance_km: travel.road_distance_km,
      travel_minutes: travel.travel_minutes,
      eta_minutes: minEta,
      eta_estimated: travel.eta_estimated,
      safe_dish_count: matching.length,
      min_dish_price: minPrice,
      matching_dishes: matching.slice(0, 5),
    });
  }

  results.sort(
    (a, b) =>
      b.rating - a.rating ||
      a.eta_minutes - b.eta_minutes ||
      a.id.localeCompare(b.id)
  );

  const limited = results.slice(0, input.limit ?? 20);

  let emptyReason: string | null = null;
  if (limited.length === 0) {
    if (!hadSafeDietAllergenDishes && blockedByAllergenOrDiet > 0) {
      const constraints = [
        `diet=${activeDiet}`,
        excludedAllergens.length > 0
          ? `excluding allergens [${excludedAllergens.join(", ")}]`
          : null,
        input.cuisine ? `cuisine "${input.cuisine}"` : null,
      ]
        .filter(Boolean)
        .join(", ");
      emptyReason = `No dishes in ${city} satisfy ${constraints} (${blockedByAllergenOrDiet} dish(es) excluded by diet/allergen rules).`;
    } else if (queryWords.length > 0 && safeQueryMatches === 0) {
      emptyReason =
        unsafeQueryMatches > 0
          ? `"${input.query}" is available in ${city}, but every match is blocked for this user: ${[...unsafeReasons].join(", ")}. Offer something different. These rules are never relaxed.`
          : `Nothing matching "${input.query}" is sold at an open restaurant in ${city} with these filters. Try a dish or cuisine name.`;
    } else {
      const details: string[] = [];
      if (queryWords.length > 0 && blockedByQuery > 0)
        details.push(`query "${input.query}"`);
      if (input.max_price !== undefined && blockedByPrice > 0)
        details.push(`max price ₹${input.max_price}`);
      if (input.max_eta_minutes !== undefined && blockedByEta > 0)
        details.push(`ETA <= ${input.max_eta_minutes} min`);
      if (input.spice_min !== undefined || input.spice_max !== undefined) {
        if (blockedBySpice > 0) details.push(`spice filter`);
      }
      emptyReason = `No dishes in ${city} match all filters (${details.join(", ") || "combined constraints"}). Try adjusting price, ETA, cuisine, or spice level — dietary and allergen rules are never relaxed.`;
    }
  }

  return {
    restaurants: limited,
    total: results.length,
    empty_reason: emptyReason,
    applied_filters: appliedFilters,
    allergen_disclaimer: ALLERGEN_DISCLAIMER,
  };
}

export async function getRestaurantMenu(
  db: DbClient,
  auth: AuthContext,
  idOrName: string,
  options: { include_unsafe?: boolean } = {},
  config: CommerceConfig,
  now: Date = new Date()
): Promise<MenuResult> {
  const [restaurant] = await db
    .select({
      id: restaurants.id,
      name: restaurants.name,
      city: restaurants.city,
      cuisine: restaurants.cuisine,
      lat: restaurants.lat,
      lng: restaurants.lng,
      rating: restaurants.rating,
      openHours: restaurants.openHours,
      isOpen: restaurants.isOpen,
      priceBand: restaurants.priceBand,
    })
    .from(restaurants)
    // People and assistants say the name. Names are unique within a city.
    .where(
      or(
        eq(restaurants.id, idOrName.trim()),
        and(eq(restaurants.city, auth.profile.city), sql`lower(${restaurants.name}) = ${idOrName.trim().toLowerCase()}`)
      )
    )
    .limit(1);

  if (!restaurant) {
    throw new CommerceError(
      `Restaurant '${idOrName}' was not found.`,
      404,
      "RESTAURANT_NOT_FOUND"
    );
  }

  const allDishes = await db
    .select()
    .from(dishes)
    .where(eq(dishes.restaurantId, restaurant.id));

  allDishes.sort((a, b) => a.id.localeCompare(b.id));

  const travel = calculateTravelMinutes(restaurant, auth.profile, config);
  const safeDishes: PublicDish[] = [];
  let filteredOut = 0;

  for (const d of allDishes) {
    const dietOk = isDishAllowedForDiet(d, auth.profile.diet);
    const conflicts = getConflictingAllergens(
      d.allergens,
      auth.profile.allergens
    );
    const isSafe = dietOk && conflicts.length === 0;
    if (!isSafe) {
      filteredOut++;
      if (!options.include_unsafe) continue;
    }

    safeDishes.push({
      dish_id: d.id,
      id: d.id,
      restaurant_id: d.restaurantId,
      name: d.name,
      veg_type: d.vegType,
      jain_friendly: d.jainFriendly,
      spice_level: d.spiceLevel,
      allergens: d.allergens,
      price: d.price,
      prep_minutes: d.prepMinutes,
      eta_minutes: d.prepMinutes + travel.travel_minutes,
      rating: d.rating,
      allergen_note: buildAllergenNote(d.allergens),
    });
  }

  const emptyReason =
    safeDishes.length === 0
      ? `No dishes at ${restaurant.name} satisfy diet=${auth.profile.diet}${
          auth.profile.allergens.length > 0
            ? ` and excluded allergens [${auth.profile.allergens.join(", ")}]`
            : ""
        }.`
      : null;

  return {
    restaurant: {
      restaurant_id: restaurant.id,
      id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      within_open_hours_ist: isWithinOpenHoursIst(restaurant.openHours, now),
      price_band: restaurant.priceBand,
      distance_km: travel.distance_km,
      road_distance_km: travel.road_distance_km,
      travel_minutes: travel.travel_minutes,
      eta_estimated: travel.eta_estimated,
    },
    dishes: safeDishes,
    total_menu_dishes: allDishes.length,
    safe_dish_count: allDishes.length - filteredOut,
    filtered_out_count: filteredOut,
    applied_diet: auth.profile.diet,
    excluded_allergens: auth.profile.allergens,
    empty_reason: emptyReason,
    allergen_disclaimer: ALLERGEN_DISCLAIMER,
  };
}
