import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, RefreshCw, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { AppContext, BRAND, ErrorState, LoadingState, adminFetch } from '../core';

// ─── SMS Logs - Textify ─────────────────────────────────────────────────────
// Backed by /api/admin/v1/sms-logs/textify (+ /export, /<id>/refresh,
// /refresh-pending). Mirrors Textify's own portal table.
const TEXTIFY_STATUSES = [
  { key:'delivered',         label:'Delivered',         color:'#16a34a', bg:'#dcfce7' },
  { key:'operator_rejected', label:'Operator Rejected', color:'#be123c', bg:'#ffe4e6' },
  { key:'failed',            label:'Failed',            color:'#dc2626', bg:'#fee2e2' },
  { key:'undelivered',       label:'Undelivered',       color:'#ea580c', bg:'#ffedd5' },
  { key:'sent',              label:'Sent',              color:'#0A5CDB', bg:'#dbeafe' },
  { key:'pending',           label:'Pending',           color:'#64748b', bg:'#f1f5f9' },
  { key:'queued',            label:'Queued',            color:'#64748b', bg:'#f1f5f9' },
  { key:'scheduled',         label:'Scheduled',         color:'#64748b', bg:'#f1f5f9' },
];

const TEXTIFY_STATUS_MAP = Object.fromEntries(TEXTIFY_STATUSES.map(s => [s.key, s]));

const TEXTIFY_TZ = 'Africa/Dar_es_Salaam';

function textifyShortTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  const p = new Intl.DateTimeFormat('en-GB', { timeZone:TEXTIFY_TZ, day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit', hour12:false }).formatToParts(d);
  const g = t => (p.find(x => x.type === t) || {}).value || '';
  return `${g('day')} ${g('month')} ${g('hour')}:${g('minute')}`;
}

function textifyFullTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (isNaN(d)) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone:TEXTIFY_TZ, dateStyle:'medium', timeStyle:'medium', hour12:false }).format(d) + ' EAT';
}

function TextifyStatusBadge({ row }) {
  const s = TEXTIFY_STATUS_MAP[row.status] || { label: row.status_label || row.status || '—', color:'#64748b', bg:'#f1f5f9' };
  const rejected = row.status === 'operator_rejected';
  return (
    <span style={{
      display:'inline-block', fontSize:rejected ? 12 : 11, fontWeight:rejected ? 800 : 700, padding:rejected ? '3px 10px' : '2px 9px',
      borderRadius:999, background:s.bg, color:s.color, whiteSpace:'nowrap',
      border:rejected ? `1.5px solid ${s.color}` : '1px solid transparent',
    }}>{row.status_label || s.label}</span>
  );
}

// Textify's own raw status words (live view cards).
const TEXTIFY_LIVE_STATUSES = [
  { key:'delivered',         label:'Delivered',         color:'#16a34a', bg:'#dcfce7' },
  { key:'sent',              label:'Sent',              color:'#0A5CDB', bg:'#dbeafe' },
  { key:'sending',           label:'Sending',           color:'#0891b2', bg:'#cffafe' },
  { key:'processing',        label:'Processing',        color:'#7c3aed', bg:'#ede9fe' },
  { key:'processing_status', label:'Processing status', color:'#7c3aed', bg:'#ede9fe' },
  { key:'scheduled',         label:'Scheduled',         color:'#64748b', bg:'#f1f5f9' },
  { key:'undelivered',       label:'Undelivered',       color:'#ea580c', bg:'#ffedd5' },
  { key:'failed',            label:'Failed',            color:'#dc2626', bg:'#fee2e2' },
];

function textifyHm(iso) {
  const d = iso ? new Date(iso) : null;
  if (!d || isNaN(d)) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone:TEXTIFY_TZ, hour:'2-digit', minute:'2-digit', hour12:false }).format(d);
}

