import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { expect, it } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import {
  buildGenieSystemPrompt,
  buildLatestLanguageInstruction,
} from "../src/agent/prompt.js";

const profile = {
  address: "MG Road, Bengaluru",
  city: "Bengaluru" as const,
  lat: 12.9716,
  lng: 77.5946,
  location_is_estimated: true,
  diet: "veg" as const,
  allergens: ["peanut" as const],
  default_budget: 500,
  updated_at: "2026-12-24T00:00:00.000Z",
};

function okStream(text = "Done."): { stream: ReadableStream<LanguageModelV4StreamPart> } {
  return {
    stream: simulateReadableStream({
      chunks: [
        { type: "text-start", id: "t1" },
        { type: "text-delta", id: "t1", delta: text },
        { type: "text-end", id: "t1" },
        {
          type: "finish",
          finishReason: { unified: "stop", raw: "stop" },
          usage: {
            inputTokens: { total: 4, noCache: 4, cacheRead: 0, cacheWrite: 0 },
            outputTokens: { total: 2, text: 2, reasoning: 0 },
          },
        },
      ],
    }),
  };
}

it("never orders English for a message that may be Hinglish, and ends the prompt with the language rule", () => {
  expect(buildLatestLanguageInstruction("मेरा कार्ट दिखाओ")).toContain("Devanagari");
  // A word list cannot tell Hinglish from English, so the AI decides, and is told how.
  for (const message of ["mujhe dosa do", "ek masala dosa add kar", "isko hata do", "Show my cart and make it one", "yes", "2"]) {
    const rule = buildLatestLanguageInstruction(message);
    expect(rule).not.toMatch(/latest message is in English|ONLY in English/);
    expect(rule).toContain("If its words are English, reply in English, even if earlier messages were in Hindi");
    expect(rule).toContain("If its words are Hindi");
    expect(rule).toContain("too short to tell");
    expect(buildGenieSystemPrompt(profile, "MCP rules", [], new Date(), null, message).endsWith(rule)).toBe(true);
  }
});

it("enforces Roman Hinglish script-matching so Latin messages never trigger Devanagari", () => {
  const hinglishPrompt = buildGenieSystemPrompt(
    profile,
    "MCP rules",
    [],
    new Date(),
    null,
    "Yaar veg dinner under 350 batao"
  );
  expect(hinglishPrompt).toMatch(/Script-matching rule/i);
  expect(hinglishPrompt).toContain("Latin script only");
  expect(hinglishPrompt).toContain("NEVER output Devanagari script unless the user explicitly wrote in Devanagari script");

  const latestRule = buildLatestLanguageInstruction("Yaar veg dinner under 350 batao");
  expect(latestRule).toContain("Latin script only");
  expect(latestRule).toContain("NEVER output Devanagari script");
  expect(hinglishPrompt.endsWith(latestRule)).toBe(true);

  const plainEnglishRule = buildLatestLanguageInstruction(
    "Can you please show my cart and remove the expensive dish for me?"
  );
  expect(plainEnglishRule).toContain("Latin script only");
  expect(plainEnglishRule).toContain("NEVER output Devanagari script");

  // Genuine Devanagari Hindi still gets Devanagari Hindi.
  expect(buildLatestLanguageInstruction("यार वेज डिनर 350 के अंदर बताओ")).toContain("Devanagari");
});

it("treats short Indian-English food queries with ₹, Rs., and dish names as English (never Hinglish)", () => {
  for (const query of [
    "Veg dinner under ₹350",
    "Show me biryani under Rs 300",
    "Jain options open now",
    "Something quick, in 30 mins",
    "Paneer chaat under ₹200",
    "Spicy dosa under ₹250",
    "Veg thali under Rs. 400",
  ]) {
    const rule = buildLatestLanguageInstruction(query);
    expect(rule, query).toContain("It is in English. Reply in English");
    expect(rule, query).toContain("Latin script only");
    expect(rule, query).toContain("NEVER output Devanagari script");
  }

  for (const hinglish of [
    "Yaar kuch meetha chahiye under 250",
    "Yaar veg dinner under 350 batao",
    "Bhai biryani mangwa do",
    "Kuch teekha khana batao",
    "jaldi dosa mangao under 200",
    "bhook lagi, dinner dikha do under 300",
  ]) {
    const rule = buildLatestLanguageInstruction(hinglish);
    expect(rule, hinglish).toContain("Romanized Hinglish");
    expect(rule, hinglish).toContain("Latin script only");
    expect(rule, hinglish).toContain("NEVER output Devanagari script");
  }

  expect(buildLatestLanguageInstruction("कुछ मीठा चाहिए 250 के अंदर")).toContain("Devanagari");
  // Ensure Rule 14 no longer uses "veg dinner under 350" as a Hinglish example.
  const prompt = buildGenieSystemPrompt(profile, "MCP rules", [], new Date(), null, "Veg dinner under ₹350");
  expect(prompt).not.toContain("Yaar veg dinner under 350 batao");
  expect(prompt).toContain("Veg dinner under ₹350");
});

it("sends the language rule to the model after a Hindi exchange", async () => {
  const testEnv = { ...loadEnv(), NODE_ENV: "test" as const, EVAL_TOKEN_RATE_LIMIT_MAX: 10_000 };
  await runMigrations(testEnv.TEST_DATABASE_URL);
  const conn: DbConnection = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());

  const seenPrompts: unknown[] = [];
  const model = new MockLanguageModelV4({
    doStream: async ({ prompt }) => {
      seenPrompts.push(prompt);
      return okStream("ठीक है, मैंने देख लिया।");
    },
  });
  const server: Server = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride: model }).listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  try {
    const { body } = await request(base)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const auth = { Authorization: `Bearer ${body.token}` };

    // Turn 1: Hindi exchange
    const t1 = await request(base).post("/api/chat").set(auth).send({ message: "मुझे कुछ अच्छा खाना चाहिए" });
    const sessionId = [...t1.text.matchAll(/^event: session\ndata: (.*)$/gm)].map((m) => JSON.parse(m[1]!))[0].session_id;

    // Turn 2: English message after Hindi exchange
    seenPrompts.length = 0;
    await request(base)
      .post("/api/chat")
      .set(auth)
      .send({ message: "Show my cart and make it one", session_id: sessionId })
      .expect(200);

    expect(seenPrompts).toHaveLength(1);
    const messages = seenPrompts[0] as Array<{ role: string; content: unknown }>;
    const systemMsg = messages.find((m) => m.role === "system");
    expect(systemMsg).toBeTruthy();
    const systemText = String(systemMsg!.content);
    // Keep Gemini compatibility: system messages only at the beginning of the conversation.
    expect(messages.filter((m) => m.role === "system")).toHaveLength(1);
    expect(systemText).toContain(buildLatestLanguageInstruction("Show my cart and make it one"));
    // Verify it is positioned right at the end of the system prompt, closest to the conversation.
    expect(systemText.endsWith(buildLatestLanguageInstruction("Show my cart and make it one"))).toBe(true);
  } finally {
    server.closeAllConnections();
    server.close();
    await conn.close();
  }
});
