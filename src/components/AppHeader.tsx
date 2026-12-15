"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, HeartPulse, Loader2, LogOut } from "lucide-react";
import { logout, type SessionInfo } from "@/lib/api";

export const DOCTOR_COLORS: Record<string, string> = { nadia: "#0d9488", kashif: "#7c3aed", amna: "#d97706" };
export const initials = (name: string) =>
  name.replace(/^Dr\.\s*/, "").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase();

export default function AppHeader({ session }: { session: SessionInfo }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <header className="sticky top-0 z-10 border-b border-gray-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-2 px-4 py-3">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-teal-600 text-white">
          <HeartPulse className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold leading-tight">ShifaCare Family Clinic</p>
          <p className="text-xs leading-tight text-gray-500">AI Clinic Booking Assistant</p>
        </div>
        <span title={session.clinicDateLabel} className="ml-1 inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-200">
          <CalendarDays className="h-3.5 w-3.5" /> Clinic date: {session.clinicDateShort}
        </span>
        <span className="ml-auto hidden text-sm text-gray-700 sm:block">{session.user.name}</span>
        <button
          type="button" disabled={busy}
          onClick={async () => { setBusy(true); await logout().catch(() => {}); router.replace("/login"); }}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-gray-300 px-3 text-sm font-medium hover:bg-gray-50 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogOut className="h-4 w-4" />} Log out
        </button>
      </div>
    </header>
  );
}
