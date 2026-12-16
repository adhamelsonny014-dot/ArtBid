import type { RequestHandler } from "express";
import mongoose, { Types } from "mongoose";
import { Artwork } from "../models/Artwork.js";
import { Bid } from "../models/Bid.js";
import { User } from "../models/User.js";
import { HttpError } from "../middleware/errorHandler.js";
import { detectImageType } from "../middleware/upload.js";

/**
 * Member 3: Users API — watchlist, won artworks, avatar (BinData) and the dashboard queries.
 * Every handler here runs behind requireAuth, so req.user is the verified, logged-in user.
 * List responses never contain image bytes ("-image.data" / { "image.data": 0 }).
 */

/** Validates a route param as an ObjectId, otherwise answers 400 (never lets a bad id reach MongoDB). */
function objectIdParam(value: unknown, what: string): Types.ObjectId {
  if (typeof value !== "string" || !mongoose.isValidObjectId(value)) throw new HttpError(400, `Invalid ${what} id`);
  return new Types.ObjectId(value);
}

/** The logged-in user's id as an ObjectId. Aggregation pipelines do NOT auto-cast strings like find() does. */
const me = (req: { user?: { id: string } }) => new Types.ObjectId(req.user!.id);

/** Fields an artwork card needs. Image metadata (for the ?v= cache-buster) but never image.data. */
const CARD_FIELDS =
  "title artist category image.contentType image.size image.updatedAt startingPrice minIncrement currentBid highestBidder bidCount auctionStart auctionEnd status";

// ───────────────────────────── Profile ─────────────────────────────

// GET /api/users/me/profile — the dashboard's profile tab. No passwordHash, no avatar bytes.
export const getMyProfile: RequestHandler = async (req, res) => {
  const userId = me(req);
  const [user, bidsPlaced, wonCount] = await Promise.all([
    User.findById(userId).select("name email role createdAt watchlist avatar.contentType").lean(),
    Bid.countDocuments({ bidder: userId }), // uses the { bidder: 1 } index
    Artwork.countDocuments({ status: "sold", highestBidder: userId }),
  ]);
  if (!user) throw new HttpError(404, "User not found");
  res.json({
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.createdAt,
    hasAvatar: Boolean(user.avatar?.contentType),
    stats: { bidsPlaced, won: wonCount, watching: user.watchlist?.length ?? 0 },
  });
};

// ───────────────────────────── Watchlist ─────────────────────────────

// POST /api/users/me/watchlist/:artworkId
export const addToWatchlist: RequestHandler = async (req, res) => {
  const artworkId = objectIdParam(req.params.artworkId, "artwork");
  if (!(await Artwork.exists({ _id: artworkId }))) throw new HttpError(404, "Artwork not found");
  // $addToSet only adds the id if it is not already in the array, so double clicks / two tabs
  // can never create duplicates (atomic, no read-modify-write race).
  await User.updateOne({ _id: me(req) }, { $addToSet: { watchlist: artworkId } });
  res.status(201).json({ artworkId: String(artworkId), watching: true });
};

// DELETE /api/users/me/watchlist/:artworkId
export const removeFromWatchlist: RequestHandler = async (req, res) => {
  const artworkId = objectIdParam(req.params.artworkId, "artwork");
  // $pull works even if the artwork was deleted in the meantime.
  await User.updateOne({ _id: me(req) }, { $pull: { watchlist: artworkId } });
  res.json({ artworkId: String(artworkId), watching: false });
};

// GET /api/users/me/watchlist — saved artworks, newest saved first.
export const getWatchlist: RequestHandler = async (req, res) => {
  const user = await User.findById(me(req)).select("watchlist").lean();
  if (!user) throw new HttpError(404, "User not found");
  const savedIds = (user.watchlist ?? []).map(String);

  // POPULATE: replace each ObjectId in users.watchlist with the artwork document (a second query on
  // `artworks` with { _id: { $in: [...] } }), and inside it replace `artist` with the artist's name.
  // `select` keeps the image bytes out of the response.
  const populated = await User.populate(user, {
    path: "watchlist",
    select: CARD_FIELDS,
    populate: { path: "artist", select: "name" },
    options: { lean: true },
  });
  const artworks = (populated.watchlist ?? []) as unknown as Array<{ _id: Types.ObjectId }>;

  // Artworks deleted after being saved disappear from populate; clean their ids out of the user document.
  const found = new Set(artworks.map((a) => String(a._id)));
  const stale = savedIds.filter((id) => !found.has(id));
  if (stale.length) await User.updateOne({ _id: me(req) }, { $pull: { watchlist: { $in: stale.map((id) => new Types.ObjectId(id)) } } });

  res.json(artworks.reverse());
};

