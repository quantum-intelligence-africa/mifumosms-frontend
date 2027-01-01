import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import { AppContext, BRAND, GREEN, RED, defaultNameFor, errorText, voiceAdminFetch } from '../core';

// ─── Voice Providers (senda_voice_backend) ─────────────────────────────────────
// Global, admin-managed telephony provider credentials — assignable to any
// tenant's VoiceAccount. Credentials are stored server-side as an encrypted
// JSON blob (see voice/models.py::VoiceProviderCredential), so adding a new
// provider type here is just adding an entry to CREDENTIAL_FIELDS — no backend
// migration needed unless the provider needs genuinely new server-side logic.
const PROVIDER_TYPES = [
  { value: 'africas_talking', label: "Africa's Talking" },
  { value: 'twilio',          label: 'Twilio' },
  { value: 'generic_sip',     label: 'Generic SIP trunk' },
];

const CREDENTIAL_FIELDS = {
  africas_talking: [
    { key: 'username',      label: 'Username',                  required: true },
    { key: 'api_key',       label: 'API Key',                    required: true, secret: true },
    { key: 'sender_number', label: 'Sender / Virtual Number',    required: false },
  ],
  twilio: [
    { key: 'account_sid', label: 'Account SID',  required: true },
    { key: 'auth_token',  label: 'Auth Token',    required: true, secret: true },
    { key: 'from_number', label: 'From Number',   required: false },
  ],
  generic_sip: [],
};

