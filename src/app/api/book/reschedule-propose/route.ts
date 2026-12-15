import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { proposeReschedule } from "@/lib/booking";
import { formatLong, pktToUtc } from "@/lib/clinic-date";
import { newId, store, withStore } from "@/lib/store";
import type { ChatResult } from "@/lib/types";

export const runtime = "nodejs";
const input = z.object({
  appointmentId: z.string().min(1),
  dateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeLabel: z.string().regex(/^\d{2}:\d{2}$/),
});
const isRealDate = (d: string) => new Date(`${d}T00:00:00Z`).toISOString().slice(0, 10) === d;
const isRealTime = (t: string) => +t.slice(0, 2) < 24 && +t.slice(3) < 60;

// Manual reschedule propose: same checks, card and alternatives as chat.
// Propose never mutates; only Confirm does. Session-scoped via booking.ts.
export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const parsed = input.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, "VALIDATION", "appointmentId, dateStr and timeLabel are required.");
    const { appointmentId, dateStr, timeLabel } = parsed.data;
    if (!isRealDate(dateStr)) throw new ApiError(400, "VALIDATION", "Invalid date.");
    if (!isRealTime(timeLabel)) throw new ApiError(400, "VALIDATION", "Invalid time.");
    const result = await withStore((): ChatResult => {
      const p = proposeReschedule(session.sub, appointmentId, pktToUtc(dateStr, timeLabel), "en");
      const trace = [
        "Understood: reschedule",
        `Checking availability on ${formatLong(dateStr)}`,
        p.card ? "Waiting for your confirmation" : p.alternatives.length ? "Nearest free slots found" : "Done",
      ];
      if (p.alternatives.length) {
        store().drafts.set(session.sub, {
          intent: "reschedule", mode: "reschedule", appointmentId, dateStr,
          lastAlternatives: p.alternatives, updatedAt: Date.now(),
        });
      }
      store().messages.push({
        id: newId("msg"), patientId: session.sub, role: "assistant", content: p.reply, language: "en",
        meta: { card: p.card ?? undefined, alternatives: p.alternatives, cardState: p.card?.state, mode: "reschedule", appointmentId, trace },
        pendingId: p.pendingId, createdAt: new Date(),
      });
      return {
        reply: p.reply, card: p.card, alternatives: p.alternatives, appointmentsChanged: false,
        outcome: p.outcome, language: "en", mode: "reschedule", appointmentId, trace, pass: null,
      };
    });
    return Response.json(result);
  } catch (e) { return errorResponse(e); }
}
