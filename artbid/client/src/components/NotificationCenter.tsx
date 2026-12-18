import { Gavel, TrendingUp, Trophy } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import toast from "react-hot-toast";
import { Link, useLocation } from "react-router-dom";
import type { AuctionEndedEvent, OutbidEvent } from "../api/auction";
import { useAuth } from "../hooks/useAuth";
import { useSocket, useSocketEvent } from "../hooks/useSocket";
import { formatEGP } from "../utils/format";

/**
 * Member 3: global real-time notifications. Mounted ONCE (in App) so every listener exists exactly once.
 *  - bid:outbid     → "You've been outbid" (arrives only in this user's private room)
 *  - auction:ended  → "You won" for the winner, "Your artwork sold" for the artist,
 *                     "Auction ended" for anyone looking at that artwork right now
 * Each toast has a stable id, so a repeated event replaces the toast instead of stacking a duplicate.
 *
 * It also keeps the socket's identity in sync with the login state: the server reads the JWT cookie only
 * when the socket connects, so after login/logout we reconnect to join (or leave) the right user:<id> room.
 */
export function NotificationCenter() {
  const { user, loading } = useAuth();
  const { socket } = useSocket();
  const { pathname } = useLocation();
  const lastUserId = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    if (loading) return;
    const id = user?.id ?? null;
    if (lastUserId.current !== undefined && lastUserId.current !== id) {
      socket.disconnect();
      socket.connect(); // new handshake → server re-reads the cookie; rooms are re-joined on "connect"
    }
    lastUserId.current = id;
  }, [user?.id, loading, socket]);

  useSocketEvent<OutbidEvent>("bid:outbid", (p) => {
    toast(
      (t) => (
        <Note icon={<TrendingUp size={18} className="text-red-300" />} title="You've been outbid">
          {p.bidderName} bid {formatEGP(p.currentBid)} on{" "}
          <Link to={`/artworks/${p.artworkId}`} className="text-gold hover:underline" onClick={() => toast.dismiss(t.id)}>
            {p.title}
          </Link>
        </Note>
      ),
      { id: `outbid-${p.artworkId}`, duration: 7000 },
    );
  });

  useSocketEvent<AuctionEndedEvent>("auction:ended", (p) => {
    const link = (
      <Link to={`/artworks/${p.artworkId}`} className="text-gold hover:underline">
        {p.title}
      </Link>
    );
    const id = `ended-${p.artworkId}`;
    if (user && p.winnerId === user.id) {
      toast(
        <Note icon={<Trophy size={18} className="text-gold" />} title="You won an auction!">
          {link} is yours for {formatEGP(p.finalPrice)}.
        </Note>,
        { id, duration: 10_000 },
      );
    } else if (user && p.artistId === user.id) {
      toast(
        <Note icon={<Gavel size={18} className="text-gold" />} title={p.status === "sold" ? "Your artwork sold" : "Your auction ended"}>
          {link} {p.status === "sold" ? `sold for ${formatEGP(p.finalPrice)}.` : "ended without bids."}
        </Note>,
        { id, duration: 8000 },
      );
    } else if (pathname === `/artworks/${p.artworkId}`) {
      toast(
        <Note icon={<Gavel size={18} className="text-muted" />} title="Auction ended">
          {p.status === "sold" ? `Sold to ${p.winnerName ?? "the top bidder"} for ${formatEGP(p.finalPrice)}.` : "It ended without any bids."}
        </Note>,
        { id, duration: 6000 },
      );
    }
  });

  return null;
}

function Note({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5" aria-hidden>{icon}</span>
      <div className="text-sm">
        <p className="font-medium text-paper">{title}</p>
        <p className="text-muted">{children}</p>
      </div>
    </div>
  );
}
