import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { AppContext, BRAND, Badge, ErrorState, GREEN, LoadingState, RED, adminFetch } from '../core';

export function SystemSmsLogTab() {
  const { onLogout } = React.useContext(AppContext);
  const [categories, setCategories] = useState([]);
  const [search, setSearch]         = useState('');
  const [debounced, setDebounced]   = useState('');
  const [category, setCategory]     = useState('all');
  const [statusF, setStatusF]       = useState('all');
  const [tenantF, setTenantF]       = useState('');
  const [userF, setUserF]           = useState('');
  const [senderF, setSenderF]       = useState('');
  const [recipientF, setRecipientF] = useState('');
  const [dateFrom, setDateFrom]     = useState('');
  const [dateTo, setDateTo]         = useState('');
  const [page, setPage]             = useState(1);
  const [items, setItems]           = useState([]);
  const [meta, setMeta]             = useState({});
  const [summary, setSummary]       = useState({ total:0, sent:0, failed:0 });
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState(null);
  const [detail, setDetail]         = useState(null);
  const PER = 20;

  // Load category choices once for the dropdown.
  useEffect(() => {
    let alive = true;
    adminFetch('/api/admin/v1/system-sms-logs/categories', {}, onLogout)
      .then(res => { if (alive && res.success) setCategories(res.data || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [onLogout]);

  // Debounce the free-text search.
  useEffect(() => {
    const t = setTimeout(() => { setDebounced(search); setPage(1); }, 350);
    return () => clearTimeout(t);
  }, [search]);

  // Debounce the tenant / user / sender / recipient text filters together.
  const [debFilters, setDebFilters] = useState({ tenant:'', user:'', sender:'', recipient:'' });
  useEffect(() => {
    const t = setTimeout(() => {
      setDebFilters({ tenant:tenantF, user:userF, sender:senderF, recipient:recipientF });
      setPage(1);
    }, 400);
    return () => clearTimeout(t);
  }, [tenantF, userF, senderF, recipientF]);

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page: String(page), limit: String(PER) });
    if (category !== 'all') qs.set('category', category);
    if (statusF !== 'all')  qs.set('status', statusF);
    if (debFilters.tenant.trim())    qs.set('tenant', debFilters.tenant.trim());
    if (debFilters.user.trim())      qs.set('user', debFilters.user.trim());
    if (debFilters.sender.trim())    qs.set('sender_id', debFilters.sender.trim());
    if (debFilters.recipient.trim()) qs.set('recipient', debFilters.recipient.trim());
    if (dateFrom)           qs.set('date_from', dateFrom);
    if (dateTo)             qs.set('date_to', dateTo);
    if (debounced.trim())   qs.set('search', debounced.trim());

    adminFetch(`/api/admin/v1/system-sms-logs?${qs.toString()}`, {}, onLogout)
      .then(res => {
        if (res.success) {
          setItems(res.data || []);
          setMeta(res.meta || {});
          setSummary(res.summary || { total:0, sent:0, failed:0 });
        } else {
          setError(res.error?.message || 'Failed to load SMS logs.');
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, category, statusF, debFilters, dateFrom, dateTo, debounced, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const pages = meta.total_pages || 1;
  const total = meta.total || 0;

  const resetFilters = () => {
    setSearch(''); setDebounced(''); setCategory('all'); setStatusF('all');
    setTenantF(''); setUserF(''); setSenderF(''); setRecipientF('');
    setDebFilters({ tenant:'', user:'', sender:'', recipient:'' });
    setDateFrom(''); setDateTo(''); setPage(1);
  };

  const groupLabel = {fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'};
  const statGrid = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(120px,1fr))',gap:12,marginBottom:16};

  const StatChip = ({ label, value, color }) => (
    <div className="senda-card" style={{padding:'12px 16px', flex:'1 1 120px', minWidth:120}}>
      <p style={{fontSize:12,color:'#64748b',margin:0,fontWeight:600}}>{label}</p>
      <p style={{fontSize:20,fontWeight:700,color:color||'#0f172a',margin:'2px 0 0'}}>{(value||0).toLocaleString()}</p>
    </div>
  );

  return (
    <div className="senda-fade-in">
      {/* Summary chips */}
      <div style={groupLabel}>SMS Log Summary</div>
      <div style={statGrid}>
        <StatChip label="Total (filtered)" value={summary.total} />
        <StatChip label="Sent" value={summary.sent} color={GREEN} />
        <StatChip label="Failed" value={summary.failed} color={RED} />
      </div>

      {/* Filters */}
      <div className="senda-card" style={{padding:16, marginBottom:16}}>
        <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(180px,1fr))',gap:10}}>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Search</label>
            <input className="senda-input" placeholder="Phone, sender, message, email…"
              value={search} onChange={e=>setSearch(e.target.value)}
              style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Category</label>
            <select className="senda-input" value={category}
              onChange={e=>{ setCategory(e.target.value); setPage(1); }}
              style={{height:38,fontSize:13}}>
              <option value="all">All categories</option>
              {categories.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
            </select>
          </div>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Status</label>
            <select className="senda-input" value={statusF}
              onChange={e=>{ setStatusF(e.target.value); setPage(1); }}
              style={{height:38,fontSize:13}}>
              <option value="all">All</option>
              <option value="sent">Sent</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Tenant</label>
            <input className="senda-input" placeholder="Business name or ID…"
              value={tenantF} onChange={e=>setTenantF(e.target.value)}
              style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>User</label>
            <input className="senda-input" placeholder="Email, name or phone…"
              value={userF} onChange={e=>setUserF(e.target.value)}
              style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Sender ID</label>
            <input className="senda-input" placeholder="e.g. SENDA"
              value={senderF} onChange={e=>setSenderF(e.target.value)}
              style={{height:38,fontSize:13}}/>
          </div>
          <div>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:4}}>Recipient phone</label>
            <input className="senda-input" placeholder="e.g. 2557…"
              value={recipientF} onChange={e=>setRecipientF(e.target.value)}
              style={{height:38,fontSize:13}}/>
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
            <table className="senda-table" style={{minWidth:900}}>
              <thead>
                <tr>
                  <th>Date</th><th>Category</th><th>Recipient</th><th>Sender ID</th>
                  <th>Status</th><th>User / Tenant</th><th>Message</th><th></th>
                </tr>
              </thead>
              <tbody>
                {items.map(log => (
                  <tr key={log.id}>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
                      {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                    </td>
                    <td style={{fontSize:12,color:'#0f172a',fontWeight:600}}>{log.category_label || log.category}</td>
                    <td style={{fontFamily:'monospace',fontSize:12}}>{log.recipient_phone || '—'}</td>
                    <td style={{fontSize:12,color:'#475569'}}>{log.sender_id_used || '—'}</td>
                    <td><Badge status={log.success ? 'success' : 'failed'}/></td>
                    <td style={{fontSize:12,color:'#64748b'}}>{log.related_user_email || log.tenant_name || '—'}</td>
                    <td style={{fontSize:12,color:'#475569',maxWidth:280,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                      {log.message_body || '—'}
                    </td>
                    <td>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={()=>setDetail(log)} style={{height:30}}>View</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {items.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No SMS logs found.</div>}

          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
            <span style={{fontSize:12,color:'#64748b'}}>Page {meta.page || page} of {pages} · {total} total</span>
            <div style={{display:'flex',gap:4}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={(meta.page||page)<=1} onClick={()=>setPage(p=>Math.max(1,p-1))} style={{opacity:(meta.page||page)<=1?.4:1}}>← Prev</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={(meta.page||page)>=pages} onClick={()=>setPage(p=>p+1)} style={{opacity:(meta.page||page)>=pages?.4:1}}>Next →</button>
            </div>
          </div>
        </div>
      )}

      {/* Detail drawer */}
      {detail && createPortal(
        <div onClick={()=>setDetail(null)} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
          <div onClick={e=>e.stopPropagation()} style={{width:'min(640px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
              <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>SMS detail</h3>
              <button className="senda-btn senda-btn-sm" onClick={()=>setDetail(null)} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
            </div>
            <div style={{flex:1,overflowY:'auto',padding:'18px 20px'}}>
              <div style={{display:'grid',gridTemplateColumns:'auto 1fr',gap:'8px 16px',fontSize:13,marginBottom:16}}>
                <span style={{color:'#64748b'}}>Category</span><span style={{color:'#0f172a',fontWeight:600}}>{detail.category_label || detail.category}</span>
                <span style={{color:'#64748b'}}>Recipient</span><span style={{color:'#0f172a',fontFamily:'monospace'}}>{detail.recipient_phone || '—'}</span>
                <span style={{color:'#64748b'}}>Sender ID</span><span style={{color:'#0f172a'}}>{detail.sender_id_used || '—'}</span>
                <span style={{color:'#64748b'}}>Status</span><span style={{color: detail.success ? '#16a34a' : '#dc2626',fontWeight:600}}>{detail.success ? 'Sent' : 'Failed'}</span>
                <span style={{color:'#64748b'}}>User</span><span style={{color:'#0f172a'}}>{detail.related_user_email || '—'}</span>
                <span style={{color:'#64748b'}}>Tenant</span><span style={{color:'#0f172a'}}>{detail.tenant_name || '—'}</span>
                <span style={{color:'#64748b'}}>Date</span><span style={{color:'#0f172a'}}>{detail.created_at ? new Date(detail.created_at).toLocaleString() : '—'}</span>
              </div>
              <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Message</div>
              <div style={{fontSize:13,color:'#0f172a',lineHeight:1.6,whiteSpace:'pre-wrap',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',marginBottom:18}}>{detail.message_body || '—'}</div>
              {detail.error_message && (
                <div style={{fontSize:12,color:'#dc2626',marginBottom:18,whiteSpace:'pre-wrap'}}>Error: {detail.error_message}</div>
              )}
              {detail.metadata && Object.keys(detail.metadata).length > 0 && (
                <>
                  <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Metadata</div>
                  <pre style={{fontSize:12,color:'#334155',background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:'12px 14px',overflowX:'auto',margin:0}}>
{JSON.stringify(detail.metadata, null, 2)}
                  </pre>
                </>
              )}
            </div>
          </div>
        </div>, document.body)}
    </div>
  );
}

export default SystemSmsLogTab;
