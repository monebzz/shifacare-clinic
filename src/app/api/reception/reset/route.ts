import { errorResponse, requireRole } from "@/lib/auth";
import { resetStore, withStore } from "@/lib/store";
export async function POST(req: Request) {
  try {
    await requireRole(req, ["RECEPTION"]);
    await withStore(() => { resetStore(); });
    return Response.json({ ok: true });
  } catch (e) { return errorResponse(e); }
}
