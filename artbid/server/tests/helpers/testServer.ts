/**
 * TEST-ONLY server used by the Part 3 automated tests and the local browser demo (npm run e2e -w server).
 *
 * It mounts the REAL Member 1 + Member 3 routers, sockets, change stream and scheduler. The only things that
 * are not production code are the `member2StandIn` routes below: Member 2's auth and bidService were not in
 * the repository yet, so this file provides the smallest stand-in that follows the agreed contract:
 *   - JWT in an httpOnly cookie named "token", payload { id }  (same check the socket layer uses)
 *   - transactional bid exactly as in spec §5 + anti-sniping, then emitBidPlaced(...) AFTER the commit
 * None of this is imported by src/, so it can never be enabled in the real app.
 */
import { createServer, type Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import cookieParser from "cookie-parser";
import cors from "cors";
import express, { type RequestHandler } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../../src/config/env.js";
import { requireAuth, requireRole } from "../../src/middleware/auth.js";
import { errorHandler, HttpError } from "../../src/middleware/errorHandler.js";
import { Artwork } from "../../src/models/Artwork.js";
import { Bid } from "../../src/models/Bid.js";
import { User } from "../../src/models/User.js";
import { artworkRouter } from "../../src/routes/artworks.js";
import { userRouter } from "../../src/routes/users.js";
import { emitBidPlaced } from "../../src/services/auctionEvents.js";
import { AUTH_COOKIE, userFromCookieHeader } from "../../src/sockets/socketAuth.js";
import { initSocket } from "../../src/sockets/index.js";

const ANTI_SNIPING_MS = 60_000;

export const signToken = (userId: string) => jwt.sign({ id: userId }, env.JWT_SECRET, { expiresIn: "1h" });
export const authCookie = (userId: string) => `${AUTH_COOKIE}=${signToken(userId)}`;

/** Stand-in for Member 2's attachUser: verified JWT cookie → req.user (same shape { id, role, name }). */
const jwtAttachUser: RequestHandler = async (req, _res, next) => {
  const user = await userFromCookieHeader(req.headers.cookie);
  if (user) req.user = user;
  next();
};

/** Stand-in for Member 2's bidService (spec §5). Returns what Member 3 needs to emit the socket events. */
export async function placeBid(artworkId: string, user: { id: string; name: string }, amount: number) {
  if (!Number.isInteger(amount) || amount <= 0) throw new HttpError(400, "amount: must be a positive whole number");
  const session = await mongoose.startSession();
  let result: Parameters<typeof emitBidPlaced>[0] | undefined;
  try {
    await session.withTransaction(async () => {
      const now = new Date();
      // Atomic conditional update; returnDocument "before" tells us who the previous highest bidder was.
      const before = await Artwork.findOneAndUpdate(
        {
          _id: artworkId,
          status: "live",
          auctionEnd: { $gt: now },
          artist: { $ne: user.id },
          $expr: { $gte: [amount, { $add: ["$currentBid", "$minIncrement"] }] },
        },
        { $set: { currentBid: amount, highestBidder: user.id }, $inc: { bidCount: 1 } },
        { returnDocument: "before", session, projection: { "image.data": 0 } },
      ).lean();
      if (!before) {
        const a = await Artwork.findById(artworkId).select("status auctionEnd artist currentBid minIncrement").session(session).lean();
        if (!a) throw new HttpError(404, "Artwork not found");
        if (String(a.artist) === user.id) throw new HttpError(409, "You can't bid on your own artwork");
        if (a.status !== "live" || a.auctionEnd <= now) throw new HttpError(409, "This auction is not open for bids");
        throw new HttpError(409, `Bid at least ${a.currentBid + a.minIncrement} EGP`);
      }
      let auctionEnd = before.auctionEnd;
      if (auctionEnd.getTime() - now.getTime() < ANTI_SNIPING_MS) {
        auctionEnd = new Date(auctionEnd.getTime() + ANTI_SNIPING_MS);
        await Artwork.updateOne({ _id: artworkId }, { $set: { auctionEnd } }, { session });
      }
      const [bid] = await Bid.create([{ artwork: artworkId, bidder: user.id, amount, createdAt: now }], { session });
      result = {
        artwork: { ...before, currentBid: amount, bidCount: before.bidCount + 1, auctionEnd },
        bid: { _id: bid._id, amount, createdAt: bid.createdAt },
        bidder: user,
        previousBidderId: before.highestBidder ? String(before.highestBidder) : null,
      };
    });
  } finally {
    await session.endSession();
  }
  emitBidPlaced(result!); // AFTER the commit
  return result!;
}

function member2StandIn() {
  const r = express.Router();
  // Test login: sets the httpOnly JWT cookie for a seeded account (no password check: test harness only).
  r.post("/api/test/login", async (req, res) => {
    const user = await User.findOne({ email: String(req.body?.email ?? "").toLowerCase() }).select("name role").lean();
    if (!user) throw new HttpError(404, "No such test user");
    res.cookie(AUTH_COOKIE, signToken(String(user._id)), { httpOnly: true, sameSite: "lax" });
    res.json({ id: String(user._id), name: user.name, role: user.role });
  });
  r.post("/api/auth/logout", (_req, res) => void res.clearCookie(AUTH_COOKIE).json({ ok: true }));
  r.get("/api/auth/me", (req, res) => {
    if (!req.user) throw new HttpError(401, "Not logged in");
    res.json(req.user);
  });
  r.post("/api/artworks/:id/bids", requireRole("buyer"), async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, "Invalid id");
    const out = await placeBid(String(req.params.id), req.user!, Number(req.body?.amount));
    res.status(201).json({ bid: out.bid, artwork: { currentBid: out.artwork.currentBid, auctionEnd: out.artwork.auctionEnd } });
  });
  r.get("/api/artworks/:id/bids", async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) throw new HttpError(400, "Invalid id");
    const bids = await Bid.find({ artwork: req.params.id }).sort({ createdAt: -1 }).limit(50).populate("bidder", "name").lean();
    res.json(bids);
  });
  r.get("/api/test/whoami", requireAuth, (req, res) => void res.json(req.user));
  return r;
}

export function buildApp() {
  const app = express();
  app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
  app.use(express.json());
  app.use(cookieParser());
  app.use(jwtAttachUser);
  app.get("/api/health", (_req, res) => void res.json({ ok: true }));
  app.use(member2StandIn());
  app.use("/api/artworks", artworkRouter);
  app.use("/api/users", userRouter);
  app.use("/api", (_req, res) => void res.status(404).json({ message: "Not found" }));
  app.use(errorHandler);
  return app;
}

export async function startServer(port = 0): Promise<{ http: HttpServer; baseUrl: string }> {
  const http = createServer(buildApp());
  initSocket(http);
  await new Promise<void>((resolve) => http.listen(port, resolve));
  const { port: actual } = http.address() as AddressInfo;
  return { http, baseUrl: `http://127.0.0.1:${actual}` };
}
