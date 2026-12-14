# Part 3 Final Checklist (Member 3)

Legend: ✅ done and verified · 🟡 done, but end-to-end use depends on another member · ⛔ blocked
"Auto" = automated test in `server/tests/part3.test.ts` (28/28 passing). "Browser" = verified in the browser against `npm run e2e` (isolated DB).

## WORK_SPLIT.md: Member 3 items

| # | Requirement (source) | Implementation file | Function / component | Test result | Status | Dependency |
|---|---|---|---|---|---|---|
| 1 | `bid:new` after a bid commits (WS, §5, §7) | `server/src/services/auctionEvents.ts` | `emitBidPlaced` | Auto: broadcast to every viewer; nothing on rejected bids. Browser: live price/history | 🟡 | M2 `bidService` must call `emitBidPlaced` after commit |
| 2 | `bid:outbid` to the previous bidder (WS, §5, §7) | same | `emitBidPlaced` | Auto: only previous bidder, exactly once, not on self-raise. Browser: toast + banner | 🟡 | M2 must pass `previousBidderId` |
| 3 | `gallery:priceUpdate` (WS, §5, §7) | same | `emitBidPlaced` | Auto: gallery socket receives. Browser: dashboard watchlist price live | 🟡 | M4 gallery cards should listen |
| 4 | Auto-join `user:<id>` from JWT cookie (WS, §7) | `server/src/sockets/socketAuth.ts`, `sockets/index.ts` | `userFromCookieHeader`, `io.use` | Auto: valid JWT joins; forged / wrong-secret do not | 🟡 | M2 must set cookie `token` with `{ id }` |
| 5 | `viewers:count` (WS, §7) | `server/src/sockets/index.ts` | `countViewers`, `emitViewerCount`, `viewers:get` | Auto: join/leave/disconnect/reconnect, two tabs count once. Browser: 1→2→1 | ✅ | – |
| 6 | `auctionScheduler` node-cron every 30 s (WS, §5) | `server/src/services/auctionScheduler.ts` | `startAuctionScheduler` (`*/30 * * * * *`) | Server log shows ticks. Real `index.ts` booted with scheduler | ✅ | – |
| 7 | upcoming → live (WS, §5) | same | `openAuctions` / `openOne` | Auto + Browser (Demo: Opens Soon flipped to LIVE live) | ✅ | – |
| 8 | live → sold / unsold (WS, §5) | same | `closeAuctions` / `closeOne` | Auto (sold, unsold) + Browser (both demo auctions closed) | ✅ | – |
| 9 | Emit `auction:ended` to artwork room + winner (WS, §5, §7) | `auctionEvents.ts` | `emitAuctionEnded` | Auto: winner + artist receive, loser does not. Browser: "You won" toast | ✅ | – |
| 10 | Artwork page bidding section replaces placeholder (WS, §8.3) | `client/src/components/auction/BidPanel.tsx`, `pages/ArtworkPage.tsx` | `BidPanel` | Browser | ✅ | – |
| 11 | Current bid with gold flash (§8.3) | `BidPanel.tsx` | `motion.p key={flashKey}` | Browser (on bid and on DB edit) | ✅ | – |
| 12 | `useCountdown` (WS, §2) | `client/src/hooks/useCountdown.ts` | `useCountdown` | Browser: ticks; restarts on "Extended +60s" | ✅ | – |
| 13 | "X watching now" (§8.3) | `BidPanel.tsx` | `viewers:count` + `viewers:get` | Browser | ✅ | – |
| 14 | Quick bids +min increment / +100 / +500 (§8.3) | `BidPanel.tsx` | `quickSteps` | Browser (+100 → placed) | ✅ | – |
| 15 | Custom amount with validation (§8.3) | `BidPanel.tsx` | `validate` | Browser (too-low shown inline; server 409 message shown) | ✅ | – |
| 16 | Live bid history, newest first (§8.3) | `components/auction/BidHistory.tsx` | `BidHistory` | Browser | 🟡 | Initial list from M2 `GET /api/artworks/:id/bids` |
| 17 | Highest bidder / outbid banner (§8.3) | `BidPanel.tsx` | `Banner` | Browser (both, and after refresh) | ✅ | – |
| 18 | Watchlist heart button (§8.3) | `components/auction/WatchButton.tsx` | `WatchButton` | Browser: toggle + persists after reload | ✅ | – |
| 19 | Global toasts: outbid, won, ended (WS, §8 Global) | `client/src/components/NotificationCenter.tsx` | `NotificationCenter` | Browser: outbid + won toasts. Auto: single delivery | ✅ | – |
| 20 | `POST/DELETE /api/users/me/watchlist/:artworkId` (§6) | `server/src/controllers/userController.ts`, `routes/users.ts` | `addToWatchlist`, `removeFromWatchlist` | Auto: auth, duplicates, 400/404 | ✅ | – |
| 21 | `GET /api/users/me/watchlist` (§6) | same | `getWatchlist` (populate) | Auto + Browser | ✅ | – |
| 22 | `GET /api/users/me/won` (§6) | same | `getWonArtworks` (populate) | Auto: only sold & mine. Browser | ✅ | – |
| 23 | Avatar `PUT /api/users/me/avatar` as BinData (§6) | same + `middleware/avatarUpload.ts` | `putMyAvatar`, `uploadAvatar` | Auto: `Binary` in raw doc; png/jpeg/webp; rejects fake/big/anon. Browser | ✅ | – |
| 24 | Avatar `GET /api/users/:id/avatar` (§6) | same | `getAvatar` (+ SVG fallback) | Auto: content types, fallback, 400/404 | ✅ | – |
| 25 | `/dashboard` tabs My Bids, Watchlist, Won, My Artworks (WS, §8.5) | `client/src/pages/DashboardPage.tsx`, `components/dashboard/*` | `DashboardPage`, `*Tab` | Browser (all tabs, desktop + 375 px) | ✅ | – |
| 26 | My Bids winning/outbid (§8.5) | `userController.ts`, `MyBidsTab.tsx` | `getMyBids` ($lookup) | Auto: won/lost/winning/outbid. Browser: live switch to Won | ✅ | Implemented here because M2's `/me/bids` was missing |
| 27 | My Artworks with stats (§8.5) | `userController.ts`, `MyArtworksTab.tsx` | `getMyArtworks` ($lookup) | Auto: stats + 403 buyer. Browser | ✅ | – |
| 28 | DoD: auctions open and close automatically (§14) | scheduler | – | Auto + Browser | ✅ | – |
| 29 | DoD: bids appear live in every open browser (§14) | events + BidPanel | – | Auto + Browser (Node client as 2nd session) | 🟡 | Needs M2 `bidService` in the real app |

