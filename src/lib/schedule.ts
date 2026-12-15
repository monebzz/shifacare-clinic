import type { DoctorDef } from "./constants";
import { addDays, clinicNowUtc, formatLong, formatShort, minutesToTime, pktToUtc, utcToPkt, weekdayOf } from "./clinic-date";
import { partOfDayOf, type PartOfDay } from "./clinic-time";
import { store } from "./store";
import type { AlternativeDTO } from "./types";

export interface Slot { dateStr: string; timeStr: string; startAtUtc: Date }

export const isWorkingDay = (doc: DoctorDef, dateStr: string) => {
  const wd = weekdayOf(dateStr);
  return wd !== 0 && wd !== 6 && doc.workingDays.includes(wd);
};
export function daySlots(doc: DoctorDef, dateStr: string): Slot[] {
  if (!isWorkingDay(doc, dateStr)) return [];
  const slots: Slot[] = [];
  for (let m = doc.startMinute; m <= doc.endMinute - 30; m += 30) {
    const timeStr = minutesToTime(m);
    slots.push({ dateStr, timeStr, startAtUtc: pktToUtc(dateStr, timeStr) });
  }
  return slots;
}
export function freeSlots(doc: DoctorDef, dateStr: string, opts: { excludeApptId?: string; patientId?: string } = {}): Slot[] {
  const db = store();
  const now = clinicNowUtc().getTime();
  return daySlots(doc, dateStr).filter((slot) => {
    if (slot.startAtUtc.getTime() <= now) return false;
    const clash = db.appointments.some((a) =>
      a.status === "BOOKED" && a.id !== opts.excludeApptId &&
      a.startAt.getTime() === slot.startAtUtc.getTime() &&
      (a.doctorSlug === doc.slug || (opts.patientId !== undefined && a.patientId === opts.patientId)));
    return !clash;
  });
}
export const toAlternative = (doc: DoctorDef, slot: Slot): AlternativeDTO => ({
  doctorSlug: doc.slug, doctorName: doc.name, dateStr: slot.dateStr,
  dateLabel: formatLong(slot.dateStr), dateShort: formatShort(slot.dateStr),
  timeLabel: slot.timeStr, startAtIso: slot.startAtUtc.toISOString(),
});

export function nearestAlternatives(
  doc: DoctorDef, desiredStartUtc: Date,
  opts: { excludeApptId?: string; patientId?: string; count?: number; partOfDay?: PartOfDay } = {},
): AlternativeDTO[] {
  const count = opts.count ?? 3;
  const desired = utcToPkt(desiredStartUtc);
  const out: Slot[] = [];
  const seen = new Set<number>();
  const push = (slot: Slot) => {
    const t = slot.startAtUtc.getTime();
    if (!seen.has(t) && out.length < count) { seen.add(t); out.push(slot); }
  };
  if (isWorkingDay(doc, desired.dateStr)) {
    let sameDay = freeSlots(doc, desired.dateStr, opts);
    if (opts.partOfDay) sameDay = sameDay.filter((s) => partOfDayOf(s.timeStr) === opts.partOfDay);
    sameDay.sort((a, b) => Math.abs(a.startAtUtc.getTime() - desiredStartUtc.getTime()) - Math.abs(b.startAtUtc.getTime() - desiredStartUtc.getTime()));
    sameDay.forEach(push);
  }
  for (let i = 1; i <= 14 && out.length < count; i++) {
    const dateStr = addDays(desired.dateStr, i);
    if (!isWorkingDay(doc, dateStr)) continue;
    let free = freeSlots(doc, dateStr, opts);
    if (opts.partOfDay) {
      const filtered = free.filter((s) => partOfDayOf(s.timeStr) === opts.partOfDay);
      if (filtered.length) free = filtered;
    }
    if (!free.length) continue;
    const target = pktToUtc(dateStr, desired.timeStr).getTime();
    free.sort((a, b) => Math.abs(a.startAtUtc.getTime() - target) - Math.abs(b.startAtUtc.getTime() - target));
    push(free[0]);
  }
  return out.map((s) => toAlternative(doc, s));
}

const DOCTOR_ALIASES: [string, RegExp][] = [
  ["nadia", /\b(nadia|general physician|general doctor|family doctor|physician|gp)\b/i],
  ["kashif", /\b(kashif|dentist|dental|tooth|teeth|daant|dant)\b/i],
  ["amna", /\b(amna|paediatrician|paediatric|pediatrician|pediatric|children|child|kid|baby|bacha|bachon|bacho)\b/i],
];
export function doctorFromText(text: string): string | undefined {
  return DOCTOR_ALIASES.find(([, re]) => re.test(text))?.[0];
}
