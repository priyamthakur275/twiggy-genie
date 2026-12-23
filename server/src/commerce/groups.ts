import { randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { and, eq, sql } from "drizzle-orm";
import { MAX_ITEM_QUANTITY } from "@twiggy/shared";
import type { AuthContext } from "../auth/service.js";
import type { DbClient } from "../db/index.js";
import {
  auditEvents,
  cartItems,
  carts,
  dishes,
  groupOrderItems,
  groupOrders,
  restaurants,
  userProfiles,
  users,
} from "../db/schema.js";
import {
  buildCartViewTx,
  ensureUserCartTx,
  invalidateOpenConfirmations,
  type CartView,
  type DbOrTx,
} from "./cart.js";
import { CommerceError } from "./errors.js";
import { getRestaurantMenu, type MenuResult } from "./restaurants.js";
import { evaluateDishSafety, type CommerceConfig } from "./rules.js";

const OPEN_FOR_MS = 60 * 60 * 1000;
const MAX_PEOPLE = 10;

/** Tells open pages that a group changed. One server runs the app, so memory is enough. */
export const groupChanges = new EventEmitter().setMaxListeners(0);

export interface GroupView {
  code: string;
  is_host: boolean;
  /** The host has not moved the dishes to their cart yet. */
  can_finish: boolean;
  host_name: string;
  restaurant: { restaurant_id: string; name: string };
  status: "open" | "closed";
  closes_at: string;
  people: Array<{
    name: string;
    is_me: boolean;
    items: Array<{ dish_id: string; name: string; quantity: number; line_total: number }>;
  }>;
  total_amount: number;
}

const firstName = (name: string) => name.split(" ")[0]!;

/** Finds a group by the secret code in its link. `lock` stops two changes at the same moment. */
async function findGroup(tx: DbOrTx, code: string, lock = false) {
  const query = tx.select().from(groupOrders).where(eq(groupOrders.code, code));
  const [group] = lock ? await query.for("update") : await query;
  if (!group) throw new CommerceError("This group order link is not valid.", 404, "GROUP_NOT_FOUND");
  return { ...group, isOpen: group.status === "open" && group.closesAt > new Date() };
}

async function findProfile(tx: DbOrTx, userId: string) {
  const [profile] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, userId));
  if (!profile) throw new CommerceError("User profile not found.", 404, "PROFILE_NOT_FOUND");
  return profile;
}

/** Starts a group order. A host has one open group at a time, so an older one is closed. */
export async function startGroup(db: DbClient, auth: AuthContext, restaurantId: string): Promise<GroupView> {
  const [restaurant] = await db.select().from(restaurants).where(eq(restaurants.id, restaurantId));
  if (!restaurant) throw new CommerceError("Restaurant not found.", 404, "RESTAURANT_NOT_FOUND");
  if (!restaurant.isOpen) {
    throw new CommerceError(`${restaurant.name} is closed right now.`, 422, "RESTAURANT_CLOSED");
  }
  if (restaurant.city !== (await findProfile(db, auth.userId)).city) {
    throw new CommerceError(`${restaurant.name} does not deliver to your city.`, 422, "OUT_OF_DELIVERY_AREA");
  }
  const code = randomBytes(16).toString("base64url");
  const closedIds = await db.transaction(async (tx) => {
    const closed = await tx
      .update(groupOrders)
      .set({ status: "closed" })
      .where(and(eq(groupOrders.hostUserId, auth.userId), eq(groupOrders.status, "open")))
      .returning({ id: groupOrders.id });
    await tx.insert(groupOrders).values({
      code,
      hostUserId: auth.userId,
      restaurantId,
      closesAt: new Date(Date.now() + OPEN_FOR_MS),
    });
    return closed.map((g) => g.id);
  });
  for (const id of closedIds) groupChanges.emit(id);
  return viewGroup(db, auth, code);
}

