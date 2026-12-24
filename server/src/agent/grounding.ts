import type { PublicProfile } from "@twiggy/shared";
import type { UsualDish } from "./habits.js";
import { isHindi } from "./without-ai.js";

/**
 * The 46 unique base dish names from `data/twiggy_genie_v1/dishes.json`,
 * with parenthetical suffixes such as `(Regular)` or `(Coastal)` removed.
 */
export const CATALOGUE_BASE_DISH_NAMES: readonly string[] = [
  "Aloo Paratha",
  "Bhel Puri",
  "Butter Chicken",
  "Chettinad Chicken",
  "Chicken Kathi Roll",
  "Chilli Paneer",
  "Chocolate Brownie",
  "Chole Bhature",
  "Crab Masala",
  "Dabeli",
  "Dal Makhani",
  "Egg Biryani",
  "Egg Fried Rice",
  "Fish Fry",
  "Fruit Custard",
  "Grilled Chicken Bowl",
  "Gulab Jamun",
  "Hyderabadi Chicken Biryani",
  "Idli Sambar",
  "Jeera Rice",
  "Kadai Paneer",
  "Kung Pao Chicken",
  "Lemon Rice",
  "Masala Dosa",
  "Medu Vada",
  "Millet Khichdi",
  "Mutton Biryani",
  "Mysore Masala Dosa",
  "Paneer Biryani",
  "Paneer Butter Masala",
  "Paneer Tikka Salad",
  "Pani Puri",
  "Pav Bhaji",
  "Peanut Chikki",
  "Prawn Curry",
  "Quinoa Salad",
  "Rasmalai",
  "Rava Upma",
  "Rogan Josh",
  "Schezwan Fried Rice",
  "Sprouts Chaat",
  "Vada Pav",
  "Veg Dum Biryani",
  "Veg Hakka Noodles",
  "Veg Manchurian",
  "Veg Thali",
];

// Match longest names first so "Mysore Masala Dosa" masks "Masala Dosa".
const DISH_NAMES_LONGEST_FIRST = [...CATALOGUE_BASE_DISH_NAMES].sort((a, b) => b.length - a.length);

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function dishPattern(name: string): RegExp {
  return new RegExp(`(?<![a-z0-9])${escapeRegex(name)}(?![a-z0-9])`, "gi");
}

function normalizeForDishMatch(text: string): string {
  return text.replace(/\s*\([^)]*\)/g, " ").replace(/\s+/g, " ").toLowerCase();
}

