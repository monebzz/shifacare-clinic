# ShifaCare Family Clinic — AI Clinic Booking Assistant

Infinity Hack '26 build. A logged-in patient types in English or Roman Urdu; the assistant
understands the request, the **backend** checks the real schedule, the patient confirms on a
card, and only then the booking is saved. Reception sees every appointment and every change.

**AI understands, code decides.** The AI never decides availability, never saves anything,
and never sees other patients' data.

- Live link: _add after deploy_
- Demo video: _add after recording_
- Spec: [`MASTER_PLAN.md`](MASTER_PLAN.md) · Design: [`DESIGN.md`](DESIGN.md) (Cal.com system via getdesign.md, teal clinic override)

## Stack

Next.js 15 (App Router) + TypeScript, Tailwind CSS v4 with getdesign.md design tokens
(`src/app/design-tokens.css`), `lucide-react`, zod validation, bcrypt + JWT (`jose`) in an
httpOnly cookie, vitest, tsx smoke script.

Data layer: a seeded in-process store (`src/lib/store.ts`) so the demo runs with zero external
services. `prisma/schema.prisma` and `prisma/migrations/0001_init/` carry the production
Postgres schema, including the partial unique indexes that make double-booking impossible at
the database level. Wiring the store to Postgres through `DATABASE_URL` is the next step before
multi-instance production use.

AI layer: deterministic parser first (English + Roman Urdu), one OpenRouter JSON extractor call
only for unclear messages, key pool with cooldowns, `AI_DISABLED=true` for parser-only mode.
Confirm/decline never call AI. Replies are templates built from database results.

## Run locally

```bash
npm install
cp .env.example .env.local   # set SESSION_SECRET; AI keys optional
npm run dev                  # http://localhost:3000
npm test                     # unit tests (date table, parser, guards, judge flows)
npm run build && npm start   # production build
BASE_URL=http://localhost:3000 npm run smoke   # end-to-end judge tests T1-T4 + race
```

## Demo logins

Password for every account: `Demo123!`

| Email | Role |
|---|---|
| reception@shifacare.example | Reception |
| bilal@shifacare.example | Patient (Thu 17 Dec 11:00, Dr. Nadia) |
| usama@shifacare.example | Patient (Wed 16 Dec 16:00, Dr. Kashif) |
| rabia@shifacare.example | Patient (Thu 17 Dec 11:00, Dr. Amna, for child) |
| hira@shifacare.example | Patient (no appointments) |
| nadia@ / kashif@ / amna@shifacare.example | Doctors |

Clinic date is fixed by `CLINIC_TODAY` (default Tuesday 15 December 2026). All relative dates
("tomorrow", "parson", "Friday") resolve from it in code, never from the real clock or the model.
Reception has a **Reset demo data** button that restores exactly the seed.

## Environment variables

Names only; see `.env.example`: `CLINIC_TODAY`, `SESSION_SECRET`, `DATABASE_URL`, `DIRECT_URL`,
`AI_API_KEYS`, `AI_MODEL`, `AI_FALLBACK_BASE_URL`, `AI_FALLBACK_API_KEY`, `AI_FALLBACK_MODEL`,
`AI_DISABLED`. No secrets in the repo.

## How it works

```
Browser (Next.js, Tailwind)
  │  POST /api/chat  (NDJSON stream: stage… then result)
  ▼
chat-engine: guards → pending yes/no → parser + draft → AI extractor (only if unclear)
  ▼
booking.ts / schedule.ts   (the only code that touches appointments)
  ▼
seeded store (Postgres schema + partial unique indexes in prisma/)
```

Safety is structural: every query is scoped by the session user, propose never mutates, only
Confirm mutates, and confirm re-validates before saving so two simultaneous confirms for one
slot produce exactly one booking.

## Known limitations

- In-process store: state resets on redeploy/restart and is not shared across instances.
  Reset demo data restores the seed in one click. Postgres wiring is the documented next step.
- AI extractor needs OpenRouter keys; without them the parser handles the main flows and
  unclear messages get a clarifying reply.
- Doctor screen is read-only. No voice input, no dark mode (cut by design, MASTER_PLAN §0.4).

## Scalability notes

Clinic-id-ready schema, stateless API routes, DB-level concurrency guarantee, audit log
(`ChangeLog`), role-based access, swappable AI provider, parser-first for cost and latency.
