"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, HeartPulse, Loader2, LogOut } from "lucide-react";
import { logout, type SessionInfo } from "@/lib/api";

export const DOCTOR_COLORS: Record<string, string> = { nadia: "#0F9D8A", kashif: "#6D4AFF", amna: "#E07B00" };
export const initials = (name: string) =>
  name.replace(/^Dr\.\s*/, "").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

const ROLE_LABEL: Record<string, string> = { PATIENT: "Patient", RECEPTION: "Reception", DOCTOR: "Doctor" };

export default function AppHeader({ session }: { session: SessionInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <header className="sticky top-0 z-10 h-[72px] border-b border-hairline bg-white/80 backdrop-blur-[12px]">
      <div className="mx-auto flex h-full w-full max-w-[1200px] items-center gap-3 px-6 lg:px-10">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-ink text-white">
          <HeartPulse className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-semibold leading-tight tracking-[-0.01em]">ShifaCare Family Clinic</p>
          <p className="hidden truncate text-[13px] leading-tight text-muted sm:block">AI Clinic Booking Assistant</p>
          <p className="flex items-center gap-1 truncate text-[11px] font-medium leading-tight text-body sm:hidden">
            <CalendarDays className="h-3 w-3 shrink-0" /> Clinic date: {session.clinicDateShort}
          </p>
        </div>
        <span title={session.clinicDateLabel}
          className="ml-2 hidden shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 text-[13px] font-medium text-body md:inline-flex">
          <CalendarDays className="h-3.5 w-3.5 text-muted" /> Clinic date: {session.clinicDateShort}
        </span>
        <div className="ml-auto flex shrink-0 items-center gap-3">
          <span className="hidden items-center gap-2.5 sm:flex">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-surface-muted text-xs font-semibold text-ink">
              {initials(session.user.name)}
            </span>
            <span className="leading-tight">
              <span className="block max-w-[160px] truncate text-sm font-medium">{session.user.name}</span>
              <span className="block text-[13px] text-muted">{ROLE_LABEL[session.user.role] ?? session.user.role}</span>
            </span>
          </span>
          <button
            type="button" disabled={busy} aria-label="Log out"
            onClick={async () => { setBusy(true); await logout().catch(() => {}); router.replace("/login"); }}
            className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md border border-hairline-strong bg-transparent px-0 text-sm font-medium text-ink transition duration-140 hover:bg-surface-muted active:scale-[0.98] disabled:opacity-50 sm:px-4"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />}
            <span className="hidden sm:inline">Log out</span>
          </button>
        </div>
      </div>
    </header>
  );
}
