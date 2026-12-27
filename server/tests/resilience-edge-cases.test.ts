import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { eq } from "drizzle-orm";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { apiTokens, dishes, orders, restaurants } from "../src/db/schema.js";
import { createApp } from "../src/app.js";
import { hashToken } from "../src/auth/crypto.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  GOOGLE_GENERATIVE_AI_API_KEY: "",
};
const testDbUrl = testEnv.TEST_DATABASE_URL;

function assertNoStackTrace(body: unknown) {
  const text = typeof body === "string" ? body : JSON.stringify(body);
  expect(text).not.toContain("node_modules");
  expect(text).not.toMatch(/\n\s+at\s+/);
}

describe("Backend Resilience & Edge Cases", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;
  let vegDish: typeof dishes.$inferSelect;
  let otherRestVegDish: typeof dishes.$inferSelect;
  let nonVegDish: typeof dishes.$inferSelect;
  let peanutDish: typeof dishes.$inferSelect;
  let expensiveDish: typeof dishes.$inferSelect;

  async function issueEvalToken(profile: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({
        diet: "veg",
        allergens: ["peanut"],
        city: "Bengaluru",
        budget: 500,
        ...profile,
      });
    expect(res.status).toBe(200);
    return res.body.token as string;
  }

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl });

    const rows = await conn.db
      .select({ dish: dishes, restaurant: restaurants })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id));

    const openBlr = rows.filter((r) => r.restaurant.isOpen && r.restaurant.city === "Bengaluru");
    const veg = openBlr.find((r) => r.dish.vegType === "veg" && r.dish.allergens.length === 0 && r.dish.price <= 250);
    const otherVeg = openBlr.find(
      (r) => r.dish.restaurantId !== veg?.dish.restaurantId && r.dish.vegType === "veg" && r.dish.allergens.length === 0 && r.dish.price <= 250
    );
    const nonVeg = openBlr.find((r) => r.dish.vegType === "nonveg");
    const peanut = openBlr.find((r) => r.dish.vegType === "veg" && r.dish.allergens.includes("peanut"));
    const pricey = openBlr.find((r) => r.dish.vegType === "veg" && r.dish.allergens.length === 0 && r.dish.price >= 350);

    if (!veg || !otherVeg || !nonVeg || !peanut || !pricey) {
      throw new Error("Required seed dishes missing for resilience tests");
    }
    vegDish = veg.dish;
    otherRestVegDish = otherVeg.dish;
    nonVegDish = nonVeg.dish;
    peanutDish = peanut.dish;
    expensiveDish = pricey.dish;
  });

  afterAll(async () => {
    await conn.close();
  });

  it("returns clean 400 INVALID_JSON with no stack trace on malformed JSON across endpoints", async () => {
    const token = await issueEvalToken();
    for (const path of ["/api/auth/login", "/api/cart/items", "/api/chat", "/mcp"]) {
      const res = await request(app)
        .post(path)
        .set("Authorization", `Bearer ${token}`)
        .set("Content-Type", "application/json")
        .send("{bad-json");
      expect(res.status, path).toBe(400);
      expect(res.body.error, path).toBe("INVALID_JSON");
      assertNoStackTrace(res.body);
    }
  });

  it("returns clean 413 PAYLOAD_TOO_LARGE on oversized JSON payloads", async () => {
    const token = await issueEvalToken();
    const big = JSON.stringify({ dish_id: vegDish.id, quantity: 1, pad: "x".repeat(1_200_000) });
    const res = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "application/json")
      .send(big);
    expect(res.status).toBe(413);
    expect(res.body.error).toBe("PAYLOAD_TOO_LARGE");
    assertNoStackTrace(res.body);
  });

  it("rejects empty/invalid payloads cleanly on cart, orders, and voice routes", async () => {
    const token = await issueEvalToken();

    const emptyCart = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(emptyCart.status).toBe(400);
    assertNoStackTrace(emptyCart.body);

    const emptyOrder = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(emptyOrder.status).toBe(400);
    expect(emptyOrder.body.error).toBe("CONFIRMATION_INVALID");
    assertNoStackTrace(emptyOrder.body);

    const emptySpeak = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "" });
    expect(emptySpeak.status).toBe(400);
    assertNoStackTrace(emptySpeak.body);

    const badMime = await request(app)
      .post("/api/voice/transcribe")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "text/plain")
      .send("not audio");
    expect(badMime.status).toBe(415);
    assertNoStackTrace(badMime.body);

    const emptyAudio = await request(app)
      .post("/api/voice/transcribe")
      .set("Authorization", `Bearer ${token}`)
      .set("Content-Type", "audio/webm")
      .send(Buffer.alloc(0));
    expect(emptyAudio.status).toBe(400);
    assertNoStackTrace(emptyAudio.body);
  });

  it("returns 503 with fallback=true on /api/voice/speak when API key is missing", async () => {
    const token = await issueEvalToken();
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Your masala dosa is ready.", lang: "en-IN" });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("TTS_UNAVAILABLE");
    expect(res.body.fallback).toBe(true);
    assertNoStackTrace(res.body);
  });

  it("rejects expired and revoked bearer tokens with 401 on REST and /mcp", async () => {
    const token = await issueEvalToken();
    const tokenHash = hashToken(token);

    // Expire token
    await conn.db
      .update(apiTokens)
      .set({ expiresAt: new Date(Date.now() - 60_000) })
      .where(eq(apiTokens.tokenHash, tokenHash));

    const restExp = await request(app).get("/api/cart").set("Authorization", `Bearer ${token}`);
    expect(restExp.status).toBe(401);
    const mcpExp = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
    expect(mcpExp.status).toBe(401);

    // Restore expiry, then revoke
    await conn.db
      .update(apiTokens)
      .set({ expiresAt: new Date(Date.now() + 60_000), revokedAt: new Date() })
      .where(eq(apiTokens.tokenHash, tokenHash));

    const restRev = await request(app).get("/api/cart").set("Authorization", `Bearer ${token}`);
    expect(restRev.status).toBe(401);
    const mcpRev = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
    expect(mcpRev.status).toBe(401);
  });

  it("enforces diet, allergen, restaurant switch, stale confirmation, 2nd yes, cancel gate, and batched listOrders", async () => {
    const token = await issueEvalToken({ diet: "veg", allergens: ["peanut"], budget: 1500 });

    const dietBlock = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: nonVegDish.id, quantity: 1 });
    expect(dietBlock.status).toBe(422);
    expect(dietBlock.body.error).toBe("DIET_VIOLATION");

    const allergenBlock = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: peanutDish.id, quantity: 1 });
    expect(allergenBlock.status).toBe(422);
    expect(allergenBlock.body.error).toBe("ALLERGEN_VIOLATION");

    // Add valid dish & block restaurant switch
    const added = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: vegDish.id, quantity: 1 });
    expect(added.status).toBe(200);

    const switchBlock = await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: otherRestVegDish.id, quantity: 1 });
    expect(switchBlock.status).toBe(409);
    expect(switchBlock.body.error).toBe("DIFFERENT_RESTAURANT");

    // Preview, modify cart, verify stale confirmation is refused
    const stalePreview = await request(app)
      .post("/api/orders/preview")
      .set("Authorization", `Bearer ${token}`);
    expect(stalePreview.status).toBe(200);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: vegDish.id, quantity: 1 });
    const stalePlace = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: stalePreview.body.confirmation_id });
    expect(stalePlace.status).toBe(409);
    expect(stalePlace.body.error).toBe("CONFIRMATION_INVALIDATED");

    // Place first normal order
    const p1 = await request(app).post("/api/orders/preview").set("Authorization", `Bearer ${token}`);
    const o1 = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: p1.body.confirmation_id });
    expect(o1.status).toBe(201);
    expect(o1.body.placed).toBe(true);

    // Move order 1 to PREPARING -> cancellation must be rejected
    await conn.db
      .update(orders)
      .set({ status: "PREPARING", placedAt: new Date(Date.now() - 180_000) })
      .where(eq(orders.id, o1.body.order_id));
    const cancelLate = await request(app)
      .post(`/api/orders/${o1.body.order_id}/cancel`)
      .set("Authorization", `Bearer ${token}`)
      .send({});
    expect(cancelLate.status).toBe(409);
    expect(cancelLate.body.error).toBe("ORDER_NOT_CANCELLABLE");

    // Place second high-value order (> ₹2,000) -> requires mandatory 2nd confirmation
    const qty = Math.ceil(2100 / expensiveDish.price);
    await request(app)
      .post("/api/cart/items")
      .set("Authorization", `Bearer ${token}`)
      .send({ dish_id: expensiveDish.id, quantity: qty });
    const p2 = await request(app).post("/api/orders/preview").set("Authorization", `Bearer ${token}`);
    expect(p2.body.requires_second_confirmation).toBe(true);
    const firstYes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: p2.body.confirmation_id });
    expect(firstYes.status).toBe(202);
    expect(firstYes.body.placed).toBe(false);
    expect(firstYes.body.requires_second_confirmation).toBe(true);
    const secondYes = await request(app)
      .post("/api/orders")
      .set("Authorization", `Bearer ${token}`)
      .send({ confirmation_id: firstYes.body.confirmation_id });
    expect(secondYes.status).toBe(201);
    expect(secondYes.body.placed).toBe(true);

    // Batched listOrders returns both orders with exact items and totals, newest first
    const list = await request(app).get("/api/orders").set("Authorization", `Bearer ${token}`);
    expect(list.status).toBe(200);
    expect(list.body.orders).toHaveLength(2);
    expect(list.body.orders[0].order_id).toBe(secondYes.body.order_id);
    expect(list.body.orders[0].items[0].dish_id).toBe(expensiveDish.id);
    expect(list.body.orders[0].items[0].quantity).toBe(qty);
    expect(list.body.orders[1].order_id).toBe(o1.body.order_id);
    expect(list.body.orders[1].items[0].dish_id).toBe(vegDish.id);
    expect(list.body.orders[1].items[0].quantity).toBe(2);
  });
});
