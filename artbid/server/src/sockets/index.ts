import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import { env } from "../config/env.js";

let io: Server | undefined;

export const rooms = {
  artwork: (id: string) => `artwork:${id}`,
  user: (id: string) => `user:${id}`,
  gallery: "gallery",
};

export function initSocket(httpServer: HttpServer) {
  io = new Server(httpServer, { cors: { origin: env.CLIENT_URL, credentials: true } });

  io.on("connection", (socket) => {
    // Member 3: read the JWT cookie here and socket.join(rooms.user(userId)); also emit viewers:count.
    socket.on("join:artwork", (id: unknown) => {
      if (typeof id === "string") socket.join(rooms.artwork(id));
    });
    socket.on("leave:artwork", (id: unknown) => {
      if (typeof id === "string") socket.leave(rooms.artwork(id));
    });
    socket.on("join:gallery", () => socket.join(rooms.gallery));
  });

  return io;
}

export function getIO(): Server {
  if (!io) throw new Error("Socket.io not initialised");
  return io;
}
