import http, { type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import type { LanguageModelV4, LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { withBackup } from "../src/agent/provider.js";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";

/**
 * What happens when the AI fails, above all right after place_order.
 * The AI is scripted and every user is new, so no real model and no live order is involved.
 */
const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
const usage = {
  inputTokens: { total: 1, noCache: 1, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: 1, reasoning: undefined },
};
type Reply = ReadableStream<LanguageModelV4StreamPart>;
type Step = (prompt: string) => Reply;

const parts = (...chunks: LanguageModelV4StreamPart[]): Reply => simulateReadableStream({ chunks });
const finish = (unified: "stop" | "tool-calls" | "error" | "length"): LanguageModelV4StreamPart => ({
  type: "finish", finishReason: { unified, raw: unified }, usage,
});
const words = (delta: string): LanguageModelV4StreamPart[] => [
  { type: "text-start", id: "t" }, { type: "text-delta", id: "t", delta }, { type: "text-end", id: "t" },
];
const call = (toolName: string, input: string): LanguageModelV4StreamPart => ({
  type: "tool-call", toolCallId: `call_${Math.random()}`, toolName, input,
});
const say = (text: string): Step => () => parts(...words(text), finish("stop"));
const use = (tool: string, input: object | string = {}): Step => () =>
  parts(call(tool, typeof input === "string" ? input : JSON.stringify(input)), finish("tool-calls"));
const lastId = (prompt: string) => JSON.stringify({ confirmation_id: prompt.match(/cnf_[a-f0-9]+/g)?.at(-1) ?? "none" });
const place: Step = (prompt) => parts(call("place_order", lastId(prompt)), finish("tool-calls"));
const empty: Step = () => parts(finish("stop"));
const broken = (message: string): Step => () => { throw new Error(message); };
/** Starts the reply and then never says another word. */
const silence: Step = () => new ReadableStream({ start: (out) => out.enqueue({ type: "stream-start", warnings: [] }) });
/** The connection to the AI closes in the middle, with no finish. */
const cutOff: Step = () => parts(...words("Placing it n").slice(0, 2));

let conn: DbConnection;
let steps: Step[] = [];
const servers: Server[] = [];
const scripted = (modelId = "main", script = () => steps): MockLanguageModelV4 =>
  new MockLanguageModelV4({
    modelId,
    doStream: async ({ prompt }) => ({ stream: (script().shift() ?? broken("429 quota exceeded per day"))(JSON.stringify(prompt)) }),
  });

async function start(modelOverride: LanguageModelV4, options: { maxSteps?: number; mcpUrl?: string } = {}) {
  const server = await new Promise<Server>((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride, ...options }).listen(0, "127.0.0.1", () => resolve(s));
  });
  servers.push(server);
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
let base: string;

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  base = await start(scripted());
});
beforeEach(() => { steps = []; });
afterAll(async () => {
  for (const s of servers) { s.closeAllConnections(); s.close(); }
  await conn.close();
});

async function person(url = base) {
  const { body } = await request(url).post("/api/eval/token").send({ diet: "veg", allergens: [], city: "Bengaluru", budget: 5000 });
  const auth = { Authorization: `Bearer ${body.token}` };
  let session: string | undefined;
  const get = async (path: string) => (await request(url).get(`/api${path}`).set(auth)).body;
  const read = (text: string) => {
    const events = [...text.matchAll(/^event: (.*)\ndata: (.*)$/gm)].map((m) => ({ event: m[1]!, data: JSON.parse(m[2]!) }));
    session ??= events.find((e) => e.event === "session")?.data.session_id;
    return {
      say: events.filter((e) => e.event === "text").map((e) => e.data.delta).join(""),
      error: events.find((e) => e.event === "error")?.data.code as string | undefined,
      done: events.some((e) => e.event === "done"),
    };
  };
  const chat = async (message: string, extra: object = {}) =>
    read((await request(url).post("/api/chat").set(auth).send({ message, session_id: session, ...extra })).text);
  return {
    chat,
    url,
    auth,
    session: () => session,
    orders: async () => (await get("/orders")).orders as Array<{ order_id: string }>,
    cart: () => get("/cart"),
    lastReply: async () => (await get(`/chat/sessions/${session}`)).messages.at(-1).content as string,
    lastTool: async () => (await get(`/chat/sessions/${session}`)).messages.at(-1).tool_trace.at(-1),
    cancel: (id: string) => request(url).post(`/api/orders/${id}/cancel`).set(auth).send({}).expect(200),
    /** Orders what is in the cart from the cart page, not from the chat. */
    orderFromCart: async () => {
      const { body } = await request(url).post("/api/orders/preview").set(auth);
      return (await request(url).post("/api/orders").set(auth).send({ confirmation_id: body.confirmation_id }).expect(201)).body.order.order_id as string;
    },
    /** A chat that has reached the summary and waits for a yes. */
    async atSummary() {
      steps = [use("add_to_cart", { dish_id: "D0001" }), use("preview_order"), say("₹343. Shall I order?")];
      await chat("One masala dosa");
      return this;
    },
  };
}
type Person = Awaited<ReturnType<typeof person>>;

