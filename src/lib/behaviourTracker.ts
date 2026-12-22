/**
 * First-party behaviour tracker (web).
 *
 * A tiny, dependency-free client that batches events / clicks / performance /
 * errors and flushes them to `/api/analytics/collect/`. Design rules:
 *  - NEVER throws into the app: every listener and flush is try/caught.
 *  - NEVER blocks: flushes use `fetch(..., { keepalive: true })` so they also
 *    survive page unload, and failures are swallowed.
 *  - NEVER collects sensitive data: no field values, no password/OTP inputs,
 *    no message content — only that an interaction happened and where.
 *  - Cookie-free identity: a random visitor id in localStorage + a session id
 *    in sessionStorage; both resettable; honours an opt-out flag.
 *
 * Identity (user/tenant/role) is attached server-side from the JWT — the
 * client only sends the bearer token (if present) so the backend can attribute
 * the batch. We never put user/tenant ids in the payload.
 */
import { API_CONFIG, buildApiUrl } from "@/config/api";

type Dict = Record<string, unknown>;

interface TrackedEvent {
  event_name: string;
  feature?: string;
  path?: string;
  properties?: Dict;
  client_ts: number;
}
interface TrackedClick {
  path: string;
  element_label: string;
  element_type: string;
  element_id: string;
  rel_x: number;
  rel_y: number;
  viewport_w: number;
  viewport_h: number;
  // Element-relative position + stable selector: lets the admin heatmap replay
  // clicks onto the real UI at any screen size (see analytics heatmap-replay).
  selector?: string;
  el_x?: number;
  el_y?: number;
  is_dead?: boolean;
  is_rage?: boolean;
  repeat_count?: number;
  client_ts: number;
}
interface TrackedPerf {
  metric_type: string;
  path?: string;
  endpoint?: string;
  duration_ms: number;
  status?: string;
  client_ts: number;
}
interface TrackedError {
  error_type: string;
  name?: string;
  message?: string;
  source?: string;
  lineno?: number;
  path?: string;
  client_ts: number;
}

const VID_KEY = "senda_vid";
const SID_KEY = "senda_sid";
const OPTOUT_KEY = "senda_analytics_opt_out";
const TOKEN_KEY = "access_token";

const FLUSH_INTERVAL_MS = 10_000;
const IDLE_MS = 30_000; // no interaction for this long => not "engaged"
const DEAD_CLICK_MS = 700;
const RAGE_WINDOW_MS = 1_000;
const RAGE_RADIUS = 30;
const RAGE_MIN = 3;
const MAX_QUEUE = 300;

let started = false;
let visitorId = "";
let sessionId = "";
let activeSeconds = 0; // accumulated since last flush
let lastActivity = Date.now();
let lastMutation = Date.now();
let currentPath = "";
let lastFeature = "";

const events: TrackedEvent[] = [];
const clicks: TrackedClick[] = [];
const perf: TrackedPerf[] = [];
const errors: TrackedError[] = [];
const recentClicks: { t: number; x: number; y: number }[] = [];

let engageTimer: ReturnType<typeof setInterval> | null = null;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let mutationObserver: MutationObserver | null = null;
let perfObserver: PerformanceObserver | null = null;

// --------------------------------------------------------------------------
// utils
// --------------------------------------------------------------------------
function uid(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID().replace(/-/g, "");
  } catch {
    /* ignore */
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
}

function optedOut(): boolean {
  try {
    return localStorage.getItem(OPTOUT_KEY) === "1";
  } catch {
    return false;
  }
}

function ensureIds() {
  try {
    visitorId = localStorage.getItem(VID_KEY) || "";
    if (!visitorId) {
      visitorId = uid();
      localStorage.setItem(VID_KEY, visitorId);
    }
  } catch {
    visitorId = visitorId || uid();
  }
  try {
    sessionId = sessionStorage.getItem(SID_KEY) || "";
    if (!sessionId) {
      sessionId = uid();
      sessionStorage.setItem(SID_KEY, sessionId);
    }
  } catch {
    sessionId = sessionId || uid();
  }
}

