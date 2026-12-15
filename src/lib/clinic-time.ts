import type { DoctorDef } from "./constants";
import { minutesToTime, type DateHit } from "./clinic-date";

export type PartOfDay = "morning" | "afternoon" | "evening";
export interface TimeParse { timeStr?: string; partOfDay?: PartOfDay; sameTime?: boolean; ambiguous?: boolean }

export function partOfDayOf(timeStr: string): PartOfDay {
  const h = +timeStr.slice(0, 2);
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}

export function parseTimePhrase(
  text: string,
  opts: { doctor?: DoctorDef; existingTimeStr?: string; dateSpans?: DateHit[] } = {},
): TimeParse {
  let work = text.toLowerCase();
  for (const s of opts.dateSpans ?? []) work = work.slice(0, s.start) + " ".repeat(s.end - s.start) + work.slice(s.end);
  const out: TimeParse = {};
  if (/\b(same time|usi time|wohi time|wahi time)\b/.test(work)) out.sameTime = true;
  if (/\bnoon\b/.test(work)) { out.timeStr = "12:00"; return out; }
  if (/\b(morning|subah)\b/.test(work)) out.partOfDay = "morning";
  else if (/\b(afternoon|dopahar)\b/.test(work)) out.partOfDay = "afternoon";
  else if (/\b(evening|shaam)\b/.test(work)) out.partOfDay = "evening";

  const convert = (h: number, min: number, suffix?: string): string => {
    if (suffix === "am") return minutesToTime((h % 12) * 60 + min);
    if (suffix === "pm") return minutesToTime(((h % 12) + 12) * 60 + min);
    if (h > 12) return minutesToTime(h * 60 + min);
    const candidates = [h * 60 + min, (h + 12) * 60 + min];
    if (opts.doctor) {
      const inside = candidates.filter((c) => c >= opts.doctor!.startMinute && c <= opts.doctor!.endMinute - 30);
      if (inside.length === 1) return minutesToTime(inside[0]);
      if (inside.length === 2) { out.ambiguous = true; return minutesToTime(inside[0]); }
    }
    // No candidate inside doctor hours (or doctor unknown): PM for 1-7, AM for 8-12.
    return minutesToTime((h <= 7 ? h + 12 : h) * 60 + min);
  };

  let m = work.match(/(?:at|@)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm|baje|bje)?\b/);
  if (m) { out.timeStr = convert(+m[1], m[2] ? +m[2] : 0, m[3] === "am" || m[3] === "pm" ? m[3] : undefined); return out; }
  m = work.match(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/);
  if (m) { out.timeStr = convert(+m[1], +m[2], m[3]); return out; }
  m = work.match(/\b(\d{1,2})\s*(am|pm|baje|bje)\b/);
  if (m) { out.timeStr = convert(+m[1], 0, m[2] === "am" || m[2] === "pm" ? m[2] : undefined); return out; }
  // Lone integer 1-12 when it is the only number left ("Dr. Nadia Friday 11").
  const numbers = work.match(/\d+/g) ?? [];
  if (numbers.length === 1) {
    const n = +numbers[0];
    if (n >= 1 && n <= 12) out.timeStr = convert(n, 0);
  }
  return out;
}
