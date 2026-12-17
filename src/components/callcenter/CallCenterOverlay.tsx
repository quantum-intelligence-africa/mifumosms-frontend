import { useCallCenter } from "@/contexts/CallCenterContext";
import { ActiveCallPanel } from "./ActiveCallPanel";
import { IncomingCallModal } from "./IncomingCallModal";
import { WrapUpDialog } from "./WrapUpDialog";

/** Everything that must appear over any page: ringing, active call, wrap-up.
 *  Renders nothing for people who can't take calls, so it is safe to mount for everyone. */
export function CallCenterOverlay() {
  const { enabled, isAgent } = useCallCenter();
  if (!enabled || !isAgent) return null;
  // The mobile app's /m/phone WebView renders its own full-screen incoming / in-call UI (MobilePhone.tsx); the desktop
  // panels here would float on top of it and look cramped, so stay out of the way on that route.
  if (typeof window !== "undefined" && window.location.pathname === "/m/phone") return null;
  return (
    <>
      <IncomingCallModal />
      <ActiveCallPanel />
      <WrapUpDialog />
    </>
  );
}
