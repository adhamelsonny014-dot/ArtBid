import type { RequestHandler } from "express";
import { User, type Role } from "../models/User.js";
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

// shortcut: dev stub, every request acts as the first admin in the DB. Member 2 replaces the body with JWT cookie verification (keep the req.user shape).
export const attachUser: RequestHandler = async (req, _res, next) => {
  const admin = await User.findOne({ role: "admin" }).select("name role").lean();
  if (admin) req.user = { id: String(admin._id), role: admin.role as Role, name: admin.name };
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
