import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, voiceAdminFetch } from '../core';

// ─── IVR Flows (senda_voice_backend) ───────────────────────────────────────────
// Read-only, cross-tenant view of actual IVR flow *content* — kept as its own
// tab (separate from the Messaging group's SMS/message-content tabs above) so
// admins can review call-flow structure without it being mixed in with SMS.
const IVR_STATUS_STYLE = {
  draft:     { bg:'#f1f5f9', color:'#475569', label:'Draft' },
  published: { bg:'#d1fae5', color:'#065f46', label:'Published' },
  archived:  { bg:'#fef2f2', color:'#991b1b', label:'Archived' },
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
        // This endpoint (like the rest of senda_voice_backend's DRF views)
        // returns a bare array on success, not a {success, data} envelope —
        // only the 401/refresh path above manufactures that shape.
        if (Array.isArray(res)) { setRows(res); return; }
        if (res?.results) { setRows(res.results); return; }
        const msg = res?.detail
          || (typeof res?.error === 'string' ? res.error : res?.error?.message)
          || 'Failed to load IVR flows.';
        setError(msg);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout, search, statusFilter]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const th = {padding:'9px 14px',fontSize:12,fontWeight:600,color:'#64748b',textAlign:'left',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'10px 14px',fontSize:12.5,verticalAlign:'middle',color:'#334155'};
  const FILTERS = [['all','All'],['draft','Draft'],['published','Published'],['archived','Archived']];

  return (
    <div style={{padding:'22px 24px',maxWidth:1400,margin:'0 auto'}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',marginBottom:14,flexWrap:'wrap',gap:12}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>IVR Flows</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0'}}>Call-flow content across every organization.</p>
        </div>
        <input className="senda-input" placeholder="Search by flow name…" value={search} onChange={e=>setSearch(e.target.value)} style={{width:240,maxWidth:'60vw',height:34,fontSize:13}}/>
      </div>

      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',marginBottom:14}}>
        <div style={{display:'inline-flex',background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:8,padding:3,gap:2}}>
          {FILTERS.map(([val,lbl])=>(
            <button key={val} onClick={()=>setStatusFilter(val)}
              style={{border:'none',borderRadius:6,padding:'5px 12px',fontSize:12,fontWeight:600,cursor:'pointer',
                background:statusFilter===val?'#fff':'transparent',color:statusFilter===val?'#0f172a':'#64748b',
                boxShadow:statusFilter===val?'0 1px 2px rgba(16,24,40,.08)':'none'}}>{lbl}</button>
          ))}
        </div>
        <span style={{fontSize:12,color:'#64748b'}}>{loading?'Loading…':`${rows.length} flow${rows.length===1?'':'s'}`}</span>
      </div>

      {error && (<div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'9px 13px',marginBottom:14}}>{error}</div>)}

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,overflow:'hidden'}}>
        <div style={{overflowX:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead><tr>
            <th style={th}>Flow name</th><th style={th}>Organization</th><th style={th}>Status</th><th style={th}>Language</th><th style={th}>Business name</th><th style={th}>Updated</th>
          </tr></thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={6} style={{...td,padding:'22px',textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={6} style={{...td,padding:'22px',textAlign:'center',color:'#64748b'}}>No IVR flows{search||statusFilter!=='all'?' match your filters':' found'}.</td></tr>
            ) : rows.map(row => {
              const s = IVR_STATUS_STYLE[row.status] || { bg:'#f1f5f9', color:'#475569', label:row.status || '—' };
              return (
                <tr key={row.id} style={{borderTop:'1px solid #f1f5f9'}}
                  onMouseEnter={e=>e.currentTarget.style.background='#f8fafc'} onMouseLeave={e=>e.currentTarget.style.background=''}>
                  <td style={{...td,fontWeight:600,color:'#0f172a'}}>{row.name}</td>
                  <td style={td}>{row.tenant_name || '—'}</td>
                  <td style={td}>
                    <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'2px 9px',borderRadius:999,fontSize:12,fontWeight:600,background:s.bg,color:s.color}}>
                      <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>{s.label}
                    </span>
                  </td>
                  <td style={{...td,color:'#64748b'}}>{row.language || '—'}</td>
                  <td style={{...td,color:'#64748b'}}>{row.company_name || '—'}</td>
                  <td style={{...td,color:'#64748b',whiteSpace:'nowrap'}} title={row.updated_at ? new Date(row.updated_at).toLocaleString() : ''}>{row.updated_at ? new Date(row.updated_at).toLocaleDateString() : '—'}</td>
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
