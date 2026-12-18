import type { RequestHandler } from "express";
import { z } from "zod";
import { HttpError } from "../middleware/errorHandler.js";
import { objectIdParam, parseBody } from "../middleware/validate.js";
import { Artwork } from "../models/Artwork.js";
import { Bid } from "../models/Bid.js";
import { emitBidPlaced } from "../services/auctionEvents.js";
import { MAX_BID, placeBid } from "../services/bidService.js";

const bidSchema = z.object({
  amount: z.coerce
    .number({ error: "Enter a whole-number bid" })
    .int("Enter a whole-number bid")
    .min(1, "Enter a bid of at least 1 EGP")
    .max(MAX_BID, `Bids can't be higher than ${MAX_BID.toLocaleString("en-US")} EGP`),
});

// POST /api/artworks/:id/bids { amount }: buyers only (the route adds requireRole + the rate limit).
export const postBid: RequestHandler = async (req, res) => {
  const artworkId = objectIdParam(req.params.id);
  const { amount } = parseBody(bidSchema, req.body);

  const result = await placeBid(artworkId, { id: req.user!.id, name: req.user!.name }, amount); // transaction, committed on return

  // Only now, AFTER the commit, tell everyone (bid:new, bid:outbid, gallery:priceUpdate).
  // The bid is already saved, so a socket problem must not turn a successful bid into an error response.
  try {
    emitBidPlaced(result);
  } catch (err) {
    console.error("Bid committed but the live broadcast failed:", err);
  }

  res.status(201).json({
    bid: { _id: String(result.bid._id), amount: result.bid.amount, createdAt: result.bid.createdAt },
    artwork: {
      _id: artworkId,
      currentBid: result.artwork.currentBid,
      bidCount: result.artwork.bidCount,
      auctionEnd: result.artwork.auctionEnd,
    },
  });
};

// GET /api/artworks/:id/bids: bid history, newest first, bidder names only (?limit=, default 50, max 100).
export const getBids: RequestHandler = async (req, res) => {
  const artworkId = objectIdParam(req.params.id);
  if (!(await Artwork.exists({ _id: artworkId }))) throw new HttpError(404, "Artwork not found");
  const limit = Math.min(100, Math.max(1, Math.floor(Number(req.query.limit)) || 50));

  const bids = await Bid.find({ artwork: artworkId })
    .sort({ createdAt: -1, _id: -1 }) // uses the { artwork: 1, createdAt: -1 } index
    .limit(limit)
    .select("amount createdAt bidder")
    .populate("bidder", "name") // only the name: never email or passwordHash
    .lean();

  // A bid whose bidder account was deleted keeps its place in the history.
  res.json(bids.map((b) => ({ ...b, bidder: b.bidder ?? { _id: null, name: "Former user" } })));
};
