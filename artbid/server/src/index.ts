import { createServer } from "node:http";
import { app } from "./app.js";
import { connectDB } from "./config/db.js";
import { env } from "./config/env.js";
import { startAuctionScheduler } from "./services/auctionScheduler.js";
import { startArtworkChangeStream } from "./services/changeStreams.js";
import { initSocket } from "./sockets/index.js";

await connectDB();
const httpServer = createServer(app);
initSocket(httpServer);
startArtworkChangeStream();
startAuctionScheduler(); // Member 3: opens/closes auctions every 30 s (and catches up right away)
httpServer.listen(env.PORT, () => console.log(`API listening on http://localhost:${env.PORT}`));
