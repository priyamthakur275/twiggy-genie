import { useEffect, useRef, useState } from "react";

export type VoiceLanguage = "en-IN" | "hi-IN";

interface Recognition {
  lang: string;
  interimResults: boolean;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void;
  onerror: (e: { error: string }) => void;
  onend: () => void;
}

const RecognitionClass = (() => {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
})();

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser's site settings.",
  "no-speech": "Nothing was heard. Tap the microphone and speak again.",
  "audio-capture": "No microphone was found.",
  network: "Speech recognition could not be reached. It needs the internet, and it does not work in Brave and some other browsers. Try Chrome.",
  "service-not-allowed": "This browser does not allow speech recognition. Try Chrome.",
};

/** Genie's reply as sentences to say aloud: no symbols, no order codes, and prices as people say them. */
export function forSpeech(text: string, language: VoiceLanguage): string[] {
  return text
    .replace(/[*`#_]/g, "")
    .replace(/ORD-\w+/g, "")
    .replace(/₹\s?([\d,]+)/g, language === "hi-IN" ? "$1 रुपये" : "$1 rupees")
    .split(/\n+|(?<=[.!?।])\s+/)
    .map((line) => line.replace(/^\s*(\d+\.|[-•])\s*/, "").trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line));
}

/** Speech in and out, using what the browser already has. Nothing is sent to our server. */
export function useVoice(onHeard: (text: string, isFinal: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  useEffect(
    () => () => {
      recognition.current?.abort();
      window.speechSynthesis?.cancel();
    },
    []
  );

  function listen(language: VoiceLanguage) {
    if (!RecognitionClass) return;
    window.speechSynthesis?.cancel();
    const r = new RecognitionClass();
    r.lang = language;
    r.interimResults = true;
    r.onresult = (e) => {
      const results = Array.from(e.results);
      heard.current(results.map((x) => x[0]!.transcript).join(""), results.every((x) => x.isFinal));
    };
    r.onerror = (e) => setProblem(PROBLEMS[e.error] ?? null);
    r.onend = () => setListening(false);
    recognition.current = r;
    setProblem(null);
    setListening(true);
    r.start();
  }

  function speak(text: string, language: VoiceLanguage) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : language;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === lang);
    // One sentence at a time, because Chrome can go silent in the middle of a long text.
    for (const sentence of forSpeech(text, lang)) {
      const speech = new SpeechSynthesisUtterance(sentence);
      speech.lang = lang;
      if (voice) speech.voice = voice;
      window.speechSynthesis.speak(speech);
    }
  }

  return {
    canListen: Boolean(RecognitionClass),
    canSpeak: "speechSynthesis" in window,
    listening,
    problem,
    listen,
    stopListening: () => recognition.current?.stop(),
    speak,
    stopSpeaking: () => window.speechSynthesis?.cancel(),
  };
}
