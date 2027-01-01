// Draws clicks on a canvas: a density map (blue, green, yellow, red) or one dot per spot.
export interface Spot {
  x: number;
  y: number;
  /** Clicks on this spot. */
  n: number;
  rage: number;
  dead: number;
}

export const DOT = { normal: "#2563eb", dead: "#f97316", rage: "#dc2626" };
export const HEAT_STOPS: [number, string][] = [
  [0, "rgba(37,99,235,0)"],
  [0.2, "#2563eb"],
  [0.45, "#06b6d4"],
  [0.62, "#22c55e"],
  [0.8, "#facc15"],
  [1, "#dc2626"],
];

let palette: Uint8ClampedArray | null = null;
function colours(): Uint8ClampedArray {
  if (palette) return palette;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 1;
  const g = c.getContext("2d")!;
  const line = g.createLinearGradient(0, 0, 256, 0);
  for (const [at, colour] of HEAT_STOPS) line.addColorStop(at, colour);
  g.fillStyle = line;
  g.fillRect(0, 0, 256, 1);
  return (palette = g.getImageData(0, 0, 256, 1).data);
}

/** Clicks around the busiest spot: what the red end of the scale stands for. */
export function busiest(spots: Spot[], radius: number): number {
  const cells = new Map<string, number>();
  let top = 0;
  for (const s of spots) {
    const key = `${Math.round(s.x / radius)}:${Math.round(s.y / radius)}`;
    const n = (cells.get(key) ?? 0) + s.n;
    cells.set(key, n);
    if (n > top) top = n;
  }
  return top;
}

const CELL = 3; // page pixels per cell; the picture is smoothed when it is enlarged

interface Density {
  cells: Float32Array;
  cols: number;
  rows: number;
  top: number;
}

/** Adds up every click with a soft edge. Plain sums, so thousands of single clicks count as what they are. */
function density(spots: Spot[], radius: number, left: number, top: number, width: number, height: number): Density {
  const cols = Math.ceil(width / CELL) + 1;
  const rows = Math.ceil(height / CELL) + 1;
  const cells = new Float32Array(cols * rows);
  const r = Math.ceil(radius / CELL);
  const soft: [number, number, number][] = [];
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
    const d = Math.hypot(x, y) / r;
    if (d < 1) soft.push([x, y, (1 - d * d) ** 2]);
  }
  let max = 0;
  for (const s of spots) {
    const cx = Math.round((s.x - left) / CELL);
    const cy = Math.round((s.y - top) / CELL);
    for (const [dx, dy, part] of soft) {
      const x = cx + dx;
      const y = cy + dy;
      if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
      const v = (cells[y * cols + x] += part * s.n);
      if (v > max) max = v;
    }
  }
  return { cells, cols, rows, top: max };
}

/** The highest density anywhere on the page, scrolled away or not, so colours keep their meaning while scrolling. */
export function peak(spots: Spot[], radius: number): number {
  if (!spots.length) return 0;
  let [l, t, r, b] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of spots) {
    l = Math.min(l, s.x);
    t = Math.min(t, s.y);
    r = Math.max(r, s.x);
    b = Math.max(b, s.y);
  }
  return density(spots, radius, l - radius, t - radius, Math.min(r - l, 6000) + radius * 2, Math.min(b - t, 12000) + radius * 2).top;
}

/** `full` is the density that is drawn red. */
export function drawHeat(canvas: HTMLCanvasElement, spots: Spot[], radius: number, full: number, width: number, height: number) {
  const g = canvas.getContext("2d")!;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.clearRect(0, 0, canvas.width, canvas.height);
  if (!spots.length) return;
  const map = density(spots, radius, 0, 0, width, height);
  const small = document.createElement("canvas");
  small.width = map.cols;
  small.height = map.rows;
  const s = small.getContext("2d")!;
  const image = s.createImageData(map.cols, map.rows);
  const p = colours();
  for (let i = 0; i < map.cells.length; i++) {
    const v = map.cells[i];
    if (!v) continue;
    // A single click next to a busy spot stays visible; the order of the colours is unchanged.
    const c = Math.round(255 * Math.min(1, v / full) ** 0.6) * 4;
    image.data.set([p[c], p[c + 1], p[c + 2], Math.min(185, p[c + 3])], i * 4); // the page stays readable underneath
  }
  s.putImageData(image, 0, 0);
  const k = canvas.width / width;
  g.imageSmoothingQuality = "high";
  g.drawImage(small, (-CELL / 2) * k, (-CELL / 2) * k, map.cols * CELL * k, map.rows * CELL * k);
}

export function drawDots(canvas: HTMLCanvasElement, spots: Spot[], ratio: number, scale: number) {
  const g = canvas.getContext("2d")!;
  g.setTransform(ratio, 0, 0, ratio, 0, 0);
  g.clearRect(0, 0, canvas.width / ratio, canvas.height / ratio);
  const base = 4.5 / scale; // the same size on screen however small the page is shown
  const dot = (s: Spot, colour: string, n: number) => {
    g.beginPath();
    g.arc(s.x, s.y, base + (Math.min(Math.log2(n), 5) * 1.1) / scale, 0, 7);
    g.fillStyle = colour;
    g.globalAlpha = 0.72;
    g.fill();
    g.globalAlpha = 1;
    g.lineWidth = 1 / scale;
    g.strokeStyle = "#fff";
    g.stroke();
  };
  // Problems are drawn last, so they are never hidden under ordinary clicks.
  for (const s of spots) if (s.n > s.rage + s.dead) dot(s, DOT.normal, s.n - s.rage - s.dead);
  for (const s of spots) if (s.dead) dot(s, DOT.dead, s.dead);
  for (const s of spots) if (s.rage) dot(s, DOT.rage, s.rage);
}
