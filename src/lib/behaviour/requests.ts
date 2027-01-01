// Watches the app's own API requests from the outside: how long they took, whether they failed, and when
// one of them completes a workflow. The request and its answer are passed on untouched.
import { API_CONFIG } from "@/config/api";

/** An action counts as done when the server accepted it, never because a button was pressed. */
const DONE: [RegExp, string][] = [
  [/\/messaging\/sms\/(send|quick)\/$/, "sms_sent"],
  [/\/messaging\/campaigns\/$/, "sms_campaign_created"],
  [/\/messaging\/campaigns\/[^/]+\/start\/$/, "sms_campaign_sent"],
  [/\/messaging\/contacts\/$/, "contact_created"],
  [/\/messaging\/contacts\/(bulk-)?import\/$/, "contact_import"],
  [/\/messaging\/sender-requests\/submit\/$/, "sender_id_requested"],
  [/\/billing\/payments\/(custom-sms\/)?initiate\/$/, "payment_started"],
  [/\/wa-campaigns\/$/, "whatsapp_campaign_created"],
  [/\/wa-campaigns\/[^/]+\/launch\/$/, "whatsapp_campaign_sent"],
  [/\/auth\/register\/$/, "signup_completed"],
];

type Report = (method: string, endpoint: string, ms: number, status: number, done: string) => void;

export function observeRequests(report: Report, started: () => void): () => void {
  const original = window.fetch;
  const watched: typeof fetch = function (this: unknown, input, init) {
    const answer = original.call(window, input, init);
    try {
      const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(API_CONFIG.BASE_URL) && !url.includes("/analytics/collect")) {
        started(); // a request went out: the click did something
        const method = (init?.method || (typeof input === "object" && "method" in input ? input.method : "") || "GET").toUpperCase();
        const endpoint = url.slice(API_CONFIG.BASE_URL.length).split("?")[0];
        const at = performance.now();
        answer.then(
          (r) => void finished(r, method, endpoint, performance.now() - at, report).catch(() => undefined),
          () => report(method, endpoint, performance.now() - at, 0, ""),
        );
      }
    } catch {
      /* never in the way of the request */
    }
    return answer;
  };
  window.fetch = watched;
  return () => {
    if (window.fetch === watched) window.fetch = original;
  };
}

async function finished(r: Response, method: string, endpoint: string, ms: number, report: Report) {
  let done = (method === "POST" && r.ok && DONE.find(([path]) => path.test(endpoint))?.[1]) || "";
  if (done) {
    // Some endpoints answer 200 with success: false.
    const body = await r.clone().json().catch(() => null);
    if (body && body.success === false) done = "";
  }
  report(method, endpoint, ms, r.status, done);
}
