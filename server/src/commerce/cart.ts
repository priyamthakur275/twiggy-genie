import { and, eq, isNull, sql } from "drizzle-orm";
import {
  ALLERGEN_DISCLAIMER,
  MAX_ITEM_QUANTITY,
  type AddToCartInput,
  type Allergen,
  type City,
  type SafetyReceipt,
  type TrustCheck,
  type UpdateCartItemInput,
  type VegType,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import {
  auditEvents,
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  restaurants,
  userProfiles,
} from "../db/schema.js";
import type { AuthContext } from "../auth/service.js";
import { withRefusalAudit, type AuditSource } from "./audit.js";
import { CommerceError } from "./errors.js";
import {
  calculateTravelMinutes,
  evaluateDishSafety,
  isWithinOpenHoursIst,
  type CommerceConfig,
} from "./rules.js";

export type DbOrTx = Pick<
  DbClient,
  "select" | "insert" | "update" | "delete" | "execute"
>;

export interface CartItemView {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  spice_level: number;
  allergens: Allergen[];
  unit_price: number;
  quantity: number;
  line_total: number;
  prep_minutes: number;
  rating: number;
}

export interface CartView {
  cart_id: string | null;
  version: number;
  restaurant: {
    restaurant_id: string;
    name: string;
    city: City;
    cuisine: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    within_open_hours_ist: boolean;
  } | null;
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  budget_limit: number;
  over_budget: boolean;
  requires_high_value_approval: boolean;
  requires_second_confirmation: boolean;
  eta_minutes: number | null;
  prep_minutes: number | null;
  travel_minutes: number | null;
  distance_km: number | null;
  eta_estimated: boolean;
  delivery_address: string;
  delivery_city: City;
  warnings: string[];
  safety_receipt: SafetyReceipt;
}

/**
 * Invalidates every open (unconsumed, un-invalidated) confirmation for a user.
 * Must be called inside the same transaction as any cart or profile change.
 */
export async function invalidateOpenConfirmations(
  tx: DbOrTx,
  userId: string
): Promise<void> {
  await tx
    .update(orderConfirmations)
    .set({ invalidatedAt: new Date() })
    .where(
      and(
        eq(orderConfirmations.userId, userId),
        isNull(orderConfirmations.consumedAt),
        isNull(orderConfirmations.invalidatedAt)
      )
    );
}

export async function ensureUserCartTx(
  tx: DbOrTx,
  userId: string
): Promise<typeof carts.$inferSelect> {
  await tx
    .insert(carts)
    .values({ userId })
    .onConflictDoNothing({ target: carts.userId });

  const [cart] = await tx
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .for("update");

  if (!cart) {
    throw new CommerceError("Failed to initialize cart.", 500, "CART_INIT_FAILED");
  }
  return cart;
}

export async function buildCartViewTx(
  tx: DbOrTx,
  userId: string,
  config: CommerceConfig,
  now: Date = new Date()
): Promise<CartView> {
  const [profile] = await tx
    .select()
    .from(userProfiles)
    .where(eq(userProfiles.userId, userId))
    .limit(1);

  if (!profile) {
    throw new CommerceError("User profile not found.", 404, "PROFILE_NOT_FOUND");
  }

  const [cart] = await tx
    .select()
    .from(carts)
    .where(eq(carts.userId, userId))
    .limit(1);

  if (!cart) {
    return emptyCartView(profile, config);
  }

  const rows = await tx
    .select({
      quantity: cartItems.quantity,
      dish: dishes,
    })
    .from(cartItems)
    .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
    .where(eq(cartItems.cartId, cart.id));

  if (rows.length === 0) {
    return {
      ...emptyCartView(profile, config),
      cart_id: cart.id,
      version: cart.version,
    };
  }

  rows.sort((a, b) => a.dish.id.localeCompare(b.dish.id));

  const restaurantId = cart.restaurantId ?? rows[0]!.dish.restaurantId;
  const [restaurant] = await tx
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
    })
    .from(restaurants)
    .where(eq(restaurants.id, restaurantId))
    .limit(1);

  if (!restaurant) {
    throw new CommerceError("Cart restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
  }

  const items: CartItemView[] = rows.map(({ quantity, dish }) => ({
    dish_id: dish.id,
    name: dish.name,
    veg_type: dish.vegType,
    jain_friendly: dish.jainFriendly,
    spice_level: dish.spiceLevel,
    allergens: dish.allergens,
    unit_price: dish.price,
    quantity,
    line_total: dish.price * quantity,
    prep_minutes: dish.prepMinutes,
    rating: dish.rating,
  }));

  const itemCount = items.reduce((sum, i) => sum + i.quantity, 0);
  const subtotal = items.reduce((sum, i) => sum + i.line_total, 0);
  const maxPrep = Math.max(...items.map((i) => i.prep_minutes));
  const travel = calculateTravelMinutes(
    restaurant,
    {
      lat: profile.lat,
      lng: profile.lng,
      location_is_estimated: profile.locationIsEstimated,
    },
    config
  );
  const etaMinutes = maxPrep + travel.travel_minutes;

  const overBudget = subtotal > profile.defaultBudget;
  const requiresHighValueApproval = subtotal > config.highValueThresholdInr;
  const requiresSecondConfirmation = overBudget || requiresHighValueApproval;

  const warnings: string[] = [];
  if (overBudget) {
    warnings.push(
      `Order total ₹${subtotal} exceeds your saved budget of ₹${profile.defaultBudget}. Explicit extra approval will be required to place this order.`
    );
  }
  if (requiresHighValueApproval) {
    warnings.push(
      `Order total ₹${subtotal} exceeds ₹${config.highValueThresholdInr}. A second confirmation step will be required before placement.`
    );
  }

  if (restaurant.city !== profile.city) {
    warnings.push(
      `${restaurant.name} is in ${restaurant.city} and cannot deliver to your address in ${profile.city}.`
    );
  }

  const dietFailures: string[] = [];
  const allergenFailures: string[] = [];
  let quantityOk = true;
  for (const row of rows) {
    if (row.quantity < 1 || row.quantity > MAX_ITEM_QUANTITY) {
      quantityOk = false;
    }
    const safety = evaluateDishSafety(row.dish, restaurant, profile);
    if (!safety.allowed) {
      if (safety.code === "DIET_VIOLATION") dietFailures.push(safety.reason!);
      if (safety.code === "ALLERGEN_VIOLATION")
        allergenFailures.push(safety.reason!);
    }
  }

  const checks: TrustCheck[] = [
    {
      key: "diet",
      label: "Diet",
      passed: dietFailures.length === 0,
      detail:
        dietFailures.length === 0
          ? `All ${items.length} item(s) match ${profile.diet}`
          : dietFailures.join(" "),
    },
    {
      key: "allergens",
      label: "Allergens",
      passed: allergenFailures.length === 0,
      detail:
        allergenFailures.length === 0
          ? profile.allergens.length === 0
            ? "No allergen restrictions set in profile"
            : `No listed ${profile.allergens.join(", ").replaceAll("_", " ")} in cart items`
          : allergenFailures.join(" "),
    },
    {
      key: "restaurant",
      label: "Restaurant",
      passed: restaurant.isOpen,
      detail: restaurant.isOpen
        ? `${restaurant.name} is open (${restaurant.openHours})`
        : `${restaurant.name} is currently closed`,
    },
    {
      key: "budget",
      label: "Budget",
      passed: !overBudget,
      detail: overBudget
        ? `₹${subtotal} exceeds saved budget ₹${profile.defaultBudget} (extra confirmation required)`
        : `₹${subtotal} is within saved budget ₹${profile.defaultBudget}`,
    },
    {
      key: "eta",
      label: "ETA",
      passed: true,
      detail: `${etaMinutes} min (${maxPrep}m prep + ${travel.travel_minutes}m travel${
        travel.eta_estimated ? ", estimated city center" : ""
      })`,
    },
    {
      key: "address",
      label: "Address",
      passed: restaurant.city === profile.city,
      detail:
        restaurant.city === profile.city
          ? `Delivers to ${profile.address}`
          : `${restaurant.name} is in ${restaurant.city}, but your address is in ${profile.city}. Clear the cart to order in ${profile.city}.`,
    },
    {
      key: "quantity",
      label: "Quantity",
      passed: quantityOk,
      detail: quantityOk
        ? `${itemCount} total item(s), all within 1–${MAX_ITEM_QUANTITY}`
        : `One or more items exceed quantity limits (1–${MAX_ITEM_QUANTITY})`,
    },
    {
      key: "confirmation",
      label: "Confirmation",
      passed: false,
      detail: "Not confirmed yet. Preview the order first.",
    },
  ];

  const eligible =
    restaurant.isOpen &&
    restaurant.city === profile.city &&
    dietFailures.length === 0 &&
    allergenFailures.length === 0 &&
    quantityOk;

  return {
    cart_id: cart.id,
    version: cart.version,
    restaurant: {
      restaurant_id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      open_hours: restaurant.openHours,
      is_open: restaurant.isOpen,
      within_open_hours_ist: isWithinOpenHoursIst(restaurant.openHours, now),
    },
    items,
    item_count: itemCount,
    subtotal,
    delivery_fee: 0,
    tax_amount: 0,
    total_amount: subtotal,
    budget_limit: profile.defaultBudget,
    over_budget: overBudget,
    requires_high_value_approval: requiresHighValueApproval,
    requires_second_confirmation: requiresSecondConfirmation,
    eta_minutes: etaMinutes,
    prep_minutes: maxPrep,
    travel_minutes: travel.travel_minutes,
    distance_km: travel.distance_km,
    eta_estimated: travel.eta_estimated,
    delivery_address: profile.address,
    delivery_city: profile.city,
    warnings,
    safety_receipt: {
      eligible,
      checks,
      allergen_disclaimer: ALLERGEN_DISCLAIMER,
      generated_at: now.toISOString(),
    },
  };
}

