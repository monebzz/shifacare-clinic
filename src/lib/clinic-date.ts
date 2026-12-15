import { env } from "./env";

export const PKT_OFFSET_MS = 5 * 60 * 60 * 1000;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MONTH_LOOKUP: Record<string, number> = {};
MONTHS.forEach((m, i) => { MONTH_LOOKUP[m.toLowerCase()] = i + 1; MONTH_LOOKUP[m.slice(0, 3).toLowerCase()] = i + 1; });

export function pktToUtc(dateStr: string, timeStr: string): Date {
  const [y, m, d] = dateStr.split("-").map(Number);
  const [hh, mm] = timeStr.split(":").map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - PKT_OFFSET_MS);
}
export function utcToPkt(date: Date) {
  const s = new Date(date.getTime() + PKT_OFFSET_MS).toISOString();
  return { dateStr: s.slice(0, 10), timeStr: s.slice(11, 16), weekday: new Date(s.slice(0, 10) + "T00:00:00Z").getUTCDay() };
}
export const weekdayOf = (dateStr: string) => new Date(dateStr + "T00:00:00Z").getUTCDay();
export function addDays(dateStr: string, n: number) {
  const d = new Date(dateStr + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}
export const clinicToday = () => env.CLINIC_TODAY;
export const clinicNowUtc = () => pktToUtc(env.CLINIC_TODAY, "09:00");
export const formatLong = (ds: string) => `${DAYS[weekdayOf(ds)]} ${+ds.slice(8)} ${MONTHS[+ds.slice(5, 7) - 1]} ${ds.slice(0, 4)}`;
export const formatShort = (ds: string) => `${DAYS[weekdayOf(ds)].slice(0, 3)} ${+ds.slice(8)} ${MONTHS[+ds.slice(5, 7) - 1].slice(0, 3)}`;
export const formatClinicDateShort = () => `${formatShort(env.CLINIC_TODAY)} ${env.CLINIC_TODAY.slice(0, 4)}`;
export const weekdayName = (ds: string) => DAYS[weekdayOf(ds)];
export const minutesToTime = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export interface DateHit { dateStr: string; phrase: string; start: number; end: number }

const WEEKDAYS: [RegExp, number][] = [
  [/\b(monday|mon|peer|pir)\b/, 1],
  [/\b(tuesday|tues|tue|mangal|mangl)\b/, 2],
  [/\b(wednesday|wed|budhwar|budh)\b/, 3],
  [/\b(thursday|thurs|thur|thu|jumerat|jummerat|jumeraat)\b/, 4],
  [/\b(friday|fri|jumma|juma|jumah)\b/, 5],
  [/\b(saturday|sat|hafta)\b/, 6],
  [/\b(sunday|sun|itwaar|itwar|ittwar)\b/, 0],
];

function plainWeekday(today: string, wd: number) {
  let delta = (wd - weekdayOf(today) + 7) % 7; if (delta === 0) delta = 7; return addDays(today, delta);
}
function weekdayWithPrefix(today: string, wd: number, prefix?: string) {
  const plain = plainWeekday(today, wd);
  if (prefix === "next" || prefix === "agla" || prefix === "agle") {
    const weekStart = addDays(today, -((weekdayOf(today) + 6) % 7));
    const weekEnd = addDays(weekStart, 6);
    return plain <= weekEnd ? addDays(plain, 7) : plain;
  }
  return plain;
}

export function extractDates(text: string): DateHit[] {
  const today = clinicToday();
  let work = text.toLowerCase();
  const hits: DateHit[] = [];
  const take = (start: number, end: number, dateStr: string) => {
    hits.push({ dateStr, phrase: text.slice(start, end), start, end });
    work = work.slice(0, start) + " ".repeat(end - start) + work.slice(end);
  };
  const scan = (re: RegExp, toDate: (m: RegExpExecArray) => string | null) => {
    let m: RegExpExecArray | null;
    const r = new RegExp(re.source, "g");
    while ((m = r.exec(work))) {
      const ds = toDate(m);
      if (ds) take(m.index, m.index + m[0].length, ds);
      if (m[0].length === 0) r.lastIndex++;
    }
  };
  const ymd = (y: number, mo: number, d: number) =>
    mo >= 1 && mo <= 12 && d >= 1 && d <= 31 ? `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}` : null;

  // 1. explicit dates
  scan(/\b(\d{1,2})(?:st|nd|rd|th)?\s+(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)(?:\s+(\d{4}))?\b/,
    (m) => ymd(m[3] ? +m[3] : 2026, MONTH_LOOKUP[m[2]], +m[1]));
  scan(/\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|oct|nov|dec)\s+(\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(\d{4}))?\b/,
    (m) => ymd(m[3] ? +m[3] : 2026, MONTH_LOOKUP[m[1]], +m[2]));
  scan(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/, (m) => ymd(m[3] ? +m[3] : 2026, +m[2], +m[1]));
  // 2-4. relative phrases (longest first, spans blanked)
  scan(/\b(day after tomorrow|parsoon|parson)\b/, () => addDays(today, 2));
  scan(/\b(tomorrow|kal)\b/, () => addDays(today, 1));
  scan(/\b(today|aaj|aj)\b/, () => today);
  // 5. next week, only when no weekday word present
  if (!WEEKDAYS.some(([re]) => re.test(work))) {
    scan(/\b(next week|agle hafte|agla hafta)\b/, () => addDays(today, 7));
  } else {
    scan(/\b(agle hafte|agla hafta)\b/, () => addDays(today, 7));
  }
  // 6. weekday words with optional prefix
  for (const [re, wd] of WEEKDAYS) {
    const withPrefix = new RegExp(`\\b(next|this|agla|agle)\\s+${re.source.replace(/^\\b|\\b$/g, "")}`, "g");
    let m: RegExpExecArray | null;
    while ((m = withPrefix.exec(work))) {
      take(m.index, m.index + m[0].length, weekdayWithPrefix(today, wd, m[1]));
    }
    scan(re, () => weekdayWithPrefix(today, wd));
  }
  return hits.sort((a, b) => a.start - b.start);
}

export function resolveDatePhrase(text: string): DateHit | undefined {
  const hits = extractDates(text);
  return hits[hits.length - 1];
}
