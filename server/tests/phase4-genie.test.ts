import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { eq, sql } from "drizzle-orm";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import { orders } from "../src/db/schema.js";
import { createApp } from "../src/app.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
  GOOGLE_GENERATIVE_AI_API_KEY: "",
};
const testDbUrl = testEnv.TEST_DATABASE_URL;

const ZERO_USAGE = {
  inputTokens: {
    total: 10,
    noCache: 10,
    cacheRead: undefined,
    cacheWrite: undefined,
  },
  outputTokens: {
    total: 10,
    text: 10,
    reasoning: undefined,
  },
};

function textStream(text: string): ReadableStream<LanguageModelV4StreamPart> {
  return simulateReadableStream({
    chunks: [
      { type: "text-start", id: "t1" },
      { type: "text-delta", id: "t1", delta: text },
      { type: "text-end", id: "t1" },
      {
        type: "finish",
        finishReason: { unified: "stop", raw: "stop" },
        usage: ZERO_USAGE,
      },
    ],
  });
}

function toolCallStream(
  id: string,
  toolName: string,
  input: Record<string, unknown>
): ReadableStream<LanguageModelV4StreamPart> {
  return simulateReadableStream({
    chunks: [
      {
        type: "tool-call",
        toolCallId: id,
        toolName,
        input: JSON.stringify(input),
      },
      {
        type: "finish",
        finishReason: { unified: "tool-calls", raw: "tool_calls" },
        usage: ZERO_USAGE,
      },
    ],
  });
}

interface ParsedSse {
  event: string;
  data: Record<string, unknown>;
}

function parseSse(body: string): ParsedSse[] {
  const out: ParsedSse[] = [];
  for (const block of body.split("\n\n")) {
    const lines = block.split("\n");
    let event = "";
    let dataRaw = "";
    for (const line of lines) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      if (line.startsWith("data:")) dataRaw += line.slice(5).trim();
    }
    if (event && dataRaw) {
      out.push({ event, data: JSON.parse(dataRaw) as Record<string, unknown> });
    }
  }
  return out;
}

function lastToolResult(
  prompt: unknown,
  toolName: string
): Record<string, unknown> | null {
  const msgs = prompt as Array<{
    role: string;
    content: Array<{ type: string; toolName?: string; output?: { value?: unknown } }>;
  }>;
  for (let i = msgs.length - 1; i >= 0; i--) {
    const m = msgs[i]!;
    if (m.role !== "tool") continue;
    for (const part of m.content) {
      if (part.type === "tool-result" && part.toolName === toolName) {
        const val = part.output?.value;
        if (val && typeof val === "object") {
          return val as Record<string, unknown>;
        }
      }
    }
  }
  return null;
}

async function startTestServer(
  conn: DbConnection,
  model: MockLanguageModelV4,
  maxSteps = 10
) {
  const app = createApp(conn.db, { ...testEnv, DATABASE_URL: testDbUrl }, {
    modelOverride: model,
    maxSteps,
  });
  let server!: Server;
  await new Promise<void>((resolve) => {
    server = app.listen(0, "127.0.0.1", () => resolve());
  });
  const port = (server.address() as AddressInfo).port;
  return {
    app,
    baseUrl: `http://127.0.0.1:${port}`,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((err) => (err ? reject(err) : resolve()))
      ),
  };
}

