// The real page in a sealed frame (public/preview/guard.js) with the recorded clicks drawn over it.
// Every click is placed on the element it was made on, by a fraction of that element's size, and placed
// again whenever the page scrolls, resizes or changes. Clicks without a certain place are counted, not drawn.
import { forwardRef, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";

import { cleanRoute, controlsIn, describe, isShown } from "@/lib/behaviour/element";
import { busiest, drawDots, drawHeat, peak, type Spot } from "@/lib/behaviour/heat";
import { labelFrom, loadInterfaceTexts, nameParts } from "@/lib/behaviour/labels";
import { finder, targetKey, type HeatTarget } from "@/lib/behaviour/match";

export interface HeatData {
  route: string;
  totals: { clicks: number; visitors: number; rage: number; dead: number; sessions: number };
  by_device: Record<string, number>;
  covered: number;
  truncated: boolean;
  targets: HeatTarget[];
  /** [target, x, y, clicks, rage, dead] with x and y as a fraction of the element. */
  points: [number, number, number, number, number, number][];
}

export interface Layer {
  key: string;
  role: string;
  clicks: number;
  canOpen: boolean;
}

/** Where the clicks went. The numbers add up to the clicks covered. */
export interface Placement {
  ready: boolean;
  shown: number;
  /** On the page but scrolled away or covered. */
  offscreen: number;
  /** In dialogs and menus that are closed now. */
  closed: number;
  layers: Layer[];
  /** Recorded in the other interface language, where the words cannot be compared. */
  otherLanguage: number;
  /** Made on another kind of screen, where the page is laid out differently. */
  otherDevice: number;
  otherTab: number;
  tabs: string[];
  unmatched: number;
  /** Recorded by the earlier tracker and not certain to belong to anything on the page. */
  historical: number;
  /** Controls in view that nobody clicked. */
  untouched: { label: string; kind: string }[];
  selected: "none" | "shown" | "offscreen" | "closed" | "unmatched";
  hottest: number;
  refused: number;
  route: string;
}

export interface StageHandle {
  openLayer: (key: string) => void;
  closeLayers: () => void;
  showSelected: () => void;
}

interface Props {
  data: HeatData | null;
  route: string;
  width: number;
  height: number;
  mode: "heat" | "dots";
  /** 1 = the busiest spot is red; higher shows quiet places more strongly. */
  intensity: number;
  view: "owner" | "callcenter" | "guest";
  lang: "en" | "sw";
  selected: string;
  showUntouched: boolean;
  title: string;
  onPlaced: (p: Placement) => void;
}

/**
 * Scroll an element into view the way a person could. scrollIntoView would also move areas that
 * cannot be scrolled by hand, and the admin page around the preview.
 */
function reveal(el: Element) {
  const win = el.ownerDocument.defaultView!;
  for (let n = el.parentElement; n; n = n.parentElement) {
    const page = n === el.ownerDocument.scrollingElement;
    if (n.scrollHeight <= n.clientHeight || !(page || /auto|scroll/.test(win.getComputedStyle(n).overflowY))) continue;
    const r = el.getBoundingClientRect();
    const top = page ? 0 : n.getBoundingClientRect().top;
    if (r.top < top || r.bottom > top + n.clientHeight) n.scrollTop += r.top + r.height / 2 - top - n.clientHeight / 2;
  }
}

const layerKey = (t: HeatTarget) => `${t.layer}:${t.opener || t.opener_sel}`;

const HeatStage = forwardRef<StageHandle, Props>(function HeatStage(props, ref) {
  const { route, width, height, view, lang, title } = props;
  const frame = useRef<HTMLIFrameElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  latest.current = props;
  const [scale, setScale] = useState(0.5);
  const placed = useRef<(Element | null)[]>([]);
  const openers = useRef(new Map<string, Element>()); // what opens each closed dialog or menu
  const dirty = useRef(true); // the page changed: find the elements again
  const queued = useRef(0);
  const scaleTop = useRef([0, 0]); // clicks in the busiest spot, and its density

  // Fit the page into the space there is; never larger than life.
  useLayoutEffect(() => {
    const fit = () => {
      const el = box.current;
      if (el) setScale(Math.min(1, el.clientWidth / width, Math.max(420, window.innerHeight - 210) / height));
    };
    fit();
    const seen = new ResizeObserver(fit);
    if (box.current) seen.observe(box.current);
    window.addEventListener("resize", fit);
    return () => {
      seen.disconnect();
      window.removeEventListener("resize", fit);
    };
  }, [width, height]);

  const draw = useCallback(() => {
    queued.current = 0;
    const { data, mode, intensity, selected, showUntouched, onPlaced } = latest.current;
    const win = frame.current?.contentWindow as (Window & { __SENDA_PREVIEW?: { refused: number } }) | null;
    const doc = frame.current?.contentDocument;
    const board = canvas.current;
    if (!board || !win || !doc?.body || !win.__SENDA_PREVIEW) return;
    const ratio = Math.min(2, scale * (window.devicePixelRatio || 1));
    if (board.width !== Math.round(width * ratio) || board.height !== Math.round(height * ratio)) {
      board.width = Math.round(width * ratio);
      board.height = Math.round(height * ratio);
    }
    const targets = data?.targets ?? [];
    const moved = dirty.current;
    if (moved) {
      const find = finder(doc, lang);
      placed.current = targets.map(find);
      openers.current = new Map();
      for (const t of targets) {
        if (!t.layer || openers.current.has(layerKey(t))) continue;
        const i = targets.findIndex((o) => o.id === t.opener && o.selector === t.opener_sel && placed.current[targets.indexOf(o)]);
        if (i >= 0) openers.current.set(layerKey(t), placed.current[i]!);
      }
      dirty.current = false;
    }
    const at = placed.current;
    const tab = new URLSearchParams(win.location.search).get("tab") || "";
    const out: Placement = {
      ready: !!doc.querySelector("#root > :not(#boot)"), shown: 0, offscreen: 0, closed: 0, layers: [], otherLanguage: 0, otherDevice: 0, otherTab: 0,
      tabs: [], unmatched: 0, historical: 0, untouched: [], selected: selected ? "unmatched" : "none", hottest: 0,
      refused: win.__SENDA_PREVIEW.refused, route: win.location.pathname,
    };
    const kind = width < 768 ? "mobile" : width < 1024 ? "tablet" : "desktop";
    const all: Spot[] = []; // every placed click, scrolled away or not, so colours do not change while scrolling
    const spots: Spot[] = [];
    const layers = new Map<string, Layer>();
    const tabs = new Set<string>();
    const open = new Map<string, boolean>();
    /** Menus that slide in stay in the page while they are away. */
    const isOpen = (role: string) => {
      if (!open.has(role)) {
        open.set(role, [...doc.querySelectorAll(`[role="${CSS.escape(role)}"]`)].some((e) => {
          const r = e.getBoundingClientRect();
          return isShown(e) && r.right > 0 && r.bottom > 0 && r.left < width && r.top < height;
        }));
      }
      return open.get(role);
    };
    const rects = new Map<Element, DOMRect>();
    // Someone followed a link in the preview, or the app sent them on: these clicks belong to another page.
    const here = cleanRoute(win.location.pathname) === cleanRoute(route);
    for (const [i, fx, fy, n, rage, dead] of here ? (data?.points ?? []) : []) {
      const t = targets[i];
      const el = at[i];
      const mine = !!selected && targetKey(t) === selected;
      if (!el) {
        if (t.version >= 2 && t.device && t.device !== "unknown" && t.device !== kind) out.otherDevice += n;
        else if (t.layer && !isOpen(t.layer)) {
          const key = layerKey(t);
          const layer = layers.get(key) ?? { key, role: t.layer, clicks: 0, canOpen: openers.current.has(key) };
          layer.clicks += n;
          layers.set(key, layer);
          out.closed += n;
          if (mine) out.selected = "closed";
        } else if (t.version < 2) out.historical += n;
        else if (t.tab !== tab) {
          out.otherTab += n;
          if (t.tab) tabs.add(t.tab);
        } else if (t.lang && t.lang !== lang) out.otherLanguage += n;
        else out.unmatched += n;
        continue;
      }
      let r = rects.get(el);
      if (!r) rects.set(el, (r = el.getBoundingClientRect()));
      const spot = { x: r.left + fx * r.width, y: r.top + fy * r.height, n, rage, dead };
      all.push(spot);
      const inside = spot.x >= 0 && spot.y >= 0 && spot.x < width && spot.y < height;
      // A point on the very edge belongs to the neighbour as far as the browser is concerned.
      const px = Math.min(Math.max(spot.x, r.left + 1), r.right - 1);
      const py = Math.min(Math.max(spot.y, r.top + 1), r.bottom - 1);
      const hit = inside ? doc.elementFromPoint(px, py) : null;
      const visible = !!hit && (el.contains(hit) || hit.contains(el) || getComputedStyle(el).pointerEvents === "none");
      if (visible) {
        spots.push(spot);
        out.shown += n;
      } else out.offscreen += n;
      if (mine) out.selected = visible || out.selected === "shown" ? "shown" : "offscreen";
    }
    out.layers = [...layers.values()].sort((a, b) => b.clicks - a.clicks);
    out.tabs = [...tabs];
    const radius = width < 600 ? 18 : 24;
    if (moved) scaleTop.current = [busiest(all, radius), peak(all, radius)];
    out.hottest = scaleTop.current[0];
    if (mode === "heat") drawHeat(board, spots, radius, Math.max(scaleTop.current[1], 3) / intensity, width, height);
    else drawDots(board, spots, ratio, scale);

    const g = board.getContext("2d")!;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (data && here) {
      const clicked = new Set(at.filter(Boolean));
      const quiet = controlsIn(doc).filter((e) => !clicked.has(e) && isShown(e));
      out.untouched = quiet.map((e) => ({ label: labelFrom(nameParts(e)), kind: describe(e).id.split(/[:~]/)[0] })).filter((u) => u.label);
      if (showUntouched) {
        g.strokeStyle = "#64748b";
        g.lineWidth = 1.5 / scale;
        g.setLineDash([5 / scale, 4 / scale]);
        for (const e of quiet) {
          const r = e.getBoundingClientRect();
          const hit = doc.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          if (hit && (e.contains(hit) || hit.contains(e))) g.strokeRect(r.left, r.top, r.width, r.height);
        }
        g.setLineDash([]);
      }
    }
    if (selected && here) {
      g.lineWidth = 3 / scale;
      g.strokeStyle = "#0f172a";
      const marked = new Set(targets.map((t, i) => (targetKey(t) === selected ? at[i] : null)).filter((e): e is Element => !!e));
      for (const e of marked) {
        const r = e.getBoundingClientRect();
        g.strokeRect(r.left - 3, r.top - 3, r.width + 6, r.height + 6);
      }
    }
    onPlaced(out);
  }, [width, height, scale, lang, route]);

  // The page inside keeps calling the same function, whatever size it is shown at by then.
  const drawNow = useRef(draw);
  drawNow.current = draw;
  const redraw = useCallback((again = false) => {
    if (again) dirty.current = true;
    if (!queued.current) queued.current = requestAnimationFrame(() => drawNow.current());
  }, []);

  useEffect(() => redraw(true), [props.data, draw, redraw]);
  useEffect(() => redraw(), [props.mode, props.intensity, props.selected, props.showUntouched, redraw]);
  useEffect(() => {
    void loadInterfaceTexts().then(() => redraw(true));
    return () => {
      cancelAnimationFrame(queued.current);
      queued.current = 0;
    };
  }, [redraw]);

  // Follow the page: scrolling only moves things, a change in the page can replace them.
  const follow = useCallback(() => {
    const win = frame.current?.contentWindow as (Window & typeof globalThis) | null;
    const doc = frame.current?.contentDocument;
    if (!win || !doc?.documentElement) return;
    const moved = () => redraw();
    const changed = () => redraw(true);
    doc.addEventListener("scroll", moved, { capture: true, passive: true });
    win.addEventListener("resize", changed);
    for (const e of ["transitionend", "animationend", "load"]) doc.addEventListener(e, changed, true);
    new win.MutationObserver(changed).observe(doc.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "data-state", "aria-hidden"] });
    void doc.fonts?.ready.then(changed);
    changed();
  }, [redraw]);

  const press = (el: Element) => {
    const win = frame.current!.contentWindow as Window & typeof globalThis;
    reveal(el);
    const r = el.getBoundingClientRect();
    const at = { bubbles: true, cancelable: true, composed: true, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, view: win };
    el.dispatchEvent(new win.PointerEvent("pointerdown", { ...at, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new win.MouseEvent("mousedown", at));
    el.dispatchEvent(new win.PointerEvent("pointerup", { ...at, pointerType: "mouse", isPrimary: true }));
    el.dispatchEvent(new win.MouseEvent("mouseup", at));
    (el as HTMLElement).click?.();
  };

  useImperativeHandle(ref, () => ({
    /** Open the dialog or menu the way it was opened when it was used: by its button. */
    openLayer(key) {
      const el = openers.current.get(key);
      if (el) press(el);
    },
    closeLayers() {
      const win = frame.current?.contentWindow as (Window & typeof globalThis) | null;
      win?.document.activeElement?.dispatchEvent(new win.KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    },
    showSelected() {
      const { data, selected } = latest.current;
      const i = data?.targets.findIndex((t, n) => targetKey(t) === selected && !!placed.current[n]) ?? -1;
      const el = placed.current[i];
      if (el) reveal(el);
      redraw();
    },
  }));

  return (
    <div ref={box} className="ubx-stage">
      <div className="ubx-page" style={{ width: width * scale, height: height * scale }}>
        <iframe
          ref={frame}
          key={`${route}|${view}|${lang}`}
          name={`senda-preview:${view}:${lang}`}
          src={route}
          title={title}
          sandbox="allow-scripts allow-same-origin allow-forms"
          allow="camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'"
          onLoad={follow}
          style={{ width, height, transform: `scale(${scale})` }}
        />
        <canvas ref={canvas} aria-hidden="true" />
      </div>
    </div>
  );
});

export default HeatStage;
