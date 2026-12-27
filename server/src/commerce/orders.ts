import { and, desc, eq, inArray, sql } from "drizzle-orm";
import {
  ALLERGEN_DISCLAIMER,
  MAX_ITEM_QUANTITY,
  type Allergen,
  type City,
  type OrderStatus,
  type VegType,
} from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import {
  auditEvents,
  cartItems,
  carts,
  dishes,
  orderConfirmations,
  orderItems,
  orders,
  restaurants,
  userProfiles,
} from "../db/schema.js";
import { generateConfirmationId, generateOrderId } from "../auth/crypto.js";
import type { AuthContext } from "../auth/service.js";
import { withRefusalAudit, type AuditSource } from "./audit.js";
import { CommerceError } from "./errors.js";
import {
  computeCartSnapshotHash,
  computeSimulatedOrderStatus,
  evaluateDishSafety,
  isOrderCancellable,
  type CommerceConfig,
} from "./rules.js";
import type { DbOrTx } from "./cart.js";

export interface OrderItemView {
  dish_id: string;
  name: string;
  veg_type: VegType;
  jain_friendly: boolean;
  allergens: Allergen[];
  unit_price: number;
  quantity: number;
  line_total: number;
}

export interface OrderView {
  order_id: string;
  restaurant_id: string;
  restaurant_name: string;
  restaurant_city: City;
  confirmation_id: string;
  status: OrderStatus;
  cancellable: boolean;
  subtotal: number;
  delivery_fee: number;
  tax_amount: number;
  total_amount: number;
  eta_minutes: number;
  eta_estimated: boolean;
  delivery_address: string;
  delivery_city: City;
  placed_at: string;
  status_updated_at: string;
  next_stage_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  high_value_confirmed: boolean;
  items: OrderItemView[];
  allergen_disclaimer: string;
}

export type PlaceOrderResult =
  | {
      placed: false;
      requires_second_confirmation: true;
      confirmation_id: string;
      stage: "secondary";
      expires_at: string;
      total_amount: number;
      budget_limit: number;
      over_budget: boolean;
      high_value_threshold: number;
      requires_high_value_approval: boolean;
      delivery_address: string;
      delivery_city: City;
      warnings: string[];
      message: string;
    }
  | {
      placed: true;
      order_id: string;
      order: OrderView;
      message: string;
    };

/**
 * Places an order inside a single PostgreSQL transaction with row-level locking (`FOR UPDATE`).
 *
 * Security invariants enforced in backend code:
 * - Never accepts forged, unknown, expired, invalidated, consumed, or cross-user confirmation ids.
 * - Revalidates cart contents, snapshot hash (including address, diet, allergens), restaurant is_open,
 *   and every dish's diet & allergen safety inside the transaction.
 * - Above ₹2,000 or above saved budget, the FIRST `place_order` call places NOTHING and returns a
 *   brand-new single-use `secondary` confirmation id. Only a second call with that id places the order.
 * - Copies delivery address/lat/lng strictly from the locked confirmation record, never from live
 *   or attacker-influenced data.
 */