## Extra requirements from the task brief

| Requirement | Where | Result | Status |
|---|---|---|---|
| Prevent duplicate events / listeners / notifications | single-emit multi-room, toast ids, `bidId` dedupe, `NotificationCenter` mounted once | Auto (exactly-once tests) | ✅ |
| Preserve artwork change streams | `changeStreams.ts` untouched | Auto + Browser (DB edit shown live) | ✅ |
| Never trust client user id for private rooms | `socketAuth.ts` | Auto | ✅ |
| Safe conditional updates; no duplicate processing | `closeOne` / `openOne` | Auto (4 concurrent closers → 1 winner) | ✅ |
| Concurrent bidding vs. closing | filters `auctionEnd > now` vs `≤ now` | Auto | ✅ |
| Respect anti-sniping | close filter + `bid:new.auctionEnd` + `useCountdown` | Auto + Browser | ✅ |
| Expired while offline | startup tick | Auto | ✅ |
| Errors don't crash the server | try/catch per auction, per tick, in socket auth | Code review | ✅ |
| Respect roles/ownership in UI | `blockedReason` in `BidPanel` | Browser (artist on own work) | ✅ |
| Profile tab (name, role, picture, upload/replace) | `ProfileTab.tsx` | Browser | ✅ |
| List responses exclude image bytes / sensitive fields | `CARD_FIELDS`, `$project` | Auto | ✅ |
| Loading skeletons, empty states, error states | `shared.tsx`, `BidHistory`, `DashboardSkeleton` | Browser (empty watchlist seen) | ✅ |
| Responsive | Tailwind breakpoints | Browser 375 px + desktop | ✅ |
| Isolated test DB; team DB untouched | `tests/helpers/testDb.ts` (refuses non-local URIs) | – | ✅ |
| Docs: documentation, demo script, discussion guide, checklist | repo root `PART3_*.md` | – | ✅ |

## Builds and checks
| Check | Result |
|---|---|
| `npm run typecheck` (server src + tests + client) | ✅ pass |
| `npm run build -w client` | ✅ pass (chunk-size warning existed before Part 3) |
| `npm test -w server` | ✅ 28 / 28 |
| Browser console | ✅ no JS errors (only expected 401/502 network entries) |
| Real `src/index.ts` boot (isolated DB) | ✅ health, scheduler, change stream, `/api/users/*` |

## Open dependencies (to finish after merges)
1. **Member 2:** set cookie `token` (`{ id }`), replace the `attachUser` stub, `GET /api/auth/me`, and call `emitBidPlaced(...)` after the bid transaction commits. Provide `POST`/`GET /api/artworks/:id/bids`. Keep `useAuth()` returning `{ user: { id, name, role }, loading, refresh }`.
2. **Member 4:** Navbar link to `/dashboard` (a temporary link is in `App.tsx`). Gallery cards should listen to `gallery:priceUpdate`, `auction:started` and `auction:ended`.
3. After both merges, re-run the demo script with two real logged-in browsers.
