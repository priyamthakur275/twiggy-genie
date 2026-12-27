import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import { and, eq } from "drizzle-orm";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { auditEvents } from "../src/db/schema.js";
import { seedDataset } from "../src/db/seed.js";
import { cleanTextForSpeech, pcm16ToWav } from "../src/routes/voice.js";
import { detectSpeechLanguage } from "@twiggy/shared";
import {
  ENGLISH_FEMALE_PREFERENCE,
  fetchSpeechAudio,
  pickBestFemaleVoice,
  resetServerTtsAvailability,
} from "../../client/src/lib/voice.js";
import { api } from "../../client/src/api.js";

const testEnv = {
  ...loadEnv(),
  NODE_ENV: "test" as const,
  AI_PROVIDER: "google" as const,
  GOOGLE_GENERATIVE_AI_API_KEY: "ci-mock-tts-key",
  EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
};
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

it("cleans markdown, URLs, emojis, pipes, IDs, and formats ₹ / Rs. / order IDs naturally for speech", () => {
  expect(
    cleanTextForSpeech("**Masala Dosa** costs ₹272! See https://example.com 😋 ORD-12345\n- Crisp & hot", "en-IN")
  ).toBe("Masala Dosa costs 272 rupees! See your order. Crisp & hot.");
  expect(cleanTextForSpeech("आपका ऑर्डर ₹1,250 का है।", "hi-IN")).toBe("आपका ऑर्डर 1250 रुपये का है।");
  expect(
    cleanTextForSpeech(
      "- `Masala Dosa` (D042) | Sweet Corner 85 (R007) — Rs. 310, total ₹2,150 for ORD-72E17BAB84!",
      "en-IN"
    )
  ).toBe("Masala Dosa, Sweet Corner 85, 310 rupees, total 2150 rupees for your order!");
  expect(
    cleanTextForSpeech("Placed ORD-72E17BAB84 for ₹310 at Sweet Corner 85.", "en-IN")
  ).toBe("Placed your order for 310 rupees at Sweet Corner 85.");
});

it("formats English dish lists into natural sentences without ':.', stray dashes, brackets, or list numbers", () => {
  const input = [
    "Here are options arriving in 30 minutes:",
    "1. **Masala Dosa (Large)** from Sweet Corner 85 – ₹272",
    "2. **Kadai Paneer (Regular)** - Tadka Cafe 73 (₹272)",
  ].join("\n");
  const spoken = cleanTextForSpeech(input, "en-IN");
  expect(spoken).toBe(
    "Here are options arriving in 30 minutes. Masala Dosa, large, from Sweet Corner 85, for 272 rupees. Kadai Paneer, regular, from Tadka Cafe 73, for 272 rupees."
  );
  expect(spoken).not.toContain(":.");
  expect(spoken).not.toMatch(/[–—()[\]]/);
  expect(spoken).not.toMatch(/\b[12]\./);
});

it("formats Hindi dish lists with dataset-backed Devanagari transliteration for Hindi speech only", () => {
  const input = [
    "30 मिनट में आने वाले तीखे विकल्प:",
    "1. **Masala Dosa (Large)** - Sweet Corner 85 (₹272)",
    "2. **Idli Sambar (Combo)** from Chaat Hub 1 – ₹228",
  ].join("\n");
  const spoken = cleanTextForSpeech(input, "hi-IN");
  expect(spoken).toBe(
    "30 मिनट में आने वाले तीखे विकल्प. मसाला डोसा, बड़ा, स्वीट कॉर्नर 85 से, 272 रुपये. इडली सांभर, कॉम्बो, चाट हब 1 से, 228 रुपये."
  );
  expect(spoken).not.toContain(":.");
  expect(spoken).not.toContain("Masala Dosa");
  expect(spoken).not.toContain("Sweet Corner");
  expect(spoken).not.toMatch(/[–—()[\]]/);
});

it("does not repeat 'से' when a Hindi restaurant line already ends with 'से'", () => {
  const input = "विकल्प:\n1. **Kadai Paneer (Regular)** - Tadka Cafe 73 से (₹272)";
  const spoken = cleanTextForSpeech(input, "hi-IN");
  expect(spoken).toContain("तड़का कैफे 73 से, 272 रुपये.");
  expect((spoken.match(/से/g) ?? []).length).toBe(1);
});

it("does not leave double commas when ': ' turns into ', ' after a size bracket", () => {
  const spoken = cleanTextForSpeech("- 2 x Masala Dosa (Large): ₹544", "en-IN");
  expect(spoken).not.toContain(",,");
  expect(spoken).toContain("large, 544 rupees");
});

