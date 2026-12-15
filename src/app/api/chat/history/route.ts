import { errorResponse, requireRole } from "@/lib/auth";
import { cardDTO } from "@/lib/serialize";
import { store, withStore } from "@/lib/store";
import type { HistoryMessage } from "@/lib/types";
export async function GET(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const messages = await withStore((): HistoryMessage[] => {
      const db = store();
      return db.messages
        .filter((m) => m.patientId === session.sub)
        .slice(-50)
        .map((m) => {
          const pending = m.pendingId ? db.pendings.find((p) => p.id === m.pendingId) : undefined;
          return {
            id: m.id, role: m.role, content: m.content,
            card: pending ? cardDTO(pending) : undefined,
            alternatives: (m.meta?.alternatives as HistoryMessage["alternatives"]) ?? [],
            mode: m.meta?.mode as HistoryMessage["mode"],
            appointmentId: m.meta?.appointmentId as string | undefined,
            kind: m.meta?.kind as HistoryMessage["kind"],
            trace: m.meta?.trace as HistoryMessage["trace"],
            pass: m.meta?.pass as HistoryMessage["pass"],
            createdAtIso: m.createdAt.toISOString(),
          };
        });
    });
    return Response.json({ messages });
  } catch (e) { return errorResponse(e); }
}
