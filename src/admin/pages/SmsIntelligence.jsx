import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle, CheckCircle2, Clock, GitMerge, Layers, MessageSquare, PlusCircle, RefreshCw, Settings, Sparkles, Target, Users, X,
} from 'lucide-react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { StatCard } from '../charts';
import {
  AMBER, AppContext, BRAND, BRAND2, CYAN, ChartTooltip, ErrorState, GREEN, LoadingState, ORANGE, PINK, RED, SectionHeader, Spinner,
  VIOLET, adminFetch,
  compactNumber,
} from '../core';

// ─── SMS Intelligence ───────────────────────────────────────────────────────
// "Hivi ndivyo wateja wako wanavyotumia SENDA." — one admin page answering:
// what they send, why, who sends most, what repeats, what segments exist, and
// what SENDA could build next. All AI/embedding machinery stays server-side;
// this tab only ever reads the cached SmsIntel* tables.

const SMS_INTEL_RANGE_OPTIONS = [
  { value: '7d',    label: 'Last 7 days' },
  { value: '30d',   label: 'Last 30 days' },
  { value: '90d',   label: 'Last 90 days' },
  { value: '6m',    label: 'Last 6 months' },
  { value: 'custom', label: 'Custom range' },
  { value: 'all',   label: 'All time' },
];

const CONFIDENCE_COLORS = { high: GREEN, medium: AMBER, low: RED };

const CATEGORY_PALETTE = [BRAND, VIOLET, GREEN, AMBER, CYAN, PINK, ORANGE, RED, BRAND2, '#64748b'];

function ConfidenceBadge({ level }) {
  const color = CONFIDENCE_COLORS[level] || '#94a3b8';
  const label = level === 'high' ? 'High' : level === 'medium' ? 'Medium' : 'Low';
  return (
    <span style={{ fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:999, background:`${color}18`, color, whiteSpace:'nowrap' }}>
      {label}
    </span>
  );
}

function SmsIntelSectionLabel({ children }) {
  return <div style={{ fontSize:12, fontWeight:700, color:'#64748b', marginBottom:8 }}>{children}</div>;
}

function SmsIntelMiniStat({ label, value }) {
  return (
    <div style={{ background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:10, padding:'10px 12px' }}>
      <div style={{ fontSize:12, fontWeight:700, color:'#64748b'}}>{label}</div>
      <div style={{ fontSize:18, fontWeight:700, color:'#0f172a', marginTop:2 }}>{value}</div>
    </div>
  );
}

