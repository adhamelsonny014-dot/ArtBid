/**
 * Member 3 (Live Auctions + Dashboard) automated tests.
 * Run: npm test -w server     (uses an isolated in-memory replica set, never the team database)
 */
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { Server as HttpServer } from "node:http";
import sharp from "sharp";
import { io as ioClient, type Socket } from "socket.io-client";
import { startTestDb } from "./helpers/testDb.js";

const { replSet } = await startTestDb();
// Imported only now, after MONGODB_URI points at the throw-away database.
const mongoose = (await import("mongoose")).default;
const { Artwork } = await import("../src/models/Artwork.js");
const { Bid } = await import("../src/models/Bid.js");
const { User } = await import("../src/models/User.js");
const { runAuctionTick, closeAuctions } = await import("../src/services/auctionScheduler.js");
const { startArtworkChangeStream } = await import("../src/services/changeStreams.js");
const { startServer, authCookie, placeBid } = await import("./helpers/testServer.js");

const MIN = 60_000;
let http: HttpServer;
let baseUrl: string;
const sockets: Socket[] = [];

type U = { _id: import("mongoose").Types.ObjectId; name: string; role: string };
let artist: U, otherArtist: U, admin: U, b1: U, b2: U, b3: U;
let pngImage: Buffer, jpegImage: Buffer, webpImage: Buffer;

// ───────────── helpers ─────────────

const cookieOf = (u: U) => authCookie(String(u._id));

async function api(path: string, opts: { user?: U; method?: string; body?: unknown; form?: FormData; cookie?: string } = {}) {
  const headers: Record<string, string> = {};
  const cookie = opts.cookie ?? (opts.user && cookieOf(opts.user));
  if (cookie) headers.cookie = cookie;
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) {
    headers["content-type"] = "application/json";
    body = JSON.stringify(opts.body);
  }
  const res = await fetch(baseUrl + path, { method: opts.method ?? "GET", headers, body });
  const type = res.headers.get("content-type") ?? "";
  const data = type.includes("json") ? await res.json() : Buffer.from(await res.arrayBuffer());
  return { status: res.status, type, data: data as any, headers: res.headers };
}

function connect(user?: U, cookie?: string): Promise<Socket> {
  const c = cookie ?? (user ? cookieOf(user) : undefined);
  const s = ioClient(baseUrl, { transports: ["websocket"], extraHeaders: c ? { cookie: c } : {}, reconnection: false, forceNew: true });
  sockets.push(s);
  return new Promise((resolve, reject) => {
    s.once("connect", () => resolve(s));
    s.once("connect_error", reject);
  });
}

function waitFor<T = any>(s: Socket, event: string, match: (p: T) => boolean = () => true, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      s.off(event, h);
      reject(new Error(`timeout waiting for ${event}`));
    }, ms);
    const h = (p: T) => {
      if (!match(p)) return;
      clearTimeout(timer);
      s.off(event, h);
      resolve(p);
    };
    s.on(event, h);
  });
}

