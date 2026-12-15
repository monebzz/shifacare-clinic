"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, RefreshCw, RotateCcw, Users } from "lucide-react";
import AppHeader, { DOCTOR_COLORS } from "@/components/AppHeader";
import {
  ApiError, me, receptionAppointments, receptionHistory, resetDemo, type SessionInfo,
} from "@/lib/api";
import type { AppointmentDTO, DoctorDTO, HistoryEntry } from "@/lib/types";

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
    if (changed.size) { setFlashIds(changed); setTimeout(() => setFlashIds(new Set()), 1200); }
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
    const id = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(id);
  }, [toast]);

  if (!session) {
    return <main className="flex min-h-dvh items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-ink" /></main>;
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
    { label: "Booked appointments", value: appointments === null ? "—" : String(bookedCount),
      caption: nextBooked ? `Next: ${nextBooked.dateShort} · ${nextBooked.timeLabel}` : "Nothing upcoming" },
    { label: "Cancelled", value: appointments === null ? "—" : String(cancelledCount),
      caption: showCancelled ? "Shown in the list below" : "Hidden by the filter" },
    { label: "Doctors on roster", value: doctors.length ? String(doctors.length) : "—",
      caption: doctors.map((d) => d.name.replace(/^Dr\.\s*/, "").split(" ")[0]).join(" · ") || "Loading roster" },
    { label: "Changes recorded", value: String(history.length),
      caption: latestChange ? `Latest: ${latestChange.action.charAt(0) + latestChange.action.slice(1).toLowerCase()} ${latestChange.byLabel}` : "No changes yet" },
  ];

  return (
    <div className="min-h-dvh">
      <AppHeader session={session} />
      {toast && (
        <div role="status" className="bubble-in fixed bottom-5 left-1/2 z-30 flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-md bg-surface-inverse px-5 py-3 text-center text-sm font-medium text-white shadow-overlay"><Check className="h-4 w-4 shrink-0 text-success" /> {toast}</div>
      )}
      <main className="mx-auto w-full max-w-[1200px] px-6 py-10 lg:px-10 lg:py-12">
        <div className="fade-up flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em]">Reception</h1>
            <p className="mt-2 text-[15px] text-body">
              Every booking, reschedule and cancellation — as patients confirm them.
              {updatedAt && <> Last updated {updatedAt}.</>}
            </p>
          </div>
          <button type="button" onClick={() => setResetOpen(true)}
            className="flex min-h-11 items-center gap-1.5 rounded-md border border-danger/30 bg-transparent px-5 text-sm font-medium text-danger transition duration-140 hover:bg-danger-bg active:scale-[0.98]">
            <RotateCcw className="h-4 w-4" /> Reset demo data
          </button>
        </div>

        <div className="fade-up mt-10 grid grid-cols-2 gap-4 lg:grid-cols-4" style={{ animationDelay: "60ms" }}>
          {stats.map((s) => (
            <div key={s.label} className="rounded-lg border border-hairline bg-surface p-5 sm:p-6">
              <p className="text-4xl font-semibold leading-none tabular-nums tracking-[-0.03em]">{s.value}</p>
              <p className="mt-2.5 text-sm text-muted">{s.label}</p>
              <p className="mt-1 truncate text-[13px] tabular-nums text-faint" title={s.caption}>{s.caption}</p>
            </div>
          ))}
        </div>

        <div className="fade-up mt-6 flex flex-wrap items-center gap-2.5 rounded-lg border border-hairline bg-surface p-4" style={{ animationDelay: "120ms" }}>
          <span className="flex items-center gap-2 px-1.5 text-sm font-medium text-muted">
            <Users className="h-4 w-4" /> Filter
          </span>
          <label className="sr-only" htmlFor="doctor-filter">Filter by doctor</label>
          <select id="doctor-filter" value={doctorFilter} onChange={(e) => setDoctorFilter(e.target.value)}
            className="h-12 min-w-[142px] flex-1 rounded-md border border-hairline-strong bg-surface px-4 text-sm outline-none transition focus:border-ink focus:ring-2 focus:ring-focus/30 sm:min-w-0 sm:flex-none">
            <option value="">All doctors</option>
            {doctors.map((d) => <option key={d.slug} value={d.slug}>{d.name}</option>)}
          </select>
          <label className="sr-only" htmlFor="date-filter">Filter by date</label>
          <input id="date-filter" type="date" value={dateFilter} onChange={(e) => setDateFilter(e.target.value)}
            className="h-12 min-w-[142px] flex-1 rounded-md border border-hairline-strong bg-surface px-4 text-sm outline-none transition focus:border-ink focus:ring-2 focus:ring-focus/30 sm:min-w-0 sm:flex-none" />
          <label className="flex h-12 cursor-pointer items-center gap-2 rounded-md border border-hairline-strong bg-surface px-4 text-sm">
            <input type="checkbox" checked={showCancelled} onChange={(e) => setShowCancelled(e.target.checked)}
              className="h-4 w-4 accent-black" />
            Show cancelled
          </label>
          <button type="button" aria-label="Refresh" onClick={() => refresh().catch(() => setToast("Connection problem. Please retry."))}
            className="ml-auto flex h-12 w-12 items-center justify-center rounded-md border border-hairline-strong bg-surface transition duration-140 hover:bg-surface-muted hover:text-ink">
            <RefreshCw className="h-4.5 w-4.5" />
          </button>
        </div>

        {slotStrip && (
          <section aria-label="Availability" className="mt-6 rounded-lg border border-hairline bg-surface p-6">
            <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{selectedDoctor!.name} · {dateFilter}</h2>
            <p className="mt-1 text-[13px] text-muted">Free slots can still be booked by patients in the chat.</p>
            <div className="mt-3.5 flex flex-wrap gap-2">
              {slotStrip.map((s) => (
                <span key={s.time} className={`rounded-full px-3.5 py-2 text-sm font-medium tabular-nums ${
                  s.booked ? "bg-ink text-white" : "bg-surface-muted text-body"}`}>
                  {s.time} · {s.booked ? "booked" : "free"}
                </span>
              ))}
            </div>
          </section>
        )}

        <div className="fade-up mt-6 grid items-start gap-6 lg:grid-cols-12 lg:gap-10" style={{ animationDelay: "180ms" }}>
          <section aria-label="Appointments" className="min-w-0 overflow-hidden rounded-lg border border-hairline bg-surface lg:col-span-8">
            <div className="flex items-center justify-between border-b border-hairline px-6 py-5">
              <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">Appointments</h2>
              <span className="rounded-full bg-surface-muted px-3 py-1 text-[13px] font-medium text-body">
                {appointments === null ? "Loading" : `${visible.length} shown`}
              </span>
            </div>
            {appointments === null ? (
              <div className="space-y-3 p-5">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded-md bg-surface-muted" />)}</div>
            ) : visible.length === 0 ? (
              <p className="px-5 py-10 text-center text-sm text-muted">No appointments match these filters.</p>
            ) : (
              <>
              <ul className="divide-y divide-hairline md:hidden">
                {visible.map((a) => (
                  <li key={a.id} className={`px-4 py-4 ${a.status === "CANCELLED" ? "text-muted" : ""} ${flashIds.has(a.id) ? "row-flash" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="truncate text-[15px] font-semibold">{a.patientName}{a.forChild ? <span className="font-normal text-muted"> (child)</span> : ""}</p>
                        <span className="mt-1.5 inline-flex items-center gap-1.5 rounded-full border border-hairline bg-surface px-2.5 py-1 text-[13px] font-medium">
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
                      <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium uppercase tracking-[0.04em] ${
                        a.status === "BOOKED" ? "bg-success-bg text-success" : "bg-surface-muted text-muted"}`}>
                        {a.status}
                      </span>
                      <span className="text-[13px] text-muted">{a.lastChange?.label ?? "Original booking"}</span>
                    </div>
                  </li>
                ))}
              </ul>
              <div className="nice-scroll hidden overflow-x-auto md:block">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead>
                    <tr className="border-b border-hairline text-[11px] uppercase tracking-[0.12em] text-muted">
                      <th className="px-5 py-3.5 font-medium">Patient</th>
                      <th className="px-3 py-3.5 font-medium">Doctor</th>
                      <th className="px-3 py-3.5 font-medium">Date</th>
                      <th className="px-3 py-3.5 font-medium">Time</th>
                      <th className="px-3 py-3.5 font-medium">Status</th>
                      <th className="px-5 py-3.5 font-medium">Last change</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((a) => (
                      <tr key={a.id} className={`h-16 border-b border-hairline transition last:border-0 hover:bg-surface-muted ${a.status === "CANCELLED" ? "text-muted" : ""} ${flashIds.has(a.id) ? "row-flash" : ""}`}>
                        <td className="whitespace-nowrap px-5 py-4 font-medium">{a.patientName}{a.forChild ? <span className="font-normal text-muted"> (child)</span> : ""}</td>
                        <td className="px-3 py-4">
                          <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-hairline bg-surface px-2.5 py-1 text-[13px] font-medium">
                            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: DOCTOR_COLORS[a.doctorSlug] }} />
                            {a.doctorName}
                          </span>
                        </td>
                        <td className="whitespace-nowrap px-3 py-4 tabular-nums">{a.dateShort} {a.dateStr.slice(0, 4)}</td>
                        <td className="px-3 py-4 text-[15px] font-semibold tabular-nums">{a.timeLabel}</td>
                        <td className="px-3 py-4">
                          <span className={`rounded-full px-2.5 py-1 text-[12px] font-medium uppercase tracking-[0.04em] ${
                            a.status === "BOOKED" ? "bg-success-bg text-success" : "bg-surface-muted text-muted"}`}>
                            {a.status}
                          </span>
                        </td>
                        <td className="min-w-28 px-5 py-4 text-[13px] leading-relaxed text-muted">{a.lastChange?.label ?? "Original booking"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              </>
            )}
          </section>

          <section aria-label="Change history" className="min-w-0 rounded-lg border border-hairline bg-surface p-6 lg:col-span-4">
            <h2 className="text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">Change history</h2>
            <p className="mt-1 text-[13px] text-muted">Newest first. Confirmed changes only.</p>
            {history.length === 0 ? (
              <p className="mt-4 text-sm text-muted">No changes yet.</p>
            ) : (
              <ul className="relative mt-6 space-y-5 before:absolute before:bottom-2 before:left-[5px] before:top-2 before:w-px before:bg-hairline">
                {history.map((entry) => (
                    <li key={entry.id} className="relative flex gap-3.5 text-sm leading-relaxed">
                      <span aria-hidden className={`z-10 mt-[7px] h-2.5 w-2.5 shrink-0 rounded-full ring-4 ring-surface ${
                        entry.action === "BOOKED" ? "bg-success"
                        : entry.action === "RESCHEDULED" ? "bg-warning"
                        : "bg-danger"}`} />
                      <span className="min-w-0 text-body">{entry.text}</span>
                    </li>
                  ))}
              </ul>
            )}
          </section>
        </div>
      </main>

      {resetOpen && (
        <div className="fixed inset-0 z-20 flex items-center justify-center bg-ink/40 px-4" role="dialog" aria-modal="true" aria-labelledby="reset-title">
          <div className="bubble-in w-full max-w-md rounded-xl bg-surface p-6 shadow-overlay sm:p-8">
            <span className="flex h-11 w-11 items-center justify-center rounded-full bg-danger-bg text-danger">
              <RotateCcw className="h-5 w-5" />
            </span>
            <h2 id="reset-title" className="mt-5 text-[22px] font-semibold leading-[1.25] tracking-[-0.02em]">Reset demo data?</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">All appointments and chats will be restored to the original seed — Bilal, Usama and Rabia booked, Hira with none.</p>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" disabled={resetting} onClick={() => setResetOpen(false)}
                className="min-h-12 flex-1 rounded-md border border-hairline-strong text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98] disabled:opacity-60">
                Keep data
              </button>
              <button type="button" disabled={resetting} onClick={doReset}
                className="flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-md bg-danger text-[15px] font-medium text-white transition duration-140 hover:bg-danger-hover active:scale-[0.98] disabled:opacity-60">
                {resetting && <Loader2 className="h-4 w-4 animate-spin" />} Reset demo
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
