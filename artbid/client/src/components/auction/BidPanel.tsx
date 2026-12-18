import { AnimatePresence, motion } from "framer-motion";
import { AlertTriangle, Clock, Crown, Eye, Gavel, Loader2, Timer, Trophy } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import {
  bidErrorMessage,
  getBidHistory,
  getWatchlist,
  placeBid,
  type AuctionEndedEvent,
  type AuctionStartedEvent,
  type BidEntry,
  type BidNewEvent,
  type OutbidEvent,
  type ViewersEvent,
} from "../../api/auction";
import type { Artwork } from "../../api/client";
import { useAuth } from "../../hooks/useAuth";
import { useCountdown } from "../../hooks/useCountdown";
import { useSocket, useSocketEvent } from "../../hooks/useSocket";
import { formatDateTime, formatEGP } from "../../utils/format";
import { AuctionStatusPill } from "./AuctionStatusPill";
import { BidHistory } from "./BidHistory";
import { WatchButton } from "./WatchButton";

const MAX_BID = 100_000_000;

interface Props {
  artwork: Artwork;
  /** Merge live changes into the page's artwork state. */
  onPatch: (patch: Partial<Artwork>) => void;
}

/**
 * Member 3: the live bidding section of the artwork page.
 * Real-time sources: bid:new, viewers:count, auction:started, auction:ended, bid:outbid (Socket.io) plus
 * Member 1's artwork:updated (change stream), which the page already merges into `artwork`.
 */