/** Collects every payload of an event (to prove something was NOT sent, or sent exactly once). */
function collect<T = any>(s: Socket, event: string): T[] {
  const got: T[] = [];
  s.on(event, (p: T) => got.push(p));
  return got;
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function makeArtwork(overrides: Record<string, unknown> = {}) {
  const now = Date.now();
  return Artwork.create({
    title: "Test piece",
    artist: artist._id,
    image: { data: pngImage, contentType: "image/png", size: pngImage.length },
    startingPrice: 1000,
    minIncrement: 50,
    currentBid: 1000,
    auctionStart: new Date(now - 60 * MIN),
    auctionEnd: new Date(now + 60 * MIN),
    status: "live",
    ...overrides,
  });
}

const viewersOf = (s: Socket, id: string, count: number) => waitFor<{ artworkId: string; count: number }>(s, "viewers:count", (p) => p.artworkId === id && p.count === count);

// ───────────── setup ─────────────

before(async () => {
  await mongoose.connect(process.env.MONGODB_URI!);
  await Promise.all([User.syncIndexes(), Artwork.syncIndexes(), Bid.syncIndexes()]);
  ({ http, baseUrl } = await startServer(0));
  startArtworkChangeStream(); // Member 1's change stream, to prove it still works alongside Part 3

  pngImage = await sharp({ create: { width: 8, height: 8, channels: 3, background: "#d4a64a" } }).png().toBuffer();
  jpegImage = await sharp(pngImage).jpeg().toBuffer();
  webpImage = await sharp(pngImage).webp().toBuffer();

  const mk = (name: string, role: "admin" | "artist" | "buyer") => User.create({ name, email: `${name.replace(/\s/g, "").toLowerCase()}@t.com`, passwordHash: "x", role });
  [artist, otherArtist, admin, b1, b2, b3] = (await Promise.all([
    mk("Laila Artist", "artist"),
    mk("Omar Artist", "artist"),
    mk("Admin", "admin"),
    mk("Sara Buyer", "buyer"),
    mk("Karim Buyer", "buyer"),
    mk("Hana Buyer", "buyer"),
  ])) as unknown as U[];
});

beforeEach(async () => {
  await Promise.all([Artwork.deleteMany({}), Bid.deleteMany({}), User.updateMany({}, { $set: { watchlist: [] } })]);
});

after(async () => {
  sockets.forEach((s) => s.close());
  await new Promise((r) => http.close(r));
  await mongoose.disconnect();
  await replSet.stop();
  setTimeout(() => process.exit(0), 200).unref(); // the change stream / cron timers would otherwise keep node alive
});

// ───────────── A. Real-time sockets ─────────────

describe("Socket.io authentication and private rooms", () => {
  it("joins user:<id> only from a verified JWT cookie", async () => {
    const art = await makeArtwork();
    const owner = await connect(b1);
    const forged = await connect(undefined, "token=not.a.valid.jwt");
    const anon = await connect();
    const forgedGot = collect(forged, "bid:outbid");
    const anonGot = collect(anon, "bid:outbid");

    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050);
    const outbid = waitFor(owner, "bid:outbid", (p) => p.artworkId === String(art._id));
    await placeBid(String(art._id), { id: String(b2._id), name: b2.name }, 1100);
    const p = await outbid;
    assert.equal(p.currentBid, 1100);
    assert.equal(p.bidderName, b2.name);
    await sleep(200);
    assert.equal(forgedGot.length, 0, "forged token must not receive private events");
    assert.equal(anonGot.length, 0);
  });

  it("a token signed with another secret is rejected", async () => {
    const jwt = (await import("jsonwebtoken")).default;
    const evil = jwt.sign({ id: String(b1._id) }, "wrong-secret");
    const s = await connect(undefined, `token=${evil}`);
    const got = collect(s, "bid:outbid");
    const art = await makeArtwork();
    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050);
    await placeBid(String(art._id), { id: String(b2._id), name: b2.name }, 1100);
    await sleep(250);
    assert.equal(got.length, 0);
  });
});

describe("Live bids: bid:new, bid:outbid, gallery:priceUpdate", () => {
  it("broadcasts a committed bid to every viewer, the outbid user privately and the gallery", async () => {
    const art = await makeArtwork();
    const id = String(art._id);
    const [viewerA, viewerB, prev, gallery] = await Promise.all([connect(b3), connect(), connect(b1), connect()]);
    viewerA.emit("join:artwork", id);
    viewerB.emit("join:artwork", id);
    gallery.emit("join:gallery");
    await viewersOf(viewerB, id, 2);

    await placeBid(id, { id: String(b1._id), name: b1.name }, 1050);
    const prevOutbid = collect(prev, "bid:outbid");
    const b3Outbid = collect(viewerA, "bid:outbid");

    const [newA, newB, priceUpdate, outbid] = await Promise.all([
      waitFor(viewerA, "bid:new", (p) => p.amount === 1200),
      waitFor(viewerB, "bid:new", (p) => p.amount === 1200),
      waitFor(gallery, "gallery:priceUpdate", (p) => p.currentBid === 1200),
      waitFor(prev, "bid:outbid"),
      placeBid(id, { id: String(b2._id), name: b2.name }, 1200),
    ]);
    assert.equal(newA.bidderName, b2.name);
    assert.equal(newA.bidCount, 2);
    assert.equal(newB.currentBid, 1200);
    assert.equal(priceUpdate.artworkId, id);
    assert.equal(outbid.artworkId, id);
    await sleep(200);
    assert.equal(prevOutbid.length, 1, "outbid notification is sent exactly once");
    assert.equal(b3Outbid.length, 0, "other users never get someone else's outbid");
  });

  it("does not send outbid when the highest bidder raises their own bid", async () => {
    const art = await makeArtwork();
    const s = await connect(b1);
    const got = collect(s, "bid:outbid");
    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050);
    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1100);
    await sleep(200);
    assert.equal(got.length, 0);
  });

  it("rejected bids broadcast nothing", async () => {
    const art = await makeArtwork();
    const s = await connect();
    s.emit("join:artwork", String(art._id));
    await viewersOf(s, String(art._id), 1);
    const got = collect(s, "bid:new");
    await assert.rejects(placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1010), /at least 1050/);
    await sleep(200);
    assert.equal(got.length, 0);
  });

  it("bid:new carries the extended auctionEnd after anti-sniping", async () => {
    const art = await makeArtwork({ auctionEnd: new Date(Date.now() + 20_000) });
    const s = await connect();
    s.emit("join:artwork", String(art._id));
    await viewersOf(s, String(art._id), 1);
    const [msg] = await Promise.all([
      waitFor(s, "bid:new"),
      placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050),
    ]);
    assert.ok(new Date(msg.auctionEnd).getTime() > art.auctionEnd.getTime() + 50_000, "end moved ~60 s later");
  });
});

