import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { confirmPending } from "@/lib/booking";
import { store, withStore } from "@/lib/store";
const input = z.object({ pendingId: z.string().min(1) });
export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const { pendingId } = input.parse(await req.json());
    const result = await withStore(() => {
      const r = confirmPending(session.sub, pendingId, "en");
      // Persist the pass on the card's message so history can re-show it
      // after a refresh (typed-"yes" confirms persist it via chat finish).
      if (r.pass) {
        const msg = store().messages.find((m) => m.pendingId === pendingId && m.patientId === session.sub);
        if (msg) msg.meta = { ...msg.meta, pass: r.pass };
      }
      return r;
    });
    return Response.json(result);
  } catch (e) {
    if (e instanceof z.ZodError) return errorResponse(new ApiError(400, "VALIDATION", "Missing pendingId."));
    return errorResponse(e);
  }
}