it("decides spoken language strictly from reply text even when Hindi is selected", async () => {
  const englishReply = "Masala Dosa (Large) from Sweet Corner 85 costs ₹272. Placed ORD-72E17BAB84!";
  expect(detectSpeechLanguage(englishReply)).toBe("en-IN");
  expect(cleanTextForSpeech(englishReply, "hi-IN")).toBe(
    "Masala Dosa, large, from Sweet Corner 85 costs 272 rupees. Placed your order!"
  );

  const fakeWav = Buffer.from("RIFFenglishreply");
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { mimeType: "audio/wav", data: fakeWav.toString("base64") } }],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: englishReply, lang: "hi-IN" });
    expect(res.status).toBe(200);
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    const spoken = String(sentBody.contents[0].parts[0].text);
    expect(spoken).toContain("272 rupees");
    expect(spoken).toContain("your order");
    expect(spoken).not.toContain("रुपये");
  } finally {
    fetchSpy.mockRestore();
  }
});

it("excludes Lekha from English voices, never reads Hindi with an English voice, and remembers 503 for the visit", async () => {
  expect(ENGLISH_FEMALE_PREFERENCE.some((v) => v.includes("lekha"))).toBe(false);
  const mk = (name: string, lang: string) => ({ name, lang } as SpeechSynthesisVoice);
  const lekha = mk("Lekha", "hi-IN");
  const samantha = mk("Samantha", "en-US");
  const neerja = mk("Microsoft Neerja Online", "en-IN");

  // English never selects Lekha (hi-IN)
  expect(pickBestFemaleVoice([lekha, samantha], "en-IN")?.name).toBe("Samantha");
  expect(pickBestFemaleVoice([lekha], "en-IN")).toBeUndefined();
  expect(pickBestFemaleVoice([lekha, neerja, samantha], "en-IN")?.name).toBe("Microsoft Neerja Online");

  // Hindi selects Lekha when present, and returns undefined (never English!) when absent
  expect(pickBestFemaleVoice([samantha, lekha], "hi-IN")?.name).toBe("Lekha");
  expect(pickBestFemaleVoice([samantha, neerja], "hi-IN")).toBeUndefined();

  // Remembers unavailable Google TTS for the current visit (no second network wait)
  resetServerTtsAvailability();
  const speakSpy = vi.spyOn(api, "speakVoice").mockRejectedValue(new Error("503 unavailable"));
  try {
    expect(await fetchSpeechAudio("First reply", "en-IN")).toBeNull();
    expect(await fetchSpeechAudio("Second reply", "en-IN")).toBeNull();
    expect(speakSpy).toHaveBeenCalledTimes(1);
  } finally {
    speakSpy.mockRestore();
    resetServerTtsAvailability();
  }
});

it("instructs transcription strictly by selected language without translating", async () => {
  let hiPrompt = "";
  let enPrompt = "";
  nextHandler = (prompt) => {
    hiPrompt = JSON.stringify(prompt);
    return replyText("तीखे विकल्प दिखाइए");
  };
  await request(app)
    .post("/api/voice/transcribe?lang=hi-IN")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/webm")
    .send(Buffer.from("hi-clip"))
    .expect(200);
  expect(hiPrompt).toContain("Devanagari");
  expect(hiPrompt).toContain("Do not translate or change the meaning");

  nextHandler = (prompt) => {
    enPrompt = JSON.stringify(prompt);
    return replyText("Show spicy options");
  };
  await request(app)
    .post("/api/voice/transcribe?lang=en-IN")
    .set("Authorization", `Bearer ${token}`)
    .set("Content-Type", "audio/webm")
    .send(Buffer.from("en-clip"))
    .expect(200);
  expect(enPrompt).toContain("English.");
  expect(enPrompt).toContain("Do not translate or change the meaning");
});

it("requires authentication on POST /api/voice/speak", async () => {
  const res = await request(app).post("/api/voice/speak").send({ text: "Hello" });
  expect(res.status).toBe(401);
});

it("rejects empty or symbols-only text on POST /api/voice/speak with 400", async () => {
  const emptyRes = await request(app)
    .post("/api/voice/speak")
    .set("Authorization", `Bearer ${token}`)
    .send({ text: "   ", lang: "en-IN" });
  expect(emptyRes.status).toBe(400);
  expect(emptyRes.body.error).toBe("VALIDATION_ERROR");

  const symbolsOnly = await request(app)
    .post("/api/voice/speak")
    .set("Authorization", `Bearer ${token}`)
    .send({ text: "*** https://example.com 😋 ***", lang: "en-IN" });
  expect(symbolsOnly.status).toBe(400);
});