function emptyCartView(
  profile: typeof userProfiles.$inferSelect,
  _config: CommerceConfig
): CartView {
  return {
    cart_id: null,
    version: 0,
    restaurant: null,
    items: [],
    item_count: 0,
    subtotal: 0,
    delivery_fee: 0,
    tax_amount: 0,
    total_amount: 0,
    budget_limit: profile.defaultBudget,
    over_budget: false,
    requires_high_value_approval: false,
    requires_second_confirmation: false,
    eta_minutes: null,
    prep_minutes: null,
    travel_minutes: null,
    distance_km: null,
    eta_estimated: profile.locationIsEstimated,
    delivery_address: profile.address,
    delivery_city: profile.city,
    warnings: [],
    safety_receipt: {
      eligible: false,
      checks: [
        {
          key: "quantity",
          label: "Quantity",
          passed: false,
          detail: "Your cart is empty",
        },
      ],
      allergen_disclaimer: ALLERGEN_DISCLAIMER,
      generated_at: new Date().toISOString(),
    },
  };
}

export async function viewCart(
  db: DbClient,
  auth: AuthContext,
  config: CommerceConfig
): Promise<CartView> {
  return buildCartViewTx(db, auth.userId, config);
}

/** Puts these dishes in the cart in place of what was there. The caller has checked every dish. */
export async function replaceCartTx(
  tx: DbOrTx,
  userId: string,
  restaurantId: string,
  items: Array<{ dishId: string; quantity: number }>
): Promise<void> {
  const cart = await ensureUserCartTx(tx, userId);
  await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
  await tx.insert(cartItems).values(items.map((i) => ({ cartId: cart.id, ...i })));
  await tx
    .update(carts)
    .set({ restaurantId, version: sql`${carts.version} + 1`, updatedAt: new Date() })
    .where(eq(carts.id, cart.id));
  await invalidateOpenConfirmations(tx, userId);
}

