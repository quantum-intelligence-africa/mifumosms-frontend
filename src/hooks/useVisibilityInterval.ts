// Runs a periodic callback only while the browser tab is visible, and fires one catch-up tick when the user returns.
// Use this for list/status refreshes (NOT for live call timers, ringing, or payment confirmations the user is waiting on).
import { useEffect, useRef } from "react";

export function useVisibilityInterval(callback: () => void, intervalMs: number | null): void {
  const cbRef = useRef(callback);
  cbRef.current = callback;

  useEffect(() => {
    if (!intervalMs || intervalMs <= 0) return;

    const tick = () => {
      if (typeof document === "undefined" || !document.hidden) {
        cbRef.current();
      }
    };

    const id = window.setInterval(tick, intervalMs);
    const onVisibility = () => {
      if (!document.hidden) {
        cbRef.current();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [intervalMs]);
}

/** The same behaviour for code that already lives inside a `useEffect`: starts the interval and returns its cleanup.
 *  Ticks are skipped while the tab is hidden, and one catch-up tick fires when the user comes back. */
export function visibleInterval(callback: () => void, intervalMs: number): () => void {
  const id = window.setInterval(() => { if (!document.hidden) callback(); }, intervalMs);
  const onVisibility = () => { if (!document.hidden) callback(); };
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}