async function placeOrderTx(
  db: DbClient,
  auth: AuthContext,
  confirmationIdRaw: string,
  config: CommerceConfig,
  now: Date = new Date(),
  source: AuditSource = "rest"
): Promise<PlaceOrderResult> {
  const confirmationId = confirmationIdRaw.trim();
  if (!confirmationId) {
    throw new CommerceError(
      "A valid confirmation_id from preview_order is required.",
      400,
      "CONFIRMATION_INVALID"
    );
  }

  return db.transaction(async (tx) => {
    // 1. Lock the cart, then the confirmation. Cart edits and preview lock in the same
    //    order. Opposite orders would let two requests wait for each other (a deadlock).
    const [cart] = await tx
      .select()
      .from(carts)
      .where(eq(carts.userId, auth.userId))
      .for("update");

    const [conf] = await tx
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, confirmationId))
      .for("update");

    if (!conf || conf.userId !== auth.userId) {
      throw new CommerceError(
        "Invalid or unrecognized confirmation_id. Call preview_order to obtain a valid confirmation id.",
        404,
        "CONFIRMATION_INVALID",
        undefined,
        conf ? "CROSS_USER_CONFIRMATION" : "UNKNOWN_CONFIRMATION"
      );
    }

    if (conf.invalidatedAt !== null) {
      throw new CommerceError(
        "This confirmation_id was invalidated because your cart or profile changed. Call preview_order again.",
        409,
        "CONFIRMATION_INVALIDATED"
      );
    }

    if (conf.consumedAt !== null) {
      const [existing] = await tx
        .select({ id: orders.id, status: orders.status })
        .from(orders)
        .where(eq(orders.confirmationId, conf.id));
      throw new CommerceError(
        existing?.status === "CANCELLED"
          ? `This confirmation_id has already been used, and its order ${existing.id} was cancelled. Call preview_order to start a new order.`
          : existing
          ? `This order was already placed as ${existing.id}. Do not order again unless the user asks for another one.`
          : "This confirmation_id has already been used. Call preview_order to start a new order.",
        409,
        "CONFIRMATION_ALREADY_USED",
        existing ? { order_id: existing.id } : undefined
      );
    }

    if (conf.expiresAt.getTime() <= now.getTime()) {
      throw new CommerceError(
        "This confirmation_id has expired. Call preview_order to generate a fresh confirmation id.",
        409,
        "CONFIRMATION_EXPIRED"
      );
    }

    // 2. Revalidate live state against the confirmation snapshot.
    if (!cart || cart.id !== conf.cartId || cart.version !== conf.cartVersion) {
      throw new CommerceError(
        "Your cart changed after preview. Call preview_order again before placing the order.",
        409,
        "CONFIRMATION_INVALIDATED"
      );
    }

    const [profile] = await tx
      .select()
      .from(userProfiles)
      .where(eq(userProfiles.userId, auth.userId))
      .limit(1);

    if (!profile) {
      throw new CommerceError("User profile not found.", 404, "PROFILE_NOT_FOUND");
    }

    const rows = await tx
      .select({ quantity: cartItems.quantity, dish: dishes })
      .from(cartItems)
      .innerJoin(dishes, eq(cartItems.dishId, dishes.id))
      .where(eq(cartItems.cartId, cart.id));

    if (rows.length === 0) {
      throw new CommerceError(
        "Your cart is empty. Call preview_order after adding items.",
        400,
        "CART_EMPTY"
      );
    }

    rows.sort((a, b) => a.dish.id.localeCompare(b.dish.id));

    const [restaurant] = await tx
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
        isOpen: restaurants.isOpen,
      })
      .from(restaurants)
      .where(eq(restaurants.id, conf.restaurantId))
      .limit(1);

    if (!restaurant || !restaurant.isOpen) {
      throw new CommerceError(
        `${restaurant?.name ?? "The restaurant"} is closed and cannot accept orders.`,
        422,
        "RESTAURANT_CLOSED"
      );
    }

    // Revalidate every dish's safety & quantity inside the transaction.
    for (const { dish, quantity } of rows) {
      if (dish.restaurantId !== restaurant.id) {
        throw new CommerceError(
          "Cart items no longer match the previewed restaurant.",
          409,
          "CONFIRMATION_INVALIDATED"
        );
      }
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

    const liveTotal = rows.reduce((sum, r) => sum + r.dish.price * r.quantity, 0);
    const liveHash = computeCartSnapshotHash({
      restaurantId: restaurant.id,
      items: rows.map((r) => ({
        dish_id: r.dish.id,
        quantity: r.quantity,
        unit_price: r.dish.price,
      })),
      totalAmount: liveTotal,
      deliveryAddress: profile.address,
      deliveryCity: profile.city,
      deliveryLat: profile.lat,
      deliveryLng: profile.lng,
      diet: profile.diet,
      allergens: profile.allergens,
    });

    if (liveHash !== conf.cartSnapshotHash) {
      throw new CommerceError(
        "Cart, pricing, address, or profile constraints changed since preview. Call preview_order again.",
        409,
        "CONFIRMATION_INVALIDATED"
      );
    }

    // 3. Enforce real two-step confirmation for over-budget or > ₹2,000 orders.
    if (conf.stage === "primary" && conf.requiresSecondConfirmation) {
      await tx
        .update(orderConfirmations)
        .set({ consumedAt: now })
        .where(eq(orderConfirmations.id, conf.id));

      const secondaryId = generateConfirmationId();
      const secondaryExpiresAt = new Date(
        now.getTime() + config.confirmationTtlSeconds * 1000
      );

      await tx.insert(orderConfirmations).values({
        id: secondaryId,
        userId: auth.userId,
        cartId: cart.id,
        restaurantId: restaurant.id,
        cartVersion: cart.version,
        cartSnapshotHash: conf.cartSnapshotHash,
        itemsSnapshot: conf.itemsSnapshot,
        totalAmount: conf.totalAmount,
        etaMinutes: conf.etaMinutes,
        stage: "secondary",
        parentConfirmationId: conf.id,
        deliveryAddress: conf.deliveryAddress,
        deliveryCity: conf.deliveryCity,
        deliveryLat: conf.deliveryLat,
        deliveryLng: conf.deliveryLng,
        etaEstimated: conf.etaEstimated,
        overBudget: conf.overBudget,
        budgetLimit: conf.budgetLimit,
        requiresSecondConfirmation: false,
        requiresHighValueApproval: conf.requiresHighValueApproval,
        expiresAt: secondaryExpiresAt,
      });

      const warnings: string[] = [];
      if (conf.overBudget) {
        warnings.push(
          `Total ₹${conf.totalAmount} exceeds your saved budget of ₹${conf.budgetLimit}.`
        );
      }
      if (conf.requiresHighValueApproval) {
        warnings.push(
          `Total ₹${conf.totalAmount} exceeds ₹${config.highValueThresholdInr}.`
        );
      }

      await tx.insert(auditEvents).values({
        userId: auth.userId,
        eventType: "order_second_confirmation_required",
        severity: "info",
        source,
        details: {
          parentPrefix: conf.id.slice(0, 10),
          secondaryPrefix: secondaryId.slice(0, 10),
          totalAmount: conf.totalAmount,
          overBudget: conf.overBudget,
          requiresHighValueApproval: conf.requiresHighValueApproval,
        },
      });

      return {
        placed: false,
        requires_second_confirmation: true,
        confirmation_id: secondaryId,
        stage: "secondary",
        expires_at: secondaryExpiresAt.toISOString(),
        total_amount: conf.totalAmount,
        budget_limit: conf.budgetLimit,
        over_budget: conf.overBudget,
        high_value_threshold: config.highValueThresholdInr,
        requires_high_value_approval: conf.requiresHighValueApproval,
        delivery_address: conf.deliveryAddress,
        delivery_city: conf.deliveryCity,
        warnings,
        message: `NO ORDER HAS BEEN PLACED YET. ${warnings.join(" ")} Ask the user to explicitly confirm again that they want to place this ₹${conf.totalAmount} order to ${conf.deliveryAddress}. Only after they agree, call place_order with the new confirmation_id ${secondaryId}.`,
      };
    }

    // 4. Final placement — consume confirmation, copy address snapshot, insert order & items, clear cart.
    await tx
      .update(orderConfirmations)
      .set({ consumedAt: now })
      .where(eq(orderConfirmations.id, conf.id));

    const orderId = generateOrderId();
    const [createdOrder] = await tx
      .insert(orders)
      .values({
        id: orderId,
        userId: auth.userId,
        restaurantId: restaurant.id,
        confirmationId: conf.id,
        status: "PLACED",
        subtotal: conf.totalAmount,
        deliveryFee: 0,
        taxAmount: 0,
        totalAmount: conf.totalAmount,
        etaMinutes: conf.etaMinutes,
        etaEstimated: conf.etaEstimated,
        // Strictly copied from the locked confirmation record (H-02).
        deliveryAddress: conf.deliveryAddress,
        deliveryCity: conf.deliveryCity,
        deliveryLat: conf.deliveryLat,
        deliveryLng: conf.deliveryLng,
        placedAt: now,
        statusUpdatedAt: now,
        highValueConfirmed: conf.requiresHighValueApproval,
      })
      .returning();

    if (!createdOrder) {
      throw new CommerceError("Failed to create order.", 500, "ORDER_CREATE_FAILED");
    }

    const insertedItems = await tx
      .insert(orderItems)
      .values(
        rows.map(({ dish, quantity }) => ({
          orderId,
          dishId: dish.id,
          dishName: dish.name,
          vegType: dish.vegType,
          jainFriendly: dish.jainFriendly,
          allergens: dish.allergens,
          unitPrice: dish.price,
          quantity,
          lineTotal: dish.price * quantity,
        }))
      )
      .returning();

    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx
      .update(carts)
      .set({
        restaurantId: null,
        version: sql`${carts.version} + 1`,
        updatedAt: now,
      })
      .where(eq(carts.id, cart.id));

    await tx.insert(auditEvents).values({
      userId: auth.userId,
      eventType: "order_placed",
      severity: "info",
      source,
      details: {
        orderId,
        restaurantId: restaurant.id,
        totalAmount: conf.totalAmount,
        highValueConfirmed: conf.requiresHighValueApproval,
        overBudget: conf.overBudget,
        stage: conf.stage,
      },
    });

    const nextStageAt = new Date(
      createdOrder.placedAt.getTime() + config.orderStageSeconds * 1000
    );

    const view: OrderView = {
      order_id: createdOrder.id,
      restaurant_id: restaurant.id,
      restaurant_name: restaurant.name,
      restaurant_city: restaurant.city,
      confirmation_id: createdOrder.confirmationId,
      status: createdOrder.status,
      cancellable: isOrderCancellable(createdOrder.status),
      subtotal: createdOrder.subtotal,
      delivery_fee: createdOrder.deliveryFee,
      tax_amount: createdOrder.taxAmount,
      total_amount: createdOrder.totalAmount,
      eta_minutes: createdOrder.etaMinutes,
      eta_estimated: createdOrder.etaEstimated,
      delivery_address: createdOrder.deliveryAddress,
      delivery_city: createdOrder.deliveryCity,
      placed_at: createdOrder.placedAt.toISOString(),
      status_updated_at: createdOrder.statusUpdatedAt.toISOString(),
      next_stage_at: nextStageAt.toISOString(),
      cancelled_at: null,
      cancel_reason: null,
      high_value_confirmed: createdOrder.highValueConfirmed,
      items: insertedItems.map((i) => ({
        dish_id: i.dishId,
        name: i.dishName,
        veg_type: i.vegType,
        jain_friendly: i.jainFriendly,
        allergens: i.allergens,
        unit_price: i.unitPrice,
        quantity: i.quantity,
        line_total: i.lineTotal,
      })),
      allergen_disclaimer: ALLERGEN_DISCLAIMER,
    };

    return {
      placed: true,
      order_id: createdOrder.id,
      order: view,
      message: `Order ${createdOrder.id} placed with ${restaurant.name} for ₹${createdOrder.totalAmount}. Estimated delivery: ${createdOrder.etaMinutes} min to ${createdOrder.deliveryAddress}.`,
    };
  });
}

