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
    const id = setTimeout(() => setToast(null), 3500);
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

  async function send(raw: string) {
    const message = raw.trim();
    if (!message || sending) return;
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
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) { router.replace("/login"); return; }
      setFailedMessage(message);
      setBubbles((prev) => [...prev, {
        id: localId(), role: "assistant",
        content: err instanceof ApiError ? err.message : "Connection problem. Please retry.",
      }]);
    } finally {
      clearTimeout(stillWorking);
      setSending(false); setStage(null); setLiveTrace([]);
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
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-clinic" /></main>;
  }

  const appointmentsPanel = (
    <section aria-label="My appointments" className="rounded-xl border border-hairline bg-card p-5 shadow-card">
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
                    onClick={() => openManual("reschedule", a)}
                    className="min-h-11 flex-1 rounded-lg border border-hairline text-sm font-medium transition hover:border-clinic hover:bg-clinic-soft/60 hover:text-clinic-dark disabled:opacity-50">
                    Reschedule
                  </button>
                  <button type="button" disabled={sending}
                    onClick={() => openManual("cancel", a)}
                    className="min-h-11 flex-1 rounded-lg border border-hairline text-sm font-medium transition hover:border-red-300 hover:bg-red-50 hover:text-red-700 disabled:opacity-50">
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
    <section aria-label="Assistant" className="flex h-full min-h-0 flex-col overflow-hidden bg-card">
      <div className="flex items-center gap-3 border-b border-hairline-soft px-4 py-3.5 sm:px-5 sm:py-4">
        <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-clinic text-white shadow-card">
          <Bot className="h-5 w-5" />
          <span aria-hidden className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-emerald-400 ring-2 ring-card" />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-[15px] font-semibold leading-tight tracking-tight">Clinic assistant</h2>
          <p className="truncate text-xs text-muted">English or Roman Urdu · checks the real schedule</p>
        </div>
        <span className="ml-auto hidden shrink-0 rounded-full bg-clinic-soft px-3 py-1.5 text-xs font-medium text-clinic-dark ring-1 ring-clinic-tint min-[520px]:block">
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
                  ? "rounded-xl rounded-br-md bg-clinic text-white shadow-card"
                  : "rounded-xl rounded-bl-md bg-card text-body ring-1 ring-hairline shadow-card"}`}>
                {b.content}
              </div>
              {b.role === "assistant" && !!b.trace?.length && (
                <ol aria-label="What the assistant did" className="mt-2 space-y-1 text-left">
                  {b.trace.map((step, ti) => (
                    <li key={ti} className="flex items-center gap-1.5 text-xs text-muted">
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> {step}
                    </li>
                  ))}
                </ol>
              )}
              {b.kind === "emergency" && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-4 text-left">
                  <p className="text-sm font-semibold text-red-800">This could be an emergency. Do not wait for an appointment.</p>
                  <a href="tel:1122"
                    className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-lg bg-red-600 px-5 text-base font-bold text-white shadow-card transition hover:bg-red-700 active:scale-[0.98]">
                    <Phone className="h-5 w-5" /> Call 1122 now
                  </a>
                  <p className="mt-2.5 text-xs leading-relaxed text-red-700">
                    Or go to the nearest hospital emergency department straight away. Nothing has been booked.
                  </p>
                </div>
              )}
              {b.pass && (
                <div className="mt-3 overflow-hidden rounded-xl border border-hairline bg-card text-left shadow-card">
                  <div className="h-1.5" style={{ background: DOCTOR_COLORS[b.pass.doctorSlug] ?? "#111111" }} />
                  <div className="p-4 sm:p-5">
                    <div className="flex items-center gap-2.5">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-clinic text-white">
                        <Ticket className="h-4.5 w-4.5" />
                      </span>
                      <div className="min-w-0">
                        <p className="text-[15px] font-semibold tracking-tight">Appointment pass</p>
                        <p className="text-xs text-muted">ShifaCare Family Clinic, Islamabad</p>
                      </div>
                      <span className="ml-auto shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 ring-1 ring-emerald-200">BOOKED</span>
                    </div>
                    <dl className="mt-4 divide-y divide-hairline-soft rounded-xl bg-canvas px-4">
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
                      className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-clinic px-5 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark active:scale-[0.98]">
                      <CalendarPlus className="h-4.5 w-4.5" /> Add to calendar (.ics)
                    </button>
                  </div>
                </div>
              )}
              {b.card && (
                <div className={`mt-3 overflow-hidden rounded-xl bg-card text-left shadow-lift ring-1 ${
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
                            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-lg bg-clinic px-5 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark active:scale-[0.98] disabled:opacity-60">
                            {cardBusy === b.card.pendingId ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                            {b.card.confirmLabel}
                          </button>
                          <button type="button" disabled={!!cardBusy} onClick={() => actOnCard(b.card!, "decline")}
                            className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-lg border border-hairline px-5 text-sm font-medium transition hover:bg-canvas disabled:opacity-60">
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
            <span className="inline-block max-w-[88%] rounded-xl rounded-bl-lg bg-card px-4 py-3 text-sm text-body ring-1 ring-hairline shadow-card">
              {!!liveTrace.length && (
                <ol aria-label="Progress" className="mb-2 space-y-1">
                  {liveTrace.map((step, ti) => (
                    <li key={ti} className="flex items-center gap-1.5 text-xs text-muted">
                      <Check className="h-3.5 w-3.5 shrink-0 text-emerald-600" /> {step}
                    </li>
                  ))}
                </ol>
              )}
              <span className="flex items-center gap-2.5">
                <span aria-hidden className="flex shrink-0 items-center gap-1">
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-clinic" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-clinic" />
                  <span className="typing-dot h-1.5 w-1.5 rounded-full bg-clinic" />
                </span>
                {stage}
              </span>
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

      <VoicePanel onSync={() => syncFromServer().catch(() => {})} />
      <div className="border-t border-hairline-soft bg-card px-4 pb-4 pt-3 sm:px-5">
        <div className="nice-scroll -mx-1 flex gap-2 overflow-x-auto px-1 pb-2.5">
          <button type="button" disabled={sending} onClick={openWizard}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full bg-clinic px-4 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark disabled:opacity-50">
            <MousePointerClick className="h-4 w-4" /> Book with buttons
          </button>
          {QUICK.map((q) => (
            <button key={q} type="button" disabled={sending} onClick={() => send(q)}
              className="min-h-11 shrink-0 whitespace-nowrap rounded-full bg-clinic-soft/70 px-4 text-sm font-medium text-clinic-dark ring-1 ring-clinic-tint/70 transition hover:bg-clinic-soft disabled:opacity-50">
              {q}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => { e.preventDefault(); send(input); }}
          className="flex items-end gap-2 rounded-xl border border-hairline bg-canvas/60 p-2 transition focus-within:border-clinic focus-within:bg-card focus-within:ring-4 focus-within:ring-clinic-soft">
          <label htmlFor="chat-input" className="sr-only">Message the assistant</label>
          <textarea id="chat-input" rows={1} maxLength={1000} value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(input); } }}
            placeholder="e.g. Move it to Friday, same time"
            className="max-h-28 min-h-11 min-w-0 flex-1 resize-none bg-transparent px-3 py-2.5 text-[15px] leading-relaxed outline-none placeholder:text-muted/80" />
          <button type="submit" disabled={sending || !input.trim()} aria-label="Send message"
            className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1.5 rounded-lg bg-clinic px-0 text-sm font-semibold text-white shadow-card transition hover:bg-clinic-dark active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-50 sm:px-5">
            {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span className="hidden sm:inline">Send</span>
          </button>
        </form>
      </div>
    </section>
  );

  const bookingPanel = (
    <section aria-label="Book an appointment" className="rounded-xl border border-hairline bg-card p-5 shadow-card">
      <div className="flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-clinic text-white">
          <MousePointerClick className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-base font-semibold tracking-tight">Book an appointment</h2>
          <p className="mt-0.5 text-xs text-muted">Pick a doctor, a day and a free time — no typing needed.</p>
        </div>
      </div>
      {wizardError && !wizardOpen && (
        <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{wizardError}</div>
      )}
      <div className="mt-5 space-y-2.5">
        {WIZARD_DOCTORS.map((d) => (
          <button key={d.slug} type="button" disabled={wizardBusy} onClick={() => wizardPickDoctor(d.slug)}
            aria-pressed={wizardDoctor === d.slug}
            className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition disabled:opacity-60 ${
              wizardDoctor === d.slug ? "border-clinic bg-clinic-soft ring-2 ring-clinic-tint" : "border-hairline bg-card shadow-card hover:border-clinic/50"}`}>
            <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[d.slug] }} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-semibold">{d.name}</span>
              <span className="block text-xs text-muted">{d.speciality} · {d.hours}</span>
            </span>
            {wizardBusy && wizardDoctor === d.slug && !wizardDays && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
          </button>
        ))}
      </div>
      {wizardDoctor && wizardDays && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold">Pick a day</h3>
          <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {wizardDays.map((day) => (
              <button key={day.dateStr} type="button" disabled={wizardBusy || !day.workingDay || day.freeCount === 0}
                onClick={() => wizardPickDay(day.dateStr)} aria-pressed={wizardDate === day.dateStr}
                className={`min-h-12 rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  wizardDate === day.dateStr ? "border-clinic bg-clinic text-white" : "border-hairline bg-card shadow-card hover:border-clinic/50"}`}>
                <span className="block text-sm font-semibold">{day.dateShort}</span>
                <span className={`block text-[11px] ${wizardDate === day.dateStr ? "text-white/75" : "text-muted"}`}>
                  {!day.workingDay ? "Closed" : day.freeCount === 0 ? "Fully booked" : `${day.freeCount} free`}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      {wizardDate && wizardSlots && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold">Pick a free time</h3>
          <div className="mt-2.5 flex flex-wrap gap-2">
            {wizardSlots.map((slot) => (
              <button key={slot.startAtIso} type="button" disabled={wizardBusy || !slot.free}
                onClick={() => wizardPickSlot(slot.timeLabel)}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium tabular-nums transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  slot.free ? "border-hairline bg-card shadow-card hover:border-clinic hover:bg-clinic hover:text-white" : "border-hairline-soft bg-canvas text-muted line-through"}`}>
                {slot.timeLabel}{slot.taken ? " · taken" : ""}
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
        <div role="status" className="bubble-in fixed bottom-24 left-1/2 z-20 flex -translate-x-1/2 items-center gap-2 whitespace-nowrap rounded-full bg-clinic-deep px-5 py-3 text-sm font-medium text-white shadow-lift">
          <Check className="h-4 w-4 shrink-0 text-emerald-300" /> {toast}
        </div>
      )}
      <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 pb-28 pt-5 sm:px-6 sm:pt-7">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
              Assalam-o-Alaikum, {session.user.name.split(" ")[0]}
            </h1>
            <p className="mt-1 text-sm text-muted">
              Book, reschedule or cancel below — or ask the assistant at the bottom, by typing or voice.
            </p>
          </div>
          <span className="inline-flex items-center gap-1.5 rounded-full bg-card px-3 py-1.5 text-xs font-medium text-body ring-1 ring-hairline">
            Clinic date: {session.clinicDateShort}
          </span>
        </div>
        <div className="mt-6 grid items-start gap-5 lg:grid-cols-[1fr_420px]">
          <div className="min-w-0">{bookingPanel}</div>
          <div className="min-w-0">{appointmentsPanel}</div>
        </div>
      </main>

      {/* Chatbot dock: collapsed bar at the bottom, arrow expands the popup */}
      {!chatOpen && (
        <div className="fixed inset-x-0 bottom-0 z-20 flex justify-center px-4 pb-4 sm:justify-end sm:pr-6">
          <button type="button" aria-expanded={false} aria-label="Open clinic assistant chat"
            onClick={() => setChatOpen(true)}
            className="bubble-in relative flex min-h-14 w-full max-w-md items-center gap-3 rounded-full bg-clinic py-2 pl-3 pr-2 text-left text-white shadow-lift transition hover:bg-clinic-dark active:scale-[0.99] sm:w-[380px]">
            <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">
              <Bot className="h-5 w-5" />
              {latestPendingId && <span aria-label="Confirmation waiting" className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-amber-400 ring-2 ring-clinic" />}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">Ask the clinic assistant</span>
              <span className="block truncate text-xs text-white/70">
                {latestPendingId ? "A confirmation is waiting for you" : "Type or talk — English or Roman Urdu"}
              </span>
            </span>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white text-clinic">
              <ChevronUp className="h-5 w-5" />
            </span>
          </button>
        </div>
      )}
      {chatOpen && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex justify-center sm:justify-end sm:pr-6"
          role="dialog" aria-label="Clinic assistant chat">
          <div className="bubble-in flex h-[88dvh] w-full max-w-md flex-col overflow-hidden rounded-t-2xl border border-hairline bg-card shadow-lift sm:mb-4 sm:h-[min(720px,88dvh)] sm:w-[440px] sm:rounded-xl">
            <button type="button" aria-expanded={true} aria-label="Collapse clinic assistant chat"
              onClick={() => setChatOpen(false)}
              className="flex min-h-11 shrink-0 items-center justify-center gap-1 border-b border-hairline-soft bg-canvas text-xs font-semibold uppercase tracking-[0.12em] text-muted transition hover:text-ink">
              <ChevronDown className="h-4 w-4" /> Clinic assistant
            </button>
            <div className="min-h-0 flex-1">{chatPanel}</div>
          </div>
        </div>
      )}
      {manual && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 sm:items-center sm:p-6"
          role="dialog" aria-modal="true" aria-label={manual.type === "cancel" ? "Cancel appointment" : "Reschedule appointment"}>
          <div className="bubble-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card p-5 shadow-lift sm:rounded-xl sm:p-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold tracking-tight">
                  {manual.type === "cancel" ? "Cancel this appointment?" : "Reschedule appointment"}
                </h2>
                <p className="mt-0.5 text-sm text-muted">
                  {manual.type === "cancel"
                    ? "This will free the slot for another patient. Nothing changes until you confirm."
                    : "Pick a new day and a free time. Nothing changes until you confirm."}
                </p>
              </div>
              <button type="button" aria-label="Close" disabled={manualBusy} onClick={() => setManual(null)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-clinic-soft hover:text-ink disabled:opacity-50">
                <X className="h-5 w-5" />
              </button>
            </div>
            <dl className="mt-4 divide-y divide-hairline-soft rounded-xl bg-canvas px-4">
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
              <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{manualError}</div>
            )}
            {manual.type === "reschedule" && (
              <>
                {manualBusy && !manualDays && <p className="mt-5 flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Loading free days…</p>}
                {manualDays && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold">Pick a day</h3>
                    <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {manualDays.map((day) => (
                        <button key={day.dateStr} type="button" disabled={manualBusy || !day.workingDay || day.freeCount === 0}
                          onClick={() => manualPickDay(day.dateStr)} aria-pressed={manualDate === day.dateStr}
                          className={`min-h-12 rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            manualDate === day.dateStr ? "border-clinic bg-clinic text-white" : "border-hairline bg-card shadow-card hover:border-clinic/50"}`}>
                          <span className="block text-sm font-semibold">{day.dateShort}</span>
                          <span className={`block text-[11px] ${manualDate === day.dateStr ? "text-white/75" : "text-muted"}`}>
                            {!day.workingDay ? "Closed" : day.freeCount === 0 ? "Fully booked" : `${day.freeCount} free`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                {manualDate && manualSlots && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold">Pick a free time</h3>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                      {manualSlots.map((slot) => (
                        <button key={slot.startAtIso} type="button" disabled={manualBusy || !slot.free}
                          onClick={() => setManualSlot(slot.timeLabel)} aria-pressed={manualSlot === slot.timeLabel}
                          className={`inline-flex min-h-11 items-center rounded-lg border px-4 text-sm font-medium tabular-nums transition disabled:cursor-not-allowed disabled:opacity-45 ${
                            manualSlot === slot.timeLabel ? "border-clinic bg-clinic text-white"
                            : slot.free ? "border-hairline bg-card shadow-card hover:border-clinic"
                            : "border-hairline-soft bg-canvas text-muted line-through"}`}>
                          {slot.timeLabel}{slot.taken ? " · taken" : ""}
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
                className={`flex min-h-12 flex-1 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold text-white shadow-card transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${
                  manual.type === "cancel" ? "bg-red-600 hover:bg-red-700" : "bg-clinic hover:bg-clinic-dark"}`}>
                {manualBusy && <Loader2 className="h-4 w-4 animate-spin" />}
                {manual.type === "cancel" ? "Confirm cancellation" : "Confirm reschedule"}
              </button>
              <button type="button" disabled={manualBusy} onClick={() => setManual(null)}
                className="flex min-h-12 flex-1 items-center justify-center rounded-lg border border-hairline px-5 text-sm font-medium transition hover:bg-canvas disabled:opacity-50">
                {manual.type === "cancel" ? "Keep appointment" : "Keep current time"}
              </button>
            </div>
          </div>
        </div>
      )}
      {wizardOpen && (
        <div className="fixed inset-0 z-30 flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-6"
          role="dialog" aria-modal="true" aria-label="Book with buttons">
          <div className="bubble-in max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-card p-5 shadow-lift sm:rounded-xl sm:p-6">
            <div className="flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-semibold tracking-tight">Book with buttons</h2>
                <p className="mt-0.5 text-sm text-muted">No typing, no AI — pick a doctor, a day and a time. Nothing is saved until you confirm.</p>
              </div>
              <button type="button" aria-label="Close booking" onClick={() => setWizardOpen(false)}
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-muted transition hover:bg-clinic-soft hover:text-ink">
                <X className="h-5 w-5" />
              </button>
            </div>
            <ol className="mt-4 flex items-center gap-2 text-xs font-medium text-muted" aria-label="Booking steps">
              {["Doctor", "Day", "Time", "Confirm"].map((label, i) => {
                const active = (i === 0 && !wizardDoctor) || (i === 1 && !!wizardDoctor && !wizardDate) || (i === 2 && !!wizardDate);
                const done = (i === 0 && !!wizardDoctor) || (i === 1 && !!wizardDate);
                return (
                  <li key={label} className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ring-1 ${
                    active ? "bg-clinic text-white ring-clinic" : done ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-canvas ring-hairline"}`}>
                    {done ? <Check className="h-3 w-3" /> : null}{label}
                  </li>
                );
              })}
            </ol>
            {wizardError && (
              <div role="alert" className="mt-4 rounded-lg bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">{wizardError}</div>
            )}
            <div className="mt-5 space-y-2.5">
              {WIZARD_DOCTORS.map((d) => (
                <button key={d.slug} type="button" disabled={wizardBusy} onClick={() => wizardPickDoctor(d.slug)}
                  aria-pressed={wizardDoctor === d.slug}
                  className={`flex min-h-14 w-full items-center gap-3 rounded-xl border px-4 py-3 text-left transition disabled:opacity-60 ${
                    wizardDoctor === d.slug ? "border-clinic bg-clinic-soft ring-2 ring-clinic-tint" : "border-hairline bg-card shadow-card hover:border-clinic/50"}`}>
                  <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[d.slug] }} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold">{d.name}</span>
                    <span className="block text-xs text-muted">{d.speciality} · {d.hours}</span>
                  </span>
                  {wizardBusy && wizardDoctor === d.slug && !wizardDays && <Loader2 className="h-4 w-4 shrink-0 animate-spin" />}
                </button>
              ))}
            </div>
            {wizardDoctor && wizardDays && (
              <div className="mt-6">
                <h3 className="text-sm font-semibold">Pick a day</h3>
                <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {wizardDays.map((day) => (
                    <button key={day.dateStr} type="button" disabled={wizardBusy || !day.workingDay || day.freeCount === 0}
                      onClick={() => wizardPickDay(day.dateStr)} aria-pressed={wizardDate === day.dateStr}
                      className={`min-h-12 rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                        wizardDate === day.dateStr ? "border-clinic bg-clinic text-white" : "border-hairline bg-card shadow-card hover:border-clinic/50"}`}>
                      <span className="block text-sm font-semibold">{day.dateShort}</span>
                      <span className={`block text-[11px] ${wizardDate === day.dateStr ? "text-white/75" : "text-muted"}`}>
                        {!day.workingDay ? "Closed" : day.freeCount === 0 ? "Fully booked" : `${day.freeCount} free`}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
            {wizardDate && wizardSlots && (
              <div className="mt-6">
                <h3 className="text-sm font-semibold">Pick a time</h3>
                {wizardSlots.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No slots this day — pick another day.</p>
                ) : (
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {wizardSlots.map((slot) => (
                      <button key={slot.startAtIso} type="button" disabled={wizardBusy || !slot.free}
                        onClick={() => wizardPickSlot(slot.timeLabel)}
                        className={`inline-flex min-h-11 items-center gap-1.5 rounded-lg border px-4 text-sm font-medium tabular-nums transition disabled:cursor-not-allowed disabled:opacity-45 ${
                          slot.free ? "border-hairline bg-card shadow-card hover:border-clinic hover:bg-clinic hover:text-white" : "border-hairline-soft bg-canvas text-muted line-through"}`}>
                        {wizardBusy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        {slot.timeLabel}{slot.taken ? " · taken" : ""}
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
