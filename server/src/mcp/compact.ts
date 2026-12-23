import type { CartView } from "../commerce/cart.js";
import type { OrderView, PlaceOrderResult } from "../commerce/orders.js";
import type { PreviewOrderResult } from "../commerce/preview.js";
import type {
  MenuResult,
  PublicDish,
  SearchRestaurantsResult,
} from "../commerce/restaurants.js";

const DEFAULT_MAX_DISHES_PER_RESTAURANT = 3;

function compactDish(d: PublicDish) {
  return {
    dish_id: d.dish_id,
    name: d.name,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: d.allergens,
    price: d.price,
    prep_minutes: d.prep_minutes,
    eta_minutes: d.eta_minutes,
    rating: d.rating,
  };
}

/**
 * Compacts search results for LLM/MCP consumption (H-03 / F-17):
 * - At most `maxDishesPerRestaurant` (default 3) dishes per restaurant.
 * - Drops verbose fields (`road_distance_km`, `within_open_hours_ist`, duplicate `id`,
 *   per-dish `allergen_note`, `open_hours`, `price_band`, `distance_km`) that bloat context.
 * - Reports `total`, `shown`, and `more_available` so the model knows more options exist.
 * - Never includes `restaurant.description`.
 */
export function compactSearchResult(
  res: SearchRestaurantsResult,
  /** What the user can have when nothing matched. */
  instead: SearchRestaurantsResult["restaurants"] = []
): Record<string, unknown> {
  const compactRestaurants = compactRestaurantList(res.restaurants, DEFAULT_MAX_DISHES_PER_RESTAURANT);

  return {
    restaurants: compactRestaurants,
    total: res.total,
    shown: compactRestaurants.length,
    more_available: Math.max(0, res.total - compactRestaurants.length),
    empty_reason: res.empty_reason,
    alternatives: compactRestaurantList(instead, 1),
    applied_filters: res.applied_filters,
    allergen_disclaimer: res.allergen_disclaimer,
  };
}

function compactRestaurantList(restaurants: SearchRestaurantsResult["restaurants"], maxDishes: number) {
  return restaurants.map((r) => ({
    restaurant_id: r.restaurant_id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    is_open: r.is_open,
    eta_minutes: r.eta_minutes,
    travel_minutes: r.travel_minutes,
    eta_estimated: r.eta_estimated,
    safe_dish_count: r.safe_dish_count,
    min_dish_price: r.min_dish_price,
    dishes: r.matching_dishes
      .slice(0, maxDishes)
      .map(compactDish),
  }));
}

/**
 * Compacts a restaurant menu while preserving EVERY safe dish (so unrestricted
 * users still receive all 25 original dish IDs for R001). Never includes `description`.
 */
export function compactMenuResult(res: MenuResult): Record<string, unknown> {
  return {
    restaurant: {
      restaurant_id: res.restaurant.restaurant_id,
      name: res.restaurant.name,
      city: res.restaurant.city,
      cuisine: res.restaurant.cuisine,
      rating: res.restaurant.rating,
      open_hours: res.restaurant.open_hours,
      is_open: res.restaurant.is_open,
      price_band: res.restaurant.price_band,
      distance_km: res.restaurant.distance_km,
      travel_minutes: res.restaurant.travel_minutes,
      eta_estimated: res.restaurant.eta_estimated,
    },
    dishes: res.dishes.map(compactDish),
    total_menu_dishes: res.total_menu_dishes,
    safe_dish_count: res.safe_dish_count,
    filtered_out_count: res.filtered_out_count,
    applied_diet: res.applied_diet,
    excluded_allergens: res.excluded_allergens,
    empty_reason: res.empty_reason,
    allergen_disclaimer: res.allergen_disclaimer,
  };
}

export function compactCartResult(cart: CartView): Record<string, unknown> {
  return {
    cart_id: cart.cart_id,
    version: cart.version,
    restaurant: cart.restaurant
      ? {
          restaurant_id: cart.restaurant.restaurant_id,
          name: cart.restaurant.name,
          city: cart.restaurant.city,
          cuisine: cart.restaurant.cuisine,
          is_open: cart.restaurant.is_open,
        }
      : null,
    items: cart.items,
    item_count: cart.item_count,
    subtotal: cart.subtotal,
    delivery_fee: cart.delivery_fee,
    tax_amount: cart.tax_amount,
    total_amount: cart.total_amount,
    budget_limit: cart.budget_limit,
    over_budget: cart.over_budget,
    requires_high_value_approval: cart.requires_high_value_approval,
    requires_second_confirmation: cart.requires_second_confirmation,
    eta_minutes: cart.eta_minutes,
    travel_minutes: cart.travel_minutes,
    eta_estimated: cart.eta_estimated,
    delivery_address: cart.delivery_address,
    delivery_city: cart.delivery_city,
    warnings: cart.warnings,
    safety_receipt: cart.safety_receipt,
  };
}

export function compactPreviewResult(
  preview: PreviewOrderResult
): Record<string, unknown> {
  return {
    confirmation_id: preview.confirmation_id,
    stage: preview.stage,
    expires_at: preview.expires_at,
    restaurant: {
      restaurant_id: preview.restaurant.restaurant_id,
      name: preview.restaurant.name,
      city: preview.restaurant.city,
      cuisine: preview.restaurant.cuisine,
      is_open: preview.restaurant.is_open,
    },
    items: preview.items,
    item_count: preview.item_count,
    subtotal: preview.subtotal,
    delivery_fee: preview.delivery_fee,
    tax_amount: preview.tax_amount,
    total_amount: preview.total_amount,
    budget_limit: preview.budget_limit,
    over_budget: preview.over_budget,
    high_value_threshold: preview.high_value_threshold,
    requires_high_value_approval: preview.requires_high_value_approval,
    requires_second_confirmation: preview.requires_second_confirmation,
    eta_minutes: preview.eta_minutes,
    travel_minutes: preview.travel_minutes,
    eta_estimated: preview.eta_estimated,
    delivery_address: preview.delivery_address,
    delivery_city: preview.delivery_city,
    warnings: preview.warnings,
    message: preview.message,
    safety_receipt: preview.safety_receipt,
  };
}

export function compactOrderResult(order: OrderView): Record<string, unknown> {
  return { ...order };
}

export function compactPlaceOrderResult(
  result: PlaceOrderResult
): Record<string, unknown> {
  if (!result.placed) {
    return { ...result };
  }
  return {
    placed: true,
    order_id: result.order_id,
    order: compactOrderResult(result.order),
    message: result.message,
  };
}