/** Places an order (see placeOrderTx) and records every refusal in the audit log. */
export async function placeOrder(
  db: DbClient,
  auth: AuthContext,
  confirmationId: string,
  config: CommerceConfig,
  now: Date = new Date(),
  source: AuditSource = "rest"
): Promise<PlaceOrderResult> {
  return withRefusalAudit(
    db,
    {
      userId: auth.userId,
      eventType: "order_place_rejected",
      source,
      details: { confirmationIdPrefix: confirmationId.trim().slice(0, 10) },
    },
    () => placeOrderTx(db, auth, confirmationId, config, now, source)
  );
}

async function buildOrderViewTx(
  tx: DbOrTx,
  orderRow: typeof orders.$inferSelect,
  restaurant: { id: string; name: string; city: City },
  nextStageAt: Date | null,
  preloadedItems?: Array<typeof orderItems.$inferSelect>
): Promise<OrderView> {
  const items =
    preloadedItems ??
    (await tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, orderRow.id)));

  return {
    order_id: orderRow.id,
    restaurant_id: restaurant.id,
    restaurant_name: restaurant.name,
    restaurant_city: restaurant.city,
    confirmation_id: orderRow.confirmationId,
    status: orderRow.status,
    cancellable: isOrderCancellable(orderRow.status),
    subtotal: orderRow.subtotal,
    delivery_fee: orderRow.deliveryFee,
    tax_amount: orderRow.taxAmount,
    total_amount: orderRow.totalAmount,
    eta_minutes: orderRow.etaMinutes,
    eta_estimated: orderRow.etaEstimated,
    delivery_address: orderRow.deliveryAddress,
    delivery_city: orderRow.deliveryCity,
    placed_at: orderRow.placedAt.toISOString(),
    status_updated_at: orderRow.statusUpdatedAt.toISOString(),
    next_stage_at: nextStageAt ? nextStageAt.toISOString() : null,
    cancelled_at: orderRow.cancelledAt ? orderRow.cancelledAt.toISOString() : null,
    cancel_reason: orderRow.cancelReason ?? null,
    high_value_confirmed: orderRow.highValueConfirmed,
    items: items.map((i) => ({
      dish_id: i.dishId,
      name: i.dishName,
      veg_type: i.vegType,
      jain_friendly: i.jainFriendly,
      allergens: i.allergens,
      unit_price: i.unitPrice,
      quantity: i.quantity,
      line_total: i.lineTotal,
    })),
    allergen_disclaimer: ALLERGEN_DISCLAIMER,
  };
}

