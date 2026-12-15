-- Production Postgres schema for ShifaCare (MASTER_PLAN section 5).
-- The demo runtime uses the seeded in-process store in src/lib/store.ts.
-- Apply with: npx prisma migrate deploy  (never prisma db push)

CREATE TYPE "Role" AS ENUM ('RECEPTION', 'PATIENT', 'DOCTOR');
CREATE TYPE "ApptStatus" AS ENUM ('BOOKED', 'CANCELLED');
CREATE TYPE "ChangeAction" AS ENUM ('BOOKED', 'RESCHEDULED', 'CANCELLED');
CREATE TYPE "PendingType" AS ENUM ('BOOK', 'RESCHEDULE', 'CANCEL');
CREATE TYPE "PendingState" AS ENUM ('OPEN', 'CONFIRMED', 'DECLINED', 'SUPERSEDED', 'FAILED');

CREATE TABLE "Doctor" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "slug" TEXT NOT NULL UNIQUE,
  "name" TEXT NOT NULL,
  "speciality" TEXT NOT NULL,
  "gender" TEXT NOT NULL,
  "workingDays" INTEGER[] NOT NULL,
  "startMinute" INTEGER NOT NULL,
  "endMinute" INTEGER NOT NULL
);

CREATE TABLE "User" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "email" TEXT NOT NULL UNIQUE,
  "passwordHash" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "role" "Role" NOT NULL,
  "doctorId" TEXT REFERENCES "Doctor"("id")
);

CREATE TABLE "Appointment" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "patientId" TEXT NOT NULL REFERENCES "User"("id"),
  "doctorId" TEXT NOT NULL REFERENCES "Doctor"("id"),
  "startAt" TIMESTAMP(3) NOT NULL,
  "status" "ApptStatus" NOT NULL DEFAULT 'BOOKED',
  "reason" TEXT,
  "forChild" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "Appointment_doctorId_startAt_idx" ON "Appointment" ("doctorId", "startAt");
CREATE INDEX "Appointment_patientId_startAt_idx" ON "Appointment" ("patientId", "startAt");

CREATE TABLE "ChangeLog" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "appointmentId" TEXT NOT NULL REFERENCES "Appointment"("id") ON DELETE CASCADE,
  "action" "ChangeAction" NOT NULL,
  "oldStartAt" TIMESTAMP(3),
  "newStartAt" TIMESTAMP(3),
  "byUserId" TEXT NOT NULL,
  "byRole" "Role" NOT NULL,
  "note" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE "PendingAction" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "patientId" TEXT NOT NULL,
  "type" "PendingType" NOT NULL,
  "state" "PendingState" NOT NULL DEFAULT 'OPEN',
  "appointmentId" TEXT,
  "doctorId" TEXT,
  "newStartAt" TIMESTAMP(3),
  "forChild" BOOLEAN NOT NULL DEFAULT false,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "resultReply" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "PendingAction_patientId_state_idx" ON "PendingAction" ("patientId", "state");

CREATE TABLE "ChatMessage" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "patientId" TEXT NOT NULL,
  "role" TEXT NOT NULL,
  "content" TEXT NOT NULL,
  "language" TEXT,
  "meta" JSONB,
  "pendingId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "ChatMessage_patientId_createdAt_idx" ON "ChatMessage" ("patientId", "createdAt");
CREATE INDEX "ChatMessage_pendingId_idx" ON "ChatMessage" ("pendingId");

CREATE TABLE "ChatState" (
  "patientId" TEXT NOT NULL PRIMARY KEY,
  "draft" JSONB NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- No two BOOKED rows may share a doctor slot (the double-booking guarantee)
CREATE UNIQUE INDEX "appointments_doctor_slot_booked"
  ON "Appointment" ("doctorId", "startAt") WHERE "status" = 'BOOKED';
-- No patient may hold two BOOKED appointments at the same instant (defence in depth)
CREATE UNIQUE INDEX "appointments_patient_slot_booked"
  ON "Appointment" ("patientId", "startAt") WHERE "status" = 'BOOKED';
