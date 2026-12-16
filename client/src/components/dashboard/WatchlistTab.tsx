import { AnimatePresence, motion } from "framer-motion";
import { Heart, X } from "lucide-react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import {
  getWatchlist,
  removeFromWatchlist,
  type AuctionEndedEvent,
  type AuctionStartedEvent,
  type PriceUpdateEvent,
} from "../../api/auction";
import { errorMessage } from "../../api/client";
import { useSocketEvent } from "../../hooks/useSocket";
import { formatEGP } from "../../utils/format";
import { AuctionStatusPill } from "../auction/AuctionStatusPill";
import { CountdownText, EmptyState, ErrorState, ListSkeleton, Thumb } from "./shared";
import { useTabData } from "./useTabData";

/** Watchlist: saved artworks (GET /api/users/me/watchlist, Mongoose populate). Prices update live. */
export function WatchlistTab({ onCountChange }: { onCountChange?: (delta: number) => void }) {
  const { load, reload, update } = useTabData(getWatchlist);

  // Live price / status changes arrive through the gallery room (the dashboard joins it).
  useSocketEvent<PriceUpdateEvent>("gallery:priceUpdate", (p) =>
    update((list) => list.map((a) => (a._id === p.artworkId ? { ...a, currentBid: p.currentBid, bidCount: p.bidCount, auctionEnd: p.auctionEnd } : a))),
  );
  useSocketEvent<AuctionStartedEvent>("auction:started", (p) =>
    update((list) => list.map((a) => (a._id === p.artworkId ? { ...a, status: "live", auctionEnd: p.auctionEnd } : a))),
  );
  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) =>
    update((list) => list.map((a) => (a._id === p.artworkId ? { ...a, status: p.status, currentBid: p.finalPrice } : a))),
  );

  async function remove(id: string, title: string) {
    const before = load.state === "ready" ? load.data : [];
    update((list) => list.filter((a) => a._id !== id)); // optimistic
    onCountChange?.(-1);
    try {
      await removeFromWatchlist(id);
      toast.success(`Removed "${title}" from your watchlist`, { id: `watch-${id}` });
    } catch (err) {
      update(() => before);
      onCountChange?.(1);
      toast.error(errorMessage(err));
    }
  }

  if (load.state === "loading") return <ListSkeleton />;
  if (load.state === "error") return <ErrorState message={load.message} onRetry={() => reload()} />;
  if (!load.data.length)
    return (
      <EmptyState icon={Heart} title="Your watchlist is empty" action={<Link to="/gallery" className="btn-gold">Explore the gallery</Link>}>
        Tap the heart on any artwork to follow its price and countdown here.
      </EmptyState>
    );

  return (
    <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <AnimatePresence initial={false}>
        {load.data.map((a) => (
          <motion.li
            key={a._id}
            layout
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95 }}
            className="group relative overflow-hidden rounded-2xl border border-line bg-panel"
          >
            <Thumb id={a._id} version={a.image?.updatedAt} className="aspect-[4/3] w-full rounded-none border-0" />
            <button
              type="button"
              onClick={() => remove(a._id, a.title)}
              className="absolute right-3 top-3 grid h-9 w-9 place-items-center rounded-full border border-line bg-ink/80 text-paper backdrop-blur transition hover:border-red-400 hover:text-red-300"
              aria-label={`Remove ${a.title} from watchlist`}
              title="Remove from watchlist"
            >
              <X size={16} />
            </button>
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <Link to={`/artworks/${a._id}`} className="block truncate font-display text-lg hover:text-gold">{a.title}</Link>
                  <p className="truncate text-sm text-muted">by {a.artist?.name ?? "Unknown artist"}</p>
                </div>
                <AuctionStatusPill status={a.status} />
              </div>
              <div className="flex items-end justify-between">
                <div>
                  <p className="text-xs text-muted">{a.status === "sold" ? "Sold for" : a.bidCount ? "Current bid" : "Starting price"}</p>
                  <motion.p key={a.currentBid} initial={{ color: "#fff4d6" }} animate={{ color: "#d4a64a" }} transition={{ duration: 1 }} className="font-display text-2xl tabular-nums text-gold">
                    {formatEGP(a.currentBid)}
                  </motion.p>
                </div>
                <p className="text-right text-sm text-muted">
                  <CountdownText status={a.status} start={a.auctionStart} end={a.auctionEnd} />
                  <br />
                  <span className="text-xs">{a.bidCount} bids</span>
                </p>
              </div>
            </div>
          </motion.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}
