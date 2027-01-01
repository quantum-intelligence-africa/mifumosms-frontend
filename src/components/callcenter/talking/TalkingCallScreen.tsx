// The immersive live-conversation experience for a call answered in the browser: a full-screen
// workspace whose centre is the animated voice orb, with the conversation state, the real live
// transcript when the server is transcribing, and the minimal call controls. Everything shown is
// driven by actual call events and actual audio — the same context, socket and audio session the
// compact floating panel uses; minimizing swaps the UI back to that panel without touching the call.
import { useEffect, useRef, useState } from "react";
import {
  ArrowRightLeft, ChevronDown, ChevronUp, Grid3x3, Loader2, LogOut, Mic, MicOff, Minimize2, NotebookPen, Pause, PhoneOff, Play, Undo2, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { cn } from "@/lib/utils";
import { useCallCenter } from "@/contexts/CallCenterContext";
import { callCenterApi, describeError } from "@/services/callCenterApi";
import { formatDuration, useElapsed } from "../callUtils";
import { TransferDialog } from "../TransferDialog";
import { useLiveTranscript } from "../useLiveTranscript";
import { useCallAudio, type CallAudioLevels } from "./useCallAudio";
import { VoiceOrb, type OrbState } from "./VoiceOrb";

const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "*", "0", "#"];

/** Who is audibly speaking right now, from the measured levels — with hysteresis so the label
 *  doesn't flicker between words. Updated on a slow interval (not per frame) to keep renders cheap. */
function useVoiceActivity(levelsRef: React.MutableRefObject<CallAudioLevels>, inCall: boolean): "remote" | "local" | "quiet" {
  const [who, setWho] = useState<"remote" | "local" | "quiet">("quiet");
  useEffect(() => {
    if (!inCall) return;
    let lastHeard = 0;
    const id = window.setInterval(() => {
      const { local, remote } = levelsRef.current;
      const START = 0.07;
      const now = Date.now();
      setWho((prev) => {
        if (remote > START && remote >= local) { lastHeard = now; return "remote"; }
        if (local > START) { lastHeard = now; return "local"; }
        return now - lastHeard > 600 ? "quiet" : prev; // hold through natural word gaps
      });
    }, 180);
    return () => window.clearInterval(id);
  }, [inCall, levelsRef]);
  return who;
}

