/**
 * Local demo / browser-test server for Part 3 — NEVER touches the team database.
 *   npm run e2e -w server      (then, in another terminal: npm run dev -w client)
 *
 * 1. Starts a throw-away MongoDB replica set and runs Member 1's real seed script against it.
 * 2. Adds a few short auctions so the scheduler can be watched live (opens in ~45 s, closes in ~1-2 min).
 * 3. Serves the real routers + sockets + change stream + scheduler on port 5000, plus the test-only
 *    Member 2 stand-in (login by email at POST /api/test/login, bids, bid history).
 */
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { startTestDb } from "./helpers/testDb.js";

const { replSet, uri } = await startTestDb();
const serverDir = fileURLToPath(new URL("..", import.meta.url));
console.log("Seeding the isolated database with Member 1's seed script…");
const seed = spawnSync(process.execPath, ["--import", "tsx", "src/seed/seed.ts"], {
  cwd: serverDir,
  env: { ...process.env, MONGODB_URI: uri },
  stdio: "inherit",
});
if (seed.status !== 0) throw new Error("Seed failed");

const mongoose = (await import("mongoose")).default;
const { Artwork } = await import("../src/models/Artwork.js");
const { Bid } = await import("../src/models/Bid.js");
const { User } = await import("../src/models/User.js");
const { startArtworkChangeStream } = await import("../src/services/changeStreams.js");
const { startAuctionScheduler } = await import("../src/services/auctionScheduler.js");
const { startServer } = await import("./helpers/testServer.js");

await mongoose.connect(uri);

// Short demo auctions for the scheduler (reuse an existing seeded image so they look real).
const template = await Artwork.findOne({ status: "live" }).lean();
const artists = await User.find({ role: "artist" }).lean();
const buyers = await User.find({ role: "buyer" }).lean();
const now = Date.now();
const S = 1000;
const demo = [
  { title: "Demo: Opens Soon", status: "upcoming" as const, auctionStart: now + 45 * S, auctionEnd: now + 10 * 60 * S, bidder: null },
  { title: "Demo: Closing With A Winner", status: "live" as const, auctionStart: now - 3600 * S, auctionEnd: now + 100 * S, bidder: buyers[0] },
  { title: "Demo: Closing Without Bids", status: "live" as const, auctionStart: now - 3600 * S, auctionEnd: now + 80 * S, bidder: null },
];
for (const [i, d] of demo.entries()) {
  const artwork = await Artwork.create({
    title: d.title,
    description: "Short auction created by the Part 3 e2e server to demonstrate the scheduler.",
    artist: artists[i % artists.length]._id,
    category: "abstract",
    tags: ["demo"],
    image: template!.image,
    startingPrice: 1000,
    minIncrement: 50,
    currentBid: d.bidder ? 1200 : 1000,
    highestBidder: d.bidder?._id ?? null,
    bidCount: d.bidder ? 1 : 0,
    auctionStart: new Date(d.auctionStart),
    auctionEnd: new Date(d.auctionEnd),
    status: d.status,
  });
  // Keep artworks and bids consistent: the opening bid is a real Bid document.
  if (d.bidder) await Bid.create({ artwork: artwork._id, bidder: d.bidder._id, amount: 1200, createdAt: new Date(now - 60 * S) });
}

const { baseUrl } = await startServer(Number(process.env.PORT ?? 5000));
startArtworkChangeStream();
startAuctionScheduler();

const list = await Artwork.find().select("title status auctionEnd").sort({ status: 1, auctionEnd: 1 }).lean();
console.log(`\nPart 3 e2e server on ${baseUrl} (isolated DB ${uri})`);
console.table(list.map((a) => ({ id: String(a._id), status: a.status, title: a.title, ends: a.auctionEnd.toISOString() })));
console.log("Log in from the browser console:  fetch('/api/test/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'buyer1@artbid.com'})}).then(()=>location.reload())");

const shutdown = async () => {
  await mongoose.disconnect().catch(() => {});
  await replSet.stop().catch(() => {});
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
