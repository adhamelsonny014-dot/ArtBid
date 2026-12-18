import axios from "axios";
import { api, type Artwork, type ImageInfo } from "./client";

/** Member 3 API helpers: bidding (Member 2's endpoints), watchlist, dashboard, avatar. */

export type AuctionStatus = Artwork["status"];

// ───────────── Bids (endpoints owned by Member 2, spec §6) ─────────────

export interface BidEntry {
  _id: string;
  amount: number;
  createdAt: string;
  bidder: { _id: string; name: string };
}

/** GET /api/artworks/:id/bids — newest first. Accepts a plain array or { bids: [...] }. */
export async function getBidHistory(artworkId: string): Promise<BidEntry[]> {
  const data = (await api.get(`/artworks/${artworkId}/bids`)).data;
  const list: any[] = Array.isArray(data) ? data : Array.isArray(data?.bids) ? data.bids : [];
  return list
    .map((b) => ({
      _id: String(b._id ?? b.id),
      amount: Number(b.amount),
      createdAt: b.createdAt,
      bidder: typeof b.bidder === "object" && b.bidder ? { _id: String(b.bidder._id ?? b.bidder.id), name: b.bidder.name } : { _id: String(b.bidder), name: b.bidderName ?? "Bidder" },
    }))
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
}

/** POST /api/artworks/:id/bids { amount } — transactional bid (Member 2's bidService). */
export const placeBid = (artworkId: string, amount: number) =>
  api.post(`/artworks/${artworkId}/bids`, { amount }).then((r) => r.data as { bid?: { _id: string; amount: number; createdAt: string } });

/** Friendly sentence for a rejected bid. */
export function bidErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    const status = err.response?.status;
    const message = err.response?.data?.message as string | undefined;
    if (status === 401) return "Please log in to place a bid";
    if (status === 429) return message ?? "You're bidding too fast, wait a few seconds";
    if (status === 404 && (!message || message === "Not found")) return "Bidding isn't available right now";
    if (message) return message;
    if (!err.response) return "Can't reach the server, check your connection";
  }
  return "Your bid could not be placed, please try again";
}

// ───────────── Socket payloads (server/src/services/auctionEvents.ts) ─────────────

export interface BidNewEvent {
  artworkId: string;
  bidId: string;
  amount: number;
  bidderId: string;
  bidderName: string;
  bidCount: number;
  currentBid: number;
  minIncrement: number;
  auctionEnd: string;
  createdAt: string;
}
export interface OutbidEvent {
  artworkId: string;
  title: string;
  currentBid: number;
  bidderName: string;
}
export interface PriceUpdateEvent {
  artworkId: string;
  currentBid: number;
  bidCount: number;
  auctionEnd: string;
}
export interface AuctionStartedEvent {
  artworkId: string;
  title: string;
  status: "live";
  auctionEnd: string;
}
export interface AuctionEndedEvent {
  artworkId: string;
  title: string;
  status: "sold" | "unsold";
  finalPrice: number;
  winnerId: string | null;
  winnerName: string | null;
  artistId: string;
  endedAt: string;
}
export interface ViewersEvent {
  artworkId: string;
  count: number;
}

// ───────────── Watchlist ─────────────

export interface ArtworkCardData {
  _id: string;
  title: string;
  artist: { _id: string; name: string } | null;
  category: string;
  image?: Partial<ImageInfo>;
  startingPrice: number;
  minIncrement: number;
  currentBid: number;
  highestBidder: string | null;
  bidCount: number;
  auctionStart: string;
  auctionEnd: string;
  status: AuctionStatus;
}

export const getWatchlist = () => api.get<ArtworkCardData[]>("/users/me/watchlist").then((r) => r.data);
export const addToWatchlist = (artworkId: string) => api.post(`/users/me/watchlist/${artworkId}`);
export const removeFromWatchlist = (artworkId: string) => api.delete(`/users/me/watchlist/${artworkId}`);

// ───────────── Dashboard ─────────────

export interface WonArtwork extends ArtworkCardData {
  winningPrice: number;
  completedAt: string;
}
export const getWon = () => api.get<WonArtwork[]>("/users/me/won").then((r) => r.data);

export interface MyBidRow {
  artworkId: string;
  myHighestBid: number;
  myBidCount: number;
  lastBidAt: string;
  bidStatus: "winning" | "outbid" | "won" | "lost";
  artwork: {
    _id: string;
    title: string;
    status: AuctionStatus;
    currentBid: number;
    bidCount: number;
    minIncrement: number;
    auctionStart: string;
    auctionEnd: string;
    imageUpdatedAt?: string;
    artist: { _id?: string; name?: string };
  };
}
export const getMyBids = () => api.get<MyBidRow[]>("/users/me/bids").then((r) => r.data);

export interface MyArtworkRow extends Omit<ArtworkCardData, "highestBidder" | "artist"> {
  highestBidder: { _id: string; name: string } | null;
  uniqueBidders: number;
  lastBidAt: string | null;
  priceIncrease: number;
  views: number;
  createdAt: string;
}
export interface MyArtworksResponse {
  summary: { total: number; live: number; upcoming: number; sold: number; unsold: number; totalBids: number; revenue: number };
  artworks: MyArtworkRow[];
}
export const getMyArtworks = () => api.get<MyArtworksResponse>("/users/me/artworks").then((r) => r.data);

export interface Profile {
  id: string;
  name: string;
  email: string;
  role: "buyer" | "artist" | "admin";
  createdAt: string;
  hasAvatar: boolean;
  stats: { bidsPlaced: number; won: number; watching: number };
}
export const getProfile = () => api.get<Profile>("/users/me/profile").then((r) => r.data);

// ───────────── Avatar (BinData) ─────────────

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export const avatarUrl = (userId: string, version?: number | string) => `/api/users/${userId}/avatar${version ? `?v=${version}` : ""}`;
export function uploadAvatar(file: File) {
  const form = new FormData();
  form.append("avatar", file);
  return api.put<{ hasAvatar: true; version: number }>("/users/me/avatar", form).then((r) => r.data);
}