/** Shows who added what. People see first names only, never diets, allergies or addresses. */
export async function viewGroup(db: DbClient, auth: AuthContext, code: string): Promise<GroupView> {
  const group = await findGroup(db, code);
  const [host] = await db.select({ name: users.name }).from(users).where(eq(users.id, group.hostUserId));
  const [restaurant] = await db
    .select({ name: restaurants.name })
    .from(restaurants)
    .where(eq(restaurants.id, group.restaurantId));
  const rows = await db
    .select({ item: groupOrderItems, dish: dishes, person: users.name })
    .from(groupOrderItems)
    .innerJoin(dishes, eq(groupOrderItems.dishId, dishes.id))
    .innerJoin(users, eq(groupOrderItems.userId, users.id))
    .where(eq(groupOrderItems.groupId, group.id))
    .orderBy(users.name, users.id, dishes.name);

  const people = new Map<string, GroupView["people"][number]>();
  for (const { item, dish, person } of rows) {
    const entry = people.get(item.userId) ?? {
      name: firstName(person),
      is_me: item.userId === auth.userId,
      items: [],
    };
    entry.items.push({
      dish_id: dish.id,
      name: dish.name,
      quantity: item.quantity,
      line_total: dish.price * item.quantity,
    });
    people.set(item.userId, entry);
  }
  return {
    code,
    is_host: group.hostUserId === auth.userId,
    can_finish: group.hostUserId === auth.userId && group.status === "open",
    host_name: firstName(host!.name),
    restaurant: { restaurant_id: group.restaurantId, name: restaurant!.name },
    status: group.isOpen ? "open" : "closed",
    closes_at: group.closesAt.toISOString(),
    people: [...people.values()],
    total_amount: rows.reduce((sum, { item, dish }) => sum + dish.price * item.quantity, 0),
  };
}

/** The menu for one friend: only dishes that fit both this friend and the host. */
export async function getGroupMenu(
  db: DbClient,
  auth: AuthContext,
  code: string,
  config: CommerceConfig
): Promise<Pick<MenuResult, "dishes" | "filtered_out_count">> {
  const group = await findGroup(db, code);
  const host = await findProfile(db, group.hostUserId);
  const me = await findProfile(db, auth.userId);
  // Delivery goes to the host, so times are worked out from the host's address.
  const hostProfile = { ...auth.profile, diet: host.diet, allergens: host.allergens, city: host.city, lat: host.lat, lng: host.lng, location_is_estimated: host.locationIsEstimated };
  const menu = await getRestaurantMenu(db, { ...auth, profile: hostProfile }, group.restaurantId, {}, config);
  const fits = menu.dishes.filter(
    (d) =>
      evaluateDishSafety(
        { name: d.name, vegType: d.veg_type, jainFriendly: d.jain_friendly, allergens: d.allergens },
        { name: menu.restaurant.name, isOpen: true },
        me
      ).allowed
  );
  return {
    dishes: fits,
    filtered_out_count: menu.filtered_out_count + menu.dishes.length - fits.length,
  };
}

/** Sets how many of one dish the signed-in person wants. They can only change their own dishes. */
export async function setGroupItem(
  db: DbClient,
  auth: AuthContext,
  code: string,
  dishId: string,
  quantity: number
): Promise<GroupView> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > MAX_ITEM_QUANTITY) {
    throw new CommerceError(`Quantity must be a whole number from 0 to ${MAX_ITEM_QUANTITY}.`, 400, "INVALID_QUANTITY");
  }
  const groupId = await db.transaction(async (tx) => {
    const group = await findGroup(tx, code, true);
    if (!group.isOpen) throw new CommerceError("This group order is closed.", 409, "GROUP_CLOSED");

    const mine = and(
      eq(groupOrderItems.groupId, group.id),
      eq(groupOrderItems.userId, auth.userId),
      eq(groupOrderItems.dishId, dishId)
    );
    if (quantity === 0) {
      await tx.delete(groupOrderItems).where(mine);
      return group.id;
    }

    const [row] = await tx
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(and(eq(dishes.id, dishId), eq(dishes.restaurantId, group.restaurantId)));
    if (!row) {
      throw new CommerceError("This dish is not on this restaurant's menu.", 404, "DISH_NOT_FOUND");
    }
    const own = evaluateDishSafety(row.dish, row.restaurant, await findProfile(tx, auth.userId));
    if (!own.allowed) throw new CommerceError(own.reason!, 422, own.code);
    // The order is placed on the host's account, so the host's rules apply to every dish.
    // The friend is not told which rule, because that is the host's private information.
    if (!evaluateDishSafety(row.dish, row.restaurant, await findProfile(tx, group.hostUserId)).allowed) {
      throw new CommerceError(`${row.dish.name} does not fit the host's food rules.`, 422, "HOST_RULES");
    }

    const people = await tx
      .selectDistinct({ userId: groupOrderItems.userId })
      .from(groupOrderItems)
      .where(eq(groupOrderItems.groupId, group.id));
    if (people.length >= MAX_PEOPLE && !people.some((p) => p.userId === auth.userId)) {
      throw new CommerceError(`A group order can have ${MAX_PEOPLE} people.`, 409, "GROUP_FULL");
    }
    await tx
      .insert(groupOrderItems)
      .values({ groupId: group.id, userId: auth.userId, dishId, quantity })
      .onConflictDoUpdate({
        target: [groupOrderItems.groupId, groupOrderItems.userId, groupOrderItems.dishId],
        set: { quantity },
      });
    return group.id;
  });
  groupChanges.emit(groupId);
  return viewGroup(db, auth, code);
}

