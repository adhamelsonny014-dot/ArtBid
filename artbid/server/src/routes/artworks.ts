import { Router } from "express";
import {
  createArtwork,
  deleteArtwork,
  getArtwork,
  getImage,
  replaceImage,
  updateArtwork,
} from "../controllers/artworkController.js";
import { requireAuth, requireRole } from "../middleware/auth.js";
import { uploadImage } from "../middleware/upload.js";

import { listArtworks } from "../controllers/galleryController.js";

export const artworkRouter = Router();

// Member 2 adds "/:id/bids".
artworkRouter.get("/", listArtworks);
artworkRouter.post("/", requireRole("artist", "admin"), ...uploadImage(true), createArtwork);
artworkRouter.get("/:id", getArtwork);
artworkRouter.patch("/:id", requireAuth, updateArtwork);
artworkRouter.delete("/:id", requireAuth, deleteArtwork);
artworkRouter.get("/:id/image", getImage);
artworkRouter.put("/:id/image", requireAuth, ...uploadImage(true), replaceImage);
