/**
 * Concurrency demo for the T.A. (spec §13 step 3), Member 2.
 *
 *   1. Start the app:            npm run dev            (and `npm run seed` once)
 *   2. In another terminal:      npx tsx tests/bidConcurrency.ts [artworkId] [apiUrl]
 *
 * It logs in as the 5 seeded buyers, then every buyer fires several bids for the SAME amount at the same instant
 * at one live auction. Then it reads MongoDB directly and checks the invariants:
 *   - exactly ONE bid with that amount was accepted (the rest got 409)
 *   - artworks.currentBid == the highest amount in the bids collection
 *   - artworks.bidCount == number of bid documents added
 *   - artworks.highestBidder == the bidder of that highest bid
 * Without an artworkId it picks a live auction that has plenty of time left. It only adds bids (use a seeded DB).
 */
import mongoose from "mongoose";
import { connectDB } from "../src/config/db.js";
import { Artwork } from "../src/models/Artwork.js";
import { Bid } from "../src/models/Bid.js";

const API = process.argv[3] ?? "http://localhost:5000";
const REQUESTS_PER_BUYER = 4;

await connectDB();
const artwork = process.argv[2]
  ? await Artwork.findById(process.argv[2]).select("-image.data")
  : await Artwork.findOne({ status: "live", auctionEnd: { $gt: new Date(Date.now() + 15 * 60_000) } }).select("-image.data");
if (!artwork || artwork.status !== "live") throw new Error("No live auction found (run npm run seed, or pass a live artwork id)");

const startCount = await Bid.countDocuments({ artwork: artwork._id });
const target = artwork.currentBid + artwork.minIncrement;
console.log(`Auction "${artwork.title}": current bid ${artwork.currentBid} EGP, ${startCount} bids. Everyone bids ${target} EGP at once.\n`);

// Real logins: the same cookie a browser would get.
const cookies: string[] = [];
for (let i = 1; i <= 5; i++) {
  const res = await fetch(`${API}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: `buyer${i}@artbid.com`, password: "password123" }),
  });
  if (!res.ok) throw new Error(`Login failed for buyer${i}: ${res.status} (is the server running and seeded?)`);
  cookies.push(res.headers.get("set-cookie")!.split(";")[0]);
}

const attempts = cookies.flatMap((cookie, i) =>
  Array.from({ length: REQUESTS_PER_BUYER }, () => ({ buyer: `buyer${i + 1}`, cookie })),
);
const results = await Promise.all(
  attempts.map(async (a) => {
    const res = await fetch(`${API}/api/artworks/${artwork._id}/bids`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: a.cookie },
      body: JSON.stringify({ amount: target }),
    });
    return { buyer: a.buyer, status: res.status, message: ((await res.json()) as { message?: string }).message };
  }),
);

const accepted = results.filter((r) => r.status === 201);
const rejected = results.filter((r) => r.status === 409);
console.log(`${results.length} simultaneous requests → ${accepted.length} accepted (201), ${rejected.length} rejected (409), ${results.length - accepted.length - rejected.length} other`);
if (rejected[0]) console.log(`Example rejection: "${rejected[0].message}"`);
if (accepted[0]) console.log(`Winner: ${accepted[0].buyer}`);

const after = await Artwork.findById(artwork._id).select("-image.data").lean();
const bids = await Bid.find({ artwork: artwork._id }).sort({ amount: -1, createdAt: 1 }).lean();
const added = bids.length - startCount;
const checks: [string, boolean][] = [
  ["exactly one bid accepted", accepted.length === 1],
  ["all other requests got 409", rejected.length === results.length - 1],
  ["only one new bid document stored", added === 1],
  ["artwork.currentBid == highest bid in bids", after!.currentBid === bids[0].amount],
  ["artwork.bidCount == bid documents added", after!.bidCount === artwork.bidCount + added],
  ["artwork.highestBidder == bidder of highest bid", String(after!.highestBidder) === String(bids[0].bidder)],
];
console.log();
for (const [name, ok] of checks) console.log(`${ok ? "PASS" : "FAIL"}  ${name}`);
await mongoose.disconnect();
process.exit(checks.every(([, ok]) => ok) ? 0 : 1);
