import { doctorBySlug } from "./constants";
import { formatLong, formatShort, pktToUtc, utcToPkt } from "./clinic-date";
import { freeSlots, nearestAlternatives, toAlternative } from "./schedule";
import {
  confirmPending, declinePending, latestOpenPending, proposeBook, proposeCancel,
  proposeReschedule, rejectionResult, upcomingAppointments, validateSlot, type ProposalResult,
} from "./booking";
import { minutesToTime } from "./clinic-date";
import { checkGuards } from "./guards";
import { parseIntent, type Parsed } from "./parser";
import { aiExtract, mapExtracted } from "./ai";
import { t, type Lang } from "./templates";
import { newId, store, userById, type AppointmentRow, type Draft } from "./store";
import type { AlternativeDTO, ChatResult } from "./types";

type Emit = (stageText: string) => void;

function listReply(appointments: AppointmentRow[], lang: Lang, headerKey: "listHeader" | "privacy"): string {
  if (!appointments.length) {
    return headerKey === "privacy" ? `${t("privacy", lang)} ${t("noAppointments", lang)}` : t("noAppointments", lang);
  }
  const lines = appointments.map((a) => {
    const doc = doctorBySlug(a.doctorSlug)!;
    const pkt = utcToPkt(a.startAt);
    return `• ${doc.name} (${doc.speciality}) — ${formatLong(pkt.dateStr)} at ${pkt.timeStr}`;
  });
  return `${t(headerKey, lang)}\n${lines.join("\n")}`;
}

function resolveTarget(
  appointments: AppointmentRow[], parsed: Parsed,
): { appt?: AppointmentRow; ask?: boolean } {
  if (!appointments.length) return {};
  if (appointments.length === 1) return { appt: appointments[0] };
  const byDoctor = parsed.doctorSlug ? appointments.filter((a) => a.doctorSlug === parsed.doctorSlug) : [];
  if (byDoctor.length === 1) return { appt: byDoctor[0] };
  const byOldDate = parsed.oldDateStr
    ? appointments.filter((a) => utcToPkt(a.startAt).dateStr === parsed.oldDateStr) : [];
  if (byOldDate.length === 1) return { appt: byOldDate[0] };
  return { ask: true };
}

