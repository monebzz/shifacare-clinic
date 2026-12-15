import { ApiError, errorResponse, requireAuth, userDTO } from "@/lib/auth";
import { clinicToday, formatClinicDateShort, formatLong } from "@/lib/clinic-date";
import { userById, withStore } from "@/lib/store";
export async function GET(req: Request) {
  try {
    const session = await requireAuth(req);
    const user = await withStore(() => userById(session.sub));
    if (!user) throw new ApiError(401, "UNAUTHENTICATED", "Session expired");
    return Response.json({ user: userDTO(user), clinicDateLabel: formatLong(clinicToday()), clinicDateShort: formatClinicDateShort() });
  } catch (e) { return errorResponse(e); }
}
