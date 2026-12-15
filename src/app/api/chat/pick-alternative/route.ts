import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { proposeBook, proposeReschedule } from "@/lib/booking";
import { formatLong, pktToUtc } from "@/lib/clinic-date";
import { doctorBySlug } from "@/lib/constants";
import { newId, store, withStore } from "@/lib/store";
const input = z.object({
  doctorSlug: z.string(), dateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeLabel: z.string().regex(/^\d{2}:\d{2}$/), mode: z.enum(["book", "reschedule"]),
  appointmentId: z.string().optional(),
});
export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const body = input.parse(await req.json());
    const doctor = doctorBySlug(body.doctorSlug);
    if (!doctor) throw new ApiError(400, "VALIDATION", "Unknown doctor.");
    const startAt = pktToUtc(body.dateStr, body.timeLabel);
    const { proposal, trace } = await withStore(() => {
      const p = body.mode === "reschedule" && body.appointmentId
        ? proposeReschedule(session.sub, body.appointmentId, startAt, "en")
        : proposeBook(session.sub, doctor, startAt, "en");
      const trace = [
        body.mode === "reschedule" ? "Understood: reschedule" : "Understood: book appointment",
        `Checking ${doctor.name}'s availability on ${formatLong(body.dateStr)}`,
        p.card ? "Waiting for your confirmation" : p.alternatives.length ? "Nearest free slots found" : "Done",
      ];
      store().messages.push({
        id: newId("msg"), patientId: session.sub, role: "assistant", content: p.reply, language: "en",
        meta: { card: p.card ?? undefined, alternatives: p.alternatives, cardState: p.card?.state, mode: body.mode, appointmentId: body.appointmentId, trace },
        pendingId: p.pendingId, createdAt: new Date(),
      });
      return { proposal: p, trace };
    });
    return Response.json({
      reply: proposal.reply, card: proposal.card, alternatives: proposal.alternatives,
      appointmentsChanged: false, outcome: proposal.outcome, language: "en",
      mode: body.mode, appointmentId: body.appointmentId, trace, pass: null,
    });
  } catch (e) {
    if (e instanceof z.ZodError) return errorResponse(new ApiError(400, "VALIDATION", "Invalid alternative."));
    return errorResponse(e);
  }
}
