import { z } from "zod";
import {
  AllergenSchema,
  CitySchema,
  DietSchema,
  MAX_ITEM_QUANTITY,
  OrderStatusSchema,
  VegTypeSchema,
} from "@twiggy/shared";

// --- Shared Output Building Blocks ---

export const TrustCheckSchema = z.object({
  key: z.enum([
    "diet",
    "allergens",
    "restaurant",
    "budget",
    "eta",
    "address",
    "quantity",
    "confirmation",
  ]),
  label: z.string(),
  passed: z.boolean(),
  detail: z.string(),
});

export const SafetyReceiptSchema = z.object({
  eligible: z.boolean(),
  checks: z.array(TrustCheckSchema),
  allergen_disclaimer: z.string(),
  generated_at: z.string(),
});

export const McpDishSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(AllergenSchema),
  price: z.number(),
  prep_minutes: z.number(),
  eta_minutes: z.number(),
  rating: z.number(),
});

export const McpCartItemSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(AllergenSchema),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
});

export const McpRestaurantSummarySchema = z.object({
  restaurant_id: z.string(),
  name: z.string(),
  city: CitySchema,
  cuisine: z.string(),
  rating: z.number(),
  is_open: z.boolean(),
  eta_minutes: z.number(),
  travel_minutes: z.number(),
  eta_estimated: z.boolean(),
  safe_dish_count: z.number(),
  min_dish_price: z.number(),
  dishes: z.array(McpDishSchema),
});

export const McpOrderItemSchema = z.object({
  dish_id: z.string(),
  name: z.string(),
  veg_type: VegTypeSchema,
  jain_friendly: z.boolean(),
  allergens: z.array(AllergenSchema),
  unit_price: z.number(),
  quantity: z.number(),
  line_total: z.number(),
});

