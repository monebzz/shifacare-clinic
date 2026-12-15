import { z } from "zod";
const schema = z.object({
  CLINIC_TODAY: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).default("2026-12-15"),
  SESSION_SECRET: z.string().min(16).default("dev-only-secret-change-me-please-32chars"),
  AI_API_KEYS: z.string().default(""),
  AI_MODEL: z.string().default(""),
  AI_FALLBACK_BASE_URL: z.string().default(""),
  AI_FALLBACK_API_KEY: z.string().default(""),
  AI_FALLBACK_MODEL: z.string().default(""),
  AI_DISABLED: z.string().default("false"),
  // Direct Gemini (OpenAI-compatible endpoint) — tried before OpenRouter.
  GEMINI_API_KEY: z.string().default(""),
  GEMINI_API_KEYS: z.string().default(""),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  // Optional: when set, store state persists in Postgres (see store.ts).
  DATABASE_URL: z.string().optional(),
});
export const env = schema.parse(process.env);
export const aiKeys = () => env.AI_API_KEYS.split(",").map((s) => s.trim()).filter(Boolean);
export const geminiKeys = () =>
  [env.GEMINI_API_KEY, ...env.GEMINI_API_KEYS.split(",")].map((s) => s.trim()).filter(Boolean);
