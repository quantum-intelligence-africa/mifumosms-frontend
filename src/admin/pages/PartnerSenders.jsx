import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, MessageSquare, Search, Tag, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { AppContext, BASE_URL, BRAND, BROADCAST_API, adminFetch, getToken } from '../core';

// ─── Partner Clients Tab (approved sender IDs + clients missing a phone) ─────
const PARTNER_VIEWS = [
  { id:'senders',  label:'Approved Sender IDs', endpoint:'partner-client-senders' },
  { id:'nophone',  label:'Missing phone',       endpoint:'partner-clients-no-phone' },
  { id:'messages', label:'Messages sent',       endpoint:'partner-client-messages' },
];

const MSG_STATUSES = ['', 'queued', 'sent', 'delivered', 'read', 'failed'];

export function PartnerSendersTab() {
  const { onLogout } = React.useContext(AppContext);

  const [tab, setTab]             = useState('senders');
  const [partinas, setPartinas]   = useState([]);
  const [partnerId, setPartnerId] = useState('');
  const [search, setSearch]       = useState('');
  const [statusF, setStatusF]     = useState('');
  const [dateFrom, setDateFrom]   = useState('');
  const [dateTo, setDateTo]       = useState('');
  const [downloading, setDownloading] = useState(false);
  const [rows, setRows]           = useState([]);
  const [meta, setMeta]           = useState({ total:0, page:1, total_pages:1, has_next:false, has_prev:false });
  const [page, setPage]           = useState(1);
  const [loading, setLoading]     = useState(false);
  const [msgDetail, setMsgDetail] = useState(null); // { loading, data }

  useEffect(() => {
    adminFetch(`${BROADCAST_API}/broadcasts/partinas`, { method:'GET' }, onLogout)
      .then(res => { if (res.success) setPartinas(res.data || []); })
      .catch(() => {});
  }, [onLogout]);

  const openMessage = useCallback(async (id) => {
    setMsgDetail({ loading:true, data:null });
    try {
      const res = await adminFetch(`${BROADCAST_API}/partner-client-messages/${id}`, { method:'GET' }, onLogout);
      setMsgDetail({ loading:false, data: res.success ? res.data : null });
    } catch { setMsgDetail({ loading:false, data:null }); }
  }, [onLogout]);

  const endpoint = PARTNER_VIEWS.find(v => v.id === tab)?.endpoint || 'partner-client-senders';
  const isMessages = tab === 'messages';

  const buildParams = useCallback(() => {
    const qs = new URLSearchParams();
    if (partnerId) qs.set('partner_id', partnerId);
    if (search.trim()) qs.set('search', search.trim());
    if (isMessages) {
      if (statusF) qs.set('status', statusF);
      if (dateFrom) qs.set('from', dateFrom);
      if (dateTo) qs.set('to', dateTo);
    }
    return qs;
  }, [partnerId, search, isMessages, statusF, dateFrom, dateTo]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildParams();
      qs.set('page', String(page)); qs.set('limit', '20');
      const res = await adminFetch(`${BROADCAST_API}/${endpoint}?${qs.toString()}`, { method:'GET' }, onLogout);
      if (res.success) { setRows(res.data || []); setMeta(res.meta || meta); }
    } catch {} finally { setLoading(false); }
  }, [endpoint, page, buildParams, onLogout]);

  const downloadCsv = useCallback(async () => {
    setDownloading(true);
    try {
      const qs = buildParams();
      qs.set('export', 'csv');
      const token = getToken();
      const resp = await fetch(`${BASE_URL}${BROADCAST_API}/partner-client-messages?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials:'include',
      });
      if (!resp.ok) throw new Error('download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = 'partner_client_messages.csv';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch {} finally { setDownloading(false); }
  }, [buildParams]);

  // Reset to page 1 when filters/tab change.
  useEffect(() => { setPage(1); }, [partnerId, search, statusF, dateFrom, dateTo, tab]);
  // Debounced load on filter/page/tab change.
  useEffect(() => {
    const t = setTimeout(load, 250);
    return () => clearTimeout(t);
  }, [load]);

  const isSenders = tab === 'senders';

  return (
    <div className="senda-fade-in">
      <div style={{ display:'flex', gap:8, marginBottom:16 }}>
        {PARTNER_VIEWS.map(v => (
          <button key={v.id} onClick={()=>setTab(v.id)} className="senda-btn senda-btn-sm"
            style={{ height:34, background: tab===v.id ? BRAND : '#fff', color: tab===v.id ? '#fff' : '#475569',
              border:`1.5px solid ${tab===v.id ? BRAND : '#e2e8f0'}` }}>
            {v.label}
          </button>
        ))}
      </div>

      <div className="senda-card" style={{ padding:0, overflow:'hidden' }}>
        <div style={{ padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:4 }}>
            {isSenders ? <Tag size={18} color={BRAND} strokeWidth={2.2}/>
             : isMessages ? <MessageSquare size={18} color={BRAND} strokeWidth={2.2}/>
             : <AlertTriangle size={18} color="#d97706" strokeWidth={2.2}/>}
            <h2 style={{ fontSize:18, fontWeight:700, color:'#0f172a', margin:0 }}>
              {isSenders ? 'Partner clients · Approved Sender IDs'
               : isMessages ? 'Partner clients · Messages sent'
               : 'Partner clients · Missing phone number'}
            </h2>
          </div>
          <div style={{ fontSize:12, color:'#64748b' }}>
            {isSenders
              ? <>Every approved sender ID belonging to a partner's clients. {meta.total?.toLocaleString?.() || 0} total.</>
              : isMessages
              ? <>Every SMS sent by partner clients. {meta.total?.toLocaleString?.() || 0} total.</>
              : <>Partner clients with no phone number — they can't receive broadcasts until a phone is added. {meta.total?.toLocaleString?.() || 0} total.</>}
          </div>

          <div style={{ display:'flex', gap:10, marginTop:14, flexWrap:'wrap' }}>
            <select value={partnerId} onChange={e=>setPartnerId(e.target.value)}
              className="senda-input" style={{ height:38, width:'auto', minWidth:220, cursor:'pointer' }}>
              <option value="">All partners</option>
              {partinas.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name} — {p.clients_count} client{p.clients_count!==1?'s':''}</option>)}
            </select>
            <div style={{ position:'relative', flex:1, minWidth:200 }}>
              <Search size={15} color="#94a3b8" style={{ position:'absolute', left:12, top:11 }}/>
              <input value={search} onChange={e=>setSearch(e.target.value)}
                placeholder={isSenders ? 'Search sender ID, client, partner, email…'
                  : isMessages ? 'Search recipient, message, client, partner…'
                  : 'Search client, partner, email…'}
                className="senda-input" style={{ height:38, paddingLeft:34 }}/>
            </div>
          </div>

          {isMessages && (
            <div style={{ display:'flex', gap:10, marginTop:10, flexWrap:'wrap', alignItems:'center' }}>
              <select value={statusF} onChange={e=>setStatusF(e.target.value)}
                className="senda-input" style={{ height:36, width:'auto', cursor:'pointer' }}>
                {MSG_STATUSES.map(s => <option key={s} value={s}>{s ? s[0].toUpperCase()+s.slice(1) : 'All statuses'}</option>)}
              </select>
              <label style={{ fontSize:12, color:'#64748b' }}>From <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} className="senda-input" style={{ height:36, width:'auto', display:'inline-block', marginLeft:4 }}/></label>
              <label style={{ fontSize:12, color:'#64748b' }}>To <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} className="senda-input" style={{ height:36, width:'auto', display:'inline-block', marginLeft:4 }}/></label>
              <button onClick={downloadCsv} disabled={downloading || meta.total===0}
                className="senda-btn senda-btn-sm" style={{ height:36, marginLeft:'auto', border:`1.5px solid ${BRAND}`, color:BRAND, background:'#fff', fontWeight:700, opacity:(downloading||meta.total===0)?.5:1 }}>
                <Download size={14} strokeWidth={2.2} style={{ marginRight:6 }}/>{downloading ? 'Preparing…' : 'Download CSV'}
              </button>
            </div>
          )}
        </div>

        {loading ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>Loading…</div>
         : rows.length === 0 ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>
             {isSenders ? 'No approved sender IDs found for partner clients.'
              : isMessages ? 'No messages found for partner clients.'
              : 'No partner clients are missing a phone number.'}
           </div>
         : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
              <thead>
                <tr style={{ background:'#f8fafc' }}>
                  {(isSenders
                    ? ['Partner','Client','Sender ID','Provider','Owner','Approved']
                    : isMessages
                    ? ['Partner','Client','Recipient','Sender ID','Message','Status','Date','']
                    : ['Partner','Client','Email','Approved sender?','Joined']
                   ).map(h => (
                    <th key={h} style={{ textAlign:'left', padding:'10px 14px', color:'#64748b', fontWeight:700, fontSize:12, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isMessages ? rows.map(r => {
                  const sc = (r.status==='delivered'||r.status==='read') ? '#16a34a' : (r.status==='failed'||r.status==='undelivered') ? '#dc2626' : r.status==='sent' ? BRAND : '#64748b';
                  return (
                  <tr key={r.id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 14px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#0f172a' }}>{r.client_name || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', fontFamily:'monospace' }}>{r.recipient || '—'}</td>
                    <td style={{ padding:'10px 14px' }}>{r.sender_id ? <span style={{ display:'inline-block', padding:'2px 8px', borderRadius:99, fontSize:12, fontWeight:700, background:`${BRAND}1a`, color:BRAND }}>{r.sender_id}</span> : '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#475569', maxWidth:280, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={r.message}>{r.message || '—'}</td>
                    <td style={{ padding:'10px 14px' }}><span style={{ display:'inline-block', padding:'2px 10px', borderRadius:99, fontSize:12, fontWeight:700, background:`${sc}1a`, color:sc }}>{r.status}</span></td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                    <td style={{ padding:'10px 14px' }}>
                      <button className="senda-btn senda-btn-sm" onClick={()=>openMessage(r.id)} style={{ height:30, border:'1.5px solid #e2e8f0', background:'#fff', color:BRAND, fontWeight:700 }}>View</button>
                    </td>
                  </tr>
                  );
                }) : isSenders ? rows.map(r => (
                  <tr key={r.sender_id_request_id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 14px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>
                    <td style={{ padding:'10px 14px' }}>
                      <div style={{ color:'#0f172a' }}>{r.client_name || '—'}</div>
                      {r.client_phone && <div style={{ color:'#64748b', fontFamily:'monospace', fontSize:12 }}>{r.client_phone}</div>}
                    </td>
                    <td style={{ padding:'10px 14px' }}>
                      <span style={{ display:'inline-block', padding:'2px 10px', borderRadius:99, fontSize:12, fontWeight:700, background:`${BRAND}1a`, color:BRAND }}>{r.sender_id}</span>
                    </td>
                    <td style={{ padding:'10px 14px', color:'#475569' }}>{r.provider || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b' }}>{r.owner_email || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.approved_at ? new Date(r.approved_at).toLocaleDateString() : '—'}</td>
                  </tr>
                )) : rows.map(r => (
                  <tr key={r.tenant_id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 14px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#0f172a' }}>{r.client_name || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b' }}>{r.client_email || '—'}</td>
                    <td style={{ padding:'10px 14px' }}>
                      <span style={{ display:'inline-block', padding:'2px 10px', borderRadius:99, fontSize:12, fontWeight:700,
                        background: r.has_approved_sender ? '#16a34a1a' : '#94a3b81a', color: r.has_approved_sender ? '#16a34a' : '#64748b' }}>
                        {r.has_approved_sender ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.created_at ? new Date(r.created_at).toLocaleDateString() : '—'}</td>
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

      {msgDetail && createPortal(
        <div onClick={()=>setMsgDetail(null)} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', justifyContent:'flex-end', zIndex:1000 }}>
          <div onClick={e=>e.stopPropagation()} style={{ width:'min(640px,100%)', height:'100%', background:'#fff', display:'flex', flexDirection:'column' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
              <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>Message detail</h3>
              <button className="senda-btn senda-btn-sm" onClick={()=>setMsgDetail(null)} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff' }}><X size={16}/></button>
            </div>
            {msgDetail.loading ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>Loading…</div>
             : !msgDetail.data ? <div style={{ padding:24, color:'#dc2626', fontSize:13 }}>Could not load this message.</div>
             : (() => { const d = msgDetail.data; return (
              <div style={{ flex:1, overflowY:'auto', padding:'18px 20px' }}>
                <div style={{ display:'grid', gridTemplateColumns:'auto 1fr', gap:'8px 16px', fontSize:13, marginBottom:16 }}>
                  <span style={{ color:'#64748b' }}>Partner</span><span style={{ color:'#0f172a', fontWeight:600 }}>{d.partner_name || '—'}</span>
                  <span style={{ color:'#64748b' }}>Client</span><span style={{ color:'#0f172a' }}>{d.client_name || '—'}</span>
                  <span style={{ color:'#64748b' }}>Sender ID</span><span style={{ color:'#0f172a' }}>{d.sender_id || '—'}</span>
                  <span style={{ color:'#64748b' }}>Status</span><span style={{ color:'#0f172a' }}>{d.status}</span>
                  <span style={{ color:'#64748b' }}>Recipients</span><span style={{ color:'#0f172a' }}>{(d.recipients_count||0).toLocaleString()}</span>
                  <span style={{ color:'#64748b' }}>Date</span><span style={{ color:'#0f172a' }}>{d.created_at ? new Date(d.created_at).toLocaleString() : '—'}</span>
                </div>
                <div style={{ fontSize:12, fontWeight:700, color:'#64748b', marginBottom:6 }}>Message</div>
                <div style={{ fontSize:13, color:'#0f172a', lineHeight:1.6, whiteSpace:'pre-wrap', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:10, padding:'12px 14px', marginBottom:18 }}>{d.full_message || '—'}</div>
                {d.error_message && <div style={{ fontSize:12, color:'#dc2626', marginBottom:18 }}>Error: {d.error_message}</div>}

                <div style={{ fontSize:12, fontWeight:700, color:'#64748b', marginBottom:6 }}>
                  Recipients ({(d.recipients_list||[]).length}{d.recipients_truncated ? '+' : ''})
                </div>
                {(d.recipients_list||[]).length === 0 ? <div style={{ fontSize:12, color:'#64748b' }}>No per-recipient breakdown recorded.</div>
                 : (
                  <div style={{ border:'1px solid #e2e8f0', borderRadius:10, overflow:'hidden' }}>
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                      <thead><tr style={{ background:'#f8fafc' }}>
                        <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Phone</th>
                        <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Name</th>
                        <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Status</th>
                      </tr></thead>
                      <tbody>
                        {d.recipients_list.map((rec,i) => (
                          <tr key={i} style={{ borderTop:'1px solid #f1f5f9' }}>
                            <td style={{ padding:'8px 12px', fontFamily:'monospace', color:'#0f172a' }}>{rec.phone || '—'}</td>
                            <td style={{ padding:'8px 12px', color:'#64748b' }}>{rec.name || '—'}</td>
                            <td style={{ padding:'8px 12px', color: rec.status==='sent' ? '#16a34a' : rec.status==='failed' ? '#dc2626' : '#64748b' }}>{rec.status || '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {d.recipients_truncated && <div style={{ fontSize:12, color:'#64748b', marginTop:8 }}>Showing first {(d.recipients_list||[]).length} recipients.</div>}
              </div>
             ); })()}
          </div>
        </div>, document.body)}
    </div>
  );
}

export default PartnerSendersTab;
