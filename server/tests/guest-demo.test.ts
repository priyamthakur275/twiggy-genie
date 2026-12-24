import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { cleanupOldGuests } from "../src/auth/service.js";
import { runMigrations } from "../src/db/migrate.js";
import { DEMO_ACCOUNT, seedDataset } from "../src/db/seed.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
let conn: DbConnection;
let app: Express;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  app = createApp(conn.db, testEnv);
});
afterAll(() => conn.close());

async function createGuest() {
  const res = await request(app).post("/api/auth/demo").expect(200);
  return res.body as {
    token: string;
    user: { id: string; name: string; email: string; is_eval_user: boolean };
    profile: { city: string; diet: string; allergens: string[]; default_budget: number };
  };
}

it("creates an isolated guest user with the demo starting profile and a 24-hour login", async () => {
  const guest = await createGuest();
  expect(guest.token).toMatch(/^twg_/);
  expect(guest.user.name).toBe("Guest");
  expect(guest.user.email).toMatch(/^guest_[0-9a-f-]+@guest\.twiggy\.local$/);
  expect(guest.user.is_eval_user).toBe(false);
  expect(guest.profile.city).toBe("Bengaluru");
  expect(guest.profile.diet).toBe("veg");
  expect(guest.profile.allergens).toEqual(["peanut"]);
  expect(guest.profile.default_budget).toBe(500);

  const { rows } = await conn.pool.query(
    "SELECT label, expires_at, created_at FROM api_tokens WHERE user_id = $1",
    [guest.user.id]
  );
  expect(rows).toHaveLength(1);
  expect(rows[0].label).toBe("session-guest");
  const hours = (new Date(rows[0].expires_at).getTime() - new Date(rows[0].created_at).getTime()) / 3_600_000;
  expect(hours).toBeGreaterThan(23.5);
  expect(hours).toBeLessThan(24.5);
});

it("keeps two guests completely separate for cart, chats and orders", async () => {
  const [one, two] = [await createGuest(), await createGuest()];
  expect(one.user.id).not.toBe(two.user.id);
  expect(one.user.email).not.toBe(two.user.email);

  const menu = await request(app)
    .get("/api/restaurants/R085/menu")
    .set("Authorization", `Bearer ${one.token}`)
    .expect(200);
  const dishId = menu.body.dishes[0].dish_id;

  await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${one.token}`)
    .send({ dish_id: dishId, quantity: 1 })
    .expect(200);

  const twoCart = await request(app)
    .get("/api/cart")
    .set("Authorization", `Bearer ${two.token}`)
    .expect(200);
  expect(twoCart.body.item_count).toBe(0);

  const preview = await request(app)
    .post("/api/orders/preview")
    .set("Authorization", `Bearer ${one.token}`)
    .expect(200);
  await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${one.token}`)
    .send({ confirmation_id: preview.body.confirmation_id })
    .expect(201);

  const oneOrders = await request(app)
    .get("/api/orders")
    .set("Authorization", `Bearer ${one.token}`)
    .expect(200);
  const twoOrders = await request(app)
    .get("/api/orders")
    .set("Authorization", `Bearer ${two.token}`)
    .expect(200);
  expect(oneOrders.body.orders).toHaveLength(1);
  expect(twoOrders.body.orders).toHaveLength(0);

  const { rows: [chat] } = await conn.pool.query(
    "INSERT INTO chat_sessions (user_id, title) VALUES ($1, 'Guest one chat') RETURNING id",
    [one.user.id]
  );
  const twoSessions = await request(app)
    .get("/api/chat/sessions")
    .set("Authorization", `Bearer ${two.token}`)
    .expect(200);
  expect(twoSessions.body.sessions).toEqual([]);
  await request(app)
    .get(`/api/chat/sessions/${chat.id}`)
    .set("Authorization", `Bearer ${two.token}`)
    .expect(404);
});

it("reuses an existing working guest token instead of creating a second guest", async () => {
  const first = await createGuest();
  const second = await request(app)
    .post("/api/auth/demo")
    .set("Authorization", `Bearer ${first.token}`)
    .expect(200);
  expect(second.body.user.id).toBe(first.user.id);
  expect(second.body.token).toBe(first.token);
});

it("rejects signup with @guest.twiggy.local or @eval.twiggy.local emails with 400", async () => {
  for (const email of [
    `sneaky-${Date.now()}@guest.twiggy.local`,
    `SNEAKY-${Date.now()}@GUEST.TWIGGY.LOCAL`,
    `sneaky-${Date.now()}@eval.twiggy.local`,
    `SNEAKY-${Date.now()}@EVAL.TWIGGY.LOCAL`,
  ]) {
    const res = await request(app).post("/api/auth/signup").send({
      name: "Test",
      email,
      password: "Testing!2026x",
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
      default_budget: 500,
    });
    expect(res.status, `email=${email}`).toBe(400);
  }
});

