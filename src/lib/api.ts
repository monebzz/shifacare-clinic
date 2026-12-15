import type { AlternativeDTO, AppointmentDTO, AvailabilityDaysResponse, AvailabilitySlotsResponse, ChatResult, DoctorDTO, HistoryEntry, HistoryMessage, StreamEvent, UserDTO } from "./types";
export type { AvailabilityDay, AvailabilityDaysResponse, AvailabilitySlot, AvailabilitySlotsResponse, PassDTO } from "./types";

export class ApiError extends Error {
  constructor(public code: string, message: string, public status: number) { super(message); }
}
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init });
  } catch { throw new ApiError("NETWORK", "Connection problem. Please retry.", 0); }
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new ApiError(body?.error?.code ?? "INTERNAL", body?.error?.message ?? "Something went wrong.", res.status);
  return body as T;
}
export interface SessionInfo { user: UserDTO; clinicDateLabel: string; clinicDateShort: string }
export const login = (email: string, password: string) =>
  request<SessionInfo>("/api/login", { method: "POST", body: JSON.stringify({ email, password }) });
export const logout = () => request<{ ok: boolean }>("/api/logout", { method: "POST" });
export const me = () => request<SessionInfo>("/api/me");
export const health = () => request<{ ok: boolean }>("/api/health");
export const myAppointments = () => request<{ appointments: AppointmentDTO[] }>("/api/my-appointments");
export const chatHistory = () => request<{ messages: HistoryMessage[] }>("/api/chat/history");
export const confirmPending = (pendingId: string) =>
  request<ChatResult>("/api/chat/confirm", { method: "POST", body: JSON.stringify({ pendingId }) });
export const declinePending = (pendingId: string) =>
  request<ChatResult>("/api/chat/decline", { method: "POST", body: JSON.stringify({ pendingId }) });
export const pickAlternative = (alt: AlternativeDTO, mode: "book" | "reschedule", appointmentId?: string) =>
  request<ChatResult>("/api/chat/pick-alternative", {
    method: "POST",
    body: JSON.stringify({ doctorSlug: alt.doctorSlug, dateStr: alt.dateStr, timeLabel: alt.timeLabel, mode, appointmentId }),
  });
export const availabilityDays = (doctorSlug: string) =>
  request<AvailabilityDaysResponse>(`/api/availability?doctorSlug=${encodeURIComponent(doctorSlug)}`);
export const availabilitySlots = (doctorSlug: string, dateStr: string) =>
  request<AvailabilitySlotsResponse>(
    `/api/availability?doctorSlug=${encodeURIComponent(doctorSlug)}&dateStr=${encodeURIComponent(dateStr)}`);
export const proposeBooking = (doctorSlug: string, dateStr: string, timeLabel: string, forChild?: boolean) =>
  request<ChatResult>("/api/book/propose", {
    method: "POST",
    body: JSON.stringify({ doctorSlug, dateStr, timeLabel, ...(forChild !== undefined ? { forChild } : {}) }),
  });
export const receptionAppointments = () =>
  request<{ appointments: AppointmentDTO[]; doctors: DoctorDTO[] }>("/api/reception/appointments");
export const receptionHistory = () => request<{ entries: HistoryEntry[] }>("/api/reception/history");
export const resetDemo = () => request<{ ok: boolean }>("/api/reception/reset", { method: "POST" });
export const doctorAppointments = () => request<{ appointments: AppointmentDTO[] }>("/api/doctor/appointments");

export async function streamChat(message: string, onStage: (t: string) => void, signal?: AbortSignal): Promise<ChatResult> {
  let res: Response;
  try {
    res = await fetch("/api/chat", {
      method: "POST", credentials: "include", signal,
      headers: { "Content-Type": "application/json", Accept: "application/x-ndjson" },
      body: JSON.stringify({ message }),
    });
  } catch { throw new ApiError("NETWORK", "Connection problem. Please retry.", 0); }
  if (!(res.headers.get("content-type") ?? "").includes("ndjson")) {
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new ApiError(body?.error?.code ?? "INTERNAL", body?.error?.message ?? "Something went wrong.", res.status);
    return body as ChatResult;
  }
  const reader = res.body!.getReader();
  const dec = new TextDecoder();
  let buf = ""; let result: ChatResult | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    for (let i; (i = buf.indexOf("\n")) >= 0;) {
      const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
      if (!line) continue;
      const ev = JSON.parse(line) as StreamEvent;
      if (ev.type === "stage") onStage(ev.text);
      else if (ev.type === "result") { const { type, ...r } = ev; void type; result = r as ChatResult; }
      else if (ev.type === "error") throw new ApiError(ev.error.code, ev.error.message, 500);
    }
  }
  if (!result) throw new ApiError("INTERNAL", "No response from the assistant.", 500);
  return result;
}
export const roleHome = (role: string) => role === "RECEPTION" ? "/reception" : role === "DOCTOR" ? "/doctor" : "/patient";
export const proposeCancelManual = (appointmentId: string) =>
  request<ChatResult>("/api/book/cancel-propose", { method: "POST", body: JSON.stringify({ appointmentId }) });
export const proposeRescheduleManual = (appointmentId: string, dateStr: string, timeLabel: string) =>
  request<ChatResult>("/api/book/reschedule-propose", {
    method: "POST", body: JSON.stringify({ appointmentId, dateStr, timeLabel }),
  });
