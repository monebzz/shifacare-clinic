import { AsyncLocalStorage } from "node:async_hooks";
import bcrypt from "bcryptjs";
import { Pool, type PoolClient } from "pg";
import { DEMO_PASSWORD, DOCTORS, SEED_APPOINTMENTS, SEED_USERS, type DoctorDef } from "./constants";
import { pktToUtc } from "./clinic-date";
import type { PassDTO, Role } from "./types";

// Synchronous seeded store: the booking/chat logic reads and mutates these
// arrays directly. When DATABASE_URL is set, withStore() below loads the
// whole state from Postgres (single-row JSONB, advisory-locked) before a
// request runs and saves it back after, so state survives restarts and is
// shared across serverless instances. Without DATABASE_URL it is purely
// in-process (local dev + unit tests). The normalized Prisma schema in
// prisma/ is the future migration path, not the current runtime.
export interface UserRow { id: string; email: string; passwordHash: string; name: string; role: Role; doctorSlug?: string }
export interface AppointmentRow {
  id: string; patientId: string; doctorSlug: string; startAt: Date;
  status: "BOOKED" | "CANCELLED"; reason?: string; forChild: boolean;
  createdAt: Date; updatedAt: Date;
}
export interface ChangeLogRow {
  id: string; appointmentId: string; action: "BOOKED" | "RESCHEDULED" | "CANCELLED";
  oldStartAt?: Date; newStartAt?: Date; byUserId: string; byRole: Role; note?: string; createdAt: Date;
}
export interface PendingRow {
  id: string; patientId: string; type: "BOOK" | "RESCHEDULE" | "CANCEL";
  state: "OPEN" | "CONFIRMED" | "DECLINED" | "SUPERSEDED" | "FAILED";
  appointmentId?: string; doctorSlug?: string; newStartAt?: Date; forChild: boolean;
  expiresAt: Date; resultReply?: string; createdAt: Date;
  /** Plain-JSON pass from a confirmed book/reschedule; survives serialize as-is. */
  resultPass?: PassDTO;
}
export interface ChatMessageRow {
  id: string; patientId: string; role: "user" | "assistant"; content: string;
  language?: string; meta?: Record<string, unknown>; pendingId?: string; createdAt: Date;
}
export interface Draft {
  intent?: string; doctorSlug?: string; dateStr?: string; oldDateStr?: string; timeStr?: string;
  partOfDay?: string; appointmentId?: string; forChild?: boolean; mode?: "book" | "reschedule";
  lastAlternatives?: unknown[]; updatedAt?: number;
}

export interface Store {
  doctors: DoctorDef[]; users: UserRow[]; appointments: AppointmentRow[];
  changes: ChangeLogRow[]; pendings: PendingRow[]; messages: ChatMessageRow[];
  drafts: Map<string, Draft>;
}

