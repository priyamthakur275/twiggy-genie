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
  network: "Speech recognition needs an internet connection.",
};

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
    const plain = text.replace(/[*`#_]/g, "").replace(/₹\s?/g, "rupees ").replace(/ORD-\w+/g, "");
    const speech = new SpeechSynthesisUtterance(plain);
    speech.lang = /[\u0900-\u097F]/.test(plain) ? "hi-IN" : language;
    window.speechSynthesis?.cancel();
    window.speechSynthesis?.speak(speech);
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
