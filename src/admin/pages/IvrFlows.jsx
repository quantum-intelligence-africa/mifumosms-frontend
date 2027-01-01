import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, errorText, fmtDate, fmtDay, voiceAdminFetch } from '../core';

// ─── IVR Flows (senda_voice_backend) ───────────────────────────────────────────
// Read-only, cross-tenant view of actual IVR flow *content* — kept as its own
// tab (separate from the Messaging group's SMS/message-content tabs above) so
// admins can review call-flow structure without it being mixed in with SMS.
const IVR_STATUS_STYLE = {
  draft:     { bg:'#f1f5f9', color:'#475569', label:'Draft' },
  published: { bg:'#E9F5EE', color:'#14743B', label:'Published' },
  archived:  { bg:'#FDF5F4', color:'#8F1D17', label:'Archived' },
};

export function IvrFlowsTab() {
  const { onLogout } = React.useContext(AppContext);
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [search, setSearch]   = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const fetchAll = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (statusFilter !== 'all') qs.set('status', statusFilter);
    voiceAdminFetch(`/voice/ivr/admin/all/?${qs}`, {}, onLogout)
      .then(res => {
        const list = Array.isArray(res?.data) ? res.data : res?.data?.results;
        if (res?.success && Array.isArray(list)) { setRows(list); return; }
        setError(errorText(res?.error) || 'Failed to load call flows.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout, search, statusFilter]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const th = {padding:'7px 12px',fontSize:12,fontWeight:600,color:'#64748b',textAlign:'left',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'7px 12px',fontSize:12.5,verticalAlign:'middle',color:'#334155'};
  const FILTERS = [['all','All'],['draft','Draft'],['published','Published'],['archived','Archived']];

  return (
    <div>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:14,flexWrap:'wrap',gap:12}}>
        <input className="senda-input" placeholder="Search by flow name…" value={search} onChange={e=>setSearch(e.target.value)} style={{width:240,maxWidth:'60vw',height:32,fontSize:13}}/>
      </div>

      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',marginBottom:14}}>
        <div style={{display:'inline-flex',background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:6,padding:3,gap:2}}>
          {FILTERS.map(([val,lbl])=>(
            <button key={val} onClick={()=>setStatusFilter(val)}
              style={{border:'none',borderRadius:6,padding:'5px 12px',fontSize:12,fontWeight:600,cursor:'pointer',
                background:statusFilter===val?'#fff':'transparent',color:statusFilter===val?'#0f172a':'#64748b',
                boxShadow:'none'}}>{lbl}</button>
          ))}
        </div>
        <span style={{fontSize:12,color:'#64748b'}}>{loading?'Loading…':`${rows.length} flow${rows.length===1?'':'s'}`}</span>
      </div>

      {error && (<div style={{fontSize:13,color:'#B3261E',background:'#FDF5F4',border:'1px solid #fecaca',borderRadius:6,padding:'9px 13px',marginBottom:14}}>{error}</div>)}

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:6,overflow:'hidden'}}>
        <div style={{overflowX:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead><tr>
            <th style={th}>Flow name</th><th style={th}>Organization</th><th style={th}>Status</th><th style={th}>Language</th><th style={th}>Business name</th><th style={th}>Updated</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{...td,padding:'16px',textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} style={{...td,padding:'16px',textAlign:'center',color:'#64748b'}}>No IVR flows{search||statusFilter!=='all'?' match your filters':' found'}.</td></tr>
            ) : rows.map(row => {
              const s = IVR_STATUS_STYLE[row.status] || { bg:'#f1f5f9', color:'#475569', label:row.status || '—' };
              return (
                <tr key={row.id} style={{borderTop:'1px solid #f1f5f9'}}
                  onMouseEnter={e=>e.currentTarget.style.background='#f8fafc'} onMouseLeave={e=>e.currentTarget.style.background=''}>
                  <td style={{...td,fontWeight:600,color:'#0f172a'}}>{row.name}</td>
                  <td style={td}>{row.tenant_name || '—'}</td>
                  <td style={td}>
                    <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'1px 7px',borderRadius:4,fontSize:12,fontWeight:600,background:s.bg,color:s.color}}>
                      {s.label}
                    </span>
                  </td>
                  <td style={{...td,color:'#64748b'}}>{row.language || '—'}</td>
                  <td style={{...td,color:'#64748b'}}>{row.company_name || '—'}</td>
                  <td style={{...td,color:'#64748b',whiteSpace:'nowrap'}} title={row.updated_at ? fmtDate(row.updated_at) : ''}>{fmtDay(row.updated_at)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      </div>
    </div>
  );
}

export default IvrFlowsTab;
