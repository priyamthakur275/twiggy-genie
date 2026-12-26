import type { Express } from "express";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { and, eq, ne } from "drizzle-orm";
import { quotaRestMs, resolveLanguageModel, withBackup } from "../src/agent/provider.js";
import { buildGenieSystemPrompt } from "../src/agent/prompt.js";
import { createApp } from "../src/app.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { restaurants } from "../src/db/schema.js";
import { cityWeather, cityWeatherSoon } from "../src/weather.js";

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

async function getMenu(restaurant_id: string) {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
  const res = await request(app)
    .post("/mcp")
    .set({ Authorization: `Bearer ${body.token}`, Accept: "application/json, text/event-stream" })
    .send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "get_menu", arguments: { restaurant_id } } });
  const text = res.text.match(/^data: (.*)$/m)?.[1] ?? res.text;
  return JSON.parse(text).result as { isError?: boolean; structuredContent?: { restaurant: { restaurant_id: string } } };
}

it("get_menu finds a restaurant by its name, but only in the user's city", async () => {
  const [here] = await conn.db.select().from(restaurants).where(eq(restaurants.city, "Bengaluru")).limit(1);
  for (const name of [here!.id, here!.name, ` ${here!.name.toUpperCase()} `]) {
    expect((await getMenu(name)).structuredContent?.restaurant.restaurant_id).toBe(here!.id);
  }
  const names = new Set((await conn.db.select().from(restaurants).where(eq(restaurants.city, "Bengaluru"))).map((r) => r.name));
  const elsewhere = (await conn.db.select().from(restaurants).where(and(ne(restaurants.city, "Bengaluru")))).find((r) => !names.has(r.name));
  expect((await getMenu(elsewhere!.name)).isError).toBe(true);
  expect((await getMenu("%")).isError).toBe(true);
});

const prompt = [{ role: "user" as const, content: [{ type: "text" as const, text: "hi" }] }];
const chunks: LanguageModelV4StreamPart[] = [
  { type: "text-start", id: "t" },
  { type: "text-delta", id: "t", delta: "hi" },
  { type: "text-end", id: "t" },
];
const silent = () => new Promise<never>(() => {});

it("does not wait on a silent backup, and gives the main model one last try", async () => {
  let calls = 0;
  const main = new MockLanguageModelV4({
    doStream: () => (++calls === 1 ? silent() : Promise.resolve({ stream: simulateReadableStream({ chunks }) })),
  });
  const backup = new MockLanguageModelV4({ doStream: silent });
  const reader = (await withBackup(main, backup, 30).doStream({ prompt })).stream.getReader();
  expect((await reader.read()).value).toEqual(chunks[0]);
  expect([main.doStreamCalls.length, backup.doStreamCalls.length]).toEqual([2, 1]);
});

it("stops after three tries when nothing answers", async () => {
  const [main, backup] = [new MockLanguageModelV4({ doStream: silent }), new MockLanguageModelV4({ doStream: silent })];
  await expect(withBackup(main, backup, 20).doStream({ prompt })).rejects.toThrow("did not start answering");
  expect([main.doStreamCalls.length, backup.doStreamCalls.length]).toEqual([2, 1]);
});

const asFetch = (f: (url: string) => Promise<Response>) => vi.fn(f) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
const openMeteo = { current: { temperature_2m: 21.6, precipitation: 0.4 } };
const metNorway = {
  properties: {
    timeseries: [{ data: { instant: { details: { air_temperature: 33.2 } }, next_1_hours: { details: { precipitation_amount: 0 } } } }],
  },
};

it("reads the weather once per city", async () => {
  const good = asFetch(async () => Response.json(openMeteo));
  for (let i = 0; i < 3; i++) {
    expect(await cityWeather("Pune", good)).toMatchObject({ temperature_c: 22, raining: true, source: { name: "Open-Meteo" } });
  }
  expect(good).toHaveBeenCalledTimes(1);
});

it("asks the second weather service when the first refuses", async () => {
  const limited = asFetch(async (url) => (url.includes("open-meteo") ? new Response("", { status: 429 }) : Response.json(metNorway)));
  expect(await cityWeather("Mumbai", limited)).toMatchObject({ temperature_c: 33, raining: false, source: { name: "MET Norway" } });
});

