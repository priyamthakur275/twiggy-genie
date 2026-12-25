import { api, ApiError } from "../api";

export type VoiceLanguage = "en-IN" | "hi-IN";

export const MAX_SPEAK_CHARS = 500;
const TTS_CACHE_LIMIT = 8;

/** Ranked crisp female voices for English (en-IN / English fallback). */
export const ENGLISH_FEMALE_PREFERENCE = [
  "google uk english female",
  "google us english",
  "microsoft neerja",
  "microsoft aria",
  "samantha (enhanced)",
  "samantha",
  "victoria",
  "karen",
  "moira",
  "veena (enhanced)",
  "veena",
  "lekha (enhanced)",
  "lekha",
  "isha (enhanced)",
  "isha",
  "ava",
  "zoe",
];

/** Ranked crisp female voices for Hindi (hi-IN). */
export const HINDI_FEMALE_PREFERENCE = [
  "google हिन्दी",
  "microsoft swara",
  "lekha (enhanced)",
  "kiyara",
  "lekha",
];

/** Flat, robotic, or male voices explicitly skipped during fallback selection. */
const SKIPPED_VOICES = [
  "rishi",
  "daniel",
  "fred",
  "albert",
  "alex",
  "aaron",
  "gordon",
  "ralph",
  "reed",
  "rocko",
  "sandy",
  "shelley",
  "grandpa",
  "bad news",
  "bahh",
  "bells",
  "boing",
  "bubbles",
  "cellos",
  "jester",
  "organ",
  "superstar",
  "trinoids",
  "whisper",
  "wobble",
  "zarvox",
  "thomas",
  "oliver",
  "arthur",
  "bruce",
  "junior",
  "male",
];

function isSkippedVoice(name: string): boolean {
  const lower = name.toLowerCase();
  return SKIPPED_VOICES.some((bad) => lower.includes(bad));
}

export function pickBestFemaleVoice(
  voices: SpeechSynthesisVoice[],
  lang: VoiceLanguage
): SpeechSynthesisVoice | undefined {
  const usable = voices.filter((v) => !isSkippedVoice(v.name));
  const preferredList = lang === "hi-IN" ? HINDI_FEMALE_PREFERENCE : ENGLISH_FEMALE_PREFERENCE;

  for (const target of preferredList) {
    const match = usable.find((v) => v.name.toLowerCase().includes(target));
    if (match) return match;
  }

  // Fallback: exact locale match, then base language match, preferring non-skipped voices.
  const exact = usable.find((v) => v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase());
  if (exact) return exact;
  const baseLang = lang.split("-")[0]!.toLowerCase();
  return usable.find((v) => v.lang.toLowerCase().startsWith(baseLang)) ?? usable.find((v) => v.lang.toLowerCase().startsWith("en"));
}

export function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return Promise.resolve([]);
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      window.speechSynthesis.removeEventListener("voiceschanged", finish);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener("voiceschanged", finish);
    setTimeout(finish, 350);
  });
}

/** Genie's reply as sentences to say aloud: no markdown, URLs, emojis, or order codes, and prices spoken naturally. */
export function forSpeech(text: string, language: VoiceLanguage): string[] {
  const isHindi = language === "hi-IN" || /[\u0900-\u097F]/.test(text);
  return text
    .replace(/https?:\/\/\S+/gi, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*`#_~>]/g, "")
    .replace(/ORD-\w+/g, "")
    .replace(/₹\s?([\d,]+(?:\.\d{1,2})?)/g, (_match, amount: string) => {
      const clean = amount.replace(/,/g, "");
      return isHindi ? `${clean} रुपये` : `${clean} rupees`;
    })
    .replace(/\p{Extended_Pictographic}/gu, "")
    .split(/\n+|(?<=[.!?।])\s+/)
    .map((line) => line.replace(/^\s*(\d+\.|[-•*])\s*/, "").trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line));
}

export function trimForSpeakApi(text: string, language: VoiceLanguage): string {
  const joined = forSpeech(text, language).join(". ").replace(/\.\s*\./g, ".").trim();
  if (joined.length <= MAX_SPEAK_CHARS) return joined;
  const sliced = joined.slice(0, MAX_SPEAK_CHARS);
  const lastBreak = Math.max(sliced.lastIndexOf(". "), sliced.lastIndexOf(" "));
  return (lastBreak > 120 ? sliced.slice(0, lastBreak) : sliced).trim();
}

/** In-memory 8-entry LRU cache of synthesized audio blobs for instant replay. */
const ttsCache = new Map<string, Blob>();

export async function fetchSpeechAudio(
  cleanedText: string,
  lang: VoiceLanguage,
  signal?: AbortSignal
): Promise<Blob | null> {
  const key = `${lang}:${cleanedText}`;
  const cached = ttsCache.get(key);
  if (cached) {
    // Re-insert for LRU order
    ttsCache.delete(key);
    ttsCache.set(key, cached);
    return cached;
  }

  let blob: Blob;
  try {
    blob = await api.speakVoice(cleanedText, lang, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    if (err instanceof ApiError && err.status === 503) return null;
    return null;
  }
  if (blob.size === 0) return null;

  ttsCache.set(key, blob);
  if (ttsCache.size > TTS_CACHE_LIMIT) {
    const oldest = ttsCache.keys().next().value;
    if (oldest !== undefined) ttsCache.delete(oldest);
  }
  return blob;
}