export async function addToCart(
  db: DbClient,
  auth: AuthContext,
  input: AddToCartInput,
  config: CommerceConfig,
  source: AuditSource = "rest",
  mode: "add" | "set" = "add"
): Promise<CartView> {
  return withRefusalAudit(
    db,
    {
      userId: auth.userId,
      eventType: "cart_add_blocked",
      source,
      details: { dishId: input.dish_id, quantity: input.quantity },
    },
    () => addToCartTx(db, auth, input, config, source, mode)
  );
}

async function addToCartTx(
  db: DbClient,
  auth: AuthContext,
  input: AddToCartInput,
  config: CommerceConfig,
  source: AuditSource,
  mode: "add" | "set"
): Promise<CartView> {
  const dishId = input.dish_id.trim();

  if (
    !Number.isInteger(input.quantity) ||
    input.quantity < 1 ||
    input.quantity > MAX_ITEM_QUANTITY
  ) {
    throw new CommerceError(
      `Quantity must be a whole number between 1 and ${MAX_ITEM_QUANTITY}.`,
      400,
      "INVALID_QUANTITY"
    );
  }

  return db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, auth.userId))
      .limit(1);

    if (!profile) {
      throw new CommerceError("User profile not found.", 404, "PROFILE_NOT_FOUND");
    }

    const [dishRow] = await tx
      .select({
        dish: dishes,
        restaurant: restaurants,
      })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, dishId))
      .limit(1);

    if (!dishRow) {
      throw new CommerceError(
        `Dish '${dishId}' was not found.`,
        404,
        "DISH_NOT_FOUND"
      );
    }

    // Run ALL deterministic safety checks BEFORE touching or replacing the cart.
    const safety = evaluateDishSafety(dishRow.dish, dishRow.restaurant, profile);
    if (!safety.allowed) {
      throw new CommerceError(safety.reason!, 422, safety.code, {
        dish_id: dishId,
        restaurant_id: dishRow.restaurant.id,
        conflicting_allergens: safety.conflicting_allergens,
      });
    }

    const cart = await ensureUserCartTx(tx, auth.userId);
    const existingItems = await tx
      .select()
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id));

    const hasOtherRestaurant =
      existingItems.length > 0 &&
      cart.restaurantId !== null &&
      cart.restaurantId !== dishRow.restaurant.id;

    if (hasOtherRestaurant) {
      if (!input.replace_cart) {
        throw new CommerceError(
          `Your cart currently contains items from ${cart.restaurantId}. Remove them or set replace_cart=true to switch to ${dishRow.restaurant.name}.`,
          409,
          "DIFFERENT_RESTAURANT",
          {
            current_restaurant_id: cart.restaurantId,
            requested_restaurant_id: dishRow.restaurant.id,
          }
        );
      }
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    }

    const currentItem = hasOtherRestaurant
      ? undefined
      : existingItems.find((i) => i.dishId === dishId);

    // Decided while the cart row is locked, so repeated "set" calls cannot add up.
    const newQuantity =
      mode === "set" ? input.quantity : (currentItem?.quantity ?? 0) + input.quantity;
    if (newQuantity > MAX_ITEM_QUANTITY) {
      throw new CommerceError(
        `Combined quantity for ${dishRow.dish.name} cannot exceed ${MAX_ITEM_QUANTITY} (currently ${currentItem?.quantity ?? 0} in cart).`,
        400,
        "INVALID_QUANTITY"
      );
    }

    if (currentItem) {
      await tx
        .update(cartItems)
        .set({ quantity: newQuantity, updatedAt: new Date() })
        .where(eq(cartItems.id, currentItem.id));
    } else {
      await tx.insert(cartItems).values({
        cartId: cart.id,
        dishId,
        quantity: newQuantity,
      });
    }

    await tx
      .update(carts)
      .set({
        restaurantId: dishRow.restaurant.id,
        version: sql`${carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));

    await invalidateOpenConfirmations(tx, auth.userId);

    await tx.insert(auditEvents).values({
      userId: auth.userId,
      eventType: "cart_item_added",
      severity: "info",
      source,
      details: {
        dishId,
        restaurantId: dishRow.restaurant.id,
        quantity: newQuantity,
        replacedCart: hasOtherRestaurant && input.replace_cart,
      },
    });

    return buildCartViewTx(tx, auth.userId, config);
  });
}

export async function updateCartItem(
  db: DbClient,
  auth: AuthContext,
  dishIdRaw: string,
  input: UpdateCartItemInput,
  config: CommerceConfig
): Promise<CartView> {
  const dishId = dishIdRaw.trim();
  if (
    !Number.isInteger(input.quantity) ||
    input.quantity < 0 ||
    input.quantity > MAX_ITEM_QUANTITY
  ) {
    throw new CommerceError(
      `Quantity must be a whole number between 0 and ${MAX_ITEM_QUANTITY}.`,
      400,
      "INVALID_QUANTITY"
    );
  }

  if (input.quantity === 0) {
    return removeFromCart(db, auth, dishId, config);
  }

  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, auth.userId))
      .for("update");

    if (!cart) {
      throw new CommerceError("Cart item not found.", 404, "CART_ITEM_NOT_FOUND");
    }

    const [existing] = await tx
      .select()
      .from(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .limit(1);

    if (!existing) {
      throw new CommerceError(
        `Dish '${dishId}' is not in your cart.`,
        404,
        "CART_ITEM_NOT_FOUND"
      );
    }

    const [profile] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, auth.userId))
      .limit(1);
    const [dishRow] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(dishes.id, dishId))
      .limit(1);

    if (!profile || !dishRow) {
      throw new CommerceError("Dish or profile not found.", 404, "NOT_FOUND");
    }

    const safety = evaluateDishSafety(dishRow.dish, dishRow.restaurant, profile);
    if (!safety.allowed) {
      throw new CommerceError(safety.reason!, 422, safety.code);
    }

    await tx
      .update(cartItems)
      .set({ quantity: input.quantity, updatedAt: new Date() })
      .where(eq(cartItems.id, existing.id));

    await tx
      .update(carts)
      .set({
        version: sql`${carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));

    await invalidateOpenConfirmations(tx, auth.userId);

    return buildCartViewTx(tx, auth.userId, config);
  });
}

