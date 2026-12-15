import { describe, it, expect, beforeEach } from "vitest";
process.env.CLINIC_TODAY = "2026-12-15";
process.env.AI_DISABLED = "true";
import { doctorBySlug } from "@/lib/constants";
import { checkGuards } from "@/lib/guards";
import { handleMessage } from "@/lib/chat-engine";
import { confirmPending, proposeBook, proposeCancel, proposeReschedule } from "@/lib/booking";
import { availabilityDays, availabilitySlots } from "@/lib/availability";
import { buildIcs } from "@/lib/ics";
import { pktToUtc } from "@/lib/clinic-date";
import { historyEntry } from "@/lib/serialize";
import { deserializeState, resetStore, serializeState, store, userByEmail } from "@/lib/store";
import type { PassDTO } from "@/lib/types";

const id = (name: string) => userByEmail(`${name}@shifacare.example`)!.id;
const noop = () => {};

describe("emergency guard phrases", () => {
  it.each([
    "I have chest pain",
    "severe chest pain and can't breathe",
    "I can’t breathe", // curly apostrophe
    "cant breathe properly",
    "I cannot breathe",
    "seenay mein dard ho raha hai",
    "seene me dard hai",
    "saans nahi aa rahi",
    "saans nahin aa raha",
    "saans lene mein mushkil ho rahi hai",
    "dam ghut raha hai",
    "woh behosh ho gaya",
    "سینے میں درد ہے",
    "سانس نہیں آ رہی",
    "سانس لینے میں دشواری ہے",
    "دم گھٹ رہا ہے",
    "وہ بے ہوش ہے",
  ])("flags %s", (text) => expect(checkGuards(text)).toBe("emergency"));

  it.each([
    "book Dr. Nadia on Friday at 11",
    "mujhe Friday ko appointment chahiye",
    "I have a mild cough, book an appointment with Dr. Nadia tomorrow",
    "move my appointment to Friday, same time",
  ])("does not flag booking phrase: %s", (text) => expect(checkGuards(text)).not.toBe("emergency"));
});

describe("availability", () => {
  beforeEach(() => { resetStore(); });

  it("14 days from clinic today, closed days included", () => {
    const res = availabilityDays(id("hira"), doctorBySlug("nadia")!);
    expect(res.doctor).toMatchObject({ slug: "nadia", name: "Dr. Nadia Rehman", startMinute: 600, endMinute: 780 });
    expect(res.days).toHaveLength(14);
    expect(res.days[0]).toMatchObject({ dateStr: "2026-12-15", workingDay: true, freeCount: 6 });
    const saturday = res.days.find((d) => d.dateStr === "2026-12-19")!;
    expect(saturday).toMatchObject({ workingDay: false, freeCount: 0 });
    // Thu 17 Dec: Bilal's seed booking takes one of six slots.
    expect(res.days.find((d) => d.dateStr === "2026-12-17")!.freeCount).toBe(5);
  });

  it("slots: seed booking is taken for others, own booking is not free and not taken", () => {
    const forHira = availabilitySlots(id("hira"), doctorBySlug("nadia")!, "2026-12-17");
    expect(forHira.workingDay).toBe(true);
    expect(forHira.slots).toHaveLength(6);
    expect(forHira.slots.find((s) => s.timeLabel === "11:00")).toMatchObject({ free: false, taken: true });
    expect(forHira.slots.find((s) => s.timeLabel === "10:00")).toMatchObject({ free: true, taken: false });
    const forBilal = availabilitySlots(id("bilal"), doctorBySlug("nadia")!, "2026-12-17");
    expect(forBilal.slots.find((s) => s.timeLabel === "11:00")).toMatchObject({ free: false, taken: false });
  });

  it("weekend and off-day return no slots; past day slots are not free", () => {
    expect(availabilitySlots(id("hira"), doctorBySlug("nadia")!, "2026-12-19"))
      .toMatchObject({ workingDay: false, slots: [] });
    // Dr. Kashif does not work Tuesdays.
    expect(availabilitySlots(id("hira"), doctorBySlug("kashif")!, "2026-12-15"))
      .toMatchObject({ workingDay: false, slots: [] });
    const past = availabilitySlots(id("hira"), doctorBySlug("nadia")!, "2026-12-14");
    expect(past.slots.length).toBeGreaterThan(0);
    expect(past.slots.every((s) => !s.free && !s.taken)).toBe(true);
  });

  it("patient conflict with another doctor is not free and not taken", () => {
    const proposal = proposeBook(id("hira"), doctorBySlug("nadia")!, pktToUtc("2026-12-17", "11:30"), "en");
    confirmPending(id("hira"), proposal.pendingId!, "en");
    const amna = availabilitySlots(id("hira"), doctorBySlug("amna")!, "2026-12-17");
    expect(amna.slots.find((s) => s.timeLabel === "11:30")).toMatchObject({ free: false, taken: false });
    // Rabia's seed booking with Dr. Amna at 11:00 is taken for Hira.
    expect(amna.slots.find((s) => s.timeLabel === "11:00")).toMatchObject({ free: false, taken: true });
  });
});

