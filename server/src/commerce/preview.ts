import { eq } from "drizzle-orm";
import {
  ALLERGEN_DISCLAIMER,
  MAX_ITEM_QUANTITY,
  type City,
  type SafetyReceipt,
  type TrustCheck,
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
import { generateConfirmationId } from "../auth/crypto.js";
import type { AuthContext } from "../auth/service.js";
import { invalidateOpenConfirmations, type CartItemView } from "./cart.js";
import type { AuditSource } from "./audit.js";
import { CommerceError } from "./errors.js";
import {
  calculateTravelMinutes,
  computeCartSnapshotHash,
  evaluateDishSafety,
  isWithinOpenHoursIst,
  type CommerceConfig,
} from "./rules.js";

export interface PreviewOrderResult {
  confirmation_id: string;
  stage: "primary";
  expires_at: string;
  restaurant: {
    restaurant_id: string;
    name: string;
    city: City;
    cuisine: string;
    rating: number;
    open_hours: string;
    is_open: boolean;
    within_open_hours_ist: boolean;
  };
  items: CartItemView[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  budget_limit: number;
  over_budget: boolean;
  high_value_threshold: number;
  requires_high_value_approval: boolean;
  requires_second_confirmation: boolean;
  eta_minutes: number;
  prep_minutes: number;
  travel_minutes: number;
  distance_km: number;
  eta_estimated: boolean;
  delivery_address: string;
  delivery_city: City;
  warnings: string[];
  message: string;
  safety_receipt: SafetyReceipt;
}

/**
 * Validates the authenticated user's cart, snapshots prices, ETA, delivery address,
 * and dietary/allergen constraints, and stores a single-use expiring primary confirmation id.
 */
export async function previewOrder(
  db: DbClient,
  auth: AuthContext,
  config: CommerceConfig,
  now: Date = new Date(),
  source: AuditSource = "rest"
): Promise<PreviewOrderResult> {
  return db.transaction(async (tx) => {
    const [profile] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, auth.userId))
      .limit(1);

    if (!profile) {
      throw new CommerceError("User profile not found.", 404, "PROFILE_NOT_FOUND");
    }

    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, auth.userId))
      .for("update");

    if (!cart) {
      throw new CommerceError(
        "Your cart is empty. Add at least one dish before previewing an order.",
        400,
        "CART_EMPTY"
      );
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
      throw new CommerceError(
        "Your cart is empty. Add at least one dish before previewing an order.",
        400,
        "CART_EMPTY"
      );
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
      throw new CommerceError("Restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
    }

    if (!restaurant.isOpen) {
      throw new CommerceError(
        `${restaurant.name} is currently closed and cannot accept orders.`,
        422,
        "RESTAURANT_CLOSED"
      );
    }

    if (restaurant.city !== profile.city) {
      throw new CommerceError(
        `${restaurant.name} is in ${restaurant.city} and cannot deliver to your address in ${profile.city}.`,
        422,
        "OUT_OF_DELIVERY_AREA"
      );
    }

    for (const { dish, quantity } of rows) {
      if (quantity < 1 || quantity > MAX_ITEM_QUANTITY) {
        throw new CommerceError(
          `Invalid quantity (${quantity}) for ${dish.name}.`,
          400,
          "INVALID_QUANTITY"
        );
      }
      const safety = evaluateDishSafety(dish, restaurant, profile);
      if (!safety.allowed) {
        throw new CommerceError(safety.reason!, 422, safety.code, {
          dish_id: dish.id,
          conflicting_allergens: safety.conflicting_allergens,
        });
      }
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
    const totalAmount = subtotal; // Tax-inclusive prices, ₹0 delivery fee (D-07).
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

    const overBudget = totalAmount > profile.defaultBudget;
    const requiresHighValueApproval = totalAmount > config.highValueThresholdInr;
    const requiresSecondConfirmation = overBudget || requiresHighValueApproval;

    const warnings: string[] = [];
    if (overBudget) {
      warnings.push(
        `Warning: Order total ₹${totalAmount} exceeds your saved budget of ₹${profile.defaultBudget}. Explicit second confirmation will be required before placing.`
      );
    }
    if (requiresHighValueApproval) {
      warnings.push(
        `Warning: Order total ₹${totalAmount} exceeds ₹${config.highValueThresholdInr}. Calling place_order with this confirmation id will NOT place the order yet — you will receive a second confirmation id to confirm again with the user.`
      );
    }

    const snapshotHash = computeCartSnapshotHash({
      restaurantId: restaurant.id,
      items: items.map((i) => ({
        dish_id: i.dish_id,
        quantity: i.quantity,
        unit_price: i.unit_price,
      })),
      totalAmount,
      deliveryAddress: profile.address,
      deliveryCity: profile.city,
      deliveryLat: profile.lat,
      deliveryLng: profile.lng,
      diet: profile.diet,
      allergens: profile.allergens,
    });

    await invalidateOpenConfirmations(tx, auth.userId);

    const confirmationId = generateConfirmationId();
    const expiresAt = new Date(
      now.getTime() + config.confirmationTtlSeconds * 1000
    );

    await tx.insert(orderConfirmations).values({
      id: confirmationId,
      userId: auth.userId,
      cartId: cart.id,
      restaurantId: restaurant.id,
      cartVersion: cart.version,
      cartSnapshotHash: snapshotHash,
      itemsSnapshot: items.map((i) => ({
        dish_id: i.dish_id,
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        line_total: i.line_total,
      })),
      totalAmount,
      etaMinutes,
      stage: "primary",
      parentConfirmationId: null,
      deliveryAddress: profile.address,
      deliveryCity: profile.city,
      deliveryLat: profile.lat,
      deliveryLng: profile.lng,
      etaEstimated: travel.eta_estimated,
      overBudget,
      budgetLimit: profile.defaultBudget,
      requiresSecondConfirmation,
      requiresHighValueApproval,
      expiresAt,
    });

    await tx.insert(auditEvents).values({
      userId: auth.userId,
      eventType: "order_preview_created",
      severity: "info",
      source,
      details: {
        confirmationIdPrefix: confirmationId.slice(0, 10),
        restaurantId: restaurant.id,
        totalAmount,
        overBudget,
        requiresHighValueApproval,
        requiresSecondConfirmation,
        expiresAt: expiresAt.toISOString(),
      },
    });

    const checks: TrustCheck[] = [
      {
        key: "diet",
        label: "Diet",
        passed: true,
        detail: `All ${items.length} item(s) match ${profile.diet}`,
      },
      {
        key: "allergens",
        label: "Allergens",
        passed: true,
        detail:
          profile.allergens.length === 0
            ? "No allergen restrictions set in profile"
            : `No listed ${profile.allergens.join(", ").replaceAll("_", " ")} in cart items`,
      },
      {
        key: "restaurant",
        label: "Restaurant",
        passed: true,
        detail: `${restaurant.name} is open (${restaurant.openHours})`,
      },
      {
        key: "budget",
        label: "Budget",
        passed: !overBudget,
        detail: overBudget
          ? `₹${totalAmount} exceeds saved budget ₹${profile.defaultBudget} (extra confirmation required)`
          : `₹${totalAmount} is within saved budget ₹${profile.defaultBudget}`,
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
        passed: true,
        detail: `Delivers to ${profile.address}`,
      },
      {
        key: "quantity",
        label: "Quantity",
        passed: true,
        detail: `${itemCount} total item(s)`,
      },
      {
        key: "confirmation",
        label: "Confirmation",
        passed: true,
        detail: requiresSecondConfirmation
          ? `Primary confirmation issued (expires ${expiresAt.toISOString()}); second confirmation required`
          : `Single-use confirmation issued (expires ${expiresAt.toISOString()})`,
      },
    ];

    const message = requiresSecondConfirmation
      ? `Review the order carefully (${warnings.join(" ")}). Ask the user for explicit approval before proceeding with confirmation id ${confirmationId}.`
      : `Order preview ready: ₹${totalAmount} from ${restaurant.name} to ${profile.address}, ETA ~${etaMinutes} min. Ask the user to confirm before placing.`;

    return {
      confirmation_id: confirmationId,
      stage: "primary",
      expires_at: expiresAt.toISOString(),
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
      total_amount: totalAmount,
      budget_limit: profile.defaultBudget,
      over_budget: overBudget,
      high_value_threshold: config.highValueThresholdInr,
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
      message,
      safety_receipt: {
        eligible: true,
        checks,
        allergen_disclaimer: ALLERGEN_DISCLAIMER,
        generated_at: now.toISOString(),
      },
    };
  });
}
