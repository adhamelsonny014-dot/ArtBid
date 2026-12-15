import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { imageUrl } from "../api/client";
import type { Listing } from "../api/discovery";
import { formatEGP } from "../utils/format";

const statusLabels = { live: "Live", upcoming: "Upcoming", sold: "Sold", unsold: "Unsold" };

export function StatusBadge({ status }: { status: Listing["status"] }) {
  return <span className="inline-flex items-center gap-2 rounded-full bg-ink/90 px-3 py-1 text-xs font-semibold">
    {status === "live" && <span className="size-2 animate-pulse rounded-full bg-red-500 motion-reduce:animate-none" />}
    {statusLabels[status]}
  </span>;
}

function Countdown({ date, upcoming }: { date: string; upcoming: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.max(0, Math.ceil((new Date(date).getTime() - now) / 1000));
  if (!seconds) return <span>{upcoming ? "Starting soon" : "Auction ended"}</span>;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return <span>{upcoming ? "Starts in" : "Ends in"} {hours ? `${hours}h ` : ""}{minutes}m {seconds % 60}s</span>;
}

export function ArtworkCard({ item }: { item: Listing }) {
  return <article className="gallery-card group overflow-hidden rounded-2xl border border-line bg-panel">
    <Link to={`/artworks/${item._id}`} className="block">
      <div className="relative aspect-[4/3] overflow-hidden bg-line">
        <img key={item.imageVersion} src={imageUrl(item._id, item.imageVersion ?? item.image?.updatedAt ?? 0)}
          alt={item.title} loading="lazy" className="artwork-image h-full w-full object-cover transition group-hover:scale-105 motion-reduce:transform-none" />
        <div className="absolute top-3 left-3"><StatusBadge status={item.status} /></div>
      </div>
      <div className="p-4">
        <h3 className="truncate font-display text-xl">{item.title}</h3>
        <p className="mt-1 text-sm text-muted">{item.artist?.name ?? "Unknown artist"}</p>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-2 border-t border-line pt-3">
          <div><p className="text-xs text-muted">{item.status === "sold" ? "Sold for" : "Current price"}</p>
            <p key={item.currentBid} className="price-change font-semibold text-gold">{formatEGP(item.currentBid)}</p></div>
          <p className="text-xs text-muted">{item.bidCount} {item.bidCount === 1 ? "bid" : "bids"}</p>
        </div>
        {(item.status === "live" || item.status === "upcoming") && <p className="mt-2 text-xs tabular-nums text-muted">
          <Countdown upcoming={item.status === "upcoming"} date={item.status === "upcoming" ? item.auctionStart : item.auctionEnd} />
        </p>}
      </div>
    </Link>
  </article>;
}

export function ArtworkSkeletons() {
  return <div className="artwork-grid" role="status" aria-label="Loading artworks">
    {Array.from({ length: 6 }, (_, index) => <div key={index} className="aspect-square animate-pulse rounded-2xl bg-panel motion-reduce:animate-none" />)}
  </div>;
}

export function EmptyState({ message, action }: { message: string; action?: { label: string; run: () => void } }) {
  return <div className="rounded-2xl border border-line p-8 text-center" role="status">
    <p className="text-muted">{message}</p>
    {action && <button type="button" className="btn-ghost mt-4" onClick={action.run}>{action.label}</button>}
  </div>;
}
