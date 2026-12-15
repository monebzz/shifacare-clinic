"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";

// Free voice front-end: browser Web Speech API (no Vapi, no keys, no cost).
// What the patient speaks is typed live into the chat composer (interim
// results) and auto-sent through the exact same send() path as typed
// messages on final result — Urdu (ur-PK) or English (en-US), toggleable.
// The backend reply is spoken back with speechSynthesis. Nothing changes
// before Confirm; availability/booking stay code-decided on the server.

type VoiceState = "idle" | "listening" | "hearing" | "speaking" | "error";
type Lang = "ur-PK" | "en-US";

// Minimal Web Speech API typings (not in TS DOM lib everywhere).
interface SpeechRecognitionResultItem { transcript: string }
interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: SpeechRecognitionResultItem }>;
}
interface SpeechRecognitionLike {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  onend: (() => void) | null;
  onstart: (() => void) | null;
  start: () => void; stop: () => void; abort: () => void;
}

function recognitionCtor(): (new () => SpeechRecognitionLike) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export default function VoicePanel({
  onSync, onPartialSpeech, onUserSpeech,
}: {
  onSync: () => void;
  onPartialSpeech: (text: string) => void;
  onUserSpeech: (text: string) => Promise<string | null>;
}) {
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lang, setLang] = useState<Lang>("ur-PK");
  const [lines, setLines] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const wantRef = useRef(false); // user wants mic on (auto-restart on end)
  const busyRef = useRef(false); // a final utterance is being sent
  const lastFinalRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });
  const cbRef = useRef({ onSync, onPartialSpeech, onUserSpeech });
  cbRef.current = { onSync, onPartialSpeech, onUserSpeech };
  const langRef = useRef(lang);
  langRef.current = lang;

  useEffect(() => () => {
    wantRef.current = false;
    recRef.current?.abort();
    window.speechSynthesis?.cancel();
  }, []);

  function speak(text: string) {
    try {
      const synth = window.speechSynthesis;
      if (!synth) return;
      synth.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = /[؀-ۿ]/.test(text) ? "ur-PK" : "en-US";
      utter.rate = 1;
      utter.onstart = () => setState("speaking");
      utter.onend = () => setState(wantRef.current ? "listening" : "idle");
      utter.onerror = () => setState(wantRef.current ? "listening" : "idle");
      synth.speak(utter);
    } catch { /* TTS is best-effort; reply is already in chat */ }
  }

  async function handleFinal(text: string) {
    const now = Date.now();
    const norm = text.toLowerCase().replace(/\s+/g, " ");
    if (busyRef.current) return;
    if (lastFinalRef.current.text === norm && now - lastFinalRef.current.at < 4000) return;
    lastFinalRef.current = { text: norm, at: now };
    busyRef.current = true;
    setLines((prev) => [...prev.slice(-5), { role: "user", text }]);
    try {
      const reply = await cbRef.current.onUserSpeech(text).catch(() => null);
      if (reply) {
        setLines((prev) => [...prev.slice(-5), { role: "assistant", text: reply }]);
        speak(reply);
      } else {
        setState(wantRef.current ? "listening" : "idle");
      }
    } finally {
      busyRef.current = false;
      cbRef.current.onSync();
    }
  }

  function start() {
    setError(null);
    const Ctor = recognitionCtor();
    if (!Ctor) {
      setState("error");
      setError("Voice typing is not supported in this browser. Please use Chrome or Edge, or type / use Book with buttons.");
      return;
    }
    wantRef.current = true;
    const rec = new Ctor();
    recRef.current = rec;
    rec.lang = langRef.current;
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    rec.onstart = () => setState("listening");
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const result = e.results[i];
        const transcript = result[0]?.transcript ?? "";
        if (result.isFinal) {
          const text = transcript.trim();
          if (text) void handleFinal(text);
        } else {
          interim += transcript;
        }
      }
      const live = interim.trim();
      if (live) {
        setState((s) => (s === "speaking" ? s : "hearing"));
        cbRef.current.onPartialSpeech(live); // typed into composer as you speak
      }
    };
    rec.onerror = (e) => {
      const code = e.error ?? "";
      if (code === "no-speech" || code === "aborted") return; // onend restarts
      wantRef.current = false;
      setState("error");
      setError(code === "not-allowed" || code === "service-not-allowed"
        ? "Microphone permission was denied. Allow the mic in your browser settings, then tap Talk again — or type your request."
        : code === "network"
          ? "Voice typing needs internet in this browser. Check your connection, or type your request."
          : "Voice typing stopped. Tap Talk to try again, or type / use Book with buttons.");
    };
    rec.onend = () => {
      // Chrome ends recognition after silence; restart while user wants mic.
      if (wantRef.current && recRef.current === rec) {
        try { rec.start(); return; } catch { /* fall through */ }
      }
      if (!busyRef.current) setState((s) => (s === "error" ? s : "idle"));
    };
    try {
      rec.start();
      setState("listening");
    } catch {
      setState("error");
      setError("Could not start voice typing. Tap Talk again, or type your request.");
    }
  }

  function stop() {
    wantRef.current = false;
    recRef.current?.stop();
    recRef.current = null;
    window.speechSynthesis?.cancel();
    setState("idle");
  }

  function toggleLang(next: Lang) {
    setLang(next);
    langRef.current = next;
    if (wantRef.current) { // restart recognition in the new language
      const rec = recRef.current;
      recRef.current = null;
      rec?.abort();
      setTimeout(start, 150);
    }
  }

  const active = state === "listening" || state === "hearing" || state === "speaking";
  return (
    <div className="border-t border-hairline bg-surface px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        {!active ? (
          <span className="flex items-center gap-3">
            <button type="button" onClick={start} aria-label="Talk to the clinic" aria-pressed={false}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-hairline-strong bg-surface text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98]">
              <Mic className="h-5 w-5" />
            </button>
            <span className="text-sm font-medium text-ink">Talk to the clinic</span>
          </span>
        ) : (
          <span className="flex items-center gap-3">
            <button type="button" onClick={stop} aria-label="Stop voice" aria-pressed={true}
              className="flex h-11 w-11 shrink-0 animate-pulse items-center justify-center rounded-full bg-red-600 text-white transition duration-140 hover:bg-red-700 active:scale-[0.98]">
              <Square className="h-4 w-4" />
            </button>
            <span className="text-sm font-medium text-ink">Stop</span>
          </span>
        )}
        <div className="flex overflow-hidden rounded-full border border-hairline-strong" role="group" aria-label="Voice language">
          {(["ur-PK", "en-US"] as Lang[]).map((l) => (
            <button key={l} type="button" onClick={() => toggleLang(l)} aria-pressed={lang === l}
              className={`min-h-11 px-3.5 text-[13px] font-medium transition duration-140 ${lang === l ? "bg-ink text-white" : "bg-surface text-muted hover:bg-surface-muted"}`}>
              {l === "ur-PK" ? "اردو / Roman Urdu" : "English"}
            </button>
          ))}
        </div>
        <p role="status" className="flex min-w-0 items-center gap-2 text-[13px] leading-snug text-muted">
          {state === "listening" && <><span aria-hidden className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-500" /> Listening — speak now, your words type into the chat</>}
          {state === "hearing" && <><span aria-hidden className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-emerald-500" /> Hearing you…</>}
          {state === "speaking" && <><span aria-hidden className="h-2.5 w-2.5 shrink-0 animate-pulse rounded-full bg-ink" /> Assistant speaking…</>}
          {state === "idle" && "Free browser voice — nothing changes until you confirm."}
          {state === "error" && "Voice unavailable right now."}
        </p>
      </div>
      {error && <p role="alert" className="mt-2.5 rounded-lg bg-red-50 px-3.5 py-2.5 text-sm text-red-800 ring-1 ring-red-200">{error}</p>}
      {!!lines.length && (
        <ol aria-label="Voice transcript" className="mt-3 space-y-1.5">
          {lines.map((line, i) => (
            <li key={i} className="text-sm leading-relaxed">
              <span className="font-semibold">{line.role === "user" ? "You: " : "Assistant: "}</span>
              <span className="text-body">{line.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
