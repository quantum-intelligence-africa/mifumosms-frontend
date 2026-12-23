// Real audio levels for the live call, for visualization only.
//
// Sources, in order of what is technically reachable:
//  - LiveKit line: the actual microphone track and the caller's subscribed track(s), via getCallAudio().
//  - Carrier softphone: its SDK keeps its streams private, but it (like LiveKit's track.attach) plays the
//    far side through an <audio> element whose srcObject is a MediaStream — those are analysed when found.
//
// Levels are written into a mutable ref at animation rate, never into React state: the orb reads the ref
// inside its own draw loop, so audio activity costs zero re-renders. When no source is reachable the
// levels simply stay at 0 — nothing is ever simulated.
import { useEffect, useRef } from "react";
import { useCallCenter } from "@/contexts/CallCenterContext";

export interface CallAudioLevels {
  /** 0..1 — the agent's own microphone (reachable on the LiveKit line only). */
  local: number;
  /** 0..1 — the far side (customer). */
  remote: number;
  /** Whether each side's audio is actually being measured (false = no claim about activity). */
  localAvailable: boolean;
  remoteAvailable: boolean;
}

interface Tap {
  key: string;
  analyser: AnalyserNode;
  source: MediaStreamAudioSourceNode;
}

function rms(analyser: AnalyserNode, buf: Uint8Array): number {
  analyser.getByteTimeDomainData(buf as Uint8Array<ArrayBuffer>);
  let sum = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = (buf[i] - 128) / 128;
    sum += v * v;
  }
  // Speech RMS sits around 0.03–0.3; scale into a usable 0..1 and clamp.
  return Math.min(1, Math.sqrt(sum / buf.length) * 4);
}

export function useCallAudio(inCall: boolean): React.MutableRefObject<CallAudioLevels> {
  const { getCallAudio } = useCallCenter();
  const levelsRef = useRef<CallAudioLevels>({ local: 0, remote: 0, localAvailable: false, remoteAvailable: false });

  useEffect(() => {
    if (!inCall) {
      levelsRef.current = { local: 0, remote: 0, localAvailable: false, remoteAvailable: false };
      return;
    }
    let ctx: AudioContext | null = null;
    const local = new Map<string, Tap>();
    const remote = new Map<string, Tap>();
    const buf = new Uint8Array(512);
    let raf = 0;
    let stopped = false;

    const ensureCtx = (): AudioContext | null => {
      if (ctx) return ctx;
      try {
        const AudioCtx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return null;
        ctx = new AudioCtx();
        void ctx.resume?.();
      } catch {
        ctx = null;
      }
      return ctx;
    };

    const tap = (into: Map<string, Tap>, key: string, stream: MediaStream) => {
      if (into.has(key)) return;
      const c = ensureCtx();
      if (!c) return;
      try {
        const source = c.createMediaStreamSource(stream);
        const analyser = c.createAnalyser();
        analyser.fftSize = 512;
        analyser.smoothingTimeConstant = 0.5;
        source.connect(analyser); // analyser is not connected onward: it listens, it never plays
        into.set(key, { key, analyser, source });
      } catch {
        /* a dead or foreign stream: skip it */
      }
    };

    const prune = (into: Map<string, Tap>, liveKeys: Set<string>) => {
      for (const [key, t] of into) {
        if (liveKeys.has(key)) continue;
        try { t.source.disconnect(); } catch { /* gone */ }
        into.delete(key);
      }
    };

    // Discover the call's audio: LiveKit tracks when the context has them, plus any <audio> element
    // playing a live MediaStream (how both transports emit the far side). Re-run every 2s — tracks
    // and elements appear a moment after the call starts.
    const discover = () => {
      if (stopped) return;
      const lk = getCallAudio();
      const liveLocal = new Set<string>();
      const liveRemote = new Set<string>();
      if (lk?.local && lk.local.readyState === "live") {
        liveLocal.add(lk.local.id);
        tap(local, lk.local.id, new MediaStream([lk.local]));
      }
      for (const t of lk?.remote ?? []) {
        if (t.readyState !== "live") continue;
        liveRemote.add(t.id);
        tap(remote, t.id, new MediaStream([t]));
      }
      if (!lk) {
        // Carrier softphone: find the remote audio the SDK attached to the page.
        document.querySelectorAll("audio").forEach((el, i) => {
          const stream = el.srcObject;
          if (!(stream instanceof MediaStream) || !stream.getAudioTracks().some((t) => t.readyState === "live")) return;
          const key = stream.id || `el-${i}`;
          liveRemote.add(key);
          tap(remote, key, stream);
        });
      }
      prune(local, liveLocal);
      prune(remote, liveRemote);
    };

    const sample = () => {
      if (stopped) return;
      let l = 0;
      let r = 0;
      local.forEach((t) => { l = Math.max(l, rms(t.analyser, buf)); });
      remote.forEach((t) => { r = Math.max(r, rms(t.analyser, buf)); });
      const cur = levelsRef.current;
      // Fast attack, slower release: the orb reacts instantly and settles smoothly.
      levelsRef.current = {
        local: l > cur.local ? l : cur.local * 0.85,
        remote: r > cur.remote ? r : cur.remote * 0.85,
        localAvailable: local.size > 0,
        remoteAvailable: remote.size > 0,
      };
      raf = requestAnimationFrame(sample);
    };

    discover();
    const rescan = window.setInterval(discover, 2000);
    raf = requestAnimationFrame(sample);

    return () => {
      stopped = true;
      window.clearInterval(rescan);
      cancelAnimationFrame(raf);
      local.forEach((t) => { try { t.source.disconnect(); } catch { /* gone */ } });
      remote.forEach((t) => { try { t.source.disconnect(); } catch { /* gone */ } });
      local.clear();
      remote.clear();
      if (ctx) void ctx.close().catch(() => undefined);
      levelsRef.current = { local: 0, remote: 0, localAvailable: false, remoteAvailable: false };
    };
  }, [inCall, getCallAudio]);

  return levelsRef;
}