it("strips markdown and caps speech text at 480 chars on a sentence boundary before calling gemini-2.5-flash-preview-tts", async () => {
  const fakeWav = Buffer.from("RIFFfakewavdata");
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: "audio/wav",
                    data: fakeWav.toString("base64"),
                  },
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
  try {
    const longText = `**Intro** https://example.com 😋 ` + "Crispy masala dosa is hot and ready. ".repeat(20);
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: longText, lang: "en-IN" })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["cache-control"]).toBe("no-store");
    const sentUrl = String(fetchSpy.mock.calls[0]?.[0]);
    expect(sentUrl).toContain("gemini-2.5-flash-preview-tts");
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    const spokenText = String(sentBody.contents[0].parts[0].text);
    expect(spokenText.length).toBeLessThanOrEqual(480);
    expect(spokenText.endsWith(".")).toBe(true);
    expect(spokenText).not.toContain("**");
    expect(spokenText).not.toContain("https://");
    expect(sentBody.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe("Aoede");
  } finally {
    fetchSpy.mockRestore();
  }
});

it("synthesizes WAV audio cleanly with voice Aoede on POST /api/voice/speak", async () => {
  const fakeWav = Buffer.from("RIFFfakewavdata");
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: "audio/wav",
                    data: fakeWav.toString("base64"),
                  },
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "**Namaste!** Dosa is ₹272.", lang: "en-IN" })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("audio/wav");
    expect(res.headers["x-voice-provider"]).toBe("gemini-tts");
    expect(Buffer.isBuffer(res.body) && res.body.equals(fakeWav)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const sentBody = JSON.parse(String(fetchSpy.mock.calls[0]?.[1]?.body));
    expect(sentBody.contents[0].parts[0].text).toBe("Namaste! Dosa is 272 rupees.");
    expect(sentBody.generationConfig.speechConfig.voiceConfig.prebuiltVoiceConfig.voiceName).toBe("Aoede");
  } finally {
    fetchSpy.mockRestore();
  }
});

it("wraps raw PCM16 responses in a valid RIFF/WAVE header", async () => {
  const rawPcm = Buffer.alloc(4800, 0);
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [
                {
                  inlineData: {
                    mimeType: "audio/l16; rate=24000; channels=1",
                    data: rawPcm.toString("base64"),
                  },
                },
              ],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Hello", lang: "en-IN" })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("audio/wav");
    expect(res.headers["cache-control"]).toBe("no-store");
    expect(res.headers["x-voice-provider"]).toBe("gemini-tts");
    expect(res.body.subarray(0, 4).toString("ascii")).toBe("RIFF");
    expect(res.body.subarray(8, 12).toString("ascii")).toBe("WAVE");
    expect(res.body.subarray(12, 16).toString("ascii")).toBe("fmt ");
    expect(res.body.subarray(36, 40).toString("ascii")).toBe("data");
    expect(res.body.length).toBe(44 + rawPcm.length);
    expect(res.body.length).toBe(pcm16ToWav(rawPcm, 24000, 1).length);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("returns 503 with fallback:true cleanly when Gemini TTS errors or times out without leaking secrets", async () => {
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("AIzaSECRETKEY999 timeout"))
    .mockRejectedValueOnce(new Error("AIzaSECRETKEY999 timeout"));
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Hello from Genie", lang: "en-IN" });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("TTS_UNAVAILABLE");
    expect(res.body.fallback).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(res.body)).not.toContain("AIzaSECRETKEY999");
  } finally {
    fetchSpy.mockRestore();
  }
});

