import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "./errorHandler.js";
import { detectImageType } from "./upload.js";

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024; // 2 MB is plenty for a profile picture

// Member 3: memory storage only. The file stays in req.file.buffer and is written to MongoDB as BinData.
const multerAvatar = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_AVATAR_BYTES, files: 1 } });

/** Accepts one "avatar" field, checks the real type by magic bytes, sets req.image. */
export const uploadAvatar: RequestHandler[] = [
  (req, res, next) =>
    multerAvatar.single("avatar")(req, res, (err: unknown) => {
      // The shared error handler says "5 MB" for artwork images; avatars have their own limit.
      if (err instanceof multer.MulterError && err.code === "LIMIT_FILE_SIZE")
        return next(new HttpError(400, "Profile picture must be 2 MB or smaller"));
      next(err);
    }),
  (req, _res, next) => {
    if (!req.file) throw new HttpError(400, "Please choose an image");
    const contentType = detectImageType(req.file.buffer);
    if (!contentType) throw new HttpError(400, "Only JPEG, PNG or WebP images are allowed");
    req.image = { data: req.file.buffer, contentType, size: req.file.size, updatedAt: new Date() };
    next();
  },
];
