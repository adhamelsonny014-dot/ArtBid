import type { RequestHandler } from "express";
import type { QueryFilter } from "mongoose";
import { Artwork, CATEGORIES, STATUSES, type ArtworkDoc } from "../models/Artwork.js";
import { HttpError } from "../middleware/errorHandler.js";

const sorts = {
  endingSoon: { auctionEnd: 1 },
  priceAsc: { currentBid: 1 },
  priceDesc: { currentBid: -1 },
  newest: { createdAt: -1 },
  mostBids: { bidCount: -1 },
} as const;

export const listArtworks: RequestHandler = async (req, res) => {
  function read(key: string) {
    const value = req.query[key];
    if (value !== undefined && typeof value !== "string") throw new HttpError(400, `Invalid ${key}`);
    return value?.trim() || undefined;
  }
  function number(key: string) {
    const value = read(key);
    if (value === undefined) return undefined;
    const result = Number(value);
    if (!Number.isFinite(result) || result < 0) throw new HttpError(400, `Invalid ${key}`);
    return result;
  }

  const page = number("page") ?? 1;
  const limit = number("limit") ?? 12;
  if (!Number.isSafeInteger(page) || page < 1 || page > 1000000 ||
      !Number.isInteger(limit) || limit < 1 || limit > 48) {
    throw new HttpError(400, "Invalid pagination");
  }

  const filter: QueryFilter<ArtworkDoc> = {};
  const status = read("status");
  const category = read("category");
  const search = read("search");
  const minPrice = number("minPrice");
  const maxPrice = number("maxPrice");
  const sort = read("sort") ?? "newest";

  if (status) {
    const match = STATUSES.find((value) => value === status);
    if (!match) throw new HttpError(400, "Invalid status");
    filter.status = match;
  }
  if (category) {
    const match = CATEGORIES.find((value) => value === category);
    if (!match) throw new HttpError(400, "Invalid category");
    filter.category = match;
  }
  if (search) {
    if (search.length > 150) throw new HttpError(400, "Search is too long");
    filter.$text = { $search: search };
  }
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new HttpError(400, "Minimum price must be at most the maximum price");
  }
  if (minPrice !== undefined || maxPrice !== undefined) {
    filter.currentBid = {
      ...(minPrice !== undefined && { $gte: minPrice }),
      ...(maxPrice !== undefined && { $lte: maxPrice }),
    };
  }
  if (!Object.hasOwn(sorts, sort)) throw new HttpError(400, "Invalid sort");

  const [items, total] = await Promise.all([
    Artwork.find(filter).select("-image.data").populate("artist", "name")
      .sort({ ...sorts[sort as keyof typeof sorts], _id: 1 }).skip((page - 1) * limit).limit(limit).lean(),
    Artwork.countDocuments(filter),
  ]);
  res.json({ items, total, page, limit, pages: Math.ceil(total / limit) });
};
