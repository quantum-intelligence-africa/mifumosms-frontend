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
import { cleanRoute, controlOf, describe, isControl, isShown, layerOf } from "@/lib/behaviour/element";
import { labelFrom, loadInterfaceTexts, nameParts } from "@/lib/behaviour/labels";
import { observeRequests } from "@/lib/behaviour/requests";
import { isPreviewMode } from "@/utils/previewMode";

type Dict = Record<string, unknown>;

interface TrackedEvent {
  event_name: string;
  feature?: string;
  path?: string;
  properties?: Dict;
  client_ts: number;
}
interface TrackedClick {
  v: 2;
  event_id: string;
  path: string;
  element_label: string;
  element_type: string;
  element_id: string;
  selector: string;
  signature: string;
  interaction_type: string;
  rel_x: number;
  rel_y: number;
  viewport_w: number;
  viewport_h: number;
  click_x: number;
  click_y: number;
  scroll_x: number;
  scroll_y: number;
  element_w: number;
  element_h: number;
  el_x: number;
  el_y: number;
  ui_state: Record<string, string | boolean>;
  is_dead?: boolean;
  dead_reason?: string;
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
  http_status?: number;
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

const FLUSH_INTERVAL_MS = 30_000;
const IDLE_MS = 30_000; // no interaction for this long => not "engaged"
const SESSION_IDLE_MS = 30 * 60_000; // back after this long => a new visit
const MAX_QUEUE = 300;
const UNSENT_KEY = "senda_unsent";
const RESEND_MS = 50 * 60_000; // the server remembers a batch for an hour
// Starting values; the server's answer carries the ones set in its configuration.
const rules = { rage_clicks: 3, rage_ms: 900, rage_px: 40, dead_ms: 1000 };

let started = false;
let visitorId = "";
let sessionId = "";
let activeSeconds = 0; // accumulated since last flush
let lastActivity = Date.now();
let currentPath = "";
let lastFeature = "";
let viewed = false;

const events: TrackedEvent[] = [];
const clicks: TrackedClick[] = [];
const perf: TrackedPerf[] = [];
const errors: TrackedError[] = [];

let engageTimer: ReturnType<typeof setInterval> | null = null;
let flushTimer: ReturnType<typeof setInterval> | null = null;
let stopObserving: (() => void) | null = null;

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
  return p ? cleanRoute(p).slice(0, 255) : "";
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
    if (viewed && p === currentPath) return; // starting up and the first route both report the same page
    viewed = true;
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
  const now = Date.now();
  if (started && now - lastActivity > SESSION_IDLE_MS) newVisit();
  lastActivity = now;
}

/** A tab can stay open for days; coming back to it after a break is a new visit, not the same one. */
function newVisit() {
  lastActivity = Date.now();
  flush(true);
  try {
    sessionStorage.removeItem(SID_KEY);
  } catch {
    /* ignore */
  }
  ensureIds();
  trackEvent("page_view", { path: currentPath, feature: featureFromPath(currentPath) });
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
// clicks: where, on what, and whether anything happened
// --------------------------------------------------------------------------
interface Press {
  click: TrackedClick;
  el: Element;
  names: string[];
  at: number;
  /** False when nothing should be expected to happen (typing in a field, a link out, the tab already open). */
  expects: boolean;
  interactive: boolean;
}

let press: Press | null = null; // pointer down, not yet a click
const names = new WeakMap<TrackedClick, string[]>(); // turned into a label when sent
let pending: Press[] = []; // clicked, waiting to see whether anything happens
let burst: { at: number; x: number; y: number; n: number; first: Press }[] = [];
let opener = { id: "", selector: "" }; // the last thing clicked outside a dialog or menu: what opened it
let lastResponse = 0;
let lastClickAt = 0;
let watching: MutationObserver | null = null;

const respond = (e?: unknown) => {
  // A click moves the focus to what was clicked; that alone is not an answer.
  if (e instanceof FocusEvent && pending.concat(press ?? []).some((p) => p.el.contains(e.target as Node))) return;
  lastResponse = Date.now();
};

/** The page is only watched for changes while a click is waiting, not all the time. */
function watch() {
  if (watching) return;
  watching = new MutationObserver(() => respond());
  watching.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true });
}

