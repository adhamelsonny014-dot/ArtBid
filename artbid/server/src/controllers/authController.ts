import bcrypt from "bcryptjs";
import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errorHandler.js";
import { clearAuthCookie, setAuthCookie } from "../middleware/auth.js";
import { parseBody } from "../middleware/validate.js";
import { User } from "../models/User.js";

const BCRYPT_ROUNDS = 10;
// Only buyers and artists can sign up. "admin" is never accepted from the outside (the seed creates the admin).
const registerSchema = z.object({
  name: z.string({ error: "Enter your name" }).trim().min(2, "Your name must be at least 2 characters").max(60, "Your name is too long"),
  email: z
    .string({ error: "Enter your email" })
    .trim()
    .toLowerCase()
    .pipe(z.email("Enter a valid email address").max(254, "That email address is too long")),
  // bcrypt only looks at the first 72 bytes, so longer passwords would silently be truncated: refuse them instead.
  password: z
    .string({ error: "Enter a password" })
    .min(8, "Your password must be at least 8 characters")
    .refine((p) => Buffer.byteLength(p) <= 72, "Your password is too long (72 bytes at most)"),
  role: z.enum(["buyer", "artist"], { error: "Choose buyer or artist" }).default("buyer"),
});

const loginSchema = z.object({
  email: z.string({ error: "Enter your email" }).trim().toLowerCase(),
  password: z.string({ error: "Enter your password" }).min(1, "Enter your password").max(200),
});

// Compared against when the email is unknown, so "no such user" takes as long as "wrong password" (no account enumeration by timing).
const DUMMY_HASH = bcrypt.hashSync("not-a-real-password", BCRYPT_ROUNDS);

/** The only user shape that ever leaves the server: never the hash, never the avatar bytes. */
const publicUser = (u: { _id: unknown; name: string; email: string; role: string }) => ({
  id: String(u._id),
  name: u.name,
  email: u.email,
  role: u.role,
});

// POST /api/auth/register: creates the account and logs the user in.
export const register: RequestHandler = async (req, res) => {
  const { name, email, password, role } = parseBody(registerSchema, req.body);
  if (await User.exists({ email })) throw new HttpError(409, "An account with this email already exists");
  const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
  // Two simultaneous sign-ups with the same email: the unique index makes one fail (E11000 → 409 in errorHandler).
  const user = await User.create({ name, email, passwordHash, role });
  setAuthCookie(res, String(user._id));
  res.status(201).json({ user: publicUser(user) });
};

// POST /api/auth/login: checks the password and sets the httpOnly JWT cookie.
export const login: RequestHandler = async (req, res) => {
  const { email, password } = parseBody(loginSchema, req.body);
  const user = await User.findOne({ email }).select("name email role passwordHash").lean();
  const ok = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  // One message for both failures, so the response never tells which emails are registered.
  if (!user || !ok) throw new HttpError(401, "Wrong email or password");
  setAuthCookie(res, String(user._id));
  res.json({ user: publicUser(user) });
};

// POST /api/auth/logout: expires the cookie.
export const logout: RequestHandler = (_req, res) => {
  clearAuthCookie(res);
  res.json({ ok: true });
};

// GET /api/auth/me: who is logged in (401 when nobody is).
export const me: RequestHandler = async (req, res) => {
  const user = await User.findById(req.user!.id).select("name email role").lean();
  if (!user) {
    clearAuthCookie(res);
    throw new HttpError(401, "Please log in first");
  }
  res.json({ user: publicUser(user) });
};
