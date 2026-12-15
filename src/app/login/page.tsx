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
  { name: "Dr. Nadia Rehman", speciality: "General Physician", hours: "Mon–Fri · 10:00–13:00", color: "#0F9D8A" },
  { name: "Dr. Kashif Mir", speciality: "Dentist", hours: "Mon, Wed, Fri · 15:00–18:00", color: "#6D4AFF" },
  { name: "Dr. Amna Farooq", speciality: "Paediatrician", hours: "Tue, Thu · 11:00–14:00", color: "#E07B00" },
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
    <main className="fade-up grid min-h-dvh lg:grid-cols-2">
      {/* Brand panel */}
      <section className="relative overflow-hidden border-b border-hairline text-ink lg:border-b-0 lg:border-r">
        <div className="relative mx-auto flex h-full w-full max-w-xl flex-col px-6 py-6 sm:px-10 sm:py-8 lg:py-12">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-ink text-white">
              <HeartPulse className="h-5.5 w-5.5 sm:h-6 sm:w-6" />
            </span>
            <div className="min-w-0">
              <p className="whitespace-nowrap text-[15px] font-semibold leading-tight tracking-tight sm:text-base">
                ShifaCare <span className="hidden min-[420px]:inline">Family </span>Clinic
              </p>
              <p className="truncate text-xs leading-tight text-muted sm:text-sm">
                <span className="hidden min-[420px]:inline">Islamabad · </span>AI Booking Assistant
              </p>
            </div>
            <span className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full border border-hairline bg-surface px-3 py-1.5 text-[11px] font-medium text-body sm:text-[13px]">
              <CalendarDays className="h-3.5 w-3.5" />
              <span className="sm:hidden">15 Dec 2026</span>
              <span className="hidden sm:inline">Clinic date: Tue 15 Dec 2026</span>
            </span>
          </div>

          <div className="mt-8 sm:mt-10 lg:mt-20">
            <h1 className="max-w-lg text-[clamp(40px,6vw,72px)] font-semibold leading-[1.04] tracking-[-0.04em]">
              Book your visit in plain words.
            </h1>
            <p className="mt-5 max-w-md text-[15px] leading-[1.6] text-body">
              Type in English or Roman Urdu — “parson busy hoon, Friday kar do” works.
              The assistant proposes, you confirm, and only then is anything saved.
            </p>
            <ul className="mt-8 hidden space-y-3 text-sm text-body sm:block">
              <li className="flex items-center gap-2.5">
                <MessageCircle className="h-4 w-4 shrink-0 text-ink" />
                Real schedule checked by code, never guessed by AI
              </li>
              <li className="flex items-center gap-2.5">
                <ShieldCheck className="h-4 w-4 shrink-0 text-ink" />
                Nothing changes until you press Confirm
              </li>
            </ul>
          </div>

          <div className="mt-12 hidden gap-3 sm:grid-cols-3 lg:mt-auto lg:grid lg:pt-16">
            {DOCTORS.map((d) => (
              <div key={d.name} className="rounded-lg border border-hairline bg-surface p-5 transition duration-140 hover:-translate-y-0.5 hover:shadow-raised">
                <span className="block h-2 w-2 rounded-full" style={{ background: d.color }} />
                <p className="mt-4 text-[17px] font-semibold leading-snug tracking-[-0.01em]">{d.name}</p>
                <p className="mt-0.5 text-xs text-muted">{d.speciality}</p>
                <p className="mt-2 text-xs tabular-nums text-muted">{d.hours}</p>
              </div>
            ))}
          </div>
          <p className="mt-6 text-[13px] text-muted lg:mt-8">
            Clinic date: Tue 15 Dec 2026 · Closed Saturday and Sunday · Emergencies: call 1122
          </p>
        </div>
      </section>

      {/* Sign-in panel */}
      <section className="flex items-start justify-center px-6 py-8 sm:px-10 sm:py-12 lg:items-center">
        <div className="w-full max-w-[460px] rounded-xl border border-hairline bg-surface p-6 sm:p-10">
          <h2 className="text-[clamp(28px,3.4vw,40px)] font-semibold leading-[1.1] tracking-[-0.03em]">Welcome back</h2>
          <p className="mt-3 text-[15px] leading-[1.6] text-body">
            Log in to book, reschedule or cancel an appointment — or pick a demo account below.
          </p>

          {error && (
            <div role="alert" className="mt-6 flex items-start gap-2.5 rounded-md border border-danger/30 bg-danger-bg px-4 py-3 text-sm text-danger">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" /> {error}
            </div>
          )}

          <form onSubmit={submit} className="mt-6 space-y-4 sm:mt-7 sm:space-y-5">
            <div>
              <label htmlFor="email" className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Email</label>
              <input id="email" type="email" autoComplete="username" required value={email}
                onChange={(e) => setEmail(e.target.value)} placeholder="bilal@shifacare.example"
                className="mt-2 h-12 w-full rounded-md border border-hairline-strong bg-surface px-4 text-[15px] outline-none transition placeholder:text-faint focus:border-ink focus:ring-2 focus:ring-focus/30" />
            </div>
            <div>
              <label htmlFor="password" className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Password</label>
              <div className="relative mt-2">
                <input id="password" type={show ? "text" : "password"} autoComplete="current-password" required value={password}
                  onChange={(e) => setPassword(e.target.value)} placeholder="Your password"
                  className="h-12 w-full rounded-md border border-hairline-strong bg-surface px-4 pr-12 text-[15px] outline-none transition placeholder:text-faint focus:border-ink focus:ring-2 focus:ring-focus/30" />
                <button type="button" aria-label={show ? "Hide password" : "Show password"} onClick={() => setShow(!show)}
                  className="absolute right-1 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-muted transition hover:bg-surface-muted hover:text-ink">
                  {show ? <EyeOff className="h-4.5 w-4.5" /> : <Eye className="h-4.5 w-4.5" />}
                </button>
              </div>
            </div>
            <button type="submit" disabled={busy}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-primary text-[15px] font-medium text-white transition duration-140 hover:bg-primary-hover active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-primary-disabled disabled:text-faint">
              {busy ? <Loader2 className="h-4.5 w-4.5 animate-spin" /> : null}
              {busy ? "Logging in…" : "Log in"}
              {!busy && <ArrowRight className="h-4.5 w-4.5" />}
            </button>
          </form>

          <div className="mt-7 sm:mt-9">
            <div className="flex items-center gap-3" aria-hidden>
              <span className="h-px flex-1 bg-hairline" />
              <span className="text-[11px] font-medium uppercase tracking-[0.12em] text-muted">Demo accounts</span>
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
                    className={`flex min-h-12 items-center gap-2.5 rounded-md border px-3.5 py-2.5 text-left transition duration-140 ${
                      i === 0 ? "col-span-2" : ""
                    } ${selected
                      ? "border-[1.5px] border-ink bg-surface-muted"
                      : "border-hairline bg-surface hover:bg-surface-muted"}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                      selected ? "bg-ink text-white" : "bg-surface-muted text-ink"}`}>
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

          <p className="mt-8 text-center text-[13px] leading-relaxed text-muted">
            AI understands, code decides. Nothing changes until you confirm.
          </p>
        </div>
      </section>
    </main>
  );
}
