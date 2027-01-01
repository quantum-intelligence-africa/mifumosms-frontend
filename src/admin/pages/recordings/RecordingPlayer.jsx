// One recording's player (SENDA staff). A browser's own player says "0:00 / 0:00" until it has read the file, and for ever when it cannot.
// So the length shown here is the one the server measured in the audio, and a file that cannot be played says why.
import React, { useContext, useEffect, useRef, useState } from 'react';
import { Play } from 'lucide-react';
import { AppContext, ToneBadge, voiceAdminFetch } from '../../core';

export const length = (s) => {
  if (s == null) return '';
  const whole = Math.floor(s);
  return whole >= 3600 ? `${Math.floor(whole / 3600)}:${String(Math.floor(whole / 60) % 60).padStart(2, '0')}:${String(whole % 60).padStart(2, '0')}` : `${Math.floor(whole / 60)}:${String(whole % 60).padStart(2, '0')}`;
};

/** Opens the file on the server: fresh links when it is real audio, otherwise the reason it is not. */
export function openRecording(id, version, download, onLogout) {
  return voiceAdminFetch(`/voice/admin/recordings/${id}/file/`, { method: 'POST', body: JSON.stringify({ version, download }) }, onLogout);
}

export function RecordingPlayer({ id, version, url, audio, onDisk, register, onPlay }) {
  const { onLogout } = useContext(AppContext);
  const box = useRef(null);
  const [src, setSrc] = useState('');
  const [auto, setAuto] = useState(false);
  const [info, setInfo] = useState(audio);
  const [state, setState] = useState('idle');   // idle | opening | loading | ready | failed
  const [reason, setReason] = useState('');
  useEffect(() => { setInfo(audio); }, [audio]);

  // A file on the voice server's own disk is read (its first bytes only) when the row comes into view. One that is still with the telephone
  // provider is fetched only when someone presses Play, so that opening this page does not download every call.
  const broken = info?.status === 'invalid' || info?.status === 'missing';
  useEffect(() => {
    if (!onDisk || broken || src || state !== 'idle' || !box.current) return undefined;
    const seen = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { seen.disconnect(); setSrc(url); setState('loading'); } }, { rootMargin: '100px' });
    seen.observe(box.current);
    return () => seen.disconnect();
  }, [onDisk, broken, src, state, url]);
  useEffect(() => {
    if (state !== 'loading') return undefined;
    const t = setTimeout(() => { setState('failed'); setReason('The audio did not load in time.'); }, 30000);
    return () => clearTimeout(t);
  }, [state, src]);

  const retried = useRef(false);
  const open = async (play = true) => {
    setState('opening'); setReason('');
    const res = await openRecording(id, version, false, onLogout).catch(() => ({ success: false, error: 'The voice server did not answer.' }));
    const found = res.success ? res.data.audio : res.errors?.audio;
    if (found && found.status !== 'unchecked') setInfo(found);
    if (!res.success) { setState('failed'); setReason(typeof res.error === 'string' ? res.error : 'The recording could not be opened.'); return; }
    setAuto(play); setSrc(res.data.url); setState('loading');
  };

  const known = length(info?.duration_seconds);
  if (broken || state === 'failed') {
    return (
      <div ref={box} className="rec-slot rec-bad" role="status">
        <span>{reason || info?.detail || 'This recording cannot be played.'}</span>
        <button type="button" className="senda-btn senda-btn-sm" onClick={() => open()}>Try again</button>
      </div>
    );
  }
  return (
    <div ref={box}>
      {src ? (
        <audio controls preload="metadata" autoPlay={auto} src={src} style={{ width: '100%', height: 32, display: 'block' }}
          ref={(el) => register?.(el)} onPlay={onPlay} onLoadedMetadata={() => setState('ready')}
          onError={() => {
            setSrc('');
            // Links run out after a while: ask once for a new one. The server opens the file then, so a broken one comes back with the reason.
            if (!retried.current) { retried.current = true; open(auto); return; }
            setState('failed'); setReason('The audio could not be loaded.');
          }}/>
      ) : (
        <div className="rec-slot">
          <button type="button" className="senda-btn senda-btn-sm" onClick={() => open()} disabled={state === 'opening'} aria-label={`Play the ${version} recording${known ? `, ${known}` : ''}`}>
            <Play size={13}/> {state === 'opening' ? 'Opening…' : 'Play'}
          </button>
          <span>{known ? `Length ${known}` : 'Length not measured yet'}</span>
        </div>
      )}
    </div>
  );
}

const WORDS = { valid: 'Playable', invalid: 'Not playable', missing: 'File missing', unreachable: 'Could not be fetched', unchecked: 'Not checked yet' };
const TONES = { valid: 'green', invalid: 'red', missing: 'red', unreachable: 'amber', unchecked: 'grey' };
/** What was found in the file, in one short line: playable or not, its real length, whether an export of 45 seconds and longer takes it. */
export function AudioFacts({ audio }) {
  if (!audio) return null;
  const more = [audio.codec, audio.sample_rate ? `${audio.sample_rate / 1000} kHz` : '', audio.channels ? (audio.channels === 1 ? 'mono' : audio.channels === 2 ? 'stereo' : `${audio.channels} channels`) : '',
    audio.size_bytes ? `${(audio.size_bytes / 1024).toLocaleString('en-GB', { maximumFractionDigits: 0 })} KB` : ''].filter(Boolean).join(' · ');
  return (
    <span className="rec-facts" title={audio.detail || undefined}>
      <ToneBadge tone={TONES[audio.status] || 'grey'}>{WORDS[audio.status] || audio.status}</ToneBadge>
      {audio.duration_seconds != null && <span>Audio {length(audio.duration_seconds)}</span>}
      {audio.status === 'valid' && <span>{audio.eligible ? '45 seconds or longer' : 'Shorter than 45 seconds'}</span>}
      {audio.damaged && <span>Partly damaged</span>}
      {more && <span className="rec-more">{more}</span>}
    </span>
  );
}