export function BidPanel({ artwork, onPatch }: Props) {
  const { user } = useAuth();
  const { socket } = useSocket();
  const id = artwork._id;
  const [history, setHistory] = useState<BidEntry[] | null>(null);
  const [historyUnavailable, setHistoryUnavailable] = useState(false);
  const [viewers, setViewers] = useState<number | null>(null);
  const [watching, setWatching] = useState(false);
  const [amount, setAmount] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [outbidHere, setOutbidHere] = useState(false);
  const [flashKey, setFlashKey] = useState(0);
  const [extended, setExtended] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // ── initial data ──
  useEffect(() => {
    let cancelled = false;
    setHistory(null);
    setHistoryUnavailable(false);
    getBidHistory(id)
      .then((bids) => !cancelled && setHistory(bids))
      .catch(() => {
        if (cancelled) return;
        setHistory([]);
        setHistoryUnavailable(true);
      });
    return () => void (cancelled = true);
  }, [id]);

  useEffect(() => {
    if (!user) return void setWatching(false);
    let cancelled = false;
    getWatchlist()
      .then((list) => !cancelled && setWatching(list.some((a) => a._id === id)))
      .catch(() => {});
    return () => void (cancelled = true);
  }, [id, user]);

  // ── gold flash whenever the price changes (from bid:new OR a Compass edit via the change stream) ──
  const prevBid = useRef(artwork.currentBid);
  useEffect(() => {
    if (artwork.currentBid !== prevBid.current) setFlashKey((k) => k + 1);
    prevBid.current = artwork.currentBid;
  }, [artwork.currentBid]);

  // ── anti-sniping: show a hint when the end time moves later while watching ──
  const prevEnd = useRef(artwork.auctionEnd);
  useEffect(() => {
    const moved = new Date(artwork.auctionEnd).getTime() > new Date(prevEnd.current).getTime();
    prevEnd.current = artwork.auctionEnd;
    if (!moved) return;
    setExtended(true);
    const t = setTimeout(() => setExtended(false), 8000);
    return () => clearTimeout(t);
  }, [artwork.auctionEnd]);

  // ── live events ──
  useSocketEvent<BidNewEvent>("bid:new", (p) => {
    if (p.artworkId !== id) return;
    setHistory((h) => (h?.some((b) => b._id === p.bidId) ? h : [{ _id: p.bidId, amount: p.amount, createdAt: p.createdAt, bidder: { _id: p.bidderId, name: p.bidderName } }, ...(h ?? [])]));
    // Ignore a late, lower update (events can't go backwards in price).
    if (p.currentBid < artwork.currentBid) return;
    onPatch({ currentBid: p.currentBid, bidCount: p.bidCount, auctionEnd: p.auctionEnd, minIncrement: p.minIncrement, highestBidder: { _id: p.bidderId, name: p.bidderName } });
    if (p.bidderId === user?.id) setOutbidHere(false);
  });
  useSocketEvent<ViewersEvent>("viewers:count", (p) => p.artworkId === id && setViewers(p.count));
  // The page joins the room before this panel mounts, so the first viewers:count may already have gone by:
  // ask for the current number (now and after every reconnect).
  useEffect(() => {
    const ask = () => socket.emit("viewers:get", id, (p: ViewersEvent) => p?.artworkId === id && setViewers(p.count));
    if (socket.connected) ask();
    socket.on("connect", ask);
    return () => void socket.off("connect", ask);
  }, [socket, id]);
  useSocketEvent<OutbidEvent>("bid:outbid", (p) => p.artworkId === id && setOutbidHere(true));
  useSocketEvent<AuctionStartedEvent>("auction:started", (p) => p.artworkId === id && onPatch({ status: "live", auctionEnd: p.auctionEnd }));
  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) => {
    if (p.artworkId !== id) return;
    onPatch({
      status: p.status,
      currentBid: p.finalPrice,
      highestBidder: p.winnerId ? { _id: p.winnerId, name: p.winnerName ?? "Winner" } : null,
    });
  });

  // ── derived state ──
  const status = artwork.status;
  const countdown = useCountdown(status === "upcoming" ? artwork.auctionStart : artwork.auctionEnd);
  const isOwner = !!user && artwork.artist._id === user.id;
  const isHighest = !!user && artwork.highestBidder?._id === user.id;
  const hasBidHere = !!user && (outbidHere || !!history?.some((b) => b.bidder._id === user.id));
  const isOutbid = status === "live" && !isHighest && hasBidHere;
  const closing = status === "live" && countdown.expired;
  const urgent = status === "live" && countdown.urgent; // red only in the last minute of a LIVE auction
  const minBid = artwork.currentBid + artwork.minIncrement;
  const quickSteps = [...new Set([artwork.minIncrement, 100, 500])].filter((s) => s >= artwork.minIncrement).sort((a, b) => a - b);

  let blockedReason: string | null = null;
  if (status === "upcoming") blockedReason = `Bidding opens ${formatDateTime(artwork.auctionStart)}`;
  else if (status !== "live") blockedReason = "This auction has ended";
  else if (closing) blockedReason = "Time's up, the auction is closing…";
  else if (!user) blockedReason = "login";
  else if (isOwner) blockedReason = "You can't bid on your own artwork";
  else if (user.role !== "buyer") blockedReason = "Only buyer accounts can place bids";

  function validate(value: string): { ok: true; amount: number } | { ok: false; message: string } {
    if (!value.trim()) return { ok: false, message: "Enter your bid amount" };
    const n = Number(value);
    if (!Number.isFinite(n) || !Number.isInteger(n)) return { ok: false, message: "Bids must be a whole number of EGP" };
    if (n < minBid) return { ok: false, message: `Your bid must be at least ${formatEGP(minBid)}` };
    if (n > MAX_BID) return { ok: false, message: "That amount is too large" };
    return { ok: true, amount: n };
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (blockedReason || submitting) return;
    const check = validate(amount);
    if (!check.ok) {
      setFormError(check.message);
      inputRef.current?.focus();
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      await placeBid(id, check.amount);
      // The committed bid comes back to every browser (including this one) as bid:new.
      toast.success(`Bid of ${formatEGP(check.amount)} placed`, { id: `bid-${id}` });
      setAmount("");
      setOutbidHere(false);
    } catch (err) {
      const message = bidErrorMessage(err);
      setFormError(message);
      toast.error(message, { id: `bid-${id}` });
    } finally {
      setSubmitting(false);
    }
  }

  const priceLabel =
    status === "sold" ? "Sold for" : status === "unsold" ? "Starting price" : artwork.bidCount ? "Current bid" : "Starting price";

  return (
    <div className="space-y-4">
      <section aria-labelledby="bid-box" className="relative overflow-hidden rounded-2xl border border-line bg-panel p-5 sm:p-6">
        <h2 id="bid-box" className="sr-only">Bidding</h2>

        {/* top row: status, viewers, watchlist */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <AuctionStatusPill status={status} />
            <span className="flex items-center gap-1.5 text-sm text-muted" aria-live="polite" title="People on this page right now">
              <Eye size={15} aria-hidden /> {viewers ?? "–"} watching now
            </span>
          </div>
          <WatchButton artworkId={id} watching={watching} onChange={setWatching} />
        </div>

        {/* big price with gold flash */}
        <div className="mt-5">
          <p className="text-sm text-muted">{priceLabel}</p>
          <div className="relative inline-block">
            <motion.p
              key={flashKey}
              initial={flashKey ? { scale: 1.08, color: "#fff4d6", textShadow: "0 0 28px rgba(212,166,74,0.9)" } : false}
              animate={{ scale: 1, color: "#d4a64a", textShadow: "0 0 0px rgba(212,166,74,0)" }}
              transition={{ duration: 1.1, ease: "easeOut" }}
              className="origin-left font-display text-5xl tabular-nums text-gold sm:text-6xl"
              aria-live="polite"
            >
              {formatEGP(artwork.currentBid)}
            </motion.p>
          </div>
          <p className="mt-1 text-sm text-muted">
            {artwork.bidCount} {artwork.bidCount === 1 ? "bid" : "bids"} · {artwork.views} views
            {status === "live" && <> · min. increment {formatEGP(artwork.minIncrement)}</>}
            {status === "sold" && artwork.highestBidder && <> · won by {artwork.highestBidder._id === user?.id ? "you" : artwork.highestBidder.name}</>}
          </p>
        </div>

        {/* countdown */}
        {(status === "live" || status === "upcoming") && (
          <div className={`mt-5 flex items-center gap-3 rounded-xl border px-4 py-3 ${urgent ? "border-red-500/50 bg-red-500/10" : "border-line bg-ink/40"}`}>
            {status === "upcoming" ? <Clock size={18} className="text-sky-300" aria-hidden /> : <Timer size={18} className={urgent ? "text-red-400" : "text-gold"} aria-hidden />}
            <div className="flex-1">
              <p className="text-xs uppercase tracking-wider text-muted">{status === "upcoming" ? "Opens in" : closing ? "Closing" : "Ends in"}</p>
              <p className={`font-display text-2xl tabular-nums ${urgent ? "text-red-300" : ""}`} role="timer" aria-live="off">
                {closing ? "Closing…" : countdown.label}
              </p>
            </div>
            <AnimatePresence>
              {extended && (
                <motion.span
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  className="rounded-full bg-gold/15 px-2.5 py-1 text-xs text-gold"
                >
                  Extended +60s
                </motion.span>
              )}
            </AnimatePresence>
            <span className="hidden text-right text-xs text-muted sm:block">
              {formatDateTime(status === "upcoming" ? artwork.auctionStart : artwork.auctionEnd)}
            </span>
          </div>
        )}

        {/* banners */}
        <AnimatePresence mode="wait">
          {status === "live" && isHighest && (
            <Banner key="highest" tone="gold" icon={<Crown size={18} aria-hidden />}>You're the highest bidder</Banner>
          )}
          {isOutbid && (
            <Banner key="outbid" tone="red" icon={<AlertTriangle size={18} aria-hidden />}>
              You've been outbid. Bid {formatEGP(minBid)} or more to take the lead.
            </Banner>
          )}
          {status === "sold" && isHighest && (
            <Banner key="won" tone="gold" icon={<Trophy size={18} aria-hidden />}>You won this artwork!</Banner>
          )}
          {status === "sold" && !isHighest && hasBidHere && (
            <Banner key="lost" tone="muted" icon={<Gavel size={18} aria-hidden />}>This auction has ended. Someone else won it.</Banner>
          )}
          {status === "unsold" && (
            <Banner key="unsold" tone="muted" icon={<Gavel size={18} aria-hidden />}>The auction ended without any bids.</Banner>
          )}
        </AnimatePresence>

        {/* bid form */}
        {(status === "live" || status === "upcoming") && (
          <form onSubmit={onSubmit} className="mt-5 space-y-3" noValidate>
            <div className="grid gap-2" style={{ gridTemplateColumns: `repeat(${quickSteps.length}, minmax(0, 1fr))` }} role="group" aria-label="Quick bid amounts">
              {quickSteps.map((step) => (
                <button
                  key={step}
                  type="button"
                  className="btn-ghost px-2 tabular-nums"
                  disabled={!!blockedReason || submitting}
                  onClick={() => {
                    setAmount(String(artwork.currentBid + step));
                    setFormError(null);
                    inputRef.current?.focus();
                  }}
                >
                  +{step.toLocaleString()}
                </button>
              ))}
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <label htmlFor="bid-amount" className="sr-only">Your bid in EGP</label>
                <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted">EGP</span>
                <input
                  ref={inputRef}
                  id="bid-amount"
                  inputMode="numeric"
                  type="number"
                  min={minBid}
                  step={1}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setFormError(null);
                  }}
                  placeholder={minBid.toLocaleString()}
                  disabled={!!blockedReason || submitting}
                  aria-invalid={!!formError}
                  aria-describedby="bid-help"
                  className="input py-3 pl-12 text-lg tabular-nums"
                />
              </div>
              <button className="btn-gold py-3 text-base sm:w-40" disabled={!!blockedReason || submitting}>
                {submitting ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Gavel size={18} aria-hidden />}
                {submitting ? "Placing…" : "Place bid"}
              </button>
            </div>
            <p id="bid-help" className={`min-h-5 text-sm ${formError ? "text-red-300" : "text-muted"}`} role={formError ? "alert" : undefined}>
              {formError ??
                (blockedReason === "login" ? (
                  <>
                    <Link to="/login" className="text-gold underline-offset-2 hover:underline">Log in</Link> with a buyer account to place a bid.
                  </>
                ) : (
                  blockedReason ?? `Minimum bid ${formatEGP(minBid)}`
                ))}
            </p>
          </form>
        )}
      </section>

      <BidHistory bids={history} unavailable={historyUnavailable} currentUserId={user?.id} />
    </div>
  );
}

function Banner({ tone, icon, children }: { tone: "gold" | "red" | "muted"; icon: ReactNode; children: ReactNode }) {
  const styles = {
    gold: "border-gold/50 bg-gold/10 text-gold",
    red: "border-red-500/50 bg-red-500/10 text-red-200",
    muted: "border-line bg-white/5 text-muted",
  }[tone];
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: -8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.25 }}
      className={`mt-4 flex items-center gap-2 rounded-xl border px-4 py-3 text-sm font-medium ${styles}`}
    >
      {icon}
      {children}
    </motion.div>
  );
}
