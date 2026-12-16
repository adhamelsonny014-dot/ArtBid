import axios from "axios";

export const api = axios.create({ baseURL: "/api", withCredentials: true });

export const CATEGORIES = ["painting", "digital", "photography", "sketch", "abstract", "other"] as const;
export type Category = (typeof CATEGORIES)[number];

export interface ImageInfo {
  contentType: string;
  size: number;
  updatedAt: string;
}

export interface Artwork {
  _id: string;
  title: string;
  description: string;
  artist: { _id: string; name: string };
  category: Category;
  tags: string[];
  image: ImageInfo;
  startingPrice: number;
  minIncrement: number;
  currentBid: number;
  highestBidder: { _id: string; name: string } | null;
  bidCount: number;
  auctionStart: string;
  auctionEnd: string;
  status: "upcoming" | "live" | "sold" | "unsold";
  views: number;
  canEdit: boolean;
}

/** The image lives in MongoDB as BinData; changing v forces the browser to fetch the new bytes. */
export const imageUrl = (id: string, version: number | string) => `/api/artworks/${id}/image?v=${version}`;
export const downloadUrl = (id: string) => `/api/artworks/${id}/image?download=1`;

export const getArtwork = (id: string) => api.get<Artwork>(`/artworks/${id}`).then((r) => r.data);
export const createArtwork = (form: FormData) => api.post<Artwork>("/artworks", form).then((r) => r.data);
export const updateArtwork = (id: string, body: Record<string, unknown>) =>
  api.patch<Artwork>(`/artworks/${id}`, body).then((r) => r.data);
export const deleteArtwork = (id: string) => api.delete(`/artworks/${id}`);
export const replaceImage = (id: string, file: File) => {
  const form = new FormData();
  form.append("image", file);
  return api.put<{ image: ImageInfo }>(`/artworks/${id}/image`, form).then((r) => r.data.image);
};

/** Turns any API error into a friendly sentence for a toast (never a raw error). */
export const errorMessage = (err: unknown) =>
  (axios.isAxiosError(err) && err.response?.data?.message) || "Something went wrong, please try again";