/** One order exists, and the user can read its number in the reply and in the saved chat. */
async function expectOneVisibleOrder(p: Person, reply: { say: string }) {
  const orders = await p.orders();
  expect(orders).toHaveLength(1);
  expect(reply.say).toContain(orders[0]!.order_id);
  expect(await p.lastReply()).toContain(orders[0]!.order_id);
}

// --- After place_order has worked ---

it.each<[string, Step]>([
  ["is out of quota (429)", broken("429 RESOURCE_EXHAUSTED: quota exceeded")],
  ["is busy (503)", broken("503 The model is overloaded")],
  ["loses its connection", broken("fetch failed")],
  ["rejects the key (401)", broken("401 invalid api key")],
  ["answers with nothing", empty],
  ["stops with an error reason and no text", () => parts(finish("error"))],
  ["is cut off in the middle of a word", cutOff],
  ["sends an error in the middle of its text", () => parts(...words("Great, ").slice(0, 2), { type: "error", error: new Error("500 internal") })],
])("keeps one visible order when the AI, right after placing it, %s", async (_name, after) => {
  const p = await (await person()).atSummary();
  steps = [place, after];
  await expectOneVisibleOrder(p, await p.chat("Yes, place the order."));
});

it("keeps one visible order when the AI goes silent after placing it", async () => {
  const p = await (await person()).atSummary();
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const shorter = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => realTimeout(ms === 90_000 ? 1_500 : ms));
  steps = [place, silence];
  const reply = await p.chat("Yes, place the order.");
  shorter.mockRestore();
  await expectOneVisibleOrder(p, reply);
});

it("keeps one visible order when the step limit is reached by placing it", async () => {
  const p = await (await person(await start(scripted(), { maxSteps: 3 }))).atSummary();
  steps = [use("view_cart"), use("view_cart"), place];
  await expectOneVisibleOrder(p, await p.chat("Yes, place the order."));
});

it("does not order again when a backup model takes over and repeats place_order", async () => {
  const main: Step[] = [use("add_to_cart", { dish_id: "D0001" }), use("preview_order"), say("₹343. Shall I order?"), place];
  const backup: Step[] = [place, place, say("Done, your order is placed.")];
  const p = await person(await start(withBackup(scripted("main", () => main), scripted("backup", () => backup))));
  await p.chat("One masala dosa");
  await expectOneVisibleOrder(p, await p.chat("Yes, place the order."));
  expect(backup).toEqual([]);
});

it("orders once when the AI calls place_order twice in one step", async () => {
  const p = await (await person()).atSummary();
  steps = [(prompt) => parts(call("place_order", lastId(prompt)), call("place_order", lastId(prompt)), finish("tool-calls")), say("Placed.")];
  await expectOneVisibleOrder(p, await p.chat("Yes, place the order."));
});

it("orders once when the same yes arrives five times together", async () => {
  const p = await (await person()).atSummary();
  steps = [...Array(5).fill(place), ...Array(5).fill(say("Placed."))];
  await Promise.all(Array.from({ length: 5 }, () => p.chat("Yes, place the order.")));
  expect(await p.orders()).toHaveLength(1);
});

it("orders once when the button is pressed five times together", async () => {
  const p = await (await person()).atSummary();
  const { rows } = await conn.pool.query("select id from order_confirmations where user_id = (select user_id from chat_sessions where id = $1)", [p.session()]);
  await Promise.all(Array.from({ length: 5 }, () => p.chat("Yes, place this order.", { confirmation_id: rows[0].id })));
  expect(await p.orders()).toHaveLength(1);
});