let seq = 0;
export const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${(++seq).toString(36)}`;

function seedStore(): Store {
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 10);
  const users: UserRow[] = SEED_USERS.map((u) => ({
    id: `user-${u.email.split("@")[0]}`, email: u.email, passwordHash: hash,
    name: u.name, role: u.role, doctorSlug: "doctorSlug" in u ? u.doctorSlug : undefined,
  }));
  const byEmail = new Map(users.map((u) => [u.email, u]));
  const now = new Date();
  const appointments: AppointmentRow[] = SEED_APPOINTMENTS.map((s) => ({
    id: s.id, patientId: byEmail.get(s.patientEmail)!.id, doctorSlug: s.doctorSlug,
    startAt: pktToUtc(s.dateStr, s.timeStr), status: "BOOKED", forChild: s.forChild,
    createdAt: now, updatedAt: now,
  }));
  const reception = byEmail.get("reception@shifacare.example")!;
  const changes: ChangeLogRow[] = appointments.map((a) => ({
    id: newId("change"), appointmentId: a.id, action: "BOOKED", newStartAt: a.startAt,
    byUserId: reception.id, byRole: "RECEPTION", note: "Seed data", createdAt: now,
  }));
  return { doctors: DOCTORS, users, appointments, changes, pendings: [], messages: [], drafts: new Map() };
}

const globalStore = globalThis as unknown as { __shifacareStore?: Store };
export function store(): Store {
  if (!globalStore.__shifacareStore) globalStore.__shifacareStore = seedStore();
  return globalStore.__shifacareStore;
}
export function resetStore(): Store {
  const passwordHashes = new Map(store().users.map((u) => [u.email, u.passwordHash]));
  const fresh = seedStore();
  for (const u of fresh.users) { const h = passwordHashes.get(u.email); if (h) u.passwordHash = h; }
  globalStore.__shifacareStore = fresh;
  return fresh;
}
export const userById = (id: string) => store().users.find((u) => u.id === id);
export const userByEmail = (email: string) => store().users.find((u) => u.email === email.toLowerCase());

// ---------------------------------------------------------------------------
// Postgres persistence (active only when DATABASE_URL is set)
// ---------------------------------------------------------------------------

export interface SerializedState {
  users: UserRow[];
  appointments: Array<Omit<AppointmentRow, "startAt" | "createdAt" | "updatedAt"> & { startAt: string; createdAt: string; updatedAt: string }>;
  changes: Array<Omit<ChangeLogRow, "oldStartAt" | "newStartAt" | "createdAt"> & { oldStartAt?: string; newStartAt?: string; createdAt: string }>;
  pendings: Array<Omit<PendingRow, "newStartAt" | "expiresAt" | "createdAt"> & { newStartAt?: string; expiresAt: string; createdAt: string }>;
  messages: Array<Omit<ChatMessageRow, "createdAt"> & { createdAt: string }>;
  drafts: Array<[string, Draft]>;
}

const iso = (d?: Date) => (d ? d.toISOString() : undefined);
const revive = (s?: string) => (s ? new Date(s) : undefined);

/** Doctors always come from constants and are never persisted. */
export function serializeState(s: Store): SerializedState {
  return {
    users: s.users,
    appointments: s.appointments.map((a) => ({ ...a, startAt: a.startAt.toISOString(), createdAt: a.createdAt.toISOString(), updatedAt: a.updatedAt.toISOString() })),
    changes: s.changes.map((c) => ({ ...c, oldStartAt: iso(c.oldStartAt), newStartAt: iso(c.newStartAt), createdAt: c.createdAt.toISOString() })),
    pendings: s.pendings.map((p) => ({ ...p, newStartAt: iso(p.newStartAt), expiresAt: p.expiresAt.toISOString(), createdAt: p.createdAt.toISOString() })),
    messages: s.messages.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
    drafts: [...s.drafts.entries()],
  };
}

export function deserializeState(raw: SerializedState): Store {
  return {
    doctors: DOCTORS,
    users: raw.users ?? [],
    appointments: (raw.appointments ?? []).map((a) => ({ ...a, startAt: new Date(a.startAt), createdAt: new Date(a.createdAt), updatedAt: new Date(a.updatedAt) })),
    changes: (raw.changes ?? []).map((c) => ({ ...c, oldStartAt: revive(c.oldStartAt), newStartAt: revive(c.newStartAt), createdAt: new Date(c.createdAt) })),
    pendings: (raw.pendings ?? []).map((p) => ({ ...p, newStartAt: revive(p.newStartAt), expiresAt: new Date(p.expiresAt), createdAt: new Date(p.createdAt) })),
    messages: (raw.messages ?? []).map((m) => ({ ...m, createdAt: new Date(m.createdAt) })),
    drafts: new Map(raw.drafts ?? []),
  };
}

const globalPool = globalThis as unknown as { __shifacarePool?: Pool };
function pool(databaseUrl: string): Pool {
  if (!globalPool.__shifacarePool) {
    const needsSsl = /supabase\.(co|com)/.test(databaseUrl) || databaseUrl.includes("sslmode=");
    // pg-connection-string treats sslmode=require as verify-full and lets it
    // override the ssl option below, which fails against Supabase's pooler
    // certificate chain. Strip sslmode and control SSL explicitly instead.
    let connectionString = databaseUrl;
    try {
      const url = new URL(databaseUrl);
      url.searchParams.delete("sslmode");
      url.searchParams.delete("uselibpqcompat");
      connectionString = url.toString();
    } catch { /* keep original; pg will surface the parse error */ }
    globalPool.__shifacarePool = new Pool({
      connectionString,
      max: 3,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }
  return globalPool.__shifacarePool;
}

// Fixed advisory-lock key: every instance serializes on the same lock, which
// is what keeps double-booking impossible across serverless instances.
const LOCK_KEY = 727_202_612;

const inStore = new AsyncLocalStorage<true>();

/**
 * Run fn against the store, persisting to Postgres when DATABASE_URL is set.
 * Load and save happen inside one transaction holding an advisory lock, so
 * concurrent requests (even on different instances) never interleave.
 * Without DATABASE_URL this is a pass-through over the in-memory store.
 */
export async function withStore<T>(fn: () => Promise<T> | T): Promise<T> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl || inStore.getStore()) return fn();

  const client: PoolClient = await pool(databaseUrl).connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock($1)", [LOCK_KEY]);
    await client.query(
      `CREATE TABLE IF NOT EXISTS shifacare_state (
         id int PRIMARY KEY,
         state jsonb NOT NULL,
         updated_at timestamptz NOT NULL DEFAULT now()
       )`,
    );
    const { rows } = await client.query<{ state: SerializedState }>(
      "SELECT state FROM shifacare_state WHERE id = 1",
    );
    globalStore.__shifacareStore = rows[0] ? deserializeState(rows[0].state) : seedStore();

    const result = await inStore.run(true, fn);

    await client.query(
      `INSERT INTO shifacare_state (id, state, updated_at) VALUES (1, $1::jsonb, now())
       ON CONFLICT (id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`,
      [JSON.stringify(serializeState(store()))],
    );
    await client.query("COMMIT");
    return result;
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
