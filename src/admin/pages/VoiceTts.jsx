import React, { useEffect, useRef, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { AppContext, VOICE_BASE_URL, getToken, makeSendaSpeech } from '../core';

export function VoiceTtsTab() {
  const { showToast } = React.useContext(AppContext);
  const DEFAULT_TEXT = 'Karibu SENDA. Asante kwa kupiga simu. Tafadhali subiri kidogo, mhudumu wetu atakuhudumia hivi punde.';
  const [conn, setConn] = useState({ url: '', has_key: false, voice: '', connected: false });
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [voices, setVoices] = useState([]);
  const [voice, setVoice] = useState('');
  const [text, setText] = useState(DEFAULT_TEXT);
  const [busy, setBusy] = useState('load');   // '' | 'load' | 'connect' | 'voices' | 'speak' | 'choose'
  const [error, setError] = useState('');
  const [clips, setClips] = useState([]);     // newest first: { id, voiceLabel, text, src, seconds }
  const clipsRef = useRef([]);
  const aliveRef = useRef(true);
  useEffect(() => { clipsRef.current = clips; }, [clips]);
  useEffect(() => {
    aliveRef.current = true;
    return () => { aliveRef.current = false; clipsRef.current.forEach(c => URL.revokeObjectURL(c.src)); };
  }, []);

  const call = (path, method, body) => {
    const token = getToken();
    return fetch(`${VOICE_BASE_URL}${path}`, {
      method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      credentials: 'include',
    });
  };

  const loadVoices = async (chosen) => {
    setBusy('voices'); setError('');
    try {
      const res = await call('/voice/admin/tts-test/', 'POST', {});
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body?.detail || `Request failed (${res.status}).`); setVoices([]); return; }
      setVoices(body.voices || []);
      setVoice((body.voices || []).some(x => x.id === chosen) ? chosen : (body.default || body.voices?.[0]?.id || ''));
      if (!(body.voices || []).length) setError('The voice server has no voices installed.');
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    let alive = true;
    call('/voice/admin/senda-voice/', 'GET').then(r => r.json()).then(d => {
      if (!alive) return;
      setConn(d); setUrl(d.url || '');
      if (d.connected) loadVoices(d.voice); else setBusy('');
    }).catch(() => { if (alive) { setBusy(''); setError('Could not load the saved connection.'); } });
    return () => { alive = false; };
  }, []);

  const connect = async () => {
    setBusy('connect'); setError('');
    try {
      const res = await call('/voice/admin/senda-voice/', 'PUT', { url: url.trim(), ...(key.trim() ? { key: key.trim() } : {}) });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body?.detail || `Request failed (${res.status}).`); setBusy(''); return; }
      setConn(body); setUrl(body.url || ''); setKey('');
      if (body.connected) { showToast?.('Voice server connected.', 'success'); await loadVoices(body.voice); }
      else { setVoices([]); setBusy(''); if (body.url) setError('Paste the key for this address, then press Connect.'); else showToast?.('Voice server disconnected.', 'success'); }
    } catch {
      setError('Could not reach the server.'); setBusy('');
    }
  };

  const speak = async () => {
    setBusy('speak'); setError('');
    try {
      const made = await makeSendaSpeech(text.trim(), voice, () => aliveRef.current);
      if (!made) return;
      if (made.error) { setError(made.error); return; }
      const res = made.res;
      const blob = await res.blob();
      const label = voices.find(v => v.id === voice)?.label || voice;
      setClips(prev => {
        const next = [{ id: Date.now(), voiceLabel: label, text: text.trim(), src: URL.createObjectURL(blob), seconds: res.headers.get('X-Seconds') }, ...prev];
        next.slice(8).forEach(c => URL.revokeObjectURL(c.src));
        return next.slice(0, 8);
      });
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy('');
    }
  };

  const choose = async () => {
    setBusy('choose'); setError('');
    try {
      const res = await call('/voice/admin/senda-voice/', 'PUT', { voice });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) { setError(body?.detail || `Request failed (${res.status}).`); return; }
      setConn(body);
      showToast?.(`${voices.find(v => v.id === voice)?.label || voice} is now the chosen SENDA voice.`, 'success');
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy('');
    }
  };

  const lbl = { display: 'grid', gap: 5, fontSize: 12.5, fontWeight: 600, color: 'var(--muted)' };
  const chosenLabel = voices.find(v => v.id === conn.voice)?.label || conn.voice;
  const changed = url.trim().replace(/\/+$/, '') !== (conn.url || '') || !!key.trim();
  return (
    <div style={{ maxWidth: 820 }}>
      <h2 style={{ fontSize: 18, fontWeight: 700, margin: '0 0 4px', color: 'var(--text)' }}>SENDA voices — connect, listen and choose</h2>
      <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 16px' }}>
        Connect SENDA's own voice server once, then pick a voice, listen to any sentence in it, and save the one you want.
        Each sentence takes about a minute to generate on the current server, so this voice is for audio prepared ahead of a call, not for live speech.
      </p>

      <div className="senda-card" style={{ padding: 18, display: 'grid', gap: 14, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>Connection</div>
          <span className="senda-badge" style={{ background: conn.connected ? '#dcfce7' : '#f1f5f9', color: conn.connected ? '#166534' : '#475569' }}>
            {busy === 'load' ? 'Loading…' : conn.connected ? 'Connected' : 'Not connected'}
          </span>
          {conn.connected && conn.voice ? <span style={{ fontSize: 12.5, color: 'var(--muted)' }}>Chosen voice: <b style={{ color: 'var(--text)' }}>{chosenLabel}</b></span> : null}
        </div>
        <label style={lbl}>
          Voice server URL
          <input className="senda-input" value={url} onChange={e => setUrl(e.target.value)} placeholder="https://…/tts-api" />
        </label>
        <label style={lbl}>
          API key
          <input className="senda-input" type="password" value={key} onChange={e => setKey(e.target.value)} autoComplete="off"
                 placeholder={conn.has_key ? 'Saved — leave empty to keep it' : 'paste the voice server key'} />
        </label>
        <div>
          <button type="button" className="senda-btn senda-btn-sm" disabled={!!busy || !changed} onClick={connect}>
            {busy === 'connect' ? 'Saving…' : !url.trim() && conn.url ? 'Disconnect' : conn.connected ? 'Update connection' : 'Connect'}
          </button>
        </div>
      </div>

      {conn.connected && (
        <div className="senda-card" style={{ padding: 18, display: 'grid', gap: 14 }}>
          {voices.length === 0 ? (
            <div>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{ border: '1px solid var(--line)' }} disabled={!!busy} onClick={() => loadVoices(conn.voice)}>
                {busy === 'voices' ? 'Loading voices…' : 'Load voices'}
              </button>
            </div>
          ) : (
            <>
              <div style={lbl}>
                Voice
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  {voices.map(v => (
                    <button key={v.id} type="button" onClick={() => setVoice(v.id)} disabled={!!busy}
                            style={{ padding: '8px 14px', borderRadius: 99, fontSize: 13, fontWeight: 600, cursor: busy ? 'default' : 'pointer',
                                     border: `1px solid ${voice === v.id ? '#2563eb' : 'var(--line)'}`,
                                     background: voice === v.id ? '#dbeafe' : 'transparent', color: voice === v.id ? '#1d4ed8' : 'var(--text)' }}>
                      {v.label}{conn.voice === v.id ? ' ✓' : ''}
                    </button>
                  ))}
                </div>
              </div>
              <label style={lbl}>
                Sentence to speak ({text.trim().length}/300)
                <textarea className="senda-input" rows={3} maxLength={300} value={text} onChange={e => setText(e.target.value)} style={{ resize: 'vertical', fontFamily: 'inherit' }} />
              </label>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <button type="button" className="senda-btn senda-btn-sm" disabled={!!busy || !voice || !text.trim()} onClick={speak}>
                  <Sparkles style={{ width: 15, height: 15 }} />{busy === 'speak' ? 'Making the audio… (1–2 minutes)' : 'Listen'}
                </button>
                <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{ border: '1px solid var(--line)' }}
                        disabled={!!busy || !voice || voice === conn.voice} onClick={choose}>
                  {busy === 'choose' ? 'Saving…' : voice === conn.voice ? 'This is the chosen voice' : 'Use this voice'}
                </button>
                {busy === 'speak' && <span style={{ fontSize: 12, color: 'var(--muted)' }}>Keep this tab open.</span>}
              </div>
            </>
          )}

          {clips.map(c => (
            <div key={c.id} className="senda-card" style={{ padding: 14, background: 'var(--tint)' }}>
              <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 4 }}>{c.voiceLabel}{c.seconds ? <span style={{ fontWeight: 400, color: 'var(--muted)' }}> · generated in {c.seconds}s</span> : null}</div>
              <div style={{ fontSize: 12.5, color: 'var(--muted)', marginBottom: 8 }}>{c.text}</div>
              <audio controls src={c.src} style={{ width: '100%' }} />
            </div>
          ))}
        </div>
      )}

      {error && <div style={{ color: '#dc2626', fontSize: 13, marginTop: 12 }}>{error}</div>}
    </div>
  );
}

export default VoiceTtsTab;
