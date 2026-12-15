import { errorResponse, requireRole } from "@/lib/auth";
import { upcomingAppointments } from "@/lib/booking";
import { appointmentDTO } from "@/lib/serialize";
import { withStore } from "@/lib/store";
export async function GET(req: Request) {
  try {
    const session = await requireRole(req, ["PATIENT"]);
    return Response.json(await withStore(() => ({ appointments: upcomingAppointments(session.sub).map((a) => appointmentDTO(a)) })));
  } catch (e) { return errorResponse(e); }
}