describe("viewers:count", () => {
  it("updates on join, leave, disconnect and reconnect; one user with two tabs counts once", async () => {
    const art = await makeArtwork();
    const id = String(art._id);
    const a = await connect();
    a.emit("join:artwork", id);
    await viewersOf(a, id, 1);

    const tab1 = await connect(b1);
    const next = viewersOf(a, id, 2);
    tab1.emit("join:artwork", id);
    await next;

    const tab2 = await connect(b1); // same user, second tab
    tab2.emit("join:artwork", id);
    await sleep(200);
    tab2.emit("join:artwork", id); // duplicate join is harmless
    await viewersOf(a, id, 2);

    const anon2 = await connect();
    anon2.emit("join:artwork", id);
    await viewersOf(a, id, 3);

    anon2.emit("leave:artwork", id);
    await viewersOf(a, id, 2);

    tab1.disconnect(); // b1 still has tab2 open
    await sleep(200);
    tab2.disconnect();
    await viewersOf(a, id, 1);

    // reconnect: a fresh socket re-joins (the client does this on every "connect")
    const again = await connect(b1);
    again.emit("join:artwork", id);
    await viewersOf(a, id, 2);
  });

  it("viewers:get answers the current count (for components that mount after the join)", async () => {
    const art = await makeArtwork();
    const id = String(art._id);
    const a = await connect();
    const b = await connect(b2);
    a.emit("join:artwork", id);
    b.emit("join:artwork", id);
    await viewersOf(a, id, 2);
    const reply = await new Promise<{ artworkId: string; count: number }>((resolve) => a.emit("viewers:get", id, resolve));
    assert.deepEqual(reply, { artworkId: id, count: 2 });
  });

  it("ignores invalid room ids", async () => {
    const s = await connect();
    const got = collect(s, "viewers:count");
    s.emit("join:artwork", "user:123");
    s.emit("join:artwork", { $ne: 1 });
    await sleep(200);
    assert.equal(got.length, 0);
  });
});

// ───────────── B. Scheduler ─────────────

