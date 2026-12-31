// Writes a plain-HTML copy of each public marketing page into dist/, so the page is visible as soon
// as the HTML and CSS arrive instead of after all the JavaScript has downloaded and run.
//
// Runs after `vite build`. It never fails the build: if anything goes wrong the site is left exactly
// as `vite build` produced it (every address served by the normal app shell).
//
// How the pages are served:
//   dist/app.html            the normal app shell (written by vite.config.ts); the hosting fallback
//   dist/index.html          the home page: shell + static copy of "/"
//   dist/pricing.html, ...   shell + static copy of that page
// Each static copy carries a small guard that removes it straight away unless the visitor is on that
// exact address, on one of SENDA's own domains, signed out and reading English. In every other case
// the page boots exactly as before.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const dist = path.join(root, "dist");
const work = path.join(root, "node_modules", ".senda-prerender");

// Keep in step with STOCK_HOSTS in src/contexts/BrandingContext.tsx. A partner's white-label domain
// must never show the SENDA pages, not even for a moment.
const STOCK_HOSTS = ["localhost", "127.0.0.1", "sms.mifumolabs.com", "mifumolabs.com", "www.mifumolabs.com", "sendacopilot.com", "www.sendacopilot.com"];

const BOOT = '<div id="root"><div id="boot" role="status" aria-label="Loading"><i></i></div></div>';
const HOLD_CSS = "<style>#root[data-hold]{position:fixed;inset:0;visibility:hidden;pointer-events:none;overflow:hidden}</style>";

const guard = (route) =>
  "<script>(function(){var p=document.getElementById('prerender'),r=document.getElementById('root'),ok=false;" +
  "try{var h=location.hostname,a=location.pathname.replace(/\\/+$/,'')||'/';" +
  "var l=new URLSearchParams(location.search).get('lang')||localStorage.getItem('language-preference')||localStorage.getItem('language')||'en';" +
  "ok=a===" + JSON.stringify(route) + "&&l!=='sw'&&!localStorage.getItem('access_token')&&(" + JSON.stringify(STOCK_HOSTS) + ".indexOf(h)>=0||/\\.netlify\\.app$/.test(h))}catch(e){}" +
  "if(ok){window.__SENDA_PRERENDERED=true}else{p.parentNode.removeChild(p);r.removeAttribute('data-hold');" +
  "r.innerHTML='<div id=\\\"boot\\\" role=\\\"status\\\" aria-label=\\\"Loading\\\"><i></i></div>'}})()</script>";

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

async function main() {
  const shellPath = path.join(dist, "app.html");
  if (!fs.existsSync(shellPath)) throw new Error("dist/app.html is missing (vite build did not write the app shell)");
  const shell = fs.readFileSync(shellPath, "utf8");
  if (!shell.includes(BOOT)) throw new Error("the app shell no longer contains the expected #root block");

  await build({
    root,
    logLevel: "warn",
    build: { ssr: path.join(root, "scripts", "prerender-entry.tsx"), outDir: work, emptyOutDir: true, copyPublicDir: false },
  });

  // The website pages import a little app code that reads browser storage when loaded.
  const memory = { getItem: () => null, setItem() {}, removeItem() {}, clear() {} };
  globalThis.localStorage = memory;
  globalThis.sessionStorage = memory;
  const entry = await import(pathToFileURL(path.join(work, "prerender-entry.mjs")).href);

  // Render everything first; write only if every page rendered.
  const pages = entry.paths.map((route) => {
    const { html, title } = entry.render(route);
    if (!html || html.length < 2000) throw new Error("empty render for " + route);
    let page = shell.replace(BOOT, HOLD_CSS + '<div id="prerender">' + html + '</div><div id="root" data-hold></div>' + guard(route));
    if (title) page = page.replace(/<title>[^<]*<\/title>/, "<title>" + escapeHtml(title) + "</title>");
    return { route, page };
  });
  for (const { route, page } of pages) {
    const file = route === "/" ? path.join(dist, "index.html") : path.join(dist, route.slice(1) + ".html");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, page);
  }
  console.log("Pre-rendered " + pages.length + " public pages: " + pages.map((p) => p.route).join(", "));
}

main().catch((error) => {
  console.warn("Pre-rendering skipped; the site is unchanged. Reason: " + (error && error.message ? error.message : error));
});