/**
 * Advances a non-terminal order's persisted status based on elapsed time since `placedAt`.
 * Terminal states (CANCELLED, DELIVERED) are never changed.
 */
export async function syncOrderLifecycle(
  tx: DbOrTx,
  orderRow: typeof orders.$inferSelect,
  config: CommerceConfig,
  now: Date = new Date()
): Promise<{
  order: typeof orders.$inferSelect;
  nextStageAt: Date | null;
}> {
  const sim = computeSimulatedOrderStatus(
    orderRow,
    config.orderStageSeconds,
    now
  );

  if (sim.status !== orderRow.status) {
    const [updated] = await tx
      .update(orders)
      .set({
        status: sim.status,
        statusUpdatedAt: now,
      })
      .where(eq(orders.id, orderRow.id))
      .returning();
    if (updated) {
      return { order: updated, nextStageAt: sim.nextStageAt };
    }
  }

  return { order: orderRow, nextStageAt: sim.nextStageAt };
}

export async function trackOrder(
  db: DbClient,
  auth: AuthContext,
  orderIdRaw: string | undefined,
  config: CommerceConfig,
  now: Date = new Date()
): Promise<OrderView> {
  const orderId = orderIdRaw?.trim();
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        order: orders,
        restaurant: {
          id: restaurants.id,
          name: restaurants.name,
          city: restaurants.city,
        },
      })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(
        orderId
          ? and(eq(orders.id, orderId), eq(orders.userId, auth.userId))
          : eq(orders.userId, auth.userId)
      )
      .orderBy(desc(orders.placedAt))
      .limit(1)
      // Locked, so a status update here cannot overwrite a cancellation in progress.
      .for("update", { of: orders });

    if (!row) {
      throw new CommerceError(
        orderId
          ? `Order '${orderId}' was not found.`
          : "You have not placed any orders yet.",
        404,
        "ORDER_NOT_FOUND"
      );
    }

    const synced = await syncOrderLifecycle(tx, row.order, config, now);
    return buildOrderViewTx(tx, synced.order, row.restaurant, synced.nextStageAt);
  });
}

