import { doctorBySlug, type DoctorDef } from "./constants";
import { addDays, clinicNowUtc, clinicToday, formatLong, formatShort, minutesToTime, utcToPkt, weekdayName, weekdayOf } from "./clinic-date";
import { isWorkingDay, nearestAlternatives } from "./schedule";
import { cardDTO, passDTO } from "./serialize";
import { newId, store, type AppointmentRow, type PendingRow } from "./store";
import { t, type Lang } from "./templates";
import type { AlternativeDTO, CardDTO, ChatResult, Outcome, PassDTO } from "./types";
import { ApiError } from "./auth";

export type RejectCode = "WEEKEND_CLOSED" | "DOCTOR_OFF_DAY" | "OUTSIDE_HOURS" | "OFF_GRID" | "IN_PAST" | "PATIENT_CONFLICT" | "SLOT_TAKEN";
export type SlotCheck = { ok: true } | { ok: false; code: RejectCode; alternatives: AlternativeDTO[]; ctx: Record<string, string> };
export interface ProposalResult { reply: string; card: CardDTO | null; alternatives: AlternativeDTO[]; outcome: Outcome; pendingId?: string }

const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
export const workingDaysLabel = (doc: DoctorDef) => doc.workingDays.map((d) => DAY_NAMES[d] + "s").join(", ");

export function validateSlot(args: {
  doctor: DoctorDef; startAtUtc: Date; patientId: string; excludeApptId?: string;
}): SlotCheck {
  const { doctor, startAtUtc, patientId, excludeApptId } = args;
  const pkt = utcToPkt(startAtUtc);
  const minutes = +pkt.timeStr.slice(0, 2) * 60 + +pkt.timeStr.slice(3);
  const baseCtx: Record<string, string> = {
    doctor: doctor.name, dateLong: formatLong(pkt.dateStr), dateShort: formatShort(pkt.dateStr),
    time: pkt.timeStr, weekday: weekdayName(pkt.dateStr), days: workingDaysLabel(doctor),
    pronoun: doctor.gender === "f" ? "She" : "He",
    start: minutesToTime(doctor.startMinute), end: minutesToTime(doctor.endMinute),
    last: minutesToTime(doctor.endMinute - 30), todayShort: formatShort(clinicToday()),
  };
  const reject = (code: RejectCode, extra: Record<string, string> = {}): SlotCheck => ({
    ok: false, code,
    alternatives: nearestAlternatives(doctor, startAtUtc, { excludeApptId, patientId }),
    ctx: { ...baseCtx, ...extra },
  });
  const wd = weekdayOf(pkt.dateStr);
  if (wd === 0 || wd === 6) {
    let next = pkt.dateStr;
    while (!isWorkingDay(doctor, next)) next = addDays(next, 1);
    return reject("WEEKEND_CLOSED", { nextDateLong: formatLong(next) });
  }
  if (!doctor.workingDays.includes(wd)) return reject("DOCTOR_OFF_DAY");
  if (minutes < doctor.startMinute || minutes > doctor.endMinute - 30) return reject("OUTSIDE_HOURS");
  if (minutes % 30 !== 0) return reject("OFF_GRID");
  if (startAtUtc.getTime() <= clinicNowUtc().getTime()) return reject("IN_PAST");
  const db = store();
  const patientClash = db.appointments.find((a) =>
    a.status === "BOOKED" && a.patientId === patientId && a.id !== excludeApptId &&
    a.startAt.getTime() === startAtUtc.getTime());
  if (patientClash) {
    return reject("PATIENT_CONFLICT", { otherDoctor: doctorBySlug(patientClash.doctorSlug)?.name ?? "another doctor" });
  }
  const slotClash = db.appointments.some((a) =>
    a.status === "BOOKED" && a.doctorSlug === doctor.slug && a.id !== excludeApptId &&
    a.startAt.getTime() === startAtUtc.getTime());
  if (slotClash) return reject("SLOT_TAKEN");
  return { ok: true };
}

