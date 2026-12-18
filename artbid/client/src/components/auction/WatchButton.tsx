import { motion } from "framer-motion";
import { Heart } from "lucide-react";
import { useState } from "react";
import toast from "react-hot-toast";
import { addToWatchlist, removeFromWatchlist } from "../../api/auction";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../hooks/useAuth";

interface Props {
  artworkId: string;
  watching: boolean;
  onChange: (watching: boolean) => void;
  size?: "sm" | "md";
}

/** Heart toggle backed by POST/DELETE /api/users/me/watchlist/:artworkId. Optimistic, rolls back on error. */
export function WatchButton({ artworkId, watching, onChange, size = "md" }: Props) {
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);

  async function toggle() {
    if (!user) return void toast("Log in to save artworks to your watchlist", { icon: "♡" });
    if (busy) return;
    const next = !watching;
    setBusy(true);
    onChange(next);
    try {
      await (next ? addToWatchlist(artworkId) : removeFromWatchlist(artworkId));
      toast.success(next ? "Added to your watchlist" : "Removed from your watchlist", { id: `watch-${artworkId}` });
    } catch (err) {
      onChange(!next);
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  const dim = size === "sm" ? "h-9 w-9" : "h-11 w-11";
  return (
    <motion.button
      type="button"
      whileTap={{ scale: 0.85 }}
      onClick={toggle}
      disabled={busy}
      aria-pressed={watching}
      aria-label={watching ? "Remove from watchlist" : "Add to watchlist"}
      title={watching ? "Remove from watchlist" : "Add to watchlist"}
      className={`grid ${dim} shrink-0 place-items-center rounded-full border transition focus-visible:outline-2 focus-visible:outline-gold ${
        watching ? "border-gold/60 bg-gold/10 text-gold" : "border-line text-muted hover:border-gold hover:text-gold"
      }`}
    >
      <Heart size={size === "sm" ? 16 : 20} fill={watching ? "currentColor" : "none"} />
    </motion.button>
  );
}
