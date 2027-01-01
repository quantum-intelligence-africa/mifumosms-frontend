import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { VOICE_BASE_URL, getToken } from '../core';

export function VoiceAsrTab() {
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState('');     // '' | 'health' | 'transcribe'
  const [health, setHealth] = useState(null);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  const [saved, setSaved] = useState({ url: '', has_key: false, connected: false });
  const [note, setNote] = useState('');
  const savedAsr = async (body) => {
    const token = getToken();
    const res = await fetch(`${VOICE_BASE_URL}/voice/admin/senda-asr/`, {
      method: body ? 'PUT' : 'GET', credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data?.detail || `Request failed (${res.status}).`);
    return data;
  };
  useEffect(() => {
    savedAsr().then(d => { if (alive.current) { setSaved(d); setUrl(u => u || d.url || ''); } })
      .catch(() => { if (alive.current) setError('Could not load the saved connection.'); });
  }, []);
  const cleanUrl = url.trim().replace(/\/+$/, '');
  const changed = cleanUrl !== (saved.url || '') || !!key.trim();
  const saveConnection = async () => {
    setBusy('save'); setError(''); setNote('');
    try {
      const d = await savedAsr({ url: cleanUrl, ...(key.trim() ? { key: key.trim() } : {}) });
      if (!alive.current) return;
      setSaved(d); setUrl(d.url || ''); setKey('');
      setNote(d.connected ? 'Saved. You will not need to paste the key again.' : d.url ? 'Address saved. Paste its key and save again.' : 'Saved connection removed.');
    } catch (e) {
      if (alive.current) setError(e instanceof TypeError ? 'Could not reach the server.' : e.message);
    } finally {
      if (alive.current) setBusy('');
    }
  };

  const callAsr = async (withFile) => {
    setBusy(withFile ? 'transcribe' : 'health');
    setError('');
    if (withFile) setResult(null); else setHealth(null);
    try {
      const token = getToken();
      const fd = new FormData();
      if (url.trim()) fd.append('url', url.trim());
      if (key.trim()) fd.append('key', key.trim());
      if (withFile && file) fd.append('file', file);
      const res = await fetch(`${VOICE_BASE_URL}/voice/admin/asr-test/`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
        credentials: 'include',
      });
      const body = await res.json().catch(() => ({}));
      if (!alive.current) return;
      if (!res.ok) { setError(body?.detail || `Request failed (${res.status}).`); return; }
      if (!withFile) { setHealth(body); return; }
      // Transcribing outlasts a web request, so the server does it in the background and we ask until it is ready.
      const giveUpAt = Date.now() + 20 * 60 * 1000;
      while (alive.current) {
        let answer = null;
        try {
          const now = getToken();
          answer = await fetch(`${VOICE_BASE_URL}/voice/admin/asr-test/?job=${body.job}`, {
            headers: now ? { Authorization: `Bearer ${now}` } : {}, credentials: 'include',
          });
        } catch { /* a network blip: ask again */ }
        if (!alive.current) return;
        if (answer && answer.status !== 202 && answer.status < 500) {
          const done = await answer.json().catch(() => ({}));
          if (!alive.current) return;
          if (answer.ok && done.status === 'done') setResult(done);
          else setError(done?.detail || `Request failed (${answer.status}).`);
          return;
        }
        if (Date.now() > giveUpAt) { setError('The transcription is taking too long. Try a shorter clip.'); return; }
        await new Promise(resolve => setTimeout(resolve, 3000));
      }
    } catch {
      if (alive.current) setError('Could not reach the server.');
    } finally {
      if (alive.current) setBusy('');
    }
  };

  const ratio = result && result.seconds_audio > 0 ? (result.seconds_compute / result.seconds_audio) : null;

  return (
    <div style={{ maxWidth: 820 }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>Swahili ASR test bench</h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 16px' }}>
        Save the model URL and key once, then upload an audio clip (wav / flac / ogg / mp3) to see the transcription and
        how long it took. The key is stored encrypted on the SENDA server and is never shown again.
      </p>

      <div className="senda-card" style={{ padding: 18, display: 'grid', gap: 14 }}>
        <label style={{ display: 'grid', gap: 5, fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>
          Model URL
          <input className="senda-input" value={url} onChange={e => setUrl(e.target.value)}
                 placeholder="https://…" />
        </label>
        <label style={{ display: 'grid', gap: 5, fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>
          API key (X-API-Key)
          <input className="senda-input" type="password" value={key} onChange={e => setKey(e.target.value)}
                 placeholder={saved.has_key && cleanUrl === saved.url ? 'Saved — leave empty to keep it' : 'paste the key for this address'} autoComplete="new-password" />
        </label>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{ border: '1px solid var(--line)' }}
                  disabled={!!busy || !url.trim()} onClick={() => callAsr(false)}>
            {busy === 'health' ? 'Checking…' : 'Check health'}
          </button>
          <button type="button" className="senda-btn senda-btn-sm" disabled={!!busy || !changed || (!cleanUrl && !saved.url)} onClick={saveConnection}>
            {busy === 'save' ? 'Saving…' : !cleanUrl && saved.url ? 'Remove saved connection' : 'Save connection'}
          </button>
          {note && !changed ? <span style={{ fontSize: 12.5, color: '#166534' }}>{note}</span> : null}
          {health && (
            <span className="senda-badge" style={{ background: health.ok ? '#dcfce7' : '#fee2e2', color: health.ok ? '#166534' : '#991b1b' }}>
              {health.ok ? 'Server OK' : `Not OK (${health.status_code ?? '—'})`}
              {health.health && typeof health.health === 'object' && health.health.base ? ` · ${health.health.base}` : ''}
            </span>
          )}
        </div>

        <label style={{ display: 'grid', gap: 5, fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' }}>
          Audio file
          <input type="file" accept="audio/*,.wav,.flac,.ogg,.mp3,.m4a" onChange={e => setFile(e.target.files?.[0] || null)}
                 style={{ fontSize: 13 }} />
        </label>

        <div>
          <button type="button" className="senda-btn senda-btn-sm" disabled={!!busy || !file} onClick={() => callAsr(true)}>
            <Sparkles style={{ width: 15, height: 15 }} />{busy === 'transcribe' ? 'Transcribing…' : 'Transcribe'}
          </button>
          <p style={{ fontSize: 12, color: 'var(--muted)', margin: '6px 0 0' }}>
            {busy === 'transcribe'
              ? 'Working in the background. Keep this page open; the text appears here when it is ready.'
              : 'Takes a little longer than the recording itself: a 2-minute call needs about 3 minutes. Up to 10 minutes of audio.'}
          </p>
        </div>

        {error && <div style={{ color: '#dc2626', fontSize: 13 }}>{error}</div>}

        {result && (
          <div className="senda-card" style={{ padding: 14, background: 'var(--tint)' }}>
            <div style={{ fontWeight: 600, marginBottom: 6, fontSize: 13 }}>Transcription</div>
            <div style={{ whiteSpace: 'pre-wrap', fontSize: 14, color: 'var(--text)' }}>{result.text || '(empty)'}</div>
            {(result.seconds_audio != null || result.seconds_compute != null) && (
              <div style={{ marginTop: 10, fontSize: 12, color: 'var(--muted)' }}>
                Audio: {result.seconds_audio}s · Compute: {result.seconds_compute}s
                {ratio != null ? ` · ${ratio.toFixed(2)}× real-time` : ''}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export default VoiceAsrTab;
