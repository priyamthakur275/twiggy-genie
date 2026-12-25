import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { auditEvents } from "../src/db/schema.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
};

function okModel() {
  const parts: LanguageModelV4StreamPart[] = [
    { type: "text-start", id: "t1" },
    { type: "text-delta", id: "t1", delta: "Sure, let me help." },
    { type: "text-end", id: "t1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 4, noCache: 4, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 4, text: 4, reasoning: 0 },
      },
    },
  ];
  return new MockLanguageModelV4({
    doStream: async () => ({ stream: simulateReadableStream({ chunks: parts }) }),
  });
}

let conn: DbConnection;
let serverIp: Server;
let baseIp: string;
let serverGuest: Server;
let baseGuest: string;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  serverIp = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride: okModel() }).listen(0, "127.0.0.1", () => resolve(s));
  });
  baseIp = `http://127.0.0.1:${(serverIp.address() as AddressInfo).port}`;
  serverGuest = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride: okModel() }).listen(0, "127.0.0.1", () => resolve(s));
  });
  baseGuest = `http://127.0.0.1:${(serverGuest.address() as AddressInfo).port}`;
});

afterAll(async () => {
  serverIp.closeAllConnections();
  serverIp.close();
  serverGuest.closeAllConnections();
  serverGuest.close();
  await conn.close();
});

async function signup(base: string, tag: string) {
  const email = `limit_${tag}_${Date.now()}_${Math.random().toString(16).slice(2)}@example.com`;
  const res = await request(base).post("/api/auth/signup").send({
    name: "Tester",
    email,
    password: "StrongPassword!123",
    city: "Bengaluru",
    diet: "veg",
    allergens: ["peanut"],
  });
  expect(res.status).toBe(201);
  return { token: res.body.token as string, userId: res.body.user.id as string };
}

function parseSse(text: string) {
  return [...text.matchAll(/^event: (.*)\ndata: (.*)$/gm)].map((m) => ({
    event: m[1]!,
    data: JSON.parse(m[2]!),
  }));
}

