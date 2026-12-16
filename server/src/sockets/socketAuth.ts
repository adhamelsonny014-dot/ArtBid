import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import type { AuthUser } from "../middleware/auth.js";
import { User, type Role } from "../models/User.js";

/**
 * Name of the httpOnly cookie that holds the JWT.
 * Integration contract with Member 2 (auth): the login route sets this cookie, signed with env.JWT_SECRET,
 * and the payload carries the user id as `id` (or `sub` / `_id` / `userId`).
 */
export const AUTH_COOKIE = "token";

/** Minimal cookie header parser ("a=1; b=2" → { a: "1", b: "2" }). */
export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    const raw = part.slice(eq + 1).trim();
    try {
      out[key] = decodeURIComponent(raw);
    } catch {
      out[key] = raw;
    }
  }
  return out;
}

/**
 * Verifies the JWT from the handshake cookie and loads the user from MongoDB.
 * Returns null for anonymous visitors, bad/expired tokens and deleted users.
 * The user id ALWAYS comes from the verified token, never from anything the client sends.
 */
export async function userFromCookieHeader(cookieHeader: string | undefined): Promise<AuthUser | null> {
  const token = parseCookies(cookieHeader)[AUTH_COOKIE];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, env.JWT_SECRET);
    if (typeof payload !== "object" || payload === null) return null;
    const p = payload as Record<string, unknown>;
    const id = p.id ?? p.sub ?? p._id ?? p.userId;
    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) return null;
    // Re-read the user so a deleted account (or a changed role) is never trusted from an old token.
    const user = await User.findById(id).select("name role").lean();
    if (!user) return null;
    return { id: String(user._id), role: user.role as Role, name: user.name };
  } catch {
    return null; // invalid signature, expired, malformed
  }
}
