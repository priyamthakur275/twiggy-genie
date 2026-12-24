import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { afterAll, beforeAll, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { formatQuickReply, matchQuickRequest } from "../src/agent/quick.js";

const noKeyEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  GOOGLE_GENERATIVE_AI_API_KEY: "",
  ANTHROPIC_API_KEY: "",
  OPENAI_API_KEY: "",
  AI_BACKUP_MODEL: "",
  EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
};

let conn: DbConnection;
let serverNoKey: Server;
let baseNoKey: string;

beforeAll(async () => {
  await runMigrations(noKeyEnv.TEST_DATABASE_URL);
  conn = createDbConnection(noKeyEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  serverNoKey = await new Promise((resolve) => {
    const s = createApp(conn.db, noKeyEnv).listen(0, "127.0.0.1", () => resolve(s));
  });
  baseNoKey = `http://127.0.0.1:${(serverNoKey.address() as AddressInfo).port}`;
});

afterAll(async () => {
  serverNoKey.closeAllConnections();
  serverNoKey.close();
  await conn.close();
});

async function makeUser(base: string, budget = 500) {
  const { body } = await request(base)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget });
  const auth = { Authorization: `Bearer ${body.token}` };
  const chat = async (message: string, extra: object = {}) => {
    const { text } = await request(base).post("/api/chat").set(auth).send({ message, ...extra });
    const events = [...text.matchAll(/^event: (.*)\ndata: (.*)$/gm)].map((m) => ({
      event: m[1]!,
      data: JSON.parse(m[2]!),
    }));
    return {
      say: events
        .filter((e) => e.event === "text")
        .map((e) => e.data.delta)
        .join(""),
      error: events.find((e) => e.event === "error")?.data,
      done: events.find((e) => e.event === "done")?.data,
      calls: events.filter((e) => e.event === "tool_call").map((e) => e.data),
      tools: events.filter((e) => e.event === "tool_result").map((e) => e.data),
      session: events.find((e) => e.event === "session")?.data.session_id as string | undefined,
    };
  };
  const get = async (path: string) => (await request(base).get(`/api${path}`).set(auth)).body;
  const post = async (path: string, body2: object = {}) =>
    (await request(base).post(`/api${path}`).set(auth).send(body2)).body;
  return { chat, get, post, token: body.token as string };
}

function streamParts(parts: LanguageModelV4StreamPart[]) {
  return { stream: simulateReadableStream({ chunks: parts }) };
}

function textTurn(text: string): LanguageModelV4StreamPart[] {
  return [
    { type: "text-start", id: "t1" },
    { type: "text-delta", id: "t1", delta: text },
    { type: "text-end", id: "t1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 3, text: 3, reasoning: 0 },
      },
    },
  ];
}

function toolCallTurn(toolCallId: string, toolName: string, input: object): LanguageModelV4StreamPart[] {
  return [
    { type: "tool-call", toolCallId, toolName, input: JSON.stringify(input) },
    {
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "tool_calls" },
      usage: {
        inputTokens: { total: 5, noCache: 5, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 5, text: 0, reasoning: 0 },
      },
    },
  ];
}

function findConfirmationId(prompt: unknown): string | null {
  const str = JSON.stringify(prompt);
  const matches = [...str.matchAll(/"confirmation_id":"([^"]+)"/g)];
  return matches.at(-1)?.[1] ?? null;
}

it("matches only whole messages for track_order, view_cart and preview_order in all three languages", () => {
  expect(matchQuickRequest("where is my order")).toEqual({ tool: "track_order", language: "en" });
  expect(matchQuickRequest("  Track my order?  ")).toEqual({ tool: "track_order", language: "en" });
  expect(matchQuickRequest("mera order kahan hai")).toEqual({ tool: "track_order", language: "hinglish" });
  expect(matchQuickRequest("मेरा ऑर्डर कहाँ है")).toEqual({ tool: "track_order", language: "hi" });

  expect(matchQuickRequest("show my cart")).toEqual({ tool: "view_cart", language: "en" });
  expect(matchQuickRequest("What is in my cart?")).toEqual({ tool: "view_cart", language: "en" });
  expect(matchQuickRequest("cart dikhao")).toEqual({ tool: "view_cart", language: "hinglish" });
  expect(matchQuickRequest("मेरा कार्ट दिखाओ")).toEqual({ tool: "view_cart", language: "hi" });

  expect(matchQuickRequest("show my order summary")).toEqual({ tool: "preview_order", language: "en" });
  expect(matchQuickRequest("Show my order summary.")).toEqual({ tool: "preview_order", language: "en" });

  // Longer messages, confirmations, cart edits and uncertain queries must go to the AI.
  const toAi = [
    "Show my cart and remove the dosa",
    "where is my order from yesterday",
    "track my order ORD-1234",
    "show my cart and make it two",
    "show my order summary if it is under 300",
    "yes",
    "yes, place the order",
    "haan, order kar do",
    "remove the dosa from my cart",
    "where is my order, it is late",
  ];
  for (const msg of toAi) {
    expect(matchQuickRequest(msg), msg).toBeNull();
  }
});

