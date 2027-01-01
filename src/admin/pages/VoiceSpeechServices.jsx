import React, { useCallback, useEffect, useRef, useState } from 'react';
import { errorText, makeSendaSpeech, voiceAdminFetch } from '../core';

// A call-trace step's time in the viewer's own timezone. The server records steps in UTC: newer rows carry the full moment (ts);
// older ones only "HH:MM:SS" in UTC, which is placed on the call's own UTC date.
function stepTime(call, step) {
  const moment = new Date(step.ts || `${String(call.started || '').slice(0, 10)}T${step.at}Z`);
  return Number.isNaN(moment.getTime()) ? step.at : moment.toLocaleTimeString();
}

export function VoiceSpeechServicesTab() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setErrorText] = useState('');
  // An expired session comes back as { code, message }, not text: showing that object itself crashed the whole page.
  const setError = (e) => setErrorText(errorText(e));
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState(null);
  const [testText, setTestText] = useState('Habari, karibu SENDA. Ninaweza kukusaidia vipi leo?');
  const [testLang, setTestLang] = useState('sw');
  const [switching, setSwitching] = useState(false);
  const [form, setForm] = useState(null);
  const [gender, setGender] = useState('female');
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState('');
  const [testWith, setTestWith] = useState('senda');
  const [thinkTest, setThinkTest] = useState(null);
  const [thinking, setThinking] = useState(false);
  const speaksWith = form && (form.source === 'swahili' ? form.live_source : form.source);  // who speaks while a caller waits
  const usesGoogle = form && (speaksWith === 'gemini' || form.listen_source === 'gemini' || form.think_source === 'gemini' || form.quiz_source === 'gemini');
  const allGoogle = () => setForm({ ...form, source: 'gemini', listen_source: 'gemini', think_source: 'gemini' });
  const usesEleven = form && (speaksWith === 'elevenlabs' || form.listen_source === 'elevenlabs');
  const usesAzure = form && (speaksWith === 'azure' || form.listen_source === 'azure');
  const usesDeepgram = form && (speaksWith === 'deepgram' || form.listen_source === 'deepgram');
  const runThinkTest = async () => {
    setThinking(true);
    setThinkTest(null);
    const res = await voiceAdminFetch('/voice/admin/speech-services/test/', { method: 'POST', body: JSON.stringify({
      provider: 'gemini-think', model: form.gemini_think_model, ...(form.gemini_api_key.trim() ? { gemini_api_key: form.gemini_api_key.trim() } : {}),
    }) });
    setThinkTest(res.success ? res.data : { ok: false, detail: errorText(res.error) || 'The test could not be run.' });
    setThinking(false);
  };

  const adopt = (d) => {
    setData(d);
    const st = d?.settings;
    if (!st) return;
    setForm({ source: st.source, live_source: st.live_source || 'livekit', swahili_voice: st.swahili_voice || (st.swahili_voices || [])[0]?.id || '', gemini_api_key: '', gemini_voice: st.gemini_voice, gemini_model: st.gemini_model, listen_source: st.listen_source, think_source: st.think_source, gemini_listen_model: st.gemini_listen_model, gemini_think_model: st.gemini_think_model,
      elevenlabs_api_key: '', elevenlabs_voice: st.elevenlabs_voice || '', elevenlabs_model: st.elevenlabs_model || '',
      azure_api_key: '', azure_region: st.azure_region || '', azure_voice: st.azure_voice || '',
      quiz_source: st.quiz_source || '',
      deepgram_api_key: '', deepgram_voice: st.deepgram_voice || '', deepgram_listen_model: st.deepgram_listen_model || '' });
    setGender((st.gemini_voices.find((v) => v.name === st.gemini_voice) || {}).gender || 'female');
    setTestWith(['swahili', 'gemini', 'elevenlabs', 'azure', 'deepgram'].includes(st.source) ? st.source : 'senda');
  };

  const saveSettings = async () => {
    setSaving(true);
    setSaved('');
    setError('');
    const body = { source: form.source, gemini_voice: form.gemini_voice, gemini_model: form.gemini_model, listen_source: form.listen_source, think_source: form.think_source, gemini_listen_model: form.gemini_listen_model, gemini_think_model: form.gemini_think_model };
    if (form.source === 'swahili') { body.live_source = form.live_source; if (form.swahili_voice) body.swahili_voice = form.swahili_voice; }
    if (form.gemini_api_key.trim()) body.gemini_api_key = form.gemini_api_key.trim();
    if (data?.settings?.quiz_sources) body.quiz_source = form.quiz_source;
    // Only what the page is showing is sent, so a part that was never opened is never changed by accident.
    if (usesEleven) {
      body.elevenlabs_voice = form.elevenlabs_voice.trim();
      body.elevenlabs_model = form.elevenlabs_model;
      if (form.elevenlabs_api_key.trim()) body.elevenlabs_api_key = form.elevenlabs_api_key.trim();
    }
    if (usesAzure) {
      body.azure_region = form.azure_region.trim();
      body.azure_voice = form.azure_voice;
      if (form.azure_api_key.trim()) body.azure_api_key = form.azure_api_key.trim();
    }
    if (usesDeepgram) {
      body.deepgram_voice = form.deepgram_voice;
      body.deepgram_listen_model = form.deepgram_listen_model;
      if (form.deepgram_api_key.trim()) body.deepgram_api_key = form.deepgram_api_key.trim();
    }
    const res = await voiceAdminFetch(`/voice/admin/speech-services/?days=${days}`, { method: 'POST', body: JSON.stringify(body) });
    if (res.success) { adopt(res.data); setSaved('Saved. It applies from the next call.'); } else setError(errorText(res.error) || 'The voice settings could not be saved.');
    setSaving(false);
  };

  const setFallback = async (on) => {
    if (on && !window.confirm('Turn the LiveKit fallback ON? While SENDA\'s own voice is not ready, speech will go to LiveKit hosted inference and be billed by LiveKit.')) return;
    setSwitching(true);
    const res = await voiceAdminFetch(`/voice/admin/speech-services/?days=${days}`, { method: 'POST', body: JSON.stringify({ fallback: on }) });
    if (res.success) adopt(res.data); else setError(errorText(res.error) || 'The fallback could not be changed.');
    setSwitching(false);
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await voiceAdminFetch(`/voice/admin/speech-services/?days=${days}`);
    if (res.success) adopt(res.data); else setError(errorText(res.error) || 'Speech services could not be loaded.');
    setLoading(false);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => () => { if (test?.audio_url) URL.revokeObjectURL(test.audio_url); }, [test]);
  const runTest = async () => {
    setTesting(true);
    setTest(null);
    if (testWith === 'swahili') {
      let made = null;
      try { made = await makeSendaSpeech(testText.trim(), form?.swahili_voice || '', () => alive.current); } catch { made = { error: 'Could not reach the server.' }; }
      if (!made) return;
      if (made.error) setTest({ ok: false, detail: made.error });
      else setTest({ ok: true, prepared: true, seconds: made.res.headers.get('X-Seconds'), audio_url: URL.createObjectURL(await made.res.blob()) });
      setTesting(false);
      return;
    }
    const res = await voiceAdminFetch('/voice/admin/speech-services/test/', { method: 'POST', body: JSON.stringify({
      text: testText, language: testLang, provider: testWith,
      ...(testWith === 'gemini' && form ? { voice: form.gemini_voice, model: form.gemini_model, ...(form.gemini_api_key.trim() ? { gemini_api_key: form.gemini_api_key.trim() } : {}) } : {}),
      ...(testWith === 'elevenlabs' && form ? { voice: form.elevenlabs_voice.trim(), model: form.elevenlabs_model, ...(form.elevenlabs_api_key.trim() ? { elevenlabs_api_key: form.elevenlabs_api_key.trim() } : {}) } : {}),
      ...(testWith === 'deepgram' && form ? { voice: form.deepgram_voice, ...(form.deepgram_api_key.trim() ? { deepgram_api_key: form.deepgram_api_key.trim() } : {}) } : {}),
      ...(testWith === 'azure' && form ? { voice: form.azure_voice, region: form.azure_region.trim(), ...(form.azure_api_key.trim() ? { azure_api_key: form.azure_api_key.trim() } : {}) } : {}),
    }) });
    setTest(res.success ? res.data : { ok: false, detail: errorText(res.error) || 'The test could not be run.' });
    setTesting(false);
  };

  const NAMES = { swahili: 'SENDA Swahili voice (our own model)', deepgram: 'Deepgram (our own Deepgram key)', elevenlabs: 'ElevenLabs (our own ElevenLabs key)', azure: 'Microsoft Azure Speech (our own Azure key)', gemini: 'Google Gemini (our own Google key)', senda: 'SENDA text-to-speech (our own server)', google: 'Google Cloud text-to-speech', endpoint: 'SENDA dedicated server', livekit: 'LiveKit hosted inference', own: 'SENDA own service' };
  const cell = { padding: '6px 10px', fontSize: 12, borderBottom: '1px solid var(--border)', textAlign: 'left' };
  const Usage = ({ title, unit, rows }) => {
    const names = Object.keys(rows || {});
    return (
      <div style={{ marginBottom: 18 }}>
        <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px', color: 'var(--text)' }}>{title}</h3>
        {names.length === 0 ? (
          <p style={{ fontSize: 13, color: 'var(--muted)', margin: 0 }}>No requests in this period.</p>
        ) : (
          <div className="senda-card" style={{ padding: 0, overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead><tr>{['Provider', 'Requests', 'Failures', 'Failure rate', 'Avg time', 'Avg first response', unit].map((h) => (
                <th key={h} style={{ ...cell, color: 'var(--muted)', fontWeight: 600 }}>{h}</th>))}</tr></thead>
              <tbody>{names.map((n) => { const r = rows[n]; return (
                <tr key={n}>
                  <td style={{ ...cell, color: 'var(--text)', fontWeight: 600 }}>{n}</td>
                  <td style={cell}>{r.requests}</td>
                  <td style={cell}>{r.failures}</td>
                  <td style={cell}>{r.failure_rate === null ? '—' : `${r.failure_rate}%`}</td>
                  <td style={cell}>{r.avg_ms === null ? '—' : `${r.avg_ms} ms`}</td>
                  <td style={cell}>{r.avg_first_audio_ms === null ? '—' : `${r.avg_first_audio_ms} ms`}</td>
                  <td style={cell}>{r.units}</td>
                </tr>); })}</tbody>
            </table>
          </div>
        )}
      </div>
    );
  };
  const Service = ({ title, name, detail, warn }) => (
    <div className="senda-card" style={{ padding: 12, flex: '1 1 220px' }}>
      <div style={{ fontSize:12, color: 'var(--muted)', marginBottom: 4 }}>{title}</div>
      <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--text)' }}>{name}</div>
      <div style={{ fontSize: 12, color: warn ? 'var(--danger, #dc2626)' : 'var(--muted)', marginTop: 4 }}>{detail}</div>
    </div>
  );

  const sp = data?.speaking;
  return (
    <div style={{ maxWidth: 1100 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: 'var(--text)', flex: 1 }}>Speech services</h2>
        <select className="senda-input" style={{ width: 150 }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={1}>Today</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
        </select>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
      {error && (
        <div className="senda-card" style={{ padding: 14, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: 'var(--danger, #dc2626)', fontSize: 13, flex: 1 }}>{error}</span>
          <button className="senda-btn senda-btn-sm" onClick={load}>Try again</button>
        </div>
      )}
      {!data && loading && <p style={{ fontSize: 13, color: 'var(--muted)' }}>Loading speech services…</p>}
      {data && (
        <>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
            <Service title="The assistant speaks with" name={NAMES[sp.source] || sp.source}
              warn={!sp.can_speak || (sp.source === 'swahili' ? !sp.own_voice_connected : sp.uses_livekit_inference)}
              detail={!sp.can_speak ? `Not ready (${sp.not_ready_reason || 'not set up'}) and no fallback is configured: the assistant cannot speak.`
                : sp.uses_livekit_inference && sp.source !== 'swahili' ? (sp.source === 'livekit' ? 'Speech is going to LiveKit hosted inference.'
                  : `Not ready yet (${sp.not_ready_reason || 'not set up'}), so speech is going to the configured fallback: LiveKit hosted inference.`)
                : sp.source === 'swahili' ? `Fixed lines: ${sp.own_voice || 'default voice'}${sp.own_voice_connected ? '' : ' (NOT CONNECTED)'}. Live replies: ${NAMES[sp.live_source] || sp.live_source}. ${sp.lines_waiting ? `${sp.lines_waiting} lines waiting to be made.` : 'No lines waiting.'}`
                : `Ready. Voice: ${sp.voice || 'default'}. Fallback: ${sp.fallback}.`} />
            <Service title="It listens with" name={NAMES[data.listening.source] || data.listening.source} detail={data.listening.ready === false ? 'Not ready: check the key for this service below.' : data.listening.model} warn={data.listening.ready === false} />
            <Service title="It thinks with" name={NAMES[data.thinking.source] || data.thinking.source} detail={data.thinking.ready === false ? 'Not ready: check the Google key and the server client.' : data.thinking.model} warn={data.thinking.ready === false} />
            <Service title="Speaking at once" name={`${data.usage.tts_concurrent_now} now`} detail={`Peak in this period: ${data.usage.tts_concurrent_peak}`} />
          </div>
          {form && data.settings && (
            <div className="senda-card" style={{ padding: 14, marginBottom: 12 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 4 }}>
                <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', flex: 1 }}>Services the assistant uses on calls</div>
                <span style={{ fontSize: 12, fontWeight: 600, color: data.independent_of_livekit ? 'var(--success, #16a34a)' : 'var(--muted)' }}>
                  {data.independent_of_livekit ? 'Independent of LiveKit inference' : 'Some parts still use LiveKit inference'}
                </span>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={allGoogle}>Use Google for all three</button>
              </div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>Choose each part on its own. LiveKit always carries the call audio; this only decides who listens, thinks and speaks.</div>
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
                <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>Listen with
                  <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.listen_source} onChange={(e) => setForm({ ...form, listen_source: e.target.value })}>
                    {data.settings.listen_sources.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                {form.listen_source === 'gemini' && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>Listening model
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.gemini_listen_model} onChange={(e) => setForm({ ...form, gemini_listen_model: e.target.value })}>
                      {data.settings.gemini_listen_models.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                )}
                <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>Think with
                  <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.think_source} onChange={(e) => setForm({ ...form, think_source: e.target.value })}>
                    {data.settings.think_sources.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                {form.think_source === 'gemini' && (<>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>Thinking model
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.gemini_think_model} onChange={(e) => setForm({ ...form, gemini_think_model: e.target.value })}>
                      {data.settings.gemini_think_models.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={runThinkTest} disabled={thinking}>{thinking ? 'Asking…' : 'Test thinking'}</button>
                </>)}
              </div>
              {data.settings.quiz_sources && (
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end', marginBottom: 10 }}>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 320px' }}>Mark quiz answers with
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.quiz_source} onChange={(e) => setForm({ ...form, quiz_source: e.target.value })}>
                      {data.settings.quiz_sources.map((o) => <option key={o.id || 'auto'} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                  <div style={{ fontSize: 12, color: 'var(--muted)', flex: '2 1 320px', paddingBottom: 8 }}>The model that decides whether a caller's quiz answer is right. Pick one whose account has credit; if it fails, another saved key is tried before the caller is asked to repeat.</div>
                </div>
              )}
              {form.think_source === 'gemini' && !data.settings.think_client_installed && (
                <div style={{ fontSize: 12, color: 'var(--danger, #dc2626)', marginBottom: 8 }}>Thinking cannot be saved as Google Gemini yet: the client it needs is not installed on the server.</div>
              )}
              {thinkTest && (
                <div style={{ fontSize: 12, marginBottom: 8, color: thinkTest.ok ? 'var(--text)' : 'var(--danger, #dc2626)' }}>
                  {thinkTest.ok ? `Google answered in ${thinkTest.ms} ms (${thinkTest.model}): ${thinkTest.answer}` : (thinkTest.detail || 'The test failed.')}
                </div>
              )}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 260px' }}>Speak with
                  <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.source} onChange={(e) => setForm({ ...form, source: e.target.value })}>
                    {data.settings.sources.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
                {form.source === 'swahili' && (<>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 200px' }}>SENDA voice
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.swahili_voice} onChange={(e) => { setForm({ ...form, swahili_voice: e.target.value }); setTestWith('swahili'); }}>
                      {!(data.settings.swahili_voices || []).some((v) => v.id === form.swahili_voice) && <option value={form.swahili_voice}>{form.swahili_voice || 'No voices loaded'}</option>}
                      {(data.settings.swahili_voices || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 260px' }}>Live replies spoken by
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.live_source} onChange={(e) => setForm({ ...form, live_source: e.target.value })}>
                      <option value="swahili">SENDA Swahili voice (the same voice; about 1 minute wait per reply)</option>
                      {data.settings.sources.filter((o) => o.id !== 'swahili').map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                </>)}
                {usesGoogle && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 260px' }}>Google Gemini API key {data.settings.gemini_key_saved ? '(saved; type only to replace it)' : '(not saved yet)'}
                    <input className="senda-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 4 }} value={form.gemini_api_key}
                      placeholder={data.settings.gemini_key_saved ? '••••••••••••' : 'Paste the key'} onChange={(e) => setForm({ ...form, gemini_api_key: e.target.value })} />
                  </label>
                )}
                {speaksWith === 'gemini' && (<>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '0 1 130px' }}>Gender
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={gender} onChange={(e) => {
                      const g = e.target.value; setGender(g);
                      const first = data.settings.gemini_voices.find((v) => v.gender === g); if (first) setForm({ ...form, gemini_voice: first.name });
                    }}>
                      <option value="female">Female</option>
                      <option value="male">Male</option>
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '0 1 170px' }}>Voice
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.gemini_voice} onChange={(e) => setForm({ ...form, gemini_voice: e.target.value })}>
                      {data.settings.gemini_voices.filter((v) => v.gender === gender).map((v) => <option key={v.name} value={v.name}>{v.name}</option>)}
                    </select>
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 240px' }}>Model
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.gemini_model} onChange={(e) => setForm({ ...form, gemini_model: e.target.value })}>
                      {data.settings.gemini_models.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                </>)}
                {usesEleven && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 260px' }}>ElevenLabs API key {data.settings.elevenlabs_key_from_ai_provider ? '(using the one under AI Provider; type only to use another)' : data.settings.elevenlabs_key_saved ? '(saved; type only to replace it)' : '(not saved yet)'}
                    <input className="senda-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 4 }} value={form.elevenlabs_api_key}
                      placeholder={data.settings.elevenlabs_key_saved ? '••••••••••••' : 'Paste the key'} onChange={(e) => setForm({ ...form, elevenlabs_api_key: e.target.value })} />
                  </label>
                )}
                {speaksWith === 'elevenlabs' && (<>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>ElevenLabs voice
                    {(data.settings.elevenlabs_voices || []).length > 0 ? (
                      <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.elevenlabs_voice} onChange={(e) => setForm({ ...form, elevenlabs_voice: e.target.value })}>
                        <option value="">Ready-made voice</option>
                        {form.elevenlabs_voice && !data.settings.elevenlabs_voices.some((v) => v.id === form.elevenlabs_voice) && <option value={form.elevenlabs_voice}>{form.elevenlabs_voice}</option>}
                        {data.settings.elevenlabs_voices.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                      </select>
                    ) : (
                      <input className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.elevenlabs_voice} placeholder="Voice ID from your ElevenLabs library (empty = ready-made voice)"
                        onChange={(e) => setForm({ ...form, elevenlabs_voice: e.target.value })} />
                    )}
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>ElevenLabs model
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.elevenlabs_model} onChange={(e) => setForm({ ...form, elevenlabs_model: e.target.value })}>
                      {(data.settings.elevenlabs_models || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                </>)}
                {usesAzure && (<>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 260px' }}>Microsoft Azure Speech key {data.settings.azure_key_saved ? '(saved; type only to replace it)' : '(not saved yet)'}
                    <input className="senda-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 4 }} value={form.azure_api_key}
                      placeholder={data.settings.azure_key_saved ? '••••••••••••' : 'Paste the key'} onChange={(e) => setForm({ ...form, azure_api_key: e.target.value })} />
                  </label>
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '0 1 200px' }}>Azure region
                    <input className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.azure_region} placeholder="e.g. southafricanorth"
                      onChange={(e) => setForm({ ...form, azure_region: e.target.value })} />
                  </label>
                </>)}
                {speaksWith === 'azure' && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 240px' }}>Microsoft voice
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.azure_voice} onChange={(e) => setForm({ ...form, azure_voice: e.target.value })}>
                      {form.azure_voice && !(data.settings.azure_voices || []).some((v) => v.id === form.azure_voice) && <option value={form.azure_voice}>{form.azure_voice}</option>}
                      {(data.settings.azure_voices || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </label>
                )}
                {usesDeepgram && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 260px' }}>Deepgram API key {data.settings.deepgram_key_saved ? '(saved; type only to replace it)' : '(not saved yet)'}
                    <input className="senda-input" type="password" autoComplete="new-password" style={{ width: '100%', marginTop: 4 }} value={form.deepgram_api_key}
                      placeholder={data.settings.deepgram_key_saved ? '••••••••••••' : 'Paste the key'} onChange={(e) => setForm({ ...form, deepgram_api_key: e.target.value })} />
                  </label>
                )}
                {form.listen_source === 'deepgram' && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>Deepgram listening model
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.deepgram_listen_model} onChange={(e) => setForm({ ...form, deepgram_listen_model: e.target.value })}>
                      {(data.settings.deepgram_listen_models || []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                    </select>
                  </label>
                )}
                {speaksWith === 'deepgram' && (
                  <label style={{ fontSize: 12, color: 'var(--muted)', flex: '1 1 220px' }}>Deepgram voice
                    <select className="senda-input" style={{ width: '100%', marginTop: 4 }} value={form.deepgram_voice} onChange={(e) => setForm({ ...form, deepgram_voice: e.target.value })}>
                      {(data.settings.deepgram_voices || []).map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
                    </select>
                  </label>
                )}
                <button className="senda-btn senda-btn-primary" onClick={saveSettings} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button>
              </div>
              {form.source === 'swahili' && (
                <div style={{ fontSize: 12, color: data.settings.swahili_connected ? 'var(--muted)' : 'var(--danger, #dc2626)', marginTop: 8 }}>
                  {!data.settings.swahili_connected ? 'Not connected yet: open Voice Test and connect the voice server first.'
                    : form.live_source === 'swahili'
                    ? 'One voice for the whole call. This voice needs about a minute per sentence, so a caller waits in silence that long before every sentence that has not been made ahead: on the first call for a greeting or question, and before every reply the assistant makes up. Lines already made play at once. English calls use the other voice on our server.'
                    : 'This voice needs about a minute per sentence, so it speaks the fixed lines: greetings, menus, quiz questions and goodbyes. Each line is made after the first call that needs it; until it is ready, and for everything the assistant makes up during a call, callers hear the live voice.'}
                </div>
              )}
              {usesDeepgram && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Deepgram bills this key for what it listens to and speaks. Its voices speak English only, so keep "Speak with" on another service for Swahili calls. If a listening model refuses Swahili, try Whisper Large. It does not think: keep "Think with" on another service.</div>}
              {usesEleven && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>ElevenLabs bills this key for what it listens to and speaks. It does not think: keep "Think with" on another service.</div>}
              {usesAzure && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Microsoft bills this key for what it listens to and speaks. The key and region are on your Speech resource in the Azure portal, under "Keys and Endpoint". It does not think: keep "Think with" on another service.</div>}
              {usesGoogle && <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 8 }}>Google bills this key for what it listens to, thinks and speaks. Use "Speak it" below to hear a voice before saving.</div>}
              {saved && <div style={{ fontSize: 12, color: 'var(--success, #16a34a)', marginTop: 8 }}>{saved}</div>}
            </div>
          )}
          <div className="senda-card" style={{ padding: 14, marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 6 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', flex: 1 }}>What happened on recent calls</div>
              <span style={{ fontSize: 12, color: (data.call_server || {}).last_seen ? 'var(--muted)' : 'var(--danger, #dc2626)' }}>
                {(data.call_server || {}).last_seen
                  ? `Call server last seen ${new Date(data.call_server.last_seen).toLocaleString()}${data.call_server.started ? `, started ${new Date(data.call_server.started).toLocaleString()}` : ''}${data.call_server.library ? ` (library ${data.call_server.library})` : ''}`
                  : 'The call server has not reported in since this was added. If a call was just made, it is not running.'}
              </span>
            </div>
            {(data.recent_calls || []).length === 0 && <div style={{ fontSize: 12, color: 'var(--muted)' }}>No calls have reached the call server since this was added. Make a call, then press Refresh.</div>}
            {(data.recent_calls || []).slice(0, 5).map((c, i) => (
              <div key={i} style={{ padding: '6px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text)' }}>{new Date(c.started).toLocaleString()} · call …{c.room}</div>
                {c.steps.map((st, j) => (
                  <div key={j} style={{ fontSize: 12, color: /CRASHED|ERROR|NOT READY|NO ASSISTANT|NO VOICE/.test(st.step) ? 'var(--danger, #dc2626)' : 'var(--muted)', paddingLeft: 10 }}>
                    {stepTime(c, st)} — {st.step}{st.detail ? `: ${st.detail}` : ''}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {(data.problems || []).length > 0 && (
            <div className="senda-card" style={{ padding: 14, marginBottom: 12 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--danger, #dc2626)', marginBottom: 6 }}>Recent speech problems on calls</div>
              {data.problems.slice(0, 6).map((pr, i) => (
                <div key={i} style={{ fontSize: 12, color: 'var(--text)', padding: '4px 0', borderTop: i ? '1px solid var(--border)' : 'none' }}>
                  <span style={{ color: 'var(--muted)' }}>{new Date(pr.at).toLocaleString()} · {NAMES[pr.provider] || pr.provider}: </span>{pr.message}
                </div>
              ))}
            </div>
          )}
          <div className="senda-card" style={{ padding: 14, marginBottom: 12, display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div style={{ flex: '1 1 320px' }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)' }}>LiveKit fallback: {sp.fallback_on ? 'ON' : 'OFF'}</div>
              <div style={{ fontSize: 12, color: 'var(--muted)', marginTop: 3 }}>
                {sp.fallback_on
                  ? 'While the chosen voice is not ready, speech goes to LiveKit hosted inference (billed by LiveKit).'
                  : 'The assistant speaks only with the voice chosen above. If that voice is not ready, the assistant does not start and the call rings the team instead.'}
              </div>
            </div>
            <button className={`senda-btn senda-btn-sm ${sp.fallback_on ? 'senda-btn-primary' : 'senda-btn-ghost'}`} disabled={switching} onClick={() => setFallback(!sp.fallback_on)}>
              {switching ? 'Saving…' : sp.fallback_on ? 'Turn fallback off' : 'Turn fallback on'}
            </button>
          </div>
          <div className="senda-card" style={{ padding: 14, marginBottom: 18 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--text)', marginBottom: 4 }}>Test the voice</div>
            <div style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 10 }}>Type a sentence and listen to it here. No call is placed. With Google Gemini, ElevenLabs, Microsoft or Deepgram it uses the key, voice and model typed above, even before you save.</div>
            <textarea className="senda-input" rows={3} maxLength={300} value={testText} onChange={(e) => setTestText(e.target.value)}
              style={{ width: '100%', resize: 'vertical', marginBottom: 10, height: 'auto', padding: 10 }} placeholder="Type what the assistant should say (up to 300 characters)" />
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <select className="senda-input" style={{ width: 190 }} value={testWith} onChange={(e) => setTestWith(e.target.value)}>
                {data.settings?.swahili_connected && <option value="swahili">SENDA Swahili voice</option>}
                <option value="senda">SENDA's own voice</option>
                <option value="gemini">Google Gemini</option>
                <option value="elevenlabs">ElevenLabs</option>
                <option value="azure">Microsoft Azure Speech</option>
                <option value="deepgram">Deepgram (English)</option>
              </select>
              <select className="senda-input" style={{ width: 140 }} value={testLang} onChange={(e) => setTestLang(e.target.value)}>
                <option value="sw">Swahili</option>
                <option value="en">English</option>
              </select>
              <button className="senda-btn senda-btn-primary" onClick={runTest} disabled={testing || !testText.trim()}>{testing ? (testWith === 'swahili' ? 'Making the audio… (1–2 minutes)' : 'Speaking…') : 'Speak it'}</button>
              <span style={{ fontSize: 12, color: 'var(--muted)' }}>{testText.length}/300</span>
            </div>
            {test && !test.ok && <div style={{ fontSize: 13, color: 'var(--danger, #dc2626)', marginTop: 10 }}>{test.detail || 'The test failed.'}</div>}
            {test && test.ok && test.prepared && (
              <div style={{ marginTop: 12 }}>
                <audio controls autoPlay src={test.audio_url} style={{ width: '100%', maxWidth: 520 }} />
                <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 8 }}>Made in {test.seconds} s. On calls this is prepared ahead, so callers do not wait.</div>
              </div>
            )}
            {test && test.ok && !test.prepared && (
              <div style={{ marginTop: 12 }}>
                {test.audio_wav_base64 && <audio controls autoPlay src={`data:audio/wav;base64,${test.audio_wav_base64}`} style={{ width: '100%', maxWidth: 520 }} />}
                <div style={{ fontSize: 13, color: 'var(--text)', marginTop: 8 }}>
                  {`${test.audio_seconds} s of audio made in ${test.ms} ms; first sound after ${test.first_audio_ms} ms. Voice: ${test.voice}.`}
                </div>
                {test.streamed !== undefined && (
                  <div style={{ fontSize: 12, marginTop: 4, color: test.first_audio_ms > 2000 ? 'var(--danger, #dc2626)' : 'var(--muted)' }}>
                    {test.first_audio_ms > 2000 ? `Callers will notice a pause of about ${(test.first_audio_ms / 1000).toFixed(1)} s before each sentence.`
                      : `Callers hear the first words after about ${(test.first_audio_ms / 1000).toFixed(1)} s.`}
                    {test.streamed ? ' The audio arrived in pieces as it was made.' : ' Google sent the audio in one piece.'}
                  </div>
                )}
                {test.speed != null && test.streamed === undefined && (
                  <div style={{ fontSize: 12, marginTop: 4, color: test.speed < 1.5 ? 'var(--danger, #dc2626)' : 'var(--muted)' }}>
                    {test.speed < 1 ? `The server makes speech slower than it is spoken (${test.speed}x): callers will hear gaps on long sentences.`
                      : test.speed < 1.5 ? `The server only just keeps up (${test.speed}x real time): several calls at once may hear gaps.`
                      : `The server makes speech ${test.speed}x faster than it is spoken.`}
                  </div>
                )}
              </div>
            )}
          </div>
          <Usage title="Text-to-speech requests" unit="Characters" rows={data.usage.tts} />
          <Usage title="Speech-to-text requests" unit="Audio seconds" rows={data.usage.stt} />
          <Usage title="Language model requests" unit="Tokens" rows={data.usage.llm} />
        </>
      )}
    </div>
  );
}

export default VoiceSpeechServicesTab;
