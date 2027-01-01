// Checks the click tracker and the click heatmap together, in a real browser:
//   real clicks on real screens -> what the tracker sends -> the admin heatmap -> the dot is on the same element.
// No server is contacted: every API request is answered here, with the preview's own sample data.
//
//   npm run build && npm run test:behaviour        (needs Playwright: npm i --no-save playwright && npx playwright install chromium)
//
// PLAYWRIGHT_FROM can name a folder whose node_modules has Playwright.
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { preview as serve } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const { chromium } = createRequire(pathToFileURL(path.join(process.env.PLAYWRIGHT_FROM || root, "x.js")))("playwright");
const samples = path.join(root, "node_modules/.senda-test-samples.mjs");
await build({ entryPoints: [path.join(root, "src/preview/samples.ts")], outfile: samples, bundle: true, format: "esm", alias: { "@": path.join(root, "src") }, logLevel: "error" });
const { answer } = await import(pathToFileURL(samples).href);

const server = await serve({ root, preview: { port: 4199, strictPort: true, host: "127.0.0.1" }, logLevel: "error" });
const site = "http://127.0.0.1:4199";
const browser = await chromium.launch({ args: ["--no-proxy-server"] });
const desktop = { viewport: { width: 1440, height: 900 }, userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0.0.0" };
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/142.0.0.0 Mobile" };
const user = { id: "u1", email: "amina@example.com", first_name: "Amina", last_name: "Juma", is_verified: true, phone_verified: true, is_active: true, is_owner: true, sms_access_enabled: true, ivr_access_enabled: true, has_password: true, memberships: [{ id: "m1", tenant: "t1", tenant_id: "t1", tenant_name: "Example", role: "owner", status: "active", is_current: true }] };

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok    " : "FAILED"} ${name}${ok ? "" : `  ${detail}`}`);
};
const json = (status, body) => ({ status, contentType: "application/json", headers: { "access-control-allow-origin": site, "access-control-allow-credentials": "true", "access-control-allow-headers": "authorization,content-type", "access-control-allow-methods": "*" }, body: JSON.stringify(body) });

/** A browser window of a signed-in customer; `sent` fills with what the tracker sends. */
async function customer(options, { collect = 202 } = {}) {
  const context = await browser.newContext({ serviceWorkers: "block", ...options });
  const sent = { clicks: [], events: [], raw: "" };
  await context.addInitScript((u) => {
    for (const [k, v] of Object.entries({ access_token: "t", refresh_token: "t", user: JSON.stringify(u), auth_remember: "true", mifumo_tutorial_seen_u1: "true" })) if (!localStorage.getItem(k)) localStorage.setItem(k, v);
  }, user);
  await context.route((url) => url.origin !== site, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (!url.pathname.startsWith("/api/")) return route.abort();
    if (request.method() === "OPTIONS") return route.fulfill(json(204, {}));
    if (url.pathname.endsWith("/analytics/collect/")) {
      const body = request.postDataJSON();
      sent.raw += request.postData();
      sent.clicks.push(...body.clicks);
      sent.events.push(...body.events);
      return route.fulfill(json(collect, { success: collect < 400, data: { rules: {} } }));
    }
    if (request.method() === "POST" && url.pathname.endsWith("/messaging/contacts/")) return route.fulfill(json(201, { success: true, data: { id: "new" } }));
    const body = url.pathname.includes("/auth/profile") ? user : answer(url.pathname);
    return route.fulfill(body === undefined ? json(404, { success: false }) : json(200, body));
  });
  const page = await context.newPage();
  page.errors = [];
  page.on("pageerror", (e) => page.errors.push(e.message));
  const send = async () => {
    await page.waitForTimeout(2300);
    await page.evaluate(() => {
      Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
      document.dispatchEvent(new Event("visibilitychange"));
      Object.defineProperty(document, "visibilityState", { value: "visible", configurable: true });
    });
    await page.waitForTimeout(400);
  };
  return { page, sent, send, context };
}

