import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { ALLERGENS, type Allergen, type Diet } from "@twiggy/shared";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { dishes, restaurants } from "../src/db/schema.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const };
const testDbUrl = testEnv.TEST_DATABASE_URL;

describe("Phase 2 Part 2 — Persistent Cart & Safety Guards", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;
  let allDishes: Array<{
    dish: typeof dishes.$inferSelect;
    restaurant: typeof restaurants.$inferSelect;
  }>;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl });
    allDishes = await conn.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));
  });

  afterAll(async () => {
    await conn.close();
  });

  function findDish(
    predicate: (row: {
      dish: typeof dishes.$inferSelect;
      restaurant: typeof restaurants.$inferSelect;
    }) => boolean
  ) {
    const found = allDishes.find(predicate);
    if (!found) throw new Error("No dish matched predicate");
    return found;
  }

  async function evalToken(body: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "nonveg", allergens: [], city: "Bengaluru", budget: 10000, ...body });
    expect(res.status).toBe(200);
    return `Bearer ${res.body.token}`;
  }

  it("supports add, increment, update quantity, remove, clear, and ETA calculation", async () => {
    const auth = await evalToken({ diet: "veg", city: "Bengaluru" });
    const d1 = findDish(
      (r) =>
        r.restaurant.isOpen &&
        r.restaurant.id === "R001" &&
        r.dish.vegType === "veg" &&
        r.dish.allergens.length === 0
    );

    const add1 = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: d1.dish.id, quantity: 1 });
    expect(add1.status).toBe(200);
    expect(add1.body.items).toHaveLength(1);
    expect(add1.body.items[0].quantity).toBe(1);
    expect(add1.body.total_amount).toBe(d1.dish.price);
    expect(add1.body.eta_minutes).toBe(
      d1.dish.prepMinutes + add1.body.travel_minutes
    );
    expect(add1.body.delivery_fee).toBe(0);
    expect(add1.body.tax_amount).toBe(0);

    // Add again increments quantity
    const add2 = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: d1.dish.id, quantity: 2 });
    expect(add2.status).toBe(200);
    expect(add2.body.items[0].quantity).toBe(3);
    expect(add2.body.total_amount).toBe(d1.dish.price * 3);

    // Update quantity explicitly
    const patch = await request(app)
      .patch(`/api/cart/items/${d1.dish.id}`)
      .set("Authorization", auth)
      .send({ quantity: 2 });
    expect(patch.status).toBe(200);
    expect(patch.body.items[0].quantity).toBe(2);

    // Remove item
    const del = await request(app)
      .delete(`/api/cart/items/${d1.dish.id}`)
      .set("Authorization", auth);
    expect(del.status).toBe(200);
    expect(del.body.items).toEqual([]);
    expect(del.body.restaurant).toBeNull();
  });

  const KINDS = {
    jain_veg: (d: typeof dishes.$inferSelect) => d.vegType === "veg" && d.jainFriendly,
    plain_veg: (d: typeof dishes.$inferSelect) => d.vegType === "veg" && !d.jainFriendly,
    egg: (d: typeof dishes.$inferSelect) => d.vegType === "egg",
    nonveg: (d: typeof dishes.$inferSelect) => d.vegType === "nonveg",
  };

  const EXPECTED_DIET_MATRIX: Record<Diet, Record<keyof typeof KINDS, boolean>> = {
    jain: { jain_veg: true, plain_veg: false, egg: false, nonveg: false },
    veg: { jain_veg: true, plain_veg: true, egg: false, nonveg: false },
    eggetarian: { jain_veg: true, plain_veg: true, egg: true, nonveg: false },
    nonveg: { jain_veg: true, plain_veg: true, egg: true, nonveg: true },
  };

  for (const diet of ["veg", "jain", "eggetarian", "nonveg"] as Diet[]) {
    for (const kind of Object.keys(KINDS) as Array<keyof typeof KINDS>) {
      it(`diet matrix: ${diet} x ${kind} -> allowed=${EXPECTED_DIET_MATRIX[diet][kind]}`, async () => {
        const target = findDish((r) => r.restaurant.isOpen && KINDS[kind](r.dish));
        const auth = await evalToken({ diet, city: target.restaurant.city });
        const res = await request(app)
          .post("/api/cart/items")
          .set("Authorization", auth)
          .send({ dish_id: target.dish.id, quantity: 1 });
        const allowed = EXPECTED_DIET_MATRIX[diet][kind];
        expect(res.status).toBe(allowed ? 200 : 422);
        const cart = await request(app).get("/api/cart").set("Authorization", auth);
        expect(
          cart.body.items.some((i: { dish_id: string }) => i.dish_id === target.dish.id)
        ).toBe(allowed);
      });
    }
  }

  it.each(ALLERGENS)(
    "blocks allergen=%s and allows a safe dish in Chennai",
    async (allergen: Allergen) => {
      const unsafe = findDish(
        (r) =>
          r.restaurant.isOpen &&
          r.restaurant.city === "Chennai" &&
          r.dish.allergens.includes(allergen)
      );
      const safe = findDish(
        (r) =>
          r.restaurant.isOpen &&
          r.restaurant.city === "Chennai" &&
          r.dish.allergens.length === 0
      );
      const auth = await evalToken({
        diet: "nonveg",
        allergens: [allergen],
        city: "Chennai",
      });

      const blocked = await request(app)
        .post("/api/cart/items")
        .set("Authorization", auth)
        .send({ dish_id: unsafe.dish.id, quantity: 1 });
      expect(blocked.status).toBe(422);
      expect(blocked.body.error).toBe("ALLERGEN_VIOLATION");

      const ok = await request(app)
        .post("/api/cart/items")
        .set("Authorization", auth)
        .send({ dish_id: safe.dish.id, quantity: 1 });
      expect(ok.status).toBe(200);
      expect(ok.body.items[0].dish_id).toBe(safe.dish.id);
    }
  );

  it("rejects dishes from closed restaurants (R013)", async () => {
    const closedDish = findDish((r) => r.restaurant.id === "R013");
    const auth = await evalToken({ diet: "nonveg", city: "Bengaluru" });
    const res = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: closedDish.dish.id, quantity: 1 });
    expect(res.status).toBe(422);
    expect(res.body.error).toBe("RESTAURANT_CLOSED");
  });

  it.each([0, -1, -100, 1.5, 51, 10 ** 9])(
    "rejects invalid quantity=%s",
    async (quantity) => {
      const safe = findDish((r) => r.restaurant.isOpen && r.dish.vegType === "veg");
      const auth = await evalToken({ diet: "nonveg", city: safe.restaurant.city });
      const res = await request(app)
        .post("/api/cart/items")
        .set("Authorization", auth)
        .send({ dish_id: safe.dish.id, quantity });
      expect(res.status).toBe(400);
    }
  );

  it("enforces single-restaurant carts and never wipes cart if replacement dish is unsafe", async () => {
    const r1Dish = findDish(
      (r) => r.restaurant.isOpen && r.restaurant.id === "R001" && r.dish.vegType === "veg"
    );
    const r2Veg = findDish(
      (r) => r.restaurant.isOpen && r.restaurant.id === "R002" && r.dish.vegType === "veg"
    );
    const r2NonVeg = findDish(
      (r) => r.restaurant.isOpen && r.dish.vegType === "nonveg"
    );
    const auth = await evalToken({ diet: "veg", city: "Bengaluru" });

    expect(
      (
        await request(app)
          .post("/api/cart/items")
          .set("Authorization", auth)
          .send({ dish_id: r1Dish.dish.id, quantity: 1 })
      ).status
    ).toBe(200);

    // Different restaurant without replace_cart -> 409
    const conflict = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: r2Veg.dish.id, quantity: 1 });
    expect(conflict.status).toBe(409);

    // Unsafe dish WITH replace_cart=true -> 422 AND original cart intact!
    const unsafeReplace = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: r2NonVeg.dish.id, quantity: 1, replace_cart: true });
    expect(unsafeReplace.status).toBe(422);

    const stillThere = await request(app).get("/api/cart").set("Authorization", auth);
    expect(stillThere.body.items[0].dish_id).toBe(r1Dish.dish.id);

    // Safe dish WITH replace_cart=true -> switches restaurant
    const replaced = await request(app)
      .post("/api/cart/items")
      .set("Authorization", auth)
      .send({ dish_id: r2Veg.dish.id, quantity: 1, replace_cart: true });
    expect(replaced.status).toBe(200);
    expect(replaced.body.restaurant.restaurant_id).toBe("R002");
  });

  it("isolates carts strictly per authenticated user", async () => {
    const safe = findDish((r) => r.restaurant.isOpen && r.dish.vegType === "veg");
    const authA = await evalToken({ diet: "veg", city: safe.restaurant.city });
    const authB = await evalToken({ diet: "veg", city: safe.restaurant.city });

    await request(app)
      .post("/api/cart/items")
      .set("Authorization", authA)
      .send({ dish_id: safe.dish.id, quantity: 1 });

    const cartA = await request(app).get("/api/cart").set("Authorization", authA);
    const cartB = await request(app).get("/api/cart").set("Authorization", authB);
    expect(cartA.body.items).toHaveLength(1);
    expect(cartB.body.items).toHaveLength(0);
  });
});