function interactionOf(el: Element, interactive: boolean): string {
  const role = (el.getAttribute("role") || "").toLowerCase();
  const tag = el.tagName;
  const type = (el.getAttribute("type") || "").toLowerCase();
  if (!interactive || !isControl(el)) return "content";
  if (role === "tab") return "tab";
  if (role.startsWith("menuitem")) return "menu";
  if (role === "switch" || role === "checkbox" || role === "radio" || (tag === "INPUT" && /checkbox|radio/.test(type))) return "toggle";
  if (role === "option" || role === "combobox" || tag === "SELECT" || tag === "OPTION") return "select";
  if (tag === "INPUT" && (type === "search" || /search|tafuta/i.test(el.getAttribute("placeholder") || ""))) return "search";
  if (/^(INPUT|TEXTAREA|LABEL)$/.test(tag) && !/button|submit/.test(type)) return "field";
  if (type === "submit" && el.closest("form")) return "submit";
  if (tag === "A" || role === "link") return el.closest("nav,aside") ? "navigation" : "link";
  return "button";
}

/** Should a click here visibly do something? Uncertain cases are left alone. */
function expectsResponse(el: Element, target: Element, interactive: boolean, kind: string): boolean {
  if (target.closest("canvas,video,audio,iframe,[contenteditable],.react-flow,.recharts-wrapper,[draggable=true],[data-analytics-private]")) return false;
  if (!interactive) {
    // Ordinary text and empty space are not dead clicks. Something that looks clickable is.
    return getComputedStyle(target).cursor === "pointer";
  }
  if (/^(field|search|select|toggle)$/.test(kind)) return false;
  if (el.matches('[aria-selected=true],[aria-current]:not([aria-current=false]),[aria-disabled=true]')) return false;
  if (el.tagName === "A") {
    const href = el.getAttribute("href") || "";
    if (el.getAttribute("target") === "_blank" || el.hasAttribute("download") || /^(tel|mailto|sms|https?):/i.test(href)) return false;
    if (href === location.pathname) return false;
  }
  return true;
}

function newPress(target: Element, x: number, y: number): Press | null {
  if (currentPath.startsWith("/admin")) return null; // staff screens show customers' data and are not the product
  // Which keys of a keypad were pressed is a phone number or a PIN: only that it was used is kept.
  const secret = target.closest("[data-analytics-private]");
  const { el, interactive } = secret ? { el: secret, interactive: true } : controlOf(target);
  if (/password|hidden/.test(el.getAttribute("type") || "") || /otp|pin|cvv|card/i.test(el.getAttribute("name") || "")) return null;
  const rect = el.getBoundingClientRect();
  if (secret) [x, y] = [rect.left + rect.width / 2, rect.top + rect.height / 2];
  const layer = layerOf(el);
  const vw = window.innerWidth || 1;
  const vh = window.innerHeight || 1;
  const part = (v: number, size: number) => (size > 0 ? Number(Math.max(0, Math.min(1, v / size)).toFixed(3)) : 0.5);
  const about = describe(el);
  const kind = interactionOf(el, interactive);
  const state: TrackedClick["ui_state"] = { lang: document.documentElement.lang === "sw" || readLanguage() === "sw" ? "sw" : "en" };
  const tab = new URLSearchParams(location.search).get("tab") || "";
  if (/^[a-z_-]{1,40}$/i.test(tab)) state.tab = tab;
  if (layer) {
    state.layer = layer.getAttribute("role") || "dialog";
    state.opener = opener.id;
    state.opener_sel = opener.selector;
  } else opener = { id: about.id, selector: about.selector };
  return {
    el,
    names: secret ? [] : nameParts(el),
    at: Date.now(),
    interactive,
    expects: expectsResponse(el, target, interactive, kind),
    click: {
      v: 2,
      event_id: uid(),
      path: currentPath,
      element_label: "",
      element_type: (el.getAttribute("role") || el.tagName).toLowerCase().slice(0, 40),
      element_id: about.id,
      selector: about.selector,
      signature: about.signature,
      interaction_type: kind,
      rel_x: part(x, vw),
      rel_y: part(y, vh),
      viewport_w: vw,
      viewport_h: vh,
      click_x: Math.round(x),
      click_y: Math.round(y),
      scroll_x: Math.round(window.scrollX),
      scroll_y: Math.round(scrollTopOf(el)),
      element_w: Math.round(rect.width),
      element_h: Math.round(rect.height),
      el_x: part(x - rect.left, rect.width),
      el_y: part(y - rect.top, rect.height),
      ui_state: state,
      client_ts: Date.now(),
    },
  };
}

function readLanguage(): string {
  try {
    return localStorage.getItem("language-preference") || localStorage.getItem("language") || "";
  } catch {
    return "";
  }
}

