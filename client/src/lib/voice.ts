import { detectSpeechLanguage, MAX_SPEAK_CHARS, normalizeTextForSpeech, trimSpeechText } from "@twiggy/shared";
import { api, ApiError } from "../api";

export type VoiceLanguage = "en-IN" | "hi-IN";

export { detectSpeechLanguage, MAX_SPEAK_CHARS };
const TTS_CACHE_LIMIT = 8;

/** Ranked crisp female voices for English (en-IN / English only — Hindi voices like Lekha excluded). */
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

function isHindiVoice(v: SpeechSynthesisVoice): boolean {
  const name = v.name.toLowerCase();
  const locale = v.lang.replace("_", "-").toLowerCase();
  return locale.startsWith("hi") || name.includes("lekha") || name.includes("swara") || name.includes("हिन्दी");
}

export function pickBestFemaleVoice(
  voices: SpeechSynthesisVoice[],
  lang: VoiceLanguage
): SpeechSynthesisVoice | undefined {
  const usable = voices.filter((v) => !isSkippedVoice(v.name));

  if (lang === "hi-IN") {
    // Never fall back from Hindi to an English voice.
    const hindiVoices = usable.filter(isHindiVoice);
    for (const target of HINDI_FEMALE_PREFERENCE) {
      const match = hindiVoices.find((v) => v.name.toLowerCase().includes(target));
      if (match) return match;
    }
    return hindiVoices.find((v) => v.lang.replace("_", "-").toLowerCase() === "hi-in") ?? hindiVoices[0];
  }

  // English: never pick a Hindi voice (e.g. Lekha).
  const englishCandidates = usable.filter((v) => !isHindiVoice(v));
  for (const target of ENGLISH_FEMALE_PREFERENCE) {
    const match = englishCandidates.find((v) => v.name.toLowerCase().includes(target));
    if (match) return match;
  }

  // Fallback: exact locale match, then base English match.
  const exact = englishCandidates.find((v) => v.lang.replace("_", "-").toLowerCase() === lang.toLowerCase());
  if (exact) return exact;
  return (
    englishCandidates.find((v) => v.lang.toLowerCase().startsWith("en-in")) ??
    englishCandidates.find((v) => v.lang.toLowerCase().startsWith("en"))
  );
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

/** Genie's reply as sentences to say aloud: language decided from the reply text itself. */
export function forSpeech(text: string, _language?: VoiceLanguage): string[] {
  const normalized = normalizeTextForSpeech(text);
  if (!normalized) return [];
  return normalized
    .split(/(?<=[.!?।])\s+/)
    .map((line) => line.trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line));
}

export function trimForSpeakApi(text: string, _language?: VoiceLanguage): string {
  return trimSpeechText(normalizeTextForSpeech(text), MAX_SPEAK_CHARS);
}

/** Remembered for the current visit so later replies switch to browser voice immediately. */
let serverTtsUnavailable = false;

export function isServerTtsUnavailable(): boolean {
  return serverTtsUnavailable;
}

export function resetServerTtsAvailability(): void {
  serverTtsUnavailable = false;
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

  if (serverTtsUnavailable) return null;

  let blob: Blob;
  try {
    blob = await api.speakVoice(cleanedText, lang, signal);
  } catch (err) {
    if (signal?.aborted) throw err;
    serverTtsUnavailable = true;
    if (err instanceof ApiError && err.status === 503) return null;
    return null;
  }
  if (blob.size === 0) {
    serverTtsUnavailable = true;
    return null;
  }

  ttsCache.set(key, blob);
  if (ttsCache.size > TTS_CACHE_LIMIT) {
    const oldest = ttsCache.keys().next().value;
    if (oldest !== undefined) ttsCache.delete(oldest);
  }
  return blob;
}
