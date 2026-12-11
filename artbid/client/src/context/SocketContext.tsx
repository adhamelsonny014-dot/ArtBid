import { createContext, useEffect, useState, type ReactNode } from "react";
import { io, type Socket } from "socket.io-client";

// One socket for the whole app; Vite proxies /socket.io to the API.
export const socket: Socket = io({ withCredentials: true });

export const SocketContext = createContext({ socket, connected: false });

export function SocketProvider({ children }: { children: ReactNode }) {
  const [connected, setConnected] = useState(socket.connected);
  useEffect(() => {
    const on = () => setConnected(true);
    const off = () => setConnected(false);
    socket.on("connect", on);
    socket.on("disconnect", off);
    setConnected(socket.connected); // it may have connected before this effect subscribed
    return () => {
      socket.off("connect", on);
      socket.off("disconnect", off);
    };
  }, []);
  return <SocketContext.Provider value={{ socket, connected }}>{children}</SocketContext.Provider>;
}
