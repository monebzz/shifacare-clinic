# ShifaCare Clinic - agent notes

Source of truth: `MASTER_PLAN.md` (read section 0 Laws, section 1 fixed facts, section 7 API contract).

## Design system
- Follow DESIGN.md at the repository root for all UI work: layout, color, type, spacing and components.
- Use its tokens through the exported theme (Tailwind classes or CSS variables). Never hard-code hex, px or font values.
- Before finishing UI work, check the result against DESIGN.md.
- ShifaCare overrides in DESIGN.md win: Cal.com black primary, fixed doctor colours, Inter.

## Laws (summary)
- Propose never mutates. Only Confirm mutates.
- Availability, validation, double-booking prevention and saving are code, never model text.
- Every data access is scoped by the session user. Never take patientId/doctorId/role from the body or the model.
- All relative dates come from `CLINIC_TODAY` (default 2026-12-15), never the real clock.
- Never trust a date the model computes. The model returns phrases, code resolves them.
- No secrets in the repo. Render user/AI text as plain text. Every async UI action has a loading state.
- No medical diagnosis or medicine names. Emergency means call 1122, no booking.

## Runtime note
The app runs on a seeded synchronous store (`src/lib/store.ts`). With `DATABASE_URL` set
(Supabase Postgres in production), `withStore()` loads state from a single-row JSONB table
(`shifacare_state`, auto-created) under a transaction-scoped advisory lock, runs the request,
and saves it back — persistent across restarts/instances, double-booking still impossible.
Every store-touching API route must stay wrapped in `withStore`. Without `DATABASE_URL` the
store is in-process only (local dev + tests). `prisma/schema.prisma` and `prisma/migrations/`
carry the normalized Postgres schema including the partial unique indexes from MASTER_PLAN
section 5.2; that is the future migration path, not yet the runtime. Do not claim otherwise.
