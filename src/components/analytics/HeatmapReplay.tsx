// Click heatmap "replay": overlays recorded clicks onto a live, scaled iframe
// of the real app at a chosen screen + device size. Each click is re-placed on
// its element via the stable CSS `sel` + element-relative `ex/ey`, so clicks
// line up at any viewport; clicks with no findable element fall back to the
// viewport fraction. The iframe loads with ?preview=1, which disables the
// tracker and floating overlays. Nothing here is sent anywhere.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Flame, CircleDot, MousePointerClick, Loader2, AlertTriangle } from "lucide-react";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { appLanguage } from "@/utils/appLocale";
import { loadHeatmapReplay, type HeatmapReplay as HeatmapReplayData, type RangeKey } from "@/lib/behaviourApi";

const tx = (en: string, sw: string) => (appLanguage() === "sw" ? sw : en);

type DeviceId = "mobile" | "tablet" | "desktop";
const DEVICES: { id: DeviceId; label: [string, string]; w: number; h: number }[] = [
  { id: "mobile", label: ["Phone", "Simu"], w: 390, h: 844 },
  { id: "tablet", label: ["Tablet", "Tableti"], w: 820, h: 1180 },
  { id: "desktop", label: ["Desktop", "Kompyuta"], w: 1440, h: 900 },
];
const STAGE_MAX_H = 560;

// ---- simpleheat-style canvas renderer (no dependency) ----------------------
let _gradient: Uint8ClampedArray | null = null;
function heatGradient(): Uint8ClampedArray {
  if (_gradient) return _gradient;
  const c = document.createElement("canvas");
  c.width = 1;
  c.height = 256;
  const g = c.getContext("2d");
  if (!g) return new Uint8ClampedArray(1024);
  const lg = g.createLinearGradient(0, 0, 0, 256);
  lg.addColorStop(0.0, "rgba(0,0,255,0)");
  lg.addColorStop(0.2, "#1d4ed8");
  lg.addColorStop(0.45, "#06b6d4");
  lg.addColorStop(0.65, "#22c55e");
  lg.addColorStop(0.85, "#eab308");
  lg.addColorStop(1.0, "#ef4444");
  g.fillStyle = lg;
  g.fillRect(0, 0, 1, 256);
  _gradient = g.getImageData(0, 0, 1, 256).data;
  return _gradient;
}

interface Pt {
  x: number;
  y: number;
  w: number;
  dead: boolean;
  rage: boolean;
}

function paintHeat(canvas: HTMLCanvasElement, pts: Pt[], radius: number, maxWeight: number) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const p of pts) {
    const w = Math.min(Math.max(p.w / maxWeight, 0.05), 1);
    ctx.globalAlpha = w;
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, radius);
    g.addColorStop(0, "rgba(0,0,0,1)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (!pts.length) return;
  const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = img.data;
  const grad = heatGradient();
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a === 0) continue;
    const off = a * 4;
    d[i] = grad[off];
    d[i + 1] = grad[off + 1];
    d[i + 2] = grad[off + 2];
  }
  ctx.putImageData(img, 0, 0);
}

function paintDots(canvas: HTMLCanvasElement, pts: Pt[]) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  for (const p of pts) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.rage ? 6 : 4, 0, Math.PI * 2);
    ctx.fillStyle = p.rage ? "rgba(239,68,68,.8)" : p.dead ? "rgba(249,115,22,.8)" : "rgba(37,99,235,.6)";
    ctx.fill();
  }
}

