import type { Request, RequestHandler } from "express";
import { HttpError } from "./errorHandler.js";

interface Options {
  windowMs: number;
  max: number;
  /** What is being limited: a user id, an IP address... */
  key: (req: Request) => string;
  /** Message shown to the user; "{seconds}" is replaced by the wait time. */
  message: string;
}

/**
 * Sliding-window rate limiter kept in memory (one server process, which is what this project runs).
 * Every attempt counts, including rejected ones, so hammering the endpoint cannot be used to probe it.
 * Answers 429 with a Retry-After header once `max` attempts happened within `windowMs`.
 */
export function rateLimit({ windowMs, max, key, message }: Options): RequestHandler {
  const hits = new Map<string, number[]>();

  // Drop idle keys so the map cannot grow forever. unref(): this timer never keeps the process alive.
  setInterval(() => {
    const now = Date.now();
    for (const [k, times] of hits) if (times.every((t) => now - t >= windowMs)) hits.delete(k);
  }, Math.max(windowMs, 10_000)).unref();

  return (req, res, next) => {
    const k = key(req);
    const now = Date.now();
    const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs);
    if (recent.length >= max) {
      const seconds = Math.max(1, Math.ceil((recent[0] + windowMs - now) / 1000));
      res.set("Retry-After", String(seconds));
      throw new HttpError(429, message.replace("{seconds}", String(seconds)));
    }
    recent.push(now);
    hits.set(k, recent);
    next();
  };
}
