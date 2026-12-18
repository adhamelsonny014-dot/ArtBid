import type { ZodType, output } from "zod";
import { HttpError } from "./errorHandler.js";

/** Parses a request body; on failure answers 400 with the first problem as a plain sentence (the schemas write full sentences). */
export function parseBody<S extends ZodType>(schema: S, body: unknown): output<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) throw new HttpError(400, result.error.issues[0].message);
  return result.data;
}

const OBJECT_ID = /^[a-f\d]{24}$/i;

/** A route id must be exactly 24 hex characters (mongoose.isValidObjectId also accepts any 12-character string). */
export function objectIdParam(value: unknown): string {
  if (typeof value !== "string" || !OBJECT_ID.test(value)) throw new HttpError(400, "Invalid id");
  return value;
}