describe("auctionScheduler", () => {
  it("upcoming → live when auctionStart is reached (and broadcasts it)", async () => {
    const due = await makeArtwork({ status: "upcoming", auctionStart: new Date(Date.now() - 1000) });
    const later = await makeArtwork({ status: "upcoming", auctionStart: new Date(Date.now() + 60 * MIN), auctionEnd: new Date(Date.now() + 120 * MIN) });
    const s = await connect();
    s.emit("join:artwork", String(due._id));
    await viewersOf(s, String(due._id), 1);
    const started = waitFor(s, "auction:started");
    const r = await runAuctionTick();
    assert.deepEqual(r.started, [String(due._id)]);
    assert.equal((await started).artworkId, String(due._id));
    assert.equal((await Artwork.findById(due._id))!.status, "live");
    assert.equal((await Artwork.findById(later._id))!.status, "upcoming");
  });

  it("live → sold with a winner, notifies the winner and the artist", async () => {
    const art = await makeArtwork();
    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050);
    await placeBid(String(art._id), { id: String(b2._id), name: b2.name }, 1100);
    await Artwork.updateOne({ _id: art._id }, { $set: { auctionEnd: new Date(Date.now() - 1000) } });

    const [winner, loser, artistSock] = await Promise.all([connect(b2), connect(b1), connect(artist)]);
    const loserGot = collect(loser, "auction:ended");
    const [w, a, r] = await Promise.all([waitFor(winner, "auction:ended"), waitFor(artistSock, "auction:ended"), runAuctionTick()]);
    assert.deepEqual(r.sold, [String(art._id)]);
    assert.equal(w.status, "sold");
    assert.equal(w.winnerId, String(b2._id));
    assert.equal(w.winnerName, b2.name);
    assert.equal(w.finalPrice, 1100);
    assert.equal(a.artistId, String(artist._id));
    const doc = await Artwork.findById(art._id).lean();
    assert.equal(doc!.status, "sold");
    assert.equal(String(doc!.highestBidder), String(b2._id));
    await sleep(150);
    assert.equal(loserGot.length, 0, "the loser is not in any room that receives this auction's end");
  });

  it("live → unsold when nobody bid", async () => {
    const art = await makeArtwork({ auctionEnd: new Date(Date.now() - 1000) });
    const s = await connect();
    s.emit("join:artwork", String(art._id));
    await viewersOf(s, String(art._id), 1);
    const [ended, r] = await Promise.all([waitFor(s, "auction:ended"), runAuctionTick()]);
    assert.deepEqual(r.unsold, [String(art._id)]);
    assert.equal(ended.status, "unsold");
    assert.equal(ended.winnerId, null);
    assert.equal((await Artwork.findById(art._id))!.status, "unsold");
  });

  it("never processes an auction twice (parallel + repeated ticks) → exactly one winner notification", async () => {
    const art = await makeArtwork();
    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050);
    await Artwork.updateOne({ _id: art._id }, { $set: { auctionEnd: new Date(Date.now() - 1000) } });
    const winner = await connect(b1);
    const got = collect(winner, "auction:ended");
    const results = await Promise.all([runAuctionTick(), runAuctionTick(), runAuctionTick()]);
    await runAuctionTick();
    await sleep(250);
    assert.equal(results.flatMap((r) => r.sold).length, 1);
    assert.equal(got.length, 1);
  });

  it("the conditional update alone prevents double closing (two servers racing, no in-process lock)", async () => {
    const art = await makeArtwork();
    await placeBid(String(art._id), { id: String(b2._id), name: b2.name }, 1050);
    await Artwork.updateOne({ _id: art._id }, { $set: { auctionEnd: new Date(Date.now() - 1000) } });
    const winner = await connect(b2);
    const got = collect(winner, "auction:ended");
    const now = new Date();
    const results = await Promise.all([closeAuctions(now), closeAuctions(now), closeAuctions(now), closeAuctions(now)]);
    await sleep(250);
    assert.equal(results.flatMap((r) => r.sold).length, 1, "exactly one closer wins");
    assert.equal(got.length, 1, "exactly one winner notification");
  });

  it("closes auctions that expired while the server was offline (even ones that never opened)", async () => {
    const past = Date.now() - 2 * 24 * 60 * MIN;
    const missedStartAndEnd = await makeArtwork({ status: "upcoming", auctionStart: new Date(past), auctionEnd: new Date(past + 60 * MIN) });
    const missedEnd = await makeArtwork({ auctionEnd: new Date(past) });
    await Artwork.updateOne({ _id: missedEnd._id }, { $set: { highestBidder: b3._id, currentBid: 1500, bidCount: 1 } });
    const r = await runAuctionTick();
    assert.deepEqual(r.started, [String(missedStartAndEnd._id)]);
    assert.ok(r.unsold.includes(String(missedStartAndEnd._id)));
    assert.deepEqual(r.sold, [String(missedEnd._id)]);
  });

  it("respects anti-sniping: a last-second bid keeps the auction open past its old end", async () => {
    const art = await makeArtwork({ auctionEnd: new Date(Date.now() + 1500) });
    await placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050); // extends by 60 s
    await sleep(1700); // the ORIGINAL end has passed
    const r = await runAuctionTick();
    assert.equal(r.sold.length + r.unsold.length, 0);
    assert.equal((await Artwork.findById(art._id))!.status, "live");
  });

  it("concurrent bid vs. close: never both a closed auction and a later accepted bid", async () => {
    const art = await makeArtwork({ auctionEnd: new Date(Date.now() + 300) });
    await sleep(350);
    const [bid, tick] = await Promise.allSettled([
      placeBid(String(art._id), { id: String(b1._id), name: b1.name }, 1050),
      runAuctionTick(),
    ]);
    const doc = await Artwork.findById(art._id).lean();
    const bids = await Bid.countDocuments({ artwork: art._id });
    assert.equal(bid.status, "rejected", "auctionEnd has passed, so the transactional bid must be refused");
    assert.equal(tick.status, "fulfilled");
    assert.equal(doc!.status, "unsold");
    assert.equal(bids, 0);
    assert.equal(doc!.bidCount, bids, "artworks and bids stay consistent");
  });
});

