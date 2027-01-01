import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import { AppContext, BRAND, GREEN, RED, defaultNameFor, errorText, voiceAdminFetch } from '../core';

// ─── AI Provider (senda_voice_backend / audioanalysis) ─────────────────────────
// Global, admin-managed AI credential — used for *every* tenant's post-call
// analysis (transcription, sentiment, summary) and any AI-assisted flow step.
// Mirrors VoiceProvidersTab above exactly: a tenant never sees or configures
// this key — their own "AI & Call Intelligence" page is only an on/off
// preference plus which result fields to keep (see audioanalysis.AICallAnalysisSettings).
// Configuring one here is what makes AI analysis actually work platform-wide.
// Anthropic can power an assistant or question generation, but is deliberately not a platform default.
const AI_PROVIDER_TYPES = [
  { value: 'huggingface', label: 'Hugging Face (call transcription & analysis)' },
  { value: 'elevenlabs', label: 'ElevenLabs (call transcription — Scribe)' },
  { value: 'openai', label: 'OpenAI-compatible (OpenAI, Groq, OpenRouter — transcription & analysis)' },
  { value: 'anthropic', label: 'Anthropic Claude (AI assistant & questions)' },
  { value: 'gemini', label: 'Google Gemini (transcription & analysis — strong on Swahili/English mixing)' },
  { value: 'soniox', label: 'Soniox (call transcription — code-switching)' },
  { value: 'speechmatics', label: 'Speechmatics (call transcription — East African accents)' },
  { value: 'senda', label: 'SENDA Swahili (our own speech model — call transcription)' },
];

const AI_CREDENTIAL_FIELDS = {
  huggingface: [
    { key: 'api_key',            label: 'Hugging Face token',                    required: true, secret: true, placeholder: 'hf_…' },
    { key: 'asr_model',          label: 'Speech model',                          placeholder: 'openai/whisper-large-v3' },
    { key: 'asr_endpoint_url',   label: 'Dedicated endpoint URL for that model (optional)', placeholder: 'https://….endpoints.huggingface.cloud' },
    { key: 'asr_fallback_model', label: 'Second speech model, for "re-run with another model" (optional)' },
    { key: 'llm_model',          label: 'Analysis model (leave empty for transcript only)' },
    { key: 'llm_base_url',       label: 'Analysis base URL (optional; default Hugging Face router)' },
    { key: 'llm_json_mode',      label: 'Analysis model supports JSON mode', type: 'checkbox' },
    { key: 'asr_cost_per_audio_minute',          label: 'Speech cost per audio minute (optional)', type: 'number' },
    { key: 'llm_cost_per_1k_prompt_tokens',      label: 'Analysis cost per 1,000 input tokens (optional)', type: 'number' },
    { key: 'llm_cost_per_1k_completion_tokens',  label: 'Analysis cost per 1,000 output tokens (optional)', type: 'number' },
    { key: 'cost_currency',      label: 'Cost currency (optional)', placeholder: 'USD' },
  ],
  elevenlabs: [
    { key: 'api_key',    label: 'ElevenLabs API key', required: true, secret: true, placeholder: 'sk_…' },
    { key: 'asr_model',  label: 'Speech model (leave empty for Scribe v2)', placeholder: 'scribe_v2' },
    { key: 'asr_cost_per_audio_minute', label: 'Speech cost per audio minute (optional)', type: 'number' },
    { key: 'cost_currency',             label: 'Cost currency (optional)', placeholder: 'USD' },
    { key: 'asr_inactive', label: 'Do not use it by default (keep it only as a "re-run with another model" choice)', type: 'checkbox' },
  ],
  openai: [
    { key: 'api_key',          label: 'API Key',                                                      required: true, secret: true, placeholder: 'sk_… or gsk_… for Groq' },
    { key: 'base_url',         label: 'API base URL (optional — set for Groq or another OpenAI-compatible host)', placeholder: 'https://api.groq.com/openai/v1' },
    { key: 'model',            label: 'Chat model (for call summary & AI agent)',                      required: false, placeholder: 'e.g. llama-3.3-70b-versatile' },
    { key: 'transcribe_model', label: 'Speech model (optional — auto-detected; Groq uses whisper-large-v3)', placeholder: 'whisper-large-v3' },
  ],
  anthropic: [
    { key: 'api_key',  label: 'Anthropic API key', required: true, secret: true, placeholder: 'sk-ant-…' },
    { key: 'model',    label: 'Claude model ID', required: true, placeholder: 'Enter the model ID enabled for your account' },
    { key: 'base_url', label: 'API base URL (optional)', placeholder: 'https://api.anthropic.com/v1' },
  ],
  gemini: [
    { key: 'api_key',  label: 'Google AI Studio API key', required: true, secret: true, placeholder: 'AIza…' },
    { key: 'model',    label: 'Model (optional — transcription & analysis)', placeholder: 'gemini-2.5-flash' },
    { key: 'base_url', label: 'API base URL (optional)', placeholder: 'https://generativelanguage.googleapis.com/v1beta' },
  ],
  soniox: [
    { key: 'api_key',   label: 'Soniox API key', required: true, secret: true },
    { key: 'asr_model', label: 'Speech model (optional)', placeholder: 'stt-async-preview' },
    { key: 'base_url',  label: 'API base URL (optional)', placeholder: 'https://api.soniox.com' },
    { key: 'asr_cost_per_audio_minute', label: 'Speech cost per audio minute (optional)', type: 'number' },
    { key: 'cost_currency',             label: 'Cost currency (optional)', placeholder: 'USD' },
    { key: 'asr_inactive', label: 'Do not use it by default (keep it only as a "re-run with another model" choice)', type: 'checkbox' },
  ],
  senda: [
    { key: 'api_key',   label: 'Speech server key', required: true, secret: true },
    { key: 'base_url',  label: 'Speech server address (https)', required: true, placeholder: 'https://asr.example.com' },
    { key: 'asr_inactive', label: 'Do not use it by default (keep it only as a "re-run with another model" choice)', type: 'checkbox' },
  ],
  speechmatics: [
    { key: 'api_key',   label: 'Speechmatics API key', required: true, secret: true },
    { key: 'asr_model', label: 'Quality tier (optional): enhanced or standard', placeholder: 'enhanced' },
    { key: 'base_url',  label: 'API base URL (optional — region-specific)', placeholder: 'https://asr.api.speechmatics.com/v2' },
    { key: 'asr_cost_per_audio_minute', label: 'Speech cost per audio minute (optional)', type: 'number' },
    { key: 'cost_currency',             label: 'Cost currency (optional)', placeholder: 'USD' },
    { key: 'asr_inactive', label: 'Do not use it by default (keep it only as a "re-run with another model" choice)', type: 'checkbox' },
  ],
};