export default function HeatmapReplay({ range }: { range: RangeKey }) {
  const [device, setDevice] = useState<DeviceId>("desktop");
  const [path, setPath] = useState<string>("");
  const [mode, setMode] = useState<"heat" | "dots">("heat");
  const [data, setData] = useState<HeatmapReplayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [scale, setScale] = useState(1);
  const [hiddenCount, setHiddenCount] = useState(0);

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scaleRef = useRef(1);

  const frame = useMemo(() => DEVICES.find((d) => d.id === device) || DEVICES[2], [device]);

  // Load points whenever range / path / device changes.
  useEffect(() => {
    let alive = true;
    setLoading(true);
    loadHeatmapReplay(range, { path: path || undefined, device })
      .then((d) => {
        if (alive) setData(d);
      })
      .catch(() => {
        if (alive) setData(null);
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [range, path, device]);

  // Auto-pick the busiest screen once we know the paths.
  useEffect(() => {
    if (!path && data?.by_path?.length) setPath(data.by_path[0].path);
  }, [data, path]);

  // Fit the frame into the available width + max height.
  useEffect(() => {
    const el = stageWrapRef.current;
    if (!el) return;
    const recompute = () => {
      const availW = el.clientWidth || frame.w;
      const s = Math.min(availW / frame.w, STAGE_MAX_H / frame.h, 1);
      scaleRef.current = s;
      setScale(s);
    };
    recompute();
    const ro = new ResizeObserver(recompute);
    ro.observe(el);
    return () => ro.disconnect();
  }, [frame]);

  const draw = useCallback(() => {
    const iframe = iframeRef.current;
    const canvas = canvasRef.current;
    if (!iframe || !canvas || !data) return;
    const s = scaleRef.current;
    const cw = Math.max(1, Math.round(frame.w * s));
    const ch = Math.max(1, Math.round(frame.h * s));
    if (canvas.width !== cw) canvas.width = cw;
    if (canvas.height !== ch) canvas.height = ch;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    let doc: Document | null = null;
    try {
      doc = iframe.contentDocument;
    } catch {
      doc = null;
    }

    const pts: Pt[] = [];
    let hidden = 0;
    for (const p of data.points) {
      let px: number | null = null;
      let py: number | null = null;
      if (doc && p.sel) {
        let el: Element | null = null;
        try {
          el = doc.querySelector(p.sel);
        } catch {
          el = null;
        }
        if (el) {
          const r = el.getBoundingClientRect();
          const onScreen = r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < frame.h && r.left < frame.w;
          if (onScreen) {
            const ex = p.ex == null ? 0.5 : p.ex;
            const ey = p.ey == null ? 0.5 : p.ey;
            const cx = r.left + r.width * ex;
            const cy = r.top + r.height * ey;
            let vis = true;
            try {
              const hit = doc.elementFromPoint(cx, cy);
              vis = !!hit && (hit === el || el.contains(hit) || hit.contains(el));
            } catch {
              vis = true;
            }
            if (vis) {
              px = cx * s;
              py = cy * s;
            } else {
              hidden++;
            }
          } else {
            hidden++;
          }
        } else if (p.vx != null && p.vy != null) {
          px = p.vx * frame.w * s;
          py = p.vy * frame.h * s;
        }
      } else if (p.vx != null && p.vy != null) {
        px = p.vx * frame.w * s;
        py = p.vy * frame.h * s;
      }
      if (px != null && py != null) {
        pts.push({ x: px, y: py, w: p.rage ? 3 : 1, dead: !!p.dead, rage: !!p.rage });
      }
    }
    setHiddenCount(hidden);

    if (mode === "heat") {
      const maxW = Math.min(Math.max(pts.length / 25, 2), 40);
      paintHeat(canvas, pts, device === "mobile" ? 18 : 22, maxW);
    } else {
      paintDots(canvas, pts);
    }
  }, [data, mode, frame, device]);

  // Redraw on load + on a light interval (catches iframe scroll / reflow).
  useEffect(() => {
    if (!path || !data) return;
    draw();
    const id = window.setInterval(draw, 600);
    return () => window.clearInterval(id);
  }, [path, data, scale, draw]);

  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const totals = data?.totals;
  const stageW = Math.round(frame.w * scale);
  const stageH = Math.round(frame.h * scale);

  const deviceCount = (id: DeviceId) => data?.by_device?.find((d) => d.device === id)?.clicks ?? 0;

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-1">
          {DEVICES.map((d) => (
            <Button
              key={d.id}
              variant={device === d.id ? "default" : "outline"}
              size="sm"
              className="h-8 text-xs"
              onClick={() => setDevice(d.id)}
            >
              {tx(d.label[0], d.label[1])} <span className="opacity-60 ml-1">{d.w}×{d.h}</span>
            </Button>
          ))}
        </div>
        <Select value={path || "__none__"} onValueChange={(v) => setPath(v === "__none__" ? "" : v)}>
          <SelectTrigger className="h-8 w-56 text-xs">
            <SelectValue placeholder={tx("Choose a screen", "Chagua skrini")} />
          </SelectTrigger>
          <SelectContent>
            {(data?.by_path || []).map((p) => (
              <SelectItem key={p.path} value={p.path} className="text-xs">
                {p.path} ({p.clicks})
              </SelectItem>
            ))}
            {!data?.by_path?.length && (
              <SelectItem value="__none__" disabled className="text-xs">
                {tx("No recorded clicks", "Hakuna mibonyezo")}
              </SelectItem>
            )}
          </SelectContent>
        </Select>
        <div className="flex gap-1">
          <Button variant={mode === "heat" ? "default" : "outline"} size="sm" className="h-8 text-xs" onClick={() => setMode("heat")}>
            <Flame className="w-3.5 h-3.5 mr-1" /> {tx("Heatmap", "Ramani-joto")}
          </Button>
          <Button variant={mode === "dots" ? "default" : "outline"} size="sm" className="h-8 text-xs" onClick={() => setMode("dots")}>
            <CircleDot className="w-3.5 h-3.5 mr-1" /> {tx("Dots", "Nukta")}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[1fr_300px] gap-3">
        {/* Stage */}
        <Card className="glass border-0">
          <CardContent className="p-3">
            {loading && !data ? (
              <div className="flex items-center justify-center py-16 text-text-subtle">
                <Loader2 className="w-6 h-6 animate-spin" />
              </div>
            ) : !path ? (
              <div className="text-sm text-text-subtle py-16 text-center">
                {tx("Pick a screen above to replay its clicks.", "Chagua skrini juu ili kuona mibonyezo yake.")}
              </div>
            ) : (
              <div ref={stageWrapRef} className="w-full flex flex-col items-center">
                <div
                  className="relative rounded-lg overflow-hidden border border-border-subtle bg-white"
                  style={{ width: stageW, height: stageH }}
                >
                  <iframe
                    key={path}
                    ref={iframeRef}
                    title="preview"
                    src={`${origin}${path}?preview=1`}
                    onLoad={draw}
                    style={{
                      width: frame.w,
                      height: frame.h,
                      border: "0",
                      transform: `scale(${scale})`,
                      transformOrigin: "top left",
                    }}
                  />
                  <canvas
                    ref={canvasRef}
                    style={{ position: "absolute", inset: 0, width: stageW, height: stageH, pointerEvents: "none" }}
                  />
                </div>
                {hiddenCount > 0 && (
                  <div className="text-[11px] text-text-subtle mt-2 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    {hiddenCount} {tx("hidden (scroll the panel to see them)", "zimefichika (sogeza paneli kuziona)")}
                  </div>
                )}
                <div className="text-[11px] text-text-subtle mt-1">
                  {tx("Your clicks here are not counted.", "Mibonyezo yako hapa haihesabiwi.")}
                </div>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Side panel */}
        <div className="space-y-3">
          <Card className="glass border-0">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm">{tx("Totals", "Jumla")}</CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0 grid grid-cols-2 gap-2 text-xs">
              <Totals label={tx("Clicks", "Mibonyezo")} value={totals?.clicks ?? 0} />
              <Totals label={tx("Visitors", "Wageni")} value={totals?.visitors ?? 0} />
              <Totals label={tx("Rage", "Hasira")} value={totals?.rage ?? 0} tone="rage" />
              <Totals label={tx("Dead", "Bure")} value={totals?.dead ?? 0} tone="dead" />
            </CardContent>
          </Card>
          <Card className="glass border-0">
            <CardHeader className="pb-2">
              <CardTitle className="text-sm flex items-center gap-1">
                <MousePointerClick className="w-4 h-4" /> {tx("Most clicked", "Vinavyoguswa zaidi")}
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3 pt-0">
              {data?.labels?.length ? (
                <ul className="space-y-1.5">
                  {data.labels.map((l, i) => (
                    <li key={i} className="flex items-start justify-between gap-2 text-xs border-b border-border-subtle/50 pb-1.5">
                      <span className="truncate" title={l.label}>
                        {l.label || "(—)"}
                        {l.rage > 0 && <span className="ml-1 text-red-500">· {tx("rage", "hasira")} {l.rage}</span>}
                        {l.dead > 0 && <span className="ml-1 text-orange-500">· {tx("dead", "bure")} {l.dead}</span>}
                      </span>
                      <span className="font-semibold whitespace-nowrap">
                        {l.clicks}
                        <span className="text-text-subtle font-normal"> · {l.visitors} {tx("ppl", "watu")}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="text-xs text-text-subtle py-4 text-center">{tx("No clicks yet.", "Hakuna mibonyezo bado.")}</div>
              )}
              <div className="mt-2 flex items-center gap-3 text-[10px] text-text-subtle">
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500" /> {tx("Less", "Kidogo")}</span>
                <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500" /> {tx("More", "Zaidi")}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}

function Totals({ label, value, tone }: { label: string; value: number; tone?: "rage" | "dead" }) {
  const color = tone === "rage" ? "text-red-500" : tone === "dead" ? "text-orange-500" : "text-foreground";
  return (
    <div className="rounded-lg bg-muted/40 p-2">
      <div className="text-text-subtle text-[11px]">{label}</div>
      <div className={`text-lg font-bold ${color}`}>{(value ?? 0).toLocaleString()}</div>
    </div>
  );
}
