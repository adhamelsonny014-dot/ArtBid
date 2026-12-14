# ArtBid — Live Art Auction Gallery

CS471 Advanced Database project. Full spec: `../ARTBID_SPEC.md`. Work split: `../WORK_SPLIT.md`.
(Member 4 will expand this README with the full seed account list and the T.A. demo script.)

## Setup

1. Node 20.12+ and a MongoDB **replica set** (Atlas free tier works; change streams and transactions need a replica set).
2. Copy `.env.example` to `.env` and fill in `MONGODB_URI`.
3. Install and seed:
   ```
   npm install
   npm run seed
   npm run dev
   ```
4. Open http://localhost:5173. API runs on http://localhost:5000.

Seed accounts (password `password123` for all): `admin@artbid.com`, `artist1..3@artbid.com`, `buyer1..5@artbid.com`.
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
- **Member 4:** add `GET /api/artworks` in `routes/artworks.ts` (always `.select("-image.data")`). Replace the header in `client/src/App.tsx` with the Navbar (keep `<ConnectionDot />`). Theme tokens are in `client/src/index.css`.
- Client helpers: `imageUrl(id, version)` in `api/client.ts`; `useSocketEvent`, `useArtworkRoom` and `useGalleryRoom` in `hooks/useSocket.ts`.
