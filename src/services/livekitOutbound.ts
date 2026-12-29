// Calls from the web through LiveKit. Outbound: the server dials the customer into a fresh room and this tab joins it with
// its microphone. Inbound: a LiveKit-line call rang this agent (the socket's incoming_call carried the room), and answering
// means joining that room — the call server treats any joining "agent-…" participant as the answer and stops the menu.
// Used for numbers that sit on the LiveKit line, where the carrier's browser phone cannot place or take these calls.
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
  /** The real audio of the call, for level visualization only — never a second audio pipeline. */
  audioTracks: () => { local: MediaStreamTrack | null; remote: MediaStreamTrack[] };
}

export interface LiveKitCallHandlers {
  onAnswered: () => void;
  onEnded: () => void;
  /** The room lost its connection and LiveKit is re-establishing it (true), or recovered (false). */
  onReconnecting?: (reconnecting: boolean) => void;
}

const DTMF_CODES: Record<string, number> = { "*": 10, "#": 11 };

// While the audio connection is recovering, ask the server every few seconds whether the call still exists; give up on
// the whole reconnect after this long. When the far end hangs up mid-reconnect the server DELETES the room, so no room
// event can reach this tab — without this check the call would show "reconnecting" (or keep counting) forever.
const STATUS_POLL_MS = 4000;
const RECONNECT_GIVE_UP_MS = 45000;

/** A reconnect watchdog for one call: start() while reconnecting, stop() on recovery. Ends the call when the server
 *  says it is over (only an explicit active:false — an error means "unknown", never "ended") or the window runs out. */
function reconnectWatch(roomName: string, isOver: () => boolean, finish: () => void) {
  let poll = 0;
  let since = 0;
  const stop = () => {
    if (poll) window.clearInterval(poll);
    poll = 0;
    since = 0;
  };
  const checkServer = () => {
    void voiceApi
      .get<{ active: boolean }>(`/voice/mobile/calls/status/?room=${encodeURIComponent(roomName)}`)
      .then((res) => {
        if (isOver()) return;
        if (res.success && res.data && res.data.active === false) {
          stop();
          finish();
        }
      })
      .catch(() => undefined);
  };
  const start = () => {
    if (poll || isOver()) return;
    since = Date.now();
    poll = window.setInterval(() => {
      if (isOver()) {
        stop();
        return;
      }
      if (Date.now() - since > RECONNECT_GIVE_UP_MS) {
        stop();
        finish();
        return;
      }
      checkServer();
    }, STATUS_POLL_MS);
  };
  return { start, stop, checkServer };
}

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
    const watch = reconnectWatch(data.room, () => over, finish);
    room.on(RoomEvent.Reconnecting, () => {
      watch.start();
      handlers.onReconnecting?.(true);
    });
    room.on(RoomEvent.Reconnected, () => {
      watch.stop();
      handlers.onReconnecting?.(false);
      // A "successful" reconnect can land in a fresh EMPTY room (LiveKit auto-creates rooms on join) when the real one
      // was deleted because the customer hung up. If no phone leg is here shortly after, ask the server before trusting it.
      window.setTimeout(() => {
        if (over) return;
        const hasPhone = [...room.remoteParticipants.values()].some((p) => isPhone(p.identity));
        if (!hasPhone) watch.checkServer();
      }, 2000);
    });
    room.on(RoomEvent.Disconnected, () => {
      watch.stop();
      finish();
    });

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
        audioTracks: () => ({
          local: room.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack ?? null,
          remote: [...room.remoteParticipants.values()]
            .flatMap((p) => [...p.audioTrackPublications.values()])
            .map((pub) => pub.track?.mediaStreamTrack)
            .filter((t): t is MediaStreamTrack => !!t),
        }),
      },
    };
  } catch (e) {
    endOnServer(); // the customer's phone must not keep ringing if this tab could not join
    const message = e instanceof Error ? e.message : "";
    return { error: /permission|notallowed|device/i.test(message) ? "Allow the microphone for this site, then call again." : message || "Could not connect the call." };
  }
}


