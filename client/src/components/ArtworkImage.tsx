import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { useEffect, useState } from "react";
import { imageUrl } from "../api/client";

/** Shows the BinData image; when `version` changes it preloads the new bytes, then crossfades. Click to zoom. */
export function ArtworkImage({ id, version, alt }: { id: string; version: number; alt: string }) {
  const [shown, setShown] = useState(() => imageUrl(id, version));
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    const next = imageUrl(id, version);
    const img = new Image();
    img.onload = () => setShown(next);
    img.src = next;
    return () => void (img.onload = null);
  }, [id, version]);

  useEffect(() => {
    if (!zoomed) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setZoomed(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoomed]);

  return (
    <>
      <button
        type="button"
        onClick={() => setZoomed(true)}
        className="grid w-full cursor-zoom-in overflow-hidden rounded-2xl border border-line bg-panel"
        aria-label={`Zoom into ${alt}`}
      >
        <AnimatePresence initial={false}>
          <motion.img
            key={shown}
            src={shown}
            alt={alt}
            className="[grid-area:1/1] max-h-[78vh] w-full object-contain"
            initial={{ opacity: 0, scale: 1.02 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.7, ease: "easeOut" }}
          />
        </AnimatePresence>
      </button>

      <AnimatePresence>
        {zoomed && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label={alt}
            className="fixed inset-0 z-50 flex cursor-zoom-out items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setZoomed(false)}
          >
            <button type="button" className="absolute right-4 top-4 text-paper/80 hover:text-gold" aria-label="Close">
              <X size={28} />
            </button>
            <motion.img
              src={shown}
              alt={alt}
              className="max-h-[92vh] max-w-full rounded-lg object-contain"
              initial={{ scale: 0.95 }}
              animate={{ scale: 1 }}
              exit={{ scale: 0.95 }}
            />
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
