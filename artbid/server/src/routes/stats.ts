import { Router } from "express";
import { requireRole } from "../middleware/auth.js";
import { artistLeaderboard, bidsPerDay, categoryRevenue, overview, topArtworks, topBidders } from "../services/stats.js";

export const statsRouter = Router();
statsRouter.use(requireRole("admin"));
statsRouter.get("/overview", async (_req, res) => { res.json(await overview()); });
statsRouter.get("/top-artworks", async (_req, res) => { res.json(await topArtworks()); });
statsRouter.get("/top-bidders", async (_req, res) => { res.json(await topBidders()); });
statsRouter.get("/bids-per-day", async (_req, res) => { res.json(await bidsPerDay()); });
statsRouter.get("/category-revenue", async (_req, res) => { res.json(await categoryRevenue()); });
statsRouter.get("/artist-leaderboard", async (_req, res) => { res.json(await artistLeaderboard()); });