// ───────────────────────────── Won ─────────────────────────────

// GET /api/users/me/won — sold artworks where I am the highest bidder.
export const getWonArtworks: RequestHandler = async (req, res) => {
  // POPULATE: `artist` (ObjectId → { _id, name }). currentBid on a sold artwork is the winning price,
  // and auctionEnd is when the auction closed.
  const won = await Artwork.find({ status: "sold", highestBidder: me(req) })
    .select(CARD_FIELDS + " description")
    .populate("artist", "name")
    .sort({ auctionEnd: -1 })
    .lean();
  res.json(won.map((a) => ({ ...a, winningPrice: a.currentBid, completedAt: a.auctionEnd })));
};

// ───────────────────────────── My bids ($lookup) ─────────────────────────────

/**
 * GET /api/users/me/bids — one row per artwork I bid on, with my best bid and whether I'm winning.
 * (Spec §6 lists this route under Member 2's bid endpoints; Member 3's dashboard needs it, so it lives here.
 * If Member 2 ships one too, keep a single route with this response shape.)
 */
export const getMyBids: RequestHandler = async (req, res) => {
  const userId = me(req);
  const rows = await Bid.aggregate([
    // 1. Only my bids. Uses the { bidder: 1 } index on bids.
    { $match: { bidder: userId } },
    // 2. Newest first, so $first below picks my latest bid time.
    { $sort: { createdAt: -1 } },
    // 3. Collapse to one row per artwork: my highest amount, how many times I bid, my last bid time.
    {
      $group: {
        _id: "$artwork",
        myHighestBid: { $max: "$amount" },
        myBidCount: { $sum: 1 },
        lastBidAt: { $first: "$createdAt" },
      },
    },
    // 4. $lookup = left outer join bids → artworks on artwork id. The sub-pipeline projects only the fields we
    //    need, so the image binary is never loaded into the result.
    {
      $lookup: {
        from: "artworks",
        localField: "_id",
        foreignField: "_id",
        as: "artwork",
        pipeline: [
          {
            $project: {
              title: 1, artist: 1, status: 1, currentBid: 1, highestBidder: 1, bidCount: 1,
              minIncrement: 1, auctionStart: 1, auctionEnd: 1, "image.updatedAt": 1,
            },
          },
        ],
      },
    },
    // 5. $lookup returns an array; unwind it to an object. Bids on deleted artworks (empty array) are dropped.
    { $unwind: "$artwork" },
    // 6. Second $lookup: artworks.artist → users, only the name (never email / passwordHash).
    {
      $lookup: {
        from: "users",
        localField: "artwork.artist",
        foreignField: "_id",
        as: "artist",
        pipeline: [{ $project: { name: 1 } }],
      },
    },
    { $unwind: { path: "$artist", preserveNullAndEmptyArrays: true } },
    // 7. Work out my status on each artwork from the joined data.
    { $addFields: { isHighest: { $eq: ["$artwork.highestBidder", userId] } } },
    {
      $addFields: {
        bidStatus: {
          $switch: {
            branches: [
              { case: { $and: [{ $eq: ["$artwork.status", "sold"] }, "$isHighest"] }, then: "won" },
              { case: { $in: ["$artwork.status", ["sold", "unsold"]] }, then: "lost" },
              { case: "$isHighest", then: "winning" },
            ],
            default: "outbid",
          },
        },
      },
    },
    // 8. Most recent activity first.
    { $sort: { lastBidAt: -1 } },
    // 9. Final response shape.
    {
      $project: {
        _id: 0,
        artworkId: "$_id",
        myHighestBid: 1,
        myBidCount: 1,
        lastBidAt: 1,
        bidStatus: 1,
        artwork: {
          _id: "$artwork._id",
          title: "$artwork.title",
          status: "$artwork.status",
          currentBid: "$artwork.currentBid",
          bidCount: "$artwork.bidCount",
          minIncrement: "$artwork.minIncrement",
          auctionStart: "$artwork.auctionStart",
          auctionEnd: "$artwork.auctionEnd",
          imageUpdatedAt: "$artwork.image.updatedAt",
          artist: { _id: "$artist._id", name: "$artist.name" },
        },
      },
    },
  ]);
  res.json(rows);
};

// ───────────────────────────── My artworks ($lookup, artists) ─────────────────────────────

