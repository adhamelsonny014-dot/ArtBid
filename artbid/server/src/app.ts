import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { attachUser } from "./middleware/auth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { artworkRouter } from "./routes/artworks.js";

export const app = express();

app.use(cors({ origin: env.CLIENT_URL, credentials: true }));
app.use(express.json());
app.use(cookieParser());
app.use(attachUser);

app.get("/api/health", (_req, res) => void res.json({ ok: true }));
app.use("/api/artworks", artworkRouter);
// Member 2: app.use("/api/auth", authRouter) and the bid routes; Member 3: users router; Member 4: stats router.

app.use("/api", (_req, res) => void res.status(404).json({ message: "Not found" }));
app.use(errorHandler);
