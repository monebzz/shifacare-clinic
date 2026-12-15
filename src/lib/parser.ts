import { doctorBySlug } from "./constants";
import { extractDates, utcToPkt } from "./clinic-date";
import { parseTimePhrase, type PartOfDay } from "./clinic-time";
import { doctorFromText } from "./schedule";
import type { AppointmentRow } from "./store";
import type { AlternativeDTO } from "./types";
import type { Lang } from "./templates";

export type Intent = "book" | "reschedule" | "cancel" | "list" | "confirm" | "decline" | "pick_alternative" | "greeting" | "help" | "unknown";
export interface Parsed {
  intent: Intent; doctorSlug?: string; dateStr?: string; oldDateStr?: string; timeStr?: string;
  partOfDay?: PartOfDay; sameTime?: boolean; forChild?: boolean;
  language: Lang; confidence: "high" | "medium" | "low";
}

const URDU_WORDS = ["kar do", "karo", "chahiye", "mujhe", "meri", "mera", "hai", "hoon", "nahi", "haan", "parson", "kal", "aaj", "baje", "par", "ko", "ka", "ki", "ke", "dikhao", "rehne", "theek", "shukriya", "jumma", "mangal", "budh", "peer", "jumerat"];
export function detectLanguage(text: string): Lang {
  if (/[؀-ۿ]/.test(text)) return "ur";
  const lower = ` ${text.toLowerCase()} `;
  const hits = URDU_WORDS.filter((w) => lower.includes(` ${w} `) || lower.includes(` ${w},`)).length;
  return hits >= 2 ? "ur" : "en";
}

const CONFIRM = /^(yes|yeah|yep|ok|okay|confirm|sure|go ahead|done|haan|han|ji|ji haan|theek hai|thik hai|kar do|kardo)[.!]?$/i;
const DECLINE = /^(no|nope|nah|leave it|cancel that|never mind|nevermind|nahi|nahin|nhi|rehne do|rehnay do|mat karo)[.!]?$/i;
const RESCHEDULE = /\b(reschedule|move|shift|change|postpone|push|re-?book|tabdeel|badal)\b|\b(aage|peeche)\s+kar\b/i;
const CANCEL = /\b(cancel|khatam|mansookh)\b|\bhata\s+do\b/i;
const BOOK = /\b(book|slot|schedule|visit|check ?up)\b|\bappointment\s+(chahiye|lena)\b|\bmilna\s+hai\b|\bsee\s+(a|the)\s+doctor\b/i;
const LIST = /\b(my appointments|upcoming|meri appointment|appointments dikhao|list)\b|\bshow\s+(me\s+)?my\b/i;
const GREETING = /^(hi|hello|salam|assalam|aoa)\b/i;
const HELP = /\b(help|what can you do|kya kar sakte)\b/i;

export function parseIntent(
  text: string,
  ctx: { appointments: AppointmentRow[]; hasPending: boolean; lastAlternatives?: AlternativeDTO[] },
): Parsed {
  const language = detectLanguage(text);
  const trimmed = text.trim();
  const base: Parsed = { intent: "unknown", language, confidence: "low" };
  if (ctx.hasPending && CONFIRM.test(trimmed)) return { ...base, intent: "confirm", confidence: "high" };
  if (ctx.hasPending && (DECLINE.test(trimmed) || /^cancel[.!]?$/i.test(trimmed))) return { ...base, intent: "decline", confidence: "high" };

  const dates = extractDates(text);
  const doctorSlug = doctorFromText(text);
  const doctor = doctorSlug ? doctorBySlug(doctorSlug) : undefined;
  const existing = ctx.appointments[0];
  const time = parseTimePhrase(text, {
    doctor: doctor ?? (existing ? doctorBySlug(existing.doctorSlug) : undefined),
    dateSpans: dates,
  });
  const fields: Partial<Parsed> = {
    doctorSlug,
    dateStr: dates.length ? dates[dates.length - 1].dateStr : undefined,
    oldDateStr: dates.length >= 2 ? dates[0].dateStr : undefined,
    timeStr: time.sameTime && existing ? utcToPkt(existing.startAt).timeStr : time.timeStr,
    partOfDay: time.partOfDay, sameTime: time.sameTime,
    forChild: doctorSlug === "amna" || undefined,
  };

  // Picking an offered alternative by time or ordinal.
  if (ctx.lastAlternatives?.length) {
    const ordinal = trimmed.match(/\b(first|second|third|1st|2nd|3rd)\b/i);
    if (ordinal || (/^\d{1,2}(:\d{2})?\s*(am|pm)?\s*(is fine|please|theek hai)?[.!]?$/i.test(trimmed) && time.timeStr)) {
      return { ...base, ...fields, intent: "pick_alternative", confidence: "high" };
    }
  }
  if (LIST.test(text)) return { ...base, ...fields, intent: "list", confidence: "high" };
  // "parson busy hoon, Friday kar do": two dates + an existing appointment = reschedule.
  if (dates.length >= 2 && ctx.appointments.length && !BOOK.test(text)) {
    return { ...base, ...fields, intent: "reschedule", confidence: "high" };
  }
  if (RESCHEDULE.test(text)) {
    const resolvable = ctx.appointments.length >= 1;
    const confidence = resolvable && (fields.dateStr || fields.partOfDay) ? "high" : "medium";
    return { ...base, ...fields, intent: "reschedule", confidence };
  }
  if (CANCEL.test(text)) {
    return { ...base, ...fields, intent: "cancel", confidence: ctx.appointments.length ? "high" : "medium" };
  }
  if (BOOK.test(text) || (doctorSlug && fields.dateStr)) {
    const confidence = doctorSlug && fields.dateStr && fields.timeStr ? "high" : "medium";
    return { ...base, ...fields, intent: "book", confidence };
  }
  if (GREETING.test(trimmed) && trimmed.length < 30) return { ...base, intent: "greeting", confidence: "high" };
  if (HELP.test(text)) return { ...base, intent: "help", confidence: "high" };
  // A bare date/time/doctor answer fills a draft; the engine decides.
  if (fields.dateStr || fields.timeStr || doctorSlug) return { ...base, ...fields, intent: "unknown", confidence: "medium" };
  return base;
}
