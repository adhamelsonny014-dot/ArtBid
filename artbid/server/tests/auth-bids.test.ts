/**
 * Member 2 (Auth + Transactional Bidding) automated tests.
 * Run: npm test -w server     (isolated in-memory replica set, never the team database)
 * Uses the REAL app (src/app.ts), not the stand-in in helpers/testServer.ts.
 */
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import type { Server as HttpServer } from "node:http";
import type { AddressInfo } from "node:net";
import jwt from "jsonwebtoken";
import { startTestDb } from "./helpers/testDb.js";

const { replSet } = await startTestDb();
const mongoose = (await import("mongoose")).default;
const { createServer } = await import("node:http");
const { app } = await import("../src/app.js");
const { initSocket } = await import("../src/sockets/index.js");
const { Artwork } = await import("../src/models/Artwork.js");
const { Bid } = await import("../src/models/Bid.js");
const { User } = await import("../src/models/User.js");
const { signToken } = await import("../src/middleware/auth.js");
const bcrypt = (await import("bcryptjs")).default;

let http: HttpServer;
let base: string;

async function call(path: string, o: { method?: string; body?: unknown; cookie?: string; raw?: string } = {}) {
  const headers: Record<string, string> = {};
  if (o.cookie) headers.cookie = o.cookie;
  let body: string | undefined;
  if (o.raw !== undefined) { headers["content-type"] = "application/json"; body = o.raw; }
  else if (o.body !== undefined) { headers["content-type"] = "application/json"; body = JSON.stringify(o.body); }
  const res = await fetch(base + path, { method: o.method ?? (body ? "POST" : "GET"), headers, body });
  const data: any = (res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null;
  return { status: res.status, data, headers: res.headers };
}
const cookieOf = (id: unknown) => `token=${signToken(String(id))}`;

let artist: any, admin: any, buyers: any[];
const png = Buffer.from("89504e470d0a1a0a", "hex");

async function makeArtwork(over: Record<string, unknown> = {}) {
  const now = Date.now();
  return Artwork.create({
    title: "Test piece", artist: artist._id, category: "abstract",
    image: { data: png, contentType: "image/png", size: png.length },
    startingPrice: 1000, minIncrement: 50, currentBid: 1000,
    auctionStart: new Date(now - 3600_000), auctionEnd: new Date(now + 3600_000), status: "live", ...over,
  });
}
const bid = (artworkId: unknown, user: any, amount: unknown) =>
  call(`/api/artworks/${artworkId}/bids`, { body: { amount }, cookie: cookieOf(user._id) });

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
  await Promise.all([User.init(), Artwork.init(), Bid.init()]);
  http = createServer(app);
  initSocket(http);
  await new Promise<void>((r) => http.listen(0, r));
  base = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  const passwordHash = await bcrypt.hash("password123", 4);
  artist = await User.create({ name: "Artist", email: "artist@t.com", passwordHash, role: "artist" });
  admin = await User.create({ name: "Admin", email: "admin@t.com", passwordHash, role: "admin" });
  buyers = await User.insertMany(Array.from({ length: 30 }, (_, i) => ({ name: `Buyer ${i}`, email: `b${i}@t.com`, passwordHash, role: "buyer" })));
});
after(async () => {
  http.closeAllConnections?.();
  await new Promise((r) => http.close(r));
  await mongoose.disconnect();
  await replSet.stop();
});

