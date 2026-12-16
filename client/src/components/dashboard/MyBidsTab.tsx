import { AnimatePresence, motion } from "framer-motion";
import { Gavel } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { getMyBids, type AuctionEndedEvent, type MyBidRow, type OutbidEvent, type PriceUpdateEvent } from "../../api/auction";
import { useSocketEvent } from "../../hooks/useSocket";
import { formatEGP } from "../../utils/format";
import { AuctionStatusPill } from "../auction/AuctionStatusPill";
import { CountdownText, EmptyState, ErrorState, ListSkeleton, rowMotion, Thumb } from "./shared";
import { useTabData } from "./useTabData";

const STATUS_STYLE: Record<MyBidRow["bidStatus"], { label: string; cls: string }> = {
  winning: { label: "Winning", cls: "bg-emerald-500/15 text-emerald-300 border-emerald-400/30" },
  outbid: { label: "Outbid", cls: "bg-red-500/15 text-red-300 border-red-400/30" },
  won: { label: "Won", cls: "bg-gold/15 text-gold border-gold/40" },
  lost: { label: "Lost", cls: "bg-white/5 text-muted border-line" },
};
const FILTERS = ["all", "winning", "outbid", "won", "lost"] as const;

/** My Bids: one row per artwork I bid on (GET /api/users/me/bids, a $lookup aggregation). */
export function MyBidsTab() {
  const { load, reload } = useTabData(getMyBids);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("all");

  // Keep statuses accurate in real time: re-run the query when something relevant happens.
  const mine = (artworkId: string) => load.state === "ready" && load.data.some((r) => r.artworkId === artworkId);
  useSocketEvent<OutbidEvent>("bid:outbid", () => void reload(true));
  useSocketEvent<PriceUpdateEvent>("gallery:priceUpdate", (p) => mine(p.artworkId) && void reload(true));
  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) => mine(p.artworkId) && void reload(true));

  if (load.state === "loading") return <ListSkeleton />;
  if (load.state === "error") return <ErrorState message={load.message} onRetry={() => reload()} />;
  const rows = load.data;
  if (!rows.length)
    return (
      <EmptyState icon={Gavel} title="No bids yet" action={<Link to="/gallery" className="btn-gold">Browse live auctions</Link>}>
        When you bid on an artwork it shows up here with your status: winning, outbid, won or lost.
      </EmptyState>
    );

  const counts = Object.fromEntries(FILTERS.map((f) => [f, f === "all" ? rows.length : rows.filter((r) => r.bidStatus === f).length]));
  const shown = filter === "all" ? rows : rows.filter((r) => r.bidStatus === filter);

  return (
    <div className="space-y-4">
      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:none]" role="group" aria-label="Filter bids">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className={`shrink-0 rounded-full border px-3 py-1 text-sm capitalize transition ${filter === f ? "border-gold bg-gold/10 text-gold" : "border-line text-muted hover:text-paper"}`}
          >
            {f} <span className="ml-1 text-xs opacity-70">{counts[f]}</span>
          </button>
        ))}
      </div>

      <ul className="space-y-3">
        <AnimatePresence initial={false}>
          {shown.map((r) => {
            const s = STATUS_STYLE[r.bidStatus];
            const live = r.artwork.status === "live";
            return (
              <motion.li key={r.artworkId} layout {...rowMotion} className="flex flex-col gap-4 rounded-2xl border border-line bg-panel p-4 sm:flex-row sm:items-center">
                <div className="flex min-w-0 flex-1 items-center gap-4">
                  <Thumb id={r.artwork._id} version={r.artwork.imageUpdatedAt} />
                  <div className="min-w-0">
                    <Link to={`/artworks/${r.artwork._id}`} className="block truncate font-display text-lg hover:text-gold">{r.artwork.title}</Link>
                    <p className="truncate text-sm text-muted">by {r.artwork.artist?.name ?? "Unknown artist"}</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                      <span className={`rounded-full border px-2 py-0.5 font-medium ${s.cls}`}>{s.label}</span>
                      <AuctionStatusPill status={r.artwork.status} />
                      <span className="text-muted"><CountdownText status={r.artwork.status} start={r.artwork.auctionStart} end={r.artwork.auctionEnd} /></span>
                    </div>
                  </div>
                </div>
                <dl className="grid grid-cols-2 gap-4 text-sm sm:w-64">
                  <div>
                    <dt className="text-xs text-muted">Your bid</dt>
                    <dd className="tabular-nums">{formatEGP(r.myHighestBid)}</dd>
                    <dd className="text-xs text-muted">{r.myBidCount} {r.myBidCount === 1 ? "bid" : "bids"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted">{live ? "Highest bid" : "Final price"}</dt>
                    <dd className="font-medium tabular-nums text-gold">{formatEGP(r.artwork.currentBid)}</dd>
                  </div>
                </dl>
                <Link to={`/artworks/${r.artwork._id}`} className={r.bidStatus === "outbid" && live ? "btn-gold" : "btn-ghost"}>
                  {r.bidStatus === "outbid" && live ? "Bid again" : "View"}
                </Link>
              </motion.li>
            );
          })}
        </AnimatePresence>
      </ul>
      {!shown.length && <p className="py-8 text-center text-sm text-muted">Nothing in this filter.</p>}
    </div>
  );
}
