import { useEffect, useRef, useState } from "react";
import { useCallCenter } from "@/contexts/CallCenterContext";
import { ActiveCallPanel } from "./ActiveCallPanel";
import { IncomingCallModal } from "./IncomingCallModal";
import { TalkingCallScreen } from "./talking/TalkingCallScreen";
import { WrapUpDialog } from "./WrapUpDialog";

/** Everything that must appear over any page: ringing, active call, wrap-up.
 *  Renders nothing for people who can't take calls, so it is safe to mount for everyone. */
export function CallCenterOverlay() {
  const { enabled, isAgent, active, workspace } = useCallCenter();
  // A call answered in the browser opens the immersive talking screen; minimizing swaps to the
  // compact floating panel so the agent can navigate while the SAME call session continues.
  // Handset agents talk on their physical phone, so for them the compact panel is the whole UI.
  const browserAudio = workspace?.agent.audio_mode !== "handset";
  const [minimized, setMinimized] = useState(false);
  const callKey = useRef<number | null>(null);
  useEffect(() => {
    if (active && active.startedAt !== callKey.current) {
      callKey.current = active.startedAt;
      setMinimized(false); // every new call opens full-screen
    }
    if (!active) callKey.current = null;
  }, [active]);

  if (!enabled || !isAgent) return null;
  // The mobile app's /m/phone WebView renders its own full-screen incoming / in-call UI (MobilePhone.tsx); the desktop
  // panels here would float on top of it and look cramped, so stay out of the way on that route.
  if (typeof window !== "undefined" && window.location.pathname === "/m/phone") return null;
  const talking = !!active && browserAudio && !minimized;
  return (
    <>
      <IncomingCallModal />
      {talking ? <TalkingCallScreen onMinimize={() => setMinimized(true)} /> : <ActiveCallPanel onExpand={browserAudio ? () => setMinimized(false) : undefined} />}
      <WrapUpDialog />
    </>
  );
}