it("removes old guests (even with orders) while sparing new guests, normal users, eval users and the demo account", async () => {
  const oldGuest = await createGuest();
  const newGuest = await createGuest();

  // Give the old guest an order so we verify cleanup handles order FK constraints too.
  const menu = await request(app)
    .get("/api/restaurants/R085/menu")
    .set("Authorization", `Bearer ${oldGuest.token}`)
    .expect(200);
  await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${oldGuest.token}`)
    .send({ dish_id: menu.body.dishes[0].dish_id, quantity: 1 })
    .expect(200);
  const preview = await request(app)
    .post("/api/orders/preview")
    .set("Authorization", `Bearer ${oldGuest.token}`)
    .expect(200);
  await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${oldGuest.token}`)
    .send({ confirmation_id: preview.body.confirmation_id })
    .expect(201);

  const normalEmail = `normal-old-${Date.now()}@example.com`;
  const normal = await request(app)
    .post("/api/auth/signup")
    .send({ name: "Normal", email: normalEmail, password: "Testing!2026x", city: "Bengaluru", diet: "veg", allergens: [], default_budget: 500 })
    .expect(201);

  const evalAuth = await request(app)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 })
    .expect(200);
  const evalMe = await request(app)
    .get("/api/auth/me")
    .set("Authorization", `Bearer ${evalAuth.body.token}`)
    .expect(200);

  // Backdate old guest, normal user, eval user, and demo account beyond 2 days.
  await conn.pool.query(
    "UPDATE users SET created_at = NOW() - INTERVAL '3 days' WHERE id = ANY($1::uuid[]) OR email = $2",
    [[oldGuest.user.id, normal.body.user.id, evalMe.body.user.id], DEMO_ACCOUNT.email]
  );

  // After three days, a guest's 24-hour login has ended.
  await conn.pool.query("UPDATE api_tokens SET expires_at = NOW() - INTERVAL '2 days' WHERE user_id = $1", [oldGuest.user.id]);

  // Trigger cleanup by creating a new guest.
  await createGuest();

  const remaining = await conn.pool.query(
    "SELECT id, email FROM users WHERE id = ANY($1::uuid[]) OR email = $2",
    [[oldGuest.user.id, newGuest.user.id, normal.body.user.id, evalMe.body.user.id], DEMO_ACCOUNT.email]
  );
  const ids = new Set(remaining.rows.map((r) => r.id));
  const emails = new Set(remaining.rows.map((r) => r.email));

  expect(ids.has(oldGuest.user.id)).toBe(false);
  expect(ids.has(newGuest.user.id)).toBe(true);
  expect(ids.has(normal.body.user.id)).toBe(true);
  expect(ids.has(evalMe.body.user.id)).toBe(true);
  expect(emails.has(DEMO_ACCOUNT.email)).toBe(true);
});

it("empties demo@twiggy.app cart and chats on seed while keeping its orders", async () => {
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password })
    .expect(200);
  const token = login.body.token;
  const userId = login.body.user.id;

  const menu = await request(app)
    .get("/api/restaurants/R085/menu")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  const dishId = menu.body.dishes[0].dish_id;

  // Place an order for demo
  await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: dishId, quantity: 1 })
    .expect(200);
  const preview = await request(app)
    .post("/api/orders/preview")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  const order = await request(app)
    .post("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .send({ confirmation_id: preview.body.confirmation_id })
    .expect(201);

  // Add another item to cart and a chat session
  await request(app)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: dishId, quantity: 2 })
    .expect(200);
  await conn.pool.query(
    "INSERT INTO chat_sessions (user_id, title) VALUES ($1, 'Demo chat')",
    [userId]
  );

  await seedDataset(conn.db, getActiveDataDir());

  const cart = await request(app)
    .get("/api/cart")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  expect(cart.body.item_count).toBe(0);

  const sessions = await request(app)
    .get("/api/chat/sessions")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  expect(sessions.body.sessions).toEqual([]);

  const orders = await request(app)
    .get("/api/orders")
    .set("Authorization", `Bearer ${token}`)
    .expect(200);
  expect(orders.body.orders.some((o: { order_id: string }) => o.order_id === order.body.order_id)).toBe(true);
});

it("limits new guests to 20 per minute from one address with a clear message", async () => {
  const limitedApp = createApp(conn.db, testEnv);
  for (let i = 0; i < 20; i++) {
    await request(limitedApp).post("/api/auth/demo").expect(200);
  }
  const blocked = await request(limitedApp).post("/api/auth/demo");
  expect(blocked.status).toBe(429);
  expect(blocked.body.message.toLowerCase()).toContain("guest");
});

it("keeps an old guest whose assistant still has a working token, and removes the guest afterwards", async () => {
  const guest = await createGuest();
  const { body: assistant } = await request(app)
    .post("/api/auth/tokens")
    .set("Authorization", `Bearer ${guest.token}`)
    .send({ label: "Claude Desktop", expires_in_days: 7 })
    .expect(201);
  await conn.pool.query("UPDATE users SET created_at = NOW() - INTERVAL '3 days' WHERE id = $1", [guest.user.id]);
  await conn.pool.query("UPDATE api_tokens SET expires_at = NOW() - INTERVAL '2 days' WHERE user_id = $1 AND label = 'session-guest'", [guest.user.id]);

  await cleanupOldGuests(conn.db);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${assistant.token}`).expect(200);

  await conn.pool.query("UPDATE api_tokens SET revoked_at = NOW() WHERE user_id = $1", [guest.user.id]);
  await cleanupOldGuests(conn.db);
  const { rows } = await conn.pool.query("SELECT id FROM users WHERE id = $1", [guest.user.id]);
  expect(rows).toHaveLength(0);
});
