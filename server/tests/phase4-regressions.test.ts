import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { DEMO_ACCOUNT, seedDataset } from "../src/db/seed.js";
import { createApp } from "../src/app.js";
import { describeIndianTime } from "../src/agent/habits.js";
import { classifyModelError, withBackup } from "../src/agent/provider.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};

type Step = (prompt: string) => LanguageModelV4StreamPart[];
const useTool =
  (toolName: string, input: (prompt: string) => object): Step =>
  (prompt) => [
    { type: "tool-call", toolCallId: `call_${Math.random()}`, toolName, input: JSON.stringify(input(prompt)) },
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
  throw new Error("429 RESOURCE_EXHAUSTED: quota exceeded");
};
const lastId = (prompt: string) => ({ confirmation_id: prompt.match(/cnf_[a-f0-9]+/g)?.at(-1) ?? "none" });

let conn: DbConnection;
let server: Server;
let steps: Step[] = [];
let prompts: string[] = [];

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      const text = JSON.stringify(prompt);
      prompts.push(text);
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
  prompts = [];
});

afterAll(async () => {
  server.close();
  await conn.close();
});

async function newChat() {
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const { token } = (
    await request(base)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 })
  ).body;
  const get = async (path: string) =>
    (await request(base).get(`/api${path}`).set("Authorization", `Bearer ${token}`)).body;
  let session: string | undefined;
  return {
    get,
    history: () => get(`/chat/sessions/${session}`),
    async say(message: string) {
      const res = await request(base)
        .post("/api/chat")
        .set("Authorization", `Bearer ${token}`)
        .send({ message, session_id: session });
      session ??= /"session_id":"([^"]+)"/.exec(res.text)![1];
      return res.text;
    },
  };
}

it("tells the user about a placed order even if the model fails right after", async () => {
  const chat = await newChat();
  steps = [useTool("add_to_cart", () => ({ dish_id: "D0001" })), useTool("preview_order", () => ({})), say("₹343. Shall I order?")];
  await chat.say("One masala dosa");
  steps = [useTool("place_order", lastId), fail];
  const reply = await chat.say("Yes, confirm");

  const { orders } = await chat.get("/orders");
  expect(orders).toHaveLength(1);
  expect(reply).toContain(orders[0].order_id);
  expect(reply).toContain("event: done");
  expect(JSON.stringify(await chat.history())).toContain(orders[0].order_id);
});

it("keeps the conversation usable after a failed reply with no order", async () => {
  const chat = await newChat();
  steps = [useTool("add_to_cart", () => ({ dish_id: "D0001" })), fail];
  expect(await chat.say("One masala dosa")).toContain("MODEL_QUOTA_EXCEEDED");
  steps = [say("It is in your cart.")];
  await chat.say("Are you there?");
  expect(prompts.at(-1)).toContain("D0001");
  expect((await chat.history()).messages.map((m: { role: string }) => m.role)).toEqual([
    "user", "assistant", "user", "assistant",
  ]);
});

it("remembers dish ids from an earlier search without faking text in Genie's own replies", async () => {
  const chat = await newChat();
  steps = [useTool("search_restaurants", () => ({ query: "dosa" })), say("Option 1 or option 2?")];
  await chat.say("dosa");
  steps = [say("Okay.")];
  await chat.say("the second one");
  const prompt = JSON.parse(prompts.at(-1)!) as Array<{ role: string; content: unknown }>;
  expect(JSON.stringify(prompt.filter((m) => m.role === "tool"))).toMatch(/D\d{4}/);
  expect(prompts.at(-1)).not.toContain("[Previous tool results");
});

it("restores the public demo profile on each seed", async () => {
  await conn.pool.query(
    "UPDATE user_profiles SET allergens = '[]', diet = 'nonveg' WHERE user_id = (SELECT id FROM users WHERE email = $1)",
    [DEMO_ACCOUNT.email]
  );
  await seedDataset(conn.db, getActiveDataDir());
  const { rows } = await conn.pool.query(
    "SELECT diet, allergens FROM user_profiles JOIN users ON users.id = user_id WHERE email = $1",
    [DEMO_ACCOUNT.email]
  );
  expect(rows).toEqual([{ diet: "veg", allergens: ["peanut"] }]);
});

it("classifies Gemini 503 high-demand errors as MODEL_BUSY instead of generic MODEL_ERROR", () => {
  const err = new Error(
    "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later."
  );
  Object.assign(err, { code: 503, statusCode: 503 });
  expect(classifyModelError(err).code).toBe("MODEL_BUSY");
  expect(classifyModelError(new Error("503 UNAVAILABLE")).code).toBe("MODEL_BUSY");
});

it("uses the backup model only when the main one is busy or out of quota", async () => {
  const mock = (error?: string) =>
    new MockLanguageModelV4({
      doStream: async () => {
        if (error) throw new Error(error);
        return { stream: simulateReadableStream({ chunks: say("hi")("") }) };
      },
    });
  const prompt = [{ role: "user" as const, content: [{ type: "text" as const, text: "hi" }] }];

  for (const error of ["429 quota exceeded", "503 high demand"]) {
    const backup = mock();
    await withBackup(mock(error), backup).doStream({ prompt });
    expect(backup.doStreamCalls).toHaveLength(1);
  }
  const unused = mock();
  await withBackup(mock(), unused).doStream({ prompt });
  await expect(withBackup(mock("401 unauthorized"), unused).doStream({ prompt })).rejects.toThrow("401");
  expect(unused.doStreamCalls).toHaveLength(0);
});

