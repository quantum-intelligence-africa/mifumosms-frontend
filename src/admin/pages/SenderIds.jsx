import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AppContext, BRAND, Badge, ChartTooltip, ErrorState, GREEN, LoadingState, ORANGE, RED, SENDER_ACTION_META, STATUS_META,
  SectionHeader, VIOLET, adminFetch,
  useBreakpoint,
} from '../core';
import { SenderKycDrawer } from '../shared/SenderKycDrawer';
import { buildOwnerResolver } from '../shared/buildOwnerResolver';

function timeAgo(iso) {
  if (!iso) return 'never';
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return 'just now';
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

// Beem's summary uses {active, rejected}, Textify's {approved, rejected} —
// normalize both into one short "N approved, N rejected" line.
function summarizeProviderSync(p) {
  if (!p.last_sync_at) return null;
  const s = p.last_sync_summary || {};
  const approved = s.approved ?? s.active ?? 0;
  const rejected = s.rejected ?? 0;
  const errors = s.errors ?? 0;
  const parts = [`${approved} approved`];
  if (rejected) parts.push(`${rejected} rejected`);
  if (errors) parts.push(`${errors} error${errors===1?'':'s'}`);
  return parts.join(', ');
}

// Sticky bulk-action bar for the Sender IDs table. Lets an admin approve (with one
// shared provider) or reject (with one shared reason) every selected sender at once.
// The backend validates each transition independently and skips any whose current
// status doesn't allow it.
function SenderBulkBar({ count, providers, busy, onApprove, onReject, onClear }) {
  const [mode, setMode]             = useState(null); // 'approve' | 'reject' | null
  const [providerId, setProviderId] = useState('');
  const [notify, setNotify]         = useState(true);
  const [notes, setNotes]           = useState('');
  useEffect(() => { if (count === 0) { setMode(null); setNotes(''); } }, [count]);
  if (count === 0) return null;
  return (
    <div className="senda-card" style={{padding:'12px 16px',marginBottom:12,border:`1.5px solid ${BRAND}55`,background:`${BRAND}0a`}}>
      <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
        <span style={{fontSize:13,fontWeight:700,color:BRAND,whiteSpace:'nowrap'}}>{count} selected</span>
        {!mode ? (
          <>
            <button onClick={()=>setMode('approve')} disabled={busy} className="senda-btn senda-btn-sm"
              style={{background:GREEN,color:'#fff',border:'none'}}>Approve selected</button>
            <button onClick={()=>setMode('reject')} disabled={busy} className="senda-btn senda-btn-sm"
              style={{background:RED,color:'#fff',border:'none'}}>Reject selected</button>
            <button onClick={onClear} disabled={busy} className="senda-btn senda-btn-sm senda-btn-ghost">Clear</button>
          </>
        ) : mode === 'approve' ? (
          <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <select value={providerId} onChange={e=>setProviderId(e.target.value)} className="senda-input"
              style={{height:34,fontSize:12,width:'auto',minWidth:180,cursor:'pointer'}}>
              <option value="">Select provider…</option>
              {providers.filter(p=>p.id).map(p => <option key={p.id} value={p.id}>{p.name}{p.is_default ? ' · default' : ''}</option>)}
            </select>
            <label style={{fontSize:12,color:'#475569',display:'flex',alignItems:'center',gap:6,cursor:'pointer'}}>
              <input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)}/> Notify + credits
            </label>
            <button disabled={busy || !providerId} onClick={()=>onApprove(providerId, notify)} className="senda-btn senda-btn-sm"
              style={{background:GREEN,color:'#fff',border:'none',opacity:(busy||!providerId)?.5:1}}>
              {busy ? 'Working…' : `Approve ${count}`}
            </button>
            <button onClick={()=>setMode(null)} disabled={busy} className="senda-btn senda-btn-sm senda-btn-ghost">Cancel</button>
          </div>
        ) : (
          <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',flex:1,minWidth:240}}>
            <input value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Rejection reason (applies to all)…"
              className="senda-input" style={{height:34,fontSize:12,flex:1,minWidth:200}}/>
            <button disabled={busy || !notes.trim()} onClick={()=>onReject(notes.trim())} className="senda-btn senda-btn-sm"
              style={{background:RED,color:'#fff',border:'none',opacity:(busy||!notes.trim())?.5:1}}>
              {busy ? 'Working…' : `Reject ${count}`}
            </button>
            <button onClick={()=>setMode(null)} disabled={busy} className="senda-btn senda-btn-sm senda-btn-ghost">Cancel</button>
          </div>
        )}
      </div>
      <div style={{fontSize:12,color:'#64748b',marginTop:6}}>
        Senders whose current status doesn't allow the change are skipped automatically.
      </div>
    </div>
  );
}

