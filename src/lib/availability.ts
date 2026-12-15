import type { DoctorDef } from "./constants";
import { addDays, clinicNowUtc, clinicToday, formatLong, formatShort } from "./clinic-date";
import { daySlots, isWorkingDay } from "./schedule";
import { doctorDTO } from "./serialize";
import { store } from "./store";
import type { AvailabilityDaysResponse, AvailabilitySlot, AvailabilitySlotsResponse } from "./types";

// Session-scoped availability for the booking wizard. `taken` means the
// doctor's slot is booked by someone else (never who); `free` is false for
// taken slots, the patient's own conflicting appointment, and past slots.
function slotsForDay(patientId: string, doctor: DoctorDef, dateStr: string): AvailabilitySlot[] {
  const db = store();
  const now = clinicNowUtc().getTime();
  return daySlots(doctor, dateStr).map((slot) => {
    const t = slot.startAtUtc.getTime();
    const taken = db.appointments.some((a) =>
      a.status === "BOOKED" && a.doctorSlug === doctor.slug &&
      a.patientId !== patientId && a.startAt.getTime() === t);
    const patientConflict = db.appointments.some((a) =>
      a.status === "BOOKED" && a.patientId === patientId && a.startAt.getTime() === t);
    return {
      timeLabel: slot.timeStr,
      startAtIso: slot.startAtUtc.toISOString(),
      free: !taken && !patientConflict && t > now,
      taken,
    };
  });
}

export function availabilityDays(patientId: string, doctor: DoctorDef, dayCount = 14): AvailabilityDaysResponse {
  const today = clinicToday();
  return {
    doctor: doctorDTO(doctor),
    days: Array.from({ length: dayCount }, (_, i) => {
      const dateStr = addDays(today, i);
      const workingDay = isWorkingDay(doctor, dateStr);
      return {
        dateStr,
        dateLabel: formatLong(dateStr),
        dateShort: formatShort(dateStr),
        workingDay,
        freeCount: workingDay ? slotsForDay(patientId, doctor, dateStr).filter((s) => s.free).length : 0,
      };
    }),
  };
}

export function availabilitySlots(patientId: string, doctor: DoctorDef, dateStr: string): AvailabilitySlotsResponse {
  const workingDay = isWorkingDay(doctor, dateStr);
  return {
    doctor: doctorDTO(doctor),
    dateStr,
    dateLabel: formatLong(dateStr),
    workingDay,
    slots: workingDay ? slotsForDay(patientId, doctor, dateStr) : [],
  };
}