it("switches to the backup when the main model stays silent, but never after it has answered", async () => {
  const prompt = [{ role: "user" as const, content: [{ type: "text" as const, text: "hi" }] }];
  const streaming = (first: LanguageModelV4StreamPart[], thenHang: boolean) =>
    new MockLanguageModelV4({
      doStream: async () => ({
        stream: new ReadableStream<LanguageModelV4StreamPart>({
          start: (out) => {
            first.forEach((part) => out.enqueue(part));
            if (!thenHang) out.close();
          },
        }),
      }),
    });
  const read = async (model: ReturnType<typeof withBackup>) => {
    const parts: LanguageModelV4StreamPart[] = [];
    const reader = (await model.doStream({ prompt })).stream.getReader();
    for (let r = await reader.read(); !r.done; r = await reader.read()) parts.push(r.value);
    return parts;
  };
  const answer = say("hello")("");

  const neverConnects = new MockLanguageModelV4({ doStream: () => new Promise(() => {}) });
  const connectsThenSilent = streaming([{ type: "stream-start", warnings: [] }], true);
  const errorInStream = streaming([{ type: "error", error: new Error("503 high demand") }], false);
  for (const main of [neverConnects, connectsThenSilent, errorInStream]) {
    const backup = streaming(answer, false);
    expect(await read(withBackup(main, backup, 50))).toEqual([
      { type: "response-metadata", modelId: backup.modelId },
      ...answer,
    ]);
    expect(backup.doStreamCalls).toHaveLength(1);
  }

  const unused = streaming(answer, false);
  expect(await read(withBackup(streaming(answer, false), unused, 50))).toEqual(answer);
  const lateError = [...answer.slice(0, 2), { type: "error" as const, error: new Error("503") }];
  expect(await read(withBackup(streaming(lateError, false), unused, 50))).toEqual(lateError);
  expect(unused.doStreamCalls).toHaveLength(0);
});

it("pushes each order stage to its owner, and to nobody else", async () => {
  const fast = createApp(conn.db, { ...testEnv, ORDER_STAGE_SECONDS: 1 });
  const live = await new Promise<Server>((resolve) => {
    const s = fast.listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(live.address() as AddressInfo).port}/api`;
  const newUser = async () => {
    const res = await request(base).post("/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
    return { Authorization: `Bearer ${res.body.token}` };
  };
  const owner = await newUser();
  const found = await request(base).get("/restaurants?query=dosa").set(owner);
  const dish_id = found.body.restaurants[0].matching_dishes[0].dish_id;
  await request(base).post("/cart/items").set(owner).send({ dish_id, quantity: 1 });
  const { confirmation_id } = (await request(base).post("/orders/preview").set(owner)).body;
  const { order_id } = (await request(base).post("/orders").set(owner).send({ confirmation_id })).body;

  await request(base).get(`/orders/${order_id}/stream`).set(await newUser()).expect(404);
  const text = await (await fetch(`${base}/orders/${order_id}/stream`, { headers: owner })).text();
  const stages = [...text.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]!).status);
  expect([...new Set(stages)]).toEqual(["PLACED", "ACCEPTED", "PREPARING", "OUT_FOR_DELIVERY", "DELIVERED"]);
  live.close();
});

it("remembers what the user orders most, but not cancelled orders or other users", async () => {
  const chat = await newChat();
  const order = async (dish_id: string) => {
    steps = [useTool("add_to_cart", () => ({ dish_id })), useTool("preview_order", () => ({})), say("Shall I order?")];
    await chat.say("Order it");
    steps = [useTool("place_order", lastId), say("Done")];
    await chat.say("Yes, confirm");
    return (await chat.get("/orders")).orders[0].order_id as string;
  };
  const cancelled = await order("D0001");
  steps = [useTool("cancel_order", () => ({ order_id: cancelled })), say("Are you sure?")];
  await chat.say("Cancel it");
  steps = [useTool("cancel_order", () => ({ order_id: cancelled })), say("Cancelled")];
  await chat.say("Yes, cancel it");
  steps = [say("Hi")];
  prompts = [];
  await chat.say("Hello");
  expect(prompts[0]).not.toContain("Dishes this user orders most");

  await order("D0001");
  steps = [say("Hi")];
  prompts = [];
  await chat.say("My usual please");
  expect(prompts[0]).toContain("dish_id D0001, ordered 1 times");

  steps = [say("Hi")];
  prompts = [];
  await (await newChat()).say("My usual please");
  expect(prompts[0]).not.toContain("Dishes this user orders most");
});

it("knows the time in India on a server in any time zone", () => {
  expect(describeIndianTime(new Date("2026-12-23T14:35:00Z"))).toMatch(/^Wednesday.*8:05\s?pm, dinner time$/i);
  expect(describeIndianTime(new Date("2026-12-23T19:40:00Z"))).toMatch(/^Thursday.*1:10\s?am, late night time$/i);
  expect(describeIndianTime(new Date("2026-12-23T23:29:00Z"))).toContain("late night");
  expect(describeIndianTime(new Date("2026-12-23T23:30:00Z"))).toContain("breakfast");
});