export const McpOrderViewSchema = z.object({
  order_id: z.string(),
  restaurant_id: z.string(),
  restaurant_name: z.string(),
  restaurant_city: CitySchema,
  confirmation_id: z.string(),
  status: OrderStatusSchema,
  cancellable: z.boolean(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  tax_amount: z.number(),
  total_amount: z.number(),
  eta_minutes: z.number(),
  eta_estimated: z.boolean(),
  delivery_address: z.string(),
  delivery_city: CitySchema,
  placed_at: z.string(),
  status_updated_at: z.string(),
  next_stage_at: z.string().nullable(),
  cancelled_at: z.string().nullable(),
  cancel_reason: z.string().nullable(),
  high_value_confirmed: z.boolean(),
  items: z.array(McpOrderItemSchema),
  allergen_disclaimer: z.string(),
});

// --- 1. search_restaurants ---

export const SearchRestaurantsToolInput = {
  city: CitySchema.optional().describe("City to search in. Defaults to user's saved city."),
  cuisine: z.string().min(1).max(100).optional().describe("Cuisine filter: South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Seafood or Desserts. A dish such as dosa goes in query."),
  query: z.string().min(1).max(200).optional().describe("Dish, restaurant, or cuisine keyword search (words matched in any order, singular or plural)."),
  veg_only: z.boolean().optional().describe("If true, return only vegetarian dishes."),
  diet: DietSchema.optional().describe("Optional stricter dietary filter (cannot relax the user's saved diet)."),
  max_price: z.number().int().positive().max(1_000_000).optional().describe("Maximum dish price in INR."),
  min_rating: z.number().min(0).max(5).optional().describe("Minimum restaurant rating (0 to 5)."),
  max_eta_minutes: z.number().int().positive().max(300).optional().describe("Maximum total delivery ETA in minutes."),
  spice_min: z.number().int().min(0).max(5).optional().describe("Minimum spice level (0 to 5)."),
  spice_max: z.number().int().min(0).max(5).optional().describe("Maximum spice level (0 to 5)."),
  include_closed: z.boolean().optional().default(false).describe("Include closed restaurants in results. Closed restaurants cannot take orders."),
  limit: z.number().int().min(1).max(20).optional().default(5).describe("Maximum number of restaurants to return (default 5, max 20)."),
};

export const SearchRestaurantsToolOutput = {
  restaurants: z.array(McpRestaurantSummarySchema),
  total: z.number(),
  shown: z.number(),
  more_available: z.number(),
  empty_reason: z.string().nullable(),
  alternatives: z
    .array(McpRestaurantSummarySchema)
    .describe("Filled only when nothing matched: other dishes that are safe for this user and on sale now. If you suggest something else, name only these."),
  applied_filters: z.object({
    city: CitySchema,
    cuisine: z.string().nullable(),
    query: z.string().nullable(),
    diet: DietSchema,
    excluded_allergens: z.array(AllergenSchema),
    max_price: z.number().nullable(),
    min_rating: z.number().nullable(),
    max_eta_minutes: z.number().nullable(),
    spice_min: z.number().nullable(),
    spice_max: z.number().nullable(),
    include_closed: z.boolean(),
  }),
  allergen_disclaimer: z.string(),
};

// --- 2. get_menu ---

export const GetMenuToolInput = {
  restaurant_id: z.string().trim().min(1).max(60).describe("Restaurant ID from search_restaurants (e.g. R001), or the exact name of a restaurant in the user's city."),
};

export const GetMenuToolOutput = {
  restaurant: z.object({
    restaurant_id: z.string(),
    name: z.string(),
    city: CitySchema,
    cuisine: z.string(),
    rating: z.number(),
    open_hours: z.string(),
    is_open: z.boolean(),
    price_band: z.number(),
    distance_km: z.number(),
    travel_minutes: z.number(),
    eta_estimated: z.boolean(),
  }),
  dishes: z.array(McpDishSchema),
  total_menu_dishes: z.number(),
  safe_dish_count: z.number(),
  filtered_out_count: z.number(),
  applied_diet: DietSchema,
  excluded_allergens: z.array(AllergenSchema),
  empty_reason: z.string().nullable(),
  allergen_disclaimer: z.string(),
};

// --- 3. add_to_cart ---

export const AddToCartToolInput = {
  dish_id: z.string().trim().min(1).max(20).describe("Exact dish_id from get_menu or search_restaurants (e.g. D0001). Dish names can repeat within a restaurant, so always use dish_id."),
  quantity: z.number().int().min(0).max(MAX_ITEM_QUANTITY).default(1).describe("Whole-number quantity. With mode='add' (default), must be 1..50. With mode='set', 0 removes the dish and 1..50 sets the exact quantity."),
  mode: z.enum(["add", "set"]).optional().default("add").describe("'add' (default) increments quantity and rejects 0. 'set' replaces the item's quantity, and 0 removes the dish from the cart."),
  replace_cart: z.boolean().optional().default(false).describe("Set true only when the user agrees to clear items from another restaurant."),
};

export const CartToolOutput = {
  cart_id: z.string().nullable(),
  version: z.number(),
  restaurant: z
    .object({
      restaurant_id: z.string(),
      name: z.string(),
      city: CitySchema,
      cuisine: z.string(),
      is_open: z.boolean(),
    })
    .nullable(),
  items: z.array(McpCartItemSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  tax_amount: z.number(),
  total_amount: z.number(),
  budget_limit: z.number(),
  over_budget: z.boolean(),
  requires_high_value_approval: z.boolean(),
  requires_second_confirmation: z.boolean(),
  eta_minutes: z.number().nullable(),
  travel_minutes: z.number().nullable(),
  eta_estimated: z.boolean(),
  delivery_address: z.string(),
  delivery_city: CitySchema,
  warnings: z.array(z.string()),
  safety_receipt: SafetyReceiptSchema,
};

// --- 4. view_cart ---

export const ViewCartToolInput = {};

// --- 5. preview_order ---

export const PreviewOrderToolInput = {};

export const PreviewOrderToolOutput = {
  confirmation_id: z.string(),
  stage: z.literal("primary"),
  expires_at: z.string(),
  restaurant: z.object({
    restaurant_id: z.string(),
    name: z.string(),
    city: CitySchema,
    cuisine: z.string(),
    is_open: z.boolean(),
  }),
  items: z.array(McpCartItemSchema),
  item_count: z.number(),
  subtotal: z.number(),
  delivery_fee: z.number(),
  tax_amount: z.number(),
  total_amount: z.number(),
  budget_limit: z.number(),
  over_budget: z.boolean(),
  high_value_threshold: z.number(),
  requires_high_value_approval: z.boolean(),
  requires_second_confirmation: z.boolean(),
  eta_minutes: z.number(),
  travel_minutes: z.number(),
  eta_estimated: z.boolean(),
  delivery_address: z.string(),
  delivery_city: CitySchema,
  warnings: z.array(z.string()),
  message: z.string(),
  safety_receipt: SafetyReceiptSchema,
};

// --- 6. place_order ---

export const PlaceOrderToolInput = {
  confirmation_id: z.string().trim().min(1).max(200).describe("Single-use unexpired confirmation_id returned by preview_order (or the new secondary confirmation_id returned by a prior place_order call)."),
};

export const PlaceOrderToolOutput = {
  placed: z.boolean(),
  requires_second_confirmation: z.boolean().optional(),
  confirmation_id: z.string().optional(),
  stage: z.literal("secondary").optional(),
  expires_at: z.string().optional(),
  order_id: z.string().optional(),
  order: McpOrderViewSchema.optional(),
  total_amount: z.number().optional(),
  budget_limit: z.number().optional(),
  over_budget: z.boolean().optional(),
  high_value_threshold: z.number().optional(),
  requires_high_value_approval: z.boolean().optional(),
  delivery_address: z.string().optional(),
  delivery_city: CitySchema.optional(),
  warnings: z.array(z.string()).optional(),
  message: z.string(),
};

// --- 7. track_order ---

export const TrackOrderToolInput = {
  order_id: z.string().trim().min(1).max(40).optional().describe("Order ID to track (e.g. ORD-XXXXXXXXXX). Optional; defaults to the user's most recent order."),
};

export const TrackOrderToolOutput = McpOrderViewSchema.shape;

// --- 8. cancel_order ---

export const CancelOrderToolInput = {
  order_id: z.string().trim().min(1).max(40).describe("Order ID to cancel (only allowed during PLACED or ACCEPTED)."),
  reason: z.string().trim().min(1).max(500).optional().describe("Optional cancellation reason."),
};

export const CancelOrderToolOutput = McpOrderViewSchema.shape;