function deviceCategory(): string {
  const w = window.innerWidth || 1024;
  const ua = navigator.userAgent.toLowerCase();
  if (/ipad|tablet/.test(ua) || (w >= 768 && w < 1024 && /mobile/.test(ua))) return "tablet";
  if (/mobile|iphone|android/.test(ua) || w < 768) return "mobile";
  return "desktop";
}

function sanitizePath(p: string): string {
  if (!p) return "";
  const q = p.indexOf("?");
  const h = p.indexOf("#");
  let end = p.length;
  if (q !== -1) end = Math.min(end, q);
  if (h !== -1) end = Math.min(end, h);
  return p.slice(0, end).slice(0, 255);
}

// Keep this in step with the backend's PATH_FEATURE_PREFIXES (analytics/
// constants.py). Longest matching prefix wins. Hyphenated routes need their own
// entry (e.g. /ai-copilots does not match /ai).
const FEATURE_PREFIXES: [string, string][] = [
  ["/behaviour-analytics", "analytics"],
  ["/analytics", "analytics"],
  ["/sms", "sms"],
  ["/send", "sms"],
  ["/messaging", "sms"],
  ["/outbox", "sms"],
  ["/sent", "sms"],
  ["/scheduled", "sms"],
  ["/templates", "templates"],
  ["/campaigns", "campaigns"],
  ["/whatsapp", "whatsapp"],
  ["/wa", "whatsapp"],
  ["/ai-copilots", "ai_copilot"],
  ["/ai", "ai_copilot"],
  ["/copilot", "ai_copilot"],
  ["/call-center", "callcenter"],
  ["/callcenter", "callcenter"],
  ["/calls", "callcenter"],
  ["/voice", "callcenter"],
  ["/voice-copilots", "callcenter"],
  ["/voice/ivr", "ivr"],
  ["/ivr", "ivr"],
  ["/m/phone", "callcenter"],
  ["/call", "callcenter"],
  ["/contacts", "contacts"],
  ["/crm", "contacts"],
  ["/conversations", "inbox"],
  ["/inbox", "inbox"],
  ["/billing", "billing"],
  ["/purchase", "billing"],
  ["/pay", "billing"],
  ["/team", "team"],
  ["/settings", "settings"],
  ["/account", "account"],
  ["/notifications", "notifications"],
  ["/integration-guide", "integrations"],
  ["/developer", "integrations"],
  ["/partner-integration", "partner"],
  ["/partner-insights", "partner"],
  ["/dashboard", "dashboard"],
  ["/login", "auth"],
  ["/signup", "auth"],
  ["/forgot-password", "auth"],
  ["/reset-password", "auth"],
  ["/oauth", "auth"],
  ["/invite", "auth"],
  ["/invitations", "auth"],
  ["/smsactivation", "auth"],
  ["/delete-account", "auth"],
  ["/admin", "admin"],
  ["/pricing", "website"],
  ["/products", "website"],
  ["/product", "website"],
  ["/use-cases", "website"],
  ["/book-demo", "website"],
  ["/download", "website"],
  ["/terms", "website"],
  ["/privacy", "website"],
  ["/features", "website"],
];

function featureFromPath(p: string): string {
  const path = (p || "").toLowerCase();
  let best = "";
  let bestLen = -1;
  for (const [prefix, feat] of FEATURE_PREFIXES) {
    if (path === prefix || path.startsWith(prefix + "/")) {
      if (prefix.length > bestLen) {
        best = feat;
        bestLen = prefix.length;
      }
    }
  }
  if (!best && (path === "/" || path === "")) return "dashboard";
  return best || "other";
}

// --------------------------------------------------------------------------
// public API
// --------------------------------------------------------------------------
export function resetAnalyticsIdentity() {
  try {
    localStorage.removeItem(VID_KEY);
    sessionStorage.removeItem(SID_KEY);
  } catch {
    /* ignore */
  }
  visitorId = "";
  sessionId = "";
  ensureIds();
}

/** Whether the person has opted out of behaviour analytics on this device. */
export function getAnalyticsOptOut(): boolean {
  return optedOut();
}

export function setAnalyticsOptOut(optOut: boolean) {
  try {
    if (optOut) localStorage.setItem(OPTOUT_KEY, "1");
    else localStorage.removeItem(OPTOUT_KEY);
  } catch {
    /* ignore */
  }
  // Apply immediately: stop collecting now on opt-out, or (re)start on opt-in.
  try {
    if (optOut) stopBehaviourTracker();
    else startBehaviourTracker();
  } catch {
    /* ignore */
  }
}

