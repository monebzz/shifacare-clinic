"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CalendarPlus, CalendarX, Loader2, RefreshCw, RotateCcw } from "lucide-react";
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
    const id = setInterval(() => { if (document.visibilityState === "visible") refresh().catch(() => {}); }, 15000);
    return () => clearInterval(id);
  }, [router, refresh]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  if (!session) {
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-teal-700" /></main>;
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

  return (
    <div className="min-h-dvh">
      <AppHeader session={session} />
      {toast && (
        <div role="status" className="fixed bottom-4 left-1/2 z-30 -translate-x-1/2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm text-white shadow-lg">{toast}</div>
      )}
      <main className="mx-auto max-w-6xl px-4 py-4">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="text-xl font-semibold tracking-tight">Reception</h1>
          <span className="text-xs text-gray-500">{updatedAt && `Last updated ${updatedAt}`}</span>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <label className="sr-only" htmlFor="doctor-filter">Filter by doctor</label>
            <select id="doctor-filter" value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)}
              className="min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm">
              <option value="">All doctors</option>
              {doctors.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
            </select>
            <label className="sr-only" htmlFor="date-filter">Filter by date</label>
            <input id="date-filter" type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
              className="min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-sm" />
            <label className="flex min-h-11 items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 text-sm">
              <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)} />
              Show cancelled
            </label>
            <button type="button" aria-label="Refresh" onClick={() => refresh().catch(() => setToast("Connection problem. Please retry."))}
              className="flex h-11 w-11 items-center justify-center rounded-lg border border-gray-300 bg-white hover:bg-gray-50">
              <RefreshCw className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => setResetOpen(true)}
              className="flex min-h-11 items-center gap-1.5 rounded-lg border border-red-300 bg-white px-3.5 text-sm font-medium text-red-700 hover:bg-red-50">
              <RotateCcw className="h-4 w-4" /> Reset demo data
            </button>
          </div>
        </div>

        {slotStrip && (
          <section aria-label="Availability" className="mt-4 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-semibold">{selectedDoctor!.name} on {dateFilter}</h2>
            <div className="mt-2 flex flex-wrap gap-2">
              {slotStrip.map((s) => (
                <span key={s.time} className={`rounded-full px-3 py-1.5 text-sm tabular-nums ring-1 ${
                  s.booked ? "bg-gray-900 text-white ring-gray-900" : "bg-white text-teal-800 ring-teal-600"}`}>
                  {s.time} {s.booked ? "booked" : "free"}
                </span>
              ))}
            </div>
          </section>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-[1fr_360px]">
          <section aria-label="Appointments" className="overflow-x-auto rounded-xl border border-gray-200 bg-white shadow-sm">
            {appointments === null ? (
              <div className="space-y-3 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-lg bg-gray-100" />)}</div>
            ) : visible.length === 0 ? (
              <p className="p-6 text-center text-sm text-gray-600">No appointments match these filters.</p>
            ) : (
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead>
                  <tr className="border-b border-gray-200 text-xs uppercase tracking-wide text-gray-500">
                    <th className="px-4 py-3 font-medium">Patient</th>
                    <th className="px-4 py-3 font-medium">Doctor</th>
                    <th className="px-4 py-3 font-medium">Date</th>
                    <th className="px-4 py-3 font-medium">Time</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-4 py-3 font-medium">Last change</th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((a) => (
                    <tr key={a.id} className={`border-b border-gray-100 last:border-0 ${a.status === "CANCELLED" ? "text-gray-400" : ""} ${flashIds.has(a.id) ? "row-flash" : ""}`}>
                      <td className="px-4 py-3 font-medium">{a.patientName}{a.forChild ? " (child)" : ""}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-gray-50 px-2.5 py-1 text-xs font-medium ring-1 ring-gray-200">
                          <span className="h-2 w-2 rounded-full" style={{ background: DOCTOR_COLORS[a.doctorSlug] }} />
                          {a.doctorName}
                        </span>
                      </td>
                      <td className="px-4 py-3">{a.dateLabel}</td>
                      <td className="px-4 py-3 font-medium tabular-nums">{a.timeLabel}</td>
                      <td className="px-4 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-medium ring-1 ${
                          a.status === "BOOKED" ? "bg-emerald-50 text-emerald-700 ring-emerald-200" : "bg-red-50 text-red-700 ring-red-200"}`}>
                          {a.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-xs">{a.lastChange?.label ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section aria-label="Change history" className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <h2 className="text-base font-semibold">Change history</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-sm text-gray-600">No changes yet.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {history.map((entry) => {
                  const Icon = ACTION_ICON[entry.action];
                  return (
                    <li key={entry.id} className="flex gap-2.5 text-sm">
                      <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-teal-50 text-teal-700 ring-1 ring-teal-200">
                        <Icon className="h-3.5 w-3.5" />
                      </span>
                      <span>{entry.text}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </div>
      </main>

      {resetOpen && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/40 px-4" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="w-full max-w-sm rounded-xl bg-white p-6 shadow-lg">
            <h2 id="reset-title" className="text-base font-semibold">Reset demo data?</h2>
            <p className="mt-2 text-sm text-gray-600">All appointments and chats will be restored to the original seed.</p>
            <div className="mt-5 flex gap-2">
              <button type="button" disabled={resetting} onClick={() => setResetOpen(false)}
                className="min-h-11 flex-1 rounded-lg border border-gray-300 text-sm font-medium hover:bg-gray-50 disabled:opacity-60">
                Keep data
              </button>
              <button type="button" disabled={resetting} onClick={doReset}
                className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-lg bg-red-600 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-60">
                {resetting && <Loader2 className="h-4 w-4 animate-spin" />} Reset
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
