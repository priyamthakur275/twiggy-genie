import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { createApp } from "../src/app.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

type Step = (prompt: string) => LanguageModelV4StreamPart[];
const callTool =
  (toolName: string, input: object): Step =>
  () => [
    { type: "tool-call", toolCallId: `call_${Math.random()}`, toolName, input: JSON.stringify(input) },
    { type: "finish", finishReason: { unified: "tool-calls", raw: "tool" }, usage },
  ];
const say =
  (text: string): Step =>
  () => [
    { type: "text-start", id: "t" },
    { type: "text-delta", id: "t", delta: text },
    { type: "text-end", id: "t" },
    { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
  ];
const fail: Step = () => {
  throw new Error("unexpected model call");
};

let conn: DbConnection;
let server: Server;
let steps: Step[] = [];

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const text = JSON.stringify(prompt);
      return { stream: simulateReadableStream({ chunks: (steps.shift() ?? fail)(text) }) };
    },
  });
  const app = createApp(conn.db, testEnv, { modelOverride: model });
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
});

beforeEach(() => {
  steps = [];
});

afterAll(async () => {
  server.close();
  await conn.close();
});

async function newUserWithOrders(count: number) {
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { token } = (
    await request(base)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 })
  ).body;
  const auth = { Authorization: `Bearer ${token}` };
  const orderIds: string[] = [];
  for (let i = 0; i < count; i++) {
    await request(base).post("/api/cart/items").set(auth).send({ dish_id: "D0001", quantity: 1 }).expect(200);
    const preview = await request(base).post("/api/orders/preview").set(auth).expect(200);
    const placed = await request(base)
      .post("/api/orders")
      .set(auth)
      .send({ confirmation_id: preview.body.confirmation_id })
      .expect(201);
    orderIds.push(placed.body.order_id as string);
  }
  let session: string | undefined;
  return {
    orderIds,
    async statusOf(orderId: string) {
      const res = await request(base).get(`/api/orders/${orderId}`).set(auth).expect(200);
      return res.body.status as string;
    },
    async chat(message: string) {
      const res = await request(base)
        .post("/api/chat")
        .set(auth)
        .send({ message, session_id: session })
        .expect(200);
      session ??= /"session_id":"([^"]+)"/.exec(res.text)?.[1];
      const doneLine = [...res.text.matchAll(/^event: done\ndata: (.*)$/gm)].at(-1)?.[1];
      const done = doneLine ? (JSON.parse(doneLine) as { message: string }) : { message: "" };
      return { raw: res.text, reply: done.message };
    },
  };
}

it("blocks the first cancel_order call and asks Are you sure you want to cancel ORD-...?", async () => {
  const user = await newUserWithOrders(1);
  const orderId = user.orderIds[0]!;
  // Model omits the confirmation question; code gate must block AND append the exact question.
  steps = [callTool("cancel_order", { order_id: orderId }), say("Hold on.")];
  const turn = await user.chat(`Cancel ${orderId}`);
  expect(turn.raw).toContain("CANCEL_REQUIRES_USER_CONFIRMATION");
  expect(turn.reply).toContain(`Are you sure you want to cancel ${orderId}?`);
  expect(await user.statusOf(orderId)).toBe("PLACED");
});

it("allows cancelling in the next message only when the user clearly says yes", async () => {
  const user = await newUserWithOrders(1);
  const orderId = user.orderIds[0]!;
  steps = [callTool("cancel_order", { order_id: orderId }), say(`Are you sure you want to cancel ${orderId}?`)];
  await user.chat(`Cancel ${orderId}`);
  expect(await user.statusOf(orderId)).toBe("PLACED");

  steps = [callTool("cancel_order", { order_id: orderId }), say(`Cancelled ${orderId}.`)];
  const turn2 = await user.chat("Yes, cancel it");
  expect(turn2.raw).not.toContain("CANCEL_REQUIRES_USER_CONFIRMATION");
  expect(await user.statusOf(orderId)).toBe("CANCELLED");
});

