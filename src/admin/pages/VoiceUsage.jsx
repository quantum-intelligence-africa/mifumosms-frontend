import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { AppContext, BRAND, PagerFooter, VOICE_BASE_URL, fmtDate, getToken, useAdminPageSize, useBreakpoint, voiceAdminFetch } from '../core';

// Voice Usage & Billing Analytics (SENDA staff). Every number comes from the usage ledger and the provider's own end-of-call reports;
// where something is unknown (the provider's billing step, a plan with no allowance) the page says so instead of guessing.
export function VoiceUsageTab() {
  const { showToast, onLogout, setActive } = React.useContext(AppContext);
  const [range, setRange]     = useState('last_7');
  const [from, setFrom]       = useState('');
  const [to, setTo]           = useState('');
  const [dayVal, setDayVal]   = useState(() => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; });  // Day & Week modes
  const [monthVal, setMonthVal] = useState(() => { const d=new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}`; });                                      // Month mode
  const [filter, setFilter]   = useState({});            // drill-down: { metric?, recon?, direction?, tenant? }
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [calls, setCalls]     = useState({ count: 0, results: [] });
  const [page, setPage]       = useState(1);
  const [orgId, setOrgId]     = useState(null);
  const [orgErr, setOrgErr]   = useState(null);
  const [org, setOrg]         = useState(null);
  const [recipEdit, setRecipEdit] = useState({ emails: '', phones: '' });
  const [adj, setAdj]         = useState({ meter: 'outbound', mode: 'add', minutes: '', reason: '', notify: true });
  const [policies, setPolicies] = useState([]);
  const [pol, setPol]         = useState(null);          // policy being edited
  const [cfg, setCfg]         = useState(null);
  const [busy, setBusy]       = useState(false);
  const [rates, setRates]     = useState([]);
  const [rate, setRate]       = useState({ direction: 'inbound', currency: '', rate_per_minute: '', effective_from: '', note: '' });
  const [requests, setRequests] = useState([]);
  const [grant, setGrant]     = useState({});           // request id -> minutes to approve
  const [billCfg, setBillCfg] = useState(null);         // usage-based billing rates + schedule
  const [bills, setBills]     = useState([]);
  const [PAGE, setPageSize] = useAdminPageSize('voice-usage-calls');
  const bp = useBreakpoint();
  const [orgQuery, setOrgQuery]   = useState('');
  const [orgSort, setOrgSort]     = useState({ key: 'customer_billable_minutes', dir: 'desc' });
  const [numQuery, setNumQuery]   = useState('');
  const [numSort, setNumSort]     = useState({ key: 'customer_billable_minutes', dir: 'desc' });
  const [callDetail, setCallDetail] = useState(null);   // a CallUsage row shown in the side drawer
  const [allOrgs, setAllOrgs]     = useState([]);       // {id,name} captured on an unfiltered load, for the call-records org picker
  const [notices, setNotices]     = useState({ count: 0, results: [] });   // usage-threshold notification history
  const [noticeFilter, setNoticeFilter] = useState({});  // { tenant?, meter?, threshold?, status? }
  const [noticeBusy, setNoticeBusy] = useState({});
  const [recipAdd, setRecipAdd]   = useState({ email: '', phone: '' });   // chip-editor add fields in the org drawer
  const [orgActionBusy, setOrgActionBusy] = useState('');                 // '' | 'daily' | 'bill' — debounce the org action buttons
  const [msgLevel, setMsgLevel]   = useState(80);                         // which threshold's message template is being edited
  const [noticeView, setNoticeView] = useState(null);                     // a notice whose sent email/SMS text is shown
  const [colsOpen, setColsOpen]   = useState(false);
  const [hiddenCols, setHiddenCols] = useState(() => { try { return JSON.parse(localStorage.getItem('voice-usage-call-cols') || '{}'); } catch { return {}; } });
  const toggleCol = (key) => setHiddenCols(h => { const n = { ...h, [key]: !h[key] }; try { localStorage.setItem('voice-usage-call-cols', JSON.stringify(n)); } catch {} return n; });

  // Day / Week / Month are flexible pickers resolved to a concrete date range and sent to the API as `custom`
  // (the backend knows today / last_7 / this_month / last_month / custom). This keeps the UI flexible with no backend change.
  const isoD = (d) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  const resolved = (() => {
    if (range === 'day')  return { apiRange: 'custom', df: dayVal, dt: dayVal, ready: !!dayVal };
    if (range === 'week') {
      if (!dayVal) return { apiRange: 'custom', df: '', dt: '', ready: false };
      const d = new Date(dayVal + 'T00:00:00');
      const mon = new Date(d); mon.setDate(d.getDate() - ((d.getDay() + 6) % 7));   // Monday of that week
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);                     // Sunday
      return { apiRange: 'custom', df: isoD(mon), dt: isoD(sun), ready: true };
    }
    if (range === 'month') {
      if (!monthVal) return { apiRange: 'custom', df: '', dt: '', ready: false };
      const [y, m] = monthVal.split('-').map(Number);
      return { apiRange: 'custom', df: isoD(new Date(y, m - 1, 1)), dt: isoD(new Date(y, m, 0)), ready: true };
    }
    if (range === 'custom') return { apiRange: 'custom', df: from, dt: to, ready: !!(from && to) };
    return { apiRange: range, df: '', dt: '', ready: true };
  })();

  const q = (extra = {}) => {
    const params = new URLSearchParams({ range: resolved.apiRange, ...extra });
    if (resolved.apiRange === 'custom') { params.set('date_from', resolved.df); params.set('date_to', resolved.dt); }
    Object.entries(filter).forEach(([k, v]) => { if (v) params.set(k, v); });
    return params;
  };
  const errText = (res, fallback) => typeof res.error === 'string' ? res.error : (res.error?.message || res.error?.detail || fallback);

  const load = () => {
    if (!resolved.ready) return;
    setLoading(true);
    voiceAdminFetch(`/voice/admin/voice-usage/?${q()}`, {}, onLogout).then(res => {
      setLoading(false);
      if (!res.success) { setError(errText(res, 'Could not load voice usage.')); return; }
      setError(null); setData(res.data);
      if (Object.keys(filter).length === 0 && Array.isArray(res.data.by_organization)) {
        setAllOrgs(res.data.by_organization.map(o => ({ id: o.tenant_id, name: o.tenant })));
      }
    });
  };
  useEffect(load, [range, from, to, dayVal, monthVal, filter]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [range, from, to, dayVal, monthVal, filter]);
  useEffect(() => {
    if (!resolved.ready) return;
    voiceAdminFetch(`/voice/admin/voice-usage/calls/?${q({ page: String(page), page_size: String(PAGE) })}`, {}, onLogout).then(res => { if (res.success) setCalls(res.data); });
  }, [range, from, to, dayVal, monthVal, filter, page, PAGE]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    voiceAdminFetch('/voice/admin/voice-usage/policies/', {}, onLogout).then(res => { if (res.success) setPolicies(res.data || []); });
    voiceAdminFetch('/voice/admin/voice-usage/settings/', {}, onLogout).then(res => { if (res.success) setCfg(res.data); });
    voiceAdminFetch('/voice/admin/voice-usage/billing/', {}, onLogout).then(res => { if (res.success) setBillCfg(res.data); });
    loadRatesAndRequests();
    loadBills();
  }, [onLogout]);   // eslint-disable-line react-hooks/exhaustive-deps
  const loadRatesAndRequests = () => {
    voiceAdminFetch('/voice/admin/voice-usage/rates/', {}, onLogout).then(res => { if (res.success) setRates(res.data || []); });
    voiceAdminFetch('/voice/admin/voice-usage/requests/', {}, onLogout).then(res => { if (res.success) setRequests(res.data || []); });
  };
  const loadBills = () => voiceAdminFetch('/voice/admin/voice-usage/bills/', {}, onLogout).then(res => { if (res.success) setBills(res.data || []); });
  const loadNotices = () => {
    const p = new URLSearchParams();
    Object.entries(noticeFilter).forEach(([k, v]) => { if (v) p.set(k, v); });
    voiceAdminFetch(`/voice/admin/voice-usage/notices/?${p}`, {}, onLogout).then(res => { if (res.success) setNotices(res.data || { count: 0, results: [] }); });
  };
  useEffect(() => { loadNotices(); }, [noticeFilter]);   // eslint-disable-line react-hooks/exhaustive-deps
  const retryNotice = (id) => {
    if (noticeBusy[id]) return;
    setNoticeBusy(b => ({ ...b, [id]: true }));
    voiceAdminFetch(`/voice/admin/voice-usage/notices/${id}/retry/`, { method: 'POST', body: '{}' }, onLogout).then(res => {
      setNoticeBusy(b => ({ ...b, [id]: false }));
      if (!res.success) { showToast?.(errText(res, 'Could not retry.'), 'error'); return; }
      const d = res.data;
      if (d.detail) showToast?.(d.detail, 'info');
      else showToast?.(`Retried: email ${d.emailed ? '✓' : '✗'} · SMS ${d.sms_sent ? '✓' : '✗'} · WhatsApp ${d.whatsapp_sent ? '✓' : '✗'}`, (d.emailed || d.sms_sent || d.whatsapp_sent) ? 'success' : 'info');
      loadNotices();
    }).catch(() => setNoticeBusy(b => ({ ...b, [id]: false })));
  };
  const saveBilling = () => {
    voiceAdminFetch('/voice/admin/voice-usage/billing/', { method: 'PUT', body: JSON.stringify(billCfg) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not save billing settings.'), 'error'); return; }
      setBillCfg(res.data); showToast?.('Billing settings saved.', 'success');
    });
  };
  const sendBill = (tenantId, resend = false) => {
    voiceAdminFetch('/voice/admin/voice-usage/bills/send/', { method: 'POST', body: JSON.stringify({ tenant_id: tenantId, resend }) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not send the bill.'), 'error'); return; }
      showToast?.(`Bill ${res.data.number} · ${res.data.currency} ${res.data.amount} ${res.data.status}.`, 'success'); loadBills();
    });
  };
  const markBillPaid = (id, paid) => voiceAdminFetch(`/voice/admin/voice-usage/bills/${id}/paid/`, { method: 'POST', body: JSON.stringify({ paid }) }, onLogout).then(res => { if (res.success) loadBills(); });
  const saveAlertCfg = (patch) => voiceAdminFetch('/voice/admin/voice-usage/settings/', { method: 'PUT', body: JSON.stringify({ ...cfg, ...patch }) }, onLogout).then(res => {
    if (!res.success) { showToast?.(errText(res, 'Could not save.'), 'error'); return; }
    setCfg(res.data); showToast?.('Saved.', 'success');
  });
  const sendDailyReport = (tenantId) => voiceAdminFetch(`/voice/admin/voice-usage/organization/${tenantId}/daily-report/`, { method: 'POST', body: '{}' }, onLogout).then(res => {
    if (!res.success) { showToast?.(errText(res, "Could not send today's usage."), 'error'); return; }
    const d = res.data;
    const parts = [d.emailed ? 'email ✓' : 'no email', d.sms_sent ? 'SMS ✓' : `SMS ✗${d.sms_reason ? ' — ' + d.sms_reason : ''}`];
    showToast?.(`Today's usage (${fmtN(d.total_minutes, 1)} min): ${parts.join(' · ')}`, d.sms_sent ? 'success' : 'info');
  });
  const saveOrgRecipients = (tenantId) => voiceAdminFetch(`/voice/admin/voice-usage/organization/${tenantId}/recipients/`, { method: 'PUT', body: JSON.stringify(recipEdit) }, onLogout).then(res => {
    if (!res.success) { showToast?.(errText(res, 'Could not save recipients.'), 'error'); return; }
    showToast?.('Recipients saved.', 'success');
    voiceAdminFetch(`/voice/admin/voice-usage/organization/${tenantId}/`, {}, onLogout).then(r => { if (r.success) setOrg(r.data); });
  });
  const addRate = () => {
    voiceAdminFetch('/voice/admin/voice-usage/rates/', { method: 'POST', body: JSON.stringify(rate) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not save the rate.'), 'error'); return; }
      setRates(res.data || []); setRate({ ...rate, rate_per_minute: '', note: '' }); showToast?.('Rate saved.', 'success'); load();
    });
  };
  const removeRate = (id) => voiceAdminFetch(`/voice/admin/voice-usage/rates/${id}/`, { method: 'DELETE' }, onLogout).then(() => { loadRatesAndRequests(); load(); });
  const answerRequest = (r, action) => {
    if (action === 'approve' && !window.confirm(`Approve and ADD ${Number(grant[r.id] || r.minutes)} ${r.meter} minute(s) to ${r.tenant}?\n\nConfirm payment has been received first — approving adds the minutes immediately.`)) return;
    voiceAdminFetch(`/voice/admin/voice-usage/requests/${r.id}/resolve/`, { method: 'POST', body: JSON.stringify({ action, minutes: Number(grant[r.id] || r.minutes) }) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not answer the request.'), 'error'); return; }
      showToast?.(action === 'approve' ? 'Approved: the minutes were added.' : 'Declined.', 'success'); loadRatesAndRequests(); load();
    });
  };
  useEffect(() => {
    if (!orgId) { setOrg(null); setOrgErr(null); return; }
    setOrg(null); setOrgErr(null);
    voiceAdminFetch(`/voice/admin/voice-usage/organization/${orgId}/`, {}, onLogout).then(res => {
      if (res.success) {
        setOrg(res.data);
        setRecipEdit({ emails: res.data.notifications?.override_emails || '', phones: res.data.notifications?.override_phones || '' });
        setAdj(a => ({ ...a, meter: res.data.meters?.[0]?.meter || a.meter, mode: 'add', minutes: '', reason: '' }));
        setRecipAdd({ email: '', phone: '' });
      }
      else setOrgErr(errText(res, 'Could not load this organization.'));
    });
  }, [orgId, onLogout]);

  const exportCsv = async () => {
    const token = getToken();
    const res = await fetch(`${VOICE_BASE_URL}/voice/admin/voice-usage/calls/?${q({ export: 'csv' })}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { showToast?.('Could not export.', 'error'); return; }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(await res.blob()); a.download = 'voice-usage.csv'; a.click();
  };
  const reconcileNow = () => {
    setBusy(true);
    voiceAdminFetch('/voice/admin/voice-usage/reconcile/', { method: 'POST', body: JSON.stringify({ range: resolved.apiRange, date_from: resolved.df, date_to: resolved.dt }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.(errText(res, 'Reconciliation failed.'), 'error'); return; }
      showToast?.(`Checked ${res.data.checked} calls, ${res.data.mismatches} need attention.`, res.data.ok ? 'success' : 'error');
      load();
    });
  };
  const saveAdjust = () => {
    const magnitude = Math.abs(Number(adj.minutes)) || 0;
    const signed = adj.mode === 'deduct' ? -magnitude : magnitude;
    const verb = adj.mode === 'deduct' ? `Deduct ${magnitude}` : `Add ${magnitude}`;
    if (!magnitude || !adj.reason.trim()) return;
    if (!window.confirm(`${verb} ${adj.meter} minute(s) for ${org?.tenant || 'this organization'}?\n\nReason: ${adj.reason}${adj.notify && signed > 0 ? '\n\nThe organization will be emailed.' : ''}`)) return;
    voiceAdminFetch(`/voice/admin/voice-usage/organization/${orgId}/adjust/`, { method: 'POST', body: JSON.stringify({ meter: adj.meter, reason: adj.reason, notify: adj.notify, minutes: signed }) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not save the adjustment.'), 'error'); return; }
      showToast?.(res.data?.notified ? 'Saved. The organization was emailed.' : 'Adjustment saved and recorded.', 'success');
      setAdj({ meter: adj.meter, mode: adj.mode, minutes: '', reason: '', notify: adj.notify });
      voiceAdminFetch(`/voice/admin/voice-usage/organization/${orgId}/`, {}, onLogout).then(r => { if (r.success) setOrg(r.data); });
    });
  };
  const savePolicy = () => {
    voiceAdminFetch('/voice/admin/voice-usage/policies/', { method: 'PUT', body: JSON.stringify(pol) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not save the policy (check the values).'), 'error'); return; }
      setPolicies(res.data || []); setPol(null); showToast?.('Billing policy saved. New calls use it; past calls keep the version they were billed under.', 'success');
    });
  };
  const saveCfg = () => {
    voiceAdminFetch('/voice/admin/voice-usage/settings/', { method: 'PUT', body: JSON.stringify(cfg) }, onLogout).then(res => {
      if (!res.success) { showToast?.(errText(res, 'Could not save.'), 'error'); return; }
      setCfg(res.data); showToast?.('Saved.', 'success'); load();
    });
  };

  const fmtN = (n, d = 0) => (n === null || n === undefined) ? '—' : Number(n).toLocaleString(undefined, { maximumFractionDigits: d });
  const fmtT = (t) => t ? new Date(t).toLocaleString() : '—';
  const cost = (obj) => { const e = Object.entries(obj || {}); return e.length ? e.map(([c, v]) => `${c} ${Number(v).toLocaleString(undefined, { maximumFractionDigits: 2 })}`).join(' · ') : '—'; };
  const RECON = { matched:['Matched','#15803d'], duration_mismatch:['Duration mismatch','#b91c1c'], pending_provider_data:['Pending provider data','#b45309'], missing_provider_record:['Missing provider record','#b91c1c'], needs_review:['Needs review','#b91c1c'], cost_mismatch:['Cost mismatch','#b91c1c'] };
  const card = (label, value, onClick, tone = '#172033', sub) => (
    <button key={label} onClick={onClick} disabled={!onClick}
      style={{textAlign:'left',width:'100%',background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,padding:'11px 13px',minWidth:0,cursor:onClick ? 'pointer' : 'default',transition:'border-color .12s,box-shadow .12s'}}
      onMouseEnter={onClick ? e => { e.currentTarget.style.borderColor = '#cbd5e1'; e.currentTarget.style.boxShadow = '0 1px 4px rgba(16,24,40,.06)'; } : undefined}
      onMouseLeave={onClick ? e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none'; } : undefined}>
      <div style={{fontSize:19,fontWeight:700,color:tone,lineHeight:1.15}}>{value}</div>
      <div style={{fontSize:12,color:'#64748b',fontWeight:500,marginTop:2}}>{label}</div>
      {sub && <div style={{fontSize:12,color:'#64748b',marginTop:1}}>{sub}</div>}
    </button>
  );
  // A more prominent primary KPI (label on top, larger value, thin accent rule) — for the headline metrics only.
  const kpiTile = (label, value, { accent = '#0f172a', sub, onClick } = {}) => (
    <button key={label} onClick={onClick} disabled={!onClick}
      style={{textAlign:'left',width:'100%',background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',minWidth:0,cursor:onClick ? 'pointer' : 'default',transition:'border-color .12s,box-shadow .12s'}}
      onMouseEnter={onClick ? e => { e.currentTarget.style.borderColor = '#cbd5e1'; e.currentTarget.style.boxShadow = '0 1px 5px rgba(16,24,40,.07)'; } : undefined}
      onMouseLeave={onClick ? e => { e.currentTarget.style.borderColor = '#e2e8f0'; e.currentTarget.style.boxShadow = 'none'; } : undefined}>
      <div style={{fontSize:12,color:'#64748b',fontWeight:600}}>{label}</div>
      <div style={{fontSize:22,fontWeight:700,color:accent,lineHeight:1.1,marginTop:4,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{value}</div>
      {sub && <div style={{fontSize:12,color:'#64748b',marginTop:3}}>{sub}</div>}
    </button>
  );
  // Even, responsive stat grid + a faint section label, so the many numbers read as grouped blocks, not one loose wall.
  const statGrid = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(150px,1fr))',gap:8,marginBottom:4};
  const kpiGrid  = {display:'grid',gridTemplateColumns: bp === 'mobile' ? 'repeat(2,1fr)' : 'repeat(auto-fit,minmax(176px,1fr))',gap:9,marginBottom:4};
  const groupLabel = {fontSize:12,fontWeight:600,color:'#64748b',margin:'13px 0 6px'};
  const th = {padding:'9px 12px',fontSize:12,fontWeight:600,color:'#64748b',textAlign:'left',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const thR = {...th, textAlign:'right'};
  const td = {padding:'9px 12px',fontSize:12.5,verticalAlign:'middle',color:'#334155'};
  const tdR = {...td, textAlign:'right', fontVariantNumeric:'tabular-nums', whiteSpace:'nowrap'};
  const sel = {height:34,fontSize:12.5,width:'auto',minWidth:120};
  const sectionCard = {background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,marginBottom:16,overflow:'hidden'};
  const sectionHead = {padding:'11px 15px',borderBottom:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap'};
  const sectionTitle = {fontSize:13,fontWeight:700,color:'#0f172a'};
  const searchInput = {height:32,fontSize:12.5,width:200,maxWidth:'46vw'};
  const T = data?.totals;
  const activeFilters = Object.values(filter).filter(Boolean).length;
  const setF = (key, val) => setFilter(f => { const n = { ...f }; if (val) n[key] = val; else delete n[key]; return n; });

  // Sorting / searching for the loaded (client-side) org & number tables.
  const costSum = (obj) => Object.values(obj || {}).reduce((s, v) => s + Number(v || 0), 0);
  const arrow = (st, key) => st.key === key ? (st.dir === 'asc' ? ' ↑' : ' ↓') : '';
  const sortTh = (label, key, st, setSt, align = 'left') => (
    <th style={{...(align === 'right' ? thR : th), cursor:'pointer', userSelect:'none'}} onClick={() => setSt(s => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }))} title="Sort">{label}<span style={{color:BRAND}}>{arrow(st, key)}</span></th>
  );
  const cmpBy = (st, special) => (a, b) => {
    const d = st.dir === 'asc' ? 1 : -1; const k = st.key;
    if (special && special[k]) return d * (special[k](a) - special[k](b));
    const av = a[k], bv = b[k];
    if (typeof av === 'string' || typeof bv === 'string') return d * String(av || '').localeCompare(String(bv || ''));
    return d * ((av ?? 0) - (bv ?? 0));
  };
  const orgRows = (data?.by_organization || [])
    .filter(r => !orgQuery || (r.tenant || '').toLowerCase().includes(orgQuery.toLowerCase()))
    .slice().sort(cmpBy(orgSort, { provider_cost: r => costSum(r.provider_cost), customer_cost: r => Number(r.customer_cost || 0) }));
  const numRows = (data?.by_number || [])
    .filter(r => !numQuery || String(r.number || '').toLowerCase().includes(numQuery.toLowerCase()))
    .slice().sort(cmpBy(numSort, { provider_cost: r => costSum(r.provider_cost), customer_cost: r => Number(r.customer_cost || 0) }));

  // Call-records columns (for the visibility menu + the table body). Time always shown.
  const dirPill = (dir) => <span style={{display:'inline-flex',alignItems:'center',gap:4,fontSize:12,fontWeight:600,color: dir === 'inbound' ? '#084BB3' : '#7c3aed'}}><i style={{width:6,height:6,borderRadius:'50%',background: dir === 'inbound' ? '#084BB3' : '#7c3aed'}}/>{dir === 'inbound' ? 'In' : 'Out'}</span>;
  const HANDLER = { ai:['AI','#ecfeff','#0e7490'], human:['Human','#f0fdf4','#15803d'], ivr:['IVR','#eff6ff','#084BB3'] };
  const handlerPill = (h) => { const m = HANDLER[h]; return m ? <span style={{fontSize:12,fontWeight:700,padding:'1px 7px',borderRadius:999,background:m[1],color:m[2]}}>{m[0]}</span> : <span style={{color:'#64748b'}}>{h || '—'}</span>; };
  const CALL_COLS = [
    { key:'started_at', label:'Time', always:true, render:r => <span style={{whiteSpace:'nowrap'}}>{fmtT(r.started_at)}</span> },
    { key:'tenant', label:'Organization', render:r => <span style={{fontWeight:600,color:'#0f172a'}}>{r.tenant}</span> },
    { key:'direction', label:'Dir', render:r => dirPill(r.direction) },
    { key:'handled_by', label:'Handled', render:r => handlerPill(r.handled_by) },
    { key:'call_seconds', label:'Call s', align:'right', render:r => r.call_seconds },
    { key:'connected_seconds', label:'Conn. s', align:'right', render:r => r.connected_seconds },
    { key:'customer_billable_minutes', label:'Cust. min', align:'right', render:r => fmtN(r.customer_billable_minutes, 2) },
    { key:'provider_duration_seconds', label:'Prov. s', align:'right', render:r => r.provider_duration_seconds ?? '—' },
    { key:'provider_billable_minutes', label:'Prov. min', align:'right', render:r => r.provider_billable_minutes ?? '—' },
    { key:'provider_amount', label:'Cost', align:'right', render:r => r.provider_amount ? `${r.provider_currency} ${r.provider_amount}` : '—' },
    { key:'expected_cost', label:'Expected', align:'right', render:r => r.expected_cost ?? '—' },
    { key:'recon_status', label:'Reconciliation', render:r => { const [label, color] = RECON[r.recon_status] || [r.recon_status, '#64748b']; return <span style={{color,fontWeight:600,whiteSpace:'nowrap'}} title={r.recon_note || ''}>{label}{r.recon_note ? <span style={{color:'#64748b',marginLeft:4,fontWeight:400,cursor:'help'}}>ⓘ</span> : null}</span>; } },
  ];
  const visibleCols = CALL_COLS.filter(c => !hiddenCols[c.key]);
  const RECON_PICK = [['issues','Any issue'],['matched','Matched'],['duration_mismatch','Duration mismatch'],['cost_mismatch','Cost mismatch'],['pending_provider_data','Pending provider data'],['missing_provider_record','Missing provider record'],['needs_review','Needs review']];
  const orgPickList = allOrgs.length ? allOrgs : (data?.by_organization || []).map(o => ({ id: o.tenant_id, name: o.tenant }));
  const numInput = (obj, setObj, key, label, ph = '') => (
    <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>{label}
      <input className="senda-input" style={{height:32,fontSize:13,width:130}} value={obj[key] ?? ''} placeholder={ph} onChange={e => setObj({ ...obj, [key]: e.target.value })}/>
    </label>
  );
  const flag = (obj, setObj, key, label) => (
    <label style={{fontSize:12,color:'#334155',display:'flex',alignItems:'center',gap:6}}><input type="checkbox" checked={!!obj[key]} onChange={e => setObj({ ...obj, [key]: e.target.checked })}/>{label}</label>
  );

  return (
    <div style={{padding: bp === 'mobile' ? '16px 14px' : '22px 24px', maxWidth:1500, margin:'0 auto'}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:12,flexWrap:'wrap',gap:12}}>
        <div style={{minWidth:0}}>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>Voice Usage &amp; Billing</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0',maxWidth:720,lineHeight:1.4}}>Monitor voice activity, manage organization allowances, reconcile provider costs and manage monthly billing.</p>
        </div>
        <div style={{display:'flex',gap:7,flexWrap:'wrap',alignItems:'center'}}>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={busy} onClick={reconcileNow} title="Re-check this period's calls against the provider's reported costs">{busy ? 'Reconciling…' : '↻ Reconcile'}</button>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={exportCsv}>Export CSV</button>
        </div>
      </div>

      {/* Reporting period toolbar */}
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',marginBottom:16}}>
        <div style={{display:'inline-flex',flexWrap:'wrap',background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:8,padding:3,gap:2}}>
          {[['today','Today'],['last_7','Last 7 days'],['this_month','This month'],['last_month','Last month'],['day','Day'],['week','Week'],['month','Month'],['custom','Custom']].map(([val, lbl]) => (
            <button key={val} onClick={() => setRange(val)}
              style={{border:'none',borderRadius:6,padding:'5px 11px',fontSize:12,fontWeight:600,cursor:'pointer',
                background: range === val ? '#fff' : 'transparent', color: range === val ? '#0f172a' : '#64748b',
                boxShadow: range === val ? '0 1px 2px rgba(16,24,40,.08)' : 'none'}}>{lbl}</button>
          ))}
        </div>
        {range === 'day' && <input type="date" className="senda-input" style={{...sel,minWidth:150}} value={dayVal} onChange={e => setDayVal(e.target.value)}/>}
        {range === 'week' && (
          <div style={{display:'flex',gap:8,alignItems:'center'}}>
            <input type="date" className="senda-input" style={{...sel,minWidth:150}} value={dayVal} onChange={e => setDayVal(e.target.value)}/>
            <span style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{resolved.ready ? `week of ${resolved.df} → ${resolved.dt}` : 'pick any day'}</span>
          </div>
        )}
        {range === 'month' && <input type="month" className="senda-input" style={{...sel,minWidth:150}} value={monthVal} onChange={e => setMonthVal(e.target.value)}/>}
        {range === 'custom' && <div style={{display:'flex',gap:6,alignItems:'center'}}><input type="date" className="senda-input" style={{...sel,minWidth:138}} value={from} onChange={e => setFrom(e.target.value)}/><span style={{color:'#64748b',fontSize:12}}>→</span><input type="date" className="senda-input" style={{...sel,minWidth:138}} value={to} onChange={e => setTo(e.target.value)}/></div>}
        <div style={{fontSize:12,color:'#64748b',marginLeft:'auto',whiteSpace:'nowrap'}}>
          {data ? <>{data.period.from} → {data.period.to} · {data.timezone}</> : 'Loading…'}
        </div>
      </div>

      {error && <div style={{color:'#b91c1c',fontSize:13,marginBottom:10,background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'8px 12px'}}>{error}</div>}
      {loading && !data && <div style={{color:'#64748b',fontSize:13}}>Loading…</div>}

      {T && (
        <>
          {/* A. OVERVIEW */}
          <div style={{...groupLabel, marginTop:0}}>Overview</div>
          <div style={kpiGrid}>
            {kpiTile('Incoming calls', fmtN(T.inbound_calls), { accent: BRAND, sub: `${fmtN(T.outbound_calls)} outgoing · ${fmtN(T.unique_callers)} callers`, onClick: () => setFilter({ direction: 'inbound' }) })}
            {kpiTile('Answered', fmtN(T.answered), { accent: '#15803d', sub: `${fmtN(T.missed)} missed · ${fmtN(T.failed)} failed`, onClick: () => setFilter({ metric: 'answered' }) })}
            {kpiTile('Connected minutes', fmtN(T.connected_minutes, 1), { sub: 'agent or AI on the line' })}
            {kpiTile('Customer-billable min', fmtN(T.customer_billable_minutes, 1), { sub: "by each plan's policy" })}
            {kpiTile('Provider cost', cost(T.provider_cost), { sub: `${fmtN(T.calls_with_provider_cost)} of ${fmtN(T.calls_total)} calls` })}
            {kpiTile('Reconciliation', `${fmtN(T.calls_with_provider_report)} / ${fmtN(T.calls_total)}`, { sub: 'calls matched to provider', onClick: () => setFilter({ recon: 'issues' }) })}
          </div>

          <div style={groupLabel}>Call handling</div>
          <div style={statGrid}>
            {card('Organizations using voice', fmtN(T.organizations), () => setFilter({}))}
            {card('Missed (all kinds)', fmtN(T.missed), () => setFilter({ metric: 'missed' }), '#dc2626')}
            {card('Failed', fmtN(T.failed), () => setFilter({ metric: 'failed' }), '#dc2626')}
            {card('AI handled', fmtN(T.ai_handled), () => setFilter({ handled_by: 'ai' }))}
            {card('Person handled', fmtN(T.human_handled), () => setFilter({ handled_by: 'human' }))}
            {card('Transferred', fmtN(T.transferred))}
          </div>

          <div style={groupLabel}>Limits &amp; requests</div>
          <div style={statGrid}>
            {card('Minute requests waiting', fmtN(T.pending_minute_requests), null, T.pending_minute_requests ? '#d97706' : '#172033')}
            {card('Near their limit', fmtN(T.orgs_approaching_limit), null, '#d97706', '80% or more used')}
            {card('Allowance used up', fmtN(T.orgs_exhausted), null, T.orgs_exhausted ? '#dc2626' : '#172033')}
          </div>
          <div style={{height:10}}/>

          {(data.exhausted.length > 0 || data.approaching.length > 0) && (
            <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'9px 13px',marginBottom:16,fontSize:12.5,display:'flex',flexDirection:'column',gap:3}}>
              {data.exhausted.map((e, i) => <div key={'x' + i}><b style={{color:'#b91c1c'}}>Used up</b> · <a href="#!" onClick={ev => { ev.preventDefault(); setOrgId(e.tenant_id); }}>{e.tenant}</a> · {e.meter} {fmtN(e.used)} / {fmtN(e.limit)} min</div>)}
              {data.approaching.map((e, i) => <div key={'a' + i}><b style={{color:'#b45309'}}>{fmtN(e.percent)}%</b> · <a href="#!" onClick={ev => { ev.preventDefault(); setOrgId(e.tenant_id); }}>{e.tenant}</a> · {e.meter} {fmtN(e.used)} / {fmtN(e.limit)} min</div>)}
            </div>
          )}

          {data.by_day.length > 0 && (() => {
            const max = Math.max(...data.by_day.map(x => x.inbound + x.outbound), 1);
            const H = 130, plot = H - 22;
            return (
              <div style={sectionCard}>
                <div style={sectionHead}>
                  <div style={sectionTitle}>Calls by day</div>
                  <div style={{display:'flex',gap:14,fontSize:12,color:'#64748b'}}>
                    <span style={{display:'inline-flex',alignItems:'center',gap:5}}><i style={{width:9,height:9,borderRadius:2,background:BRAND}}/>Incoming</span>
                    <span style={{display:'inline-flex',alignItems:'center',gap:5}}><i style={{width:9,height:9,borderRadius:2,background:'#bfdbfe'}}/>Outgoing</span>
                  </div>
                </div>
                <div style={{padding:'16px 18px'}}>
                <div style={{display:'flex',alignItems:'flex-end',gap: bp === 'mobile' ? 6 : 12,height:H,borderBottom:'1px solid #e2e8f0'}}>
                  {data.by_day.map(d => {
                    const total = d.inbound + d.outbound;
                    const inH = Math.round((d.inbound / max) * plot);
                    const outH = Math.round((d.outbound / max) * plot);
                    return (
                      <div key={d.day} title={`${d.day}: ${d.inbound} in, ${d.outbound} out, ${d.connected_minutes} min`}
                        style={{flex:1,minWidth:0,height:'100%',display:'flex',flexDirection:'column',alignItems:'center',justifyContent:'flex-end',gap:6}}>
                        <div style={{fontSize:12,fontWeight:700,color:'#334155'}}>{total ? fmtN(total) : ''}</div>
                        <div style={{width:'100%',maxWidth:46,display:'flex',flexDirection:'column',justifyContent:'flex-end',borderRadius:'4px 4px 0 0',overflow:'hidden'}}>
                          {outH > 0 && <div style={{height:outH,background:'#bfdbfe'}}/>}
                          {inH > 0 && <div style={{height:inH,background:BRAND}}/>}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div style={{display:'flex',gap: bp === 'mobile' ? 6 : 12,marginTop:8}}>
                  {data.by_day.map(d => (
                    <div key={d.day} style={{flex:1,minWidth:0,textAlign:'center',fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{d.day.slice(5)}</div>
                  ))}
                </div>
                </div>
              </div>
            );
          })()}

          {/* C. ORGANIZATION USAGE */}
          <div style={sectionCard}>
            <div style={sectionHead}>
              <div style={sectionTitle}>Organization usage</div>
              <input className="senda-input" style={searchInput} placeholder="Search organization…" value={orgQuery} onChange={e => setOrgQuery(e.target.value)} />
            </div>
            <div style={{overflowX:'auto'}}>
              <table style={{width:'100%',borderCollapse:'collapse'}}>
                <thead><tr>
                  {sortTh('Organization', 'tenant', orgSort, setOrgSort)}
                  {sortTh('Plan min', 'plan_minutes', orgSort, setOrgSort, 'right')}
                  {sortTh('Inbound min', 'inbound_minutes', orgSort, setOrgSort, 'right')}
                  {sortTh('Outbound min', 'outbound_minutes', orgSort, setOrgSort, 'right')}
                  {sortTh('Total used', 'customer_billable_minutes', orgSort, setOrgSort, 'right')}
                  {sortTh('Provider cost', 'provider_cost', orgSort, setOrgSort, 'right')}
                  <th style={thR}></th>
                </tr></thead>
                <tbody>
                  {orgRows.length === 0 && <tr><td colSpan={7} style={{...td,color:'#64748b',textAlign:'center',padding:'20px'}}>{data.by_organization.length ? 'No organization matches your search.' : 'No calls in this period.'}</td></tr>}
                  {orgRows.map(r => (
                    <tr key={r.tenant_id} style={{borderTop:'1px solid #f1f5f9',cursor:'pointer'}} onClick={() => setOrgId(r.tenant_id)}
                      onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.background = ''}>
                      <td style={{...td,fontWeight:600,color:'#0f172a'}}>{r.tenant}</td>
                      <td style={tdR}>{r.plan_minutes == null ? '—' : fmtN(r.plan_minutes)}</td>
                      <td style={tdR}>{fmtN(r.inbound_minutes, 1)}</td>
                      <td style={tdR}>{fmtN(r.outbound_minutes, 1)}</td>
                      <td style={{...tdR,fontWeight:600,color:'#0f172a'}}>{fmtN(r.customer_billable_minutes, 1)}</td>
                      <td style={tdR}>{cost(r.provider_cost)}</td>
                      <td style={{...tdR}}><span style={{color:BRAND,fontWeight:600}}>View →</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* D. PHONE NUMBER USAGE */}
          {data.by_number && data.by_number.length > 0 && (
            <div style={sectionCard}>
              <div style={sectionHead}>
                <div style={sectionTitle}>Phone number usage</div>
                <input className="senda-input" style={searchInput} placeholder="Search number…" value={numQuery} onChange={e => setNumQuery(e.target.value)} />
              </div>
              <div style={{overflowX:'auto'}}>
                <table style={{width:'100%',borderCollapse:'collapse'}}>
                  <thead><tr>
                    {sortTh('Number', 'number', numSort, setNumSort)}
                    {sortTh('Inbound min', 'inbound_minutes', numSort, setNumSort, 'right')}
                    {sortTh('Outbound min', 'outbound_minutes', numSort, setNumSort, 'right')}
                    {sortTh('Total used', 'customer_billable_minutes', numSort, setNumSort, 'right')}
                    {sortTh('Provider cost', 'provider_cost', numSort, setNumSort, 'right')}
                  </tr></thead>
                  <tbody>
                    {numRows.length === 0 && <tr><td colSpan={5} style={{...td,color:'#64748b',textAlign:'center',padding:'20px'}}>No number matches your search.</td></tr>}
                    {numRows.map(r => (
                      <tr key={r.number} style={{borderTop:'1px solid #f1f5f9'}}>
                        <td style={{...td,fontWeight:600,color:'#0f172a'}}>{r.number}</td>
                        <td style={tdR}>{fmtN(r.inbound_minutes, 1)}</td><td style={tdR}>{fmtN(r.outbound_minutes, 1)}</td>
                        <td style={{...tdR,fontWeight:600,color:'#0f172a'}}>{fmtN(r.customer_billable_minutes, 1)}</td>
                        <td style={tdR}>{cost(r.provider_cost)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

        </>
      )}

      {/* E. CALL RECORDS */}
      <div style={sectionCard}>
        <div style={sectionHead}>
          <div style={sectionTitle}>Call records</div>
          <div style={{display:'flex',gap:7,alignItems:'center',flexWrap:'wrap',position:'relative'}}>
            {activeFilters > 0 && <button onClick={() => setFilter({})} style={{border:'none',background:'none',color:BRAND,fontWeight:600,fontSize:12,cursor:'pointer'}}>Clear filters ({activeFilters})</button>}
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setColsOpen(o => !o)}>Columns ▾</button>
            {colsOpen && (
              <>
                <div onClick={() => setColsOpen(false)} style={{position:'fixed',inset:0,zIndex:40}}/>
                <div style={{position:'absolute',top:34,right:0,zIndex:41,background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,boxShadow:'0 10px 30px rgba(16,24,40,.14)',padding:'8px 10px',minWidth:190}}>
                  <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Show columns</div>
                  {CALL_COLS.map(c => (
                    <label key={c.key} style={{display:'flex',alignItems:'center',gap:7,fontSize:12.5,color:c.always ? '#94a3b8' : '#334155',padding:'3px 0',cursor:c.always ? 'default' : 'pointer'}}>
                      <input type="checkbox" disabled={c.always} checked={c.always || !hiddenCols[c.key]} onChange={() => toggleCol(c.key)} />{c.label}
                    </label>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>
        {/* filters */}
        <div style={{display:'flex',gap:7,flexWrap:'wrap',padding:'10px 15px',borderBottom:'1px solid #f1f5f9',background:'#fcfdfe'}}>
          <select className="senda-input" style={{...sel,minWidth:160}} value={filter.tenant || ''} onChange={e => setF('tenant', e.target.value)} aria-label="Organization">
            <option value="">All organizations</option>
            {orgPickList.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
          <select className="senda-input" style={sel} value={filter.direction || ''} onChange={e => setF('direction', e.target.value)} aria-label="Direction">
            <option value="">In &amp; out</option><option value="inbound">Incoming</option><option value="outbound">Outgoing</option>
          </select>
          <select className="senda-input" style={sel} value={filter.handled_by || ''} onChange={e => setF('handled_by', e.target.value)} aria-label="Handler">
            <option value="">Any handler</option><option value="ivr">IVR</option><option value="human">Human</option><option value="ai">AI</option>
          </select>
          <select className="senda-input" style={sel} value={filter.metric || ''} onChange={e => setF('metric', e.target.value)} aria-label="Status">
            <option value="">Any status</option><option value="answered">Answered</option><option value="missed">Missed</option><option value="failed">Failed</option>
          </select>
          <select className="senda-input" style={sel} value={filter.recon || ''} onChange={e => setF('recon', e.target.value)} aria-label="Reconciliation">
            <option value="">Any reconciliation</option>
            {RECON_PICK.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
        </div>
        <div style={{overflowX:'auto',maxHeight:560,overflowY:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr>{visibleCols.map(c => <th key={c.key} style={{...(c.align === 'right' ? thR : th),position:'sticky',top:0,zIndex:1}}>{c.label}</th>)}</tr></thead>
            <tbody>
              {calls.results.length === 0 && <tr><td colSpan={visibleCols.length} style={{...td,color:'#64748b',textAlign:'center',padding:'22px'}}>No calls match these filters.</td></tr>}
              {calls.results.map(r => (
                <tr key={r.call_id} style={{borderTop:'1px solid #f1f5f9',cursor:'pointer'}} onClick={() => setCallDetail(r)}
                  onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.background = ''}>
                  {visibleCols.map(c => <td key={c.key} style={c.align === 'right' ? tdR : td}>{c.render(r)}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PagerFooter pageSize={PAGE} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={page * PAGE < calls.count} count={calls.count} label="calls" />
      </div>

      {/* Call detail drawer */}
      {callDetail && (() => {
        const r = callDetail; const [rlabel, rcolor] = RECON[r.recon_status] || [r.recon_status, '#64748b'];
        const Row = ({ k, v }) => <div style={{display:'flex',justifyContent:'space-between',gap:12,padding:'6px 0',borderBottom:'1px solid #f5f7fa',fontSize:12.5}}><span style={{color:'#64748b'}}>{k}</span><span style={{color:'#0f172a',fontWeight:600,textAlign:'right',wordBreak:'break-word'}}>{v}</span></div>;
        const Group = ({ title, children }) => <div style={{marginBottom:14}}><div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:4}}>{title}</div>{children}</div>;
        return (
          <div onClick={() => setCallDetail(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,0.5)',zIndex:1100,display:'flex',justifyContent:'flex-end'}}>
            <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth:440,background:'#fff',height:'100%',overflowY:'auto',boxShadow:'-12px 0 40px rgba(15,23,42,.25)',padding:'18px 20px'}}>
              <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:14}}>
                <div>
                  <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Call detail</div>
                  <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{r.tenant}</div>
                </div>
                <button onClick={() => setCallDetail(null)} style={{border:'none',background:'none',color:BRAND,fontWeight:700,cursor:'pointer',fontSize:13}}>Close ✕</button>
              </div>
              <Group title="Call">
                <Row k="Time" v={fmtT(r.started_at)} />
                <Row k="Direction" v={dirPill(r.direction)} />
                <Row k="From → To" v={`${r.from_number || '—'} → ${r.to_number || '—'}`} />
                <Row k="Outcome" v={r.outcome || '—'} />
                <Row k="Handled by" v={handlerPill(r.handled_by)} />
                <Row k="Meter" v={r.meter || '—'} />
                <Row k="Policy version" v={r.policy_version ?? '—'} />
                <Row k="Session ID" v={<span style={{fontFamily:'monospace',fontSize:12}}>{r.provider_session_id || '—'}</span>} />
              </Group>
              <Group title="Duration">
                <Row k="Call seconds" v={r.call_seconds} />
                <Row k="Connected seconds" v={r.connected_seconds} />
              </Group>
              <Group title="Customer billing">
                <Row k="Customer-billable minutes" v={fmtN(r.customer_billable_minutes, 2)} />
              </Group>
              <Group title="Provider">
                <Row k="Provider duration (s)" v={r.provider_duration_seconds ?? '—'} />
                <Row k="Provider-billable minutes" v={r.provider_billable_minutes ?? '—'} />
                <Row k="Provider cost" v={r.provider_amount ? `${r.provider_currency} ${r.provider_amount}` : '—'} />
                <Row k="Expected cost" v={r.expected_cost ?? '—'} />
              </Group>
              <Group title="Reconciliation">
                <Row k="Status" v={<span style={{color:rcolor,fontWeight:700}}>{rlabel}</span>} />
                {r.recon_note && <div style={{fontSize:12,color:'#64748b',marginTop:6,background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:6,padding:'7px 9px'}}>{r.recon_note}</div>}
              </Group>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => { setFilter({ tenant: r.tenant_id }); setCallDetail(null); }}>View all calls for {r.tenant}</button>
            </div>
          </div>
        );
      })()}

      {orgId && (() => {
        const L = { fontSize:12, fontWeight:700, color:'#64748b', marginBottom:8 };
        const X = { border:'none', background:'none', color:'#64748b', fontWeight:700, cursor:'pointer', fontSize:16, lineHeight:1 };
        const fmtDate = (t) => t ? new Date(t).toLocaleDateString() : '—';
        const emails = recipEdit.emails.split(',').map(s => s.trim()).filter(Boolean);
        const phones = recipEdit.phones.split(',').map(s => s.trim()).filter(Boolean);
        const emailOk = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
        const phoneOk = (v) => /^\+?\d[\d\s-]{6,}$/.test(v);
        const addEmail = () => { const v = recipAdd.email.trim(); if (!emailOk(v) || emails.includes(v)) return; setRecipEdit({ ...recipEdit, emails: [...emails, v].join(', ') }); setRecipAdd({ ...recipAdd, email: '' }); };
        const addPhone = () => { const v = recipAdd.phone.trim(); if (!phoneOk(v) || phones.includes(v)) return; setRecipEdit({ ...recipEdit, phones: [...phones, v].join(', ') }); setRecipAdd({ ...recipAdd, phone: '' }); };
        const chip = (val, onRemove) => <span key={val} style={{display:'inline-flex',alignItems:'center',gap:5,background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:6,padding:'3px 4px 3px 8px',fontSize:12,color:'#334155'}}>{val}<button onClick={onRemove} style={{border:'none',background:'none',cursor:'pointer',color:'#64748b',fontWeight:700,fontSize:12,lineHeight:1,padding:'0 2px'}}>✕</button></span>;
        const statLine = (k, v) => <div style={{display:'flex',justifyContent:'space-between'}}><span style={{color:'#64748b'}}>{k}</span><span style={{color:'#334155',fontWeight:600}}>{v}</span></div>;
        const statCell = (label, value, onClick, color) => (
          <button key={label} disabled={!onClick} onClick={onClick} style={{textAlign:'left',background:'#fff',border:'none',padding:'10px 12px',cursor:onClick ? 'pointer' : 'default'}}>
            <div style={{fontSize:16,fontWeight:700,color:color || '#0f172a'}}>{value}</div>
            <div style={{fontSize:12,color:'#64748b',marginTop:1}}>{label}{onClick ? ' →' : ''}</div>
          </button>
        );
        const sendDaily = () => { if (orgActionBusy) return; if (!window.confirm(`Send today's usage report to ${org.tenant}?\n(email + SMS + WhatsApp, live from the provider)`)) return; setOrgActionBusy('daily'); sendDailyReport(org.tenant_id); setTimeout(() => setOrgActionBusy(''), 3500); };
        const sendBillNow = () => { if (orgActionBusy) return; if (!window.confirm(`Send last month's voice bill to ${org.tenant}?`)) return; setOrgActionBusy('bill'); sendBill(org.tenant_id); setTimeout(() => setOrgActionBusy(''), 3500); };
        const twoCol = bp !== 'mobile' && (org?.meters?.length || 0) > 1;
        return (
          <div onClick={() => setOrgId(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,0.5)',zIndex:1000,display:'flex',justifyContent:'flex-end'}}>
            <div onClick={e => e.stopPropagation()} style={{width:'100%',maxWidth: bp === 'mobile' ? '100%' : 560,background:'#fff',height:'100%',overflowY:'auto',boxShadow:'-12px 0 40px rgba(15,23,42,.22)'}}>
            {!org ? (
              <div style={{padding:'18px 20px',display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,fontSize:13}}>
                <span style={{color:orgErr ? '#b91c1c' : '#64748b'}}>{orgErr || 'Loading organization…'}</span>
                <button onClick={() => setOrgId(null)} style={X}>✕</button>
              </div>
            ) : (<>
              <div style={{position:'sticky',top:0,background:'#fff',borderBottom:'1px solid #eef1f5',padding:'14px 20px',zIndex:2,display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:10}}>
                <div style={{minWidth:0}}>
                  <div style={{fontSize:15,fontWeight:700,color:'#0f172a',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{org.tenant}</div>
                  <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{org.plan?.name || 'No plan'} · {fmtDate(org.period.start)} – {fmtDate(org.period.end)}</div>
                </div>
                <button onClick={() => setOrgId(null)} style={X} aria-label="Close">✕</button>
              </div>

              <div style={{padding:'16px 20px',display:'flex',flexDirection:'column',gap:18}}>
                {/* Voice allowance */}
                <div>
                  <div style={L}>Voice allowance</div>
                  <div style={{display:'grid',gridTemplateColumns: twoCol ? '1fr 1fr' : '1fr',gap:12}}>
                    {org.meters.map(m => {
                      const pct = m.configured ? Math.min(100, Math.round(m.percent || 0)) : 0;
                      const barColor = m.exhausted ? '#dc2626' : (m.percent >= 80 ? '#d97706' : BRAND);
                      return (
                        <div key={m.meter} style={{border:'1px solid #e9edf3',borderRadius:8,padding:'12px 13px'}}>
                          <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>{m.meter}</div>
                          {m.configured ? (<>
                            <div style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:'3px 0 8px'}}>{fmtN(m.used, 0)} <span style={{fontSize:12,fontWeight:500,color:'#64748b'}}>/ {fmtN(m.limit, 0)} min</span></div>
                            <div style={{height:5,borderRadius:3,background:'#eef2f7',overflow:'hidden',marginBottom:9}}><div style={{height:'100%',width:`${pct}%`,background:barColor,borderRadius:3}}/></div>
                            <div style={{display:'flex',flexDirection:'column',gap:3,fontSize:12}}>
                              {statLine('Used', `${fmtN(m.used, 0)} min`)}
                              {statLine('Reserved', `${fmtN(m.reserved, 0)} min`)}
                              {statLine('Available', `${fmtN(m.remaining, 0)} min`)}
                              {statLine('Usage', `${fmtN(m.percent, 0)}%`)}
                            </div>
                          </>) : (
                            <div style={{marginTop:6,fontSize:12.5,color:'#64748b'}}>Not configured<div style={{fontSize:12,color:'#64748b',marginTop:2}}>No {m.meter} allowance on the {org.plan?.name || 'current'} plan.</div></div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Operational & financial */}
                <div>
                  <div style={L}>Operational &amp; financial</div>
                  <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:1,background:'#e9edf3',border:'1px solid #e9edf3',borderRadius:8,overflow:'hidden'}}>
                    {statCell('Calls in progress', org.active_calls)}
                    {statCell('Concurrency limit', org.concurrent_limit || 'No limit')}
                    {statCell('Provider cost', cost(org.provider.cost))}
                    {statCell('Reconciliation issues', org.recon_issues || 0, org.recon_issues ? () => { setFilter({ tenant: org.tenant_id, recon: 'issues' }); setOrgId(null); } : null, org.recon_issues ? '#b91c1c' : undefined)}
                  </div>
                </div>

                {/* Manage voice allowance */}
                <div>
                  <div style={L}>Manage voice allowance</div>
                  <div style={{border:'1px solid #e9edf3',borderRadius:8,padding:'12px 13px',display:'flex',flexDirection:'column',gap:10}}>
                    <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end'}}>
                      <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Direction
                        <select className="senda-input" style={{height:32,fontSize:13,minWidth:120}} value={adj.meter} onChange={e => setAdj({ ...adj, meter: e.target.value })}>{org.meters.map(m => <option key={m.meter} value={m.meter}>{m.meter}</option>)}</select>
                      </label>
                      <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Type
                        <div style={{display:'inline-flex',background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:7,padding:2}}>
                          {['add','deduct'].map(mode => (
                            <button key={mode} onClick={() => setAdj({ ...adj, mode })} style={{border:'none',borderRadius:5,padding:'5px 12px',fontSize:12,fontWeight:600,cursor:'pointer',textTransform:'capitalize',background: adj.mode === mode ? '#fff' : 'transparent',color: adj.mode === mode ? '#0f172a' : '#64748b',boxShadow: adj.mode === mode ? '0 1px 2px rgba(16,24,40,.08)' : 'none'}}>{mode}</button>
                          ))}
                        </div>
                      </label>
                      <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Minutes
                        <input className="senda-input" type="number" min="0" style={{height:32,width:90,fontSize:13}} value={adj.minutes} onChange={e => setAdj({ ...adj, minutes: e.target.value })} placeholder="50"/>
                      </label>
                    </div>
                    <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Reason (required)
                      <input className="senda-input" style={{height:32,fontSize:13}} value={adj.reason} maxLength={300} onChange={e => setAdj({ ...adj, reason: e.target.value })} placeholder="e.g. paid top-up, correction"/>
                    </label>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                      <label style={{fontSize:12,color:'#334155',display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
                        <input type="checkbox" checked={adj.notify} onChange={e => setAdj({ ...adj, notify: e.target.checked })}/>Notify the organization (when adding)
                      </label>
                      <button className="senda-btn senda-btn-sm" disabled={!adj.minutes || Number(adj.minutes) <= 0 || !adj.reason.trim()} onClick={saveAdjust}>Save adjustment</button>
                    </div>
                  </div>
                </div>

                {/* Recent notifications */}
                <div>
                  <div style={{...L,display:'flex',justifyContent:'space-between',alignItems:'center'}}>
                    <span>Recent notifications</span>
                    {org.notices.length > 0 && <button onClick={() => { setNoticeFilter({ tenant: org.tenant_id }); setOrgId(null); }} style={{border:'none',background:'none',color:BRAND,fontWeight:600,fontSize:12,cursor:'pointer',textTransform:'none',letterSpacing:0}}>View all →</button>}
                  </div>
                  {org.notices.length === 0 ? <div style={{fontSize:12.5,color:'#64748b'}}>No usage notifications yet.</div> : (
                    <table style={{width:'100%',borderCollapse:'collapse',fontSize:12}}>
                      <tbody>
                        {org.notices.slice(0, 4).map((n, i) => {
                          const sentCh = [n.emailed && 'Email', n.sms_sent && 'SMS', n.whatsapp_sent && 'WhatsApp'].filter(Boolean);
                          return (
                            <tr key={i} style={{borderTop: i ? '1px solid #f1f5f9' : 'none'}}>
                              <td style={{padding:'6px 8px 6px 0',color:'#64748b',whiteSpace:'nowrap'}}>{fmtT(n.at)}</td>
                              <td style={{padding:'6px 8px',color:'#334155'}}>{n.meter}</td>
                              <td style={{padding:'6px 8px',fontWeight:700,color: n.threshold >= 100 ? '#b91c1c' : n.threshold >= 90 ? '#b45309' : '#334155'}}>{n.threshold}%</td>
                              <td style={{padding:'6px 8px',color:'#64748b'}}>{sentCh.length ? sentCh.join(', ') : 'Dashboard'}</td>
                              <td style={{padding:'6px 0 6px 8px',textAlign:'right',fontWeight:600,color: sentCh.length ? '#15803d' : '#64748b'}}>{sentCh.length ? 'Sent' : 'Delivered'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>

                {/* Billing & notification recipients */}
                {org.notifications && (
                  <div>
                    <div style={L}>Billing &amp; notification recipients</div>
                    <div style={{fontSize:12,color:'#64748b',marginBottom:4}}>Email recipients</div>
                    <div style={{display:'flex',flexWrap:'wrap',gap:5,marginBottom:6}}>
                      {emails.length ? emails.map((e, i) => chip(e, () => setRecipEdit({ ...recipEdit, emails: emails.filter((_, j) => j !== i).join(', ') })))
                        : <span style={{fontSize:12,color:'#64748b'}}>Using owners/admins{org.notifications.account_emails?.length ? `: ${org.notifications.account_emails.join(', ')}` : ''}</span>}
                    </div>
                    <div style={{display:'flex',gap:6,marginBottom:12}}>
                      <input className="senda-input" style={{height:30,fontSize:12.5,flex:1}} placeholder="add email…" value={recipAdd.email} onChange={e => setRecipAdd({ ...recipAdd, email: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addEmail(); } }}/>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!emailOk(recipAdd.email.trim())} onClick={addEmail}>Add</button>
                    </div>
                    <div style={{fontSize:12,color:'#64748b',marginBottom:4}}>SMS / WhatsApp recipients</div>
                    <div style={{display:'flex',flexWrap:'wrap',gap:5,marginBottom:6}}>
                      {phones.length ? phones.map((p, i) => chip(p, () => setRecipEdit({ ...recipEdit, phones: phones.filter((_, j) => j !== i).join(', ') })))
                        : <span style={{fontSize:12,color:'#64748b'}}>Using owners/admins{org.notifications.account_phones?.length ? `: ${org.notifications.account_phones.join(', ')}` : ''}</span>}
                    </div>
                    <div style={{display:'flex',gap:6,marginBottom:10}}>
                      <input className="senda-input" style={{height:30,fontSize:12.5,flex:1}} placeholder="add phone (+255…)" value={recipAdd.phone} onChange={e => setRecipAdd({ ...recipAdd, phone: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addPhone(); } }}/>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!phoneOk(recipAdd.phone.trim())} onClick={addPhone}>Add</button>
                    </div>
                    <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                      <span style={{fontSize:12,color:'#64748b'}}>SMS sender: {org.notifications.bill_sms_sender_id || <i style={{color:'#b45309'}}>not set</i>} · WA template: {org.notifications.whatsapp_template || <i style={{color:'#b45309'}}>not set</i>}</span>
                      <button className="senda-btn senda-btn-sm" onClick={() => saveOrgRecipients(org.tenant_id)}>Save recipients</button>
                    </div>
                    {(org.notifications.extra_emails?.length > 0 || org.notifications.extra_phones?.length > 0) && (
                      <div style={{fontSize:12,color:'#64748b',marginTop:4}}>Global extras always added: {[...(org.notifications.extra_emails || []), ...(org.notifications.extra_phones || [])].join(', ')}</div>
                    )}
                    <div style={{fontSize:12,color:'#64748b',marginTop:2}}>Blank = the organization's owners/admins.</div>
                  </div>
                )}

                {/* Call failure alerts link */}
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,paddingTop:2}}>
                  <span style={{fontSize:12.5,color:'#64748b'}}>Forwarded-line / call-failure alerts</span>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setActive('voicealerts')}>Call Failure Alert Settings →</button>
                </div>

                {/* Organization actions */}
                <div>
                  <div style={L}>Organization actions</div>
                  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                    <button className="senda-btn senda-btn-sm" disabled={!!orgActionBusy} onClick={sendDaily}>{orgActionBusy === 'daily' ? 'Sending…' : "Send today's usage"}</button>
                    <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!!orgActionBusy} onClick={sendBillNow}>{orgActionBusy === 'bill' ? 'Sending…' : "Send last month's bill"}</button>
                  </div>
                </div>
              </div>
            </>)}
            </div>
          </div>
        );
      })()}

      <div style={{borderTop:'1px solid #e2e8f0',margin:'4px 0 16px',paddingTop:16,fontSize:12.5,fontWeight:700,color:'#0f172a',letterSpacing:'.01em',display:'flex',alignItems:'center',gap:8}}>
        Settings &amp; configuration
        <span style={{fontSize:12,fontWeight:400,color:'#64748b'}}>Alerts, daily reports, billing, requests and policies</span>
      </div>

      {cfg && (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:'14px 16px',marginBottom:14}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:10}}>
            <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Usage alerts</div>
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12.5,color:'#334155',cursor:'pointer'}}>
              <span style={{color:cfg.usage_emails_enabled ? '#15803d' : '#94a3b8',fontWeight:700}}>{cfg.usage_emails_enabled ? 'On' : 'Off'}</span>
              <input type="checkbox" checked={!!cfg.usage_emails_enabled} onChange={e => saveAlertCfg({ usage_emails_enabled: e.target.checked })}/>
            </label>
          </div>
          <p style={{fontSize:12.5,color:'#64748b',margin:'0 0 10px'}}>Sent to owners/admins (plus any extra recipients) when an org reaches a level. Uses the Monthly-billing sender &amp; template. Failed channels are retried automatically.</p>
          <div style={{display:'flex',gap:16,flexWrap:'wrap',marginBottom:12,opacity: cfg.usage_emails_enabled ? 1 : 0.5}}>
            <span style={{fontSize:12,fontWeight:600,color:'#64748b',alignSelf:'center'}}>Channels:</span>
            {[['usage_notify_email','Email'],['usage_notify_sms','SMS'],['usage_notify_whatsapp','WhatsApp']].map(([k, lbl]) => (
              <label key={k} style={{fontSize:12.5,color:'#334155',display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
                <input type="checkbox" disabled={!cfg.usage_emails_enabled} checked={cfg[k] !== false} onChange={e => saveAlertCfg({ [k]: e.target.checked })}/>{lbl}
              </label>
            ))}
          </div>
          <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3,maxWidth:260}}>Alert levels (%)
            <input className="senda-input" style={{height:34,fontSize:13}} defaultValue={(cfg.usage_alert_thresholds || [80,90,100]).join(', ')}
              onBlur={e => { const v = e.target.value; if (v.replace(/[\s,]/g,'') !== (cfg.usage_alert_thresholds||[80,90,100]).join('')) saveAlertCfg({ usage_alert_thresholds: v }); }}
              placeholder="80, 90, 100"/>
          </label>

          <div style={{marginTop:14,paddingTop:12,borderTop:'1px solid #f1f5f9'}}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',flexWrap:'wrap',gap:8,marginBottom:8}}>
              <div style={{fontSize:12.5,fontWeight:700,color:'#0f172a'}}>Message templates</div>
              <div style={{display:'inline-flex',background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:7,padding:2}}>
                {[80,90,100].map(lv => (
                  <button key={lv} onClick={() => setMsgLevel(lv)} style={{border:'none',borderRadius:5,padding:'4px 12px',fontSize:12,fontWeight:600,cursor:'pointer',background: msgLevel === lv ? '#fff' : 'transparent',color: msgLevel === lv ? '#0f172a' : '#64748b',boxShadow: msgLevel === lv ? '0 1px 2px rgba(16,24,40,.08)' : 'none'}}>{lv}%</button>
                ))}
              </div>
            </div>
            <div style={{fontSize:12,color:'#64748b',marginBottom:8}}>Write a natural, human message for the <b>{msgLevel}%</b> alert. Placeholders: <b>{'{org}'}</b> <b>{'{meter}'}</b> <b>{'{allocated}'}</b> <b>{'{used}'}</b> <b>{'{remaining}'}</b> <b>{'{percentage}'}</b>. Leave blank to use the default.</div>
            <label style={{fontSize:12,color:'#64748b',display:'block',marginBottom:3}}>Email message</label>
            <textarea key={'em' + msgLevel} className="senda-input" style={{width:'100%',minHeight:72,fontSize:13,padding:'7px 9px',resize:'vertical',marginBottom:10}} defaultValue={cfg['usage_msg_email_' + msgLevel] || ''}
              placeholder={"e.g. Hi {org}, you've used {percentage}% of your {meter} minutes ({used} of {allocated}). You have {remaining} minutes left."}
              onBlur={e => { const k = 'usage_msg_email_' + msgLevel; if ((e.target.value || '') !== (cfg[k] || '')) saveAlertCfg({ [k]: e.target.value }); }}/>
            <label style={{fontSize:12,color:'#64748b',display:'block',marginBottom:3}}>SMS / WhatsApp message</label>
            <textarea key={'sm' + msgLevel} className="senda-input" style={{width:'100%',minHeight:58,fontSize:13,padding:'7px 9px',resize:'vertical'}} defaultValue={cfg['usage_msg_sms_' + msgLevel] || ''}
              placeholder={"e.g. {org}: umetumia {percentage}% ya dakika zako za {meter}. Zimebaki {remaining}."}
              onBlur={e => { const k = 'usage_msg_sms_' + msgLevel; if ((e.target.value || '') !== (cfg[k] || '')) saveAlertCfg({ [k]: e.target.value }); }}/>
            <div style={{fontSize:12,color:'#64748b',marginTop:4}}>Saved per level. Already-sent messages keep the exact wording that went out (see “View” in the history).</div>
          </div>
        </div>
      )}

      {/* Usage notification history */}
      <div style={sectionCard}>
        <div style={sectionHead}>
          <div style={sectionTitle}>Usage notification history</div>
          <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
            <select className="senda-input" style={{...sel,minWidth:150}} value={noticeFilter.tenant || ''} onChange={e => setNoticeFilter(f => ({ ...f, tenant: e.target.value || undefined }))} aria-label="Organization">
              <option value="">All organizations</option>
              {orgPickList.map(o => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
            <select className="senda-input" style={sel} value={noticeFilter.meter || ''} onChange={e => setNoticeFilter(f => ({ ...f, meter: e.target.value || undefined }))} aria-label="Direction">
              <option value="">Any direction</option><option value="inbound">Inbound</option><option value="outbound">Outbound</option><option value="shared">Shared</option>
            </select>
            <select className="senda-input" style={sel} value={noticeFilter.threshold || ''} onChange={e => setNoticeFilter(f => ({ ...f, threshold: e.target.value || undefined }))} aria-label="Threshold">
              <option value="">Any level</option><option value="80">80%</option><option value="90">90%</option><option value="100">100%</option>
            </select>
            <select className="senda-input" style={sel} value={noticeFilter.status || ''} onChange={e => setNoticeFilter(f => ({ ...f, status: e.target.value || undefined }))} aria-label="Delivery status">
              <option value="">Any status</option><option value="failed">Has a failed channel</option><option value="delivered">All delivered</option>
            </select>
          </div>
        </div>
        <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr>
              <th style={th}>Organization</th><th style={th}>Level</th><th style={th}>Direction</th><th style={th}>Channels</th><th style={th}>Recipients</th><th style={th}>Time</th><th style={thR}>Tries</th><th style={thR}></th>
            </tr></thead>
            <tbody>
              {notices.results.length === 0 && <tr><td colSpan={8} style={{...td,color:'#64748b',textAlign:'center',padding:'20px'}}>No usage notifications yet.</td></tr>}
              {notices.results.map(n => {
                const chip = (ok, label, reason) => <span title={reason || (ok ? 'sent' : '')} style={{display:'inline-block',padding:'1px 6px',borderRadius:999,fontSize:12,fontWeight:700,marginRight:3,background: ok ? '#dcfce7' : '#fee2e2',color: ok ? '#166534' : '#b91c1c'}}>{label} {ok ? '✓' : '✗'}</span>;
                const anyFailed = !n.emailed || !n.sms_sent || !n.whatsapp_sent;
                return (
                  <tr key={n.id} style={{borderTop:'1px solid #f1f5f9'}}>
                    <td style={{...td,fontWeight:600,color:'#0f172a'}}>{n.tenant}</td>
                    <td style={td}><span style={{fontWeight:700,color: n.threshold >= 100 ? '#b91c1c' : n.threshold >= 90 ? '#b45309' : '#0f172a'}}>{n.threshold}%</span></td>
                    <td style={td}>{n.meter}</td>
                    <td style={td}>{chip(n.emailed, 'Email', n.email_reason)}{chip(n.sms_sent, 'SMS', n.sms_reason)}{chip(n.whatsapp_sent, 'WA', n.whatsapp_reason)}</td>
                    <td style={{...td,fontSize:12,color:'#64748b',maxWidth:220,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}} title={`${n.recipients_emails}${n.recipients_phones ? ' · ' + n.recipients_phones : ''}`}>{n.recipients_emails || n.recipients_phones || '—'}</td>
                    <td style={{...td,whiteSpace:'nowrap'}}>{fmtT(n.created_at)}</td>
                    <td style={tdR}>{n.delivery_attempts}</td>
                    <td style={{...tdR,whiteSpace:'nowrap'}}>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setNoticeView(n)}>View</button>
                      {anyFailed && <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={noticeBusy[n.id]} onClick={() => retryNotice(n.id)} style={{marginLeft:4}}>{noticeBusy[n.id] ? '…' : 'Retry'}</button>}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {notices.count > notices.results.length && <div style={{padding:'8px 15px',fontSize:12,color:'#64748b',borderTop:'1px solid #f1f5f9'}}>Showing {notices.results.length} of {notices.count} — narrow with the filters above.</div>}
      </div>

      {/* Sent-message viewer */}
      {noticeView && (
        <div onClick={() => setNoticeView(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,0.5)',zIndex:1100,display:'flex',alignItems:'flex-start',justifyContent:'center',padding:'6vh 16px',overflowY:'auto'}}>
          <div onClick={e => e.stopPropagation()} style={{background:'#fff',borderRadius:10,width:'100%',maxWidth:560,boxShadow:'0 24px 60px rgba(15,23,42,0.3)',overflow:'hidden'}}>
            <div style={{padding:'13px 16px',borderBottom:'1px solid #eef1f5',display:'flex',justifyContent:'space-between',alignItems:'center',gap:10}}>
              <div style={{fontSize:13.5,fontWeight:700,color:'#0f172a'}}>Message sent · {noticeView.tenant} · {noticeView.meter} {noticeView.threshold}%</div>
              <button onClick={() => setNoticeView(null)} style={{border:'none',background:'none',color:'#64748b',fontWeight:700,cursor:'pointer',fontSize:15}}>✕</button>
            </div>
            <div style={{padding:'14px 16px',display:'flex',flexDirection:'column',gap:14}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:5,display:'flex',gap:6,alignItems:'center'}}>Email <span style={{fontWeight:600,color: noticeView.emailed ? '#15803d' : '#b91c1c'}}>{noticeView.emailed ? 'sent ✓' : 'not sent'}</span></div>
                <pre style={{whiteSpace:'pre-wrap',fontFamily:'inherit',fontSize:12.5,color:'#334155',background:'#f8fafc',border:'1px solid #eef1f5',borderRadius:8,padding:'10px 12px',margin:0}}>{noticeView.email_body || '—'}</pre>
              </div>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:5,display:'flex',gap:6,alignItems:'center'}}>SMS / WhatsApp <span style={{fontWeight:600,color: (noticeView.sms_sent || noticeView.whatsapp_sent) ? '#15803d' : '#b91c1c'}}>{noticeView.sms_sent || noticeView.whatsapp_sent ? 'sent ✓' : 'not sent'}</span></div>
                <pre style={{whiteSpace:'pre-wrap',fontFamily:'inherit',fontSize:12.5,color:'#334155',background:'#f8fafc',border:'1px solid #eef1f5',borderRadius:8,padding:'10px 12px',margin:0}}>{noticeView.sms_body || '—'}</pre>
              </div>
              <div style={{fontSize:12,color:'#64748b'}}>To change the wording for future alerts, edit the {noticeView.threshold}% template in Usage alerts above.</div>
            </div>
          </div>
        </div>
      )}

      {cfg && (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'14px 16px',marginBottom:14}}>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:8}}>
            <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Daily usage report</div>
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12.5,color:'#334155',cursor:'pointer'}}>
              <span style={{color:cfg.daily_report_enabled ? '#15803d' : '#94a3b8',fontWeight:700}}>{cfg.daily_report_enabled ? 'Auto: On' : 'Auto: Off'}</span>
              <input type="checkbox" checked={!!cfg.daily_report_enabled} onChange={e => saveAlertCfg({ daily_report_enabled: e.target.checked })}/>
            </label>
          </div>
          <p style={{fontSize:12.5,color:'#64748b',margin:'0 0 8px'}}>A “minutes used today” summary by email + SMS + WhatsApp. Auto = every evening; or send now from an org’s panel.</p>
          <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Message (optional — blank = default)
            <textarea className="senda-input" style={{fontSize:13,minHeight:56,padding:'6px 8px',resize:'vertical'}} defaultValue={cfg.daily_report_message || ''}
              onBlur={e => { if ((e.target.value || '') !== (cfg.daily_report_message || '')) saveAlertCfg({ daily_report_message: e.target.value }); }}
              placeholder="SENDA: Leo {date} umetumia dakika {total} za simu ({inbound} kupokea, {outbound} kupiga). Asante."/>
          </label>
          <div style={{fontSize:12,color:'#64748b',marginTop:3}}>Variables: <b>{'{org}'}</b> <b>{'{date}'}</b> <b>{'{total}'}</b> <b>{'{inbound}'}</b> <b>{'{outbound}'}</b> — replaced per org when sent.</div>
        </div>
      )}

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'12px 16px',marginBottom:14}}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Monthly voice billing</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 8px'}}>PDF email + SMS — monthly or on demand.</p>
        {billCfg && (
          <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end',marginBottom:10}}>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Charge by
              <select className="senda-input" style={{height:34,fontSize:13,minWidth:220}} value={billCfg.billing_basis || 'provider'} onChange={e => setBillCfg({ ...billCfg, billing_basis: e.target.value })}>
                <option value="provider">Provider's actual cost (+ markup)</option>
                <option value="rate">My per-minute price</option>
              </select>
            </label>
            {(billCfg.billing_basis || 'provider') === 'provider'
              ? numInput(billCfg, setBillCfg, 'billing_markup_percent', 'Markup % on provider cost')
              : null}
          </div>
        )}
        {billCfg && (billCfg.billing_basis || 'provider') === 'provider' && (
          <div style={{background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:8,padding:'6px 10px',marginBottom:8,fontSize:12,color:'#1e40af'}}>Bills use what <b>Africa's Talking</b> actually charged for each org's calls{Number(billCfg.billing_markup_percent) > 0 ? <>, plus <b>{billCfg.billing_markup_percent}%</b></> : ' (no markup)'}. No per-minute price needed.</div>
        )}
        {billCfg && (billCfg.billing_basis || 'provider') === 'rate' && (Number(billCfg.customer_rate_inbound) === 0 && Number(billCfg.customer_rate_outbound) === 0) && (
          <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:8,padding:'6px 10px',marginBottom:8,fontSize:12,color:'#92400e'}}>Both rates are <b>0</b> — bills will total {billCfg.billing_currency || 'TZS'} 0. Set a price, or switch to <b>Provider's actual cost</b> above.</div>
        )}
        {billCfg && (
          <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end',marginBottom:10}}>
            {(billCfg.billing_basis || 'provider') === 'rate' ? numInput(billCfg, setBillCfg, 'customer_rate_inbound', `Incoming price (${billCfg.billing_currency || 'TZS'} / min)`) : null}
            {(billCfg.billing_basis || 'provider') === 'rate' ? numInput(billCfg, setBillCfg, 'customer_rate_outbound', `Outgoing price (${billCfg.billing_currency || 'TZS'} / min)`) : null}
            {numInput(billCfg, setBillCfg, 'billing_currency', 'Currency', 'TZS')}
            {numInput(billCfg, setBillCfg, 'billing_sms_sender_id', 'SMS sender ID (for all alerts)')}
            {numInput(billCfg, setBillCfg, 'billing_day', 'Auto bill day (1–28)')}
            {numInput(billCfg, setBillCfg, 'notify_wa_template', 'WhatsApp template')}
            {numInput(billCfg, setBillCfg, 'notify_wa_language', 'WA language', 'en')}
            <label style={{fontSize:12,color:'#334155',display:'flex',alignItems:'center',gap:6}}><input type="checkbox" checked={!!billCfg.billing_auto_enabled} onChange={e => setBillCfg({ ...billCfg, billing_auto_enabled: e.target.checked })}/>Send automatically each month</label>
            <button className="senda-btn senda-btn-sm" onClick={saveBilling}>Save</button>
          </div>
        )}
        {billCfg && (
          <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end',marginBottom:10}}>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2,flex:1,minWidth:260}}>Also email these (extra recipients, comma-separated)
              <input className="senda-input" style={{height:32,fontSize:13}} placeholder="ops@yourco.com, finance@yourco.com" value={billCfg.minute_grant_extra_emails || ''} onChange={e => setBillCfg({ ...billCfg, minute_grant_extra_emails: e.target.value })}/>
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2,flex:1,minWidth:260}}>Also SMS / WhatsApp these numbers (comma-separated)
              <input className="senda-input" style={{height:32,fontSize:13}} placeholder="+255712345678, +255765432109" value={billCfg.minute_grant_sms_extra_numbers || ''} onChange={e => setBillCfg({ ...billCfg, minute_grant_sms_extra_numbers: e.target.value })}/>
            </label>
            <button className="senda-btn senda-btn-sm" onClick={saveBilling}>Save recipients</button>
          </div>
        )}
        <p style={{fontSize:12,color:'#64748b',margin:'0 0 8px'}}>Recipients: each org's owners/admins + the extras above. Open an org to see or edit its exact recipients. WhatsApp needs an approved template (body = {'{{1}}'}).</p>
        {bills.length === 0
          ? <div style={{fontSize:12.5,color:'#64748b'}}>No bills yet. Use an organization's "Send bill" button, or turn on automatic monthly billing above.</div>
          : (
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr style={{background:'#f8fafc'}}><th style={th}>Number</th><th style={th}>Organization</th><th style={th}>Period</th><th style={th}>In / out min</th><th style={th}>Amount</th><th style={th}>Status</th><th style={th}>Sent</th><th style={th}></th></tr></thead>
              <tbody>
                {bills.map(b => (
                  <tr key={b.id} style={{borderTop:'1px solid #f1f5f9'}}>
                    <td style={td}>{b.number}</td><td style={td}>{b.tenant}</td><td style={td}>{b.period}</td>
                    <td style={td}>{fmtN(b.inbound_minutes)} / {fmtN(b.outbound_minutes)}</td>
                    <td style={td}><b>{b.currency} {b.amount}</b></td>
                    <td style={{...td,fontWeight:700,color:b.status === 'paid' ? '#15803d' : b.status === 'sent' ? '#0f172a' : '#64748b'}}>{b.status}</td>
                    <td style={td}>{b.emailed ? '✉' : ''}{b.sms_sent ? ' ✆' : ''}</td>
                    <td style={{...td,whiteSpace:'nowrap'}}>
                      {b.status !== 'paid'
                        ? <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => markBillPaid(b.id, true)}>Mark paid</button>
                        : <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => markBillPaid(b.id, false)}>Unpaid</button>}
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => sendBill(b.tenant_id, true)}>Resend</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:'12px 16px',marginBottom:14}}>
        <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Requests for more minutes</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 8px'}}>Approving adds the minutes. Confirm payment first.</p>
        {requests.length === 0 && <div style={{fontSize:12.5,color:'#64748b'}}>No additional minute requests.</div>}
        {requests.map(r => (
          <div key={r.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap',border:'1px solid #e2e8f0',borderRadius:8,padding:'6px 10px',marginBottom:4,fontSize:12.5}}>
            <span><b>{r.tenant}</b> asks for <b>{r.minutes}</b> {r.meter} minutes · {fmtT(r.created_at)} · {r.requested_by}{r.note ? ` · “${r.note}”` : ''}
              <b style={{marginLeft:8,color:r.status === 'approved' ? '#15803d' : (r.status === 'declined' ? '#b91c1c' : '#b45309')}}>{r.status}{r.status === 'approved' ? ` (+${r.granted_minutes})` : ''}</b></span>
            {r.status === 'pending' && (
              <span style={{display:'flex',gap:6,alignItems:'center'}}>
                <input className="senda-input" style={{height:30,width:90,fontSize:12}} value={grant[r.id] ?? r.minutes} onChange={e => setGrant({ ...grant, [r.id]: e.target.value })}/>
                <button className="senda-btn senda-btn-sm" onClick={() => answerRequest(r, 'approve')}>Approve</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => answerRequest(r, 'decline')}>Decline</button>
              </span>
            )}
          </div>
        ))}
      </div>

    </div>
  );
}

export default VoiceUsageTab;