const REJECT_TEMPLATE: Record<RejectCode, string> = {
  WEEKEND_CLOSED: "closed", DOCTOR_OFF_DAY: "doctorOffDay", OUTSIDE_HOURS: "outsideHours",
  OFF_GRID: "offGrid", IN_PAST: "inPast", PATIENT_CONFLICT: "patientConflict", SLOT_TAKEN: "slotTaken",
};
const REJECT_OUTCOME: Record<RejectCode, Outcome> = {
  WEEKEND_CLOSED: "closed", DOCTOR_OFF_DAY: "off_day", OUTSIDE_HOURS: "outside_hours",
  OFF_GRID: "off_grid", IN_PAST: "in_past", PATIENT_CONFLICT: "patient_conflict", SLOT_TAKEN: "slot_taken",
};
export function rejectionResult(check: Exclude<SlotCheck, { ok: true }>, lang: Lang): ProposalResult {
  return {
    reply: t(REJECT_TEMPLATE[check.code] as never, lang, check.ctx),
    card: null, alternatives: check.alternatives, outcome: REJECT_OUTCOME[check.code],
  };
}

function createPending(patientId: string, fields: Partial<PendingRow> & { type: PendingRow["type"] }): PendingRow {
  const db = store();
  for (const p of db.pendings) {
    if (p.patientId === patientId && p.state === "OPEN") {
      p.state = "SUPERSEDED";
      const msg = db.messages.find((m) => m.pendingId === p.id);
      if (msg?.meta) msg.meta.cardState = "expired";
    }
  }
  const pending: PendingRow = {
    id: newId("pending"), patientId, state: "OPEN", forChild: false,
    expiresAt: new Date(Date.now() + 10 * 60 * 1000), createdAt: new Date(), ...fields,
  } as PendingRow;
  db.pendings.push(pending);
  return pending;
}

export function proposeBook(patientId: string, doctor: DoctorDef, startAtUtc: Date, lang: Lang, opts: { forChild?: boolean } = {}): ProposalResult {
  const check = validateSlot({ doctor, startAtUtc, patientId });
  if (!check.ok) return rejectionResult(check, lang);
  const pending = createPending(patientId, { type: "BOOK", doctorSlug: doctor.slug, newStartAt: startAtUtc, forChild: !!opts.forChild || doctor.slug === "amna" });
  const pkt = utcToPkt(startAtUtc);
  return {
    reply: t("bookAsk", lang, { doctor: doctor.name, dateLong: formatLong(pkt.dateStr), time: pkt.timeStr }),
    card: cardDTO(pending), alternatives: [], outcome: "ok", pendingId: pending.id,
  };
}

function ownAppointment(patientId: string, appointmentId: string): AppointmentRow | undefined {
  return store().appointments.find((a) => a.id === appointmentId && a.patientId === patientId && a.status === "BOOKED");
}

export function proposeReschedule(patientId: string, appointmentId: string, newStartAtUtc: Date, lang: Lang): ProposalResult {
  const appt = ownAppointment(patientId, appointmentId);
  if (!appt) return { reply: t("noneToChange", lang), card: null, alternatives: [], outcome: "need_info" };
  const doctor = doctorBySlug(appt.doctorSlug)!;
  const check = validateSlot({ doctor, startAtUtc: newStartAtUtc, patientId, excludeApptId: appt.id });
  if (!check.ok) return rejectionResult(check, lang);
  const pending = createPending(patientId, { type: "RESCHEDULE", appointmentId: appt.id, doctorSlug: doctor.slug, newStartAt: newStartAtUtc, forChild: appt.forChild });
  const from = utcToPkt(appt.startAt), to = utcToPkt(newStartAtUtc);
  return {
    reply: t("rescheduleAsk", lang, {
      doctor: doctor.name, dateLong: formatLong(to.dateStr), time: to.timeStr,
      oldShort: formatShort(from.dateStr), oldTime: from.timeStr,
      newShort: formatShort(to.dateStr), newTime: to.timeStr,
    }),
    card: cardDTO(pending), alternatives: [], outcome: "ok", pendingId: pending.id,
  };
}

