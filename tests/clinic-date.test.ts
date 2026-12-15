import { describe, it, expect, beforeAll } from "vitest";
beforeAll(() => { process.env.CLINIC_TODAY = "2026-12-15"; });
import { clinicNowUtc, extractDates, pktToUtc, resolveDatePhrase } from "@/lib/clinic-date";

const cases: [string, string][] = [
  ["today", "2026-12-15"], ["aaj", "2026-12-15"],
  ["tomorrow", "2026-12-16"], ["kal", "2026-12-16"],
  ["day after tomorrow", "2026-12-17"], ["parson", "2026-12-17"],
  ["Friday", "2026-12-18"], ["jumma", "2026-12-18"],
  ["Saturday", "2026-12-19"], ["Sunday", "2026-12-20"],
  ["Monday", "2026-12-21"], ["next Monday", "2026-12-21"],
  ["Tuesday", "2026-12-22"], ["next Tuesday", "2026-12-22"],
  ["next Friday", "2026-12-25"],
  ["18 December", "2026-12-18"], ["Dec 18", "2026-12-18"], ["18/12", "2026-12-18"],
];
describe("resolveDatePhrase", () => {
  it.each(cases)("%s -> %s", (phrase, expected) => expect(resolveDatePhrase(phrase)?.dateStr).toBe(expected));
  it("pkt conversion", () => {
    expect(pktToUtc("2026-12-18", "11:00").toISOString()).toBe("2026-12-18T06:00:00.000Z");
    expect(clinicNowUtc().toISOString()).toBe("2026-12-15T04:00:00.000Z");
  });
  it("two dates keep order (old, new)", () => {
    const d = extractDates("I'm busy the day after tomorrow, move my appointment to Friday");
    expect(d.map((x) => x.dateStr)).toEqual(["2026-12-17", "2026-12-18"]);
  });
  it("day after tomorrow does not also yield tomorrow", () => {
    expect(extractDates("day after tomorrow")).toHaveLength(1);
  });
});
