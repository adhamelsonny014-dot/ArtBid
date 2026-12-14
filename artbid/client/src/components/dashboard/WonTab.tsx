import { motion } from "framer-motion";
import { Trophy } from "lucide-react";
import { Link } from "react-router-dom";
import { getWon, type AuctionEndedEvent } from "../../api/auction";
import { useAuth } from "../../hooks/useAuth";
import { useSocketEvent } from "../../hooks/useSocket";
import { formatDateTime, formatEGP } from "../../utils/format";
import { EmptyState, ErrorState, ListSkeleton, Thumb } from "./shared";
import { useTabData } from "./useTabData";

/** Won: sold artworks where I am the highest bidder (GET /api/users/me/won, populate artist). */
export function WonTab() {
  const { user } = useAuth();
  const { load, reload } = useTabData(getWon);

  // The scheduler just closed an auction I won → refresh so it appears immediately.
  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) => p.winnerId === user?.id && void reload(true));

  if (load.state === "loading") return <ListSkeleton />;
  if (load.state === "error") return <ErrorState message={load.message} onRetry={() => reload()} />;
  if (!load.data.length)
    return (
      <EmptyState icon={Trophy} title="No wins yet" action={<Link to="/gallery" className="btn-gold">Find something to love</Link>}>
        Artworks you win appear here with the winning price and the date the auction closed.
      </EmptyState>
    );

  const total = load.data.reduce((n, a) => n + a.winningPrice, 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted">
        {load.data.length} {load.data.length === 1 ? "artwork" : "artworks"} won · total <span className="text-gold">{formatEGP(total)}</span>
      </p>
      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {load.data.map((a, i) => (
          <motion.li
            key={a._id}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: Math.min(i * 0.05, 0.3) }}
            className="overflow-hidden rounded-2xl border border-gold/30 bg-panel"
          >
            <div className="relative">
              <Thumb id={a._id} version={a.image?.updatedAt} className="aspect-[4/3] w-full rounded-none border-0" />
              <span className="absolute left-3 top-3 flex items-center gap-1 rounded-full bg-ink/80 px-2.5 py-1 text-xs text-gold backdrop-blur">
                <Trophy size={12} aria-hidden /> Won
              </span>
            </div>
            <div className="space-y-2 p-4">
              <Link to={`/artworks/${a._id}`} className="block truncate font-display text-lg hover:text-gold">{a.title}</Link>
              <p className="text-sm text-muted">by {a.artist?.name ?? "Unknown artist"} · <span className="capitalize">{a.category}</span></p>
              <dl className="grid grid-cols-2 gap-2 border-t border-line pt-3 text-sm">
                <div>
                  <dt className="text-xs text-muted">Winning price</dt>
                  <dd className="font-display text-xl tabular-nums text-gold">{formatEGP(a.winningPrice)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Auction closed</dt>
                  <dd>{formatDateTime(a.completedAt)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Starting price</dt>
                  <dd className="tabular-nums">{formatEGP(a.startingPrice)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-muted">Total bids</dt>
                  <dd className="tabular-nums">{a.bidCount}</dd>
                </div>
              </dl>
            </div>
          </motion.li>
        ))}
      </ul>
    </div>
  );
}
