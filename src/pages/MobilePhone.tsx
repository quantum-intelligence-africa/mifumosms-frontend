// A lean, full-screen phone for the mobile app's WebView. The mobile app cannot run Africa's Talking's browser softphone
// natively, so it loads this page inside a WebView (a real browser engine) where the softphone works: calls are placed
// here and incoming/active calls render full-screen below (the desktop CallCenterOverlay is suppressed on this route —
// see CallCenterOverlay.tsx — so only this clean mobile UI shows). Auth is injected by the WebView (access_token in
// localStorage) before this loads, so the agent is already signed in.
import { useEffect, useState } from "react";
import { Phone, Delete, Loader2, PhoneOff, Mic, MicOff, Pause, Play, Grid3x3, PhoneCall } from "lucide-react";
import { useCallCenter } from "@/contexts/CallCenterContext";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
const SUB: Record<string, string> = { "2": "ABC", "3": "DEF", "4": "GHI", "5": "JKL", "6": "MNO", "7": "PQRS", "8": "TUV", "9": "WXYZ", "0": "+" };

/** mm:ss ticking every second from a start timestamp. */
function useElapsed(startedAt?: number): string {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!startedAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [startedAt]);
  if (!startedAt) return "";
  const s = Math.max(0, Math.floor((now - startedAt) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

/** The two-letter monogram for the big avatar circle. */
function initials(name: string, number: string): string {
  const n = name.trim();
  if (n) return n.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
  const d = number.replace(/\D/g, "");
  return d.slice(-2) || "?";
}

export default function MobilePhone() {
  const cc = useCallCenter();
  if (cc.incoming && cc.incoming.audioMode !== "handset") return <IncomingScreen />;
  if (cc.active) return <InCallScreen />;
  return <Dialer />;
}

// ── Incoming (ringing) ──────────────────────────────────────────────────────
function IncomingScreen() {
  const cc = useCallCenter();
  const inc = cc.incoming!;
  const name = inc.caller?.name || "";
  const number = inc.fromNumber || "";
  return (
    <div className="flex h-[100dvh] flex-col items-center justify-between bg-gray-900 px-6 py-16 text-white">
      <div className="flex flex-col items-center gap-5 pt-10">
        <div className="flex h-28 w-28 items-center justify-center rounded-full bg-white/15 text-4xl font-semibold">
          {initials(name, number)}
        </div>
        <div className="text-center">
          <div className="text-2xl font-semibold">{name || number || "Unknown caller"}</div>
          {name && number ? <div className="mt-1 text-base text-white/70">{number}</div> : null}
          <div className="mt-2 text-sm text-white/60">{inc.teamName ? `Incoming · ${inc.teamName}` : "Incoming call…"}</div>
        </div>
      </div>
      <div className="flex w-full items-center justify-between px-6">
        <button onClick={() => cc.decline()} className="flex flex-col items-center gap-2" aria-label="Decline">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 active:bg-red-600">
            <PhoneOff className="h-7 w-7" />
          </span>
          <span className="text-sm text-white/80">Decline</span>
        </button>
        <button onClick={() => void cc.answer()} className="flex flex-col items-center gap-2" aria-label="Answer">
          <span className="flex h-16 w-16 items-center justify-center rounded-full bg-green-500 active:bg-green-600">
            <Phone className="h-7 w-7" fill="currentColor" />
          </span>
          <span className="text-sm text-white/80">Answer</span>
        </button>
      </div>
    </div>
  );
}

// ── In an active call ───────────────────────────────────────────────────────
function InCallScreen() {
  const cc = useCallCenter();
  const call = cc.active!;
  const elapsed = useElapsed(call.startedAt);
  const [pad, setPad] = useState(false);

  return (
    <div className="flex h-[100dvh] flex-col items-center justify-between bg-gray-900 px-6 py-12 text-white">
      {/* Who + how long */}
      <div className="flex flex-col items-center gap-4 pt-6">
        <div className="flex h-24 w-24 items-center justify-center rounded-full bg-white/15 text-3xl font-semibold">
          {initials(call.name, call.number)}
        </div>
        <div className="text-center">
          <div className="text-2xl font-semibold">{call.name || call.number || "Unknown"}</div>
          {call.name && call.number ? <div className="mt-1 text-base text-white/70">{call.number}</div> : null}
          <div className="mt-2 text-sm text-green-400">{call.held ? "On hold" : elapsed || "Connecting…"}</div>
        </div>
      </div>

      {/* Keypad (only while sending tones) */}
      {pad ? (
        <div data-analytics-private data-analytics-id="keypad" className="grid w-full max-w-xs grid-cols-3 gap-3">
          {KEYS.map((k) => (
            <button key={k} onClick={() => cc.sendDtmf(k)}
              className="flex h-14 flex-col items-center justify-center rounded-full bg-white/10 active:bg-white/20">
              <span className="text-2xl">{k}</span>
            </button>
          ))}
        </div>
      ) : (
        <div className="flex w-full max-w-xs items-center justify-between">
          <CallAction label={call.muted ? "Unmute" : "Mute"} active={call.muted} onClick={() => cc.toggleMute()}
            icon={call.muted ? <MicOff className="h-6 w-6" /> : <Mic className="h-6 w-6" />} />
          <CallAction label={call.held ? "Resume" : "Hold"} active={call.held} onClick={() => cc.toggleHold()}
            icon={call.held ? <Play className="h-6 w-6" /> : <Pause className="h-6 w-6" />} />
          <CallAction label="Keypad" active={false} onClick={() => setPad(true)} icon={<Grid3x3 className="h-6 w-6" />} />
        </div>
      )}

      {/* End / close keypad */}
      <div className="flex w-full flex-col items-center gap-3">
        {pad ? (
          <button onClick={() => setPad(false)} className="text-sm text-white/70 underline">Hide keypad</button>
        ) : null}
        <button onClick={() => cc.hangup()} aria-label="End call"
          className="flex h-16 w-16 items-center justify-center rounded-full bg-red-500 active:bg-red-600">
          <PhoneOff className="h-7 w-7" />
        </button>
      </div>
    </div>
  );
}

function CallAction({ label, icon, active, onClick }: { label: string; icon: React.ReactNode; active: boolean; onClick: () => void }) {
  return (
    <button onClick={onClick} className="flex flex-col items-center gap-2" aria-label={label}>
      <span className={`flex h-14 w-14 items-center justify-center rounded-full ${active ? "bg-white text-gray-900" : "bg-white/10 text-white active:bg-white/20"}`}>
        {icon}
      </span>
      <span className="text-xs text-white/70">{label}</span>
    </button>
  );
}

// ── Dialer (idle) ───────────────────────────────────────────────────────────
function Dialer() {
  const cc = useCallCenter();
  const [value, setValue] = useState("");
  const ready = cc.softphone === "ready";
  const connecting = cc.softphone === "connecting";

  const press = (k: string) => setValue((v) => (v.length < 20 ? v + k : v));
  const place = () => {
    const n = value.replace(/[^\d+*#]/g, "");
    if (n.replace(/\D/g, "").length < 3) return;
    const err = cc.placeCall(n);
    if (err) window.alert(err === "already_in_call" ? "You are already on a call." : err);
  };

  return (
    <div className="flex h-[100dvh] flex-col bg-white">
      {/* Status banner — the one thing the agent needs to trust: is the phone live? */}
      <div className={`flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium ${ready ? "bg-green-50 text-green-700" : connecting ? "bg-amber-50 text-amber-700" : "bg-red-50 text-red-700"}`}>
        {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : ready ? <PhoneCall className="h-4 w-4" /> : <PhoneOff className="h-4 w-4" />}
        {ready ? "Phone connected — ready for calls" : connecting ? "Connecting the phone…" : "Phone not connected"}
        {!ready && !connecting && (
          <button onClick={() => cc.reconnectSoftphone()} className="ml-2 underline">Try again</button>
        )}
      </div>

      <div className="flex flex-1 flex-col justify-end px-5 pb-6">
        {/* Typed number */}
        <div className="flex h-16 items-center justify-center">
          <span className="text-3xl font-medium tracking-wide text-gray-900">{value}</span>
          {value && (
            <button onClick={() => setValue((v) => v.slice(0, -1))} className="ml-3 text-gray-400" aria-label="Delete">
              <Delete className="h-6 w-6" />
            </button>
          )}
        </div>

        {/* Keypad */}
        <div data-analytics-private data-analytics-id="keypad" className="mt-2 grid grid-cols-3 gap-3">
          {KEYS.map((k) => (
            <button key={k} onClick={() => press(k)}
              className="flex h-16 flex-col items-center justify-center rounded-full bg-gray-100 active:bg-gray-200">
              <span className="text-2xl text-gray-900">{k}</span>
              {SUB[k] && <span className="text-[10px] tracking-widest text-gray-400">{SUB[k]}</span>}
            </button>
          ))}
        </div>

        {/* Call */}
        <div className="mt-5 flex justify-center">
          <button onClick={place} disabled={!ready || value.replace(/\D/g, "").length < 3}
            className="flex h-16 w-56 items-center justify-center gap-2 rounded-full bg-green-500 text-lg font-semibold text-white disabled:opacity-40">
            <Phone className="h-6 w-6" fill="currentColor" />
            Call
          </button>
        </div>
      </div>
    </div>
  );
}