export function proposeCancel(patientId: string, appointmentId: string, lang: Lang): ProposalResult {
  const appt = ownAppointment(patientId, appointmentId);
  if (!appt) return { reply: t("noneToChange", lang), card: null, alternatives: [], outcome: "need_info" };
  const doctor = doctorBySlug(appt.doctorSlug)!;
  const pending = createPending(patientId, { type: "CANCEL", appointmentId: appt.id, doctorSlug: doctor.slug, forChild: appt.forChild });
  const pkt = utcToPkt(appt.startAt);
  return {
    reply: t("cancelAsk", lang, { doctor: doctor.name, dateLong: formatLong(pkt.dateStr), time: pkt.timeStr }),
    card: cardDTO(pending), alternatives: [], outcome: "ok", pendingId: pending.id,
  };
}

function updateCardState(pendingId: string, state: string) {
  const msg = store().messages.find((m) => m.pendingId === pendingId);
  if (msg?.meta) msg.meta.cardState = state;
}

// Synchronous body = atomic in one Node process; withStore's Postgres
// advisory lock extends that atomicity across instances (see store.ts).
// The normalized schema's partial unique indexes (prisma/migrations) are
// the future migration path, not yet the runtime.
export function confirmPending(patientId: string, pendingId: string, lang: Lang): ChatResult {
  const db = store();
  const pending = db.pendings.find((p) => p.id === pendingId && p.patientId === patientId);
  if (!pending) throw new ApiError(404, "PENDING_NOT_FOUND", "That request is no longer available.");
  const base = { card: null, alternatives: [] as AlternativeDTO[], language: lang };
  const trace = (final: string) => ["Confirming your appointment", final];
  if (pending.state === "CONFIRMED") {
    // Idempotent repeat: same reply, same pass (stored at confirm time;
    // fall back to the live appointment for pendings confirmed pre-pass).
    let pass: PassDTO | null = pending.resultPass ?? null;
    if (!pass && pending.type !== "CANCEL" && pending.appointmentId) {
      const appt = db.appointments.find((a) => a.id === pending.appointmentId && a.patientId === patientId);
      if (appt && appt.status === "BOOKED") pass = passDTO(appt);
    }
    return {
      ...base, reply: pending.resultReply ?? t("inactive", lang), appointmentsChanged: true,
      outcome: "ok", pass, trace: trace("Done — saved"),
    };
  }
  if (pending.state !== "OPEN") {
    return {
      ...base, reply: t("inactive", lang), appointmentsChanged: false, outcome: "error",
      pass: null, trace: trace("Request no longer available"),
    };
  }
  if (pending.expiresAt.getTime() < Date.now()) {
    pending.state = "SUPERSEDED";
    updateCardState(pending.id, "expired");
    const doctor = doctorBySlug(pending.doctorSlug ?? "")!;
    const fresh = pending.type === "BOOK"
      ? proposeBook(patientId, doctor, pending.newStartAt!, lang, { forChild: pending.forChild })
      : pending.type === "RESCHEDULE"
        ? proposeReschedule(patientId, pending.appointmentId!, pending.newStartAt!, lang)
        : proposeCancel(patientId, pending.appointmentId!, lang);
    return {
      reply: `${t("expired", lang)} ${fresh.reply}`, card: fresh.card, alternatives: fresh.alternatives,
      appointmentsChanged: false, outcome: "expired", language: lang,
      mode: pending.type === "BOOK" ? "book" : "reschedule", appointmentId: pending.appointmentId,
      pass: null,
      trace: trace(fresh.card ? "Waiting for your confirmation" : fresh.alternatives.length ? "Nearest free slots found" : "Done"),
    };
  }
  const doctor = doctorBySlug(pending.doctorSlug ?? "")!;
  if (pending.type !== "CANCEL") {
    const check = validateSlot({
      doctor, startAtUtc: pending.newStartAt!, patientId,
      excludeApptId: pending.type === "RESCHEDULE" ? pending.appointmentId : undefined,
    });
    if (!check.ok) {
      pending.state = "FAILED";
      updateCardState(pending.id, "failed");
      const r = rejectionResult(check, lang);
      return {
        reply: r.reply, card: null, alternatives: r.alternatives, appointmentsChanged: false,
        outcome: r.outcome, language: lang,
        mode: pending.type === "BOOK" ? "book" : "reschedule", appointmentId: pending.appointmentId,
        pass: null, trace: trace(r.alternatives.length ? "Nearest free slots found" : "Done"),
      };
    }
  }
  const now = new Date();
  let reply: string;
  let confirmedAppt: AppointmentRow | undefined;
  if (pending.type === "BOOK") {
    const appt: AppointmentRow = {
      id: newId("appt"), patientId, doctorSlug: doctor.slug, startAt: pending.newStartAt!,
      status: "BOOKED", forChild: pending.forChild, createdAt: now, updatedAt: now,
    };
    db.appointments.push(appt);
    confirmedAppt = appt;
    pending.appointmentId = appt.id;
    db.changes.push({ id: newId("change"), appointmentId: appt.id, action: "BOOKED", newStartAt: appt.startAt, byUserId: patientId, byRole: "PATIENT", createdAt: now });
    const pkt = utcToPkt(appt.startAt);
    reply = t("doneBook", lang, { doctor: doctor.name, dateLong: formatLong(pkt.dateStr), time: pkt.timeStr });
  } else {
    const appt = ownAppointment(patientId, pending.appointmentId!);
    if (!appt) {
      pending.state = "FAILED"; updateCardState(pending.id, "failed");
      return {
        ...base, reply: t("noneToChange", lang), appointmentsChanged: false, outcome: "need_info",
        pass: null, trace: trace("Done"),
      };
    }
    confirmedAppt = appt;
    const oldStartAt = appt.startAt;
    if (pending.type === "RESCHEDULE") {
      appt.startAt = pending.newStartAt!; appt.updatedAt = now;
      db.changes.push({ id: newId("change"), appointmentId: appt.id, action: "RESCHEDULED", oldStartAt, newStartAt: appt.startAt, byUserId: patientId, byRole: "PATIENT", createdAt: now });
      const pkt = utcToPkt(appt.startAt);
      reply = t("doneReschedule", lang, { doctor: doctor.name, dateLong: formatLong(pkt.dateStr), time: pkt.timeStr });
    } else {
      appt.status = "CANCELLED"; appt.updatedAt = now;
      db.changes.push({ id: newId("change"), appointmentId: appt.id, action: "CANCELLED", oldStartAt, byUserId: patientId, byRole: "PATIENT", createdAt: now });
      const pkt = utcToPkt(oldStartAt);
      reply = t("doneCancel", lang, { doctor: doctor.name, dateLong: formatLong(pkt.dateStr), time: pkt.timeStr });
    }
  }
  pending.state = "CONFIRMED";
  pending.resultReply = reply;
  // Pass for book/reschedule only; a confirmed cancel never issues one.
  const pass = pending.type !== "CANCEL" && confirmedAppt ? passDTO(confirmedAppt) : null;
  pending.resultPass = pass ?? undefined;
  updateCardState(pending.id, "confirmed");
  return { ...base, reply, appointmentsChanged: true, outcome: "ok", pass, trace: trace("Done — saved") };
}

export function declinePending(patientId: string, pendingId: string, lang: Lang): ChatResult {
  const pending = store().pendings.find((p) => p.id === pendingId && p.patientId === patientId);
  if (!pending) throw new ApiError(404, "PENDING_NOT_FOUND", "That request is no longer available.");
  if (pending.state === "OPEN") {
    pending.state = "DECLINED";
    updateCardState(pending.id, "declined");
  }
  return {
    reply: t("declined", lang), card: null, alternatives: [], appointmentsChanged: false,
    outcome: "ok", language: lang, pass: null, trace: ["Done"],
  };
}

export function latestOpenPending(patientId: string): PendingRow | undefined {
  return [...store().pendings]
    .filter((p) => p.patientId === patientId && p.state === "OPEN" && p.expiresAt.getTime() > Date.now())
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
}
export function upcomingAppointments(patientId: string): AppointmentRow[] {
  return store().appointments
    .filter((a) => a.patientId === patientId && a.status === "BOOKED" && a.startAt.getTime() > clinicNowUtc().getTime())
    .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());
}