it.each([["the AI is back", true], ["the AI is still down", false]])(
  "a second yes after a failure does not order again and does not hide the order, when %s", async (_name, back) => {
    const p = await (await person()).atSummary();
    steps = [place, broken("503 overloaded")];
    await p.chat("Yes, place the order.");
    steps = back ? [place, say("It was already placed.")] : [];
    const again = await p.chat("Yes, place the order.");
    const orders = await p.orders();
    expect(orders).toHaveLength(1);
    expect(again.say).not.toContain("Nothing is ordered yet");
    if (back) expect(await p.lastTool()).toMatchObject({ name: "place_order", is_error: true, data: { error: "CONFIRMATION_ALREADY_USED" } });
    else expect(again.say).toContain(orders[0]!.order_id);
  }
);

it("does not say that nothing is ordered when the summary was ordered from the cart page", async () => {
  const p = await (await person()).atSummary();
  const id = await p.orderFromCart();
  const reply = await p.chat("yes");
  expect(reply.say).toContain(id);
  expect(reply.say).not.toContain("Nothing is ordered yet");
});

it("does not call a cancelled order placed", async () => {
  const p = await (await person()).atSummary();
  steps = [place, broken("503 overloaded")];
  await p.chat("Yes, place the order.");
  const [order] = await p.orders();
  await p.cancel(order!.order_id);
  const { say: reply } = await p.chat("yes");
  expect(reply).toContain(`${order!.order_id} was cancelled`);
  expect(reply).not.toContain("is placed");
});

/** Holds the user's cart row, so that place_order has to wait in the middle of its work. */
async function holdCart(p: Person) {
  const client = await conn.pool.connect();
  await client.query("begin");
  await client.query("select 1 from carts where user_id = (select user_id from chat_sessions where id = $1) for update", [p.session()]);
  return async () => { await client.query("commit"); client.release(); };
}

it.each(["the user presses Stop", "the AI time limit runs out"])("tells the truth when %s while place_order is still working", async (how) => {
  const p = await (await person()).atSummary();
  const letGo = await holdCart(p);
  steps = [place, silence];
  const realTimeout = AbortSignal.timeout.bind(AbortSignal);
  const shorter = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => realTimeout(ms === 90_000 && how.includes("limit") ? 600 : ms));
  const stop = new AbortController();
  const sent = fetch(`${p.url}/api/chat`, {
    method: "POST", signal: stop.signal, headers: { ...p.auth, "Content-Type": "application/json" },
    body: JSON.stringify({ message: "Yes, place the order.", session_id: p.session() }),
  }).then((r) => r.text()).catch(() => "");
  await sleep(500);
  if (how.includes("Stop")) stop.abort();
  await sleep(500);
  await letGo();
  await sent;
  await vi.waitFor(async () => expect(await p.orders()).toHaveLength(1), 3000);
  await sleep(700);
  shorter.mockRestore();
  const [order] = await p.orders();
  const saved = await p.lastReply();
  expect(saved).not.toContain("No order was placed");
  expect(saved).toContain(order!.order_id);
});

/**
 * A server with a bad network between Genie and /mcp. It passes everything on, but the answer to
 * place_order is lost: after the server has finished, or "early", while it is still working.
 */
async function startWithBadNetwork() {
  const network: { loses: "nothing" | "answer" | "early" } = { loses: "nothing" };
  let target = "";
  const proxy = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const body = Buffer.concat(chunks);
      const lose = body.includes('"place_order"') && network.loses !== "nothing";
      const onward = http.request(`${target}/mcp`, { method: req.method, headers: req.headers }, (answer) => {
        if (lose) return void answer.resume().on("end", () => res.destroy());
        res.writeHead(answer.statusCode!, answer.headers);
        answer.pipe(res);
      });
      onward.end(body);
      if (lose && network.loses === "early") setTimeout(() => res.destroy(), 300);
    });
  });
  await new Promise<void>((resolve) => proxy.listen(0, "127.0.0.1", resolve));
  servers.push(proxy);
  target = await start(scripted(), { mcpUrl: `http://127.0.0.1:${(proxy.address() as AddressInfo).port}/mcp` });
  return { url: target, network };
}

