import type { Express } from "express";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { and, eq, ne } from "drizzle-orm";
import { withBackup } from "../src/agent/provider.js";
import { buildGenieSystemPrompt } from "../src/agent/prompt.js";
import { createApp } from "../src/app.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { restaurants } from "../src/db/schema.js";
import { cityWeather } from "../src/weather.js";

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

it("reads the weather once per city, and carries on without it when the service fails", async () => {
  const good = vi.fn(async (_url: string) => Response.json({ current: { temperature_2m: 21.6, precipitation: 0.4 } }));
  const now = Date.now();
  for (let i = 0; i < 3; i++) {
    expect(await cityWeather("Pune", good as unknown as typeof fetch, now)).toEqual({ temperature_c: 22, raining: true });
  }
  expect(good).toHaveBeenCalledTimes(1);

  const down = vi.fn(async () => Promise.reject(new Error("offline")));
  expect(await cityWeather("Chennai", down as unknown as typeof fetch, now)).toBeNull();
  expect(await cityWeather("Chennai", down as unknown as typeof fetch, now + 60_000)).toBeNull();
  expect(down).toHaveBeenCalledTimes(1);
  await cityWeather("Chennai", good as unknown as typeof fetch, now + 6 * 60_000);
  expect(good).toHaveBeenCalledTimes(2);
});

it("tells Genie about the weather only when it is known", () => {
  const profile = { city: "Pune", diet: "veg", allergens: [], default_budget: 500, address: "FC Road", location_is_estimated: false } as never;
  const text = (w: Parameters<typeof buildGenieSystemPrompt>[4]) => buildGenieSystemPrompt(profile, undefined, [], new Date(), w);
  expect(text({ temperature_c: 22, raining: true })).toContain("Weather in Pune now: 22°C, raining");
  expect(text(null)).not.toContain("Weather in Pune now");
});
