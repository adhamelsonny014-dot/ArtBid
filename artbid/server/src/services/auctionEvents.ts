import { getIO, rooms } from "../sockets/index.js";

/**
 * Member 3: every real-time auction event is sent from this one file, so the payloads stay consistent.
 *
 * INTEGRATION CONTRACT WITH MEMBER 2 (bidService):
 * after `session.withTransaction(...)` has COMMITTED, the bid controller calls
 *
 *   emitBidPlaced({ artwork: updated, bid, bidder: req.user, previousBidderId })
 *
 * where `updated` is the artwork returned by the atomic findOneAndUpdate (image.data excluded),
 * `bid` is the inserted Bid document and `previousBidderId` is the highestBidder BEFORE the update.
 * Never call it before the commit, otherwise a rolled-back bid could be broadcast.
 */
export interface BidPlacedInput {
  artwork: {
    _id: unknown;
    title: string;
    currentBid: number;
    bidCount: number;
    minIncrement: number;
    auctionEnd: Date;
    status: string;
  };
  bid: { _id: unknown; amount: number; createdAt: Date };
  bidder: { id: string; name: string };
  previousBidderId: string | null | undefined;
}

export interface BidNewPayload {
  artworkId: string;
  bidId: string;
  amount: number;
  bidderId: string;
  bidderName: string;
  bidCount: number;
  currentBid: number;
  minIncrement: number;
  auctionEnd: string; // may have moved forward because of anti-sniping
  createdAt: string;
}

export function emitBidPlaced({ artwork, bid, bidder, previousBidderId }: BidPlacedInput) {
  const io = getIO();
  const artworkId = String(artwork._id);
  const auctionEnd = new Date(artwork.auctionEnd).toISOString();

  // 1) bid:new → everyone viewing this artwork (updates price, history, countdown).
  const payload: BidNewPayload = {
    artworkId,
    bidId: String(bid._id),
    amount: bid.amount,
    bidderId: bidder.id,
    bidderName: bidder.name,
    bidCount: artwork.bidCount,
    currentBid: artwork.currentBid,
    minIncrement: artwork.minIncrement,
    auctionEnd,
    createdAt: new Date(bid.createdAt).toISOString(),
  };
  io.to(rooms.artwork(artworkId)).emit("bid:new", payload);

  // 2) bid:outbid → ONLY the previous highest bidder's private room (skip if they just raised their own bid).
  if (previousBidderId && String(previousBidderId) !== bidder.id) {
    io.to(rooms.user(String(previousBidderId))).emit("bid:outbid", {
      artworkId,
      title: artwork.title,
      currentBid: artwork.currentBid,
      bidderName: bidder.name,
    });
  }

  // 3) gallery:priceUpdate → gallery cards update their price without reloading.
  io.to(rooms.gallery).emit("gallery:priceUpdate", {
    artworkId,
    currentBid: artwork.currentBid,
    bidCount: artwork.bidCount,
    auctionEnd,
  });
}

/** Scheduler: an upcoming auction just opened. */
export function emitAuctionStarted(artwork: { _id: unknown; title: string; auctionEnd: Date }) {
  const artworkId = String(artwork._id);
  getIO()
    .to([rooms.artwork(artworkId), rooms.gallery])
    .emit("auction:started", { artworkId, title: artwork.title, status: "live", auctionEnd: new Date(artwork.auctionEnd).toISOString() });
}

export interface AuctionEndedPayload {
  artworkId: string;
  title: string;
  status: "sold" | "unsold";
  finalPrice: number;
  winnerId: string | null;
  winnerName: string | null;
  artistId: string;
  endedAt: string;
}

/**
 * Scheduler: an auction just closed.
 * One emit to several rooms: Socket.io delivers it ONCE per socket even if the socket is in more than one
 * of these rooms (e.g. the winner is also watching the artwork page), so nobody gets a duplicate.
 */
export function emitAuctionEnded(payload: AuctionEndedPayload) {
  const targets = [rooms.artwork(payload.artworkId), rooms.gallery, rooms.user(payload.artistId)];
  if (payload.winnerId) targets.push(rooms.user(payload.winnerId));
  getIO().to(targets).emit("auction:ended", payload);
}