export function TalkingCallScreen({ onMinimize }: { onMinimize: () => void }) {
  const { active, transfer, workspace, hangup, toggleMute, toggleHold, sendDtmf, transferComplete, transferCancel } = useCallCenter();
  const { t } = useLanguage();
  const { toast } = useToast();
  const elapsed = useElapsed(active?.startedAt ?? null);
  const inCall = !!active;
  const levelsRef = useCallAudio(inCall);
  const voice = useVoiceActivity(levelsRef, inCall);
  const { lines, status: transcriptStatus } = useLiveTranscript(active?.callId ?? null);

  const [keypad, setKeypad] = useState(false);
  const [sentDigits, setSentDigits] = useState("");
  const [transferring, setTransferring] = useState(false);
  const [showTalk, setShowTalk] = useState(true);
  const [noting, setNoting] = useState(false);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const transcriptEnd = useRef<HTMLDivElement | null>(null);
  const onHandset = workspace?.agent.audio_mode === "handset";

  useEffect(() => {
    transcriptEnd.current?.scrollIntoView({ block: "end" });
  }, [lines, showTalk]);

  // Block page scroll behind the full-screen experience while it is up.
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  if (!active) return null;

  const orbState: OrbState = !active.answered ? "connecting"
    : active.reconnecting ? "reconnecting"
    : active.held ? "held"
    : voice === "remote" ? "listening"
    : voice === "local" && !active.muted ? "speaking"
    : "idle";

  const statusLine = !active.answered ? t("cc.talking.connecting")
    : active.reconnecting ? t("cc.talking.reconnecting")
    : active.held ? t("cc.talking.on_hold")
    : orbState === "listening" ? t("cc.talking.customer_speaking")
    : orbState === "speaking" ? t("cc.talking.you_speaking")
    : active.muted ? t("cc.talking.muted_note")
    : t("cc.talking.line_open");

  const chip = !active.answered ? { text: t("cc.talking.connecting"), cls: "text-amber-500 border-amber-500/40" }
    : active.reconnecting ? { text: t("cc.talking.reconnecting"), cls: "text-amber-500 border-amber-500/40" }
    : active.held ? { text: t("cc.talking.on_hold"), cls: "text-amber-500 border-amber-500/40" }
    : { text: t("cc.talking.connected"), cls: "text-green-500 border-green-500/40" };

  const saveNote = async () => {
    if (!active.callId || !note.trim()) return;
    setSaving(true);
    const res = await callCenterApi.notes.create(active.callId, { notes: note.trim() });
    setSaving(false);
    if (!res.success) {
      toast({ title: t("cc.call.note_failed"), description: describeError(res), variant: "destructive" });
      return;
    }
    toast({ title: t("cc.call.note_saved") });
    setNote("");
    setNoting(false);
  };

  const press = (k: string) => {
    sendDtmf(k);
    setSentDigits((s) => (s + k).slice(-24));
  };

  const speakerLabel = (speaker: string) => (speaker === "agent" ? t("cc.live.agent") : active.name || t("cc.live.customer"));
  const hasTranscript = lines.length > 0 || transcriptStatus === "loading";

  return (
    <div
      role="region"
      aria-label={t("cc.talking.live")}
      className="fixed inset-0 z-[120] flex flex-col bg-background"
      style={{ background: "radial-gradient(120% 90% at 50% 0%, hsl(var(--primary) / 0.14), transparent 55%), radial-gradient(100% 70% at 50% 110%, hsl(var(--primary) / 0.10), transparent 60%), hsl(var(--background))" }}
    >
      {/* header */}
      <div className="flex items-center justify-between gap-3 px-4 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/15">
            <Mic className="h-4 w-4 text-primary" />
          </span>
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold leading-tight text-foreground">{active.name || t("cc.incoming.unknown_caller")}</p>
            <p className="truncate font-mono text-[11px] leading-tight text-muted-foreground">{active.number}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className={cn("hidden rounded-full border px-2.5 py-0.5 text-[11px] font-medium sm:inline", chip.cls)}>{chip.text}</span>
          <span className={cn("font-mono text-sm tabular-nums", active.held ? "text-amber-500" : "text-foreground")}>{formatDuration(elapsed)}</span>
          <Button variant="ghost" size="icon" onClick={onMinimize} aria-label={t("cc.talking.minimize")} className="h-8 w-8">
            <Minimize2 className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* orb + state */}
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-1 px-4">
        <VoiceOrb state={orbState} muted={active.muted} levelsRef={levelsRef} size={Math.min(300, Math.round(Math.min(window.innerWidth, window.innerHeight) * 0.46))} />
        <p className="text-base font-semibold text-foreground" aria-live="polite">{statusLine}</p>
        {active.muted && orbState !== "idle" && !active.held && (
          <p className="flex items-center gap-1 text-xs text-amber-500"><MicOff className="h-3 w-3" /> {t("cc.talking.muted_note")}</p>
        )}
      </div>

      {/* transfer in progress */}
      {transfer && (
        <div className="mx-auto mb-2 w-full max-w-md px-4">
          <div className="space-y-2 rounded-xl border border-primary/25 bg-primary/10 p-3 text-sm">
            <p className="flex items-center gap-2 font-medium text-foreground">
              {transfer.stage === "connected" && transfer.conference ? <Users className="h-4 w-4" /> : <Loader2 className="h-4 w-4 animate-spin" />}
              {transfer.stage === "asking" && t("cc.transfer.stage_asking", { name: transfer.targetName })}
              {transfer.stage === "transferring" && t("cc.transfer.stage_calling", { name: transfer.targetName })}
              {transfer.stage === "connected" && transfer.conference && t("cc.transfer.stage_threeway", { name: transfer.targetName })}
              {transfer.stage === "connected" && !transfer.conference && t("cc.transfer.stage_handing", { name: transfer.targetName })}
            </p>
            {onHandset ? (
              <p className="text-xs text-muted-foreground">{t("cc.transfer.handset_keys")}</p>
            ) : (
              transfer.stage !== "asking" && (
                <div className="flex gap-2">
                  {transfer.stage === "connected" && transfer.kind === "warm" && (
                    <Button size="sm" onClick={transferComplete} className="flex-1 gap-1.5"><LogOut className="h-4 w-4" /> {t("cc.transfer.handover")}</Button>
                  )}
                  <Button size="sm" variant="outline" onClick={transferCancel} className="flex-1 gap-1.5"><Undo2 className="h-4 w-4" /> {t("cc.transfer.cancel")}</Button>
                </div>
              )
            )}
          </div>
        </div>
      )}

      {/* live conversation — only when the server is really transcribing this call */}
      {hasTranscript && (
        <div className="mx-auto w-full max-w-md px-4">
          <button
            type="button"
            onClick={() => setShowTalk((s) => !s)}
            className="flex w-full items-center justify-between rounded-t-xl border border-b-0 border-border/60 bg-card/60 px-3 py-1.5 text-xs font-semibold text-muted-foreground backdrop-blur"
            aria-expanded={showTalk}
          >
            {t("cc.talking.conversation")}
            {showTalk ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          {showTalk && (
            <div className="max-h-[26vh] space-y-1.5 overflow-y-auto rounded-b-xl border border-t-0 border-border/60 bg-card/60 px-3 py-2 text-sm backdrop-blur" aria-live="polite">
              {transcriptStatus === "loading" && lines.length === 0 && (
                <p className="text-xs italic text-muted-foreground">{t("cc.live.loading")}</p>
              )}
              {lines.map((l) => (
                <p key={l.id} className={cn("leading-snug", l.final ? "text-foreground" : "italic text-muted-foreground")}>
                  <span className={cn("mr-1.5 text-[11px] font-semibold", l.speaker === "agent" ? "text-green-600 dark:text-green-500" : "text-primary")}>
                    {speakerLabel(l.speaker)}
                  </span>
                  {l.text}
                  {!l.final && <span aria-hidden> …</span>}
                </p>
              ))}
              <div ref={transcriptEnd} />
            </div>
          )}
        </div>
      )}

      {/* keypad */}
      {keypad && (
        <div className="mx-auto mt-2 w-full max-w-xs px-4">
          {sentDigits && <p className="mb-1 text-center font-mono text-xs text-muted-foreground">{t("cc.talking.keypad_sent", { digits: sentDigits })}</p>}
          <div data-analytics-private data-analytics-id="keypad" className="grid grid-cols-3 gap-1.5">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                className="h-11 rounded-lg border border-border/60 bg-card/70 font-mono text-lg text-foreground backdrop-blur transition-colors hover:bg-accent active:bg-accent/70"
              >
                {k}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* note */}
      {noting && (
        <div className="mx-auto mt-2 w-full max-w-md space-y-2 px-4">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder={t("cc.call.note_placeholder")} rows={2} autoFocus className="bg-card/70 backdrop-blur" />
          <Button size="sm" onClick={saveNote} disabled={saving || !note.trim()} className="w-full">
            {saving && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />} {t("cc.call.save_note")}
          </Button>
        </div>
      )}

      {/* controls */}
      <div className="mx-auto flex w-full max-w-md items-end justify-center gap-3 px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 sm:gap-5">
        <Control label={active.muted ? t("cc.call.unmute") : t("cc.call.mute")} on={active.muted} onClick={toggleMute}>
          {active.muted ? <MicOff className="h-5 w-5" /> : <Mic className="h-5 w-5" />}
        </Control>
        <Control label={active.held ? t("cc.call.resume") : t("cc.call.hold")} on={active.held} onClick={toggleHold}>
          {active.held ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
        </Control>
        <div className="flex flex-col items-center gap-1">
          <button
            type="button"
            onClick={hangup}
            aria-label={t("cc.call.end")}
            className="flex h-16 w-16 items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30 transition-transform hover:bg-red-700 active:scale-95"
          >
            <PhoneOff className="h-6 w-6" />
          </button>
          <span className="text-[11px] text-muted-foreground">{t("cc.call.end")}</span>
        </div>
        <Control label={t("cc.call.keypad")} on={keypad} onClick={() => setKeypad((k) => !k)}>
          <Grid3x3 className="h-5 w-5" />
        </Control>
        <Control label={t("cc.transfer.button")} disabled={!active.callId || !!transfer} onClick={() => setTransferring(true)}>
          <ArrowRightLeft className="h-5 w-5" />
        </Control>
        <Control label={t("cc.call.note")} on={noting} onClick={() => setNoting((n) => !n)} disabled={!active.callId} className="hidden sm:flex">
          <NotebookPen className="h-5 w-5" />
        </Control>
      </div>

      {active.callId && <TransferDialog open={transferring} onOpenChange={setTransferring} callId={active.callId} />}
    </div>
  );
}

function Control({ label, on, disabled, onClick, children, className }: {
  label: string; on?: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode; className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-1", className)}>
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-pressed={on}
        aria-label={label}
        className={cn(
          "flex h-12 w-12 items-center justify-center rounded-full border backdrop-blur transition-colors active:scale-95",
          on ? "border-primary bg-primary text-primary-foreground" : "border-border/60 bg-card/70 text-foreground hover:bg-accent",
          disabled && "opacity-40",
        )}
      >
        {children}
      </button>
      <span className="text-[11px] text-muted-foreground">{label}</span>
    </div>
  );
}
