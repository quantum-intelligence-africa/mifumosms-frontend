/**
 * Mounts the first-party behaviour tracker once and reports SPA page views on
 * every route change. Mounted inside <AppContent/> so it has router context.
 * All work is delegated to behaviourTracker, which never throws.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";

import { startBehaviourTracker, trackPageView } from "@/lib/behaviourTracker";

export function useBehaviourTracker() {
  const location = useLocation();
  const startedRef = useRef(false);

  useEffect(() => {
    if (!startedRef.current) {
      startedRef.current = true;
      try {
        startBehaviourTracker();
      } catch {
        /* analytics must never break the app */
      }
    }
  }, []);

  useEffect(() => {
    try {
      trackPageView(location.pathname);
    } catch {
      /* ignore */
    }
  }, [location.pathname]);
}
