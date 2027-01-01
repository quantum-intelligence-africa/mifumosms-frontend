import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Download, MessageSquare, Search, Tag, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { adminFetch, AppContext, BASE_URL, BRAND, BROADCAST_API, fmtDate, fmtDay, getToken } from '../core';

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
    <div>
      <div style={{ display:'flex', gap:8, marginBottom:16 }}>
        {PARTNER_VIEWS.map(v => (
          <button key={v.id} onClick={()=>setTab(v.id)} className="senda-btn senda-btn-sm"
            style={{ height:32, background: tab===v.id ?'#E3ECFB':'transparent', color: tab===v.id ?'#084BB3':'#55607A',
              border:`1.5px solid ${tab===v.id ? BRAND : '#e2e8f0'}` }}>
            {v.label}
          </button>
        ))}
      </div>

      <div className="senda-card" style={{ padding:0, overflow:'hidden' }}>
        <div style={{ padding:'12px', borderBottom:'1px solid #e2e8f0' }}>
          {!isSenders && !isMessages && <p className="sa-note">These clients cannot receive broadcasts until a phone number is added.</p>}
          <div style={{ display:'flex', gap:10, marginTop:14, flexWrap:'wrap' }}>
            <select value={partnerId} onChange={e=>setPartnerId(e.target.value)}
              className="senda-input" style={{ height:32, width:'auto', minWidth:220, cursor:'pointer' }}>
              <option value="">All partners</option>
              {partinas.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name} — {p.clients_count} client{p.clients_count!==1?'s':''}</option>)}
            </select>
            <div style={{ position:'relative', flex:1, minWidth:200 }}>
              <Search size={15} color="#94a3b8" style={{ position:'absolute', left:10, top:9 }}/>
              <input value={search} onChange={e=>setSearch(e.target.value)}
                placeholder={isSenders ? 'Search sender ID, client, partner, email…'
                  : isMessages ? 'Search recipient, message, client, partner…'
                  : 'Search client, partner, email…'}
                className="senda-input" style={{ height:32, paddingLeft:34 }}/>
            </div>
          </div>

          {isMessages && (
            <div style={{ display:'flex', gap:10, marginTop:10, flexWrap:'wrap', alignItems:'center' }}>
              <select value={statusF} onChange={e=>setStatusF(e.target.value)}
                className="senda-input" style={{ height:32, width:'auto', cursor:'pointer' }}>
                {MSG_STATUSES.map(s => <option key={s} value={s}>{s ? s[0].toUpperCase()+s.slice(1) : 'All statuses'}</option>)}
              </select>
              <label style={{ fontSize:12, color:'#64748b' }}>From <input type="date" value={dateFrom} onChange={e=>setDateFrom(e.target.value)} className="senda-input" style={{ height:32, width:'auto', display:'inline-block', marginLeft:4 }}/></label>
              <label style={{ fontSize:12, color:'#64748b' }}>To <input type="date" value={dateTo} onChange={e=>setDateTo(e.target.value)} className="senda-input" style={{ height:32, width:'auto', display:'inline-block', marginLeft:4 }}/></label>
              <button onClick={downloadCsv} disabled={downloading || meta.total===0}
                className="senda-btn senda-btn-sm" style={{ height:32, marginLeft:'auto', border:`1.5px solid ${BRAND}`, color:BRAND, background:'#fff', fontWeight:600, opacity:(downloading||meta.total===0)?.5:1 }}>
                <Download size={14} strokeWidth={2.2} style={{ marginRight:6 }}/>{downloading ? 'Preparing…' : 'Download CSV'}
              </button>
            </div>
          )}
        </div>

        {loading ? <div style={{ padding:12, color:'#64748b', fontSize:13 }}>Loading…</div>
         : rows.length === 0 ? <div style={{ padding:12, color:'#64748b', fontSize:13 }}>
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
                    <th key={h} style={{ textAlign:'left', padding:'7px 12px', color:'#64748b', fontWeight:600, fontSize:12, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {isMessages ? rows.map(r => {
                  const sc = (r.status==='delivered'||r.status==='read') ? '#1B7F45' : (r.status==='failed'||r.status==='undelivered') ? '#B3261E' : r.status==='sent' ? BRAND : '#64748b';
                  return (
                  <tr key={r.id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'7px 12px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#0f172a' }}>{r.client_name || '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#64748b', fontFamily:'monospace' }}>{r.recipient || '—'}</td>
                    <td style={{ padding:'7px 12px' }}>{r.sender_id ? <span style={{ display:'inline-block', padding:'1px 7px', borderRadius:4, fontSize:12, fontWeight:600, background:`${BRAND}1a`, color:BRAND }}>{r.sender_id}</span> : '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#475569', maxWidth:280, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={r.message}>{r.message || '—'}</td>
                    <td style={{ padding:'7px 12px' }}><span style={{ display:'inline-block', padding:'1px 7px', borderRadius:4, fontSize:12, fontWeight:600, background:`${sc}1a`, color:sc }}>{r.status}</span></td>
                    <td style={{ padding:'7px 12px', color:'#64748b', whiteSpace:'nowrap' }}>{fmtDate(r.created_at)}</td>
                    <td style={{ padding:'7px 12px' }}>
                      <button className="senda-btn senda-btn-sm" onClick={()=>openMessage(r.id)} style={{ height:30, border:'1.5px solid #e2e8f0', background:'#fff', color:BRAND, fontWeight:600 }}>View</button>
                    </td>
                  </tr>
                  );
                }) : isSenders ? rows.map(r => (
                  <tr key={r.sender_id_request_id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'7px 12px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>
                    <td style={{ padding:'7px 12px' }}>
                      <div style={{ color:'#0f172a' }}>{r.client_name || '—'}</div>
                      {r.client_phone && <div style={{ color:'#64748b', fontFamily:'monospace', fontSize:12 }}>{r.client_phone}</div>}
                    </td>
                    <td style={{ padding:'7px 12px' }}>
                      <span style={{ display:'inline-block', padding:'1px 7px', borderRadius:4, fontSize:12, fontWeight:600, background:`${BRAND}1a`, color:BRAND }}>{r.sender_id}</span>
                    </td>
                    <td style={{ padding:'7px 12px', color:'#475569' }}>{r.provider || '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#64748b' }}>{r.owner_email || '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#64748b', whiteSpace:'nowrap' }}>{fmtDay(r.approved_at)}</td>
                  </tr>
                )) : rows.map(r => (
                  <tr key={r.tenant_id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'7px 12px', color:'#0f172a', fontWeight:600 }}>{r.partner_name || '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#0f172a' }}>{r.client_name || '—'}</td>
                    <td style={{ padding:'7px 12px', color:'#64748b' }}>{r.client_email || '—'}</td>
                    <td style={{ padding:'7px 12px' }}>
                      <span style={{ display:'inline-block', padding:'1px 7px', borderRadius:4, fontSize:12, fontWeight:600,
                        background: r.has_approved_sender ? '#1B7F451a' : '#94a3b81a', color: r.has_approved_sender ? '#1B7F45' : '#64748b' }}>
                        {r.has_approved_sender ? 'Yes' : 'No'}
                      </span>
                    </td>
                    <td style={{ padding:'7px 12px', color:'#64748b', whiteSpace:'nowrap' }}>{fmtDay(r.created_at)}</td>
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
                style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', opacity: meta.has_prev?1:.5 }}>Previous</button>
              <button className="senda-btn senda-btn-sm" disabled={!meta.has_next} onClick={()=>setPage(p=>p+1)}
                style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', opacity: meta.has_next?1:.5 }}>Next</button>
            </div>
          </div>
        )}
      </div>

      {msgDetail && createPortal(
        <div onClick={()=>setMsgDetail(null)} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', justifyContent:'flex-end', zIndex:1000 }}>
          <div onClick={e=>e.stopPropagation()} style={{ width:'min(640px,100%)', height:'100%', background:'#fff', display:'flex', flexDirection:'column' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'12px', borderBottom:'1px solid #e2e8f0' }}>
              <h3 style={{ fontSize:14, fontWeight:600, color:'#0f172a' }}>Message detail</h3>
              <button className="senda-btn senda-btn-sm" onClick={()=>setMsgDetail(null)} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff' }}><X size={16}/></button>
            </div>
            {msgDetail.loading ? <div style={{ padding:12, color:'#64748b', fontSize:13 }}>Loading…</div>
             : !msgDetail.data ? <div style={{ padding:12, color:'#B3261E', fontSize:13 }}>Could not load this message.</div>
             : (() => { const d = msgDetail.data; return (
              <div style={{ flex:1, overflowY:'auto', padding:'12px' }}>
                <div style={{ display:'grid', gridTemplateColumns:'auto 1fr', gap:'8px 16px', fontSize:13, marginBottom:16 }}>
                  <span style={{ color:'#64748b' }}>Partner</span><span style={{ color:'#0f172a', fontWeight:600 }}>{d.partner_name || '—'}</span>
                  <span style={{ color:'#64748b' }}>Client</span><span style={{ color:'#0f172a' }}>{d.client_name || '—'}</span>
                  <span style={{ color:'#64748b' }}>Sender ID</span><span style={{ color:'#0f172a' }}>{d.sender_id || '—'}</span>
                  <span style={{ color:'#64748b' }}>Status</span><span style={{ color:'#0f172a' }}>{d.status}</span>
                  <span style={{ color:'#64748b' }}>Recipients</span><span style={{ color:'#0f172a' }}>{(d.recipients_count||0).toLocaleString()}</span>
                  <span style={{ color:'#64748b' }}>Date</span><span style={{ color:'#0f172a' }}>{fmtDate(d.created_at)}</span>
                </div>
                <div style={{ fontSize:12, fontWeight:600, color:'#64748b', marginBottom:6 }}>Message</div>
                <div style={{ fontSize:13, color:'#0f172a', lineHeight:1.6, whiteSpace:'pre-wrap', background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:6, padding:'8px 12px', marginBottom:16 }}>{d.full_message || '—'}</div>
                {d.error_message && <div style={{ fontSize:12, color:'#B3261E', marginBottom:16 }}>Error: {d.error_message}</div>}

                <div style={{ fontSize:12, fontWeight:600, color:'#64748b', marginBottom:6 }}>
                  Recipients ({(d.recipients_list||[]).length}{d.recipients_truncated ? '+' : ''})
                </div>
                {(d.recipients_list||[]).length === 0 ? <div style={{ fontSize:12, color:'#64748b' }}>No per-recipient breakdown recorded.</div>
                 : (
                  <div style={{ border:'1px solid #e2e8f0', borderRadius:6, overflow:'hidden' }}>
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                      <thead><tr style={{ background:'#f8fafc' }}>
                        <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:600 }}>Phone</th>
                        <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:600 }}>Name</th>
                        <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:600 }}>Status</th>
                      </tr></thead>
                      <tbody>
                        {d.recipients_list.map((rec,i) => (
                          <tr key={i} style={{ borderTop:'1px solid #f1f5f9' }}>
                            <td style={{ padding:'8px 12px', fontFamily:'monospace', color:'#0f172a' }}>{rec.phone || '—'}</td>
                            <td style={{ padding:'8px 12px', color:'#64748b' }}>{rec.name || '—'}</td>
                            <td style={{ padding:'8px 12px', color: rec.status==='sent' ? '#1B7F45' : rec.status==='failed' ? '#B3261E' : '#64748b' }}>{rec.status || '—'}</td>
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
