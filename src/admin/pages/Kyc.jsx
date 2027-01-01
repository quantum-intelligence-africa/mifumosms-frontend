import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, BRAND, Badge, CYAN, ErrorState, GREEN, LoadingState, RED, SENDER_ACTION_META, adminFetch } from '../core';
import { SenderKycDrawer } from '../shared/SenderKycDrawer';

// ─── KYC Documents Tab ────────────────────────────────────────────────────────
// Focused view for reviewing KYC: sender names that were rejected / need changes
// (so you can request or check their KYC docs), plus an "all" view. Clicking any
// row opens the shared KYC drawer with the uploaded documents + rejection reason.
const KYC_FILTERS = [
  { id:'rejected',        label:'Rejected',        color:RED,       countKey:'rejected'        },
  { id:'require_changes', label:'Require Changes', color:CYAN,      countKey:'require_changes' },
  { id:'pending',         label:'Pending',         color:'#f59e0b', countKey:'pending'         },
  { id:'processing',      label:'Processing',      color:BRAND,     countKey:'processing'      },
  { id:'await_payment',   label:'Awaiting Payment',color:'#f97316', countKey:'await_payment'   },
  { id:'approved',        label:'Approved',        color:GREEN,     countKey:'approved'        },
  { id:'all',             label:'All sender names', color:BRAND,    countKey:'total'           },
];

// Wrapper: two sub-tabs — the sender-centric review list, and a flat list of
// every uploaded KYC document (mirrors the Django admin allattachmentskyc page).
export function KycPage() {
  const [tab, setTab] = useState('senders'); // 'senders' | 'documents'
  const TabBtn = ({ id, label }) => (
    <button type="button" onClick={()=>setTab(id)} className="senda-btn senda-btn-sm"
      style={{ height:36, border:'none', borderRadius:8, fontWeight:700, fontSize:13,
        background: tab===id ? BRAND : 'transparent', color: tab===id ? '#fff' : '#475569' }}>
      {label}
    </button>
  );
  return (
    <div className="senda-fade-in">
      <div style={{marginBottom:14}}>
        <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>KYC Documents</h2>
        <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>Review sender-name KYC, or browse every uploaded document.</p>
      </div>
      <div style={{display:'inline-flex',gap:4,padding:4,background:'#f1f5f9',borderRadius:10,marginBottom:16}}>
        <TabBtn id="senders" label="Sender IDs" />
        <TabBtn id="documents" label="All documents" />
      </div>
      {tab === 'senders' ? <KycReviewTab/> : <KycDocumentsList/>}
    </div>
  );
}

