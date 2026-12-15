"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2 } from "lucide-react";
import AppHeader, { DOCTOR_COLORS, initials } from "@/components/AppHeader";
import { doctorAppointments, me, type SessionInfo } from "@/lib/api";
import type { AppointmentDTO } from "@/lib/types";

export default function DoctorPage() {
  const router = useRouter();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [appointments, setAppointments] = useState<AppointmentDTO[] | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const s = await me();
        if (s.user.role !== "DOCTOR") { router.replace("/"); return; }
        setSession(s);
        setAppointments((await doctorAppointments()).appointments);
      } catch { router.replace("/login"); }
    })();
  }, [router]);
  if (!session) {
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-700" /></main>;
  }
  return (
    <div className="min-h-dvh">
      <AppHeader session={session} />
      <main className="mx-auto max-w-3xl px-4 py-4">
        <h1 className="text-xl font-semibold tracking-tight">Your upcoming appointments</h1>
        {appointments === null ? (
          <div className="mt-4 space-y-3">{[0, 1].map((i) => <div key={i} className="h-20 animate-pulse rounded-xl bg-gray-100" />)}</div>
        ) : appointments.length === 0 ? (
          <div className="mt-4 rounded-xl border border-gray-200 bg-white px-4 py-8 text-center text-sm text-gray-600 shadow-sm">
            <CalendarClock className="mx-auto mb-2 h-6 w-6 text-gray-400" /> No upcoming appointments.
          </div>
        ) : (
          <ul className="mt-4 space-y-3">
            {appointments.map((a) => (
              <li key={a.id} className="flex items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
                <span className="flex h-10 w-10 items-center justify-center rounded-full text-xs font-bold text-white"
                  style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0d9488" }}>{initials(a.patientName ?? "?")}</span>
                <div className="flex-1">
                  <p className="text-sm font-semibold">{a.patientName}{a.forChild ? " (child)" : ""}</p>
                  <p className="text-sm text-gray-600">{a.dateLabel}</p>
                </div>
                <span className="text-lg font-semibold tabular-nums">{a.timeLabel}</span>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
