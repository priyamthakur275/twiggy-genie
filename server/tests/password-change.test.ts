import type { Express } from "express";
import request from "supertest";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { DEMO_ACCOUNT, seedDataset } from "../src/db/seed.js";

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

let seq = 0;
async function signupNormal(password = "OldPass!2026") {
  const email = `pw-${Date.now()}-${++seq}@example.com`;
  const res = await request(app)
    .post("/api/auth/signup")
    .send({
      name: "Priya",
      email,
      password,
      city: "Bengaluru",
      diet: "veg",
      allergens: [],
      default_budget: 500,
    })
    .expect(201);
  return { email, token: res.body.token as string, userId: res.body.user.id as string };
}

it("rejects wrong current password with 400 and changes nothing", async () => {
  const user = await signupNormal("OldPass!2026");
  const assistant = await request(app)
    .post("/api/auth/tokens")
    .set("Authorization", `Bearer ${user.token}`)
    .send({ label: "Claude" })
    .expect(201);

  const res = await request(app)
    .post("/api/auth/password")
    .set("Authorization", `Bearer ${user.token}`)
    .send({ current_password: "WrongPassword!", new_password: "NewPass!2026" });
  expect(res.status).toBe(400);

  // Old password still logs in, and assistant token still works.
  await request(app).post("/api/auth/login").send({ email: user.email, password: "OldPass!2026" }).expect(200);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${assistant.body.token}`).expect(200);
});

it("rejects a new password shorter than 8 characters with 400", async () => {
  const user = await signupNormal("OldPass!2026");
  const res = await request(app)
    .post("/api/auth/password")
    .set("Authorization", `Bearer ${user.token}`)
    .send({ current_password: "OldPass!2026", new_password: "short" });
  expect(res.status).toBe(400);

  // Old password still works.
  await request(app).post("/api/auth/login").send({ email: user.email, password: "OldPass!2026" }).expect(200);
});

it("changes the password, ends every other login and assistant token, and keeps the current login working", async () => {
  const user = await signupNormal("OldPass!2026");
  const secondLogin = await request(app)
    .post("/api/auth/login")
    .send({ email: user.email, password: "OldPass!2026" })
    .expect(200);
  const assistant = await request(app)
    .post("/api/auth/tokens")
    .set("Authorization", `Bearer ${user.token}`)
    .send({ label: "Claude Desktop" })
    .expect(201);

  const changed = await request(app)
    .post("/api/auth/password")
    .set("Authorization", `Bearer ${user.token}`)
    .send({ current_password: "OldPass!2026", new_password: "NewPass!2026" });
  expect(changed.status).toBe(200);

  // Current login still works.
  await request(app).get("/api/auth/me").set("Authorization", `Bearer ${user.token}`).expect(200);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${user.token}`).expect(200);

  // Other login and assistant token are immediately revoked.
  await request(app).get("/api/auth/me").set("Authorization", `Bearer ${secondLogin.body.token}`).expect(401);
  await request(app).get("/api/cart").set("Authorization", `Bearer ${assistant.body.token}`).expect(401);

  // Old password no longer works; new password works.
  await request(app).post("/api/auth/login").send({ email: user.email, password: "OldPass!2026" }).expect(401);
  await request(app).post("/api/auth/login").send({ email: user.email, password: "NewPass!2026" }).expect(200);
});

it("refuses password change for assistant tokens with 403 LOGIN_REQUIRED", async () => {
  const user = await signupNormal("OldPass!2026");
  const assistant = await request(app)
    .post("/api/auth/tokens")
    .set("Authorization", `Bearer ${user.token}`)
    .send({ label: "Cursor" })
    .expect(201);

  const res = await request(app)
    .post("/api/auth/password")
    .set("Authorization", `Bearer ${assistant.body.token}`)
    .send({ current_password: "OldPass!2026", new_password: "NewPass!2026" });
  expect(res.status).toBe(403);
  expect(res.body.error).toBe("LOGIN_REQUIRED");
});

it("refuses password change with 403 for demo@twiggy.app, guests and eval users", async () => {
  const demoLogin = await request(app)
    .post("/api/auth/login")
    .send({ email: DEMO_ACCOUNT.email, password: DEMO_ACCOUNT.password })
    .expect(200);
  const guest = await request(app).post("/api/auth/demo").expect(200);
  const evalAuth = await request(app)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 })
    .expect(200);

  for (const [label, token] of [
    ["demo", demoLogin.body.token],
    ["guest", guest.body.token],
    ["eval", evalAuth.body.token],
  ] as const) {
    const res = await request(app)
      .post("/api/auth/password")
      .set("Authorization", `Bearer ${token}`)
      .send({ current_password: DEMO_ACCOUNT.password, new_password: "NewPass!2026" });
    expect(res.status, `account=${label}`).toBe(403);
  }
});

it("requires authentication", async () => {
  await request(app)
    .post("/api/auth/password")
    .send({ current_password: "OldPass!2026", new_password: "NewPass!2026" })
    .expect(401);
});
