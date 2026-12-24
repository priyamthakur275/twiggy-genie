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

it("refuses reserved token labels regardless of case or surrounding spaces", async () => {
  const call = await person();
  const reserved = [
    "session-login",
    "session-signup",
    "session-guest",
    "session-custom",
    "SESSION-LOGIN",
    "  Session-Login ",
    "eval-token",
    "  Eval-Token  ",
  ];
  for (const label of reserved) {
    const res = await request(app)
      .post("/api/auth/tokens")
      .set("Authorization", `Bearer ${await (async () => {
        const { body } = await request(app)
          .post("/api/auth/signup")
          .send({ name: "Asha", email: `reserved-${Date.now()}-${++people}@example.com`, password: "Testing!2026x", city: "Bengaluru", diet: "veg", allergens: [], default_budget: 500 });
        return body.token;
      })()}`)
      .send({ label });
    expect(res.status, `label=${JSON.stringify(label)}`).toBe(400);
  }
  expect((await call("get", "/auth/tokens")).body.tokens).toEqual([]);
});

it("blocks assistant tokens from creating, listing or cancelling tokens with 403 LOGIN_REQUIRED", async () => {
  const call = await person();
  const { token: assistantToken } = (await call("post", "/auth/tokens")).body;
  const { id } = (await call("get", "/auth/tokens")).body.tokens[0];

  const createRes = await call("post", "/auth/tokens", assistantToken);
  expect(createRes.status).toBe(403);
  expect(createRes.body.error).toBe("LOGIN_REQUIRED");
  expect(createRes.body.message.toLowerCase()).toContain("website");

  const listRes = await call("get", "/auth/tokens", assistantToken);
  expect(listRes.status).toBe(403);
  expect(listRes.body.error).toBe("LOGIN_REQUIRED");
  expect(listRes.body.message.toLowerCase()).toContain("website");

  const deleteRes = await call("delete", `/auth/tokens/${id}`, assistantToken);
  expect(deleteRes.status).toBe(403);
  expect(deleteRes.body.error).toBe("LOGIN_REQUIRED");
  expect(deleteRes.body.message.toLowerCase()).toContain("website");

  // Still works on normal API routes
  await call("get", "/cart", assistantToken).expect(200);
});

it("still allows an eval token to create, list and cancel assistant tokens", async () => {
  const { body: evalAuth } = await request(app)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 })
    .expect(200);
  const evalToken: string = evalAuth.token;

  expect((await request(app).get("/api/auth/tokens").set("Authorization", `Bearer ${evalToken}`)).body.tokens).toEqual([]);
  const created = await request(app)
    .post("/api/auth/tokens")
    .set("Authorization", `Bearer ${evalToken}`)
    .send({ label: "MCP client", expires_in_days: 7 })
    .expect(201);
  expect(created.body.token).toMatch(/^twg_/);

  const list = await request(app).get("/api/auth/tokens").set("Authorization", `Bearer ${evalToken}`).expect(200);
  expect(list.body.tokens).toHaveLength(1);
  const id = list.body.tokens[0].id;

  await request(app).delete(`/api/auth/tokens/${id}`).set("Authorization", `Bearer ${evalToken}`).expect(200);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${created.body.token}`).expect(401);
});

it("allows at most 10 working assistant tokens per user and returns 409 on the 11th", async () => {
  const call = await person();
  const created: Array<{ id: string; token: string }> = [];
  for (let i = 1; i <= 10; i++) {
    const res = await call("post", "/auth/tokens").expect(201);
    created.push(res.body);
  }
  const eleventh = await call("post", "/auth/tokens");
  expect(eleventh.status).toBe(409);
  expect(eleventh.body.message).toMatch(/10/);

  const list = await call("get", "/auth/tokens").expect(200);
  expect(list.body.tokens).toHaveLength(10);

  // Cancelling one frees a slot
  await call("delete", `/auth/tokens/${list.body.tokens[0].id}`).expect(200);
  await call("post", "/auth/tokens").expect(201);
});

it("logout still ends only its own login token and leaves other logins and assistant tokens working", async () => {
  const email = `logout-scope-${Date.now()}-${++people}@example.com`;
  const signup = await request(app)
    .post("/api/auth/signup")
    .send({ name: "Asha", email, password: "Testing!2026x", city: "Bengaluru", diet: "veg", allergens: [], default_budget: 500 })
    .expect(201);
  const login = await request(app)
    .post("/api/auth/login")
    .send({ email, password: "Testing!2026x" })
    .expect(200);
  const assistant = await request(app)
    .post("/api/auth/tokens")
    .set("Authorization", `Bearer ${login.body.token}`)
    .send({ label: "Desktop" })
    .expect(201);

  await request(app).post("/api/auth/logout").set("Authorization", `Bearer ${login.body.token}`).expect(200);

  await request(app).get("/api/cart").set("Authorization", `Bearer ${login.body.token}`).expect(401);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${signup.body.token}`).expect(200);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${assistant.body.token}`).expect(200);
});

it("does not let an assistant's token change the diet or the allergies", async () => {
  const call = await person();
  const { token } = (await call("post", "/auth/tokens")).body;
  const change = (as: string) =>
    request(app).patch("/api/profile").set("Authorization", `Bearer ${as}`).send({ allergens: [], diet: "nonveg" });
  const refused = await change(token);
  expect(refused.status).toBe(403);
  expect(refused.body.error).toBe("LOGIN_REQUIRED");
  expect((await call("get", "/auth/me")).body.profile.diet).toBe("veg");

  // The contest's own test users have no other login.
  const { body } = await request(app).post("/api/eval/token").send({ diet: "veg", allergens: ["peanut"], city: "Pune", budget: 400 });
  await change(body.token).expect(200);
});
