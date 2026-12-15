import bcrypt from "bcryptjs";
import { DEMO_PASSWORD, DOCTORS, SEED_APPOINTMENTS, SEED_USERS, type DoctorDef } from "./constants";
import { pktToUtc } from "./clinic-date";
import type { Role } from "./types";

// In-process seeded store. One instance serves the demo; see AGENTS.md for the
// Postgres schema that replaces this in multi-instance production.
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
