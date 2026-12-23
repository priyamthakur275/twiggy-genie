import { setTimeout as sleep } from "node:timers/promises";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import type { DbClient } from "../db/index.js";
import { carts, orderConfirmations, orders } from "../db/schema.js";

export interface PlacedOrder {
  order_id: string;
  total_amount: number;
  eta_minutes: number;
  delivery_address: string;
}

export interface FoundOrder extends PlacedOrder {
  status: string;
  placed_at: Date;
}

export const confirmationIdOf = (args: unknown) =>
  String((args as { confirmation_id?: unknown } | null)?.confirmation_id ?? "").trim();

/** This user's newest order that fits, as it is now in the database. It may be cancelled. */
export async function findOrder(
  db: Pick<DbClient, "select">,
  userId: string,
  by: { orderId: string } | { since: Date } | { confirmationId: string }
): Promise<FoundOrder | null> {
  const [order] = await db
    .select({
      order_id: orders.id,
      total_amount: orders.totalAmount,
      eta_minutes: orders.etaMinutes,
      delivery_address: orders.deliveryAddress,
      status: orders.status,
      placed_at: orders.placedAt,
    })
    .from(orders)
    .where(
      and(
        eq(orders.userId, userId),
        "orderId" in by
          ? eq(orders.id, by.orderId)
          : "since" in by
            ? gt(orders.placedAt, by.since)
            : eq(orders.confirmationId, by.confirmationId)
      )
    )
    .orderBy(desc(orders.placedAt))
    .limit(1);
  return order ?? null;
}

const LOOKS = 3;
const PAUSE_MS = 1000;
/** A place_order that began just before its summary ran out can still finish, so "expired" waits this long. */
const EXPIRY_MARGIN_MS = 2 * 60 * 1000;

/**
 * What place_order did with a confirmation ID, when its answer was lost. It only reads.
 * - an order: it exists.
 * - "none": proved. The summary can never be used any more, and it has no order.
 * - "unknown": the summary can still be used, so a late request could still order, or the database gave no answer.
 */
export async function checkOrder(db: DbClient, userId: string, confirmationId: string): Promise<FoundOrder | "none" | "unknown"> {
  try {
    for (let look = 1; ; look++) {
      const found = await db.transaction(async (tx) => {
        // place_order holds the cart while it works, so this waits until it has finished, but not for ever.
        await tx.execute(sql`set local lock_timeout = '5s'`);
        await tx.select({ id: carts.id }).from(carts).where(eq(carts.userId, userId)).for("update");
        const order = await findOrder(tx, userId, { confirmationId });
        if (order) return order;
        const [summary] = await tx
          .select()
          .from(orderConfirmations)
          .where(and(eq(orderConfirmations.id, confirmationId), eq(orderConfirmations.userId, userId)));
        const usable =
          summary && !summary.consumedAt && !summary.invalidatedAt && summary.expiresAt.getTime() + EXPIRY_MARGIN_MS > Date.now();
        return usable ? "unknown" : "none";
      });
      if (found !== "unknown" || look === LOOKS) return found;
      await sleep(PAUSE_MS);
    }
  } catch (err) {
    console.error(`[Genie] The order could not be checked. ${err instanceof Error ? err.message : err}`);
    return "unknown";
  }
}
