import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { DbClient } from "../db/index.js";
import type { AuthContext } from "../auth/service.js";
import { CommerceError } from "../commerce/errors.js";
import type { CommerceConfig } from "../commerce/rules.js";
import {
  getRestaurantMenu,
  searchRestaurants,
  type MenuResult,
  type SearchRestaurantsResult,
} from "../commerce/restaurants.js";
import {
  addToCart,
  setCartItemQuantity,
  viewCart,
  type CartView,
} from "../commerce/cart.js";
import { previewOrder, type PreviewOrderResult } from "../commerce/preview.js";
import {
  cancelOrder,
  placeOrder,
  trackOrder,
  type PlaceOrderResult,
} from "../commerce/orders.js";
import {
  AddToCartToolInput,
  CancelOrderToolInput,
  CancelOrderToolOutput,
  CartToolOutput,
  GetMenuToolInput,
  GetMenuToolOutput,
  PlaceOrderToolInput,
  PlaceOrderToolOutput,
  PreviewOrderToolInput,
  PreviewOrderToolOutput,
  SearchRestaurantsToolInput,
  SearchRestaurantsToolOutput,
  TrackOrderToolInput,
  TrackOrderToolOutput,
  ViewCartToolInput,
} from "./schemas.js";

function okResult<T extends Record<string, unknown>>(payload: T): CallToolResult {
  return {
    content: [{ type: "text", text: JSON.stringify(payload) }],
    structuredContent: payload,
  };
}

function errorResult(code: string, message: string): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: JSON.stringify({ error: code, message }) }],
  };
}

async function runTool<T extends Record<string, unknown>>(
  toolName: string,
  fn: () => Promise<T>
): Promise<CallToolResult> {
  try {
    const payload = await fn();
    return okResult(payload);
  } catch (err) {
    if (err instanceof CommerceError) {
      // Never expose internal auditCode or stack traces.
      return errorResult(err.code, err.message);
    }
    console.error(
      `MCP tool ${toolName} unexpected error:`,
      err instanceof Error ? err.message : "Unknown error"
    );
    return errorResult(
      "INTERNAL_ERROR",
      "An unexpected error occurred while processing this request."
    );
  }
}

function formatSearchRaw(res: SearchRestaurantsResult): Record<string, unknown> {
  const dishesShown = res.restaurants.map((r) => ({
    restaurant_id: r.restaurant_id,
    name: r.name,
    city: r.city,
    cuisine: r.cuisine,
    rating: r.rating,
    open_hours: r.open_hours,
    is_open: r.is_open,
    price_band: r.price_band,
    distance_km: r.distance_km,
    travel_minutes: r.travel_minutes,
    eta_minutes: r.eta_minutes,
    eta_estimated: r.eta_estimated,
    safe_dish_count: r.safe_dish_count,
    min_dish_price: r.min_dish_price,
    dishes: r.matching_dishes.map((d) => ({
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
    })),
  }));
  return {
    restaurants: dishesShown,
    total: res.total,
    shown: dishesShown.length,
    more_available: Math.max(0, res.total - dishesShown.length),
    empty_reason: res.empty_reason,
    applied_filters: res.applied_filters,
    allergen_disclaimer: res.allergen_disclaimer,
  };
}

function formatMenuRaw(res: MenuResult): Record<string, unknown> {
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
    dishes: res.dishes.map((d) => ({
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
    })),
    total_menu_dishes: res.total_menu_dishes,
    safe_dish_count: res.safe_dish_count,
    filtered_out_count: res.filtered_out_count,
    applied_diet: res.applied_diet,
    excluded_allergens: res.excluded_allergens,
    empty_reason: res.empty_reason,
    allergen_disclaimer: res.allergen_disclaimer,
  };
}