// GET /api/users/me/artworks — the artist's own artworks with live auction statistics.
export const getMyArtworks: RequestHandler = async (req, res) => {
  const userId = me(req);
  const artworks = await Artwork.aggregate([
    // 1. Only my artworks. Uses the { artist: 1 } index.
    { $match: { artist: userId } },
    // 2. Drop the image bytes immediately so they never travel through the rest of the pipeline.
    { $project: { "image.data": 0, description: 0, tags: 0 } },
    // 3. $lookup artworks → bids, then summarise inside the sub-pipeline (uses the { artwork: 1, createdAt: -1 }
    //    index). Only the summary comes back, not every bid document.
    {
      $lookup: {
        from: "bids",
        localField: "_id",
        foreignField: "artwork",
        as: "bidStats",
        pipeline: [
          {
            $group: {
              _id: null,
              uniqueBidders: { $addToSet: "$bidder" },
              lastBidAt: { $max: "$createdAt" },
              highestBid: { $max: "$amount" },
            },
          },
          { $project: { _id: 0, uniqueBidders: { $size: "$uniqueBidders" }, lastBidAt: 1, highestBid: 1 } },
        ],
      },
    },
    { $unwind: { path: "$bidStats", preserveNullAndEmptyArrays: true } },
    // 4. $lookup the current highest bidder's name (users), never any other user field.
    {
      $lookup: {
        from: "users",
        localField: "highestBidder",
        foreignField: "_id",
        as: "highestBidder",
        pipeline: [{ $project: { name: 1 } }],
      },
    },
    { $unwind: { path: "$highestBidder", preserveNullAndEmptyArrays: true } },
    // 5. Derived numbers for the dashboard cards.
    {
      $addFields: {
        uniqueBidders: { $ifNull: ["$bidStats.uniqueBidders", 0] },
        lastBidAt: { $ifNull: ["$bidStats.lastBidAt", null] },
        priceIncrease: { $subtract: ["$currentBid", "$startingPrice"] },
      },
    },
    { $project: { bidStats: 0 } },
    { $sort: { createdAt: -1 } },
  ]);

  const summary = {
    total: artworks.length,
    live: artworks.filter((a) => a.status === "live").length,
    upcoming: artworks.filter((a) => a.status === "upcoming").length,
    sold: artworks.filter((a) => a.status === "sold").length,
    unsold: artworks.filter((a) => a.status === "unsold").length,
    totalBids: artworks.reduce((n, a) => n + a.bidCount, 0),
    revenue: artworks.filter((a) => a.status === "sold").reduce((n, a) => n + a.currentBid, 0),
  };
  res.json({ summary, artworks });
};

// ───────────────────────────── Avatar (BinData) ─────────────────────────────

// PUT /api/users/me/avatar — multipart field "avatar". Always the logged-in user's own document.
export const putMyAvatar: RequestHandler = async (req, res) => {
  const { data, contentType, size } = req.image!;
  // The Buffer is stored as BSON BinData inside the user document. No file, path or URL anywhere.
  await User.updateOne({ _id: me(req) }, { $set: { avatar: { data, contentType } } });
  res.json({ hasAvatar: true, contentType, size, version: Date.now() });
};

// GET /api/users/:id/avatar — raw bytes, or an initials placeholder when the user has no picture.
export const getAvatar: RequestHandler = async (req, res) => {
  const userId = objectIdParam(req.params.id, "user");
  const user = await User.findById(userId).select("name avatar").lean(); // nothing else is read
  if (!user) throw new HttpError(404, "User not found");

  res.set({ "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff" });
  const data = user.avatar?.data as unknown;
  const bytes = data instanceof Buffer ? data : data instanceof mongoose.mongo.Binary ? Buffer.from(data.buffer) : null;
  if (bytes && bytes.length) {
    res.type(detectImageType(bytes) ?? user.avatar?.contentType ?? "application/octet-stream");
    return void res.send(bytes);
  }
  res.type("image/svg+xml").send(initialsSvg(user.name));
};

/** Fallback avatar: the user's initials in gold on the dark theme. */
function initialsSvg(name: string) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("")
      .replace(/[^A-Z0-9؀-ۿ]/g, "") || "?";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128"><rect width="128" height="128" fill="#17171a"/><circle cx="64" cy="64" r="62" fill="none" stroke="#d4a64a" stroke-width="2"/><text x="50%" y="50%" dy=".35em" text-anchor="middle" font-family="Georgia,serif" font-size="48" fill="#d4a64a">${initials}</text></svg>`;
}
