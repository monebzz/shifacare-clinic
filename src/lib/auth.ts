import { SignJWT, jwtVerify } from "jose";
import { env } from "./env";
import type { ErrorCode, Role, UserDTO } from "./types";
import type { UserRow } from "./store";

export class ApiError extends Error {
  constructor(public status: number, public code: ErrorCode, message: string) { super(message); }
}
export const toApiError = (e: unknown) =>
  e instanceof ApiError ? { code: e.code, message: e.message } : { code: "INTERNAL" as ErrorCode, message: "Something went wrong. Please try again." };
export const errorResponse = (e: unknown) => {
  const body = toApiError(e);
  return Response.json({ error: body }, { status: e instanceof ApiError ? e.status : 500 });
};

const secret = () => new TextEncoder().encode(env.SESSION_SECRET);
export interface Session { sub: string; role: Role; name: string; doctorSlug?: string }

export async function signSession(user: UserRow): Promise<string> {
  return new SignJWT({ role: user.role, name: user.name, doctorSlug: user.doctorSlug })
    .setProtectedHeader({ alg: "HS256" }).setSubject(user.id)
    .setIssuedAt().setExpirationTime("7d").sign(secret());
}
export function sessionCookie(token: string): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `session=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${7 * 24 * 3600}${secure}`;
}
export const clearCookie = "session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0";

export async function requireAuth(req: Request): Promise<Session> {
  const cookie = req.headers.get("cookie") ?? "";
  const token = cookie.split(";").map((c) => c.trim()).find((c) => c.startsWith("session="))?.slice(8);
  if (!token) throw new ApiError(401, "UNAUTHENTICATED", "Session expired");
  try {
    const { payload } = await jwtVerify(token, secret());
    return { sub: payload.sub!, role: payload.role as Role, name: payload.name as string, doctorSlug: payload.doctorSlug as string | undefined };
  } catch { throw new ApiError(401, "UNAUTHENTICATED", "Session expired"); }
}
export async function requireRole(req: Request, roles: Role[]): Promise<Session> {
  const session = await requireAuth(req);
  if (!roles.includes(session.role)) throw new ApiError(403, "FORBIDDEN", "You do not have access to this.");
  return session;
}
export const userDTO = (u: UserRow): UserDTO => ({ id: u.id, name: u.name, email: u.email, role: u.role, doctorSlug: u.doctorSlug });
