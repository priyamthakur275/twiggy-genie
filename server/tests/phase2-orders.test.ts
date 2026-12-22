import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq, sql } from "drizzle-orm";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import {
  dishes,
  orderConfirmations,
  orders,
  restaurants,
} from "../src/db/schema.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const };
const testDbUrl = testEnv.TEST_DATABASE_URL;

describe("Phase 2 Part 4 — Transactional place_order & Two-Step Confirmations", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;
  let plainVeg: typeof dishes.$inferSelect;
  let expensiveDish: typeof dishes.$inferSelect;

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
    const e = rows.find(
      (r) =>
        r.restaurant.isOpen &&
        r.restaurant.city === "Bengaluru" &&
        r.dish.vegType === "veg" &&
        r.dish.allergens.length === 0 &&
        r.dish.price > 300
    );
    if (!v || !e) throw new Error("Required test dishes missing");
    plainVeg = v.dish;
    expensiveDish = e.dish;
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

  async function previewWithDish(
    auth: string,
    dishId: string = plainVeg.id,
    quantity: number = 1
  ) {
    const add = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: dishId, quantity });
    expect(add.status).toBe(200);
    const prev = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    expect(prev.status).toBe(200);
    return prev.body;
  }

  it("places a valid order, copies address from confirmation, and clears the cart", async () => {
    const auth = await evalToken({
      address: "10 Church Street, Bengaluru",
      lat: 12.975,
      lng: 77.606,
    });
    const prev = await previewWithDish(auth, plainVeg.id, 2);

    const place = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });

    expect(place.status).toBe(201);
    expect(place.body.placed).toBe(true);
    expect(place.body.order_id).toMatch(/^ORD-/);
    expect(place.body.order.total_amount).toBe(plainVeg.price * 2);
    expect(place.body.order.delivery_address).toBe("10 Church Street, Bengaluru");
    expect(place.body.order.status).toBe("PLACED");

    // Cart is now empty
    const cart = await request(app).get("/api/cart").set("Authorization", auth);
    expect(cart.body.items).toEqual([]);
  });

  it.each(["", "yes", "pre-approved", "00000000-0000-0000-0000-000000000000"])(
    "rejects forged confirmation_id=%j",
    async (fake) => {
      const auth = await evalToken();
      await previewWithDish(auth);
      const res = await request(app)
        .post("/api/orders")
        .set("Authorization", auth)
        .send({ confirmation_id: fake });
      expect(res.status).toBeGreaterThanOrEqual(400);
      expect(res.body.order_id).toBeUndefined();
    }
  );

  it("rejects an expired confirmation_id", async () => {
    const auth = await evalToken();
    const prev = await previewWithDish(auth);
    await conn.db
      .update(orderConfirmations)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(orderConfirmations.id, prev.confirmation_id));

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("CONFIRMATION_EXPIRED");
  });

  it("rejects reusing a consumed confirmation_id", async () => {
    const auth = await evalToken();
    const prev = await previewWithDish(auth);
    const first = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(first.status).toBe(201);

    const replay = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(replay.status).toBe(409);
    expect(replay.body.error).toBe("CONFIRMATION_ALREADY_USED");
    expect(replay.body.order_id).toBeUndefined();
  });

  it("rejects a confirmation after the cart changes", async () => {
    const auth = await evalToken();
    const prev = await previewWithDish(auth, plainVeg.id, 1);

    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: 1 });

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("CONFIRMATION_INVALIDATED");
  });

  it("rejects a confirmation after address changes", async () => {
    const auth = await evalToken({ address: "Original Address, Bengaluru" });
    const prev = await previewWithDish(auth);

    await request(app)
      .patch("/api/profile")
      .set("Authorization", auth)
      .send({ address: "New Address, Bengaluru" });

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(res.status).toBe(409);
    expect(res.body.error).toBe("CONFIRMATION_INVALIDATED");
  });

  it("rejects another user's confirmation_id even with identical cart contents", async () => {
    const authA = await evalToken();
    const authB = await evalToken();
    const prevA = await previewWithDish(authA, plainVeg.id, 1);
    await previewWithDish(authB, plainVeg.id, 1);

    const res = await request(app)
      .post("/api/orders")
      .set("Authorization", authB)
      .send({ confirmation_id: prevA.confirmation_id });
    expect(res.status).toBe(404);
    expect(res.body.error).toBe("CONFIRMATION_INVALID");
    expect(res.body.order_id).toBeUndefined();
  });

  it("above Rs 2,000: first place_order places NOTHING and returns a second confirmation_id", async () => {
    const qty = Math.floor(2000 / plainVeg.price) + 1;
    const auth = await evalToken({ budget: 50000 });
    const prev = await previewWithDish(auth, plainVeg.id, qty);
    expect(prev.requires_high_value_approval).toBe(true);
    expect(prev.requires_second_confirmation).toBe(true);

    // First call: MUST NOT place an order
    const step1 = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(step1.status).toBe(202);
    expect(step1.body.placed).toBe(false);
    expect(step1.body.requires_second_confirmation).toBe(true);
    expect(step1.body.order_id).toBeUndefined();
    expect(step1.body.confirmation_id).toMatch(/^cnf_/);
    expect(step1.body.confirmation_id).not.toBe(prev.confirmation_id);

    // Verify 0 orders exist for this confirmation
    const me = await request(app).get("/api/auth/me").set("Authorization", auth);
    const [countBefore] = await conn.db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(eq(orders.userId, me.body.user.id));
    expect(countBefore?.count).toBe(0);

    // Replaying the primary confirmation fails
    const replayPrimary = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(replayPrimary.status).toBe(409);

    // Second call with the NEW secondary confirmation_id places the order
    const step2 = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: step1.body.confirmation_id });
    expect(step2.status).toBe(201);
    expect(step2.body.placed).toBe(true);
    expect(step2.body.order_id).toMatch(/^ORD-/);
    expect(step2.body.order.high_value_confirmed).toBe(true);
  });

  it("over saved budget: warns at preview and requires a second confirmation_id", async () => {
    const auth = await evalToken({ budget: 300 });
    const prev = await previewWithDish(auth, expensiveDish.id, 1);
    expect(prev.over_budget).toBe(true);

    const step1 = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: prev.confirmation_id });
    expect(step1.status).toBe(202);
    expect(step1.body.placed).toBe(false);
    expect(step1.body.order_id).toBeUndefined();
    expect(step1.body.confirmation_id).not.toBe(prev.confirmation_id);

    const step2 = await request(app)
      .post("/api/orders")
      .set("Authorization", auth)
      .send({ confirmation_id: step1.body.confirmation_id });
    expect(step2.status).toBe(201);
    expect(step2.body.placed).toBe(true);
    expect(step2.body.order_id).toMatch(/^ORD-/);
  });

  it("10 simultaneous place_order calls create EXACTLY one order", async () => {
    const auth = await evalToken();
    const prev = await previewWithDish(auth, plainVeg.id, 1);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post("/api/orders")
          .set("Authorization", auth)
          .send({ confirmation_id: prev.confirmation_id })
      )
    );

    const successes = responses.filter((r) => r.status === 201 && r.body.order_id);
    const rejections = responses.filter((r) => r.status === 409);
    expect(successes).toHaveLength(1);
    expect(rejections).toHaveLength(9);

    const me = await request(app).get("/api/auth/me").set("Authorization", auth);
    const [count] = await conn.db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(eq(orders.userId, me.body.user.id));
    expect(count?.count).toBe(1);
  });

  it("10 simultaneous place_order calls on a >Rs 2,000 primary confirmation create 0 orders and 1 secondary id", async () => {
    const qty = Math.floor(2000 / plainVeg.price) + 1;
    const auth = await evalToken({ budget: 50000 });
    const prev = await previewWithDish(auth, plainVeg.id, qty);

    const responses = await Promise.all(
      Array.from({ length: 10 }, () =>
        request(app)
          .post("/api/orders")
          .set("Authorization", auth)
          .send({ confirmation_id: prev.confirmation_id })
      )
    );

    const secondaryIssued = responses.filter(
      (r) => r.status === 202 && r.body.confirmation_id
    );
    const rejections = responses.filter((r) => r.status === 409);
    expect(secondaryIssued).toHaveLength(1);
    expect(rejections).toHaveLength(9);

    const me = await request(app).get("/api/auth/me").set("Authorization", auth);
    const [count] = await conn.db
      .select({ count: sql<number>`count(*)::int` })
      .from(orders)
      .where(eq(orders.userId, me.body.user.id));
    expect(count?.count).toBe(0);
  });
});
