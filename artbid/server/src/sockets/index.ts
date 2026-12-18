import type { Server as HttpServer } from "node:http";
import mongoose from "mongoose";
import { Server } from "socket.io";
import { env } from "../config/env.js";
import { userFromCookieHeader } from "./socketAuth.js";

let io: Server | undefined;

export const rooms = {
  artwork: (id: string) => `artwork:${id}`,
  user: (id: string) => `user:${id}`,
  gallery: "gallery",
};

const ARTWORK_ROOM_PREFIX = "artwork:";

export function initSocket(httpServer: HttpServer) {
  io = new Server(httpServer, { cors: { origin: env.CLIENT_URL, credentials: true } });

  // Member 3: authenticate every connection from the httpOnly JWT cookie sent with the handshake.
  // Anonymous visitors are still allowed (they can watch auctions), they just don't get a personal room.
  // When the user logs in or out, the client reconnects so this runs again with the new cookie.
  io.use(async (socket, next) => {
    try {
      const user = await userFromCookieHeader(socket.handshake.headers.cookie);
      if (user) socket.data.userId = user.id;
    } catch (err) {
      // e.g. database briefly unreachable: connect as anonymous rather than hanging the handshake
      console.error("Socket auth failed, connecting as anonymous:", (err as Error).message);
    }
    next();
  });

  io.on("connection", (socket) => {
    // Private room for outbid / won notifications. The id comes from the verified JWT, never from client input.
    const userId = socket.data.userId as string | undefined;
    if (userId) socket.join(rooms.user(userId));

    socket.on("join:artwork", (id: unknown) => {
      if (typeof id !== "string" || !mongoose.isValidObjectId(id)) return;
      socket.join(rooms.artwork(id));
      emitViewerCount(id);
    });
    socket.on("leave:artwork", (id: unknown) => {
      if (typeof id !== "string" || !mongoose.isValidObjectId(id)) return;
      socket.leave(rooms.artwork(id));
      emitViewerCount(id);
    });
    socket.on("join:gallery", () => socket.join(rooms.gallery));
    // Lets a component that mounts after the join ask for the current number (Socket.io acknowledgement).
    socket.on("viewers:get", (id: unknown, ack: unknown) => {
      if (typeof ack !== "function" || typeof id !== "string" || !mongoose.isValidObjectId(id)) return;
      ack({ artworkId: id, count: countViewers(id) });
    });

    // "disconnecting" still knows the rooms; once the socket is really gone, recount those artwork rooms.
    socket.on("disconnecting", () => {
      const artworkIds = [...socket.rooms]
        .filter((r) => r.startsWith(ARTWORK_ROOM_PREFIX))
        .map((r) => r.slice(ARTWORK_ROOM_PREFIX.length));
      socket.once("disconnect", () => artworkIds.forEach(emitViewerCount));
    });
  });

  return io;
}

/**
 * How many people are watching an artwork right now.
 * A logged-in user with several tabs open counts once; each anonymous tab counts once.
 */
export function countViewers(artworkId: string): number {
  if (!io) return 0;
  const socketIds = io.sockets.adapter.rooms.get(rooms.artwork(artworkId));
  if (!socketIds) return 0;
  const users = new Set<string>();
  let anonymous = 0;
  for (const sid of socketIds) {
    const userId = io.sockets.sockets.get(sid)?.data.userId as string | undefined;
    if (userId) users.add(userId);
    else anonymous++;
  }
  return users.size + anonymous;
}

/** viewers:count → everyone in artwork:<id>. */
export function emitViewerCount(artworkId: string) {
  if (!io) return;
  io.to(rooms.artwork(artworkId)).emit("viewers:count", { artworkId, count: countViewers(artworkId) });
}

export function getIO(): Server {
  if (!io) throw new Error("Socket.io not initialised");
  return io;
}