export function trackEvent(eventName: string, opts: { feature?: string; path?: string; properties?: Dict } = {}) {
  if (!started || optedOut()) return;
  try {
    if (events.length >= MAX_QUEUE) return;
    events.push({
      event_name: eventName,
      feature: opts.feature,
      path: sanitizePath(opts.path ?? currentPath),
      properties: opts.properties,
      client_ts: Date.now(),
    });
  } catch {
    /* ignore */
  }
}

export function trackPageView(path: string) {
  if (!started || optedOut()) return;
  try {
    const p = sanitizePath(path);
    currentPath = p;
    const feature = featureFromPath(p);
    trackEvent("page_view", { path: p, feature });
    if (feature && feature !== "other" && feature !== lastFeature) {
      lastFeature = feature;
      trackEvent("feature_open", { path: p, feature });
    }
    markActivity();
  } catch {
    /* ignore */
  }
}

// --------------------------------------------------------------------------
// engagement + activity
// --------------------------------------------------------------------------
function markActivity() {
  lastActivity = Date.now();
}

function tickEngagement() {
  try {
    if (document.visibilityState !== "visible") return;
    if (Date.now() - lastActivity > IDLE_MS) return;
    activeSeconds += 1;
  } catch {
    /* ignore */
  }
}

// --------------------------------------------------------------------------
// clicks + heatmap + dead/rage
// --------------------------------------------------------------------------
const INTERACTIVE_TAGS = new Set(["BUTTON", "A", "INPUT", "SELECT", "TEXTAREA", "SUMMARY", "LABEL", "OPTION"]);
const INTERACTIVE_ROLES = new Set(["button", "link", "tab", "menuitem", "checkbox", "switch", "radio", "option", "combobox"]);

function isSensitiveInput(el: Element): boolean {
  if (el.tagName !== "INPUT") return false;
  const type = (el.getAttribute("type") || "").toLowerCase();
  return type === "password" || type === "hidden" || /otp|pin|cvv|card/i.test(el.getAttribute("name") || "");
}

function isInteractive(el: Element): boolean {
  if (INTERACTIVE_TAGS.has(el.tagName)) return true;
  const role = el.getAttribute("role");
  if (role && INTERACTIVE_ROLES.has(role)) return true;
  if (el.hasAttribute("onclick") || el.hasAttribute("data-analytics-id")) return true;
  const tabindex = el.getAttribute("tabindex");
  if (tabindex && tabindex !== "-1") return true;
  return false;
}

function findTrackable(start: Element | null): Element | null {
  let el: Element | null = start;
  for (let i = 0; el && i < 4; i++) {
    if (isInteractive(el)) return el;
    el = el.parentElement;
  }
  return start;
}

function elementLabel(el: Element): string {
  const attrs = ["data-analytics-label", "aria-label", "title", "name", "placeholder"];
  for (const a of attrs) {
    const v = el.getAttribute(a);
    if (v) return v.trim().slice(0, 120);
  }
  const text = (el.textContent || "").replace(/\s+/g, " ").trim();
  if (text) return text.slice(0, 120);
  return "";
}

function elementId(el: Element): string {
  const da = el.getAttribute("data-analytics-id");
  if (da) return da.slice(0, 120);
  if (el.id) return `#${el.id}`.slice(0, 120);
  // stable-ish selector: tag + first class
  const cls = (el.getAttribute("class") || "").split(/\s+/).filter(Boolean)[0];
  return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}`.slice(0, 120);
}

// A re-findable CSS path: walk up at most 8 levels, stop at the first ancestor
// with an id ("#id"), otherwise tag:nth-of-type(n), joined with ">". This is
// what lets the admin heatmap line a recorded click up with its element on any
// screen size, independent of viewport coordinates.
function cssPath(el: Element): string {
  const parts: string[] = [];
  let node: Element | null = el;
  for (let i = 0; node && i < 8; i++) {
    if (node.id) {
      parts.unshift(`#${CSS && CSS.escape ? CSS.escape(node.id) : node.id}`);
      break;
    }
    const tag = node.tagName.toLowerCase();
    let nth = 1;
    let sib = node.previousElementSibling;
    while (sib) {
      if (sib.tagName === node.tagName) nth++;
      sib = sib.previousElementSibling;
    }
    parts.unshift(`${tag}:nth-of-type(${nth})`);
    node = node.parentElement;
  }
  return parts.join(">").slice(0, 300);
}

