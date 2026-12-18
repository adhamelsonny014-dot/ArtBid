import mongoose from "mongoose";
import { HttpError } from "../middleware/errorHandler.js";
import { Artwork } from "../models/Artwork.js";
import { Bid } from "../models/Bid.js";
import type { BidPlacedInput } from "./auctionEvents.js";

/** A bid inside the last 60 seconds pushes the end of the auction back by 60 seconds (anti-sniping). */
export const ANTI_SNIPING_MS = 60_000;
/** Same limit the bid box enforces on the client. */
export const MAX_BID = 100_000_000;

/** What the bid controller needs, in exactly the shape Member 3's emitBidPlaced() expects. */
export type PlaceBidResult = BidPlacedInput;

/**
 * Places a bid. The whole thing is ONE MongoDB transaction:
 *
 *   1. Atomic conditional update of the artwork. The filter holds every rule (auction live, not ended, not the
 *      artist's own work, amount >= currentBid + minIncrement), and MongoDB evaluates filter + update as a single
 *      indivisible step on that document. If two bids race, only one of them can match the filter.
 *   2. Insert the bid document in the SAME session, so artworks.currentBid and the bids collection commit or
 *      roll back together and can never disagree.
 *
 * The socket events are NOT sent from here: the caller emits them after this function returns, i.e. after the
 * commit, so a rolled-back bid can never be broadcast.
 */
export async function placeBid(artworkId: string, bidder: { id: string; name: string }, amount: number): Promise<PlaceBidResult> {
  const session = await mongoose.startSession();
  try {
    let result: PlaceBidResult | undefined;

    // withTransaction retries the callback by itself on transient errors (e.g. a write conflict with a competing
    // bid). The retry re-runs the filter, which now fails for the loser and turns into a clean 409 below.
    await session.withTransaction(
      async () => {
        const now = new Date();
        const bidderId = new mongoose.Types.ObjectId(bidder.id);

        // Step 1: atomic conditional update. returnDocument "before" gives us the previous highest bidder
        // in the same atomic step (needed for the "you've been outbid" notification).
        const before = await Artwork.findOneAndUpdate(
          {
            _id: artworkId,
            status: "live",
            auctionEnd: { $gt: now }, // still running
            artist: { $ne: bidderId }, // nobody bids on their own work
            // Must beat the current bid by at least minIncrement, using the values stored in the document itself.
            $expr: { $gte: [amount, { $add: ["$currentBid", "$minIncrement"] }] },
          },
          // Aggregation-pipeline update: lets the anti-sniping rule read auctionEnd inside the SAME atomic update.
          [
            {
              $set: {
                currentBid: amount,
                highestBidder: bidderId,
                bidCount: { $add: ["$bidCount", 1] },
                auctionEnd: {
                  $cond: [
                    { $lte: [{ $subtract: ["$auctionEnd", now] }, ANTI_SNIPING_MS] }, // ends within 60 s?
                    { $add: ["$auctionEnd", ANTI_SNIPING_MS] }, // yes: extend by 60 s
                    "$auctionEnd", // no: leave it
                  ],
                },
              },
            },
          ],
          { returnDocument: "before", session, projection: { "image.data": 0 }, updatePipeline: true },
        ).lean();

        if (!before) throw await explainRejection(artworkId, bidder.id, amount, now, session);

        // Step 2: the bid itself, in the same transaction.
        const [bid] = await Bid.create([{ artwork: artworkId, bidder: bidderId, amount, createdAt: now }], { session });

        const extended = before.auctionEnd.getTime() - now.getTime() <= ANTI_SNIPING_MS;
        result = {
          // Same arithmetic as the pipeline above, so this equals what was written to the database.
          artwork: {
            ...before,
            currentBid: amount,
            bidCount: before.bidCount + 1,
            auctionEnd: extended ? new Date(before.auctionEnd.getTime() + ANTI_SNIPING_MS) : before.auctionEnd,
          },
          bid: { _id: bid._id, amount: bid.amount, createdAt: bid.createdAt },
          bidder,
          previousBidderId: before.highestBidder ? String(before.highestBidder) : null,
        };
      },
      { readConcern: { level: "majority" }, writeConcern: { w: "majority" } },
    );

    return result!;
  } finally {
    await session.endSession();
  }
}

/**
 * The conditional update matched nothing. Read the artwork (inside the transaction, so we see the state that
 * made it fail) and turn that into a 409 that says WHY, in a sentence the bidder can act on.
 */
async function explainRejection(
  artworkId: string,
  userId: string,
  amount: number,
  now: Date,
  session: mongoose.ClientSession,
): Promise<HttpError> {
  const a = await Artwork.findById(artworkId).select("status auctionEnd artist currentBid minIncrement").session(session).lean();
  if (!a) return new HttpError(404, "Artwork not found");
  if (String(a.artist) === userId) return new HttpError(409, "You can't bid on your own artwork");
  if (a.status === "upcoming") return new HttpError(409, "This auction hasn't started yet");
  if (a.status !== "live" || a.auctionEnd <= now) return new HttpError(409, "This auction has ended");
  const minimum = a.currentBid + a.minIncrement;
  if (amount <= a.currentBid) {
    // Typical when two people bid at the same moment: the other bid committed first.
    return new HttpError(409, `You've been outbid: the current bid is ${a.currentBid} EGP. Bid at least ${minimum} EGP.`);
  }
  return new HttpError(409, `Your bid is too low: bid at least ${minimum} EGP (minimum step ${a.minIncrement} EGP).`);
}
