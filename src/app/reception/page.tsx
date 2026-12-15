"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarCheck2, CalendarClock, CalendarPlus, CalendarX, History, Loader2, RefreshCw, RotateCcw, Stethoscope, Users } from "lucide-react";
import AppHeader, { DOCTOR_COLORS } from "@/components/AppHeader";
import {
  ApiError, me, receptionAppointments, receptionHistory, resetDemo, type SessionInfo,
} from "@/lib/api";
import type { AppointmentDTO, DoctorDTO, HistoryEntry } from "@/lib/types";

const ACTION_ICON = { BOOKED: CalendarPlus, RESCHEDULED: CalendarClock, CANCELLED: CalendarX };

export default function ReceptionPage() {
  const router = useRouter();
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [appointments, setAppointments] = useState<AppointmentDTO[] | null>(null);
  const [doctors, setDoctors] = useState<DoctorDTO[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [doctorFilter, setDoctorFilter] = useState("");
  const [dateFilter, setDateFilter] = useState("");
  const [showCancelled, setShowCancelled] = useState(true);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<string>("");
  const previous = useRef<Map<string, string>>(new Map());
  const [flashIds, setFlashIds] = useState<Set<string>>(new Set());

  const refresh = useCallback(async () => {
    const [a, h] = await Promise.all([receptionAppointments(), receptionHistory()]);
    const next = new Map(a.appointments.map((x) => [x.id, `${x.dateStr} ${x.timeLabel} ${x.status}`]));
    const changed = new Set<string>();
    next.forEach((value, id) => { if (previous.current.has(id) && previous.current.get(id) !== value) changed.add(id); });
    previous.current = next;
    if (changed.size) { setFlashIds(changed); setTimeout(() => setFlashIds(new Set()), 1700); }
    setAppointments(a.appointments); setDoctors(a.doctors); setHistory(h.entries);
    setUpdatedAt(new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }));
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const s = await me();
        if (s.user.role !== "RECEPTION") { router.replace("/"); return; }
        setSession(s);
        await refresh();
      } catch { router.replace("/login"); }
    })();
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh().catch(() => {}); }, 3000);
    return () => clearInterval(id);
  }, [router, refresh]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  if (!session) {
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-clinic" /></main>;
  }

  const visible = (appointments ?? []).filter((a) =>
    (!doctorFilter || a.doctorSlug === doctorFilter) &&
    (!dateFilter || a.dateStr === dateFilter) &&
    (showCancelled || a.status === "BOOKED"));

  const selectedDoctor = doctors.find((d) => d.slug === doctorFilter);
  const slotStrip = selectedDoctor && dateFilter ? (() => {
    const booked = new Set((appointments ?? [])
      .filter((a) => a.doctorSlug === doctorFilter && a.dateStr === dateFilter && a.status === "BOOKED")
      .map((a) => a.timeLabel));
    const slots: string[] = [];
    for (let m = selectedDoctor.startMinute; m <= selectedDoctor.endMinute - 30; m += 30) {
      slots.push(`${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
    }
    return slots.map((time) => ({ time, booked: booked.has(time) }));
  })() : null;

  async function doReset() {
    setResetting(true);
    try {
      await resetDemo();
      previous.current = new Map();
      await refresh();
      setResetOpen(false);
      setToast("Demo data reset to the original seed.");
    } catch (err) {
      setToast(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
    } finally { setResetting(false); }
  }

  const bookedCount = (appointments ?? []).filter((a) => a.status === "BOOKED").length;
  const cancelledCount = (appointments ?? []).filter((a) => a.status === "CANCELLED").length;
  const nextBooked = (appointments ?? []).filter((a) => a.status === "BOOKED")
    .sort((x, y) => x.startAtIso.localeCompare(y.startAtIso))[0];
  const latestChange = history[0];
  const stats = [
    { label: "Booked appointments", value: appointments === null ? "—" : String(bookedCount), icon: CalendarCheck2,
      caption: nextBooked ? `Next: ${nextBooked.dateShort} · ${nextBooked.timeLabel}` : "Nothing upcoming" },
    { label: "Cancelled", value: appointments === null ? "—" : String(cancelledCount), icon: CalendarX,
      caption: showCancelled ? "Shown in the list below" : "Hidden by the filter" },
    { label: "Doctors on roster", value: doctors.length ? String(doctors.length) : "—", icon: Stethoscope,
      caption: doctors.map((d) => d.name.replace(/^Dr\.\s*/, "").split(" ")[0]).join(" · ") || "Loading roster" },
    { label: "Changes recorded", value: String(history.length), icon: History,
      caption: latestChange ? `Latest: ${latestChange.action.charAt(0) + latestChange.action.slice(1).toLowerCase()} ${latestChange.byLabel}` : "No changes yet" },
  ];

  return (
    <div className="min-h-dvh">
      <AppHeader session={session} />
      {toast && (
        <div role="status" className="fixed bottom-5 left-1/2 z-30 -translate-x-1/2 rounded-full bg-clinic-deep px-5 py-3 text-sm font-medium text-white shadow-lift">{toast}</div>
      )}
      <main className="mx-auto w-full max-w-[1200px] px-4 py-6 sm:px-6 sm:py-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-3xl font-semibold tracking-tight">Reception</h1>
            <p className="mt-1.5 text-sm text-muted">
              Every booking, reschedule and cancellation — as patients confirm them.
              {updatedAt && <> Last updated {updatedAt}.</>}
            </p>
          </div>
          <button type="button" onClick={() => setResetOpen(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-full border border-red-200 bg-card px-4 text-sm font-medium text-red-700 shadow-card transition hover:bg-red-50">
            <RotateCcw className="h-4 w-4" /> Reset demo data
          </button>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          {stats.map((s) => (
            <div key={s.label} className="flex items-start gap-3.5 rounded-xl border border-hairline bg-card p-4 shadow-card sm:p-5">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-clinic-soft text-clinic-dark">
                <s.icon className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <p className="text-[28px] font-semibold leading-none tabular-nums tracking-tight">{s.value}</p>
                <p className="mt-1.5 text-[13px] font-medium leading-tight sm:text-sm">{s.label}</p>
                <p className="mt-1 hidden truncate text-xs tabular-nums text-muted sm:block" title={s.caption}>{s.caption}</p>
              </div>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2.5 rounded-xl border border-hairline bg-card p-3.5 shadow-card">
          <span className="flex items-center gap-2 px-1.5 text-sm font-medium text-muted">
            <Users className="h-4 w-4" /> Filter
          </span>
          <label className="sr-only" htmlFor="doctor-filter">Filter by doctor</label>
          <select id="doctor-filter" value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)}
            className="min-h-11 min-w-[142px] flex-1 rounded-full border border-hairline bg-canvas/60 px-4 text-sm outline-none transition focus:border-clinic focus:ring-4 focus:ring-clinic-soft sm:min-w-0 sm:flex-none">
            <option value="">All doctors</option>
            {doctors.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="date-filter">Filter by date</label>
          <input id="date-filter" type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
            className="min-h-11 min-w-[142px] flex-1 rounded-full border border-hairline bg-canvas/60 px-4 text-sm outline-none transition focus:border-clinic focus:ring-4 focus:ring-clinic-soft sm:min-w-0 sm:flex-none" />
          <label className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-hairline bg-canvas/60 px-4 text-sm">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)}
              className="h-4 w-4 accent-black" />
            Show cancelled
          </label>
          <button type="button" aria-label="Refresh" onClick={() => refresh().catch(() => setToast("Connection problem. Please retry."))}
            className="ml-auto flex h-11 w-11 items-center justify-center rounded-full border border-hairline bg-card transition hover:bg-clinic-soft/60 hover:text-clinic-dark">
            <RefreshCw className="h-4.5 w-4.5" />
          </button>
        </div>

        {slotStrip && (
          <section aria-label="Availability" className="mt-5 rounded-xl border border-hairline bg-card p-5 shadow-card">
            <h2 className="text-[15px] font-semibold tracking-tight">{selectedDoctor!.name} · {dateFilter}</h2>
            <p className="mt-0.5 text-xs text-muted">Free slots can still be booked by patients in the chat.</p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {slotStrip.map((s) => (
                <span key={s.time} className={`rounded-full px-3.5 py-2 text-sm font-medium tabular-nums ring-1 ${
                  s.booked ? "bg-clinic-deep text-white ring-clinic-deep" : "bg-clinic-soft/60 text-clinic-dark ring-clinic-tint"}`}>
                  {s.time} · {s.booked ? "booked" : "free"}
                </span>
              ))}
            </div>
          </section>
        )}

        <div className="mt-5 grid items-start gap-5 lg:grid-cols-[1fr_360px]">
          <section aria-label="Appointments" className="overflow-hidden rounded-xl border border-hairline bg-card shadow-card">
            <div className="flex items-center justify-between border-b border-hairline-soft px-5 py-4">
              <h2 className="text-[15px] font-semibold tracking-tight">Appointments</h2>
              <span className="rounded-full bg-clinic-soft px-3 py-1 text-xs font-medium text-clinic-dark ring-1 ring-clinic-tint">
                {appointments === null ? "Loading" : `${visible.length} shown`}
              </span>
            </div>
            {appointments === null ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-xl bg-hairline-soft" />)}</div>
            ) : visible.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted">No appointments match these filters.</p>
            ) : (
              <>
              <ul className="divide-y divide-hairline-soft md:hidden">
                {visible.map((a) => (
                  <li key={a.id} className={`px-4 py-4 ${a.status === "CANCELLED" ? "text-muted" : ""} ${flashIds.has(a.id) ? "row-flash" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold">{a.patientName}{a.forChild ? <span className="font-normal text-muted"> (child)</span> : ""}</p>
                        <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full bg-canvas px-2.5 py-1 text-xs font-medium ring-1 ring-hairline">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[a.doctorSlug] }} />
                          {a.doctorName}
                        </span>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-lg font-semibold leading-none tabular-nums">{a.timeLabel}</p>
                        <p className="mt-1 text-xs tabular-nums text-muted">{a.dateShort} {a.dateStr.slice(0, 4)}</p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between gap-3">
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ring-1 ${
                        a.status === "BOOKED" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-red-50 text-red-700 ring-red-200"}`}>
                        {a.status}
                      </span>
                      <span className="text-xs text-muted">{a.lastChange?.label ?? "Original booking"}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="nice-scroll hidden overflow-x-auto md:block">
                <table className="w-full min-w-[660px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-hairline-soft bg-canvas/70 text-[11px] uppercase tracking-[0.12em] text-muted">
                      <th className="px-5 py-3 font-semibold">Patient</th>
                      <th className="px-4 py-3 font-semibold">Doctor</th>
                      <th className="px-4 py-3 font-semibold">Date</th>
                      <th className="px-4 py-3 font-semibold">Time</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-5 py-3 font-semibold">Last change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((a) => (
                      <tr key={a.id} className={`border-b border-hairline-soft transition last:border-0 hover:bg-clinic-soft/30 ${a.status === "CANCELLED" ? "text-muted" : ""} ${flashIds.has(a.id) ? "row-flash" : ""}`}>
                        <td className="whitespace-nowrap px-5 py-3.5 font-semibold">{a.patientName}{a.forChild ? <span className="font-normal text-muted"> (child)</span> : ""}</td>
                        <td className="px-4 py-3.5">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full bg-canvas px-2.5 py-1 text-xs font-medium ring-1 ring-hairline">
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[a.doctorSlug] }} />
                            {a.doctorName}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3.5">{a.dateShort} {a.dateStr.slice(0, 4)}</td>
                        <td className="px-4 py-3.5 text-[15px] font-semibold tabular-nums">{a.timeLabel}</td>
                        <td className="px-4 py-3.5">
                          <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide ring-1 ${
                            a.status === "BOOKED" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-red-50 text-red-700 ring-red-200"}`}>
                            {a.status}
                          </span>
                        </td>
                        <td className="min-w-32 px-5 py-3.5 text-xs leading-relaxed text-muted">{a.lastChange?.label ?? "Original booking"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>

          <section aria-label="Change history" className="rounded-xl border border-hairline bg-card p-5 shadow-card">
            <h2 className="text-[15px] font-semibold tracking-tight">Change history</h2>
            <p className="mt-0.5 text-xs text-muted">Newest first. Confirmed changes only.</p>
            {history.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No changes yet.</p>
            ) : (
              <ul className="relative mt-5 space-y-4 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-hairline">
                {history.map((entry) => {
                  const Icon = ACTION_ICON[entry.action];
                  return (
                    <li key={entry.id} className="relative flex gap-3 text-sm leading-relaxed">
                      <span className={`z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ring-4 ring-card ${
                        entry.action === "BOOKED" ? "bg-emerald-50 text-emerald-700"
                        : entry.action === "RESCHEDULED" ? "bg-amber-50 text-amber-700"
                        : "bg-red-50 text-red-600"}`}>
                        <Icon className="h-4 w-4" />
                      </span>
                      <span className="min-w-0 pt-1 text-body">{entry.text}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </main>

      {resetOpen && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-clinic-deep/50 px-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="w-full max-w-md rounded-xl bg-card p-6 shadow-lift sm:p-7">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-red-50 text-red-600 ring-1 ring-red-100">
              <RotateCcw className="h-5 w-5" />
            </span>
            <h2 id="reset-title" className="mt-4 text-xl font-semibold tracking-tight">Reset demo data?</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">All appointments and chats will be restored to the original seed — Bilal, Usama and Rabia booked, Hira with none.</p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" disabled={resetting} onClick={() => setResetOpen(false)}
                className="min-h-12 flex-1 rounded-full border border-hairline text-sm font-medium transition hover:bg-canvas disabled:opacity-60">
                Keep data
              </button>
              <button type="button" disabled={resetting} onClick={doReset}
                className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full bg-red-600 text-sm font-semibold text-white shadow-card transition hover:bg-red-700 disabled:opacity-60">
                {resetting && <Loader2 className="h-4 w-4 animate-spin" />} Reset demo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
