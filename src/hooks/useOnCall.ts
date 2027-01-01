// Whether a call is ringing or in progress in this page (call center line or WhatsApp). Reloading or covering the page then would cost the call.
import { useCallCenter } from "@/contexts/CallCenterContext";
import { useWhatsAppCalling } from "@/contexts/WhatsAppCallingContext";

export function useOnCall(): boolean {
  const line = useCallCenter();
  const whatsapp = useWhatsAppCalling();
  return !!line.active || !!line.incoming || !!whatsapp.session;
}