it("answers track, cart and summary without any AI key and reports empty usage", async () => {
  const p = await makeUser(baseNoKey);

  // Empty states in three languages
  const noOrderEn = await p.chat("where is my order?");
  expect(noOrderEn.error).toBeUndefined();
  expect(noOrderEn.done.usage).toEqual([]);
  expect(noOrderEn.tools[0].name).toBe("track_order");
  expect(noOrderEn.say.toLowerCase()).toContain("no orders");

  const noOrderHi = await p.chat("मेरा ऑर्डर कहाँ है");
  expect(noOrderHi.error).toBeUndefined();
  expect(noOrderHi.done.usage).toEqual([]);
  expect(noOrderHi.say).toMatch(/[\u0900-\u097F]/);

  const noOrderHinglish = await p.chat("mera order kahan hai");
  expect(noOrderHinglish.error).toBeUndefined();
  expect(noOrderHinglish.done.usage).toEqual([]);
  expect(noOrderHinglish.say.toLowerCase()).toContain("order");

  const emptyCartEn = await p.chat("show my cart");
  expect(emptyCartEn.error).toBeUndefined();
  expect(emptyCartEn.done.usage).toEqual([]);
  expect(emptyCartEn.tools[0].name).toBe("view_cart");
  expect(emptyCartEn.say.toLowerCase()).toContain("empty");

  const emptyCartHinglish = await p.chat("cart dikhao");
  expect(emptyCartHinglish.error).toBeUndefined();
  expect(emptyCartHinglish.say.toLowerCase()).toContain("khaali");

  const emptyCartHi = await p.chat("मेरा कार्ट दिखाओ");
  expect(emptyCartHi.error).toBeUndefined();
  expect(emptyCartHi.say).toMatch(/[\u0900-\u097F]/);

  // Non-empty cart and order summary
  const [dish] = (await p.get("/restaurants?query=dosa")).restaurants[0].matching_dishes;
  await p.post("/cart/items", { dish_id: dish.dish_id, quantity: 2 });

  const cartReply = await p.chat("what is in my cart");
  expect(cartReply.error).toBeUndefined();
  expect(cartReply.done.usage).toEqual([]);
  expect(cartReply.tools[0].name).toBe("view_cart");
  expect(cartReply.say).toContain(dish.name);
  expect(cartReply.say).toContain("2");

  const summary = await p.chat("Show my order summary");
  expect(summary.error).toBeUndefined();
  expect(summary.done.usage).toEqual([]);
  expect(summary.tools[0].name).toBe("preview_order");
  expect(summary.tools[0].data.confirmation_id).toBeTruthy();
  expect(summary.say).toContain(dish.name);
  expect(summary.say).toContain("2");
  expect(summary.say).toContain(`₹${summary.tools[0].data.total_amount}`);
  expect(summary.say).toContain(summary.tools[0].data.delivery_address);
  expect(summary.say).toContain(`${summary.tools[0].data.eta_minutes}`);
  expect(summary.say.trim().endsWith("?")).toBe(true);

  // History preserves the MCP tool_result
  const saved = await p.get(`/chat/sessions/${summary.session}`);
  expect(saved.messages.at(-1).tool_trace[0].name).toBe("preview_order");
});

