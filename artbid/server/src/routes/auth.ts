import { Router } from "express";
import { login, logout, me, register } from "../controllers/authController.js";
import { requireAuth } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";

export const authRouter = Router();

// Slows down password guessing and sign-up spam: 30 attempts per minute per IP address.
const credentialsLimit = rateLimit({
  windowMs: 60_000,
  max: 30,
  key: (req) => req.ip ?? "unknown",
  message: "Too many attempts. Try again in {seconds} seconds.",
});

authRouter.post("/register", credentialsLimit, register);
authRouter.post("/login", credentialsLimit, login);
authRouter.post("/logout", logout);
authRouter.get("/me", requireAuth, me);
