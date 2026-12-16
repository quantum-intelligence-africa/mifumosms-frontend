// A lean, full-screen phone for the mobile app's WebView. The mobile app cannot run Africa's Talking's browser softphone
// natively, so it loads this page inside a WebView (a real browser engine) where the softphone works: calls are placed
// here and incoming calls ring through the app-wide CallCenterOverlay. Auth is injected by the WebView (access_token in
// localStorage) before this loads, so the agent is already signed in.
import { useState } from "react";
import { Phone, Delete, Loader2, PhoneOff } from "lucide-react";
import { useCallCenter } from "@/contexts/CallCenterContext";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];
const SUB: Record<string, string> = { "2": "ABC", "3": "DEF", "4": "GHI", "5": "JKL", "6": "MNO", "7": "PQRS", "8": "TUV", "9": "WXYZ", "0": "+" };

export default function MobilePhone() {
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
        {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : ready ? <Phone className="h-4 w-4" /> : <PhoneOff className="h-4 w-4" />}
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
        <div className="mt-2 grid grid-cols-3 gap-3">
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
