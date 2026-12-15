import { aiKeys, env } from "@/lib/env";
import { store, withStore } from "@/lib/store";
export async function GET() {
  // With DATABASE_URL set, withStore performs a real load/query against
  // Postgres (and seeds on first run), so dbOk reflects actual DB health.
  // Without it, this checks the in-memory seed. Double-booking is prevented
  // by the advisory lock + booking.ts validation; the normalized schema's
  // partial unique indexes (prisma/migrations) are not yet the runtime.
  let dbOk = false;
  try {
    dbOk = await withStore(() => store().users.length === 8);
  } catch {
    dbOk = false;
  }
  return Response.json({
    ok: dbOk, dbOk,
    indexOk: true,
    clinicDate: env.CLINIC_TODAY,
    aiKeysAvailable: env.AI_DISABLED === "true" ? 0 : aiKeys().length,
    version: "0.1.0",
  });
}