// Flat, document-centric list: every uploaded KYC file with search / status /
// date filters and a download link. Backed by GET /kyc-documents.
function KycDocumentsList() {
  const { onLogout } = React.useContext(AppContext);
  const [search, setSearch]     = useState('');
  const [debounced, setDebounced] = useState('');
  const [statusF, setStatusF]   = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo]     = useState('');
  const [page, setPage]         = useState(1);
  const [items, setItems]       = useState([]);
  const [meta, setMeta]         = useState({ total:0, page:1, total_pages:1 });
  const [summary, setSummary]   = useState({ total:0 });
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const PER = 20;

  useEffect(() => { const t=setTimeout(()=>{ setDebounced(search.trim()); setPage(1); },350); return ()=>clearTimeout(t); }, [search]);

  const fetchData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const qs = new URLSearchParams({ page:String(page), limit:String(PER) });
      if (statusF !== 'all') qs.set('status', statusF);
      if (debounced) qs.set('search', debounced);
      if (dateFrom) qs.set('date_from', dateFrom);
      if (dateTo) qs.set('date_to', dateTo);
      const res = await adminFetch(`/kyc-documents?${qs.toString()}`, {}, onLogout);
      if (!res.success) { setError(res.error?.message || 'Failed to load KYC documents.'); return; }
      setItems(res.data || []);
      setMeta(res.meta || { total:0, page, total_pages:1 });
      setSummary(res.summary || { total:0 });
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [statusF, page, debounced, dateFrom, dateTo, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const totalPages = meta.total_pages || 1;
  const total = meta.total || 0;
  const curPage = meta.page || page;

  return (
    <div>
      {/* Filters */}
      <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:14,alignItems:'center'}}>
        <input className="senda-input" placeholder="Search sender, owner, company, file…"
          value={search} onChange={e=>setSearch(e.target.value)} style={{height:34,fontSize:13,minWidth:240}}/>
        <select className="senda-input" value={statusF}
          onChange={e=>{ setStatusF(e.target.value); setPage(1); }} style={{height:34,fontSize:13}}>
          <option value="all">All statuses</option>
          <option value="approved">Approved</option>
          <option value="pending">Pending</option>
          <option value="processing">Processing</option>
          <option value="await_payment">Awaiting Payment</option>
          <option value="require_changes">Require Changes</option>
          <option value="rejected">Rejected</option>
          <option value="active">Active</option>
        </select>
        <span style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Uploaded</span>
        <input type="date" className="senda-input" title="Uploaded from"
          value={dateFrom} onChange={e=>{ setDateFrom(e.target.value); setPage(1); }} style={{height:34,fontSize:12}}/>
        <span style={{fontSize:12,color:'#64748b'}}>–</span>
        <input type="date" className="senda-input" title="Uploaded to"
          value={dateTo} onChange={e=>{ setDateTo(e.target.value); setPage(1); }} style={{height:34,fontSize:12}}/>
        {(dateFrom || dateTo) && (
          <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:34,fontSize:12}}
            onClick={()=>{ setDateFrom(''); setDateTo(''); setPage(1); }}>Clear dates</button>
        )}
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{height:34,fontSize:12,marginLeft:'auto'}}>↻ Refresh</button>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{padding:'10px 15px',background:'#f8fafc',borderBottom:'1px solid #e2e8f0',fontSize:12.5,color:'#64748b'}}>
            {(summary.total||0).toLocaleString()} document{summary.total===1?'':'s'}
          </div>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:820}}>
              <thead>
                <tr>
                  <th>Sender ID</th><th>Sender Name</th><th>Owner</th><th>Company</th>
                  <th>Status</th><th>File</th><th>Uploaded</th><th>Download</th>
                </tr>
              </thead>
              <tbody>
                {items.map(d => (
                  <tr key={d.id}>
                    <td style={{fontWeight:600,color:BRAND,fontSize:12}}>{d.sender_id || '—'}</td>
                    <td style={{fontWeight:700,color:'#0f172a',fontSize:13}}>{d.sender_name || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={d.owner_email||''}>{d.owner_email || '—'}</td>
                    <td style={{maxWidth:150,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:12}}>{d.company || '—'}</td>
                    <td><Badge status={d.status}/></td>
                    <td style={{fontFamily:'monospace',fontSize:12,color:'#475569',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={d.file_name}>{d.file_name || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{d.uploaded_at ? new Date(d.uploaded_at).toLocaleString() : '—'}</td>
                    <td>
                      {d.file_url
                        ? <a href={d.file_url} target="_blank" rel="noreferrer" className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:28,fontSize:12,textDecoration:'none'}}>Download</a>
                        : <span style={{color:'#64748b',fontSize:12}}>—</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length === 0 && (
            <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No KYC documents found.</div>
          )}
          {total > 0 && (
            <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
              <span style={{fontSize:12,color:'#64748b'}}>
                {((curPage-1)*PER+1).toLocaleString()}–{Math.min(curPage*PER,total).toLocaleString()} of {total.toLocaleString()} · page {curPage} of {totalPages}
              </span>
              <div style={{display:'flex',gap:4,alignItems:'center'}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={curPage<=1}
                  onClick={()=>setPage(p=>Math.max(1,p-1))} style={{opacity:curPage<=1?.4:1}}>‹ Prev</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={curPage>=totalPages}
                  onClick={()=>setPage(p=>Math.min(totalPages,p+1))} style={{opacity:curPage>=totalPages?.4:1}}>Next ›</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function KycReviewTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [filter, setFilter]   = useState('rejected');
  const [kycFilter, setKycFilter] = useState('all'); // 'all' | 'yes' | 'no'
  const [search, setSearch]   = useState('');
  const [debounced, setDebounced] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo]     = useState('');
  const [page, setPage]       = useState(1);
  const [syncing, setSyncing] = useState(false);
  const [items, setItems]     = useState([]);
  const [meta, setMeta]       = useState({ total:0, page:1, total_pages:1 });
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [detail, setDetail]   = useState(null); // { row, data, loading, error }
  const [processing, setProcessing] = useState(false);
  const PER = 20;

  // Debounce the search box; any new query restarts at page 1.
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search.trim()); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  // Switching a filter restarts at page 1.
  const selectFilter = (id) => { setFilter(id); setPage(1); };
  const selectKyc = (id) => { setKycFilter(id); setPage(1); };

  // Server-side pagination — load only the current page (fast, scales to thousands).
  const fetchData = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: String(PER) });
      // Always show the most recently REQUESTED sender IDs first, regardless of
      // the backend's default ordering.
      qs.set('sort', 'created_at');
      qs.set('order', 'desc');
      if (filter !== 'all') qs.set('status', filter);
      if (kycFilter === 'yes') qs.set('has_kyc', 'true');
      else if (kycFilter === 'no') qs.set('has_kyc', 'false');
      if (debounced) qs.set('search', debounced);
      if (dateFrom) qs.set('date_from', dateFrom);
      if (dateTo) qs.set('date_to', dateTo);
      const res = await adminFetch(`/sender-ids?${qs.toString()}`, {}, onLogout);
      if (!res.success) { setError(res.error?.message || 'Failed to load sender IDs.'); return; }
      setItems(res.data || []);
      setMeta(res.meta || { total:0, page, total_pages:1 });
      if (res.summary) setSummary(res.summary);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, [filter, kycFilter, page, debounced, dateFrom, dateTo, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const openDetail = useCallback(async (row) => {
    setDetail({ row, data:null, loading:true, error:null });
    try {
      const res = await adminFetch(`/sender-ids/${encodeURIComponent(row.id)}`, {}, onLogout);
      if (res.success) setDetail({ row, data: res.data, loading:false, error:null });
      else setDetail({ row, data:null, loading:false, error: res.error?.message || 'Failed to load details.' });
    } catch (e) { setDetail({ row, data:null, loading:false, error: e.message }); }
  }, [onLogout]);

  // Pull the latest sender-name statuses from Beem now: anything ACTIVE in Beem is
  // auto-approved locally, anything REJECTED is rejected (same as the 5-min job).
  const syncBeem = useCallback(async () => {
    setSyncing(true);
    try {
      const res = await adminFetch(`/sender-ids/sync-beem`, { method:'POST' }, onLogout);
      if (res.success) {
        showToast?.(res.message || 'Synced with Beem.', 'success');
        fetchData();
      } else {
        showToast?.(res.error?.message || 'Beem sync failed.', 'error');
      }
    } catch (e) { showToast?.(e.message || 'Beem sync failed.', 'error'); }
    finally { setSyncing(false); }
  }, [onLogout, showToast, fetchData]);

  // Accept / reject / change status for the sender ID open in the drawer.
  const processSender = useCallback(async (spec, opts = {}) => {
    const row = detail?.row;
    if (!row?.id) return { ok:false };
    setProcessing(true);
    try {
      const body = { status: spec };
      if (opts.notes)       body.notes = opts.notes;
      if (opts.invoice_no)  body.invoice_no = opts.invoice_no;
      if ('notify' in opts) body.notify = opts.notify;
      if (opts.provider_id) body.provider_id = opts.provider_id;
      const res = await adminFetch(
        `/sender-ids/${encodeURIComponent(row.id)}/status`,
        { method:'PATCH', body: JSON.stringify(body) },
        onLogout,
      );
      if (!res.success) {
        const msg = res.error?.message || 'Failed to update sender ID status.';
        showToast?.(msg, 'error');
        return { ok:false, error: msg };
      }
      const label = SENDER_ACTION_META[spec]?.label || spec;
      showToast?.(`“${row.name}” → ${label}.`, 'success');
      const patch = {
        status: spec,
        notes: opts.notes ?? row.notes,
        invoice_no: res.data?.invoice_no ?? row.invoice_no,
      };
      setItems(prev => prev.map(it => it.id === row.id ? { ...it, ...patch } : it));
      setDetail(d => (d && d.row.id === row.id) ? { ...d, row: { ...d.row, ...patch } } : d);
      fetchData();
      return { ok:true };
    } catch (e) {
      showToast?.(e.message, 'error');
      return { ok:false, error: e.message };
    } finally {
      setProcessing(false);
    }
  }, [detail, onLogout, showToast, fetchData]);

  const totalPages = meta.total_pages || 1;
  const total = meta.total || 0;
  const curPage = meta.page || page;
  const filtered = items; // server already filtered by status + search

  return (
    <div className="senda-fade-in">
      {/* Filter chips */}
      <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:14}}>
        {KYC_FILTERS.map(f => {
          const count = summary ? (summary[f.countKey] ?? 0) : 0;
          const on = filter === f.id;
          return (
            <button key={f.id} onClick={()=>selectFilter(f.id)} className="senda-btn senda-btn-sm"
              style={{height:34,padding:'0 14px',fontWeight:700,fontSize:12.5,
                background: on ? f.color : '#fff', color: on ? '#fff' : f.color,
                border:`1.5px solid ${on ? f.color : '#e2e8f0'}`}}>
              {f.label}{summary ? ` (${count})` : ''}
            </button>
          );
        })}
        <div style={{marginLeft:'auto',display:'flex',gap:8,alignItems:'center'}}>
          {/* KYC presence toggle */}
          <span style={{fontSize:12,fontWeight:700,color:'#64748b'}}>KYC</span>
          {[
            { id:'all', label:'All',      color:'#475569' },
            { id:'yes', label:'Has KYC',  color:'#16a34a' },
            { id:'no',  label:'No KYC',   color:'#dc2626' },
          ].map(k => {
            const on = kycFilter === k.id;
            return (
              <button key={k.id} onClick={()=>selectKyc(k.id)} className="senda-btn senda-btn-sm"
                style={{height:34,padding:'0 12px',fontWeight:700,fontSize:12,
                  background: on ? k.color : '#fff', color: on ? '#fff' : k.color,
                  border:`1.5px solid ${on ? k.color : '#e2e8f0'}`}}>
                {k.label}
              </button>
            );
          })}
        </div>
      </div>

      <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:14,justifyContent:'flex-end'}}>
        <div style={{display:'flex',gap:8,alignItems:'center',flexWrap:'wrap'}}>
          <input className="senda-input" placeholder="Search name, owner, company…"
            value={search} onChange={e=>setSearch(e.target.value)} style={{height:34,fontSize:13,minWidth:220}}/>
          <span style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Requested</span>
          <input type="date" className="senda-input" title="Requested from"
            value={dateFrom} onChange={e=>{ setDateFrom(e.target.value); setPage(1); }}
            style={{height:34,fontSize:12}}/>
          <span style={{fontSize:12,color:'#64748b'}}>–</span>
          <input type="date" className="senda-input" title="Requested to"
            value={dateTo} onChange={e=>{ setDateTo(e.target.value); setPage(1); }}
            style={{height:34,fontSize:12}}/>
          {(dateFrom || dateTo) && (
            <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:34,fontSize:12}}
              onClick={()=>{ setDateFrom(''); setDateTo(''); setPage(1); }}>Clear dates</button>
          )}
          <button className="senda-btn senda-btn-sm" onClick={syncBeem} disabled={syncing}
            title="Pull live statuses from Beem now — active sender names get auto-approved"
            style={{height:34,fontSize:12,fontWeight:700,background:BRAND,color:'#fff',border:`1.5px solid ${BRAND}`,
              opacity:syncing?.6:1,cursor:syncing?'default':'pointer',whiteSpace:'nowrap'}}>
            {syncing ? 'Syncing…' : 'Sync from Beem'}
          </button>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{height:34,fontSize:12}}>↻ Refresh</button>
        </div>
      </div>

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:820}}>
              <thead>
                <tr>
                  <th>ID</th><th>Sender Name</th><th>Company</th><th>Owner</th>
                  <th>Status</th><th>Reason / Notes</th><th>Created</th><th>KYC</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(s => (
                  <tr key={s.id} onClick={()=>openDetail(s)} style={{cursor:'pointer'}}>
                    <td style={{fontWeight:600,color:BRAND,fontSize:12}}>{s.id}</td>
                    <td style={{fontWeight:700,color:'#0f172a',fontSize:13}}>{s.name}</td>
                    <td style={{maxWidth:140,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:12}}>{s.company || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{s.owner_email || '—'}</td>
                    <td><Badge status={s.status}/></td>
                    <td style={{fontSize:12,color:'#b91c1c',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={s.notes||''}>{s.notes || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{s.created_at ? new Date(s.created_at).toLocaleDateString() : '—'}</td>
                    <td onClick={(e)=>{ e.stopPropagation(); openDetail(s); }}>
                      <div style={{display:'flex',alignItems:'center',gap:8,whiteSpace:'nowrap'}}>
                        {s.kyc_count > 0
                          ? <span style={{display:'inline-flex',alignItems:'center',gap:4,padding:'2px 9px',borderRadius:99,fontSize:12,fontWeight:700,background:'#dcfce7',color:'#16a34a'}}>✓ {s.kyc_count} doc{s.kyc_count>1?'s':''}</span>
                          : <span style={{display:'inline-flex',alignItems:'center',gap:4,padding:'2px 9px',borderRadius:99,fontSize:12,fontWeight:700,background:'#fee2e2',color:'#dc2626'}}>✕ None</span>}
                        <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:28,fontSize:12}}>View</button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length === 0 && (
            <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>
              No sender names {filter === 'all' ? '' : `in "${KYC_FILTERS.find(f=>f.id===filter)?.label}"`} found.
            </div>
          )}

          {/* Pagination bar */}
          {total > 0 && (
            <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
              <span style={{fontSize:12,color:'#64748b'}}>
                {((curPage-1)*PER+1).toLocaleString()}–{Math.min(curPage*PER,total).toLocaleString()} of {total.toLocaleString()} · page {curPage} of {totalPages}
              </span>
              <div style={{display:'flex',gap:4,alignItems:'center'}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={curPage<=1} onClick={()=>setPage(1)}
                  style={{opacity:curPage<=1?.4:1,minWidth:32}}>«</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={curPage<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}
                  style={{opacity:curPage<=1?.4:1}}>‹ Prev</button>

                {Array.from({length: totalPages}, (_,i)=>i+1)
                  .filter(p => p===1 || p===totalPages || Math.abs(p-curPage)<=2)
                  .reduce((acc,p,i,arr)=>{
                    if(i>0 && p-arr[i-1]>1) acc.push('…');
                    acc.push(p);
                    return acc;
                  },[])
                  .map((p,i)=> p==='…'
                    ? <span key={`gap-${i}`} style={{fontSize:12,color:'#64748b',padding:'0 4px'}}>…</span>
                    : <button key={p} className="senda-btn senda-btn-sm"
                        onClick={()=>setPage(p)}
                        style={{minWidth:32,background:curPage===p?BRAND:'#f1f5f9',color:curPage===p?'#fff':'#64748b',border:'none',fontWeight:curPage===p?700:400}}>
                        {p}
                      </button>
                  )
                }

                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={curPage>=totalPages} onClick={()=>setPage(p=>p+1)}
                  style={{opacity:curPage>=totalPages?.4:1}}>Next ›</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={curPage>=totalPages} onClick={()=>setPage(totalPages)}
                  style={{opacity:curPage>=totalPages?.4:1,minWidth:32}}>»</button>
              </div>
            </div>
          )}
        </div>
      )}

      <SenderKycDrawer detail={detail} onClose={()=>setDetail(null)} onProcess={processSender} processing={processing}/>
    </div>
  );
}

export default KycPage;
