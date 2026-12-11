# ArtBid — Work Split (4 members)

Split by **feature, end to end**: each member owns the backend *and* the frontend of their area, plus one "Advanced Database" showcase to present. Section numbers refer to `ARTBID_SPEC.md`.

| | Member 1 | Member 2 | Member 3 | Member 4 |
|---|---|---|---|---|
| **Area** | Foundation + Images + Change Streams | Auth + Transactional Bidding | Live Auctions + Dashboard | Discovery + Aggregation Stats |
| **DB showcase** | BinData images, change streams (live Compass edits) | Transactions + atomic conditional update, concurrent bids | Scheduled status updates, `$lookup`/populate queries for dashboard | Aggregation pipelines, indexes / text search |

---

## Member 1: Foundation, Images, Change Streams

**Phase 0 (do first, others are blocked on this, aim for day 1–2)**
- Scaffold monorepo: `client/` (Vite + React + TS + Tailwind + Router), `server/` (Express + TS), root `package.json` with `concurrently`, `.env.example`, Vite proxy for `/api` and `/socket.io` (§2, §10)
- `config/db.ts` (Atlas connection), `config/env.ts`
- Socket.io server skeleton: `join:artwork` / `leave:artwork` / `join:gallery` rooms, client `SocketContext` + `useSocket`, connection indicator dot (§7, §8 Global)
- All 3 Mongoose models + every index from §3 (`User`, `Artwork`, `Bid`)

**Then**
- Seed script: 1 admin, 3 artists, 5 buyers, ~15 artworks with images as BinData (generate with `sharp` if no images), bid histories over the last 14 days (§9)
- Multer `memoryStorage()` upload middleware, 5 MB limit, magic-byte type check (§4, §11)
- Artwork CRUD: `GET /api/artworks/:id`, `POST`, `PATCH`, `DELETE` (§6)
- Image endpoints: `GET /api/artworks/:id/image`, `PUT /api/artworks/:id/image`, download original (§4)
- **Change stream service**: watch `artworks`, emit `artwork:imageUpdated` / `artwork:updated`, reconnect on error (§4)
- Frontend: Upload page `/upload` (drag-and-drop, preview, date pickers) (§8.4)
- Frontend: artwork page **image section**: large image + lightbox, crossfade on live image update, owner/admin panel (edit, replace image, download, image info) (§8.3)

**Definition of Done items you own:** all images are BinData / no `uploads/` folder; Compass edit shows in browsers within ~1 s.

---

## Member 2: Auth + Transactional Bidding

**Phase 0 (others need the middleware early)**
- Auth: `register`, `login`, `logout`, `me` with bcrypt + JWT httpOnly cookie (§6 Auth)
- Replace the dev stub in `server/src/middleware/auth.ts` (`attachUser`) with JWT verification, keep the `req.user` shape `{ id, role, name }`
- Extend the central `errorHandler`, zod validation, CORS (§11)
- Frontend: `AuthContext`, `useAuth`, Login / Register pages with role selector (§8.7), route guards for Upload/Dashboard/Admin

**Then**
- **`bidService`**: `session.withTransaction` + atomic `findOneAndUpdate` with `$expr`, 409 with clear reason, insert bid in same session (§5)
- Anti-sniping: extend `auctionEnd` by 60 s if a bid lands in the last 60 s (§5 bonus)
- Rate limit on bid endpoint (10 bids / 10 s / user) (§11)
- `POST /api/artworks/:id/bids`, `GET /api/artworks/:id/bids`, `GET /api/users/me/bids` (§6 Bids)
- A concurrency test script: fire many bids at once and prove only one wins (for the §13 demo)

**Definition of Done items you own:** concurrent bids never give two winners or a `currentBid` / `bids` mismatch.

---

## Member 3: Live Auctions + Dashboard

**Then (starts once M1's socket skeleton and M2's auth exist)**
- Socket events after a bid commits: `bid:new`, `bid:outbid`, `gallery:priceUpdate`; auto-join `user:<id>` on connect (read JWT cookie); `viewers:count` (§7)
- `auctionScheduler` (node-cron every 30 s): upcoming→live, live→sold/unsold, emit `auction:ended` (§5)
- Frontend: artwork page **bidding section** (replace the placeholder block in `ArtworkPage.tsx`): current bid with gold flash, `useCountdown`, "X watching now", bid box (quick-bid buttons + custom amount), live bid history, highest-bidder / outbid banner (§8.3)
- Global toasts for outbid, auction won, auction ended (§8 Global)
- Watchlist toggle + `GET /api/users/me/watchlist`, `GET /api/users/me/won`, avatar `PUT`/`GET` as BinData (§6 Users)
- Dashboard `/dashboard`: tabs My Bids, Watchlist, Won, My Artworks (artists) (§8.5)

**Definition of Done items you own:** auctions open and close automatically; bids appear live in every open browser.

---

## Member 4: Discovery + Aggregation Stats

**Phase 0 (no backend needed yet)**
- Design system: Tailwind theme (`#0e0e10`, gold `#d4a64a`, Playfair Display + Inter), shared components: `ArtworkCard`, status badge (pulsing LIVE dot), skeletons, empty states (§8 Design)
- Layout: Navbar (role-aware links, avatar menu, keep `<ConnectionDot />`), footer, 404 page (§8.8)

**Then**
- `GET /api/artworks` list: filters (status, category, price), text search, sort (endingSoon, priceAsc, priceDesc, newest, mostBids), pagination, **always `.select("-image.data")`** (§6, §3)
- Home page `/`: hero with featured live auction, Ending Soon carousel, category chips, How it works (§8.1)
- Gallery page `/gallery`: grid, filters, search, sort, pagination, live prices via `gallery:priceUpdate` and live images via `artwork:imageUpdated` (§8.2)
- **All 6 aggregation pipelines** in `/api/stats/*`, each in its own named function with a comment per stage (§6 Admin stats)
- Admin page `/admin`: KPI cards + Recharts charts (§8.6)
- README: setup, seed accounts, T.A. demo script (§12.10, §13)

**Definition of Done items you own:** gallery JSON never contains image binaries; UI is responsive and animated with no console errors.

---

## Shared contracts (agree on day 1 so nobody waits)

| Thing | Owner | Used by |
|---|---|---|
| Mongoose models + field names (§3) | M1 | everyone |
| `auth` / `roles` middleware, `req.user` = `{ id, role, name }` | M2 | everyone |
| `useAuth()` hook + `AuthContext` | M2 | M1, M3, M4 |
| `bidService` result (new artwork + previous highest bidder) | M2 | M3 (emits the socket events) |
| `useSocket()`, `useSocketEvent()`, room hooks | M1 | M3, M4 |
| `ArtworkCard`, theme tokens, skeleton/empty components | M4 | everyone |
| Artwork page `/artworks/:id` | M1 (image half) + M3 (bid half) | — |

## Rough timeline

1. **Week 1:** Phase 0 for everyone; seed works; login works.
2. **Week 2:** CRUD + images (M1), transactional bids (M2), watchlist endpoints (M3), gallery/home (M4).
3. **Week 3:** change streams (M1), concurrency test (M2), live bid UI + scheduler + dashboard (M3), stats (M4).
4. **Week 4:** polish, run the §14 checklist together, rehearse the §13 demo (each person presents their DB showcase).
