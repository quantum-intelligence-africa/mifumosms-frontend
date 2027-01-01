import React, { useCallback, useEffect, useState } from 'react';
import { Cell } from 'recharts';
import { AlertTriangle, RefreshCw, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { AppContext, BASE_URL, BRAND, Badge, ErrorState, GREEN, LoadingState, RED, adminFetch, getToken, todayIso } from '../core';

// ─── System SMS Log Tab ─────────────────────────────────────────────────────────
// Browse every logged outbound SMS (SystemOutboundSMSLog) with search + filters.
// Backed by /api/admin/v1/system-sms-logs (+ /categories for the dropdown).
// ─── SMS by Sender ───────────────────────────────────────────────────────────
// Two sub-tabs inside one page:
//   • "By sender ID" — every partner/tenant sender ID with sent/failed totals
//     (GET /api/admin/v1/system-sms-logs/by-sender), for at-a-glance monitoring.
//   • "Browse messages" — pick one sender and read its individual messages.
export function SmsBySenderPage() {
  const [tab, setTab] = useState('summary'); // 'summary' | 'browse' | 'balances'
  const TabBtn = ({ id, label }) => (
    <button
      type="button"
      onClick={() => setTab(id)}
      className="senda-btn senda-btn-sm"
      style={{
        height: 34, border: 'none', borderRadius: 8, fontWeight: 700, fontSize: 13,
        background: tab === id ? BRAND : 'transparent',
        color: tab === id ? '#fff' : '#475569',
      }}
    >{label}</button>
  );
  return (
    <div className="senda-fade-in">
      <div style={{display:'flex',gap:4,marginBottom:16,padding:4,background:'#f1f5f9',borderRadius:10,width:'fit-content'}}>
        <TabBtn id="summary" label="By sender ID" />
        <TabBtn id="browse"  label="Browse messages" />
        <TabBtn id="balances" label="Customer balance history" />
      </div>
      {tab === 'summary' ? <SmsBySenderSummary/> : tab === 'browse' ? <SmsBySenderTab/> : <CustomerBalanceHistory/>}
    </div>
  );
}

// ─── Customer balance history ─────────────────────────────────────────────────
// How many SMS each customer had on a chosen day and time (GET /api/admin/v1/sms-balance-history), and one customer's balance step by step
// (GET /api/admin/v1/sms-balance-history/<tenant_id>). The history only exists from the day it was switched on.
function CustomerBalanceHistory() {
  const { onLogout } = React.useContext(AppContext);
  const todayIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const dayIso = (offset) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const num = (n) => (n === null || n === undefined ? '—' : Number(n).toLocaleString());

  const [date, setDate]       = useState(todayIso());
  const [time, setTime]       = useState('');
  const [search, setSearch]   = useState('');
  const [debSearch, setDebSearch] = useState('');
  const [sort, setSort]       = useState('balance_desc');
  const [only, setOnly]       = useState('');
  const [page, setPage]       = useState(1);
  const [rows, setRows]       = useState([]);
  const [meta, setMeta]       = useState({});
  const [info, setInfo]       = useState({});
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  const [detail, setDetail]   = useState(null);        // the customer opened for a step-by-step view
  const [timeline, setTimeline] = useState(null);
  const [tlFrom, setTlFrom]   = useState(dayIso(-6));
  const [tlTo, setTlTo]       = useState(todayIso());
  const [tlLoading, setTlLoading] = useState(false);

  useEffect(() => { const t = setTimeout(() => { setDebSearch(search.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [search]);

  const load = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page: String(page), limit: '50', sort });
    if (date) qs.set('date', date);
    if (time) qs.set('time', time);
    if (debSearch) qs.set('search', debSearch);
    if (only) qs.set('only', only);
    adminFetch(`/api/admin/v1/sms-balance-history?${qs.toString()}`, {}, onLogout)
      .then(res => {
        if (res.success) { setRows(res.data || []); setMeta(res.meta || {}); setInfo({ at: res.at, starts: res.history_starts }); }
        else setError(res.error?.message || 'Could not load the balances.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [date, time, debSearch, sort, only, page, onLogout]);
  useEffect(() => { load(); }, [load]);

  const openCustomer = (row, from = tlFrom, to = tlTo) => {
    setDetail(row); setTimeline(null); setTlLoading(true);
    adminFetch(`/api/admin/v1/sms-balance-history/${row.tenant_id}?date_from=${from}&date_to=${to}`, {}, onLogout)
      .then(res => { setTlLoading(false); if (res.success) setTimeline(res.data); })
      .catch(() => setTlLoading(false));
  };

  const fmtMoment = (iso) => iso ? new Date(iso).toLocaleString() : '—';
  const label = (txt) => <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>{txt}</label>;

  return (
    <div>
      <div className="senda-card" style={{padding:16, marginBottom:16}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(170px,1fr))',gap:10}}>
          <div>{label('Day')}<input type="date" className="senda-input" value={date} onChange={e => { setDate(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}/></div>
          <div>{label('Time (optional)')}<input type="time" className="senda-input" value={time} onChange={e => { setTime(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}/></div>
          <div>{label('Customer')}<input className="senda-input" placeholder="Name or id…" value={search} onChange={e => setSearch(e.target.value)} style={{height:38,fontSize:13}}/></div>
          <div>{label('Sort')}
            <select className="senda-input" value={sort} onChange={e => { setSort(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}>
              <option value="balance_desc">Most SMS at that time</option>
              <option value="balance_asc">Fewest SMS at that time</option>
              <option value="used_desc">Most used by then</option>
              <option value="now_desc">Most SMS now</option>
              <option value="name">Name</option>
            </select>
          </div>
          <div>{label('Show')}
            <select className="senda-input" value={only} onChange={e => { setOnly(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}>
              <option value="">All customers</option>
              <option value="known">Only with a record then</option>
              <option value="changed">Only whose balance changed since</option>
            </select>
          </div>
        </div>
        <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginTop:10}}>
          <span style={{fontSize:12,color:'#64748b',fontWeight:700}}>Quick:</span>
          <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => { setDate(todayIso()); setTime(''); setPage(1); }}>Today (now)</button>
          <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => { setDate(dayIso(-1)); setTime(''); setPage(1); }}>End of yesterday</button>
          <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => { setDate(dayIso(-1)); setTime('00:00'); setPage(1); }}>Start of yesterday</button>
          <span style={{fontSize:12,color:'#334155'}}>
            Balance as at <b>{info.at ? `${info.at.date}${info.at.time ? ' ' + info.at.time : ' end of day'}` : '…'}</b>
            {info.starts ? <> · history starts <b>{fmtMoment(info.starts)}</b></> : ' · history has not started yet'} (server time)
          </span>
        </div>
        <div style={{fontSize:12,color:'#92400e',marginTop:8}}>
          Balances are recorded from the day this was switched on. For a moment before a customer's first record the table says <b>not recorded</b> — it is never guessed.
        </div>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={load}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:900}}>
              <thead><tr>
                <th>Customer</th><th style={{textAlign:'right'}}>SMS at that time</th><th style={{textAlign:'right'}}>Used by then</th>
                <th style={{textAlign:'right'}}>SMS now</th><th style={{textAlign:'right'}}>Change since</th><th style={{textAlign:'right'}}>Used since</th><th></th>
              </tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={7} style={{textAlign:'center',color:'#64748b',padding:24}}>No customers found.</td></tr>}
                {rows.map(r => (
                  <tr key={r.tenant_id}>
                    <td style={{fontWeight:600}}>{r.tenant_name}</td>
                    <td style={{textAlign:'right',fontWeight:700,color:r.known ? '#0f172a' : '#94a3b8'}}>{r.known ? num(r.balance_at) : 'not recorded'}</td>
                    <td style={{textAlign:'right'}}>{num(r.total_used_at)}</td>
                    <td style={{textAlign:'right'}}>{num(r.balance_now)}</td>
                    <td style={{textAlign:'right',color:r.change_since < 0 ? RED : r.change_since > 0 ? GREEN : '#64748b'}}>{r.change_since === null ? '—' : (r.change_since > 0 ? '+' : '') + num(r.change_since)}</td>
                    <td style={{textAlign:'right'}}>{num(r.used_since)}</td>
                    <td><button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => openCustomer(r)}>Step by step</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'10px 14px',fontSize:12,color:'#64748b'}}>
            <span>{num(meta.total)} customers</span>
            <span style={{display:'flex',gap:8,alignItems:'center'}}>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</button>
              Page {page} of {meta.total_pages || 1}
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= (meta.total_pages || 1)} onClick={() => setPage(p => p + 1)}>Next</button>
            </span>
          </div>
        </div>
      )}

      {detail && (
        <div style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',zIndex:80,display:'flex',justifyContent:'flex-end'}} onClick={() => setDetail(null)}>
          <div className="senda-card" style={{width:'min(560px,100%)',height:'100%',overflowY:'auto',padding:20,borderRadius:0}} onClick={e => e.stopPropagation()}>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',marginBottom:12}}>
              <div>
                <div style={{fontSize:16,fontWeight:700,color:'#0f172a'}}>{detail.tenant_name}</div>
                <div style={{fontSize:12,color:'#64748b'}}>SMS balance, step by step · now <b>{num(detail.balance_now)}</b></div>
              </div>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setDetail(null)}>Close</button>
            </div>
            <div style={{display:'flex',gap:8,alignItems:'flex-end',flexWrap:'wrap',marginBottom:12}}>
              <div>{label('From')}<input type="date" className="senda-input" value={tlFrom} onChange={e => setTlFrom(e.target.value)} style={{height:36,fontSize:13}}/></div>
              <div>{label('To')}<input type="date" className="senda-input" value={tlTo} onChange={e => setTlTo(e.target.value)} style={{height:36,fontSize:13}}/></div>
              <button type="button" className="senda-btn senda-btn-sm" style={{height:36,background:BRAND,color:'#fff',border:'none'}} onClick={() => openCustomer(detail, tlFrom, tlTo)}>Show</button>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:36}} onClick={() => { setTlFrom(todayIso()); setTlTo(todayIso()); openCustomer(detail, todayIso(), todayIso()); }}>Today</button>
            </div>
            {tlLoading ? <LoadingState/> : !timeline ? null : (
              <>
                <div style={{fontSize:12.5,color:'#334155',marginBottom:8}}>
                  {timeline.opening ? <>Opening balance (last record before {timeline.period.from}): <b>{num(timeline.opening.balance)}</b> at {fmtMoment(timeline.opening.at)}</> : <>No record before {timeline.period.from}.</>}
                </div>
                <table className="senda-table" style={{width:'100%'}}>
                  <thead><tr><th>When</th><th style={{textAlign:'right'}}>Balance</th><th style={{textAlign:'right'}}>Used</th><th style={{textAlign:'right'}}>Added</th><th style={{textAlign:'right'}}>Unpaid</th></tr></thead>
                  <tbody>
                    {timeline.steps.length === 0 && <tr><td colSpan={5} style={{textAlign:'center',color:'#64748b',padding:18}}>The balance did not change in this period.</td></tr>}
                    {timeline.steps.map((s, i) => (
                      <tr key={i}>
                        <td style={{fontSize:12}}>{fmtMoment(s.at)}</td>
                        <td style={{textAlign:'right',fontWeight:700}}>{num(s.balance)}</td>
                        <td style={{textAlign:'right',color:s.used ? RED : '#94a3b8'}}>{s.used ? '−' + num(s.used) : '—'}</td>
                        <td style={{textAlign:'right',color:s.added ? GREEN : '#94a3b8'}}>{s.added ? '+' + num(s.added) : '—'}</td>
                        <td style={{textAlign:'right',color:s.unpaid ? '#b45309' : '#94a3b8',fontWeight:s.unpaid ? 800 : 400}}>{s.unpaid ? num(s.unpaid) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <div style={{fontSize:12,color:'#64748b',marginTop:8,lineHeight:1.55}}>
                  <b>Unpaid</b> = SMS that were sent although the balance could not cover them (the balance was cut off at 0). Rows are one per minute at most: a big send shows as a few rows, not one per SMS.
                  {timeline.truncated && <span style={{color:'#b91c1c'}}> Only the first {num(timeline.steps.length)} steps are shown; pick a shorter period.</span>}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// Aggregate: one row per sender ID with total / sent / failed, so admins can
// monitor all partner sender IDs at once. Backed by the by-sender aggregation
// over SystemOutboundSMSLog (which now records every partner/tenant API send).
function SmsBySenderSummary() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [detailSender, setDetailSender] = useState(null); // sender row opened in drawer
  const [batches, setBatches]   = useState([]);
  const [bLoading, setBLoading] = useState(false);
  const [bError, setBError]     = useState(null);
  const [busy, setBusy]         = useState(''); // message_id being resent/notified
  const [selected, setSelected] = useState(() => new Set()); // message_ids checked in the drawer
  const [resendingSelected, setResendingSelected] = useState(false);
  const [audit, setAudit]               = useState(null);     // the one-day audit of the opened sender
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditErr, setAuditErr]         = useState(null);
  const [auditDate, setAuditDate]       = useState('');       // YYYY-MM-DD, today when the drawer opens
  const [timeFrom, setTimeFrom]         = useState('');       // HH:MM, empty = from the start of the day
  const [timeTo, setTimeTo]             = useState('');       // HH:MM, empty = to the end of the day
  const [allDates, setAllDates]         = useState(false);    // the failed list: only this day, or every date (the page's own date filters)
  const [checking, setChecking]         = useState(false);    // asking the provider for the real status
  const [tx, setTx]                     = useState({ loading: false, data: null, error: '' });   // Textify's own records for the period
  const [checkNote, setCheckNote]       = useState('');
  const [progress, setProgress]         = useState(null);     // { done, total } while "resend all" runs
  const [search, setSearch]     = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusF, setStatusF]   = useState('all');
  const [userType, setUserType] = useState('all'); // all | direct | partner
  const [tenantF, setTenantF]   = useState('');
  const [debTenant, setDebTenant] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo]     = useState('');
  const [page, setPage]         = useState(1);
  const [items, setItems]       = useState([]);
  const [meta, setMeta]         = useState({});
  const [summary, setSummary]   = useState({ senders:0, total:0, sent:0, failed:0 });
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const PER = 20;

  useEffect(() => { const t=setTimeout(()=>{ setDebounced(search); setPage(1); },350); return ()=>clearTimeout(t); }, [search]);
  useEffect(() => { const t=setTimeout(()=>{ setDebTenant(tenantF); setPage(1); },400); return ()=>clearTimeout(t); }, [tenantF]);

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page:String(page), limit:String(PER) });
    if (statusF !== 'all')   qs.set('status', statusF);
    if (userType !== 'all')  qs.set('user_type', userType);
    if (debounced.trim())    qs.set('sender_id', debounced.trim());
    if (debTenant.trim())    qs.set('tenant', debTenant.trim());
    if (dateFrom)            qs.set('date_from', dateFrom);
    if (dateTo)              qs.set('date_to', dateTo);
    adminFetch(`/api/admin/v1/system-sms-logs/by-sender?${qs.toString()}`, {}, onLogout)
      .then(res => {
        if (res.success) {
          setItems(res.data || []);
          setMeta(res.meta || {});
          setSummary(res.summary || { senders:0, total:0, sent:0, failed:0 });
        } else {
          setError(res.error?.message || 'Failed to load sender summary.');
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, statusF, userType, debounced, debTenant, dateFrom, dateTo, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const pages = meta.total_pages || 1;
  const total = meta.total || 0;
  const groupLabel = {fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'};
  const statGrid = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(120px,1fr))',gap:12,marginBottom:16};

  const resetFilters = () => {
    setSearch(''); setDebounced(''); setStatusF('all'); setUserType('all');
    setTenantF(''); setDebTenant(''); setDateFrom(''); setDateTo(''); setPage(1);
  };

  const todayLocal = () => new Date().toLocaleDateString('en-CA');          // YYYY-MM-DD on this computer
  // Load the audit of one day for a sender, and the batches that failed that day (or on every date when asked).
  const loadDrawer = (sender, date, all, tf = timeFrom, tt = timeTo) => {
    setBatches([]); setBError(null); setBLoading(true); setSelected(new Set());
    const qs = new URLSearchParams({ sender, limit:'50' });
    if (debTenant.trim()) qs.set('tenant', debTenant.trim());
    if (all) { if (dateFrom) qs.set('date_from', dateFrom); if (dateTo) qs.set('date_to', dateTo); }
    else { qs.set('date', date); if (tf) qs.set('time_from', tf); if (tt) qs.set('time_to', tt); }
    adminFetch(`/api/admin/v1/system-sms-logs/sender-failures?${qs.toString()}`, {}, onLogout)
      .then(res => {
        if (res.success) setBatches(res.data || []);
        else setBError(res.error?.message || 'Failed to load failed batches.');
      })
      .catch(e => setBError(e.message))
      .finally(() => setBLoading(false));
    setAudit(null); setAuditErr(null); setAuditLoading(true); setTx({ loading: false, data: null, error: '' });
    const aq = new URLSearchParams({ sender, date });
    if (tf) aq.set('time_from', tf);
    if (tt) aq.set('time_to', tt);
    if (debTenant.trim()) aq.set('tenant', debTenant.trim());
    adminFetch(`/api/admin/v1/system-sms-logs/sender-audit?${aq.toString()}`, {}, onLogout)
      .then(res => { if (res.success !== false && res.totals) setAudit(res); else if (res.data?.totals) setAudit(res.data); else setAuditErr(res.error?.message || 'Could not load the audit.'); })
      .catch(e => setAuditErr(e.message))
      .finally(() => setAuditLoading(false));
  };
  const openSender = (sender) => {
    const d = todayLocal();
    setDetailSender(sender); setAuditDate(d); setAllDates(false); setProgress(null); setTimeFrom(''); setTimeTo(''); setCheckNote('');
    loadDrawer(sender, d, false, '', '');
  };
  const refreshBatches = () => { if (detailSender) loadDrawer(detailSender, auditDate, allDates, timeFrom, timeTo); };
  const changeAuditDate = (d) => { if (!d) return; setAuditDate(d); loadDrawer(detailSender, d, allDates, timeFrom, timeTo); };
  const changeTimes = (tf, tt) => { setTimeFrom(tf); setTimeTo(tt); loadDrawer(detailSender, auditDate, allDates, tf, tt); };
  const changeAllDates = (v) => { setAllDates(v); loadDrawer(detailSender, auditDate, v, timeFrom, timeTo); };
  const hoursText = (w) => (w && !w.whole_day ? ` from ${w.time_from || '00:00'} to ${w.time_to || '23:59'}` : '');

  // Ask the SMS provider (Textify...) for the real status of what it has not confirmed yet. The answers are recorded in the background, so the audit is
  // read again twice afterwards.
  const checkProvider = () => {
    setChecking(true); setCheckNote('');
    const body = { sender: detailSender, date: auditDate, time_from: timeFrom, time_to: timeTo };
    if (debTenant.trim()) body.tenant = debTenant.trim();
    adminFetch('/api/admin/v1/system-sms-logs/sender-audit/check-provider', { method: 'POST', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        setChecking(false);
        if (!res.success) { showToast(res.error?.message || 'Could not ask the provider.', 'error'); return; }
        const d = res.data || {};
        setCheckNote(d.recipients_to_check
          ? `Asking the provider about ${d.recipients_to_check.toLocaleString()} recipient(s) in ${d.queued_batches} batch(es)${d.left_for_next_click ? `; ${d.left_for_next_click.toLocaleString()} more are left, click again after this finishes` : ''}. The numbers update by themselves in a moment.`
          : d.no_provider ? 'The provider of this sender ID is not set, so it cannot be asked.' : 'Nothing is waiting for the provider to confirm.');
        const reload = () => loadDrawer(detailSender, auditDate, allDates, timeFrom, timeTo);
        setTimeout(reload, 8000); setTimeout(reload, 25000);
      })
      .catch(e => { setChecking(false); showToast(e.message, 'error'); });
  };

  // Textify's own message list for this sender name and period. One call reads for up to about 50 seconds; when the period is further back it says so and
  // "Keep searching" continues from where it stopped, adding the figures up.
  const mergeTx = (x, y) => {
    const by = { ...x.by_status };
    Object.entries(y.by_status || {}).forEach(([k, v]) => { by[k] = (by[k] || 0) + v; });
    const rs = {};
    [...(x.failure_reasons || []), ...(y.failure_reasons || [])].forEach(r => { rs[r.reason] = (rs[r.reason] || 0) + r.count; });
    return { ...y, by_status: by, sender_messages: x.sender_messages + y.sender_messages, units: x.units + y.units,
      failure_reasons: Object.entries(rs).map(([reason, count]) => ({ reason, count })).sort((p, q) => q.count - p.count).slice(0, 10),
      failed: [...(x.failed || []), ...(y.failed || [])], failed_truncated: x.failed_truncated || y.failed_truncated,
      other_senders_in_window: x.other_senders_in_window + y.other_senders_in_window, rows_scanned: x.rows_scanned + y.rows_scanned, pages: x.pages + y.pages };
  };
  const fetchTextify = (keepGoing) => {
    const before = keepGoing ? tx.data : null;
    setTx(s => ({ ...s, loading: true, error: '' }));
    const body = { sender: detailSender, date: auditDate, time_from: timeFrom, time_to: timeTo };
    if (before?.next_page) body.start_page = before.next_page;
    adminFetch('/api/admin/v1/system-sms-logs/sender-audit/textify-compare', { method: 'POST', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        if (!res.success) { setTx(s => ({ ...s, loading: false, error: res.error?.message || 'Could not read Textify.' })); return; }
        setTx({ loading: false, error: '', data: before ? mergeTx(before, res.data) : res.data });
      })
      .catch(e => setTx(s => ({ ...s, loading: false, error: e.message })));
  };
  const downloadTextifyFailedCsv = () => {
    const rows = [['Phone', 'Status at Textify', 'Reason', 'Created at Textify'], ...((tx.data?.failed) || []).map(f => [f.phone, f.status, f.reason, f.at])];
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = `textify-failed-${detailSender}-${auditDate}.csv`;
    link.click();
  };

  const downloadFailedCsv = () => {
    const rows = [['Phone', 'Reason', 'Time', 'Batch id', 'Also sent in this period'], ...((audit?.failed_recipients) || []).map(f => [f.phone, f.error, f.at, f.message_id, f.also_sent ? `yes (${f.also_sent})` : 'no'])];
    const csv = rows.map(r => r.map(c => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\r\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
    link.download = `failed-${detailSender}-${audit?.date || auditDate}.csv`;
    link.click();
  };

  const doResend = (mid) => {
    if (!window.confirm("Resend the failed recipients of this batch?\n\nThis re-sends only the numbers that failed (never the ones already sent) and charges the tenant's SMS balance.")) return;
    setBusy(mid);
    adminFetch('/api/admin/v1/system-sms-logs/resend-batch',
      { method:'POST', body: JSON.stringify({ message_id: mid }) }, onLogout)
      .then(res => {
        if (res.success) {
          showToast(res.message || 'Batch resent.', 'success');
          refreshBatches(); fetchData();
        } else {
          showToast(res.error?.message || 'Resend failed.', 'error');
        }
      })
      .catch(e => showToast(e.message, 'error'))
      .finally(() => setBusy(''));
  };

  const doNotify = (mid) => {
    setBusy(mid);
    adminFetch('/api/admin/v1/system-sms-logs/notify-resend',
      { method:'POST', body: JSON.stringify({ message_id: mid }) }, onLogout)
      .then(res => showToast(
        res.success ? (res.message || 'User notified.') : (res.error?.message || 'Notify failed.'),
        res.success ? 'success' : 'error'))
      .catch(e => showToast(e.message, 'error'))
      .finally(() => setBusy(''));
  };

  const toggleSelect = (mid) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(mid)) next.delete(mid); else next.add(mid);
      return next;
    });
  };
  const allSelected = batches.length > 0 && selected.size === batches.length;
  const toggleSelectAll = () => {
    setSelected(allSelected ? new Set() : new Set(batches.map(b => b.message_id)));
  };

  // Resend every checked batch, one after another (same endpoint as a single
  // "Resend N failed" click), then reload the drawer once at the end.
  const doResendSelected = async (idsArg, skipConfirm = false) => {
    const ids = Array.isArray(idsArg) ? idsArg : [...selected];
    if (ids.length === 0) return;
    if (!skipConfirm && !window.confirm(`Resend the failed recipients of ${ids.length} selected batch(es)?\n\nThis re-sends only the numbers that failed in each batch and charges each batch's tenant SMS balance.`)) return;
    setResendingSelected(true);
    let batchesOk = 0, batchesErr = 0, sentTotal = 0, failedTotal = 0;
    // Real per-batch error reasons (e.g. "NO_PROVIDER: ...", "INSUFFICIENT_CREDITS: ...")
    // instead of just a count — a bare "N errored" gives no way to diagnose why.
    const errorMessages = new Set();
    for (const mid of ids) {
      setBusy(mid);
      try {
        const res = await adminFetch('/api/admin/v1/system-sms-logs/resend-batch',
          { method:'POST', body: JSON.stringify({ message_id: mid }) }, onLogout);
        if (res.success) {
          batchesOk++;
          sentTotal += res.data?.sent || 0;
          failedTotal += res.data?.failed || 0;
        } else {
          batchesErr++;
          errorMessages.add(res.error?.message || 'Unknown error');
          if (/INSUFFICIENT|insufficient/.test(`${res.error?.code || ''} ${res.error?.message || ''}`)) break;   // the credits ran out: stop here
        }
      } catch (e) {
        batchesErr++;
        errorMessages.add(e.message || 'Network error');
      }
      setProgress({ done: ids.indexOf(mid) + 1, total: ids.length });
    }
    setProgress(null);
    setBusy(''); setResendingSelected(false); setSelected(new Set());
    let msg = `Resent ${ids.length} batch(es): ${sentTotal} recipient(s) sent, ${failedTotal} still failed`;
    if (batchesErr) {
      msg += `, ${batchesErr} batch(es) errored — ${[...errorMessages].join(' | ')}`;
    }
    showToast(msg, batchesErr ? 'error' : 'success');
    refreshBatches(); fetchData();
  };

  // Every failed batch of the chosen day (all pages), resent one after another. Failed SMS cost nothing; only the ones that now go through are charged.
  const resendAllFailed = async () => {
    if (!audit || !audit.totals.failed) return;
    const reasons = (audit.failure_reasons || []).slice(0, 3).map(r => `  • ${r.reason} (${r.count.toLocaleString()})`).join('\n');
    const balance = (audit.tenants || []).map(t => `${t.tenant_name}: ${t.balance_now.toLocaleString()} credits now`).join('; ');
    if (!window.confirm(`Resend all ${audit.totals.failed.toLocaleString()} failed SMS of ${audit.date}${hoursText(audit.window)} (${audit.totals.failed_batches.toLocaleString()} sends)?\n\nWhy they failed:\n${reasons || '  (no reason recorded)'}\n\nNumbers that failed for a permanent reason (invalid or blocked) will fail again. Each SMS that now goes through is charged to the tenant (about 1 credit each). ${balance}\n\nIt stops by itself if the credits run out.`)) return;
    setResendingSelected(true);
    const ids = [];
    for (let p = 1; p <= 20; p++) {
      const qs = new URLSearchParams({ sender: detailSender, limit: '100', page: String(p), date: auditDate });
      if (timeFrom) qs.set('time_from', timeFrom);
      if (timeTo) qs.set('time_to', timeTo);
      if (debTenant.trim()) qs.set('tenant', debTenant.trim());
      const res = await adminFetch(`/api/admin/v1/system-sms-logs/sender-failures?${qs.toString()}`, {}, onLogout);
      if (!res.success) break;
      (res.data || []).forEach(x => ids.push(x.message_id));
      if (!res.meta?.has_next) break;
    }
    setResendingSelected(false);
    if (!ids.length) { showToast('No failed sends found for that period.', 'error'); return; }
    await doResendSelected(ids, true);
  };

  const StatChip = ({ label, value, color }) => (
    <div className="senda-card" style={{padding:'12px 16px', flex:'1 1 120px', minWidth:120}}>
      <p style={{fontSize:12,color:'#64748b',margin:0,fontWeight:600}}>{label}</p>
      <p style={{fontSize:20,fontWeight:700,color:color||'#0f172a',margin:'2px 0 0'}}>{(value||0).toLocaleString()}</p>
    </div>
  );

  const lbl = {fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4};

  const num = (n) => (n ?? 0).toLocaleString();
  const Cell = ({ label, value, color, hint }) => (
    <div style={{flex:'1 1 110px',minWidth:104,padding:'8px 10px',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10}} title={hint}>
      <div style={{fontSize:12,color:'#64748b',fontWeight:700}}>{label}</div>
      <div style={{fontSize:19,fontWeight:700,color:color||'#0f172a',marginTop:2}}>{value}</div>
    </div>
  );
  const auditPanel = (
    <div style={{marginBottom:16}}>
      <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:10}}>
        <b style={{fontSize:13,color:'#0f172a'}}>Audit of</b>
        <input type="date" className="senda-input" style={{height:32,fontSize:12.5,width:150}} max={todayLocal()} value={auditDate} onChange={e => changeAuditDate(e.target.value)} />
        <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => changeAuditDate(todayLocal())} style={{height:32}}>Today</button>
        <label style={{display:'flex',alignItems:'center',gap:6,fontSize:12,color:'#475569'}}>From
          <input type="time" className="senda-input" style={{height:32,fontSize:12.5,width:110}} value={timeFrom} onChange={e => changeTimes(e.target.value, timeTo)} />
        </label>
        <label style={{display:'flex',alignItems:'center',gap:6,fontSize:12,color:'#475569'}}>to
          <input type="time" className="senda-input" style={{height:32,fontSize:12.5,width:110}} value={timeTo} onChange={e => changeTimes(timeFrom, e.target.value)} />
        </label>
        {(timeFrom || timeTo) && <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => changeTimes('', '')} style={{height:32}}>Whole day</button>}
        <label style={{display:'flex',alignItems:'center',gap:6,fontSize:12,color:'#475569',cursor:'pointer'}}>
          <input type="checkbox" checked={allDates} onChange={e => changeAllDates(e.target.checked)} /> Failed list: every date
        </label>
      </div>
      {auditLoading ? <div style={{fontSize:12.5,color:'#64748b',padding:'10px 0'}}>Working out the audit…</div>
        : auditErr ? <div style={{fontSize:12.5,color:'#b91c1c'}}>{auditErr}</div>
        : audit && (() => {
          const t = audit.totals;
          const isTextify = (audit.provider?.names || []).some(n => /textify/i.test(n));
          const peak = [...(audit.by_hour || [])].sort((x, y) => (y.sent + y.failed) - (x.sent + x.failed))[0];
          const maxH = Math.max(1, ...(audit.by_hour || []).map(h => h.sent + h.failed));
          return (
            <div>
              <div style={{fontSize:13,color:'#0f172a',lineHeight:1.55,marginBottom:10}}>
                On <b>{audit.date}</b>{audit.window && !audit.window.whole_day && <> between <b>{audit.window.time_from || '00:00'}</b> and <b>{audit.window.time_to || '23:59'}</b></>}, <b>{num(t.attempts)}</b> SMS were attempted under <b>{detailSender}</b>:
                {' '}<b style={{color:GREEN}}>{num(t.sent)} sent</b> and <b style={{color:RED}}>{num(t.failed)} failed</b>.
                {' '}Credits charged: <b>{num(t.credits_used)}</b> (every SMS the provider accepted; one that failed when it was sent costs nothing).
              </div>
              <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:12}}>
                <Cell label="Attempted" value={num(t.attempts)} hint="Every recipient the system tried to send to that day" />
                <Cell label="Sent" value={num(t.sent)} color={GREEN} />
                <Cell label="Failed" value={num(t.failed)} color={RED} />
                <Cell label="Credits used" value={num(t.credits_used)} color={BRAND} hint="Sent recipients x message segments" />
                <Cell label="Different numbers" value={num(t.distinct_numbers)} hint="How many different phone numbers were tried" />
              </div>

              {(audit.tenants || []).map(tn => (
                <div key={tn.tenant_id} style={{border:'1px solid #dbeafe',background:'#f8fbff',borderRadius:10,padding:'10px 12px',marginBottom:12}}>
                  <div style={{fontSize:12.5,fontWeight:700,color:'#0f172a',marginBottom:6}}>SMS credits of {tn.tenant_name}</div>
                  {tn.opening_estimate == null ? (
                    <div style={{fontSize:12,color:'#64748b'}}>Balance now: <b>{num(tn.balance_now)}</b> credits. The balance before a period older than 31 days cannot be worked out from here.</div>
                  ) : (
                    <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'stretch'}}>
                      <Cell label={audit.window?.whole_day ? 'Before (start of day)' : `Before (${audit.window?.time_from || '00:00'})`} value={num(tn.opening_estimate)} color="#0f172a" hint="Worked out: balance now + everything charged since then − everything added since then" />
                      <Cell label={audit.window?.whole_day ? '+ Added that day' : '+ Added in this period'} value={num(tn.credits_added_that_day)} color={GREEN} hint={(tn.added_details || []).map(a => `${a.kind}: ${a.credits}`).join(', ') || 'No purchases that day'} />
                      <Cell label={audit.window?.whole_day ? '− Used that day' : '− Used in this period'} value={num(tn.credits_charged_that_day)} color={RED} hint="Charged for ALL this organization's senders in this period" />
                      <Cell label={audit.window?.whole_day ? '= End of day' : `= After (${audit.window?.time_to || '23:59'})`} value={num(tn.closing_estimate)} color={BRAND} hint="Worked out from the figures on its left" />
                      <Cell label="Now" value={num(tn.balance_now)} color="#475569" hint="The balance at this moment" />
                    </div>
                  )}
                  <div style={{fontSize:12,color:'#64748b',marginTop:6,lineHeight:1.5}}>
                    {tn.opening_estimate != null && <>Before = balance now + everything charged since then − everything added since then. Used covers all this organization's sender IDs ({num(tn.sender_credits_used)} of it by {detailSender}). The system keeps no balance history, so this is worked out, not read.</>}
                  </div>
                  {!tn.balance_check.consistent && (
                    <div style={{fontSize:12,color:'#92400e',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:8,padding:'6px 10px',marginTop:6}}>
                      The balance does not add up: purchased − used is {num(tn.balance_check.expected)}, but the balance is {num(tn.balance_check.actual)} (difference {num(tn.balance_check.difference)}). Credits were changed another way (a manual top-up or correction), so the figures above are approximate.
                    </div>
                  )}
                </div>
              ))}

              {audit.provider && (
                <div style={{border:'1px solid #e2e8f0',borderRadius:10,padding:'10px 12px',marginBottom:12}}>
                  <div style={{fontSize:12.5,fontWeight:700,color:'#0f172a',marginBottom:6}}>
                    What the provider says{(audit.provider.names || []).length ? ` (${audit.provider.names.join(', ')})` : ''}
                  </div>
                  <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:8}}>
                    <Cell label="Confirmed delivered" value={num(audit.provider.delivered)} color={GREEN} hint="The provider's own delivery report says delivered" />
                    <Cell label="Accepted, not confirmed" value={num(audit.provider.sent_unconfirmed)} color="#b45309" hint={`${num(audit.provider.unconfirmed_checkable)} of them can be asked about now`} />
                    <Cell label="Failed after sending" value={num(audit.provider.failed_by_report)} color={RED} hint="Accepted, then the provider reported undelivered or failed. These were still charged." />
                    <Cell label="Failed when sent" value={num(audit.provider.failed_at_send)} color={RED} hint="The provider refused them straight away. Not charged." />
                  </div>
                  <div style={{fontSize:12,color:'#64748b',lineHeight:1.55,marginBottom:8}}>
                    "Sent" above means the provider accepted the SMS. "Confirmed delivered" is what the provider itself reported afterwards.
                    {audit.provider.unconfirmed_checkable > 0
                      ? <> Press the button to ask the provider about the {num(audit.provider.unconfirmed_checkable)} that it has not confirmed yet; it is asked message by message, nothing is sent and no credits are spent.</>
                      : isTextify ? <> Textify does not give us a message id when we send, so individual SMS cannot be checked one by one here. Use <b>Textify's own records</b> below to see what Textify itself recorded.</> : null}
                  </div>
                  {audit.provider.unconfirmed_checkable > 0 && (
                    <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
                      <button type="button" className="senda-btn senda-btn-sm" disabled={checking} onClick={checkProvider}
                        style={{height:34,background:BRAND,color:'#fff',border:'none',opacity:checking ? .5 : 1}}>
                        {checking ? 'Asking…' : `Check ${num(audit.provider.unconfirmed_checkable)} with the provider now`}
                      </button>
                      {checkNote && <span style={{fontSize:12,color:'#334155'}}>{checkNote}</span>}
                    </div>
                  )}
                  {isTextify && (() => {
                    const d = tx.data;
                    const by = d?.by_status || {};
                    const inProgress = ['sending', 'processing', 'processing_status', 'scheduled'].reduce((n, k) => n + (by[k] || 0), 0);
                    const known = ['delivered', 'sent', 'undelivered', 'failed', 'sending', 'processing', 'processing_status', 'scheduled'];
                    const otherStatus = Object.entries(by).filter(([k]) => !known.includes(k)).reduce((n, [, v]) => n + v, 0);
                    const accepted = t.sent + (audit.provider.failed_by_report || 0);          // what we recorded as accepted by Textify
                    return (
                      <div style={{marginTop:10,borderTop:'1px dashed #e2e8f0',paddingTop:10}}>
                        <div style={{fontSize:12.5,fontWeight:700,color:'#0f172a',marginBottom:4}}>Textify's own records for this period</div>
                        <div style={{fontSize:12,color:'#64748b',lineHeight:1.55,marginBottom:8}}>
                          Reads Textify's message list for the sender name {detailSender} in this period and shows Textify's own status for each. Nothing is sent or charged.
                        </div>
                        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap',marginBottom:8}}>
                          <button type="button" className="senda-btn senda-btn-sm" disabled={tx.loading} onClick={() => fetchTextify(false)}
                            style={{height:34,background:BRAND,color:'#fff',border:'none',opacity:tx.loading ? .5 : 1}}>
                            {tx.loading ? 'Reading Textify…' : d ? 'Read Textify again' : "Fetch Textify's own records"}
                          </button>
                          {tx.loading && <span style={{fontSize:12,color:'#64748b'}}>This can take up to a minute for a busy day.</span>}
                          {tx.error && <span style={{fontSize:12,color:'#b91c1c'}}>{tx.error}</span>}
                        </div>
                        {d && (
                          <div>
                            <div style={{fontSize:13,color:'#0f172a',lineHeight:1.55,marginBottom:8}}>
                              Textify recorded <b>{num(d.sender_messages)}</b> message(s) from <b>{detailSender}</b> in this period:
                              {' '}<b style={{color:GREEN}}>{num(by.delivered || 0)} delivered</b>, {num(by.sent || 0)} sent (waiting for the carrier's report), {num(inProgress)} in progress,
                              {' '}<b style={{color:RED}}>{num(by.undelivered || 0)} undelivered</b> and <b style={{color:RED}}>{num(by.failed || 0)} failed</b>{otherStatus ? `, ${num(otherStatus)} other` : ''}.
                              {' '}Textify billed <b>{num(d.units)}</b> SMS unit(s); our records charged <b>{num(t.credits_used)}</b> credit(s).
                            </div>
                            <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:8}}>
                              <Cell label="Textify has" value={num(d.sender_messages)} hint="Messages Textify recorded for this sender name in the period" />
                              <Cell label="Delivered" value={num(by.delivered || 0)} color={GREEN} />
                              <Cell label="Sent, awaiting report" value={num(by.sent || 0)} color="#b45309" hint="Handed to the carrier; no delivery report yet" />
                              <Cell label="In progress" value={num(inProgress)} hint="sending, processing or scheduled" />
                              <Cell label="Undelivered" value={num(by.undelivered || 0)} color={RED} />
                              <Cell label="Failed" value={num(by.failed || 0)} color={RED} />
                              <Cell label="Billed units" value={num(d.units)} color={BRAND} hint="SMS units Textify billed (a long message is more than one)" />
                            </div>
                            <div style={{fontSize:12,color:'#334155',lineHeight:1.6,marginBottom:6}}>
                              Our records: <b>{num(accepted)}</b> accepted by Textify ({num(t.sent)} sent + {num(audit.provider.failed_by_report || 0)} later reported failed) and <b>{num(audit.provider.failed_at_send || 0)}</b> refused when sent.
                              {accepted !== d.sender_messages && <> Textify has <b style={{color:'#b45309'}}>{num(Math.abs(d.sender_messages - accepted))} {d.sender_messages > accepted ? 'more' : 'fewer'}</b> than we recorded as accepted.</>}
                              {d.other_senders_in_window > 0 && <> The same Textify account also sent {num(d.other_senders_in_window)} message(s) under other sender names in this period.</>}
                            </div>
                            {(d.failure_reasons || []).length > 0 && (
                              <div style={{fontSize:12,color:'#334155',lineHeight:1.6,marginBottom:6}}>Why Textify says they failed: {d.failure_reasons.slice(0, 5).map(r => `${r.reason} (${num(r.count)})`).join(' · ')}</div>
                            )}
                            {!d.complete && (
                              <div style={{fontSize:12,color:'#92400e',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:8,padding:'6px 10px',marginBottom:6}}>
                                Textify's list was read back to {d.searched_back_to ? new Date(d.searched_back_to).toLocaleString() : 'the newest pages'} and this period starts earlier, so these figures are partial.
                                <button type="button" onClick={() => fetchTextify(true)} disabled={tx.loading} style={{marginLeft:8,border:'none',background:'none',color:BRAND,fontWeight:700,cursor:'pointer'}}>Keep searching</button>
                              </div>
                            )}
                            <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
                              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!(d.failed || []).length} onClick={downloadTextifyFailedCsv} style={{height:32}}>Download Textify's failed list (CSV)</button>
                              <span style={{fontSize:12,color:'#64748b'}}>Read {num(d.rows_scanned)} Textify records in {d.pages} page(s).{d.failed_truncated ? ' The failed list holds the first 5,000.' : ''}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <div style={{fontSize:12,color:'#92400e',marginTop:8}}>{audit.provider.balance?.note}</div>
                </div>
              )}

              {t.failed > 0 && (
                <div style={{border:'1px solid #fecaca',background:'#fef2f2',borderRadius:10,padding:'10px 12px',marginBottom:12,fontSize:12.5,color:'#334155',lineHeight:1.65}}>
                  <div style={{fontWeight:700,color:'#0f172a',marginBottom:4}}>The {num(t.failed)} failed — are those numbers also in the sent list?</div>
                  {(audit.failure_reasons || []).slice(0, 3).map(r => <div key={r.reason}>{num(r.count)} failed: <b>{r.reason}</b></div>)}
                  <div style={{marginTop:4}}>
                    They are <b>{num(t.failed_numbers)}</b> different numbers.{' '}
                    <b style={{color:'#b45309'}}>{num(t.failed_numbers_also_sent)}</b> of them also have a sent SMS in this period (already got it, do not resend).{' '}
                    <b style={{color:RED}}>{num(t.failed_numbers_never_sent)}</b> never got it (safe to resend).
                  </div>
                </div>
              )}

              <div style={{fontSize:12.5,fontWeight:700,color:'#0f172a',marginBottom:6}}>Why so many?</div>
              <ul style={{margin:'0 0 12px',paddingLeft:18,fontSize:12.5,color:'#334155',lineHeight:1.65}}>
                <li><b>{num(t.messages)}</b> sends (batches) produced <b>{num(t.attempts)}</b> attempts to <b>{num(t.distinct_numbers)}</b> different numbers.
                  {t.extra_attempts > 0 ? <> <b style={{color:'#b45309'}}>{num(t.extra_attempts)} attempts were repeats</b>: {num(t.repeated_numbers)} number(s) were tried more than once.</> : ' No number was tried twice.'}</li>
                {(audit.top_repeated || []).length > 0 && (
                  <li>Tried most often: {audit.top_repeated.slice(0, 5).map(r => `${r.phone} ×${r.attempts} (${r.sent} sent, ${r.failed} failed)`).join(' · ')}</li>
                )}
                {(audit.sources || []).length > 0 && (
                  <li>Sent by: {audit.sources.slice(0, 4).map(s => `${s.source}${s.user ? ` (${s.user})` : ''}: ${num(s.attempts)}`).join(' · ')}</li>
                )}
                {peak && <li>Busiest hour: <b>{String(peak.hour).padStart(2, '0')}:00</b> with {num(peak.sent + peak.failed)} attempts.</li>}
                {(audit.failure_reasons || []).length > 0 && (
                  <li>Why they failed: {audit.failure_reasons.slice(0, 4).map(r => `${r.reason} (${num(r.count)})`).join(' · ')}</li>
                )}
              </ul>

              {(audit.by_hour || []).length > 1 && (
                <div style={{marginBottom:12}}>
                  <div style={{fontSize:12,color:'#64748b',marginBottom:4}}>Click an hour to see only that hour (everything on this panel then covers that hour only).</div>
                  {audit.by_hour.map(h => (
                    <div key={h.hour} title={`Show only ${String(h.hour).padStart(2, '0')}:00 to ${String(h.hour).padStart(2, '0')}:59`}
                      onClick={() => { const hh = String(h.hour).padStart(2, '0'); changeTimes(`${hh}:00`, `${hh}:59`); }}
                      style={{display:'flex',alignItems:'center',gap:8,fontSize:12,color:'#64748b',marginBottom:2,cursor:'pointer'}}>
                      <span style={{width:34,fontFamily:'monospace',color:BRAND,textDecoration:'underline'}}>{String(h.hour).padStart(2, '0')}:00</span>
                      <div style={{flex:1,display:'flex',height:9,background:'#f1f5f9',borderRadius:5,overflow:'hidden'}}>
                        <div style={{width:`${(h.sent / maxH) * 100}%`,background:GREEN}} />
                        <div style={{width:`${(h.failed / maxH) * 100}%`,background:RED}} />
                      </div>
                      <span style={{width:90,textAlign:'right'}}>{num(h.sent)} ok · {num(h.failed)} failed</span>
                    </div>
                  ))}
                </div>
              )}

              <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:6}}>
                <button type="button" className="senda-btn senda-btn-sm" disabled={!t.failed || resendingSelected} onClick={resendAllFailed}
                  style={{height:34,background:BRAND,color:'#fff',border:'none',opacity:(!t.failed || resendingSelected) ? .5 : 1}}>
                  {progress ? `Resending ${progress.done} / ${progress.total}…` : resendingSelected ? 'Working…' : `Resend all ${num(t.failed)} failed of this day`}
                </button>
                <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!(audit.failed_recipients || []).length} onClick={downloadFailedCsv} style={{height:34}}>
                  Download the failed numbers (CSV)
                </button>
              </div>
              {audit.failed_recipients_truncated && <div style={{fontSize:12,color:'#92400e'}}>The list has the first {num((audit.failed_recipients || []).length)} failed numbers only.</div>}
              {t.scan_truncated && <div style={{fontSize:12,color:'#92400e'}}>This day has more sends than the audit reads; the figures cover the newest ones.</div>}
              <div style={{fontSize:12,color:'#64748b',marginTop:4}}>Below: the failed sends{allDates ? ' of every date' : ` of ${auditDate}${hoursText(audit.window)}`}. Tick the ones to resend, or resend a single send.</div>
            </div>
          );
        })()}
    </div>
  );

  return (
    <div>
      {/* Summary chips */}
      <div style={groupLabel}>SMS Activity Overview</div>
      <div style={statGrid}>
        <StatChip label="Sender IDs" value={summary.senders} />
        <StatChip label="Total SMS" value={summary.total} />
        <StatChip label="Sent" value={summary.sent} color={GREEN} />
        <StatChip label="Failed" value={summary.failed} color={RED} />
        <StatChip label="Credits used" value={summary.credits_used} color={BRAND} />
      </div>

      {summary.truncated && (
        <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:16,padding:'10px 14px',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,fontSize:12.5,color:'#92400e'}}>
          <AlertTriangle size={15}/>
          Showing partial data — the newest sends only (older history exceeds the scan limit). Totals here may under-count very high-volume senders.
        </div>
      )}

      {/* Filters */}
      <div className="senda-card" style={{padding:16, marginBottom:16}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
          <div>
            <label style={lbl}>User type</label>
            <select className="senda-input" value={userType}
              onChange={e=>{ setUserType(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}>
              <option value="all">All users</option>
              <option value="direct">Direct users</option>
              <option value="partner">Partner users</option>
            </select>
          </div>
          <div>
            <label style={lbl}>Sender ID</label>
            <input className="senda-input" placeholder="e.g. Alemmachine"
              value={search} onChange={e=>setSearch(e.target.value)} style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={lbl}>Status counted</label>
            <select className="senda-input" value={statusF}
              onChange={e=>{ setStatusF(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}>
              <option value="all">All</option>
              <option value="sent">Sent only</option>
              <option value="failed">Failed only</option>
            </select>
          </div>
          <div>
            <label style={lbl}>Tenant</label>
            <input className="senda-input" placeholder="Business name or ID…"
              value={tenantF} onChange={e=>setTenantF(e.target.value)} style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={lbl}>From</label>
            <input type="date" className="senda-input" value={dateFrom}
              onChange={e=>{ setDateFrom(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={lbl}>To</label>
            <input type="date" className="senda-input" value={dateTo}
              onChange={e=>{ setDateTo(e.target.value); setPage(1); }} style={{height:38,fontSize:13}}/>
          </div>
          <div style={{display:'flex',alignItems:'flex-end',gap:8}}>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={resetFilters} style={{height:38}}>Reset</button>
            <button className="senda-btn senda-btn-sm" onClick={fetchData}
              style={{height:38,background:BRAND,color:'#fff',border:'none',display:'inline-flex',alignItems:'center',gap:6}}>
              <RefreshCw size={14} strokeWidth={2.2}/> Refresh
            </button>
          </div>
        </div>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:760}}>
              <thead>
                <tr>
                  <th>Sender ID</th><th>Type</th><th>Provider</th><th>Total</th><th>Sent</th><th>Failed</th>
                  <th>Credits used</th><th>Success rate</th><th>Tenants</th><th>Last activity</th>
                </tr>
              </thead>
              <tbody>
                {items.map((r, i) => (
                  <tr key={r.sender_id || i}
                      onClick={()=>openSender(r.sender_id || '(no sender ID)')}
                      title="Click for the audit of today and to resend failed messages"
                      style={{cursor:'pointer'}}>
                    <td style={{fontWeight:700,color:'#0f172a'}}>{r.sender_id || '(no sender ID)'}</td>
                    <td>
                      <span style={{
                        fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:999,
                        color: r.user_type==='partner' ? '#7c3aed' : r.user_type==='direct' ? '#0369a1' : '#64748b',
                        background: r.user_type==='partner' ? '#f3e8ff' : r.user_type==='direct' ? '#e0f2fe' : '#f1f5f9',
                      }}>
                        {r.user_type==='partner' ? 'Partner' : r.user_type==='direct' ? 'Direct' : 'Mixed'}
                      </span>
                    </td>
                    <td style={{fontSize:12,color: r.provider ? '#334155' : '#cbd5e1',fontWeight:600}} title={(r.providers||[]).join(', ')}>
                      {r.provider || '—'}
                    </td>
                    <td style={{fontWeight:600}}>{(r.total||0).toLocaleString()}</td>
                    <td style={{color:GREEN,fontWeight:700}}>{(r.sent||0).toLocaleString()}</td>
                    <td style={{color:(r.failed>0?RED:'#94a3b8'),fontWeight:700}}>{(r.failed||0).toLocaleString()}</td>
                    <td style={{fontWeight:700,color:'#0a5cdb'}} title="Credits charged (successful recipients × message segments) — reconciles with billing">{(r.credits_used||0).toLocaleString()}</td>
                    <td style={{fontSize:12,color:(r.success_rate>=90?GREEN:r.success_rate>=50?'#d97706':RED),fontWeight:700}}>
                      {(r.success_rate ?? 0)}%
                    </td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.tenant_count ?? 0}</td>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
                      {r.last_created_at ? new Date(r.last_created_at).toLocaleString() : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No sender activity found for these filters.</div>}

          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
            <span style={{fontSize:12,color:'#64748b'}}>Page {meta.page || page} of {pages} · {total} sender IDs</span>
            <div style={{display:'flex',gap:4}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={(meta.page||page)<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} style={{opacity:(meta.page||page)<=1?.4:1}}>← Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={(meta.page||page)>=pages} onClick={()=>setPage(p=>p+1)} style={{opacity:(meta.page||page)>=pages?.4:1}}>Next →</button>
            </div>
          </div>
        </div>
      )}

      {/* Failed-batches drawer for a clicked sender */}
      {detailSender && createPortal(
        <div onClick={()=>setDetailSender(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(680px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
              <div style={{minWidth:0}}>
                <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>SMS audit — {detailSender}</h3>
                <p style={{fontSize:12,color:'#64748b',margin:'2px 0 0'}}>How many were sent and failed, the credits, and why. Then resend just the failed numbers or ask the user to.</p>
              </div>
              <button className="senda-btn senda-btn-sm" onClick={()=>setDetailSender(null)} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
            </div>
            {batches.length > 0 && (
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,padding:'10px 20px',borderBottom:'1px solid #e2e8f0',background:'#f8fafc'}}>
                <label style={{display:'flex',alignItems:'center',gap:8,fontSize:12,fontWeight:600,color:'#334155',cursor:'pointer'}}>
                  <input type="checkbox" checked={allSelected} onChange={toggleSelectAll} style={{width:15,height:15}}/>
                  {selected.size > 0 ? `${selected.size} selected` : 'Select all'}
                </label>
                <button className="senda-btn senda-btn-sm" disabled={selected.size===0 || resendingSelected}
                  onClick={() => doResendSelected()}
                  style={{height:32,background:BRAND,color:'#fff',border:'none',opacity:(selected.size===0||resendingSelected)?.5:1}}>
                  {resendingSelected ? 'Resending…' : `Resend ${selected.size || ''} selected`}
                </button>
              </div>
            )}
            <div style={{flex:1,overflowY:'auto',padding:'16px 20px'}}>
              {auditPanel}
              {bLoading ? <LoadingState/> : bError ? <ErrorState message={bError} onRetry={refreshBatches}/> :
               batches.length === 0 ? (
                 <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No failed batches for this sender.</div>
               ) : batches.map(b => (
                <div key={b.message_id} className="senda-card" style={{padding:14,marginBottom:12,...(selected.has(b.message_id) ? {outline:`2px solid ${BRAND}`} : {})}}>
                  <div style={{display:'flex',justifyContent:'space-between',gap:10,marginBottom:8,flexWrap:'wrap'}}>
                    <div style={{fontSize:12,color:'#64748b',display:'flex',alignItems:'center',gap:8}}>
                      <input type="checkbox" checked={selected.has(b.message_id)} onChange={()=>toggleSelect(b.message_id)} style={{width:15,height:15,flexShrink:0}}/>
                      <b style={{color:'#0f172a'}}>{b.tenant_name || '—'}</b>
                      {b.is_partner ? <span style={{marginLeft:6,fontSize:12,fontWeight:700,color:'#7c3aed',background:'#f3e8ff',padding:'1px 6px',borderRadius:999}}>Partner</span> : null}
                      <span style={{marginLeft:8}}>{b.created_at ? new Date(b.created_at).toLocaleString() : ''}</span>
                      <span style={{marginLeft:8,fontFamily:'monospace',color:'#0f172a',background:'#f1f5f9',padding:'1px 6px',borderRadius:6}} title="Sender ID this batch was sent with — resend uses the same one">
                        Sender: {b.sender || '—'}
                      </span>
                    </div>
                    <div style={{fontSize:12,fontWeight:700,whiteSpace:'nowrap'}}>
                      <span style={{color:GREEN}}>{b.sent_count} sent</span>
                      <span style={{color:'#cbd5e1',margin:'0 6px'}}>·</span>
                      <span style={{color:RED}}>{b.failed_count} failed</span>
                      <span style={{color:'#64748b',fontWeight:500}}> / {b.total_recipients}</span>
                    </div>
                  </div>
                  <div style={{fontSize:12.5,color:'#334155',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:8,padding:'8px 10px',marginBottom:8,whiteSpace:'pre-wrap',maxHeight:90,overflow:'auto'}}>
                    {b.message || '—'}
                  </div>
                  {b.failed_recipients && b.failed_recipients.length > 0 && (
                    <details style={{marginBottom:10}}>
                      <summary style={{fontSize:12,color:'#475569',cursor:'pointer',fontWeight:600}}>
                        Failed recipients ({b.failed_count}{b.failed_truncated ? '+' : ''})
                      </summary>
                      <div style={{marginTop:6,maxHeight:160,overflow:'auto',border:'1px solid #f1f5f9',borderRadius:8}}>
                        {b.failed_recipients.map((f, idx) => (
                          <div key={idx} style={{display:'flex',justifyContent:'space-between',gap:8,padding:'5px 10px',borderBottom:'1px solid #f8fafc',fontSize:12}}>
                            <span style={{fontFamily:'monospace',color:'#0f172a'}}>{f.phone || '—'}</span>
                            <span style={{color:'#b91c1c',textAlign:'right',maxWidth:'60%',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={f.error}>{f.error || 'failed'}</span>
                          </div>
                        ))}
                      </div>
                    </details>
                  )}
                  <div style={{display:'flex',gap:8}}>
                    <button className="senda-btn senda-btn-sm" disabled={busy===b.message_id}
                      onClick={()=>doResend(b.message_id)}
                      style={{height:34,background:BRAND,color:'#fff',border:'none',opacity:busy===b.message_id?.6:1}}>
                      {busy===b.message_id ? 'Working…' : `Resend ${b.failed_count} failed`}
                    </button>
                    <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={busy===b.message_id}
                      onClick={()=>doNotify(b.message_id)} style={{height:34}}>
                      Notify user
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

function SmsBySenderTab() {
  const { onLogout } = React.useContext(AppContext);

  const [senders, setSenders]         = useState([]);
  const [loadingSenders, setLoadingSenders] = useState(true);
  const [senderSearch, setSenderSearch] = useState(''); // narrows the sender dropdown
  const [selected, setSelected]       = useState('');   // chosen sender id (SID-xxxx)

  const [search, setSearch]           = useState('');
  const [debounced, setDebounced]     = useState('');
  const [statusF, setStatusF]         = useState('all');
  const [dateFrom, setDateFrom]       = useState('');
  const [dateTo, setDateTo]           = useState('');
  const [timeFrom, setTimeFrom]       = useState('');   // HH:MM, optional
  const [timeTo, setTimeTo]           = useState('');   // HH:MM, optional (this minute is included)
  const [page, setPage]               = useState(1);

  const [items, setItems]             = useState([]);
  const [meta, setMeta]               = useState({});
  const [summary, setSummary]         = useState({ total:0, sent:0, delivered:0, failed:0 });
  const [loading, setLoading]         = useState(false);
  const [error, setError]             = useState(null);
  const [detail, setDetail]           = useState(null); // row opened in the side drawer
  const PER = 20;

  // Load sender names for the dropdown via server-side search. There can be
  // thousands of sender IDs across all statuses, so we let the backend filter
  // (it matches name / owner email / tenant) rather than pulling every page.
  const [debSenderSearch, setDebSenderSearch] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setDebSenderSearch(senderSearch.trim()), 350);
    return () => clearTimeout(t);
  }, [senderSearch]);

  useEffect(() => {
    let alive = true;
    setLoadingSenders(true);
    const q = debSenderSearch ? `&search=${encodeURIComponent(debSenderSearch)}` : '';
    adminFetch(`/api/admin/v1/sender-ids?limit=100&page=1${q}`, {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (!res.success) { setError(res.error?.message || 'Failed to load senders.'); return; }
        setSenders(res.data || []);
      })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoadingSenders(false); });
    return () => { alive = false; };
  }, [debSenderSearch, onLogout]);

  // Debounce the recipient/text search.
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const fetchData = useCallback(() => {
    if (!selected) { setItems([]); setMeta({}); setSummary({ total:0, sent:0, delivered:0, failed:0 }); return; }
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page: String(page), limit: String(PER) });
    if (statusF !== 'all')  qs.set('status', statusF);
    if (debounced.trim())   qs.set('search', debounced.trim());
    if (dateFrom)           qs.set('date_from', dateFrom);
    if (dateTo)             qs.set('date_to', dateTo);
    if (timeFrom)           qs.set('time_from', timeFrom);
    if (timeTo)             qs.set('time_to', timeTo);

    adminFetch(`/api/admin/v1/sender-ids/${encodeURIComponent(selected)}/messages?${qs.toString()}`, {}, onLogout)
      .then(res => {
        if (res.success) {
          setItems(res.data || []);
          setMeta(res.meta || {});
          setSummary(res.summary || { total:0, sent:0, delivered:0, failed:0 });
        } else {
          setError(res.error?.message || 'Failed to load messages.');
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [selected, page, statusF, debounced, dateFrom, dateTo, timeFrom, timeTo, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const pages = meta.total_pages || 1;
  const total = meta.total || 0;

  const isoDay = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const setRange = (from, to, tf = '', tt = '') => { setDateFrom(from); setDateTo(to); setTimeFrom(tf); setTimeTo(tt); setPage(1); };
  const rangeText = (dateFrom || dateTo || timeFrom || timeTo)
    ? `${dateFrom || dateTo || 'today'}${timeFrom ? ' ' + timeFrom : ' 00:00'}  →  ${dateTo || dateFrom || 'today'}${timeTo ? ' ' + timeTo + ':59' : ' 23:59'}`
    : 'all dates';

  const exportCsv = () => {
    if (!selected) return;
    const qs = new URLSearchParams({ export: 'csv' });
    if (statusF !== 'all')  qs.set('status', statusF);
    if (debounced.trim())   qs.set('search', debounced.trim());
    if (dateFrom)           qs.set('date_from', dateFrom);
    if (dateTo)             qs.set('date_to', dateTo);
    if (timeFrom)           qs.set('time_from', timeFrom);
    if (timeTo)             qs.set('time_to', timeTo);
    const token = getToken();
    fetch(`${BASE_URL}/api/admin/v1/sender-ids/${encodeURIComponent(selected)}/messages?${qs.toString()}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      credentials: 'include',
    })
      .then(r => r.blob())
      .then(blob => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `sender_${summary.sender_name || 'messages'}.csv`;
        a.click();
        URL.revokeObjectURL(url);
      })
      .catch(() => {});
  };

  const StatChip = ({ label, value, color }) => (
    <div className="senda-card" style={{padding:'12px 16px', flex:'1 1 120px', minWidth:120}}>
      <p style={{fontSize:12,color:'#64748b',margin:0,fontWeight:600}}>{label}</p>
      <p style={{fontSize:20,fontWeight:700,color:color||'#0f172a',margin:'2px 0 0'}}>{(value||0).toLocaleString()}</p>
    </div>
  );

  // The backend already filtered by the search box; render what it returned.
  const filteredSenders = senders;

  return (
    <div className="senda-fade-in">
      {/* Sender picker */}
      <div className="senda-card" style={{padding:16, marginBottom:16}}>
        <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Sender name</label>
        <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
          <input className="senda-input" placeholder="Search sender name or owner…"
            value={senderSearch} onChange={e=>setSenderSearch(e.target.value)}
            style={{height:40,fontSize:14,maxWidth:300}}/>
          <select className="senda-input" value={selected}
            onChange={e=>{ setSelected(e.target.value); setPage(1); }}
            style={{height:40,fontSize:14,maxWidth:420}}>
            <option value="">
              {loadingSenders
                ? '— Searching… —'
                : filteredSenders.length
                  ? `— Choose a sender name (${filteredSenders.length}) —`
                  : '— No matching senders —'}
            </option>
            {filteredSenders.map(s => (
              <option key={s.id} value={s.id}>
                {s.name}{s.status ? ` [${s.status}]` : ''}{s.owner_email ? ` · ${s.owner_email}` : ''}
              </option>
            ))}
          </select>
        </div>
        <div style={{fontSize:12,color:'#64748b',marginTop:6}}>
          Type to search across all {' '}sender names. Showing up to 100 matches.
        </div>
      </div>

      {!selected ? (
        <div className="senda-card" style={{padding:'48px 20px',textAlign:'center',color:'#64748b',fontSize:14}}>
          Select a sender name above to see every message sent under it — recipient and time.
        </div>
      ) : (
        <>
          {/* Assigned provider for this sender */}
          <div style={{fontSize:12.5,color:'#475569',marginBottom:12}}>
            Provider assigned to this sender:{' '}
            <b style={{color:'#0f172a'}}>{summary.provider_name || 'Not assigned'}</b>
          </div>

          {/* Summary chips — counted per recipient (bulk sends are expanded). */}
          <div style={{display:'flex',gap:12,marginBottom:8,flexWrap:'wrap'}}>
            <StatChip label="Recipients (filtered)" value={summary.total} />
            <StatChip label="Sent" value={summary.sent} color={BRAND} />
            <StatChip label="Delivered" value={summary.delivered} color={GREEN} />
            <StatChip label="Failed" value={summary.failed} color={RED} />
          </div>
          {summary.sources && (
            <div style={{fontSize:12,color:'#334155',marginBottom:6}}>
              Where these rows come from — send records: <b>{(summary.sources.messages.total||0).toLocaleString()}</b> ({(summary.sources.messages.sent||0).toLocaleString()} sent, {(summary.sources.messages.failed||0).toLocaleString()} failed)
              {' · '}SMS log only: <b>{(summary.sources.sms_log_only.total||0).toLocaleString()}</b> ({(summary.sources.sms_log_only.sent||0).toLocaleString()} sent, {(summary.sources.sms_log_only.failed||0).toLocaleString()} failed)
            </div>
          )}
          <div style={{fontSize:12,color:'#64748b',marginBottom:16}}>
            One row per recipient — a single bulk send to many numbers is expanded here.
            “Sent” counts recipients (which is why it can far exceed the number of send actions);
            credits “used” count message segments, so may differ again for long messages.
          </div>

          {summary.truncated && (
            <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px',marginBottom:16,fontSize:12.5,color:'#991b1b'}}>
              This sender has a very large history — showing the most recent {(summary.total||0).toLocaleString()} recipients only. Narrow with the date range or export CSV for the full set.
            </div>
          )}

          {/* Honest note when results are tenant-scoped (no per-message sender attribution). */}
          {summary.scope === 'tenant' && (
            <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'10px 14px',marginBottom:16,fontSize:12.5,color:'#92400e'}}>
              These sends aren’t individually tagged with a sender name, so we’re showing
              <b> all outbound SMS for the account “{summary.tenant_name || '—'}”</b>
              {summary.tenant_sender_count > 1
                ? ` — note this account has ${summary.tenant_sender_count} sender names, so some rows may belong to another sender.`
                : ' (this account has a single sender name, so this is accurate).'}
            </div>
          )}

          {/* Filters */}
          <div className="senda-card" style={{padding:16, marginBottom:16}}>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Search recipient / message</label>
                <input className="senda-input" placeholder="e.g. 2557… or text…"
                  value={search} onChange={e=>setSearch(e.target.value)}
                  style={{height:38,fontSize:13}}/>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Status</label>
                <select className="senda-input" value={statusF}
                  onChange={e=>{ setStatusF(e.target.value); setPage(1); }}
                  style={{height:38,fontSize:13}}>
                  <option value="all">All</option>
                  <option value="sent">Sent</option>
                  <option value="delivered">Delivered</option>
                  <option value="failed">Failed</option>
                  <option value="undelivered">Undelivered</option>
                  <option value="queued">Queued</option>
                </select>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>From</label>
                <input type="date" className="senda-input" value={dateFrom}
                  onChange={e=>{ setDateFrom(e.target.value); setPage(1); }}
                  style={{height:38,fontSize:13}}/>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>To</label>
                <input type="date" className="senda-input" value={dateTo}
                  onChange={e=>{ setDateTo(e.target.value); setPage(1); }}
                  style={{height:38,fontSize:13}}/>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>From time</label>
                <input type="time" className="senda-input" value={timeFrom}
                  onChange={e=>{ setTimeFrom(e.target.value); setPage(1); }}
                  style={{height:38,fontSize:13}}/>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>To time</label>
                <input type="time" className="senda-input" value={timeTo}
                  onChange={e=>{ setTimeTo(e.target.value); setPage(1); }}
                  style={{height:38,fontSize:13}}/>
              </div>
              <div style={{display:'flex',alignItems:'flex-end',gap:8}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{height:38,display:'inline-flex',alignItems:'center',gap:6}}>
                  <RefreshCw size={14} strokeWidth={2.2}/> Refresh
                </button>
                <button className="senda-btn senda-btn-sm" onClick={exportCsv}
                  style={{height:38,background:BRAND,color:'#fff',border:'none'}}>Export CSV</button>
              </div>
            </div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginTop:10}}>
              <span style={{fontSize:12,color:'#64748b',fontWeight:700}}>Quick:</span>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => setRange(isoDay(0), isoDay(0))}>Today</button>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => setRange(isoDay(-1), isoDay(-1))}>Yesterday</button>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => setRange(isoDay(-6), isoDay(0))}>Last 7 days</button>
              <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:30}} onClick={() => setRange('', '')}>All dates</button>
              <span style={{fontSize:12,color:'#334155'}}>Showing: <b>{rangeText}</b> (server time). Pick a day, then a From / To time to see a clock range, e.g. 08:00 to 08:59.</span>
            </div>
          </div>

          {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
            <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
              <div style={{overflowX:'auto'}}>
                <table className="senda-table" style={{minWidth:1080}}>
                  <thead>
                    <tr>
                      <th>Recipient</th><th>Name</th><th>Message</th><th>Sender</th><th>Provider</th><th>Status</th><th>Reason</th><th>Sent at</th><th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((m, i) => (
                      <tr key={m.id + ':' + i} onClick={()=>setDetail(m)} style={{cursor:'pointer'}}>
                        <td style={{fontFamily:'monospace',fontSize:12,fontWeight:600}}>{m.recipient || '—'}</td>
                        <td style={{fontSize:12,color:'#475569'}}>{m.name || '—'}</td>
                        <td style={{fontSize:12,color:'#475569',maxWidth:240,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{m.message || '—'}</td>
                        <td style={{fontSize:12,color:'#475569'}}>{m.sender || '—'}</td>
                        <td style={{fontSize:12,color:'#475569'}}>{m.provider || '—'}</td>
                        <td><Badge status={m.status}/></td>
                        <td style={{fontSize:12,color:'#b91c1c',maxWidth:220,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{m.error || '—'}</td>
                        <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{m.sent_at ? new Date(m.sent_at).toLocaleString() : '—'}</td>
                        <td><button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={(e)=>{e.stopPropagation(); setDetail(m);}} style={{height:30}}>View</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {items.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No messages found for this sender.</div>}

              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
                <span style={{fontSize:12,color:'#64748b'}}>Page {meta.page || page} of {pages} · {total} total</span>
                <div style={{display:'flex',gap:4}}>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={(meta.page||page)<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} style={{opacity:(meta.page||page)<=1?.4:1}}>← Prev</button>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={(meta.page||page)>=pages} onClick={()=>setPage(p=>p+1)} style={{opacity:(meta.page||page)>=pages?.4:1}}>Next →</button>
                </div>
              </div>
            </div>
          )}
        </>
      )}

      {/* Detail drawer — full message + failure reason */}
      {detail && createPortal(
        <div onClick={()=>setDetail(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(560px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
              <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>Message detail</h3>
              <button className="senda-btn senda-btn-sm" onClick={()=>setDetail(null)} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'18px 20px'}}>
              <div style={{display:'grid',gridTemplateColumns:'auto 1fr',gap:'8px 16px',fontSize:13,marginBottom:16}}>
                <span style={{color:'#64748b'}}>Recipient</span><span style={{fontFamily:'monospace',fontWeight:600}}>{detail.recipient || '—'}</span>
                <span style={{color:'#64748b'}}>Name</span><span>{detail.name || '—'}</span>
                <span style={{color:'#64748b'}}>Sender</span><span>{detail.sender || '—'}</span>
                <span style={{color:'#64748b'}}>Provider</span><span>{detail.provider || '—'}</span>
                <span style={{color:'#64748b'}}>Status</span><span><Badge status={detail.status}/></span>
                <span style={{color:'#64748b'}}>Sent at</span><span>{detail.sent_at ? new Date(detail.sent_at).toLocaleString() : '—'}</span>
                <span style={{color:'#64748b'}}>Delivered at</span><span>{detail.delivered_at ? new Date(detail.delivered_at).toLocaleString() : '—'}</span>
              </div>

              <div style={{fontSize:12,fontWeight:700,color:'#475569',marginBottom:6}}>Message</div>
              <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',fontSize:13,color:'#0f172a',whiteSpace:'pre-wrap',wordBreak:'break-word',marginBottom:16}}>
                {detail.message || '—'}
              </div>

              <div style={{fontSize:12,fontWeight:700,color:'#475569',marginBottom:6}}>
                Failure reason {detail.provider ? `(${detail.provider} response)` : ''}
              </div>
              {detail.error ? (
                <div style={{background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'12px 14px'}}>
                  <div style={{fontSize:13,color:'#991b1b',whiteSpace:'pre-wrap',wordBreak:'break-word'}}>{detail.error}</div>
                  {detail.error_code ? (
                    <div style={{marginTop:8,fontSize:12,color:'#b91c1c'}}>Provider code: <b style={{fontFamily:'monospace'}}>{detail.error_code}</b></div>
                  ) : null}
                  {detail.hint ? (
                    <div style={{marginTop:8,paddingTop:8,borderTop:'1px dashed #fecaca',fontSize:12.5,color:'#92400e'}}>{detail.hint}</div>
                  ) : null}
                </div>
              ) : detail.status === 'failed' ? (
                <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'12px 14px',fontSize:12.5,color:'#92400e'}}>
                  No provider response was recorded for this message — it was sent before failure reasons were captured, so the exact reason isn’t available. Any message sent from now on will show the provider’s own response here.
                </div>
              ) : (
                <div style={{fontSize:13,color:'#64748b'}}>—</div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )}
    </div>
  );
}

export default SmsBySenderPage;
