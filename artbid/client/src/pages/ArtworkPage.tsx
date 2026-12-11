import { motion } from "framer-motion";
import { Eye } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { errorMessage, getArtwork, type Artwork, type ImageInfo } from "../api/client";
import { ArtworkImage } from "../components/ArtworkImage";
import { OwnerPanel } from "../components/OwnerPanel";
import { useArtworkRoom, useSocketEvent } from "../hooks/useSocket";
import { formatEGP } from "../utils/format";

// The server sends these as raw ObjectIds in live updates; the page keeps the populated {name} versions.
const POPULATED = new Set(["artist", "highestBidder"]);

export function ArtworkPage() {
  const { id = "" } = useParams();
  const [artwork, setArtwork] = useState<Artwork | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setArtwork(null);
    setError(null);
    getArtwork(id)
      .then((a) => {
        if (cancelled) return;
        setArtwork(a);
        setVersion(new Date(a.image.updatedAt).getTime());
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => void (cancelled = true);
  }, [id]);

  useArtworkRoom(id);

  // Fired by the change stream, including when the T.A. edits the image straight in Compass.
  useSocketEvent<{ artworkId: string; version: number; image: Partial<ImageInfo> }>("artwork:imageUpdated", (p) => {
    if (p.artworkId !== id) return;
    setVersion(p.version);
    setArtwork((a) => a && { ...a, image: { ...a.image, ...defined(p.image) } });
  });

  useSocketEvent<{ artworkId: string; changes: Partial<Artwork> }>("artwork:updated", (p) => {
    if (p.artworkId !== id) return;
    const changes = Object.fromEntries(Object.entries(p.changes).filter(([k]) => !POPULATED.has(k)));
    setArtwork((a) => a && { ...a, ...changes });
  });

  if (error) {
    return (
      <main className="mx-auto max-w-xl px-4 py-24 text-center">
        <h1 className="font-display text-3xl">We couldn't open this artwork</h1>
        <p className="mt-3 text-muted">{error}</p>
        <Link to="/" className="btn-gold mt-6">Back to the gallery</Link>
      </main>
    );
  }

  if (!artwork) return <ArtworkSkeleton />;

  return (
    <motion.main
      className="mx-auto grid max-w-7xl gap-10 px-4 py-10 lg:grid-cols-[3fr_2fr]"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
    >
      <ArtworkImage id={artwork._id} version={version} alt={artwork.title} />

      <div className="space-y-6">
        <div>
          <p className="text-sm uppercase tracking-widest text-gold">
            {artwork.status} · <span className="capitalize">{artwork.category}</span>
          </p>
          <h1 className="mt-2 font-display text-4xl leading-tight">{artwork.title}</h1>
          <p className="mt-2 text-muted">by {artwork.artist.name}</p>
        </div>

        {artwork.description && <p className="leading-relaxed text-paper/85">{artwork.description}</p>}

        {artwork.tags.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {artwork.tags.map((t) => (
              <li key={t} className="rounded-full border border-line px-3 py-1 text-xs text-muted">#{t}</li>
            ))}
          </ul>
        )}

        {/* Member 3: replace this block with the live bid box, countdown, gold flash, bid history and outbid banner. */}
        <div className="rounded-2xl border border-line bg-panel p-5">
          <p className="text-sm text-muted">{artwork.bidCount ? "Current bid" : "Starting price"}</p>
          <p className="font-display text-4xl text-gold">{formatEGP(artwork.currentBid)}</p>
          <p className="mt-2 flex items-center gap-2 text-sm text-muted">
            {artwork.bidCount} bids · <Eye size={14} /> {artwork.views} views
          </p>
        </div>

        {artwork.canEdit && (
          <OwnerPanel
            artwork={artwork}
            onUpdated={(a) => setArtwork(a)}
            onImageReplaced={(image) => {
              setArtwork((a) => a && { ...a, image });
              setVersion(Date.now());
            }}
          />
        )}
      </div>
    </motion.main>
  );
}

const defined = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null)) as Partial<T>;

function ArtworkSkeleton() {
  return (
    <main className="mx-auto grid max-w-7xl animate-pulse gap-10 px-4 py-10 lg:grid-cols-[3fr_2fr]" aria-busy="true" aria-label="Loading artwork">
      <div className="aspect-[4/5] rounded-2xl bg-panel" />
      <div className="space-y-4">
        <div className="h-4 w-32 rounded bg-panel" />
        <div className="h-10 w-3/4 rounded bg-panel" />
        <div className="h-4 w-40 rounded bg-panel" />
        <div className="h-24 rounded bg-panel" />
        <div className="h-32 rounded-2xl bg-panel" />
      </div>
    </main>
  );
}
