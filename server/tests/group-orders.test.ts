import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { createApp } from "../src/app.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { dishes, groupOrders, restaurants } from "../src/db/schema.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };

let conn: DbConnection;
let server: Server;
let base: string;
type Dish = typeof dishes.$inferSelect;
let menu: Dish[];
let plain: Dish; // veg, no listed allergens
let peanut: Dish; // veg, contains peanut
let meat: Dish;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  server = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv).listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  const open = await conn.db
    .select({ dish: dishes })
    .from(dishes)
    .innerJoin(restaurants, eq(dishes.restaurantId, restaurants.id))
    .where(and(eq(restaurants.city, "Bengaluru"), eq(restaurants.isOpen, true)));
  for (const id of new Set(open.map((r) => r.dish.restaurantId))) {
    menu = open.map((r) => r.dish).filter((d) => d.restaurantId === id);
    plain = menu.find((d) => d.vegType === "veg" && d.allergens.length === 0)!;
    peanut = menu.find((d) => d.vegType === "veg" && d.allergens.length === 1 && d.allergens[0] === "peanut")!;
    meat = menu.find((d) => d.vegType === "nonveg")!;
    if (plain && peanut && meat) return;
  }
  throw new Error("No restaurant has the dishes this test needs");
});

afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await conn.close();
});

async function person(profile: object = {}) {
  const res = await request(base)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000, ...profile });
  const auth = { Authorization: `Bearer ${res.body.token}` };
  return {
    auth,
    get: (path: string) => request(base).get(`/api${path}`).set(auth),
    post: (path: string, body: object = {}) => request(base).post(`/api${path}`).set(auth).send(body),
  };
}
type Person = Awaited<ReturnType<typeof person>>;

async function startedBy(host: Person): Promise<string> {
  const res = await host.post("/groups", { restaurant_id: plain.restaurantId });
  expect(res.status).toBe(201);
  return `/groups/${res.body.code}`;
}

it("collects dishes from friends, then only the host orders, through the normal confirmation", async () => {
  const [host, friend] = [await person(), await person()];
  const group = await startedBy(host);
  await host.post(`${group}/items`, { dish_id: plain.id, quantity: 1 });
  const added = await friend.post(`${group}/items`, { dish_id: plain.id, quantity: 2 });
  expect(added.body.people).toHaveLength(2);
  expect(added.body.is_host).toBe(false);

  expect((await friend.post(`${group}/close`)).body.error).toBe("NOT_GROUP_HOST");
  const closed = await host.post(`${group}/close`);
  expect(closed.body.cart.items).toMatchObject([{ dish_id: plain.id, quantity: 3 }]);
  expect((await friend.get("/cart")).body.items).toEqual([]);
  expect((await host.get("/orders")).body.orders).toEqual([]);

  const preview = await host.post("/orders/preview");
  expect((await friend.post("/orders", { confirmation_id: preview.body.confirmation_id })).status).toBeGreaterThanOrEqual(400);
  const placed = await host.post("/orders", { confirmation_id: preview.body.confirmation_id });
  expect(placed.body).toMatchObject({ placed: true, order: { total_amount: plain.price * 3 } });
});

it("keeps the diet and allergy rules of both the friend and the host", async () => {
  const [host, friend] = [await person({ allergens: ["peanut"] }), await person({ diet: "nonveg" })];
  const group = await startedBy(host);
  for (const dish of [peanut, meat]) {
    const res = await friend.post(`${group}/items`, { dish_id: dish.id, quantity: 1 });
    expect(res.body.error).toBe("HOST_RULES");
    expect(res.body.message).not.toMatch(/peanut\b.*allerg|vegetarian/i);
  }
  const allergic = await person({ allergens: ["peanut"] });
  const openHost = await person({ diet: "nonveg" });
  const second = await startedBy(openHost);
  expect((await allergic.post(`${second}/items`, { dish_id: peanut.id, quantity: 1 })).body.error).toBe("ALLERGEN_VIOLATION");

  const shown = (await friend.get(`${group}/menu`)).body.dishes as Array<{ veg_type: string; allergens: string[] }>;
  expect(shown.length).toBeGreaterThan(0);
  expect(shown.every((d) => d.veg_type === "veg" && !d.allergens.includes("peanut"))).toBe(true);
});

it("leaves out a dish that stopped fitting the host before the group was closed", async () => {
  const [host, friend] = [await person(), await person()];
  const group = await startedBy(host);
  await friend.post(`${group}/items`, { dish_id: plain.id, quantity: 1 });
  await friend.post(`${group}/items`, { dish_id: peanut.id, quantity: 1 });
  await request(base).patch("/api/profile").set(host.auth).send({ allergens: ["peanut"] });
  const closed = await host.post(`${group}/close`);
  expect(closed.body.left_out).toEqual([peanut.name]);
  expect(closed.body.cart.items).toHaveLength(1);
});

it("refuses wrong links, other restaurants, bad quantities and late changes", async () => {
  const [host, friend] = [await person(), await person()];
  const group = await startedBy(host);
  expect((await request(base).get(`/api${group}`)).status).toBe(401);
  expect((await friend.get("/groups/guess")).status).toBe(404);
  const [elsewhere] = (await conn.db.select().from(dishes)).filter((d) => d.restaurantId !== plain.restaurantId);
  expect((await friend.post(`${group}/items`, { dish_id: elsewhere!.id, quantity: 1 })).status).toBe(404);
  for (const quantity of [-1, 1.5, 51]) {
    expect((await friend.post(`${group}/items`, { dish_id: plain.id, quantity })).status).toBe(400);
  }
  expect((await host.post(`${group}/close`)).body.error).toBe("GROUP_EMPTY");

  await friend.post(`${group}/items`, { dish_id: plain.id, quantity: 1 });
  await conn.db
    .update(groupOrders)
    .set({ closesAt: new Date(Date.now() - 1000) })
    .where(eq(groupOrders.code, group.split("/")[2]!));
  expect((await friend.post(`${group}/items`, { dish_id: plain.id, quantity: 2 })).body.error).toBe("GROUP_CLOSED");
  const closes = await Promise.all(Array.from({ length: 5 }, () => host.post(`${group}/close`)));
  expect(closes.filter((r) => r.status === 200)).toHaveLength(1);
});

it("pushes a friend's dish to the host's open page", async () => {
  const [host, friend] = [await person(), await person()];
  const group = await startedBy(host);
  const page = await fetch(`${base}/api${group}/stream`, { headers: host.auth });
  const reader = page.body!.pipeThrough(new TextDecoderStream()).getReader();
  expect((await reader.read()).value).toContain('"people":[]');
  await friend.post(`${group}/items`, { dish_id: plain.id, quantity: 4 });
  expect((await reader.read()).value).toContain('"quantity":4');
  await reader.cancel();
});

it("tells pages open on the old group link when the host starts a new group", async () => {
  const [host, friend] = [await person(), await person()];
  const oldGroup = await startedBy(host);
  const page = await fetch(`${base}/api${oldGroup}/stream`, { headers: friend.auth });
  const reader = page.body!.pipeThrough(new TextDecoderStream()).getReader();
  expect((await reader.read()).value).toContain('"status":"open"');
  const nextGroup = await startedBy(host);
  expect(nextGroup).not.toBe(oldGroup);
  expect((await reader.read()).value).toContain('"status":"closed"');
  await reader.cancel();
});