function SmsLogsTextifyLive() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [search, setSearch]       = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusF, setStatusF]     = useState('');
  const [providerId, setProviderId] = useState('');
  const [page, setPage]           = useState(1);
  const [limit, setLimit]         = useState(50);
  const [data, setData]           = useState({ results:[], total:0, total_pages:1, providers:[] });
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [summary, setSummary]     = useState(null);
  const [sumLoading, setSumLoading] = useState(true);
  const [sumError, setSumError]   = useState(null);
  const [detail, setDetail]       = useState(null);
  const listAbort = useRef(null);
  const sumAbort = useRef(null);
  const listReq = useRef(0);
  const sumReq = useRef(0);

  useEffect(() => () => {
    if (listAbort.current) listAbort.current.abort();
    if (sumAbort.current) sumAbort.current.abort();
  }, []);

  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [search]);

  const fetchList = useCallback(() => {
    const id = ++listReq.current;
    if (listAbort.current) listAbort.current.abort();
    const ctrl = new AbortController();
    listAbort.current = ctrl;
    setLoading(true); setError(null);
    const qs = new URLSearchParams();
    if (providerId) qs.set('provider_id', providerId);
    if (statusF) qs.set('status', statusF);
    if (debounced.trim()) qs.set('search', debounced.trim());
    qs.set('page', String(page)); qs.set('limit', String(limit));
    adminFetch(`/api/admin/v1/sms-logs/textify/live?${qs.toString()}`, { signal: ctrl.signal }, onLogout)
      .then(res => {
        if (id !== listReq.current) return;
        if (res.success) {
          const d = res.data || {};
          setData({ results: d.results || [], total: d.total || 0, total_pages: d.total_pages || 1, providers: d.providers || [] });
          if (d.page && d.page !== page) setPage(d.page);
        } else setError(res.error?.message || 'Failed to load Textify live messages.');
      })
      .catch(e => { if (id === listReq.current && !(e && e.name === 'AbortError')) setError(e.message || 'Network error'); })
      .finally(() => { if (id === listReq.current) setLoading(false); });
  }, [providerId, statusF, debounced, page, limit, onLogout]);

  const fetchSummary = useCallback(() => {
    const id = ++sumReq.current;
    if (sumAbort.current) sumAbort.current.abort();
    const ctrl = new AbortController();
    sumAbort.current = ctrl;
    setSumLoading(true); setSumError(null);
    const qs = providerId ? `?provider_id=${encodeURIComponent(providerId)}` : '';
    adminFetch(`/api/admin/v1/sms-logs/textify/live/summary${qs}`, { signal: ctrl.signal }, onLogout)
      .then(res => {
        if (id !== sumReq.current) return;
        if (res.success) setSummary(res.data || null);
        else setSumError(res.error?.message || 'Failed to load Textify summary.');
      })
      .catch(e => { if (id === sumReq.current && !(e && e.name === 'AbortError')) setSumError(e.message || 'Network error'); })
      .finally(() => { if (id === sumReq.current) setSumLoading(false); });
  }, [providerId, onLogout]);

  const [rej, setRej] = useState(null);
  const [rejLoading, setRejLoading] = useState(true);
  const [rejError, setRejError] = useState(null);
  const rejReq = useRef(0);
  const fetchRejected = useCallback(() => {
    const id = ++rejReq.current;
    setRejLoading(true); setRejError(null);
    const qs = providerId ? `?provider_id=${encodeURIComponent(providerId)}` : '';
    adminFetch(`/api/admin/v1/sms-logs/textify/live/rejected${qs}`, {}, onLogout)
      .then(res => {
        if (id !== rejReq.current) return;
        if (res.success) setRej(res.data || null);
        else setRejError(res.error?.message || 'Could not count rejected messages.');
      })
      .catch(e => { if (id === rejReq.current) setRejError(e.message || 'Network error'); })
      .finally(() => { if (id === rejReq.current) setRejLoading(false); });
  }, [providerId, onLogout]);

  useEffect(() => { fetchList(); }, [fetchList]);
  useEffect(() => { fetchSummary(); }, [fetchSummary]);
  useEffect(() => { fetchRejected(); }, [fetchRejected]);

  const copy = (text, label) => {
    if (!text) return;
    try { navigator.clipboard.writeText(String(text)); showToast?.(`${label || 'Copied'} copied`, 'success'); }
    catch { showToast?.('Could not copy', 'error'); }
  };
  const toggleStatus = (key) => { setStatusF(s => (s === key ? '' : key)); setPage(1); };
  const clearFilters = () => { setSearch(''); setDebounced(''); setStatusF(''); setPage(1); };

  const rows = data.results;
  const total = data.total || 0;
  const pages = Math.max(1, data.total_pages || Math.ceil(total / limit));
  const startIdx = total === 0 ? 0 : (page - 1) * limit + 1;
  const endIdx = Math.min(total, startIdx + rows.length - 1);
  const by = (summary && summary.by_status) || {};
  const sumTotal = (summary && summary.total) || 0;
  const errFor = (key) => {
    const e = ((summary && summary.errors) || []).find(x => x.status === key);
    return e ? e.error : '';
  };
  const lbl = { fontSize:12, fontWeight:700, color:'#475569', display:'block', marginBottom:4 };
  const inp = { height:38, fontSize:13 };
  const hasFilters = !!(debounced || statusF);

  const detailRows = detail ? [
    ['Sender name', detail.sender_name || '—'],
    ['Receiver', detail.receiver || '—', 'mono', detail.receiver],
    ['Contact', detail.contact_name || '—'],
    ['Characters', detail.characters ?? '—'],
    ['SMS count', detail.sms_count ?? '—'],
    ['Created', textifyFullTime(detail.created_at)],
    ['Scheduled for', detail.is_scheduled ? textifyFullTime(detail.scheduled_date) : '—'],
    ['Textify status', detail.textify_status || '—', 'mono'],
    ['Reason', detail.reason || '—'],
    ['Textify message ID', detail.textify_message_id || '—', 'mono', detail.textify_message_id],
  ] : [];

  return (
    <div>
      {/* Raw Textify status cards */}
      <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:10,flexWrap:'wrap'}}>
        <span style={{fontSize:12,color:'#64748b'}}>
          {sumLoading ? 'Loading counts…' : summary ? `As of ${textifyHm(summary.fetched_at)} (Dar es Salaam)` : ''}
        </span>
        <button className="senda-btn senda-btn-sm" onClick={()=>{ fetchSummary(); fetchList(); fetchRejected(); }} disabled={sumLoading || loading}
          style={{height:30,background:BRAND,color:'#fff',border:'none',display:'inline-flex',alignItems:'center',gap:6}}>
          <RefreshCw size={13} strokeWidth={2.2}/> Refresh
        </button>
        {sumError && <span style={{fontSize:12,color:'#dc2626'}}>{sumError}</span>}
      </div>
      <div style={{display:'flex',gap:10,marginBottom:16,flexWrap:'wrap'}}>
        <div className="senda-card" style={{padding:'10px 14px',flex:'1 1 120px',minWidth:120}}>
          <p style={{fontSize:12,color:'#64748b',margin:0,fontWeight:600}}>Total</p>
          <p style={{fontSize:20,fontWeight:700,color:'#0f172a',margin:'2px 0 0'}}>{sumLoading && !summary ? '…' : sumTotal.toLocaleString()}</p>
        </div>
        {TEXTIFY_LIVE_STATUSES.map(s => {
          const n = by[s.key];
          const isNull = n == null;
          const active = statusF === s.key;
          const err = isNull ? errFor(s.key) : '';
          return (
            <button key={s.key} type="button" onClick={()=>toggleStatus(s.key)} className="senda-card"
              title={isNull ? (err || 'Count unavailable') : (active ? 'Click to clear this filter' : `Show only ${s.label}`)}
              style={{padding:'10px 14px',flex:'1 1 120px',minWidth:120,textAlign:'left',cursor:'pointer',
                border: active ? `2px solid ${s.color}` : '1px solid #e2e8f0',
                background: active ? s.bg : '#fff', opacity: statusF && !active ? .6 : 1}}>
              <p style={{fontSize:12,color:s.color,margin:0,fontWeight:700}}>{s.label}</p>
              <p style={{fontSize:20,fontWeight:700,color:s.color,margin:'2px 0 0'}}>
                {isNull ? (sumLoading ? '…' : '—') : n.toLocaleString()}
                {!isNull && <span style={{fontSize:12,fontWeight:600,color:'#64748b',marginLeft:6}}>{sumTotal > 0 ? `${((n / sumTotal) * 100).toFixed(1)}%` : '0%'}</span>}
              </p>
            </button>
          );
        })}
        <div className="senda-card" style={{padding:'10px 14px',flex:'1 1 150px',minWidth:150,border:'1px solid #fecdd3',background:'#fff1f2'}}
          title="Textify cannot filter by reason, so these are counted from its failed + undelivered messages. Included in Failed/Undelivered above.">
          <p style={{fontSize:12,color:'#be123c',margin:0,fontWeight:700}}>Operator Rejected</p>
          <p style={{fontSize:20,fontWeight:700,color:'#be123c',margin:'2px 0 0'}}>
            {rejLoading && !rej ? '…' : rej ? `${rej.complete ? '' : '≥ '}${(rej.rejected || 0).toLocaleString()}` : '—'}
            {rej && rej.of > 0 && <span style={{fontSize:12,fontWeight:600,color:'#64748b',marginLeft:6}}>{`${((rej.rejected / (sumTotal || rej.of)) * 100).toFixed(1)}%`}</span>}
          </p>
          {rej && !rej.complete && <p style={{fontSize:12,color:'#9f1239',margin:'2px 0 0'}}>checked {rej.scanned.toLocaleString()} of {rej.of.toLocaleString()} · <a onClick={fetchRejected} style={{cursor:'pointer',textDecoration:'underline'}}>retry</a></p>}
          {rejError && <p style={{fontSize:12,color:'#dc2626',margin:'2px 0 0'}}>{rejError}</p>}
          {rej && rej.error && <p style={{fontSize:12,color:'#dc2626',margin:'2px 0 0'}}>{rej.error}</p>}
          {rej && (rej.reasons || []).length > 0 && (
            <details style={{marginTop:4}}>
              <summary style={{fontSize:12,color:'#9f1239',cursor:'pointer'}}>What Textify reports (status | reason)</summary>
              <div style={{fontSize:12,color:'#475569',marginTop:4}}>
                {rej.reasons.map(r => <div key={r.label}><b>{r.count.toLocaleString()}</b> · {r.label}</div>)}
              </div>
            </details>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="senda-card" style={{padding:16, marginBottom:16}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:10,alignItems:'end'}}>
          <div>
            <label style={lbl}>Search</label>
            <input className="senda-input" placeholder="Number, text, sender" value={search} onChange={e=>setSearch(e.target.value)} style={inp}/>
          </div>
          {data.providers.length > 1 && (
            <div>
              <label style={lbl}>Provider</label>
              <select className="senda-input" value={providerId} onChange={e=>{ setProviderId(e.target.value); setPage(1); }} style={inp}>
                <option value="">Default provider</option>
                {data.providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
          )}
          <div style={{display:'flex',gap:8,alignItems:'center'}}>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={clearFilters} style={{height:36}}>Clear filters</button>
            {statusF && <span style={{fontSize:12,color:'#475569'}}>Status: <b>{statusF}</b></span>}
          </div>
        </div>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchList}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflow:'auto',maxHeight:'70vh'}}>
            <table className="senda-table" style={{minWidth:900,fontSize:13}}>
              <thead>
                <tr>
                  {['#','Sender name','Receiver','SMS text','Chars','SMS','Status','Created'].map(h => (
                    <th key={h} style={{position:'sticky',top:0,zIndex:2,background:'#f8fafc',whiteSpace:'nowrap'}}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r, i) => (
                  <tr key={r.id} onClick={()=>setDetail(r)}
                    onMouseEnter={e=>{ e.currentTarget.style.background = '#eff6ff'; }}
                    onMouseLeave={e=>{ e.currentTarget.style.background = i % 2 ? '#f8fafc' : '#fff'; }}
                    style={{cursor:'pointer',background: i % 2 ? '#f8fafc' : '#fff'}}>
                    <td style={{color:'#64748b',fontSize:12}}>{startIdx + i}</td>
                    <td style={{fontWeight:600,color:'#0f172a',whiteSpace:'nowrap'}}>{r.sender_name || '—'}</td>
                    <td style={{fontFamily:'monospace',whiteSpace:'nowrap'}}>
                      <span title="Click to copy" onClick={e=>{ e.stopPropagation(); copy(r.receiver, 'Number'); }} style={{cursor:'copy'}}>{r.receiver || '—'}</span>
                    </td>
                    <td style={{color:'#475569',maxWidth:320}}>
                      <span style={{display:'inline-flex',alignItems:'center',gap:6}}>
                        <span>{(r.message || '').length > 60 ? `${r.message.slice(0, 60)}…` : (r.message || '—')}</span>
                        <Eye size={13} color="#94a3b8" style={{flexShrink:0}}/>
                      </span>
                    </td>
                    <td style={{textAlign:'right'}}>{r.characters ?? '—'}</td>
                    <td style={{textAlign:'right'}}>{r.sms_count ?? '—'}</td>
                    <td style={{minWidth:130}}>
                      <TextifyStatusBadge row={r}/>
                      {r.reason && <div style={{fontSize:12,color:'#64748b',marginTop:3,maxWidth:200}}>{r.reason}</div>}
                    </td>
                    <td style={{whiteSpace:'nowrap',color:'#64748b'}} title={textifyFullTime(r.created_at)}>{textifyShortTime(r.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <div style={{padding:'40px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>
                <div style={{marginBottom:10}}>No messages found in Textify{hasFilters ? ' for these filters' : ''}.</div>
                {hasFilters && <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={clearFilters}>Clear filters</button>}
              </div>
            )}
          </div>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
            <span style={{fontSize:12,color:'#64748b'}}>Showing {startIdx.toLocaleString()}-{endIdx.toLocaleString()} of {total.toLocaleString()}</span>
            <div style={{display:'flex',gap:8,alignItems:'center'}}>
              <select className="senda-input" value={limit} onChange={e=>{ setLimit(Number(e.target.value)); setPage(1); }} style={{height:30,fontSize:12,width:90}}>
                {[25,50,100,200].map(n => <option key={n} value={n}>{n} / page</option>)}
              </select>
              <span style={{fontSize:12,color:'#64748b'}}>Page {page} of {pages}</span>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} style={{opacity:page<=1?.4:1}}>← Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page>=pages} onClick={()=>setPage(p=>p+1)} style={{opacity:page>=pages?.4:1}}>Next →</button>
            </div>
          </div>
        </div>
      )}

      {detail && createPortal(
        <div onClick={()=>setDetail(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(560px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>SMS detail (live)</h3>
                <TextifyStatusBadge row={detail}/>
              </div>
              <button className="senda-btn senda-btn-sm" onClick={()=>setDetail(null)} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'18px 20px'}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:6}}>
                <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Message</div>
                <button type="button" onClick={()=>copy(detail.message, 'Message')} style={{border:'none',background:'none',color:BRAND,cursor:'pointer',fontSize:12,fontWeight:700,padding:0}}>Copy</button>
              </div>
              <div style={{fontSize:13,color:'#0f172a',lineHeight:1.6,whiteSpace:'pre-wrap',wordBreak:'break-word',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',marginBottom:16}}>{detail.message || '—'}</div>
              <div style={{display:'grid',gridTemplateColumns:'auto 1fr',gap:'8px 16px',fontSize:13}}>
                {detailRows.map(([k, v, mono, copyVal]) => (
                  <React.Fragment key={k}>
                    <span style={{color:'#64748b'}}>{k}</span>
                    <span style={{color:'#0f172a',fontFamily:mono ? 'monospace' : undefined,wordBreak:'break-all',display:'inline-flex',gap:8,alignItems:'center'}}>
                      {v}
                      {copyVal ? <button type="button" onClick={()=>copy(copyVal, k)} style={{border:'none',background:'none',color:BRAND,cursor:'pointer',fontSize:12,fontWeight:700,padding:0}}>Copy</button> : null}
                    </span>
                  </React.Fragment>
                ))}
              </div>
            </div>
          </div>
        </div>, document.body)}
    </div>
  );
}

export function SmsLogsTextifyTab() {
  return (
    <div className="senda-fade-in">
      <p style={{fontSize:12,color:'#64748b',margin:'0 0 14px'}}>
        Read straight from Textify's own list, the same numbers as Textify's portal, including messages sent outside SENDA.
      </p>
      <SmsLogsTextifyLive/>
    </div>
  );
}

export default SmsLogsTextifyTab;