it("carries on without the weather when both services fail, and tries again later", async () => {
  const now = Date.now();
  const down = asFetch(async () => Promise.reject(new Error("offline")));
  expect(await cityWeather("Chennai", down, now)).toBeNull();
  expect(await cityWeather("Chennai", down, now + 60_000)).toBeNull();
  expect(down).toHaveBeenCalledTimes(2);
  expect(await cityWeather("Chennai", asFetch(async () => Response.json(openMeteo)), now + 6 * 60_000)).not.toBeNull();
});

it("does not keep Genie waiting for slow weather, but has it for the next message", async () => {
  const slow = asFetch(() => new Promise((resolve) => setTimeout(() => resolve(Response.json(openMeteo)), 80)));
  expect(await cityWeatherSoon("Hyderabad", 10, slow)).toBeNull();
  await new Promise((resolve) => setTimeout(resolve, 120));
  expect(await cityWeatherSoon("Hyderabad", 10, slow)).toMatchObject({ temperature_c: 22 });
  expect(slow).toHaveBeenCalledTimes(1);
});

it("tells Genie plainly when the weather is not known", () => {
  const profile = { city: "Pune", diet: "veg", allergens: [], default_budget: 500, address: "FC Road", location_is_estimated: false } as never;
  const text = (w: Parameters<typeof buildGenieSystemPrompt>[4]) => buildGenieSystemPrompt(profile, undefined, [], new Date(), w);
  expect(text({ temperature_c: 22, raining: true, source: { name: "", url: "" } })).toContain("Weather in Pune now: 22°C, raining");
  expect(text(null)).toContain("Weather in Pune now: NOT KNOWN");
});

it("does not offer a dessert shop called Biryani Express to someone who wants biryani", async () => {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
  const search = async (query: string) =>
    (await request(app).get("/api/restaurants").query({ query }).set("Authorization", `Bearer ${body.token}`)).body.restaurants as Array<{ name: string; matching_dishes: Array<{ name: string }> }>;
  for (const query of ["biryani", "biriyani", "बिरयानी"]) {
    for (const r of await search(query)) expect(r.matching_dishes.every((d) => d.name.includes("Biryani")), `${query}: ${r.name}`).toBe(true);
  }
  expect((await search("Biryani Express 31")).map((r) => r.name)).toEqual(["Biryani Express 31"]);
});

it("stops when the user stops: no later tool runs, and the chat says so", async () => {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
  const auth = { Authorization: `Bearer ${body.token}` };
  const [dish] = (await request(app).get("/api/restaurants").query({ query: "dosa" }).set(auth)).body.restaurants[0].matching_dishes;
  const usage = { inputTokens: { total: 1 }, outputTokens: { total: 1 } } as never;
  // It starts to answer, waits until it is stopped, and then still tries to fill the cart.
  const model = new MockLanguageModelV4({
    doStream: async ({ abortSignal }) => ({
      stream: new ReadableStream<LanguageModelV4StreamPart>({
        start(out) {
          chunks.forEach((c) => out.enqueue(c));
          abortSignal!.addEventListener("abort", () => {
            out.enqueue({ type: "tool-call", toolCallId: "late", toolName: "add_to_cart", input: JSON.stringify({ dish_id: dish.dish_id, quantity: 1 }) });
            out.enqueue({ type: "finish", finishReason: { unified: "tool-calls", raw: "x" }, usage });
            out.close();
          });
        },
      }),
    }),
  });
  const server = createApp(conn.db, testEnv, { modelOverride: model }).listen(0);
  try {
    const { port } = server.address() as { port: number };
    const stop = new AbortController();
    const res = await fetch(`http://127.0.0.1:${port}/api/chat`, {
      method: "POST",
      headers: { ...auth, "Content-Type": "application/json" },
      body: JSON.stringify({ message: "add a dosa" }),
      signal: stop.signal,
    });
    const reader = res.body!.getReader();
    let seen = "";
    while (!seen.includes("event: text")) seen += new TextDecoder().decode((await reader.read()).value);
    stop.abort();

    const { sessions } = (await request(app).get("/api/chat/sessions").set(auth)).body;
    await vi.waitFor(async () => {
      const { messages } = (await request(app).get(`/api/chat/sessions/${sessions[0].id}`).set(auth)).body;
      expect(messages.at(-1).content).toContain("You stopped this reply. No order was placed.");
    }, 5000);
    expect((await request(app).get("/api/cart").set(auth)).body.items).toEqual([]);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});

it("says why a cart from another city cannot be ordered", async () => {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
  const auth = { Authorization: `Bearer ${body.token}` };
  const [dish] = (await request(app).get("/api/restaurants").query({ query: "dosa" }).set(auth)).body.restaurants[0].matching_dishes;
  await request(app).post("/api/cart/items").set(auth).send({ dish_id: dish.dish_id, quantity: 1 });
  await request(app).patch("/api/profile").set(auth).send({ city: "Delhi", address: "Saket" });
  const { safety_receipt } = (await request(app).get("/api/cart").set(auth)).body;
  expect(safety_receipt.eligible).toBe(false);
  expect(safety_receipt.checks.find((c: { key: string }) => c.key === "address")).toMatchObject({ passed: false, detail: expect.stringContaining("your address is in Delhi") });
});

it("offers real, safe dishes within the same limits when nothing matches", async () => {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "nonveg", allergens: ["shellfish"], city: "Mumbai", budget: 500 });
  const search = async (args: object) => {
    const res = await request(app)
      .post("/mcp")
      .set({ Authorization: `Bearer ${body.token}`, Accept: "application/json, text/event-stream" })
      .send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_restaurants", arguments: args } });
    return JSON.parse(res.text.match(/^data: (.*)$/m)?.[1] ?? res.text).result.structuredContent;
  };
  const none = await search({ query: "prawn curry", max_price: 300 });
  expect(none.restaurants).toEqual([]);
  expect(none.alternatives.length).toBeGreaterThan(0);
  for (const { dishes } of none.alternatives) {
    expect(dishes[0].allergens).not.toContain("shellfish");
    expect(dishes[0].price).toBeLessThanOrEqual(300);
  }
  expect((await search({ query: "chicken" })).alternatives).toEqual([]);
});