const AMOUNT_RE = /(?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?/g;
const RUPEE_AMOUNT_RE = /₹\s*((?:\d{1,3}(?:,\d{2,3})+|\d+)(?:\.\d{1,2})?)/g;

function collectSupportedStringsAndNumbers(
  value: unknown,
  texts: string[],
  numbers: Set<number>
): void {
  if (value === null || value === undefined) return;
  if (typeof value === "number") {
    if (Number.isFinite(value)) numbers.add(Number(value.toFixed(2)));
    return;
  }
  if (typeof value === "string") {
    texts.push(value);
    for (const match of value.matchAll(AMOUNT_RE)) {
      const parsed = Number(match[0].replace(/,/g, ""));
      if (Number.isFinite(parsed)) numbers.add(Number(parsed.toFixed(2)));
    }
    return;
  }
  if (Array.isArray(value)) {
    for (const item of value) collectSupportedStringsAndNumbers(item, texts, numbers);
    return;
  }
  if (typeof value === "object") {
    for (const v of Object.values(value as Record<string, unknown>)) {
      collectSupportedStringsAndNumbers(v, texts, numbers);
    }
  }
}

/** Every amount in rupees in a tool result. Ratings and minutes are not prices. */
function pricesIn(value: unknown): number[] {
  if (value === null || typeof value !== "object") return [];
  return Object.entries(value).flatMap(([key, v]) =>
    typeof v === "number" ? (/(price|total|total_amount)$/.test(key) ? [v] : []) : pricesIn(v)
  );
}

export interface GroundingInput {
  reply: string;
  toolResults: unknown[];
  /** What the AI asked the tools for. "Under three hundred" becomes max_price 300 only here. */
  toolArgs?: unknown[];
  userMessages: string[];
  profile: Pick<PublicProfile, "default_budget">;
  usualDishes: Array<Pick<UsualDish, "dishName">>;
}

export interface UnsupportedClaims {
  dishes: string[];
  prices: string[];
}

/**
 * Pure check with no side effects: finds catalogue dish names or ₹ amounts in `reply`
 * that are not supported by tool results in this chat, the user's own messages, the
 * usual dishes, the saved budget, or the ₹2,000 high-value confirmation limit.
 */
export function findUnsupportedClaims(input: GroundingInput): UnsupportedClaims {
  const texts: string[] = [];
  const numbers = new Set<number>([2000]);
  if (Number.isFinite(input.profile.default_budget)) {
    numbers.add(Number(input.profile.default_budget.toFixed(2)));
  }

  for (const result of input.toolResults) {
    collectSupportedStringsAndNumbers(result, texts, numbers);
  }
  // Several portions of a dish, or the gap between a total and a limit, are right without being in a result.
  const prices = input.toolResults.flatMap(pricesIn);
  const limits = [2000, input.profile.default_budget];
  for (const price of prices) {
    for (let portions = 2; portions <= 10; portions++) numbers.add(price * portions);
    for (const limit of limits) numbers.add(Math.abs(price - limit));
  }
  for (const args of input.toolArgs ?? []) {
    collectSupportedStringsAndNumbers(args, texts, numbers);
  }
  for (const msg of input.userMessages) {
    collectSupportedStringsAndNumbers(msg, texts, numbers);
  }
  for (const usual of input.usualDishes) {
    texts.push(usual.dishName);
  }

  const supportedText = normalizeForDishMatch(texts.join(" \n "));

  // Check catalogue dish names longest-first and mask matched spans in the reply.
  let remainingReply = normalizeForDishMatch(input.reply);
  const unsupportedDishes: string[] = [];
  for (const name of DISH_NAMES_LONGEST_FIRST) {
    const pattern = dishPattern(name);
    if (!pattern.test(remainingReply)) continue;
    pattern.lastIndex = 0;
    const isSupported = dishPattern(name).test(supportedText);
    if (!isSupported) {
      unsupportedDishes.push(name);
    }
    remainingReply = remainingReply.replace(pattern, (m) => " ".repeat(m.length));
  }

  // Check ₹ amounts in the original reply.
  const unsupportedPrices: string[] = [];
  const seenPrices = new Set<string>();
  for (const match of input.reply.matchAll(RUPEE_AMOUNT_RE)) {
    const rawNumber = match[1]!;
    const amount = Number(rawNumber.replace(/,/g, ""));
    if (!Number.isFinite(amount)) continue;
    const rounded = Number(amount.toFixed(2));
    if (numbers.has(rounded)) continue;
    const label = `₹${rawNumber}`;
    if (!seenPrices.has(label)) {
      seenPrices.add(label);
      unsupportedPrices.push(label);
    }
  }

  return {
    dishes: unsupportedDishes,
    prices: unsupportedPrices,
  };
}

const isHinglishMessage = (text: string) =>
  /\b(kya|hai|mera|mere|meri|dikhao|dikha|chahiye|batao|karo|kahan|kaha|kahaan|andar|meetha|teekha|tikha|sasta|nahi|haan|accha|theek|order kar|kar do)\b/i.test(
    text
  );

export function formatGroundingNotice(
  dishes: string[],
  prices: string[],
  latestUserMessage: string
): string {
  const items = [...dishes, ...prices].join(", ");
  if (isHindi(latestUserMessage)) {
    return `कृपया मेन्यू जांचें: मैं इसकी पुष्टि नहीं कर सका — ${items}।`;
  }
  if (isHinglishMessage(latestUserMessage)) {
    return `Kripya menu check karein: main confirm nahi kar paaya — ${items}.`;
  }
  return `Please check the menu: I could not confirm ${items}.`;
}