const button = (page, name) => page.getByRole("button", { name, exact: true }).filter({ visible: true }).first();
/** Click at a fraction of the element and remember where that was. */
async function press(page, target, fx, fy, touch, times = 1) {
  await target.scrollIntoViewIfNeeded();
  await page.waitForTimeout(200);
  const r = await target.boundingBox();
  const at = [r.x + r.width * fx, r.y + r.height * fy];
  for (let i = 0; i < times; i++) {
    if (touch) await page.touchscreen.tap(...at);
    else await page.mouse.click(...at);
    if (times > 1) await page.waitForTimeout(80);
  }
  await page.waitForTimeout(900);
  return at;
}

// ── 1. What is recorded ─────────────────────────────────────────────────────
async function record(options, touch) {
  const size = touch ? "phone" : "desktop";
  const { page, sent, send, context } = await customer(options);
  await page.goto(`${site}/contacts`);
  await page.waitForTimeout(2500);
  const truth = [];
  const add = button(page, touch ? "Add" : "Add Contact");
  truth.push(["Add Contact", ...(await press(page, add, 0.3, 0.6, touch)), 0.3, 0.6]);
  const field = page.locator('[role=dialog] #name');
  truth.push(["#name", ...(await press(page, field, 0.2, 0.5, touch)), 0.2, 0.5]);
  await page.keyboard.type("Neema Secretname");
  await page.keyboard.press("Escape");
  await page.waitForTimeout(500);
  const row = page.getByRole("button", { name: /^Actions for/ }).filter({ visible: true }).nth(12); // below the fold
  await press(page, row, 0.5, 0.5, touch);
  await page.keyboard.press("Escape");
  await page.waitForTimeout(400);
  await page.evaluate(() => history.pushState({}, "", "/contacts?phone=255712345678"));
  // Controls that do nothing, and one that answers, added while the page is open.
  await page.evaluate(() => {
    for (const [id, left, work] of [["broken", 20, 0], ["working", 170, 1]]) {
      const b = Object.assign(document.createElement("button"), { id, textContent: id });
      b.style.cssText = `position:fixed;z-index:99;bottom:120px;left:${left}px;width:120px;height:44px`;
      if (work) b.onclick = () => (b.title = String(Math.random()));
      document.body.append(b);
    }
  });
  await page.waitForTimeout(300);
  await press(page, page.locator("#working"), 0.5, 0.5, touch);
  await page.waitForTimeout(1000);
  await press(page, page.locator("#broken"), 0.5, 0.5, touch);
  await page.waitForTimeout(1200);
  await press(page, page.locator("#broken"), 0.25, 0.5, touch, 5);
  await page.waitForTimeout(1800);
  await press(page, page.locator("#broken"), 0.75, 0.5, touch, 2);
  await send();
  const of = (id) => sent.clicks.filter((c) => c.element_id === id);
  for (const [name, x, y, fx, fy] of truth) {
    const c = sent.clicks.find((k) => k.element_label === name || k.element_id === name);
    check(`${size}: ${name} is recorded where it was clicked`, c && Math.abs(c.click_x - x) <= 1 && Math.abs(c.click_y - y) <= 1 && Math.abs(c.el_x - fx) < 0.02 && Math.abs(c.el_y - fy) < 0.03, JSON.stringify(c));
  }
  check(`${size}: a click in a dialog names the dialog and its opener`, of("#name")[0]?.ui_state.layer === "dialog" && !!of("#name")[0]?.ui_state.opener);
  check(`${size}: the scroll position is kept`, sent.clicks.some((c) => c.scroll_y > 0));
  check(`${size}: a control that answers is not a dead click`, of("working").length === 0 && sent.clicks.some((c) => c.element_id === "#working" && !c.is_dead));
  check(`${size}: a control without response is a potential dead click`, of("#broken")[0]?.dead_reason === "no_response");
  const rage = sent.clicks.filter((c) => c.is_rage);
  check(`${size}: five quick clicks are one rage click`, rage.length === 1 && rage[0].repeat_count === 5, JSON.stringify(rage.map((c) => c.repeat_count)));
  check(`${size}: every click is counted once`, of("#broken").length === 8, String(of("#broken").length));
  check(`${size}: each page view is counted once`, sent.events.filter((e) => e.event_name === "page_view").length === 1);
  check(`${size}: no names, numbers or typed text are sent`, !/Asha|Komba|Neema|Secretname|2557|@example/.test(sent.raw));
  check(`${size}: the app had no errors`, !page.errors.length, page.errors.join());
  await context.close();
  return sent.clicks.filter((c) => !/broken|working/.test(c.element_id));
}

