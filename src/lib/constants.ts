export interface DoctorDef {
  slug: string; name: string; speciality: string; gender: "f" | "m";
  workingDays: number[]; startMinute: number; endMinute: number; color: string;
}
export const DOCTORS: DoctorDef[] = [
  { slug: "nadia", name: "Dr. Nadia Rehman", speciality: "General Physician", gender: "f", workingDays: [1, 2, 3, 4, 5], startMinute: 600, endMinute: 780, color: "#0d9488" },
  { slug: "kashif", name: "Dr. Kashif Mir", speciality: "Dentist", gender: "m", workingDays: [1, 3, 5], startMinute: 900, endMinute: 1080, color: "#7c3aed" },
  { slug: "amna", name: "Dr. Amna Farooq", speciality: "Paediatrician", gender: "f", workingDays: [2, 4], startMinute: 660, endMinute: 840, color: "#d97706" },
];
export const doctorBySlug = (slug: string) => DOCTORS.find((d) => d.slug === slug);

// defaults must match the challenge pack exactly (MASTER_PLAN section 1.3 / 1.4)
export const DEMO_PASSWORD = "Demo123!";
export const SEED_USERS = [
  { email: "reception@shifacare.example", role: "RECEPTION" as const, name: "Reception" },
  { email: "bilal@shifacare.example", role: "PATIENT" as const, name: "Bilal Hassan" },
  { email: "usama@shifacare.example", role: "PATIENT" as const, name: "Usama Tariq" },
  { email: "rabia@shifacare.example", role: "PATIENT" as const, name: "Rabia Anwar" },
  { email: "hira@shifacare.example", role: "PATIENT" as const, name: "Hira Siddiqui" },
  { email: "nadia@shifacare.example", role: "DOCTOR" as const, name: "Dr. Nadia Rehman", doctorSlug: "nadia" },
  { email: "kashif@shifacare.example", role: "DOCTOR" as const, name: "Dr. Kashif Mir", doctorSlug: "kashif" },
  { email: "amna@shifacare.example", role: "DOCTOR" as const, name: "Dr. Amna Farooq", doctorSlug: "amna" },
];
export const SEED_APPOINTMENTS = [
  { id: "seed-bilal", patientEmail: "bilal@shifacare.example", doctorSlug: "nadia", dateStr: "2026-12-17", timeStr: "11:00", forChild: false },
  { id: "seed-usama", patientEmail: "usama@shifacare.example", doctorSlug: "kashif", dateStr: "2026-12-16", timeStr: "16:00", forChild: false },
  { id: "seed-rabia", patientEmail: "rabia@shifacare.example", doctorSlug: "amna", dateStr: "2026-12-17", timeStr: "11:00", forChild: true },
];
