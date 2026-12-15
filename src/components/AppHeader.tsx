"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, HeartPulse, Loader2, LogOut } from "lucide-react";
import { logout, type SessionInfo } from "@/lib/api";

export const DOCTOR_COLORS: Record<string, string> = { nadia: "#0d9488", kashif: "#7c3aed", amna: "#d97706" };
export const initials = (name: string) =>
  name.replace(/^Dr\.\s*/, "").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const ROLE_LABEL: Record<string, string> = { PATIENT: "Patient", RECEPTION: "Reception", DOCTOR: "Doctor" };

export default function AppHeader({ session }: { session: SessionInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <header className="sticky top-0 z-10 border-b border-hairline bg-card/90 backdrop-blur-md">
      <div className="mx-auto flex w-full max-w-[1200px] items-center gap-2.5 px-4 py-2.5 sm:gap-3 sm:px-6 sm:py-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-clinic text-white shadow-card sm:h-10 sm:w-10">
          <HeartPulse className="h-5 w-5 sm:h-5.5 sm:w-5.5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight tracking-tight sm:text-[15px]">ShifaCare Family Clinic</p>
          <p className="hidden truncate text-xs leading-tight text-muted sm:block">AI Clinic Booking Assistant</p>
          <p className="flex items-center gap-1 truncate text-[11px] font-medium leading-tight text-clinic-dark sm:hidden">
            <CalendarDays className="h-3 w-3 shrink-0" /> {session.clinicDateShort}
          </p>
        </div>
        <span title={session.clinicDateLabel}
          className="hidden shrink-0 items-center gap-1.5 rounded-full bg-clinic-soft px-3 py-1.5 text-xs font-medium text-clinic-dark ring-1 ring-clinic-tint sm:inline-flex">
          <CalendarDays className="h-3.5 w-3.5" /> Clinic date: {session.clinicDateShort}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-2.5">
          <span className="hidden items-center gap-2.5 sm:flex">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-clinic-deep text-xs font-bold text-white">
              {initials(session.user.name)}
            </span>
            <span className="leading-tight">
              <span className="block max-w-[160px] truncate text-sm font-medium">{session.user.name}</span>
              <span className="block text-xs text-muted">{ROLE_LABEL[session.user.role] ?? session.user.role}</span>
            </span>
          </span>
          <button
            type="button" disabled={busy} aria-label="Log out"
            onClick={async () => { setBusy(true); await logout().catch(() => {}); router.replace("/login"); }}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-full border border-hairline bg-card px-0 text-sm font-medium transition hover:border-clinic/50 hover:bg-clinic-soft/60 active:scale-[0.97] disabled:opacity-50 sm:px-4"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