export function SenderIdsTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const tableRef = useRef(null);
  const [filter, setFilter]           = useState('all');
  const [search, setSearch]           = useState('');
  const [debounced, setDebounced]     = useState('');
  const [items, setItems]             = useState([]);
  const [apiSummary, setApiSummary]   = useState(null);
  const [meta, setMeta]               = useState({ total:0, page:1, total_pages:1 });
  const [loading, setLoading]         = useState(true);
  const [error, setError]             = useState(null);
  const [page, setPage]               = useState(1);
  const [users, setUsers]             = useState([]);
  const [partners, setPartners]       = useState([]);
  // Default: exclude partner-network applications (development@swahilies.com et al)
  // so the cards show "our customers". Toggle to include them at any time.
  const [excludePartner, setExcludePartner] = useState(true);
  const [detail, setDetail]           = useState(null); // { row, data, loading, error }
  const [processing, setProcessing]   = useState(false);
  const [selected, setSelected]       = useState(() => new Set()); // selected row ids for bulk
  const [providers, setProviders]     = useState([]);
  const [bulkBusy, setBulkBusy]       = useState(false);
  const [pushingId, setPushingId]     = useState(null); // sender ID currently being pushed to a provider
  const [pushMenuId, setPushMenuId]   = useState(null); // sender ID whose provider-picker menu is open
  const [providerFilter, setProviderFilter] = useState(''); // '' | 'none' | provider uuid
  const [syncingProvider, setSyncingProvider] = useState(null); // 'beem' | 'textify' currently syncing
  const PER_PAGE = 50;

  // Open the detail drawer for one sender ID and fetch its KYC documents + history.
  const openDetail = useCallback(async (row) => {
    setDetail({ row, data:null, loading:true, error:null });
    try {
      const res = await adminFetch(`/sender-ids/${encodeURIComponent(row.id)}`, {}, onLogout);
      if (res.success) setDetail({ row, data: res.data, loading:false, error:null });
      else setDetail({ row, data:null, loading:false, error: res.error?.message || 'Failed to load details.' });
    } catch (e) { setDetail({ row, data:null, loading:false, error: e.message }); }
  }, [onLogout]);

  // Owner-resolution lookups (users + partners) load once — independent of the
  // table's paging so an outage there never blocks the sender list.
  useEffect(() => {
    const optional = (p) => p.catch(() => ({ success:false }));
    Promise.all([
      optional(adminFetch(`/users?limit=500&page=1`, {}, onLogout)),
      optional(adminFetch(`/partners`, {}, onLogout)),
    ]).then(([uRes, pRes]) => {
      if (uRes?.success) setUsers(uRes.data || []);
      if (pRes?.success) setPartners(pRes.data || []);
    });
  }, [onLogout]);

  // Debounce the search box; any new query restarts at page 1.
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 300);
    return () => clearTimeout(t);
  }, [search]);
  // Switching status filter, audience or provider also restarts at page 1.
  useEffect(() => { setPage(1); }, [filter, excludePartner, providerFilter]);

  // Server-side pagination: load only the current 50-row page. This replaces the
  // old "fetch all 15 pages in parallel" approach that hammered the backend into
  // 504s. Status / search / audience / provider are all pushed to the server.
  // The all-time summary + audience breakdown ride along on the first page and
  // are reused.
  const fetchData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: String(PER_PAGE) });
      if (filter !== 'all') qs.set('status', filter);
      if (debounced) qs.set('search', debounced);
      if (excludePartner) qs.set('audience', 'direct');
      if (providerFilter) qs.set('provider_id', providerFilter);
      const res = await adminFetch(`/sender-ids?${qs.toString()}`, {}, onLogout);
      if (!res.success) { setError(res.error?.message || 'Failed to load sender IDs.'); return; }
      setItems(res.data || []);
      setMeta(res.meta || { total:0, page, total_pages:1 });
      // by_audience only rides along on page 1; keep it when paging deeper so the
      // breakdown card + exclude-partner counts don't blank out on later pages.
      if (res.summary) {
        setApiSummary(prev => ({ ...res.summary, by_audience: res.summary.by_audience ?? prev?.by_audience }));
      }
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [page, filter, debounced, excludePartner, providerFilter, onLogout]);

  // Single owner resolver shared by every row.
  const resolveOwner = React.useMemo(() => buildOwnerResolver(users, partners), [users, partners]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Provider list — used for the bulk-approve dropdown, the provider filter,
  // the push-to-provider picker, and the health strip's last-sync info.
  // Re-callable so a manual "Sync now" or push can refresh the last-sync
  // numbers without a full page reload.
  const fetchProviders = useCallback(() => {
    adminFetch('/sms-providers', {}, onLogout)
      .then(res => { if (res.success) setProviders(res.data || []); })
      .catch(() => {});
  }, [onLogout]);
  useEffect(() => { fetchProviders(); }, [fetchProviders]);

  // Submit (or resubmit) one sender ID straight to a provider — reuses
  // whatever name/sample content is already on the request, nothing to
  // retype. providerId is omitted when the row already has one assigned
  // (the backend just uses that); supplied when picked from the menu below.
  const pushToProvider = useCallback(async (row, providerId) => {
    setPushingId(row.id);
    setPushMenuId(null);
    try {
      const res = await adminFetch(
        `/sender-ids/${encodeURIComponent(row.id)}/push-provider`,
        { method:'POST', body: providerId ? JSON.stringify({ provider_id: providerId }) : undefined },
        onLogout,
      );
      if (res.success) {
        showToast?.(res.message || 'Pushed to provider.', 'success');
        fetchData();
        fetchProviders();
      } else {
        showToast?.(res.error?.message || 'Push failed.', 'error');
      }
    } catch (e) { showToast?.(e.message || 'Push failed.', 'error'); }
    finally { setPushingId(null); }
  }, [onLogout, showToast, fetchData, fetchProviders]);

  // Manual "Sync now" for Beem/Textify — same routine the 5-minute Celery
  // task runs, exposed so staff can trigger it immediately and see the result.
  const syncProviderNow = useCallback(async (providerType) => {
    setSyncingProvider(providerType);
    try {
      const res = await adminFetch(`/sender-ids/sync-${providerType}`, { method:'POST' }, onLogout);
      if (res.success) {
        showToast?.(res.message || `Synced with ${providerType}.`, 'success');
        fetchData();
        fetchProviders();
      } else {
        showToast?.(res.error?.message || `${providerType} sync failed.`, 'error');
      }
    } catch (e) { showToast?.(e.message || `${providerType} sync failed.`, 'error'); }
    finally { setSyncingProvider(null); }
  }, [onLogout, showToast, fetchData, fetchProviders]);

  // Accept / reject / change the status of the sender ID open in the drawer.
  // `spec` is a status spec key (approved | rejected | require_changes | processing |
  // await_payment | pending); any of them may follow any current status.
  const processSender = useCallback(async (spec, opts = {}) => {
    const row = detail?.row;
    if (!row?.id) return { ok:false };
    setProcessing(true);
    try {
      const body = { status: spec };
      if (opts.notes)      body.notes = opts.notes;
      if (opts.invoice_no) body.invoice_no = opts.invoice_no;
      if ('notify' in opts) body.notify = opts.notify;
      if (opts.provider_id) body.provider_id = opts.provider_id;
      const res = await adminFetch(
        `/sender-ids/${encodeURIComponent(row.id)}/status`,
        { method:'PATCH', body: JSON.stringify(body) },
        onLogout,
      );
      if (!res.success) {
        const msg = res.error?.message || 'Failed to update sender ID status.';
        showToast(msg, 'error');
        return { ok:false, error: msg };
      }
      const label = SENDER_ACTION_META[spec]?.label || spec;
      showToast(`“${row.name}” → ${label}.`, 'success');
      // Reflect the change locally so the table + open drawer update immediately…
      const patch = {
        status: spec,
        notes: opts.notes ?? row.notes,
        invoice_no: res.data?.invoice_no ?? row.invoice_no,
      };
      setItems(prev => prev.map(it => it.id === row.id ? { ...it, ...patch } : it));
      setDetail(d => (d && d.row.id === row.id) ? { ...d, row: { ...d.row, ...patch } } : d);
      // …then refetch for authoritative counts / server-side derived fields.
      fetchData();
      return { ok:true };
    } catch (e) {
      showToast(e.message, 'error');
      return { ok:false, error: e.message };
    } finally {
      setProcessing(false);
    }
  }, [detail, onLogout, showToast, fetchData]);

  // Provider list — used for the bulk-approve dropdown, the provider filter,
  // ── Bulk selection helpers ──
  const toggleSelect = useCallback((id) => {
    setSelected(prev => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }, []);
  const clearSelection = useCallback(() => setSelected(new Set()), []);

  // Apply one status change to every selected sender via the bulk endpoint.
  const runBulk = useCallback(async (spec, extra = {}) => {
    const ids = Array.from(selected);
    if (ids.length === 0) return;
    setBulkBusy(true);
    try {
      const res = await adminFetch('/sender-ids/bulk-status', {
        method:'POST', body: JSON.stringify({ ids, status: spec, ...extra }),
      }, onLogout);
      if (!res.success) { showToast(res.error?.message || 'Bulk update failed.', 'error'); return; }
      const { updated = 0, failed = 0 } = res.data || {};
      showToast(`${updated} updated${failed ? `, ${failed} skipped` : ''}.`, updated > 0 ? 'success' : 'info');
      clearSelection();
      fetchData();
    } catch (e) { showToast(e.message, 'error'); }
    finally { setBulkBusy(false); }
  }, [selected, onLogout, showToast, fetchData, clearSelection]);

  const bulkApprove = useCallback((providerId, notify) => runBulk('approved', { provider_id: providerId, notify }), [runBulk]);
  const bulkReject  = useCallback((notes) => runBulk('rejected', { notes }), [runBulk]);

  // Status counts for the chart, cards and filter buttons come straight from the
  // server summary (all-time, unaffected by the current page). When excluding
  // partners we read the "direct" slice of the audience breakdown; otherwise the
  // top-level totals.
  const counts = React.useMemo(() => {
    const src = (excludePartner ? apiSummary?.by_audience?.direct : apiSummary) || {};
    return {
      all:             src.total           ?? 0,
      approved:        src.approved        ?? 0,
      pending:         src.pending         ?? 0,
      processing:      src.processing      ?? 0,
      await_payment:   src.await_payment   ?? 0,
      require_changes: src.require_changes ?? 0,
      rejected:        src.rejected        ?? 0,
    };
  }, [apiSummary, excludePartner]);

  // Rows + paging are server-driven now; the table renders `items` (one page).
  const paginated = items;
  const totalFilteredPages = Math.max(1, meta.total_pages || 1);
  const partinaHidden = apiSummary?.by_audience?.partina?.total ?? 0;

  const pieDist = Object.entries(STATUS_META).map(([k,v]) => ({ name:v.label, value:counts[k], color:v.color })).filter(d=>d.value>0);

  return (
    <div className="senda-fade-in">
      {/* Audience toggle — exclude/include partner-network applications. */}
      <div style={{display:'flex',gap:6,alignItems:'center',marginBottom:14,flexWrap:'wrap'}}>
        <span style={{fontSize:12,fontWeight:700,color:'#64748b',marginRight:4}}>Audience</span>
        {[
          { id: true,  label: 'Exclude partners' },
          { id: false, label: 'Include partners' },
        ].map(opt => {
          const isActive = excludePartner === opt.id;
          return (
            <button key={String(opt.id)} onClick={() => setExcludePartner(opt.id)}
              title={opt.id
                ? 'Show only direct customers — hide all Partina/partner senders (partner accounts + their clients)'
                : 'Show every sender, including partner-owned ones'}
              style={{
                height:28,padding:'0 11px',borderRadius:7,border:'none',cursor:'pointer',
                fontSize:12,fontWeight:600,
                background: isActive ? BRAND : '#f1f5f9',
                color:      isActive ? '#fff' : '#64748b',
              }}>{opt.label}</button>
          );
        })}
        {excludePartner && partinaHidden > 0 && (
          <span style={{fontSize:12,color:'#64748b',marginLeft:4}}>
            {partinaHidden.toLocaleString()} Partina hidden
          </span>
        )}
      </div>

      {/* ── Analytics row ── */}
      <div style={{display:'grid',gridTemplateColumns:bp==='mobile'?'1fr':'2fr 1fr',gap:16,marginBottom:20}}>
        <div className="senda-card" style={{padding:20}}>
          <SectionHeader title="Sender ID Status Distribution" subtitle="All 5 lifecycle stages at a glance"/>
          <div style={{height:160}}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pieDist} layout="vertical" margin={{top:4,right:40,left:90,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false}/>
                <XAxis type="number" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis type="category" dataKey="name" tick={{fontSize:12,fill:'#64748b'}} axisLine={false} tickLine={false} width={88}/>
                <Tooltip content={<ChartTooltip/>}/>
                <Bar dataKey="value" name="Count" radius={[0,6,6,0]} barSize={18}>
                  {pieDist.map((d,i)=><Cell key={i} fill={d.color}/>)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8}}>
          {Object.entries(STATUS_META).map(([k,v])=>(
            <div key={k} className="senda-card" style={{padding:'10px 12px',cursor:'pointer',transition:'transform .15s'}}
              onClick={()=>setFilter(k)}
              onMouseEnter={e=>e.currentTarget.style.transform='translateY(-1px)'}
              onMouseLeave={e=>e.currentTarget.style.transform='translateY(0)'}>
              <v.Icon size={18} strokeWidth={2} color={v.color} style={{marginBottom:2}}/>
              <div style={{fontSize:20,fontWeight:700,color:'#0f172a'}}>{counts[k]}</div>
              <div style={{fontSize:12,color:'#64748b',fontWeight:700,lineHeight:1.3}}>{v.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Audience breakdown · Direct vs Partina (server totals, instant) ── */}
      {apiSummary?.by_audience && (
        <div className="senda-card" style={{padding:16,marginBottom:20}}>
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:6,marginBottom:12}}>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Audience Breakdown · Direct vs Partina</div>
            <span style={{fontSize:12,color:'#64748b'}}>All-time totals from the server — no need to wait for the table to load.</span>
          </div>
          <div style={{display:'grid',gridTemplateColumns:bp==='mobile'?'1fr':'1fr 1fr',gap:12}}>
            {[
              { key:'direct',  label:'Direct customers',  color:BRAND,   hint:'Registered directly on SENDA' },
              { key:'partina', label:'Partina / partners', color:VIOLET, hint:'Partner accounts + their clients' },
            ].map(g => {
              const a = apiSummary.by_audience[g.key] || {};
              return (
                <div key={g.key} style={{border:`1px solid ${g.color}22`,borderRadius:12,padding:'14px 16px',background:`${g.color}08`}}>
                  <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8,marginBottom:10}}>
                    <div>
                      <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>{g.label}</div>
                      <div style={{fontSize:12,color:'#64748b'}}>{g.hint}</div>
                    </div>
                    <div style={{fontSize:30,fontWeight:700,color:g.color,lineHeight:1,whiteSpace:'nowrap'}}>{(a.total||0).toLocaleString()}</div>
                  </div>
                  <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                    {Object.entries(STATUS_META).map(([k,v]) => (
                      <span key={k} title={v.label} style={{display:'inline-flex',alignItems:'center',gap:4,fontSize:12,fontWeight:600,padding:'3px 8px',borderRadius:99,background:v.bg,color:v.color}}>
                        {v.label}: {(a[k]||0).toLocaleString()}
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
          {apiSummary.by_audience.partina && (
            <div style={{fontSize:12,color:'#64748b',marginTop:10}}>
              Partina = {(apiSummary.by_audience.partner_accounts?.total||0).toLocaleString()} partner-account sender{(apiSummary.by_audience.partner_accounts?.total)===1?'':'s'}
              {' + '}{(apiSummary.by_audience.partner_clients?.total||0).toLocaleString()} partner-client sender{(apiSummary.by_audience.partner_clients?.total)===1?'':'s'}.
              Direct + Partina = {((apiSummary.by_audience.direct?.total||0)+(apiSummary.by_audience.partina?.total||0)).toLocaleString()} of {(apiSummary.total||0).toLocaleString()} total.
            </div>
          )}
        </div>
      )}

      {/* ── Provider health · counts + last background sync per provider ── */}
      {providers.length > 0 && (
        <div className="senda-card" style={{padding:16,marginBottom:20}}>
          <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:12}}>
            Provider Health
          </div>
          <div style={{display:'grid',gridTemplateColumns:bp==='mobile'?'1fr':'repeat(auto-fill,minmax(220px,1fr))',gap:12}}>
            {providers.map(p => {
              const canSync = p.type === 'beem' || p.type === 'textify';
              const summary = summarizeProviderSync(p);
              return (
                <div key={p.id || 'unassigned'} style={{border:'1px solid #e2e8f0',borderRadius:12,padding:'12px 14px'}}>
                  <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
                    <div style={{minWidth:0}}>
                      <div style={{fontSize:13,fontWeight:700,color:'#0f172a',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.name}</div>
                      <div style={{fontSize:12,color:'#64748b',marginTop:1}}>
                        {p.local_count.toLocaleString()} sender ID{p.local_count===1?'':'s'}
                      </div>
                    </div>
                    {canSync && (
                      <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={syncingProvider===p.type}
                        onClick={()=>syncProviderNow(p.type)} style={{height:26,fontSize:12,whiteSpace:'nowrap',flexShrink:0}}>
                        {syncingProvider===p.type ? 'Syncing…' : 'Sync now'}
                      </button>
                    )}
                  </div>
                  {p.id ? (
                    <div style={{fontSize:12,color:p.last_sync_error?RED:'#94a3b8',marginTop:8}}>
                      {p.last_sync_error
                        ? `Sync error: ${p.last_sync_error}`.slice(0,80)
                        : summary
                          ? `Synced ${timeAgo(p.last_sync_at)} · ${summary}`
                          : canSync ? `Never synced` : 'No live sync for this provider'}
                    </div>
                  ) : (
                    <div style={{fontSize:12,color:'#64748b',marginTop:8}}>No provider chosen — use "Push" on a row to assign one.</div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ── Filters ── */}
      <div style={{display:'flex',gap:8,marginBottom:16,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search name, owner, company, ID…" value={search}
          onChange={e=>setSearch(e.target.value)}
          style={{width:bp==='mobile'?'100%':260,height:38,fontSize:13}}/>
        <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
          <button className="senda-btn senda-btn-sm" onClick={()=>setFilter('all')}
            style={{background:filter==='all'?BRAND:'#f1f5f9',color:filter==='all'?'#fff':'#64748b',border:'none'}}>
            All ({counts.all})
          </button>
          {Object.entries(STATUS_META).map(([k,v])=>(
            <button key={k} className="senda-btn senda-btn-sm" onClick={()=>setFilter(k)}
              style={{background:filter===k?v.color:'#f1f5f9',color:filter===k?'#fff':'#64748b',border:'none'}}>
              {v.label} ({counts[k]})
            </button>
          ))}
        </div>
        <select className="senda-input" value={providerFilter} onChange={e=>setProviderFilter(e.target.value)}
          style={{height:38,width:'auto',fontSize:13}} title="Filter by provider">
          <option value="">All providers</option>
          {providers.map(p => <option key={p.id || 'none'} value={p.id || 'none'}>{p.name} ({p.local_count})</option>)}
        </select>
        <span style={{fontSize:12,color:'#64748b',marginLeft:'auto',display:'flex',alignItems:'center',gap:6}}>
          {(meta.total||0).toLocaleString()} record{meta.total!==1?'s':''}
          {loading && (
            <div style={{width:10,height:10,borderRadius:'50%',border:`2px solid ${BRAND}`,borderTopColor:'transparent',animation:'spin 0.7s linear infinite'}}/>
          )}
        </span>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{fontSize:12}}>↻ Refresh</button>
      </div>

      {/* ── Bulk action bar (appears when rows are selected) ── */}
      <SenderBulkBar
        count={selected.size}
        providers={providers}
        busy={bulkBusy}
        onApprove={bulkApprove}
        onReject={bulkReject}
        onClear={clearSelection}
      />

      {/* ── Table ── */}
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (() => {
        const pageIds = paginated.map(s => s.id);
        const allPageSelected = pageIds.length > 0 && pageIds.every(id => selected.has(id));
        const toggleSelectAllPage = () => setSelected(prev => {
          const n = new Set(prev);
          if (allPageSelected) pageIds.forEach(id => n.delete(id));
          else pageIds.forEach(id => n.add(id));
          return n;
        });
        return (
        <div ref={tableRef} className="senda-card senda-table-wrap" style={{overflow:'hidden',scrollMarginTop:80}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1140}}>
              <thead>
                <tr>
                  <th style={{width:34}}>
                    <input type="checkbox" checked={allPageSelected} onChange={toggleSelectAllPage}
                      title="Select all on this page" style={{cursor:'pointer'}}/>
                  </th>
                  <th>ID</th><th>Sender Name</th><th>Company</th><th>Owner</th><th>Phone</th>
                  <th>Type</th><th>Network</th><th>SMS Sent</th>
                  <th>Status</th><th>Provider Status</th><th>Invoice</th><th>Created</th><th>KYC</th>
                </tr>
              </thead>
              <tbody>
                {paginated.map(s => {
                  const owner    = resolveOwner(s);
                  const src      = owner?._source;
                  return (
                  <tr key={s.id} onClick={()=>openDetail(s)} style={{cursor:'pointer',background:selected.has(s.id)?`${BRAND}0d`:undefined}}>
                    <td onClick={(e)=>e.stopPropagation()} style={{width:34}}>
                      <input type="checkbox" checked={selected.has(s.id)} onChange={()=>toggleSelect(s.id)} style={{cursor:'pointer'}}/>
                    </td>
                    <td style={{fontWeight:600,color:BRAND,fontSize:12}}>{s.id}</td>
                    <td>
                      <div style={{fontWeight:700,color:'#0f172a',fontSize:13}}>{s.name}</div>
                      {s.notes && <div style={{fontSize:12,color:'#f97316',marginTop:1,maxWidth:120,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={s.notes}>⚠ {s.notes}</div>}
                    </td>
                    <td style={{maxWidth:130,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:12}}>{s.company}</td>
                    <td style={{fontSize:12,color:'#64748b',maxWidth:170,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                      <div style={{display:'flex',alignItems:'center',gap:5}}>
                        <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{owner?.name || s.owner_email || '—'}</span>
                        {src === 'partner_customer' && (
                          <span title={`Partner customer of ${owner._partner_name}`}
                            style={{flexShrink:0,fontSize:12,fontWeight:700,padding:'1px 6px',borderRadius:99,background:'#fef3c7',color:'#92400e',letterSpacing:'.04em'}}>P</span>
                        )}
                        {src === 'partner_unmatched' && (
                          <span title={`Owned via partner email ${owner._partner_email} but no customer matched`}
                            style={{flexShrink:0,fontSize:12,fontWeight:700,padding:'1px 6px',borderRadius:99,background:'#fef2f2',color:'#b91c1c',letterSpacing:'.04em'}}>P?</span>
                        )}
                      </div>
                      {(owner?.email || s.owner_email) && (
                        <div style={{fontSize:12,color:'#64748b',marginTop:1,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{owner?.email || s.owner_email}</div>
                      )}
                    </td>
                    <td style={{fontSize:12,color:'#475569',fontFamily:'ui-monospace, Menlo, monospace',whiteSpace:'nowrap'}}>{owner?.phone || '—'}</td>
                    <td><Badge status={(s.type||'').toLowerCase()}/></td>
                    <td style={{fontSize:12,color:'#475569'}}>{s.network}</td>
                    <td style={{fontWeight:600}}>{(s.sms_count||0).toLocaleString()}</td>
                    <td><Badge status={s.status}/></td>
                    <td style={{fontSize:12}}>
                      {s.provider_status ? (
                        <span title={`${s.provider_status.provider}${s.provider_status.raw_status ? ' · ' + s.provider_status.raw_status : ''}`}>
                          <Badge status={{requested:'pending', declined:'rejected', not_registered:'skipped'}[s.provider_status.raw_status] || s.provider_status.raw_status || 'skipped'}/>
                        </span>
                      ) : <span style={{color:'#cbd5e1'}} title="No provider chosen yet">Unassigned</span>}
                    </td>
                    <td style={{fontSize:12,color:s.invoice_no?ORANGE:'#cbd5e1',fontWeight:s.invoice_no?600:400}}>{s.invoice_no||'—'}</td>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{s.created_at ? new Date(s.created_at).toLocaleDateString() : '—'}</td>
                    <td onClick={(e)=>{ e.stopPropagation(); if (pushMenuId !== s.id) openDetail(s); }} style={{whiteSpace:'nowrap'}}>
                      <div style={{display:'flex',gap:6,alignItems:'center'}}>
                        <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:28,fontSize:12,whiteSpace:'nowrap'}}>View KYC</button>
                        {(s.status === 'pending' || s.status === 'rejected') && (
                          s.provider_status ? (
                            <button
                              className="senda-btn senda-btn-sm"
                              disabled={pushingId === s.id}
                              onClick={(e)=>{ e.stopPropagation(); pushToProvider(s); }}
                              title={`Submit this sender name to ${s.network} now`}
                              style={{height:28,fontSize:12,whiteSpace:'nowrap',background:BRAND,color:'#fff',border:`1px solid ${BRAND}`,opacity:pushingId===s.id?.6:1,cursor:pushingId===s.id?'default':'pointer'}}>
                              {pushingId === s.id ? 'Pushing…' : `Push to ${s.network}`}
                            </button>
                          ) : pushMenuId === s.id ? (
                            <div onClick={e=>e.stopPropagation()} style={{display:'flex',gap:4,alignItems:'center'}}>
                              <select autoFocus className="senda-input" style={{height:28,fontSize:12,width:130}}
                                defaultValue="" onChange={e=>{ if (e.target.value) pushToProvider(s, e.target.value); }}>
                                <option value="" disabled>Choose provider…</option>
                                {providers.filter(p=>p.id).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                              </select>
                              <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:28,fontSize:12,padding:'0 8px'}}
                                onClick={()=>setPushMenuId(null)} title="Cancel">✕</button>
                            </div>
                          ) : (
                            <button
                              className="senda-btn senda-btn-sm"
                              disabled={pushingId === s.id}
                              onClick={(e)=>{ e.stopPropagation(); setPushMenuId(s.id); }}
                              title="Choose a provider to push this sender name to"
                              style={{height:28,fontSize:12,whiteSpace:'nowrap',background:BRAND,color:'#fff',border:`1px solid ${BRAND}`}}>
                              Push ▾
                            </button>
                          )
                        )}
                      </div>
                    </td>
                  </tr>
                );})}
              </tbody>
            </table>
          </div>
          {items.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No sender IDs match the current filter.</div>}

          {/* Pagination bar */}
          {totalFilteredPages > 1 && (
            <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
              <span style={{fontSize:12,color:'#64748b'}}>
                {((page-1)*PER_PAGE+1).toLocaleString()}–{Math.min(page*PER_PAGE,meta.total||0).toLocaleString()} of {(meta.total||0).toLocaleString()}
              </span>
              <div style={{display:'flex',gap:4,alignItems:'center'}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={page===1} onClick={()=>setPage(1)}
                  style={{opacity:page===1?.4:1,minWidth:32}}>«</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={page===1} onClick={()=>setPage(p=>p-1)}
                  style={{opacity:page===1?.4:1}}>‹ Prev</button>

                {/* Page number pills */}
                {Array.from({length: totalFilteredPages}, (_,i)=>i+1)
                  .filter(p => p===1 || p===totalFilteredPages || Math.abs(p-page)<=2)
                  .reduce((acc,p,i,arr)=>{
                    if(i>0 && p-arr[i-1]>1) acc.push('…');
                    acc.push(p);
                    return acc;
                  },[])
                  .map((p,i)=> p==='…'
                    ? <span key={`gap-${i}`} style={{fontSize:12,color:'#64748b',padding:'0 4px'}}>…</span>
                    : <button key={p} className="senda-btn senda-btn-sm"
                        onClick={()=>setPage(p)}
                        style={{minWidth:32,background:page===p?BRAND:'#f1f5f9',color:page===p?'#fff':'#64748b',border:'none',fontWeight:page===p?700:400}}>
                        {p}
                      </button>
                  )
                }

                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={page===totalFilteredPages} onClick={()=>setPage(p=>p+1)}
                  style={{opacity:page===totalFilteredPages?.4:1}}>Next ›</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={page===totalFilteredPages} onClick={()=>setPage(totalFilteredPages)}
                  style={{opacity:page===totalFilteredPages?.4:1,minWidth:32}}>»</button>
              </div>
            </div>
          )}
        </div>
        );
      })()}

      <SenderKycDrawer detail={detail} onClose={()=>setDetail(null)} onProcess={processSender} processing={processing}/>

    </div>
  );
}

export default SenderIdsTab;
