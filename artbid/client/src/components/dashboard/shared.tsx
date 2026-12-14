import { motion } from "framer-motion";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { AuctionStatus } from "../../api/auction";
import { imageUrl } from "../../api/client";
import { useCountdown } from "../../hooks/useCountdown";

/** Artwork thumbnail from the BinData image endpoint (never embedded in JSON). */
export function Thumb({ id, version, className = "h-20 w-20" }: { id: string; version?: string; className?: string }) {
  const v = version ? new Date(version).getTime() : 0; // image.updatedAt → ?v= cache-buster
  return (
    <Link to={`/artworks/${id}`} className={`block shrink-0 overflow-hidden rounded-xl border border-line bg-ink ${className}`} tabIndex={-1} aria-hidden>
      <img src={imageUrl(id, v)} alt="" loading="lazy" className="h-full w-full object-cover transition duration-500 hover:scale-105" />
    </Link>
  );
}

/** "Ends in 02:13:44" / "Opens in 1d 03h" / "Ended", ticking every second. */
export function CountdownText({ status, start, end }: { status: AuctionStatus; start: string; end: string }) {
  const c = useCountdown(status === "upcoming" ? start : end);
  if (status === "sold" || status === "unsold") return <span className="text-muted">Ended</span>;
  if (status === "live" && c.expired) return <span className="text-muted">Closing…</span>;
  return (
    <span className={`tabular-nums ${c.urgent ? "text-red-300" : ""}`}>
      {status === "upcoming" ? "Opens in " : "Ends in "}
      {c.label}
    </span>
  );
}

export function EmptyState({ icon: Icon, title, children, action }: { icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      className="flex flex-col items-center rounded-2xl border border-dashed border-line px-6 py-16 text-center"
    >
      <span className="grid h-14 w-14 place-items-center rounded-full bg-gold/10 text-gold">
        <Icon size={26} aria-hidden />
      </span>
      <h3 className="mt-4 font-display text-xl">{title}</h3>
      {children && <p className="mt-2 max-w-sm text-sm text-muted">{children}</p>}
      {action && <div className="mt-5">{action}</div>}
    </motion.div>
  );
}

export function ListSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex animate-pulse items-center gap-4 rounded-2xl border border-line bg-panel p-4">
          <div className="h-20 w-20 rounded-xl bg-line" />
          <div className="flex-1 space-y-2">
            <div className="h-4 w-1/2 rounded bg-line" />
            <div className="h-3 w-1/3 rounded bg-line" />
          </div>
          <div className="hidden h-8 w-24 rounded bg-line sm:block" />
        </div>
      ))}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-red-500/30 bg-red-500/5 p-6 text-center text-sm">
      <p className="text-red-200">{message}</p>
      <button type="button" className="btn-ghost mt-4" onClick={onRetry}>Try again</button>
    </div>
  );
}

/** Animated list item used by every tab. */
export const rowMotion = {
  initial: { opacity: 0, y: 10 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, x: -20 },
  transition: { duration: 0.25 },
};

export function Stat({ label, value, accent = false }: { label: string; value: ReactNode; accent?: boolean }) {
  return (
    <div className="rounded-xl border border-line bg-ink/40 px-4 py-3">
      <p className="text-xs uppercase tracking-wider text-muted">{label}</p>
      <p className={`mt-1 font-display text-2xl tabular-nums ${accent ? "text-gold" : ""}`}>{value}</p>
    </div>
  );
}

/** Small hook-free helper: fetch state for a tab. */
export type Load<T> = { state: "loading" } | { state: "error"; message: string } | { state: "ready"; data: T };
