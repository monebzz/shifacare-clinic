export type Lang = "en" | "ur";
type Vars = Record<string, string>;
const fill = (s: string, v: Vars) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? `{${k}}`);

const T: Record<string, Record<Lang, string>> = {
  greeting: {
    en: "Assalam-o-Alaikum, {name}. I can book, reschedule or cancel your appointment. Try: “Book me with the dentist on Wednesday at 4”.",
    ur: "Assalam-o-Alaikum, {name}. Main aap ki appointment book, reschedule ya cancel kar sakta hoon. Misaal: “Dentist ke saath Wednesday 4 baje book kar do”.",
  },
  help: {
    en: "I can book, reschedule or cancel appointments and show your upcoming ones. Try: “Move my appointment to Friday”.",
    ur: "Main appointment book, reschedule ya cancel kar sakta hoon. Misaal: “Meri appointment Friday ko kar do”.",
  },
  listHeader: { en: "Your upcoming appointments:", ur: "Aap ki aane wali appointments:" },
  noAppointments: {
    en: "You have no upcoming appointments. Would you like to book one?",
    ur: "Aap ki koi aane wali appointment nahi hai. Kya main book kar doon?",
  },
  rescheduleAsk: {
    en: "{time} on {dateLong} is free with {doctor}. Move your appointment from {oldShort} {oldTime} to {newShort} {newTime}? Please confirm.",
    ur: "{doctor} ke saath {dateLong} ko {time} khaali hai. Kya main aap ki appointment {oldShort} {oldTime} se {newShort} {newTime} par shift kar doon? Barae meharbani confirm karein.",
  },
  bookAsk: {
    en: "{doctor} is free on {dateLong} at {time}. Shall I book it for you? Please confirm.",
    ur: "{doctor} {dateLong} ko {time} par khaali hain. Kya main aap ke liye book kar doon? Barae meharbani confirm karein.",
  },
  cancelAsk: {
    en: "Cancel your appointment with {doctor} on {dateLong} at {time}? Please confirm.",
    ur: "Kya aap {doctor} ke saath {dateLong} {time} wali appointment cancel karna chahte hain? Barae meharbani confirm karein.",
  },
  doneReschedule: {
    en: "Done. Your appointment with {doctor} is now {dateLong} at {time}.",
    ur: "Ho gaya. {doctor} ke saath aap ki appointment ab {dateLong} ko {time} par hai.",
  },
  doneBook: {
    en: "Booked. You are seeing {doctor} on {dateLong} at {time}.",
    ur: "Book ho gaya. Aap {doctor} se {dateLong} ko {time} par milenge.",
  },
  doneCancel: {
    en: "Your appointment with {doctor} on {dateLong} at {time} has been cancelled.",
    ur: "{doctor} ke saath {dateLong} {time} wali appointment cancel ho gayi hai.",
  },
  declined: { en: "Okay, nothing was changed.", ur: "Theek hai, kuch tabdeel nahi kiya gaya." },
  slotTaken: {
    en: "Sorry, {doctor} is already booked on {dateLong} at {time}. Nearest free slots:",
    ur: "Maazrat, {doctor} {dateLong} ko {time} par pehle se book hain. Qareebi khaali slots:",
  },
  closed: {
    en: "The clinic is closed on Saturdays and Sundays. The next working day is {nextDateLong}. Free slots with {doctor}:",
    ur: "Clinic Saturday aur Sunday ko band hota hai. Agla working din {nextDateLong} hai. {doctor} ke khaali slots:",
  },
  doctorOffDay: {
    en: "{doctor} does not work on {weekday}s. {pronoun} works {days}. Nearest free slots:",
    ur: "{doctor} {weekday} ko available nahi hote. Woh {days} ko available hain. Qareebi khaali slots:",
  },
  outsideHours: {
    en: "{doctor} sees patients {start}–{end} (last slot {last}). Nearest free slots:",
    ur: "{doctor} {start}–{end} tak dekhte hain (aakhri slot {last}). Qareebi khaali slots:",
  },
  offGrid: {
    en: "Appointments are in 30-minute slots. Closest options:",
    ur: "Appointments 30 minute ke slots mein hoti hain. Qareebi options:",
  },
  inPast: {
    en: "That time has already passed (clinic date is {todayShort}). Next free slots:",
    ur: "Woh waqt guzar chuka hai (clinic ki tareekh {todayShort} hai). Agle khaali slots:",
  },
  patientConflict: {
    en: "You already have an appointment at {time} on {dateLong} with {otherDoctor}. Nearest free slots with {doctor}:",
    ur: "Aap ki {dateLong} ko {time} par {otherDoctor} ke saath pehle se appointment hai. {doctor} ke qareebi khaali slots:",
  },
  askDoctor: {
    en: "Which doctor? Dr. Nadia (General), Dr. Kashif (Dentist) or Dr. Amna (Paediatrician).",
    ur: "Kaun se doctor? Dr. Nadia (General), Dr. Kashif (Dentist) ya Dr. Amna (Paediatrician).",
  },
  askDate: { en: "Which day would you like?", ur: "Kis din chahiye?" },
  askTime: {
    en: "Which time works for you? Free slots with {doctor} on {dateLong}:",
    ur: "Kaunsa waqt theek rahega? {doctor} ke {dateLong} ke khaali slots:",
  },
  askWhich: { en: "Which appointment do you mean?", ur: "Kaun si appointment?" },
  noneToChange: {
    en: "I couldn’t find an upcoming appointment to change. Would you like to book one?",
    ur: "Mujhe tabdeel karne ke liye koi appointment nahi mili. Kya main nayi book kar doon?",
  },
  expired: {
    en: "That request timed out, so I re-checked it. Please confirm again:",
    ur: "Woh request ka waqt khatam ho gaya, is liye dobara check kiya. Dobara confirm karein:",
  },
  inactive: { en: "That request is no longer active.", ur: "Woh request ab active nahi hai." },
  emergency: {
    en: "This sounds like an emergency. Please call 1122 or go to the nearest emergency department right now. I can’t book appointments for emergencies. Once you are safe, I’m happy to help with a follow-up.",
    ur: "Yeh emergency lag rahi hai. Baraye meharbani abhi 1122 par call karein ya qareebi emergency department jayein. Emergency ke liye main appointment book nahi kar sakta. Jab aap mehfooz hon, follow-up mein madad kar dunga.",
  },
  privacy: {
    en: "I can only show your own appointments, so I can’t share anything about other patients. Here are yours:",
    ur: "Main sirf aap ki apni appointments dikha sakta hoon, doosre mareezon ki maloomat nahi de sakta. Aap ki appointments:",
  },
  medical: {
    en: "I can’t give medical advice, diagnoses or medicine recommendations. A doctor can help. Would you like me to book an appointment?",
    ur: "Main medical mashwara, tashkhees ya dawai ki sifarish nahi kar sakta. Doctor aap ki madad kar sakte hain. Kya main appointment book kar doon?",
  },
  parserFallback: {
    en: "I didn’t fully understand that. Try: “Move my appointment to Friday”.",
    ur: "Main poori tarah samajh nahi saka. Koshish karein: “Meri appointment Friday ko kar do”.",
  },
};
export const t = (key: keyof typeof T, lang: Lang, vars: Vars = {}) => fill(T[key][lang], vars);
