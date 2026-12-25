import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";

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

const getRecognitionClass = () => {
  const w = window as unknown as Record<string, (new () => Recognition) | undefined>;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const canUseMediaRecorder = () =>
  typeof MediaRecorder !== "undefined" &&
  typeof navigator !== "undefined" &&
  typeof navigator.mediaDevices?.getUserMedia === "function";

const MAX_RECORD_MS = 15_000;
const MAX_AUDIO_BYTES = 2 * 1024 * 1024;
const FALLBACK_ERRORS = new Set(["network", "service-not-allowed"]);

const PROBLEMS: Record<string, string> = {
  "not-allowed": "The microphone is blocked. Allow it in your browser's site settings.",
  "no-speech": "Nothing was heard. Tap the microphone and speak again.",
  "audio-capture": "No microphone was found.",
  network: "Speech recognition could not be reached. It needs the internet, and it does not work in Brave and some other browsers. Try Chrome.",
  "service-not-allowed": "This browser does not allow speech recognition. Try Chrome.",
};

function pickAudioMime(): string | undefined {
  if (typeof MediaRecorder === "undefined" || typeof MediaRecorder.isTypeSupported !== "function") {
    return undefined;
  }
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus", "audio/ogg"];
  return candidates.find((type) => MediaRecorder.isTypeSupported(type));
}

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

/**
 * Speech in and out.
 * Uses browser SpeechRecognition as the instant zero-cost default, and falls back
 * seamlessly to MediaRecorder -> POST /api/voice/transcribe (Brave, Firefox, Safari).
 */
export function useVoice(onHeard: (text: string, isFinal: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const mounted = useRef(true);
  const fallbackBlocked = useRef(false);
  const heard = useRef(onHeard);
  heard.current = onHeard;

  function releaseMic() {
    if (recordTimer.current) {
      clearTimeout(recordTimer.current);
      recordTimer.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) track.stop();
      streamRef.current = null;
    }
  }

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      recognition.current?.abort();
      if (recorder.current && recorder.current.state !== "inactive") {
        recorder.current.onstop = null;
        recorder.current.stop();
      }
      releaseMic();
      window.speechSynthesis?.cancel();
    };
  }, []);

  async function startMediaRecorder(language: VoiceLanguage, fromError?: string) {
    if (!canUseMediaRecorder()) {
      if (fromError) setProblem(PROBLEMS[fromError] ?? "Voice input is not supported in this browser.");
      else setProblem("Voice input is not supported in this browser.");
      setListening(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mounted.current) {
        for (const t of stream.getTracks()) t.stop();
        return;
      }
      streamRef.current = stream;
      const mimeType = pickAudioMime();
      const mr = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      chunksRef.current = [];
      mr.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      mr.onerror = () => {
        releaseMic();
        if (!mounted.current) return;
        setListening(false);
        setProblem(fromError ? PROBLEMS[fromError]! : "Could not record audio. Please try again.");
      };
      mr.onstop = async () => {
        const type = mr.mimeType || mimeType || "audio/webm";
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        releaseMic();
        if (!mounted.current) return;
        setListening(false);
        if (blob.size === 0) {
          setProblem(PROBLEMS["no-speech"]!);
          return;
        }
        if (blob.size > MAX_AUDIO_BYTES) {
          setProblem("Audio clip was too long. Keep it under 15 seconds and try again.");
          return;
        }
        setTranscribing(true);
        try {
          const { text } = await api.transcribeVoice(blob, language);
          if (!mounted.current) return;
          if (!text.trim()) {
            setProblem(PROBLEMS["no-speech"]!);
          } else {
            heard.current(text.trim(), true);
          }
        } catch (err) {
          if (!mounted.current) return;
          setProblem(
            err instanceof ApiError
              ? err.message
              : "Could not transcribe your voice right now. Please type your order instead."
          );
        } finally {
          if (mounted.current) setTranscribing(false);
        }
      };

      recorder.current = mr;
      setProblem(null);
      setListening(true);
      mr.start();
      recordTimer.current = setTimeout(() => {
        if (recorder.current && recorder.current.state === "recording") {
          recorder.current.stop();
        }
      }, MAX_RECORD_MS);
    } catch (err) {
      releaseMic();
      if (!mounted.current) return;
      setListening(false);
      // If SpeechRecognition hit `network`/`service-not-allowed` (e.g. Brave or mic-less test),
      // keep the clear Brave/network explanation if fallback cannot access a mic.
      if (fromError) {
        setProblem(PROBLEMS[fromError]!);
        return;
      }
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        setProblem(PROBLEMS["not-allowed"]!);
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        setProblem(PROBLEMS["audio-capture"]!);
      } else {
        setProblem("Could not access your microphone. Please check permissions and try again.");
      }
    }
  }

  function listen(language: VoiceLanguage) {
    if (transcribing) return;
    window.speechSynthesis?.cancel();
    setProblem(null);
    const RecognitionClass = getRecognitionClass();

    if (!RecognitionClass || fallbackBlocked.current) {
      void startMediaRecorder(language);
      return;
    }

    const r = new RecognitionClass();
    let switchedToFallback = false;
    r.lang = language;
    r.interimResults = true;
    r.onresult = (e) => {
      const results = Array.from(e.results);
      heard.current(results.map((x) => x[0]!.transcript).join(""), results.every((x) => x.isFinal));
    };
    r.onerror = (e) => {
      if (FALLBACK_ERRORS.has(e.error)) {
        if (canUseMediaRecorder()) {
          switchedToFallback = true;
          fallbackBlocked.current = true;
          void startMediaRecorder(language, e.error);
        } else {
          setProblem(PROBLEMS[e.error] ?? null);
        }
        return;
      }
      setProblem(PROBLEMS[e.error] ?? null);
    };
    r.onend = () => {
      if (!switchedToFallback) setListening(false);
    };
    recognition.current = r;
    setListening(true);
    try {
      r.start();
    } catch {
      switchedToFallback = true;
      void startMediaRecorder(language);
    }
  }

  function stopListening() {
    if (recorder.current && recorder.current.state === "recording") {
      recorder.current.stop();
      return;
    }
    recognition.current?.stop();
  }

  function speak(text: string, language: VoiceLanguage) {
    if (!("speechSynthesis" in window)) return;
    window.speechSynthesis.cancel();
    const lang = /[\u0900-\u097F]/.test(text) ? "hi-IN" : language;
    const voice = window.speechSynthesis.getVoices().find((v) => v.lang.replace("_", "-") === lang);
    for (const sentence of forSpeech(text, lang)) {
      const speech = new SpeechSynthesisUtterance(sentence);
      speech.lang = lang;
      if (voice) speech.voice = voice;
      window.speechSynthesis.speak(speech);
    }
  }

  const canListen = Boolean(getRecognitionClass()) || canUseMediaRecorder();

  return {
    canListen,
    canSpeak: typeof window !== "undefined" && "speechSynthesis" in window,
    listening,
    transcribing,
    problem,
    listen,
    stopListening,
    speak,
    stopSpeaking: () => window.speechSynthesis?.cancel(),
  };
}
