import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";

const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
const usage = {
  inputTokens: { total: 10, noCache: 10, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 5, text: 5, reasoning: undefined },
};

let conn: DbConnection;
let app: ReturnType<typeof createApp>;
let token: string;
let nextHandler: (prompt: unknown) => ReadableStream<LanguageModelV4StreamPart>;

const replyText = (text: string) =>
  simulateReadableStream<LanguageModelV4StreamPart>({
    chunks: [
      { type: "text-start", id: "v1" },
      { type: "text-delta", id: "v1", delta: text },
      { type: "text-end", id: "v1" },
      { type: "finish", finishReason: { unified: "stop", raw: "stop" }, usage },
    ],
  });

const mockModel = new MockLanguageModelV4({
  modelId: "voice-mock",
  doStream: async ({ prompt }) => ({ stream: nextHandler(prompt) }),
});

beforeAll(async () => {
  await runMigrations(testEnv.TEST_DATABASE_URL);
  conn = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());
  app = createApp(conn.db, testEnv, { modelOverride: mockModel });
  const evalRes = await request(app)
    .post("/api/eval/token")
    .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
  token = evalRes.body.token;
});

beforeEach(() => {
  nextHandler = () => replyText("Two masala dosas under 300");
});

afterAll(async () => {
  await conn.close();
});

it("requires authentication on POST /api/voice/transcribe", async () => {
  const res = await request(app)
    .post("/api/voice/transcribe")
    .set("Content-Type", "audio/webm")
    .send(Buffer.from("fake-audio"));
  expect(res.status).toBe(401);
});

it("rejects unsupported MIME types with 415", async () => {
  const res = await request(app)
    .post("/api/voice/transcribe")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "text/plain")
    .send("not audio");
  expect(res.status).toBe(415);
  expect(res.body.error).toBe("UNSUPPORTED_MEDIA_TYPE");
});

it("rejects empty audio clips with 400", async () => {
  const res = await request(app)
    .post("/api/voice/transcribe")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/webm")
    .send(Buffer.alloc(0));
  expect(res.status).toBe(400);
  expect(res.body.error).toBe("VALIDATION_ERROR");
});

it("rejects audio clips larger than 2 MB with 413", async () => {
  const tooBig = Buffer.alloc(2 * 1024 * 1024 + 10, 1);
  const res = await request(app)
    .post("/api/voice/transcribe")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/webm")
    .send(tooBig);
  expect(res.status).toBe(413);
  expect(res.body.error).toBe("PAYLOAD_TOO_LARGE");
});

it("rejects invalid lang query parameter with 400", async () => {
  const res = await request(app)
    .post("/api/voice/transcribe?lang=fr-FR")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/webm")
    .send(Buffer.from("fake-audio"));
  expect(res.status).toBe(400);
  expect(res.body.error).toBe("VALIDATION_ERROR");
});

it("transcribes audio clips with mocked model for en-IN and hi-IN", async () => {
  let seenPrompt = "";
  nextHandler = (prompt) => {
    seenPrompt = JSON.stringify(prompt);
    return replyText("  दो मसाला डोसा  ");
  };
  const res = await request(app)
    .post("/api/voice/transcribe?lang=hi-IN")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/webm;codecs=opus")
    .send(Buffer.from("sample-webm-bytes"));
  expect(res.status).toBe(200);
  expect(res.body).toEqual({ text: "दो मसाला डोसा" });
  expect(seenPrompt).toContain("Hindi");
});

it("maps quota and provider errors safely without leaking secrets", async () => {
  nextHandler = () => {
    throw new Error("429 RESOURCE_EXHAUSTED quota exceeded AIzaSECRETKEY123");
  };
  const res = await request(app)
    .post("/api/voice/transcribe?lang=en-IN")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/mp4")
    .send(Buffer.from("sample-mp4-bytes"));
  expect(res.status).toBe(429);
  expect(res.body.error).toBe("MODEL_QUOTA_EXCEEDED");
  expect(JSON.stringify(res.body)).not.toContain("AIzaSECRETKEY123");
});
