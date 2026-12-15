import bcrypt from "bcryptjs";
import { z } from "zod";
import { ApiError, errorResponse, sessionCookie, signSession, userDTO } from "@/lib/auth";
import { formatClinicDateShort, formatLong, clinicToday } from "@/lib/clinic-date";
import { userByEmail, withStore } from "@/lib/store";

const input = z.object({ email: z.string().email(), password: z.string().min(1).max(200) });
export async function POST(req: Request) {
  try {
    const { email, password } = input.parse(await req.json());
    const user = await withStore(() => userByEmail(email.trim().toLowerCase()));
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }
    const token = await signSession(user);
    return Response.json(
      { user: userDTO(user), clinicDateLabel: formatLong(clinicToday()), clinicDateShort: formatClinicDateShort() },
      { headers: { "Set-Cookie": sessionCookie(token) } },
    );
  } catch (e) {
    if (e instanceof z.ZodError) return errorResponse(new ApiError(400, "VALIDATION", "Enter a valid email and password."));
    return errorResponse(e);
  }
}