export async function removeFromCart(
  db: DbClient,
  auth: AuthContext,
  dishIdRaw: string,
  config: CommerceConfig
): Promise<CartView> {
  const dishId = dishIdRaw.trim();
  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, auth.userId))
      .for("update");

    if (!cart) {
      throw new CommerceError("Cart item not found.", 404, "CART_ITEM_NOT_FOUND");
    }

    const deleted = await tx
      .delete(cartItems)
      .where(and(eq(cartItems.cartId, cart.id), eq(cartItems.dishId, dishId)))
      .returning({ id: cartItems.id });

    if (deleted.length === 0) {
      throw new CommerceError(
        `Dish '${dishId}' is not in your cart.`,
        404,
        "CART_ITEM_NOT_FOUND"
      );
    }

    const remaining = await tx
      .select({ id: cartItems.id })
      .from(cartItems)
      .where(eq(cartItems.cartId, cart.id))
      .limit(1);

    await tx
      .update(carts)
      .set({
        restaurantId: remaining.length === 0 ? null : cart.restaurantId,
        version: sql`${carts.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(carts.id, cart.id));

    await invalidateOpenConfirmations(tx, auth.userId);

    return buildCartViewTx(tx, auth.userId, config);
  });
}

export async function clearCart(
  db: DbClient,
  auth: AuthContext,
  config: CommerceConfig
): Promise<CartView> {
  return db.transaction(async (tx) => {
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, auth.userId))
      .for("update");

    if (cart) {
      await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
      await tx
        .update(carts)
        .set({
          restaurantId: null,
          version: sql`${carts.version} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(carts.id, cart.id));
      await invalidateOpenConfirmations(tx, auth.userId);
    }

    return buildCartViewTx(tx, auth.userId, config);
  });
}

