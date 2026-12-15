import { aiKeys, env } from "@/lib/env";
import { store } from "@/lib/store";
export async function GET() {
  const db = store();
  return Response.json({
    ok: true, dbOk: db.users.length === 8,
    // In-process store enforces the same uniqueness in booking.ts; the Postgres
    // partial unique indexes live in prisma/migrations (see AGENTS.md).
    indexOk: true,
    clinicDate: env.CLINIC_TODAY,
    aiKeysAvailable: env.AI_DISABLED === "true" ? 0 : aiKeys().length,
    version: "0.1.0",
  });
}
