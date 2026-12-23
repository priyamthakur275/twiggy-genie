import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { MockLanguageModelV4 } from "ai/test";
import { afterAll, beforeAll, expect, it } from "vitest";
import { isYes, plainStepFor } from "../src/agent/without-ai.js";
import { createApp } from "../src/app.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
/** Every reply fails, as on a day when the free quota is used up. */
const noQuota = new MockLanguageModelV4({ doStream: async () => Promise.reject(new Error("429 quota exceeded per day")) });
let conn: DbConnection;
let server: Server;
let base: string;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  server = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride: noQuota }).listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  server.closeAllConnections();
  server.close();
  await conn.close();
});

async function person(budget = 500) {
  const { body } = await request(base).post("/api/eval/token").send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget });
  const auth = { Authorization: `Bearer ${body.token}` };
  const chat = async (message: string, extra: object = {}) => {
    const { text } = await request(base).post("/api/chat").set(auth).send({ message, ...extra });
    const events = [...text.matchAll(/^event: (.*)\ndata: (.*)$/gm)].map((m) => ({ event: m[1]!, data: JSON.parse(m[2]!) }));
    return {
      say: events.filter((e) => e.event === "text").map((e) => e.data.delta).join(""),
      error: events.find((e) => e.event === "error")?.data.code,
      tools: events.filter((e) => e.event === "tool_result").map((e) => e.data),
      session: events.find((e) => e.event === "session")!.data.session_id as string,
    };
  };
  const get = async (path: string) => (await request(base).get(`/api${path}`).set(auth)).body;
  const post = async (path: string, body2: object = {}) => (await request(base).post(`/api${path}`).set(auth).send(body2)).body;
  return { chat, get, post };
}

async function summary(p: Awaited<ReturnType<typeof person>>, quantity = 1) {
  const [dish] = (await p.get("/restaurants?query=dosa")).restaurants[0].matching_dishes;
  await p.post("/cart/items", { dish_id: dish.dish_id, quantity });
  return (await p.post("/orders/preview")).confirmation_id as string;
}

it("reads a plain request without AI, and never reads an order into it", async () => {
  const step = (m: string) => plainStepFor(conn.db, m);
  expect(await step("show me a dosa under 300")).toEqual({ tool: "search_restaurants", args: { query: "dosa", max_price: 300 } });
  expect(await step("something spicy under ₹300 in 30 minutes, no peanuts, I'm vegetarian")).toEqual({
    tool: "search_restaurants", args: { max_price: 300, max_eta_minutes: 30, spice_min: 3 },
  });
  expect(await step("kuch meetha chahiye, 150 ke andar")).toEqual({ tool: "search_restaurants", args: { query: "dessert", max_price: 150 } });
  expect(await step("मसाला डोसा")).toEqual({ tool: "search_restaurants", args: { query: "masala dosa" } });
  expect(await step("where is my order?")).toEqual({ tool: "track_order", args: {} });
  for (const m of ["yes, place the order", "hello", "that looks great!", "thank you"]) expect(await step(m), m).toBeNull();
});

it("shows real dishes when every AI model is out of quota, and still reports the error", async () => {
  const p = await person();
  const reply = await p.chat("show me a dosa under 300");
  expect(reply.say).toContain("My AI is busy right now, so I ran a plain search.");
  expect(reply.error).toBe("MODEL_QUOTA_EXCEEDED");
  const dishes = reply.tools[0].data.restaurants.flatMap((r: { dishes: object[] }) => r.dishes);
  expect(dishes.length).toBeGreaterThan(0);
  for (const d of dishes) expect(d).toMatchObject({ name: expect.stringContaining("Dosa"), price: expect.any(Number) });
  expect((await p.get(`/chat/sessions/${reply.session}`)).messages.at(-1).content).toBe(reply.say);
  expect((await p.get("/cart")).items).toEqual([]);
});

it("never places an order from typed words when there is no AI", async () => {
  const p = await person();
  await summary(p);
  await p.chat("yes, place the order");
  expect((await p.get("/orders")).orders).toEqual([]);
});

it("places the order from the button without any AI, once", async () => {
  const p = await person();
  const confirmation_id = await summary(p);
  const first = await p.chat("Yes, place this order.", { confirmation_id });
  expect([first.error, first.tools[0].name]).toEqual([undefined, "place_order"]);
  const { orders } = await p.get("/orders");
  expect(orders).toHaveLength(1);
  expect(first.say).toContain(orders[0].order_id);

  const again = await p.chat("Yes, place this order.", { confirmation_id });
  expect(again.say).toContain("Nothing was ordered.");
  expect((await p.get("/orders")).orders).toHaveLength(1);
});

it("asks for a second press above the budget, and refuses another person's button", async () => {
  const p = await person(100);
  const confirmation_id = await summary(p);
  expect((await (await person()).chat("Yes", { confirmation_id })).say).toContain("Nothing was ordered.");
  const first = await p.chat("Yes, place this order.", { confirmation_id });
  expect(first.say).toContain("Nothing is ordered yet.");
  expect((await p.get("/orders")).orders).toEqual([]);
  await p.chat("Yes, place this order.", { confirmation_id: first.tools[0].data.confirmation_id });
  expect((await p.get("/orders")).orders).toHaveLength(1);
});

it("tells a typed yes where to order from, and orders nothing", async () => {
  expect(["Yes, place the order.", "yes", "haan", "ok, confirm my order", "हाँ, ऑर्डर कर दो"].every(isYes)).toBe(true);
  expect(["yes, something spicy", "no", "", "...", "place", "okra", "order a dosa"].some(isYes)).toBe(false);
  const p = await person();
  await summary(p);
  const reply = await p.chat("Yes, place the order.");
  expect(reply.say).toMatch(/Nothing is ordered yet.*Review order/);
  expect(reply.tools).toEqual([]);
  expect((await p.get("/orders")).orders).toEqual([]);
});