function formatCartRaw(cart: CartView): Record<string, unknown> {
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

function formatPreviewRaw(preview: PreviewOrderResult): Record<string, unknown> {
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

function formatPlaceOrderRaw(result: PlaceOrderResult): Record<string, unknown> {
  return { ...result };
}

/**
 * Factory creating a fresh per-request stateless MCP server bound strictly
 * to the verified authenticated user (`auth`).
 *
 * All 8 required tools delegate directly to `server/src/commerce/`.
 * No rule is duplicated here, and no tool ever accepts a `user_id` parameter.
 */
export function createMcpServer(
  db: DbClient,
  auth: AuthContext,
  config: CommerceConfig
): McpServer {
  const server = new McpServer({
    name: "twiggy-genie-mcp",
    version: "1.0.0",
  });

  // 1. search_restaurants
  server.registerTool(
    "search_restaurants",
    {
      description:
        "Search open restaurants and safe matching dishes in the user's city (filtered by their saved diet and allergens). Returns an empty list with empty_reason when nothing matches.",
      inputSchema: SearchRestaurantsToolInput,
      outputSchema: SearchRestaurantsToolOutput,
    },
    async (args) =>
      runTool("search_restaurants", async () => {
        const res = await searchRestaurants(
          db,
          auth,
          {
            city: args.city,
            cuisine: args.cuisine,
            query: args.query,
            veg_only: args.veg_only,
            diet: args.diet,
            max_price: args.max_price,
            min_rating: args.min_rating,
            max_eta_minutes: args.max_eta_minutes,
            spice_min: args.spice_min,
            spice_max: args.spice_max,
            include_closed: args.include_closed ?? false,
            limit: args.limit ?? 5,
          },
          config
        );
        return formatSearchRaw(res);
      })
  );

  // 2. get_menu
  server.registerTool(
    "get_menu",
    {
      description:
        "Retrieve a restaurant's menu filtered for the authenticated user's diet and allergen restrictions. Always use the returned dish_id when adding items to the cart.",
      inputSchema: GetMenuToolInput,
      outputSchema: GetMenuToolOutput,
    },
    async ({ restaurant_id }) =>
      runTool("get_menu", async () => {
        const res = await getRestaurantMenu(db, auth, restaurant_id, {}, config);
        return formatMenuRaw(res);
      })
  );

  // 3. add_to_cart
  server.registerTool(
    "add_to_cart",
    {
      description:
        "Add or edit a dish in the authenticated user's cart using its exact dish_id. mode='add' (default) increments quantity and rejects 0. mode='set' sets the exact quantity, and quantity=0 removes the dish. Backend enforces diet, allergens, closed restaurants, and quantity limits (1..50).",
      inputSchema: AddToCartToolInput,
      outputSchema: CartToolOutput,
    },
    async ({ dish_id, quantity, mode, replace_cart }) =>
      runTool("add_to_cart", async () => {
        const cart =
          mode === "set"
            ? await setCartItemQuantity(
                db,
                auth,
                {
                  dish_id,
                  quantity: quantity ?? 1,
                  replace_cart: replace_cart ?? false,
                },
                config,
                "mcp"
              )
            : await addToCart(
                db,
                auth,
                {
                  dish_id,
                  quantity: quantity ?? 1,
                  replace_cart: replace_cart ?? false,
                },
                config,
                "mcp"
              );
        return formatCartRaw(cart);
      })
  );

  // 4. view_cart
  server.registerTool(
    "view_cart",
    {
      description:
        "View the authenticated user's current cart, totals, ETA, delivery address, warnings, and deterministic safety receipt.",
      inputSchema: ViewCartToolInput,
      outputSchema: CartToolOutput,
    },
    async () =>
      runTool("view_cart", async () => {
        const cart = await viewCart(db, auth, config);
        return formatCartRaw(cart);
      })
  );

  // 5. preview_order
  server.registerTool(
    "preview_order",
    {
      description:
        "Validate the cart and generate a single-use expiring confirmation_id. You MUST show the user the items, full total, delivery address, and ETA, and wait for a clear yes before calling place_order.",
      inputSchema: PreviewOrderToolInput,
      outputSchema: PreviewOrderToolOutput,
    },
    async () =>
      runTool("preview_order", async () => {
        const preview = await previewOrder(db, auth, config, undefined, "mcp");
        return formatPreviewRaw(preview);
      })
  );

  // 6. place_order
  server.registerTool(
    "place_order",
    {
      description:
        "Place an order using a valid, unexpired confirmation_id from preview_order. You MUST show the user the items, full total, delivery address, and ETA and wait for a clear yes before calling this tool. If the order is over the user's saved budget or over Rs 2,000, the first place_order call places NOTHING and returns a second confirmation_id — you must ask the user again and wait for another clear yes before calling place_order with that new confirmation_id.",
      inputSchema: PlaceOrderToolInput,
      outputSchema: PlaceOrderToolOutput,
    },
    async ({ confirmation_id }) =>
      runTool("place_order", async () => {
        const result = await placeOrder(
          db,
          auth,
          confirmation_id,
          config,
          undefined,
          "mcp"
        );
        return formatPlaceOrderRaw(result);
      })
  );

  // 7. track_order
  server.registerTool(
    "track_order",
    {
      description:
        "Track the live simulated status of one of the user's orders (PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED or CANCELLED). order_id is optional and defaults to the user's most recent order.",
      inputSchema: TrackOrderToolInput,
      outputSchema: TrackOrderToolOutput,
    },
    async ({ order_id }) =>
      runTool("track_order", async () => {
        const order = await trackOrder(db, auth, order_id, config);
        return { ...order };
      })
  );

  // 8. cancel_order
  server.registerTool(
    "cancel_order",
    {
      description:
        "Cancel one of the user's orders while it is in PLACED or ACCEPTED status. Orders in PREPARING, OUT_FOR_DELIVERY, or DELIVERED cannot be cancelled.",
      inputSchema: CancelOrderToolInput,
      outputSchema: CancelOrderToolOutput,
    },
    async ({ order_id, reason }) =>
      runTool("cancel_order", async () => {
        const order = await cancelOrder(
          db,
          auth,
          { order_id, reason },
          config,
          undefined,
          "mcp"
        );
        return { ...order };
      })
  );

  return server;
}
