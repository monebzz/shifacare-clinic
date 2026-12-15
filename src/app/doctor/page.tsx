"use client";
import { Fragment, useEffect, useState } from "react";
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
      <main className="mx-auto w-full max-w-[860px] px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="text-3xl font-semibold tracking-tight">Your upcoming appointments</h1>
        <p className="mt-1.5 text-sm text-muted">
          {session.user.name} · clinic date {session.clinicDateLabel}. Patients book and move visits through the assistant; this list updates on refresh.
        </p>
        {appointments === null ? (
          <div className="mt-6 space-y-3">{[0, 1].map((i) => <div key={i} className="h-24 animate-pulse rounded-3xl bg-hairline-soft" />)}</div>
        ) : appointments.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-hairline bg-card px-5 py-12 text-center shadow-card">
            <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-clinic-soft text-clinic-dark">
              <CalendarClock className="h-6 w-6" />
            </span>
            <p className="mt-3 text-[15px] font-medium">No upcoming appointments</p>
            <p className="mt-1 text-sm text-muted">New bookings will appear here once patients confirm them.</p>
          </div>
        ) : (
          <>
            <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-2 rounded-3xl border border-hairline bg-card px-5 py-4 shadow-card">
              <p className="text-sm"><span className="text-xl font-semibold tabular-nums tracking-tight">{appointments.length}</span>{" "}
                <span className="text-muted">booked {appointments.length === 1 ? "visit" : "visits"}</span></p>
              <span aria-hidden className="hidden h-8 w-px bg-hairline sm:block" />
              <p className="text-sm text-muted">Next: <span className="font-semibold tabular-nums text-ink">{appointments[0].dateShort} · {appointments[0].timeLabel}</span>
                {" "}with {appointments[0].patientName}</p>
            </div>
            <ul className="mt-5 space-y-3.5">
              {appointments.map((a, i) => (
                <Fragment key={a.id}>
                {(i === 0 || appointments[i - 1].dateLabel !== a.dateLabel) && (
                  <li aria-hidden className="pt-2 text-xs font-semibold uppercase tracking-[0.14em] text-muted first:pt-0">
                    {a.dateLabel}
                  </li>
                )}
                <li className="overflow-hidden rounded-3xl border border-hairline bg-card shadow-card transition hover:shadow-lift">
                  <div className="flex items-center gap-4 p-5">
                    <span aria-hidden className="hidden h-12 w-1.5 shrink-0 rounded-full sm:block"
                      style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0d9488" }} />
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
                      style={{ background: DOCTOR_COLORS[a.doctorSlug] ?? "#0d9488" }}>{initials(a.patientName ?? "?")}</span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-base font-semibold tracking-tight">
                        {a.patientName}{a.forChild ? <span className="font-normal text-muted"> · child visit</span> : ""}
                      </p>
                      <p className="mt-0.5 text-sm text-muted">{a.dateLabel}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-2xl font-semibold leading-none tabular-nums tracking-tight">{a.timeLabel}</p>
                      <span className="mt-2 inline-block rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold tracking-wide text-emerald-700 ring-1 ring-emerald-200">
                        {a.status}
                      </span>
                    </div>
                  </div>
                </li>
                </Fragment>
              ))}
            </ul>
          </>
        )}
      </main>
    </div>
  );
}
