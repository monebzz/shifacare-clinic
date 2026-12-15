"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, CalendarCheck2, CalendarClock, Check, Loader2, RefreshCw, Send, Sparkles, X } from "lucide-react";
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
    <section aria-label="My appointments" className="rounded-3xl border border-hairline bg-card p-5 shadow-card">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight">My appointments</h2>
          <p className="mt-0.5 text-xs text-muted">
            {appointments === null ? "Loading…" : appointments.length === 0 ? "Nothing booked yet" : `${appointments.length} upcoming`}
          </p>
        </div>
        <button type="button" aria-label="Refresh appointments" onClick={() => refreshAppointments().catch(() => setToast("Connection problem. Please retry."))}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-clinic-soft hover:text-clinic-dark">
          <RefreshCw className="h-4.5 w-4.5" />
        </button>
      </div>
      {appointments === null ? (
        <div className="mt-5 space-y-3" aria-label="Loading appointments">
          {[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-2xl bg-hairline-soft" />)}
        </div>
      ) : appointments.length === 0 ? (
        <div className="mt-5 rounded-2xl bg-clinic-soft/60 px-5 py-8 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-card text-clinic shadow-card">
            <CalendarClock className="h-6 w-6" />
          </span>
          <p className="mt-3 text-sm font-medium">No upcoming appointments</p>
          <p className="mt-1 text-sm text-muted">Ask the assistant to book one — it takes one message.</p>
        </div>
      ) : (
        <ul className="mt-5 space-y-3.5">
          {appointments.map((a) => (
            <li key={a.id} className="overflow-hidden rounded-2xl border border-hairline bg-card shadow-card">
              <div className="h-1.5" style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0d9488" }} />
              <div className="p-4">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                    style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0d9488" }}>{initials(a.doctorName)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold leading-tight">{a.doctorName}</p>
                    <p className="mt-0.5 text-xs text-muted">{a.speciality}{a.forChild ? " · for child" : ""}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-emerald-700 ring-1 ring-emerald-200">{a.status}</span>
                </div>
                <div className="mt-3.5 flex items-end justify-between gap-3 rounded-xl bg-canvas px-3.5 py-3">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Date</p>
                    <p className="mt-0.5 text-sm font-medium">{a.dateLabel}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Time</p>
                    <p className="mt-0.5 text-xl font-semibold leading-none tabular-nums">{a.timeLabel}</p>
                  </div>
                </div>
                {a.lastChange && (
                  <span className="mt-3 inline-block rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-amber-200">
                    {a.lastChange.label}
                  </span>
                )}
                <div className="mt-3.5 flex gap-2">
                  <button type="button" disabled={sending}
                    onClick={() => { setTab("chat"); send(`I want to reschedule my appointment with ${a.doctorName} on ${a.dateLabel}`); }}
                    className="min-h-11 flex-1 rounded-full border border-hairline text-sm font-medium transition hover:border-clinic hover:bg-clinic-soft/60 hover:text-clinic-dark disabled:opacity-50">
                    Reschedule
                  </button>
                  <button type="button" disabled={sending}
                    onClick={() => { setTab("chat"); send(`Cancel my appointment with ${a.doctorName} on ${a.dateLabel}`); }}
                    className="min-h-11 flex-1 rounded-full border border-hairline text-sm font-medium transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50">
                    Cancel
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 flex items-start gap-2 text-xs leading-relaxed text-muted">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-clinic" />
        Tip: you can also just type “move it to Friday, same time” in the chat.
      </p>
    </section>
  );

  const chatPanel = (
    <section aria-label="Assistant" className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-3xl border border-hairline bg-card shadow-card">
      <div className="flex items-center gap-3 border-b border-hairline-soft px-4 py-3.5 sm:px-5 sm:py-4">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-clinic text-white shadow-card">
          <Bot className="h-5 w-5" />
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-card" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold leading-tight tracking-tight">Clinic assistant</h2>
          <p className="truncate text-xs text-muted">English or Roman Urdu · checks the real schedule</p>
        </div>
        <span className="ml-auto hidden shrink-0 rounded-full bg-clinic-soft px-3 py-1.5 text-xs font-medium text-clinic-dark ring-1 ring-clinic-tint sm:block">
          Confirm before anything changes
        </span>
      </div>

      <div ref={logRef} aria-live="polite" className="nice-scroll min-h-0 flex-1 overflow-y-auto bg-canvas/70 px-4 py-5 sm:px-6">
        {bubbles.map((b, i) => (
          <div key={b.id} className={`bubble-in flex ${b.role === "user" ? "justify-end" : "justify-start"} ${i === 0 ? "" : bubbles[i - 1].role === b.role ? "mt-2" : "mt-5"}`}>
            {b.role === "assistant" && (i === 0 || bubbles[i - 1].role !== "assistant" ? (
              <span className="mr-2.5 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-clinic text-white shadow-card">
                <Bot className="h-4 w-4" />
              </span>
            ) : <span aria-hidden className="mr-2.5 w-8 shrink-0" />)}
            <div className={`min-w-0 max-w-[88%] sm:max-w-[78%] ${b.role === "user" ? "text-right" : ""}`}>
              <div className={`whitespace-pre-wrap px-4 py-3 text-left text-[15px] leading-relaxed ${
                b.role === "user"
                  ? "rounded-3xl rounded-br-lg bg-clinic text-white shadow-card"
                  : "rounded-3xl rounded-bl-lg bg-card text-body ring-1 ring-hairline shadow-card"}`}>
                {b.content}
              </div>
              {b.card && (
                <div className={`mt-3 overflow-hidden rounded-3xl bg-card text-left shadow-lift ring-1 ${
                  b.card.state === "confirmed" ? "ring-emerald-300"
                  : b.card.state === "declined" ? "opacity-80 ring-hairline"
                  : b.card.state === "pending" ? "ring-clinic/30" : "ring-amber-300"}`}>
                  <div className={`h-1.5 ${
                    b.card.state === "confirmed" ? "bg-emerald-500"
                    : b.card.state === "declined" ? "bg-hairline"
                    : b.card.state === "pending" ? "bg-clinic" : "bg-amber-400"}`} />
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-clinic-soft text-clinic-dark">
                        <CalendarCheck2 className="h-4.5 w-4.5" />
                      </span>
                      <p className="min-w-0 flex-1 text-[15px] font-semibold tracking-tight">{b.card.title}</p>
                      {b.card.state !== "pending" && (
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ${
                          b.card.state === "confirmed" ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                          : b.card.state === "declined" ? "bg-hairline-soft text-muted ring-hairline"
                          : "bg-amber-50 text-amber-800 ring-amber-200"}`}>
                          {b.card.state === "confirmed" ? "Confirmed"
                            : b.card.state === "declined" ? "Nothing changed"
                            : b.card.state === "expired" ? "Expired" : "No longer active"}
                        </span>
                      )}
                    </div>
                    <dl className="mt-4 divide-y divide-hairline-soft rounded-2xl bg-canvas px-4">
                      {b.card.lines.map((line) => (
                        <div key={line.label} className="flex flex-col gap-0.5 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:py-2.5">
                          <dt className="shrink-0 text-xs font-semibold uppercase tracking-[0.1em] text-muted sm:text-sm sm:font-normal sm:normal-case sm:tracking-normal">{line.label}</dt>
                          <dd className="text-[15px] font-semibold leading-snug tabular-nums sm:text-right sm:text-sm">{line.value}</dd>
                        </div>
                      ))}
                    </dl>
                    {b.card.note && <p className="mt-3 text-xs leading-relaxed text-muted">{b.card.note}</p>}
                    {b.card.state === "pending" && b.card.pendingId === latestPendingId && (
                      <>
                        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
                          <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "confirm")}
                            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-clinic px-5 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark active:scale-[0.98] disabled:opacity-60">
                            {cardBusy === b.card.pendingId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            {b.card.confirmLabel}
                          </button>
                          <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "decline")}
                            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full border border-hairline px-5 text-sm font-medium transition hover:bg-canvas disabled:opacity-60">
                            <X className="h-4 w-4" /> {b.card.cancelLabel}
                          </button>
                        </div>
                        <p className="mt-3 text-center text-xs text-muted">Valid for 10 minutes. Nothing changes until you confirm.</p>
                      </>
                    )}
                  </div>
                </div>
              )}
              {!!b.alternatives?.length && (
                <div className="mt-3 text-left">
                  <p className="text-xs font-semibold uppercase tracking-[0.12em] text-muted">Nearest free slots</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {b.alternatives.map((alt) => (
                      <button key={alt.startAtIso + alt.doctorSlug} type="button" disabled={!!cardBusy}
                        onClick={() => chooseAlternative(b, alt)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-clinic/60 bg-card px-4 text-sm font-medium tabular-nums text-clinic-dark shadow-card transition hover:bg-clinic hover:text-white active:scale-[0.97] disabled:opacity-60">
                        {cardBusy === b.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[alt.doctorSlug] ?? "#0d9488" }} />
                        {alt.dateShort} · {alt.timeLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        ))}
        {sending && stage && (
          <div className="bubble-in mt-5 flex items-start" role="status">
            <span className="mr-2.5 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-clinic text-white shadow-card"><Bot className="h-4 w-4" /></span>
            <span className="inline-flex max-w-[88%] items-center gap-2.5 rounded-3xl rounded-bl-lg bg-card px-4 py-3 text-sm text-body ring-1 ring-hairline shadow-card">
              <span aria-hidden className="flex shrink-0 items-center gap-1">
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-clinic" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-clinic" />
                <span className="typing-dot h-1.5 w-1.5 rounded-full bg-clinic" />
              </span>
              {stage}
            </span>
          </div>
        )}
        {failedMessage && !sending && (
          <button type="button" onClick={() => send(failedMessage)}
            className="min-h-11 rounded-full border border-hairline bg-card px-5 text-sm font-medium shadow-card transition hover:bg-clinic-soft/60">
            Retry
          </button>
        )}
      </div>

      <div className="border-t border-hairline-soft bg-card px-4 pb-4 pt-3 sm:px-5">
        <div className="nice-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-2.5">
          {QUICK.map((q) => (
            <button key={q} type="button" disabled={sending} onClick={() => send(q)}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-clinic-soft/70 px-4 text-sm font-medium text-clinic-dark ring-1 ring-clinic-tint/70 transition hover:bg-clinic-soft disabled:opacity-50">
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }}
          className="flex items-end gap-2 rounded-3xl border border-hairline bg-canvas/60 p-2 transition focus-within:border-clinic focus-within:bg-card focus-within:ring-4 focus-within:ring-clinic-soft">
          <label htmlFor="chat-input" className="sr-only">Message the assistant</label>
          <textarea id="chat-input" rows={1} maxLength={1000} value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            placeholder="e.g. Move my appointment to Friday, same time"
            className="max-h-28 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] leading-relaxed outline-none placeholder:text-muted/80" />
          <button type="submit" disabled={sending || !input.trim()} aria-label="Send message"
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-full bg-clinic px-0 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 sm:px-5">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </section>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader session={session} />
      {toast && (
        <div role="status" className="bubble-in fixed bottom-5 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-clinic-deep px-5 py-3 text-sm font-medium text-white shadow-lift">
          <Check className="h-4 w-4 shrink-0 text-brand-green-soft" /> {toast}
        </div>
      )}
      <main className="mx-auto flex w-full max-w-[1200px] flex-1 flex-col gap-4 px-4 py-4 sm:px-6 sm:py-6 lg:h-[calc(100dvh-69px)] lg:flex-none lg:flex-row lg:gap-5">
        <div className="flex rounded-full bg-hairline-soft p-1 lg:hidden" role="tablist" aria-label="Patient views">
          {(["chat", "appointments"] as const).map((name) => (
            <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)}
              className={`min-h-11 flex-1 rounded-full text-sm font-medium transition ${
                tab === name ? "bg-card font-semibold shadow-card" : "text-muted"}`}>
              {name === "chat" ? "Assistant" : "My appointments"}
            </button>
          ))}
        </div>
        <div className={`min-h-0 min-w-0 flex-1 flex-col ${tab === "chat" ? "flex h-[calc(100dvh-168px)] lg:h-auto" : "hidden"} lg:flex`}>{chatPanel}</div>
        <div className={`nice-scroll w-full min-w-0 shrink-0 lg:w-[372px] lg:overflow-y-auto ${tab === "appointments" ? "block" : "hidden"} lg:block`}>
          {appointmentsPanel}
        </div>
      </main>
    </div>
  );
}
