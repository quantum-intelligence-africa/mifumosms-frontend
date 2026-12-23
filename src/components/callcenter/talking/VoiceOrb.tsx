// The animated voice orb at the centre of the talking screen. Hand-drawn on a 2D canvas:
// three organic layers whose radii are modulated by slow sine fields plus the REAL audio
// level of whoever is speaking (from useCallAudio) — never a fabricated waveform.
//
// Colours come from the product's own design tokens (--primary / -light / -dark), read from
// the live stylesheet so light and dark themes both look native. Drawing pauses when the tab
// is hidden, and prefers-reduced-motion collapses the animation to a calm level-driven glow.
import { useEffect, useRef } from "react";
import type { CallAudioLevels } from "./useCallAudio";

export type OrbState = "connecting" | "idle" | "listening" | "speaking" | "held" | "reconnecting";

interface Props {
  state: OrbState;
  muted: boolean;
  levelsRef: React.MutableRefObject<CallAudioLevels>;
  /** CSS pixel diameter of the drawing area (the canvas handles devicePixelRatio itself). */
  size: number;
}

interface Brand {
  primary: string;
  light: string;
  dark: string;
}

function readBrand(): Brand {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string, fallback: string) => (css.getPropertyValue(name).trim() || fallback);
  return {
    primary: v("--primary", "216 91% 45%"),
    light: v("--primary-light", "216 85% 56%"),
    dark: v("--primary-dark", "216 92% 37%"),
  };
}

const hsla = (triplet: string, alpha: number) => `hsla(${triplet.split(" ").join(", ")}, ${alpha})`;

/** Per-state look: motion speed, how much the audio level inflates the orb, overall alpha. */
const LOOK: Record<OrbState, { speed: number; inflate: number; alpha: number; breath: number }> = {
  connecting: { speed: 0.45, inflate: 0.00, alpha: 0.55, breath: 0.050 },
  idle: { speed: 0.30, inflate: 0.10, alpha: 0.85, breath: 0.030 },
  listening: { speed: 0.55, inflate: 0.30, alpha: 1.00, breath: 0.015 },
  speaking: { speed: 0.80, inflate: 0.26, alpha: 1.00, breath: 0.015 },
  held: { speed: 0.08, inflate: 0.00, alpha: 0.35, breath: 0.012 },
  reconnecting: { speed: 0.20, inflate: 0.00, alpha: 0.45, breath: 0.080 },
};

export function VoiceOrb({ state, muted, levelsRef, size }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stateRef = useRef(state);
  const mutedRef = useRef(muted);
  stateRef.current = state;
  mutedRef.current = muted;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    ctx.scale(dpr, dpr);

    let brand = readBrand();
    const themeWatch = new MutationObserver(() => { brand = readBrand(); });
    themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const centre = size / 2;
    const base = size * 0.30;
    let raf = 0;
    let running = true;
    // Smoothed display values so state changes glide instead of snapping.
    let shownLevel = 0;
    let shownAlpha = LOOK[stateRef.current].alpha;

    const blob = (t: number, layer: number, radius: number, alpha: number, triplet: string) => {
      const points = 96;
      ctx.beginPath();
      for (let i = 0; i <= points; i++) {
        const a = (i / points) * Math.PI * 2;
        // Two slow sine fields per layer give the organic, non-repeating edge.
        const wobble = reduced ? 0 : (
          Math.sin(a * 3 + t * (0.7 + layer * 0.23) + layer * 2.1) * 0.045 +
          Math.sin(a * 5 - t * (0.52 + layer * 0.17) + layer * 4.2) * 0.03
        );
        const r = radius * (1 + wobble);
        const x = centre + Math.cos(a) * r;
        const y = centre + Math.sin(a) * r;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      const g = ctx.createRadialGradient(centre, centre, radius * 0.1, centre, centre, radius * 1.05);
      g.addColorStop(0, hsla(brand.light, alpha * 0.95));
      g.addColorStop(0.65, hsla(triplet, alpha * 0.55));
      g.addColorStop(1, hsla(triplet, 0));
      ctx.fillStyle = g;
      ctx.fill();
    };

    const draw = (now: number) => {
      if (!running) return;
      const look = LOOK[stateRef.current];
      const t = (now / 1000) * look.speed * (reduced ? 0.3 : 1);
      const lv = levelsRef.current;
      const level = stateRef.current === "speaking" ? lv.local : stateRef.current === "listening" ? lv.remote : Math.max(lv.local, lv.remote);
      // glide towards targets
      shownLevel += ((level * look.inflate) - shownLevel) * 0.18;
      shownAlpha += (look.alpha - shownAlpha) * 0.08;

      ctx.clearRect(0, 0, size, size);
      ctx.globalAlpha = mutedRef.current && stateRef.current !== "listening" ? shownAlpha * 0.75 : shownAlpha;
      ctx.globalCompositeOperation = "lighter";

      const breath = reduced ? 0 : Math.sin(now / 1900) * look.breath;
      const r = base * (1 + breath + shownLevel);

      // Soft outer halo that swells with the voice.
      const halo = ctx.createRadialGradient(centre, centre, r * 0.5, centre, centre, r * 1.75 + shownLevel * size * 0.12);
      halo.addColorStop(0, hsla(brand.primary, 0.16));
      halo.addColorStop(1, hsla(brand.primary, 0));
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, size, size);

      blob(t, 0, r * 1.06, 0.50, brand.dark);
      blob(-t * 0.8, 1, r * 0.96, 0.55, brand.primary);
      blob(t * 1.25, 2, r * 0.82, 0.70, brand.light);

      // Bright core — the "alive" centre; pulses hardest while this side is speaking.
      const coreR = r * (0.34 + (stateRef.current === "speaking" ? shownLevel * 0.9 : shownLevel * 0.45));
      const core = ctx.createRadialGradient(centre, centre, 0, centre, centre, coreR);
      core.addColorStop(0, "hsla(0, 0%, 100%, 0.9)");
      core.addColorStop(0.35, hsla(brand.light, 0.85));
      core.addColorStop(1, hsla(brand.light, 0));
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(centre, centre, coreR, 0, Math.PI * 2);
      ctx.fill();

      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };

    const onVisibility = () => {
      if (document.hidden) {
        running = false;
        cancelAnimationFrame(raf);
      } else if (!running) {
        running = true;
        raf = requestAnimationFrame(draw);
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    raf = requestAnimationFrame(draw);

    return () => {
      running = false;
      cancelAnimationFrame(raf);
      document.removeEventListener("visibilitychange", onVisibility);
      themeWatch.disconnect();
    };
  }, [size, levelsRef]);

  return <canvas ref={canvasRef} style={{ width: size, height: size }} aria-hidden="true" />;
}
