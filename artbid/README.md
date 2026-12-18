# ArtBid — Live Art Auction Gallery

CS471 Advanced Database project. Full spec: `../ARTBID_SPEC.md`. Work split: `../WORK_SPLIT.md`.


## Setup

1. Node 24 LTS and a MongoDB **replica set** (Atlas free tier works; change streams and transactions need a replica set).
2. From the `artbid` directory, copy `.env.example` to `.env` and set `MONGODB_URI` to the connection string for a disposable development database. Use the real cluster hostname from Atlas → Connect → Drivers. Keep credentials local and configure the Atlas IP access list for your machine.
3. Install and run. The seed command replaces users, artwork and bids in the selected database.
   ```
   npm install
   npm run seed
   npm run dev
   ```
4. Open http://localhost:5173. API runs on http://localhost:5000.

All seed accounts use `password123` in local development.

| Role | Email addresses |
| --- | --- |
| Admin | `admin@artbid.com` |
| Artists | `artist1@artbid.com`, `artist2@artbid.com`, `artist3@artbid.com` |
| Buyers | `buyer1@artbid.com`, `buyer2@artbid.com`, `buyer3@artbid.com`, `buyer4@artbid.com`, `buyer5@artbid.com` |

To seed with real artwork, drop .jpg/.png/.webp files in `server/src/seed/images/`; otherwise abstract images are generated.

## Done so far (Member 1)

- Monorepo, Atlas connection, Socket.io server with `artwork:<id>` and `gallery` rooms
- `User`, `Artwork`, `Bid` models with every index from the spec
- Seed script: images stored as BinData, bid histories over the last 14 days
- Artwork API: `GET/PATCH/DELETE /api/artworks/:id`, `POST /api/artworks`, `GET/PUT /api/artworks/:id/image` (`?download=1` downloads)
- Image upload: memory storage only, 5 MB limit, type checked by magic bytes
- Change stream on `artworks`: emits `artwork:imageUpdated` and `artwork:updated` so edits made in Compass show live
- Pages: `/upload` and `/artworks/:id` (image with crossfade + zoom, owner tools)

## Done so far (Member 3: Live Auctions + Dashboard)

- Socket.io: `user:<id>` room from the verified JWT cookie, `viewers:count`, `bid:new` / `bid:outbid` / `gallery:priceUpdate` (via `emitBidPlaced`), `auction:started` / `auction:ended`
- `auctionScheduler` (node-cron, every 30 s): upcoming → live → sold / unsold with conditional updates
- `/api/users/me/{profile,watchlist,won,bids,artworks,avatar}` and `/api/users/:id/avatar` (avatar stored as BinData)
- Artwork page bidding section, `useCountdown`, global toasts, `/dashboard`
- Tests: `npm test -w server` (isolated in-memory DB). Local demo without the team DB: `npm run e2e -w server` + `npm run dev -w client`
- Details and integration contract: `../PART3_DOCUMENTATION.md`

## Notes for teammates

- **Member 2:** `server/src/middleware/auth.ts` is a stub where every request acts as the admin. Replace the body of `attachUser` with JWT cookie verification and keep the `req.user = { id, role, name }` shape. `bcryptjs` is installed (the seed uses it). Add the bid routes under `/:id/bids` in `routes/artworks.ts`, and have `bidService` return the updated artwork and the previous highest bidder so Member 3 can emit the socket events.
- **Member 3:** in `server/src/sockets/index.ts`, join `user:<id>` on connect and emit `viewers:count`. Emit `bid:new`, `bid:outbid` and `gallery:priceUpdate` after a bid commits. On the artwork page (`client/src/pages/ArtworkPage.tsx`), replace the marked "Current bid" block with the bid UI.
- Client helpers: `imageUrl(id, version)` in `api/client.ts`; `useSocketEvent`, `useArtworkRoom` and `useGalleryRoom` in `hooks/useSocket.ts`.

## Part 4 — Gallery and admin reports

- The home page shows a featured live listing, an ending-soon carousel and category links. The gallery supports keyword search, category and status filters, a price range, five sort orders, and pagination.
- `GET /api/artworks` returns `{ items, total, page, limit, pages }`. It excludes `image.data`; cards fetch images from the existing versioned image endpoint.
- Gallery cards listen for Socket.IO image events and refresh the filtered list when artwork fields or prices change. Bid-originated events depend on Member 3's emitter.
- `/admin` shows status and sales KPIs and five Recharts reports. The six report endpoints require the admin role. The base branch's local development auth stub assigns the seeded admin. Replace that stub with Member 2's authentication before using this project with real users.
- For a team merge, apply the included Part 4 patch at the repository root with `git apply --3way /path/to/ArtBid-Part4.patch`. It is based on `4b82a5d`. If your team has already edited routing or dependencies, preserve the team routes in `App.tsx` and `app.ts`, and regenerate the lockfile with `npm install` if it conflicts. The standalone ZIP already includes the Part 4 changes.

## T.A. demo script

1. Open the gallery. Apply a category filter and search for a word from a seeded title. Switch sort order and show the live prices and countdowns.
2. After merging bidding and live events, open one artwork in two browsers signed in as different buyers. Place a bid in one, then show the price updating in both. Run the simultaneous-bid demo and show the accepted bid.
3. Upload a work with an image. Open its document in Compass and point out that `image.data` is BSON Binary. Inspect the response from `GET /api/artworks` to show that the gallery list excludes the binary field.
4. Edit a title, price or image in Compass and show the open gallery updating. The image change event supplies a new cache version so the browser fetches the new bytes.
5. Open Admin. Show the status totals, daily bid volume and category revenue. On Top Bidders, explain that `$group` counts bids and sums submitted amounts per bidder, and `$lookup` joins the names from the users collection.
6. Point out the text index in `server/src/models/Artwork.ts`. The search endpoint applies `$text` over the indexed title, description and tags. The status and auction-end index supports finding live auctions in ending order.
