import type { AuctionStatus } from "../../api/auction";

const STYLES: Record<AuctionStatus, string> = {
  live: "border-red-500/40 bg-red-500/10 text-red-300",
  upcoming: "border-sky-400/40 bg-sky-400/10 text-sky-200",
  sold: "border-gold/50 bg-gold/10 text-gold",
  unsold: "border-line bg-white/5 text-muted",
};
const LABELS: Record<AuctionStatus, string> = { live: "Live", upcoming: "Upcoming", sold: "Sold", unsold: "Ended" };

/** Small status badge. LIVE has a pulsing red dot. (Member 4 may swap in the shared StatusBadge.) */
export function AuctionStatusPill({ status, className = "" }: { status: AuctionStatus; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium uppercase tracking-wider ${STYLES[status]} ${className}`}>
      {status === "live" && (
        <span className="relative flex h-2 w-2" aria-hidden>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-75" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
        </span>
      )}
      {LABELS[status]}
    </span>
  );
}
