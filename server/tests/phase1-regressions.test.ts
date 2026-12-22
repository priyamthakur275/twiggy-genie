import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { sql } from "drizzle-orm";
import { loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const };

describe("Phase 1 regressions", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testEnv.TEST_DATABASE_URL);
    conn = createDbConnection(testEnv.TEST_DATABASE_URL);
    app = createApp(conn.db, {
      ...testEnv,
      CORS_ORIGINS: "https://ui.example",
      MCP_ALLOWED_ORIGINS: "http://localhost:6274",
    });
  });

  afterAll(() => conn.close());

  async function newUser(body: Record<string, unknown> = {}) {
    const res = await request(app)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Pune", ...body });
    expect(res.status).toBe(200);
    return `Bearer ${res.body.token}`;
  }

  it("survives the database closing an idle connection", async () => {
    // Without this listener Node exits the process on the next line of work.
    expect(conn.pool.listenerCount("error")).toBeGreaterThan(0);
    const [row] = (await conn.db.execute(sql`SELECT pg_backend_pid() AS pid`)).rows;
    const other = createDbConnection(testEnv.TEST_DATABASE_URL);
    await other.db.execute(sql`SELECT pg_terminate_backend(${row!.pid}::int)`);
    await other.close();
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect((await request(app).get("/api/health")).status).toBe(200);
  });

  it.each(["nuts", "Nut", " NUTS "])("treats %j as peanut and tree nut", async (word) => {
    const auth = await newUser({ allergens: [word] });
    const me = await request(app).get("/api/auth/me").set("Authorization", auth);
    expect(me.body.profile.allergens.sort()).toEqual(["peanut", "tree_nut"]);
  });

  it("moves the coordinates when only the address changes", async () => {
    const auth = await newUser({ address: "Old home", lat: 18.4, lng: 73.7 });
    const res = await request(app)
      .patch("/api/profile")
      .set("Authorization", auth)
      .send({ address: "New home" });
    expect(res.body.profile.lat).not.toBe(18.4);
    expect(res.body.profile.location_is_estimated).toBe(true);
  });

  it.each([
    ["/api/health", "https://ui.example", true],
    ["/api/health", "https://twiggy.example", true], // same host as the server
    ["/api/health", "https://evil.example", false],
    ["/mcp", "http://localhost:6274", true],
    ["/mcp", "https://evil.example", false],
  ])("%s from %s: allowed = %s", async (path, origin, allowed) => {
    const res = await request(app).get(path).set("Origin", origin).set("Host", "twiggy.example");
    expect(res.status === 403).toBe(!allowed);
  });
});