// ───────────── C. Watchlist ─────────────

describe("Watchlist API", () => {
  it("requires authentication", async () => {
    const art = await makeArtwork();
    assert.equal((await api("/api/users/me/watchlist")).status, 401);
    assert.equal((await api(`/api/users/me/watchlist/${art._id}`, { method: "POST" })).status, 401);
    assert.equal((await api(`/api/users/me/watchlist/${art._id}`, { method: "DELETE" })).status, 401);
  });

  it("adds, prevents duplicates, persists, lists without image bytes, and removes", async () => {
    const a1 = await makeArtwork({ title: "First" });
    const a2 = await makeArtwork({ title: "Second" });
    const add = (id: unknown) => api(`/api/users/me/watchlist/${id}`, { user: b1, method: "POST" });
    assert.equal((await add(a1._id)).status, 201);
    await Promise.all([add(a2._id), add(a2._id), add(a2._id)]); // double clicks / two tabs
    const stored = await User.findById(b1._id).lean();
    assert.equal(stored!.watchlist.length, 2, "no duplicates in MongoDB");

    const list = await api("/api/users/me/watchlist", { user: b1 });
    assert.equal(list.status, 200);
    assert.deepEqual(list.data.map((a: any) => a.title), ["Second", "First"]);
    assert.equal(list.data[0].artist.name, artist.name, "artist populated");
    assert.equal(list.data[0].image.data, undefined, "no image binary in JSON");
    assert.ok(list.data[0].image.updatedAt);
    assert.ok(!JSON.stringify(list.data).includes("passwordHash"));

    // Another user's list is independent.
    assert.equal((await api("/api/users/me/watchlist", { user: b2 })).data.length, 0);

    assert.equal((await api(`/api/users/me/watchlist/${a1._id}`, { user: b1, method: "DELETE" })).status, 200);
    const after = await api("/api/users/me/watchlist", { user: b1 });
    assert.deepEqual(after.data.map((a: any) => a.title), ["Second"]);
  });

  it("validates ids and handles missing/deleted artworks", async () => {
    assert.equal((await api("/api/users/me/watchlist/not-an-id", { user: b1, method: "POST" })).status, 400);
    assert.equal((await api(`/api/users/me/watchlist/${new mongoose.Types.ObjectId()}`, { user: b1, method: "POST" })).status, 404);
    const art = await makeArtwork();
    await api(`/api/users/me/watchlist/${art._id}`, { user: b1, method: "POST" });
    await Artwork.deleteOne({ _id: art._id }); // deleted behind our back (e.g. in Compass)
    const list = await api("/api/users/me/watchlist", { user: b1 });
    assert.deepEqual(list.data, []);
    assert.equal((await User.findById(b1._id).lean())!.watchlist.length, 0, "stale id cleaned up");
  });
});

// ───────────── D. Won / My bids / My artworks ─────────────

