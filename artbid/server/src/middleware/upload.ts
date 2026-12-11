import type { RequestHandler } from "express";
import multer from "multer";
import { HttpError } from "./errorHandler.js";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;

// Memory storage only: the file stays in req.file.buffer and goes straight into MongoDB as BinData. Nothing touches the disk.
const multerImage = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_IMAGE_BYTES, files: 1 } });

// Detect the real type from the first bytes (magic numbers), not the file name or the browser's claim.
export function detectImageType(buf: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
    return "image/png";
  if (buf.length >= 12 && buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP")
    return "image/webp";
  return null;
}

/** Accepts one "image" field; afterwards req.image is set when a valid image was sent. */
export const uploadImage = (required: boolean): RequestHandler[] => [
  multerImage.single("image"),
  (req, _res, next) => {
    if (!req.file) {
      if (required) throw new HttpError(400, "Please choose an image");
      return next();
    }
    const contentType = detectImageType(req.file.buffer);
    if (!contentType) throw new HttpError(400, "Only JPEG, PNG or WebP images are allowed");
    req.image = { data: req.file.buffer, contentType, size: req.file.size, updatedAt: new Date() };
    next();
  },
];

declare global {
  namespace Express {
    interface Request {
      image?: { data: Buffer; contentType: "image/jpeg" | "image/png" | "image/webp"; size: number; updatedAt: Date };
    }
  }
}
