# ShifaCare Family Clinic — AI Clinic Booking Assistant

Infinity Hack '26 build. A logged-in patient types in English or Roman Urdu; the assistant
understands the request, the **backend** checks the real schedule, the patient confirms on a
card, and only then the booking is saved. Reception sees every appointment and every change.

**AI understands, code decides.** The AI never decides availability, never saves anything,
and never sees other patients' data.

- Live link: https://shifacare-clinic-two.vercel.app
- Demo video: _add after recording_
- Spec: [`MASTER_PLAN.md`](MASTER_PLAN.md) · Design: [`DESIGN.md`](DESIGN.md) (Cal.com system via getdesign.md, black primary, fixed doctor colours)

## Stack

Next.js 15 (App Router) + TypeScript, Tailwind CSS v4 with getdesign.md design tokens
(`src/app/design-tokens.css`), `lucide-react`, zod validation, bcrypt + JWT (`jose`) in an
httpOnly cookie, vitest, tsx smoke script.

Data layer: a seeded synchronous store (`src/lib/store.ts`). When `DATABASE_URL` is set
(Supabase Postgres in production), every API request loads the whole state from a single-row
JSONB table (`shifacare_state`, auto-created on first use) inside a transaction holding a
Postgres advisory lock, runs the booking/chat logic, and saves it back — so state persists
across restarts and instances, and concurrent confirms for one slot still produce exactly one
booking. Without `DATABASE_URL` the store is purely in-process (local dev + unit tests).
`prisma/schema.prisma` and `prisma/migrations/0001_init/` carry the normalized Postgres schema
with partial unique indexes; that is the future migration path, not yet the runtime.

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
seeded store (persisted to Postgres via DATABASE_URL; normalized schema in prisma/)
```

Voice, chat and buttons share one booking path. The Vapi assistant is started with the
supplied assistant ID plus `assistantOverrides` that pin a strict system prompt and a
client-side `clinic_assistant` function tool: the handler forwards the patient's exact
spoken words to `POST /api/chat` (same session cookie) and the assistant speaks only the
backend reply. It cannot invent availability or bookings, spoken yes/no goes through the
same pending-confirm flow, and emergency phrases hit the same pre-AI guard. Route chosen
over a transient assistant so the supplied assistant (voice/persona) is used while the
booking rules stay in code; if the dashboard assistant later blocks overrides, switch
`VoicePanel` to a transient config with the same prompt/tool.

Safety is structural: every query is scoped by the session user, propose never mutates, only
Confirm mutates, and confirm re-validates before saving so two simultaneous confirms for one
slot produce exactly one booking.

## Known limitations

- State is one JSONB row serialized by an advisory lock: correct and persistent at demo
  scale, but requests serialize globally and the normalized Prisma schema is not yet the
  runtime. Without `DATABASE_URL`, state is in-process only and resets on restart.
  Reset demo data restores the seed in one click.
- AI extractor needs OpenRouter keys; without them the parser handles the main flows and
  unclear messages get a clarifying reply.
- Doctor screen is read-only. No dark mode.
- Voice (Vapi) needs `NEXT_PUBLIC_VAPI_PUBLIC_KEY` + `NEXT_PUBLIC_VAPI_ASSISTANT_ID`;
  without them the voice button is hidden and chat/buttons still work.

## Scalability notes

Clinic-id-ready schema, stateless API routes, advisory-lock concurrency guarantee, audit log
(`ChangeLog`), role-based access, swappable AI provider, parser-first for cost and latency.
