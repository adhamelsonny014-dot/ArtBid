import type { RequestHandler } from "express";
import { z } from "zod";
import { Artwork, CATEGORIES } from "../models/Artwork.js";
import { User } from "../models/User.js";
import type { AuthUser } from "../middleware/auth.js";
import { HttpError } from "../middleware/errorHandler.js";
import { detectImageType } from "../middleware/upload.js";

const tags = z
  .union([z.string(), z.array(z.string())])
  .transform((v) => (Array.isArray(v) ? v : v.split(",")).map((t) => t.trim().toLowerCase()).filter(Boolean))
  .pipe(z.array(z.string().max(30)).max(10));

const editableFields = {
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().max(2000),
  category: z.enum(CATEGORIES),
  tags,
};
// These change the auction itself, so they are only editable while nobody has bid yet.
const auctionFields = {
  startingPrice: z.coerce.number().int().min(0),
  minIncrement: z.coerce.number().int().min(1),
  auctionStart: z.coerce.date(),
  auctionEnd: z.coerce.date(),
};

const createSchema = z
  .object({
    ...editableFields,
    description: editableFields.description.default(""),
    category: editableFields.category.default("other"),
    tags: tags.default([]),
    ...auctionFields,
    minIncrement: auctionFields.minIncrement.default(50),
  })
  .refine((a) => a.auctionEnd > a.auctionStart, { message: "must be after the start", path: ["auctionEnd"] })
  .refine((a) => a.auctionEnd > new Date(), { message: "must be in the future", path: ["auctionEnd"] });

const updateSchema = z.object({ ...editableFields, ...auctionFields }).partial().strict();

const statusFor = (start: Date) => (start <= new Date() ? "live" : "upcoming");

type LeanArtwork = Record<string, unknown> & { artist: unknown; image?: { contentType: string; size: number; updatedAt: Date } };

function canEdit(artist: unknown, user?: AuthUser) {
  if (!user) return false;
  const artistId = typeof artist === "object" && artist && "_id" in artist ? artist._id : artist;
  return user.role === "admin" || String(artistId) === user.id;
}

/** Never send image bytes in JSON: only the image metadata. */
function toPublic(doc: LeanArtwork, user?: AuthUser) {
  const { image, ...rest } = doc;
  return {
    ...rest,
    image: image && { contentType: image.contentType, size: image.size, updatedAt: image.updatedAt },
    canEdit: canEdit(doc.artist, user),
  };
}

async function loadOwned(id: string, user: AuthUser) {
  const artwork = await Artwork.findById(id).select("-image.data").lean();
  if (!artwork) throw new HttpError(404, "Artwork not found");
  if (!canEdit(artwork.artist, user)) throw new HttpError(403, "Only the artist or an admin can change this artwork");
  return artwork;
}

const id = (req: { params: Record<string, unknown> }) => String(req.params.id);

// GET /api/artworks/:id — details without image bytes, counts a view.
export const getArtwork: RequestHandler = async (req, res) => {
  const artwork = await Artwork.findByIdAndUpdate(id(req), { $inc: { views: 1 } }, { returnDocument: "after" })
    .select("-image.data")
    .populate("artist", "name")
    .populate("highestBidder", "name")
    .lean();
  if (!artwork) throw new HttpError(404, "Artwork not found");
  res.json(toPublic(artwork, req.user));
};

// GET /api/artworks/:id/image — the raw BinData bytes. ?download=1 sends it as a file.
export const getImage: RequestHandler = async (req, res) => {
  const artwork = await Artwork.findById(id(req)).select("title image");
  if (!artwork?.image?.data) throw new HttpError(404, "Image not found");
  const { data } = artwork.image;
  // Trust the bytes over the stored type: the T.A. may paste a different format in Compass without updating contentType.
  const contentType = detectImageType(data) ?? artwork.image.contentType;
  res.set({ "Content-Type": contentType, "Cache-Control": "no-cache" });
  if (req.query.download) {
    const ext = contentType.split("/")[1].replace("jpeg", "jpg");
    const name = artwork.title.replace(/[^\w-]+/g, "_").slice(0, 60) || "artwork";
    res.attachment(`${name}.${ext}`);
  }
  res.send(data);
};

// POST /api/artworks — multipart: "image" file + fields.
export const createArtwork: RequestHandler = async (req, res) => {
  const input = createSchema.parse(req.body);
  const artwork = await Artwork.create({
    ...input,
    artist: req.user!.id,
    image: req.image,
    currentBid: input.startingPrice,
    status: statusFor(input.auctionStart),
  });
  const { image, ...rest } = artwork.toObject();
  res.status(201).json(toPublic({ ...rest, image }, req.user));
};

// PATCH /api/artworks/:id — owner or admin.
export const updateArtwork: RequestHandler = async (req, res) => {
  const input = updateSchema.parse(req.body);
  const current = await loadOwned(id(req), req.user!);
  const touchesAuction = Object.keys(auctionFields).some((k) => k in input);

  const set: Record<string, unknown> = { ...input };
  if (touchesAuction) {
    if (current.status === "sold" || current.status === "unsold") throw new HttpError(409, "This auction has already ended");
    const start = input.auctionStart ?? current.auctionStart;
    const end = input.auctionEnd ?? current.auctionEnd;
    if (end <= start) throw new HttpError(400, "auctionEnd: must be after the start");
    if (end <= new Date()) throw new HttpError(400, "auctionEnd: must be in the future");
    if (input.startingPrice !== undefined) set.currentBid = input.startingPrice;
    set.status = statusFor(start);
  }

  // bidCount: 0 in the filter makes the "no bids yet" check atomic with the write.
  const updated = await Artwork.findOneAndUpdate(
    { _id: current._id, ...(touchesAuction && { bidCount: 0 }) },
    { $set: set },
    { returnDocument: "after", runValidators: true },
  )
    .select("-image.data")
    .populate("artist", "name")
    .populate("highestBidder", "name")
    .lean();
  if (!updated) throw new HttpError(409, "Price and dates can't change once someone has bid");
  res.json(toPublic(updated, req.user));
};

// PUT /api/artworks/:id/image — owner or admin, overwrites the BinData.
export const replaceImage: RequestHandler = async (req, res) => {
  const current = await loadOwned(id(req), req.user!);
  await Artwork.updateOne({ _id: current._id }, { $set: { image: req.image } });
  const { contentType, size, updatedAt } = req.image!;
  res.json({ image: { contentType, size, updatedAt } });
};

// DELETE /api/artworks/:id — owner or admin, only while there are no bids.
export const deleteArtwork: RequestHandler = async (req, res) => {
  const current = await loadOwned(id(req), req.user!);
  const { deletedCount } = await Artwork.deleteOne({ _id: current._id, bidCount: 0 });
  if (!deletedCount) throw new HttpError(409, "Artworks with bids can't be deleted");
  await User.updateMany({ watchlist: current._id }, { $pull: { watchlist: current._id } });
  res.status(204).end();
};
