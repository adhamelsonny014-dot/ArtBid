import cron from "node-cron";
import { Artwork } from "../models/Artwork.js";
import { User } from "../models/User.js";
import { emitAuctionEnded, emitAuctionStarted } from "./auctionEvents.js";

/**
 * Member 3: automatic auction lifecycle (node-cron, every 30 seconds).
 *
 *   upcoming ──(auctionStart <= now)──▶ live ──(auctionEnd <= now)──▶ sold   (highestBidder exists)
 *                                                                 └─▶ unsold (no bids)
 *
 * Why it is safe:
 *  - Every status change is a CONDITIONAL update: the filter repeats the condition (e.g. status "live" AND
 *    auctionEnd <= now). MongoDB applies a single-document update atomically, so if two ticks (or two server
 *    instances) race, only one update matches; the other gets null and does nothing. That is also what stops
 *    duplicate winner notifications: we only notify when OUR update actually changed the document.
 *  - Bids (Member 2) use the opposite filter (status "live" AND auctionEnd > now). A document can never match
 *    both, so a bid and the closing can never both succeed. If anti-sniping pushed auctionEnd forward, our
 *    filter no longer matches and the auction stays open.
 *  - Auctions that expired while the server was offline are picked up by the first tick at startup.
 */

const CRON_EVERY_30_SECONDS = "*/30 * * * * *";
const BATCH = 200; // safety cap per tick; the next tick handles the rest

export interface TickResult {
  started: string[];
  sold: string[];
  unsold: string[];
}

/** Opens ONE auction if it is still due. Returns false when another tick/server already did it. */
async function openOne(_id: unknown, now: Date): Promise<boolean> {
  const artwork = await Artwork.findOneAndUpdate(
    { _id, status: "upcoming", auctionStart: { $lte: now } }, // condition re-checked atomically
    { $set: { status: "live" } },
    { returnDocument: "after", projection: { title: 1, auctionEnd: 1 } },
  ).lean();
  if (!artwork) return false;
  emitAuctionStarted(artwork);
  return true;
}

/** Closes ONE auction if it is still due. Returns "sold" / "unsold", or null when nothing changed. */
async function closeOne(_id: unknown, now: Date): Promise<"sold" | "unsold" | null> {
  const stillDue = { _id, status: "live" as const, auctionEnd: { $lte: now } };
  const projection = { title: 1, artist: 1, currentBid: 1, highestBidder: 1, auctionEnd: 1 };

  // Two conditional updates instead of one: "has a highest bidder → sold", otherwise "no bidder → unsold".
  // Each one re-checks status + auctionEnd, so a bid that slipped in just before (or extended the auction)
  // is always respected, and only ONE of the two can ever match.
  let artwork = await Artwork.findOneAndUpdate(
    { ...stillDue, highestBidder: { $ne: null } },
    { $set: { status: "sold" } },
    { returnDocument: "after", projection },
  ).lean();
  if (!artwork) {
    artwork = await Artwork.findOneAndUpdate(
      { ...stillDue, highestBidder: null },
      { $set: { status: "unsold" } },
      { returnDocument: "after", projection },
    ).lean();
  }
  if (!artwork) return null; // already closed by another tick, or extended by a last-second bid

  // Only the caller whose update matched gets here, so the winner is notified exactly once.
  const winnerId = artwork.highestBidder ? String(artwork.highestBidder) : null;
  const winner = winnerId ? await User.findById(winnerId).select("name").lean() : null;
  emitAuctionEnded({
    artworkId: String(artwork._id),
    title: artwork.title,
    status: winnerId ? "sold" : "unsold",
    finalPrice: artwork.currentBid,
    winnerId,
    winnerName: winner?.name ?? null,
    artistId: String(artwork.artist),
    endedAt: new Date(artwork.auctionEnd).toISOString(),
  });
  return winnerId ? "sold" : "unsold";
}

/** Upcoming → live, for every auction whose start time has been reached. */
export async function openAuctions(now: Date): Promise<string[]> {
  const due = await Artwork.find({ status: "upcoming", auctionStart: { $lte: now } })
    .select("_id")
    .limit(BATCH)
    .lean();
  const opened: string[] = [];
  for (const { _id } of due) {
    try {
      if (await openOne(_id, now)) opened.push(String(_id));
    } catch (err) {
      console.error(`[scheduler] could not open ${_id}:`, (err as Error).message); // keep going with the others
    }
  }
  return opened;
}

/** Live → sold / unsold, for every auction whose end time has been reached. */
export async function closeAuctions(now: Date): Promise<{ sold: string[]; unsold: string[] }> {
  // Uses the { status: 1, auctionEnd: 1 } index.
  const due = await Artwork.find({ status: "live", auctionEnd: { $lte: now } })
    .select("_id")
    .limit(BATCH)
    .lean();
  const sold: string[] = [];
  const unsold: string[] = [];
  for (const { _id } of due) {
    try {
      const result = await closeOne(_id, now);
      if (result === "sold") sold.push(String(_id));
      if (result === "unsold") unsold.push(String(_id));
    } catch (err) {
      console.error(`[scheduler] could not close ${_id}:`, (err as Error).message); // retried next tick if still live
    }
  }
  return { sold, unsold };
}

let running = false;

/** One scheduler pass. Exported so tests (and the startup catch-up) can call it directly. */
export async function runAuctionTick(now = new Date()): Promise<TickResult> {
  // In-process guard: if a tick is slow, the next one is skipped instead of running in parallel.
  if (running) return { started: [], sold: [], unsold: [] };
  running = true;
  try {
    // Open first, then close: an auction that both started and ended while the server was offline
    // goes upcoming → live → sold/unsold in a single tick.
    const started = await openAuctions(now);
    const { sold, unsold } = await closeAuctions(now);
    if (started.length || sold.length || unsold.length) {
      console.log(`[scheduler] opened ${started.length}, sold ${sold.length}, unsold ${unsold.length}`);
    }
    return { started, sold, unsold };
  } finally {
    running = false;
  }
}

let task: ReturnType<typeof cron.schedule> | undefined;

export function startAuctionScheduler() {
  if (task) return task; // never schedule twice (e.g. hot reload)
  const safeTick = () =>
    runAuctionTick().catch((err) => console.error("[scheduler] tick failed (will retry next tick):", err?.message ?? err));

  task = cron.schedule(CRON_EVERY_30_SECONDS, safeTick, { name: "auction-lifecycle", noOverlap: true });
  void safeTick(); // catch up right away on auctions that ended while the server was down
  console.log("Auction scheduler running every 30 s");
  return task;
}

export async function stopAuctionScheduler() {
  await task?.stop();
  task = undefined;
}
