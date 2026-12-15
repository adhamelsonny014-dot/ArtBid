import { useEffect, useState } from "react";
import { api, errorMessage, type Artwork } from "./client";
import { useGalleryRoom, useSocket, useSocketEvent } from "../hooks/useSocket";

export type Listing = Pick<Artwork, "_id" | "title" | "image" | "category" | "currentBid" |
  "bidCount" | "auctionStart" | "auctionEnd" | "status"> & {
    artist: Artwork["artist"] | null;
    imageVersion?: number;
  };

export const statuses = ["live", "upcoming", "sold", "unsold"] as const;
export const sorting = {
  newest: "Newest",
  endingSoon: "Ending soon",
  priceAsc: "Price: low to high",
  priceDesc: "Price: high to low",
  mostBids: "Most bids",
};

export function useListings(query: string) {
  const [result, setResult] = useState<{ items: Listing[]; total: number; pages: number }>();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const reload = () => setRefresh((value) => value + 1);

  useGalleryRoom();
  const { socket } = useSocket();
  useEffect(() => {
    const onConnect = () => setRefresh((value) => value + 1);
    socket.on("connect", onConnect);
    return () => { socket.off("connect", onConnect); };
  }, [socket]);

  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setLoading(true);
    api.get<typeof result>(`/artworks?${query}`, { signal: controller.signal })
      .then(({ data }) => { if (controller.signal.aborted || !data) return;
        setResult((current) => {
          const oldItems = new Map(current?.items.map((item) => [item._id, item]));
          const items = data.items.map((item) => {
            const previous = oldItems.get(item._id);
            return previous?.image.updatedAt === item.image.updatedAt && previous?.imageVersion
              ? { ...item, imageVersion: previous.imageVersion } : item;
          });
          return { ...data, items };
        }); })
      .catch((err: unknown) => { if (!controller.signal.aborted) setError(errorMessage(err)); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [query, refresh]);

  useSocketEvent<{ artworkId: string; version: number }>("artwork:imageUpdated", ({ artworkId, version }) => {
    setResult((current) => current && {
      ...current,
      items: current.items.map((item) => item._id === artworkId ? { ...item, imageVersion: version } : item),
    });
  });

  // Reload the server-side ordering and filters when price or listing fields change.
  useSocketEvent("gallery:priceUpdate", reload);
  useSocketEvent("artwork:updated", reload);

  return { result, loading, error, reload };
}