describe("Dashboard queries", () => {
  async function scenario() {
    const won = await makeArtwork({ title: "Won by Sara" });
    const lost = await makeArtwork({ title: "Lost by Sara" });
    const winning = await makeArtwork({ title: "Sara winning", artist: otherArtist._id });
    const outbid = await makeArtwork({ title: "Sara outbid" });
    const bid = (a: any, u: U, amount: number) => placeBid(String(a._id), { id: String(u._id), name: u.name }, amount);
    await bid(won, b2, 1050); await bid(won, b1, 1200);
    await bid(lost, b1, 1050); await bid(lost, b2, 1300);
    await bid(winning, b1, 1050); await bid(winning, b1, 1100);
    await bid(outbid, b1, 1050); await bid(outbid, b3, 1500);
    await Artwork.updateMany({ _id: { $in: [won._id, lost._id] } }, { $set: { auctionEnd: new Date(Date.now() - 1000) } });
    await runAuctionTick();
    return { won, lost, winning, outbid };
  }

  it("GET /me/won returns only sold artworks where I am the highest bidder", async () => {
    const { won } = await scenario();
    const res = await api("/api/users/me/won", { user: b1 });
    assert.equal(res.status, 200);
    assert.deepEqual(res.data.map((a: any) => a.title), ["Won by Sara"]);
    assert.equal(res.data[0]._id, String(won._id));
    assert.equal(res.data[0].winningPrice, 1200);
    assert.equal(res.data[0].artist.name, artist.name);
    assert.ok(res.data[0].completedAt);
    assert.equal(res.data[0].image.data, undefined);
    assert.equal((await api("/api/users/me/won", { user: b3 })).data.length, 0, "live auctions are not 'won'");
    assert.equal((await api("/api/users/me/won")).status, 401);
  });

  it("GET /me/bids ($lookup) groups my bids per artwork with the right status", async () => {
    await scenario();
    const res = await api("/api/users/me/bids", { user: b1 });
    assert.equal(res.status, 200);
    const byTitle = Object.fromEntries(res.data.map((r: any) => [r.artwork.title, r]));
    assert.equal(Object.keys(byTitle).length, 4);
    assert.equal(byTitle["Won by Sara"].bidStatus, "won");
    assert.equal(byTitle["Lost by Sara"].bidStatus, "lost");
    assert.equal(byTitle["Sara winning"].bidStatus, "winning");
    assert.equal(byTitle["Sara winning"].myBidCount, 2);
    assert.equal(byTitle["Sara winning"].myHighestBid, 1100);
    assert.equal(byTitle["Sara winning"].artwork.artist.name, otherArtist.name);
    assert.equal(byTitle["Sara outbid"].bidStatus, "outbid");
    assert.equal(byTitle["Sara outbid"].artwork.currentBid, 1500);
    assert.ok(!JSON.stringify(res.data).includes("passwordHash"));
    assert.ok(!JSON.stringify(res.data).includes('"data"'), "no image bytes");
  });

  it("GET /me/artworks ($lookup bids + users) gives artists their stats; buyers are refused", async () => {
    await scenario();
    const res = await api("/api/users/me/artworks", { user: artist });
    assert.equal(res.status, 200);
    assert.equal(res.data.summary.total, 3);
    assert.equal(res.data.summary.sold, 2);
    assert.equal(res.data.summary.revenue, 1200 + 1300);
    const outbid = res.data.artworks.find((a: any) => a.title === "Sara outbid");
    assert.equal(outbid.bidCount, 2);
    assert.equal(outbid.uniqueBidders, 2);
    assert.equal(outbid.highestBidder.name, b3.name);
    assert.equal(outbid.priceIncrease, 500);
    assert.equal(outbid.image.data, undefined);
    assert.equal((await api("/api/users/me/artworks", { user: b1 })).status, 403);
    assert.equal((await api("/api/users/me/artworks")).status, 401);
  });

  it("GET /me/profile never exposes the password hash or avatar bytes", async () => {
    const res = await api("/api/users/me/profile", { user: b1 });
    assert.equal(res.status, 200);
    assert.equal(res.data.name, b1.name);
    assert.equal(res.data.role, "buyer");
    assert.equal(res.data.passwordHash, undefined);
    assert.equal(res.data.avatar, undefined);
  });
});

// ───────────── E. Avatar (BinData) ─────────────