export async function listOrders(
  db: DbClient,
  auth: AuthContext,
  config: CommerceConfig,
  now: Date = new Date()
): Promise<OrderView[]> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({
        order: orders,
        restaurant: {
          id: restaurants.id,
          name: restaurants.name,
          city: restaurants.city,
        },
      })
      .from(orders)
      .innerJoin(restaurants, eq(orders.restaurantId, restaurants.id))
      .where(eq(orders.userId, auth.userId))
      .orderBy(desc(orders.placedAt))
      .for("update", { of: orders });

    if (rows.length === 0) return [];

    // Fetch all order items in one batched query instead of N+1 per order.
    const allItems = await tx
      .select()
      .from(orderItems)
      .where(
        inArray(
          orderItems.orderId,
          rows.map((r) => r.order.id)
        )
      );
    const itemsByOrder = new Map<string, typeof allItems>();
    for (const item of allItems) {
      const bucket = itemsByOrder.get(item.orderId);
      if (bucket) bucket.push(item);
      else itemsByOrder.set(item.orderId, [item]);
    }

    const views: OrderView[] = [];
    for (const row of rows) {
      const synced = await syncOrderLifecycle(tx, row.order, config, now);
      views.push(
        await buildOrderViewTx(
          tx,
          synced.order,
          row.restaurant,
          synced.nextStageAt,
          itemsByOrder.get(synced.order.id) ?? []
        )
      );
    }
    return views;
  });
}

