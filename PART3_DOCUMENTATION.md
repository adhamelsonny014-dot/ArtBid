# ArtBid — Part 3 (Member 3): Live Auctions + Dashboard

Branch: `feature/part3-live-auctions` (created from `main` at `4b82a5d`).
Scope from `WORK_SPLIT.md`: real-time auction events, the auction scheduler, the bidding section of the artwork page, global toasts, watchlist / won / avatar endpoints, and `/dashboard`.
DB showcase: **scheduled status updates** and **`$lookup` / populate queries for the dashboard**.

---

## 1. Status at a glance

| Area | Status |
|---|---|
| Socket events `bid:new`, `bid:outbid`, `gallery:priceUpdate`, `viewers:count`, `auction:ended` (+ `auction:started`) | Done, tested |
| Auto-join `user:<id>` from the verified JWT cookie | Done, tested |
| `auctionScheduler.ts` (node-cron every 30 s) | Done, tested |
| Artwork page bidding section + `useCountdown` | Done, browser-tested |
| Global toasts (outbid, won, ended) | Done, browser-tested |
| Watchlist, Won, Avatar endpoints | Done, tested |
| `/dashboard` (My Bids, Watchlist, Won, My Artworks, Profile) | Done, browser-tested |
| Works end-to-end with the **real** Member 2 login and `bidService` | **Blocked**: Member 2's code is not in the repo yet (`origin/member2/lojain` has no extra commits). The integration contract is described in section 8. |

---

## 2. Architecture

```
 Browser (React)                                   Server (Express + Socket.io)                    MongoDB
 ─────────────────                                 ────────────────────────────                    ───────
 ArtworkPage ─ BidPanel ── POST /artworks/:id/bids ─▶ Member 2 bidService (transaction) ─────────▶ artworks, bids
                │                                        │ after COMMIT
                │◀── bid:new / viewers:count ─────────── emitBidPlaced()  (services/auctionEvents.ts)
 NotificationCenter ◀── bid:outbid (user:<id> room) ─────┘
 DashboardPage ◀── gallery:priceUpdate / auction:* ──── auctionScheduler (node-cron, 30 s) ───────▶ artworks (status)
        └─ GET /api/users/me/{bids,watchlist,won,artworks,profile} ── userController ($lookup / populate) ─▶ users, artworks, bids
 ProfileTab ── PUT /api/users/me/avatar (multipart) ── multer memoryStorage ── BinData ──────────▶ users.avatar.data
```

**Backend**

