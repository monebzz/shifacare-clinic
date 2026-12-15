"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle, ArrowRight, CalendarDays, Check, Eye, EyeOff, HeartPulse, Loader2,
  MessageCircle, ShieldCheck,
} from "lucide-react";
import { ApiError, health, login, roleHome } from "@/lib/api";

const DEMO = [
  { label: "Reception", hint: "Front desk", email: "reception@shifacare.example" },
  { label: "Bilal Hassan", hint: "Patient", email: "bilal@shifacare.example" },
  { label: "Usama Tariq", hint: "Patient", email: "usama@shifacare.example" },
  { label: "Rabia Anwar", hint: "Patient", email: "rabia@shifacare.example" },
  { label: "Hira Siddiqui", hint: "Patient", email: "hira@shifacare.example" },
];

const DOCTORS = [
  { name: "Dr. Nadia Rehman", speciality: "General Physician", hours: "Mon–Fri · 10:00–13:00", color: "#0d9488" },
  { name: "Dr. Kashif Mir", speciality: "Dentist", hours: "Mon, Wed, Fri · 15:00–18:00", color: "#7c3aed" },
  { name: "Dr. Amna Farooq", speciality: "Paediatrician", hours: "Tue, Thu · 11:00–14:00", color: "#d97706" },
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
    <main className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Brand panel */}
      <section className="relative overflow-hidden bg-clinic-deep text-white">
        <div aria-hidden className="pointer-events-none absolute -right-32 -top-32 h-96 w-96 rounded-full bg-clinic/40 blur-3xl" />
        <div aria-hidden className="pointer-events-none absolute -bottom-40 -left-24 h-96 w-96 rounded-full bg-brand-green-soft/20 blur-3xl" />
        <div className="relative mx-auto flex h-full w-full max-w-xl flex-col px-5 py-5 sm:px-10 sm:py-7 lg:py-12">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-clinic-dark shadow-lift sm:h-11 sm:w-11">
              <HeartPulse className="h-5.5 w-5.5 sm:h-6 sm:w-6" />
            </span>
            <div className="min-w-0">
              <p className="whitespace-nowrap text-[15px] font-semibold leading-tight tracking-tight sm:text-base">
                ShifaCare <span className="hidden min-[420px]:inline">Family </span>Clinic
              </p>
              <p className="whitespace-nowrap text-xs leading-tight text-white/70 sm:text-sm">
                <span className="hidden min-[420px]:inline">Islamabad · </span>AI Booking Assistant
              </p>
            </div>
            <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1.5 text-[11px] font-medium ring-1 ring-white/20 sm:px-3 sm:text-xs">
              <CalendarDays className="h-3.5 w-3.5" />
              <span className="sm:hidden">15 Dec 2026</span>
              <span className="hidden sm:inline">Tue 15 Dec 2026</span>
            </span>
          </div>

          <div className="mt-5 sm:mt-7 lg:mt-16">
            <h1 className="max-w-md text-[28px] font-semibold leading-[1.12] tracking-tight sm:text-5xl sm:leading-[1.1]">
              Book your visit in plain words.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-relaxed text-white/75 sm:mt-4 sm:text-base">
              Type in English or Roman Urdu — “parson busy hoon, Friday kar do” works.
              The assistant proposes, you confirm, and only then is anything saved.
            </p>
            <ul className="mt-6 hidden space-y-2.5 text-sm text-white/85 sm:block">
              <li className="flex items-center gap-2.5">
                <MessageCircle className="h-4 w-4 shrink-0 text-brand-green-soft" />
                Real schedule checked by code, never guessed by AI
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-brand-green-soft" />
                Nothing changes until you press Confirm
              </li>
            </ul>
          </div>

          <div className="mt-10 hidden gap-3 sm:grid-cols-3 lg:mt-auto lg:grid">
            {DOCTORS.map((d) => (
              <div key={d.name} className="rounded-2xl bg-white/[0.07] p-4 ring-1 ring-white/15 backdrop-blur">
                <span className="block h-2 w-2 rounded-full" style={{ background: d.color }} />
                <p className="mt-3 text-sm font-semibold leading-snug">{d.name}</p>
                <p className="mt-0.5 text-xs text-white/70">{d.speciality}</p>
                <p className="mt-2 text-xs tabular-nums text-white/60">{d.hours}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 hidden text-xs text-white/50 lg:block">
            Clinic date: Tue 15 Dec 2026 · Closed Saturday and Sunday · Emergencies: call 1122
          </p>
        </div>
      </section>

      {/* Sign-in panel */}
      <section className="flex items-start justify-center px-5 py-7 sm:px-8 sm:py-10 lg:items-center lg:py-12">
        <div className="w-full max-w-[430px]">
          <h2 className="text-2xl font-semibold tracking-tight sm:text-3xl">Welcome back</h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            Log in to book, reschedule or cancel an appointment — or pick a demo account below.
          </p>

          {error && (
            <div role="alert" className="mt-5 flex items-start gap-2.5 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800 ring-1 ring-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4 sm:mt-7 sm:space-y-5">
            <div>
              <label htmlFor="email" className="text-sm font-medium">Email</label>
              <input id="email" type="email" autoComplete="username" required value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="bilal@shifacare.example"
                className="mt-2 h-12 w-full rounded-xl border border-hairline bg-card px-4 text-[15px] shadow-card outline-none transition placeholder:text-muted/70 focus:border-clinic focus:ring-4 focus:ring-clinic-soft" />
            </div>
            <div>
              <label htmlFor="password" className="text-sm font-medium">Password</label>
              <div className="relative mt-2">
                <input id="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
                  className="h-12 w-full rounded-xl border border-hairline bg-card px-4 pr-12 text-[15px] shadow-card outline-none transition placeholder:text-muted/70 focus:border-clinic focus:ring-4 focus:ring-clinic-soft" />
                <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}
                  className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:bg-clinic-soft hover:text-clinic-dark">
                  {show ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-clinic text-[15px] font-semibold text-white shadow-lift transition hover:bg-clinic-dark active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-60">
              {busy ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : null}
              {busy ? "Logging in…" : "Log in"}
              {!busy && <ArrowRight className="h-4.5 w-4.5" />}
            </button>
          </form>

          <div className="mt-7 sm:mt-9">
            <div className="flex items-center gap-3" aria-hidden>
              <span className="h-px flex-1 bg-hairline" />
              <span className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">Demo accounts</span>
              <span className="h-px flex-1 bg-hairline" />
            </div>
            <p className="mt-3 text-center text-xs text-muted">
              One tap fills the form. Password for every account:{" "}
              <span className="font-mono font-semibold text-body">Demo123!</span>
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {DEMO.map((d, i) => {
                const selected = email === d.email;
                return (
                  <button key={d.email} type="button"
                    onClick={() => { setEmail(d.email); setPassword("Demo123!"); setError(null); }}
                    className={`flex min-h-12 items-center gap-2.5 rounded-xl border px-3.5 py-2.5 text-left transition ${
                      i === 0 ? "col-span-2" : ""
                    } ${selected
                      ? "border-clinic bg-clinic-soft ring-2 ring-clinic-tint"
                      : "border-hairline bg-card shadow-card hover:border-clinic/50 hover:bg-clinic-soft/50"}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      selected ? "bg-clinic text-white" : "bg-clinic-soft text-clinic-dark"}`}>
                      {selected ? <Check className="h-4 w-4" /> : d.label.split(" ").map((w) => w[0]).slice(0, 2).join("")}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold leading-tight">{d.label}</span>
                      <span className="block text-xs leading-tight text-muted">{d.hint}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <p className="mt-8 text-center text-xs leading-relaxed text-muted">
            AI understands, code decides. Nothing changes until you confirm.
          </p>
        </div>
      </section>
    </main>
  );
}
