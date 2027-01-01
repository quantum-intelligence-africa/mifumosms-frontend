import React, { useCallback, useEffect, useRef, useState } from 'react';
import { visibleInterval } from '../../hooks/useVisibilityInterval';
import { createPortal } from 'react-dom';
import { AppContext, BRAND, StatTiles, ToneBadge, VOICE_BASE_URL, errorText, getToken, voiceAdminFetch } from '../core';

// ─── Live voice assistant (LiveKit) ───────────────────────────────────────────────
// The address, keys and voice of the real-time voice assistant (the one that hears the caller while it speaks). Saved here instead of in a
// server file: the secret is stored encrypted and is never shown again (the box stays empty; "saved" tells you one exists).
const LIVE_VOICE_MODELS = [
  { model: 'google/gemini-3.8-flash-tts', label: 'Gemini voices (female: Zephyr, Aoede, Kore, Leda)', voices: ['Zephyr', 'Aoede', 'Kore', 'Leda'] },
  { model: 'inworld/inworld-tts-2', label: 'Inworld (default voice)', voices: [] },
];

// SENDA staff's view of recording enhancement (noise-reduced copies of call recordings): what this server can run, how many copies are in
// each state, which organizations use it, and the latest failures, with one button to retry them. Organizations switch it on themselves
// (Call center, Set up, Recording enhancement); nothing here changes their settings.
function RecordingEnhancementCard() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [everyone, setEveryone] = useState(null);   // SENDA's switch: enhance every organization's recordings
  const [backfilling, setBackfilling] = useState(false);
  useEffect(() => { voiceAdminFetch('/voice/admin/settings/', {}, onLogout).then(res => { if (res.success) setEveryone(res.data?.enhancement_all !== false); }); }, [onLogout]);
  const toggleEveryone = (on) => {
    const before = everyone;
    setEveryone(on);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ enhancement_all: on }) }, onLogout).then(res => {
      if (!res.success) { setEveryone(before); showToast?.(res.error || 'Could not save.', 'error'); return; }
      showToast?.(on ? 'Every organization now gets enhanced recordings (from the next recording).' : 'Only organizations that switched it on get enhanced recordings.', 'success');
    });
  };
  const backfill = () => {
    setBackfilling(true);
    voiceAdminFetch('/voice/admin/recording-enhancement/', { method: 'POST', body: JSON.stringify({ action: 'backfill', days: 7 }) }, onLogout).then(res => {
      setBackfilling(false);
      if (res.success) { showToast?.(`${res.data?.queued || 0} recordings from the last 7 days queued for enhancement.`, 'success'); load(); }
      else showToast?.(res.error || 'Could not queue them.', 'error');
    });
  };
  const load = React.useCallback(() => {
    voiceAdminFetch('/voice/admin/recording-enhancement/', {}, onLogout).then(res => {
      if (res.success) { setData(res.data); setError(''); } else setError(errorText(res.error) || 'Could not load recording enhancement.');
    });
  }, [onLogout]);
  useEffect(() => { load(); return visibleInterval(load, 15000); }, [load]);
  const retry = () => {
    setBusy(true);
    voiceAdminFetch('/voice/admin/recording-enhancement/', { method: 'POST', body: JSON.stringify({ action: 'retry_failed' }) }, onLogout).then(res => {
      setBusy(false);
      if (res.success) { showToast?.(`${res.data?.queued || 0} failed copies queued again.`, 'success'); load(); }
      else showToast?.(res.error || 'Could not retry.', 'error');
    });
  };
  const card = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: '14px 16px', marginBottom: 14 };
  const pill = (ok) => ({ display: 'inline-block', padding: '2px 9px', borderRadius: 999, fontSize:12, fontWeight: 700, background: ok ? '#dcfce7' : '#f1f5f9', color: ok ? '#15803d' : '#64748b', marginRight: 6 });
  const cell = { padding: '5px 10px 5px 0', fontSize: 12, color: '#0f172a', verticalAlign: 'top' };
  const head = { ...cell, fontWeight: 700, color: '#475569' };
  const stat = (label, value, tone) => (
    <div style={{ flex: '1 1 90px', minWidth: 90 }}>
      <div style={{ fontSize: 20, fontWeight: 700, color: tone || '#0f172a' }}>{value}</div>
      <div style={{ fontSize:12, color: '#64748b' }}>{label}</div>
    </div>
  );
  return (
    <div style={card}>
      <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a' }}>Recording enhancement (noise-reduced copies)</div>
      {error && <p style={{ fontSize: 12, color: '#b91c1c', margin: '8px 0 0' }}>{error}</p>}
      <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'10px 0 4px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
        <input type="checkbox" checked={everyone === true} disabled={everyone === null} onChange={e => toggleEveryone(e.target.checked)} style={{marginTop:3}}/>
        <span><b>Enhance every organization's recordings</b>: each new recording gets a clearer, noise-reduced copy that the organization can hear and download, and call analysis reads it.</span>
      </label>
      <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',margin:'2px 0 8px'}}>
        <button className="senda-btn senda-btn-sm" disabled={backfilling} onClick={backfill}>{backfilling ? 'Queueing...' : 'Enhance the last 7 days of recordings'}</button>
        <span style={{fontSize:12,color:'#64748b'}}>Up to 200 at a time, newest first. Press again for more.</span>
      </div>
      {data && (() => {
        const anyEngine = Object.values(data.engines_available || {}).some(Boolean);
        const steps = [
          { ok: !!data.engines_available?.ffmpeg, text: 'ffmpeg is installed on the voice server' },
          { ok: data.queue !== '(default worker)', text: 'It has its own worker queue (ENHANCE_QUEUE), so it never slows live calls' },
          { ok: data.organizations.length > 0, text: 'An organization has switched it on (Call center, Set up, Recording enhancement)' },
          { ok: (data.totals.ready || 0) > 0, text: 'A first enhanced copy has been made' },
        ];
        const [bg, fg, label] = !anyEngine ? ['#fef2f2', '#b91c1c', 'Needs setup']
          : data.totals.failed > 0 ? ['#fffbeb', '#b45309', 'Working, but some copies failed']
          : steps.every(x => x.ok) ? ['#f0fdf4', '#15803d', 'Working']
          : ['#eff6ff', '#084BB3', 'Almost ready'];
        return (
          <div style={{background:bg,borderRadius:10,padding:'10px 12px',margin:'10px 0'}}>
            <div style={{fontSize:13,fontWeight:700,color:fg,marginBottom:steps.every(x => x.ok) ? 0 : 6}}>{label}</div>
            {!steps.every(x => x.ok) && steps.map(x => (
              <div key={x.text} style={{fontSize:12,color:x.ok ? '#15803d' : '#475569',lineHeight:1.7}}>{x.ok ? '\u2713' : '\u25CB'} {x.text}</div>
            ))}
          </div>
        );
      })()}
      {data && (
        <>
          <div style={{ margin: '8px 0 10px', fontSize: 12, color: '#475569' }}>
            This server can run:{' '}
            {['ffmpeg', 'deepfilter', 'rnnoise'].map(e => <span key={e} style={pill(!!data.engines_available?.[e])}>{e}{data.engines_available?.[e] ? '' : ' (not installed)'}</span>)}
            <span style={{ marginLeft: 6 }}>Queue: <b>{data.queue}</b></span>
          </div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 6 }}>
            {stat('Ready', data.totals.ready, '#15803d')}
            {stat('Waiting', data.totals.pending)}
            {stat('Processing', data.totals.processing)}
            {stat('Failed', data.totals.failed, data.totals.failed ? '#b91c1c' : undefined)}
            {stat('Skipped (silent)', data.totals.skipped)}
            {stat('Last 24 h: ready', data.last_24h.ready, '#15803d')}
            {stat('Last 24 h: failed', data.last_24h.failed, data.last_24h.failed ? '#b91c1c' : undefined)}
          </div>
          <div style={{ fontSize: 12, fontWeight: 700, color: '#475569', margin: '10px 0 4px' }}>Organizations using it</div>
          {data.organizations.length === 0 ? (
            <p style={{ fontSize: 12, color: '#64748b', margin: 0 }}>None yet. An organization owner turns it on in Call center, Set up, Recording enhancement.</p>
          ) : (
            <table style={{ borderCollapse: 'collapse', width: '100%' }}>
              <thead><tr><th style={head}>Organization</th><th style={head}>Engine</th><th style={head}>Strength</th><th style={head}>Auto</th><th style={head}>Transcribe copy</th><th style={head}>Ready</th><th style={head}>Waiting</th><th style={head}>Failed</th></tr></thead>
              <tbody>
                {data.organizations.map(o => (
                  <tr key={o.tenant_id} style={{ borderTop: '1px solid #f1f5f9' }}>
                    <td style={cell}>{o.tenant}</td><td style={cell}>{o.engine}</td><td style={cell}>{o.intensity}</td>
                    <td style={cell}>{o.auto ? 'yes' : 'no'}</td><td style={cell}>{o.transcribe_enhanced ? 'yes' : 'no'}</td>
                    <td style={cell}>{o.ready}</td><td style={cell}>{o.waiting}</td><td style={{ ...cell, color: o.failed ? '#b91c1c' : '#0f172a' }}>{o.failed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {data.recent_failures.length > 0 && (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', margin: '12px 0 4px' }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: '#475569' }}>Latest failures</span>
                <button className="senda-btn senda-btn-sm" disabled={busy} onClick={retry}>{busy ? 'Queueing...' : 'Retry all failed'}</button>
              </div>
              <table style={{ borderCollapse: 'collapse', width: '100%' }}>
                <tbody>
                  {data.recent_failures.map(f => (
                    <tr key={f.recording_id} style={{ borderTop: '1px solid #f1f5f9' }}>
                      <td style={cell}>{f.tenant}</td><td style={cell}>{f.engine}</td>
                      <td style={{ ...cell, color: '#b91c1c' }}>{f.error || 'Failed'}</td>
                      <td style={cell}>{f.at ? new Date(f.at).toLocaleString() : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
      <p style={{ fontSize: 12, color: '#64748b', margin: '10px 0 0' }}>
        The original recording is never changed. On the voice server: <code>python manage.py enhancement_selftest</code> checks every installed engine,
        <code> enhance_recordings</code> makes copies of recent recordings, <code>compare_enhancement &lt;recording-id&gt;</code> compares transcripts.
      </p>
    </div>
  );
}

function LiveVoiceCard() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [saved, setSaved]   = useState(null);        // what the server returned (never contains the secret)
  const [form, setForm]     = useState({ url: '', api_key: '', api_secret: '', tts_model: '', tts_voice: '', stt_model: '', llm_model: '', sip_host: '' });
  const [phoneBusy, setPhoneBusy] = useState(false);
  const [phoneResult, setPhoneResult] = useState(null);
  const [busy, setBusy]     = useState(false);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState(null);
  const [advanced, setAdvanced] = useState(false);
  const label = { fontSize:12, fontWeight: 700, color: '#475569' };
  const box = { display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 260px' };

  const apply = (lk) => {
    setSaved(lk);
    setForm({ url: lk.url || '', api_key: lk.api_key || '', api_secret: '', tts_model: lk.tts_model || '', tts_voice: lk.tts_voice || '', stt_model: lk.stt_model || '', llm_model: lk.llm_model || '', sip_host: lk.sip_host || '' });
  };
  useEffect(() => {
    voiceAdminFetch('/voice/admin/settings/', {}, onLogout).then(res => { if (res.success && res.data?.livekit) apply(res.data.livekit); });
  }, [onLogout]);   // eslint-disable-line react-hooks/exhaustive-deps

  const set = (key, value) => { setForm(f => ({ ...f, [key]: value })); setResult(null); };
  const changed = !!saved && (form.api_secret !== '' || ['url', 'api_key', 'tts_model', 'tts_voice', 'stt_model', 'llm_model', 'sip_host'].some(k => (form[k] || '') !== (saved[k] || '')));
  const preset = LIVE_VOICE_MODELS.find(m => m.model === form.tts_model);

  const save = () => {
    setBusy(true);
    const body = { url: form.url, api_key: form.api_key, tts_model: form.tts_model, tts_voice: form.tts_voice, stt_model: form.stt_model, llm_model: form.llm_model, sip_host: form.sip_host };
    if (form.api_secret) body.api_secret = form.api_secret;   // empty = keep the saved secret
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ livekit: body }) }, onLogout).then(res => {
      setBusy(false);
      // On a refusal the server's field messages arrive in res.errors (this helper puts a joined text in res.error, which is "[object Object]" for a nested reply).
      if (!res.success) { showToast?.(Object.values(res.errors?.livekit || {}).join(' ') || (typeof res.error === 'string' && !res.error.includes('[object') ? res.error : '') || 'Could not save.', 'error'); return; }
      apply(res.data.livekit); setResult(null);
      showToast?.('Live voice settings saved.', 'success');
    });
  };
  const test = () => {
    setTesting(true); setResult(null);
    voiceAdminFetch('/voice/admin/livekit/test/', { method: 'POST' }, onLogout).then(res => {
      setTesting(false);
      setResult(res.success ? res.data : { ok: false, message: res.error || 'The test could not run.' });
    });
  };

  const syncPhone = () => {
    setPhoneBusy(true); setPhoneResult(null);
    voiceAdminFetch('/voice/admin/livekit/phone/sync/', { method: 'POST' }, onLogout).then(res => {
      setPhoneBusy(false);
      setPhoneResult(res.success ? res.data : { ok: false, message: res.error || 'Could not update the phone connection.' });
    });
  };

  if (!saved) return null;
  return (
    <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Live voice assistant (LiveKit)</div>
        <span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:saved.available ? '#d1fae5' : '#f1f5f9',color:saved.available ? '#065f46' : '#64748b'}}>
          {saved.available ? 'Set up' : 'Not set up'}
        </span>
      </div>
      <p style={{fontSize:12,color:'#64748b',margin:'4px 0 10px',lineHeight:1.5}}>
        The assistant that hears the caller while it speaks and stops when they talk. Create a project at cloud.livekit.io, then copy its address, an API key and the secret (LiveKit shows the secret once, so create a new key if you lost it).
        Until these are saved, customers do not see the "Talk live" test button. The secret is stored encrypted and never shown again. Changing the address or keys restarts the voice agent by itself within a minute, when no conversation is in progress. The voice applies from the next conversation.
      </p>
      <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
        <div style={box}>
          <label style={label}>LiveKit address</label>
          <input className="senda-input" style={{height:36,fontSize:13}} value={form.url} placeholder="wss://your-project.livekit.cloud" onChange={e => set('url', e.target.value)} autoComplete="off"/>
        </div>
        <div style={box}>
          <label style={label}>API key</label>
          <input className="senda-input" style={{height:36,fontSize:13}} value={form.api_key} placeholder="API…" onChange={e => set('api_key', e.target.value)} autoComplete="off"/>
        </div>
        <div style={box}>
          <label style={label}>API secret {saved.secret_set && <span style={{color:'#15803d'}}>· saved</span>}</label>
          <input className="senda-input" style={{height:36,fontSize:13}} type="password" value={form.api_secret} onChange={e => set('api_secret', e.target.value)} autoComplete="new-password"
            placeholder={saved.secret_set ? 'Saved. Leave empty to keep it' : 'Paste the secret'}/>
        </div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:10}}>
        <div style={box}>
          <label style={label}>SIP address (for real phone calls)</label>
          <input className="senda-input" style={{height:36,fontSize:13}} value={form.sip_host} placeholder="xxxx.sip.livekit.cloud" onChange={e => set('sip_host', e.target.value)} autoComplete="off"/>
          <span style={{fontSize:12,color:'#64748b'}}>LiveKit Cloud, Project settings, "SIP URI". Owners then set a number's callback in Africa's Talking to <b>trunk:</b> followed by this address.</span>
        </div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:10}}>
        <div style={box}>
          <label style={label}>Voice</label>
          <select className="senda-input" style={{height:36,fontSize:13}} value={preset ? preset.model : (form.tts_model ? '__custom__' : '')}
            onChange={e => { const m = e.target.value; if (m === '__custom__') return; const p = LIVE_VOICE_MODELS.find(x => x.model === m); setForm(f => ({ ...f, tts_model: m, tts_voice: p?.voices[0] || '' })); setResult(null); }}>
            <option value="">Server default{saved.using?.tts_model ? ` (${saved.using.tts_model}${saved.using.tts_voice ? ' · ' + saved.using.tts_voice : ''})` : ''}</option>
            {LIVE_VOICE_MODELS.map(m => <option key={m.model} value={m.model}>{m.label}</option>)}
            {form.tts_model && !preset && <option value="__custom__">{form.tts_model} (custom)</option>}
          </select>
        </div>
        {preset && preset.voices.length > 0 && (
          <div style={box}>
            <label style={label}>Voice name</label>
            <select className="senda-input" style={{height:36,fontSize:13}} value={form.tts_voice} onChange={e => set('tts_voice', e.target.value)}>
              {preset.voices.map(v => <option key={v} value={v}>{v}</option>)}
            </select>
          </div>
        )}
      </div>
      <button type="button" onClick={() => setAdvanced(a => !a)} style={{marginTop:8,background:'none',border:'none',color:BRAND,fontSize:12,fontWeight:700,cursor:'pointer',padding:0}}>
        {advanced ? '▾ Hide advanced settings' : '▸ Advanced settings (rarely needed)'}
      </button>
      {advanced && (
        <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:8}}>
          {[['stt_model', 'Speech-to-text model', 'cartesia/ink-whisper'], ['llm_model', 'Language model', 'openai/gpt-4.1-mini'], ['tts_model', 'Voice model (exact name)', 'google/gemini-3.8-flash-tts'], ['tts_voice', 'Voice name (exact)', 'Zephyr']].map(([key, text, ph]) => (
            <div key={key} style={box}>
              <label style={label}>{text}</label>
              <input className="senda-input" style={{height:36,fontSize:13}} value={form[key]} placeholder={ph} onChange={e => set(key, e.target.value)} autoComplete="off"/>
            </div>
          ))}
          <div style={{flexBasis:'100%',fontSize:12,color:'#64748b'}}>Leave a box empty to use the server default. Swahili quality differs a lot between models: try a voice before using it with customers.</div>
        </div>
      )}
      <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:12}}>
        <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={busy || !changed} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={testing || changed || !saved.available} onClick={test}
          title={changed ? 'Save first: the test uses the saved settings' : ''}>{testing ? 'Testing…' : 'Test connection'}</button>
        {result && <span style={{fontSize:12.5,fontWeight:600,color:result.ok ? '#15803d' : '#b91c1c'}}>{result.message}</span>}
      </div>
      <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:10,paddingTop:10,borderTop:'1px solid #f1f5f9'}}>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={phoneBusy || changed || !saved.available} onClick={syncPhone}
          title="Makes LiveKit accept phone calls for the numbers whose owners switched the live assistant on">{phoneBusy ? 'Updating…' : 'Update phone connection'}</button>
        <span style={{fontSize:12,color:'#64748b'}}>{saved.phone_ready ? 'LiveKit is set to accept phone calls for the switched-on numbers.' : 'No number is connected yet. Owners switch a number on under Voice, Phone Numbers.'}</span>
        {phoneResult && <span style={{fontSize:12.5,fontWeight:600,color:phoneResult.ok ? '#15803d' : '#b91c1c'}}>{phoneResult.message}</span>}
      </div>
    </div>
  );
}

