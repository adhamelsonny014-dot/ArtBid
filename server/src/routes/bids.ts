import { Router } from "express";
import { getBids, postBid } from "../controllers/bidController.js";
import { requireRole } from "../middleware/auth.js";
import { rateLimit } from "../middleware/rateLimit.js";

// Mounted on /api/artworks (see app.ts), so these are /api/artworks/:id/bids.
export const bidRouter = Router();

// 10 bids per 10 seconds per user (spec §11). Runs after requireRole, so req.user is always set.
const bidLimit = rateLimit({
  windowMs: 10_000,
  max: 10,
  key: (req) => req.user!.id,
  message: "You're bidding too fast. Try again in {seconds} seconds.",
});

bidRouter.get("/:id/bids", getBids);
bidRouter.post("/:id/bids", requireRole("buyer"), bidLimit, postBid);
