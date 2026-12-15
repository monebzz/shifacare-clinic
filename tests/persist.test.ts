import { describe, it, expect, beforeEach } from "vitest";
process.env.CLINIC_TODAY = "2026-12-15";
process.env.AI_DISABLED = "true";
delete process.env.DATABASE_URL;
import {
  deserializeState, newId, resetStore, serializeState, store, withStore,
} from "@/lib/store";

describe("state serialize/deserialize round-trip", () => {
  beforeEach(() => { resetStore(); });

  it("revives dates, drafts Map, seed users and appointments", () => {
    const s = store();
    const bilal = s.users.find((u) => u.email === "bilal@shifacare.example")!;
    s.pendings.push({
      id: newId("pending"), patientId: bilal.id, type: "RESCHEDULE", state: "OPEN",
      appointmentId: "seed-bilal", doctorSlug: "nadia",
      newStartAt: new Date("2026-12-18T06:00:00.000Z"), forChild: false,
      expiresAt: new Date("2026-12-15T04:10:00.000Z"), createdAt: new Date("2026-12-15T04:00:00.000Z"),
    });
    s.messages.push({
      id: newId("msg"), patientId: bilal.id, role: "user", content: "move to Friday",
      language: "en", createdAt: new Date("2026-12-15T04:00:00.000Z"),
    });
    s.drafts.set(bilal.id, { intent: "reschedule", doctorSlug: "nadia", dateStr: "2026-12-18" });

    // Simulate the JSONB column: only JSON-safe values survive.
    const restored = deserializeState(JSON.parse(JSON.stringify(serializeState(s))));

    expect(restored.users).toHaveLength(8);
    expect(restored.users.find((u) => u.id === bilal.id)?.passwordHash).toBe(bilal.passwordHash);
    expect(restored.appointments.map((a) => a.id).sort()).toEqual(["seed-bilal", "seed-rabia", "seed-usama"]);
    for (const a of restored.appointments) {
      expect(a.startAt).toBeInstanceOf(Date);
      expect(a.createdAt).toBeInstanceOf(Date);
      expect(a.updatedAt).toBeInstanceOf(Date);
    }
    expect(restored.appointments.find((a) => a.id === "seed-bilal")!.startAt.toISOString())
      .toBe("2026-12-17T06:00:00.000Z");
    for (const c of restored.changes) {
      expect(c.createdAt).toBeInstanceOf(Date);
      if (c.newStartAt) expect(c.newStartAt).toBeInstanceOf(Date);
    }
    expect(restored.pendings[0].newStartAt).toBeInstanceOf(Date);
    expect(restored.pendings[0].expiresAt).toBeInstanceOf(Date);
    expect(restored.messages[0].createdAt).toBeInstanceOf(Date);
    expect(restored.drafts).toBeInstanceOf(Map);
    expect(restored.drafts.get(bilal.id)).toEqual({ intent: "reschedule", doctorSlug: "nadia", dateStr: "2026-12-18" });
    // Doctors come from constants, never from persisted state.
    expect(restored.doctors.map((d) => d.slug)).toEqual(["nadia", "kashif", "amna"]);
  });

  it("withStore is a pass-through when DATABASE_URL is unset", async () => {
    const out = await withStore(() => store().appointments.length);
    expect(out).toBe(3);
  });
});
