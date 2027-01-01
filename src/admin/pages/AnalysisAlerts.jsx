import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, Field, voiceAdminFetch } from '../core';

export function AnalysisAlertsTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [data, setData]   = useState(null);
  const [error, setError] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const [busy, setBusy]   = useState(null);

  const load = useCallback(() => {
    voiceAdminFetch(`/audio/admin/alerts/?status=${showAll ? 'all' : 'open'}`, {}, onLogout)
      .then(res => {
        if (res && res.success && res.data && Array.isArray(res.data.results)) { setData(res.data); setError(null); }
        else setError(typeof res?.error === 'string' && res.error ? res.error : 'Could not load alerts.');
      })
      .catch(() => setError('Could not load alerts.'));
  }, [showAll, onLogout]);
  useEffect(() => { load(); }, [load]);

  const act = (alert, action, okMessage) => {
    setBusy(alert.id);
    voiceAdminFetch(`/audio/admin/alerts/${alert.id}/${action}/`, { method: 'POST' }, onLogout)
      .then(() => { showToast?.(okMessage, 'success'); load(); window.dispatchEvent(new Event('senda:alerts-changed')); })
      .catch(() => showToast?.('That did not work. Try again.', 'error'))
      .finally(() => setBusy(null));
  };

  const tone = (a) => a.status === 'resolved' ? { bg:'#f1f5f9', fg:'#64748b', label:'Resolved' }
    : a.severity === 'critical' ? { bg:'#fee2e2', fg:'#dc2626', label:'Critical' } : { bg:'#fef3c7', fg:'#b45309', label:'Warning' };

  return (
    <div style={{display:'grid',gap:16}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Analysis Alerts</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>Call analyses that failed and need a look. Also emailed to staff.</p>
        </div>
        <label style={{fontSize:13,color:'#475569',display:'flex',alignItems:'center',gap:6}}>
          <input type="checkbox" checked={showAll} onChange={e=>setShowAll(e.target.checked)}/> Show resolved
        </label>
      </div>
      {error && <p style={{fontSize:13,color:'#dc2626'}}>{error}</p>}
      {!data && !error && <p style={{fontSize:13,color:'#64748b'}}>Loading…</p>}
      {data && data.results.length === 0 && (
        <div className="senda-card" style={{padding:24,textAlign:'center',color:'#64748b',fontSize:14}}>No open alerts. Call analyses are running normally.</div>
      )}
      {data && data.results.map(a => {
        const t = tone(a);
        return (
          <div key={a.id} className="senda-card" style={{padding:18,borderLeft:`4px solid ${t.fg}`}}>
            <div style={{display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap',alignItems:'flex-start'}}>
              <div style={{minWidth:0}}>
                <span style={{background:t.bg,color:t.fg,fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:999}}>{t.label}</span>
                <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',marginTop:8}}>{a.title}</h3>
              </div>
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                <button className="senda-btn senda-btn-sm" disabled={busy===a.id} onClick={()=>act(a,'resend-email','Email queued.')}>Resend email</button>
                {a.status === 'open' && <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={busy===a.id} onClick={()=>act(a,'resolve','Marked as handled.')}>Mark handled</button>}
              </div>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(190px,1fr))',gap:14,margin:'14px 0'}}>
              <Field label="Failed analyses" value={a.occurrences.toLocaleString()}/>
              <Field label="First seen" value={new Date(a.first_seen_at).toLocaleString()}/>
              <Field label="Last seen" value={new Date(a.last_seen_at).toLocaleString()}/>
              <Field label="Email to staff" value={a.email_status === 'sent' ? `Sent ${a.last_emailed_at ? new Date(a.last_emailed_at).toLocaleString() : ''}` : a.email_status === 'failed' ? 'Failed to send' : 'Pending'}/>
            </div>
            <p style={{fontSize:13,color:'#0f172a'}}><strong>What to do:</strong> {a.advice}</p>
            {a.tenants.length > 0 && <p style={{fontSize:12.5,color:'#475569',marginTop:8}}><strong>Organizations:</strong> {a.tenants.map(x => x.name || x.id).join(', ')}</p>}
            {a.detail && <p style={{fontSize:12,color:'#64748b',marginTop:8,wordBreak:'break-word'}}>Latest error: {a.detail}</p>}
            {a.email_status === 'failed' && <p style={{fontSize:12,color:'#dc2626',marginTop:6}}>The email could not be sent ({a.email_error}). Check the mail settings, then press Resend email.</p>}
            {a.status === 'resolved' && <p style={{fontSize:12,color:'#64748b',marginTop:6}}>Resolved {a.resolved_at ? new Date(a.resolved_at).toLocaleString() : ''} {a.resolved_by === 'auto' ? '(automatically: analyses are working again)' : `by ${a.resolved_by}`}</p>}
          </div>
        );
      })}
    </div>
  );
}

export default AnalysisAlertsTab;