interface TokenResponse {
  url: string;
  token: string;
}

/** Answer an incoming LiveKit-line call: join its room with the microphone. The caller is already live, so there is no
 *  ring-back and no give-up timer; the call ends when the phone caller leaves or this side hangs up. */
export async function answerLiveKitCall(
  room: string,
  callId: string,
  number: string,
  handlers: Pick<LiveKitCallHandlers, "onEnded" | "onReconnecting">,
): Promise<{ call?: LiveKitCall; error?: string }> {
  const minted = await voiceApi.post<TokenResponse>("/voice/mobile/calls/token/", { room });
  if (!minted.success || !minted.data) return { error: minted.error || "Could not join the call." };
  const endOnServer = () => void voiceApi.post("/voice/mobile/calls/end/", { room }).catch(() => undefined);

  const elements: HTMLMediaElement[] = [];
  let over = false;
  try {
    const { Room, RoomEvent, Track } = await import("livekit-client");
    const lkRoom = new Room({ adaptiveStream: false, dynacast: false });

    const finish = () => {
      if (over) return;
      over = true;
      elements.splice(0).forEach((el) => el.remove());
      endOnServer(); // the agent leaving ends the call: the room closes and the caller's line is released
      try {
        void lkRoom.disconnect();
      } catch {
        /* already gone */
      }
      handlers.onEnded();
    };

    lkRoom.on(RoomEvent.TrackSubscribed, (track) => {
      if (track.kind !== Track.Kind.Audio) return;
      const el = track.attach();
      el.style.display = "none";
      document.body.appendChild(el);
      elements.push(el);
    });
    lkRoom.on(RoomEvent.ParticipantDisconnected, (p) => {
      if (p.identity.startsWith("sip_")) finish(); // the caller hung up
    });
    const watch = reconnectWatch(room, () => over, finish);
    lkRoom.on(RoomEvent.Reconnecting, () => {
      watch.start();
      handlers.onReconnecting?.(true);
    });
    lkRoom.on(RoomEvent.Reconnected, () => {
      watch.stop();
      handlers.onReconnecting?.(false);
      // A reconnect into a fresh EMPTY room means the real one was deleted (the caller hung up): confirm with the server.
      window.setTimeout(() => {
        if (over) return;
        const hasPhone = [...lkRoom.remoteParticipants.values()].some((p) => p.identity.startsWith("sip_"));
        if (!hasPhone) watch.checkServer();
      }, 2000);
    });
    lkRoom.on(RoomEvent.Disconnected, () => {
      watch.stop();
      finish();
    });

    await lkRoom.connect(minted.data.url, minted.data.token);
    await lkRoom.localParticipant.setMicrophoneEnabled(true);

    return {
      call: {
        room,
        callId,
        number,
        end: finish,
        setMuted: (muted) => void lkRoom.localParticipant.setMicrophoneEnabled(!muted).catch(() => undefined),
        setHeld: (held) => {
          void voiceApi.post("/voice/mobile/calls/hold/", { room, on: held }).catch(() => undefined);
          void lkRoom.localParticipant.setMicrophoneEnabled(!held).catch(() => undefined);
          elements.forEach((el) => {
            el.muted = held;
          });
        },
        dtmf: (digit) => {
          const code = digit in DTMF_CODES ? DTMF_CODES[digit] : Number(digit);
          if (Number.isNaN(code)) return;
          void lkRoom.localParticipant.publishDtmf(code, digit).catch(() => undefined);
        },
        audioTracks: () => ({
          local: lkRoom.localParticipant.getTrackPublication(Track.Source.Microphone)?.track?.mediaStreamTrack ?? null,
          remote: [...lkRoom.remoteParticipants.values()]
            .flatMap((p) => [...p.audioTrackPublications.values()])
            .map((pub) => pub.track?.mediaStreamTrack)
            .filter((t): t is MediaStreamTrack => !!t),
        }),
      },
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : "";
    return { error: /permission|notallowed|device/i.test(message) ? "Allow the microphone for this site, then answer again." : message || "Could not join the call." };
  }
}