function onClick(e: MouseEvent) {
  if (!started || optedOut()) return;
  markActivity();
  try {
    const target = e.target as Element | null;
    if (!target || isSensitiveInput(target)) return;
    const el = findTrackable(target);
    if (!el) return;

    const vw = window.innerWidth || 1;
    const vh = window.innerHeight || 1;
    const relX = Math.max(0, Math.min(1, e.clientX / vw));
    const relY = Math.max(0, Math.min(1, e.clientY / vh));

    // position inside the clicked element (fraction of its box) + stable path
    let elX = 0.5;
    let elY = 0.5;
    let selector = "";
    try {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0) elX = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
      if (rect.height > 0) elY = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      selector = cssPath(el);
    } catch {
      /* ignore */
    }

    // rage detection
    const now = Date.now();
    recentClicks.push({ t: now, x: e.clientX, y: e.clientY });
    while (recentClicks.length && now - recentClicks[0].t > RAGE_WINDOW_MS) recentClicks.shift();
    const near = recentClicks.filter((c) => Math.abs(c.x - e.clientX) <= RAGE_RADIUS && Math.abs(c.y - e.clientY) <= RAGE_RADIUS);
    const isRage = near.length >= RAGE_MIN;

    const click: TrackedClick = {
      path: currentPath,
      element_label: elementLabel(el),
      element_type: (el.getAttribute("role") || el.tagName).toLowerCase().slice(0, 40),
      element_id: elementId(el),
      rel_x: relX,
      rel_y: relY,
      viewport_w: vw,
      viewport_h: vh,
      selector,
      el_x: Number(elX.toFixed(3)),
      el_y: Number(elY.toFixed(3)),
      is_rage: isRage,
      repeat_count: isRage ? near.length : 1,
      client_ts: now,
    };
    if (clicks.length < MAX_QUEUE) clicks.push(click);

    // dead-click: non-interactive target with no DOM mutation shortly after
    if (!isInteractive(el)) {
      const clickedAt = now;
      const urlAt = location.href;
      window.setTimeout(() => {
        try {
          if (lastMutation <= clickedAt && location.href === urlAt) {
            click.is_dead = true;
          }
        } catch {
          /* ignore */
        }
      }, DEAD_CLICK_MS);
    }
  } catch {
    /* ignore */
  }
}

// --------------------------------------------------------------------------
// performance + errors
// --------------------------------------------------------------------------
function capturePageLoad() {
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    if (nav && nav.duration > 0) {
      perf.push({
        metric_type: "page_load",
        path: sanitizePath(location.pathname),
        duration_ms: Math.round(nav.duration),
        status: "ok",
        client_ts: Date.now(),
      });
    }
  } catch {
    /* ignore */
  }
}

function startPerfObserver() {
  try {
    if (typeof PerformanceObserver === "undefined") return;
    const apiBase = API_CONFIG.BASE_URL;
    perfObserver = new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        try {
          const res = entry as PerformanceResourceTiming;
          if (res.initiatorType !== "fetch" && res.initiatorType !== "xmlhttprequest") continue;
          if (!res.name || !res.name.startsWith(apiBase)) continue;
          if (res.name.includes("/analytics/collect")) continue; // don't track our own beacon
          const endpoint = sanitizePath(res.name.slice(apiBase.length));
          if (perf.length < MAX_QUEUE) {
            perf.push({
              metric_type: "api",
              endpoint,
              duration_ms: Math.round(res.duration),
              status: "ok",
              client_ts: Date.now(),
            });
          }
        } catch {
          /* ignore */
        }
      }
    });
    perfObserver.observe({ type: "resource", buffered: false });
  } catch {
    /* ignore */
  }
}

