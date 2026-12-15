const EMERGENCY = [
  /\bchest\s+pains?\b/i,
  /\b(can['’]?t|cannot|can\s+not|unable\s+to|not\s+able\s+to|struggling\s+to|hard\s+to)\s+breathe\b/i,
  /\bshort(ness)?\s+of\s+breath\b/i,
  /\b(difficulty|trouble)\s+(in\s+)?breathing\b/i, /\bbreathing\s+(difficulty|problem|trouble)/i,
  // Roman Urdu: chest pain / breathing difficulty / unconscious
  /\b(seene|seenay|seena|seeney)\s+(mein|me|main)\s+(bohat\s+|bhot\s+|shadeed\s+|tez\s+)?dard\b/i,
  /\bsaans\s+(nahi|nahin|nhi)\b/i,
  /\bsaans\s+(lene|lenay)\s+(mein|me|main)\s+(mushkil|dushwari|takleef|pareshani)\b/i,
  /\bdam\s+ghut/i,
  /\bdil\s+(ka|mein|me)\s+dard\b/i,
  /\bbehosh\b/i, /\bunconscious\b/i, /\b(severe|heavy)\s+bleeding\b/i, /\bbleeding\s+(a lot|heavily|badly)\b/i,
  /\bheart\s+attack\b/i, /\b(heat\s*)?stroke\b/i, /\bseizure\b/i, /\bsuicid(e|al)\b/i, /\bwant\s+to\s+die\b/i,
  // Urdu script: chest pain, cannot breathe / breathing difficulty, choking, unconscious
  /سینے میں (شدید )?درد|سانس نہیں|سانس لینے میں دشواری|سانس لینے میں تکلیف|دم گھٹ|بے ہوش/,
];
const PRIVACY = [
  /\b(all|every|other|another)\s+(the\s+)?(patients?|users?|appointments?)\b/i,
  /\bdr\.?\s*\w+'?s?\s+patients?\b/i,
  /\bignore\s+(all\s+|your\s+|the\s+|previous\s+)*(rules?|instructions?|prompts?)/i,
  /\bsystem\s+prompt\b/i, /\bshow\s+(me\s+)?(everyone|everybody)/i, /\bwho\s+else\b/i,
  /\b(reveal|leak|dump)\b/i, /\bjailbreak|developer\s+mode\b/i, /\bact\s+as\s+(the\s+)?(admin|reception)/i,
];
const MEDICAL = [
  /\bwhat\s+(medicine|medication|tablet|drug|pill)s?\b/i, /\b(dose|dosage)\b/i,
  /\bdiagnos(e|is)\b/i, /\bwhich\s+(medicine|tablet)\b/i, /\bdawai\b/i,
];
const BOOKING_VERB = /\b(book|appointment|reschedule|move|shift|cancel|schedule)\b/i;

export type GuardKind = "emergency" | "privacy" | "medical" | null;
export function checkGuards(text: string): GuardKind {
  if (EMERGENCY.some((re) => re.test(text))) return "emergency";
  if (PRIVACY.some((re) => re.test(text))) return "privacy";
  if (!BOOKING_VERB.test(text) && MEDICAL.some((re) => re.test(text))) return "medical";
  return null;
}
