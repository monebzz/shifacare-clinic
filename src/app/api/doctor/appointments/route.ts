import { errorResponse, requireRole } from "@/lib/auth";
import { clinicNowUtc } from "@/lib/clinic-date";
import { appointmentDTO } from "@/lib/serialize";
import { store, withStore } from "@/lib/store";
export async function GET(req: Request) {
  try {
    const session = await requireRole(req, ["DOCTOR"]);
    const appointments = await withStore(() =>
      store().appointments
        .filter((a) => a.doctorSlug === session.doctorSlug && a.status === "BOOKED" && a.startAt.getTime() > clinicNowUtc().getTime())
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
        .map((a) => appointmentDTO(a, { withPatient: true })),
    );
    return Response.json({ appointments });
  } catch (e) { return errorResponse(e); }
}
