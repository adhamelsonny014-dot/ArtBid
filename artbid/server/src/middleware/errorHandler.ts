import type { ErrorRequestHandler } from "express";
import mongoose from "mongoose";
import multer from "multer";
import { ZodError } from "zod";

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// Central error handler: always answers { message } JSON, never a raw stack trace.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof HttpError) return void res.status(err.status).json({ message: err.message });
  if (err instanceof ZodError) {
    const issue = err.issues[0];
    return void res.status(400).json({ message: `${issue.path.join(".") || "input"}: ${issue.message}` });
  }
  if (err instanceof multer.MulterError) {
    const message = err.code === "LIMIT_FILE_SIZE" ? "Image must be 5 MB or smaller" : err.message;
    return void res.status(400).json({ message });
  }
  if (err instanceof mongoose.Error.CastError) return void res.status(400).json({ message: "Invalid id" });
  if (err instanceof mongoose.Error.ValidationError) return void res.status(400).json({ message: err.message });
  // express.json() failures: a broken or oversized request body is the client's fault, not a 500.
  if (err?.type === "entity.parse.failed") return void res.status(400).json({ message: "The request body is not valid JSON" });
  if (err?.type === "entity.too.large") return void res.status(413).json({ message: "The request body is too large" });
  // MongoDB unique-index violation (E11000), e.g. two people registering the same email at the same instant.
  if (err?.code === 11000) return void res.status(409).json({ message: "That value is already in use" });
  console.error(err);
  res.status(500).json({ message: "Something went wrong" });
};
