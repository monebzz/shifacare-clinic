import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { proposeBook } from "@/lib/booking";
import { formatLong, pktToUtc } from "@/lib/clinic-date";
import { doctorBySlug } from "@/lib/constants";
import { newId, store, withStore } from "@/lib/store";
import type { ChatResult } from "@/lib/types";

export const runtime = "nodejs";

const input = z.object({
  doctorSlug: z.string().min(1),
  dateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  timeLabel: z.string().regex(/^\d{2}:\d{2}$/),
  forChild: z.boolean().optional(),
});

const isRealDate = (dateStr: string) =>
  new Date(`${dateStr}T00:00:00Z`).toISOString().slice(0, 10) === dateStr;
const isRealTime = (timeLabel: string) =>
  +timeLabel.slice(0, 2) < 24 && +timeLabel.slice(3) < 60;

// Booking-wizard propose: same checks, card and alternatives as chat.
// Propose never mutates; only Confirm does.
export async function POST(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const parsed = input.safeParse(await req.json().catch(() => null));
    if (!parsed.success) throw new ApiError(400, "VALIDATION", "doctorSlug, dateStr and timeLabel are required.");
    const { doctorSlug, dateStr, timeLabel, forChild } = parsed.data;
    const doctor = doctorBySlug(doctorSlug);
    if (!doctor) throw new ApiError(400, "VALIDATION", "Unknown doctor.");
    if (!isRealDate(dateStr)) throw new ApiError(400, "VALIDATION", "Invalid date.");
    if (!isRealTime(timeLabel)) throw new ApiError(400, "VALIDATION", "Invalid time.");

    const result = await withStore((): ChatResult => {
      const p = proposeBook(session.sub, doctor, pktToUtc(dateStr, timeLabel), "en", { forChild });
      const trace = [
        "Understood: book appointment",
        `Checking ${doctor.name} on ${formatLong(dateStr)}`,
        p.card ? "Waiting for your confirmation" : p.alternatives.length ? "Nearest free slots found" : "Done",
      ];
      if (p.alternatives.length) {
        store().drafts.set(session.sub, {
          intent: "book", mode: "book", doctorSlug, dateStr,
          lastAlternatives: p.alternatives, updatedAt: Date.now(),
        });
      }
      store().messages.push({
        id: newId("msg"), patientId: session.sub, role: "assistant", content: p.reply, language: "en",
        meta: {
          card: p.card ?? undefined, alternatives: p.alternatives,
          cardState: p.card?.state, mode: "book", trace,
        },
        pendingId: p.pendingId, createdAt: new Date(),
      });
      return {
        reply: p.reply, card: p.card, alternatives: p.alternatives, appointmentsChanged: false,
        outcome: p.outcome, language: "en", mode: "book", trace, pass: null,
      };
    });
    return Response.json(result);
  } catch (e) { return errorResponse(e); }
}