// Caller-name lookup (Abliner): the API key that lets SENDA show WHO is calling (the number's registered name) when the
// caller is not already in the organization's contacts. Key is write-only — the server only ever says whether one is saved.
function CallerNameLookupCard() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [keySet, setKeySet] = useState(null);   // null until loaded; then true/false
  const [key, setKey]       = useState('');
  const [busy, setBusy]     = useState(false);
  const label = { fontSize:12, fontWeight: 700, color: '#475569' };

  useEffect(() => {
    voiceAdminFetch('/voice/admin/settings/', {}, onLogout).then(res => { if (res.success) setKeySet(!!res.data?.abliner?.key_set); });
  }, [onLogout]);

  const save = () => {
    const trimmed = key.trim();
    if (!trimmed) return;
    setBusy(true);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ abliner_api_key: trimmed }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.('Could not save the key.', 'error'); return; }
      setKeySet(!!res.data?.abliner?.key_set); setKey('');
      showToast?.('Caller-name lookup saved.', 'success');
    });
  };
  const clear = () => {
    setBusy(true);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ clear_abliner_key: true }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.('Could not remove the key.', 'error'); return; }
      setKeySet(false); setKey('');
      showToast?.('Caller-name lookup turned off.', 'success');
    });
  };

  if (keySet === null) return null;
  return (
    <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Caller name lookup (Abliner)</div>
        <span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:keySet ? '#d1fae5' : '#f1f5f9',color:keySet ? '#065f46' : '#64748b'}}>
          {keySet ? 'On' : 'Off'}
        </span>
      </div>
      <p style={{fontSize:12,color:'#64748b',margin:'4px 0 10px',lineHeight:1.5}}>
        Shows WHO is calling — the number's registered name — when the caller is not already saved as a contact. Get a key from abliner.net and paste it here.
        Results are cached so the same number is not looked up twice. The key is stored encrypted and never shown again. Leave empty to keep the saved key.
      </p>
      <div style={{display:'flex',gap:8,alignItems:'flex-end',flexWrap:'wrap'}}>
        <div style={{display:'flex',flexDirection:'column',gap:4,flex:'1 1 280px'}}>
          <label style={label}>Abliner API key {keySet && <span style={{color:'#15803d'}}>· saved</span>}</label>
          <input className="senda-input" style={{height:36,fontSize:13}} type="password" value={key} onChange={e => setKey(e.target.value)} autoComplete="new-password"
            placeholder={keySet ? 'Saved. Leave empty to keep it' : 'Paste the Abliner API key'}/>
        </div>
        <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={busy || !key.trim()} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        {keySet && <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={busy} onClick={clear}>Turn off</button>}
      </div>
    </div>
  );
}

