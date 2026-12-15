import { Artwork } from "../models/Artwork.js";
import { Bid } from "../models/Bid.js";
import { User } from "../models/User.js";

export async function overview() {
  return Artwork.aggregate([
    // Count artworks within each status and sum final bids on sold artworks.
    { $group: { _id: "$status", count: { $sum: 1 }, sales: {
      $sum: { $cond: [{ $eq: ["$status", "sold"] }, "$currentBid", 0] },
    } } },
    // Sort statuses so the dashboard receives a stable order.
    { $sort: { _id: 1 } },
  ]);
}

export function topArtworks() {
  return Artwork.aggregate([
    // Rank artworks by bid count, breaking ties by ID.
    { $sort: { bidCount: -1, _id: 1 } },
    // Keep the five highest-ranked artworks.
    { $limit: 5 },
    // Return chart fields only and omit image bytes.
    { $project: { name: "$title", count: "$bidCount" } },
  ]);
}

export function topBidders() {
  return Bid.aggregate([
    // Count bids and sum submitted bid amounts per user.
    { $group: { _id: "$bidder", count: { $sum: 1 }, total: { $sum: "$amount" } } },
    // Join the bidder's name from the users collection.
    { $lookup: { from: User.collection.name, localField: "_id", foreignField: "_id", as: "user" } },
    // Drop groups whose bidder account no longer exists.
    { $unwind: "$user" },
    // Rank bidders by activity, then by total amount.
    { $sort: { count: -1, total: -1, _id: 1 } },
    // Keep the five most active bidders.
    { $limit: 5 },
    // Return the display name and the two chart metrics.
    { $project: { name: "$user.name", count: 1, total: 1 } },
  ]);
}

export async function bidsPerDay() {
  const end = new Date();
  end.setUTCHours(0, 0, 0, 0);
  end.setUTCDate(end.getUTCDate() + 1);
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 14);
  const rows = await Bid.aggregate<{ _id: string; count: number }>([
    // Include the current UTC day and the previous thirteen days.
    { $match: { createdAt: { $gte: start, $lt: end } } },
    // Count bids that fall on the same UTC calendar date.
    { $group: { _id: { $dateToString: { date: "$createdAt", format: "%Y-%m-%d", timezone: "UTC" } }, count: { $sum: 1 } } },
  ]);
  const counts = new Map(rows.map(({ _id, count }) => [_id, count]));
  return Array.from({ length: 14 }, (_, index) => {
    const date = new Date(start);
    date.setUTCDate(date.getUTCDate() + index);
    const day = date.toISOString().slice(0, 10);
    return { name: day, count: counts.get(day) ?? 0 };
  });
}

export function categoryRevenue() {
  return Artwork.aggregate([
    // Include completed sales only.
    { $match: { status: "sold" } },
    // Add up final prices within each category.
    { $group: { _id: "$category", total: { $sum: "$currentBid" } } },
    // Show the largest revenue first.
    { $sort: { total: -1, _id: 1 } },
    // Rename the grouping key for the chart.
    { $project: { _id: 0, name: "$_id", total: 1 } },
  ]);
}

export function artistLeaderboard() {
  return User.aggregate([
    // Start with artist accounts so artists with no sales still appear.
    { $match: { role: "artist" } },
    // Join artworks using the artist index and summarize them within the join.
    { $lookup: {
      from: Artwork.collection.name, localField: "_id", foreignField: "artist", as: "sales",
      pipeline: [
        // Count listings and sold works, and sum final sale prices.
        { $group: { _id: null, listings: { $sum: 1 },
          count: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, 1, 0] } },
          total: { $sum: { $cond: [{ $eq: ["$status", "sold"] }, "$currentBid", 0] } },
        } },
      ],
    } },
    // Flatten the summary and default artists without listings to zero.
    { $project: { name: 1,
      listings: { $ifNull: [{ $first: "$sales.listings" }, 0] },
      count: { $ifNull: [{ $first: "$sales.count" }, 0] },
      total: { $ifNull: [{ $first: "$sales.total" }, 0] },
    } },
    // Rank by sale revenue, then by the number of artworks sold.
    { $sort: { total: -1, count: -1, _id: 1 } },
  ]);
}
