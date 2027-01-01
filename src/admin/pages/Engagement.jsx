import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, Mail, MessageSquare, Send, Tag, UserCheck, UserX, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  AMBER, AppContext, BRAND, ErrorState, FIELD_LABEL, GREEN, LoadingState, ORANGE, RED, Spinner, VIOLET, adminFetch,
  downloadEngagementCsv,
  smsSegments,
} from '../core';

// ─── Engagement Tab ──────────────────────────────────────────────────────────
// Three outreach dashboards backed by /api/admin/v1/engagement/*:
//   • Approved Senders (payment intelligence + intent tracking)
//   • Active Users (happy customers, sorted by spend)
//   • Inactive Users (registered but never engaged)
// Each row has an inline note editor that PUTs to the server-side notes endpoint.

// Normalize the wide range of envelopes the admin API might send back —
// DRF paginated ({count, results}), DRF wrapped ({success, data: {count, results}}),
// bare arrays, bare {items: []}, etc. — into a single shape:
//   { ok, count, items, pageSummary, error }
// The views consume those four fields directly, no further branching needed.
function unwrapEngagementResponse(res) {
  if (typeof console !== 'undefined' && console.debug) console.debug('[engagement] raw response:', res);
  if (res == null) return { ok: false, count: 0, items: [], pageSummary: {}, meta: null, hasNext: false, error: 'Empty response.' };

  // Explicit failure
  if (typeof res === 'object' && res.success === false) {
    return { ok: false, count: 0, items: [], pageSummary: {}, meta: null, hasNext: false,
      error: res.error?.message || res.error || res.message || 'Request failed.' };
  }

  // Walk through possible payload locations.
  // 1) wrapped: { success: true, data: <payload> }
  // 2) raw DRF: payload at top level
  // 3) bare array: top level is the items array
  const tryRoots = [];
  if (Array.isArray(res)) tryRoots.push({ items: res });
  if (typeof res === 'object') {
    tryRoots.push(res);
    if (res.data) tryRoots.push(res.data);
    if (res.results && typeof res.results === 'object' && !Array.isArray(res.results)) tryRoots.push(res.results);
  }

  let items = null;
  let pageSummary = {};
  let count = null;
  let meta = null;
  let hasNext = null;
  for (const root of tryRoots) {
    if (!root || typeof root !== 'object') continue;
    // count may live at root.count (DRF default) OR at root.meta.total / root.meta.count (custom envelope)
    if (count == null && typeof root.count === 'number') count = root.count;
    if (root.meta && typeof root.meta === 'object') {
      if (!meta) meta = root.meta;
      if (count == null && typeof root.meta.total === 'number') count = root.meta.total;
      if (count == null && typeof root.meta.count === 'number') count = root.meta.count;
      if (hasNext == null && typeof root.meta.has_next === 'boolean') hasNext = root.meta.has_next;
    }
    if (root.page_summary && typeof root.page_summary === 'object') pageSummary = root.page_summary;
    // items may be at root.items, root.results.items, or root.results (if array)
    if (items == null) {
      if (Array.isArray(root.items))   items = root.items;
      else if (Array.isArray(root.results)) items = root.results;
      else if (root.results && Array.isArray(root.results.items)) items = root.results.items;
    }
  }

  // If we got anything (even just an empty items array), treat as OK.
  // IMPORTANT: do NOT fall back `count` to `items.length` — callers rely on
  // a real total to know when to stop paginating, and a per-page fallback
  // would make them think page 1 was the whole dataset.
  if (items != null || count != null) {
    return {
      ok: true,
      count: count != null ? count : (items?.length ?? 0),
      items: items || [],
      pageSummary,
      meta,
      hasNext: hasNext != null ? hasNext : null,
      error: null,
    };
  }

  // Genuinely couldn't find data — surface what the server said.
  return {
    ok: false, count: 0, items: [], pageSummary: {}, meta: null, hasNext: false,
    error: res.error?.message || res.error || res.message || 'Unexpected response shape — check console for raw payload.',
  };
}

// Paginate through every page of an engagement endpoint and return the merged
// items array. Used by the CSV download buttons so the export covers the entire
// filtered set, not just the page currently on screen.
async function fetchAllEngagementPages(adminFetchFn, basePath, params = {}, onLogout) {
  const all = [];
  let page = 1;
  // Request a large page_size — the server may cap this lower (e.g. 20),
  // so the loop never assumes one page == one dataset. Stop signals are,
  // in order of preference: `meta.has_next`, `meta.total`, or an empty page.
  const PAGE_SIZE = 200;
  let safety = 0;
  let totalCount = null;
  while (safety++ < 500) {
    const qs = new URLSearchParams({ ...params, page: String(page), page_size: String(PAGE_SIZE) });
    const res = await adminFetchFn(`${basePath}?${qs}`, {}, onLogout);
    const { ok, items, count, meta, hasNext } = unwrapEngagementResponse(res);
    if (!ok && items.length === 0) break;
    // Prefer the explicit total from `meta.total` over the unwrap fallback
    // (which collapses to items.length when the server omits a count).
    if (meta && typeof meta.total === 'number') totalCount = meta.total;
    else if (totalCount == null && count != null && page === 1 && items.length > 0 && count > items.length) {
      // Only trust unwrap's count if it clearly represents a true total
      // (greater than the items just returned). Otherwise leave null.
      totalCount = count;
    }
    all.push(...items);
    // 1) Explicit `has_next: false` from the server → we have everything.
    if (hasNext === false) break;
    // 2) Total known and reached.
    if (totalCount != null && all.length >= totalCount) break;
    // 3) No total reported AND the server returned an empty page → done.
    if (items.length === 0) break;
    page++;
  }
  return all;
}

const PAYMENT_STATUS_META = {
  paid:      { label: 'Paid',      color: GREEN  },
  not_paid:  { label: 'Not paid',  color: '#64748b' },
  pending:   { label: 'Pending',   color: AMBER  },
  attempted: { label: 'Attempted', color: ORANGE },
};

const PAYMENT_INTENT_OPTIONS = [
  { value: 'unknown',   label: 'Unknown'   },
  { value: 'will_pay',  label: 'Will pay'  },
  { value: 'declined',  label: 'Declined'  },
  { value: 'attempted', label: 'Attempted' },
];

