# Part 3 Discussion Guide (Member 3: Live Auctions + Dashboard)

## 1. My part in simple words
- When someone bids, everyone looking at that artwork sees the new price **instantly** (Socket.io). The person who was winning gets a **private** "you've been outbid" message.
- A timer job (**node-cron**, every 30 s) opens auctions when they start and closes them when they end. It marks each one **sold** (there is a highest bidder) or **unsold**, and notifies the winner.
- The **dashboard** shows my bids, my watchlist, what I won, my profile picture, and, for artists, statistics about their artworks. Its data comes from **`$lookup` aggregations** and **Mongoose populate**.
- Profile pictures are stored **inside MongoDB as BinData**, like the artwork images.

## 2. Important code, step by step

### 2.1 Who is this socket? (`server/src/sockets/socketAuth.ts`, `sockets/index.ts`)
1. The browser sends its cookies when the Socket.io connection opens (the handshake).
2. `io.use(...)` reads the `token` cookie and runs `jwt.verify(token, JWT_SECRET)`. A fake or expired token throws, and we treat the visitor as anonymous.
3. We load the user from MongoDB by the id inside the token (a deleted user means no room).
4. `socket.join("user:<id>")`. **The id never comes from the client**, so nobody can listen to another user's notifications.
5. If the user logs in or out, the client reconnects so the new cookie is read (`NotificationCenter`).

### 2.2 Broadcasting a bid (`server/src/services/auctionEvents.ts`)
```ts
io.to(`artwork:${id}`).emit("bid:new", {...});                 // everyone on the page
io.to(`user:${previousBidderId}`).emit("bid:outbid", {...});   // only the previous leader
io.to("gallery").emit("gallery:priceUpdate", {...});           // gallery cards
```
This is called **after** Member 2's transaction commits. If we emitted before the commit and the transaction aborted, browsers would show a bid that does not exist.

### 2.3 Watching-now counter (`sockets/index.ts`)
- `io.sockets.adapter.rooms.get("artwork:<id>")` gives the socket ids in the room. Logged-in users are counted once (a `Set` of user ids), and each anonymous socket counts as one.
- The count is re-emitted on join, on leave and after a disconnect. On `disconnecting` the socket still knows its rooms, so we remember them and recount once it is gone.
- `viewers:get` with an acknowledgement lets the bid panel ask for the number when it mounts (this fixed a race found in browser testing).

### 2.4 Countdown (`client/src/hooks/useCountdown.ts`)
- It stores `now`, and a `setInterval` updates it every second. It computes days, hours, minutes and seconds from `target − now`.
- The effect depends on `targetMs`, so when anti-sniping moves `auctionEnd` forward the timer restarts automatically.

### 2.5 The bid panel (`client/src/components/auction/BidPanel.tsx`)
- `bid:new` adds a history row (de-duplicated by `bidId`) and updates the price, bid count, end time and highest bidder.
- The **gold flash** is a Framer Motion element keyed on a counter that increases whenever `currentBid` changes, whether from a bid or from a Compass edit through Member 1's change stream.
- Banners: "highest bidder" when `highestBidder._id === me`. "Outbid" when I have a bid in the history (or got `bid:outbid`) and I'm not the highest. This survives a refresh.
- Bidding is disabled when the auction isn't live or the timer reached 0, when you're not logged in, not a buyer, or the artist. The reason is shown under the input.

## 3. Scheduled auction updates (the DB showcase)
```ts
cron.schedule("*/30 * * * * *", tick, { noOverlap: true });   // every 30 seconds
tick();                                                        // once at startup → catch-up
```
Each tick:
1. **Open:** find `upcoming` with `auctionStart ≤ now`. For each one:
   `findOneAndUpdate({ _id, status: "upcoming", auctionStart: { $lte: now } }, { $set: { status: "live" } })`
2. **Close:** find `live` with `auctionEnd ≤ now` (index `{ status: 1, auctionEnd: 1 }`). For each one:
   - `findOneAndUpdate({ _id, status: "live", auctionEnd: { $lte: now }, highestBidder: { $ne: null } }, { status: "sold" })`
   - otherwise the same filter with `highestBidder: null` → `unsold`
   - if one of them matched: emit `auction:ended` to the artwork room, the gallery, the artist and the winner.

**Why the filter repeats the condition:** MongoDB updates one document atomically. If two ticks or two servers try to close the same auction, the first changes `status` to `sold`. The second's filter (`status: "live"`) then no longer matches, so it gets `null` and sends nothing. That is how we avoid **double processing and duplicate winner notifications**. No locks are needed.

