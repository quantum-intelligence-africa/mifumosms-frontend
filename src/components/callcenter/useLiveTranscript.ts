// Shared state for the live transcript of the call in progress. The server sends `live_transcript`
// events through the existing call-center socket:
//   partial - the utterance so far; it can still change, so it is shown faded and in italics
//   final   - the utterance as it was finally heard; it is never replaced by a later partial
// Nothing arrives for a call whose audio is not being transcribed, so `lines` stays empty and the
// UIs that use this hook stay hidden — no fabricated conversation text, ever.
import { useEffect, useState } from "react";
import { useCallCenter } from "@/contexts/CallCenterContext";
import { mergeLine, type TranscriptLine } from "./liveTranscriptLogic";

export type TranscriptStatus = "loading" | "ready" | "unavailable" | "overloaded" | "error";

export function useLiveTranscript(callId: string | null): { lines: TranscriptLine[]; status: TranscriptStatus | null; message: string } {
  const { subscribe } = useCallCenter();
  const [lines, setLines] = useState<TranscriptLine[]>([]);
  const [status, setStatus] = useState<TranscriptStatus | null>(null);
  const [message, setMessage] = useState("");

  useEffect(() => {
    setLines([]);
    setStatus(null);
    setMessage("");
  }, [callId]);

  useEffect(() => {
    if (!callId) return;
    return subscribe((evt) => {
      const d = evt.data as Record<string, unknown>;
      if (String(d.call_id ?? "") !== callId) return;
      if (evt.event === "live_transcript_status") {
        setStatus(String(d.state) as TranscriptStatus);
        setMessage(typeof d.message === "string" ? d.message : "");
        return;
      }
      if (evt.event !== "live_transcript") return;
      const incoming: TranscriptLine = {
        id: String(d.segment_id ?? ""),
        speaker: String(d.speaker ?? "customer"),
        text: String(d.text ?? ""),
        final: d.is_final === true,
        start: Number(d.start ?? 0),
        sequence: Number(d.sequence ?? 0),
        unclear: d.low_confidence === true,
      };
      if (!incoming.id || !incoming.text) return;
      setStatus((s) => (s === "loading" || s === null ? "ready" : s));
      setLines((prev) => mergeLine(prev, incoming));
    });
  }, [callId, subscribe]);

  return { lines, status, message };
}