// Generic note editor — used by all three views. Variant=`sender` shows the
// payment_intent dropdown; `user` omits it.
function EngagementNoteEditor({ note = {}, variant = 'user', onSave, saving = false, accent = BRAND }) {
  const [checked, setChecked]    = useState(!!note.checked);
  const [intent,  setIntent]     = useState(note.payment_intent || 'unknown');
  const [text,    setText]       = useState(note.feedback || '');
  const [dirty,   setDirty]      = useState(false);

  // Sync to upstream note when row's note arrives/changes.
  useEffect(() => {
    setChecked(!!note.checked);
    setIntent(note.payment_intent || 'unknown');
    setText(note.feedback || '');
    setDirty(false);
  }, [note.checked, note.payment_intent, note.feedback, note.updated_at]);

  const save = (overrides = {}) => {
    const body = { checked, feedback: text, ...overrides };
    if (variant === 'sender') body.payment_intent = overrides.payment_intent ?? intent;
    onSave?.(body);
    setDirty(false);
  };

  return (
    <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
      <div>
        <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Outreach status</div>
        <label style={{display:'flex',alignItems:'center',gap:8,marginBottom:8,cursor:'pointer',fontSize:12,color:'#0f172a'}}>
          <input type="checkbox" checked={checked}
            onChange={e => { setChecked(e.target.checked); setDirty(true); save({ checked: e.target.checked }); }}
            style={{width:16,height:16,accentColor:accent,cursor:'pointer'}}/>
          <span>Mark as <strong>contacted</strong></span>
        </label>
        {variant === 'sender' && (
          <>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:4}}>Payment intent</div>
            <select className="senda-input" value={intent}
              onChange={e => { setIntent(e.target.value); setDirty(true); save({ payment_intent: e.target.value }); }}
              style={{height:32,fontSize:12,width:'100%'}}>
              {PAYMENT_INTENT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </>
        )}
        {(note.last_contacted_at || note.contacted_by) && (
          <div style={{fontSize:12,color:'#64748b',marginTop:10}}>
            Last contact: {note.last_contacted_at ? new Date(note.last_contacted_at).toLocaleString() : '—'}
            {note.contacted_by && <><br/>By {note.contacted_by}</>}
          </div>
        )}
      </div>
      <div>
        <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Feedback</div>
        <textarea className="senda-input" rows={4}
          placeholder="What did the customer say? Free-text notes…"
          value={text}
          onChange={e => { setText(e.target.value); setDirty(true); }}
          onBlur={() => { if (dirty) save(); }}
          style={{width:'100%',fontSize:12,resize:'vertical',padding:'8px 10px'}}/>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginTop:6,gap:8}}>
          <span style={{fontSize:12,color: dirty ? AMBER : '#94a3b8'}}>{saving ? 'Saving…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
          <button onClick={() => save()} disabled={saving || !dirty}
            style={{padding:'6px 12px',border:'none',borderRadius:6,fontSize:12,fontWeight:700,cursor:dirty && !saving ? 'pointer':'not-allowed',
              background: dirty && !saving ? accent : '#f1f5f9', color: dirty && !saving ? '#fff' : '#94a3b8'}}>
            Save note
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Approved Senders sub-view ────────────────────────────────────────────────
// Emails that belong to partner-network admin accounts. Senders whose contact
// email matches one of these are excluded from the Approved Senders view —
// they're partner-owned applications, not direct customers.
const ENGAGEMENT_EXCLUDED_EMAILS = new Set([
  'development@swahilies.com',
]);

function isExcludedSenderRow(it) {
  const e = String(it?.email || '').trim().toLowerCase();
  return ENGAGEMENT_EXCLUDED_EMAILS.has(e);
}

function ApprovedSendersView() {
  const { onLogout } = React.useContext(AppContext);
  // Single source of truth: every row that matched the active server-side filters,
  // pulled across every page. Client-side filters (excludePartner) + pagination
  // run on top of this in-memory dataset. `items` and `count` below are derived.
  const [allItems, setAllItems] = useState([]);
  const [page, setPage]         = useState(1);
  const [search, setSearch]     = useState('');
  const [paymentStatus, setPaymentStatus] = useState('all');
  const [intent, setIntent]     = useState('all');
  const [excludePartner, setExcludePartner] = useState(true);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [openId, setOpenId]     = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [paySummary, setPaySummary] = useState(null);
  const PER = 25;

  // Refetch all pages when the SERVER-SIDE filters change. Toggling the
  // audience or paging through pages doesn't refire the request.
  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const params = {};
    if (search.trim())            params.search = search.trim();
    if (paymentStatus !== 'all')  params.payment_status = paymentStatus;
    if (intent !== 'all')         params.intent = intent;
    fetchAllEngagementPages(adminFetch, '/api/admin/v1/engagement/approved-senders/', params, onLogout)
      .then(all => { setAllItems(all || []); })
      .catch(e => setError(e?.message || 'Failed to load approved senders.'))
      .finally(() => setLoading(false));
  }, [onLogout, search, paymentStatus, intent]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setPage(1); }, [search, paymentStatus, intent, excludePartner]);

  // Amount collected from approved senders, by period (independent of list filters).
  useEffect(() => {
    adminFetch('/api/admin/v1/engagement/approved-senders/payment-summary/', {}, onLogout)
      .then(res => { if (res && res.success) setPaySummary(res.data); })
      .catch(() => {});
  }, [onLogout]);

  // Apply audience filter (excludePartner) once. Everything downstream reads
  // from filteredAllItems so summary counts, table contents, and pagination
  // can never disagree.
  const filteredAllItems = React.useMemo(
    () => (excludePartner ? allItems.filter(it => !isExcludedSenderRow(it)) : allItems),
    [allItems, excludePartner]
  );
  const totalFiltered = filteredAllItems.length;
  const totalPages    = Math.max(1, Math.ceil(totalFiltered / PER));
  const safePage      = Math.min(page, totalPages);
  const items         = React.useMemo(
    () => filteredAllItems.slice((safePage - 1) * PER, safePage * PER),
    [filteredAllItems, safePage]
  );
  const count = totalFiltered; // exposes the right number to the existing UI bindings.

  // Summary cards now reflect the entire filtered dataset, not just one page.
  const summaryCards = React.useMemo(() => {
    const paid    = filteredAllItems.filter(i => i.payment_status === 'paid').length;
    const notPaid = filteredAllItems.filter(i => i.payment_status === 'not_paid').length;
    const pending = filteredAllItems.filter(i => ['pending','attempted'].includes(i.payment_status)).length;
    return {
      total: totalFiltered,
      paid,
      not_paid: notPaid,
      pending_or_attempted: pending,
    };
  }, [filteredAllItems, totalFiltered]);

  const [downloading, setDownloading] = useState(false);
  const handleDownload = async () => {
    setDownloading(true);
    try {
      const params = {};
      if (search.trim())            params.search = search.trim();
      if (paymentStatus !== 'all')  params.payment_status = paymentStatus;
      if (intent !== 'all')         params.intent = intent;
      const fetched = await fetchAllEngagementPages(adminFetch, '/api/admin/v1/engagement/approved-senders/', params, onLogout);
      const all = excludePartner ? fetched.filter(it => !isExcludedSenderRow(it)) : fetched;
      if (all.length === 0) return;
      downloadEngagementCsv(
        `approved-senders-${new Date().toISOString().slice(0,10)}.csv`,
        ['Sender Name','Business','Phone','Email','Location','Payment Status','Registration Fee (TZS)','SMS Spend (TZS)','Total Paid (TZS)','Txn Count','Customers','Days Active','Approved At','Last Payment','Note · Checked','Note · Intent','Note · Feedback','Note · Last Contacted','Note · Contacted By'],
        all.map(it => [
          it.sender_name || '',
          it.business || '',
          it.phone || '',
          it.email || '',
          it.location || '',
          it.payment_status || '',
          Number(it.registration_fee_tzs || 0),
          Number(it.sms_spend_tzs || 0),
          Number(it.total_paid_tzs || 0),
          it.txn_count || 0,
          it.customer_count || 0,
          it.days_active ?? '',
          it.approved_at || '',
          it.last_payment_at || '',
          it.note?.checked ? 'yes' : 'no',
          it.note?.payment_intent || '',
          it.note?.feedback || '',
          it.note?.last_contacted_at || '',
          it.note?.contacted_by || '',
        ]),
      );
    } finally { setDownloading(false); }
  };

  const saveNote = (requestId, body) => {
    setSavingId(requestId);
    adminFetch(`/api/admin/v1/engagement/approved-senders/${requestId}/note/`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }, onLogout)
      .then(res => {
        const noteData = (res && res.success && res.data) ? res.data
                       : (res && (res.checked != null || res.feedback != null || res.payment_intent != null)) ? res
                       : null;
        if (noteData) {
          setAllItems(prev => prev.map(it => it.request_id === requestId ? { ...it, note: noteData } : it));
        }
      })
      .finally(() => setSavingId(null));
  };

  const statGrid = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(168px,1fr))',gap:8,marginBottom:8};
  const groupLabel = {fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'};

  return (
    <div>
      {/* Audience toggle — include or exclude partner-network applications */}
      <div style={{display:'flex',gap:6,alignItems:'center',marginBottom:10,flexWrap:'wrap'}}>
        <span style={{fontSize:12,fontWeight:700,color:'#64748b',marginRight:4}}>Audience</span>
        {[
          { id: true,  label: 'Exclude partners' },
          { id: false, label: 'Include partners' },
        ].map(opt => {
          const isActive = excludePartner === opt.id;
          return (
            <button key={String(opt.id)} onClick={() => setExcludePartner(opt.id)}
              title={opt.id ? `Hide senders owned by ${[...ENGAGEMENT_EXCLUDED_EMAILS].join(', ')}` : 'Show every approved sender, including partner-owned ones'}
              style={{
                height:26,padding:'0 11px',borderRadius:7,border:'none',cursor:'pointer',
                fontSize:12,fontWeight:600,
                background: isActive ? BRAND : '#f1f5f9',
                color:      isActive ? '#fff' : '#64748b',
              }}>{opt.label}</button>
          );
        })}
      </div>

      {/* Amount collected by period (registration fees + SMS spend) */}
      <div style={groupLabel}>Revenue by period</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:10,marginBottom:12}}>
        {[
          { label:'Paid · Today',      d: paySummary?.today },
          { label:'Paid · This week',  d: paySummary?.this_week },
          { label:'Paid · This month', d: paySummary?.this_month },
          { label:'Paid · All time',   d: paySummary?.all_time },
        ].map(c => (
          <div key={c.label} className="senda-card" style={{padding:'14px 16px'}}>
            <div style={{fontSize:19,fontWeight:700,color: (c.d?.amount||0) > 0 ? '#0f172a' : '#94a3b8'}}>
              {Number(c.d?.amount || 0).toLocaleString()}
              <span style={{fontSize:12,fontWeight:600,color:'#64748b',marginLeft:4}}>TZS</span>
            </div>
            <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:3}}>{c.label}</div>
            {paySummary
              ? <div style={{fontSize:12,color:'#cbd5e1',marginTop:3}}>{Number(c.d?.payments||0).toLocaleString()} payments · reg {Number(c.d?.registration||0).toLocaleString()} · sms {Number(c.d?.sms||0).toLocaleString()}</div>
              : <div style={{fontSize:12,color:'#e2e8f0',marginTop:3}}>loading…</div>}
          </div>
        ))}
      </div>

      {/* Page-summary cards */}
      <div style={groupLabel}>Payment status overview</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:10,marginBottom:14}}>
        {[
          { label:'Total',        value: summaryCards.total,               color: BRAND },
          { label:'Paid',         value: summaryCards.paid,                color: GREEN },
          { label:'Not paid',     value: summaryCards.not_paid,            color: '#64748b' },
          { label:'Pending / Attempted', value: summaryCards.pending_or_attempted, color: AMBER },
        ].map(k => (
          <div key={k.label} className="senda-card" style={{padding:'14px 16px'}}>
            <div style={{fontSize:20,fontWeight:700,color:'#0f172a'}}>{Number(k.value || 0).toLocaleString()}</div>
            <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:3}}>{k.label}</div>
          </div>
        ))}
      </div>

      {/* Filters */}
      <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search name, business, email, phone…"
          value={search} onChange={e=>setSearch(e.target.value)}
          style={{width:280,height:34,fontSize:12}}/>
        <div style={{display:'flex',gap:4}}>
          {['all','paid','not_paid','pending','attempted'].map(f => {
            const meta = PAYMENT_STATUS_META[f] || { label:'All', color: BRAND };
            const isActive = paymentStatus === f;
            return (
              <button key={f} onClick={()=>setPaymentStatus(f)} className="senda-btn senda-btn-sm"
                style={{background: isActive ? meta.color : '#f1f5f9', color: isActive ? '#fff' : '#64748b', border:'none'}}>
                {f === 'all' ? 'All' : meta.label}
              </button>
            );
          })}
        </div>
        <select className="senda-input" value={intent} onChange={e=>setIntent(e.target.value)}
          style={{height:34,fontSize:12}}>
          <option value="all">All intents</option>
          {PAYMENT_INTENT_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <span style={{fontSize:12,color:'#64748b',marginLeft:'auto'}}>{count.toLocaleString()} senders</span>
        <button onClick={handleDownload} disabled={downloading || count === 0}
          style={{display:'inline-flex',alignItems:'center',gap:6,padding:'7px 12px',
            background: (downloading || count===0) ? '#f1f5f9' : BRAND,
            color: (downloading || count===0) ? '#94a3b8' : '#fff',
            border:'none',borderRadius:7,fontSize:12,fontWeight:700,
            cursor: (downloading || count===0) ? 'not-allowed' : 'pointer'}}>
          <Download size={13} strokeWidth={2.4}/>
          {downloading ? 'Preparing…' : `Download CSV (${count})`}
        </button>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{fontSize:12}}>↻ Refresh</button>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1000}}>
              <thead>
                <tr>
                  <th>Sender</th><th>Business</th><th>Contact</th>
                  <th>Payment</th><th>Paid (TZS)</th><th>Customers</th><th>Days</th><th>Note</th><th style={{width:30}}/>
                </tr>
              </thead>
              <tbody>
                {items.map(it => {
                  const isOpen = openId === it.request_id;
                  const meta = PAYMENT_STATUS_META[it.payment_status] || { label: it.payment_status, color:'#64748b' };
                  return (
                    <React.Fragment key={it.request_id}>
                      <tr onClick={() => setOpenId(isOpen ? null : it.request_id)}
                        style={{cursor:'pointer', background: isOpen ? '#eff6ff' : undefined}}>
                        <td style={{fontWeight:700,fontSize:12,color:'#0f172a'}}>{it.sender_name || '—'}</td>
                        <td style={{fontSize:12,maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{it.business || '—'}</td>
                        <td style={{fontSize:12,color:'#64748b',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                          {it.email || '—'}
                          {it.phone && <div style={{fontFamily:'ui-monospace,Menlo,monospace',fontSize:12,color:'#64748b'}}>{it.phone}</div>}
                        </td>
                        <td>
                          <span style={{fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:99,background:`${meta.color}18`,color:meta.color}}>
                            {meta.label}
                          </span>
                        </td>
                        <td style={{fontSize:12}}>
                          <div style={{fontWeight:700,color: Number(it.total_paid_tzs||0) > 0 ? GREEN : '#94a3b8'}}>
                            {Number(it.total_paid_tzs || 0).toLocaleString()}
                          </div>
                          {Number(it.registration_fee_tzs||0) > 0 && (
                            <div style={{fontSize:12,color:'#64748b',marginTop:1}}>
                              reg {Number(it.registration_fee_tzs).toLocaleString()}
                              {Number(it.sms_spend_tzs||0) > 0 ? ` · sms ${Number(it.sms_spend_tzs).toLocaleString()}` : ''}
                            </div>
                          )}
                        </td>
                        <td style={{fontSize:12}}>{(it.customer_count || 0).toLocaleString()}</td>
                        <td style={{fontSize:12,color:'#64748b'}}>{it.days_active ?? '—'} d</td>
                        <td style={{fontSize:12,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                          {it.note?.checked && <span style={{display:'inline-block',padding:'1px 6px',borderRadius:99,background:`${GREEN}18`,color:GREEN,fontSize:12,fontWeight:700,marginRight:4}}>✓</span>}
                          {it.note?.feedback || <span style={{color:'#cbd5e1'}}>—</span>}
                        </td>
                        <td style={{textAlign:'center',fontWeight:700,color: isOpen ? BRAND : '#cbd5e1'}}>{isOpen ? '▾' : '▸'}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={9} style={{padding:'14px 18px',background:'#f8fafc',borderTop:`2px solid ${BRAND}`,borderBottom:'1px solid #e2e8f0'}}>
                            <EngagementNoteEditor
                              note={it.note || {}}
                              variant="sender"
                              accent={BRAND}
                              saving={savingId === it.request_id}
                              onSave={(body) => saveNote(it.request_id, body)}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {items.length === 0 && (
                  <tr><td colSpan={9} style={{padding:'30px 18px',textAlign:'center',color:'#64748b',fontSize:13}}>No senders match this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          {/* Pagination */}
          <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <span style={{fontSize:12,color:'#64748b'}}>Page {safePage} of {totalPages} · {count.toLocaleString()} senders</span>
            <div style={{display:'flex',gap:4}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page === 1} onClick={()=>setPage(1)} style={{opacity: page===1?.4:1}}>«</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page === 1} onClick={()=>setPage(p=>p-1)} style={{opacity: page===1?.4:1}}>‹ Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= totalPages} onClick={()=>setPage(p=>p+1)} style={{opacity: page>=totalPages?.4:1}}>Next ›</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= totalPages} onClick={()=>setPage(totalPages)} style={{opacity: page>=totalPages?.4:1}}>»</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Active Users sub-view ────────────────────────────────────────────────────
// Compose + send an SMS/email outreach message to selected users.
function MessageComposerModal({ recipients, onClose, onSent }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [useSms, setUseSms]   = useState(false);
  const [useEmail, setUseEmail] = useState(true);
  const [subject, setSubject] = useState('Message from SENDA');
  const [body, setBody]       = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener('keydown', onKey); };
  }, [onClose]);

  const MAX_RECIPIENTS = 5000;
  const overCap = recipients.length > MAX_RECIPIENTS;
  const withPhone = recipients.filter(r => r.phone).length;
  const withEmail = recipients.filter(r => r.email).length;
  const segments = Math.max(1, smsSegments(body).segments);

  const submit = async () => {
    if (overCap) { showToast(`Select at most ${MAX_RECIPIENTS} recipients per send.`, 'error'); return; }
    const channels = [];
    if (useSms) channels.push('sms');
    if (useEmail) channels.push('email');
    if (!channels.length) { showToast('Pick at least one channel (SMS or Email)', 'error'); return; }
    if (!body.trim()) { showToast('Message body is required', 'error'); return; }
    setSending(true);
    try {
      const res = await adminFetch('/api/admin/v1/engagement/message/', {
        method: 'POST',
        body: JSON.stringify({
          user_ids: recipients.map(r => r.user_id),
          channels, message: body.trim(), subject: subject.trim(),
        }),
      }, onLogout);
      if (res && res.success) {
        showToast(res.message || `Sent to ${recipients.length} user(s)`, 'success');
        onSent && onSent(); onClose();
      } else {
        showToast(res?.error?.message || res?.error || 'Failed to send message', 'error');
      }
    } catch { showToast('Network error sending message', 'error'); }
    finally { setSending(false); }
  };

  const ChannelToggle = ({ on, set, label, sub, icon: Icon }) => (
    <button onClick={()=>set(v=>!v)} style={{
      flex:1, display:'flex', alignItems:'flex-start', gap:9, textAlign:'left',
      padding:'11px 13px', borderRadius:11, cursor:'pointer', fontFamily:'inherit',
      border: on ? `1.5px solid ${BRAND}` : '1.5px solid #e2e8f0',
      background: on ? `${BRAND}0c` : '#fff',
    }}>
      <div style={{width:18,height:18,borderRadius:5,flexShrink:0,marginTop:1,
        border: on ? 'none' : '1.5px solid #cbd5e1', background: on ? BRAND : '#fff',
        display:'flex',alignItems:'center',justifyContent:'center',color:'#fff',fontSize:12,fontWeight:700}}>
        {on ? '✓' : ''}
      </div>
      <div style={{minWidth:0}}>
        <div style={{fontSize:13,fontWeight:700,color: on ? BRAND : '#475569',display:'flex',alignItems:'center',gap:5}}>
          <Icon size={13} strokeWidth={2.3}/> {label}
        </div>
        <div style={{fontSize:12,color:'#64748b',marginTop:1}}>{sub}</div>
      </div>
    </button>
  );

  return createPortal((
    <div onClick={onClose} style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(15,23,42,0.55)',
      backdropFilter:'blur(3px)',display:'flex',alignItems:'flex-start',justifyContent:'center',padding:'24px 16px',overflowY:'auto'}}>
      <div onClick={e=>e.stopPropagation()} className="senda-fade-up"
        style={{width:'100%',maxWidth:480,margin:'auto',background:'#fff',borderRadius:12,
          boxShadow:'0 24px 70px rgba(15,23,42,.28)',display:'flex',flexDirection:'column',maxHeight:'calc(100vh - 48px)',overflow:'hidden'}}>
        {/* Header */}
        <div style={{display:'flex',alignItems:'center',gap:13,padding:'20px 22px',borderBottom:'1px solid #e2e8f0',flexShrink:0}}>
          <div style={{flex:1,minWidth:0}}>
            <h3 style={{fontSize:16,fontWeight:700,color:'#0f172a',letterSpacing:'-.2px'}}>Message {recipients.length} user{recipients.length>1?'s':''}</h3>
            <p style={{fontSize:12,color:'#64748b',marginTop:1}}>{withPhone} with phone · {withEmail} with email</p>
          </div>
          <button onClick={onClose} aria-label="Close" style={{border:'none',background:'#f1f5f9',borderRadius:9,width:32,height:32,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'#64748b',flexShrink:0}}>
            <X size={16}/>
          </button>
        </div>

        {/* Body */}
        <div style={{padding:'18px 22px',overflowY:'auto',flex:1}}>
          {overCap && (
            <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'9px 12px',marginBottom:14,fontSize:12,color:'#991b1b',display:'flex',gap:7}}>
              <AlertTriangle size={13} strokeWidth={2} style={{flexShrink:0,marginTop:1}}/>
              <span>You selected {recipients.length.toLocaleString()} users, but at most {MAX_RECIPIENTS} can be messaged per send. Narrow your selection (e.g. use a filter), then send in batches.</span>
            </div>
          )}
          <label style={FIELD_LABEL}>Channels</label>
          <div style={{display:'flex',gap:10,marginBottom:16}}>
            <ChannelToggle on={useEmail} set={setUseEmail} label="Email" sub={`${withEmail} reachable`} icon={Mail}/>
            <ChannelToggle on={useSms} set={setUseSms} label="SMS" sub={`${withPhone} reachable`} icon={MessageSquare}/>
          </div>

          {useSms && (
            <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'9px 12px',marginBottom:14,fontSize:12,color:'#92400e',display:'flex',gap:7}}>
              <AlertTriangle size={13} strokeWidth={2} style={{flexShrink:0,marginTop:1}}/>
              <span>SMS sends through the platform provider (sender “SENDA”) and uses platform credits — ~{segments} segment{segments>1?'s':''} per message.</span>
            </div>
          )}

          {useEmail && (
            <>
              <label style={FIELD_LABEL}>Email subject</label>
              <input className="senda-input" value={subject} onChange={e=>setSubject(e.target.value)} style={{height:42,fontSize:13.5,borderRadius:10,marginBottom:14}}/>
            </>
          )}

          <label style={FIELD_LABEL}>Message</label>
          <textarea value={body} onChange={e=>setBody(e.target.value)} rows={5} placeholder="Write your message…"
            className="senda-input" style={{height:'auto',fontSize:13.5,borderRadius:10,padding:'10px 14px',resize:'vertical',lineHeight:1.55}}/>
          <div style={{fontSize:12,color:'#64748b',marginTop:5}}>
            {body.length} chars{useSms ? ` · ~${segments} SMS segment${segments>1?'s':''}` : ''}
          </div>
        </div>

        {/* Footer */}
        <div style={{display:'flex',gap:10,justifyContent:'flex-end',padding:'14px 22px',borderTop:'1px solid #e2e8f0',flexShrink:0}}>
          <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={onClose} disabled={sending}>Cancel</button>
          <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={submit} disabled={sending || overCap}>
            {sending ? <><Spinner size={14} color="#fff"/> Sending…</> : <><Send size={14} strokeWidth={2.2}/> Send to {recipients.length.toLocaleString()}</>}
          </button>
        </div>
      </div>
    </div>
  ), document.body);
}

