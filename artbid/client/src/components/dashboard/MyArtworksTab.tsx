import { motion } from "framer-motion";
import { Palette, Upload } from "lucide-react";
import { Link } from "react-router-dom";
import { getMyArtworks, type AuctionEndedEvent, type AuctionStartedEvent, type PriceUpdateEvent } from "../../api/auction";
import { useSocketEvent } from "../../hooks/useSocket";
import { formatEGP } from "../../utils/format";
import { AuctionStatusPill } from "../auction/AuctionStatusPill";
import { CountdownText, EmptyState, ErrorState, ListSkeleton, Stat, Thumb } from "./shared";
import { useTabData } from "./useTabData";

/** My Artworks (artists): GET /api/users/me/artworks, $lookup bids + users for per-artwork stats. */
export function MyArtworksTab() {
  const { load, reload } = useTabData(getMyArtworks);

  const mine = (id: string) => load.state === "ready" && load.data.artworks.some((a) => a._id === id);
  useSocketEvent<PriceUpdateEvent>("gallery:priceUpdate", (p) => mine(p.artworkId) && void reload(true));
  useSocketEvent<AuctionStartedEvent>("auction:started", (p) => mine(p.artworkId) && void reload(true));
  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) => mine(p.artworkId) && void reload(true));

  if (load.state === "loading") return <ListSkeleton />;
  if (load.state === "error") return <ErrorState message={load.message} onRetry={() => reload()} />;
  const { summary, artworks } = load.data;
  if (!artworks.length)
    return (
      <EmptyState icon={Palette} title="You haven't listed any artworks" action={<Link to="/upload" className="btn-gold"><Upload size={16} /> Upload artwork</Link>}>
        Upload a piece, set a starting price and auction dates, and track its bids here.
      </EmptyState>
    );

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Artworks" value={summary.total} />
        <Stat label="Live now" value={summary.live} />
        <Stat label="Sold" value={summary.sold} />
        <Stat label="Bids received" value={summary.totalBids} />
        <div className="col-span-2 md:col-span-1"><Stat label="Revenue" value={formatEGP(summary.revenue)} accent /></div>
      </div>

      <div className="flex justify-end">
        <Link to="/upload" className="btn-ghost"><Upload size={16} /> Upload new</Link>
      </div>

      <ul className="space-y-3">
        {artworks.map((a, i) => (
          <motion.li
            key={a._id}
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.04, 0.3) }}
            className="grid gap-4 rounded-2xl border border-line bg-panel p-4 md:grid-cols-[1fr_auto] md:items-center"
          >
            <div className="flex min-w-0 items-center gap-4">
              <Thumb id={a._id} version={a.image?.updatedAt} />
              <div className="min-w-0">
                <Link to={`/artworks/${a._id}`} className="block truncate font-display text-lg hover:text-gold">{a.title}</Link>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted">
                  <AuctionStatusPill status={a.status} />
                  <CountdownText status={a.status} start={a.auctionStart} end={a.auctionEnd} />
                </div>
                <p className="mt-1 truncate text-xs text-muted">
                  {a.highestBidder ? <>Top bidder: <span className="text-paper/80">{a.highestBidder.name}</span></> : "No bids yet"}
                </p>
              </div>
            </div>
            <dl className="grid grid-cols-4 gap-3 text-sm md:w-[26rem]">
              <div>
                <dt className="text-xs text-muted">{a.status === "sold" ? "Sold for" : "Price"}</dt>
                <dd className="font-medium tabular-nums text-gold">{formatEGP(a.currentBid)}</dd>
                {a.priceIncrease > 0 && <dd className="text-xs text-emerald-300">+{formatEGP(a.priceIncrease)}</dd>}
              </div>
              <div>
                <dt className="text-xs text-muted">Bids</dt>
                <dd className="tabular-nums">{a.bidCount}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Bidders</dt>
                <dd className="tabular-nums">{a.uniqueBidders}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted">Views</dt>
                <dd className="tabular-nums">{a.views}</dd>
              </div>
            </dl>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
