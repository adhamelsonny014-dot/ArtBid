import { AnimatePresence, motion } from "framer-motion";
import { Gavel } from "lucide-react";
import { useEffect, useState } from "react";
import type { BidEntry } from "../../api/auction";
import { formatEGP } from "../../utils/format";
import { UserAvatar } from "./UserAvatar";

export function timeAgo(date: string | Date, now = Date.now()) {
  const s = Math.max(0, Math.round((now - new Date(date).getTime()) / 1000));
  if (s < 10) return "just now";
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86_400)}d ago`;
}

interface Props {
  bids: BidEntry[] | null; // null = loading
  unavailable: boolean;
  currentUserId?: string;
}

/** Live bid history, newest first. New bids slide in from the top. */
export function BidHistory({ bids, unavailable, currentUserId }: Props) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 15_000); // keep "2m ago" fresh
    return () => clearInterval(t);
  }, []);

  return (
    <section aria-labelledby="bid-history" className="rounded-2xl border border-line bg-panel p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 id="bid-history" className="font-display text-lg">Bid history</h2>
        {bids && bids.length > 0 && <span className="text-xs text-muted">{bids.length} shown</span>}
      </div>

      {bids === null ? (
        <ul className="space-y-2" aria-busy="true" aria-label="Loading bids">
          {[0, 1, 2].map((i) => (
            <li key={i} className="flex animate-pulse items-center gap-3">
              <div className="h-7 w-7 rounded-full bg-line" />
              <div className="h-3 flex-1 rounded bg-line" />
              <div className="h-3 w-16 rounded bg-line" />
            </li>
          ))}
        </ul>
      ) : bids.length === 0 ? (
        <div className="flex flex-col items-center gap-2 py-6 text-center text-sm text-muted">
          <Gavel size={22} className="text-gold/70" aria-hidden />
          {unavailable ? "Bid history isn't available right now." : "No bids yet. Be the first to bid!"}
        </div>
      ) : (
        <ul className="max-h-80 space-y-1 overflow-y-auto pr-1" aria-live="polite">
          <AnimatePresence initial={false}>
            {bids.map((b, i) => {
              const mine = b.bidder._id === currentUserId;
              return (
                <motion.li
                  key={b._id}
                  layout
                  initial={{ opacity: 0, y: -16, backgroundColor: "rgba(212,166,74,0.25)" }}
                  animate={{ opacity: 1, y: 0, backgroundColor: "rgba(212,166,74,0)" }}
                  transition={{ duration: 0.45, ease: "easeOut" }}
                  className={`flex items-center gap-3 rounded-lg px-2 py-2 ${i === 0 ? "ring-1 ring-gold/30" : ""}`}
                >
                  <UserAvatar userId={b.bidder._id} name={b.bidder.name} size={28} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm">
                      {mine ? <span className="text-gold">You</span> : b.bidder.name}
                      {i === 0 && <span className="ml-2 rounded bg-gold/15 px-1.5 py-0.5 text-[10px] uppercase tracking-wider text-gold">Highest</span>}
                    </p>
                    <p className="text-xs text-muted">{timeAgo(b.createdAt, now)}</p>
                  </div>
                  <p className={`font-medium tabular-nums ${i === 0 ? "text-gold" : "text-paper/80"}`}>{formatEGP(b.amount)}</p>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}
    </section>
  );
}
