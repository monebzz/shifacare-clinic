import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { declinePending } from "@/lib/booking";
const input = z.object({ pendingId: z.string().min(1) });
export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const { pendingId } = input.parse(await req.json());
    return Response.json(declinePending(session.sub, pendingId, "en"));
  } catch (e) {
    if (e instanceof z.ZodError) return errorResponse(new ApiError(400, "VALIDATION", "Missing pendingId."));
    return errorResponse(e);
  }
}