it("searches for a dish that an assistant sent as the cuisine", async () => {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const search = async (args: object) => {
    const res = await request(app)
      .post("/mcp")
      .set({ Authorization: `Bearer ${body.token}`, Accept: "application/json, text/event-stream" })
      .send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_restaurants", arguments: args } });
    return JSON.parse(res.text.match(/^data: (.*)$/m)?.[1] ?? res.text).result.structuredContent;
  };
  const names = (found: { restaurants: { dishes: { name: string }[] }[] }) => found.restaurants.flatMap((r) => r.dishes.map((d) => d.name));
  const asCuisine = await search({ cuisine: "Dosa" });
  expect(names(asCuisine).length).toBeGreaterThan(0);
  expect(names(asCuisine).every((name) => /dosa/i.test(name))).toBe(true);
  expect(names(asCuisine)).toEqual(names(await search({ query: "Dosa" })));
  expect(names(await search({ cuisine: "Dosa", query: "mysore" })).every((name) => /mysore.*dosa/i.test(name))).toBe(true);
  // A real cuisine stays a cuisine, and food that nobody sells still finds nothing.
  expect((await search({ cuisine: "south indian" })).applied_filters.cuisine).toBe("south indian");
  expect((await search({ cuisine: "Italian" })).restaurants).toEqual([]);
});

// Live on 26 December: "Something spicy under ₹300 that arrives in 30 minutes" was searched as the word "spicy" and found nothing.
it("finds spicy dishes and lunch when an assistant searches for those words", async () => {
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 1500 });
  const search = async (args: object) => {
    const res = await request(app)
      .post("/mcp")
      .set({ Authorization: `Bearer ${body.token}`, Accept: "application/json, text/event-stream" })
      .send({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "search_restaurants", arguments: args } });
    return JSON.parse(res.text.match(/^data: (.*)$/m)?.[1] ?? res.text).result.structuredContent;
  };
  type Dish = { name: string; spice_level: number; price: number; eta_minutes: number; allergens: string[]; veg_type: string };
  const dishesOf = (found: { restaurants: { dishes: Dish[] }[] }) => found.restaurants.flatMap((r) => r.dishes);

  const asked = await search({ query: "spicy", city: "Bengaluru", spice_min: 3, max_eta_minutes: 30, max_price: 300, diet: "veg" });
  expect(dishesOf(asked).length).toBeGreaterThan(0);
  for (const d of dishesOf(asked)) {
    expect(d.spice_level).toBeGreaterThanOrEqual(3);
    expect(d.price).toBeLessThanOrEqual(300);
    expect(d.eta_minutes).toBeLessThanOrEqual(30);
    expect(d.veg_type).toBe("veg");
    expect(d.allergens).not.toContain("peanut");
  }
  // The word alone sets the level, and a level that was sent wins over the word.
  const word = await search({ query: "spicy paneer" });
  expect(word.applied_filters).toMatchObject({ query: "paneer", spice_min: 3 });
  expect(dishesOf(word).every((d) => d.spice_level >= 3 && /paneer/i.test(d.name))).toBe(true);
  expect(dishesOf(await search({ query: "not spicy" })).every((d) => d.spice_level <= 2)).toBe(true);
  expect((await search({ query: "spicy", spice_min: 5 })).applied_filters.spice_min).toBe(5);

  const lunch = await search({ query: "filling lunch", max_price: 250 });
  expect(dishesOf(lunch).length).toBeGreaterThan(0);
  expect(dishesOf(lunch).every((d) => d.price <= 250)).toBe(true);
  expect(lunch.applied_filters.query).toBeNull();
  // Food that nobody sells still finds nothing.
  expect((await search({ query: "spicy pizza" })).restaurants).toEqual([]);
});

