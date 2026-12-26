/** Words that people type around a dish name and that say nothing about the food. */
const FILLER = new Set(
  ("a an the and or of for in with from food foods dish dishes meal meals restaurant restaurants please pls plz want need order get give show me i some any one near nearby best good plain simple normal chahiye chaiye khana khane mujhe do dena hai ka ke ki ko se koi kuch aur " +
    // No menu says when to eat a dish, how filling it is or how it feels. Assistants still search for these words.
    "something anything option options lunch dinner breakfast brunch snack supper evening morning night light heavy filling crispy crunchy tasty delicious yummy quick fast"
  ).split(" ")
);

/** Hindi words, and other spellings of them, as the menus write them. */
const MENU_WORD: Record<string, string> = {
  डोसा: "dosa", दोसा: "dosa", मसाला: "masala", मैसूर: "mysore", इडली: "idli", सांभर: "sambar", सांबर: "sambar",
  वडा: "vada", मेदु: "medu", उपमा: "upma", रवा: "rava", चावल: "rice", राइस: "rice", जीरा: "jeera", नींबू: "lemon",
  बिरयानी: "biryani", हैदराबादी: "hyderabadi", चिकन: "chicken", मुर्ग: "chicken", मटन: "mutton", अंडा: "egg", एग: "egg",
  पनीर: "paneer", बटर: "butter", कढाई: "kadai", टिक्का: "tikka", चिली: "chilli", दाल: "dal", मखनी: "makhani",
  आलू: "aloo", पराठा: "paratha", छोले: "chole", भटूरे: "bhature", भटूरा: "bhature", रोगन: "rogan", जोश: "josh",
  गुलाब: "gulab", जामुन: "jamun", रसमलाई: "rasmalai", मिठाई: "dessert", मीठा: "dessert", चॉकलेट: "chocolate", ब्राउनी: "brownie",
  चिक्की: "chikki", कस्टर्ड: "custard", खिचडी: "khichdi", सलाद: "salad", चाट: "chaat", पाव: "pav", भाजी: "bhaji",
  पानी: "pani", पूरी: "puri", भेल: "bhel", दाबेली: "dabeli", रोल: "roll", नूडल्स: "noodle", मंचूरियन: "manchurian",
  मछली: "fish", झींगा: "prawn", केकडा: "crab", थाली: "thali", वेज: "veg", चाइनीज: "chinese",
  dosai: "dosa", wada: "vada", vadai: "vada", poori: "puri", jamoon: "jamun", panir: "paneer", biriani: "biryani", briyani: "biryani",
  chawal: "rice", murgh: "chicken", anda: "egg", machli: "fish", machhli: "fish", jhinga: "prawn", chhole: "chole", chola: "chole",
  parantha: "paratha", chilly: "chilli", chili: "chilli", noodles: "noodle", meetha: "dessert", mithai: "dessert", sweets: "dessert",
};

/** The words that matter in a search or a dish name, in lower case and without a plural s. */
export function searchWords(text: string): string[] {
  const words = text
    .toLowerCase()
    // ड़ and ड are the same letter to someone typing fast, and so are ढ़ and ढ.
    .normalize("NFD")
    .replace(/[\u0300-\u036f\u093c]/g, "")
    .normalize("NFC")
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean)
    .map((word) => MENU_WORD[word] ?? (word.length > 3 && /[^s]s$/.test(word) ? word.slice(0, -1) : word));
  return words.filter((word) => !FILLER.has(word));
}

const SPICY = "spicy|spicier|teekha|teekhi|tikha|tikhi|तीखा|तीखी";
const NOT_SPICY = new RegExp(`(?<!\\p{L})(?:mild|(?:not|no|non|less|kam|कम)[\\s-]+(?:too |very |so |zyada )?(?:${SPICY})|(?:${SPICY})\\s+(?:nahi|nahin|mat|नहीं))(?!\\p{L})`, "giu");
const IS_SPICY = new RegExp(`(?<!\\p{L})(?:${SPICY})(?!\\p{L})`, "giu");

/**
 * "Spicy" is a level on every dish and never part of its name. Assistants are told to send it as
 * spice_min and still search for the word, which found nothing in a city full of spicy dishes.
 */
export function spiceInQuery(query: string): { query: string; spice: "spicy" | "mild" | null } {
  const withoutMild = query.replace(NOT_SPICY, " ");
  const rest = withoutMild.replace(IS_SPICY, " ");
  const spice = withoutMild !== query ? "mild" : rest !== query ? "spicy" : null;
  return { query: spice ? rest.trim() : query, spice };
}

/** True when one letter added, removed or changed turns `a` into `b`. */
export function oneLetterApart(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1 || a === b) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (s: string, skip: number) => s.slice(i + skip);
  return a.length === b.length ? rest(a, 1) === rest(b, 1) : a.length > b.length ? rest(a, 1) === b.slice(i) : a.slice(i) === rest(b, 1);
}

const MIN_LETTERS_TO_CORRECT = 6;

/**
 * What the user searched for, with a one-letter slip corrected to a word from the menus.
 * Short words are left alone, because "kadhi" and "kadai" are both real dishes.
 */
export function queryWordsFor(query: string, menuWords: Set<string>): string[] {
  // Only symbols: that is still a search, and it matches nothing.
  if (query.trim() && !/[\p{L}\p{N}]/u.test(query)) return [query.trim()];
  const known = [...menuWords];
  return searchWords(query).map((word) =>
    word.length < MIN_LETTERS_TO_CORRECT || known.some((k) => k.startsWith(word))
      ? word
      : (known.find((k) => oneLetterApart(word, k)) ?? word)
  );
}

/** True when every searched word starts some word of the text, in any order. */
export function matchesWords(wanted: string[], text: string): boolean {
  const available = searchWords(text);
  return wanted.every((word) => available.some((candidate) => candidate.startsWith(word)));
}