describe("auth", () => {
  it("registers, logs in with an httpOnly cookie, never leaks the hash, forces a safe role", async () => {
    const r = await call("/api/auth/register", { body: { name: "Nora", email: " Nora@Test.com ", password: "longenough1", role: "artist" } });
    assert.equal(r.status, 201);
    assert.equal(r.data.user.email, "nora@test.com");
    assert.equal(r.data.user.role, "artist");
    assert.ok(!JSON.stringify(r.data).includes("passwordHash"));
    const set = r.headers.get("set-cookie")!;
    assert.match(set, /^token=/);
    assert.match(set, /HttpOnly/i);
    assert.match(set, /SameSite=Lax/i);
    const stored = await User.findOne({ email: "nora@test.com" }).lean();
    assert.notEqual(stored!.passwordHash, "longenough1");
    assert.ok(await bcrypt.compare("longenough1", stored!.passwordHash));
  });
  it("rejects admin role, short password, bad email, duplicate email (also in a race), bad JSON", async () => {
    const ok = { name: "Zed", email: "zed@test.com", password: "longenough1" };
    assert.equal((await call("/api/auth/register", { body: { ...ok, role: "admin" } })).status, 400);
    assert.equal((await call("/api/auth/register", { body: { ...ok, password: "short" } })).status, 400);
    assert.equal((await call("/api/auth/register", { body: { ...ok, email: "nope" } })).status, 400);
    assert.equal((await call("/api/auth/register", { raw: "{bad" })).status, 400);
    const race = await Promise.all([1, 2, 3, 4].map(() => call("/api/auth/register", { body: ok })));
    assert.deepEqual(race.map((x) => x.status).sort(), [201, 409, 409, 409]);
    assert.equal(await User.countDocuments({ email: "zed@test.com" }), 1);
  });
  it("login: ok, same 401 message for wrong password and unknown email", async () => {
    const good = await call("/api/auth/login", { body: { email: "BUYER@x.com".replace("BUYER@x", "b0@t"), password: "password123" } });
    assert.equal(good.status, 200);
    const bad = await call("/api/auth/login", { body: { email: "b0@t.com", password: "wrongpass" } });
    const unknown = await call("/api/auth/login", { body: { email: "ghost@t.com", password: "wrongpass" } });
    assert.equal(bad.status, 401);
    assert.equal(unknown.status, 401);
    assert.equal(bad.data.message, unknown.data.message);
  });
  it("me: works with the cookie, 401 without, forged/expired/foreign tokens are anonymous", async () => {
    const login = await call("/api/auth/login", { body: { email: "b1@t.com", password: "password123" } });
    const cookie = login.headers.get("set-cookie")!.split(";")[0];
    const me = await call("/api/auth/me", { cookie });
    assert.equal(me.status, 200);
    assert.equal(me.data.user.name, "Buyer 1");
    assert.equal((await call("/api/auth/me")).status, 401);
    const id = String(buyers[1]._id);
    for (const t of [
      jwt.sign({ id }, "another-secret"),
      jwt.sign({ id }, process.env.JWT_SECRET!, { expiresIn: -10 }),
      jwt.sign({ id }, process.env.JWT_SECRET!, { algorithm: "HS512" }),
      jwt.sign({ id: "not-an-id" }, process.env.JWT_SECRET!),
      "garbage",
    ]) assert.equal((await call("/api/auth/me", { cookie: `token=${t}` })).status, 401);
  });
  it("a deleted user's old token stops working; logout clears the cookie", async () => {
    const u = await User.create({ name: "Temp", email: "temp@t.com", passwordHash: "x", role: "buyer" });
    const cookie = cookieOf(u._id);
    assert.equal((await call("/api/auth/me", { cookie })).status, 200);
    await User.deleteOne({ _id: u._id });
    assert.equal((await call("/api/auth/me", { cookie })).status, 401);
    const out = await call("/api/auth/logout", { method: "POST" });
    assert.match(out.headers.get("set-cookie")!, /token=;/);
  });
});

