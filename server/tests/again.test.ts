import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { dishes, restaurants } from "../src/db/schema.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
let conn: DbConnection;
let app: Express;
type Dish = typeof dishes.$inferSelect;
let plain: Dish; // veg, no listed allergens
let peanut: Dish; // veg, same restaurant, contains peanut

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  app = createApp(conn.db, testEnv);
  const open = (
    await conn.db
      .select({ dish: dishes })
      .from(dishes)
      .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
      .where(and(eq(restaurants.city, "Bengaluru"), eq(restaurants.isOpen, true)))
  ).map((r) => r.dish);
  peanut = open.find(
    (d) => d.vegType === "veg" && d.allergens.length === 1 && d.allergens[0] === "peanut" &&
      open.some((o) => o.restaurantId === d.restaurantId && o.vegType === "veg" && o.allergens.length === 0)
  )!;
  plain = open.find((o) => o.restaurantId === peanut.restaurantId && o.vegType === "veg" && o.allergens.length === 0)!;
});
afterAll(() => conn.close());

async function person() {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
  const call = (method: "get" | "post" | "put" | "patch" | "delete", path: string, data?: object) =>
    request(app)[method](`/api${path}`).set("Authorization", `Bearer ${body.token}`).send(data);
  return call;
}
type Call = Awaited<ReturnType<typeof person>>;

async function orderBoth(call: Call): Promise<string> {
  await call("post", "/cart/items", { dish_id: plain.id, quantity: 2 });
  await call("post", "/cart/items", { dish_id: peanut.id, quantity: 1 });
  const preview = await call("post", "/orders/preview");
  let placed = await call("post", "/orders", { confirmation_id: preview.body.confirmation_id });
  if (!placed.body.placed) placed = await call("post", "/orders", { confirmation_id: placed.body.confirmation_id });
  expect(placed.body.placed).toBe(true);
  return placed.body.order_id;
}
const inCart = (body: { items: Array<{ dish_id: string; quantity: number }> }) =>
  Object.fromEntries(body.items.map((i) => [i.dish_id, i.quantity]));

it("puts a past order back in the cart without ordering it", async () => {
  const call = await person();
  const id = await orderBoth(call);
  const again = await call("post", `/orders/${id}/reorder`);
  expect(again.status).toBe(200);
  expect(inCart(again.body.cart)).toEqual({ [plain.id]: 2, [peanut.id]: 1 });
  expect((await call("get", "/orders")).body.orders).toHaveLength(1);
});

it("leaves out a dish that has become unsafe", async () => {
  const call = await person();
  const id = await orderBoth(call);
  expect((await call("patch", "/profile", { allergens: ["peanut"] })).status).toBe(200);
  const again = await call("post", `/orders/${id}/reorder`);
  expect(inCart(again.body.cart)).toEqual({ [plain.id]: 2 });
  expect(again.body.left_out).toEqual([peanut.name]);
});

it("cancels an open confirmation, so an old yes cannot buy the new cart", async () => {
  const call = await person();
  const id = await orderBoth(call);
  await call("post", "/cart/items", { dish_id: plain.id, quantity: 1 });
  const old = await call("post", "/orders/preview");
  await call("post", `/orders/${id}/reorder`);
  const placed = await call("post", "/orders", { confirmation_id: old.body.confirmation_id });
  expect(placed.status).toBeGreaterThanOrEqual(400);
});

it("does not reorder from a closed restaurant or from someone else's order", async () => {
  const call = await person();
  const id = await orderBoth(call);
  expect((await (await person())("post", `/orders/${id}/reorder`)).status).toBe(404);
  await conn.db.update(restaurants).set({ isOpen: false }).where(eq(restaurants.id, plain.restaurantId));
  try {
    const res = await call("post", `/orders/${id}/reorder`);
    expect([res.status, res.body.error]).toEqual([409, "RESTAURANT_CLOSED"]);
  } finally {
    await conn.db.update(restaurants).set({ isOpen: true }).where(eq(restaurants.id, plain.restaurantId));
  }
});

it("keeps each person's saved restaurants apart", async () => {
  const [a, b] = [await person(), await person()];
  await a("put", `/favourites/${plain.restaurantId}`);
  expect((await a("put", `/favourites/${plain.restaurantId}`)).body.restaurant_ids).toEqual([plain.restaurantId]);
  expect((await b("get", "/favourites")).body.restaurant_ids).toEqual([]);
  expect((await a("put", "/favourites/R999")).status).toBe(404);
  expect((await a("delete", `/favourites/${plain.restaurantId}`)).body.restaurant_ids).toEqual([]);
  expect((await request(app).get("/api/favourites")).status).toBe(401);
});
