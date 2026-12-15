export type Role = "RECEPTION" | "PATIENT" | "DOCTOR";
export type ErrorCode = "INVALID_CREDENTIALS" | "UNAUTHENTICATED" | "FORBIDDEN" | "VALIDATION" | "RATE_LIMITED" | "AI_UNAVAILABLE" | "PENDING_NOT_FOUND" | "NOT_FOUND" | "INTERNAL";
export interface ApiErrorBody { error: { code: ErrorCode; message: string } }
export interface UserDTO { id: string; name: string; email: string; role: Role; doctorSlug?: string }
export interface AppointmentDTO {
  id: string; doctorSlug: string; doctorName: string; speciality: string;
  dateStr: string; dateLabel: string; dateShort: string; timeLabel: string; startAtIso: string;
  status: "BOOKED" | "CANCELLED"; patientName?: string; forChild?: boolean;
  lastChange?: { action: "BOOKED" | "RESCHEDULED" | "CANCELLED"; label: string; atIso: string };
}
export interface AlternativeDTO {
  doctorSlug: string; doctorName: string; dateStr: string; dateLabel: string; dateShort: string;
  timeLabel: string; startAtIso: string;
}
export type CardState = "pending" | "confirmed" | "declined" | "expired" | "failed";
export interface CardDTO {
  pendingId: string; type: "book" | "reschedule" | "cancel"; title: string;
  lines: { label: string; value: string }[]; note?: string;
  confirmLabel: string; cancelLabel: string; expiresAtIso: string; state: CardState;
}
/** Appointment pass shown after a confirmed book/reschedule (never for cancel). */
export interface PassDTO {
  appointmentId: string; doctorSlug: string; doctorName: string; speciality: string;
  patientName: string; dateLabel: string; dateShort: string; timeLabel: string;
  startAtIso: string; endAtIso: string; forChild?: boolean;
}
export type Outcome = "ok" | "slot_taken" | "patient_conflict" | "closed" | "off_day" | "outside_hours" | "off_grid" | "in_past" | "need_info" | "guard" | "expired" | "error";
export interface ChatResult {
  reply: string; card: CardDTO | null; alternatives: AlternativeDTO[]; appointmentsChanged: boolean;
  outcome: Outcome; language: "en" | "ur"; mode?: "book" | "reschedule"; appointmentId?: string;
  kind?: "emergency"; trace?: string[]; pass?: PassDTO | null;
}
export type StreamEvent = { type: "stage"; text: string } | ({ type: "result" } & ChatResult) | { type: "error"; error: ApiErrorBody["error"] };
export interface HistoryMessage {
  id: string; role: "user" | "assistant"; content: string; card?: CardDTO; alternatives?: AlternativeDTO[];
  mode?: "book" | "reschedule"; appointmentId?: string; createdAtIso: string;
  kind?: "emergency"; trace?: string[]; pass?: PassDTO;
}
export interface HistoryEntry {
  id: string; action: "BOOKED" | "RESCHEDULED" | "CANCELLED"; appointmentId: string; patientName: string;
  doctorName: string; doctorSlug: string; oldLabel?: string; newLabel?: string; byLabel: string;
  text: string; createdAtIso: string;
}
export interface DoctorDTO { slug: string; name: string; speciality: string; workingDays: number[]; startMinute: number; endMinute: number; color: string }
export interface AvailabilityDay {
  dateStr: string; dateLabel: string; dateShort: string; workingDay: boolean; freeCount: number;
}
export interface AvailabilitySlot { timeLabel: string; startAtIso: string; free: boolean; taken: boolean }
export interface AvailabilityDaysResponse { doctor: DoctorDTO; days: AvailabilityDay[] }
export interface AvailabilitySlotsResponse {
  doctor: DoctorDTO; dateStr: string; dateLabel: string; workingDay: boolean; slots: AvailabilitySlot[];
}
