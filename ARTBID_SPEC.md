# ArtBid — Live Art Auction Gallery

> Build spec for Claude Code. Read this whole file before writing any code.

## 1. Project Overview

ArtBid is an online art gallery where artists upload paintings and buyers bid on them in real-time auctions. It is a university project for **CS471 Advanced Database Theory**, so the database side must be strong, and the UI must be polished enough that the T.A. never needs to touch the backend.

### Hard requirements (from the course — do not break these)
1. A **website** is the front end.
2. The UI must be **polished, visually engaging, and intuitive**. The T.A. will only use the website.
3. The database must be **MongoDB** (NoSQL).
4. The website and database must be **connected** so data flows both ways.
5. Images must be stored **inside the database as binary data (BSON `BinData`)**. **Never** store a file path, link, or URL, and never save images to disk or to a cloud bucket. The T.A. will retrieve and edit the image directly in the database (e.g. via MongoDB Compass), and the website must **show the updated image live**, without a page refresh.

---

## 2. Tech Stack

| Layer | Choice |
|---|---|
| Front end | React (Vite) + TypeScript + Tailwind CSS + React Router |
| UI extras | Framer Motion (animations), lucide-react (icons), react-hot-toast (notifications) |
| Back end | Node.js + Express + TypeScript |
| Database | MongoDB Atlas (free tier — it is a replica set, so **transactions** and **change streams** work) + Mongoose |
| Uploads | Multer with **memory storage only** (`multer.memoryStorage()`), never disk storage |
| Real-time | Socket.io |
| Auth | JWT (httpOnly cookie) + bcrypt |
| Scheduling | node-cron (close ended auctions) |
| Validation | zod |

### Folder structure
```
artbid/
├── client/                 # React app
│   └── src/
│       ├── api/            # axios instance + API functions
│       ├── components/     # reusable UI
│       ├── pages/
│       ├── hooks/          # useSocket, useAuth, useCountdown
│       ├── context/        # AuthContext, SocketContext
│       └── utils/
├── server/
│   └── src/
│       ├── config/         # db.ts, env.ts
│       ├── models/         # User, Artwork, Bid
│       ├── routes/
│       ├── controllers/
│       ├── middleware/     # auth, roles, upload, errorHandler
│       ├── services/       # bidService (transaction logic), changeStreams, auctionScheduler
│       ├── sockets/
│       └── seed/           # seed script + sample images
├── .env.example
└── README.md
```

---

## 3. Data Model (MongoDB)

### `users`
```ts
{
  _id: ObjectId,
  name: string,
  email: string,            // unique index
  passwordHash: string,
  role: "buyer" | "artist" | "admin",
  avatar?: { data: Buffer, contentType: string },   // optional, also BinData
  watchlist: ObjectId[],    // refs artworks
  createdAt: Date
}
```

### `artworks`
```ts
{
  _id: ObjectId,
  title: string,
  description: string,
  artist: ObjectId,             // ref users
  category: "painting" | "digital" | "photography" | "sketch" | "abstract" | "other",
  tags: string[],
  image: {
    data: Buffer,               // BSON BinData, THE ACTUAL IMAGE
    contentType: string,        // "image/jpeg" | "image/png" | "image/webp"
    size: number,               // bytes
    updatedAt: Date             // used for cache-busting
  },
  startingPrice: number,
  minIncrement: number,         // default 50
  currentBid: number,           // starts = startingPrice
  highestBidder: ObjectId | null,
  bidCount: number,
  auctionStart: Date,
  auctionEnd: Date,
  status: "upcoming" | "live" | "sold" | "unsold",
  views: number,
  createdAt: Date
}
```
Indexes:
- `{ status: 1, auctionEnd: 1 }`
- `{ category: 1 }`
- text index on `{ title: "text", description: "text", tags: "text" }`
- `{ artist: 1 }`

**Important:** every list or gallery query must **exclude `image.data`** (`.select("-image.data")`) so lists stay fast. Images are loaded only through the image endpoint.

### `bids`
```ts
{
  _id: ObjectId,
  artwork: ObjectId,
  bidder: ObjectId,
  amount: number,
  createdAt: Date
}
```
Index: `{ artwork: 1, createdAt: -1 }`, `{ bidder: 1 }`