/** How far the page is scrolled; most SENDA pages scroll inside the layout rather than the window. */
function scrollTopOf(el: Element): number {
  for (let n: Element | null = el; n; n = n.parentElement) if (n.scrollTop > 0) return n.scrollTop;
  return window.scrollY;
}

// The element is read when the pointer goes down: menus open at that moment and cover or remove it,
// and the click itself is then reported on the page behind.
function onPointerDown(e: PointerEvent) {
  if (!started || optedOut() || e.button > 0) return;
  try {
    press = e.target ? newPress(e.target as Element, e.clientX, e.clientY) : null;
    if (press) watch();
  } catch {
    press = null;
  }
}

function onClick(e: MouseEvent) {
  if (!started || optedOut() || !e.isTrusted) return;
  markActivity();
  try {
    const now = Date.now();
    let p = press;
    press = null;
    if (!p) {
      // Clicking a label clicks its field too: one action. Otherwise this is the keyboard.
      if (now - lastClickAt < 80 || !e.target) return;
      const r = (e.target as Element).getBoundingClientRect();
      p = newPress(e.target as Element, r.left + r.width / 2, r.top + r.height / 2);
      if (!p) return;
      watch();
    } else if (Math.hypot(e.clientX - p.click.click_x, e.clientY - p.click.click_y) > 10) {
      return; // dragged or selected, not clicked
    }
    lastClickAt = now;
    if (pending.length + clicks.length >= MAX_QUEUE) return;
    markRepeats(p);
    pending.push(p);
    window.setTimeout(() => settle(p!), rules.dead_ms);
  } catch {
    /* ignore */
  }
}

/** Several clicks in one place in quick succession are one burst; the first click carries how many. */
function markRepeats(p: Press) {
  const { click_x: x, click_y: y, interaction_type: kind } = p.click;
  burst = burst.filter((b) => p.at - b.at <= rules.rage_ms);
  // Typing in a field and dialling a number are fast on purpose.
  if (kind === "field" || kind === "search" || p.el.closest("[data-analytics-private]")) return;
  const open = burst.find((b) => Math.hypot(b.x - x, b.y - y) <= rules.rage_px);
  if (!open) {
    burst.push({ at: p.at, x, y, n: 1, first: p });
    return;
  }
  open.n += 1;
  if (open.n >= rules.rage_clicks) {
    open.first.click.is_rage = true;
    open.first.click.repeat_count = open.n;
  }
  // The window runs from the click that started it, then from the latest one while it goes on.
  if (open.n >= rules.rage_clicks) open.at = p.at;
}

function settle(p: Press) {
  if (!pending.includes(p)) return;
  const c = p.click;
  try {
    const moved = sanitizePath(location.pathname) !== c.path || !p.el.isConnected || !isShown(p.el);
    const selected = String(window.getSelection?.() || "").length > 0;
    if (p.expects && lastResponse < p.at && !moved && !selected && document.visibilityState === "visible") {
      c.is_dead = true;
      c.dead_reason = p.interactive ? "no_response" : "not_a_control";
    }
    if (c.interaction_type === "toggle") {
      const on = p.el.getAttribute("aria-checked") ?? String((p.el as HTMLInputElement).checked);
      if (on === "true" || on === "false") c.ui_state.on = on === "true";
    }
  } catch {
    /* ignore */
  }
  // A burst can still be growing: keep its first click until it is over.
  if (burst.some((b) => b.first === p && Date.now() - b.at <= rules.rage_ms)) {
    window.setTimeout(() => settle(p), rules.rage_ms);
    return;
  }
  finish(p);
}

function finish(p: Press) {
  pending = pending.filter((x) => x !== p);
  clicks.push(p.click);
  names.set(p.click, p.names);
  if (!pending.length && !press) {
    watching?.disconnect();
    watching = null;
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

function onRequest(method: string, endpoint: string, ms: number, status: number, done: string) {
  if (!started || optedOut()) return;
  if (done) trackEvent(done);
  if (perf.length >= MAX_QUEUE) return;
  perf.push({
    metric_type: "api",
    endpoint: sanitizePath(endpoint),
    duration_ms: Math.round(ms),
    status: status >= 200 && status < 400 ? "ok" : "failed",
    http_status: status,
    client_ts: Date.now(),
  });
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
    batch_id: uid(),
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
    clicks: clicks.splice(0, clicks.length).map((c) => ({ ...c, element_label: labelFrom(names.get(c) ?? []) })),
    performance: perf.splice(0, perf.length),
    errors: errors.splice(0, errors.length),
  };
}

function flush(useKeepalive = false) {
  if (!started || optedOut()) return;
  if (useKeepalive) [...pending].forEach(finish); // the page is going away: send what is known
  if (!events.length && !clicks.length && !perf.length && !errors.length && activeSeconds === 0) return;
  let payload: ReturnType<typeof buildPayload>;
  try {
    payload = buildPayload();
    activeSeconds = 0;
  } catch {
    return;
  }
  send(payload, useKeepalive, signedInAs());
}

/** Whose clicks these are: kept with what is stored, so they are never sent under another account. */
function signedInAs(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ? String(JSON.parse(localStorage.getItem("user") || "{}").id ?? "user") : "";
  } catch {
    return "user";
  }
}

