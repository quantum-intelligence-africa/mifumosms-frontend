import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, adminFetch } from '../core';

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
    <div style={{padding:24,maxWidth:640}}>
      <div style={{marginBottom:18}}>
        <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Coming Soon</h2>
        <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>
          Flag a feature as "Coming Soon" for everyone. It stays in the nav with a "Soon" badge but opens a locked notice. Separate from per-user Feature Access.
        </p>
      </div>

      {error ? (
        <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>
          {error}
        </div>
      ) : loading ? (
        <div style={{padding:24,textAlign:'center',color:'#64748b',fontSize:13}}>Loading…</div>
      ) : (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
          {items.map((item, i) => (
            <div key={item.key} style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'14px 16px',borderTop:i===0?'none':'1px solid #f1f5f9'}}>
              <div>
                <div style={{fontSize:13.5,fontWeight:600,color:'#0f172a'}}>{item.label}</div>
                <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{item.key}</div>
              </div>
              <button
                onClick={()=>toggle(item)}
                disabled={busyKey===item.key}
                title={item.coming_soon ? 'Click to make this feature live again' : 'Click to mark this feature Coming Soon'}
                style={{display:'inline-flex',alignItems:'center',gap:6,padding:'5px 12px',borderRadius:99,
                  border:'none',cursor:busyKey===item.key?'default':'pointer',fontSize:12,fontWeight:700,
                  opacity:busyKey===item.key?.6:1,
                  background:item.coming_soon?'#fef3c7':'#d1fae5',
                  color:item.coming_soon?'#92400e':'#065f46'}}>
                <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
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
