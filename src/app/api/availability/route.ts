import { z } from "zod";
import { ApiError, errorResponse, requireRole } from "@/lib/auth";
import { availabilityDays, availabilitySlots } from "@/lib/availability";
import { doctorBySlug } from "@/lib/constants";
import { withStore } from "@/lib/store";

export const runtime = "nodejs";

const query = z.object({
  doctorSlug: z.string().min(1),
  dateStr: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

const isRealDate = (dateStr: string) =>
  new Date(`${dateStr}T00:00:00Z`).toISOString().slice(0, 10) === dateStr;

export async function GET(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    const url = new URL(req.url);
    const parsed = query.safeParse({
      doctorSlug: url.searchParams.get("doctorSlug") ?? undefined,
      dateStr: url.searchParams.get("dateStr") ?? undefined,
    });
    if (!parsed.success) throw new ApiError(400, "VALIDATION", "doctorSlug is required; dateStr must be YYYY-MM-DD.");
    const doctor = doctorBySlug(parsed.data.doctorSlug);
    if (!doctor) throw new ApiError(400, "VALIDATION", "Unknown doctor.");
    if (parsed.data.dateStr && !isRealDate(parsed.data.dateStr)) {
      throw new ApiError(400, "VALIDATION", "Invalid date.");
    }
    const result = await withStore(() =>
      parsed.data.dateStr
        ? availabilitySlots(session.sub, doctor, parsed.data.dateStr)
        : availabilityDays(session.sub, doctor),
    );
    return Response.json(result);
  } catch (e) { return errorResponse(e); }
}