describe("Avatar", () => {
  const form = (buf: Buffer, name: string, type: string) => {
    const f = new FormData();
    f.append("avatar", new Blob([new Uint8Array(buf)], { type }), name);
    return f;
  };

  it("uploads, replaces and serves avatars stored as BSON BinData", async () => {
    const before = await api(`/api/users/${b1._id}/avatar`);
    assert.equal(before.status, 200);
    assert.match(before.type, /image\/svg\+xml/, "fallback initials avatar");

    const up = await api("/api/users/me/avatar", { user: b1, method: "PUT", form: form(pngImage, "a.png", "image/png") });
    assert.equal(up.status, 200);
    let got = await api(`/api/users/${b1._id}/avatar`);
    assert.equal(got.type, "image/png");
    assert.ok(Buffer.compare(got.data, pngImage) === 0, "exact bytes back");

    // Raw driver read: the stored value is a BSON Binary, not a string path or URL.
    const raw = await mongoose.connection.db!.collection("users").findOne({ _id: b1._id });
    assert.ok(raw!.avatar.data instanceof mongoose.mongo.Binary, "avatar.data is BinData");
    assert.equal(raw!.avatar.contentType, "image/png");

    // Replace with JPEG, then WebP.
    await api("/api/users/me/avatar", { user: b1, method: "PUT", form: form(jpegImage, "a.jpg", "image/jpeg") });
    got = await api(`/api/users/${b1._id}/avatar`);
    assert.equal(got.type, "image/jpeg");
    await api("/api/users/me/avatar", { user: b1, method: "PUT", form: form(webpImage, "a.webp", "image/webp") });
    got = await api(`/api/users/${b1._id}/avatar`);
    assert.equal(got.type, "image/webp");
  });

  it("rejects fake images, oversized files, anonymous uploads and bad ids", async () => {
    const fake = await api("/api/users/me/avatar", { user: b2, method: "PUT", form: form(Buffer.from("<script>alert(1)</script>"), "x.png", "image/png") });
    assert.equal(fake.status, 400);
    const gif = await api("/api/users/me/avatar", { user: b2, method: "PUT", form: form(Buffer.from("GIF89a......"), "x.gif", "image/gif") });
    assert.equal(gif.status, 400);
    const big = Buffer.concat([pngImage, Buffer.alloc(2 * 1024 * 1024 + 10)]);
    const tooBig = await api("/api/users/me/avatar", { user: b2, method: "PUT", form: form(big, "big.png", "image/png") });
    assert.equal(tooBig.status, 400);
    assert.match(tooBig.data.message, /2 MB/);
    assert.equal((await api("/api/users/me/avatar", { method: "PUT", form: form(pngImage, "a.png", "image/png") })).status, 401);
    assert.equal((await api("/api/users/nope/avatar")).status, 400);
    assert.equal((await api(`/api/users/${new mongoose.Types.ObjectId()}/avatar`)).status, 404);
    const raw = await mongoose.connection.db!.collection("users").findOne({ _id: b2._id });
    assert.equal(raw!.avatar, undefined, "nothing stored after rejected uploads");
  });

  it("a user can only change their own avatar (no :id route for writes)", async () => {
    const res = await api(`/api/users/${b2._id}/avatar`, { user: b1, method: "PUT", form: form(pngImage, "a.png", "image/png") });
    assert.equal(res.status, 404);
  });
});

// ───────────── F. Member 1 functionality still works ─────────────

describe("Existing image + change stream functionality", () => {
  it("image endpoint still serves BinData and the change stream still emits live updates", async () => {
    const art = await makeArtwork();
    const img = await api(`/api/artworks/${art._id}/image`);
    assert.equal(img.type, "image/png");
    const s = await connect();
    s.emit("join:artwork", String(art._id));
    await viewersOf(s, String(art._id), 1);
    const updated = waitFor(s, "artwork:imageUpdated", (p) => p.artworkId === String(art._id), 6000);
    await mongoose.connection.db!.collection("artworks").updateOne({ _id: art._id }, { $set: { "image.data": new mongoose.mongo.Binary(jpegImage) } });
    assert.ok((await updated).version > 0);
    const detail = await api(`/api/artworks/${art._id}`);
    assert.equal(detail.data.image.data, undefined);
  });
});