// ── 2. Moving between pages, finishing a workflow, and a server that fails ──
async function others() {
  const a = await customer(desktop);
  await a.page.goto(`${site}/contacts`);
  await a.page.waitForTimeout(2000);
  await press(a.page, a.page.locator('[data-analytics-id="nav-templates"]'), 0.5, 0.5);
  await a.page.waitForTimeout(800);
  await press(a.page, a.page.locator('[data-analytics-id="nav-dashboard"]'), 0.5, 0.5);
  await a.page.evaluate(() => fetch("https://mifumosms.mifumolabs.com/api/messaging/contacts/", { method: "POST", body: "{}" }));
  await a.send();
  check("moving inside the app: each click belongs to its page", a.sent.clicks.map((c) => c.path).join() === "/contacts,/templates", a.sent.clicks.map((c) => c.path).join());
  check("moving inside the app: three page views", a.sent.events.filter((e) => e.event_name === "page_view").map((e) => e.path).join() === "/contacts,/templates,/dashboard");
  check("a workflow is complete when the server accepted it", a.sent.events.filter((e) => e.event_name === "contact_created").length === 1);
  await a.context.close();

  const b = await customer(desktop, { collect: 500 });
  await b.page.goto(`${site}/contacts`);
  await b.page.waitForTimeout(2000);
  await press(b.page, button(b.page, "Add Contact"), 0.5, 0.5);
  await b.send();
  check("a failing analytics server is not noticed by the user", !b.page.errors.length && (await b.page.getByRole("dialog").count()) === 1, b.page.errors.join());
  await b.context.close();

  const c = await customer(desktop);
  await c.page.goto(`${site}/contacts`);
  await c.page.evaluate(() => localStorage.setItem("senda_analytics_opt_out", "1"));
  c.sent.clicks.length = 0;
  await c.page.reload();
  await c.page.waitForTimeout(1500);
  await press(c.page, button(c.page, "Add Contact"), 0.5, 0.5);
  await c.send();
  check("nothing is recorded after opting out", c.sent.clicks.length === 0);
  await c.context.close();
}

// ── 3. The heatmap ──────────────────────────────────────────────────────────
/** What the server answers for these clicks (analytics/services/behaviour.py: heatmap). */
function heatmap(clicks, device) {
  const targets = [];
  const points = [];
  clicks.forEach((c, i) => {
    targets.push({ id: c.element_id, selector: c.selector, signature: c.signature, label: c.element_label, type: c.element_type, version: 2, lang: c.ui_state.lang, layer: c.ui_state.layer || "", layer_key: "", opener: c.ui_state.opener || "", opener_sel: c.ui_state.opener_sel || "", tab: "", device });
    points.push([i, c.el_x, c.el_y, 1, 0, 0]);
  });
  const elements = clicks.map((c) => ({ route: "/contacts", key: c.element_id, label: c.element_label, type: c.element_type, interaction: "", clicks: 1, visitors: 1, rage: 0, dead: 0, historical: false, last: new Date().toISOString() }));
  return { route: "/contacts", totals: { clicks: clicks.length, visitors: 1, sessions: 1, rage: 0, dead: 0 }, by_device: {}, covered: clicks.length, truncated: false, targets, points, elements };
}

