import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const };

describe("Deployment smoke — SPA static serving & route boundaries", () => {
  let conn: DbConnection;
  let app: ReturnType<typeof createApp>;

  beforeAll(async () => {
    await runMigrations(testEnv.TEST_DATABASE_URL);
    conn = createDbConnection(testEnv.TEST_DATABASE_URL);
    await seedDataset(conn.db, getActiveDataDir());
    app = createApp(conn.db, { ...testEnv, DATABASE_URL: testEnv.TEST_DATABASE_URL });
  });

  afterAll(() => conn.close());

  it("serves built React SPA HTML on / while keeping /api 404 JSON and /mcp 401", async () => {
    const root = await request(app).get("/");
    expect(root.status).toBe(200);
    expect(root.headers["content-type"]).toContain("text/html");
    expect(root.text).toContain("Twiggy Genie");

    const spaRoute = await request(app).get("/orders/ORD-ABC123");
    expect(spaRoute.status).toBe(200);
    expect(spaRoute.headers["content-type"]).toContain("text/html");

    const apiMissing = await request(app).get("/api/does-not-exist");
    expect(apiMissing.status).toBe(404);
    expect(apiMissing.body.error).toBe("NOT_FOUND");

    const mcpNoAuth = await request(app).post("/mcp").send({});
    expect(mcpNoAuth.status).toBe(401);
  });
});
