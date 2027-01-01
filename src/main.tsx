import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { previewState, wantsPreview } from "./utils/previewMode";

const rootEl = document.getElementById("root")!;
const preview = previewState();
if (preview) void import("./preview/samples").then((m) => preview.ready(m.answer));
// A preview frame that could not be cut off from the real account must not start at all.
if (preview || !wantsPreview()) createRoot(rootEl).render(<App />);

// Public pages are also built as plain HTML (scripts/prerender.mjs), so a visitor sees the page as
// soon as the HTML and CSS arrive. While that static copy is on screen the real app mounts next to
// it, hidden (index.html marks #root with data-hold). As soon as the real page is mounted (or the
// app moves to another address, or after a safety timeout) the static copy is removed and the app
// is shown in its place.
if (rootEl.hasAttribute("data-hold")) {
  const w = window as { __SENDA_PRERENDERED?: boolean };
  const startPath = window.location.pathname;
  let done = false;
  const swap = () => {
    if (done) return;
    done = true;
    window.clearInterval(watch);
    window.clearTimeout(limit);
    document.getElementById("prerender")?.remove();
    rootEl.removeAttribute("data-hold");
    w.__SENDA_PRERENDERED = false;
  };
  const watch = window.setInterval(() => {
    if (window.location.pathname !== startPath) swap();
  }, 150);
  const limit = window.setTimeout(swap, 10000);
  window.addEventListener("senda:page-ready", () => window.requestAnimationFrame(swap), { once: true });
}
