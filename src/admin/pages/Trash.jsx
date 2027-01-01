import React, { useCallback, useEffect, useState } from 'react';
import { RotateCcw, Trash2 } from 'lucide-react';
import { AppContext, adminFetch } from '../core';

// ─── Trash ────────────────────────────────────────────────────────────────────
// One place to see everything that was deleted and bring it back. Today only users are moved to trash (every other delete is final), so
// users are the first section; a new kind of deleted item gets its own section here when it becomes recoverable.
export function TrashTab() {
  const { showToast, onLogout, adminInfo } = React.useContext(AppContext);
  const isSuperAdmin = adminInfo?.role === 'super_admin';
  const [search, setSearch] = useState('');
  const [items, setItems] = useState([]);
  const [meta, setMeta] = useState({});
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const PER = 20;

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page, limit: PER, status: 'deleted' });
    if (search.trim()) qs.set('search', search.trim());
    adminFetch(`/users?${qs}`, {}, onLogout)
      .then(res => {
        if (res.success) { setItems(res.data || []); setMeta(res.meta || {}); }
        else setError(res.error?.message || 'Failed to load the trash.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, search, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const restore = (u) => {
    if (!window.confirm(`Restore ${u.name}? They will be able to sign in again.`)) return;
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/restore`, { method: 'PATCH' }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(`${u.name} restored.`, 'success'); fetchData(); }
        else showToast?.(res.error?.message || 'Failed to restore.', 'error');
      })
      .catch(() => showToast?.('Failed to restore.', 'error'))
      .finally(() => setBusyId(null));
  };

  const total = meta.total || 0;
  const pages = meta.total_pages || 1;
  const when = (v) => v ? new Date(v).toLocaleString() : '—';

  return (
    <div className="senda-fade-in">
      <div style={{display:'flex',alignItems:'center',gap:10,background:'#fef2f2',border:'1px solid #fecaca',color:'#991b1b',borderRadius:10,padding:'12px 16px',fontSize:13,marginBottom:16}}>
        <Trash2 size={18} strokeWidth={2.2}/>
        <span><b>Trash</b> — everything that was deleted and can still be brought back. Deleted users cannot sign in; their purchases, campaigns and history are kept.</span>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
        <div style={{display:'flex',alignItems:'center',gap:12,padding:'14px 16px',borderBottom:'1px solid #e2e8f0',flexWrap:'wrap'}}>
          <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Deleted users</div>
          <span style={{fontSize:12,fontWeight:700,background:'#fee2e2',color:'#b91c1c',borderRadius:99,padding:'2px 10px'}}>{total}</span>
          <input className="senda-input" placeholder="Search by name, email…" value={search}
            onChange={e=>{setSearch(e.target.value);setPage(1);}} style={{marginLeft:'auto',width:260,height:36,fontSize:13}}/>
        </div>

        {error ? (
          <div style={{padding:20,color:'#b91c1c',fontSize:13}}>{error}</div>
        ) : loading ? (
          <div style={{padding:28,textAlign:'center',color:'#64748b',fontSize:13}}>Loading…</div>
        ) : items.length === 0 ? (
          <div style={{padding:'40px 16px',textAlign:'center',color:'#64748b',fontSize:13}}>
            <Trash2 size={28} strokeWidth={1.6} style={{marginBottom:8}}/>
            <div>{search.trim() ? 'No deleted user matches your search.' : 'The trash is empty.'}</div>
          </div>
        ) : (
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{width:'100%'}}>
              <thead><tr><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>Registered</th><th>Deleted on</th><th></th></tr></thead>
              <tbody>
                {items.map(u => (
                  <tr key={u.id}>
                    <td style={{fontSize:12,color:'#64748b'}}>{u.id}</td>
                    <td style={{fontWeight:600}}>{u.name}</td>
                    <td style={{fontSize:12.5,color:'#475569'}}>{u.email}</td>
                    <td style={{fontSize:12.5,color:'#475569'}}>{u.phone || '—'}</td>
                    <td style={{fontSize:12.5,textTransform:'capitalize'}}>{String(u.role || '').replace('_',' ')}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{u.joined_at ? new Date(u.joined_at).toLocaleDateString() : '—'}</td>
                    <td style={{fontSize:12,color:'#b91c1c',fontWeight:600}}>{when(u.deleted_at)}</td>
                    <td style={{textAlign:'right'}}>
                      {isSuperAdmin && (
                        <button className="senda-btn senda-btn-sm" disabled={busyId===u.id} onClick={()=>restore(u)}
                          style={{background:'#d1fae5',color:'#065f46',border:'none'}}>
                          <RotateCcw size={13} strokeWidth={2.3}/> {busyId===u.id ? 'Restoring…' : 'Restore'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {pages > 1 && (
          <div style={{display:'flex',alignItems:'center',justifyContent:'flex-end',gap:8,padding:'12px 16px',borderTop:'1px solid #e2e8f0',fontSize:12.5,color:'#64748b'}}>
            <button className="senda-btn senda-btn-sm" disabled={page<=1} onClick={()=>setPage(p=>p-1)} style={{background:'#f1f5f9',color:'#334155',border:'none'}}>Previous</button>
            <span>Page {page} of {pages}</span>
            <button className="senda-btn senda-btn-sm" disabled={page>=pages} onClick={()=>setPage(p=>p+1)} style={{background:'#f1f5f9',color:'#334155',border:'none'}}>Next</button>
          </div>
        )}
      </div>
    </div>
  );
}

export default TrashTab;
