import { Router } from "express";
import {
  addToWatchlist,
  getAvatar,
  getMyArtworks,
  getMyBids,
  getMyProfile,
  getWatchlist,
  getWonArtworks,
  putMyAvatar,
  removeFromWatchlist,
} from "../controllers/userController.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { uploadAvatar } from "../middleware/avatarUpload.js";

// Member 3: /api/users. Every /me route requires a logged-in user and only ever touches that user's data.
export const userRouter = Router();

userRouter.get("/me/profile", requireAuth, getMyProfile);
userRouter.get("/me/bids", requireAuth, getMyBids);
userRouter.get("/me/won", requireAuth, getWonArtworks);
userRouter.get("/me/artworks", requireRole("artist", "admin"), getMyArtworks);

userRouter.get("/me/watchlist", requireAuth, getWatchlist);
userRouter.post("/me/watchlist/:artworkId", requireAuth, addToWatchlist);
userRouter.delete("/me/watchlist/:artworkId", requireAuth, removeFromWatchlist);

userRouter.put("/me/avatar", requireAuth, ...uploadAvatar, putMyAvatar);
userRouter.get("/:id/avatar", getAvatar);