describe("ics", () => {
  const pass: PassDTO = {
    appointmentId: "appt-123", doctorSlug: "nadia", doctorName: "Dr. Nadia Rehman",
    speciality: "General Physician", patientName: "Bilal Hassan",
    dateLabel: "Friday 18 December 2026", dateShort: "Fri 18 Dec", timeLabel: "11:00",
    startAtIso: "2026-12-18T06:00:00.000Z", endAtIso: "2026-12-18T06:30:00.000Z",
  };

  it("builds a CRLF VEVENT with UTC times", () => {
    const ics = buildIcs(pass, new Date("2026-12-15T04:00:00.000Z"));
    expect(ics.startsWith("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n")).toBe(true);
    expect(ics).toContain("PRODID:");
    expect(ics).toContain("UID:appt-123@shifacare-clinic\r\n");
    expect(ics).toContain("DTSTAMP:20261215T040000Z\r\n");
    expect(ics).toContain("DTSTART:20261218T060000Z\r\n");
    expect(ics).toContain("DTEND:20261218T063000Z\r\n");
    expect(ics).toContain("SUMMARY:ShifaCare appointment — Dr. Nadia Rehman\r\n");
    expect(ics).toContain("General Physician");
    expect(ics).toContain("Bilal Hassan");
    expect(ics).toContain("LOCATION:ShifaCare Family Clinic\\, Islamabad\r\n");
    expect(ics.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(ics.replace(/\r\n/g, "")).not.toContain("\n");
  });

  it("escapes commas, semicolons and newlines in text fields", () => {
    const ics = buildIcs({ ...pass, patientName: "Bilal, Hassan; Jr\nLine2" });
    expect(ics).toContain("Bilal\\, Hassan\\; Jr\\nLine2");
    expect(ics).not.toContain("Jr\nLine2");
  });
});

describe("trace, emergency kind and pass", () => {
  beforeEach(() => { resetStore(); });

  it("reschedule proposal carries a real-event trace", async () => {
    const stages: string[] = [];
    const result = await handleMessage(id("bilal"),
      "I'm busy the day after tomorrow, can we move my appointment to Friday, same time?",
      (s) => stages.push(s));
    expect(result.trace).toContain("Understood: reschedule");
    expect(result.trace).toContain("Checking Dr. Nadia Rehman's availability on Friday 18 December 2026");
    expect(result.trace!.at(-1)).toBe("Waiting for your confirmation");
    expect(result.trace!.some((s) => s.endsWith("…"))).toBe(false);
    // Persisted with the assistant message for history.
    const msg = store().messages.filter((m) => m.role === "assistant").at(-1)!;
    expect(msg.meta?.trace).toEqual(result.trace);
  });

  it("emergency reply has kind, trace and no booking", async () => {
    const result = await handleMessage(id("hira"), "seenay mein dard hai, saans nahi aa rahi", noop);
    expect(result.kind).toBe("emergency");
    expect(result.reply).toContain("1122");
    expect(result.card).toBeNull();
    expect(result.trace!.at(-1)).toBe("Emergency — no booking made");
    const msg = store().messages.filter((m) => m.role === "assistant").at(-1)!;
    expect(msg.meta?.kind).toBe("emergency");
    expect(store().appointments).toHaveLength(3);
  });

  it("confirm book returns a pass; idempotent repeat returns it again", () => {
    const proposal = proposeBook(id("hira"), doctorBySlug("nadia")!, pktToUtc("2026-12-18", "11:00"), "en");
    const confirmed = confirmPending(id("hira"), proposal.pendingId!, "en");
    expect(confirmed.trace).toEqual(["Confirming your appointment", "Done — saved"]);
    expect(confirmed.pass).toMatchObject({
      doctorSlug: "nadia", doctorName: "Dr. Nadia Rehman", speciality: "General Physician",
      patientName: "Hira Siddiqui", dateLabel: "Friday 18 December 2026", dateShort: "Fri 18 Dec",
      timeLabel: "11:00", startAtIso: "2026-12-18T06:00:00.000Z", endAtIso: "2026-12-18T06:30:00.000Z",
    });
    const again = confirmPending(id("hira"), proposal.pendingId!, "en");
    expect(again.pass).toEqual(confirmed.pass);
    // resultPass survives the JSONB serialize/deserialize round-trip.
    const restored = deserializeState(JSON.parse(JSON.stringify(serializeState(store()))));
    expect(restored.pendings.find((p) => p.id === proposal.pendingId)!.resultPass).toEqual(confirmed.pass);
  });

  it("confirm reschedule returns pass for the new slot; cancel returns null", () => {
    const reschedule = proposeReschedule(id("bilal"), "seed-bilal", pktToUtc("2026-12-18", "11:00"), "en");
    const moved = confirmPending(id("bilal"), reschedule.pendingId!, "en");
    expect(moved.pass).toMatchObject({
      appointmentId: "seed-bilal", patientName: "Bilal Hassan",
      dateLabel: "Friday 18 December 2026", timeLabel: "11:00",
    });
    const cancel = proposeCancel(id("bilal"), "seed-bilal", "en");
    const cancelled = confirmPending(id("bilal"), cancel.pendingId!, "en");
    expect(cancelled.appointmentsChanged).toBe(true);
    expect(cancelled.pass).toBeNull();
    expect(confirmPending(id("bilal"), cancel.pendingId!, "en").pass).toBeNull();
  });

  it("typed yes in chat returns pass and persists it in message meta", async () => {
    await handleMessage(id("bilal"), "move my appointment to Friday, same time", noop);
    const result = await handleMessage(id("bilal"), "yes", noop);
    expect(result.appointmentsChanged).toBe(true);
    expect(result.pass).toMatchObject({ appointmentId: "seed-bilal", dateShort: "Fri 18 Dec" });
    expect(result.trace).toEqual(["Confirming your appointment", "Done — saved"]);
    const msg = store().messages.filter((m) => m.role === "assistant").at(-1)!;
    expect(msg.meta?.pass).toEqual(result.pass);
  });

  it("reception history wording for reschedule", () => {
    const reschedule = proposeReschedule(id("bilal"), "seed-bilal", pktToUtc("2026-12-18", "11:00"), "en");
    confirmPending(id("bilal"), reschedule.pendingId!, "en");
    const change = store().changes.find((c) => c.action === "RESCHEDULED")!;
    expect(historyEntry(change).text).toBe(
      "Rescheduled from Thu 17 Dec 11:00 → Fri 18 Dec 11:00 by patient — Bilal Hassan with Dr. Nadia Rehman");
  });
});