it("limits AI messages to 40 per 10 minutes per address, without blocking quick replies, Place order, or eval users", async () => {
  const u1 = await signup(baseIp, "u1");
  const u2 = await signup(baseIp, "u2");

  // 25 from u1 + 15 from u2 = 40 AI messages from the same IP (staying under 30/min per account).
  for (let i = 0; i < 25; i++) {
    const res = await request(baseIp)
      .post("/api/chat")
      .set("Authorization", `Bearer ${u1.token}`)
      .send({ message: `recommend dinner ${i}` });
    expect(res.status).toBe(200);
  }
  for (let i = 0; i < 15; i++) {
    const res = await request(baseIp)
      .post("/api/chat")
      .set("Authorization", `Bearer ${u2.token}`)
      .send({ message: `recommend lunch ${i}` });
    expect(res.status).toBe(200);
  }

  // 41st AI message from the same IP is blocked with a helpful message.
  const blocked = await request(baseIp)
    .post("/api/chat")
    .set("Authorization", `Bearer ${u2.token}`)
    .send({ message: "recommend breakfast" });
  expect(blocked.status).toBe(429);
  expect(blocked.body.message.toLowerCase()).toContain("menus");
  expect(blocked.body.message.toLowerCase()).toContain("search");
  expect(blocked.body.message.toLowerCase()).toContain("cart");

  // Quick replies (Task 2.1) still work.
  const cartRes = await request(baseIp)
    .post("/api/chat")
    .set("Authorization", `Bearer ${u2.token}`)
    .send({ message: "show my cart" });
  expect(cartRes.status).toBe(200);
  expect(parseSse(cartRes.text).find((e) => e.event === "done")?.data.usage).toEqual([]);

  // Place order button still works.
  const search = await request(baseIp)
    .get("/api/restaurants?query=dosa")
    .set("Authorization", `Bearer ${u2.token}`);
  const dish = search.body.restaurants[0].matching_dishes[0];
  await request(baseIp)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${u2.token}`)
    .send({ dish_id: dish.dish_id, quantity: 1 })
    .expect(200);
  const summaryRes = await request(baseIp)
    .post("/api/chat")
    .set("Authorization", `Bearer ${u2.token}`)
    .send({ message: "show my order summary" });
  expect(summaryRes.status).toBe(200);
  const confId = parseSse(summaryRes.text).find((e) => e.event === "tool_result")?.data.data.confirmation_id;
  expect(confId).toBeTruthy();

  const placeRes = await request(baseIp)
    .post("/api/chat")
    .set("Authorization", `Bearer ${u2.token}`)
    .send({ message: "Yes, place this order.", confirmation_id: confId });
  expect(placeRes.status).toBe(200);
  const orders = await request(baseIp).get("/api/orders").set("Authorization", `Bearer ${u2.token}`);
  expect(orders.body.orders).toHaveLength(1);

  // Eval users are not held back by the 10-minute rule.
  const evalTok = await request(baseIp)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  const evalRes = await request(baseIp)
    .post("/api/chat")
    .set("Authorization", `Bearer ${evalTok.body.token}`)
    .send({ message: "something tasty" });
  expect(evalRes.status).toBe(200);
});

it("limits each guest account to 40 AI messages total, while keeping quick replies and Place order working", async () => {
  const guest = await request(baseGuest).post("/api/auth/demo").expect(200);
  const token = guest.body.token as string;
  const userId = guest.body.user.id as string;

  // Quick replies before hitting the limit must not count toward the 40 AI messages.
  await request(baseGuest)
    .post("/api/chat")
    .set("Authorization", `Bearer ${token}`)
    .send({ message: "show my cart" })
    .expect(200);
  await request(baseGuest)
    .post("/api/chat")
    .set("Authorization", `Bearer ${token}`)
    .send({ message: "where is my order" })
    .expect(200);

  // Seed 39 prior AI messages for this guest.
  await conn.db.insert(auditEvents).values(
    Array.from({ length: 39 }, () => ({
      userId,
      eventType: "CHAT_AI_TURN",
      severity: "info" as const,
      source: "agent" as const,
      details: {},
    }))
  );

  // 40th AI message succeeds.
  const ok40 = await request(baseGuest)
    .post("/api/chat")
    .set("Authorization", `Bearer ${token}`)
    .send({ message: "recommend a mild dinner" });
  expect(ok40.status).toBe(200);
  const sessionId = parseSse(ok40.text).find((e) => e.event === "session")?.data.session_id;

  // Deleting the chat session does not reset the guest's 40-message cap.
  await request(baseGuest)
    .delete(`/api/chat/sessions/${sessionId}`)
    .set("Authorization", `Bearer ${token}`)
    .expect(200);

  // 41st AI message is refused with a helpful message.
  const blocked = await request(baseGuest)
    .post("/api/chat")
    .set("Authorization", `Bearer ${token}`)
    .send({ message: "recommend dessert" });
  expect(blocked.status).toBe(429);
  expect(blocked.body.message.toLowerCase()).toContain("menus");
  expect(blocked.body.message.toLowerCase()).toContain("search");
  expect(blocked.body.message.toLowerCase()).toContain("cart");

  // Quick replies and Place order button still work after the guest hits 40 AI messages.
  const search = await request(baseGuest)
    .get("/api/restaurants?query=dosa")
    .set("Authorization", `Bearer ${token}`);
  const dish = search.body.restaurants[0].matching_dishes[0];
  await request(baseGuest)
    .post("/api/cart/items")
    .set("Authorization", `Bearer ${token}`)
    .send({ dish_id: dish.dish_id, quantity: 1 })
    .expect(200);

  const sumRes = await request(baseGuest)
    .post("/api/chat")
    .set("Authorization", `Bearer ${token}`)
    .send({ message: "show my order summary" });
  expect(sumRes.status).toBe(200);
  const confId = parseSse(sumRes.text).find((e) => e.event === "tool_result")?.data.data.confirmation_id;

  const placeRes = await request(baseGuest)
    .post("/api/chat")
    .set("Authorization", `Bearer ${token}`)
    .send({ message: "Yes, place this order.", confirmation_id: confId });
  expect(placeRes.status).toBe(200);
  const orders = await request(baseGuest).get("/api/orders").set("Authorization", `Bearer ${token}`);
  expect(orders.body.orders).toHaveLength(1);
});

it("counts test accounts in the daily limit of an address, and keeps everything without AI working", async () => {
  const app = createApp(conn.db, { ...testEnv, AI_DAILY_LIMIT_PER_ADDRESS: 3 }, { modelOverride: okModel() });
  const server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  try {
    const chat = async (message: string) => {
      // A new test account each time must not start a new limit.
      const { body } = await request(base).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 500 });
      return request(base).post("/api/chat").set("Authorization", `Bearer ${body.token}`).send({ message });
    };
    for (let i = 0; i < 3; i++) expect((await chat("something tasty")).status).toBe(200);
    const blocked = await chat("something tasty");
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toContain("tomorrow");
    expect((await chat("show my cart")).status).toBe(200);
  } finally {
    server.closeAllConnections();
    server.close();
  }
});
