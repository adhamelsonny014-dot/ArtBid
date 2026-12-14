import { useEffect, useState } from "react";

export interface Countdown {
  /** Milliseconds left (0 once the target has passed). */
  remainingMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  expired: boolean;
  /** Less than a minute left: the UI turns red (anti-sniping window). */
  urgent: boolean;
  /** Short text such as "2d 04h", "03:12:09" or "00:42". */
  label: string;
}

const pad = (n: number) => String(n).padStart(2, "0");

/**
 * Live countdown to `target`. Ticks every second and restarts automatically whenever `target` changes,
 * e.g. when anti-sniping pushes auctionEnd 60 s later through a bid:new event.
 */
export function useCountdown(target: string | number | Date | null | undefined): Countdown {
  const targetMs = target == null ? Number.NaN : new Date(target).getTime();
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setNow(Date.now());
    if (!Number.isFinite(targetMs)) return;
    const timer = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= targetMs) clearInterval(timer); // nothing left to count
    }, 1000);
    return () => clearInterval(timer);
  }, [targetMs]);

  const remainingMs = Number.isFinite(targetMs) ? Math.max(0, targetMs - now) : 0;
  const total = Math.floor(remainingMs / 1000);
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const seconds = total % 60;
  const label =
    days > 0 ? `${days}d ${pad(hours)}h` : hours > 0 ? `${pad(hours)}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`;

  return { remainingMs, days, hours, minutes, seconds, expired: remainingMs === 0, urgent: remainingMs > 0 && remainingMs < 60_000, label };
}
