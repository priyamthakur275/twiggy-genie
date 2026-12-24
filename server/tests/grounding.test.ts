import fs from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import request from "supertest";
import { MockLanguageModelV4, simulateReadableStream } from "ai/test";
import type { LanguageModelV4StreamPart } from "@ai-sdk/provider";
import { expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import { getActiveDataDir, loadEnv } from "../src/config/env.js";
import { createDbConnection, type DbConnection } from "../src/db/index.js";
import { runMigrations } from "../src/db/migrate.js";
import { seedDataset } from "../src/db/seed.js";
import {
  CATALOGUE_BASE_DISH_NAMES,
  findUnsupportedClaims,
  formatGroundingNotice,
} from "../src/agent/grounding.js";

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

it("contains all 46 unique base dish names from the dataset", () => {
  const dishes = JSON.parse(
    fs.readFileSync(path.join(getActiveDataDir(), "dishes.json"), "utf8")
  ) as Array<{ name: string }>;
  const expected = [...new Set(dishes.map((d) => d.name.replace(/\s*\([^)]*\)/g, "").trim()))].sort();
  expect(expected).toHaveLength(46);
  expect([...CATALOGUE_BASE_DISH_NAMES].sort()).toEqual(expected);
});

it("flags a catalogue dish or ₹ price that no tool, user message, usual dish, budget, or ₹2,000 supports", () => {
  const bad = findUnsupportedClaims({
    reply: "Try Butter Chicken for ₹349, or Masala Dosa for ₹180.",
    toolResults: [
      {
        restaurants: [
          {
            name: "Udupi Palace",
            dishes: [{ name: "Masala Dosa (Regular)", price: 180 }],
          },
        ],
      },
    ],
    userMessages: ["show me dosa under ₹300"],
    profile,
    usualDishes: [],
  });
  expect(bad.dishes).toEqual(["Butter Chicken"]);
  expect(bad.prices).toEqual(["₹349"]);
});

it("accepts dishes from usuals, prices from budget/₹2,000/user messages, and avoids partial Veg Thali/Masala Dosa dupes", () => {
  const ok = findUnsupportedClaims({
    reply:
      "Your usual Idli Sambar is ready to reorder, Mysore Masala Dosa is ₹210, Veg Thali is ₹260. Your saved budget is ₹500 and orders over ₹2,000 need a second yes. Under ₹300 works.",
    toolResults: [
      {
        restaurants: [
          {
            name: "South Corner",
            dishes: [
              { name: "Mysore Masala Dosa (Large)", price: 210 },
              { name: "Veg Thali (Coastal) (Regular)", price: 260 },
            ],
          },
        ],
      },
    ],
    userMessages: ["something under ₹300"],
    profile,
    usualDishes: [{ dishId: "D1", dishName: "Idli Sambar (Regular)", restaurantName: "Tiffin House", orderCount: 3 }],
  });
  expect(ok.dishes).toEqual([]);
  expect(ok.prices).toEqual([]);
});

it("raises no false alarm for limits said in words, the searched dish, several portions, or the gap to the budget", () => {
  const input = {
    toolResults: [{ restaurants: [{ dishes: [{ name: "Masala Dosa", price: 272 }] }], total_amount: 544 }],
    profile,
    usualDishes: [],
  };
  const check = (reply: string, userMessages: string[], toolArgs: unknown[] = []) => findUnsupportedClaims({ ...input, reply, userMessages, toolArgs });
  const nothing = { dishes: [], prices: [] };
  expect(check("Here is something spicy under ₹300.", ["something spicy under three hundred rupees"], [{ max_price: 300, spice_min: 3 }])).toEqual(nothing);
  expect(check("There is no Pani Puri that fits.", ["गोलगप्पे चाहिए"], [{ query: "pani puri" }])).toEqual(nothing);
  expect(check("Three of them cost ₹816.", ["how much for three?"])).toEqual(nothing);
  expect(check("That is ₹44 over your budget.", ["is it too much?"])).toEqual(nothing);
  // Still caught.
  expect(check("It costs ₹280.", ["how much?"]).prices).toEqual(["₹280"]);
  expect(check("Try Crab Masala.", ["anything else?"]).dishes).toEqual(["Crab Masala"]);
});

it("formats the notice in English, Hinglish and Hindi", () => {
  expect(formatGroundingNotice(["Butter Chicken"], ["₹349"], "show me dosa")).toBe(
    "Please check the menu: I could not confirm Butter Chicken, ₹349."
  );
  expect(formatGroundingNotice(["Butter Chicken"], [], "dosa dikhao")).toContain("Butter Chicken");
  expect(formatGroundingNotice([], ["₹349"], "मसाला डोसा")).toMatch(/[\u0900-\u097F]/);
  expect(formatGroundingNotice([], ["₹349"], "मसाला डोसा")).toContain("₹349");
});

it("appends the notice to an ungrounded Genie reply, logs it, and does not hide the reply or touch the cart", async () => {
  const testEnv = {
    ...loadEnv(),
    NODE_ENV: "test" as const,
    EVAL_TOKEN_RATE_LIMIT_MAX: 10_000,
  };
  await runMigrations(testEnv.TEST_DATABASE_URL);
  const conn: DbConnection = createDbConnection(testEnv.TEST_DATABASE_URL);
  await seedDataset(conn.db, getActiveDataDir());

  const parts: LanguageModelV4StreamPart[] = [
    { type: "text-start", id: "t1" },
    { type: "text-delta", id: "t1", delta: "You could try Prawn Curry for ₹999." },
    { type: "text-end", id: "t1" },
    {
      type: "finish",
      finishReason: { unified: "stop", raw: "stop" },
      usage: {
        inputTokens: { total: 4, noCache: 4, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 6, text: 6, reasoning: 0 },
      },
    },
  ];
  const model = new MockLanguageModelV4({
    doStream: async () => ({ stream: simulateReadableStream({ chunks: parts }) }),
  });

  const server: Server = await new Promise((resolve) => {
    const s = createApp(conn.db, testEnv, { modelOverride: model }).listen(0, "127.0.0.1", () => resolve(s));
  });
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});

  try {
    const { body } = await request(base)
      .post("/api/eval/token")
      .send({ diet: "veg", allergens: ["peanut"], city: "Bengaluru", budget: 500 });
    const auth = { Authorization: `Bearer ${body.token}` };
    const { text } = await request(base)
      .post("/api/chat")
      .set(auth)
      .send({ message: "suggest something tasty" });
    const events = [...text.matchAll(/^event: (.*)\ndata: (.*)$/gm)].map((m) => ({
      event: m[1]!,
      data: JSON.parse(m[2]!),
    }));
    const fullReply = events
      .filter((e) => e.event === "text")
      .map((e) => e.data.delta)
      .join("");
    expect(fullReply).toContain("You could try Prawn Curry for ₹999.");
    expect(fullReply).toContain("Please check the menu: I could not confirm Prawn Curry, ₹999.");
    expect(warnSpy.mock.calls.some((args) => String(args[0]).includes("ungrounded"))).toBe(true);
    const cart = await request(base).get("/api/cart").set(auth);
    expect(cart.body.items).toEqual([]);
  } finally {
    warnSpy.mockRestore();
    server.closeAllConnections();
    server.close();
    await conn.close();
  }
});
