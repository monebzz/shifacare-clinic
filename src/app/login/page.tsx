"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertCircle, CalendarDays, Eye, EyeOff, HeartPulse, Loader2 } from "lucide-react";
import { ApiError, health, login, roleHome } from "@/lib/api";

const DEMO = [
  { label: "Reception", email: "reception@shifacare.example" },
  { label: "Bilal", email: "bilal@shifacare.example" },
  { label: "Usama", email: "usama@shifacare.example" },
  { label: "Rabia", email: "rabia@shifacare.example" },
  { label: "Hira", email: "hira@shifacare.example" },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { health().catch(() => {}); }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const session = await login(email.trim().toLowerCase(), password);
      router.replace(roleHome(session.user.role));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Connection problem. Please retry.");
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center px-4 py-10">
      <div className="w-full max-w-md rounded-xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col items-center text-center">
          <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-teal-600 text-white">
            <HeartPulse className="h-7 w-7" />
          </span>
          <h1 className="mt-4 text-2xl font-semibold tracking-tight">ShifaCare Family Clinic</h1>
          <p className="mt-1 text-sm text-gray-500">AI Clinic Booking Assistant</p>
          <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-teal-50 px-2.5 py-1 text-xs font-medium text-teal-800 ring-1 ring-teal-200">
            <CalendarDays className="h-3.5 w-3.5" /> Clinic date: Tue 15 Dec 2026
          </span>
        </div>

        {error && (
          <div role="alert" className="mt-5 flex items-start gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 ring-1 ring-red-200">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
          </div>
        )}

        <form onSubmit={submit} className="mt-6 space-y-4">
          <div>
            <label htmlFor="email" className="text-sm font-medium">Email</label>
            <input id="email" type="email" autoComplete="username" required value={email}
              onChange={(e) => setEmail(e.target.value)} placeholder="bilal@shifacare.example"
              className="mt-1.5 min-h-11 w-full rounded-lg border border-gray-300 px-3 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
          </div>
          <div>
            <label htmlFor="password" className="text-sm font-medium">Password</label>
            <div className="relative mt-1.5">
              <input id="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="min-h-11 w-full rounded-lg border border-gray-300 px-3 pr-11 text-sm outline-none focus:border-teal-600 focus:ring-2 focus:ring-teal-100" />
              <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}
                className="absolute right-1 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-md text-gray-500 hover:bg-gray-100">
                {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button type="submit" disabled={busy}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-teal-600 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-60">
            {busy && <Loader2 className="h-4 w-4 animate-spin" />} Log in
          </button>
        </form>

        <div className="mt-6 rounded-lg bg-gray-50 p-4 ring-1 ring-gray-200">
          <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">Demo accounts</p>
          <p className="mt-1 text-xs text-gray-600">Tap one to fill the form. Password for all: <span className="font-mono font-medium">Demo123!</span></p>
          <div className="mt-3 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <button key={d.email} type="button"
                onClick={() => { setEmail(d.email); setPassword("Demo123!"); setError(null); }}
                className="min-h-11 rounded-full border border-gray-300 bg-white px-3.5 text-sm font-medium hover:border-teal-600 hover:text-teal-700">
                {d.label}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-5 text-center text-xs text-gray-500">AI understands, code decides. Nothing changes until you confirm.</p>
      </div>
    </main>
  );
}