// LiveKit OUTBOUND SIP trunk: the self-hosted SIP gateway that lets the mobile app PLACE calls (deploy/livekit-sip-gateway).
// Enter the gateway address + the shared SIP auth, press Sync — the server creates the LiveKit outbound trunk.
function LiveKitOutboundCard() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [saved, setSaved] = useState(null);
  const [form, setForm]   = useState({ address: '', number: '', user: '', password: '', trunk_id: '' });
  const [busy, setBusy]   = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [result, setResult] = useState(null);
  const label = { fontSize:12, fontWeight: 700, color: '#475569' };
  const box = { display: 'flex', flexDirection: 'column', gap: 4, flex: '1 1 220px' };

  const apply = (ob) => {
    setSaved(ob);
    setForm({ address: ob.address || '', number: ob.number || '', user: ob.user || '', password: '', trunk_id: ob.trunk_id || '' });
  };
  useEffect(() => {
    voiceAdminFetch('/voice/admin/settings/', {}, onLogout).then(res => { if (res.success && res.data?.livekit_outbound) apply(res.data.livekit_outbound); });
  }, [onLogout]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setResult(null); };
  const changed = !!saved && (form.password !== '' || ['address', 'number', 'user', 'trunk_id'].some(k => (form[k] || '') !== (saved[k] || '')));

  const save = () => {
    setBusy(true);
    const body = { address: form.address, number: form.number, user: form.user, trunk_id: form.trunk_id };
    if (form.password) body.password = form.password;
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ livekit_outbound: body }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.('Could not save.', 'error'); return; }
      apply(res.data.livekit_outbound);
      showToast?.('Outbound trunk settings saved.', 'success');
    });
  };
  const sync = () => {
    setSyncing(true); setResult(null);
    voiceAdminFetch('/voice/admin/livekit/outbound/sync/', { method: 'POST' }, onLogout).then(res => {
      setSyncing(false);
      setResult(res.success ? res.data : { ok: false, message: res.error || 'Sync failed.' });
      if (res.success && res.data?.trunk_id) setSaved(s => ({ ...(s || {}), trunk_id: res.data.trunk_id }));
    });
  };

  if (!saved) return null;
  const ready = !!saved.trunk_id;
  return (
    <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>In-app outbound calls (LiveKit SIP gateway)</div>
        <span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:ready ? '#d1fae5' : '#f1f5f9',color:ready ? '#065f46' : '#64748b'}}>
          {ready ? 'Trunk set' : 'Not set up'}
        </span>
      </div>
      <p style={{fontSize:12,color:'#64748b',margin:'4px 0 10px',lineHeight:1.5}}>
        Lets agents PLACE calls from the SENDA app. Point this at your self-hosted SIP gateway (see deploy/livekit-sip-gateway):
        enter its public IP and the shared SIP username/password you set in the gateway's .env, Save, then press Sync. The password is stored encrypted and never shown again.
      </p>
      <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
        <div style={box}>
          <label style={label}>Gateway address</label>
          <input className="senda-input" style={{height:36,fontSize:13}} value={form.address} placeholder="203.0.113.10" onChange={e => set('address', e.target.value)} autoComplete="off"/>
        </div>
        <div style={box}>
          <label style={label}>Caller ID (E.164)</label>
          <input className="senda-input" style={{height:36,fontSize:13}} value={form.number} placeholder="+255699920088" onChange={e => set('number', e.target.value)} autoComplete="off"/>
        </div>
      </div>
      <div style={{display:'flex',gap:10,flexWrap:'wrap',marginTop:10}}>
        <div style={box}>
          <label style={label}>SIP username</label>
          <input className="senda-input" style={{height:36,fontSize:13}} value={form.user} placeholder="senda_livekit" onChange={e => set('user', e.target.value)} autoComplete="off"/>
        </div>
        <div style={box}>
          <label style={label}>SIP password {saved.pass_set && <span style={{color:'#15803d'}}>· saved</span>}</label>
          <input className="senda-input" style={{height:36,fontSize:13}} type="password" value={form.password} onChange={e => set('password', e.target.value)} autoComplete="new-password"
            placeholder={saved.pass_set ? 'Saved. Leave empty to keep it' : 'Shared SIP secret'}/>
        </div>
      </div>
      <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginTop:12}}>
        <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={busy || !changed} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={syncing || changed || !form.address} onClick={sync}
          title={changed ? 'Save first' : 'Create/update the LiveKit outbound trunk'}>{syncing ? 'Syncing…' : 'Sync trunk'}</button>
        {result && <span style={{fontSize:12.5,fontWeight:600,color:result.ok ? '#15803d' : '#b91c1c'}}>{result.message}</span>}
        {ready && !result && <span style={{fontSize:12,color:'#64748b'}}>Trunk id: {saved.trunk_id}</span>}
      </div>
    </div>
  );
}

// A group of platform voice settings: a heading, one line saying what they are for, then the cards.
function VoiceSettingsGroup({ id, title, hint, children }) {
  return (
    <section id={id} style={{marginBottom:26,scrollMarginTop:12}}>
      <div style={{marginBottom:10}}>
        <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>{title}</h3>
        <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0'}}>{hint}</p>
      </div>
      {children}
    </section>
  );
}