Keep bids in their own collection (not embedded) so artwork documents don't grow without limit.

---

## 4. Image Handling (requirement #5 — most important)

### Upload
- Multer `memoryStorage()`, max **5 MB** (well under MongoDB's 16 MB document limit), accept only jpeg/png/webp.
- Save `req.file.buffer` straight into `artwork.image.data`, along with `contentType`, `size` and `updatedAt`.
- **Do not use GridFS.** Store the image as plain BinData in the document.

### Serving
- `GET /api/artworks/:id/image` reads the document, sets `Content-Type` from `image.contentType`, and sends the Buffer.
- Set `Cache-Control: no-cache` so edited images are never stale.
- On the front end, the `<img>` src is `/api/artworks/:id/image?v=<image.updatedAt timestamp>`. Changing `v` forces a reload.

### Live update when the T.A. edits the image in the database
- On server start, open a **MongoDB change stream** on `artworks` with `fullDocument: "updateLookup"`.
- When any update touches `image` (check `updateDescription.updatedFields` for keys starting with `image`), emit a Socket.io event `artwork:imageUpdated` with `{ artworkId, version: Date.now() }` to the room `artwork:<id>` **and** to the global `gallery` room.
- The front end listens and updates the `v` query param, so the new image appears instantly everywhere with a smooth fade-in.
- The T.A. may replace the binary without updating `image.updatedAt`. Using `Date.now()` from the change event handles this.
- Also react to other field changes (title, price, etc.) by emitting `artwork:updated`, so any edit in Compass shows live.
- Handle change stream errors by reconnecting.

### Image tools on the artwork page (owner or admin)
- **Replace image:** upload a new file, which overwrites the BinData.
- **Download original:** streams the binary from the database.
- Show image info: content type, size in KB, last updated.

---

## 5. Bidding Logic (the core Advanced Database feature)

`POST /api/artworks/:id/bids` with body `{ amount }` (authenticated buyers only, artists cannot bid on their own work).

Run it inside a **MongoDB transaction** (`session.withTransaction`):

1. **Atomic conditional update** on the artwork:
```ts
const updated = await Artwork.findOneAndUpdate(
  {
    _id: id,
    status: "live",
    auctionEnd: { $gt: new Date() },
    currentBid: { $lte: amount - minIncrement },   // must beat current bid by at least minIncrement
    artist: { $ne: userId }
  },
  {
    $set: { currentBid: amount, highestBidder: userId },
    $inc: { bidCount: 1 }
  },
  { new: true, session, projection: { "image.data": 0 } }
);
```
   Before this, read `minIncrement` (or use the stored value in an `$expr` filter, which is preferred:
   `$expr: { $gte: [amount, { $add: ["$currentBid", "$minIncrement"] }] }`).
2. If `updated` is null, abort and return **409** with a clear reason (outbid, auction ended, too low, or own artwork). Re-fetch the artwork to tell the user which one.
3. Insert the bid document into `bids` in the same session.
4. Commit, then emit over Socket.io:
   - `bid:new` to room `artwork:<id>`: `{ artworkId, amount, bidderName, bidCount, createdAt }`
   - `bid:outbid` to the previous highest bidder's personal room `user:<id>`
   - `gallery:priceUpdate` to the `gallery` room

This guarantees that when two people bid at the same moment, **only one wins**, and the artwork and bids collections never disagree.

**Anti-sniping (bonus):** if a bid lands in the last 60 seconds, extend `auctionEnd` by 60 seconds inside the same update.

### Auction lifecycle (node-cron, every 30 seconds)
- `upcoming` changes to `live` when `auctionStart <= now`.
- `live` changes to `sold` (if `highestBidder` exists) or `unsold` when `auctionEnd <= now`.
- Emit `auction:ended` with the winner to the artwork room and the winner's user room.

---

## 6. API Endpoints

### Auth
| Method | Route | Notes |
|---|---|---|
| POST | `/api/auth/register` | name, email, password, role (buyer/artist) |
| POST | `/api/auth/login` | sets httpOnly JWT cookie |
| POST | `/api/auth/logout` | |
| GET | `/api/auth/me` | current user |

### Artworks
| Method | Route | Notes |
|---|---|---|
| GET | `/api/artworks` | query: `status, category, search, minPrice, maxPrice, sort (endingSoon, priceAsc, priceDesc, newest, mostBids), page, limit`. Excludes image data. |
| GET | `/api/artworks/:id` | details without image data, increments `views` |
| GET | `/api/artworks/:id/image` | **raw binary image** |
| POST | `/api/artworks` | artist or admin, multipart (image + fields) |
| PATCH | `/api/artworks/:id` | owner or admin, edit fields |
| PUT | `/api/artworks/:id/image` | owner or admin, replace image binary |
| DELETE | `/api/artworks/:id` | owner or admin, only if no bids |

### Bids
| Method | Route | Notes |
|---|---|---|
| POST | `/api/artworks/:id/bids` | transactional bid (section 5) |
| GET | `/api/artworks/:id/bids` | bid history, newest first, bidder names populated |
| GET | `/api/users/me/bids` | my bids, with "winning" or "outbid" status |

### Users
| Method | Route | Notes |
|---|---|---|
| POST/DELETE | `/api/users/me/watchlist/:artworkId` | toggle watchlist |
| GET | `/api/users/me/watchlist` | |
| GET | `/api/users/me/won` | artworks I won |
| PUT | `/api/users/me/avatar` | avatar as BinData |
| GET | `/api/users/:id/avatar` | raw binary |

### Admin stats (aggregation pipelines — show these off)
| Route | Pipeline idea |
|---|---|
| `/api/stats/overview` | counts per status, total sales value (`$group` on sold artworks) |
| `/api/stats/top-artworks` | top 5 by `bidCount` |
| `/api/stats/top-bidders` | `$group` bids by bidder → count + total, `$lookup` users, top 5 |
| `/api/stats/bids-per-day` | `$group` by `$dateToString` over the last 14 days |
| `/api/stats/category-revenue` | `$group` sold artworks by category → sum `currentBid` |
| `/api/stats/artist-leaderboard` | `$lookup` artworks + sales per artist |

Put each pipeline in its own named function with a comment explaining every stage, because the team will present them.

---

## 7. Socket.io Events

| Event | Direction | Room |
|---|---|---|
| `join:artwork` / `leave:artwork` | client → server | joins `artwork:<id>` |
| `join:gallery` | client → server | `gallery` |
| (auto on connect if logged in) | | `user:<id>` |
| `bid:new` | server → client | `artwork:<id>` |
| `bid:outbid` | server → client | `user:<id>` |
| `gallery:priceUpdate` | server → client | `gallery` |
| `artwork:imageUpdated` | server → client | `artwork:<id>` + `gallery` |
| `artwork:updated` | server → client | `artwork:<id>` + `gallery` |
| `auction:ended` | server → client | `artwork:<id>` + winner's `user:<id>` |
| `viewers:count` | server → client | `artwork:<id>` (shows "👁 5 watching now") |

---

## 8. Pages and UI

### Design direction
- An **elegant gallery look**: dark theme (near-black `#0e0e10` background, warm off-white text, gold accent `#d4a64a`), generous whitespace, and large artwork images as the focus.
- Fonts: a serif display font for headings (e.g. *Playfair Display*) and a clean sans for body text (*Inter*).
- Subtle Framer Motion animations: cards fade up on scroll, a gold flash on price change, smooth image crossfade on live image updates.
- Fully responsive (desktop and mobile).
- Loading skeletons, empty states, and toast notifications everywhere. No raw errors ever shown.

### Pages
1. **Home (`/`):** hero section with a featured live auction, an "Ending Soon" carousel, category chips, and a "How it works" section (Browse → Bid → Win).
2. **Gallery (`/gallery`):** masonry or grid of artwork cards. Each card shows the image, title, artist, current bid (updates live), countdown timer, bid count and a status badge (LIVE pulsing red dot / Upcoming / Sold). Has filters (category, price range, status), search, sort and pagination.
3. **Artwork page (`/artworks/:id`):**
   - Large image with a click-to-zoom lightbox
   - Title, artist, description, tags
   - Big current bid with a gold flash animation on change, live countdown, "X watching now"
   - Bid box: quick-bid buttons (+min increment, +100, +500) and a custom amount field with validation
   - Live bid history list (new bids slide in from the top)
   - "You're the highest bidder" / "You've been outbid" banner
   - Watchlist heart button
   - Owner or admin panel: edit details, replace image, download image, image info
4. **Upload artwork (`/upload`, artist or admin):** drag-and-drop image zone with preview, form fields, start and end date-time pickers, and a starting price.
5. **Dashboard (`/dashboard`):** tabs for My Bids (winning/outbid), Watchlist, Won, and for artists, My Artworks with stats.
6. **Admin stats (`/admin`):** KPI cards plus charts (Recharts) driven by the aggregation endpoints in section 6.
7. **Login / Register:** clean centered card, role selector at registration.
8. **404 page.**

### Global
- Navbar: logo "ArtBid", Gallery, Upload (artist), Dashboard, Admin (admin), user avatar menu.
- A connection indicator (small green dot when the socket is connected).
- Notifications appear as toasts for outbid, auction won and auction ended.

---

## 9. Seed Data

`npm run seed` should:
- Create users: 1 admin, 3 artists, 5 buyers (password `password123` for all, listed in the README).
- Insert ~15 artworks, reading sample images from `server/src/seed/images/` **into BinData**. Generate simple abstract images programmatically with `sharp` or `canvas` if no images are present, so seeding always works.
- Spread statuses: some live (ending in 5 minutes to 3 days), some upcoming, some sold.
- Insert realistic bid histories for the live and sold ones (dates spread over the last 14 days so the stats charts look good).

---

## 10. Environment

`.env.example`:
```
MONGODB_URI=mongodb+srv://<user>:<pass>@cluster0.xxxxx.mongodb.net/artbid
JWT_SECRET=change_me
CLIENT_URL=http://localhost:5173
PORT=5000
```

Root `package.json` scripts using `concurrently`:
- `npm run dev` starts the server and client together
- `npm run seed`

The Vite dev server proxies `/api` and `/socket.io` to the backend.

---

## 11. Security and Quality
- bcrypt password hashing, JWT in an httpOnly cookie, role-based middleware.
- Validate every input with zod; validate file type by magic bytes, not just the extension.
- Rate-limit the bid endpoint (e.g. 10 bids per 10 seconds per user).
- Central error handler returning `{ message }` JSON.
- CORS restricted to `CLIENT_URL`.
- Server-side money values are numbers in whole currency units (EGP); format them on the front end.

---

## 12. Build Order (do it in this order and confirm each step works)

1. Scaffold the monorepo, configs, Tailwind and the Atlas connection.
2. Models plus indexes, then the seed script. Verify in Compass that images are BinData.
3. Auth (register, login, me) and the front-end auth pages.
4. Artwork CRUD plus the **image upload and image endpoint**, then the gallery and artwork pages.
5. **Transactional bidding** plus Socket.io live bids.
6. **Change stream → live image and field updates.** Test by editing a document in Compass and watching the browser update.
7. Auction scheduler, dashboard and watchlist.
8. Admin aggregation stats page with charts.
9. UI polish: animations, skeletons, responsiveness, empty states.
10. Write the README: setup steps, seed accounts, and a **"Demo script for the T.A."** section (below).

---

## 13. T.A. Demo Script (put this in the README)
1. Open the gallery and point out the live prices and countdowns.
2. Open the same artwork in two browsers with two buyer accounts and bid in one. The other updates instantly.
3. Make both bid at the same time. Only one succeeds (transaction plus atomic update).
4. Upload a new artwork with an image, then open MongoDB Compass to show `image.data` is **Binary**, not a path.
5. In Compass, replace the image binary (or edit the title or price). The website updates **live** with no refresh.
6. Show the admin stats page and explain the aggregation pipelines.

---

## 14. Definition of Done
- [ ] Every image in the database is BinData; no `uploads/` folder exists anywhere.
- [ ] Editing an artwork in Compass updates all open browsers within ~1 second.
- [ ] Concurrent bids never produce two winners or a mismatch between `artworks.currentBid` and the highest bid in `bids`.
- [ ] Auctions open and close automatically.
- [ ] Gallery lists never load image binaries in their JSON.
- [ ] UI is responsive, animated, and has no console errors.
- [ ] `npm run seed && npm run dev` works on a fresh clone with only `.env` filled in.
