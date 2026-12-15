import { doctorBySlug, type DoctorDef } from "./constants";
import { formatLong, formatShort, utcToPkt } from "./clinic-date";
import { store, userById, type AppointmentRow, type ChangeLogRow, type PendingRow } from "./store";
import type { AppointmentDTO, CardDTO, DoctorDTO, HistoryEntry, PassDTO } from "./types";

export function doctorDTO(doc: DoctorDef): DoctorDTO {
  return {
    slug: doc.slug, name: doc.name, speciality: doc.speciality,
    workingDays: doc.workingDays, startMinute: doc.startMinute, endMinute: doc.endMinute, color: doc.color,
  };
}

/** Appointment pass for a confirmed booking; 30-minute slot, PKT labels. */
export function passDTO(a: AppointmentRow): PassDTO {
  const doc = doctorBySlug(a.doctorSlug)!;
  const pkt = utcToPkt(a.startAt);
  return {
    appointmentId: a.id, doctorSlug: a.doctorSlug, doctorName: doc.name, speciality: doc.speciality,
    patientName: userById(a.patientId)?.name ?? "Patient",
    dateLabel: formatLong(pkt.dateStr), dateShort: formatShort(pkt.dateStr), timeLabel: pkt.timeStr,
    startAtIso: a.startAt.toISOString(),
    endAtIso: new Date(a.startAt.getTime() + 30 * 60 * 1000).toISOString(),
    forChild: a.forChild || undefined,
  };
}

export function appointmentDTO(a: AppointmentRow, opts: { withPatient?: boolean } = {}): AppointmentDTO {
  const doc = doctorBySlug(a.doctorSlug)!;
  const pkt = utcToPkt(a.startAt);
  const last = [...store().changes].filter((c) => c.appointmentId === a.id)
    .sort((x, y) => y.createdAt.getTime() - x.createdAt.getTime())[0];
  return {
    id: a.id, doctorSlug: a.doctorSlug, doctorName: doc.name, speciality: doc.speciality,
    dateStr: pkt.dateStr, dateLabel: formatLong(pkt.dateStr), dateShort: formatShort(pkt.dateStr),
    timeLabel: pkt.timeStr, startAtIso: a.startAt.toISOString(), status: a.status,
    patientName: opts.withPatient ? userById(a.patientId)?.name : undefined,
    forChild: a.forChild || undefined,
    lastChange: last && last.action !== "BOOKED" ? {
      action: last.action,
      label: last.action === "RESCHEDULED" && last.oldStartAt
        ? `Rescheduled from ${formatShort(utcToPkt(last.oldStartAt).dateStr)} ${utcToPkt(last.oldStartAt).timeStr}`
        : last.action === "CANCELLED" ? "Cancelled" : "Booked",
      atIso: last.createdAt.toISOString(),
    } : undefined,
  };
}

export function cardDTO(p: PendingRow): CardDTO {
  const state = p.state === "OPEN"
    ? (p.expiresAt.getTime() < Date.now() ? "expired" : "pending")
    : p.state === "CONFIRMED" ? "confirmed" : p.state === "DECLINED" ? "declined" : "failed";
  const appt = p.appointmentId ? store().appointments.find((a) => a.id === p.appointmentId) : undefined;
  const docSlug = p.doctorSlug ?? appt?.doctorSlug ?? "";
  const doc = doctorBySlug(docSlug);
  const lines: { label: string; value: string }[] = [{ label: "Doctor", value: doc ? `${doc.name} (${doc.speciality})` : docSlug }];
  if (p.type === "RESCHEDULE" && appt && p.newStartAt) {
    const from = utcToPkt(appt.startAt), to = utcToPkt(p.newStartAt);
    lines.push({ label: "From", value: `${formatLong(from.dateStr)} at ${from.timeStr}` });
    lines.push({ label: "To", value: `${formatLong(to.dateStr)} at ${to.timeStr}` });
  } else {
    const when = p.type === "CANCEL" && appt ? appt.startAt : p.newStartAt;
    if (when) {
      const pkt = utcToPkt(when);
      lines.push({ label: "Date", value: formatLong(pkt.dateStr) });
      lines.push({ label: "Time", value: pkt.timeStr });
    }
  }
  return {
    pendingId: p.id,
    type: p.type === "BOOK" ? "book" : p.type === "RESCHEDULE" ? "reschedule" : "cancel",
    title: p.type === "BOOK" ? "Book appointment" : p.type === "RESCHEDULE" ? "Reschedule appointment" : "Cancel appointment",
    lines,
    note: docSlug === "amna" ? "Paediatric clinic: for children." : undefined,
    confirmLabel: p.type === "CANCEL" ? "Yes, cancel it" : "Confirm",
    cancelLabel: p.type === "CANCEL" ? "Keep it" : "Cancel",
    expiresAtIso: p.expiresAt.toISOString(), state,
  };
}

export function historyEntry(c: ChangeLogRow): HistoryEntry {
  const appt = store().appointments.find((a) => a.id === c.appointmentId);
  const doc = appt ? doctorBySlug(appt.doctorSlug) : undefined;
  const patientName = appt ? userById(appt.patientId)?.name ?? "Patient" : "Patient";
  const label = (d?: Date) => d ? `${formatShort(utcToPkt(d).dateStr)} ${utcToPkt(d).timeStr}` : undefined;
  const byLabel = c.byRole === "PATIENT" ? "by patient" : c.byRole === "RECEPTION" ? "by reception" : "by doctor";
  const text = c.action === "RESCHEDULED"
    ? `Rescheduled from ${label(c.oldStartAt)} → ${label(c.newStartAt)} ${byLabel} — ${patientName} with ${doc?.name}`
    : c.action === "CANCELLED"
      ? `Cancelled: ${patientName} with ${doc?.name}, ${label(c.oldStartAt)} (${byLabel})`
      : `Booked: ${patientName} with ${doc?.name}, ${label(c.newStartAt)} (${byLabel})`;
  return {
    id: c.id, action: c.action, appointmentId: c.appointmentId, patientName,
    doctorName: doc?.name ?? "", doctorSlug: appt?.doctorSlug ?? "",
    oldLabel: label(c.oldStartAt), newLabel: label(c.newStartAt), byLabel, text,
    createdAtIso: c.createdAt.toISOString(),
  };
}