// "Jump to" chips at the top of the settings tab, so nobody scrolls through a long page to find one setting.
function VoiceSettingsJump({ items }) {
  return (
    <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:18}}>
      <span style={{fontSize:12,color:'#64748b',alignSelf:'center'}}>Jump to:</span>
      {items.map(([id, label]) => (
        <button key={id} onClick={() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          style={{padding:'5px 12px',borderRadius:999,border:'1px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,color:'#334155',cursor:'pointer'}}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function VoiceNumbersTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [search, setSearch]   = useState('');
  const [busyId, setBusyId]   = useState(null);
  const [callSummaryEmails, setCallSummaryEmails] = useState(false); // per-call / digest "Muhtasari wa simu" emails; off = only the 24-hour and 7-day PDF reports
  const [helpNumber, setHelpNumber] = useState('');                   // the number on the website's "Need help? Call us" button
  const [helpSaved, setHelpSaved]   = useState('');
  const [diarizeMono, setDiarizeMono] = useState(false);              // speaker separation on short single-channel recordings
  const [noiseClean, setNoiseClean] = useState('ffmpeg');       // background-noise cleanup before transcription: off / ffmpeg / deepfilter
  const [noiseAvail, setNoiseAvail] = useState({ ffmpeg: true, deepfilter: false });
  const [aiAll, setAiAll] = useState(true);                 // AI call analysis for every organization, one switch (on by default)
  const [enforcePlan, setEnforcePlan] = useState(true);      // organizations with no active plan hear two beeps (and plan limits apply)
  const [builtInMusic, setBuiltInMusic] = useState(true);   // SENDA's own waiting-music file on or off for the whole platform
  const [defaultMsg, setDefaultMsg] = useState('');   // what callers hear on any switched-off number without its own message
  const [defaultDraft, setDefaultDraft] = useState('');
  const [voices, setVoices] = useState([]);               // the voices that can read the message
  const [defaultVoice, setDefaultVoice] = useState('');
  const [voiceDraft, setVoiceDraft] = useState('');
  // When call summaries are emailed to organizations: after each call, or one digest at chosen times of the day.
  const [sumMode, setSumMode]   = useState('instant');
  const [covers, setCovers]       = useState('last_24h');   // what the report sent at the set times covers
  const [sumTimes, setSumTimes] = useState([]);
  const [sumTz, setSumTz]       = useState('Africa/Dar_es_Salaam');
  const [sumTzList, setSumTzList] = useState(['Africa/Dar_es_Salaam']);
  const [sumSaved, setSumSaved] = useState('');
  const [sumBusy, setSumBusy]   = useState(false);
  // Line-health alerts: a line getting a burst of ultra-short inbound calls (not connecting) alerts platform ops.
  const SC_DEFAULT = { enabled:false, max_seconds:5, min_count:5, window_minutes:120, cooldown_minutes:360, emails:'', whatsapp:'', wa_template:'', wa_language:'en' };
  const [sc, setSc] = useState(SC_DEFAULT);
  const [scSaved, setScSaved] = useState(JSON.stringify(SC_DEFAULT));
  const [scBusy, setScBusy] = useState(false);
  // Letting an organization delete its call logs (for a limited time). Staff decide; the organization cannot allow itself.
  const [grants, setGrants]     = useState([]);
  const [delQ, setDelQ]         = useState('');
  const [delHits, setDelHits]   = useState([]);
  const [delOrg, setDelOrg]     = useState(null);
  const [delHours, setDelHours] = useState(24);
  const [delReason, setDelReason] = useState('');
  const [delBusy, setDelBusy]   = useState(false);
  const [delLog, setDelLog]     = useState(null);   // null = hidden, array = the ledger of deleted calls
  const [hearing, setHearing] = useState('');            // voice id being fetched/played ('' = none)
  const audioRef = useRef(null);
  // Speak the text in a voice so the admin hears it before saving. The server makes the audio; no key is in the browser.
  const hear = async (voiceId, text) => {
    if (hearing) { audioRef.current?.pause(); setHearing(''); return; }
    const voice = voiceId || defaultVoice || voices[0]?.id;
    if (!voice) return;
    setHearing(voice);
    try {
      const token = getToken();
      const res = await fetch(`${VOICE_BASE_URL}/voice/ivr/voices/preview/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ voice, text: (text || '').trim() || defaultMsg || 'Namba unayopiga haipatikani kwa sasa.' }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        showToast?.(body.detail || 'Could not play the voice.', 'error');
        setHearing('');
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const audio = new Audio(url);
      audioRef.current = audio;
      const done = () => { URL.revokeObjectURL(url); setHearing(''); };
      audio.onended = done; audio.onerror = done;
      await audio.play();
    } catch {
      showToast?.('Could not play the voice.', 'error');
      setHearing('');
    }
  };
  const voiceName = (id) => (voices.find(v => v.id === id)?.label || id || '').split(' — ')[0];
  const [msgEdit, setMsgEdit] = useState(null);           // { row, text } while editing one number's message
  // Assign a number to an organization: search it, then pick a listed number or type one.
  const [assign, setAssign]   = useState(null);           // null = closed
  const [orgHits, setOrgHits] = useState([]);


  const [pool, setPool]       = useState([]);          // provider entries (to connect a typed number to)
  const [view, setView]       = useState('numbers');   // 'numbers' = the numbers table, 'settings' = every platform voice setting, grouped
  const [lineFilter, setLineFilter] = useState('all'); // all | active | off | unconnected

  useEffect(() => {
    voiceAdminFetch('/voice/admin/settings/', {}, onLogout).then(res => {
      if (res.success) {
        setBuiltInMusic(res.data?.built_in_waiting_music !== false);
        setEnforcePlan(res.data?.enforce_plan !== false);
        setAiAll(res.data?.ai_analysis_all !== false);
        setNoiseClean(res.data?.noise_cleanup || 'ffmpeg'); setNoiseAvail(res.data?.noise_cleanup_available || { ffmpeg: true, deepfilter: false });
        setCallSummaryEmails(res.data?.call_summary_emails === true);
        setDiarizeMono(res.data?.diarize_mono_calls === true);
        setHelpNumber(res.data?.help_call_number || ''); setHelpSaved(res.data?.help_call_number || '');
        setDefaultMsg(res.data?.inactive_message || ''); setDefaultDraft(res.data?.inactive_message || '');
        setVoices(res.data?.voices || []); setDefaultVoice(res.data?.inactive_voice || ''); setVoiceDraft(res.data?.inactive_voice || '');
        const mode = res.data?.summary_mode || 'instant', times = res.data?.summary_digest_times || [], tz = res.data?.summary_timezone || 'Africa/Dar_es_Salaam';
        const cov = res.data?.timed_report_covers || 'last_24h';
        setSumMode(mode); setSumTimes(times); setSumTz(tz); setCovers(cov); setSumTzList(res.data?.summary_timezones || [tz]);
        setSumSaved(JSON.stringify([mode, times, tz, cov]));
        const a = res.data?.short_call_alerts;
        if (a) { const next = { ...SC_DEFAULT, ...a }; setSc(next); setScSaved(JSON.stringify(next)); }
      }
    });
  }, [onLogout]);

  const scDirty = JSON.stringify(sc) !== scSaved;
  const scField = (k, v) => setSc(prev => ({ ...prev, [k]: v }));
  const saveShortCallAlerts = () => {
    const payload = {
      short_call_alert_enabled: !!sc.enabled,
      short_call_max_seconds: Number(sc.max_seconds) || 5,
      short_call_min_count: Number(sc.min_count) || 5,
      short_call_window_minutes: Number(sc.window_minutes) || 120,
      short_call_cooldown_minutes: Number(sc.cooldown_minutes) || 360,
      short_call_alert_emails: sc.emails || '', short_call_alert_whatsapp: sc.whatsapp || '',
      short_call_wa_template: sc.wa_template || '', short_call_wa_language: sc.wa_language || 'en',
    };
    setScBusy(true);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify(payload) }, onLogout).then(res => {
      setScBusy(false);
      if (!res.success) { showToast?.(res.error || 'Could not save the alert settings.', 'error'); return; }
      const a = res.data?.short_call_alerts; if (a) { const next = { ...SC_DEFAULT, ...a }; setSc(next); setScSaved(JSON.stringify(next)); }
      showToast?.('Line-health alert settings saved.', 'success');
    });
  };

  // Takes effect on the next call, without restarting anything.
  const saveEnforcePlan = (on) => {
    const before = enforcePlan;
    setEnforcePlan(on);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ enforce_plan: on }) }, onLogout).then(res => {
      if (!res.success) { setEnforcePlan(before); showToast?.(res.error || 'Could not save the plan setting.', 'error'); return; }
      showToast?.(on ? 'Plans are enforced: organizations with no active plan hear two beeps.' : 'Plans are not enforced: every number works, plan or not.', 'success');
    });
  };

  const saveBuiltInMusic = (on) => {
    const before = builtInMusic;
    setBuiltInMusic(on);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ built_in_waiting_music: on }) }, onLogout).then(res => {
      if (!res.success) { setBuiltInMusic(before); showToast?.(res.error || 'Could not save the waiting-music setting.', 'error'); return; }
      showToast?.(on ? "SENDA's waiting music is on." : "SENDA's waiting music is off: the provider's own tone is used.", 'success');
    });
  };
  // A platform switch: saved the moment it is clicked, effective from the next job or email, nothing to restart.
  const saveFlag = (key, on, setter, before, messages) => {
    setter(on);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ [key]: on }) }, onLogout).then(res => {
      if (!res.success) { setter(before); showToast?.(res.error || 'Could not save the setting.', 'error'); return; }
      showToast?.(on ? messages[0] : messages[1], 'success');
    });
  };
  const saveHelpNumber = () => {
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ help_call_number: helpNumber }) }, onLogout).then(res => {
      if (!res.success) { showToast?.(res.data?.help_call_number || res.error || 'Could not save the number.', 'error'); return; }
      setHelpNumber(res.data.help_call_number || ''); setHelpSaved(res.data.help_call_number || '');
      showToast?.(res.data.help_call_number ? 'The website button now shows this number.' : 'The website button is hidden.', 'success');
    });
  };
  const saveDefault = () => {
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ inactive_message: defaultDraft, inactive_voice: voiceDraft }) }, onLogout).then(res => {
      if (!res.success) { showToast?.(res.error || 'Could not save the message.', 'error'); return; }
      setDefaultMsg(res.data.inactive_message); setDefaultVoice(res.data.inactive_voice);
      showToast?.('Default message and voice saved.', 'success');
    });
  };

  const loadGrants = () => voiceAdminFetch('/voice/admin/call-deletion/', {}, onLogout).then(res => { if (res.success) setGrants(res.data || []); });
  useEffect(() => { loadGrants(); }, [onLogout]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (delOrg || delQ.trim().length < 2) { setDelHits([]); return; }
    const id = setTimeout(() => {
      voiceAdminFetch(`/voice/admin/tenants/?q=${encodeURIComponent(delQ.trim())}`, {}, onLogout).then(res => { if (res.success) setDelHits(res.data || []); });
    }, 300);
    return () => clearTimeout(id);
  }, [delQ, delOrg, onLogout]);
  const allowDeletion = () => {
    if (!delOrg) return;
    setDelBusy(true);
    voiceAdminFetch('/voice/admin/call-deletion/', { method: 'POST', body: JSON.stringify({ tenant_id: delOrg.id, hours: Number(delHours), reason: delReason.trim() }) }, onLogout).then(res => {
      setDelBusy(false);
      if (!res.success) { showToast?.(res.error || 'Could not allow deletion.', 'error'); return; }
      setGrants(res.data || []); setDelOrg(null); setDelQ(''); setDelReason('');
      showToast?.('Deleting call logs is allowed for that organization until the time shown.', 'success');
    });
  };
  const revokeDeletion = (g) => {
    voiceAdminFetch(`/voice/admin/call-deletion/${g.id}/revoke/`, { method: 'POST' }, onLogout).then(res => {
      if (!res.success) { showToast?.(res.error || 'Could not switch it off.', 'error'); return; }
      loadGrants(); showToast?.('Deleting call logs is switched off for that organization.', 'success');
    });
  };
  const showDeletedLog = () => voiceAdminFetch('/voice/admin/call-deletion/log/', {}, onLogout).then(res => { if (res.success) setDelLog(res.data || []); });
  const sumNow = JSON.stringify([sumMode, [...sumTimes].sort(), sumTz, covers]);
  const sumValid = sumMode === 'instant' || (sumTimes.length > 0 && sumTimes.every(t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)));
  const saveSummary = () => {
    setSumBusy(true);
    voiceAdminFetch('/voice/admin/settings/', { method: 'PATCH', body: JSON.stringify({ summary_mode: sumMode, summary_digest_times: sumTimes, summary_timezone: sumTz, timed_report_covers: covers }) }, onLogout).then(res => {
      setSumBusy(false);
      if (!res.success) { showToast?.(res.error || 'Could not save the summary schedule.', 'error'); return; }
      const times = res.data?.summary_digest_times || [];
      const cov = res.data?.timed_report_covers || 'last_24h';
      setSumMode(res.data.summary_mode); setSumTimes(times); setSumTz(res.data.summary_timezone); setCovers(cov);
      setSumSaved(JSON.stringify([res.data.summary_mode, times, res.data.summary_timezone, cov]));
      showToast?.(res.data.summary_mode === 'digest' ? 'Summaries will be sent at the times you chose.' : 'Summaries will be sent right after each call.', 'success');
    });
  };

  // Switch a number on or off. Off: callers hear its message and nothing else runs; the customer cannot switch it back on.
  const setLine = (row, active) => {
    const heard = row.inactive_message || defaultMsg;
    if (!active && !window.confirm(`Switch off ${row.phone_number || 'this number'}?\n\nCallers will hear: “${heard}”`)) return;
    setBusyId(row.id);
    voiceAdminFetch(`/voice/accounts/admin/${row.id}/`, { method: 'PATCH', body: JSON.stringify({ is_active: active }) }, onLogout)
      .then(res => {
        if (!res.success) { showToast?.(res.error || 'Could not change the number.', 'error'); return; }
        setRows(prev => prev.map(r => r.id === row.id ? res.data : r));
        showToast?.(active ? 'Number switched on.' : 'Number switched off.', 'success');
      })
      .finally(() => setBusyId(null));
  };

  const saveMessage = () => {
    const { row, text } = msgEdit;
    setBusyId(row.id);
    voiceAdminFetch(`/voice/accounts/admin/${row.id}/`, { method: 'PATCH', body: JSON.stringify({ inactive_message: text, inactive_voice: msgEdit.voice || '' }) }, onLogout)
      .then(res => {
        if (!res.success) { showToast?.(res.error || 'Could not save the message.', 'error'); return; }
        setRows(prev => prev.map(r => r.id === row.id ? res.data : r));
        setMsgEdit(null);
        showToast?.('Message saved.', 'success');
      })
      .finally(() => setBusyId(null));
  };
  const [pick, setPick]       = useState({});          // account id -> chosen provider entry id

  const loadPool = useCallback(() => {
    voiceAdminFetch('/voice/provider-credentials/', {}, onLogout).then(res => {
      if (res.success) setPool(Array.isArray(res.data) ? res.data : (res.data?.results || []));
    });
  }, [onLogout]);
  useEffect(() => { loadPool(); }, [loadPool]);

  useEffect(() => {
    if (!assign || assign.tenant || (assign.q || '').trim().length < 2) { setOrgHits([]); return undefined; }
    const timer = setTimeout(() => {
      voiceAdminFetch(`/voice/admin/tenants/?q=${encodeURIComponent(assign.q.trim())}`, {}, onLogout).then(res => {
        if (res.success) setOrgHits(Array.isArray(res.data) ? res.data : (res.data?.results || []));
      });
    }, 250);
    return () => clearTimeout(timer);
  }, [assign?.q, assign?.tenant, onLogout]);

  // Numbers listed under any active provider that nobody is using.
  const freeNumbers = pool.filter(c => c.is_active).flatMap(c => (c.numbers || []).filter(n => n.is_active && !n.used_by).map(n => ({ ...n, provider: c.name })));

  const submitAssign = () => {
    const a = assign;
    const body = { tenant_id: a.tenant.id, display_name: a.name || '', ignore_plan_limit: !!a.override };
    if (a.mode === 'list') body.provider_number = a.numberId; else { body.phone_number = a.typed; if (a.credentialId) body.credential_id = a.credentialId; }
    setBusyId('assign');
    voiceAdminFetch('/voice/accounts/admin/assign/', { method: 'POST', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        if (!res.success) { setAssign(x => ({ ...x, error: res.error || 'Could not assign the number.' })); return; }
        setRows(prev => [res.data, ...prev]);
        loadPool();
        setAssign(null);
        showToast?.(`${res.data.phone_number} assigned to ${res.data.tenant_name}.`, 'success');
      })
      .finally(() => setBusyId(null));
  };

  const connect = (row) => {
    const credentialId = pick[row.id];
    if (!credentialId) return;
    setBusyId(row.id);
    voiceAdminFetch(`/voice/accounts/admin/${row.id}/connect/`, { method: 'POST', body: JSON.stringify({ credential_id: credentialId }) }, onLogout)
      .then(res => {
        if (!res.success) { showToast?.(res.error || 'Could not connect.', 'error'); return; }
        setRows(prev => prev.map(r => r.id === row.id ? res.data : r));
        loadPool();
        showToast?.(`${row.phone_number || 'Number'} connected. Paste its callback URL into the provider console.`, 'success');
      })
      .finally(() => setBusyId(null));
  };

  const copy = (text) => {
    navigator.clipboard?.writeText(text).then(() => showToast?.('Copied.', 'success'), () => showToast?.('Could not copy.', 'error'));
  };

  const fetchAll = useCallback(() => {
    setLoading(true); setError(null);
    // voiceAdminFetch always normalizes to {success, data, error, status} —
    // `data` here is the bare array this ListAPIView returns (pagination_class=None).
    voiceAdminFetch('/voice/accounts/admin/all/', {}, onLogout)
      .then(res => {
        if (res.success) { setRows(Array.isArray(res.data) ? res.data : (res.data?.results || [])); return; }
        setError(errorText(res.error) || 'Failed to load voice numbers.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const release = (row) => {
    if (!window.confirm(`Release ${row.phone_number} from ${row.tenant_name}? They will lose this number until assigned a new one.`)) return;
    setBusyId(row.id);
    voiceAdminFetch(`/voice/accounts/admin/${row.id}/release/`, { method: 'POST' }, onLogout)
      .then(res => {
        if (!res.success) {
          showToast?.(res.error || 'Failed to release number.', 'error');
          return;
        }
        setRows(prev => prev.map(r => r.id === row.id ? { ...r, phone_number: '', provider_credential_detail: null } : r));
        showToast?.(`${row.phone_number} released — it's back in the unassigned pool.`, 'success');
      })
      .catch(() => showToast?.('Failed to release number.', 'error'))
      .finally(() => setBusyId(null));
  };

  const matchesLine = (r) => lineFilter === 'all' || (lineFilter === 'active' && r.is_active) || (lineFilter === 'off' && !r.is_active) || (lineFilter === 'unconnected' && !r.provider_credential_detail);
  const filtered = rows.filter(r => {
    if (!matchesLine(r)) return false;
    if (!search.trim()) return true;
    const q = search.trim().toLowerCase();
    return (r.tenant_name || '').toLowerCase().includes(q) || (r.phone_number || '').toLowerCase().includes(q) || (r.display_name || '').toLowerCase().includes(q);
  });
  const counts = { all: rows.length, active: rows.filter(r => r.is_active).length, off: rows.filter(r => !r.is_active).length, unconnected: rows.filter(r => !r.provider_credential_detail).length };

  const th = {padding:'9px 14px',fontSize:12,fontWeight:600,color:'#64748b',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'10px 14px',verticalAlign:'middle',fontSize:12.5,color:'#334155'};

  return (
    <div style={{padding:'22px 24px',maxWidth:1500,margin:'0 auto'}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:16,flexWrap:'wrap',gap:10}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>{view === 'numbers' ? 'Voice Numbers' : 'Voice settings'}</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0'}}>
            {view === 'numbers'
              ? "Number assignments across every organization. Release one to free it up."
              : 'Platform-wide voice settings. Apply to every organization.'}
          </p>
        </div>
        {view === 'numbers' && (
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
          <button onClick={() => setAssign({ q: '', tenant: null, mode: 'list', numberId: '', typed: '', credentialId: '', name: '', override: false })}
            style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
            + Assign number
          </button>
          <input className="senda-input" placeholder="Search by tenant, number, or label..." value={search}
            onChange={e=>setSearch(e.target.value)} style={{width:260,height:36,fontSize:13}}/>
        </div>
        )}
      </div>

      <div role="tablist" className="tab-wrapper" style={{marginBottom:20}}>
        {[['numbers', 'Numbers'], ['settings', 'Settings']].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} className={`tab-btn${view === id ? ' active' : ''}`} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>

      {error && (
        <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px',marginBottom:14}}>
          {error}
        </div>
      )}

      {view === 'settings' && (
        <div style={{maxWidth:980}}>
          <VoiceSettingsJump items={[['vset-recordings', 'Recordings and AI analysis'], ['vset-callers', 'What callers hear'], ['vset-reports', 'Reports and emails'], ['vset-access', 'Plans and access'], ['vset-live', 'Website and live voice assistant']]}/>
        <VoiceSettingsGroup id="vset-recordings" title="Recordings and AI analysis" hint="Clearer recordings, transcripts and call summaries.">
      <RecordingEnhancementCard/>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>AI call analysis</div>
        <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'8px 0 4px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
          <input type="checkbox" checked={aiAll} onChange={e => saveFlag('ai_analysis_all', e.target.checked, setAiAll, aiAll,
            ['AI call analysis is on for every organization (calls that end from now on).', 'AI call analysis is back to each organization’s own switch.'])} style={{marginTop:3}}/>
          <span><b>Analyse every organization's calls</b>: transcript, summary, sentiment and the emails and reports, with no switch for customers to find.</span>
        </label>
        <p style={{fontSize:12,color:'#64748b',margin:'0 0 2px'}}>
          On by default: this is the one place to control it. Customers see it as on and cannot turn it off. It covers calls that end after you switch it on; older calls are not analysed.
          Each analysed call uses speech-to-text and AI credits, so check your ElevenLabs and Hugging Face balances first.
        </p>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Call transcription</div>
        <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',margin:'8px 0 4px',fontSize:13,color:'#0f172a'}}>
          <b>Reduce background noise</b> before transcribing:
          <select value={noiseClean} onChange={e => saveFlag('noise_cleanup', e.target.value, setNoiseClean, noiseClean,
            [`Noise cleanup: ${e.target.value === 'off' ? 'off' : e.target.value === 'deepfilter' ? 'DeepFilterNet' : 'FFmpeg'}.`, 'Noise cleanup updated.'])}
            style={{height:32,borderRadius:8,border:'1px solid #e2e8f0',padding:'0 8px',fontSize:13}}>
            <option value="off">Off</option>
            <option value="ffmpeg" disabled={!noiseAvail.ffmpeg}>FFmpeg (high-pass + noise filter){noiseAvail.ffmpeg ? '' : ' - not installed'}</option>
            <option value="deepfilter" disabled={!noiseAvail.deepfilter}>DeepFilterNet (speech enhancement){noiseAvail.deepfilter ? '' : ' - not installed'}</option>
          </select>
        </div>
        <p style={{fontSize:12,color:'#64748b',margin:'0 0 10px'}}>
          The cleaned audio is used only for the transcript: the stored recording is never changed, and if cleaning fails the original audio is used. Applies to calls analysed from now on.
          Compare the options on real calls first with <code>python manage.py compare_cleanup</code> on the voice server.
        </p>
        <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'8px 0 4px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
          <input type="checkbox" checked={diarizeMono} onChange={e => saveFlag('diarize_mono_calls', e.target.checked, setDiarizeMono, diarizeMono,
            ['Speaker separation is on for new transcriptions.', 'Speaker separation is off.'])} style={{marginTop:3}}/>
          <span><b>Separate the speakers</b> on short single-channel recordings (labels and timestamps in the transcript).</span>
        </label>
        <p style={{fontSize:12,color:'#64748b',margin:'0 0 2px'}}>
          Applies to new transcriptions only, and only to recordings of about 30 seconds or less; longer ones keep the plain transcript. Recordings with a voice on each channel are always labelled.
          Earlier results are not changed. Not yet measured on SENDA recordings: try it on a few test calls first.
        </p>
      </div>
        </VoiceSettingsGroup>
        <VoiceSettingsGroup id="vset-callers" title="What callers hear" hint="Messages and music callers hear before they reach an agent.">
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Message for switched-off numbers</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 8px'}}>
          Callers hear this when a number is switched off and has no message of its own. You can set a different message for each number below.
        </p>
        <div style={{display:'flex',gap:8,alignItems:'flex-start',flexWrap:'wrap'}}>
          <textarea rows={2} maxLength={300} value={defaultDraft} onChange={e=>setDefaultDraft(e.target.value)}
            className="senda-input" style={{flex:1,minWidth:260,fontSize:13,resize:'vertical',padding:'8px 10px'}}/>
          <select className="senda-input" value={voiceDraft} onChange={e => setVoiceDraft(e.target.value)} aria-label="Voice"
            style={{height:36,fontSize:13,minWidth:200}}>
            {voices.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
          </select>
          <button onClick={() => hear(voiceDraft, defaultDraft)} title="Hear this voice" aria-label="Hear this voice"
            style={{height:36,width:36,borderRadius:9,border:'1.5px solid #e2e8f0',background:'#fff',color:BRAND,fontWeight:700,cursor:'pointer'}}>
            {hearing ? '■' : '▶'}
          </button>
          <button disabled={!defaultDraft.trim() || (defaultDraft === defaultMsg && voiceDraft === defaultVoice)} onClick={saveDefault}
            style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,
              cursor:(!defaultDraft.trim() || (defaultDraft === defaultMsg && voiceDraft === defaultVoice)) ? 'default' : 'pointer',opacity:(!defaultDraft.trim() || (defaultDraft === defaultMsg && voiceDraft === defaultVoice)) ? .5 : 1}}>
            Save
          </button>
        </div>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Waiting music</div>
        <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'8px 0 4px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
          <input type="checkbox" checked={builtInMusic} onChange={e => saveBuiltInMusic(e.target.checked)} style={{marginTop:3}}/>
          <span><b>Play SENDA's built-in waiting music</b> to callers while an agent's phone rings and while they wait in line.</span>
        </label>
        <p style={{fontSize:12,color:'#64748b',margin:'0 0 2px'}}>
          Switch it off to send the provider no audio file from SENDA at all: a ringing phone then uses Africa's Talking's own default tone, and a caller waiting in line hears the
          announcement only (no music). A team's own music link, if it has one, is still used. It applies from the next call; nothing needs restarting. Use this if the provider
          reports it could not download the music file.
        </p>
      </div>
        </VoiceSettingsGroup>
        <VoiceSettingsGroup id="vset-reports" title="Reports and emails" hint="Daily and weekly reports and call summary emails.">
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Report and summary emails</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 10px'}}>
          Organizations with the daily report switched on get the <b>24-hour report</b> (a PDF) at the times you set below, and the <b>7-day report</b> (a PDF) on Monday morning.
          These are the only emails unless you also switch on the call summaries here. This applies to all organizations.
        </p>
        <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'0 0 12px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
          <input type="checkbox" checked={callSummaryEmails} onChange={e => saveFlag('call_summary_emails', e.target.checked, setCallSummaryEmails, callSummaryEmails,
            ['Call summary emails are on.', 'Call summary emails are off: only the 24-hour and 7-day reports are sent.'])} style={{marginTop:3}}/>
          <span><b>Also email call summaries</b> (Muhtasari wa simu): who called, what it was about and what happens next, for owners, admins and agents.<br/>
            <span style={{fontSize:12,color:'#64748b'}}>Off = no per-call or digest summary emails. The settings below then only decide <b>when the 24-hour report is sent</b> (choose "One summary at set times").</span></span>
        </label>
        <div style={{display:'flex',flexDirection:'column',gap:8}}>
          <label style={{display:'flex',gap:8,alignItems:'flex-start',fontSize:13,cursor:'pointer'}}>
            <input type="radio" name="sum-mode" checked={sumMode === 'instant'} onChange={() => setSumMode('instant')} style={{marginTop:3}}/>
            <span><b>{callSummaryEmails ? 'Right after each call' : 'No set times'}</b><br/><span style={{fontSize:12,color:'#64748b'}}>{callSummaryEmails ? 'One email per finished call.' : 'The 24-hour report is sent once a day at the standard time (18:00).'}</span></span>
          </label>
          <label style={{display:'flex',gap:8,alignItems:'flex-start',fontSize:13,cursor:'pointer'}}>
            <input type="radio" name="sum-mode" checked={sumMode === 'digest'} onChange={() => { setSumMode('digest'); if (sumTimes.length === 0) setSumTimes(['18:00']); }} style={{marginTop:3}}/>
            <span><b>{callSummaryEmails ? 'One summary at set times' : 'The 24-hour report at set times'}</b><br/><span style={{fontSize:12,color:'#64748b'}}>{callSummaryEmails ? 'All calls since the last summary arrive together in one email per person.' : 'The report PDF for the last 24 hours is sent at each time you choose below.'}</span></span>
          </label>
          {sumMode === 'digest' && (
            <div style={{marginLeft:24,display:'flex',flexDirection:'column',gap:8}}>
              <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
                {sumTimes.map((t, i) => (
                  <span key={i} style={{display:'inline-flex',alignItems:'center',gap:4}}>
                    <input type="time" className="senda-input" value={t} aria-label={'Summary time ' + (i + 1)}
                      onChange={e => setSumTimes(list => list.map((x, j) => j === i ? e.target.value : x))} style={{height:34,fontSize:13,width:120}}/>
                    {sumTimes.length > 1 && (
                      <button onClick={() => setSumTimes(list => list.filter((_, j) => j !== i))} title="Remove this time" aria-label="Remove this time"
                        style={{border:'none',background:'none',color:'#64748b',cursor:'pointer',fontSize:16,lineHeight:1}}>×</button>
                    )}
                  </span>
                ))}
                {sumTimes.length < 6 && (
                  <button onClick={() => setSumTimes(list => [...list, '12:00'])}
                    style={{height:34,padding:'0 12px',borderRadius:9,border:'1.5px dashed #cbd5e1',background:'#fff',color:BRAND,fontWeight:700,fontSize:12,cursor:'pointer'}}>
                    + Add a time
                  </button>
                )}
              </div>
              {!callSummaryEmails && (
                <div style={{display:'flex',flexDirection:'column',gap:4,fontSize:12,color:'#64748b'}}>
                  <span style={{fontWeight:700,color:'#0f172a'}}>What the report covers</span>
                  <select className="senda-input" value={covers} onChange={e => setCovers(e.target.value)} aria-label="What the report covers" style={{height:34,fontSize:13,maxWidth:380}}>
                    <option value="last_24h">The last 24 hours up to the send time</option>
                    <option value="previous_day">The previous full day (midnight to midnight)</option>
                  </select>
                  <span>For a morning report (for example 06:00) choose <b>the previous full day</b>: you get yesterday's complete report. Each organization's own time zone decides where the day starts and ends.</span>
                </div>
              )}
              <div style={{display:'flex',gap:8,alignItems:'center',fontSize:12,color:'#64748b'}}>
                Time zone
                <select className="senda-input" value={sumTz} onChange={e => setSumTz(e.target.value)} aria-label="Time zone" style={{height:34,fontSize:13,minWidth:200}}>
                  {sumTzList.map(z => <option key={z} value={z}>{z.replace('_', ' ')}</option>)}
                </select>
              </div>
            </div>
          )}
          <div>
            <button disabled={sumBusy || !sumValid || sumNow === sumSaved} onClick={saveSummary}
              style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,
                cursor:(sumBusy || !sumValid || sumNow === sumSaved) ? 'default' : 'pointer',opacity:(sumBusy || !sumValid || sumNow === sumSaved) ? .5 : 1}}>
              {sumBusy ? 'Saving…' : 'Save'}
            </button>
          </div>
        </div>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Line-health alerts</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 10px'}}>
          When a business line gets a burst of ultra-short inbound calls (reaching the provider but not connecting — a few seconds each, no recording),
          alert platform ops by email and WhatsApp, naming the exact number.
        </p>
        <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'4px 0 10px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
          <input type="checkbox" checked={!!sc.enabled} onChange={e=>scField('enabled', e.target.checked)} style={{marginTop:3}}/>
          <span><b>Alert on lines that are not connecting</b></span>
        </label>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,marginBottom:10}}>
          {[['min_count','Short calls to trigger'],['max_seconds','Max seconds = "short"'],['window_minutes','Within (minutes)'],['cooldown_minutes','Cooldown (minutes)']].map(([k,label]) => (
            <label key={k} style={{fontSize:12,color:'#64748b',fontWeight:600}}>
              <div style={{marginBottom:4}}>{label}</div>
              <input type="number" min={1} className="senda-input" value={sc[k]} onChange={e=>scField(k, e.target.value)} style={{height:34,fontSize:13}}/>
            </label>
          ))}
        </div>
        <label style={{display:'block',fontSize:12,color:'#64748b',fontWeight:600,marginBottom:8}}>
          <div style={{marginBottom:4}}>Alert emails (comma-separated)</div>
          <input className="senda-input" value={sc.emails} onChange={e=>scField('emails', e.target.value)} placeholder="ops@senda.co" style={{height:34,fontSize:13}}/>
        </label>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:10}}>
          <label style={{fontSize:12,color:'#64748b',fontWeight:600}}>
            <div style={{marginBottom:4}}>WhatsApp numbers (E.164)</div>
            <input className="senda-input" value={sc.whatsapp} onChange={e=>scField('whatsapp', e.target.value)} placeholder="+2557..., +2557..." style={{height:34,fontSize:13}}/>
          </label>
          <label style={{fontSize:12,color:'#64748b',fontWeight:600}}>
            <div style={{marginBottom:4}}>WhatsApp template</div>
            <input className="senda-input" value={sc.wa_template} onChange={e=>scField('wa_template', e.target.value)} placeholder="line_not_connecting" style={{height:34,fontSize:13}}/>
          </label>
          <label style={{fontSize:12,color:'#64748b',fontWeight:600}}>
            <div style={{marginBottom:4}}>Template language</div>
            <input className="senda-input" value={sc.wa_language} onChange={e=>scField('wa_language', e.target.value)} placeholder="en" style={{height:34,fontSize:13}}/>
          </label>
        </div>
        <p style={{fontSize:12,color:'#64748b',margin:'10px 0 0'}}>
          Emails fall back to the analysis-alert recipients when left blank. WhatsApp needs an approved template whose body has 5 variables in order:
          org, number, count, window-minutes, max-seconds. Sent from SENDA's WhatsApp number.
        </p>
        <div style={{marginTop:12}}>
          <button disabled={!scDirty || scBusy} onClick={saveShortCallAlerts}
            style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,
              cursor:(!scDirty || scBusy)?'default':'pointer',opacity:(!scDirty || scBusy)?.5:1}}>
            {scBusy ? 'Saving…' : 'Save'}
          </button>
        </div>
      </div>
        </VoiceSettingsGroup>
        <VoiceSettingsGroup id="vset-access" title="Plans and access" hint="Who may use voice, and what organizations may delete.">
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Plans</div>
        <label style={{display:'flex',alignItems:'flex-start',gap:10,margin:'8px 0 4px',fontSize:13,color:'#0f172a',cursor:'pointer'}}>
          <input type="checkbox" checked={enforcePlan} onChange={e => saveEnforcePlan(e.target.checked)} style={{marginTop:3}}/>
          <span><b>Require an active plan</b>: a caller to an organization with no active plan hears two beeps instead of its call flow.</span>
        </label>
        <p style={{fontSize:12,color:'#64748b',margin:'0 0 2px'}}>
          Two beeps mean the number is connected and the organization simply has no active (paid or trial) plan. The moment a plan becomes active, its next call runs the flow:
          nothing needs switching. Plan limits (agents, numbers, menus) follow the same switch. Switch it off to let every number work whatever its plan; it applies from the next call.
        </p>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Call log deletion</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 10px'}}>
          An organization can delete its own call logs (for example test calls) only while you allow it here, and only its owners and admins can. Deleting hides the calls
          from the organization for good: nobody in it will see them or bring them back. You still see them here in full (recording, transcript, summary, who deleted
          and when), and the deleted minutes still count towards the plan.
        </p>
        <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'flex-start'}}>
          <div style={{position:'relative',minWidth:240}}>
            {delOrg ? (
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,border:'1px solid #e2e8f0',borderRadius:10,padding:'7px 12px',fontSize:13,height:36,boxSizing:'border-box'}}>
                <span><b>{delOrg.name}</b></span>
                <button onClick={() => { setDelOrg(null); setDelQ(''); }} style={{border:'none',background:'none',color:BRAND,fontWeight:700,fontSize:12,cursor:'pointer'}}>Change</button>
              </div>
            ) : (
              <>
                <input className="senda-input" value={delQ} onChange={e => setDelQ(e.target.value)} placeholder="Find an organization…" style={{height:36,fontSize:13,width:'100%'}}/>
                {delHits.length > 0 && (
                  <div style={{position:'absolute',top:40,left:0,right:0,background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,zIndex:20,maxHeight:220,overflowY:'auto',boxShadow:'0 6px 20px rgba(15,23,42,.12)'}}>
                    {delHits.map(h => (
                      <button key={h.id} onClick={() => { setDelOrg(h); setDelHits([]); }}
                        style={{display:'block',width:'100%',textAlign:'left',padding:'8px 12px',border:'none',background:'none',fontSize:13,cursor:'pointer'}}>
                        <b>{h.name}</b> <span style={{color:'#64748b'}}>· {h.subdomain}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
          <select className="senda-input" value={delHours} onChange={e => setDelHours(e.target.value)} aria-label="Allow for" style={{height:36,fontSize:13,minWidth:130}}>
            {[1, 6, 24, 72].map(h => <option key={h} value={h}>{h === 1 ? 'for 1 hour' : `for ${h} hours`}</option>)}
          </select>
          <input className="senda-input" value={delReason} onChange={e => setDelReason(e.target.value)} placeholder="Reason (e.g. test calls)" maxLength={300} style={{height:36,fontSize:13,flex:1,minWidth:180}}/>
          <button disabled={!delOrg || delBusy} onClick={allowDeletion}
            style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,cursor:(!delOrg || delBusy) ? 'default' : 'pointer',opacity:(!delOrg || delBusy) ? .5 : 1}}>
            {delBusy ? 'Saving…' : 'Allow'}
          </button>
        </div>
        {grants.length > 0 && (
          <div style={{marginTop:12,display:'flex',flexDirection:'column',gap:6}}>
            {grants.slice(0, 8).map(g => (
              <div key={g.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',fontSize:12,border:'1px solid #e2e8f0',borderRadius:8,padding:'6px 10px'}}>
                <span>
                  <b>{g.tenant}</b>
                  <span style={{color:g.active ? '#15803d' : '#94a3b8',marginLeft:8,fontWeight:700}}>{g.active ? 'Allowed' : (g.revoked_at ? 'Switched off' : 'Expired')}</span>
                  <span style={{color:'#64748b',marginLeft:8}}>until {new Date(g.expires_at).toLocaleString()}</span>
                  {g.reason ? <span style={{color:'#64748b',marginLeft:8}}>· {g.reason}</span> : null}
                  <span style={{color:'#64748b',marginLeft:8}}>· {g.deleted_count} calls deleted</span>
                </span>
                {g.active && <button onClick={() => revokeDeletion(g)} style={{border:'none',background:'none',color:'#b91c1c',fontWeight:700,fontSize:12,cursor:'pointer'}}>Switch off</button>}
              </div>
            ))}
          </div>
        )}
        <div style={{marginTop:10}}>
          <button onClick={() => (delLog ? setDelLog(null) : showDeletedLog())} style={{border:'none',background:'none',color:BRAND,fontWeight:700,fontSize:12,cursor:'pointer',padding:0}}>
            {delLog ? 'Hide the deleted calls' : 'Show the deleted calls'}
          </button>
          {delLog && (
            <div style={{marginTop:8,maxHeight:220,overflowY:'auto',fontSize:12,border:'1px solid #e2e8f0',borderRadius:8}}>
              {delLog.length === 0 && <div style={{padding:'8px 10px',color:'#64748b'}}>No organization has deleted a call yet.</div>}
              {delLog.map(r => (
                <div key={r.id} style={{display:'flex',gap:10,flexWrap:'wrap',padding:'5px 10px',borderBottom:'1px solid #f1f5f9'}}>
                  <b>{r.tenant}</b><span>{r.direction}</span><span>{r.from_number} → {r.to_number}</span>
                  <span style={{color:'#64748b'}}>{new Date(r.started_at).toLocaleString()} · {r.duration_seconds}s</span>
                  <span style={{color:'#64748b'}}>deleted by {r.deleted_by} · {new Date(r.deleted_at).toLocaleString()}</span>
                  {(r.summary || r.transcript || r.recordings > 0) && (
                    <details style={{flexBasis:'100%'}}>
                      <summary style={{cursor:'pointer',color:BRAND,fontWeight:700}}>Details{r.recordings > 0 ? ` · ${r.recordings} recording${r.recordings > 1 ? 's' : ''}` : ''}</summary>
                      {r.summary && <p style={{margin:'4px 0',whiteSpace:'pre-wrap'}}>{r.summary}</p>}
                      {r.transcript && <p style={{margin:'4px 0',whiteSpace:'pre-wrap',color:'#64748b'}}>{r.transcript}</p>}
                    </details>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
        </VoiceSettingsGroup>
        <VoiceSettingsGroup id="vset-live" title="Website and live voice assistant" hint="The website call button and the live AI voice.">
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Website help button</div>
        <p style={{fontSize:12,color:'#64748b',margin:'4px 0 8px',lineHeight:1.5}}>
          The "Need help? Call us" button on the public website shows this number. If web calling is switched on for it (Voice, Phone Numbers), visitors can also call it from their browser. Leave empty to hide the button.
        </p>
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
          <input className="senda-input" style={{height:34,fontSize:13,width:220}} value={helpNumber} onChange={e => setHelpNumber(e.target.value)} placeholder="0699 997 919"/>
          <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={helpNumber === helpSaved} onClick={saveHelpNumber}>Save</button>
        </div>
      </div>

      <LiveVoiceCard/>
      <CallerNameLookupCard/>
      <LiveKitOutboundCard/>
        </VoiceSettingsGroup>
        </div>
      )}

      {assign && createPortal(
        <div onClick={() => setAssign(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(520px,100%)',maxHeight:'90vh',overflowY:'auto',background:'#fff',borderRadius:12,padding:'18px 20px',display:'flex',flexDirection:'column',gap:12}}>
            <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>Assign a number to an organization</h3>

            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Organization</label>
              {assign.tenant ? (
                <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',border:'1px solid #e2e8f0',borderRadius:10,padding:'8px 12px',fontSize:13}}>
                  <span><b>{assign.tenant.name}</b> <span style={{color:'#64748b'}}>· {assign.tenant.subdomain}</span></span>
                  <button onClick={() => setAssign(a => ({ ...a, tenant: null, q: '' }))} style={{border:'none',background:'none',color:BRAND,fontWeight:700,fontSize:12,cursor:'pointer'}}>Change</button>
                </div>
              ) : (
                <>
                  <input className="senda-input" autoFocus value={assign.q} placeholder="Type at least 2 letters of the organization's name…" style={{height:38,fontSize:13}}
                    onChange={e => setAssign(a => ({ ...a, q: e.target.value }))}/>
                  {orgHits.length > 0 && (
                    <div style={{border:'1px solid #e2e8f0',borderRadius:10,maxHeight:180,overflowY:'auto'}}>
                      {orgHits.map(o => (
                        <button key={o.id} onClick={() => setAssign(a => ({ ...a, tenant: o }))}
                          style={{display:'flex',justifyContent:'space-between',width:'100%',padding:'8px 12px',border:'none',borderBottom:'1px solid #f1f5f9',background:'#fff',fontSize:13,cursor:'pointer',textAlign:'left'}}>
                          <span><b>{o.name}</b> <span style={{color:'#64748b'}}>· {o.subdomain}</span></span>
                          <span style={{color:'#64748b',fontSize:12}}>{o.active_numbers} active number{o.active_numbers === 1 ? '' : 's'}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  {assign.q.trim().length >= 2 && orgHits.length === 0 && <span style={{fontSize:12,color:'#64748b'}}>No organization found.</span>}
                </>
              )}
            </div>

            <div style={{display:'flex',gap:6}}>
              {[['list', 'Pick a listed number'], ['typed', 'Type a number']].map(([mode, text]) => (
                <button key={mode} onClick={() => setAssign(a => ({ ...a, mode, error: null }))}
                  style={{flex:1,height:34,borderRadius:8,border:'1.5px solid ' + (assign.mode === mode ? BRAND : '#e2e8f0'),background:assign.mode === mode ? '#eff6ff' : '#fff',color:assign.mode === mode ? BRAND : '#475569',fontWeight:700,fontSize:12,cursor:'pointer'}}>{text}</button>
              ))}
            </div>

            {assign.mode === 'list' ? (
              <div style={{display:'flex',flexDirection:'column',gap:4}}>
                <select className="senda-input" style={{height:38,fontSize:13}} value={assign.numberId} onChange={e => setAssign(a => ({ ...a, numberId: e.target.value }))}>
                  <option value="">{freeNumbers.length ? 'Choose a free number…' : 'No free numbers — add some under Voice Providers'}</option>
                  {freeNumbers.map(n => <option key={n.id} value={n.id}>{n.phone_number} ({n.provider})</option>)}
                </select>
                <span style={{fontSize:12,color:'#64748b'}}>It is connected to its provider login automatically.</span>
              </div>
            ) : (
              <div style={{display:'flex',flexDirection:'column',gap:8}}>
                <input className="senda-input" value={assign.typed} placeholder="+255699920006" style={{height:38,fontSize:13,fontFamily:'monospace'}} onChange={e => setAssign(a => ({ ...a, typed: e.target.value }))}/>
                <select className="senda-input" style={{height:38,fontSize:13}} value={assign.credentialId} onChange={e => setAssign(a => ({ ...a, credentialId: e.target.value }))}>
                  <option value="">Connect to a provider login later</option>
                  {pool.filter(c => c.is_active).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </div>
            )}

            <input className="senda-input" value={assign.name} placeholder="Display name (optional)" style={{height:38,fontSize:13}} onChange={e => setAssign(a => ({ ...a, name: e.target.value }))}/>
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
              <input type="checkbox" checked={assign.override} onChange={e => setAssign(a => ({ ...a, override: e.target.checked }))}/>
              Ignore the organization's plan limit on numbers (recorded in the audit log)
            </label>
            {assign.error && <div style={{fontSize:12,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'8px 10px'}}>{assign.error}</div>}
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button onClick={() => setAssign(null)} style={{height:36,padding:'0 16px',borderRadius:9,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
              <button onClick={submitAssign} disabled={busyId === 'assign' || !assign.tenant || (assign.mode === 'list' ? !assign.numberId : !assign.typed.trim())}
                style={{height:36,padding:'0 18px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer',opacity:(busyId === 'assign' || !assign.tenant || (assign.mode === 'list' ? !assign.numberId : !assign.typed.trim())) ? .5 : 1}}>
                {busyId === 'assign' ? 'Assigning…' : 'Assign'}
              </button>
            </div>
          </div>
        </div>, document.body)}

      {msgEdit && createPortal(
        <div onClick={() => setMsgEdit(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:16}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(480px,100%)',background:'#fff',borderRadius:12,padding:'18px 20px',display:'flex',flexDirection:'column',gap:10}}>
            <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>Message for {msgEdit.row.phone_number || 'this number'}</h3>
            <p style={{fontSize:12,color:'#64748b',margin:0}}>Spoken to callers while this number is switched off. Leave it empty to use the default message.</p>
            <textarea rows={3} maxLength={300} value={msgEdit.text} onChange={e=>setMsgEdit(m => ({ ...m, text: e.target.value }))}
              placeholder={defaultMsg} className="senda-input" style={{fontSize:13,resize:'vertical',padding:'8px 10px'}}/>
            <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Voice that reads it</label>
            <div style={{display:'flex',gap:8}}>
              <select className="senda-input" value={msgEdit.voice} onChange={e=>setMsgEdit(m => ({ ...m, voice: e.target.value }))} style={{height:38,fontSize:13,flex:1}}>
                <option value="">Default voice ({voiceName(defaultVoice)})</option>
                {voices.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
              </select>
              <button onClick={() => hear(msgEdit.voice, msgEdit.text || defaultMsg)} title="Hear this voice" aria-label="Hear this voice"
                style={{height:38,width:38,borderRadius:9,border:'1.5px solid #e2e8f0',background:'#fff',color:BRAND,fontWeight:700,cursor:'pointer'}}>
                {hearing ? '■' : '▶'}
              </button>
            </div>
            <div style={{display:'flex',gap:8,justifyContent:'flex-end'}}>
              <button onClick={() => setMsgEdit(null)} style={{height:36,padding:'0 16px',borderRadius:9,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',fontWeight:600,fontSize:13,cursor:'pointer'}}>Cancel</button>
              <button disabled={busyId === msgEdit.row.id} onClick={saveMessage} style={{height:36,padding:'0 18px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>Save</button>
            </div>
          </div>
        </div>, document.body)}

      {view === 'numbers' && (
      <>
        <StatTiles items={[
          { label: 'Numbers', value: counts.all, onClick: () => setLineFilter('all'), selected: lineFilter === 'all' },
          { label: 'Active', value: counts.active, tone: '#059669', hint: 'Taking calls', onClick: () => setLineFilter('active'), selected: lineFilter === 'active' },
          { label: 'Switched off', value: counts.off, tone: counts.off ? '#b91c1c' : undefined, hint: 'Callers hear the off message', onClick: () => setLineFilter('off'), selected: lineFilter === 'off' },
          { label: 'Not connected', value: counts.unconnected, tone: counts.unconnected ? '#b45309' : undefined, hint: 'No provider login: calls will not ring', onClick: () => setLineFilter('unconnected'), selected: lineFilter === 'unconnected' },
        ]}/>
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden',overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
            <thead>
              <tr style={{background:'#f8fafc',textAlign:'left'}}>
                <th style={th}>Number</th>
                <th style={th}>Organization</th>
                <th style={th}>Call flow</th>
                <th style={th}>Line</th>
                <th style={th}>Provider</th>
                <th style={th}></th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                <tr><td colSpan={6} style={{padding:24,textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={6} style={{padding:'28px 16px',textAlign:'center',color:'#64748b'}}>
                  {rows.length === 0 ? 'No voice numbers yet. Use "+ Assign number" to add one.' : 'No numbers match. Clear the search or pick "Numbers" above to see them all.'}
                </td></tr>
              ) : filtered.map(row => {
                const assigned = !!row.provider_credential_detail;
                const free = pool.filter(c => c.is_active);   // a login serves any number of numbers
                return (
                  <tr key={row.id} style={{borderTop:'1px solid #f1f5f9'}}>
                    <td style={td}>
                      <div style={{fontWeight:700,color:'#0f172a',fontSize:14,letterSpacing:'.01em'}}>{row.phone_number || '—'}</div>
                      <div style={{fontSize:12,color:'#64748b',marginTop:1}}>{row.display_name || 'No label'}</div>
                    </td>
                    <td style={{...td,fontWeight:600,color:'#334155'}}>{row.tenant_name || '—'}</td>
                    <td style={{...td,fontSize:12.5,color:'#475569'}}>{row.active_flow_detail?.name || <span style={{color:'#cbd5e1'}}>No flow</span>}</td>
                    <td style={{...td,minWidth:210}}>
                      <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
                        <ToneBadge tone={row.is_active ? 'green' : (row.admin_suspended ? 'amber' : 'red')}>
                          {row.is_active ? 'Active' : (row.admin_suspended ? 'Off (by SENDA)' : 'Off')}
                        </ToneBadge>
                        <button className="senda-btn senda-btn-sm" disabled={busyId === row.id} onClick={() => setLine(row, !row.is_active)}
                          style={{border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12}}>
                          {row.is_active ? 'Switch off' : 'Switch on'}
                        </button>
                      </div>
                      <button onClick={() => setMsgEdit({ row, text: row.inactive_message || '', voice: row.inactive_voice || '' })}
                        title={row.inactive_message || `Uses the default: ${defaultMsg}`}
                        style={{border:'none',background:'none',padding:0,marginTop:6,color:'#64748b',fontSize:12,cursor:'pointer',textAlign:'left'}}>
                        Off message: {row.inactive_message ? 'custom' : 'default'} · {voiceName(row.inactive_voice || defaultVoice)} · <span style={{color:BRAND,fontWeight:700}}>Edit</span>
                      </button>
                    </td>
                    <td style={{...td,minWidth:230}}>
                      {assigned ? (
                        <div>
                          <ToneBadge tone="green">Connected</ToneBadge>
                          <div style={{fontSize:12,color:'#64748b',marginTop:4}}>{row.provider_credential_detail.name}</div>
                          {row.webhook_url && (
                            <button onClick={() => copy(row.webhook_url)} title={row.webhook_url}
                              style={{border:'none',background:'none',padding:0,marginTop:2,color:BRAND,fontSize:12,fontWeight:700,cursor:'pointer'}}>Copy callback URL</button>
                          )}
                        </div>
                      ) : (
                        <div>
                          <ToneBadge tone="amber" title="No provider login is connected to this number">Not connected</ToneBadge>
                          <div style={{fontSize:12,color:'#b45309',margin:'4px 0'}}>Calls will not ring until you connect one.</div>
                          <div style={{display:'flex',gap:4}}>
                            <select className="senda-input" value={pick[row.id] || ''} onChange={e => setPick(p => ({ ...p, [row.id]: e.target.value }))}
                              style={{height:30,fontSize:12,flex:1}}>
                              <option value="">{free.length ? 'Choose provider login…' : 'No provider yet — add one in Voice Providers'}</option>
                              {free.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                            </select>
                            <button className="senda-btn senda-btn-sm" disabled={!pick[row.id] || busyId === row.id} onClick={() => connect(row)}
                              style={{background:BRAND,color:'#fff',border:'none'}}>Connect</button>
                          </div>
                        </div>
                      )}
                    </td>
                    <td style={{...td,textAlign:'right'}}>
                      {assigned && (
                        <button className="senda-btn senda-btn-sm" disabled={busyId === row.id}
                          onClick={() => release(row)}
                          style={{background:'#fff',color:'#b91c1c',border:'1px solid #fecaca'}}>
                          {busyId === row.id ? 'Releasing…' : 'Release'}
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </>
      )}
    </div>
  );
}

export default VoiceNumbersTab;
