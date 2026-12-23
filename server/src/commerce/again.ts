import { and, eq } from "drizzle-orm";
import type { AuthContext } from "../auth/service.js";
import type { DbClient } from "../db/index.js";
import { dishes, favourites, orderItems, orders, restaurants, userProfiles } from "../db/schema.js";
import { buildCartViewTx, replaceCartTx, type CartView } from "./cart.js";
import { CommerceError } from "./errors.js";
import { evaluateDishSafety, type CommerceConfig } from "./rules.js";

/**
 * Fills the cart with the dishes of a past order, at today's prices. It never places the order.
 * Diet and allergies are checked again, because the profile may have changed since.
 */
export async function reorder(
  db: DbClient,
  auth: AuthContext,
  orderId: string,
  config: CommerceConfig
): Promise<{ cart: CartView; left_out: string[] }> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .select({ dish: dishes, restaurant: restaurants, quantity: orderItems.quantity })
      .from(orders)
      .innerJoin(orderItems, eq(orderItems.orderId, orders.id))
      .innerJoin(dishes, eq(orderItems.dishId, dishes.id))
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(and(eq(orders.id, orderId), eq(orders.userId, auth.userId)));
    const restaurant = rows[0]?.restaurant;
    if (!restaurant) throw new CommerceError("This order was not found.", 404, "ORDER_NOT_FOUND");
    if (!restaurant.isOpen) {
      throw new CommerceError(`${restaurant.name} is closed right now and cannot take orders.`, 409, "RESTAURANT_CLOSED");
    }

    const [profile] = await tx.select().from(userProfiles).where(eq(userProfiles.userId, auth.userId));
    if (!profile) throw new CommerceError("User profile not found.", 404, "PROFILE_NOT_FOUND");
    const fits = rows.filter((r) => evaluateDishSafety(r.dish, r.restaurant, profile).allowed);
    if (fits.length === 0) {
      throw new CommerceError("None of these dishes fit your profile now, so nothing was added.", 422, "NOTHING_TO_REORDER");
    }

    await replaceCartTx(tx, auth.userId, restaurant.id, fits.map((r) => ({ dishId: r.dish.id, quantity: r.quantity })));
    return {
      cart: await buildCartViewTx(tx, auth.userId, config),
      left_out: rows.filter((r) => !fits.includes(r)).map((r) => r.dish.name),
    };
  });
}

export async function listFavourites(db: DbClient, auth: AuthContext): Promise<string[]> {
  const rows = await db
    .select({ id: favourites.restaurantId })
    .from(favourites)
    .where(eq(favourites.userId, auth.userId))
    .orderBy(favourites.createdAt);
  return rows.map((r) => r.id);
}

export async function setFavourite(db: DbClient, auth: AuthContext, restaurantId: string, saved: boolean): Promise<string[]> {
  if (saved) {
    const [found] = await db.select({ id: restaurants.id }).from(restaurants).where(eq(restaurants.id, restaurantId));
    if (!found) throw new CommerceError("This restaurant was not found.", 404, "RESTAURANT_NOT_FOUND");
    await db.insert(favourites).values({ userId: auth.userId, restaurantId }).onConflictDoNothing();
  } else {
    await db.delete(favourites).where(and(eq(favourites.userId, auth.userId), eq(favourites.restaurantId, restaurantId)));
  }
  return listFavourites(db, auth);
}