it("retries once on transient 5xx and succeeds with 200 audio/wav", async () => {
  const fakeWav = Buffer.from("RIFFretried5xx");
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(new Response("upstream error", { status: 503 }))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: "audio/wav", data: fakeWav.toString("base64") } }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Retry after 503", lang: "en-IN" })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("audio/wav");
    expect(Buffer.isBuffer(res.body) && res.body.equals(fakeWav)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("retries once on transient network error and succeeds with 200 audio/wav", async () => {
  const fakeWav = Buffer.from("RIFFretriednet");
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockRejectedValueOnce(new Error("ECONNRESET"))
    .mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [{ inlineData: { mimeType: "audio/wav", data: fakeWav.toString("base64") } }],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      )
    );
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Retry after network blip", lang: "en-IN" })
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on("data", (c: Buffer) => chunks.push(c));
        r.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("audio/wav");
    expect(Buffer.isBuffer(res.body) && res.body.equals(fakeWav)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("does not retry on 429 quota error and returns 503 fallback:true immediately", async () => {
  const fetchSpy = vi
    .spyOn(globalThis, "fetch")
    .mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: 429, message: "RESOURCE_EXHAUSTED" } }), {
        status: 429,
        headers: { "Content-Type": "application/json" },
      })
    );
  try {
    const res = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "Quota exceeded check", lang: "en-IN" });
    expect(res.status).toBe(503);
    expect(res.body.error).toBe("TTS_UNAVAILABLE");
    expect(res.body.fallback).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("serves repeated normalized phrases from the 64-entry LRU cache with X-Voice-Cache: hit and zero second provider call", async () => {
  const fakeWav = Buffer.from("RIFFcachedwavdata");
  const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
    new Response(
      JSON.stringify({
        candidates: [
          {
            content: {
              parts: [{ inlineData: { mimeType: "audio/wav", data: fakeWav.toString("base64") } }],
            },
          },
        ],
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    )
  );
  try {
    const parseBuf = (r: NodeJS.ReadableStream, cb: (err: Error | null, data?: Buffer) => void) => {
      const chunks: Buffer[] = [];
      r.on("data", (c: Buffer) => chunks.push(c));
      r.on("end", () => cb(null, Buffer.concat(chunks)));
    };
    const first = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "**Your cart total is ₹310** (D042)!", lang: "en-IN" })
      .buffer(true)
      .parse(parseBuf);
    expect(first.status).toBe(200);
    expect(first.headers["x-voice-cache"]).toBe("miss");
    expect(Buffer.isBuffer(first.body) && first.body.equals(fakeWav)).toBe(true);

    // Same normalized text (different case, Rs. format, markdown stripped) hits cache.
    const second = await request(app)
      .post("/api/voice/speak")
      .set("Authorization", `Bearer ${token}`)
      .send({ text: "your cart total is Rs. 310!", lang: "en-IN" })
      .buffer(true)
      .parse(parseBuf);
    expect(second.status).toBe(200);
    expect(second.headers["content-type"]).toContain("audio/wav");
    expect(second.headers["x-voice-provider"]).toBe("gemini-tts");
    expect(second.headers["x-voice-cache"]).toBe("hit");
    expect(Buffer.isBuffer(second.body) && second.body.equals(fakeWav)).toBe(true);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  } finally {
    fetchSpy.mockRestore();
  }
});

it("counts a guest's spoken message once, and still limits clips", async () => {
  const guest = (await request(app).post("/api/auth/demo").expect(200)).body as { token: string; user: { id: string } };
  const speak = () =>
    request(app)
      .post("/api/voice/transcribe?lang=en-IN")
      .set("Authorization", `Bearer ${guest.token}`)
      .set("Content-Type", "audio/webm")
      .send(Buffer.from("clip"));
  const count = async (eventType: string) =>
    (await conn.db.select().from(auditEvents).where(and(eq(auditEvents.userId, guest.user.id), eq(auditEvents.eventType, eventType)))).length;
  const add = (eventType: string, times: number) =>
    conn.db.insert(auditEvents).values(Array.from({ length: times }, () => ({ userId: guest.user.id, eventType, source: "agent" as const })));

  expect((await speak()).status).toBe(200);
  expect(await count("CHAT_AI_TURN")).toBe(0);
  await request(app).post("/api/chat").set("Authorization", `Bearer ${guest.token}`).send({ message: "Two masala dosas under 300" }).expect(200);
  expect(await count("CHAT_AI_TURN")).toBe(1);

  // A clip uses the AI even when its text is never sent, so clips have their own cap of 40.
  await add("VOICE_CLIP", 39);
  expect((await speak()).body.error).toBe("GUEST_AI_LIMIT");
});

it("refuses a clip from a guest who has no AI message left to send it with", async () => {
  const guest = (await request(app).post("/api/auth/demo").expect(200)).body as { token: string; user: { id: string } };
  await conn.db.insert(auditEvents).values(Array.from({ length: 40 }, () => ({ userId: guest.user.id, eventType: "CHAT_AI_TURN", source: "agent" as const })));
  const res = await request(app)
    .post("/api/voice/transcribe?lang=en-IN")
    .set("Authorization", `Bearer ${guest.token}`)
    .set("Content-Type", "audio/webm")
    .send(Buffer.from("clip"));
  expect(res.status).toBe(429);
});
