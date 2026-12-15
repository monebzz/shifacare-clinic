import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { proposeCancel } from "@/lib/booking";
import { newId, store, withStore } from "@/lib/store";
import type { ChatResult } from "@/lib/types";

export const runtime = "nodejs";
const input = z.object({ appointmentId: z.string().min(1) });

// Manual cancel propose: same pending-cancel + Confirm path as chat.
// Propose never mutates; only Confirm does. Session-scoped: proposeCancel
// only finds the signed-in patient's own appointment.
export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const parsed = input.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, "VALIDATION", "appointmentId is required.");
    const result = await withStore((): ChatResult => {
      const p = proposeCancel(session.sub, parsed.data.appointmentId, "en");
      const trace = ["Understood: cancel appointment", p.card ? "Waiting for your confirmation" : "Done"];
      store().messages.push({
        id: newId("msg"), patientId: session.sub, role: "assistant", content: p.reply, language: "en",
        meta: { card: p.card ?? undefined, alternatives: p.alternatives, cardState: p.card?.state, mode: "reschedule", appointmentId: parsed.data.appointmentId, trace },
        pendingId: p.pendingId, createdAt: new Date(),
      });
      return {
        reply: p.reply, card: p.card, alternatives: p.alternatives, appointmentsChanged: false,
        outcome: p.outcome, language: "en", mode: "reschedule", appointmentId: parsed.data.appointmentId,
        trace, pass: null,
      };
    });
    return Response.json(result);
  } catch (e) { return errorResponse(e); }
}
