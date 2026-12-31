/**
 * How to load each menu page's code, by address. App.tsx renders these pages lazily; the menu calls
 * `prefetchRoute` when the pointer or keyboard focus reaches an entry, so the code is usually already
 * there when the click lands. The browser keeps a module it has fetched, so nothing is downloaded twice.
 */
const ROUTE_CHUNKS: Record<string, () => Promise<unknown>> = {
  "/dashboard": () => import("@/pages/Dashboard"),
  "/conversations": () => import("@/pages/TeamInbox"),
  "/send": () => import("@/pages/SendHub"),
  "/messaging/send": () => import("@/pages/sms/SendSMS"),
  "/messaging/campaigns": () => import("@/pages/Campaigns"),
  "/messaging/scheduled": () => import("@/pages/sms/Scheduled"),
  "/messaging/outbox": () => import("@/pages/sms/Outbox"),
  "/messaging/sent": () => import("@/pages/sms/Sent"),
  "/messaging/contacts": () => import("@/pages/Contacts"),
  "/contacts": () => import("@/pages/Contacts"),
  "/messaging/sender-names": () => import("@/pages/sms/SenderNames"),
  "/messaging/purchase": () => import("@/pages/sms/PurchaseSMS"),
  "/messaging/history": () => import("@/pages/sms/PurchaseHistory"),
  "/templates": () => import("@/pages/Templates"),
  "/analytics": () => import("@/pages/Analytics"),
  "/whatsapp": () => import("@/pages/WhatsAppCloud"),
  "/whatsapp/campaigns": () => import("@/pages/WhatsAppCampaigns"),
  "/ai-copilots": () => import("@/pages/AIAgents"),
  "/voice-copilots": () => import("@/pages/VoiceAgents"),
  "/voice/calls": () => import("@/pages/voice/CallHistory"),
  "/voice/voicemail": () => import("@/pages/voice/Voicemail"),
  "/voice/numbers": () => import("@/pages/voice/VoiceNumbers"),
  "/voice/ivr": () => import("@/pages/voice/IvrFlowList"),
  "/call-center": () => import("@/pages/callcenter/Home"),
  "/call-center/agents": () => import("@/pages/callcenter/CallCenterAgents"),
  "/call-center/teams": () => import("@/pages/callcenter/Teams"),
  "/integration-guide": () => import("@/pages/IntegrationGuide"),
  "/settings": () => import("@/pages/Settings"),
};

const requested = new Set<string>();

/** Start downloading a page's code. Does nothing for unknown addresses, repeats, or data-saver users. */
export function prefetchRoute(href: string): void {
  const path = href.split(/[?#]/)[0];
  const load = ROUTE_CHUNKS[path];
  if (!load || requested.has(path)) return;
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  requested.add(path);
  // A failed prefetch is not an error: the real navigation asks again.
  load().catch(() => requested.delete(path));
}