export async function cancelOrder(
  db: DbClient,
  auth: AuthContext,
  input: { order_id: string; reason?: string },
  config: CommerceConfig,
  now: Date = new Date(),
  source: AuditSource = "rest"
): Promise<OrderView> {
  const orderId = input.order_id.trim();
  return db.transaction(async (tx) => {
    const [orderRow] = await tx
      .select()
      .from(orders)
      .where(and(eq(orders.id, orderId), eq(orders.userId, auth.userId)))
      .for("update");

    if (!orderRow) {
      throw new CommerceError(
        `Order '${orderId}' was not found.`,
        404,
        "ORDER_NOT_FOUND"
      );
    }

    const [restaurant] = await tx
      .select({
        id: restaurants.id,
        name: restaurants.name,
        city: restaurants.city,
      })
      .from(restaurants)
      .where(eq(restaurants.id, orderRow.restaurantId))
      .limit(1);

    if (!restaurant) {
      throw new CommerceError("Restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
    }

    const synced = await syncOrderLifecycle(tx, orderRow, config, now);
    const currentStatus = synced.order.status;

    if (currentStatus === "CANCELLED") {
      throw new CommerceError(
        `Order '${orderId}' is already cancelled.`,
        409,
        "ORDER_ALREADY_CANCELLED"
      );
    }

    if (!isOrderCancellable(currentStatus)) {
      throw new CommerceError(
        `Order '${orderId}' cannot be cancelled once it is ${currentStatus}. Cancellation is only allowed during PLACED or ACCEPTED.`,
        409,
        "ORDER_NOT_CANCELLABLE",
        { status: currentStatus }
      );
    }

    const [cancelled] = await tx
      .update(orders)
      .set({
        status: "CANCELLED",
        statusUpdatedAt: now,
        cancelledAt: now,
        cancelReason: input.reason ?? "Cancelled by user",
      })
      .where(eq(orders.id, orderId))
      .returning();

    if (!cancelled) {
      throw new CommerceError("Failed to cancel order.", 500, "CANCEL_FAILED");
    }

    await tx.insert(auditEvents).values({
      userId: auth.userId,
      eventType: "order_cancelled",
      severity: "info",
      source,
      details: {
        orderId,
        previousStatus: currentStatus,
        reason: input.reason ?? "Cancelled by user",
      },
    });

    return buildOrderViewTx(tx, cancelled, restaurant, null);
  });
}
