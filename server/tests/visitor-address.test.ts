import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";

const testEnv = loadEnv();
let conn: DbConnection;
beforeAll(() => { conn = createDbConnection(testEnv.TEST_DATABASE_URL); });
afterAll(() => conn.close());

/** What is left of the login limit after an empty request, which changes nothing. */
const left = async (app: ReturnType<typeof createApp>, headers: Record<string, string>) =>
  Number((await request(app).post("/api/auth/login").set(headers).send({}).expect(400)).headers["ratelimit-remaining"]);

it("counts each visitor alone behind Render, where the last proxy is shared and can change", async () => {
  const app = createApp(conn.db, { ...testEnv, NODE_ENV: "production", TRUST_PROXY_HOPS: 1 });
  const visitor = (ip: string, proxy: string) => ({ "CF-Connecting-IP": ip, "X-Forwarded-For": `${ip}, ${proxy}` });
  expect(await left(app, visitor("198.51.100.7", "10.0.0.1"))).toBe(59);
  expect(await left(app, visitor("198.51.100.8", "10.0.0.1"))).toBe(59);
  expect(await left(app, visitor("198.51.100.7", "10.0.0.2"))).toBe(58);
  // One home has many IPv6 addresses. They count as one visitor.
  expect(await left(app, visitor("2001:db8:1:2::1", "10.0.0.1"))).toBe(59);
  expect(await left(app, visitor("2001:db8:1:2::ffff", "10.0.0.1"))).toBe(58);
  // Without a usable header, the old way still works.
  expect(await left(app, { "CF-Connecting-IP": "nonsense", "X-Forwarded-For": "198.51.100.9" })).toBe(59);
  expect(await left(app, { "X-Forwarded-For": "198.51.100.9" })).toBe(58);
});

it("ignores the header when no proxy is trusted", async () => {
  const app = createApp(conn.db, { ...testEnv, NODE_ENV: "production", TRUST_PROXY_HOPS: 0 });
  expect(await left(app, { "CF-Connecting-IP": "198.51.100.7" })).toBe(59);
  expect(await left(app, { "CF-Connecting-IP": "198.51.100.8" })).toBe(58);
});