- `sockets/socketAuth.ts` reads the `token` cookie from the Socket.io handshake, verifies the JWT with `JWT_SECRET`, and loads the user from MongoDB. Anonymous visitors still connect, but they get no personal room.
- `sockets/index.ts` contains Member 1's rooms plus Member 3's additions: the `user:<id>` room, viewer counting, and `viewers:get`.
- `services/auctionEvents.ts` is the single place that emits auction events, so payload shapes stay consistent.
- `services/auctionScheduler.ts` runs the lifecycle with conditional updates.
- `controllers/userController.ts` and `routes/users.ts` serve the watchlist, won artworks, my bids, my artworks, profile and avatar.
- `middleware/avatarUpload.ts` uses memory storage only, has a 2 MB limit and checks magic bytes (it reuses Member 1's `detectImageType`).

**Frontend**

- `components/auction/BidPanel.tsx` contains the whole bidding section: price with a gold flash, countdown, watchers, quick bids, custom amount, banners and history.
- `hooks/useCountdown.ts` is a reusable countdown that restarts when the target changes (anti-sniping).
- `components/NotificationCenter.tsx` is mounted once. It shows the toasts and reconnects the socket when the logged-in user changes.
- `pages/DashboardPage.tsx` plus `components/dashboard/*` implement the tabs. The page joins the `gallery` room so every tab stays live.
- `context/AuthContext.tsx` and `hooks/useAuth.ts` are a **read-only shim** for Member 2's contract (see section 8).

---

## 3. Files

### Created
| File | Purpose |
|---|---|
| `server/src/sockets/socketAuth.ts` | JWT cookie → user for Socket.io handshakes |
| `server/src/services/auctionEvents.ts` | `emitBidPlaced`, `emitAuctionStarted`, `emitAuctionEnded` |
| `server/src/services/auctionScheduler.ts` | node-cron lifecycle, `runAuctionTick`, `openAuctions`, `closeAuctions` |
| `server/src/controllers/userController.ts` | watchlist, won, my bids ($lookup), my artworks ($lookup), profile, avatar |
| `server/src/routes/users.ts` | `/api/users` router |
| `server/src/middleware/avatarUpload.ts` | Multer memoryStorage, 2 MB, magic bytes |
| `server/tests/part3.test.ts` | 28 automated tests |
| `server/tests/helpers/testDb.ts` | isolated in-memory replica set (never the team DB) |
| `server/tests/helpers/testServer.ts` | test server + **test-only** Member 2 stand-in (JWT login, transactional bid) |
| `server/tests/e2eServer.ts` | local demo/browser-test server (`npm run e2e -w server`) |
| `server/tsconfig.test.json` | typechecks `tests/` too |
| `client/src/api/auction.ts` | API calls + socket payload types |
| `client/src/hooks/useCountdown.ts` | countdown hook |
| `client/src/context/AuthContext.tsx`, `client/src/hooks/useAuth.ts` | auth shim (Member 2 contract) |
| `client/src/components/NotificationCenter.tsx` | global toasts + socket re-auth |
| `client/src/components/auction/{BidPanel,BidHistory,WatchButton,UserAvatar,AuctionStatusPill}.tsx` | bidding UI |
| `client/src/components/dashboard/{MyBidsTab,WatchlistTab,WonTab,MyArtworksTab,ProfileTab,shared,useTabData}.tsx/ts` | dashboard tabs |
| `client/src/pages/DashboardPage.tsx` | `/dashboard` |

### Modified (small, marked with comments)
| File | Change |
|---|---|
| `server/src/sockets/index.ts` | `io.use` JWT auth, `user:<id>` join, `viewers:count`, `viewers:get`, ObjectId validation on room ids |
| `server/src/app.ts` | mount `/api/users` |
| `server/src/index.ts` | `startAuctionScheduler()` |
| `server/package.json` | `node-cron`, `jsonwebtoken`; dev: `@types/jsonwebtoken`, `socket.io-client`, `mongodb-memory-server`; scripts `test`, `e2e`, typecheck includes tests |
| `client/src/pages/ArtworkPage.tsx` | the Member 3 placeholder block was replaced by `<BidPanel />` (image section, lightbox, owner panel and change-stream listeners untouched) |
| `client/src/App.tsx` | `/dashboard` route, Dashboard link, `<NotificationCenter />` |
| `client/src/main.tsx` | `<AuthProvider>` around the app |

No model files were changed. `.env` was not touched.

---

## 4. API endpoints (Member 3)

All `/me` routes call `requireAuth` and only ever use `req.user.id`. No route accepts a user id for writes.

| Method | Route | Auth | Response |
|---|---|---|---|
| GET | `/api/users/me/profile` | logged in | `{ id, name, email, role, createdAt, hasAvatar, stats: { bidsPlaced, won, watching } }` (no hash, no bytes) |
| GET | `/api/users/me/watchlist` | logged in | artworks, newest saved first, `artist: { _id, name }`, image **metadata only** |
| POST | `/api/users/me/watchlist/:artworkId` | logged in | `201 { artworkId, watching: true }`. 400 bad id, 404 no artwork |
| DELETE | `/api/users/me/watchlist/:artworkId` | logged in | `{ artworkId, watching: false }` |
| GET | `/api/users/me/won` | logged in | sold artworks where `highestBidder = me` + `winningPrice`, `completedAt`, artist name |
| GET | `/api/users/me/bids` | logged in | one row per artwork: `myHighestBid, myBidCount, lastBidAt, bidStatus (winning/outbid/won/lost), artwork{…}` |
| GET | `/api/users/me/artworks` | artist / admin | `{ summary: { total, live, upcoming, sold, unsold, totalBids, revenue }, artworks: [... uniqueBidders, lastBidAt, priceIncrease, highestBidder{name}] }` |
| PUT | `/api/users/me/avatar` | logged in | multipart field `avatar` (JPEG/PNG/WebP, ≤ 2 MB) → `{ hasAvatar, contentType, size, version }` |
| GET | `/api/users/:id/avatar` | public | raw bytes with the correct `Content-Type`, or an SVG initials fallback; 400 bad id, 404 unknown user |

`GET /api/users/me/bids` is listed under Member 2's bid endpoints in spec §6. The dashboard needs it and it was missing, so it was implemented here as a `$lookup` aggregation. If Member 2 also writes one, keep a single route with this response shape.

---

## 5. Socket.io events and rooms

| Event | Direction | Room | Payload |
|---|---|---|---|
| `join:artwork` / `leave:artwork` | C→S | `artwork:<id>` | id (must be a valid ObjectId) |
| `join:gallery` | C→S | `gallery` | – |
| `viewers:get` (ack) | C→S | – | `(id, ack)` → `{ artworkId, count }` |
| (auto on connect) | – | `user:<id>` | id from the **verified JWT**, never from the client |
| `bid:new` | S→C | `artwork:<id>` | `{ artworkId, bidId, amount, bidderId, bidderName, bidCount, currentBid, minIncrement, auctionEnd, createdAt }` |
| `bid:outbid` | S→C | previous bidder's `user:<id>` | `{ artworkId, title, currentBid, bidderName }` |
| `gallery:priceUpdate` | S→C | `gallery` | `{ artworkId, currentBid, bidCount, auctionEnd }` |
| `viewers:count` | S→C | `artwork:<id>` | `{ artworkId, count }` |
| `auction:started` | S→C | `artwork:<id>` + `gallery` | `{ artworkId, title, status: "live", auctionEnd }` |
| `auction:ended` | S→C | `artwork:<id>` + `gallery` + artist's `user:<id>` + winner's `user:<id>` | `{ artworkId, title, status, finalPrice, winnerId, winnerName, artistId, endedAt }` |

How duplicates are avoided:

- `auction:ended` is a **single** `io.to([...rooms]).emit()`. Socket.io delivers it once per socket even when the socket is in several of those rooms.
- `bid:outbid` is skipped when the highest bidder raises their own bid.
- Toasts use stable ids (`outbid-<artworkId>`, `ended-<artworkId>`), so a repeat replaces the toast instead of stacking a second one.
- History entries are de-duplicated by `bidId`.
- `NotificationCenter` is mounted once, and `useSocketEvent` removes its listener on unmount.

Viewer count: the number of distinct logged-in users plus anonymous sockets in `artwork:<id>`. It is recomputed on join, on leave and after a disconnect (rooms are captured on `disconnecting`). Clients re-join on every `connect`, which covers reconnects.

Auth changes: the server reads the cookie only during the handshake, so `NotificationCenter` calls `socket.disconnect(); socket.connect()` whenever `useAuth().user.id` changes.

---

## 6. Auction lifecycle (scheduler)

```
upcoming ──(auctionStart ≤ now)──▶ live ──(auctionEnd ≤ now, highestBidder ≠ null)──▶ sold   → auction:ended (winner + artist + room)
                                        └─(auctionEnd ≤ now, highestBidder = null)──▶ unsold → auction:ended
```

- `startAuctionScheduler()` runs `cron.schedule("*/30 * * * * *", tick, { noOverlap: true })` and also runs one tick immediately at startup. That catch-up tick handles auctions that expired while the server was offline.
- Each tick first opens auctions and then closes them. An auction that both started and ended while the server was down goes upcoming → live → sold/unsold in one tick.
- Every change is a **conditional `findOneAndUpdate`**:

```ts
// open
Artwork.findOneAndUpdate({ _id, status: "upcoming", auctionStart: { $lte: now } }, { $set: { status: "live" } }, …)
// close: two mutually exclusive conditional updates
Artwork.findOneAndUpdate({ _id, status: "live", auctionEnd: { $lte: now }, highestBidder: { $ne: null } }, { $set: { status: "sold" } }, …)
Artwork.findOneAndUpdate({ _id, status: "live", auctionEnd: { $lte: now }, highestBidder: null },          { $set: { status: "unsold" } }, …)
```

- **No double processing:** MongoDB applies a single-document update atomically. If two ticks (or two servers) race, only one update matches and the others get `null`. Notifications are sent only by the caller whose update matched, so there is exactly one winner notification. A `running` flag also skips a tick while the previous one is still running.
- **Bids vs. closing:** a bid requires `auctionEnd > now` and closing requires `auctionEnd ≤ now`, so both can never succeed for the same moment.
- **Anti-sniping:** if a last-minute bid moved `auctionEnd` forward, the closing filter no longer matches and the auction stays live. `bid:new` carries the new `auctionEnd`, and `useCountdown` restarts with it.
- **Errors:** each auction is wrapped in try/catch, and the whole tick is also caught. A failure is logged and retried on the next tick, so the server never crashes.

---

## 7. MongoDB queries used by the dashboard (actual code, `userController.ts`)

### Populate: watchlist
```ts
const user = await User.findById(me(req)).select("watchlist").lean();
const populated = await User.populate(user, {
  path: "watchlist",                          // users.watchlist: [ObjectId] → artwork documents
  select: CARD_FIELDS,                        // image metadata only, never image.data
  populate: { path: "artist", select: "name" }, // nested populate: artwork.artist → { _id, name }
  options: { lean: true },
});
// ids of deleted artworks are cleaned out with $pull
```
Watchlist writes are atomic and cannot create duplicates: `$addToSet: { watchlist: id }` to add and `$pull` to remove.

### Populate: won artworks
```ts
Artwork.find({ status: "sold", highestBidder: me(req) })
  .select(CARD_FIELDS + " description")
  .populate("artist", "name")
  .sort({ auctionEnd: -1 })
```

### `$lookup`: my bids (`bids` → `artworks` → `users`)
```
$match  { bidder: me }                          uses { bidder: 1 } index
$sort   { createdAt: -1 }
$group  _id: "$artwork", myHighestBid: $max, myBidCount: $sum, lastBidAt: $first
$lookup from "artworks" (localField _id → _id) with sub-pipeline $project (no image.data)
$unwind "$artwork"                               drops bids on deleted artworks
$lookup from "users" (artwork.artist → _id), $project { name: 1 }
$addFields isHighest = artwork.highestBidder == me
$addFields bidStatus = $switch: won / lost / winning / outbid
$sort   { lastBidAt: -1 }, $project final shape
```

### `$lookup`: my artworks (`artworks` → `bids`, `artworks` → `users`)
```
$match  { artist: me }                           uses { artist: 1 } index
$project { "image.data": 0, description: 0, tags: 0 }
$lookup from "bids" (_id → artwork) with sub-pipeline
        $group { uniqueBidders: $addToSet bidder, lastBidAt: $max, highestBid: $max }
        $project { uniqueBidders: { $size } }    only a summary comes back
$lookup from "users" (highestBidder → _id), $project { name: 1 }
$addFields uniqueBidders, lastBidAt, priceIncrease = currentBid − startingPrice
$sort { createdAt: -1 }
```

---

## 8. Integration requirements (other members)

**Member 2: auth** (missing on all branches when this was written)
- Set the JWT in an **httpOnly cookie named `token`**, signed with `JWT_SECRET`, with payload `{ id: <userId> }` (`sub`, `_id` and `userId` are also accepted). The socket layer depends on this. If you choose another cookie name, change `AUTH_COOKIE` in `server/src/sockets/socketAuth.ts`.
- Replace the stub `attachUser`. Until then, every HTTP request on the real server acts as the admin, so `/api/users/me/*` returns the admin's data. The socket layer does **not** use the stub: without a real JWT nobody gets a `user:<id>` room.
- `GET /api/auth/me` must return `{ id | _id, name, role }` (optionally wrapped in `{ user }`) or 401. If your `AuthContext` replaces mine, `useAuth()` must still return `{ user: { id, name, role } | null, loading, refresh }`.

**Member 2: `bidService`**
- After `session.withTransaction(...)` **commits**, call:
  ```ts
  emitBidPlaced({ artwork: updated, bid, bidder: { id: req.user.id, name: req.user.name }, previousBidderId });
  ```
  `updated` is the artwork after the atomic update (it needs `_id, title, currentBid, bidCount, minIncrement, auctionEnd, status`). `previousBidderId` is the `highestBidder` **before** the update (`returnDocument: "before"` gives it atomically).
- Endpoints the UI calls:
  - `POST /api/artworks/:id/bids { amount }` returns a 2xx on success, or 4xx with `{ message }` (shown to the user as is).
  - `GET /api/artworks/:id/bids` returns, newest first, either `[{ _id, amount, createdAt, bidder: { _id, name } }]` or `{ bids: [...] }`.
- A reference implementation that follows this contract exists in `server/tests/helpers/testServer.ts` (`placeBid`). It is test-only and never imported by `src/`.

**Member 4**
- Gallery cards: listen to `gallery:priceUpdate`, `auction:started` and `auction:ended` after `useGalleryRoom()`.
- Navbar: keep a link to `/dashboard`. `UserAvatar` (`components/auction/UserAvatar.tsx`) can be reused for the avatar menu.
- `AuctionStatusPill` can be swapped for the shared status badge.

---

## 9. Security and validation
- The private room is joined only from a JWT verified with `JWT_SECRET`, and the user is re-loaded from MongoDB (deleted users are rejected). Forged tokens and tokens signed with another secret are tested.
- Room ids are validated as ObjectIds, so a client cannot join `artwork:user:…` style names.
- `/me` routes require auth. `/me/artworks` additionally requires the `artist` or `admin` role. There is no write route that takes a user id.
- Avatars use memory storage only, have a 2 MB limit and a real-type check by magic bytes. Only `{ data: Buffer, contentType }` is stored, with no path or URL. The response sets `X-Content-Type-Options: nosniff`.
- No response includes `passwordHash`, email (except your own profile) or image/avatar bytes in JSON. All list queries exclude `image.data`.
- On the client, bid amounts must be whole numbers, at least `currentBid + minIncrement`, and at most 100,000,000. The server (Member 2) remains the authority. A rejected bid shows the server's message.

---

## 10. Setup and commands

```
cd artbid
npm install
npm test -w server        # 28 Part 3 tests on an isolated in-memory replica set
npm run typecheck         # server src + tests, client
npm run build -w client   # production build
```

Local demo without touching the team database (two terminals):
```
npm run e2e -w server     # isolated DB, runs Member 1's seed into it, adds 3 short demo auctions, API on :5000
npm run dev -w client     # http://localhost:5173
```
Log in on the demo server from the browser console (test-only route):
`fetch('/api/test/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'buyer1@artbid.com'})}).then(()=>location.reload())`

Normal app (team DB): `npm run dev`. The scheduler starts with the server and **writes status changes** to whatever DB `MONGODB_URI` points at.

The test helpers use a local `mongod` if one is installed (`C:/Program Files/MongoDB/Server/<ver>/bin/mongod.exe`, or set `MONGOMS_SYSTEM_BINARY`). Otherwise `mongodb-memory-server` downloads one the first time.

---

## 11. Actual test results (14 Dec 2026)

**Automated:** `npm test -w server` → **28 passed, 0 failed** (about 8 s).
- Sockets: private room only from a verified JWT; forged token and wrong-secret token get nothing.
- Live bids: `bid:new` reaches all viewers, `bid:outbid` goes only to the previous bidder and exactly once, `gallery:priceUpdate` is sent, there is no outbid when you raise your own bid, rejected bids broadcast nothing, and `bid:new` carries the anti-sniping `auctionEnd`.
- Viewers: join, leave, disconnect and reconnect; two tabs of the same user count once; `viewers:get`; invalid room ids are ignored.
- Scheduler: upcoming→live, live→sold (winner and artist notified, loser not), live→unsold, parallel ticks give a single notification, four racing `closeAuctions` calls give exactly one winner, offline catch-up works, anti-sniping keeps the auction open, and a bid racing the close is consistent.
- Watchlist: 401 without auth, duplicates prevented with 3 parallel adds, persistence, no image bytes, 400/404 handling, stale-id cleanup.
- Dashboard: won accuracy, my-bids `$lookup` statuses (won/lost/winning/outbid), my-artworks stats plus 403 for buyers and 401 when anonymous, profile has no hash and no bytes.
- Avatar: PNG/JPEG/WebP upload and replacement, exact bytes returned, raw driver read confirms `avatar.data instanceof Binary`, fake/GIF/oversized/anonymous uploads rejected, bad ids 400/404, no write route for another user.
- Member 1: the image endpoint still serves BinData, and a raw driver update of `image.data` still emits `artwork:imageUpdated`.
- Mutation check: replacing `$addToSet` with `$push` makes the duplicate test fail as expected (the change was reverted).

**Builds:** `npm run typecheck` (server src + tests + client) passes. `npm run build -w client` passes; the >500 kB chunk warning was already there before Part 3. The server has no emit step (it runs with `tsx`), so typecheck is its build. The real `src/index.ts` was booted against the isolated DB: health OK, scheduler and change stream started, `/api/users/*` answered.

**Browser** (built-in browser against `npm run e2e`; the second user was a Node Socket.io client logged in as another buyer):
- Live bid from user 2: the price updated and flashed in the browser, "Extended +60s" appeared (anti-sniping), the outbid toast and outbid banner showed, and the history updated.
- Bid from the UI (quick +100 → Place bid): success toast, highest-bidder banner, "You" in history.
- The scheduler closed the auction while the browser was on `/dashboard`: "You won an auction!" toast, and the row switched to Won/Sold without a refresh. All three transitions appeared in the server log (opened 1, sold 1, unsold 1). An upcoming auction flipped to Live on screen without a refresh.
- Watchers: 1 → 2 when user 2 joined → 1 when they left.
- Watchlist: heart on, state persisted after reload, Watchlist tab price updated live from another user's bid, removal persisted.
- Won tab, My Artworks (artist, `$lookup` stats), Profile avatar upload (PNG served back from the DB after refresh, `hasAvatar: true`).
- Artist on their own artwork: bidding blocked ("You can't bid on your own artwork"), Owner tools intact.
- Direct DB edit of title/price (the Compass equivalent) appeared live, and the price change triggered the gold flash.
- Logged out: `/dashboard` shows a sign-in card, and all `/api/users/me/*` return 401.
- Mobile 375 px: the artwork page and the dashboard render correctly.
- Console: no JS/React errors. The only network errors were 401s from `/api/auth/me` while logged out (expected), the deliberate 401 checks, and 502s while the API was restarting.
- Bug found and fixed during browser testing: "– watching now" on a fresh page load (a race). Fixed with the `viewers:get` acknowledgement and covered by a test.

**Not tested / limits**
- Real Member 2 login, logout and `bidService` were not tested because they are not in the repo. All bidding was exercised through the test-only stand-in that follows the contract.
- Socket re-authentication after an **in-app** login/logout (without a page reload) was not tested, because there is no login UI yet. The code path is in `NotificationCenter`.
- Two real browser windows were not used side by side. The second session was a Node Socket.io client using the same server events.
- Gallery-card live prices were not tested in the UI because Member 4's gallery page does not exist yet. The `gallery:priceUpdate` event is covered by the automated test and by the dashboard Watchlist tab.
- MongoDB Compass was not used. The equivalent raw driver updates were used instead.
- The team's Atlas database was never used (no reads, writes or seeding).
