import { useSocket } from "../hooks/useSocket";

export function ConnectionDot() {
  const { connected } = useSocket();
  return (
    <span className="flex items-center gap-2 text-xs text-muted" title={connected ? "Live updates on" : "Reconnecting…"}>
      <span className={`h-2 w-2 rounded-full ${connected ? "bg-emerald-400 shadow-[0_0_8px] shadow-emerald-400" : "bg-zinc-500"}`} />
      <span className="sr-only sm:not-sr-only">{connected ? "Live" : "Offline"}</span>
    </span>
  );
}
