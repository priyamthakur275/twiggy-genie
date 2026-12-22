import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { dishes, orderConfirmations, restaurants } from "../src/db/schema.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const };
const testDbUrl = testEnv.TEST_DATABASE_URL;

describe("Phase 2 Part 3 — Order Preview & Confirmation Lifecycle", () => {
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

  it("rejects preview on an empty cart", async () => {
    const auth = await evalToken();
    const res = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe("CART_EMPTY");
  });

  it("stores full total, ETA, and delivery address inside order_confirmations", async () => {
    const auth = await evalToken({
      address: "42 Indiranagar 100ft Rd, Bengaluru",
      lat: 12.9716,
      lng: 77.6412,
    });
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: 2 });

    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    expect(preview.status).toBe(200);
    expect(preview.body.confirmation_id).toMatch(/^cnf_/);
    expect(preview.body.stage).toBe("primary");
    expect(preview.body.total_amount).toBe(plainVeg.price * 2);
    expect(preview.body.delivery_address).toBe("42 Indiranagar 100ft Rd, Bengaluru");
    expect(preview.body.requires_second_confirmation).toBe(false);
    expect(preview.body.eta_estimated).toBe(false);
    expect(preview.body.safety_receipt.eligible).toBe(true);

    const [row] = await conn.db
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, preview.body.confirmation_id));
    expect(row?.deliveryAddress).toBe("42 Indiranagar 100ft Rd, Bengaluru");
    expect(row?.deliveryLat).toBe(12.9716);
    expect(row?.deliveryLng).toBe(77.6412);
    expect(row?.expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("warns and sets requires_second_confirmation when over saved budget (does not refuse)", async () => {
    const auth = await evalToken({ budget: 300 });
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: expensiveDish.id, quantity: 1 });

    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    expect(preview.status).toBe(200);
    expect(preview.body.over_budget).toBe(true);
    expect(preview.body.requires_second_confirmation).toBe(true);
    expect(preview.body.warnings.join(" ").toLowerCase()).toContain("budget");
  });

  it("flags orders over Rs 2,000 for two-step confirmation", async () => {
    const qty = Math.floor(2000 / plainVeg.price) + 1;
    const auth = await evalToken({ budget: 50000 });
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: qty });

    const preview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    expect(preview.status).toBe(200);
    expect(preview.body.total_amount).toBeGreaterThan(2000);
    expect(preview.body.requires_high_value_approval).toBe(true);
    expect(preview.body.requires_second_confirmation).toBe(true);
  });

  it("invalidates open confirmations when cart changes", async () => {
    const auth = await evalToken();
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: 1 });
    const p1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);

    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: 1 });

    const [row] = await conn.db
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, p1.body.confirmation_id));
    expect(row?.invalidatedAt).not.toBeNull();
  });

  it.each([
    ["address", { address: "99 Koramangala, Bengaluru" }],
    ["diet", { diet: "jain" }],
    ["allergens", { allergens: ["dairy"] }],
  ])("invalidates open confirmations when profile %s changes", async (_field, patch) => {
    const auth = await evalToken();
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: plainVeg.id, quantity: 1 });
    const p1 = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", auth);
    expect(p1.status).toBe(200);

    const upd = await request(app)
      .patch("/api/profile")
      .set("Authorization", auth)
      .send(patch);
    expect(upd.status).toBe(200);

    const [row] = await conn.db
      .select()
      .from(orderConfirmations)
      .where(eq(orderConfirmations.id, p1.body.confirmation_id));
    expect(row?.invalidatedAt).not.toBeNull();
  });
});