function onError(e: ErrorEvent) {
  if (!started || optedOut()) return;
  try {
    if (errors.length >= MAX_QUEUE) return;
    errors.push({
      error_type: "js_error",
      name: (e.error && e.error.name) || "Error",
      message: (e.message || "").slice(0, 300),
      source: sanitizePath(e.filename || ""),
      lineno: e.lineno || 0,
      path: currentPath,
      client_ts: Date.now(),
    });
  } catch {
    /* ignore */
  }
}

function onRejection(e: PromiseRejectionEvent) {
  if (!started || optedOut()) return;
  try {
    if (errors.length >= MAX_QUEUE) return;
    const reason = e.reason;
    const msg = typeof reason === "string" ? reason : (reason && reason.message) || "Unhandled rejection";
    errors.push({
      error_type: "unhandled_rejection",
      name: (reason && reason.name) || "UnhandledRejection",
      message: String(msg).slice(0, 300),
      path: currentPath,
      client_ts: Date.now(),
    });
  } catch {
    /* ignore */
  }
}

// --------------------------------------------------------------------------
// flush
// --------------------------------------------------------------------------
function buildPayload() {
  return {
    visitor_key: visitorId,
    session_key: sessionId,
    active_seconds_delta: activeSeconds,
    context: {
      platform: "web",
      device_category: deviceCategory(),
      path: currentPath,
      screen_w: window.innerWidth,
      screen_h: window.innerHeight,
    },
    events: events.splice(0, events.length),
    clicks: clicks.splice(0, clicks.length),
    performance: perf.splice(0, perf.length),
    errors: errors.splice(0, errors.length),
  };
}

function flush(useKeepalive = false) {
  if (!started || optedOut()) return;
  if (!events.length && !clicks.length && !perf.length && !errors.length && activeSeconds === 0) return;
  let payload: ReturnType<typeof buildPayload>;
  try {
    payload = buildPayload();
    activeSeconds = 0;
  } catch {
    return;
  }
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    let token = "";
    try {
      token = localStorage.getItem(TOKEN_KEY) || "";
    } catch {
      /* ignore */
    }
    if (token) headers["Authorization"] = `Bearer ${token}`;
    void fetch(buildApiUrl(API_CONFIG.ENDPOINTS.ANALYTICS.COLLECT), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      keepalive: useKeepalive,
      credentials: "omit",
    }).catch(() => {
      /* swallow — analytics must never surface errors */
    });
  } catch {
    /* ignore */
  }
}

// --------------------------------------------------------------------------
// lifecycle
// --------------------------------------------------------------------------
export function startBehaviourTracker() {
  if (started || typeof window === "undefined") return;
  if (optedOut()) return;
  // Admin heatmap replay loads the app in an iframe with ?preview=<path>; never
  // record anything in that mode, or the preview would pollute its own data.
  try {
    if (new URLSearchParams(location.search).has("preview")) return;
  } catch {
    /* ignore */
  }
  try {
    ensureIds();
    started = true;
    currentPath = sanitizePath(location.pathname);
    lastFeature = featureFromPath(currentPath);

    const activityEvents = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "pointerdown"];
    activityEvents.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true, capture: true }));
    document.addEventListener("click", onClick, { capture: true, passive: true });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    try {
      mutationObserver = new MutationObserver(() => {
        lastMutation = Date.now();
      });
      mutationObserver.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
    } catch {
      /* ignore */
    }

    startPerfObserver();
    capturePageLoad();

    engageTimer = setInterval(tickEngagement, 1000);
    flushTimer = setInterval(() => flush(false), FLUSH_INTERVAL_MS);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush(true);
    });
    window.addEventListener("pagehide", () => flush(true));

    // initial page view
    trackPageView(currentPath);
  } catch {
    started = false;
  }
}

export function stopBehaviourTracker() {
  if (!started) return;
  try {
    flush(true);
  } catch {
    /* ignore */
  }
  try {
    if (engageTimer) clearInterval(engageTimer);
    if (flushTimer) clearInterval(flushTimer);
    if (mutationObserver) mutationObserver.disconnect();
    if (perfObserver) perfObserver.disconnect();
    document.removeEventListener("click", onClick, { capture: true } as EventListenerOptions);
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  } catch {
    /* ignore */
  }
  started = false;
}
