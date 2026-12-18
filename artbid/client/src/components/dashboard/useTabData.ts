import { useCallback, useEffect, useState } from "react";
import { errorMessage } from "../../api/client";
import type { Load } from "./shared";

/**
 * Loads a dashboard tab's data. `reload(true)` refreshes silently (no skeleton) and is what the
 * real-time listeners call, so the list stays accurate without flickering.
 * `fetcher` must be stable (a module-level API function).
 */
export function useTabData<T>(fetcher: () => Promise<T>) {
  const [load, setLoad] = useState<Load<T>>({ state: "loading" });

  const reload = useCallback(
    async (silent = false) => {
      if (!silent) setLoad({ state: "loading" });
      try {
        const data = await fetcher();
        setLoad({ state: "ready", data });
      } catch (err) {
        if (!silent) setLoad({ state: "error", message: errorMessage(err) });
      }
    },
    [fetcher],
  );

  useEffect(() => void reload(), [reload]);

  const update = useCallback((fn: (data: T) => T) => setLoad((l) => (l.state === "ready" ? { state: "ready", data: fn(l.data) } : l)), []);

  return { load, reload, update };
}
