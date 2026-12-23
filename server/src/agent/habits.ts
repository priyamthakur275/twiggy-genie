import { and, desc, eq, isNull } from "drizzle-orm";
import type { PublicProfile } from "@twiggy/shared";
import type { DbClient } from "../db/index.js";
import { orderItems, orders, restaurants } from "../db/schema.js";

export interface UsualDish {
  dishId: string;
  dishName: string;
  restaurantName: string;
  orderCount: number;
}

const ORDERS_TO_READ = 20;
const USUALS_TO_KEEP = 3;

/**
 * What this user orders most, from their recent orders in their current city.
 * It is only a hint for the model. add_to_cart still checks diet, allergens and
 * opening on every dish, so an old favourite cannot get past a new allergy.
 */
export async function findUsualDishes(
  db: DbClient,
  userId: string,
  city: PublicProfile["city"]
): Promise<UsualDish[]> {
  const recentOrders = db
    .select({ id: orders.id, restaurantId: orders.restaurantId, placedAt: orders.placedAt })
    .from(orders)
    .where(and(eq(orders.userId, userId), isNull(orders.cancelledAt)))
    .orderBy(desc(orders.placedAt))
    .limit(ORDERS_TO_READ)
    .as("recent_orders");

  const rows = await db
    .select({
      dishId: orderItems.dishId,
      dishName: orderItems.dishName,
      restaurantName: restaurants.name,
    })
    .from(recentOrders)
    .innerJoin(orderItems, eq(orderItems.orderId, recentOrders.id))
    .innerJoin(restaurants, eq(restaurants.id, recentOrders.restaurantId))
    .where(and(eq(restaurants.city, city), eq(restaurants.isOpen, true)))
    .orderBy(desc(recentOrders.placedAt));

  const usuals = new Map<string, UsualDish>();
  for (const row of rows) {
    const known = usuals.get(row.dishId);
    if (known) known.orderCount++;
    else usuals.set(row.dishId, { ...row, orderCount: 1 });
  }
  // The sort is stable, so equal counts stay newest first.
  return [...usuals.values()].sort((a, b) => b.orderCount - a.orderCount).slice(0, USUALS_TO_KEEP);
}

/** "Wednesday, 8:05 pm, dinner time" in India, wherever the server runs. */
export function describeIndianTime(now: Date): string {
  const clock = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).format(now);
  const hour = (now.getUTCHours() + 5 + (now.getUTCMinutes() + 30 >= 60 ? 1 : 0)) % 24;
  const meal =
    hour < 5 ? "late night" : hour < 11 ? "breakfast" : hour < 16 ? "lunch" : hour < 19 ? "evening snack" : "dinner";
  return `${clock}, ${meal} time`;
}