function VoiceProviderNumbers({ row }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [numbers, setNumbers] = useState(row.numbers || []);
  const [text, setText]       = useState('');
  const [busy, setBusy]       = useState(false);
  const [error, setError]     = useState(null);

  const add = async () => {
    setBusy(true); setError(null);
    const res = await voiceAdminFetch(`/voice/provider-credentials/${row.id}/numbers/`, { method: 'POST', body: JSON.stringify({ phone_numbers: text }) }, onLogout);
    setBusy(false);
    if (res.success) { setNumbers(res.data || []); setText(''); showToast?.('Numbers added.', 'success'); }
    else setError(errorText(res.error) || 'Could not add the numbers.');
  };
  const remove = async (n) => {
    setBusy(true); setError(null);
    const res = await voiceAdminFetch(`/voice/provider-credentials/${row.id}/numbers/${n.id}/`, { method: 'DELETE' }, onLogout);
    setBusy(false);
    if (res.success) setNumbers(prev => prev.filter(x => x.id !== n.id));
    else setError(errorText(res.error) || 'Could not remove it.');
  };

  return (
    <div style={{display:'flex',flexDirection:'column',gap:8,border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',background:'#f8fafc'}}>
      <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Phone numbers on this login ({numbers.length})</label>
      {numbers.length === 0 && <span style={{fontSize:12,color:'#64748b'}}>None yet — customers can still type their own number and you connect it from Voice Numbers.</span>}
      {numbers.map(n => (
        <div key={n.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',fontSize:13,gap:8}}>
          <span style={{fontFamily:'monospace'}}>{n.phone_number}</span>
          <span style={{fontSize:12,color:n.used_by ? '#059669' : '#94a3b8',flex:1,textAlign:'right'}}>{n.used_by ? `Used by ${n.used_by}` : 'Free'}</span>
          <button disabled={busy || !!n.used_by} onClick={() => remove(n)} title={n.used_by ? 'Release it from Voice Numbers first' : 'Remove from the list'}
            style={{height:26,padding:'0 8px',borderRadius:6,border:'1px solid #fecaca',background:'#fff',color:'#b91c1c',fontSize:12,cursor:(busy || n.used_by) ? 'default' : 'pointer',opacity:n.used_by ? .4 : 1}}>Remove</button>
        </div>
      ))}
      <textarea rows={2} value={text} onChange={e=>setText(e.target.value)} placeholder={'Add more, one per line\n+255699920009'}
        className="senda-input" style={{fontSize:13,fontFamily:'monospace',resize:'vertical',padding:'8px 10px'}}/>
      {error && <span style={{fontSize:12,color:'#b91c1c'}}>{error}</span>}
      <button disabled={busy || !text.trim()} onClick={add}
        style={{alignSelf:'flex-start',height:32,padding:'0 14px',borderRadius:8,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:12,cursor:(busy || !text.trim()) ? 'default' : 'pointer',opacity:(busy || !text.trim()) ? .5 : 1}}>
        Add numbers
      </button>
    </div>
  );
}

function VoiceProviderEditDrawer({ row, onClose, onSaved }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const isNew = !row;
  const [name, setName]                 = useState(row?.name || '');
  const [providerType, setProviderType] = useState(row?.provider_type || 'africas_talking');
  const [isActive, setIsActive]         = useState(row ? row.is_active : true);
  const [isDefault, setIsDefault]       = useState(row?.is_default || false);
  const [creds, setCreds]               = useState({});
  const [saving, setSaving]             = useState(false);
  const [error, setError]               = useState(null);
  // Numbers that can use this login. A login is just the username/key: any number of numbers can be listed under it.
  const [numbers, setNumbers]           = useState('');
  // Africa's Talking: reuse the login already on the server (AT_USERNAME / AT_API_KEY) instead of retyping it.
  const [useServerLogin, setUseServerLogin] = useState(false);

  const fields = CREDENTIAL_FIELDS[providerType] || [];
  const setCred = (key, value) => setCreds(prev => ({ ...prev, [key]: value }));
  const serverLoginOk = isNew && providerType === 'africas_talking' && useServerLogin;
  const canSubmit = name.trim() && !saving;

  const save = async () => {
    setSaving(true); setError(null);

    if (serverLoginOk) {
      const res = await voiceAdminFetch('/voice/provider-credentials/import-env/',
        { method: 'POST', body: JSON.stringify({ name: name.trim(), phone_numbers: numbers }) }, onLogout);
      setSaving(false);
      if (res.success) { showToast?.('Provider added using the server login.', 'success'); onSaved(); }
      else setError(errorText(res.error) || 'Failed to save.');
      return;
    }

    let credentials;
    if (providerType === 'generic_sip') {
      if (creds.__raw && creds.__raw.trim()) {
        try { credentials = JSON.parse(creds.__raw); }
        catch { setSaving(false); setError('Credentials must be valid JSON.'); return; }
      } else {
        credentials = {};
      }
    } else {
      credentials = Object.fromEntries(Object.entries(creds).filter(([, v]) => v !== '' && v !== undefined));
    }

    const payload = { name: name.trim(), provider_type: providerType, is_active: isActive, is_default: isDefault };
    // Editing: only send credentials the admin actually typed (the backend merges
    // rather than replaces on update, so blank fields keep their saved value).
    if (isNew || Object.keys(credentials).length > 0) payload.credentials = credentials;

    // New: the login, plus any numbers typed (more can be added later). Editing: just the login's settings.
    const res = isNew
      ? await voiceAdminFetch('/voice/provider-credentials/bulk/',
          { method: 'POST', body: JSON.stringify({ name: name.trim(), provider_type: providerType, credentials, phone_numbers: numbers, is_active: isActive }) }, onLogout)
      : await voiceAdminFetch(`/voice/provider-credentials/${row.id}/`, { method: 'PATCH', body: JSON.stringify(payload) }, onLogout);

    setSaving(false);
    if (res.success) { showToast?.('Voice provider saved.', 'success'); onSaved(); }
    else setError(errorText(res.error) || 'Failed to save.');
  };

  return createPortal(
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
      <div onClick={e=>e.stopPropagation()} style={{width:'min(480px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>{isNew ? 'Add voice provider' : `Edit ${row.name}`}</h3>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
        </div>
        <div style={{flex:1,overflowY:'auto',padding:'18px 20px',display:'flex',flexDirection:'column',gap:14}}>
          {error && <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>{error}</div>}

          <div style={{display:'flex',flexDirection:'column',gap:4}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Name</label>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Africa's Talking — Production"
              className="senda-input" style={{height:38,fontSize:13}}/>
          </div>

          <div style={{display:'flex',flexDirection:'column',gap:4}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Provider type</label>
            <select value={providerType} disabled={!isNew}
              onChange={e=>{ setProviderType(e.target.value); setCreds({}); if (isNew && ['Hugging Face', 'ElevenLabs', 'OpenAI'].includes(name)) setName(defaultNameFor(e.target.value)); }}
              className="senda-input" style={{height:38,fontSize:13,cursor:isNew?'pointer':'not-allowed'}}>
              {PROVIDER_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>

          {!isNew && (row.configured_fields||[]).length > 0 && (
            <div style={{fontSize:12,color:'#64748b'}}>
              Currently configured: {row.configured_fields.map(f=>`${f.key} (${f.preview})`).join(', ')}.
              Leave a field below blank to keep its current value.
            </div>
          )}

          {isNew && providerType === 'africas_talking' && (
            <label style={{display:'flex',alignItems:'flex-start',gap:8,fontSize:12,color:'#475569',cursor:'pointer',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:'10px 12px'}}>
              <input type="checkbox" checked={useServerLogin} onChange={e=>setUseServerLogin(e.target.checked)} style={{marginTop:2}}/>
              <span>Use the login already set on the server (AT_USERNAME / AT_API_KEY) — no need to type the key here.</span>
            </label>
          )}

          {!serverLoginOk && fields.map(f => (
            <div key={f.key} style={{display:'flex',flexDirection:'column',gap:4}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>
                {f.label}{f.required && isNew ? <span style={{color:RED}}> *</span> : ''}
              </label>
              <input type={f.secret ? 'password' : 'text'} value={creds[f.key] || ''} onChange={e=>setCred(f.key, e.target.value)}
                placeholder={isNew ? '' : '••••••••'} className="senda-input" style={{height:38,fontSize:13}}/>
            </div>
          ))}

          {isNew ? (
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Phone numbers on this login (optional)</label>
              <textarea rows={3} value={numbers} onChange={e=>setNumbers(e.target.value)}
                placeholder={'One per line, with country code\n+255699920006\n+255699920007'}
                className="senda-input" style={{fontSize:13,fontFamily:'monospace',resize:'vertical',padding:'8px 10px'}}/>
              <span style={{fontSize:12,color:'#64748b'}}>Add as many as you own on this provider account — now or later. Customers pick from them, or type their own.</span>
            </div>
          ) : (
            <VoiceProviderNumbers row={row} onChanged={onSaved}/>
          )}

          {providerType === 'africas_talking' && (
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
              <input type="checkbox" checked={!!creds.sandbox} onChange={e=>setCred('sandbox', e.target.checked)}/>
              Use Africa's Talking sandbox endpoint
            </label>
          )}

          {providerType === 'generic_sip' && (
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Credentials (raw JSON)</label>
              <textarea rows={5} value={creds.__raw || ''} onChange={e=>setCred('__raw', e.target.value)}
                placeholder='{"sip_domain": "...", "sip_username": "...", "sip_password": "..."}'
                className="senda-input" style={{fontSize:12,fontFamily:'monospace',resize:'vertical',padding:'8px 10px'}}/>
            </div>
          )}

          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
            <input type="checkbox" checked={isActive} onChange={e=>setIsActive(e.target.checked)}/>
            Active
          </label>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
            <input type="checkbox" checked={isDefault} onChange={e=>setIsDefault(e.target.checked)}/>
            Default provider for its type
          </label>
        </div>

        <div style={{borderTop:'1px solid #e2e8f0',padding:'14px 20px',display:'flex',gap:8}}>
          <button disabled={!canSubmit} onClick={save}
            style={{height:38,padding:'0 18px',borderRadius:9,border:'none',cursor:canSubmit?'pointer':'default',
              fontSize:13,fontWeight:700,background:BRAND,color:'#fff',opacity:canSubmit?1:.5}}>
            {saving ? 'Saving…' : 'Save'}
          </button>
          <button onClick={onClose} disabled={saving}
            style={{height:38,padding:'0 16px',borderRadius:9,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',
              fontWeight:600,fontSize:13,cursor:saving?'default':'pointer'}}>
            Cancel
          </button>
        </div>
      </div>
    </div>, document.body);
}

export function VoiceProvidersTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [editing, setEditing] = useState(null); // null = closed, {} = new, row = edit

  const fetchAll = useCallback(() => {
    setLoading(true); setError(null);
    voiceAdminFetch('/voice/provider-credentials/', {}, onLogout)
      .then(res => {
        if (res.success) setRows(res.data?.results || res.data || []);
        else setError(errorText(res.error) || 'Failed to load voice providers.');
      })
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const th = {padding:'9px 14px',fontSize:12,fontWeight:600,color:'#64748b',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'10px 14px',verticalAlign:'middle',fontSize:12.5,color:'#334155'};

  return (
    <div style={{padding:'22px 24px',maxWidth:1400,margin:'0 auto'}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:16,flexWrap:'wrap',gap:10}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>Voice Providers</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0'}}>
            Global telephony credentials (Africa's Talking, Twilio, …) — assignable to any organization's IVR flow.
          </p>
        </div>
        <button onClick={()=>setEditing({})}
          style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
          + Add provider
        </button>
      </div>

      <AnalysisModelsCard/>

      {error && (
        <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px',marginBottom:14}}>
          {error}
        </div>
      )}

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden',overflowX:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
          <thead>
            <tr style={{background:'#f8fafc',textAlign:'left'}}>
              <th style={th}>Name</th>
              <th style={th}>Type</th>
              <th style={th}>Numbers</th>
              <th style={th}>Customers</th>
              <th style={th}>Configured fields</th>
              <th style={th}>Active</th>
              <th style={th}>Default</th>
              <th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={8} style={{padding:24,textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={8} style={{padding:24,textAlign:'center',color:'#64748b'}}>No voice providers configured yet.</td></tr>
            ) : rows.map(row => (
              <tr key={row.id} style={{borderTop:'1px solid #f1f5f9'}}>
                <td style={{...td,fontWeight:600,color:'#0f172a'}}>{row.name}</td>
                <td style={td}>{PROVIDER_TYPES.find(p=>p.value===row.provider_type)?.label || row.provider_type}</td>
                <td style={{...td,fontSize:12}}>
                  {(row.numbers||[]).length === 0
                    ? <span style={{color:'#64748b'}}>None listed</span>
                    : <>
                        {row.numbers.slice(0,3).map(n => (
                          <span key={n.id} style={{display:'inline-block',fontFamily:'monospace',fontSize:12,background:n.used_by?'#ecfdf5':'#f1f5f9',color:n.used_by?'#059669':'#475569',borderRadius:6,padding:'2px 6px',margin:'0 4px 2px 0'}}>{n.phone_number}</span>
                        ))}
                        {row.numbers.length > 3 && <span style={{fontSize:12,color:'#64748b'}}>+{row.numbers.length - 3} more</span>}
                      </>}
                </td>
                <td style={{...td,fontSize:12,color:'#64748b'}}>{row.accounts_count ? `${row.accounts_count} in use` : '—'}</td>
                <td style={td}>
                  {(row.configured_fields||[]).length === 0
                    ? <span style={{color:'#64748b'}}>—</span>
                    : row.configured_fields.map(f => (
                        <span key={f.key} style={{display:'inline-block',fontSize:12,fontFamily:'monospace',background:'#f1f5f9',borderRadius:6,padding:'2px 6px',marginRight:4}}>
                          {f.key}: {f.preview}
                        </span>
                      ))}
                </td>
                <td style={td}>{row.is_active ? <CheckCircle2 size={15} color={GREEN}/> : <XCircle size={15} color={'#cbd5e1'}/>}</td>
                <td style={td}>{row.is_default ? <span style={{fontSize:12,fontWeight:700,color:BRAND}}>Default</span> : '—'}</td>
                <td style={td}>
                  <button onClick={()=>setEditing(row)}
                    style={{height:30,padding:'0 12px',borderRadius:7,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,cursor:'pointer'}}>
                    Edit
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <VoiceProviderEditDrawer
          row={editing.id ? editing : null}
          onClose={()=>setEditing(null)}
          onSaved={()=>{ setEditing(null); fetchAll(); }}
        />
      )}
    </div>
  );
}

// ─── Analysis models: recommended list, a quick built-in check, and choosing one ─────────────────────────
// The model used for call analysis and for "Create with AI" in the IVR builder. Each model can be run through the
// real analysis step on a few built-in calls (Swahili, English, mixed, unclear) so the decision rests on what it
// actually returns: usable JSON, nothing invented, claims tied to what was said, right resolution, key facts kept.
function AnalysisModelsCard() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [data, setData]       = useState(null);
  const [error, setError]     = useState(null);
  const [testing, setTesting] = useState(null);     // key of the row being tested
  const [results, setResults] = useState({});       // key -> check result
  const [custom, setCustom]   = useState('');
  const [choosing, setChoosing] = useState(false);

  const load = useCallback(() => {
    voiceAdminFetch('/audio/models/', {}, onLogout).then(res => {
      if (res.success) setData(res.data); else setError(errorText(res.error) || 'Could not load the model list.');
    });
  }, [onLogout]);
  useEffect(() => { load(); }, [load]);

  const test = async (key, body) => {
    setTesting(key);
    const res = await voiceAdminFetch('/audio/models/test/', { method: 'POST', body: JSON.stringify(body) }, onLogout);
    setTesting(null);
    if (res.success) setResults(prev => ({ ...prev, [key]: res.data }));
    else showToast?.(res.error || 'The check could not run.', 'error');
  };

  const use = async (model) => {
    if (!window.confirm(`Use ${model} for call analysis and for building IVR flows?`)) return;
    setChoosing(true);
    const res = await voiceAdminFetch('/audio/models/select/', { method: 'POST', body: JSON.stringify({ model }) }, onLogout);
    setChoosing(false);
    if (res.success) { showToast?.('Analysis model updated.', 'success'); load(); }
    else showToast?.(res.error || 'Could not change the model.', 'error');
  };

  const pct = (v) => v == null ? '—' : `${Math.round(v * 100)}%`;
  const Result = ({ r }) => !r ? null : (
    <div style={{margin:'8px 0 2px',padding:'10px 12px',borderRadius:10,fontSize:12,
      background:r.passed ? '#ecfdf5' : '#fffbeb',border:`1px solid ${r.passed ? '#a7f3d0' : '#fde68a'}`,color:'#0f172a'}}>
      <div style={{fontWeight:700,color:r.passed ? '#047857' : '#b45309'}}>
        {r.passed ? 'Handled the built-in calls well' : 'Needs attention'}
      </div>
      {!r.passed && <ul style={{margin:'4px 0 0 16px',padding:0}}>{r.problems.map((x,i) => <li key={i}>{x}</li>)}</ul>}
      <div style={{marginTop:6,color:'#475569'}}>
        Usable replies {pct(r.summary.valid_rate)} · Claims tied to the call {pct(r.summary.grounded_ratio)} · Resolution right {pct(r.summary.resolution_agreement)} ·
        Key facts kept {pct(r.summary.fact_recall)} · Invented {r.summary.invented_total} · {r.summary.latency_median_seconds ?? '—'}s per call · {r.summary.tokens_total} tokens
      </div>
      <div style={{marginTop:4,fontSize:12,color:'#64748b'}}>{r.note}</div>
    </div>
  );

  const th = {padding:'8px 12px',fontSize:12,fontWeight:700,color:'#64748b',textAlign:'left'};
  const td = {padding:'10px 12px',verticalAlign:'top',borderTop:'1px solid #f1f5f9'};
  const btn = {height:30,padding:'0 12px',borderRadius:7,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,cursor:'pointer'};

  return (
    <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'16px 18px',marginBottom:20}}>
      <div style={{fontSize:15,fontWeight:700,color:'#0f172a'}}>Analysis model</div>
      <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 10px'}}>
        Used for call analysis and for "Create with AI" in the IVR builder. The OpenAI-compatible entry below (for example Groq) is only used by the live AI receptionist.
      </p>
      {error && <div style={{fontSize:13,color:'#b91c1c',marginBottom:8}}>{error}</div>}
      {!data && !error && <div style={{color:'#64748b',fontSize:13}}>Loading…</div>}
      {data && (
        <>
          <div style={{fontSize:13,marginBottom:10}}>
            In use: {data.current ? <b style={{fontFamily:'monospace'}}>{data.current}</b> : <span style={{color:'#b45309'}}>none — add a Hugging Face token first</span>}
          </div>
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}>
              <thead><tr><th style={th}>Model</th><th style={th}>Size</th><th style={th}>License</th><th style={th}>Hosted by</th><th style={th}></th></tr></thead>
              <tbody>
                {data.models.map(m => (
                  <tr key={m.id}>
                    <td style={td}>
                      <div style={{fontWeight:700,color:'#0f172a'}}>{m.label}
                        {m.current && <span style={{marginLeft:6,fontSize:12,fontWeight:700,color:'#fff',background:GREEN,borderRadius:99,padding:'2px 7px'}}>IN USE</span>}
                        {m.default && !m.current && <span style={{marginLeft:6,fontSize:12,fontWeight:700,color:BRAND}}>default</span>}
                      </div>
                      <div style={{fontFamily:'monospace',fontSize:12,color:'#64748b'}}>{m.id}</div>
                      <div style={{fontSize:12,color:'#64748b',marginTop:3}}>{m.notes}</div>
                      {!m.usable && <div style={{fontSize:12,color:'#b91c1c',marginTop:3}}>Not allowed: {m.why}</div>}
                      <Result r={results[m.id]}/>
                    </td>
                    <td style={{...td,whiteSpace:'nowrap'}}>{m.size}</td>
                    <td style={{...td,fontSize:12}}>{m.license}{m.gated ? <div style={{color:'#b45309'}}>needs access approval</div> : null}</td>
                    <td style={{...td,fontSize:12,color:'#64748b'}}>{m.providers.slice(0,4).join(', ')}{m.providers.length > 4 ? ` +${m.providers.length - 4}` : ''}</td>
                    <td style={{...td,whiteSpace:'nowrap'}}>
                      {m.usable && (
                        <div style={{display:'flex',flexDirection:'column',gap:6}}>
                          <button style={btn} disabled={!data.has_token || testing === m.id} onClick={() => test(m.id, { model: m.id })}>
                            {testing === m.id ? 'Testing…' : 'Test'}
                          </button>
                          <button style={{...btn,background:BRAND,color:'#fff',border:'none',opacity:m.current ? .4 : 1}} disabled={m.current || choosing} onClick={() => use(m.id)}>Use</button>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{marginTop:14,paddingTop:12,borderTop:'1px solid #f1f5f9'}}>
            <div style={{fontSize:12,fontWeight:700,color:'#475569',marginBottom:6}}>Another model</div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <input className="senda-input" value={custom} onChange={e=>setCustom(e.target.value)} placeholder="org/model-name"
                style={{height:34,fontSize:13,fontFamily:'monospace',flex:1,minWidth:240}}/>
              <button style={btn} disabled={!custom.trim() || !data.has_token || testing === 'custom'} onClick={() => test('custom', { model: custom.trim() })}>{testing === 'custom' ? 'Testing…' : 'Test'}</button>
              <button style={{...btn,background:BRAND,color:'#fff',border:'none'}} disabled={!custom.trim() || choosing} onClick={() => use(custom.trim())}>Use</button>
            </div>
            <Result r={results.custom}/>
          </div>

          {data.credentials.length > 0 && (
            <div style={{marginTop:14,paddingTop:12,borderTop:'1px solid #f1f5f9'}}>
              <div style={{fontSize:12,fontWeight:700,color:'#475569',marginBottom:6}}>Test an existing OpenAI-compatible entry</div>
              {data.credentials.map(c => (
                <div key={c.id} style={{marginBottom:6}}>
                  <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',fontSize:13}}>
                    <b>{c.name}</b><span style={{fontFamily:'monospace',fontSize:12,color:'#64748b'}}>{c.model || 'no model set'}</span>
                    <button style={btn} disabled={!c.model || testing === c.id} onClick={() => test(c.id, { credential_id: c.id })}>{testing === c.id ? 'Testing…' : 'Test this model'}</button>
                  </div>
                  <Result r={results[c.id]}/>
                </div>
              ))}
            </div>
          )}

          <p style={{fontSize:12,color:'#64748b',margin:'12px 0 0'}}>
            Licenses and hosting were read from the public Hugging Face pages on {data.verified_on}. A test runs 4 short built-in calls and uses a few thousand tokens.
            Passing means it handled those calls well, not that it is perfect — confirm on your own reviewed calls.
          </p>
        </>
      )}
    </div>
  );
}

export default VoiceProvidersTab;