/**
 * Sets a dish's exact quantity in the user's cart (`mode: "set"`).
 * - quantity === 0 removes the dish from the cart (no-op error if absent).
 * - quantity 1..50 updates the existing item's quantity, or adds it if not yet present.
 * Enforces the exact same diet, allergen, closed-restaurant, and quantity rules as addToCart.
 */
export async function setCartItemQuantity(
  db: DbClient,
  auth: AuthContext,
  input: { dish_id: string; quantity: number; replace_cart?: boolean },
  config: CommerceConfig,
  source: AuditSource = "rest"
): Promise<CartView> {
  const dishId = input.dish_id.trim();

  if (
    !Number.isInteger(input.quantity) ||
    input.quantity < 0 ||
    input.quantity > MAX_ITEM_QUANTITY
  ) {
    throw new CommerceError(
      `Quantity must be a whole number between 0 and ${MAX_ITEM_QUANTITY}.`,
      400,
      "INVALID_QUANTITY"
    );
  }

  if (input.quantity === 0) {
    return withRefusalAudit(
      db,
      {
        userId: auth.userId,
        eventType: "cart_remove_blocked",
        source,
        details: { dishId },
      },
      () => removeFromCart(db, auth, dishId, config)
    );
  }

  return addToCart(
    db,
    auth,
    {
      dish_id: dishId,
      quantity: input.quantity,
      replace_cart: input.replace_cart ?? false,
    },
    config,
    source,
    "set"
  );
}
