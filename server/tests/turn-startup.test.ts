import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { setTimeout as sleep } from "node:timers/promises";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import * as habits from "../src/agent/habits.js";
import * as weather from "../src/weather.js";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
};

function okStream(): { stream: ReadableStream<LanguageModelV4StreamPart> } {
  return {
    stream: simulateReadableStream({
      chunks: [
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", delta: "Ready." },
        { type: "text-end", id: "t1" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 4, noCache: 4, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 2, text: 2, reasoning: 0 },
          },
        },
      ],
    }),
  };
}

let conn: DbConnection;
let server: Server;
let base: string;
let token: string;
let firstModelCallAt = 0;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  const model = new MockLanguageModelV4({
    doStream: async () => {
      firstModelCallAt = performance.now();
      return okStream();
    },
  });
  server = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride: model }).listen(0, "127.0.0.1", () => resolve(s));
  });
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const res = await request(base)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  token = res.body.token;
});

afterAll(async () => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  server.close();
  await conn.close();
});

describe("turn startup parallelism", () => {
  it("fetches usual dishes and weather together instead of waiting for one before the other", async () => {
    let weatherStartedAt = 0;
    let weatherEndedAt = 0;
    let usualsStartedAt = 0;
    let usualsEndedAt = 0;
    const weatherSpy = vi.spyOn(weather, "cityWeatherSoon").mockImplementation(async () => {
      weatherStartedAt = performance.now();
      await sleep(400);
      weatherEndedAt = performance.now();
      return {
        temperature_c: 26,
        raining: false,
        source: { name: "Open-Meteo", url: "https://open-meteo.com/" },
      };
    });
    const usualsSpy = vi.spyOn(habits, "findUsualDishes").mockImplementation(async () => {
      usualsStartedAt = performance.now();
      await sleep(300);
      usualsEndedAt = performance.now();
      return [];
    });

    const t0 = performance.now();
    const res = await request(base)
      .post("/api/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "suggest dinner" });
    expect(res.status).toBe(200);
    const startupMs = firstModelCallAt - t0;

    // Sequential would be >= 700 ms (300 + 400). Parallel overlaps both calls right away.
    expect(weatherStartedAt < usualsEndedAt && usualsStartedAt < weatherEndedAt).toBe(true);
    expect(Math.abs(weatherStartedAt - usualsStartedAt)).toBeLessThan(150);
    expect(startupMs).toBeLessThan(650);

    weatherSpy.mockRestore();
    usualsSpy.mockRestore();
  });

  it("still handles a failure in findUsualDishes without crashing", async () => {
    const usualsSpy = vi.spyOn(habits, "findUsualDishes").mockRejectedValue(new Error("db hiccup"));
    const weatherSpy = vi.spyOn(weather, "cityWeatherSoon").mockResolvedValue(null);

    const res = await request(base)
      .post("/api/chat")
      .set("Authorization", `Bearer ${token}`)
      .send({ message: "suggest lunch" });
    expect(res.status).toBe(200);
    expect(res.text).toContain("event: error");

    usualsSpy.mockRestore();
    weatherSpy.mockRestore();
  });
});
