import { Schema, model, type InferSchemaType, type Types } from "mongoose";

export const CATEGORIES = ["painting", "digital", "photography", "sketch", "abstract", "other"] as const;
export const STATUSES = ["upcoming", "live", "sold", "unsold"] as const;
export const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

const imageSchema = new Schema(
  {
    data: { type: Buffer, required: true }, // BSON BinData: the actual image bytes, never a path or URL
    contentType: { type: String, enum: IMAGE_TYPES, required: true },
    size: { type: Number, required: true }, // bytes
    updatedAt: { type: Date, default: Date.now }, // cache-busting version for <img src>
  },
  { _id: false },
);

const artworkSchema = new Schema({
  title: { type: String, required: true, trim: true },
  description: { type: String, default: "" },
  artist: { type: Schema.Types.ObjectId, ref: "User", required: true },
  category: { type: String, enum: CATEGORIES, default: "other" },
  tags: { type: [String], default: [] },
  image: { type: imageSchema, required: true },
  startingPrice: { type: Number, required: true, min: 0 },
  minIncrement: { type: Number, default: 50, min: 1 },
  currentBid: { type: Number, required: true, min: 0 },
  highestBidder: { type: Schema.Types.ObjectId, ref: "User", default: null },
  bidCount: { type: Number, default: 0 },
  auctionStart: { type: Date, required: true },
  auctionEnd: { type: Date, required: true },
  status: { type: String, enum: STATUSES, default: "upcoming" },
  views: { type: Number, default: 0 },
  createdAt: { type: Date, default: Date.now },
});

artworkSchema.index({ status: 1, auctionEnd: 1 });
artworkSchema.index({ category: 1 });
artworkSchema.index({ title: "text", description: "text", tags: "text" });
artworkSchema.index({ artist: 1 });

export type ArtworkDoc = InferSchemaType<typeof artworkSchema> & { _id: Types.ObjectId };
export const Artwork = model("Artwork", artworkSchema);
