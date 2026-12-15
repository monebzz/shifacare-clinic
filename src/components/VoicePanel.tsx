"use client";
import { useEffect, useRef, useState } from "react";
import { Loader2, Mic, PhoneOff } from "lucide-react";
import type Vapi from "@vapi-ai/web";
import type { ChatResult } from "@/lib/types";

// Voice is a front-end only: the Vapi assistant must call clinic_assistant with
// the patient's exact words, the handler forwards them to POST /api/chat (the
// same session-scoped booking path as typed chat and buttons), and the
// assistant speaks only the backend reply. Nothing changes before Confirm.
const SYSTEM = `You are the voice front-end for ShifaCare Family Clinic's booking assistant.
Rules, no exceptions:
- For EVERYTHING the patient says about appointments, health, or the clinic, call clinic_assistant with their exact words in "request". Do not paraphrase dates or times.
- Speak ONLY the reply clinic_assistant returns. Never invent doctors, dates, times, availability, or bookings.
- If the reply asks the patient to confirm, ask them to say "yes" or "confirm", then call clinic_assistant with their answer.
- If the patient mentions chest pain, breathing trouble, or any emergency, still call clinic_assistant immediately and speak its reply, which tells them to call 1122.
- Keep replies short. You may greet briefly and ask how you can help.`;

type VoiceState = "idle" | "connecting" | "listening" | "speaking" | "error";

export default function VoicePanel({ onSync }: { onSync: () => void }) {
  const publicKey = process.env.NEXT_PUBLIC_VAPI_PUBLIC_KEY;
  const assistantId = process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID;
  const [state, setState] = useState<VoiceState>("idle");
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<{ role: "user" | "assistant"; text: string }[]>([]);
  const vapiRef = useRef<Vapi | null>(null);
  const onSyncRef = useRef(onSync);
  onSyncRef.current = onSync;

  useEffect(() => () => { vapiRef.current?.stop().catch(() => {}); }, []);

  if (!publicKey || !assistantId) return null;

  async function forwardToClinic(request: string): Promise<string> {
    const res = await fetch("/api/chat", {
      method: "POST", credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: request }),
    });
    const body = await res.json().catch(() => null) as ChatResult | null;
    onSyncRef.current();
    if (!res.ok || !body?.reply) return "Sorry, the clinic system could not process that. Please try again, or type your request instead.";
    return body.card
      ? `${body.reply} Say yes to confirm, or no to leave it unchanged.`
      : body.reply;
  }

  async function start() {
    setError(null); setLines([]); setState("connecting");
    try {
      const { default: VapiClient } = await import("@vapi-ai/web");
      const vapi = new VapiClient(publicKey!);
      vapiRef.current = vapi;
      vapi.on("call-start", () => setState("listening"));
      vapi.on("call-end", () => { setState("idle"); onSyncRef.current(); });
      vapi.on("speech-start", () => setState("speaking"));
      vapi.on("speech-end", () => setState((s) => (s === "speaking" ? "listening" : s)));
      vapi.on("error", (e: unknown) => {
        const msg = String((e as { message?: string })?.message ?? e ?? "");
        setState("error");
        setError(/permission|denied|microphone|notallowed/i.test(msg)
          ? "Microphone permission was denied. Allow the mic in your browser, or type / use Book with buttons instead."
          : "Voice call failed. Please retry, or type / use Book with buttons instead.");
      });
      vapi.on("message", async (message: {
        type?: string; role?: string; transcript?: string; transcriptType?: string;
        functionCall?: { name?: string; parameters?: { request?: string } };
        toolCallList?: { id?: string; function?: { name?: string; arguments?: string } }[];
      }) => {
        if (message.type === "transcript" && message.transcriptType === "final" && message.transcript) {
          const role = message.role === "user" ? "user" : "assistant";
          setLines((prev) => [...prev.slice(-5), { role, text: message.transcript! }]);
        }
        // Client-side function tool: forward exact words to the booking backend.
        const calls: { id?: string; name?: string; request?: string }[] = [];
        if (message.type === "function-call" && message.functionCall?.name === "clinic_assistant") {
          calls.push({ name: "clinic_assistant", request: message.functionCall.parameters?.request });
        }
        if (message.type === "tool-calls") {
          for (const tc of message.toolCallList ?? []) {
            if (tc.function?.name !== "clinic_assistant") continue;
            let request: string | undefined;
            try { request = (JSON.parse(tc.function.arguments ?? "{}") as { request?: string }).request; } catch { /* ignore */ }
            calls.push({ id: tc.id, name: "clinic_assistant", request });
          }
        }
        for (const call of calls) {
          const reply = call.request
            ? await forwardToClinic(call.request)
            : "Please repeat your request.";
          vapi.send({
            type: "add-message",
            message: { role: "tool", tool_call_id: call.id ?? "clinic_assistant", content: reply } as never,
            triggerResponseEnabled: true,
          });
        }
      });
      await vapi.start(assistantId!, {
        firstMessage: "Assalam-o-Alaikum, this is ShifaCare Family Clinic. How can I help with your appointment?",
        transcriber: { provider: "deepgram", model: "nova-2", language: "multi" },
        model: {
          provider: "openai", model: "gpt-4o-mini", temperature: 0,
          messages: [{ role: "system", content: SYSTEM }],
          tools: [{
            type: "function", async: false,
            function: {
              name: "clinic_assistant",
              description: "Forward the patient's exact spoken words to the ShifaCare booking backend and return its reply. Call this for every appointment, health, or clinic request, and for yes/no confirmations.",
              parameters: {
                type: "object",
                properties: { request: { type: "string", description: "The patient's exact words" } },
                required: ["request"],
              },
            },
          }],
        },
      } as never);
    } catch (e) {
      const msg = String((e as { message?: string })?.message ?? e ?? "");
      setState("error");
      setError(/permission|denied|microphone|notallowed/i.test(msg)
        ? "Microphone permission was denied. Allow the mic in your browser, or type / use Book with buttons instead."
        : "Could not start the voice call. Please retry, or type / use Book with buttons instead.");
    }
  }

  async function stop() {
    await vapiRef.current?.stop().catch(() => {});
    setState("idle");
  }

  const active = state === "connecting" || state === "listening" || state === "speaking";
  return (
    <div className="border-t border-hairline-soft bg-canvas/60 px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-3">
        {!active ? (
          <button type="button" onClick={start}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-clinic px-4 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark active:scale-[0.98]">
            <Mic className="h-4 w-4" /> Talk to the clinic
          </button>
        ) : (
          <button type="button" onClick={stop}
            className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-red-600 px-4 text-sm font-semibold text-white shadow-card transition hover:bg-red-700 active:scale-[0.98]">
            <PhoneOff className="h-4 w-4" /> End call
          </button>
        )}
        <p role="status" className="flex items-center gap-2 text-sm text-muted">
          {state === "connecting" && <><Loader2 className="h-4 w-4 animate-spin" /> Connecting… allow microphone access</>}
          {state === "listening" && <><span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" /> Listening — speak in English or Roman Urdu</>}
          {state === "speaking" && <><span aria-hidden className="h-2.5 w-2.5 animate-pulse rounded-full bg-clinic" /> Assistant speaking…</>}
          {state === "idle" && "Voice uses the same booking system — nothing changes until you confirm."}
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