type Unsent = { at: number; who: string; payload: ReturnType<typeof buildPayload> };
const readUnsent = (): Unsent[] => {
  try {
    return JSON.parse(sessionStorage.getItem(UNSENT_KEY) || "[]");
  } catch {
    return [];
  }
};
function keepUnsent(list: Unsent[]) {
  try {
    if (list.length) sessionStorage.setItem(UNSENT_KEY, JSON.stringify(list.slice(-5)));
    else sessionStorage.removeItem(UNSENT_KEY);
  } catch {
    /* storage full or blocked: the request itself may still arrive */
  }
}

/** Browsers may drop a request made while leaving a page. The next page sends it again; the server ignores a batch it has. */
function resendUnsent() {
  const who = signedInAs();
  const list = readUnsent();
  keepUnsent([]);
  for (const u of list) {
    if (Date.now() - u.at < RESEND_MS && (!u.who || u.who === who)) send(u.payload, true, u.who);
  }
}

function send(payload: ReturnType<typeof buildPayload>, leaving: boolean, who: string) {
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    const token = who ? localStorage.getItem(TOKEN_KEY) : "";
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (leaving) keepUnsent([...readUnsent(), { at: Date.now(), who, payload }]);
    const body = JSON.stringify(payload);
    void fetch(buildApiUrl(API_CONFIG.ENDPOINTS.ANALYTICS.COLLECT), {
      method: "POST",
      headers,
      body,
      keepalive: leaving && body.length < 60_000, // browsers refuse larger ones
      credentials: "omit",
    })
      .then((r) => {
        const rest = readUnsent().filter((u) => u.payload.batch_id !== payload.batch_id);
        // 401: the sign-in has just run out; by the next page the app has renewed it.
        if (leaving || r.status === 401) keepUnsent(r.status === 401 ? [...rest, { at: Date.now(), who, payload }] : rest);
        return r.ok ? r.json() : null;
      })
      .then((answer) => {
        const set = answer?.data?.rules;
        for (const k of Object.keys(rules) as (keyof typeof rules)[]) if (typeof set?.[k] === "number" && set[k] > 0) rules[k] = set[k];
      })
      .catch(() => {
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
  if (isPreviewMode()) return; // the heatmap's preview of the app must never add to its own data
  try {
    ensureIds();
    started = true;
    currentPath = sanitizePath(location.pathname);
    lastFeature = featureFromPath(currentPath);

    const activityEvents = ["mousemove", "mousedown", "keydown", "scroll", "touchstart", "pointerdown"];
    activityEvents.forEach((ev) => window.addEventListener(ev, markActivity, { passive: true, capture: true }));
    window.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
    window.addEventListener("click", onClick, { capture: true, passive: true });
    for (const ev of ["scroll", "focusin", "input", "change"]) window.addEventListener(ev, respond, { capture: true, passive: true });
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);

    stopObserving = observeRequests(onRequest, () => respond());
    const whenIdle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 1500));
    whenIdle(() => void loadInterfaceTexts());
    capturePageLoad();

    engageTimer = setInterval(tickEngagement, 1000);
    flushTimer = setInterval(() => flush(false), FLUSH_INTERVAL_MS);

    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") flush(true);
    });
    window.addEventListener("pagehide", () => flush(true));

    resendUnsent();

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
    watching?.disconnect();
    watching = null;
    stopObserving?.();
    window.removeEventListener("pointerdown", onPointerDown, true);
    window.removeEventListener("click", onClick, true);
    for (const ev of ["scroll", "focusin", "input", "change"]) window.removeEventListener(ev, respond, true);
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
  } catch {
    /* ignore */
  }
  started = false;
}