export async function handleMessage(patientId: string, text: string, emit: Emit): Promise<ChatResult> {
  const db = store();
  const patient = userById(patientId);
  const appointments = upcomingAppointments(patientId);
  const draft: Draft = db.drafts.get(patientId) ?? {};
  const lastAlternatives = (draft.lastAlternatives ?? []) as AlternativeDTO[];

  let parsed = parseIntent(text, { appointments, hasPending: !!latestOpenPending(patientId), lastAlternatives });
  const lang: Lang = parsed.language;
  db.messages.push({
    id: newId("msg"), patientId, role: "user", content: text, language: lang, createdAt: new Date(),
  });

  // Live trace: every stage emitted is also collected (ellipsis stripped,
  // consecutive duplicates dropped) and persisted with the reply.
  const trace: string[] = [];
  const pushTrace = (step: string) => {
    const clean = step.replace(/…+$/, "").replace(/\.{3}$/, "").trim();
    if (clean && trace[trace.length - 1] !== clean) trace.push(clean);
  };
  const stage = (text: string) => { pushTrace(text); emit(text); };

  const finish = (result: ChatResult, pendingId?: string): ChatResult => {
    pushTrace(
      result.kind === "emergency" ? "Emergency — no booking made"
        : result.card ? "Waiting for your confirmation"
          : result.appointmentsChanged ? "Done — saved"
            : result.alternatives.length ? "Nearest free slots found" : "Done",
    );
    result.trace = [...trace];
    db.messages.push({
      id: newId("msg"), patientId, role: "assistant", content: result.reply, language: result.language,
      meta: {
        card: result.card ?? undefined, alternatives: result.alternatives,
        cardState: result.card?.state, mode: result.mode, appointmentId: result.appointmentId,
        kind: result.kind, trace: result.trace, pass: result.pass ?? undefined,
      },
      pendingId: pendingId ?? result.card?.pendingId, createdAt: new Date(),
    });
    return result;
  };
  const simple = (reply: string, outcome: ChatResult["outcome"] = "ok"): ChatResult => ({
    reply, card: null, alternatives: [], appointmentsChanged: false, outcome, language: lang,
  });
  const emergency = (): ChatResult => ({ ...simple(t("emergency", lang), "guard"), kind: "emergency", pass: null });
  const fromProposal = (p: ProposalResult, mode?: "book" | "reschedule", appointmentId?: string): ChatResult => {
    if (p.alternatives.length) {
      db.drafts.set(patientId, { ...draft, intent: mode, mode, appointmentId, lastAlternatives: p.alternatives, updatedAt: Date.now() });
    } else if (p.card) {
      db.drafts.delete(patientId);
    }
    return finish({
      reply: p.reply, card: p.card, alternatives: p.alternatives, appointmentsChanged: false,
      outcome: p.outcome, language: lang, mode, appointmentId,
    }, p.pendingId);
  };

  // Guards first, always.
  const guard = checkGuards(text);
  if (guard === "emergency") return finish(emergency());
  if (guard === "privacy") return finish(simple(listReply(appointments, lang, "privacy"), "guard"));
  if (guard === "medical") return finish(simple(t("medical", lang), "guard"));

  // Pending confirm/decline never needs AI.
  const pending = latestOpenPending(patientId);
  if (pending && parsed.intent === "confirm") {
    stage("Confirming your appointment…");
    const result = confirmPending(patientId, pending.id, lang);
    db.drafts.delete(patientId);
    return finish(result);
  }
  if (pending && parsed.intent === "decline") {
    stage("Understood: decline");
    const result = declinePending(patientId, pending.id, lang);
    db.drafts.delete(patientId);
    return finish(result);
  }

  stage("Understanding your request…");

  // Merge draft: a bare answer fills the missing field.
  const draftFresh = draft.updatedAt && Date.now() - draft.updatedAt < 15 * 60 * 1000;
  if (draftFresh && draft.intent && (parsed.intent === "unknown" || parsed.intent === draft.intent)) {
    parsed = {
      ...parsed,
      intent: (draft.intent as Parsed["intent"]) ?? parsed.intent,
      doctorSlug: parsed.doctorSlug ?? draft.doctorSlug,
      dateStr: parsed.dateStr ?? draft.dateStr,
      oldDateStr: parsed.oldDateStr ?? draft.oldDateStr,
      timeStr: parsed.timeStr ?? draft.timeStr,
      partOfDay: parsed.partOfDay ?? (draft.partOfDay as Parsed["partOfDay"]),
      confidence: "medium",
    };
  }

  if (parsed.confidence === "low") {
    stage("Understanding your request with the AI assistant…");
    const extracted = await aiExtract(text, appointments);
    if (extracted) {
      const mapped = mapExtracted(extracted, appointments);
      if ("guard" in mapped) {
        if (mapped.guard === "emergency") return finish(emergency());
        if (mapped.guard === "privacy") return finish(simple(listReply(appointments, lang, "privacy"), "guard"));
        return finish(simple(t("medical", lang), "guard"));
      }
      if (mapped.intent !== "unknown") parsed = { ...mapped, language: lang };
    }
  }

  const saveDraft = (extra: Partial<Draft>) =>
    db.drafts.set(patientId, {
      intent: parsed.intent, doctorSlug: parsed.doctorSlug, dateStr: parsed.dateStr,
      oldDateStr: parsed.oldDateStr, timeStr: parsed.timeStr, partOfDay: parsed.partOfDay,
      lastAlternatives: draft.lastAlternatives, updatedAt: Date.now(), ...extra,
    });

  const understood: Partial<Record<Parsed["intent"], string>> = {
    book: "Understood: book appointment",
    reschedule: "Understood: reschedule",
    cancel: "Understood: cancel appointment",
    list: "Understood: show my appointments",
  };
  if (understood[parsed.intent]) stage(understood[parsed.intent]!);

  switch (parsed.intent) {
    case "greeting":
      return finish(simple(t("greeting", lang, { name: patient?.name.split(" ")[0] ?? "" })));
    case "help":
      return finish(simple(t("help", lang)));
    case "list": {
      stage("Fetching your appointments…");
      return finish(simple(listReply(appointments, lang, "listHeader")));
    }
    case "pick_alternative": {
      const ordinal = text.toLowerCase().match(/\b(first|second|third|1st|2nd|3rd)\b/);
      const idx = ordinal ? ["first", "1st"].includes(ordinal[1]) ? 0 : ["second", "2nd"].includes(ordinal[1]) ? 1 : 2 : -1;
      const alt = idx >= 0 ? lastAlternatives[idx]
        : lastAlternatives.find((a) => a.timeLabel === parsed.timeStr) ?? lastAlternatives[0];
      if (!alt) return finish(simple(t("parserFallback", lang), "need_info"));
      const doctor = doctorBySlug(alt.doctorSlug)!;
      stage(`Checking ${doctor.name}'s availability on ${formatLong(alt.dateStr)}…`);
      const startAt = pktToUtc(alt.dateStr, alt.timeLabel);
      if (draft.mode === "reschedule" && draft.appointmentId) {
        return fromProposal(proposeReschedule(patientId, draft.appointmentId, startAt, lang), "reschedule", draft.appointmentId);
      }
      return fromProposal(proposeBook(patientId, doctor, startAt, lang), "book");
    }
    case "book": {
      if (!parsed.doctorSlug) { saveDraft({ mode: "book" }); return finish(simple(t("askDoctor", lang), "need_info")); }
      const doctor = doctorBySlug(parsed.doctorSlug)!;
      if (!parsed.dateStr) { saveDraft({ mode: "book" }); return finish(simple(t("askDate", lang), "need_info")); }
      stage(`Checking ${doctor.name}'s availability on ${formatLong(parsed.dateStr)}…`);
      if (!parsed.timeStr) {
        // Surface date-level rejections (closed / off-day / past) before asking for a time.
        const probe = validateSlot({ doctor, startAtUtc: pktToUtc(parsed.dateStr, minutesToTime(doctor.startMinute)), patientId });
        if (!probe.ok && ["WEEKEND_CLOSED", "DOCTOR_OFF_DAY", "IN_PAST"].includes(probe.code)) {
          return fromProposal(rejectionResult(probe, lang), "book");
        }
        let free = freeSlots(doctor, parsed.dateStr, { patientId });
        if (parsed.partOfDay) free = free.filter((s) => {
          const h = +s.timeStr.slice(0, 2);
          return parsed.partOfDay === "morning" ? h < 12 : parsed.partOfDay === "afternoon" ? h >= 12 && h < 17 : h >= 17;
        });
        const alternatives = free.length
          ? free.slice(0, 6).map((s) => toAlternative(doctor, s))
          : nearestAlternatives(doctor, pktToUtc(parsed.dateStr, "11:00"), { patientId, partOfDay: parsed.partOfDay });
        saveDraft({ mode: "book", lastAlternatives: alternatives });
        return finish({
          reply: t("askTime", lang, { doctor: doctor.name, dateLong: formatLong(parsed.dateStr) }),
          card: null, alternatives, appointmentsChanged: false, outcome: "need_info", language: lang, mode: "book",
        });
      }
      stage("Preparing your confirmation…");
      return fromProposal(proposeBook(patientId, doctor, pktToUtc(parsed.dateStr, parsed.timeStr), lang, { forChild: parsed.forChild }), "book");
    }
    case "reschedule": {
      const { appt, ask } = resolveTarget(appointments, parsed);
      if (!appt && !ask) return finish(simple(t("noneToChange", lang), "need_info"));
      if (ask || !appt) {
        saveDraft({ mode: "reschedule" });
        return finish(simple(`${t("askWhich", lang)}\n${listReply(appointments, lang, "listHeader")}`, "need_info"));
      }
      const doctor = doctorBySlug(appt.doctorSlug)!;
      if (!parsed.dateStr && !parsed.partOfDay) {
        saveDraft({ mode: "reschedule", appointmentId: appt.id });
        return finish(simple(t("askDate", lang), "need_info"));
      }
      const existingPkt = utcToPkt(appt.startAt);
      const dateStr = parsed.dateStr ?? existingPkt.dateStr;
      stage(`Checking ${doctor.name}'s availability on ${formatLong(dateStr)}…`);
      if (!parsed.timeStr && parsed.partOfDay) {
        const alternatives = nearestAlternatives(doctor, pktToUtc(dateStr, existingPkt.timeStr), {
          excludeApptId: appt.id, patientId, partOfDay: parsed.partOfDay, count: 6,
        }).filter((a) => a.dateStr === dateStr);
        const shown = alternatives.length ? alternatives
          : nearestAlternatives(doctor, pktToUtc(dateStr, existingPkt.timeStr), { excludeApptId: appt.id, patientId, partOfDay: parsed.partOfDay });
        saveDraft({ mode: "reschedule", appointmentId: appt.id, dateStr, lastAlternatives: shown });
        return finish({
          reply: t("askTime", lang, { doctor: doctor.name, dateLong: formatLong(dateStr) }),
          card: null, alternatives: shown, appointmentsChanged: false, outcome: "need_info",
          language: lang, mode: "reschedule", appointmentId: appt.id,
        });
      }
      const timeStr = parsed.timeStr ?? existingPkt.timeStr;
      stage("Preparing your confirmation…");
      return fromProposal(proposeReschedule(patientId, appt.id, pktToUtc(dateStr, timeStr), lang), "reschedule", appt.id);
    }
    case "cancel": {
      const { appt, ask } = resolveTarget(appointments, parsed);
      if (!appt && !ask) return finish(simple(t("noneToChange", lang), "need_info"));
      if (ask || !appt) {
        saveDraft({});
        return finish(simple(`${t("askWhich", lang)}\n${listReply(appointments, lang, "listHeader")}`, "need_info"));
      }
      stage("Preparing your confirmation…");
      return fromProposal(proposeCancel(patientId, appt.id, lang), "reschedule", appt.id);
    }
    default:
      return finish(simple(t("parserFallback", lang), "need_info"));
  }
}

export { formatShort };