describe("bidding rules", () => {
  it("accepts a valid bid, updates artwork + bids together, returns the contract shape", async () => {
    const a = await makeArtwork();
    const r = await bid(a._id, buyers[0], 1050);
    assert.equal(r.status, 201);
    assert.equal(r.data.artwork.currentBid, 1050);
    assert.equal(r.data.artwork.bidCount, 1);
    const db = await Artwork.findById(a._id).lean();
    assert.equal(db!.currentBid, 1050);
    assert.equal(String(db!.highestBidder), String(buyers[0]._id));
    assert.equal(await Bid.countDocuments({ artwork: a._id }), 1);
  });
  it("rejects with 409 + a clear reason: too low, outbid, own work, ended, upcoming", async () => {
    const a = await makeArtwork();
    await bid(a._id, buyers[0], 1100);
    const low = await bid(a._id, buyers[1], 1120);
    assert.equal(low.status, 409);
    assert.match(low.data.message, /too low.*1150/);
    const outbid = await bid(a._id, buyers[1], 1100);
    assert.match(outbid.data.message, /outbid.*1100.*1150/);
    const ended = await makeArtwork({ auctionEnd: new Date(Date.now() - 1000) });
    assert.match((await bid(ended._id, buyers[0], 5000)).data.message, /ended/);
    const soon = await makeArtwork({ status: "upcoming", auctionStart: new Date(Date.now() + 1e6) });
    assert.match((await bid(soon._id, buyers[0], 5000)).data.message, /hasn't started/);
    // nothing above changed the artwork or inserted bids
    assert.equal(await Bid.countDocuments({ artwork: { $in: [ended._id, soon._id] } }), 0);
    assert.equal((await Artwork.findById(a._id).lean())!.bidCount, 1);
  });
  it("only buyers bid: anonymous 401, artist and admin 403; artist can't bid on own work", async () => {
    const a = await makeArtwork();
    assert.equal((await call(`/api/artworks/${a._id}/bids`, { body: { amount: 2000 } })).status, 401);
    assert.equal((await bid(a._id, artist, 2000)).status, 403);
    assert.equal((await bid(a._id, admin, 2000)).status, 403);
    // the "own artwork" filter still protects if a buyer account ever owns an artwork
    const own = await makeArtwork({ artist: buyers[2]._id });
    const r = await bid(own._id, buyers[2], 2000);
    assert.equal(r.status, 409);
    assert.match(r.data.message, /own artwork/);
  });
  it("validates amount and id", async () => {
    const a = await makeArtwork();
    for (const amount of [0, -5, 10.5, "abc", null, 1e9, undefined]) assert.equal((await bid(a._id, buyers[3], amount)).status, 400, String(amount));
    assert.equal((await call("/api/artworks/123/bids", { body: { amount: 5000 }, cookie: cookieOf(buyers[3]._id) })).status, 400);
    assert.equal((await bid(new mongoose.Types.ObjectId(), buyers[3], 5000)).status, 404);
  });
  it("anti-sniping: a bid in the last 60 s extends the end by 60 s, otherwise no change", async () => {
    const end = new Date(Date.now() + 30_000);
    const a = await makeArtwork({ auctionEnd: end });
    const r = await bid(a._id, buyers[4], 1050);
    assert.equal(r.status, 201);
    assert.equal(new Date(r.data.artwork.auctionEnd).getTime(), end.getTime() + 60_000);
    assert.equal((await Artwork.findById(a._id).lean())!.auctionEnd.getTime(), end.getTime() + 60_000);
    const far = await makeArtwork();
    const before = far.auctionEnd.getTime();
    await bid(far._id, buyers[4], 1050);
    assert.equal((await Artwork.findById(far._id).lean())!.auctionEnd.getTime(), before);
  });
  it("history: newest first, bidder names only, no emails", async () => {
    const a = await makeArtwork();
    for (const [i, amt] of [1050, 1100, 1150].entries()) await bid(a._id, buyers[i], amt);
    const r = await call(`/api/artworks/${a._id}/bids`);
    assert.equal(r.status, 200);
    assert.deepEqual(r.data.map((b: any) => b.amount), [1150, 1100, 1050]);
    assert.equal(r.data[0].bidder.name, "Buyer 2");
    assert.ok(!JSON.stringify(r.data).includes("@"));
    assert.equal((await call(`/api/artworks/${a._id}/bids?limit=1`)).data.length, 1);
    assert.equal((await call(`/api/artworks/${new mongoose.Types.ObjectId()}/bids`)).status, 404);
  });
  it("rate limit: the 11th request within 10 s gets 429 (per user, others unaffected)", async () => {
    const a = await makeArtwork();
    const results = [];
    for (let i = 0; i < 11; i++) results.push((await bid(a._id, buyers[10], 1)).status); // invalid amounts still count
    assert.equal(results.filter((s) => s === 429).length, 1);
    assert.equal(results[10], 429);
    assert.equal((await bid(a._id, buyers[11], 1050)).status, 201);
  });
});

describe("concurrency (the Definition of Done)", () => {
  it("20 buyers bid the SAME amount at once: exactly one wins, no mismatch", async () => {
    const a = await makeArtwork();
    const res = await Promise.all(buyers.slice(12, 30).concat(buyers.slice(5, 7)).map((b) => bid(a._id, b, 2000)));
    const wins = res.filter((r) => r.status === 201);
    assert.equal(wins.length, 1);
    assert.ok(res.filter((r) => r.status === 409).length === 19);
    const db = await Artwork.findById(a._id).lean();
    const bids = await Bid.find({ artwork: a._id }).lean();
    assert.equal(bids.length, 1);
    assert.equal(db!.bidCount, 1);
    assert.equal(db!.currentBid, 2000);
    assert.equal(String(db!.highestBidder), String(bids[0].bidder));
  });
  it("30 buyers bid different amounts at once: bids stay strictly increasing and agree with the artwork", async () => {
    const a = await makeArtwork({ minIncrement: 10 });
    const res = await Promise.all(buyers.map((b, i) => bid(a._id, b, 1010 + (i % 15) * 10)));
    const ok = res.filter((r) => r.status === 201).length;
    const bids = await Bid.find({ artwork: a._id }).sort({ createdAt: 1, _id: 1 }).lean();
    const db = await Artwork.findById(a._id).lean();
    assert.ok(ok >= 1);
    assert.equal(bids.length, ok);
    assert.equal(db!.bidCount, ok);
    assert.equal(db!.currentBid, Math.max(...bids.map((b) => b.amount)));
    const top = bids.reduce((m, b) => (b.amount > m.amount ? b : m));
    assert.equal(String(db!.highestBidder), String(top.bidder));
    assert.equal(new Set(bids.map((b) => b.amount)).size, bids.length, "no two bids with the same amount");
    for (let i = 1; i < bids.length; i++) assert.ok(bids[i].amount >= bids[i - 1].amount + 10, "each bid beats the previous by the increment");
  });
});
