import type { RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import { env } from "../config/env.js";
import { User, type Role } from "../models/User.js";
import { AUTH_COOKIE } from "../sockets/socketAuth.js";
import { HttpError } from "./errorHandler.js";

export interface AuthUser {
  id: string;
  role: Role;
  name: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

// A forgotten JWT_SECRET must never reach production: anyone could then forge a login cookie.
if (process.env.NODE_ENV === "production" && env.JWT_SECRET === "change_me") {
  throw new Error("JWT_SECRET must be changed from the default before running in production");
}

const TOKEN_TTL_DAYS = 7;
const OBJECT_ID = /^[a-f\d]{24}$/i;

/** Signs the login token. The payload is just { id }: the socket layer (sockets/socketAuth.ts) reads the same shape. */
export const signToken = (userId: string) =>
  jwt.sign({ id: userId }, env.JWT_SECRET, { algorithm: "HS256", expiresIn: `${TOKEN_TTL_DAYS}d` });

// httpOnly: JavaScript in the page can never read the token (XSS can't steal it).
// sameSite=lax: the browser does not send it on cross-site POSTs (CSRF defence).
const cookieOptions = {
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
} as const;

export const setAuthCookie = (res: Response, userId: string) =>
  void res.cookie(AUTH_COOKIE, signToken(userId), { ...cookieOptions, maxAge: TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000 });

export const clearAuthCookie = (res: Response) => void res.clearCookie(AUTH_COOKIE, cookieOptions);

/**
 * Runs on every request: verifies the JWT cookie and sets req.user = { id, role, name }.
 * Visitors without a (valid) cookie simply stay anonymous; requireAuth / requireRole decide what that means.
 * The user is re-read from MongoDB so a deleted account or a changed role is never trusted from an old token.
 */
export const attachUser: RequestHandler = async (req, _res, next) => {
  const token = req.cookies?.[AUTH_COOKIE];
  if (typeof token !== "string" || !token) return next(); // no DB hit for anonymous traffic
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: ["HS256"] });
    const id = typeof payload === "object" ? payload.id : undefined;
    if (typeof id === "string" && OBJECT_ID.test(id)) {
      const user = await User.findById(id).select("name role").lean();
      if (user) req.user = { id: String(user._id), role: user.role as Role, name: user.name };
    }
  } catch (err) {
    // Forged, malformed or expired token → anonymous. Anything else (e.g. the database is down) is a real error.
    if (!(err instanceof jwt.JsonWebTokenError)) return next(err);
  }
  next();
};

export const requireAuth: RequestHandler = (req, _res, next) => {
  if (!req.user) throw new HttpError(401, "Please log in first");
  next();
};

export const requireRole =
  (...roles: Role[]): RequestHandler =>
  (req, _res, next) => {
    if (!req.user) throw new HttpError(401, "Please log in first");
    if (!roles.includes(req.user.role)) throw new HttpError(403, "You don't have permission to do that");
    next();
  };