**Bid vs. close at the same moment:** a bid needs `auctionEnd > now`, closing needs `auctionEnd ≤ now`. They can't both be true, so either the bid lands first (and is included in the result) or the auction closes first (and the bid gets 409).

**Anti-sniping:** a late bid moves `auctionEnd` 60 s later. The close filter `auctionEnd ≤ now` no longer matches, so the auction stays open.

## 4. `$lookup` and populate, with my real code

### Populate (Mongoose): a second query that replaces ids with documents
```ts
User.populate(user, {
  path: "watchlist",                            // [ObjectId] → artworks
  select: CARD_FIELDS,                          // no image.data
  populate: { path: "artist", select: "name" }, // nested: artwork.artist → { name }
});
Artwork.find({ status: "sold", highestBidder: me }).populate("artist", "name");   // Won tab
```
Populate is done by **Mongoose**, which sends an extra `find({ _id: { $in: ids } })`. It's simple and readable for "give me these referenced documents".

### `$lookup` (MongoDB): a join inside the aggregation pipeline, done by the server
My Bids (`bids` → `artworks` → `users`):
1. `$match { bidder: me }`: only my bids (index `{ bidder: 1 }`).
2. `$sort` + `$group` by artwork: my highest bid, how many bids, the last time I bid.
3. `$lookup from: "artworks"`: join the artwork. The sub-pipeline `$project` keeps out the image bytes.
4. `$unwind`: turn the array into an object (bids on deleted artworks disappear).
5. `$lookup from: "users"`: the artist's name only.
6. `$addFields` with `$switch`: `won` / `lost` / `winning` / `outbid`.

My Artworks (`artworks` → `bids`, `artworks` → `users`):
1. `$match { artist: me }`, then `$project` away `image.data`.
2. `$lookup from: "bids"` with a sub-pipeline `$group` → unique bidders (`$addToSet` + `$size`), last bid time, highest bid. Only the summary comes back, not every bid.
3. `$lookup from: "users"` → the highest bidder's name.
4. `$addFields priceIncrease = currentBid − startingPrice`.

**When to use which:** populate is good for simple "replace id by document" (watchlist, won). `$lookup` is good when you also need to **group or compute** across collections in one database round trip (statuses, statistics).

## 5. Expected questions, with short answers

| Question | Answer |
|---|---|
| Why Socket.io rooms? | To send an event only to the people who need it: `artwork:<id>` for viewers, `user:<id>` for private messages, `gallery` for the grid. |
| How do you know which socket belongs to which user? | From the JWT in the httpOnly cookie, verified on the handshake. Never from data the client sends. |
| Why emit after the commit? | A transaction can abort. Emitting first could show a bid that was never saved. |
| What if two scheduler runs close the same auction? | Both run a conditional `findOneAndUpdate` with `status: "live"`. Only the first matches, the second gets `null` and does nothing, so there is one notification. |
| What if the server was off when an auction ended? | A tick runs immediately on startup. Anything with `auctionEnd ≤ now` is closed, and upcoming ones that already ended go live → closed in the same tick. |
| How does anti-sniping work with your countdown? | The bid moves `auctionEnd`, `bid:new` carries the new time, and `useCountdown` restarts because its target changed. |
| Why does the viewer count not double for two tabs? | Logged-in users are counted by user id in a `Set`. |
| How do you prevent duplicate watchlist entries? | `$addToSet`, which is atomic. Three parallel adds still store one id (tested). |
| Why store the avatar as BinData? | It's a course requirement: the image lives in the document, with no path or URL. Multer `memoryStorage` keeps the file in RAM, and we save `req.file.buffer`. |
| How do you validate the uploaded file? | By its magic bytes (`FF D8 FF` JPEG, `89 50 4E 47` PNG, `RIFF….WEBP`), not the file name. Limit is 2 MB. |
| How do you keep lists fast? | Every list excludes `image.data` (`select` / `$project`). Images are loaded only through the image/avatar endpoints. |
| `$lookup` vs populate? | `$lookup` joins on the database server inside an aggregation (good with `$group`). Populate is a Mongoose feature that runs a second query (simple references). |
| Which indexes do your queries use? | `{ status: 1, auctionEnd: 1 }` (scheduler), `{ bidder: 1 }` (my bids), `{ artist: 1 }` (my artworks), `{ artwork: 1, createdAt: -1 }` (bids lookup). |
| How did you test without breaking the team DB? | An in-memory MongoDB replica set started by the tests (`mongodb-memory-server` with the local `mongod`). 28 automated tests, plus browser tests on an isolated demo server. |
| What's still missing? | Member 2's real login and `bidService`. My code calls `emitBidPlaced` per the agreed contract, and a test-only stand-in proves the flow. |