it.each([["", ""], [" with spaces around the id", " "]])("tells the truth when the answer of place_order is lost%s", async (_name, space) => {
  const { url, network } = await startWithBadNetwork();
  const p = await (await person(url)).atSummary();
  network.loses = "answer";
  steps = [(prompt) => parts(call("place_order", lastId(prompt).replace("cnf_", `${space}cnf_`)), finish("tool-calls")), broken("503 overloaded")];
  const reply = await p.chat("Yes, place the order.");
  await expectOneVisibleOrder(p, reply);
  expect(reply.say).toContain("is placed");
});

it("tells the truth when the connection is lost while place_order is still working", async () => {
  const { url, network } = await startWithBadNetwork();
  const p = await (await person(url)).atSummary();
  const letGo = await holdCart(p);
  network.loses = "early";
  steps = [place, broken("503 overloaded")];
  const sent = p.chat("Yes, place the order.");
  await sleep(900);
  await letGo();
  await expectOneVisibleOrder(p, await sent);
});

// --- Orders from before this message, and cancelled orders ---

/** One order is placed and the chat has moved on. */
async function afterOneOrder(url?: string) {
  const p = await (await person(url)).atSummary();
  steps = [place, say("Placed.")];
  await p.chat("Yes, place the order.");
  return { p, id: (await p.orders())[0]!.order_id };
}

it("does not call an earlier order new when a yes answers another question", async () => {
  const { p, id } = await afterOneOrder();
  steps = [say("Shall I show you some desserts?")];
  await p.chat("I want something sweet too");
  const { say: reply } = await p.chat("yes");
  expect(reply).toMatch(new RegExp(`did not order anything.*${id}.* was placed on `));
  expect(reply).not.toMatch(/is placed|arriving/);
});

it("does not call an order from hours ago new when the user answers an old summary", async () => {
  const p = await (await person()).atSummary();
  const id = await p.orderFromCart();
  await conn.pool.query("update chat_messages set created_at = created_at - interval '3 hours' where session_id = $1", [p.session()]);
  await conn.pool.query("update orders set placed_at = placed_at - interval '2 hours' where id = $1", [id]);
  const { say: reply } = await p.chat("yes");
  expect(reply).toMatch(new RegExp(`did not order anything.*${id}.* was placed on `));
  expect(reply).not.toMatch(/is placed|arriving/);
});

it.each([["an earlier", false], ["a cancelled", true]])("does not call %s order new when the AI repeats its id and the answer is lost", async (_name, cancelled) => {
  const { url, network } = await startWithBadNetwork();
  const { p, id } = await afterOneOrder(url);
  if (cancelled) await p.cancel(id);
  network.loses = "answer";
  steps = [place, say("Let me check that.")];
  const reply = await p.chat("Order one more dosa");
  expect(reply.say).not.toContain("is placed");
  expect(await p.lastReply()).not.toContain("is placed");
  expect(await p.orders()).toHaveLength(1);
});

it("keeps the order visible when the AI repeats place_order and then fails", async () => {
  const { p, id } = await afterOneOrder();
  steps = [place, broken("503 overloaded")];
  const reply = await p.chat("Yes, place the order.");
  expect(reply.say).toContain(id);
  expect(await p.lastReply()).toContain(id);
  expect(await p.lastReply()).not.toMatch(/No order was placed|is placed/);
  expect(await p.orders()).toHaveLength(1);
});

it.each<[string, Step]>([["finishes", say("Done, as you asked.")], ["fails", broken("503 overloaded")]])(
  "says cancelled, not placed, when the order is cancelled in the same reply and the AI %s", async (_name, after) => {
    const p = await (await person()).atSummary();
    steps = [place, (prompt) => parts(call("cancel_order", JSON.stringify({ order_id: prompt.match(/ORD-[A-F0-9]+/g)!.at(-1) })), finish("tool-calls")), after];
    const reply = await p.chat("Yes, place the order.");
    const [order] = await p.orders();
    expect(reply.say).toContain(`${order!.order_id} was cancelled`);
    expect(await p.lastReply()).not.toMatch(/is placed|No order was placed/);
  }
);

it("does not say that a cancelled order is already placed when its button is pressed again", async () => {
  const { p, id } = await afterOneOrder();
  await p.cancel(id);
  const { rows } = await conn.pool.query("select confirmation_id from orders where id = $1", [id]);
  const { say: reply } = await p.chat("Yes, place this order.", rows[0]);
  expect(reply).toContain(`${id} was cancelled`);
  expect(reply).not.toContain("already placed");
  expect(await p.orders()).toHaveLength(1);
});

