import { errorResponse, requireRole } from "@/lib/auth";
import { DOCTORS } from "@/lib/constants";
import { appointmentDTO } from "@/lib/serialize";
import { store, withStore } from "@/lib/store";
export async function GET(req: Request) {
  try {
    await requireRole(req, ["RECEPTION"]);
    const url = new URL(req.url);
    const doctorSlug = url.searchParams.get("doctorSlug");
    const dateStr = url.searchParams.get("dateStr");
    const appointments = await withStore(() =>
      [...store().appointments]
        .sort((a, b) => a.startAt.getTime() - b.startAt.getTime())
        .map((a) => appointmentDTO(a, { withPatient: true }))
        .filter((a) => (!doctorSlug || a.doctorSlug === doctorSlug) && (!dateStr || a.dateStr === dateStr)),
    );
    return Response.json({
      appointments,
      doctors: DOCTORS.map((d) => ({
        slug: d.slug, name: d.name, speciality: d.speciality,
        workingDays: d.workingDays, startMinute: d.startMinute, endMinute: d.endMinute, color: d.color,
      })),
    });
  } catch (e) { return errorResponse(e); }
}