/**
 * Closes the group and puts everyone's dishes into the host's cart. It does not order anything:
 * the host still goes through preview_order and place_order, like every other cart.
 */
export async function closeGroup(
  db: DbClient,
  auth: AuthContext,
  code: string,
  config: CommerceConfig
): Promise<{ cart: CartView; left_out: string[] }> {
  const { groupId, ...result } = await db.transaction(async (tx) => {
    const group = await findGroup(tx, code, true);
    if (group.hostUserId !== auth.userId) {
      throw new CommerceError("Only the host can close this group order.", 403, "NOT_GROUP_HOST");
    }
    // The host may finish after the hour is up, but only once.
    if (group.status === "closed") throw new CommerceError("This group order is closed.", 409, "GROUP_CLOSED");

    const rows = await tx
      .select({ dish: dishes, restaurant: restaurants, quantity: sql<number>`sum(${groupOrderItems.quantity})::int` })
      .from(groupOrderItems)
      .innerJoin(dishes, eq(groupOrderItems.dishId, dishes.id))
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(eq(groupOrderItems.groupId, group.id))
      .groupBy(dishes.id, restaurants.id);

    // Checked again, because the host may have changed their profile since a dish was added.
    const profile = await findProfile(tx, auth.userId);
    const fits = rows.filter((r) => evaluateDishSafety(r.dish, r.restaurant, profile).allowed);
    if (fits.length === 0) throw new CommerceError("Nobody has added a dish you can order yet.", 409, "GROUP_EMPTY");
    const tooMany = fits.find((r) => r.quantity > MAX_ITEM_QUANTITY);
    if (tooMany) {
      throw new CommerceError(`One order can have ${MAX_ITEM_QUANTITY} of a dish. The group added ${tooMany.quantity} ${tooMany.dish.name}.`, 409, "INVALID_QUANTITY");
    }

    const cart = await ensureUserCartTx(tx, auth.userId);
    await tx.delete(cartItems).where(eq(cartItems.cartId, cart.id));
    await tx.insert(cartItems).values(fits.map((r) => ({ cartId: cart.id, dishId: r.dish.id, quantity: r.quantity })));
    await tx
      .update(carts)
      .set({ restaurantId: group.restaurantId, version: sql`${carts.version} + 1`, updatedAt: new Date() })
      .where(eq(carts.id, cart.id));
    await invalidateOpenConfirmations(tx, auth.userId);
    await tx.update(groupOrders).set({ status: "closed" }).where(eq(groupOrders.id, group.id));
    await tx.insert(auditEvents).values({
      userId: auth.userId,
      eventType: "group_order_closed",
      severity: "info",
      source: "rest",
      details: { groupId: group.id, dishes: fits.length },
    });
    return {
      groupId: group.id,
      cart: await buildCartViewTx(tx, auth.userId, config),
      left_out: rows.filter((r) => !fits.includes(r)).map((r) => r.dish.name),
    };
  });
  groupChanges.emit(groupId);
  return result;
}

/** The id that change messages use. */
export async function findGroupId(db: DbClient, code: string): Promise<string> {
  return (await findGroup(db, code)).id;
}