it("does not cancel when the user says no or gives a non-yes reply", async () => {
  const user = await newUserWithOrders(1);
  const orderId = user.orderIds[0]!;

  // First attempt asks for confirmation.
  steps = [callTool("cancel_order", { order_id: orderId }), say(`Are you sure you want to cancel ${orderId}?`)];
  await user.chat(`Cancel ${orderId}`);
  expect(await user.statusOf(orderId)).toBe("PLACED");

  // User says No — even if the model calls cancel_order anyway, code blocks it and leaves the order placed.
  steps = [callTool("cancel_order", { order_id: orderId }), say("Okay, keeping it.")];
  const noTurn = await user.chat("No");
  expect(noTurn.raw).toContain("CANCEL_DECLINED_BY_USER");
  expect(await user.statusOf(orderId)).toBe("PLACED");

  // Ask again, then reply with a vague non-yes ("maybe later").
  steps = [callTool("cancel_order", { order_id: orderId }), say(`Are you sure you want to cancel ${orderId}?`)];
  await user.chat(`Cancel ${orderId}`);
  steps = [callTool("cancel_order", { order_id: orderId }), say("Okay, I will not cancel it.")];
  const maybeTurn = await user.chat("Maybe later");
  expect(maybeTurn.raw).toContain("CANCEL_DECLINED_BY_USER");
  expect(await user.statusOf(orderId)).toBe("PLACED");
});

it("blocks cancelling a different order even when the user says yes to the first order", async () => {
  const user = await newUserWithOrders(2);
  const [orderA, orderB] = user.orderIds as [string, string];

  // Prompt asks confirmation for order A.
  steps = [callTool("cancel_order", { order_id: orderA }), say(`Are you sure you want to cancel ${orderA}?`)];
  await user.chat(`Cancel ${orderA}`);
  expect(await user.statusOf(orderA)).toBe("PLACED");
  expect(await user.statusOf(orderB)).toBe("PLACED");

  // User says Yes, but model tries to cancel order B instead — gate must block order B!
  steps = [callTool("cancel_order", { order_id: orderB }), say("Checking.")];
  const turn = await user.chat("Yes");
  expect(turn.raw).toContain("CANCEL_REQUIRES_USER_CONFIRMATION");
  expect(turn.reply).toContain(`Are you sure you want to cancel ${orderB}?`);
  expect(await user.statusOf(orderA)).toBe("PLACED");
  expect(await user.statusOf(orderB)).toBe("PLACED");
});

it("asks once when the AI follows its prompt and asks in words before it calls the tool", async () => {
  const user = await newUserWithOrders(1);
  const orderId = user.orderIds[0]!;
  steps = [say(`Are you sure you want to cancel ${orderId}?`)];
  await user.chat("Cancel my order");
  steps = [callTool("cancel_order", { order_id: orderId }), say("Cancelled.")];
  await user.chat("Yes");
  expect(await user.statusOf(orderId)).toBe("CANCELLED");
});

it.each(["Can you cancel my order?", "I don't want it, please cancel", "nahi chahiye, cancel kar do"])(
  "asks, and does not take it as a refusal, when the first request is: %s", async (message) => {
    const user = await newUserWithOrders(1);
    const orderId = user.orderIds[0]!;
    steps = [callTool("cancel_order", { order_id: orderId }), say("One moment.")];
    const turn = await user.chat(message);
    expect(turn.raw).toContain("CANCEL_REQUIRES_USER_CONFIRMATION");
    expect(turn.reply).toContain(`Are you sure you want to cancel ${orderId}?`);
    expect(await user.statusOf(orderId)).toBe("PLACED");
  }
);

it.each([
  ["Yes, I'm sure", "CANCELLED"],
  ["yes i am sure, cancel it", "CANCELLED"],
  ["haan cancel kar do", "CANCELLED"],
  ["हाँ, रद्द कर दो", "CANCELLED"],
  ["I'm sure", "CANCELLED"],
  ["I'm not sure", "PLACED"],
  ["yes or no, what happens next", "PLACED"],
  ["ok what is the refund", "PLACED"],
  ["yes, but order a dosa first", "PLACED"],
])("after the question, %s leaves the order %s", async (answer, status) => {
  const user = await newUserWithOrders(1);
  const orderId = user.orderIds[0]!;
  steps = [callTool("cancel_order", { order_id: orderId }), say("One moment.")];
  await user.chat(`Cancel ${orderId}`);
  steps = [callTool("cancel_order", { order_id: orderId }), say("Noted.")];
  await user.chat(answer);
  expect(await user.statusOf(orderId)).toBe(status);
});

it("does not take a yes to another question as a yes to cancelling", async () => {
  const user = await newUserWithOrders(1);
  const orderId = user.orderIds[0]!;
  steps = [say(`You can still cancel ${orderId}. Would you like to track it?`)];
  await user.chat("What can I do now");
  steps = [callTool("cancel_order", { order_id: orderId }), say("Noted.")];
  await user.chat("Yes");
  expect(await user.statusOf(orderId)).toBe("PLACED");
});
