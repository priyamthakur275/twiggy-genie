import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };

describe("Phase 3 regressions", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testEnv.TEST_DATABASE_URL);
    conn = createDbConnection(testEnv.TEST_DATABASE_URL);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, testEnv);
  });

  afterAll(() => conn.close());

  async function rpc(token: string, method: string, params: object) {
    const res = await request(app)
      .post("/mcp")
      .set("Authorization", `Bearer ${token}`)
      .set("Accept", "application/json, text/event-stream")
      .send({ jsonrpc: "2.0", id: 1, method, params });
    const line = res.text.split("\n").find((l) => l.startsWith("data: "));
    return JSON.parse(line ? line.slice(6) : res.text).result;
  }

  async function newToken(city = "Bengaluru") {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "nonveg", allergens: [], city, budget: 5000 });
    return res.body.token as string;
  }

  const tool = async (token: string, name: string, args: object = {}) =>
    (await rpc(token, "tools/call", { name, arguments: args })).structuredContent;

  it("answers GET /mcp with an error, not a crash, when the database is down", async () => {
    const broken = createDbConnection(testEnv.TEST_DATABASE_URL);
    await broken.close();
    const res = await request(createApp(broken.db, testEnv))
      .get("/mcp")
      .set("Authorization", "Bearer twg_any")
      .timeout(2000);
    expect(res.status).toBe(500);
  });

  it("keeps the exact quantity when 'set' is sent several times at once", async () => {
    for (let round = 0; round < 5; round++) {
      const token = await newToken();
      const args = { dish_id: "D0001", quantity: 2, mode: "set" };
      await Promise.all(Array.from({ length: 5 }, () => tool(token, "add_to_cart", args)));
      expect((await tool(token, "view_cart")).items[0].quantity).toBe(2);
    }
  });

  it("returns only dishes that match, whatever the restaurant is called", async () => {
    const found = await tool(await newToken(), "search_restaurants", { query: "dosa", limit: 20 });
    const names = found.restaurants.flatMap((r: { dishes: { name: string }[] }) =>
      r.dishes.map((d) => d.name)
    );
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name: string) => !name.includes("Dosa"))).toEqual([]);
  });

  it("still finds a restaurant by its full name", async () => {
    const found = await tool(await newToken(), "search_restaurants", { query: "Dosa Junction 7" });
    expect(found.restaurants.map((r: { restaurant_id: string }) => r.restaurant_id)).toEqual(["R007"]);
  });

  it("tells every client how to order safely", async () => {
    const init = await rpc(await newToken(), "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "test", version: "1" },
    });
    expect(init.instructions).toContain("wait for the user's clear yes");
  });
});
