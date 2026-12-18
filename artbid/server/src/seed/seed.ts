import { readdir, readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import sharp from "sharp";
import { connectDB } from "../config/db.js";
import { Artwork, CATEGORIES } from "../models/Artwork.js";
import { Bid } from "../models/Bid.js";
import { User } from "../models/User.js";
import { detectImageType } from "../middleware/upload.js";

const IMAGES_DIR = fileURLToPath(new URL("./images/", import.meta.url));
const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;

// Seeded random numbers so every seed run produces the same gallery.
let seed = 471;
const rand = () => ((seed = (seed * 1664525 + 1013904223) % 2 ** 32) / 2 ** 32);
const between = (a: number, b: number) => a + rand() * (b - a);
const pick = <T>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];

type SeedImage = { data: Buffer; contentType: "image/jpeg" | "image/png" | "image/webp" };

async function loadImages(): Promise<SeedImage[]> {
  const files = (await readdir(IMAGES_DIR).catch(() => [])).filter((f) => /\.(jpe?g|png|webp)$/i.test(f)).sort();
  const images: SeedImage[] = [];
  for (const f of files) {
    const data = await readFile(IMAGES_DIR + f);
    const contentType = detectImageType(data);
    if (contentType) images.push({ data, contentType });
  }
  return images;
}

