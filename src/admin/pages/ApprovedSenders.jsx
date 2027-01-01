import React, { useCallback, useEffect, useState } from 'react';
import { Download, Search, Tag } from 'lucide-react';
import { AppContext, BASE_URL, BRAND, BROADCAST_API, SENDER_ACTION_META, adminFetch, getToken } from '../core';
import { SenderKycDrawer } from '../shared/SenderKycDrawer';

// ─── Approved Senders Tab (by audience: partners vs direct users) ────────────
export function ApprovedSendersTab() {
  const { onLogout, showToast } = React.useContext(AppContext);

  const [detail, setDetail]         = useState(null); // { row, data, loading, error }
  const [processing, setProcessing] = useState(false);
  const [audience, setAudience]   = useState('partners');
  const [partinas, setPartinas]   = useState([]);
  const [partnerId, setPartnerId] = useState('');
  const [search, setSearch]       = useState('');
  const [noProvider, setNoProvider] = useState(false);
  const [usage, setUsage]         = useState('');
  const [loginFrom, setLoginFrom] = useState('');
  const [loginTo, setLoginTo]     = useState('');
  const [downloading, setDownloading] = useState(false);
  const [rows, setRows]           = useState([]);
  const [summary, setSummary]     = useState({ total:0, no_provider:0, with_provider:0 });
  const [stats, setStats]         = useState(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [meta, setMeta]           = useState({ total:0, page:1, total_pages:1, has_next:false, has_prev:false });
  const [page, setPage]           = useState(1);
  const [loading, setLoading]     = useState(false);

  const isPartners = audience === 'partners';

  useEffect(() => {
    adminFetch(`${BROADCAST_API}/broadcasts/partinas`, { method:'GET' }, onLogout)
      .then(res => { if (res.success) setPartinas(res.data || []); })
      .catch(() => {});
  }, [onLogout]);

  const buildParams = useCallback(() => {
    const qs = new URLSearchParams({ audience });
    if (isPartners && partnerId) qs.set('partner_id', partnerId);
    if (search.trim()) qs.set('search', search.trim());
    if (noProvider) qs.set('no_provider', '1');
    if (!isPartners && usage) qs.set('usage', usage);
    if (!isPartners && loginFrom) qs.set('login_from', loginFrom);
    if (!isPartners && loginTo) qs.set('login_to', loginTo);
    return qs;
  }, [audience, isPartners, partnerId, search, noProvider, usage, loginFrom, loginTo]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildParams();
      qs.set('page', String(page)); qs.set('limit', '20');
      const res = await adminFetch(`${BROADCAST_API}/approved-senders?${qs.toString()}`, { method:'GET' }, onLogout);
      if (res.success) { setRows(res.data || []); setMeta(res.meta || meta); setSummary(res.summary || { total:0, no_provider:0, with_provider:0 }); }
    } catch {} finally { setLoading(false); }
  }, [buildParams, page, onLogout]);

  const loadStats = useCallback(async () => {
    setStatsLoading(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/approved-senders/provider-stats`, { method:'GET' }, onLogout);
      if (res.success) setStats(res.data);
    } catch {} finally { setStatsLoading(false); }
  }, [onLogout]);
  useEffect(() => { loadStats(); }, [loadStats]);

  const [listProvider, setListProvider] = useState('');
  const [listScope, setListScope]       = useState('all');
  const [listData, setListData]         = useState(null);
  const [listLoading, setListLoading]   = useState(false);
  const [listError, setListError]       = useState('');
  const [listSearch, setListSearch]     = useState('');
  const loadList = useCallback(async (provider, scope) => {
    if (!provider) return;
    setListLoading(true); setListError('');
    try {
      const res = await adminFetch(`${BROADCAST_API}/approved-senders/provider-names?provider=${encodeURIComponent(provider)}&scope=${scope}`, { method:'GET' }, onLogout);
      if (res.success) setListData(res.data); else setListError(res.error?.message || 'Failed to load sender names.');
    } catch (e) { setListError(e.message); } finally { setListLoading(false); }
  }, [onLogout]);
  useEffect(() => { if (listProvider) loadList(listProvider, listScope); }, [listProvider, listScope, loadList]);
  const downloadList = useCallback(async () => {
    try {
      const token = getToken();
      const resp = await fetch(`${BASE_URL}${BROADCAST_API}/approved-senders/provider-names?provider=${encodeURIComponent(listProvider)}&scope=${listScope}&export=csv`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials:'include',
      });
      if (!resp.ok) throw new Error('download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `sender_ids_${listProvider}_${listScope}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch {}
  }, [listProvider, listScope]);

  const [shared, setShared]               = useState(null);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [sharedError, setSharedError]     = useState('');
  const [sharedOpen, setSharedOpen]       = useState(false);
  const [sharedProvider, setSharedProvider] = useState('');
  const [sharedSearch, setSharedSearch]   = useState('');
  const loadShared = useCallback(async () => {
    setSharedLoading(true); setSharedError('');
    try {
      const res = await adminFetch(`${BROADCAST_API}/approved-senders/shared`, { method:'GET' }, onLogout);
      if (res.success) { setShared(res.data); setSharedProvider(p => p || res.data.providers[0]?.provider || ''); }
      else setSharedError(res.error?.message || 'Failed to load shared sender IDs.');
    } catch (e) { setSharedError(e.message); } finally { setSharedLoading(false); }
  }, [onLogout]);

  const downloadCsv = useCallback(async () => {
    setDownloading(true);
    try {
      const qs = buildParams(); qs.set('export', 'csv');
      const token = getToken();
      const resp = await fetch(`${BASE_URL}${BROADCAST_API}/approved-senders?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials:'include',
      });
      if (!resp.ok) throw new Error('download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = `approved_senders_${audience}.csv`;
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch {} finally { setDownloading(false); }
  }, [buildParams, audience]);

  // Open the shared KYC/detail drawer for one approved sender. Rows carry the
  // SenderIDRequest UUID in `sender_id_request_id`, which /sender-ids/<id> resolves.
  const openDetail = useCallback(async (row) => {
    setDetail({ row, data:null, loading:true, error:null });
    try {
      const res = await adminFetch(`/sender-ids/${encodeURIComponent(row.id)}`, {}, onLogout);
      if (res.success) setDetail({ row, data: res.data, loading:false, error:null });
      else setDetail({ row, data:null, loading:false, error: res.error?.message || 'Failed to load details.' });
    } catch (e) { setDetail({ row, data:null, loading:false, error: e.message }); }
  }, [onLogout]);

  // Reject / move-to-await-payment (i.e. revoke) the approved sender in the drawer.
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
      // Reflect the new status in the open drawer, then drop the row from this
      // (approved-only) list and refresh the counts.
      setDetail(d => (d && d.row.id === row.id) ? { ...d, row: { ...d.row, status: spec } } : d);
      setRows(prev => prev.filter(it => it.sender_id_request_id !== row.id));
      load();
      return { ok:true };
    } catch (e) {
      showToast?.(e.message, 'error');
      return { ok:false, error: e.message };
    } finally {
      setProcessing(false);
    }
  }, [detail, onLogout, showToast, load]);

  useEffect(() => { setPage(1); }, [audience, partnerId, search, noProvider, usage, loginFrom, loginTo]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  const Chip = ({ label, value, active, onClick, color }) => (
    <button onClick={onClick} style={{ cursor:onClick?'pointer':'default', textAlign:'left', padding:'8px 14px', borderRadius:10,
      border:`1.5px solid ${active ? (color||BRAND) : '#e2e8f0'}`, background: active ? `${color||BRAND}0d` : '#fff' }}>
      <div style={{ fontSize:18, fontWeight:700, color: color||'#0f172a' }}>{(value||0).toLocaleString()}</div>
      <div style={{ fontSize:12, color:'#64748b', fontWeight:600 }}>{label}</div>
    </button>
  );

  return (
    <div className="senda-fade-in">
      <div style={{ display:'flex', gap:8, marginBottom:16 }}>
        {[{id:'partners',label:'Partners'},{id:'direct_users',label:'Direct Users'}].map(a => (
          <button key={a.id} onClick={()=>setAudience(a.id)} className="senda-btn senda-btn-sm"
            style={{ height:34, background: audience===a.id ? BRAND : '#fff', color: audience===a.id ? '#fff' : '#475569',
              border:`1.5px solid ${audience===a.id ? BRAND : '#e2e8f0'}` }}>
            {a.label}
          </button>
        ))}
      </div>

      <div className="senda-card" style={{ padding:0, overflow:'hidden' }}>
        <div style={{ padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:4 }}>
            <Tag size={18} color={BRAND} strokeWidth={2.2}/>
            <h2 style={{ fontSize:18, fontWeight:700, color:'#0f172a', margin:0 }}>
              Approved Sender IDs · {isPartners ? 'Partner clients' : 'Direct users'}
            </h2>
          </div>
          <p style={{ fontSize:12.5, color:'#64748b', margin:'4px 0 0' }}>
            {isPartners
              ? "All approved sender names belonging to partners' clients."
              : 'All approved sender names belonging to directly-registered customers.'}
            <span style={{ color:'#64748b' }}> Click a row to review KYC or change its status.</span>
          </p>

          <div style={{ display:'flex', gap:10, marginTop:14 }}>
            <Chip label="Total approved" value={summary.total} active={!noProvider} onClick={()=>setNoProvider(false)}/>
            <Chip label="No provider" value={summary.no_provider} active={noProvider} onClick={()=>setNoProvider(!noProvider)} color="#d97706"/>
          </div>

          <div style={{ marginTop:14 }}>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
              <div style={{ fontSize:12, color:'#64748b', fontWeight:700}}>
                Unique approved sender IDs by provider
                <span style={{ fontWeight:500, textTransform:'none', letterSpacing:0, color:'#64748b' }}>
                  {' '}· counted on the provider's platform · a name shared by several users counts once
                </span>
              </div>
              <button onClick={loadStats} disabled={statsLoading} className="senda-btn senda-btn-sm"
                style={{ height:26, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', fontSize:12 }}>
                {statsLoading ? 'Fetching…' : 'Refresh'}
              </button>
            </div>
            {!stats ? (
              <div style={{ fontSize:12, color:'#64748b' }}>{statsLoading ? 'Fetching live counts from providers…' : 'Provider counts unavailable.'}</div>
            ) : (
              <div style={{ display:'flex', gap:10, flexWrap:'wrap' }}>
                {stats.providers.map(p => (
                  <div key={p.provider} onClick={()=>{ setListScope('all'); setListSearch(''); setListProvider(p.provider); }}
                    title="Click to list this provider's sender names"
                    style={{ padding:'8px 14px', borderRadius:10, border:`1.5px solid ${listProvider===p.provider ? BRAND : '#e2e8f0'}`, background:'#fff', minWidth:130, cursor:'pointer' }}>
                    <div style={{ fontSize:18, fontWeight:700, color:'#0f172a' }}>{(p.unique_approved||0).toLocaleString()}</div>
                    <div style={{ fontSize:12, color:'#64748b', fontWeight:600 }}>{p.provider}</div>
                    <div style={{ fontSize:12, color: p.error ? '#dc2626' : '#94a3b8', marginTop:2 }} title={p.error || ''}>
                      {p.error ? 'Live fetch failed — showing Senda records'
                        : p.source === 'live' ? `Live from ${p.provider_type === 'beem' ? 'Beem' : p.provider_type === 'textify' ? 'Textify' : 'provider'} · ${p.in_senda} in Senda`
                        : 'Senda records (no provider API)'}
                    </div>
                    {p.source === 'live' && p.in_senda_not_on_provider > 0 && (
                      <div style={{ fontSize:12, color:'#d97706', marginTop:2 }}
                        title={`Examples: ${(p.in_senda_not_on_provider_sample || []).join(', ')}`}>
                        {p.in_senda_not_on_provider} approved in Senda but not on {p.provider_type === 'beem' ? 'Beem' : 'provider'}
                      </div>
                    )}
                  </div>
                ))}
                {stats.no_provider > 0 && (
                  <div style={{ padding:'8px 14px', borderRadius:10, border:'1.5px solid #d9770655', background:'#fff', minWidth:130 }}>
                    <div style={{ fontSize:18, fontWeight:700, color:'#d97706' }}>{stats.no_provider.toLocaleString()}</div>
                    <div style={{ fontSize:12, color:'#64748b', fontWeight:600 }}>No provider</div>
                    <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>Senda records</div>
                  </div>
                )}
                <div style={{ padding:'8px 14px', borderRadius:10, border:`1.5px solid ${BRAND}`, background:`${BRAND}0d`, minWidth:130 }}>
                  <div style={{ fontSize:18, fontWeight:700, color:BRAND }}>{(stats.unique_total_in_senda||0).toLocaleString()}</div>
                  <div style={{ fontSize:12, color:'#64748b', fontWeight:600 }}>Unique in total</div>
                  <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>Senda records</div>
                </div>
              </div>
            )}
          </div>

          {listProvider && (
            <div style={{ marginTop:12, border:'1px solid #e2e8f0', borderRadius:10, padding:12 }}>
              <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', marginBottom:10 }}>
                <div style={{ fontWeight:700, fontSize:13, color:'#0f172a' }}>{listProvider} · sender names</div>
                {[['all','All'],['both','On provider & in Senda'],['provider_only','On provider, not in Senda'],['senda_only','In Senda, not on provider']].map(([id,label]) => (
                  <button key={id} onClick={()=>setListScope(id)} className="senda-btn senda-btn-sm"
                    style={{ height:28, background: listScope===id ? BRAND : '#fff', color: listScope===id ? '#fff' : '#475569',
                      border:`1.5px solid ${listScope===id ? BRAND : '#e2e8f0'}` }}>
                    {label}{listData?.counts ? ` · ${listData.counts[id]}` : ''}
                  </button>
                ))}
                <input value={listSearch} onChange={e=>setListSearch(e.target.value)} placeholder="Search name or user…"
                  className="senda-input" style={{ height:28, width:180, marginLeft:'auto' }}/>
                <button onClick={downloadList} className="senda-btn senda-btn-sm"
                  style={{ height:28, border:`1.5px solid ${BRAND}`, color:BRAND, background:'#fff', fontWeight:700 }}>Download CSV</button>
                <button onClick={()=>{ setListProvider(''); setListData(null); }} className="senda-btn senda-btn-sm"
                  style={{ height:28, border:'1.5px solid #e2e8f0', background:'#fff', color:'#64748b' }}>Close</button>
              </div>
              {listLoading ? <div style={{ fontSize:12, color:'#64748b' }}>Fetching from {listProvider}…</div>
               : listError ? <div style={{ fontSize:12, color:'#dc2626' }}>{listError}</div>
               : listData && (
                <>
                  {!listData.live && <div style={{ fontSize:12, color:'#d97706', marginBottom:8 }}>
                    {listData.error || 'No live provider list available'} — showing Senda records only.</div>}
                  <div style={{ maxHeight:340, overflowY:'auto' }}>
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                      <thead><tr style={{ background:'#f8fafc' }}>
                        {['Sender ID','On provider','In Senda','Users'].map(h => <th key={h} style={{ textAlign:'left', padding:'6px 10px', color:'#64748b', fontWeight:700 }}>{h}</th>)}
                      </tr></thead>
                      <tbody>
                        {listData.rows.filter(r => { const q = listSearch.trim().toLowerCase();
                          return !q || r.name.toLowerCase().includes(q) || r.users.some(u => u.toLowerCase().includes(q)); }).map(r => (
                          <tr key={r.name} style={{ borderTop:'1px solid #f1f5f9' }}>
                            <td style={{ padding:'6px 10px', fontWeight:700, color:BRAND }}>{r.name}</td>
                            <td style={{ padding:'6px 10px', color: r.on_provider ? '#16a34a' : r.on_provider === false ? '#dc2626' : '#94a3b8' }}>
                              {r.on_provider == null ? '—' : r.on_provider ? 'Yes' : 'No'}</td>
                            <td style={{ padding:'6px 10px', color: r.in_senda ? '#16a34a' : '#dc2626' }}>{r.in_senda ? 'Yes' : 'No'}</td>
                            <td style={{ padding:'6px 10px', color:'#475569' }}>{r.users.join(', ') || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {listData.rows.length === 0 && <div style={{ fontSize:12, color:'#64748b', padding:8 }}>No sender names in this view.</div>}
                  </div>
                </>
              )}
            </div>
          )}

          <div style={{ marginTop:14 }}>
            <button className="senda-btn senda-btn-sm" style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', fontWeight:700 }}
              onClick={()=>{ const o=!sharedOpen; setSharedOpen(o); if (o && !shared) loadShared(); }}>
              {sharedOpen ? '▾' : '▸'} Sender IDs shared by multiple users{shared ? ` (${shared.total_shared_names})` : ''}
            </button>
            {sharedOpen && (
              <div style={{ marginTop:10, border:'1px solid #e2e8f0', borderRadius:10, padding:12 }}>
                {sharedLoading ? <div style={{ fontSize:12, color:'#64748b' }}>Analyzing…</div>
                 : sharedError ? <div style={{ fontSize:12, color:'#dc2626' }}>{sharedError}</div>
                 : !shared ? null
                 : shared.providers.length === 0 ? <div style={{ fontSize:12, color:'#64748b' }}>No approved sender ID is shared by more than one user.</div>
                 : (() => {
                    const cur = shared.providers.find(p => p.provider === sharedProvider) || shared.providers[0];
                    const q = sharedSearch.trim().toLowerCase();
                    const names = cur.names.filter(n => !q || n.name.toLowerCase().includes(q)
                      || n.holders.some(h => (h.email||'').toLowerCase().includes(q) || (h.account||'').toLowerCase().includes(q)));
                    return (
                      <>
                        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center', marginBottom:10 }}>
                          {shared.providers.map(p => (
                            <button key={p.provider} onClick={()=>setSharedProvider(p.provider)} className="senda-btn senda-btn-sm"
                              style={{ height:30, background: cur.provider===p.provider ? BRAND : '#fff', color: cur.provider===p.provider ? '#fff' : '#475569',
                                border:`1.5px solid ${cur.provider===p.provider ? BRAND : '#e2e8f0'}` }}>
                              {p.provider} · {p.shared_names}
                            </button>
                          ))}
                          <input value={sharedSearch} onChange={e=>setSharedSearch(e.target.value)} placeholder="Search name, email, account…"
                            className="senda-input" style={{ height:30, width:220, marginLeft:'auto' }}/>
                        </div>
                        <div style={{ fontSize:12, color:'#64748b', marginBottom:8 }}>
                          {cur.provider}: {cur.shared_names} sender name{cur.shared_names!==1?'s':''} assigned to more than one user.
                        </div>
                        <div style={{ maxHeight:360, overflowY:'auto' }}>
                          {names.map(n => (
                            <div key={n.name} style={{ padding:'8px 0', borderTop:'1px solid #f1f5f9' }}>
                              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                <span style={{ padding:'2px 10px', borderRadius:99, fontSize:12, fontWeight:700, background:`${BRAND}1a`, color:BRAND }}>{n.name}</span>
                                <span style={{ fontSize:12, color:'#64748b' }}>assigned to {n.users_count} users</span>
                              </div>
                              <div style={{ marginTop:4, paddingLeft:4 }}>
                                {n.holders.map((h,i) => (
                                  <div key={i} style={{ fontSize:12, color:'#475569' }}>
                                    • {h.email || '—'}{h.account ? ` · ${h.account}` : ''}{h.partner ? ` (partner: ${h.partner})` : ''}
                                    {h.approved_at ? <span style={{ color:'#64748b' }}> · approved {new Date(h.approved_at).toLocaleDateString()}</span> : null}
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))}
                          {names.length === 0 && <div style={{ fontSize:12, color:'#64748b' }}>No matches.</div>}
                        </div>
                      </>
                    );
                  })()}
              </div>
            )}
          </div>

          <div style={{ display:'flex', gap:10, marginTop:14, flexWrap:'wrap', alignItems:'center' }}>
            {isPartners && (
              <select value={partnerId} onChange={e=>setPartnerId(e.target.value)}
                className="senda-input" style={{ height:38, width:'auto', minWidth:220, cursor:'pointer' }}>
                <option value="">All partners</option>
                {partinas.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name} — {p.clients_count} client{p.clients_count!==1?'s':''}</option>)}
              </select>
            )}
            <div style={{ position:'relative', flex:1, minWidth:180 }}>
              <Search size={15} color="#94a3b8" style={{ position:'absolute', left:12, top:11 }}/>
              <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search sender ID, account, owner…"
                className="senda-input" style={{ height:38, paddingLeft:34 }}/>
            </div>
            <button onClick={downloadCsv} disabled={downloading || summary.total===0}
              className="senda-btn senda-btn-sm" style={{ height:38, border:`1.5px solid ${BRAND}`, color:BRAND, background:'#fff', fontWeight:700, opacity:(downloading||summary.total===0)?.5:1 }}>
              <Download size={14} strokeWidth={2.2} style={{ marginRight:6 }}/>{downloading ? 'Preparing…' : 'Download CSV'}
            </button>
          </div>

          {!isPartners && (
            <div style={{ display:'flex', gap:10, marginTop:10, flexWrap:'wrap', alignItems:'center' }}>
              <select value={usage} onChange={e=>setUsage(e.target.value)} className="senda-input" style={{ height:36, width:'auto', cursor:'pointer' }}>
                <option value="">All usage</option>
                <option value="none">Never used SMS</option>
                <option value="low">Uses SMS slowly (1–100)</option>
                <option value="active">Active (100+)</option>
              </select>
              <span style={{ fontSize:12, color:'#64748b', fontWeight:600, marginLeft:6 }}>Last login between</span>
              <input type="date" value={loginFrom} onChange={e=>setLoginFrom(e.target.value)} className="senda-input" style={{ height:36, width:'auto' }}/>
              <span style={{ fontSize:12, color:'#64748b' }}>and</span>
              <input type="date" value={loginTo} onChange={e=>setLoginTo(e.target.value)} className="senda-input" style={{ height:36, width:'auto' }}/>
              {(usage || loginFrom || loginTo) && <button onClick={()=>{ setUsage(''); setLoginFrom(''); setLoginTo(''); }} className="senda-btn senda-btn-sm" style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#64748b' }}>Clear</button>}
            </div>
          )}
        </div>

        {loading ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>Loading…</div>
         : rows.length === 0 ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>No approved sender IDs found.</div>
         : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
              <thead>
                <tr style={{ background:'#f8fafc' }}>
                  {((isPartners ? ['Partner'] : []).concat(['Account','Sender ID','Provider'])
                    .concat(isPartners ? [] : ['Last login','SMS used'])
                    .concat(['Owner','Approved'])).map(h => (
                    <th key={h} style={{ textAlign:'left', padding:'10px 14px', color:'#64748b', fontWeight:700, fontSize:12, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.sender_id_request_id} style={{ borderTop:'1px solid #f1f5f9', cursor:'pointer' }}
                    onClick={()=>openDetail({ id:r.sender_id_request_id, name:r.sender_id, status:'approved',
                      company:r.account_name, network:r.partner_name || '', owner_email:r.owner_email })}>
                    {isPartners && <td style={{ padding:'10px 14px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>}
                    <td style={{ padding:'10px 14px' }}>
                      <div style={{ color:'#0f172a' }}>{r.account_name || '—'}</div>
                      {r.account_phone && <div style={{ color:'#64748b', fontFamily:'monospace', fontSize:12 }}>{r.account_phone}</div>}
                    </td>
                    <td style={{ padding:'10px 14px' }}>
                      <span style={{ display:'inline-block', padding:'2px 10px', borderRadius:99, fontSize:12, fontWeight:700, background:`${BRAND}1a`, color:BRAND }}>{r.sender_id}</span>
                    </td>
                    <td style={{ padding:'10px 14px' }}>
                      {r.provider ? <span style={{ color:'#475569' }}>{r.provider}</span>
                        : <span style={{ display:'inline-block', padding:'2px 8px', borderRadius:99, fontSize:12, fontWeight:700, background:'#d977061a', color:'#d97706' }}>No provider</span>}
                    </td>
                    {!isPartners && <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.last_login ? new Date(r.last_login).toLocaleDateString() : 'Never'}</td>}
                    {!isPartners && <td style={{ padding:'10px 14px', color:'#0f172a', fontWeight:600 }}>{(r.sms_used||0).toLocaleString()}</td>}
                    <td style={{ padding:'10px 14px', color:'#64748b' }}>{r.owner_email || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.approved_at ? new Date(r.approved_at).toLocaleDateString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {meta.total_pages > 1 && (
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px 20px', borderTop:'1px solid #e2e8f0' }}>
            <div style={{ fontSize:12, color:'#64748b' }}>Page {meta.page} of {meta.total_pages}</div>
            <div style={{ display:'flex', gap:8 }}>
              <button className="senda-btn senda-btn-sm" disabled={!meta.has_prev} onClick={()=>setPage(p=>Math.max(1,p-1))}
                style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', opacity: meta.has_prev?1:.5 }}>‹ Prev</button>
              <button className="senda-btn senda-btn-sm" disabled={!meta.has_next} onClick={()=>setPage(p=>p+1)}
                style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', opacity: meta.has_next?1:.5 }}>Next ›</button>
            </div>
          </div>
        )}
      </div>

      <SenderKycDrawer detail={detail} onClose={()=>setDetail(null)} onProcess={processSender} processing={processing}/>
    </div>
  );
}

export default ApprovedSendersTab;
