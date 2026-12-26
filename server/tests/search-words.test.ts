import { expect, it } from "vitest";
import { matchesWords, oneLetterApart, queryWordsFor, spiceInQuery } from "../src/commerce/words.js";

const DISHES = ["Masala Dosa (Large)", "Gulab Jamun", "Veg Dum Biryani", "Kadai Paneer", "Medu Vada", "Pani Puri", "Paneer Butter Masala", "Prawn Curry", "Butter Chicken", "Veg Hakka Noodles"];
const words = new Set(DISHES.flatMap((d) => d.toLowerCase().split(/[^a-z]+/).filter(Boolean)));
const find = (query: string) => DISHES.filter((d) => matchesWords(queryWordsFor(query, words), d));

it("finds dishes in Hindi, with either way of typing a dotted letter", () => {
  expect(find("मसाला डोसा")).toEqual(["Masala Dosa (Large)"]);
  expect(find("गुलाब जामुन")).toEqual(["Gulab Jamun"]);
  for (const vada of ["वड़ा", "वड\u093cा", "वडा"]) expect(find(vada)).toEqual(["Medu Vada"]);
});

it("finds dishes despite common spellings, one-letter slips and polite words", () => {
  for (const q of ["biriyani", "Biryanis", "briyani", "biryani please"]) expect(find(q)).toEqual(["Veg Dum Biryani"]);
  expect(find("panneer butter masala")).toEqual(["Paneer Butter Masala"]);
  expect(find("gulab jamoon")).toEqual(["Gulab Jamun"]);
  expect(find("mujhe masala dosa chahiye")).toEqual(["Masala Dosa (Large)"]);
  // The live eval of 24 December, case X1: "8 plain masala dosas" found nothing.
  expect(find("plain masala dosas")).toEqual(["Masala Dosa (Large)"]);
});

it("never turns one dish into another, or symbols and unknown words into everything", () => {
  for (const q of ["kadhi", "pizza", "burger", "sushi", "चाय", "%", "😀", "chicken dosa"]) expect(find(q), q).toEqual([]);
});

it("knows when two words are one letter apart", () => {
  expect(["paneer", "pancer", "panner", "aneer"].map((w) => oneLetterApart(w, "paneer"))).toEqual([false, true, true, true]);
  expect(oneLetterApart("panneer", "paneer")).toBe(true);
  expect(oneLetterApart("pnaeer", "paneer")).toBe(false);
});

it("reads spicy and mild as a level, and leaves the dish", () => {
  expect(spiceInQuery("spicy")).toEqual({ query: "", spice: "spicy" });
  expect(spiceInQuery("Spicy paneer")).toEqual({ query: "paneer", spice: "spicy" });
  expect(spiceInQuery("तीखा डोसा")).toEqual({ query: "डोसा", spice: "spicy" });
  for (const q of ["mild", "not spicy", "less spicy", "not too spicy", "non-spicy", "teekha nahi", "kam teekha"]) expect(spiceInQuery(q), q).toEqual({ query: "", spice: "mild" });
  expect(spiceInQuery("mild dosa")).toEqual({ query: "dosa", spice: "mild" });
  // "Spice Kitchen" is a restaurant.
  for (const q of ["spice kitchen", "masala dosa", ""]) expect(spiceInQuery(q), q).toEqual({ query: q, spice: null });
});

it("ignores words that no menu can answer, and keeps the dish beside them", () => {
  for (const q of ["filling lunch", "light breakfast", "something crispy", "evening snacks"]) expect(queryWordsFor(q, words), q).toEqual([]);
  expect(find("crispy dosa")).toEqual(["Masala Dosa (Large)"]);
  expect(find("biryani for dinner")).toEqual(["Veg Dum Biryani"]);
});
