"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, PhoneOff } from "lucide-react";
import type Vapi from "@vapi-ai/web";

// Voice is a front-end only. What the patient speaks is typed live into the
// chat composer (partial transcripts) and auto-sent through the exact same
// send() path as typed messages on final transcript — Urdu or English. The
// backend reply is then spoken back with vapi.say(). We deliberately do NOT
// override the assistant's model/provider: forcing openai/gpt-4o-mini stalls
// the pipeline (call starts, never listens) when the Vapi org has no OpenAI
// key. The dashboard assistant is muted so only the backend reply is spoken;
// it can never invent slots or book anything. Nothing changes before Confirm.
type VoiceState = "idle" | "connecting" | "listening" | "hearing" | "speaking" | "error";

export default function VoicePanel({
  onSync, onPartialSpeech, onUserSpeech,
}: {
  onSync: () => void;
  onPartialSpeech: (text: string) => void;
  onUserSpeech: (text: string) => Promise<string | null>;
}) {
  const publicKey = process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
  const assistantId = process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [level, setLevel] = useState(0);
  const [lines, setLines] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const vapiRef = useRef<Vapi | null>(null);
  const cbRef = useRef({ onSync, onPartialSpeech, onUserSpeech });
  cbRef.current = { onSync, onPartialSpeech, onUserSpeech };
  const heardRef = useRef(false);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastFinalRef = useRef<{ text: string; at: number }>({ text: "", at: 0 });

  useEffect(() => () => {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    vapiRef.current?.stop().catch(() => {});
  }, []);

  if (!publicKey || !assistantId) return null;

  function fail(msg: string) {
    console.error("[voice]", msg);
    setState("error");
    setError(/permission|denied|microphone|notallowed|not-allowed/i.test(msg)
      ? "Microphone permission was denied. Allow the mic in your browser settings, then tap Talk again — or type / use Book with buttons."
      : /network|websocket|daily|connection|timeout/i.test(msg)
        ? "Voice connection problem. Check your internet and tap Talk again — or type your request instead."
        : "Voice call could not start (assistant configuration). Please retry, or type / use Book with buttons instead.");
  }

  async function start() {
    setError(null); setHint(null); setLines([]); setLevel(0); setState("connecting");
    heardRef.current = false;
    try {
      const { default: VapiClient } = await import("@vapi-ai/web");
      const vapi = new VapiClient(publicKey!);
      vapiRef.current = vapi;

      vapi.on("call-start", () => {
        setState("listening");
        // Silence the dashboard assistant's own brain; we speak only the
        // clinic backend's reply via say().
        try { vapi.send({ type: "control", control: "mute-assistant" }); } catch { /* older SDK */ }
        if (hintTimer.current) clearTimeout(hintTimer.current);
        hintTimer.current = setTimeout(() => {
          if (!heardRef.current) setHint("Not hearing you yet — check mic permission, unmute, and speak closer to the phone.");
        }, 8000);
      });
      vapi.on("call-end", () => {
        setState("idle"); setLevel(0);
        if (hintTimer.current) clearTimeout(hintTimer.current);
        cbRef.current.onSync();
      });
      vapi.on("call-start-failed", (e: { stage?: string; error?: string }) =>
        fail(`call-start-failed at ${e?.stage ?? "?"}: ${e?.error ?? "unknown"}`));
      vapi.on("error", (e: unknown) => {
        const msg = String((e as { message?: string; error?: string })?.message
          ?? (e as { error?: string })?.error ?? e ?? "");
        // Daily emits benign errors mid-call; only fail hard before listening.
        setState((s) => { if (s === "connecting") fail(msg); else console.error("[voice] mid-call error", msg); return s; });
      });
      vapi.on("local-volume-level", (v: number) => {
        setLevel(Math.min(1, Math.max(0, v)));
        if (v > 0.02) {
          heardRef.current = true; setHint(null);
          setState((s) => (s === "listening" ? "hearing" : s));
        }
      });
      vapi.on("volume-level", (v: number) => { if (v > 0.02) setState((s) => (s === "listening" || s === "hearing" ? "speaking" : s)); });
      vapi.on("speech-start", () => setState("speaking"));
      vapi.on("speech-end", () => setState((s) => (s === "speaking" ? "listening" : s)));

      vapi.on("message", async (message: {
        type?: string; role?: string; transcript?: string; transcriptType?: string;
      }) => {
        if (message.type !== "transcript" || !message.transcript) return;
        const text = message.transcript.trim();
        if (!text) return;
        if (message.role === "assistant") {
          if (message.transcriptType === "final") {
            setLines((prev) => [...prev.slice(-5), { role: "assistant", text }]);
          }
          return;
        }
        // Patient speech: type it into the composer live, auto-send on final.
        heardRef.current = true; setHint(null);
        if (message.transcriptType === "partial") {
          setState((s) => (s === "speaking" ? s : "hearing"));
          cbRef.current.onPartialSpeech(text);
          return;
        }
        if (message.transcriptType !== "final") return;
        const now = Date.now();
        const norm = text.toLowerCase().replace(/\s+/g, " ");
        if (lastFinalRef.current.text === norm && now - lastFinalRef.current.at < 4000) return; // dedupe
        lastFinalRef.current = { text: norm, at: now };
        setLines((prev) => [...prev.slice(-5), { role: "user", text }]);
        setState("listening");
        const reply = await cbRef.current.onUserSpeech(text).catch(() => null);
        if (reply && vapiRef.current === vapi) {
          try { vapi.say(reply, false, true, true); } catch (e) { console.error("[voice] say failed", e); }
        }
      });

      await vapi.start(assistantId!, {
        firstMessageMode: "assistant-waits-for-user",
        transcriber: {
          provider: "deepgram", model: "nova-3", language: "multi",
          smartFormat: true, endpointing: 300,
        },
        clientMessages: [
          "transcript", "speech-update", "status-update", "language-changed",
          "user-interrupted", "tool-calls", "function-call",
        ],
      } as never);
    } catch (e) {
      fail(String((e as { message?: string })?.message ?? e ?? ""));
    }
  }

  async function stop() {
    if (hintTimer.current) clearTimeout(hintTimer.current);
    await vapiRef.current?.stop().catch(() => {});
    setState("idle"); setLevel(0); setHint(null);
  }

  const active = state === "connecting" || state === "listening" || state === "hearing" || state === "speaking";
  const bars = [0.15, 0.35, 0.55, 0.8];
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
            <button type="button" onClick={stop} aria-label="End call" aria-pressed={true}
              className="mic-pulse flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-danger text-white transition duration-140 hover:bg-danger-hover active:scale-[0.98]">
              <PhoneOff className="h-5 w-5" />
            </button>
            <span className="text-sm font-medium text-danger">End call</span>
          </span>
        )}
        {active && (
          <span aria-hidden className="flex h-6 items-end gap-1" title="Microphone level">
            {bars.map((t, i) => (
              <span key={i} className={`w-1.5 rounded-full transition-all ${level > t ? "bg-success" : "bg-hairline"}`}
                style={{ height: `${8 + i * 5}px` }} />
            ))}
          </span>
        )}
        <p role="status" className="flex min-w-0 items-center gap-2 text-[13px] leading-snug text-muted">
          {state === "connecting" && <><Loader2 className="h-4 w-4 animate-spin" /> Connecting… allow microphone access</>}
          {state === "listening" && <><span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-success" /> Listening — speak in English or Urdu, your words appear in the chat</>}
          {state === "hearing" && <><span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-success" /> Hearing you… keep speaking</>}
          {state === "speaking" && <><span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-ink" /> Assistant speaking…</>}
          {state === "idle" && "Voice uses the same booking system — nothing changes until you confirm."}
          {state === "error" && "Voice unavailable right now."}
        </p>
      </div>
      {hint && active && <p role="status" className="mt-3 rounded-md border border-warning/40 bg-warning-bg px-3.5 py-2.5 text-sm text-warning">{hint}</p>}
      {error && <p role="alert" className="mt-3 rounded-md border border-danger/30 bg-danger-bg px-3.5 py-2.5 text-sm text-danger">{error}</p>}
      {!!lines.length && (
        <ol aria-label="Voice transcript" className="mt-3 space-y-1.5">
          {lines.map((line, i) => (
            <li key={i} className="text-sm leading-relaxed">
              <span className="font-semibold">{line.role === "user" ? "You: " : "Assistant: "}</span>
              <span dir={/[\u0600-\u06FF]/.test(line.text) ? "auto" : undefined} className={`text-body ${/[\u0600-\u06FF]/.test(line.text) ? "font-urdu" : ""}`}>{line.text}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