it("summary without AI followed by yes places exactly one order, and over ₹2,000 still needs a second yes", async () => {
  let step = 0;
  let tryRedeemSameTurn = false;
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      step++;
      if (step === 1) {
        const confId = findConfirmationId(prompt);
        return streamParts(toolCallTurn("c1", "place_order", { confirmation_id: confId ?? "" }));
      }
      if (tryRedeemSameTurn && step === 2) {
        // Attempt to redeem the newly issued secondary confirmation_id in the SAME turn.
        const confId = findConfirmationId(prompt);
        return streamParts(toolCallTurn("c2", "place_order", { confirmation_id: confId ?? "" }));
      }
      return streamParts(textTurn("Done."));
    },
  });

  const aiServer: Server = await new Promise((resolve) => {
    const s = createApp(conn.db, noKeyEnv, { modelOverride: model }).listen(0, "127.0.0.1", () => resolve(s));
  });
  const baseAi = `http://127.0.0.1:${(aiServer.address() as AddressInfo).port}`;

  try {
    // 1. Normal order under budget: quick summary -> "yes" -> 1 order
    const p1 = await makeUser(baseAi, 1000);
    const [dish] = (await p1.get("/restaurants?query=dosa")).restaurants[0].matching_dishes;
    await p1.post("/cart/items", { dish_id: dish.dish_id, quantity: 1 });
    step = 0;
    const sum1 = await p1.chat("show my order summary");
    expect(step).toBe(0); // no AI call used!
    expect(sum1.done.usage).toEqual([]);
    const yes1 = await p1.chat("yes", { session_id: sum1.session });
    expect(yes1.error).toBeUndefined();
    expect((await p1.get("/orders")).orders).toHaveLength(1);

    // 2. High-value order > ₹2,000: quick summary -> "yes" -> blocked second confirmation -> second "yes" -> 1 order
    const p2 = await makeUser(baseAi, 5000);
    const qty = Math.ceil(2200 / dish.price);
    await p2.post("/cart/items", { dish_id: dish.dish_id, quantity: qty });
    step = 0;
    tryRedeemSameTurn = true;
    const sum2 = await p2.chat("show my order summary");
    expect(step).toBe(0);
    expect(sum2.tools[0].data.total_amount).toBeGreaterThan(2000);
    expect(sum2.say.toLowerCase()).toContain("2,000");

    const firstYes = await p2.chat("yes", { session_id: sum2.session });
    // First place_order issued secondary confirmation; second place_order in same turn must be blocked.
    expect(firstYes.tools.some((t) => t.data?.placed === false)).toBe(true);
    expect(firstYes.tools.some((t) => t.data?.error === "CONFIRMATION_REQUIRES_USER_REPLY")).toBe(true);
    expect((await p2.get("/orders")).orders).toHaveLength(0);

    // Now the user's second clear yes places exactly one order.
    step = 0;
    tryRedeemSameTurn = false;
    const secondYes = await p2.chat("yes", { session_id: sum2.session });
    expect(secondYes.error).toBeUndefined();
    const orders = (await p2.get("/orders")).orders;
    expect(orders).toHaveLength(1);

    // Tracking a placed order without AI works in all three languages.
    const orderId = orders[0].order_id as string;
    for (const q of ["where is my order?", "mera order kahan hai", "मेरा ऑर्डर कहाँ है"]) {
      step = 0;
      const tr = await p2.chat(q);
      expect(step).toBe(0);
      expect(tr.error).toBeUndefined();
      expect(tr.done.usage).toEqual([]);
      expect(tr.tools[0].name).toBe("track_order");
      expect(tr.say).toContain(orderId);
    }
  } finally {
    aiServer.closeAllConnections();
    aiServer.close();
  }
});

const TRACK = ["en", "hinglish", "hi"].map((language) => ({ tool: "track_order" as const, language: language as "en" }));

it("says when the order was placed, and never promises the first estimate again", () => {
  const order = {
    order_id: "ORD-1", restaurant_name: "Sweet Corner 85", total_amount: 272, eta_minutes: 19, delivery_address: "MG Road",
    placed_at: "2026-12-24T12:10:00.000Z",
  };
  for (const match of TRACK) {
    for (const status of ["PLACED", "OUT_FOR_DELIVERY", "DELIVERED", "CANCELLED"]) {
      const reply = formatQuickReply(match, false, { ...order, status });
      expect(reply, reply).toMatch(/5:40/);
      expect(reply).not.toMatch(/arriving in about 19|minute mein|मिनट में/);
    }
  }
});

it("asks for a second yes in one sentence when the total is over the budget and over ₹2,000", () => {
  for (const language of ["en", "hinglish", "hi"] as const) {
    const reply = formatQuickReply({ tool: "preview_order", language }, false, {
      items: [{ name: "Masala Dosa", quantity: 10, line_total: 3430 }], restaurant: { name: "Chaat Hub 1" }, total_amount: 3430, eta_minutes: 20,
      delivery_address: "MG Road", over_budget: true, budget_limit: 500, requires_high_value_approval: true, high_value_threshold: 2000, warnings: [],
    });
    expect(reply).toContain("₹500");
    expect(reply).toContain("₹2,000");
    expect(reply.match(/second time|ek baar aur|एक बार और/g)).toHaveLength(1);
  }
});
