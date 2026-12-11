import { useContext, useEffect, useRef } from "react";
import { SocketContext } from "../context/SocketContext";

export const useSocket = () => useContext(SocketContext);

/** Subscribe to a server event for the lifetime of the component. */
export function useSocketEvent<T>(event: string, handler: (payload: T) => void) {
  const { socket } = useSocket();
  const ref = useRef(handler);
  ref.current = handler;
  useEffect(() => {
    const listener = (payload: T) => ref.current(payload);
    socket.on(event, listener);
    return () => void socket.off(event, listener);
  }, [socket, event]);
}

/** Join a room and re-join after every reconnect (the server forgets rooms when a socket drops). */
export function useRoom(joinEvent: string, leaveEvent: string | null, arg?: string) {
  const { socket } = useSocket();
  useEffect(() => {
    const join = () => socket.emit(joinEvent, arg);
    if (socket.connected) join();
    socket.on("connect", join);
    return () => {
      socket.off("connect", join);
      if (leaveEvent) socket.emit(leaveEvent, arg);
    };
  }, [socket, joinEvent, leaveEvent, arg]);
}

export const useArtworkRoom = (id: string) => useRoom("join:artwork", "leave:artwork", id);
export const useGalleryRoom = () => useRoom("join:gallery", null);