// Cell renderer: a user's sender-name status (approved names, requested, or none).
function SenderNameCell({ it }) {
  const approved = it.approved_sender_names || [];
  const pending  = it.pending_sender_names || [];
  if (it.sender_status === 'approved' && approved.length) {
    return (
      <div style={{display:'flex',flexWrap:'wrap',gap:4}}>
        {approved.map((n, i) => (
          <span key={i} style={{fontSize:12,fontWeight:700,padding:'2px 7px',borderRadius:6,background:`${GREEN}18`,color:GREEN,fontFamily:'ui-monospace,Menlo,monospace'}}>{n}</span>
        ))}
      </div>
    );
  }
  if (it.sender_status === 'requested') {
    return (
      <span style={{fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:99,background:`${AMBER}18`,color:AMBER}}
        title={pending.length ? `Requested: ${pending.join(', ')}` : 'Requested, not approved'}>
        Requested{pending.length ? ` · ${pending[0]}` : ''}
      </span>
    );
  }
  return <span style={{fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:99,background:'#f1f5f9',color:'#64748b'}}>No sender</span>;
}

// Filter chips for sender-name status. value: '' | 'approved' | 'requested' | 'none'.
function SenderStatusChips({ value, onChange }) {
  const opts = [
    { id:'',          label:'All senders',     color: BRAND },
    { id:'approved',  label:'Has sender name', color: GREEN },
    { id:'requested', label:'Requested',       color: AMBER },
    { id:'none',      label:'No sender name',  color: '#64748b' },
  ];
  return (
    <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
      {opts.map(o => {
        const on = value === o.id;
        return (
          <button key={o.id} className="senda-btn senda-btn-sm" onClick={()=>onChange(o.id)}
            style={{background: on ? o.color : '#f1f5f9', color: on ? '#fff' : '#64748b', border:'none'}}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

function ActiveUsersView() {
  const { onLogout } = React.useContext(AppContext);
  // Full dataset across pages; visible rows + count derived below.
  const [allItems, setAllItems] = useState([]);
  const [page, setPage]     = useState(1);
  const [search, setSearch] = useState('');
  const [minPaid, setMinPaid] = useState(0);
  const [minSms, setMinSms]   = useState(0);
  const [senderStatus, setSenderStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [openId, setOpenId]   = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [showComposer, setShowComposer] = useState(false);
  const PER = 25;

  const toggleSel = (id) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const params = {};
    if (search.trim()) params.search = search.trim();
    if (minPaid > 0)   params.min_total_paid = String(minPaid);
    if (minSms > 0)    params.min_sms_count = String(minSms);
    if (senderStatus)  params.sender_status = senderStatus;
    fetchAllEngagementPages(adminFetch, '/api/admin/v1/engagement/active-users/', params, onLogout)
      .then(all => setAllItems(all || []))
      .catch(e => setError(e?.message || 'Failed to load active users.'))
      .finally(() => setLoading(false));
  }, [onLogout, search, minPaid, minSms, senderStatus]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setPage(1); }, [search, minPaid, minSms, senderStatus]);

  // Derived: all rows, then page slice. (No partner-toggle on Active Users yet,
  // but the structure is parallel to ApprovedSendersView in case we add one.)
  const totalFiltered = allItems.length;
  const totalPages    = Math.max(1, Math.ceil(totalFiltered / PER));
  const safePage      = Math.min(page, totalPages);
  const items         = React.useMemo(
    () => allItems.slice((safePage - 1) * PER, safePage * PER),
    [allItems, safePage]
  );
  const count = totalFiltered;

  const saveNote = (userId, body) => {
    setSavingId(userId);
    adminFetch(`/api/admin/v1/engagement/users/${userId}/note/`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }, onLogout)
      .then(res => {
        // Accept either { success, data } or a bare note object.
        const noteData = (res && res.success && res.data) ? res.data
                       : (res && (res.checked != null || res.feedback != null)) ? res
                       : null;
        if (noteData) {
          setAllItems(prev => prev.map(it => it.user_id === userId ? { ...it, note: noteData } : it));
        }
      })
      .finally(() => setSavingId(null));
  };

  const [downloading, setDownloading] = useState(false);
  const handleDownload = async () => {
    setDownloading(true);
    try {
      const params = {};
      if (search.trim()) params.search = search.trim();
      if (minPaid > 0)   params.min_total_paid = String(minPaid);
      if (minSms > 0)    params.min_sms_count  = String(minSms);
      const all = await fetchAllEngagementPages(adminFetch, '/api/admin/v1/engagement/active-users/', params, onLogout);
      if (all.length === 0) return;
      downloadEngagementCsv(
        `active-users-${new Date().toISOString().slice(0,10)}.csv`,
        ['Name','Phone','Email','Business','Sender Status','Sender Names','Location','Registered At','Days Since Registration','Last Login','Phone Verified','Total Paid (TZS)','Txn Count','SMS Total','Note · Checked','Note · Feedback','Note · Last Contacted','Note · Contacted By'],
        all.map(u => [
          u.name || '',
          u.phone || '',
          u.email || '',
          u.business || '',
          u.sender_status || '',
          (u.approved_sender_names && u.approved_sender_names.length ? u.approved_sender_names : (u.pending_sender_names || [])).join(' / '),
          u.location || '',
          u.registered_at || '',
          u.days_since_registration ?? '',
          u.last_login_at || '',
          u.phone_verified ? 'yes' : 'no',
          Number(u.total_paid_tzs || 0),
          u.txn_count || 0,
          u.sms_total || 0,
          u.note?.checked ? 'yes' : 'no',
          u.note?.feedback || '',
          u.note?.last_contacted_at || '',
          u.note?.contacted_by || '',
        ]),
      );
    } finally { setDownloading(false); }
  };

  return (
    <div>
      {/* Filters */}
      <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search email, name, phone, business…"
          value={search} onChange={e=>setSearch(e.target.value)}
          style={{width:280,height:34,fontSize:12}}/>
        <div style={{display:'flex',gap:4}}>
          <button className="senda-btn senda-btn-sm" onClick={()=>{ setMinPaid(0); setMinSms(0); }}
            style={{background: minPaid===0 && minSms===0 ? BRAND : '#f1f5f9', color: minPaid===0 && minSms===0 ? '#fff' : '#64748b', border:'none'}}>
            All
          </button>
          <button className="senda-btn senda-btn-sm" onClick={()=>{ setMinPaid(50000); setMinSms(0); }}
            style={{background: minPaid===50000 ? GREEN : '#f1f5f9', color: minPaid===50000 ? '#fff' : '#64748b', border:'none'}}>
            Big spenders (≥50K)
          </button>
          <button className="senda-btn senda-btn-sm" onClick={()=>{ setMinSms(1000); setMinPaid(0); }}
            style={{background: minSms===1000 ? VIOLET : '#f1f5f9', color: minSms===1000 ? '#fff' : '#64748b', border:'none'}}>
            Heavy SMS (≥1K)
          </button>
        </div>
        <SenderStatusChips value={senderStatus} onChange={setSenderStatus}/>
        {allItems.length > 0 && (
          <button onClick={()=>setSelected(prev => {
              const allSelected = allItems.every(it => prev.has(it.user_id));
              const n = new Set(prev);
              if (allSelected) allItems.forEach(it => n.delete(it.user_id));
              else allItems.forEach(it => n.add(it.user_id));
              return n;
            })}
            className="senda-btn senda-btn-sm senda-btn-ghost" style={{fontSize:12}}>
            {allItems.every(it => selected.has(it.user_id)) ? 'Deselect all' : `Select all ${allItems.length.toLocaleString()}`}
          </button>
        )}
        {selected.size > 0 && (
          <>
            <button onClick={()=>setShowComposer(true)} className="senda-btn senda-btn-sm"
              style={{background:BRAND,color:'#fff',border:'none'}}>
              <Send size={13} strokeWidth={2.4}/> Message {selected.size.toLocaleString()}
            </button>
            <button onClick={()=>setSelected(new Set())} className="senda-btn senda-btn-sm senda-btn-ghost"
              style={{fontSize:12,color:'#64748b'}}>Clear</button>
          </>
        )}
        <span style={{fontSize:12,color:'#64748b',marginLeft:'auto'}}>{count.toLocaleString()} users</span>
        <button onClick={handleDownload} disabled={downloading || count === 0}
          style={{display:'inline-flex',alignItems:'center',gap:6,padding:'7px 12px',
            background: (downloading || count===0) ? '#f1f5f9' : GREEN,
            color: (downloading || count===0) ? '#94a3b8' : '#fff',
            border:'none',borderRadius:7,fontSize:12,fontWeight:700,
            cursor: (downloading || count===0) ? 'not-allowed' : 'pointer'}}>
          <Download size={13} strokeWidth={2.4}/>
          {downloading ? 'Preparing…' : `Download CSV (${count})`}
        </button>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{fontSize:12}}>↻ Refresh</button>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1020}}>
              <thead>
                <tr>
                  <th style={{width:30}}>
                    <input type="checkbox"
                      title="Select all users (every page)"
                      checked={allItems.length > 0 && allItems.every(it => selected.has(it.user_id))}
                      ref={el => { if (el) el.indeterminate = selected.size > 0 && !(allItems.length > 0 && allItems.every(it => selected.has(it.user_id))); }}
                      onChange={e => setSelected(prev => {
                        const n = new Set(prev);
                        if (e.target.checked) allItems.forEach(it => n.add(it.user_id));
                        else allItems.forEach(it => n.delete(it.user_id));
                        return n;
                      })}
                      style={{accentColor:BRAND,cursor:'pointer'}}/>
                  </th>
                  <th>User</th><th>Business</th><th>Sender name</th><th>Phone</th>
                  <th>Total Paid (TZS)</th><th>Txns</th><th>SMS</th><th>Days</th><th>Note</th><th style={{width:30}}/>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => {
                  const isOpen = openId === it.user_id;
                  return (
                    <React.Fragment key={it.user_id || i}>
                      <tr onClick={() => setOpenId(isOpen ? null : it.user_id)}
                        style={{cursor:'pointer', background: isOpen ? '#f0fdf4' : (selected.has(it.user_id) ? '#eff6ff' : undefined)}}>
                        <td onClick={e=>e.stopPropagation()} style={{textAlign:'center'}}>
                          <input type="checkbox" checked={selected.has(it.user_id)} onChange={()=>toggleSel(it.user_id)} style={{accentColor:BRAND,cursor:'pointer'}}/>
                        </td>
                        <td>
                          <div style={{fontWeight:600,fontSize:12,color:'#0f172a'}}>{it.name || '—'}</div>
                          <div style={{fontSize:12,color:'#64748b',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{it.email || '—'}</div>
                        </td>
                        <td style={{fontSize:12,maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{it.business || '—'}</td>
                        <td><SenderNameCell it={it}/></td>
                        <td style={{fontSize:12,fontFamily:'ui-monospace,Menlo,monospace',color:'#475569',whiteSpace:'nowrap'}}>{it.phone || '—'}</td>
                        <td style={{fontSize:12,fontWeight:700,color:GREEN}}>{Number(it.total_paid_tzs || 0).toLocaleString()}</td>
                        <td style={{fontSize:12}}>{it.txn_count || 0}</td>
                        <td style={{fontSize:12,fontWeight:600,color:VIOLET}}>{(it.sms_total || 0).toLocaleString()}</td>
                        <td style={{fontSize:12,color:'#64748b'}}>{it.days_since_registration ?? '—'}</td>
                        <td style={{fontSize:12,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                          {it.note?.checked && <span style={{display:'inline-block',padding:'1px 6px',borderRadius:99,background:`${GREEN}18`,color:GREEN,fontSize:12,fontWeight:700,marginRight:4}}>✓</span>}
                          {it.note?.feedback || <span style={{color:'#cbd5e1'}}>—</span>}
                        </td>
                        <td style={{textAlign:'center',fontWeight:700,color: isOpen ? GREEN : '#cbd5e1'}}>{isOpen ? '▾' : '▸'}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={11} style={{padding:'14px 18px',background:'#f8fafc',borderTop:`2px solid ${GREEN}`,borderBottom:'1px solid #e2e8f0'}}>
                            <EngagementNoteEditor
                              note={it.note || {}}
                              variant="user"
                              accent={GREEN}
                              saving={savingId === it.user_id}
                              onSave={(body) => saveNote(it.user_id, body)}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {items.length === 0 && (
                  <tr><td colSpan={11} style={{padding:'30px 18px',textAlign:'center',color:'#64748b',fontSize:13}}>No active users match this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <span style={{fontSize:12,color:'#64748b'}}>Page {safePage} of {totalPages} · {count.toLocaleString()} users · sorted by spend</span>
            <div style={{display:'flex',gap:4}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page === 1} onClick={()=>setPage(1)} style={{opacity: page===1?.4:1}}>«</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page === 1} onClick={()=>setPage(p=>p-1)} style={{opacity: page===1?.4:1}}>‹ Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= totalPages} onClick={()=>setPage(p=>p+1)} style={{opacity: page>=totalPages?.4:1}}>Next ›</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= totalPages} onClick={()=>setPage(totalPages)} style={{opacity: page>=totalPages?.4:1}}>»</button>
            </div>
          </div>
        </div>
      )}

      {showComposer && (
        <MessageComposerModal
          recipients={allItems.filter(u => selected.has(u.user_id))}
          onClose={()=>setShowComposer(false)}
          onSent={()=>setSelected(new Set())}
        />
      )}
    </div>
  );
}

// ── Inactive Users sub-view ──────────────────────────────────────────────────
function InactiveUsersView() {
  const { onLogout } = React.useContext(AppContext);
  // Full dataset across pages; visible rows + count derived below.
  const [allItems, setAllItems] = useState([]);
  const [page, setPage]     = useState(1);
  const [search, setSearch] = useState('');
  const [neverLoggedIn, setNeverLoggedIn] = useState(false);
  const [days, setDays] = useState(7);
  const [senderStatus, setSenderStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [openId, setOpenId]   = useState(null);
  const [savingId, setSavingId] = useState(null);
  const [selected, setSelected] = useState(() => new Set());
  const [showComposer, setShowComposer] = useState(false);
  const PER = 25;

  const toggleSel = (id) => setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const params = { days: String(days) };
    if (search.trim()) params.search = search.trim();
    if (neverLoggedIn) params.never_logged_in = 'true';
    if (senderStatus)  params.sender_status = senderStatus;
    fetchAllEngagementPages(adminFetch, '/api/admin/v1/engagement/inactive-users/', params, onLogout)
      .then(all => setAllItems(all || []))
      .catch(e => setError(e?.message || 'Failed to load inactive users.'))
      .finally(() => setLoading(false));
  }, [onLogout, search, neverLoggedIn, days, senderStatus]);

  useEffect(() => { fetchData(); }, [fetchData]);
  useEffect(() => { setPage(1); }, [search, neverLoggedIn, days, senderStatus]);

  const totalFiltered = allItems.length;
  const totalPages    = Math.max(1, Math.ceil(totalFiltered / PER));
  const safePage      = Math.min(page, totalPages);
  const items         = React.useMemo(
    () => allItems.slice((safePage - 1) * PER, safePage * PER),
    [allItems, safePage]
  );
  const count = totalFiltered;

  const saveNote = (userId, body) => {
    setSavingId(userId);
    adminFetch(`/api/admin/v1/engagement/users/${userId}/note/`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }, onLogout)
      .then(res => {
        // Accept either { success, data } or a bare note object.
        const noteData = (res && res.success && res.data) ? res.data
                       : (res && (res.checked != null || res.feedback != null)) ? res
                       : null;
        if (noteData) {
          setAllItems(prev => prev.map(it => it.user_id === userId ? { ...it, note: noteData } : it));
        }
      })
      .finally(() => setSavingId(null));
  };

  const [downloading, setDownloading] = useState(false);
  const handleDownload = async () => {
    setDownloading(true);
    try {
      const params = { days: String(days) };
      if (search.trim()) params.search = search.trim();
      if (neverLoggedIn) params.never_logged_in = 'true';
      if (senderStatus)  params.sender_status = senderStatus;
      const all = await fetchAllEngagementPages(adminFetch, '/api/admin/v1/engagement/inactive-users/', params, onLogout);
      if (all.length === 0) return;
      downloadEngagementCsv(
        `inactive-users-${new Date().toISOString().slice(0,10)}.csv`,
        ['Name','Phone','Email','Business','Sender Status','Sender Names','Location','Registered At','Days Since Registration','Last Login','Phone Verified','Note · Checked','Note · Feedback','Note · Last Contacted','Note · Contacted By'],
        all.map(u => [
          u.name || '',
          u.phone || '',
          u.email || '',
          u.business || '',
          u.sender_status || '',
          (u.approved_sender_names && u.approved_sender_names.length ? u.approved_sender_names : (u.pending_sender_names || [])).join(' / '),
          u.location || '',
          u.registered_at || '',
          u.days_since_registration ?? '',
          u.last_login_at || 'never',
          u.phone_verified ? 'yes' : 'no',
          u.note?.checked ? 'yes' : 'no',
          u.note?.feedback || '',
          u.note?.last_contacted_at || '',
          u.note?.contacted_by || '',
        ]),
      );
    } finally { setDownloading(false); }
  };

  return (
    <div>
      <div style={{display:'flex',gap:8,marginBottom:12,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search email, name, phone, business…"
          value={search} onChange={e=>setSearch(e.target.value)}
          style={{width:280,height:34,fontSize:12}}/>
        <div style={{display:'flex',alignItems:'center',gap:6}}>
          <span style={{fontSize:12,color:'#475569',fontWeight:600}}>Min days inactive:</span>
          <select className="senda-input" value={days} onChange={e=>setDays(Number(e.target.value))}
            style={{height:34,fontSize:12}}>
            {[1, 7, 14, 30, 60, 90].map(d => <option key={d} value={d}>{d} d</option>)}
          </select>
        </div>
        <label style={{display:'flex',alignItems:'center',gap:6,cursor:'pointer',fontSize:12,color:'#475569'}}>
          <input type="checkbox" checked={neverLoggedIn} onChange={e=>setNeverLoggedIn(e.target.checked)}
            style={{accentColor:RED}}/>
          Never logged in only
        </label>
        <SenderStatusChips value={senderStatus} onChange={setSenderStatus}/>
        {allItems.length > 0 && (
          <button onClick={()=>setSelected(prev => {
              const allSelected = allItems.every(it => prev.has(it.user_id));
              const n = new Set(prev);
              if (allSelected) allItems.forEach(it => n.delete(it.user_id));
              else allItems.forEach(it => n.add(it.user_id));
              return n;
            })}
            className="senda-btn senda-btn-sm senda-btn-ghost" style={{fontSize:12}}>
            {allItems.every(it => selected.has(it.user_id)) ? 'Deselect all' : `Select all ${allItems.length.toLocaleString()}`}
          </button>
        )}
        {selected.size > 0 && (
          <>
            <button onClick={()=>setShowComposer(true)} className="senda-btn senda-btn-sm"
              style={{background:BRAND,color:'#fff',border:'none'}}>
              <Send size={13} strokeWidth={2.4}/> Message {selected.size.toLocaleString()}
            </button>
            <button onClick={()=>setSelected(new Set())} className="senda-btn senda-btn-sm senda-btn-ghost"
              style={{fontSize:12,color:'#64748b'}}>Clear</button>
          </>
        )}
        <span style={{fontSize:12,color:'#64748b',marginLeft:'auto'}}>{count.toLocaleString()} users</span>
        <button onClick={handleDownload} disabled={downloading || count === 0}
          style={{display:'inline-flex',alignItems:'center',gap:6,padding:'7px 12px',
            background: (downloading || count===0) ? '#f1f5f9' : RED,
            color: (downloading || count===0) ? '#94a3b8' : '#fff',
            border:'none',borderRadius:7,fontSize:12,fontWeight:700,
            cursor: (downloading || count===0) ? 'not-allowed' : 'pointer'}}>
          <Download size={13} strokeWidth={2.4}/>
          {downloading ? 'Preparing…' : `Download CSV (${count})`}
        </button>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{fontSize:12}}>↻ Refresh</button>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:940}}>
              <thead>
                <tr>
                  <th style={{width:30}}>
                    <input type="checkbox"
                      title="Select all users (every page)"
                      checked={allItems.length > 0 && allItems.every(it => selected.has(it.user_id))}
                      ref={el => { if (el) el.indeterminate = selected.size > 0 && !(allItems.length > 0 && allItems.every(it => selected.has(it.user_id))); }}
                      onChange={e => setSelected(prev => {
                        const n = new Set(prev);
                        if (e.target.checked) allItems.forEach(it => n.add(it.user_id));
                        else allItems.forEach(it => n.delete(it.user_id));
                        return n;
                      })}
                      style={{accentColor:BRAND,cursor:'pointer'}}/>
                  </th>
                  <th>User</th><th>Business</th><th>Sender name</th><th>Phone</th>
                  <th>Days Idle</th><th>Last Login</th><th>Note</th><th style={{width:30}}/>
                </tr>
              </thead>
              <tbody>
                {items.map((it, i) => {
                  const isOpen = openId === it.user_id;
                  return (
                    <React.Fragment key={it.user_id || i}>
                      <tr onClick={() => setOpenId(isOpen ? null : it.user_id)}
                        style={{cursor:'pointer', background: isOpen ? '#fef2f2' : (selected.has(it.user_id) ? '#eff6ff' : undefined)}}>
                        <td onClick={e=>e.stopPropagation()} style={{textAlign:'center'}}>
                          <input type="checkbox" checked={selected.has(it.user_id)} onChange={()=>toggleSel(it.user_id)} style={{accentColor:BRAND,cursor:'pointer'}}/>
                        </td>
                        <td>
                          <div style={{fontWeight:600,fontSize:12,color:'#0f172a'}}>{it.name || '—'}</div>
                          <div style={{fontSize:12,color:'#64748b',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{it.email || '—'}</div>
                        </td>
                        <td style={{fontSize:12,maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{it.business || '—'}</td>
                        <td><SenderNameCell it={it}/></td>
                        <td style={{fontSize:12,fontFamily:'ui-monospace,Menlo,monospace',color:'#475569',whiteSpace:'nowrap'}}>{it.phone || '—'}</td>
                        <td style={{fontSize:12,fontWeight:700,color:RED}}>{it.days_since_registration ?? '—'} d</td>
                        <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
                          {it.last_login_at ? new Date(it.last_login_at).toLocaleDateString() : <span style={{color:RED,fontWeight:700}}>Never</span>}
                        </td>
                        <td style={{fontSize:12,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                          {it.note?.checked && <span style={{display:'inline-block',padding:'1px 6px',borderRadius:99,background:`${GREEN}18`,color:GREEN,fontSize:12,fontWeight:700,marginRight:4}}>✓</span>}
                          {it.note?.feedback || <span style={{color:'#cbd5e1'}}>—</span>}
                        </td>
                        <td style={{textAlign:'center',fontWeight:700,color: isOpen ? RED : '#cbd5e1'}}>{isOpen ? '▾' : '▸'}</td>
                      </tr>
                      {isOpen && (
                        <tr>
                          <td colSpan={9} style={{padding:'14px 18px',background:'#f8fafc',borderTop:`2px solid ${RED}`,borderBottom:'1px solid #e2e8f0'}}>
                            <EngagementNoteEditor
                              note={it.note || {}}
                              variant="user"
                              accent={RED}
                              saving={savingId === it.user_id}
                              onSave={(body) => saveNote(it.user_id, body)}
                            />
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
                {items.length === 0 && (
                  <tr><td colSpan={9} style={{padding:'30px 18px',textAlign:'center',color:'#64748b',fontSize:13}}>No inactive users match this filter.</td></tr>
                )}
              </tbody>
            </table>
          </div>
          <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',justifyContent:'space-between',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <span style={{fontSize:12,color:'#64748b'}}>Page {safePage} of {totalPages} · {count.toLocaleString()} users · ≥ {days} d inactive{neverLoggedIn ? ' · never logged in' : ''}</span>
            <div style={{display:'flex',gap:4}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page === 1} onClick={()=>setPage(1)} style={{opacity: page===1?.4:1}}>«</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page === 1} onClick={()=>setPage(p=>p-1)} style={{opacity: page===1?.4:1}}>‹ Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= totalPages} onClick={()=>setPage(p=>p+1)} style={{opacity: page>=totalPages?.4:1}}>Next ›</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= totalPages} onClick={()=>setPage(totalPages)} style={{opacity: page>=totalPages?.4:1}}>»</button>
            </div>
          </div>
        </div>
      )}

      {showComposer && (
        <MessageComposerModal
          recipients={allItems.filter(u => selected.has(u.user_id))}
          onClose={()=>setShowComposer(false)}
          onSent={()=>setSelected(new Set())}
        />
      )}
    </div>
  );
}

export function EngagementTab() {
  const [view, setView] = useState('approved-senders');
  const views = [
    { id:'approved-senders', label:'Approved Senders', color: BRAND, Icon: Tag },
    { id:'active-users',     label:'Active Users',     color: GREEN, Icon: UserCheck },
    { id:'inactive-users',   label:'Inactive Users',   color: RED,   Icon: UserX },
  ];
  const active = views.find(v => v.id === view);

  return (
    <div className="senda-fade-in">
      <div style={{marginBottom:14}}>
        <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a'}}>Engagement &amp; Outreach</h3>
        <p style={{fontSize:12,color:'#64748b',marginTop:2}}>
          Payment intelligence on approved senders, top-spender retention, and dormant-account follow-up.
          Saves admin notes via <code style={{fontSize:12,color:'#475569'}}>/api/admin/v1/engagement/</code>.
        </p>
      </div>

      <div style={{display:'flex',gap:6,marginBottom:16,flexWrap:'wrap'}}>
        {views.map(v => {
          const isActive = view === v.id;
          return (
            <button key={v.id} onClick={()=>setView(v.id)}
              style={{
                display:'inline-flex',alignItems:'center',gap:6,
                height:34,padding:'0 14px',borderRadius:7,border:'none',cursor:'pointer',
                fontSize:12,fontWeight:600,
                background: isActive ? v.color : '#f1f5f9',
                color:      isActive ? '#fff'   : '#475569',
                transition:'background .12s',
              }}>
              <v.Icon size={14} strokeWidth={2.2}/>
              {v.label}
            </button>
          );
        })}
      </div>

      {view === 'approved-senders' && <ApprovedSendersView/>}
      {view === 'active-users'     && <ActiveUsersView/>}
      {view === 'inactive-users'   && <InactiveUsersView/>}
    </div>
  );
}

export default EngagementTab;
