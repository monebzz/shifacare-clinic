"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, CalendarClock, Check, Loader2, RefreshCw, Send, X } from "lucide-react";
import AppHeader, { DOCTOR_COLORS, initials } from "@/components/AppHeader";
import {
  ApiError, chatHistory, confirmPending, declinePending, me, myAppointments,
  pickAlternative, streamChat, type SessionInfo,
} from "@/lib/api";
import type { AlternativeDTO, AppointmentDTO, CardDTO, ChatResult } from "@/lib/types";

interface Bubble {
  id: string; role: "user" | "assistant"; content: string;
  card?: CardDTO; alternatives?: AlternativeDTO[]; mode?: "book" | "reschedule"; appointmentId?: string;
}
const QUICK = ["My appointments", "Book an appointment", "Reschedule my appointment", "Cancel my appointment"];
let localSeq = 0;
const localId = () => `local-${++localSeq}`;

export default function PatientPage() {
  const router = useRouter();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [bubbles, setBubbles] = useState<Bubble[]>([]);
  const [appointments, setAppointments] = useState<AppointmentDTO[] | null>(null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [stage, setStage] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [tab, setTab] = useState<"chat" | "appointments">("chat");
  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const stageQueue = useRef<string[]>([]);

  const refreshAppointments = useCallback(async () => {
    const { appointments } = await myAppointments();
    setAppointments(appointments);
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const s = await me();
        if (s.user.role !== "PATIENT") { router.replace("/"); return; }
        setSession(s);
        const [history] = await Promise.all([chatHistory(), refreshAppointments()]);
        if (history.messages.length) {
          setBubbles(history.messages.map((m) => ({
            id: m.id, role: m.role, content: m.content, card: m.card,
            alternatives: m.alternatives, mode: m.mode, appointmentId: m.appointmentId,
          })));
        } else {
          setBubbles([{
            id: localId(), role: "assistant",
            content: `Assalam-o-Alaikum, ${s.user.name.split(" ")[0]}. I can book, reschedule or cancel your appointment. Try: “Book me with the dentist on Wednesday at 4”.`,
          }]);
        }
      } catch { router.replace("/login"); }
    })();
  }, [router, refreshAppointments]);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight, behavior: "smooth" });
  }, [bubbles, stage]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const latestPendingId = [...bubbles].reverse().find((b) => b.card?.state === "pending")?.card?.pendingId;

  function appendResult(result: ChatResult) {
    setBubbles((prev) => [...prev, {
      id: localId(), role: "assistant", content: result.reply, card: result.card ?? undefined,
      alternatives: result.alternatives, mode: result.mode, appointmentId: result.appointmentId,
    }]);
  }

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || sending) return;
    setInput(""); setFailedMessage(null);
    setBubbles((prev) => [...prev, { id: localId(), role: "user", content: message }]);
    setSending(true);
    stageQueue.current = [];
    setStage("Understanding your request…");
    const started = Date.now();
    const stillWorking = setTimeout(() => setStage((s) => s ? `${s.replace(/ Still working…$/, "")} Still working…` : s), 6000);
    try {
      const result = await streamChat(message, (text) => {
        stageQueue.current.push(text);
        setStage(text);
      });
      const wait = Math.max(0, 500 - (Date.now() - started));
      if (wait) await new Promise((r) => setTimeout(r, Math.min(wait, 1200)));
      appendResult(result);
      if (result.appointmentsChanged) await refreshAppointments();
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { router.replace("/login"); return; }
      setFailedMessage(message);
      setBubbles((prev) => [...prev, {
        id: localId(), role: "assistant",
        content: err instanceof ApiError ? err.message : "Connection problem. Please retry.",
      }]);
    } finally {
      clearTimeout(stillWorking);
      setSending(false); setStage(null);
    }
  }

  async function actOnCard(card: CardDTO, action: "confirm" | "decline") {
    if (cardBusy) return;
    setCardBusy(card.pendingId);
    try {
      const result = action === "confirm" ? await confirmPending(card.pendingId) : await declinePending(card.pendingId);
      setBubbles((prev) => prev.map((b) =>
        b.card?.pendingId === card.pendingId
          ? { ...b, card: { ...b.card, state: result.outcome === "expired" ? "expired" : action === "confirm" && result.appointmentsChanged ? "confirmed" : action === "decline" ? "declined" : "failed" } }
          : b));
      if (result.appointmentsChanged) await refreshAppointments();
      appendResult(result);
      if (action === "confirm" && result.appointmentsChanged) setToast("Appointment updated.");
    } catch (err) {
      if (err instanceof ApiError && err.code === "PENDING_NOT_FOUND") {
        setToast("That request is no longer available.");
        const history = await chatHistory().catch(() => null);
        if (history) setBubbles(history.messages.map((m) => ({
          id: m.id, role: m.role, content: m.content, card: m.card,
          alternatives: m.alternatives, mode: m.mode, appointmentId: m.appointmentId,
        })));
        await refreshAppointments().catch(() => {});
      } else {
        setToast(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
      }
    } finally { setCardBusy(null); }
  }

  async function chooseAlternative(bubble: Bubble, alt: AlternativeDTO) {
    if (cardBusy) return;
    setCardBusy(bubble.id);
    try {
      const result = await pickAlternative(alt, bubble.mode ?? "book", bubble.appointmentId);
      appendResult(result);
    } catch (err) {
      setToast(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
    } finally { setCardBusy(null); }
  }

  if (!session) {
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-700" /></main>;
  }

  const appointmentsPanel = (
    <section aria-label="My appointments" className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">My appointments</h2>
        <button type="button" aria-label="Refresh appointments" onClick={() => refreshAppointments().catch(() => setToast("Connection problem. Please retry."))}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-gray-500 hover:bg-gray-100">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>
      {appointments === null ? (
        <div className="mt-4 space-y-3" aria-label="Loading appointments">
          {[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-lg bg-gray-100" />)}
        </div>
      ) : appointments.length === 0 ? (
        <div className="mt-4 rounded-lg bg-gray-50 px-4 py-6 text-center text-sm text-gray-600">
          <CalendarClock className="mx-auto mb-2 h-6 w-6 text-gray-400" />
          No upcoming appointments. Ask the assistant to book one.
        </div>
      ) : (
        <ul className="mt-3 space-y-3">
          {appointments.map((a) => (
            <li key={a.id} className="rounded-lg border border-gray-200 p-3">
              <div className="flex items-start gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0d9488" }}>{initials(a.doctorName)}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold">{a.doctorName}</p>
                  <p className="text-xs text-gray-500">{a.speciality}{a.forChild ? " · for child" : ""}</p>
                  <p className="mt-1 text-sm">{a.dateLabel}</p>
                  <p className="text-lg font-semibold tabular-nums">{a.timeLabel}</p>
                </div>
                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 ring-1 ring-emerald-200">{a.status}</span>
              </div>
              {a.lastChange && (
                <span className="mt-2 inline-block rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
                  {a.lastChange.label}
                </span>
              )}
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={sending}
                  onClick={() => { setTab("chat"); send(`I want to reschedule my appointment with ${a.doctorName} on ${a.dateLabel}`); }}
                  className="min-h-11 flex-1 rounded-lg border border-gray-300 text-sm font-medium hover:border-teal-600 hover:text-teal-700 disabled:opacity-50">
                  Reschedule
                </button>
                <button type="button" disabled={sending}
                  onClick={() => { setTab("chat"); send(`Cancel my appointment with ${a.doctorName} on ${a.dateLabel}`); }}
                  className="min-h-11 flex-1 rounded-lg border border-gray-300 text-sm font-medium hover:border-red-400 hover:text-red-700 disabled:opacity-50">
                  Cancel
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  const chatPanel = (
    <section aria-label="Assistant" className="flex min-h-0 flex-1 flex-col rounded-xl border border-gray-200 bg-white shadow-sm">
      <div ref={logRef} aria-live="polite" className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {bubbles.map((b) => (
          <div key={b.id} className={`bubble-in flex ${b.role === "user" ? "justify-end" : "justify-start"}`}>
            {b.role === "assistant" && (
              <span className="mr-2 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-600 text-white">
                <Bot className="h-4 w-4" />
              </span>
            )}
            <div className={`max-w-[80%] ${b.role === "user" ? "text-right" : ""}`}>
              <div className={`whitespace-pre-wrap rounded-xl px-3.5 py-2.5 text-left text-sm leading-relaxed ${
                b.role === "user" ? "bg-teal-50 text-teal-950 ring-1 ring-teal-200" : "bg-gray-50 ring-1 ring-gray-200"}`}>
                {b.content}
              </div>
              {b.card && (
                <div className="mt-2 rounded-xl border-2 border-teal-600 bg-white p-4 text-left shadow-sm">
                  <p className="text-sm font-semibold">{b.card.title}</p>
                  <dl className="mt-2 space-y-1.5">
                    {b.card.lines.map((line) => (
                      <div key={line.label} className="flex justify-between gap-4 text-sm">
                        <dt className="text-gray-500">{line.label}</dt>
                        <dd className="text-right font-medium">{line.value}</dd>
                      </div>
                    ))}
                  </dl>
                  {b.card.note && <p className="mt-2 text-xs text-gray-500">{b.card.note}</p>}
                  {b.card.state === "pending" && b.card.pendingId === latestPendingId ? (
                    <>
                      <div className="mt-3 flex gap-2">
                        <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "confirm")}
                          className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-teal-600 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
                          {cardBusy === b.card.pendingId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                          {b.card.confirmLabel}
                        </button>
                        <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "decline")}
                          className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg border border-gray-300 text-sm font-medium hover:bg-gray-50 disabled:opacity-60">
                          <X className="h-4 w-4" /> {b.card.cancelLabel}
                        </button>
                      </div>
                      <p className="mt-2 text-xs text-gray-500">Valid for 10 minutes. Nothing changes until you confirm.</p>
                    </>
                  ) : (
                    <span className={`mt-3 inline-block rounded-full px-2.5 py-1 text-xs font-medium ring-1 ${
                      b.card.state === "confirmed" ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                      : b.card.state === "declined" ? "bg-gray-100 text-gray-600 ring-gray-300"
                      : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
                      {b.card.state === "confirmed" ? "Confirmed"
                        : b.card.state === "declined" ? "Nothing was changed"
                        : b.card.state === "expired" ? "Expired" : "No longer active"}
                    </span>
                  )}
                </div>
              )}
              {!!b.alternatives?.length && (
                <div className="mt-2 text-left">
                  <p className="text-xs font-medium text-gray-500">Nearest free slots:</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {b.alternatives.map((alt) => (
                      <button key={alt.startAtIso + alt.doctorSlug} type="button" disabled={!!cardBusy}
                        onClick={() => chooseAlternative(b, alt)}
                        className="min-h-11 rounded-full border border-teal-600 px-3.5 text-sm font-medium text-teal-800 hover:bg-teal-50 disabled:opacity-60">
                        {cardBusy === b.id && <Loader2 className="mr-1 inline h-3.5 w-3.5 animate-spin" />}
                        {alt.dateShort} {alt.timeLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {sending && stage && (
          <div className="bubble-in flex items-center gap-2 text-sm text-gray-600" role="status">
            <span className="flex h-8 w-8 items-center justify-center rounded-full bg-teal-600 text-white"><Bot className="h-4 w-4" /></span>
            <span className="inline-flex items-center gap-2 rounded-xl bg-gray-50 px-3.5 py-2.5 ring-1 ring-gray-200">
              <Loader2 className="h-4 w-4 animate-spin text-teal-700" /> {stage}
            </span>
          </div>
        )}
        {failedMessage && !sending && (
          <button type="button" onClick={() => send(failedMessage)}
            className="min-h-11 rounded-lg border border-gray-300 px-4 text-sm font-medium hover:bg-gray-50">
            Retry
          </button>
        )}
      </div>

      <div className="border-t border-gray-200 p-3">
        <div className="mb-2 flex flex-wrap gap-2">
          {QUICK.map((q) => (
            <button key={q} type="button" disabled={sending} onClick={() => send(q)}
              className="min-h-11 rounded-full bg-gray-100 px-3.5 text-sm font-medium hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50">
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }} className="flex items-end gap-2">
          <label htmlFor="chat-input" className="sr-only">Message the assistant</label>
          <textarea id="chat-input" rows={2} maxLength={1000} value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            placeholder="e.g. Move my appointment to Friday, same time"
            className="min-h-11 flex-1 resize-none rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
          <button type="submit" disabled={sending || !input.trim()} aria-label="Send message"
            className="flex min-h-11 items-center gap-1.5 rounded-lg bg-teal-600 px-4 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Send
          </button>
        </form>
      </div>
    </section>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader session={session} />
      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm text-white shadow-lg">
          {toast}
        </div>
      )}
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-4 lg:flex-row">
        <div className="flex gap-2 lg:hidden" role="tablist" aria-label="Patient views">
          {(["chat", "appointments"] as const).map((name) => (
            <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}
              className={`min-h-11 flex-1 rounded-lg text-sm font-medium ring-1 ${
                tab === name ? "bg-teal-600 text-white ring-teal-600" : "bg-white ring-gray-300"}`}>
              {name === "chat" ? "Assistant" : "My appointments"}
            </button>
          ))}
        </div>
        <div className={`min-h-0 flex-1 flex-col ${tab === "chat" ? "flex" : "hidden"} lg:flex`}>{chatPanel}</div>
        <div className={`w-full shrink-0 lg:w-[360px] ${tab === "appointments" ? "block" : "hidden"} lg:block`}>
          {appointmentsPanel}
        </div>
      </main>
    </div>
  );
}
