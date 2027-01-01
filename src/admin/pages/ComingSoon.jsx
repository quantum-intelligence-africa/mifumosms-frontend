import React, { useCallback, useEffect, useState } from 'react';
import { adminFetch, AppContext, PageHead } from '../core';

// ─── Coming Soon (mifumosms_backend / billing.FeatureComingSoon) ──────────────
// Platform-wide "Coming Soon" toggles — unlike Feature Access above, these
// apply to every user at once (not per-user, not per-tenant plan). When on,
// the matching nav item shows a "Soon" badge and the feature's routes show a
// locked "Coming Soon" page instead of the real one.
export function ComingSoonTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [items, setItems]     = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [busyKey, setBusyKey] = useState(null);

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    adminFetch('/feature-flags', {}, onLogout)
      .then(res => {
        if (res.success) setItems(res.data || []);
        else setError(res.error?.message || 'Failed to load feature flags.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const toggle = (item) => {
    const next = !item.coming_soon;
    setBusyKey(item.key);
    setItems(prev => prev.map(x => x.key === item.key ? { ...x, coming_soon: next } : x));
    adminFetch(`/feature-flags/${item.key}`, { method: 'PATCH', body: JSON.stringify({ coming_soon: next }) }, onLogout)
      .then(res => {
        if (!res.success) {
          setItems(prev => prev.map(x => x.key === item.key ? { ...x, coming_soon: !next } : x));
          showToast?.(res.error?.message || 'Failed to update feature flag.', 'error');
        } else {
          showToast?.(next ? `${item.label} marked as Coming Soon.` : `${item.label} is live again.`, 'success');
        }
      })
      .catch(() => {
        setItems(prev => prev.map(x => x.key === item.key ? { ...x, coming_soon: !next } : x));
        showToast?.('Failed to update feature flag.', 'error');
      })
      .finally(() => setBusyKey(null));
  };

  return (
    <div style={{maxWidth:640}}>
      <PageHead note="A feature switched on here opens a locked “coming soon” notice for everyone, whatever their own access."/>
      {error ? (
        <div style={{fontSize:13,color:'#B3261E',background:'#FDF5F4',border:'1px solid #fecaca',borderRadius:6,padding:'7px 12px'}}>
          {error}
        </div>
      ) : loading ? (
        <div style={{padding:12,textAlign:'center',color:'#64748b',fontSize:13}}>Loading…</div>
      ) : (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:6,overflow:'hidden'}}>
          {items.map((item, i) => (
            <div key={item.key} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'10px 12px',borderTop:i===0?'none':'1px solid #f1f5f9'}}>
              <div>
                <div style={{fontSize:13,fontWeight:600,color:'#0f172a'}}>{item.label}</div>
                <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{item.key}</div>
              </div>
              <button
                onClick={()=>toggle(item)}
                disabled={busyKey===item.key}
                title={item.coming_soon ? 'Click to make this feature live again' : 'Click to mark this feature Coming Soon'}
                style={{display:'inline-flex',alignItems:'center',gap:6,padding:'5px 12px',borderRadius:4,
                  border:'none',cursor:busyKey===item.key?'default':'pointer',fontSize:12,fontWeight:600,
                  opacity:busyKey===item.key?.6:1,
                  background:item.coming_soon?'#FCF3E3':'#E9F5EE',
                  color:item.coming_soon?'#92400e':'#14743B'}}>
                
                {item.coming_soon ? 'Coming Soon' : 'Live'}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default ComingSoonTab;