// ─── Group detail drawer ────────────────────────────────────────────────────
function SmsIntelGroupDrawer({ groupId, onClose }) {
  const { onLogout } = React.useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [data, setData]       = useState(null);

  useEffect(() => {
    if (!groupId) return;
    let alive = true;
    setLoading(true); setError(null); setData(null);
    adminFetch(`/api/admin/v1/sms-intelligence/groups/${groupId}`, {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (res.success) setData(res.data);
        else setError(res.error?.message || 'Failed to load group.');
      })
      .catch(e => alive && setError(e.message))
      .finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [groupId, onLogout]);

  if (!groupId) return null;

  return createPortal(
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', justifyContent:'flex-end', zIndex:1000 }}>
      <div onClick={e=>e.stopPropagation()} style={{ width:'min(640px,100%)', height:'100%', background:'#fff', display:'flex', flexDirection:'column' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
          <div>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a', margin:0 }}>{data?.name || 'Group'}</h3>
            {data?.category_name && <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>{data.category_name}</div>}
          </div>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff' }}><X size={16}/></button>
        </div>
        <div style={{ flex:1, overflowY:'auto', padding:'18px 20px' }}>
          {loading ? <LoadingState/> : error ? <ErrorState message={error}/> : data && (
            <>
              <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:10, marginBottom:20 }}>
                <SmsIntelMiniStat label="SMS" value={compactNumber(data.sms_count)} />
                <SmsIntelMiniStat label="Clients" value={compactNumber(data.client_count)} />
                <SmsIntelMiniStat label="Credits used" value={compactNumber(data.credits_used)} />
                <SmsIntelMiniStat label="Share of usage" value={`${Number(data.usage_pct || 0).toFixed(1)}%`} />
              </div>

              {Array.isArray(data.growth_over_time) && data.growth_over_time.length > 1 && (
                <>
                  <SmsIntelSectionLabel>Usage growth</SmsIntelSectionLabel>
                  <div style={{ height:120, marginBottom:20 }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={data.growth_over_time}>
                        <defs>
                          <linearGradient id="smsIntelGrowthFill" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor={BRAND} stopOpacity={0.35}/>
                            <stop offset="100%" stopColor={BRAND} stopOpacity={0.02}/>
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="month" tick={{ fontSize:12, fill:'#94a3b8' }} axisLine={false} tickLine={false}/>
                        <YAxis hide/>
                        <Tooltip content={<ChartTooltip/>}/>
                        <Area type="monotone" dataKey="sms_count" name="SMS" stroke={BRAND} fill="url(#smsIntelGrowthFill)" strokeWidth={2} isAnimationActive={false}/>
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </>
              )}

              <SmsIntelSectionLabel>Common intent</SmsIntelSectionLabel>
              <p style={{ fontSize:13, color:'#334155', marginBottom:16, marginTop:0 }}>{data.common_intent || '—'}</p>

              <SmsIntelSectionLabel>Common variables</SmsIntelSectionLabel>
              <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:16 }}>
                {(data.common_variables || []).length === 0
                  ? <span style={{ fontSize:12, color:'#64748b' }}>—</span>
                  : data.common_variables.map(v => (
                    <span key={v} style={{ fontSize:12, fontFamily:'monospace', background:'#f1f5f9', color:'#475569', padding:'3px 8px', borderRadius:6 }}>{v}</span>
                  ))}
              </div>

              <SmsIntelSectionLabel>Example messages</SmsIntelSectionLabel>
              <div style={{ display:'flex', flexDirection:'column', gap:8, marginBottom:20 }}>
                {(data.example_messages || []).length === 0
                  ? <span style={{ fontSize:12, color:'#64748b' }}>No examples yet.</span>
                  : data.example_messages.map((m, i) => (
                    <div key={i} style={{ fontSize:12.5, color:'#334155', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:8, padding:'10px 12px' }}>{m}</div>
                  ))}
              </div>

              <SmsIntelSectionLabel>{`Businesses using this group (${data.businesses?.length || 0})`}</SmsIntelSectionLabel>
              <div style={{ display:'flex', flexDirection:'column', gap:2 }}>
                {(data.businesses || []).length === 0
                  ? <span style={{ fontSize:12, color:'#64748b' }}>—</span>
                  : data.businesses.map(b => (
                    <div key={b.tenant_id} style={{ display:'flex', justifyContent:'space-between', fontSize:12.5, padding:'6px 0', borderBottom:'1px solid #f8fafc' }}>
                      <span style={{ color:'#0f172a' }}>{b.name || b.tenant_id}</span>
                      <span style={{ color:'#64748b' }}>{compactNumber(b.sms_count)} SMS</span>
                    </div>
                  ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>, document.body
  );
}

// ─── Small "list clients" / "list messages" modal (segments + opportunities) ──
function SmsIntelListModal({ title, items, renderItem, onClose, empty }) {
  if (!items) return null;
  return createPortal(
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:20 }}>
      <div onClick={e=>e.stopPropagation()} style={{ width:'min(480px,100%)', maxHeight:'80vh', background:'#fff', borderRadius:12, display:'flex', flexDirection:'column', overflow:'hidden' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'14px 18px', borderBottom:'1px solid #e2e8f0' }}>
          <h3 style={{ fontSize:14, fontWeight:700, color:'#0f172a', margin:0 }}>{title}</h3>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{ height:30, border:'1.5px solid #e2e8f0', background:'#fff' }}><X size={15}/></button>
        </div>
        <div style={{ flex:1, overflowY:'auto', padding:'12px 18px' }}>
          {items.length === 0
            ? <div style={{ fontSize:13, color:'#64748b', textAlign:'center', padding:'24px 0' }}>{empty || 'Nothing here yet.'}</div>
            : items.map(renderItem)}
        </div>
      </div>
    </div>, document.body
  );
}

// ─── SMS Intelligence: Provider Settings drawer ────────────────────────────
// Lets an admin pick/edit the LLM + embedding provider from the dashboard
// instead of editing .env — mirrors the existing AI Provider credentials
// screen's masked-field / "leave blank to keep" UX (see AIProviderEditDrawer).
function SmsIntelProviderSettingsDrawer({ onClose, onSaved }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const toast = (msg, type) => { try { showToast?.(msg, type); } catch {} };

  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState(null);
  const [settings, setSettings] = useState(null); // full GET payload
  const [llmProvider, setLlmProvider] = useState('mock');
  const [embeddingProvider, setEmbeddingProvider] = useState('local');
  const [fieldValues, setFieldValues] = useState({}); // key -> typed value (only changed fields)

  const load = useCallback(() => {
    setLoading(true); setError(null);
    adminFetch('/api/admin/v1/sms-intelligence/settings', {}, onLogout)
      .then(res => {
        if (res.success) {
          setSettings(res.data);
          setLlmProvider(res.data.llm_provider);
          setEmbeddingProvider(res.data.embedding_provider);
          // Non-secret fields (model pickers) always have a real value — pre-fill
          // from whatever's already configured, else the recommended default —
          // so a dropdown never shows blank. Secret fields (API keys) stay blank;
          // the masked preview is shown as a placeholder instead (see renderFields).
          const previewMap = {};
          (res.data.configured_fields || []).forEach(f => { previewMap[f.key] = f.preview; });
          const initial = {};
          Object.values(res.data.credential_fields || {}).forEach(fields => {
            fields.forEach(f => {
              if (!f.secret) initial[f.key] = previewMap[f.key] ?? f.default ?? '';
            });
          });
          setFieldValues(initial);
        } else setError(res.error?.message || 'Failed to load provider settings.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { load(); }, [load]);

  if (!settings && loading) {
    return createPortal(
      <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', justifyContent:'flex-end', zIndex:1000 }}>
        <div onClick={e=>e.stopPropagation()} style={{ width:'min(520px,100%)', height:'100%', background:'#fff', display:'flex', alignItems:'center', justifyContent:'center' }}>
          <LoadingState label="Loading provider settings…"/>
        </div>
      </div>, document.body
    );
  }

  const previewByKey = {};
  (settings?.configured_fields || []).forEach(f => { previewByKey[f.key] = f.preview; });
  const credentialFieldsByProvider = settings?.credential_fields || {};

  const CUSTOM_OPTION = '__custom__';

  const renderFields = (fields, seenKeys) => fields.filter(f => !seenKeys.has(f.key)).map(f => {
    seenKeys.add(f.key);
    const current = fieldValues[f.key] ?? '';
    const preview = previewByKey[f.key];

    // Model pickers: a plain dropdown of known-good choices, so the admin never
    // has to know/guess an exact model id string. Defaults to the recommended one.
    if (f.type === 'select') {
      return (
        <div key={f.key} style={{ marginBottom:10 }}>
          <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>{f.label}</label>
          <select
            className="senda-input"
            value={current || f.default || ''}
            onChange={e=>setFieldValues(prev => ({ ...prev, [f.key]: e.target.value }))}
            style={{ height:36, fontSize:13, width:'100%' }}
          >
            {(f.options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      );
    }

    // Model pickers with an escape hatch (e.g. Hugging Face repo ids) — curated
    // choices plus "Custom…" for anything not in the list.
    if (f.type === 'select_custom') {
      const isKnown = (f.options || []).some(o => o.value === current);
      const selectValue = current && !isKnown ? CUSTOM_OPTION : (current || f.default || '');
      return (
        <div key={f.key} style={{ marginBottom:10 }}>
          <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>{f.label}</label>
          <select
            className="senda-input"
            value={selectValue}
            onChange={e=>{
              const v = e.target.value;
              setFieldValues(prev => ({ ...prev, [f.key]: v === CUSTOM_OPTION ? '' : v }));
            }}
            style={{ height:36, fontSize:13, width:'100%', marginBottom: selectValue === CUSTOM_OPTION ? 6 : 0 }}
          >
            {(f.options || []).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            <option value={CUSTOM_OPTION}>Custom model ID…</option>
          </select>
          {selectValue === CUSTOM_OPTION && (
            <input
              className="senda-input"
              type="text"
              value={current}
              onChange={e=>setFieldValues(prev => ({ ...prev, [f.key]: e.target.value }))}
              placeholder="e.g. org-name/model-name"
              style={{ height:36, fontSize:13, width:'100%' }}
            />
          )}
        </div>
      );
    }

    // API keys and anything else: plain text/password input. Secrets never
    // prefill the real value — leaving it blank keeps whatever's already stored.
    return (
      <div key={f.key} style={{ marginBottom:10 }}>
        <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>{f.label}</label>
        <input
          className="senda-input"
          type={f.secret ? 'password' : 'text'}
          value={current}
          onChange={e=>setFieldValues(prev => ({ ...prev, [f.key]: e.target.value }))}
          placeholder={preview ? (f.secret ? `Configured: ${preview} — leave blank to keep` : preview) : (f.placeholder || '')}
          style={{ height:36, fontSize:13, width:'100%' }}
        />
      </div>
    );
  });

  const seenKeys = new Set();
  const llmFields = renderFields(credentialFieldsByProvider[llmProvider] || [], seenKeys);
  const embeddingFields = renderFields(credentialFieldsByProvider[embeddingProvider] || [], seenKeys);

  const handleSave = () => {
    setSaving(true);
    const credentials = {};
    Object.entries(fieldValues).forEach(([k, v]) => { if (String(v || '').trim()) credentials[k] = v; });
    adminFetch('/api/admin/v1/sms-intelligence/settings/update', {
      method: 'PUT',
      body: JSON.stringify({ llm_provider: llmProvider, embedding_provider: embeddingProvider, credentials }),
    }, onLogout).then(res => {
      if (res.success) {
        toast('AI provider settings saved.', 'success');
        onSaved?.();
        load();
      } else {
        toast(res.error?.message || 'Failed to save settings.', 'error');
      }
    }).catch(e => toast(e.message, 'error')).finally(() => setSaving(false));
  };

  return createPortal(
    <div onClick={onClose} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', justifyContent:'flex-end', zIndex:1000 }}>
      <div onClick={e=>e.stopPropagation()} style={{ width:'min(520px,100%)', height:'100%', background:'#fff', display:'flex', flexDirection:'column' }}>
        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
          <div>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a', margin:0 }}>Provider Settings</h3>
            <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>Powers SMS classification + similarity grouping — stored encrypted, editable here instead of .env.</div>
          </div>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff' }}><X size={16}/></button>
        </div>

        <div style={{ flex:1, overflowY:'auto', padding:'18px 20px' }}>
          {error ? <ErrorState message={error} onRetry={load}/> : (
            <>
              <SmsIntelSectionLabel>LLM Provider (classification)</SmsIntelSectionLabel>
              <select className="senda-input" value={llmProvider} onChange={e=>setLlmProvider(e.target.value)}
                style={{ height:38, fontSize:13, width:'100%', marginBottom:12 }}>
                {(settings?.llm_provider_choices || []).map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              {llmFields.length > 0 && (
                <div style={{ background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:10, padding:'12px 14px', marginBottom:20 }}>
                  {llmFields}
                </div>
              )}
              {llmProvider === 'mock' && (
                <div style={{ fontSize:12, color:'#64748b', marginBottom:20 }}>No key needed — classifications will be low-confidence stubs, landing in Needs Review.</div>
              )}

              <SmsIntelSectionLabel>Embedding Provider (semantic similarity)</SmsIntelSectionLabel>
              <select className="senda-input" value={embeddingProvider} onChange={e=>setEmbeddingProvider(e.target.value)}
                style={{ height:38, fontSize:13, width:'100%', marginBottom:12 }}>
                {(settings?.embedding_provider_choices || []).map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
              </select>
              {embeddingFields.length > 0 && (
                <div style={{ background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:10, padding:'12px 14px', marginBottom:20 }}>
                  {embeddingFields}
                </div>
              )}
              {embeddingProvider === 'local' && (
                <div style={{ fontSize:12, color:'#64748b', marginBottom:20 }}>No key needed — dependency-free vectorizer, good for near-duplicate grouping.</div>
              )}

              {settings?.updated_at && (
                <div style={{ fontSize:12, color:'#64748b', marginBottom:8 }}>Last updated {new Date(settings.updated_at).toLocaleString()}</div>
              )}
            </>
          )}
        </div>

        <div style={{ display:'flex', gap:8, padding:'14px 20px', borderTop:'1px solid #e2e8f0' }}>
          <button className="senda-btn senda-btn-sm" onClick={handleSave} disabled={saving || !!error}
            style={{ height:36, flex:1, background:BRAND, color:'#fff', border:'none', display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6 }}>
            {saving ? <Spinner size={14}/> : null} Save
          </button>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={onClose} style={{ height:36 }}>Cancel</button>
        </div>
      </div>
    </div>, document.body
  );
}

export function SmsIntelligenceTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const toast = (msg, type) => { try { showToast?.(msg, type); } catch {} };
  const [providerSettingsOpen, setProviderSettingsOpen] = useState(false);

  // ── Filters ────────────────────────────────────────────────────────────
  // Defaults to "All time" rather than "Last 30 days": on a fresh or
  // historically-backlogged account the pipeline ingests oldest-first, so a
  // 30-day window can show all-zero stats for weeks while a large backlog is
  // still being classified — "All time" always reflects real progress instead
  // of looking broken.
  const [range, setRange]         = useState('all');
  const [dateFrom, setDateFrom]   = useState('');
  const [dateTo, setDateTo]       = useState('');
  const [clientF, setClientF]     = useState('');
  const [senderF, setSenderF]     = useState('');
  const [debFilters, setDebFilters] = useState({ client:'', sender:'' });

  useEffect(() => {
    const t = setTimeout(() => setDebFilters({ client: clientF, sender: senderF }), 400);
    return () => clearTimeout(t);
  }, [clientF, senderF]);

  const baseQuery = useCallback(() => {
    const qs = new URLSearchParams({ range });
    if (range === 'custom') {
      if (dateFrom) qs.set('date_from', dateFrom);
      if (dateTo)   qs.set('date_to', dateTo);
    }
    if (debFilters.client.trim()) qs.set('client', debFilters.client.trim());
    if (debFilters.sender.trim()) qs.set('sender_id', debFilters.sender.trim());
    return qs;
  }, [range, dateFrom, dateTo, debFilters]);

  const resetFilters = () => { setRange('all'); setDateFrom(''); setDateTo(''); setClientF(''); setSenderF(''); };

  // ── Overview: summary + by-purpose ────────────────────────────────────
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [summary, setSummary] = useState(null);
  const [byPurpose, setByPurpose] = useState(null);

  const fetchOverview = useCallback(() => {
    setLoading(true); setError(null);
    const qs = baseQuery();
    Promise.all([
      adminFetch(`/api/admin/v1/sms-intelligence/summary?${qs.toString()}`, {}, onLogout),
      adminFetch(`/api/admin/v1/sms-intelligence/by-purpose?${qs.toString()}`, {}, onLogout),
    ]).then(([s, p]) => {
      if (s.success) setSummary(s.data); else setError(s.error?.message || 'Failed to load SMS Intelligence summary.');
      if (p.success) setByPurpose(p.data);
    }).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [baseQuery, onLogout]);

  useEffect(() => { fetchOverview(); }, [fetchOverview]);

  // ── Categories (for the Needs Review correction dropdown) ────────────
  const [categories, setCategories] = useState([]);
  useEffect(() => {
    adminFetch('/api/admin/v1/sms-intelligence/categories', {}, onLogout)
      .then(res => { if (res.success) setCategories(res.data || []); }).catch(() => {});
  }, [onLogout]);

  // ── Message Groups ─────────────────────────────────────────────────────
  const [groups, setGroups]         = useState([]);
  const [groupsMeta, setGroupsMeta] = useState({});
  const [groupsPage, setGroupsPage] = useState(1);
  const [openGroupId, setOpenGroupId] = useState(null);
  const [allGroups, setAllGroups]   = useState([]); // flat list, used by the merge dropdown

  const fetchGroups = useCallback(() => {
    const qs = new URLSearchParams({ page:String(groupsPage), limit:'10' });
    adminFetch(`/api/admin/v1/sms-intelligence/groups?${qs.toString()}`, {}, onLogout)
      .then(res => { if (res.success) { setGroups(res.data || []); setGroupsMeta(res.meta || {}); } })
      .catch(() => {});
  }, [groupsPage, onLogout]);
  useEffect(() => { fetchGroups(); }, [fetchGroups]);

  useEffect(() => {
    adminFetch('/api/admin/v1/sms-intelligence/groups?limit=100', {}, onLogout)
      .then(res => { if (res.success) setAllGroups(res.data || []); }).catch(() => {});
  }, [onLogout, groups.length]);

  // ── Client Segmentation ────────────────────────────────────────────────
  const [segments, setSegments]           = useState([]);
  const [segmentModal, setSegmentModal]   = useState(null); // { title, clients }

  const fetchSegments = useCallback(() => {
    adminFetch('/api/admin/v1/sms-intelligence/segments', {}, onLogout)
      .then(res => { if (res.success) setSegments(res.data || []); }).catch(() => {});
  }, [onLogout]);
  useEffect(() => { fetchSegments(); }, [fetchSegments]);

  const viewSegmentClients = (segment) => {
    adminFetch(`/api/admin/v1/sms-intelligence/segments/${segment.id}/clients`, {}, onLogout)
      .then(res => setSegmentModal({ title: `Clients — ${segment.name}`, clients: res.success ? (res.data || []) : [] }))
      .catch(() => setSegmentModal({ title: `Clients — ${segment.name}`, clients: [] }));
  };

  const pinSegment = (segment) => {
    adminFetch(`/api/admin/v1/sms-intelligence/segments/${segment.id}/pin`, { method:'POST' }, onLogout)
      .then(res => {
        if (res.success) { toast('Segment pinned.', 'success'); fetchSegments(); }
        else toast(res.error?.message || 'Failed to pin segment.', 'error');
      }).catch(e => toast(e.message, 'error'));
  };

  // ── Campaign Opportunities ─────────────────────────────────────────────
  const [opportunities, setOpportunities] = useState([]);
  const [messagesModal, setMessagesModal] = useState(null); // { title, messages }

  const fetchOpportunities = useCallback(() => {
    adminFetch('/api/admin/v1/sms-intelligence/campaign-opportunities?status=pending', {}, onLogout)
      .then(res => { if (res.success) setOpportunities(res.data || []); }).catch(() => {});
  }, [onLogout]);
  useEffect(() => { fetchOpportunities(); }, [fetchOpportunities]);

  const viewOpportunityMessages = (opp) => {
    const firstGroup = (opp.related_groups || [])[0];
    if (!firstGroup) {
      setMessagesModal({ title: opp.title, messages: [] });
      return;
    }
    adminFetch(`/api/admin/v1/sms-intelligence/groups/${firstGroup.id}`, {}, onLogout)
      .then(res => setMessagesModal({ title: opp.title, messages: res.success ? (res.data?.example_messages || []) : [] }))
      .catch(() => setMessagesModal({ title: opp.title, messages: [] }));
  };

  const dismissOpportunity = (opp) => {
    adminFetch(`/api/admin/v1/sms-intelligence/campaign-opportunities/${opp.id}/dismiss`, { method:'POST' }, onLogout)
      .then(res => {
        if (res.success) { toast('Opportunity dismissed.', 'info'); setOpportunities(prev => prev.filter(o => o.id !== opp.id)); }
      }).catch(e => toast(e.message, 'error'));
  };

  const actionOpportunity = (opp) => {
    adminFetch(`/api/admin/v1/sms-intelligence/campaign-opportunities/${opp.id}/action`, { method:'POST' }, onLogout)
      .then(res => {
        if (res.success) {
          toast('Marked as actioned — use Broadcast to create the campaign.', 'success');
          setOpportunities(prev => prev.filter(o => o.id !== opp.id));
        }
      }).catch(e => toast(e.message, 'error'));
  };

  // ── New Pattern Suggestions ────────────────────────────────────────────
  const [patterns, setPatterns] = useState([]);
  const [mergingId, setMergingId] = useState(null);
  const [mergeChoice, setMergeChoice] = useState('');

  const fetchPatterns = useCallback(() => {
    adminFetch('/api/admin/v1/sms-intelligence/new-patterns', {}, onLogout)
      .then(res => { if (res.success) setPatterns(res.data || []); }).catch(() => {});
  }, [onLogout]);
  useEffect(() => { fetchPatterns(); }, [fetchPatterns]);

  const createGroupFromPattern = (pattern) => {
    adminFetch(`/api/admin/v1/sms-intelligence/new-patterns/${pattern.id}/create-group`, {
      method:'POST', body: JSON.stringify({ name: pattern.name }),
    }, onLogout).then(res => {
      if (res.success) {
        toast(`Group "${res.data.name}" created.`, 'success');
        setPatterns(prev => prev.filter(p => p.id !== pattern.id));
        fetchGroups();
      } else toast(res.error?.message || 'Failed to create group.', 'error');
    }).catch(e => toast(e.message, 'error'));
  };

  const mergePattern = (pattern) => {
    if (!mergeChoice) { toast('Choose a group to merge into first.', 'error'); return; }
    adminFetch(`/api/admin/v1/sms-intelligence/new-patterns/${pattern.id}/merge`, {
      method:'POST', body: JSON.stringify({ target_group_id: mergeChoice }),
    }, onLogout).then(res => {
      if (res.success) {
        toast(`Merged into "${res.data.name}".`, 'success');
        setPatterns(prev => prev.filter(p => p.id !== pattern.id));
        setMergingId(null); setMergeChoice('');
        fetchGroups();
      } else toast(res.error?.message || 'Failed to merge.', 'error');
    }).catch(e => toast(e.message, 'error'));
  };

  const ignorePattern = (pattern) => {
    adminFetch(`/api/admin/v1/sms-intelligence/new-patterns/${pattern.id}/ignore`, { method:'POST' }, onLogout)
      .then(res => { if (res.success) setPatterns(prev => prev.filter(p => p.id !== pattern.id)); })
      .catch(e => toast(e.message, 'error'));
  };

  // ── Needs Review ────────────────────────────────────────────────────────
  const [reviewItems, setReviewItems] = useState([]);
  const [reviewMeta, setReviewMeta]   = useState({});
  const [reviewPage, setReviewPage]   = useState(1);
  const [correctionChoice, setCorrectionChoice] = useState({});

  const fetchReview = useCallback(() => {
    const qs = new URLSearchParams({ page:String(reviewPage), limit:'10' });
    adminFetch(`/api/admin/v1/sms-intelligence/needs-review?${qs.toString()}`, {}, onLogout)
      .then(res => { if (res.success) { setReviewItems(res.data || []); setReviewMeta(res.meta || {}); } })
      .catch(() => {});
  }, [reviewPage, onLogout]);
  useEffect(() => { fetchReview(); }, [fetchReview]);

  const correctTemplate = (item) => {
    const categoryId = correctionChoice[item.id];
    if (!categoryId) { toast('Choose the correct category first.', 'error'); return; }
    adminFetch(`/api/admin/v1/sms-intelligence/needs-review/${item.id}/correct`, {
      method:'POST', body: JSON.stringify({ category_id: categoryId }),
    }, onLogout).then(res => {
      if (res.success) { toast('Corrected.', 'success'); setReviewItems(prev => prev.filter(r => r.id !== item.id)); }
      else toast(res.error?.message || 'Failed to correct.', 'error');
    }).catch(e => toast(e.message, 'error'));
  };

  // ── Run analysis now ────────────────────────────────────────────────────
  // Runs synchronously on the backend and returns real counts (see
  // run_analysis_now in sms_intelligence.py) — so this refetches every
  // section immediately instead of just showing a "queued" toast that never
  // gets followed up.
  const [running, setRunning] = useState(false);
  const [runResult, setRunResult] = useState(null); // last {scanned, classified, pending_remaining} or {error}
  const runAnalysisNow = () => {
    setRunning(true);
    setRunResult(null);
    adminFetch('/api/admin/v1/sms-intelligence/run-now', { method:'POST' }, onLogout)
      .then(res => {
        if (res.success) {
          toast(res.message || 'Analysis complete.', 'success');
          setRunResult({ ...res.data, message: res.message });
          fetchOverview(); fetchGroups(); fetchSegments(); fetchOpportunities(); fetchPatterns(); fetchReview();
        } else {
          toast(res.error?.message || 'Failed to run analysis.', 'error');
          setRunResult({ error: res.error?.message || 'Failed to run analysis.' });
        }
      }).catch(e => { toast(e.message, 'error'); setRunResult({ error: e.message }); })
      .finally(() => setRunning(false));
  };

  // ── Process entire backlog (background) ─────────────────────────────────
  // "Run Analysis Now" is capped at a couple of items per click so the
  // request can't outrun gunicorn/nginx's timeout — fine for topping up, but
  // a large never-scanned backlog would take hundreds of clicks. This instead
  // queues a Celery task (see run_full_backlog in sms_intelligence.py) that
  // keeps working through the whole backlog with no HTTP timeout involved.
  // There's no push channel for task progress, so this just polls the normal
  // summary endpoint every few seconds and stops once the backlog hits 0.
  const [queuingFull, setQueuingFull] = useState(false);
  const [fullBacklogActive, setFullBacklogActive] = useState(false);

  useEffect(() => {
    if (!fullBacklogActive) return;
    const poll = setInterval(() => {
      if (document.hidden) return;
      fetchOverview();
      fetchReview();
      // Group/segment/opportunity stats refresh server-side every few chunks
      // during the run (see FULL_BACKLOG_REFRESH_EVERY_N_CHUNKS in
      // tasks_sms_intel.py), not just once at the very end — pull them here
      // too so the Message Groups table shows live progress instead of
      // sitting at 0 for the whole run.
      fetchGroups();
      fetchSegments();
      fetchOpportunities();
      fetchPatterns();
    }, 8000);
    return () => clearInterval(poll);
  }, [fullBacklogActive, fetchOverview, fetchReview, fetchGroups, fetchSegments, fetchOpportunities, fetchPatterns]);

  useEffect(() => {
    if (fullBacklogActive && summary && (summary.pending_classification_count || 0) === 0) {
      setFullBacklogActive(false);
      toast('Backlog fully processed.', 'success');
      fetchGroups(); fetchSegments(); fetchOpportunities(); fetchPatterns();
    }
  }, [fullBacklogActive, summary, fetchGroups, fetchSegments, fetchOpportunities, fetchPatterns]);

  const runFullBacklog = () => {
    setQueuingFull(true);
    adminFetch('/api/admin/v1/sms-intelligence/run-full-backlog', { method:'POST' }, onLogout)
      .then(res => {
        if (res.success) {
          toast(res.message || 'Started.', 'success');
          if (res.data?.queued) setFullBacklogActive(true);
        } else {
          toast(res.error?.message || 'Failed to start.', 'error');
        }
      }).catch(e => toast(e.message, 'error')).finally(() => setQueuingFull(false));
  };

  if (loading && !summary) return <LoadingState label="Loading SMS Intelligence…"/>;
  if (error && !summary)   return <ErrorState message={error} onRetry={fetchOverview}/>;

  const maxCategoryPct = Math.max(1, ...(byPurpose?.categories || []).map(c => c.usage_pct));

  return (
    <div className="senda-fade-in">
      <SectionHeader
        title="SMS Intelligence"
        subtitle="SMS groups, top senders, and campaign opportunities."
        actions={
          <>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={()=>setProviderSettingsOpen(true)}
              style={{ height:34, border:'1.5px solid #e2e8f0', background:'#fff', display:'inline-flex', alignItems:'center', gap:6 }}>
              <Settings size={14} strokeWidth={2.2}/> Provider Settings
            </button>
            <button className="senda-btn senda-btn-sm" onClick={runAnalysisNow} disabled={running}
              style={{ height:34, background:BRAND, color:'#fff', border:'none', display:'inline-flex', alignItems:'center', gap:6, opacity:running?0.85:1 }}>
              {running ? <><Spinner size={14}/> Analyzing…</> : <><RefreshCw size={14} strokeWidth={2.2}/> Run Analysis Now</>}
            </button>
            {summary?.pending_classification_count > 2 && (
              <button className="senda-btn senda-btn-sm" onClick={runFullBacklog} disabled={queuingFull || fullBacklogActive}
                title="Process the entire backlog in the background instead of a couple of items at a time"
                style={{ height:34, background:'#fff', color:BRAND, border:`1.5px solid ${BRAND}`, display:'inline-flex', alignItems:'center', gap:6, opacity:(queuingFull||fullBacklogActive)?0.7:1 }}>
                {fullBacklogActive
                  ? <><Spinner size={14} color={BRAND}/> Processing in background…</>
                  : queuingFull
                    ? <><Spinner size={14} color={BRAND}/> Starting…</>
                    : <>Process Entire Backlog</>}
              </button>
            )}
          </>
        }
      />

      {fullBacklogActive && (
        <div className="senda-card" style={{
          display:'flex', alignItems:'center', gap:12, padding:'14px 18px', marginBottom:16,
          background:'#eff6ff', border:'1px solid #bfdbfe',
        }}>
          <Spinner size={20} color={BRAND}/>
          <div>
            <div style={{ fontSize:13.5, fontWeight:700, color:'#1e40af' }}>Processing the entire backlog in the background</div>
            <div style={{ fontSize:12, color:'#3b5c92' }}>
              {compactNumber(summary?.pending_classification_count)} pattern(s) left to scan. Refreshes on its own; keeps running if you leave.
            </div>
          </div>
        </div>
      )}

      {!running && summary && summary.llm_provider === 'mock' && (
        <div className="senda-card" style={{
          display:'flex', alignItems:'center', gap:12, padding:'14px 18px', marginBottom:16,
          background:'#fffbeb', border:'1px solid #fde68a',
        }}>
          <AlertTriangle size={20} color={AMBER}/>
          <div>
            <div style={{ fontSize:13.5, fontWeight:700, color:'#92400e' }}>No AI provider configured</div>
            <div style={{ fontSize:12, color:'#92400e' }}>
              Classification is running in Mock mode — every message lands in Needs Review with 0% confidence, so "SMS Analyzed" and "Message Groups" will stay empty until a real provider is set.{' '}
              <button onClick={()=>setProviderSettingsOpen(true)} style={{ background:'none', border:'none', padding:0, color:BRAND, fontWeight:700, cursor:'pointer', textDecoration:'underline', fontSize:12 }}>Open Provider Settings</button>
            </div>
          </div>
        </div>
      )}

      {running && (
        <div className="senda-card" style={{
          display:'flex', alignItems:'center', gap:12, padding:'14px 18px', marginBottom:16,
          background:'#eff6ff', border:'1px solid #bfdbfe',
        }}>
          <Spinner size={20} color={BRAND}/>
          <div>
            <div style={{ fontSize:13.5, fontWeight:700, color:'#1e40af' }}>Analyzing new SMS…</div>
            <div style={{ fontSize:12, color:'#3b5c92' }}>
              Classifying new patterns. Takes up to ~2 min.
            </div>
          </div>
        </div>
      )}

      {!running && runResult && (
        <div className="senda-card" style={{
          display:'flex', alignItems:'center', gap:10, padding:'12px 18px', marginBottom:16,
          background: runResult.error ? '#fef2f2' : '#f0fdf4',
          border: `1px solid ${runResult.error ? '#fecaca' : '#bbf7d0'}`,
        }}>
          {runResult.error ? <AlertTriangle size={18} color="#dc2626"/> : <CheckCircle2 size={18} color="#16a34a"/>}
          <div style={{ fontSize:12.5, color: runResult.error ? '#991b1b' : '#166534' }}>
            {runResult.error || runResult.message}
            {!runResult.error && runResult.pending_remaining > 0 && (
              <> — <button onClick={runAnalysisNow} style={{ background:'none', border:'none', padding:0, color:BRAND, fontWeight:700, cursor:'pointer', textDecoration:'underline', fontSize:12.5 }}>click again to continue</button></>
            )}
          </div>
        </div>
      )}

      {providerSettingsOpen && (
        <SmsIntelProviderSettingsDrawer onClose={()=>setProviderSettingsOpen(false)} onSaved={()=>{}}/>
      )}

      {/* Filters */}
      <div className="senda-card" style={{ padding:14, marginBottom:16 }}>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))', gap:10 }}>
          <div>
            <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>Date range</label>
            <select className="senda-input" value={range} onChange={e=>setRange(e.target.value)} style={{ height:36, fontSize:13 }}>
              {SMS_INTEL_RANGE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          {range === 'custom' && (
            <>
              <div>
                <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>From</label>
                <input type="date" className="senda-input" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} style={{ height:36, fontSize:13 }}/>
              </div>
              <div>
                <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>To</label>
                <input type="date" className="senda-input" value={dateTo} onChange={e=>setDateTo(e.target.value)} style={{ height:36, fontSize:13 }}/>
              </div>
            </>
          )}
          <div>
            <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>Client</label>
            <input className="senda-input" placeholder="Business name or ID…" value={clientF} onChange={e=>setClientF(e.target.value)} style={{ height:36, fontSize:13 }}/>
          </div>
          <div>
            <label style={{ fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 }}>Sender ID</label>
            <input className="senda-input" placeholder="e.g. SENDA" value={senderF} onChange={e=>setSenderF(e.target.value)} style={{ height:36, fontSize:13 }}/>
          </div>
          <div style={{ display:'flex', alignItems:'flex-end', gap:8 }}>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={resetFilters} style={{ height:36 }}>Reset</button>
          </div>
        </div>
      </div>

      {/* Stats */}
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'}}>Analysis Summary</div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))', gap:12, marginBottom:16 }}>
        <StatCard title="SMS Analyzed" value={compactNumber(summary?.total_sms_analyzed)} icon={MessageSquare} accent={BRAND}/>
        <StatCard title="Clients Analyzed" value={compactNumber(summary?.total_clients_analyzed)} icon={Users} accent={VIOLET}/>
        <StatCard title="Use Cases" value={compactNumber(summary?.total_use_cases)} icon={Target} accent={CYAN}/>
        <StatCard title="Most Common Category" value={summary?.most_common_category || '—'} icon={Sparkles} accent={AMBER}/>
        <StatCard title="Message Groups" value={compactNumber(summary?.total_groups)} icon={Layers} accent={GREEN}/>
        <StatCard title="Needs Review" value={compactNumber(summary?.needs_review_count)} desc="All-time backlog, not filtered by date" icon={AlertTriangle} accent={RED}/>
        <StatCard title="Awaiting First Scan" value={compactNumber(summary?.pending_classification_count)} desc="Never sent to the AI provider yet" icon={Clock} accent={AMBER}/>
      </div>

      {/* SMS by Purpose */}
      <div className="senda-card" style={{ padding:18, marginBottom:16 }}>
        <SectionHeader title="SMS by Purpose" subtitle="Share of analyzed SMS volume per business-use category."/>
        {(byPurpose?.categories || []).length === 0 ? (
          <div style={{ fontSize:13, color:'#64748b', padding:'12px 0' }}>No classified SMS yet for this filter.</div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'1.1fr 1fr', gap:24 }}>
            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
              {byPurpose.categories.map((c, i) => (
                <div key={c.category_id}>
                  <div style={{ display:'flex', justifyContent:'space-between', fontSize:12.5, marginBottom:4 }}>
                    <span style={{ color:'#0f172a', fontWeight:600 }}>{c.category_name}</span>
                    <span style={{ color:'#64748b' }}>{c.usage_pct}%</span>
                  </div>
                  <div style={{ height:8, borderRadius:6, background:'#f1f5f9', overflow:'hidden' }}>
                    <div style={{ height:'100%', width:`${(c.usage_pct / maxCategoryPct) * 100}%`, background: CATEGORY_PALETTE[i % CATEGORY_PALETTE.length], borderRadius:6 }}/>
                  </div>
                </div>
              ))}
            </div>
            <div style={{ overflowX:'auto' }}>
              <table className="senda-table" style={{ fontSize:12.5 }}>
                <thead><tr><th>Category</th><th>Clients</th><th>SMS</th><th>Credits</th><th>%</th></tr></thead>
                <tbody>
                  {byPurpose.categories.map(c => (
                    <tr key={c.category_id}>
                      <td style={{ fontWeight:600, color:'#0f172a' }}>{c.category_name}</td>
                      <td>{compactNumber(c.client_count)}</td>
                      <td>{compactNumber(c.sms_count)}</td>
                      <td>{compactNumber(c.credits_used)}</td>
                      <td>{c.usage_pct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Message Groups */}
      <div className="senda-card senda-table-wrap" style={{ overflow:'hidden', marginBottom:16 }}>
        <div style={{ padding:'16px 18px 4px' }}>
          <SectionHeader title="Message Groups" subtitle="Semantic use-case clusters — click a row for detail."/>
        </div>
        <div style={{ overflowX:'auto' }}>
          <table className="senda-table" style={{ minWidth:640 }}>
            <thead><tr><th>Group</th><th>Category</th><th>SMS</th><th>Clients</th><th>Credits</th><th>Usage %</th></tr></thead>
            <tbody>
              {groups.map(g => (
                <tr key={g.id} onClick={()=>setOpenGroupId(g.id)} style={{ cursor:'pointer' }}>
                  <td style={{ fontWeight:600, color:'#0f172a' }}>{g.name}</td>
                  <td style={{ color:'#64748b' }}>{g.category_name}</td>
                  <td>{compactNumber(g.sms_count)}</td>
                  <td>{compactNumber(g.client_count)}</td>
                  <td>{compactNumber(g.credits_used)}</td>
                  <td>{g.usage_pct}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {groups.length === 0 && <div style={{ padding:'28px 20px', textAlign:'center', color:'#64748b', fontSize:13 }}>No approved groups yet — approve a suggestion below to create one.</div>}
        {(groupsMeta.total_pages || 1) > 1 && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', borderTop:'1px solid #f1f5f9' }}>
            <span style={{ fontSize:12, color:'#64748b' }}>Page {groupsMeta.page || groupsPage} of {groupsMeta.total_pages}</span>
            <div style={{ display:'flex', gap:4 }}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!groupsMeta.has_prev} onClick={()=>setGroupsPage(p=>Math.max(1,p-1))}>← Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!groupsMeta.has_next} onClick={()=>setGroupsPage(p=>p+1)}>Next →</button>
            </div>
          </div>
        )}
      </div>

      {/* Client Segmentation */}
      <div style={{ marginBottom:16 }}>
        <SectionHeader title="Client Segmentation" subtitle="Businesses that repeatedly send similar SMS use cases."/>
        {segments.length === 0 ? (
          <div className="senda-card" style={{ padding:18, fontSize:13, color:'#64748b' }}>No segments yet — needs at least 3 clients sharing a dominant use case.</div>
        ) : (
          <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))', gap:12 }}>
            {segments.map(s => (
              <div key={s.id} className="senda-card" style={{ padding:16 }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
                  <h4 style={{ fontSize:13.5, fontWeight:700, color:'#0f172a', margin:0 }}>{s.name}</h4>
                  {s.is_pinned && <CheckCircle2 size={15} color={GREEN}/>}
                </div>
                <p style={{ fontSize:12, color:'#64748b', margin:'0 0 10px' }}>{s.description}</p>
                <div style={{ fontSize:12, fontWeight:700, color:'#64748b', marginBottom:4 }}>Common SMS</div>
                <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginBottom:10 }}>
                  {s.common_groups.length === 0
                    ? <span style={{ fontSize:12, color:'#64748b' }}>Not yet approved as groups</span>
                    : s.common_groups.map(g => <span key={g.id} style={{ fontSize:12, background:'#f1f5f9', color:'#475569', padding:'3px 8px', borderRadius:6 }}>{g.name}</span>)}
                </div>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                  <span style={{ fontSize:12, color:'#64748b' }}><Users size={12} style={{ verticalAlign:-2 }}/> {s.client_count} clients</span>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={()=>viewSegmentClients(s)} style={{ height:28, fontSize:12 }}>View Clients</button>
                </div>
                {s.opportunity_title && (
                  <div style={{ marginTop:10, fontSize:12, color:BRAND, fontWeight:600 }}>{s.opportunity_title}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Campaign Opportunities */}
      <div style={{ marginBottom:16 }}>
        <SectionHeader title="Campaign Opportunities" subtitle="Ideas from real usage. Manual only."/>
        {opportunities.length === 0 ? (
          <div className="senda-card" style={{ padding:18, fontSize:13, color:'#64748b' }}>No pending opportunities right now.</div>
        ) : (
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {opportunities.map(o => (
              <div key={o.id} className="senda-card" style={{ padding:16 }}>
                <h4 style={{ fontSize:13.5, fontWeight:700, color:'#0f172a', margin:'0 0 6px' }}>{o.title}</h4>
                <p style={{ fontSize:12.5, color:'#475569', margin:'0 0 8px' }}>{o.observation}</p>
                <div style={{ fontSize:12.5, color:'#0f172a', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:8, padding:'8px 10px', marginBottom:10 }}>
                  {o.suggested_campaign}
                </div>
                <div style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
                  {o.target_segment && (
                    <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12 }}
                      onClick={()=>viewSegmentClients(o.target_segment)}>View Clients</button>
                  )}
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12 }}
                    onClick={()=>viewOpportunityMessages(o)}>View Messages</button>
                  {o.target_segment && (
                    <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12 }}
                      onClick={()=>pinSegment(o.target_segment)}>Create Segment</button>
                  )}
                  <button className="senda-btn senda-btn-sm" style={{ height:28, fontSize:12, background:BRAND, color:'#fff', border:'none' }}
                    onClick={()=>actionOpportunity(o)}>Create Campaign</button>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12, color:'#64748b' }}
                    onClick={()=>dismissOpportunity(o)}>Dismiss</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New Pattern Suggestions */}
      <div style={{ marginBottom:16 }}>
        <SectionHeader title="Suggested New Groups" subtitle="Recurring patterns that don't fit an existing group yet."/>
        {patterns.length === 0 ? (
          <div className="senda-card" style={{ padding:18, fontSize:13, color:'#64748b' }}>No new patterns pending review.</div>
        ) : (
          <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
            {patterns.map(p => (
              <div key={p.id} className="senda-card" style={{ padding:16 }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6, flexWrap:'wrap', gap:8 }}>
                  <h4 style={{ fontSize:13.5, fontWeight:700, color:'#0f172a', margin:0 }}>{p.name}</h4>
                  <span style={{ fontSize:12, color:'#64748b' }}>{compactNumber(p.detected_count)} messages detected</span>
                </div>
                {p.suggested_category && (
                  <div style={{ fontSize:12, color:'#64748b', marginBottom:8 }}>Suggested category: <strong style={{ color:'#0f172a' }}>{p.suggested_category.name}</strong></div>
                )}
                <div style={{ display:'flex', flexDirection:'column', gap:6, marginBottom:10 }}>
                  {(p.example_messages || []).slice(0, 3).map((m, i) => (
                    <div key={i} style={{ fontSize:12, color:'#334155', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:8, padding:'8px 10px' }}>{m}</div>
                  ))}
                </div>
                <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
                  <button className="senda-btn senda-btn-sm" style={{ height:28, fontSize:12, background:GREEN, color:'#fff', border:'none', display:'inline-flex', alignItems:'center', gap:5 }}
                    onClick={()=>createGroupFromPattern(p)}><PlusCircle size={13}/> Create Group</button>
                  {mergingId === p.id ? (
                    <>
                      <select className="senda-input" value={mergeChoice} onChange={e=>setMergeChoice(e.target.value)} style={{ height:28, fontSize:12 }}>
                        <option value="">Choose group…</option>
                        {allGroups.map(g => <option key={g.id} value={g.id}>{g.name}</option>)}
                      </select>
                      <button className="senda-btn senda-btn-sm" style={{ height:28, fontSize:12, background:BRAND, color:'#fff', border:'none' }}
                        onClick={()=>mergePattern(p)}>Confirm Merge</button>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12 }}
                        onClick={()=>{ setMergingId(null); setMergeChoice(''); }}>Cancel</button>
                    </>
                  ) : (
                    <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12, display:'inline-flex', alignItems:'center', gap:5 }}
                      onClick={()=>{ setMergingId(p.id); setMergeChoice(''); }}><GitMerge size={13}/> Merge with Existing</button>
                  )}
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{ height:28, fontSize:12, color:'#64748b' }}
                    onClick={()=>ignorePattern(p)}>Ignore</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Needs Review */}
      <div className="senda-card senda-table-wrap" style={{ overflow:'hidden' }}>
        <div style={{ padding:'16px 18px 4px' }}>
          <SectionHeader title="Needs Review" subtitle="Correct once; future matches reuse it."/>
        </div>
        <div style={{ overflowX:'auto' }}>
          <table className="senda-table" style={{ minWidth:760 }}>
            <thead><tr><th>Message pattern</th><th>Suggested category</th><th>Confidence</th><th>Occurrences</th><th>Correct to</th><th></th></tr></thead>
            <tbody>
              {reviewItems.map(item => (
                <tr key={item.id}>
                  <td style={{ maxWidth:280, fontSize:12.5, color:'#334155' }}>{item.masked_text}</td>
                  <td style={{ fontSize:12.5, color:'#64748b' }}>{item.category_name || '—'}</td>
                  <td><ConfidenceBadge level={item.confidence_level}/></td>
                  <td>{compactNumber(item.occurrence_count)}</td>
                  <td>
                    <select className="senda-input" style={{ height:30, fontSize:12 }}
                      value={correctionChoice[item.id] || ''}
                      onChange={e=>setCorrectionChoice(prev => ({ ...prev, [item.id]: e.target.value }))}>
                      <option value="">Choose category…</option>
                      {categories.map(c => <option key={c.id} value={c.id}>{c.name_en}</option>)}
                    </select>
                  </td>
                  <td>
                    <button className="senda-btn senda-btn-sm" style={{ height:30, fontSize:12, background:BRAND, color:'#fff', border:'none' }}
                      onClick={()=>correctTemplate(item)}>Save</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {reviewItems.length === 0 && <div style={{ padding:'28px 20px', textAlign:'center', color:'#64748b', fontSize:13 }}>Nothing needs review right now.</div>}
        {(reviewMeta.total_pages || 1) > 1 && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 16px', borderTop:'1px solid #f1f5f9' }}>
            <span style={{ fontSize:12, color:'#64748b' }}>Page {reviewMeta.page || reviewPage} of {reviewMeta.total_pages}</span>
            <div style={{ display:'flex', gap:4 }}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!reviewMeta.has_prev} onClick={()=>setReviewPage(p=>Math.max(1,p-1))}>← Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!reviewMeta.has_next} onClick={()=>setReviewPage(p=>p+1)}>Next →</button>
            </div>
          </div>
        )}
      </div>

      {openGroupId && <SmsIntelGroupDrawer groupId={openGroupId} onClose={()=>setOpenGroupId(null)}/>}

      {segmentModal && (
        <SmsIntelListModal
          title={segmentModal.title}
          items={segmentModal.clients}
          empty="No clients in this segment yet."
          onClose={()=>setSegmentModal(null)}
          renderItem={c => (
            <div key={c.tenant_id} style={{ display:'flex', justifyContent:'space-between', fontSize:13, padding:'8px 0', borderBottom:'1px solid #f8fafc' }}>
              <span style={{ color:'#0f172a' }}>{c.name || c.tenant_id}</span>
              <span style={{ color:'#64748b', fontSize:12 }}>{c.joined_at ? new Date(c.joined_at).toLocaleDateString() : ''}</span>
            </div>
          )}
        />
      )}

      {messagesModal && (
        <SmsIntelListModal
          title={`Messages — ${messagesModal.title}`}
          items={messagesModal.messages}
          empty="No group has been linked to this opportunity yet."
          onClose={()=>setMessagesModal(null)}
          renderItem={(m, i) => (
            <div key={i} style={{ fontSize:12.5, color:'#334155', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:8, padding:'10px 12px', marginBottom:8 }}>{m}</div>
          )}
        />
      )}
    </div>
  );
}

export default SmsIntelligenceTab;