/** A simple abstract painting: gradient background plus random translucent shapes. */
async function generateImage(): Promise<SeedImage> {
  const hue = Math.floor(between(0, 360));
  const hsl = (h: number, s: number, l: number) => `hsl(${Math.round(h) % 360},${s}%,${l}%)`;
  const shapes = Array.from({ length: 14 }, () => {
    const fill = hsl(hue + between(-60, 120), Math.round(between(40, 90)), Math.round(between(25, 75)));
    const opacity = between(0.35, 0.85).toFixed(2);
    return rand() < 0.6
      ? `<circle cx="${between(0, 900)}" cy="${between(0, 1100)}" r="${between(40, 260)}" fill="${fill}" opacity="${opacity}"/>`
      : `<rect x="${between(-100, 800)}" y="${between(-100, 1000)}" width="${between(80, 420)}" height="${between(80, 420)}" fill="${fill}" opacity="${opacity}" transform="rotate(${between(-40, 40)} 450 550)"/>`;
  }).join("");
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="1100">
    <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${hsl(hue, 45, 18)}"/><stop offset="1" stop-color="${hsl(hue + 40, 55, 45)}"/>
    </linearGradient></defs>
    <rect width="900" height="1100" fill="url(#g)"/>${shapes}</svg>`;
  return { data: await sharp(Buffer.from(svg)).jpeg({ quality: 85 }).toBuffer(), contentType: "image/jpeg" };
}

const TITLES = [
  "Golden Hour Over the Nile", "Whispers of Indigo", "Desert Bloom", "Midnight in Alexandria", "Fragments of Memory",
  "The Quiet Harbor", "Crimson Tide", "Echoes in Ochre", "Silent Geometry", "Morning Fog, Aswan",
  "Velvet Storm", "City of a Thousand Minarets", "Saffron Dreams", "Blue Hour Study", "Untitled No. 7",
];

/** One catalogue entry in images/manifest.json (written by the art collection script). */
interface CatalogueEntry {
  file: string;
  title: string;
  artist: string;
  year: string;
  medium: string;
  category: (typeof CATEGORIES)[number];
  heldAt: string;
  credit: string;
}

async function loadCatalogue(): Promise<(CatalogueEntry & SeedImage)[]> {
  const raw = await readFile(IMAGES_DIR + "manifest.json", "utf8").catch(() => null);
  if (!raw) return [];
  const entries: CatalogueEntry[] = JSON.parse(raw);
  const out = [];
  for (const e of entries) {
    const data = await readFile(IMAGES_DIR + e.file);
    const contentType = detectImageType(data);
    if (contentType) out.push({ ...e, data, contentType });
  }
  return out;
}

const era = (year: string) => {
  const y = Number(year.match(/\d{4}/)?.[0]);
  if (!y) return "classic";
  const c = Math.floor((y - 1) / 100) + 1;
  return `${c}${c === 21 ? "st" : c === 22 ? "nd" : c === 23 ? "rd" : "th"}-century`;
};
const emailFor = (name: string) =>
  `${name.normalize("NFKD").replace(/[^\w\s]/g, "").trim().toLowerCase().replace(/\s+/g, ".")}@artists.artbid.com`;

async function main() {
  await connectDB();
  await Promise.all([User.deleteMany({}), Artwork.deleteMany({}), Bid.deleteMany({})]);
  await Promise.all([User.syncIndexes(), Artwork.syncIndexes(), Bid.syncIndexes()]);

  const passwordHash = await bcrypt.hash("password123", 10);
  const mkUser = (name: string, email: string, role: "admin" | "artist" | "buyer") => ({ name, email, role, passwordHash });
  const [admin, ...rest] = await User.insertMany([
    mkUser("Admin", "admin@artbid.com", "admin"),
    mkUser("Laila Hassan", "artist1@artbid.com", "artist"),
    mkUser("Omar Farouk", "artist2@artbid.com", "artist"),
    mkUser("Nour El-Din", "artist3@artbid.com", "artist"),
    ...["Sara", "Youssef", "Mariam", "Karim", "Hana"].map((n, i) => mkUser(`${n} Buyer`, `buyer${i + 1}@artbid.com`, "buyer")),
  ]);
  const artists = rest.slice(0, 3);
  const buyers = rest.slice(3);

  // The lots to auction: the real artworks from images/manifest.json, or (without one) generated abstract pieces.
  type Lot = { title: string; description: string; artist: mongoose.Types.ObjectId; category: (typeof CATEGORIES)[number]; tags: string[]; image: SeedImage; famous: boolean };
  const lots: Lot[] = [];
  const catalogue = await loadCatalogue();
  if (catalogue.length) {
    // Every painter gets an artist account, so listings read "by Vincent van Gogh".
    const names = [...new Set(catalogue.map((c) => c.artist))];
    const painters = await User.insertMany(names.map((n) => mkUser(n, emailFor(n), "artist")));
    const painterId = new Map(names.map((n, i) => [n, painters[i]._id]));
    for (const c of catalogue) {
      lots.push({
        title: c.title,
        description: `${c.medium}, ${c.year}. The original is held at ${c.heldAt}; this lot is a museum-quality fine-art reproduction. Image: ${c.credit}.`,
        artist: painterId.get(c.artist)!,
        category: c.category,
        tags: [c.artist.normalize("NFKD").replace(/[^\w\s]/g, "").trim().toLowerCase().replace(/\s+/g, "-"), era(c.year), c.category === "painting" ? "old-master" : c.category],
        image: c,
        famous: true,
      });
    }
    console.log(`Using ${catalogue.length} catalogued artworks by ${names.length} artists from seed/images/manifest.json`);
  } else {
    const images = await loadImages();
    console.log(images.length ? `Using ${images.length} images from seed/images` : "No seed images found, generating abstract ones");
    for (const [i, title] of TITLES.entries()) {
      lots.push({
        title,
        description: `An original ${CATEGORIES[i % 5]} piece. ${title} explores light, colour and memory.`,
        artist: artists[i % 3]._id,
        category: CATEGORIES[i % CATEGORIES.length],
        tags: [pick(["modern", "classic", "minimal", "bold"]), pick(["warm", "cool", "vivid", "muted"]), "original"],
        image: images.length ? images[i % images.length] : await generateImage(),
        famous: false,
      });
    }
  }

  const now = Date.now();
  // Status mix for any number of lots: ~55% live, ~15% upcoming, ~25% sold, the rest unsold.
  const liveEnds = [5 * MIN, 30 * MIN, 2 * HOUR, 6 * HOUR, 12 * HOUR, DAY, 2 * DAY, 3 * DAY, 5 * DAY, 7 * DAY];
  const n = lots.length;
  const nLive = Math.round(n * 0.55), nUpcoming = Math.round(n * 0.15), nUnsold = Math.max(1, Math.round(n * 0.05));
  const plan = lots.map((_, i): ["live" | "upcoming" | "sold" | "unsold", number, number] => {
    if (i < nLive) return ["live", now - between(1, 13) * DAY, now + liveEnds[i % liveEnds.length] + between(0, 1) * HOUR * (i >= liveEnds.length ? 1 : 0)];
    if (i < nLive + nUpcoming) {
      const start = now + between(2, 48) * HOUR;
      return ["upcoming", start, start + between(3, 7) * DAY];
    }
    const end = now - between(1, 6) * DAY;
    return [i >= n - nUnsold ? "unsold" : "sold", end - between(5, 8) * DAY, end];
  });

  const artworkDocs = [];
  const bidDocs = [];
  for (const [i, lot] of lots.entries()) {
    const [status, start, end] = plan[i];
    const { image } = lot;
    // Famous works open at 20,000–400,000 EGP with a ~2% step; generated pieces at 500–6,000 EGP.
    const startingPrice = lot.famous ? Math.round(between(20, 400)) * 1000 : Math.round(between(5, 60)) * 100;
    const minIncrement = lot.famous ? Math.max(500, Math.round((startingPrice * 0.02) / 500) * 500) : pick([50, 100, 200]);
    const _id = new mongoose.Types.ObjectId();

    // Realistic bid history: increasing amounts spread between auction start and now/end (always inside the last 14 days).
    const bids = [];
    if (status === "live" || status === "sold") {
      const count = Math.floor(between(3, 13));
      const until = Math.min(end, now);
      let amount = startingPrice;
      let last: (typeof buyers)[number] | undefined;
      for (let b = 0; b < count; b++) {
        amount += minIncrement + Math.floor(between(0, 5)) * (lot.famous ? minIncrement / 2 : 50);
        let bidder = pick(buyers);
        while (bidder === last) bidder = pick(buyers);
        last = bidder;
        const createdAt = new Date(start + ((b + 1) / (count + 1)) * (until - start));
        bids.push({ artwork: _id, bidder: bidder._id, amount, createdAt });
      }
    }
    bidDocs.push(...bids);
    const top = bids.at(-1);

    artworkDocs.push({
      _id,
      title: lot.title,
      description: lot.description,
      artist: lot.artist,
      category: lot.category,
      tags: lot.tags,
      image: { data: image.data, contentType: image.contentType, size: image.data.length, updatedAt: new Date(start) },
      startingPrice,
      minIncrement,
      currentBid: top?.amount ?? startingPrice,
      highestBidder: top?.bidder ?? null,
      bidCount: bids.length,
      auctionStart: new Date(start),
      auctionEnd: new Date(end),
      status,
      views: Math.floor(between(10, 400)),
      createdAt: new Date(start - DAY),
    });
  }

  await Artwork.insertMany(artworkDocs);
  await Bid.insertMany(bidDocs);

  console.log(`Seeded ${await User.countDocuments()} users, ${artworkDocs.length} artworks, ${bidDocs.length} bids.`);
  console.log(`Admin: ${admin.email} / password123 (all accounts use password123)`);
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error(err);
  await mongoose.disconnect();
  process.exit(1);
});