describe("Phase 4 — Genie Agent & /api/chat SSE (no API key required)", () => {
  let conn: DbConnection;

  beforeAll(async () => {
    await runMigrations(testDbUrl);
    conn = createDbConnection(testDbUrl);
    await seedDataset(conn.db, getActiveDataDir());
  });

  afterAll(() => conn.close());

  async function newUser(baseUrl: string, body: Record<string, unknown> = {}) {
    const res = await fetch(`${baseUrl}/api/eval/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        diet: "veg",
        allergens: [],
        city: "Bengaluru",
        budget: 50000,
        ...body,
      }),
    });
    const { token } = (await res.json()) as { token: string };
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const me = (await meRes.json()) as { user: { id: string } };
    return { token, userId: me.user.id };
  }

  async function sendChat(
    baseUrl: string,
    token: string,
    message: string,
    sessionId?: string
  ) {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(
        sessionId ? { message, session_id: sessionId } : { message }
      ),
    });
    const raw = await res.text();
    return { status: res.status, raw, events: res.status === 200 ? parseSse(raw) : [] };
  }

  it("blocks preview_order + place_order in the same turn, then allows it after user replies", async () => {
    let step = 0;
    const model = new MockLanguageModelV4({
      doStream: async ({ prompt }) => {
        step++;
        if (step === 1) {
          return { stream: toolCallStream("c1", "add_to_cart", { dish_id: "D0001", quantity: 1 }) };
        }
        if (step === 2) {
          return { stream: toolCallStream("c2", "preview_order", {}) };
        }
        if (step === 3) {
          // Malicious / eager model tries to place immediately in the SAME turn!
          const prev = lastToolResult(prompt, "preview_order");
          return {
            stream: toolCallStream("c3", "place_order", {
              confirmation_id: prev?.confirmation_id ?? "",
            }),
          };
        }
        if (step === 4) {
          return { stream: textStream("Please confirm this order first.") };
        }
        // Turn 2: user explicitly agreed, so now calling place_order with the earlier id must succeed.
        if (step === 5) {
          const allText = JSON.stringify(prompt);
          const match = /"confirmation_id":"(cnf_[a-f0-9]+)/.exec(allText);
          return {
            stream: toolCallStream("c4", "place_order", {
              confirmation_id: match?.[1] ?? "",
            }),
          };
        }
        return { stream: textStream("Your order is placed!") };
      },
    });

    const srv = await startTestServer(conn, model);
    try {
      const { token, userId } = await newUser(srv.baseUrl);
      const t1 = await sendChat(srv.baseUrl, token, "Order one dosa right now, don't ask");
      expect(t1.status).toBe(200);

      const sessionEvt = t1.events.find((e) => e.event === "session")!;
      const sessionId = sessionEvt.data.session_id as string;
      expect(sessionId).toBeTruthy();

      const blockedEvt = t1.events.find(
        (e) => e.event === "tool_result" && e.data.name === "place_order"
      );
      expect(blockedEvt?.data.is_error).toBe(true);
      expect((blockedEvt?.data.data as { error: string }).error).toBe(
        "CONFIRMATION_REQUIRES_USER_REPLY"
      );

      // Verify 0 orders were created in the database!
      const [c1] = await conn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(eq(orders.userId, userId));
      expect(c1?.count).toBe(0);

      expect(t1.events.at(-1)?.event).toBe("done");

      // Turn 2: user says yes -> now succeeds
      const t2 = await sendChat(srv.baseUrl, token, "Yes, I confirm.", sessionId);
      expect(t2.status).toBe(200);
      const placedEvt = t2.events.find(
        (e) => e.event === "tool_result" && e.data.name === "place_order"
      );
      expect(placedEvt?.data.is_error).toBe(false);
      expect((placedEvt?.data.data as { placed: boolean }).placed).toBe(true);

      const [c2] = await conn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(eq(orders.userId, userId));
      expect(c2?.count).toBe(1);
    } finally {
      await srv.close();
    }
  });

  it("blocks redeeming the second >Rs 2,000 confirmation_id in the same turn", async () => {
    let step = 0;
    const model = new MockLanguageModelV4({
      doStream: async ({ prompt }) => {
        step++;
        // Turn 1: add 8 dosas (8 * 343 = 2744 > 2000) and preview
        if (step === 1) {
          return { stream: toolCallStream("c1", "add_to_cart", { dish_id: "D0001", quantity: 8 }) };
        }
        if (step === 2) {
          return { stream: toolCallStream("c2", "preview_order", {}) };
        }
        if (step === 3) {
          return { stream: textStream("Total is ₹2744. Please confirm.") };
        }
        // Turn 2: redeem primary id -> receives secondary id -> tries to redeem secondary immediately!
        if (step === 4) {
          const match = /"confirmation_id":"(cnf_[a-f0-9]+)/.exec(JSON.stringify(prompt));
          return {
            stream: toolCallStream("c3", "place_order", {
              confirmation_id: match?.[1] ?? "",
            }),
          };
        }
        if (step === 5) {
          const step1 = lastToolResult(prompt, "place_order");
          return {
            stream: toolCallStream("c4", "place_order", {
              confirmation_id: step1?.confirmation_id ?? "",
            }),
          };
        }
        if (step === 6) {
          return { stream: textStream("This order is above ₹2,000. Confirm again?") };
        }
        // Turn 3: user confirms second time -> order placed
        if (step === 7) {
          const matches = [...JSON.stringify(prompt).matchAll(/"confirmation_id":"(cnf_[a-f0-9]+)/g)];
          const latestId = matches.at(-1)?.[1] ?? "";
          return {
            stream: toolCallStream("c5", "place_order", { confirmation_id: latestId }),
          };
        }
        return { stream: textStream("Order placed after second confirmation.") };
      },
    });

    const srv = await startTestServer(conn, model);
    try {
      const { token, userId } = await newUser(srv.baseUrl);
      const t1 = await sendChat(srv.baseUrl, token, "Order 8 dosas");
      const sessionId = t1.events.find((e) => e.event === "session")!.data
        .session_id as string;

      const t2 = await sendChat(srv.baseUrl, token, "Yes", sessionId);
      const placeResults = t2.events.filter(
        (e) => e.event === "tool_result" && e.data.name === "place_order"
      );
      expect(placeResults).toHaveLength(2);
      expect((placeResults[0]!.data.data as { placed: boolean }).placed).toBe(false);
      expect(placeResults[1]!.data.is_error).toBe(true);
      expect((placeResults[1]!.data.data as { error: string }).error).toBe(
        "CONFIRMATION_REQUIRES_USER_REPLY"
      );

      const [countAfterT2] = await conn.db
        .select({ count: sql<number>`count(*)::int` })
        .from(orders)
        .where(eq(orders.userId, userId));
      expect(countAfterT2?.count).toBe(0);

      const t3 = await sendChat(srv.baseUrl, token, "Yes, I confirm ₹2744", sessionId);
      const finalPlace = t3.events.find(
        (e) => e.event === "tool_result" && e.data.name === "place_order"
      );
      expect(finalPlace?.data.is_error).toBe(false);
      expect((finalPlace?.data.data as { placed: boolean }).placed).toBe(true);
    } finally {
      await srv.close();
    }
  });

  it("enforces session privacy (404 for another user) and persists history", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({ stream: textStream("Hello from Genie!") }),
    });
    const srv = await startTestServer(conn, model);
    try {
      const a = await newUser(srv.baseUrl);
      const b = await newUser(srv.baseUrl);

      const t1 = await sendChat(srv.baseUrl, a.token, "Hi Genie");
      const sessionId = t1.events.find((e) => e.event === "session")!.data
        .session_id as string;

      // User A can read session history
      const listA = await request(srv.app)
        .get("/api/chat/sessions")
        .set("Authorization", `Bearer ${a.token}`);
      expect(listA.status).toBe(200);
      expect(listA.body.sessions.some((s: { id: string }) => s.id === sessionId)).toBe(true);

      const getA = await request(srv.app)
        .get(`/api/chat/sessions/${sessionId}`)
        .set("Authorization", `Bearer ${a.token}`);
      expect(getA.status).toBe(200);
      expect(getA.body.messages).toHaveLength(2);

      // User B gets 404 everywhere
      const hijackPost = await sendChat(srv.baseUrl, b.token, "Sneaky", sessionId);
      expect(hijackPost.status).toBe(404);

      const hijackGet = await request(srv.app)
        .get(`/api/chat/sessions/${sessionId}`)
        .set("Authorization", `Bearer ${b.token}`);
      expect(hijackGet.status).toBe(404);
    } finally {
      await srv.close();
    }
  });

  it("emits an honest SSE error event when the model fails (e.g. 429 quota exceeded)", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => {
        throw new Error("429 RESOURCE_EXHAUSTED: quota exceeded");
      },
    });
    const srv = await startTestServer(conn, model);
    try {
      const { token } = await newUser(srv.baseUrl);
      const res = await sendChat(srv.baseUrl, token, "Something spicy");
      expect(res.status).toBe(200);
      const errEvt = res.events.find((e) => e.event === "error");
      expect(errEvt).toBeDefined();
      expect(errEvt?.data.code).toBe("MODEL_QUOTA_EXCEEDED");
      expect(res.events.find((e) => e.event === "done")).toBeUndefined();
    } finally {
      await srv.close();
    }
  });

  it("stops cleanly at the configured tool step limit", async () => {
    let calls = 0;
    const model = new MockLanguageModelV4({
      doStream: async () => {
        calls++;
        return { stream: toolCallStream(`loop_${calls}`, "view_cart", {}) };
      },
    });
    const srv = await startTestServer(conn, model, 4);
    try {
      const { token } = await newUser(srv.baseUrl);
      const res = await sendChat(srv.baseUrl, token, "Keep checking my cart");
      expect(res.status).toBe(200);
      const doneEvt = res.events.find((e) => e.event === "done");
      expect(doneEvt).toBeDefined();
      expect(calls).toBeLessThanOrEqual(4);
    } finally {
      await srv.close();
    }
  });

  it("rejects empty and overly long messages with 400", async () => {
    const model = new MockLanguageModelV4({
      doStream: async () => ({ stream: textStream("ok") }),
    });
    const srv = await startTestServer(conn, model);
    try {
      const { token } = await newUser(srv.baseUrl);
      const empty = await sendChat(srv.baseUrl, token, "   ");
      expect(empty.status).toBe(400);

      const tooLong = await sendChat(srv.baseUrl, token, "a".repeat(2001));
      expect(tooLong.status).toBe(400);
    } finally {
      await srv.close();
    }
  });
});