async function draw(clicks, device) {
  const context = await browser.newContext({ viewport: { width: 1500, height: 1100 }, serviceWorkers: "block" });
  const outside = [];
  await context.route((url) => url.origin !== site, (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.frame() !== page.mainFrame() && !/fonts/.test(url.host)) outside.push(`${request.method()} ${url.pathname}`);
    if (request.method() === "OPTIONS") return route.fulfill(json(204, {}));
    if (url.pathname.endsWith("/behaviour/heatmap/")) return route.fulfill(json(200, { success: true, data: heatmap(clicks, device) }));
    if (url.pathname.endsWith("/behaviour/pages/")) return route.fulfill(json(200, { success: true, data: { pages: [{ route: "/contacts", name: "Contacts", clicks: clicks.length, views: 1 }] } }));
    if (url.pathname.endsWith("/behaviour/interactions/")) return route.fulfill(json(200, { success: true, data: { results: [], count: 0, page: 1, page_size: 20 } }));
    return url.pathname.startsWith("/api/") ? route.fulfill(json(404, { success: false })) : route.abort();
  });
  await context.addInitScript(() => {
    if (window === parent) localStorage.setItem("senda_admin_auth", JSON.stringify({ token: "t", expires_at: Date.now() + 9e6, admin: { name: "Test", email: "t@example.com", role: "superadmin" } }));
  });
  const page = await context.newPage();
  await page.goto(`${site}/admin/userbehaviour/heatmap?page=/contacts&device=${device}`);
  await page.getByRole("button", { name: device === "mobile" ? "Mobile" : "Desktop", exact: true }).click();
  await page.getByRole("button", { name: "Click dots" }).click();
  await page.waitForTimeout(3500);
  const inside = () => page.frames().find((f) => f.name().startsWith("senda-preview:"));
  const width = device === "mobile" ? 390 : 1440;
  /** Colour of the overlay at a fraction of an element of the preview. */
  const dotOn = async (find, fx, fy) => {
    await inside().evaluate((source) => new Function(`return (${source})()`)()?.scrollIntoView({ block: "center", behavior: "instant" }), find.toString());
    await page.waitForTimeout(500);
    const at = await inside().evaluate(([source, x, y]) => {
      const el = new Function(`return (${source})()`)();
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return [r.left + r.width * x, r.top + r.height * y];
    }, [find.toString(), fx, fy]);
    return at && page.evaluate(([x, y, w]) => {
      const c = document.querySelector(".ubx-page canvas");
      return c.getContext("2d").getImageData(Math.round((x * c.width) / w), Math.round((y * c.width) / w), 1, 1).data[3] > 100;
    }, [...at, width]);
  };
  const coverage = async () => (await page.locator(".ubx-coverage").innerText()).replace(/\n/g, " ");
  return { page, inside, dotOn, coverage, outside, context };
}

const addButton = () => [...document.querySelectorAll("button")].find((b) => b.getClientRects().length && /^Add( Contact)?$/.test(b.innerText.trim()));
async function place(clicks, device) {
  const h = await draw(clicks, device);
  check(`${device}: the title is right`, (await h.page.title()) === "SENDA Admin | User Behaviour");
  check(`${device}: the dot is on the same button`, await h.dotOn(addButton, 0.3, 0.6));
  check(`${device}: the dot is on the same row further down`, await h.dotOn(() => [...document.querySelectorAll('button[aria-label^="Actions for"]')].filter((b) => b.getClientRects().length)[12], 0.5, 0.5));

  check(`${device}: clicks in a closed dialog are counted, not drawn`, /1 in dialogs and menus/.test(await h.coverage()), await h.coverage());
  await h.page.getByRole("button", { name: /^Open dialog/ }).click();
  await h.page.waitForTimeout(900);
  check(`${device}: the dialog opens and its dot is on the same field`, await h.dotOn(() => document.querySelector("[role=dialog] #name"), 0.2, 0.5));
  await h.inside().evaluate(() => document.activeElement.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
  await h.page.waitForTimeout(600);
  if (device === "desktop") {
    await h.inside().evaluate((source) => new Function(`return (${source})()`)().querySelectorAll("span").forEach((s) => (s.textContent = "Cancel")), addButton.toString());
    await h.page.waitForTimeout(500);
    check("an element that now says something else is unmatched, not drawn", /1 unmatched/.test(await h.coverage()), await h.coverage());
    await h.page.getByRole("button", { name: /^Add Contact/ }).first().click();
    await h.page.waitForTimeout(300);
    check("choosing it says so plainly", /Not found on the page/.test(await h.page.locator(".ubx-picked").innerText()));
    const refused = await h.inside().evaluate(async () => (await fetch("/api/messaging/sms/send/", { method: "POST", body: "{}" })).status);
    check("the preview refuses to send", refused === 403);
  }
  check(`${device}: nothing left the preview`, !h.outside.length, h.outside.join());
  await h.context.close();
}

try {
  const [d, m] = await Promise.all([record(desktop, false), record(phone, true), others()]);
  await Promise.all([place(d, "desktop"), place(m, "mobile")]);
} finally {
  await browser.close();
  server.httpServer.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
