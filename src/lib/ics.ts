import type { PassDTO } from "./types";

// Pure .ics builder for an appointment pass (RFC 5545 subset, CRLF endings).
const escapeText = (value: string) =>
  value
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");

const utcStamp = (iso: string) =>
  new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

export function buildIcs(pass: PassDTO, now: Date = new Date()): string {
  const description =
    `${pass.speciality} appointment for ${pass.patientName} with ${pass.doctorName}` +
    `${pass.forChild ? " (for child)" : ""}.`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//ShifaCare Family Clinic//Appointments//EN",
    "BEGIN:VEVENT",
    `UID:${escapeText(pass.appointmentId)}@shifacare-clinic`,
    `DTSTAMP:${utcStamp(now.toISOString())}`,
    `DTSTART:${utcStamp(pass.startAtIso)}`,
    `DTEND:${utcStamp(pass.endAtIso)}`,
    `SUMMARY:${escapeText(`ShifaCare appointment — ${pass.doctorName}`)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `LOCATION:${escapeText("ShifaCare Family Clinic, Islamabad")}`,
    "STATUS:CONFIRMED",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.join("\r\n") + "\r\n";
}