// Hugging Face credential: the models are chosen from a short list of recommended ones (the best is already selected),
// not typed. Only the token is needed; everything else has a sensible default and the technical settings sit under "Advanced".
function HfModelFields({ creds, setCred, isNew, row, catalog }) {
  const [advanced, setAdvanced] = useState(false);
  const saved = Object.fromEntries((row?.configured_fields || []).filter(f => f.key !== 'api_key').map(f => [f.key, f.preview]));
  const value = (key, fallback = '') => creds[key] ?? saved[key] ?? fallback;
  const label = { fontSize:12, fontWeight: 700, color: '#475569' };
  const box = { display: 'flex', flexDirection: 'column', gap: 4 };
  const speech = catalog?.speech_models || [];
  const analysis = (catalog?.models || []).filter(m => m.usable);
  const chosenSpeech = speech.find(m => m.id === value('asr_model', catalog?.recommended?.speech));
  const disabled = value('llm_disabled', false) === true || value('llm_disabled', false) === 'true';

  if (!catalog) return <div style={{fontSize:12,color:'#64748b'}}>Loading recommended models…</div>;

  return (
    <>
      <div style={box}>
        <label style={label}>Speech model (turns the call audio into text)</label>
        <select className="senda-input" style={{height:38,fontSize:13}} value={chosenSpeech?.id || value('asr_model', catalog.recommended.speech)}
          onChange={e => setCred('asr_model', e.target.value)}>
          {speech.map(m => (
            <option key={m.id} value={m.id}>
              {m.label}{m.recommended ? ' — recommended' : ''}{m.hosting === 'dedicated' ? ' — needs your own endpoint' : ''}
            </option>
          ))}
        </select>
        {chosenSpeech && <span style={{fontSize:12,color:'#64748b'}}>{chosenSpeech.notes} ({chosenSpeech.license}, {chosenSpeech.size})</span>}
      </div>

      {chosenSpeech?.hosting === 'dedicated' && (
        <div style={box}>
          <label style={label}>Your endpoint for this model <span style={{color:RED}}>*</span></label>
          <input className="senda-input" style={{height:38,fontSize:13}} value={value('asr_endpoint_url')} placeholder="https://….endpoints.huggingface.cloud"
            onChange={e => setCred('asr_endpoint_url', e.target.value)}/>
          <span style={{fontSize:12,color:'#b45309'}}>
            No hosted provider serves this model, so you create your own server for it: on huggingface.co open the model page, click Deploy → Inference Endpoints, create it,
            then copy the endpoint URL here. The token above needs permission to call your Inference Endpoints. Without an endpoint, calls will fail to transcribe.
            The recommended Whisper large-v3 needs none of this.
          </span>
        </div>
      )}

      <div style={box}>
        <label style={label}>Analysis model (writes the summary, topics and next steps)</label>
        <select className="senda-input" style={{height:38,fontSize:13}} value={disabled ? '__none__' : value('llm_model', catalog.recommended.analysis)}
          onChange={e => {
            if (e.target.value === '__none__') { setCred('llm_disabled', true); }
            else { setCred('llm_disabled', false); setCred('llm_model', e.target.value); }
          }}>
          {analysis.map(m => (
            <option key={m.id} value={m.id}>{m.label} ({m.size}){m.default ? ' — recommended' : ''}{m.gated ? ' — needs access approval' : ''}</option>
          ))}
          <option value="__none__">Transcript only (no analysis)</option>
        </select>
        {!disabled && <span style={{fontSize:12,color:'#64748b'}}>{analysis.find(m => m.id === value('llm_model', catalog.recommended.analysis))?.notes}</span>}
        <span style={{fontSize:12,color:'#64748b'}}>You can test any of these on 4 built-in calls from this tab after saving.</span>
      </div>

      <div style={box}>
        <label style={label}>Second speech model for "re-run with another model" (optional)</label>
        <select className="senda-input" style={{height:38,fontSize:13}} value={value('asr_fallback_model', '')} onChange={e => setCred('asr_fallback_model', e.target.value)}>
          <option value="">None</option>
          {speech.filter(m => m.id !== (chosenSpeech?.id || catalog.recommended.speech)).map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select>
      </div>

      <button type="button" onClick={() => setAdvanced(a => !a)} style={{alignSelf:'flex-start',background:'none',border:'none',color:BRAND,fontSize:12,fontWeight:700,cursor:'pointer',padding:0}}>
        {advanced ? '▾ Hide advanced settings' : '▸ Advanced settings (rarely needed)'}
      </button>
      {advanced && (
        <div style={{display:'flex',flexDirection:'column',gap:10,paddingLeft:10,borderLeft:'2px solid #e2e8f0'}}>
          {[
            ['llm_base_url', 'Analysis service URL (default: Hugging Face)', 'text'],
            ['asr_cost_per_audio_minute', 'Speech cost per audio minute', 'number'],
            ['llm_cost_per_1k_prompt_tokens', 'Analysis cost per 1,000 input tokens', 'number'],
            ['llm_cost_per_1k_completion_tokens', 'Analysis cost per 1,000 output tokens', 'number'],
            ['cost_currency', 'Cost currency', 'text'],
          ].map(([key, text, type]) => (
            <div key={key} style={box}>
              <label style={label}>{text}</label>
              <input className="senda-input" style={{height:36,fontSize:13}} type={type} step={type === 'number' ? 'any' : undefined} value={creds[key] ?? ''} placeholder={saved[key] || ''}
                onChange={e => setCred(key, e.target.value)}/>
            </div>
          ))}
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
            <input type="checkbox" checked={!!creds.llm_json_mode} onChange={e => setCred('llm_json_mode', e.target.checked)}/>
            The analysis model supports JSON mode
          </label>
        </div>
      )}
    </>
  );
}

function AIProviderEditDrawer({ row, onClose, onSaved }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const isNew = !row;
  const [name, setName]                 = useState(row?.name || 'Hugging Face');
  // The name follows the provider type until the admin types their own.
  const [providerType, setProviderType] = useState(row?.provider_type || 'huggingface');
  const [isActive, setIsActive]         = useState(row ? row.is_active : true);
  const [isDefault, setIsDefault]       = useState(row?.is_default || false);
  const [creds, setCreds]               = useState({});
  const [saving, setSaving]             = useState(false);
  const [error, setError]               = useState(null);

  const fields = AI_CREDENTIAL_FIELDS[providerType] || [];
  const setCred = (key, value) => setCreds(prev => ({ ...prev, [key]: value }));
  const canSubmit = name.trim() && !saving;
  // Scope: null = global (every organization). An id = this key is used only for that organization's analysis.
  const [tenantId, setTenantId]         = useState(row?.tenant || null);
  const [tenantName, setTenantName]     = useState(row?.tenant_name || '');
  const [orgQuery, setOrgQuery]         = useState('');
  const [orgResults, setOrgResults]     = useState([]);
  const [orgSearching, setOrgSearching] = useState(false);
  useEffect(() => {
    const q = orgQuery.trim();
    if (q.length < 2) { setOrgResults([]); return; }
    let alive = true; setOrgSearching(true);
    const timer = setTimeout(() => {
      voiceAdminFetch(`/voice/admin/tenants/?q=${encodeURIComponent(q)}`, {}, onLogout).then(res => {
        if (!alive) return;
        setOrgResults(res.success ? (res.data || []) : []);
        setOrgSearching(false);
      });
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [orgQuery, onLogout]);
  // The recommended models, listed for picking. A new credential starts with the best of each already chosen.
  const [catalog, setCatalog] = useState(null);
  useEffect(() => {
    voiceAdminFetch('/audio/models/', {}, onLogout).then(res => {
      if (!res.success) return;
      setCatalog(res.data);
      if (isNew) setCreds(prev => ({ asr_model: res.data.recommended.speech, llm_model: res.data.recommended.analysis, ...prev }));
    });
  }, [onLogout, isNew]);

  const save = async () => {
    setSaving(true); setError(null);

    const credentials = Object.fromEntries(Object.entries(creds).filter(([, v]) => v !== '' && v !== undefined));
    for (const f of fields) {
      if (f.type === 'number' && credentials[f.key] !== undefined) credentials[f.key] = Number(credentials[f.key]);
    }
    if (providerType === 'huggingface') {
      for (const key of ['asr_cost_per_audio_minute', 'llm_cost_per_1k_prompt_tokens', 'llm_cost_per_1k_completion_tokens']) {
        if (credentials[key] !== undefined) credentials[key] = Number(credentials[key]);
      }
    }
    const payload = { name: name.trim(), provider_type: providerType, is_active: isActive,
      is_default: providerType === 'anthropic' ? false : isDefault, tenant: tenantId };
    // Editing: only send credentials the admin actually typed (the backend
    // merges rather than replaces on update, so a blank field keeps its saved value).
    if (isNew || Object.keys(credentials).length > 0) payload.credentials = credentials;

    const res = isNew
      ? await voiceAdminFetch('/audio/provider-credentials/', { method: 'POST', body: JSON.stringify(payload) }, onLogout)
      : await voiceAdminFetch(`/audio/provider-credentials/${row.id}/`, { method: 'PATCH', body: JSON.stringify(payload) }, onLogout);

    setSaving(false);
    if (res.success) { showToast?.('AI provider saved.', 'success'); onSaved(); }
    else setError(errorText(res.error) || 'Failed to save.');
  };

  return createPortal(
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
      <div onClick={e=>e.stopPropagation()} style={{width:'min(480px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>{isNew ? 'Add AI provider' : `Edit ${row.name}`}</h3>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
        </div>
        <div style={{flex:1,overflowY:'auto',padding:'18px 20px',display:'flex',flexDirection:'column',gap:14}}>
          {error && <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>{error}</div>}

          <div style={{display:'flex',flexDirection:'column',gap:4}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Name</label>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. OpenAI — Production"
              className="senda-input" style={{height:38,fontSize:13}}/>
          </div>

          <div style={{display:'flex',flexDirection:'column',gap:4}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Provider type</label>
            <select value={providerType} disabled={!isNew}
              onChange={e=>{
                const next = e.target.value;
                if (isNew && name === defaultNameFor(providerType)) setName(defaultNameFor(next));
                setProviderType(next);
                setCreds({});
                setIsDefault(false);
              }}
              className="senda-input" style={{height:38,fontSize:13,cursor:isNew?'pointer':'not-allowed'}}>
              {AI_PROVIDER_TYPES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
            </select>
          </div>

          {!isNew && (row.configured_fields||[]).length > 0 && (
            <div style={{fontSize:12,color:'#64748b'}}>
              Currently configured: {row.configured_fields.map(f=>`${f.key} (${f.preview})`).join(', ')}.
              Leave a field below blank to keep its current value.
            </div>
          )}

          {providerType === 'huggingface' && (
            <div style={{display:'flex',flexDirection:'column',gap:4}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Hugging Face token{isNew ? <span style={{color:RED}}> *</span> : ''}</label>
              <input type="password" className="senda-input" style={{height:38,fontSize:13}} value={creds.api_key ?? ''} placeholder={isNew ? 'hf_…' : '••••••••'}
                onChange={e => setCred('api_key', e.target.value)}/>
              <span style={{fontSize:12,color:'#64748b'}}>Needs permission to call Inference Providers. Kept on the server, never shown again.</span>
            </div>
          )}
          {providerType === 'anthropic' && (
            <div style={{fontSize:12,color:'#1e40af',background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8,padding:'8px 10px'}}>
              Select this Claude credential in AI Assistant → AI & voice to power assistant answers. The same model is used for question generation; it is not the platform default.
            </div>
          )}
          {providerType === 'huggingface' && <HfModelFields creds={creds} setCred={setCred} isNew={isNew} row={row} catalog={catalog}/>}
          {providerType !== 'huggingface' && fields.map(f => f.type === 'checkbox' ? (
            <label key={f.key} style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
              <input type="checkbox" checked={!!creds[f.key]} onChange={e=>setCred(f.key, e.target.checked)}/>
              {f.label}
            </label>
          ) : (
            <div key={f.key} style={{display:'flex',flexDirection:'column',gap:4}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>
                {f.label}{f.required && isNew ? <span style={{color:RED}}> *</span> : ''}
              </label>
              <input type={f.secret ? 'password' : f.type === 'number' ? 'number' : 'text'} step={f.type === 'number' ? 'any' : undefined}
                value={creds[f.key] ?? ''} onChange={e=>setCred(f.key, e.target.value)}
                placeholder={isNew || !f.secret ? (f.placeholder || '') : '••••••••'} className="senda-input" style={{height:38,fontSize:13}}/>
            </div>
          ))}

          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
            <input type="checkbox" checked={isActive} onChange={e=>setIsActive(e.target.checked)}/>
            Active
          </label>
          {providerType !== 'anthropic' && (
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#475569',cursor:'pointer'}}>
              <input type="checkbox" checked={isDefault} onChange={e=>setIsDefault(e.target.checked)}/>
              Default provider for its type
            </label>
          )}

          <div style={{display:'flex',flexDirection:'column',gap:6,borderTop:'1px solid #f1f5f9',paddingTop:14}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>Used by</label>
            {tenantId ? (
              <div style={{display:'flex',alignItems:'center',gap:8,justifyContent:'space-between',background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8,padding:'8px 12px'}}>
                <span style={{fontSize:12.5,color:'#1e40af',fontWeight:600}}>Only this organization: {tenantName || tenantId}</span>
                <button type="button" onClick={()=>{ setTenantId(null); setTenantName(''); setOrgQuery(''); }}
                  style={{fontSize:12,fontWeight:700,color:BRAND,background:'none',border:'none',cursor:'pointer',whiteSpace:'nowrap'}}>Make global</button>
              </div>
            ) : (
              <>
                <div style={{fontSize:12,color:'#64748b'}}>Global — every organization. To use this key for only one organization's analysis, search and pick it below.</div>
                <input value={orgQuery} onChange={e=>setOrgQuery(e.target.value)} placeholder="Search an organization by name…"
                  className="senda-input" style={{height:38,fontSize:13}}/>
                {orgQuery.trim().length >= 2 && (
                  <div style={{border:'1px solid #e2e8f0',borderRadius:8,maxHeight:170,overflowY:'auto'}}>
                    {orgSearching ? <div style={{padding:'8px 12px',fontSize:12,color:'#64748b'}}>Searching…</div>
                      : orgResults.length === 0 ? <div style={{padding:'8px 12px',fontSize:12,color:'#64748b'}}>No organizations found.</div>
                      : orgResults.map(o => (
                        <button type="button" key={o.id} onClick={()=>{ setTenantId(o.id); setTenantName(o.name); setOrgResults([]); setOrgQuery(''); }}
                          style={{display:'block',width:'100%',textAlign:'left',padding:'8px 12px',border:'none',borderTop:'1px solid #f1f5f9',background:'#fff',fontSize:12.5,color:'#334155',cursor:'pointer'}}>
                          {o.name}{o.subdomain ? <span style={{color:'#64748b'}}> · {o.subdomain}</span> : null}
                        </button>
                      ))}
                  </div>
                )}
              </>
            )}
          </div>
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

export function AIProvidersTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [editing, setEditing] = useState(null); // null = closed, {} = new, row = edit

  const fetchAll = useCallback(() => {
    setLoading(true); setError(null);
    voiceAdminFetch('/audio/provider-credentials/', {}, onLogout)
      .then(res => {
        if (res.success) setRows(res.data?.results || res.data || []);
        else setError(errorText(res.error) || 'Failed to load AI providers.');
      })
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const th = {padding:'9px 14px',fontSize:12,fontWeight:600,color:'#64748b',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'10px 14px',verticalAlign:'middle',fontSize:12.5,color:'#334155'};

  const makeDefault = async (row) => {
    const res = await voiceAdminFetch(`/audio/provider-credentials/${row.id}/`, { method: 'PATCH', body: JSON.stringify({ is_default: true }) }, onLogout);
    if (res.success) { showToast?.(`${row.name} is now the default provider.`, 'success'); fetchAll(); }
    else showToast?.(res.error || 'Could not change the default.', 'error');
  };

  // Live test: one tiny real request per model, so a wrong key or model name shows up here and not on a customer's call.
  const [tests, setTests] = useState({});   // id -> { running } | result
  const runTest = async (row) => {
    setTests(t => ({ ...t, [row.id]: { running: true } }));
    const res = await voiceAdminFetch(`/audio/provider-credentials/${row.id}/test/`, { method: 'POST' }, onLogout);
    setTests(t => ({ ...t, [row.id]: res.success ? res.data : { ok: false, checks: [{ name: 'Test', ok: false, detail: res.error || 'The test could not run.' }] } }));
  };

  const remove = async (row) => {
    if (!window.confirm(`Delete AI provider "${row.name}"? Any tenant relying on it for analysis will fall back to another active credential, or stop analyzing calls if none remain.`)) return;
    const res = await voiceAdminFetch(`/audio/provider-credentials/${row.id}/`, { method: 'DELETE' }, onLogout);
    if (res.success) { showToast?.('AI provider deleted.', 'success'); fetchAll(); }
    else showToast?.(res.error || 'Failed to delete.', 'error');
  };

  return (
    <div style={{padding:'22px 24px',maxWidth:1400,margin:'0 auto'}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:16,flexWrap:'wrap',gap:10}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>AI Provider</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0',maxWidth:640,lineHeight:1.45}}>
            AI credentials for post-call analysis and AI-assisted flow steps. Anthropic Claude can be selected as an assistant reasoning model or used for question generation, but is not the platform default. Credentials are global (every organization) by default; you can also assign one to an organization using the “Used by” field. Organizations never see these keys.
          </p>
        </div>
        <button onClick={()=>setEditing({})}
          style={{height:36,padding:'0 16px',borderRadius:9,border:'none',background:BRAND,color:'#fff',fontWeight:700,fontSize:13,cursor:'pointer'}}>
          + Add provider
        </button>
      </div>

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
              <th style={th}>Used by</th>
              <th style={th}>Configured fields</th>
              <th style={th}>Active</th>
              <th style={th}>Default</th>
              <th style={th}></th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={7} style={{padding:24,textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} style={{padding:24,textAlign:'center',color:'#64748b'}}>
                No AI provider configured yet — post-call analysis will do nothing until one is added.
              </td></tr>
            ) : rows.map(row => (
              <React.Fragment key={row.id}>
              <tr style={{borderTop:'1px solid #f1f5f9'}}>
                <td style={{...td,fontWeight:600,color:'#0f172a'}}>{row.name}</td>
                <td style={td}>{AI_PROVIDER_TYPES.find(p=>p.value===row.provider_type)?.label || row.provider_type}</td>
                <td style={td}>
                  {row.tenant_name
                    ? <span style={{fontSize:12,fontWeight:700,color:'#1e40af',background:'#dbeafe',borderRadius:999,padding:'3px 9px'}}>{row.tenant_name}</span>
                    : <span style={{color:'#64748b'}}>Global</span>}
                </td>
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
                <td style={td}>
                  {row.provider_type === 'anthropic'
                    ? <span style={{fontSize:12,fontWeight:700,color:'#1e40af',background:'#dbeafe',borderRadius:999,padding:'3px 10px'}}>Not default</span>
                    : row.is_default
                    ? <span style={{fontSize:12,fontWeight:700,color:'#047857',background:'#d1fae5',borderRadius:999,padding:'3px 10px'}}>Default</span>
                    : <button onClick={()=>makeDefault(row)} disabled={!row.is_active}
                        style={{height:28,padding:'0 10px',borderRadius:7,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,cursor:row.is_active?'pointer':'default',opacity:row.is_active?1:.5}}>
                        Make default
                      </button>}
                </td>
                <td style={td}>
                  <div style={{display:'flex',gap:6}}>
                    <button onClick={()=>runTest(row)} disabled={tests[row.id]?.running}
                      style={{height:30,padding:'0 12px',borderRadius:7,border:'1.5px solid #bfdbfe',background:'#eff6ff',color:BRAND,fontSize:12,fontWeight:700,cursor:'pointer'}}>
                      {tests[row.id]?.running ? 'Testing…' : 'Test'}
                    </button>
                    <button onClick={()=>setEditing(row)}
                      style={{height:30,padding:'0 12px',borderRadius:7,border:'1.5px solid #e2e8f0',background:'#fff',fontSize:12,fontWeight:600,cursor:'pointer'}}>
                      Edit
                    </button>
                    <button onClick={()=>remove(row)}
                      style={{height:30,padding:'0 12px',borderRadius:7,border:'1.5px solid #fecaca',background:'#fff',color:RED,fontSize:12,fontWeight:600,cursor:'pointer'}}>
                      Delete
                    </button>
                  </div>
                </td>
              </tr>
              {tests[row.id] && !tests[row.id].running && (
                <tr>
                  <td colSpan={7} style={{padding:'0 16px 12px'}}>
                    <div style={{border:'1px solid ' + (tests[row.id].ok ? '#a7f3d0' : '#fecaca'), background: tests[row.id].ok ? '#ecfdf5' : '#fef2f2', borderRadius:10, padding:'10px 14px', fontSize:12.5}}>
                      <b style={{color: tests[row.id].ok ? '#047857' : '#b91c1c'}}>{tests[row.id].ok ? 'Working' : 'Not working'}</b>
                      {(tests[row.id].checks || []).map((c, i) => (
                        <div key={i} style={{marginTop:4,color:'#334155'}}>
                          {c.ok ? '✓' : '✗'} <b>{c.name}</b>: {c.detail}{c.ms ? <span style={{color:'#64748b'}}> · {c.ms} ms</span> : null}
                        </div>
                      ))}
                      <div style={{marginTop:6,fontSize:12,color:'#64748b'}}>This sends a second of silence and a one-word question. It proves the key and model respond; it does not measure accuracy on real calls.</div>
                    </div>
                  </td>
                </tr>
              )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
      </div>

      {editing && (
        <AIProviderEditDrawer
          row={editing.id ? editing : null}
          onClose={()=>setEditing(null)}
          onSaved={()=>{ setEditing(null); fetchAll(); }}
        />
      )}
    </div>
  );
}

export default AIProvidersTab;
