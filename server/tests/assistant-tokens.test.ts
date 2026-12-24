import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { loadEnv } from "../src/config/env.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
let conn: DbConnection;
let app: Express;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  app = createApp(conn.db, testEnv);
});
afterAll(() => conn.close());

let people = 0;
async function person() {
  const { body } = await request(app)
    .post("/api/auth/signup")
    .send({ name: "Asha", email: `tokens-${Date.now()}-${++people}@example.com`, password: "Testing!2026x", city: "Bengaluru", diet: "veg", allergens: [], default_budget: 500 });
  return (method: "get" | "post" | "delete", path: string, token: string = body.token) =>
    request(app)[method](`/api${path}`).set("Authorization", `Bearer ${token}`).send();
}

it("lists the tokens for assistants, without the secret and without the website login", async () => {
  const call = await person();
  expect((await call("get", "/auth/tokens")).body).toEqual({ tokens: [] });
  const { token } = (await call("post", "/auth/tokens")).body;
  const list = await call("get", "/auth/tokens");
  expect(list.body.tokens).toHaveLength(1);
  expect(JSON.stringify(list.body)).not.toContain(token);
  expect(JSON.stringify(list.body)).not.toContain(token.slice(0, 10));
});

it("cancels a token at once, and the website login keeps working", async () => {
  const call = await person();
  const { token } = (await call("post", "/auth/tokens")).body;
  await call("get", "/cart", token).expect(200);
  const { id } = (await call("get", "/auth/tokens")).body.tokens[0];
  expect((await call("delete", `/auth/tokens/${id}`)).body).toEqual({ tokens: [] });
  await call("get", "/cart", token).expect(401);
  await request(app).post("/mcp").set("Authorization", `Bearer ${token}`).set("Accept", "application/json, text/event-stream")
    .send({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }).expect(401);
  await call("get", "/cart").expect(200);
  await call("delete", `/auth/tokens/${id}`).expect(404);
});

it("never lists or cancels another person's token", async () => {
  const [one, other] = [await person(), await person()];
  const { token } = (await one("post", "/auth/tokens")).body;
  const { id } = (await one("get", "/auth/tokens")).body.tokens[0];
  expect((await other("get", "/auth/tokens")).body.tokens).toEqual([]);
  await other("delete", `/auth/tokens/${id}`).expect(404);
  await other("delete", "/auth/tokens/not-an-id").expect(404);
  await one("get", "/cart", token).expect(200);
  await request(app).get("/api/auth/tokens").expect(401);
});
