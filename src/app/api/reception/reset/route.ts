import { errorResponse, requireRole } from "@/lib/auth";
import { resetStore } from "@/lib/store";
export async function POST(req: Request) {
  try {
    await requireRole(req, ["RECEPTION"]);
    resetStore();
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
