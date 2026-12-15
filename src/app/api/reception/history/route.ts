import { errorResponse, requireRole } from "@/lib/auth";
import { historyEntry } from "@/lib/serialize";
import { store, withStore } from "@/lib/store";
export async function GET(req: Request) {
  try {
    await requireRole(req, ["RECEPTION"]);
    const entries = await withStore(() =>
      [...store().changes]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .slice(0, 50).map(historyEntry),
    );
    return Response.json({ entries });
  } catch (e) { return errorResponse(e); }
}