it("never shows or uses another user's order when the answer is lost", async () => {
  const { p: other, id } = await afterOneOrder();
  const { rows } = await conn.pool.query("select confirmation_id from orders where id = $1", [id]);
  const { url, network } = await startWithBadNetwork();
  const p = await person(url);
  network.loses = "answer";
  steps = [use("place_order", rows[0]), broken("503 overloaded")];
  expect((await p.chat("Yes, place the order.")).say).not.toContain(id);
  expect(await p.lastReply()).not.toContain(id);
  expect([(await p.orders()).length, (await other.orders()).length]).toEqual([0, 1]);
});

it("does not let a backup fill the cart and order again in the reply that placed the order", async () => {
  const main: Step[] = [use("add_to_cart", { dish_id: "D0001" }), use("preview_order"), say("₹343. Shall I order?"), place];
  const backup: Step[] = [use("add_to_cart", { dish_id: "D0001" }), use("preview_order"), place, say("Done.")];
  const p = await person(await start(withBackup(scripted("main", () => main), scripted("backup", () => backup))));
  await p.chat("One masala dosa");
  await expectOneVisibleOrder(p, await p.chat("Yes, place the order."));
  expect(await p.lastTool()).toMatchObject({ name: "place_order", is_error: true, data: { error: "CONFIRMATION_REQUIRES_USER_REPLY" } });
});

// --- Before anything is ordered ---

it.each<[string, Step[]]>([
  ["no confirmation id", [use("place_order", {})]],
  ["an invented confirmation id", [use("place_order", { confirmation_id: "cnf_made_up" })]],
  ["a number as the id", [use("place_order", { confirmation_id: 12345 })]],
  ["broken JSON", [use("place_order", '{"confirmation_id": "cnf_')]],
  ["a tool that does not exist", [use("confirm_and_pay", { amount: 343 })]],
  ["broken JSON for the cart", [use("add_to_cart", '{"dish_id":')]],
  ["a negative quantity", [use("add_to_cart", { dish_id: "D0001", quantity: -4 })]],
])("orders nothing when the AI calls a tool with %s", async (_name, bad) => {
  const p = await (await person()).atSummary();
  steps = [...bad, say("Sorry, that did not work. Shall I try again?")];
  const reply = await p.chat("Yes, place the order.");
  expect(reply).toMatchObject({ done: true, error: undefined, say: expect.stringContaining("did not work") });
  expect(await p.orders()).toEqual([]);
  expect((await p.cart()).items).toMatchObject([{ dish_id: "D0001", quantity: 1 }]);
});

it("does not order when the AI only says that it will, and never calls the tool", async () => {
  const p = await (await person()).atSummary();
  steps = [say("Placing it now.")];
  await p.chat("Yes, place the order.");
  expect(await p.orders()).toEqual([]);
});

it("does not leave the user with an empty reply", async () => {
  const p = await person();
  steps = [empty];
  const reply = await p.chat("show me a dosa under 300");
  expect(reply.say.trim()).not.toBe("");
  expect(reply.error).toBeDefined();
  steps = [say("Hello again.")];
  expect((await p.chat("hello")).say).toBe("Hello again.");
});

it("asks the backup when the main model answers with nothing", async () => {
  const backup: Step[] = [say("Here I am.")];
  const p = await person(await start(withBackup(scripted("main", () => [empty]), scripted("backup", () => backup))));
  expect((await p.chat("hello")).say).toBe("Here I am.");
});

it.each<[string, Step, string]>([
  ["429", broken("429 quota exceeded"), "MODEL_QUOTA_EXCEEDED"],
  ["503", broken("503 high demand"), "MODEL_BUSY"],
  ["500", broken("500 internal error"), "MODEL_ERROR"],
  ["a lost connection", broken("fetch failed"), "MODEL_NETWORK_ERROR"],
])("says honestly that nothing is ordered after %s in the middle of a cart change", async (_name, failure, code) => {
  const p = await person();
  steps = [use("add_to_cart", { dish_id: "D0001" }), failure];
  expect((await p.chat("One masala dosa")).error).toBe(code);
  expect(await p.lastReply()).toContain("No order was placed");
  expect(await p.orders()).toEqual([]);
  expect((await p.cart()).items).toHaveLength(1);
});
