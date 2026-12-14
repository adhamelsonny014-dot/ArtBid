# Part 3 Demo Script (Live Auctions + Dashboard)

Time needed: about 10 minutes. Have two browser windows side by side: a normal window and a private/incognito window, so you have two separate logins.

## 0. Before the demo
1. `cd artbid && npm install`
2. Pick one way to run it:
   - **Final team build (Member 2 merged):** `npm run seed && npm run dev`. Log in with `buyer1@artbid.com` in window A and `buyer2@artbid.com` in window B (password `password123`).
   - **Part 3 alone (no Member 2 yet):** terminal 1 `npm run e2e -w server`, terminal 2 `npm run dev -w client`. This uses its own throw-away database and adds three short "Demo:" auctions that open or close within about 2 minutes. To log in, paste this in each window's console with a different e-mail:
     `fetch('/api/test/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({email:'buyer1@artbid.com'})}).then(()=>location.reload())`
     Window B needs a different origin to get its own cookies: use `http://127.0.0.1:5173` if it loads, or another browser.
3. Keep the server terminal visible: it prints `[scheduler] opened …, sold …, unsold …`.
4. Optional: open MongoDB Compass on the same database.

## 1. Live bidding between two users (~2 min)
1. In both windows, open the same live artwork, for example "Demo: Closing With A Winner" or any LIVE piece.
2. Point at the **"2 watching now"** counter. Close window B's tab and it drops to 1; reopen it and it goes back to 2.
3. Window B clicks **+100**, then **Place bid**.
   - Window B shows the success toast, "You're the highest bidder", and its name as "You" at the top of the history.
   - Window A, **without refreshing**, shows the price flashing gold, the new row sliding into Bid history, the **"You've been outbid"** toast (private to A), and the red outbid banner.
4. Type a too-low amount in window A and click Place bid: an inline message appears and nothing is sent. Then bid properly. Both windows update again.
5. Explain briefly: the bid runs in Member 2's transaction. Only **after commit** does `emitBidPlaced` send `bid:new` to `artwork:<id>`, `bid:outbid` to the previous bidder's private room `user:<id>`, and `gallery:priceUpdate` to the gallery.

## 2. Anti-sniping countdown (~1 min)
1. On an auction with less than 60 s left, the countdown turns red.
2. Place a bid. The countdown jumps forward and **"Extended +60s"** appears in both windows, because `bid:new` carries the new `auctionEnd` and `useCountdown` restarts.

## 3. Automatic auction lifecycle: the scheduler (~3 min)
1. Open "Demo: Opens Soon" (Upcoming, "Opens in 00:40"). Wait without refreshing: it switches to **LIVE** and the countdown changes to "Ends in".
2. Have the buyer who leads "Demo: Closing With A Winner" go to **/dashboard**. When the auction ends:
   - the **"You won an auction!"** toast appears,
   - the My Bids row changes from *Winning / LIVE* to *Won / SOLD*,
   - the Won tab now contains the artwork.
3. "Demo: Closing Without Bids" becomes **Ended** with "The auction ended without any bids."
4. Show the terminal lines `[scheduler] opened 1 …`, `sold 1`, `unsold 1`.
5. Optional, in Compass: set a live artwork's `auctionEnd` to a past date. Within 30 s it closes (catch-up behaviour). Show `status: "sold"` in Compass.
6. Explain: node-cron runs every 30 s, and every change is a conditional `findOneAndUpdate` (`status: "live", auctionEnd ≤ now`). Only one process can match, so there is exactly one winner notification.

## 4. Watchlist (~1 min)
1. On any artwork, click the **heart**, then refresh the page. It stays filled (saved in `users.watchlist`).
2. **Dashboard → Watchlist:** the card shows the live price and countdown. Bid on it from window B and the price updates here live.
3. Click **×** to remove it. Refresh to show it is gone.

## 5. Dashboard (~2 min)
1. **My Bids:** filter chips (Winning, Outbid, Won, Lost), your bid vs. the highest bid, and "Bid again" for outbid lots. Mention that this is a **`$lookup` aggregation** (bids → artworks → users).
2. **Won:** winning price, artist, and auction close date (populate).
3. Log in as an artist (`artist2@artbid.com`) and open **My Artworks**: revenue, bids received, unique bidders and top bidder per artwork (**`$lookup`** artworks → bids and → users).
4. Open your own artwork as the artist: the bid box says "You can't bid on your own artwork", and Member 1's Owner tools are still there.
5. **Profile:** upload a profile picture. It appears immediately and after a refresh. In Compass, `users.avatar.data` is **Binary**, not a path.

## 6. Security in one sentence each
- Log out and open `/dashboard`: you get a sign-in card. `/api/users/me/watchlist` returns 401.
- The private room comes from the **verified JWT cookie**. A client cannot ask to join someone else's `user:<id>` room.
- List responses never contain image bytes or password hashes.

## 7. Automated proof
`npm test -w server` → 28 passing tests (scheduler races, duplicate prevention, outbid privacy, avatar BinData, `$lookup` results).
