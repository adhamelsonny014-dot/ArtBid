import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { attachUser } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { artworkRouter } from "./routes/artworks.js";
import { authRouter } from "./routes/auth.js";
import { bidRouter } from "./routes/bids.js";
import { statsRouter } from "./routes/stats.js";
import { userRouter } from "./routes/users.js";

export const app = express();

app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(attachUser);

app.get("/api/health", (_req, res) => void res.json({ ok: true }));
app.use("/api/auth", authRouter); // Member 2: register, login, logout, me
app.use("/api/artworks", artworkRouter);
app.use("/api/artworks", bidRouter); // Member 2: /:id/bids (transactional bidding)
app.use("/api/users", userRouter); // Member 3: watchlist, won, avatar, dashboard
app.use("/api/stats", statsRouter); // Member 4: aggregation pipelines (admin only)

app.use("/api", (_req, res) => void res.status(404).json({ message: "Not found" }));
app.use(errorHandler);
