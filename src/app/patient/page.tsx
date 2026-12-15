"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bot, CalendarCheck2, CalendarClock, CalendarPlus, Check, ChevronDown, ChevronUp, Loader2, MousePointerClick, Phone, RefreshCw, Send, Sparkles, Ticket, X } from "lucide-react";
import AppHeader, { DOCTOR_COLORS, initials } from "@/components/AppHeader";
import VoicePanel from "@/components/VoicePanel";
import {
  ApiError, availabilityDays, availabilitySlots, chatHistory, confirmPending, declinePending,
  me, myAppointments, pickAlternative, proposeBooking, proposeCancelManual,
  proposeRescheduleManual, streamChat, type SessionInfo,
} from "@/lib/api";
import { buildIcs } from "@/lib/ics";
import type { AlternativeDTO, AppointmentDTO, CardDTO, ChatResult, PassDTO } from "@/lib/types";

interface Bubble {
  id: string; role: "user" | "assistant"; content: string;
  card?: CardDTO; alternatives?: AlternativeDTO[]; mode?: "book" | "reschedule"; appointmentId?: string;
  kind?: "emergency"; trace?: string[]; pass?: PassDTO;
}
const WIZARD_DOCTORS = [
  { slug: "nadia", name: "Dr. Nadia Rehman", speciality: "General Physician", hours: "Mon–Fri · 10:00–13:00" },
  { slug: "kashif", name: "Dr. Kashif Mir", speciality: "Dentist", hours: "Mon, Wed, Fri · 15:00–18:00" },
  { slug: "amna", name: "Dr. Amna Farooq", speciality: "Paediatrician", hours: "Tue, Thu · 11:00–14:00" },
];
type WizardDays = Awaited<ReturnType<typeof availabilityDays>>["days"];
type WizardSlots = Awaited<ReturnType<typeof availabilitySlots>>["slots"];
const QUICK = ["My appointments", "Book an appointment", "Reschedule my appointment", "Cancel my appointment"];
const URDU_SCRIPT = /[\u0600-\u06FF]/;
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
  const [chatOpen, setChatOpen] = useState(false);
  const [failedMessage, setFailedMessage] = useState<string | null>(null);
  const [liveTrace, setLiveTrace] = useState<string[]>([]);
  const [wizardOpen, setWizardOpen] = useState(false);
  const [wizardDoctor, setWizardDoctor] = useState<string | null>(null);
  const [wizardDays, setWizardDays] = useState<WizardDays | null>(null);
  const [wizardDate, setWizardDate] = useState<string | null>(null);
  const [wizardSlots, setWizardSlots] = useState<WizardSlots | null>(null);
  const [wizardBusy, setWizardBusy] = useState(false);
  const [wizardError, setWizardError] = useState<string | null>(null);
  const [manual, setManual] = useState<{ type: "cancel" | "reschedule"; appt: AppointmentDTO } | null>(null);
  const [manualDays, setManualDays] = useState<WizardDays | null>(null);
  const [manualDate, setManualDate] = useState<string | null>(null);
  const [manualSlots, setManualSlots] = useState<WizardSlots | null>(null);
  const [manualSlot, setManualSlot] = useState<string | null>(null);
  const [manualBusy, setManualBusy] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const logRef = useRef<HTMLDivElement>(null);
  const sendingRef = useRef(false);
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
            kind: m.kind, trace: m.trace, pass: m.pass,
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
    if (!chatOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setChatOpen(false); };
    window.addEventListener("keydown", onKey);
    document.getElementById("chat-input")?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [chatOpen]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  const latestPendingId = [...bubbles].reverse().find((b) => b.card?.state === "pending")?.card?.pendingId;

  function appendResult(result: ChatResult) {
    setBubbles((prev) => [...prev, {
      id: localId(), role: "assistant", content: result.reply, card: result.card ?? undefined,
      alternatives: result.alternatives, mode: result.mode, appointmentId: result.appointmentId,
      kind: result.kind, trace: result.trace, pass: result.pass ?? undefined,
    }]);
  }

  async function send(raw: string): Promise<ChatResult | null> {
    const message = raw.trim();
    if (!message || sendingRef.current) return null;
    sendingRef.current = true;
    setInput(""); setFailedMessage(null);
    setBubbles((prev) => [...prev, { id: localId(), role: "user", content: message }]);
    setSending(true);
    stageQueue.current = [];
    setLiveTrace([]);
    setStage("Understanding your request…");
    const started = Date.now();
    const stillWorking = setTimeout(() => setStage((s) => s ? `${s.replace(/ Still working…$/, "")} Still working…` : s), 6000);
    try {
      const result = await streamChat(message, (text) => {
        stageQueue.current.push(text);
        setStage(text);
        const clean = text.replace(/…$/, "");
        setLiveTrace((prev) => (prev[prev.length - 1] === clean ? prev : [...prev, clean]));
      });
      const wait = Math.max(0, 500 - (Date.now() - started));
      if (wait) await new Promise((r) => setTimeout(r, Math.min(wait, 1200)));
      appendResult(result);
      if (result.appointmentsChanged) await refreshAppointments();
      return result;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { router.replace("/login"); return null; }
      setFailedMessage(message);
      setBubbles((prev) => [...prev, {
        id: localId(), role: "assistant",
        content: err instanceof ApiError ? err.message : "Connection problem. Please retry.",
      }]);
    } finally {
      clearTimeout(stillWorking);
      sendingRef.current = false;
      setSending(false); setStage(null); setLiveTrace([]);
    }
    return null;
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
          kind: m.kind, trace: m.trace, pass: m.pass,
        })));
        await refreshAppointments().catch(() => {});
      } else {
        setToast(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
      }
    } finally { setCardBusy(null); }
  }

  const syncFromServer = useCallback(async () => {
    const [history] = await Promise.all([chatHistory(), refreshAppointments()]);
    if (history.messages.length) {
      setBubbles(history.messages.map((m) => ({
        id: m.id, role: m.role, content: m.content, card: m.card,
        alternatives: m.alternatives, mode: m.mode, appointmentId: m.appointmentId,
        kind: m.kind, trace: m.trace, pass: m.pass,
      })));
    }
  }, [refreshAppointments]);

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

  async function openWizard() {
    setWizardOpen(true); setWizardError(null);
    setWizardDoctor(null); setWizardDays(null); setWizardDate(null); setWizardSlots(null);
  }
  async function wizardPickDoctor(slug: string) {
    setWizardDoctor(slug); setWizardDate(null); setWizardSlots(null); setWizardDays(null);
    setWizardBusy(true); setWizardError(null);
    try { setWizardDays((await availabilityDays(slug)).days); }
    catch (err) { setWizardError(err instanceof ApiError ? err.message : "Connection problem. Please retry."); }
    finally { setWizardBusy(false); }
  }
  async function wizardPickDay(dateStr: string) {
    if (!wizardDoctor) return;
    setWizardDate(dateStr); setWizardSlots(null);
    setWizardBusy(true); setWizardError(null);
    try { setWizardSlots((await availabilitySlots(wizardDoctor, dateStr)).slots); }
    catch (err) { setWizardError(err instanceof ApiError ? err.message : "Connection problem. Please retry."); }
    finally { setWizardBusy(false); }
  }
  async function wizardPickSlot(timeLabel: string) {
    if (!wizardDoctor || !wizardDate || wizardBusy) return;
    setWizardBusy(true); setWizardError(null);
    try {
      const result = await proposeBooking(wizardDoctor, wizardDate, timeLabel);
      setWizardOpen(false); setChatOpen(true);
      appendResult(result);
    } catch (err) {
      setWizardError(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
    } finally { setWizardBusy(false); }
  }
  async function openManual(type: "cancel" | "reschedule", appt: AppointmentDTO) {
    setManual({ type, appt }); setManualError(null);
    setManualDays(null); setManualDate(null); setManualSlots(null); setManualSlot(null);
    if (type === "reschedule") {
      setManualBusy(true);
      try { setManualDays((await availabilityDays(appt.doctorSlug)).days); }
      catch (err) { setManualError(err instanceof ApiError ? err.message : "Connection problem. Please retry."); }
      finally { setManualBusy(false); }
    }
  }
  async function manualPickDay(dateStr: string) {
    if (!manual) return;
    setManualDate(dateStr); setManualSlots(null); setManualSlot(null);
    setManualBusy(true); setManualError(null);
    try { setManualSlots((await availabilitySlots(manual.appt.doctorSlug, dateStr)).slots); }
    catch (err) { setManualError(err instanceof ApiError ? err.message : "Connection problem. Please retry."); }
    finally { setManualBusy(false); }
  }
  async function manualConfirm() {
    if (!manual || manualBusy) return;
    setManualBusy(true); setManualError(null);
    try {
      const proposal = manual.type === "cancel"
        ? await proposeCancelManual(manual.appt.id)
        : await proposeRescheduleManual(manual.appt.id, manualDate!, manualSlot!);
      if (!proposal.card) {
        setManualError(proposal.reply);
        if (proposal.alternatives.length) { appendResult(proposal); setManual(null); setChatOpen(true); }
        return;
      }
      const result = await confirmPending(proposal.card.pendingId);
      appendResult(result);
      await refreshAppointments();
      setManual(null); setChatOpen(true);
      setToast(manual.type === "cancel" ? "Appointment cancelled. Slot freed." : "Appointment rescheduled.");
    } catch (err) {
      setManualError(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
    } finally { setManualBusy(false); }
  }
  function downloadIcs(pass: PassDTO) {
    const blob = new Blob([buildIcs(pass)], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "shifacare-appointment.ics"; a.click();
    URL.revokeObjectURL(url);
  }

  if (!session) {
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-ink" /></main>;
  }

  const appointmentsPanel = (
    <section aria-label="My appointments" className="fade-up rounded-lg border border-hairline bg-surface p-6 sm:p-8" style={{ animationDelay: "120ms" }}>
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">My appointments</h2>
          <p className="mt-1 text-[13px] text-muted">
            {appointments === null ? "Loading…" : appointments.length === 0 ? "Nothing booked yet" : `${appointments.length} upcoming`}
          </p>
        </div>
        <button type="button" aria-label="Refresh appointments" onClick={() => refreshAppointments().catch(() => setToast("Connection problem. Please retry."))}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-ink">
          <RefreshCw className="h-4.5 w-4.5" />
        </button>
      </div>
      {appointments === null ? (
        <div className="mt-5 space-y-3" aria-label="Loading appointments">
          {[0, 1].map((i) => <div key={i} className="h-28 animate-pulse rounded-lg bg-surface-muted" />)}
        </div>
      ) : appointments.length === 0 ? (
        <div className="mt-6 rounded-lg bg-surface-muted px-5 py-10 text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-surface text-ink">
            <CalendarClock className="h-6 w-6" />
          </span>
          <p className="mt-3 text-sm font-medium">No upcoming appointments</p>
          <p className="mt-2 text-[15px] text-body">Ask the assistant to book one — it takes one message.</p>
          <button type="button" onClick={openWizard}
            className="mt-5 inline-flex min-h-11 items-center rounded-md border border-hairline-strong px-5 text-sm font-medium text-ink transition duration-140 hover:bg-surface active:scale-[0.98]">
            Book an appointment
          </button>
        </div>
      ) : (
        <ul className="mt-5 space-y-3.5">
          {appointments.map((a) => (
            <li key={a.id} className="overflow-hidden rounded-lg border border-hairline bg-surface transition duration-140 hover:-translate-y-0.5 hover:shadow-raised">
              <div className="h-[3px]" style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0F9D8A" }} />
              <div className="p-5">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold"
                    style={{ background: `${DOCTOR_COLORS[a.doctorSlug] ?? "#0F9D8A"}1F`, color: DOCTOR_COLORS[a.doctorSlug] ?? "#0F9D8A" }}>{initials(a.doctorName)}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[15px] font-semibold leading-tight tracking-[-0.01em] sm:text-[17px]">{a.doctorName}</p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">{a.speciality}
                      {a.forChild && <span className="rounded-full bg-surface-muted px-2 py-0.5 text-[11px] font-medium text-body">for child</span>}</p>
                  </div>
                  <span className="shrink-0 rounded-full bg-success-bg px-2.5 py-1 text-[12px] font-medium uppercase tracking-[0.04em] text-success">{a.status}</span>
                </div>
                <div className="mt-4 flex items-end justify-between gap-3 rounded-md bg-surface-muted px-4 py-3.5">
                  <div>
                    <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Date</p>
                    <p className="mt-0.5 text-sm font-medium">{a.dateLabel}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Time</p>
                    <p className="mt-1 text-2xl font-semibold leading-none tabular-nums tracking-[-0.02em]">{a.timeLabel}</p>
                  </div>
                </div>
                {a.lastChange && (
                  <span className="mt-3 inline-block rounded-full bg-warning-bg px-2.5 py-1 text-[13px] font-medium text-warning">
                    {a.lastChange.label}
                  </span>
                )}
                <div className="mt-3.5 flex gap-2">
                  <button type="button" disabled={sending}
                    onClick={() => openManual("reschedule", a)}
                    className="min-h-11 flex-1 rounded-md border border-hairline-strong text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98] disabled:opacity-50">
                    Reschedule
                  </button>
                  <button type="button" disabled={sending}
                    onClick={() => openManual("cancel", a)}
                    className="min-h-11 flex-1 rounded-md border border-danger/30 text-sm font-medium text-danger transition duration-140 hover:bg-danger-bg active:scale-[0.98] disabled:opacity-50">
                    Cancel
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-6 flex items-start gap-2 text-[13px] leading-relaxed text-muted">
        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted" />
        Tip: you can also just type “move it to Friday, same time” in the chat.
      </p>
    </section>
  );

  const chatPanel = (
    <section aria-label="Assistant" className="flex h-full min-h-0 flex-col overflow-hidden bg-surface">
      <div className="flex items-center gap-3 border-b border-hairline px-5 py-4">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ink text-white">
          <Bot className="h-5 w-5" />
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-success ring-2 ring-surface" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[17px] font-semibold leading-tight tracking-[-0.01em]">Clinic assistant</h2>
          <p className="truncate text-[13px] text-muted">English or Roman Urdu · checks the real schedule</p>
          <span className="mt-1.5 inline-block rounded-full bg-surface-muted px-2.5 py-1 text-[12px] font-medium text-body">
            Confirm before anything changes
          </span>
        </div>
        <button type="button" aria-expanded={true} aria-label="Collapse clinic assistant chat"
          onClick={() => setChatOpen(false)}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-ink">
          <ChevronDown className="h-5 w-5" />
        </button>
      </div>

      <div ref={logRef} role="log" aria-live="polite" className="nice-scroll min-h-0 flex-1 overflow-y-auto bg-canvas px-4 py-5 sm:px-5">
        {bubbles.map((b, i) => (
          <div key={b.id} className={`bubble-in flex ${b.role === "user" ? "justify-end" : "justify-start"} ${i === 0 ? "" : bubbles[i - 1].role === b.role ? "mt-2" : "mt-5"}`}>
            {b.role === "assistant" && (i === 0 || bubbles[i - 1].role !== "assistant" ? (
              <span className="mr-2.5 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-white">
                <Bot className="h-4 w-4" />
              </span>
            ) : <span aria-hidden className="mr-2.5 w-8 shrink-0" />)}
            <div className={`min-w-0 max-w-[85%] ${b.role === "user" ? "text-right" : ""}`}>
              <div dir={URDU_SCRIPT.test(b.content) ? "auto" : undefined}
                className={`whitespace-pre-wrap px-4 py-3 text-left text-[15px] leading-[1.6] ${URDU_SCRIPT.test(b.content) ? "font-urdu " : ""}${
                b.role === "user"
                  ? "rounded-[18px] rounded-br-[6px] bg-ink text-white"
                  : "rounded-[18px] rounded-bl-[6px] bg-surface-muted text-ink"}`}>
                {b.content}
              </div>
              {b.role === "assistant" && !!b.trace?.length && (
                <ol aria-label="What the assistant did" className="mt-2 space-y-1 text-left">
                  {b.trace.map((step, ti) => (
                    <li key={ti} className="flex items-center gap-1.5 text-xs text-muted">
                      <Check className="h-3.5 w-3.5 shrink-0 text-success" /> {step}
                    </li>
                  ))}
                </ol>
              )}
              {b.kind === "emergency" && (
                <div className="mt-3 rounded-lg border border-danger bg-danger-bg p-5 text-left">
                  <p className="text-[15px] font-semibold text-danger">This could be an emergency. Do not wait for an appointment.</p>
                  <a href="tel:1122"
                    className="mt-4 flex min-h-12 items-center justify-center gap-2 rounded-md bg-danger px-5 text-base font-semibold text-white transition duration-140 hover:bg-danger-hover active:scale-[0.98]">
                    <Phone className="h-5 w-5" /> Call 1122 now
                  </a>
                  <p className="mt-3 text-[13px] leading-relaxed text-danger">
                    Or go to the nearest hospital emergency department straight away. Nothing has been booked.
                  </p>
                </div>
              )}
              {b.pass && (
                <div className="mt-3 overflow-hidden rounded-lg border border-hairline bg-surface text-left">
                  <div className="h-[3px]" style={{ background: DOCTOR_COLORS[b.pass.doctorSlug] ?? "#0E0E0E" }} />
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink">
                        <Ticket className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold tracking-tight">Appointment pass</p>
                        <p className="text-xs text-muted">ShifaCare Family Clinic, Islamabad</p>
                      </div>
                      <span className="ml-auto shrink-0 rounded-full bg-success-bg px-2.5 py-1 text-[12px] font-medium uppercase tracking-[0.04em] text-success">BOOKED</span>
                    </div>
                    <dl className="mt-4 divide-y divide-hairline rounded-md bg-surface-muted px-4">
                      {[
                        ["Patient", b.pass.patientName + (b.pass.forChild ? " (for child)" : "")],
                        ["Doctor", `${b.pass.doctorName} (${b.pass.speciality})`],
                        ["Date", b.pass.dateLabel],
                        ["Time", b.pass.timeLabel],
                      ].map(([label, value]) => (
                        <div key={label} className="flex flex-col gap-0.5 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:py-2.5">
                          <dt className="shrink-0 text-xs font-semibold uppercase tracking-[0.1em] text-muted sm:text-sm sm:font-normal sm:normal-case sm:tracking-normal">{label}</dt>
                          <dd className="text-[15px] font-semibold leading-snug tabular-nums sm:text-right sm:text-sm">{value}</dd>
                        </div>
                      ))}
                    </dl>
                    <button type="button" onClick={() => downloadIcs(b.pass!)}
                      className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-md border border-hairline-strong px-5 text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98]">
                      <CalendarPlus className="h-4.5 w-4.5" /> Add to calendar (.ics)
                    </button>
                  </div>
                </div>
              )}
              {b.card && (
                <div className={`bubble-in mt-3 overflow-hidden rounded-lg border bg-surface text-left shadow-raised ${
                  b.card.state === "confirmed" ? "border-success/40"
                  : b.card.state === "declined" ? "border-hairline opacity-80"
                  : b.card.state === "pending" ? "border-hairline-strong" : "border-warning/40"}`}>
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-surface-muted text-ink">
                        <CalendarCheck2 className="h-4.5 w-4.5" />
                      </span>
                      <p className="min-w-0 flex-1 text-[17px] font-semibold tracking-[-0.01em]">{b.card.title}</p>
                      {b.card.state !== "pending" && (
                        <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-medium ${
                          b.card.state === "confirmed" ? "bg-success-bg text-success"
                          : b.card.state === "declined" ? "bg-surface-muted text-muted"
                          : "bg-warning-bg text-warning"}`}>
                          {b.card.state === "confirmed" ? "Confirmed"
                            : b.card.state === "declined" ? "Nothing changed"
                            : b.card.state === "expired" ? "Expired" : "No longer active"}
                        </span>
                      )}
                    </div>
                    <dl className="mt-4 divide-y divide-hairline rounded-md bg-surface-muted px-4">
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
                        <div className="mt-5 flex flex-col gap-1">
                          <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "confirm")}
                            className="flex min-h-12 w-full items-center justify-center gap-1.5 rounded-md bg-primary px-5 text-[15px] font-medium text-white transition duration-140 hover:bg-primary-hover active:scale-[0.98] disabled:bg-primary-disabled disabled:text-faint">
                            {cardBusy === b.card.pendingId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            {b.card.confirmLabel}
                          </button>
                          <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "decline")}
                            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md px-5 text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted hover:underline disabled:opacity-60">
                            <X className="h-4 w-4" /> {b.card.cancelLabel}
                          </button>
                        </div>
                        <p className="mt-2 text-center text-[13px] text-muted">Valid for 10 minutes. Nothing changes until you confirm.</p>
                      </>
                    )}
                  </div>
                </div>
              )}
              {!!b.alternatives?.length && (
                <div className="mt-3 text-left">
                  <p className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Nearest free slots</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    {b.alternatives.map((alt) => (
                      <button key={alt.startAtIso + alt.doctorSlug} type="button" disabled={!!cardBusy}
                        onClick={() => chooseAlternative(b, alt)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium tabular-nums text-ink transition duration-140 hover:bg-ink hover:text-white active:scale-[0.98] disabled:opacity-60">
                        {cardBusy === b.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[alt.doctorSlug] ?? "#0F9D8A" }} />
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
            <span className="mr-2.5 mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-ink text-white"><Bot className="h-4 w-4" /></span>
            <span className="inline-block max-w-[85%] rounded-[18px] rounded-bl-[6px] bg-surface-muted px-4 py-3 text-sm text-body">
              {!!liveTrace.length && (
                <ol aria-label="Progress" className="mb-2 space-y-1">
                  {liveTrace.map((step, ti) => (
                    <li key={ti} className="flex items-center gap-1.5 text-xs text-muted">
                      <Check className="h-3.5 w-3.5 shrink-0 text-success" /> {step}
                    </li>
                  ))}
                </ol>
              )}
              <span className="flex items-center gap-2.5">
                <Loader2 aria-hidden className="h-3.5 w-3.5 shrink-0 animate-spin" />
                {stage}
              </span>
            </span>
          </div>
        )}
        {failedMessage && !sending && (
          <div role="alert" className="mt-5 rounded-md border border-warning/40 bg-warning-bg p-4">
            <p className="text-sm text-warning">The assistant could not answer that. Retry, or book with buttons instead.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => send(failedMessage)}
                className="min-h-11 rounded-md bg-primary px-5 text-sm font-medium text-white transition duration-140 hover:bg-primary-hover active:scale-[0.98]">
                Retry
              </button>
              <button type="button" onClick={() => { setChatOpen(false); setTimeout(() => document.getElementById("booking-panel")?.focus(), 60); }}
                className="min-h-11 rounded-md border border-hairline-strong bg-surface px-5 text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98]">
                Use buttons instead
              </button>
            </div>
          </div>
        )}
      </div>

      <VoicePanel
        onSync={() => syncFromServer().catch(() => {})}
        onPartialSpeech={(text) => { setChatOpen(true); setInput(text); }}
        onUserSpeech={async (text) => {
          setChatOpen(true);
          const result = await send(text);
          if (!result) return null;
          return result.card ? `${result.reply} Say yes to confirm, or no to leave it unchanged.` : result.reply;
        }}
      />
      <div className="border-t border-hairline bg-surface px-4 pb-4 pt-3 sm:px-5">
        <div className="nice-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-2.5">
          <button type="button" disabled={sending} onClick={openWizard}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border border-ink bg-surface px-4 text-sm font-semibold text-ink transition duration-140 hover:bg-surface-muted disabled:opacity-50">
            <MousePointerClick className="h-4 w-4" /> Book with buttons
          </button>
          {QUICK.map((q) => (
            <button key={q} type="button" disabled={sending} onClick={() => send(q)}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium text-body transition duration-140 hover:bg-surface-muted disabled:opacity-50">
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }}
          className="flex items-end gap-2 rounded-[24px] border border-hairline-strong bg-surface p-1.5 transition focus-within:border-ink focus-within:ring-2 focus-within:ring-focus/30">
          <label htmlFor="chat-input" className="sr-only">Message the assistant</label>
          <textarea id="chat-input" rows={1} maxLength={1000} value={input} dir={URDU_SCRIPT.test(input) ? "auto" : undefined}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            placeholder="e.g. Move it to Friday, same time"
            className={`max-h-28 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] leading-[1.6] outline-none placeholder:text-faint ${URDU_SCRIPT.test(input) ? "font-urdu" : ""}`} />
          <button type="submit" disabled={sending || !input.trim()} aria-label="Send message"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-white transition duration-140 hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-primary-disabled disabled:text-faint">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
          </button>
        </form>
      </div>
    </section>
  );

  const bookingPanel = (
    <section id="booking-panel" tabIndex={-1} aria-label="Book an appointment" className="fade-up rounded-lg border border-hairline bg-surface p-6 outline-none sm:p-8" style={{ animationDelay: "60ms" }}>
      <div>
        <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">Book an appointment</h2>
        <p className="mt-1 text-[13px] text-muted">Pick a doctor, a day and a free time. No typing needed.</p>
      </div>
      {wizardError && !wizardOpen && (
        <div role="alert" className="mt-4 rounded-md border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger">{wizardError}</div>
      )}
      <div className="mt-6 space-y-2.5">
        {WIZARD_DOCTORS.map((d) => (
          <button key={d.slug} type="button" disabled={wizardBusy} onClick={() => wizardPickDoctor(d.slug)}
            aria-pressed={wizardDoctor === d.slug}
            className={`flex min-h-14 w-full items-center gap-3 rounded-lg border px-4 py-3.5 text-left transition duration-140 disabled:opacity-60 ${
              wizardDoctor === d.slug ? "border-[1.5px] border-ink bg-surface-muted" : "border-hairline bg-surface hover:-translate-y-0.5 hover:shadow-raised"}`}>
            <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[d.slug] }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[17px] font-semibold tracking-[-0.01em]">{d.name}</span>
              <span className="block text-[13px] tabular-nums text-muted">{d.speciality} · {d.hours}</span>
            </span>
            {wizardBusy && wizardDoctor === d.slug && !wizardDays && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
          </button>
        ))}
      </div>
      {wizardDoctor && wizardDays && (
        <div className="mt-6">
          <h3 className="text-[15px] font-semibold">Pick a day</h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {wizardDays.map((day) => (
              <button key={day.dateStr} type="button" disabled={wizardBusy || !day.workingDay || day.freeCount === 0}
                onClick={() => wizardPickDay(day.dateStr)} aria-pressed={wizardDate === day.dateStr}
                className={`h-[72px] rounded-md border px-3.5 py-3 text-left transition duration-140 disabled:cursor-not-allowed disabled:opacity-45 ${
                  wizardDate === day.dateStr ? "border-ink bg-ink text-white" : "border-hairline bg-surface hover:bg-surface-muted"}`}>
                <span className="block text-[15px] font-medium">{day.dateShort}</span>
                <span className={`mt-0.5 block text-[13px] ${wizardDate === day.dateStr ? "text-on-inverse-muted" : "text-muted"}`}>
                  {!day.workingDay ? "Closed" : day.freeCount === 0 ? "Fully booked" : `${day.freeCount} free`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {wizardDate && wizardSlots && (
        <div className="mt-6">
          <h3 className="text-[15px] font-semibold">Pick a free time</h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {wizardSlots.filter((slot) => slot.free).map((slot) => (
              <button key={slot.startAtIso} type="button" disabled={wizardBusy || !slot.free}
                onClick={() => wizardPickSlot(slot.timeLabel)}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium tabular-nums text-ink transition duration-140 hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:opacity-45">
                {slot.timeLabel}
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs leading-relaxed text-muted">
            Picking a time opens your confirmation card in the assistant — nothing is saved until you press Confirm.
          </p>
        </div>
      )}
    </section>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader session={session} />
      {toast && (
        <div role="status" className="bubble-in fixed bottom-24 left-1/2 z-20 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-md bg-surface-inverse px-5 py-3 text-center text-sm font-medium text-white shadow-overlay">
          <Check className="h-4 w-4 shrink-0 text-success" /> {toast}
        </div>
      )}
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-6 pb-32 pt-10 lg:px-10 lg:pt-12">
        <div className="fade-up flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em]">
              Good day, {session.user.name.split(" ")[0]}
            </h1>
            <p className="mt-1 text-sm text-muted">
              Book, reschedule or cancel below — or ask the assistant at the bottom, by typing or voice.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 text-[13px] font-medium text-body">
            Clinic date: {session.clinicDateShort}
          </span>
        </div>
        <div className="mt-10 grid items-start gap-8 min-[900px]:grid-cols-12 min-[900px]:gap-10">
          <div className="order-2 min-w-0 min-[900px]:order-1 min-[900px]:col-span-7">{bookingPanel}</div>
          <div className="order-1 min-w-0 min-[900px]:order-2 min-[900px]:col-span-5">{appointmentsPanel}</div>
        </div>
      </main>

      {/* Chatbot dock: collapsed bar at the bottom, arrow expands the popup */}
      {!chatOpen && (
        <div className="fixed bottom-4 right-4 z-20 sm:right-6">
          <button type="button" aria-expanded={false} aria-label="Open clinic assistant chat"
            onClick={() => setChatOpen(true)}
            className="bubble-in relative flex h-14 w-14 items-center justify-center gap-3 rounded-full bg-surface-inverse text-left text-white shadow-overlay transition duration-140 hover:bg-primary-hover active:scale-[0.98] sm:h-auto sm:min-h-14 sm:w-[380px] sm:justify-start sm:py-2 sm:pl-3 sm:pr-2">
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/10">
              <Bot className="h-5 w-5" />
              {latestPendingId && <span aria-label="Confirmation waiting" className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-warning ring-2 ring-surface-inverse" />}
            </span>
            <span className="hidden min-w-0 flex-1 sm:block">
              <span className="block truncate text-sm font-semibold">Ask the clinic assistant</span>
              <span className="block truncate text-[13px] text-on-inverse-muted">
                {latestPendingId ? "A confirmation is waiting for you" : "Type or talk, English or Roman Urdu"}
              </span>
            </span>
            <span className="hidden h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-ink sm:flex">
              <ChevronUp className="h-5 w-5" />
            </span>
          </button>
        </div>
      )}
      {chatOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 sm:inset-x-auto sm:bottom-4 sm:right-4"
          role="dialog" aria-label="Clinic assistant chat">
          <div className="bubble-in flex h-[100dvh] w-full flex-col overflow-hidden border border-hairline bg-surface shadow-overlay sm:h-[min(80dvh,720px)] sm:w-[400px] sm:rounded-xl">
            <div className="min-h-0 flex-1">{chatPanel}</div>
          </div>
        </div>
      )}
      {manual && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 sm:items-center sm:p-6"
          role="dialog" aria-modal="true" aria-label={manual.type === "cancel" ? "Cancel appointment" : "Reschedule appointment"}>
          <div className="bubble-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-xl bg-surface p-6 shadow-overlay sm:rounded-xl sm:p-8">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">
                  {manual.type === "cancel" ? "Cancel this appointment?" : "Reschedule appointment"}
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  {manual.type === "cancel"
                    ? "This will free the slot for another patient. Nothing changes until you confirm."
                    : "Pick a new day and a free time. Nothing changes until you confirm."}
                </p>
              </div>
              <button type="button" aria-label="Close" disabled={manualBusy} onClick={() => setManual(null)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-ink disabled:opacity-50">
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="mt-4 divide-y divide-hairline rounded-md bg-surface-muted px-4">
              {[
                ["Doctor", `${manual.appt.doctorName} (${manual.appt.speciality})`],
                ["Current", `${manual.appt.dateLabel} at ${manual.appt.timeLabel}`],
                ...(manual.type === "reschedule" && manualDate && manualSlot
                  ? [["New time", `${manualDays?.find((d) => d.dateStr === manualDate)?.dateLabel ?? manualDate} at ${manualSlot}`]]
                  : []),
              ].map(([label, value]) => (
                <div key={label} className="flex flex-col gap-0.5 py-3 text-sm sm:flex-row sm:items-baseline sm:justify-between sm:gap-4 sm:py-2.5">
                  <dt className="shrink-0 text-xs font-semibold uppercase tracking-[0.1em] text-muted sm:text-sm sm:font-normal sm:normal-case sm:tracking-normal">{label}</dt>
                  <dd className="text-[15px] font-semibold leading-snug tabular-nums sm:text-right sm:text-sm">{value}</dd>
                </div>
              ))}
            </dl>
            {manualError && (
              <div role="alert" className="mt-4 rounded-md border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger">{manualError}</div>
            )}
            {manual.type === "reschedule" && (
              <>
                {manualBusy && !manualDays && <p className="mt-5 flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading free days…</p>}
                {manualDays && (
                  <div className="mt-5">
                    <h3 className="text-[15px] font-semibold">Pick a day</h3>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {manualDays.map((day) => (
                        <button key={day.dateStr} type="button" disabled={manualBusy || !day.workingDay || day.freeCount === 0}
                          onClick={() => manualPickDay(day.dateStr)} aria-pressed={manualDate === day.dateStr}
                          className={`h-[72px] rounded-md border px-3.5 py-3 text-left transition duration-140 disabled:cursor-not-allowed disabled:opacity-45 ${
                            manualDate === day.dateStr ? "border-ink bg-ink text-white" : "border-hairline bg-surface hover:bg-surface-muted"}`}>
                          <span className="block text-[15px] font-medium">{day.dateShort}</span>
                          <span className={`mt-0.5 block text-[13px] ${manualDate === day.dateStr ? "text-on-inverse-muted" : "text-muted"}`}>
                            {!day.workingDay ? "Closed" : day.freeCount === 0 ? "Fully booked" : `${day.freeCount} free`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {manualDate && manualSlots && (
                  <div className="mt-5">
                    <h3 className="text-[15px] font-semibold">Pick a free time</h3>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {manualSlots.filter((slot) => slot.free).map((slot) => (
                        <button key={slot.startAtIso} type="button" disabled={manualBusy || !slot.free}
                          onClick={() => setManualSlot(slot.timeLabel)} aria-pressed={manualSlot === slot.timeLabel}
                          className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-medium tabular-nums transition duration-140 disabled:cursor-not-allowed disabled:opacity-45 ${
                            manualSlot === slot.timeLabel ? "border-ink bg-ink text-white"
                            : "border-hairline-strong bg-surface text-ink hover:bg-surface-muted"}`}>
                          {slot.timeLabel}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
            <div className="mt-6 flex flex-col gap-2 sm:flex-row">
              <button type="button" disabled={manualBusy || (manual.type === "reschedule" && (!manualDate || !manualSlot))}
                onClick={manualConfirm}
                className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-md px-5 text-[15px] font-medium text-white transition duration-140 active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-primary-disabled disabled:text-faint ${
                  manual.type === "cancel" ? "bg-danger hover:bg-danger-hover" : "bg-primary hover:bg-primary-hover"}`}>
                {manualBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {manual.type === "cancel" ? "Confirm cancellation" : "Confirm reschedule"}
              </button>
              <button type="button" disabled={manualBusy} onClick={() => setManual(null)}
                className="flex min-h-12 flex-1 items-center justify-center rounded-md border border-hairline-strong px-5 text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98] disabled:opacity-50">
                {manual.type === "cancel" ? "Keep appointment" : "Keep current time"}
              </button>
            </div>
          </div>
        </div>
      )}
      {wizardOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 p-0 sm:items-center sm:p-6"
          role="dialog" aria-modal="true" aria-label="Book with buttons">
          <div className="bubble-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-xl bg-surface p-6 shadow-overlay sm:rounded-xl sm:p-8">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">Book with buttons</h2>
                <p className="mt-0.5 text-sm text-muted">No typing, no AI — pick a doctor, a day and a time. Nothing is saved until you confirm.</p>
              </div>
              <button type="button" aria-label="Close booking" onClick={() => setWizardOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-ink">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="mt-4 flex items-center gap-2 text-xs font-medium text-muted" aria-label="Booking steps">
              {["Doctor", "Day", "Time", "Confirm"].map((label, i) => {
                const active = (i === 0 && !wizardDoctor) || (i === 1 && !!wizardDoctor && !wizardDate) || (i === 2 && !!wizardDate);
                const done = (i === 0 && !!wizardDoctor) || (i === 1 && !!wizardDate);
                return (
                  <li key={label} className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${
                    active ? "bg-ink text-white" : done ? "bg-success-bg text-success" : "bg-surface-muted text-muted"}`}>
                    {done ? <Check className="h-3 w-3" /> : null}{label}
                  </li>
                );
              })}
            </ol>
            {wizardError && (
              <div role="alert" className="mt-4 rounded-md border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger">{wizardError}</div>
            )}
            <div className="mt-6 space-y-2.5">
              {WIZARD_DOCTORS.map((d) => (
                <button key={d.slug} type="button" disabled={wizardBusy} onClick={() => wizardPickDoctor(d.slug)}
                  aria-pressed={wizardDoctor === d.slug}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-lg border px-4 py-3.5 text-left transition duration-140 disabled:opacity-60 ${
                    wizardDoctor === d.slug ? "border-[1.5px] border-ink bg-surface-muted" : "border-hairline bg-surface hover:-translate-y-0.5 hover:shadow-raised"}`}>
                  <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[d.slug] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[17px] font-semibold tracking-[-0.01em]">{d.name}</span>
                    <span className="block text-[13px] tabular-nums text-muted">{d.speciality} · {d.hours}</span>
                  </span>
                  {wizardBusy && wizardDoctor === d.slug && !wizardDays && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
                </button>
              ))}
            </div>
            {wizardDoctor && wizardDays && (
              <div className="mt-6">
                <h3 className="text-[15px] font-semibold">Pick a day</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {wizardDays.map((day) => (
                    <button key={day.dateStr} type="button" disabled={wizardBusy || !day.workingDay || day.freeCount === 0}
                      onClick={() => wizardPickDay(day.dateStr)} aria-pressed={wizardDate === day.dateStr}
                      className={`h-[72px] rounded-md border px-3.5 py-3 text-left transition duration-140 disabled:cursor-not-allowed disabled:opacity-45 ${
                        wizardDate === day.dateStr ? "border-ink bg-ink text-white" : "border-hairline bg-surface hover:bg-surface-muted"}`}>
                      <span className="block text-[15px] font-medium">{day.dateShort}</span>
                      <span className={`mt-0.5 block text-[13px] ${wizardDate === day.dateStr ? "text-on-inverse-muted" : "text-muted"}`}>
                        {!day.workingDay ? "Closed" : day.freeCount === 0 ? "Fully booked" : `${day.freeCount} free`}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {wizardDate && wizardSlots && (
              <div className="mt-6">
                <h3 className="text-[15px] font-semibold">Pick a time</h3>
                {!wizardSlots.some((slot) => slot.free) ? (
                  <p className="mt-2 text-sm text-muted">No slots this day — pick another day.</p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {wizardSlots.filter((slot) => slot.free).map((slot) => (
                      <button key={slot.startAtIso} type="button" disabled={wizardBusy || !slot.free}
                        onClick={() => wizardPickSlot(slot.timeLabel)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-hairline-strong bg-surface px-4 text-sm font-medium tabular-nums text-ink transition duration-140 hover:bg-ink hover:text-white disabled:cursor-not-allowed disabled:opacity-45">
                        {wizardBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {slot.timeLabel}
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-3 text-xs leading-relaxed text-muted">
                  Picking a time only prepares your confirmation card — the booking is saved after you press Confirm.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
