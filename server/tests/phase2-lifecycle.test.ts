import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { dishes, orders, restaurants } from "../src/db/schema.js";
import { createApp } from "../src/app.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  ORDER_STAGE_SECONDS: 60,
};
const testDbUrl = testEnv.TEST_DATABASE_URL;

describe("Phase 2 Part 5 — Order Tracking, Cancellation & Persistent Lifecycle Simulator", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;
  let plainVeg: typeof dishes.$inferSelect;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl });

    const rows = await conn.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));
    const v = rows.find(
      (r) =>
        r.restaurant.isOpen &&
        r.restaurant.city === "Bengaluru" &&
        r.dish.vegType === "veg" &&
        r.dish.allergens.length === 0 &&
        r.dish.price <= 250
    );
    if (!v) throw new Error("Required test dish missing");
    plainVeg = v.dish;
  });

  afterAll(async () => {
    await conn.close();
  });

  async function evalToken(body: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 10000, ...body });
    expect(res.status).toBe(200);
    return `Bearer ${res.body.token}`;
  }

  async function placeTestOrder(auth: string) {
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: 1 });
    const prev = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    const placed = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.body.confirmation_id });
    expect(placed.status).toBe(201);
    return placed.body.order_id as string;
  }

  async function ageOrderBySeconds(orderId: string, secondsAgo: number) {
    await conn.db
      .update(orders)
      .set({ placedAt: new Date(Date.now() - secondsAgo * 1000) })
      .where(eq(orders.id, orderId));
  }

  it("progresses deterministically PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED", async () => {
    const auth = await evalToken();
    const orderId = await placeTestOrder(auth);

    const s0 = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", auth);
    expect(s0.status).toBe(200);
    expect(s0.body.status).toBe("PLACED");
    expect(s0.body.cancellable).toBe(true);

    await ageOrderBySeconds(orderId, 65);
    const s1 = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", auth);
    expect(s1.body.status).toBe("ACCEPTED");
    expect(s1.body.cancellable).toBe(true);

    await ageOrderBySeconds(orderId, 125);
    const s2 = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", auth);
    expect(s2.body.status).toBe("PREPARING");
    expect(s2.body.cancellable).toBe(false);

    await ageOrderBySeconds(orderId, 185);
    const s3 = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", auth);
    expect(s3.body.status).toBe("OUT_FOR_DELIVERY");
    expect(s3.body.cancellable).toBe(false);

    await ageOrderBySeconds(orderId, 250);
    const s4 = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", auth);
    expect(s4.body.status).toBe("DELIVERED");
    expect(s4.body.cancellable).toBe(false);
    expect(s4.body.next_stage_at).toBeNull();
  });

  it("allows owner to cancel in PLACED and ACCEPTED, and never advances a CANCELLED order", async () => {
    const auth = await evalToken();
    const idPlaced = await placeTestOrder(auth);
    const cancel1 = await request(app)
      .post(`/api/orders/${idPlaced}/cancel`)
      .set("Authorization", auth)
      .send({ reason: "Changed my mind" });
    expect(cancel1.status).toBe(200);
    expect(cancel1.body.status).toBe("CANCELLED");
    expect(cancel1.body.cancel_reason).toBe("Changed my mind");

    // Age well past delivery time and verify it stays CANCELLED
    await ageOrderBySeconds(idPlaced, 600);
    const afterAge = await request(app)
      .get(`/api/orders/${idPlaced}`)
      .set("Authorization", auth);
    expect(afterAge.body.status).toBe("CANCELLED");

    // Cancel during ACCEPTED
    const idAccepted = await placeTestOrder(auth);
    await ageOrderBySeconds(idAccepted, 70);
    const cancel2 = await request(app)
      .post(`/api/orders/${idAccepted}/cancel`)
      .set("Authorization", auth);
    expect(cancel2.status).toBe(200);
    expect(cancel2.body.status).toBe("CANCELLED");
  });

  it("rejects cancelling once PREPARING, OUT_FOR_DELIVERY, or DELIVERED", async () => {
    const auth = await evalToken();
    for (const [age, expectedStatus] of [
      [125, "PREPARING"],
      [185, "OUT_FOR_DELIVERY"],
      [250, "DELIVERED"],
    ] as const) {
      const orderId = await placeTestOrder(auth);
      await ageOrderBySeconds(orderId, age);
      const cancel = await request(app)
        .post(`/api/orders/${orderId}/cancel`)
        .set("Authorization", auth);
      expect(cancel.status).toBe(409);
      expect(cancel.body.error).toBe("ORDER_NOT_CANCELLABLE");
      const tracked = await request(app)
        .get(`/api/orders/${orderId}`)
        .set("Authorization", auth);
      expect(tracked.body.status).toBe(expectedStatus);
    }
  });

  it("keeps orders private per user (other user cannot track, list, or cancel)", async () => {
    const authA = await evalToken();
    const authB = await evalToken();
    const orderId = await placeTestOrder(authA);

    const trackB = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", authB);
    expect(trackB.status).toBe(404);

    const cancelB = await request(app)
      .post(`/api/orders/${orderId}/cancel`)
      .set("Authorization", authB);
    expect(cancelB.status).toBe(404);

    const listB = await request(app).get("/api/orders").set("Authorization", authB);
    expect(listB.status).toBe(200);
    expect(listB.body.orders).toEqual([]);

    // User A's order is untouched
    const trackA = await request(app)
      .get(`/api/orders/${orderId}`)
      .set("Authorization", authA);
    expect(trackA.status).toBe(200);
    expect(trackA.body.status).toBe("PLACED");

    const listA = await request(app).get("/api/orders").set("Authorization", authA);
    expect(listA.body.orders).toHaveLength(1);
    expect(listA.body.orders[0].order_id).toBe(orderId);
  });
});
