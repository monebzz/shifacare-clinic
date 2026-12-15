import { z } from "zod";
import { ApiError, errorResponse, requireRole, toApiError } from "@/lib/auth";
import { handleMessage } from "@/lib/chat-engine";
import { withStore } from "@/lib/store";

export const runtime = "nodejs";
export const maxDuration = 30;
const chatInput = z.object({ message: z.string().min(1).max(1000) });

export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const { message } = chatInput.parse(await req.json());
    if (!(req.headers.get("accept") ?? "").includes("application/x-ndjson")) {
      return Response.json(await withStore(() => handleMessage(session.sub, message, () => {})));
    }
    const enc = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        const send = (o: unknown) => controller.enqueue(enc.encode(JSON.stringify(o) + "\n"));
        try {
          const result = await withStore(() => handleMessage(session.sub, message, (text) => send({ type: "stage", text })));
          send({ type: "result", ...result });
        } catch (e) { send({ type: "error", error: toApiError(e) }); }
        finally { controller.close(); }
      },
    });
    return new Response(stream, {
      headers: {
        "Content-Type": "application/x-ndjson; charset=utf-8",
        "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no",
      },
    });
  } catch (e) {
    if (e instanceof z.ZodError) return errorResponse(new ApiError(400, "VALIDATION", "Message must be 1 to 1000 characters."));
    return errorResponse(e);
  }
}
