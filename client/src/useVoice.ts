import { useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import {
  detectSpeechLanguage,
  fetchSpeechAudio,
  forSpeech,
  pickBestFemaleVoice,
  trimForSpeakApi,
  waitForVoices,
  type VoiceLanguage,
} from "./lib/voice";

export { forSpeech, type VoiceLanguage };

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
const TTS_CLIENT_TIMEOUT_MS = 16_000;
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

/**
 * Speech in and out.
 * - Input: browser SpeechRecognition as instant default, MediaRecorder -> POST /api/voice/transcribe fallback.
 * - Output: server neural female voice (POST /api/voice/speak) via HTML Audio,
 *   falling back seamlessly to ranked crisp female Web Speech API voices.
 */
export function useVoice(onHeard: (text: string, isFinal: boolean) => void) {
  const [listening, setListening] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recordTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speakSeqRef = useRef(0);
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

  function clearAudio() {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.src = "";
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
  }

  function stopSpeaking() {
    speakSeqRef.current += 1;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    clearAudio();
    window.speechSynthesis?.cancel();
    if (mounted.current) setSpeaking(false);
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
      speakSeqRef.current += 1;
      ttsAbortRef.current?.abort();
      clearAudio();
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
    stopSpeaking();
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

  async function speakWithBrowser(text: string, lang: VoiceLanguage, seq: number) {
    if (!("speechSynthesis" in window) || seq !== speakSeqRef.current) {
      if (mounted.current && seq === speakSeqRef.current) setSpeaking(false);
      return;
    }
    const voices = await waitForVoices();
    if (!mounted.current || seq !== speakSeqRef.current) return;

    const sentences = forSpeech(text, lang);
    if (sentences.length === 0) {
      setSpeaking(false);
      return;
    }

    const voice = pickBestFemaleVoice(voices, lang);
    // Never read Hindi with an English voice.
    if (lang === "hi-IN" && !voice) {
      setProblem("No Hindi voice is installed in this browser, so this reply cannot be read aloud.");
      setSpeaking(false);
      return;
    }

    const utteranceLang = voice?.lang || lang;
    try {
      window.speechSynthesis.cancel();
      sentences.forEach((sentence, idx) => {
        const speech = new SpeechSynthesisUtterance(sentence);
        speech.lang = utteranceLang;
        speech.rate = 1.0;
        speech.pitch = 1.0;
        if (voice) speech.voice = voice;
        if (idx === sentences.length - 1) {
          speech.onend = () => {
            if (mounted.current && seq === speakSeqRef.current) setSpeaking(false);
          };
          speech.onerror = () => {
            if (mounted.current && seq === speakSeqRef.current) setSpeaking(false);
          };
        }
        window.speechSynthesis.speak(speech);
      });
    } catch {
      if (mounted.current && seq === speakSeqRef.current) setSpeaking(false);
    }
  }

  async function speak(text: string, _selectedLanguage: VoiceLanguage) {
    stopSpeaking();
    const seq = speakSeqRef.current;
    // Always decide spoken language from the reply text itself, never the "Speak in" menu.
    const lang: VoiceLanguage = detectSpeechLanguage(text);
    const cleaned = trimForSpeakApi(text, lang);
    if (!cleaned) return;

    if (mounted.current) setSpeaking(true);

    const abort = new AbortController();
    ttsAbortRef.current = abort;
    const timer = setTimeout(() => abort.abort(), TTS_CLIENT_TIMEOUT_MS);

    try {
      const blob = await fetchSpeechAudio(cleaned, lang, abort.signal);
      clearTimeout(timer);
      if (!mounted.current || seq !== speakSeqRef.current) return;
      ttsAbortRef.current = null;

      if (!blob) {
        clearAudio();
        void speakWithBrowser(text, lang, seq);
        return;
      }

      const url = URL.createObjectURL(blob);
      audioUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;

      audio.onended = () => {
        if (seq !== speakSeqRef.current) return;
        clearAudio();
        if (mounted.current) setSpeaking(false);
      };
      audio.onerror = () => {
        if (seq !== speakSeqRef.current) return;
        clearAudio();
        void speakWithBrowser(text, lang, seq);
      };

      await audio.play();
    } catch {
      clearTimeout(timer);
      if (!mounted.current || seq !== speakSeqRef.current) return;
      ttsAbortRef.current = null;
      clearAudio();
      void speakWithBrowser(text, lang, seq);
    }
  }

  const canListen = Boolean(getRecognitionClass()) || canUseMediaRecorder();
  const canSpeak = typeof window !== "undefined" && (typeof Audio !== "undefined" || "speechSynthesis" in window);

  return {
    canListen,
    canSpeak,
    listening,
    transcribing,
    speaking,
    problem,
    listen,
    stopListening,
    speak: (text: string, language: VoiceLanguage) => void speak(text, language),
    stopSpeaking,
  };
}
