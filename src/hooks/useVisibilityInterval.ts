// Runs a periodic callback only while the browser tab is visible, and fires one catch-up tick when the user returns.
// Use this for list/status refreshes (NOT for live call timers, ringing, or payment confirmations the user is waiting on).
// A tick is skipped while the previous one is still waiting for its answer (when the callback returns its promise), and while the server asks
// for a pause, so a slow or busy server is never asked more because it is slow. Going back and forth between tabs does not ask each time.
import { useEffect, useRef } from "react";
import { pollsPaused } from "@/lib/pollPause";

const STUCK_MS = 60_000; // an answer that never came does not stop the refreshing for good

/** For code inside a `useEffect`: starts the interval and returns its cleanup. */
export function visibleInterval(callback: () => unknown, intervalMs: number): () => void {
  let busySince = 0;
  let last = Date.now();
  let missed = false;
  const run = () => {
    const now = Date.now();
    if (document.hidden) { missed = true; return; }
    if (pollsPaused() || (busySince && now - busySince < STUCK_MS)) return;
    missed = false;
    last = now;
    const result = callback();
    if (result && typeof (result as Promise<unknown>).then === "function") {
      busySince = now;
      const settle = () => { if (busySince === now) busySince = 0; };
      (result as Promise<unknown>).then(settle, settle);
    }
  };
  const id = window.setInterval(run, intervalMs);
  const onVisibility = () => { if (!document.hidden && (missed || Date.now() - last >= Math.min(intervalMs, 10_000))) run(); };
  document.addEventListener("visibilitychange", onVisibility);
  return () => {
    window.clearInterval(id);
    document.removeEventListener("visibilitychange", onVisibility);
  };
}

/** The same as a hook; `null` stops it. */
export function useVisibilityInterval(callback: () => unknown, intervalMs: number | null): void {
  const cbRef = useRef(callback);
  cbRef.current = callback;
  useEffect(() => (intervalMs && intervalMs > 0 ? visibleInterval(() => cbRef.current(), intervalMs) : undefined), [intervalMs]);
}
