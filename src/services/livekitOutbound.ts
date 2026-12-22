// Placing a call from the web through LiveKit: the server dials the customer into a fresh room and this tab joins it with its
// microphone. Used for numbers that sit on the LiveKit line, where the carrier's browser phone cannot dial out (its own dial
// comes back in on the incoming line and is met by the number's menu).
import { voiceApi } from "./voiceApi";

interface PlaceResponse {
  call_id: string;
  to_number: string;
  from_number: string;
  url: string;
  token: string;
  room: string;
}

export interface LiveKitCall {
  room: string;
  callId: string;
  number: string;
  end: () => void;
  setMuted: (muted: boolean) => void;
  setHeld: (held: boolean) => void;
  dtmf: (digit: string) => void;
}

export interface LiveKitCallHandlers {
  onAnswered: () => void;
  onEnded: () => void;
}

const DTMF_CODES: Record<string, number> = { "*": 10, "#": 11 };

export async function placeLiveKitCall(
  number: string,
  accountId: string | null,
  handlers: LiveKitCallHandlers,
): Promise<{ call?: LiveKitCall; error?: string }> {
  const placed = await voiceApi.post<PlaceResponse>("/voice/mobile/calls/place/", {
    to_number: number,
    ...(accountId ? { account_id: accountId } : {}),
  });
  if (!placed.success || !placed.data) return { error: placed.error || "Could not place the call." };
  const data = placed.data;
  const endOnServer = () => void voiceApi.post("/voice/mobile/calls/end/", { room: data.room }).catch(() => undefined);

  const elements: HTMLMediaElement[] = [];
  let over = false;
  let answered = false;
  let giveUp = 0;
  try {
    const { Room, RoomEvent, Track } = await import("livekit-client");
    const room = new Room({ adaptiveStream: false, dynacast: false });

    const finish = () => {
      if (over) return;
      over = true;
      window.clearTimeout(giveUp);
      elements.splice(0).forEach((el) => el.remove());
      endOnServer(); // closes the room, which also hangs up the customer's phone
      try {
        void room.disconnect();
      } catch {
        /* already gone */
      }
      handlers.onEnded();
    };
    const isPhone = (identity: string) => identity.startsWith("sip_");
    const noteAnswer = (p: { identity: string; attributes?: Record<string, string> }) => {
      if (answered || over || !isPhone(p.identity)) return;
      if ((p.attributes?.["sip.callStatus"] || "") !== "active") return;
      answered = true;
      window.clearTimeout(giveUp);
      handlers.onAnswered();
    };

    room.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind !== Track.Kind.Audio) return;
      const el = track.attach();
      el.style.display = "none";
      document.body.appendChild(el);
      elements.push(el);
    });
    room.on(RoomEvent.ParticipantConnected, (p) => noteAnswer(p));
    room.on(RoomEvent.ParticipantAttributesChanged, (_changed, p) => noteAnswer(p));
    room.on(RoomEvent.ParticipantDisconnected, (p) => {
      if (isPhone(p.identity)) finish(); // the customer hung up, was busy, or did not answer
    });
    room.on(RoomEvent.Disconnected, finish);

    await room.connect(data.url, data.token);
    await room.localParticipant.setMicrophoneEnabled(true);
    room.remoteParticipants.forEach((p) => noteAnswer(p));
    // Never leave a call ringing for ever if the far end gives no answer and no hangup.
    giveUp = window.setTimeout(() => {
      if (!answered) finish();
    }, 75000);

    return {
      call: {
        room: data.room,
        callId: data.call_id,
        number: data.to_number || number,
        end: finish,
        setMuted: (muted) => void room.localParticipant.setMicrophoneEnabled(!muted).catch(() => undefined),
        setHeld: (held) => {
          // The server plays waiting music to the customer; on this side stop sending and playing audio.
          void voiceApi.post("/voice/mobile/calls/hold/", { room: data.room, on: held }).catch(() => undefined);
          void room.localParticipant.setMicrophoneEnabled(!held).catch(() => undefined);
          elements.forEach((el) => {
            el.muted = held;
          });
        },
        dtmf: (digit) => {
          const code = digit in DTMF_CODES ? DTMF_CODES[digit] : Number(digit);
          if (Number.isNaN(code)) return;
          void room.localParticipant.publishDtmf(code, digit).catch(() => undefined);
        },
      },
    };
  } catch (e) {
    endOnServer(); // the customer's phone must not keep ringing if this tab could not join
    const message = e instanceof Error ? e.message : "";
    return { error: /permission|notallowed|device/i.test(message) ? "Allow the microphone for this site, then call again." : message || "Could not connect the call." };
  }
}