const named = (modelId: string, doStream: () => Promise<never> | Promise<{ stream: ReadableStream<LanguageModelV4StreamPart> }>) => new MockLanguageModelV4({ modelId, doStream });
const answers = () => Promise.resolve({ stream: simulateReadableStream({ chunks }) });

it("does not keep asking a model that is out of quota for the day", async () => {
  const main = named("main", () => Promise.reject(new Error("429 quota exceeded: GenerateRequestsPerDay")));
  const backup = named("backup", answers);
  const resting = new Map<string, number>();
  for (let i = 0; i < 3; i++) await withBackup(main, backup, 50, resting).doStream({ prompt });
  expect([main.doStreamCalls.length, backup.doStreamCalls.length]).toEqual([1, 3]);
});

it("waits for a short quota pause, and gives up at once when the wait is long", async () => {
  let calls = 0;
  const main = named("main", () => Promise.reject(new Error("429 per day")));
  const busy = named("backup", () => (++calls === 1 ? Promise.reject(new Error("429. Please retry in 0.05s.")) : answers()));
  await withBackup(main, busy, 50).doStream({ prompt });
  expect([main.doStreamCalls.length, busy.doStreamCalls.length]).toEqual([1, 2]);

  const empty = named("backup", () => Promise.reject(new Error("429 per day")));
  const started = Date.now();
  await expect(withBackup(main, empty, 50).doStream({ prompt })).rejects.toThrow("429");
  expect(Date.now() - started).toBeLessThan(1000);
});

it("reads the pause that Google asks for", () => {
  expect(quotaRestMs(new Error("Please retry in 12.5s."))).toBe(12_750);
  expect(quotaRestMs(new Error("GenerateRequestsPerDayPerProjectPerModel, retry in 3s"))).toBe(900_000);
  expect(quotaRestMs(new Error("429"))).toBe(20_000);
});

it("goes down the list of backups, and skips one that Google has retired", async () => {
  const main = named("main", () => Promise.reject(new Error("429 per day")));
  const retired = named("retired", () => Promise.reject(new Error("404 model not found")));
  const works = named("works", answers);
  const reader = (await withBackup(main, [retired, works], 50).doStream({ prompt })).stream.getReader();
  expect((await reader.read()).value).toEqual({ type: "response-metadata", modelId: "works" });
  expect([main, retired, works].map((m) => m.doStreamCalls.length)).toEqual([1, 1, 1]);
});

it("reads several backup models from AI_BACKUP_MODEL", () => {
  const model = (AI_BACKUP_MODEL: string) =>
    resolveLanguageModel({ ...testEnv, AI_PROVIDER: "google", GOOGLE_GENERATIVE_AI_API_KEY: "x", AI_MODEL: "a", AI_BACKUP_MODEL });
  for (const list of ["", "a", " b , c,, a ", "b"]) expect((model(list) as { modelId: string }).modelId).toBe("a");
});

it("does not hide a rejected API key behind the backups", async () => {
  const main = named("main", () => Promise.reject(new Error("401 api key not valid")));
  const backup = named("backup", answers);
  await expect(withBackup(main, [backup], 50).doStream({ prompt })).rejects.toThrow("401");
  expect(backup.doStreamCalls).toHaveLength(0);
});
