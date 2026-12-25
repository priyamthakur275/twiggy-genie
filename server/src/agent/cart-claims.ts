/**
 * The AI can say "I updated your cart" without calling add_to_cart. The bill beside the chat stays right,
 * but the sentence is false, so the server compares it with the tools that really ran.
 */
type ClaimLanguage = "en" | "hinglish" | "hi";

const EN_VERB = "(?:added|updated|changed|removed|set|increased|decreased|reduced|replaced|swapped|cleared|emptied)";
// The letters are normalized because ड़ and ढ़ can each be written in two ways.
const HI = new RegExp(
  "(?:(?:जोड़|हटा|बदल|बढ़ा|घटा|डाल|(?:अपडेट|ऐड|एड|सेट|कम|खाली|साफ|साफ़) कर)\\s*(?:दिया|दी|दिए|दिये)(?!\\s*जा[एयऊ])|(?:अपडेट|ऐड|एड|सेट) हो (?:गया|गई|गयी|गए|गये))".normalize("NFC"),
  "u"
);
const PATTERNS: Array<[ClaimLanguage, RegExp]> = [
  ["hi", HI],
  [
    "hinglish",
    /\b(?:add|update|change|remove|set|replace|clear|kam|hata|badha|badal|daal|jod)\s+(?:kar\s*)?(?:(?:diya|di|diye|dia)(?!\s+ja)|ho\s+ga(?:ya|yi|ye|i|e))\b/i,
  ],
  ["en", new RegExp(`(?<!\\b(?:once|after|when|if|until|before) )\\bI(?:['’]ve| have)?(?: just| now| also)? ${EN_VERB}\\b`, "i")],
  ["en", new RegExp(`\\b(?:has|have) (?:now |just )?been (?:successfully )?${EN_VERB}\\b`, "i")],
];
const DENIAL = /\b(?:not|never|nahi|nahin|cannot)\b|n['’]t\b|नहीं/i;

/** The language of the first sentence that says the cart was changed, or null. Questions and denials do not count. */
export function findCartClaim(reply: string): ClaimLanguage | null {
  for (const sentence of reply.normalize("NFC").match(/[^.!?।\n]+[.!?।]?/g) ?? []) {
    if (sentence.endsWith("?") || DENIAL.test(sentence)) continue;
    for (const [language, pattern] of PATTERNS) if (pattern.test(sentence)) return language;
  }
  return null;
}

const NOTICES = {
  unchanged: {
    en: "Correction: your cart did not change just now. Please check your bill, and tell me again if you want the change.",
    hinglish: "Sudhaar: aapka cart abhi nahi badla hai. Apna bill dekh lijiye, aur badalna ho to mujhe phir se bataiye.",
    hi: "सुधार: आपका कार्ट अभी नहीं बदला है। अपना बिल देख लीजिए, और बदलना हो तो मुझे फिर से बताइए।",
  },
  // The answer to a failed call can be lost, so this does not say what the cart holds.
  unconfirmed: {
    en: "Please check your bill: I could not confirm that your cart changed.",
    hinglish: "Apna bill dekh lijiye: main confirm nahi kar paaya ki aapka cart badla hai.",
    hi: "अपना बिल देख लीजिए: मैं पुष्टि नहीं कर सका कि आपका कार्ट बदला है।",
  },
};

/** A correction for a reply that claims a cart change that no tool made while this message was answered. */
export function cartClaimNotice(reply: string, calls: Array<{ name: string; is_error: boolean }>): string | null {
  // An order that goes through empties the cart.
  if (calls.some((c) => !c.is_error && (c.name === "add_to_cart" || c.name === "place_order"))) return null;
  const language = findCartClaim(reply);
  if (!language) return null;
  return NOTICES[calls.some((c) => c.name === "add_to_cart") ? "unconfirmed" : "unchanged"][language];
}
