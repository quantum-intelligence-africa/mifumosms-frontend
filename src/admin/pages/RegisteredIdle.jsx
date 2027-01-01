import React, { useCallback, useEffect, useState } from 'react';
import { Clock, Download, Search } from 'lucide-react';
import { AppContext, BASE_URL, BRAND, BROADCAST_API, adminFetch, getToken } from '../core';

// ─── Registered · Never requested (idle users) ──────────────────────────────
export function RegisteredIdleTab() {
  const { onLogout } = React.useContext(AppContext);

  const [search, setSearch]       = useState('');
  const [minIdle, setMinIdle]     = useState('');
  const [downloading, setDownloading] = useState(false);
  const [rows, setRows]           = useState([]);
  const [summary, setSummary]     = useState({ total:0 });
  const [meta, setMeta]           = useState({ total:0, page:1, total_pages:1, has_next:false, has_prev:false });
  const [page, setPage]           = useState(1);
  const [loading, setLoading]     = useState(false);

  const buildParams = useCallback(() => {
    const qs = new URLSearchParams();
    if (search.trim()) qs.set('search', search.trim());
    if (minIdle) qs.set('min_idle', String(minIdle));
    return qs;
  }, [search, minIdle]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const qs = buildParams(); qs.set('page', String(page)); qs.set('limit', '20');
      const res = await adminFetch(`${BROADCAST_API}/registered-never-requested?${qs.toString()}`, { method:'GET' }, onLogout);
      if (res.success) { setRows(res.data || []); setMeta(res.meta || meta); setSummary(res.summary || { total:0 }); }
    } catch {} finally { setLoading(false); }
  }, [buildParams, page, onLogout]);

  const downloadCsv = useCallback(async () => {
    setDownloading(true);
    try {
      const qs = buildParams(); qs.set('export', 'csv');
      const token = getToken();
      const resp = await fetch(`${BASE_URL}${BROADCAST_API}/registered-never-requested?${qs.toString()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials:'include',
      });
      if (!resp.ok) throw new Error('download failed');
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a'); a.href = url; a.download = 'registered_never_requested.csv';
      document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    } catch {} finally { setDownloading(false); }
  }, [buildParams]);

  useEffect(() => { setPage(1); }, [search, minIdle]);
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t); }, [load]);

  return (
    <div className="senda-fade-in">
      <div className="senda-card" style={{ padding:0, overflow:'hidden' }}>
        <div style={{ padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
          <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:4 }}>
            <Clock size={18} color={BRAND} strokeWidth={2.2}/>
            <h3 style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>Registered · Never requested a Sender ID</h3>
          </div>
          <div style={{ fontSize:12, color:'#64748b' }}>
            Active users who signed up but never requested a sender ID, with how long they've been idle. {(summary.total||0).toLocaleString()} total.
          </div>

          <div style={{ display:'flex', gap:10, marginTop:14, flexWrap:'wrap', alignItems:'center' }}>
            <div style={{ position:'relative', flex:1, minWidth:200 }}>
              <Search size={15} color="#94a3b8" style={{ position:'absolute', left:12, top:11 }}/>
              <input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search name, email, phone…"
                className="senda-input" style={{ height:38, paddingLeft:34 }}/>
            </div>
            <label style={{ fontSize:12, color:'#64748b', fontWeight:600 }}>Idle ≥
              <input type="number" min="0" value={minIdle} onChange={e=>setMinIdle(e.target.value)} placeholder="0"
                className="senda-input" style={{ height:38, width:90, marginLeft:6, display:'inline-block' }}/> days
            </label>
            <button onClick={downloadCsv} disabled={downloading || summary.total===0}
              className="senda-btn senda-btn-sm" style={{ height:38, border:`1.5px solid ${BRAND}`, color:BRAND, background:'#fff', fontWeight:700, opacity:(downloading||summary.total===0)?.5:1 }}>
              <Download size={14} strokeWidth={2.2} style={{ marginRight:6 }}/>{downloading ? 'Preparing…' : 'Download CSV'}
            </button>
          </div>
        </div>

        {loading ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>Loading…</div>
         : rows.length === 0 ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>No matching users.</div>
         : (
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:13 }}>
              <thead>
                <tr style={{ background:'#f8fafc' }}>
                  {['User','Business','Phone','Registered','Last login','Idle (days)'].map(h => (
                    <th key={h} style={{ textAlign:'left', padding:'10px 14px', color:'#64748b', fontWeight:700, fontSize:12, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.user_id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 14px' }}>
                      <div style={{ color:'#0f172a', fontWeight:600 }}>{r.name || '—'}</div>
                      <div style={{ color:'#64748b', fontSize:12 }}>{r.email}</div>
                    </td>
                    <td style={{ padding:'10px 14px', color:'#475569' }}>{r.business || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', fontFamily:'monospace' }}>{r.phone || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.registered_at ? new Date(r.registered_at).toLocaleDateString() : '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.last_login ? new Date(r.last_login).toLocaleDateString() : 'Never'}</td>
                    <td style={{ padding:'10px 14px', fontWeight:700, color: (r.idle_days||0) > 30 ? '#dc2626' : '#0f172a' }}>{r.idle_days != null ? r.idle_days.toLocaleString() : '—'}</td>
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
    </div>
  );
}

export default RegisteredIdleTab;
