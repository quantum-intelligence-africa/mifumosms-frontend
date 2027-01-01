import React, { useCallback, useEffect, useState } from 'react';
import { visibleInterval } from '../../hooks/useVisibilityInterval';
import { AppContext, BRAND, voiceAdminFetch } from '../core';

// Caller Names (SENDA staff): backfill contact names for numbers already in an organization's call history. The live
// lookup+save only runs on NEW calls, so old call history shows bare numbers until a backfill fills them. Pick an
// organization, start a run, and watch it progress; the work runs in the background on the voice service.
export function CallerBackfillTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [cfg, setCfg] = useState({ lookup_configured: true, bridge_configured: true });
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [tenant, setTenant] = useState(null);   // { id, name }
  const [days, setDays] = useState('30');
  const [limit, setLimit] = useState('500');
  const [jobs, setJobs] = useState([]);
  const [busy, setBusy] = useState(false);

  const loadJobs = useCallback(() => {
    const qs = tenant ? `?tenant=${encodeURIComponent(tenant.id)}` : '';
    return voiceAdminFetch(`/voice/admin/caller-backfill/${qs}`, {}, onLogout).then(res => {
      if (res.success) {
        setJobs(res.data.jobs || []);
        setCfg({ lookup_configured: res.data.lookup_configured, bridge_configured: res.data.bridge_configured });
      }
    });
  }, [tenant, onLogout]);
  useEffect(() => { loadJobs(); }, [loadJobs]);

  // While the newest run is still going, refresh so its progress bar moves without a reload.
  const running = jobs[0] && (jobs[0].status === 'pending' || jobs[0].status === 'running');
  useEffect(() => { if (!running) return undefined; return visibleInterval(loadJobs, 3000); }, [running, loadJobs]);

  // Tenant search (debounced): two or more characters query the voice server for matching organizations.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); return undefined; }
    const t = setTimeout(() => {
      voiceAdminFetch(`/voice/admin/tenants/?q=${encodeURIComponent(term)}`, {}, onLogout).then(res => {
        if (res.success) setResults(res.data || []);
      });
    }, 350);
    return () => clearTimeout(t);
  }, [q, onLogout]);

  const run = () => {
    if (!tenant) { showToast?.('Pick an organization first.', 'error'); return; }
    setBusy(true);
    const body = { tenant_id: tenant.id, days: parseInt(days, 10) || 0, limit: parseInt(limit, 10) || 0 };
    voiceAdminFetch('/voice/admin/caller-backfill/', { method: 'POST', body: JSON.stringify(body) }, onLogout).then(res => {
      setBusy(false);
      if (res.success) { showToast?.('Backfill started. Progress appears below.', 'success'); loadJobs(); }
      else showToast?.(res.error || 'Could not start the backfill.', 'error');
    });
  };

  const label = { fontSize:12, fontWeight:700, color:'#64748b', marginBottom:4 };
  const inp = { padding:'8px 11px', border:'1px solid #e2e8f0', borderRadius:8, fontSize:13, width:'100%', boxSizing:'border-box' };
  const BADGE = { pending:['#92400e','#fef3c7'], running:['#1e40af','#dbeafe'], done:['#166534','#dcfce7'], failed:['#991b1b','#fee2e2'] };
  const when = (s) => s ? new Date(s).toLocaleString() : '—';

  return (
    <div style={{padding:'22px 24px',maxWidth:1100,margin:'0 auto'}}>
      <div style={{marginBottom:14}}>
        <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>Caller Names</h2>
        <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 0'}}>
          Look up and save the registered name for numbers already in an organization's call history. New calls are named
          automatically; this fills in the old ones. Safe to re-run — it never overwrites a name someone has set.
        </p>
      </div>

      {!cfg.bridge_configured && (
        <div style={{padding:'10px 13px',borderRadius:8,background:'#fee2e2',color:'#991b1b',fontSize:12.5,fontWeight:600,marginBottom:10}}>
          The contact bridge is not configured on the voice server (MAIN_BACKEND_URL / INTERNAL_API_TOKEN), so nothing can be saved. Set it and restart the voice service first.
        </div>
      )}
      {cfg.bridge_configured && !cfg.lookup_configured && (
        <div style={{padding:'10px 13px',borderRadius:8,background:'#fef3c7',color:'#92400e',fontSize:12.5,fontWeight:600,marginBottom:10}}>
          The name lookup (Abliner) is not configured, so numbers will be saved as placeholders with no names resolved. Set the Abliner key in Speech Services / platform voice settings to resolve names.
        </div>
      )}

      <div style={{border:'1px solid #e8edf3',borderRadius:12,padding:16,marginBottom:18,background:'#fff'}}>
        <div style={{...label}}>Organization</div>
        {tenant ? (
          <div style={{display:'flex',alignItems:'center',gap:10,marginBottom:12}}>
            <span style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>{tenant.name}</span>
            <button onClick={() => { setTenant(null); setQ(''); setResults([]); }}
              style={{fontSize:12,fontWeight:600,color:BRAND,background:'none',border:'none',cursor:'pointer'}}>Change</button>
          </div>
        ) : (
          <div style={{position:'relative',marginBottom:12}}>
            <input value={q} onChange={e => setQ(e.target.value)} placeholder="Search organizations by name…" style={inp}/>
            {results.length > 0 && (
              <div style={{position:'absolute',zIndex:20,top:'100%',left:0,right:0,background:'#fff',border:'1px solid #e2e8f0',borderRadius:8,marginTop:4,maxHeight:240,overflowY:'auto',boxShadow:'0 8px 24px rgba(15,23,42,.12)'}}>
                {results.map(t => (
                  <button key={t.id} onClick={() => { setTenant({ id:t.id, name:t.name }); setResults([]); }}
                    style={{display:'block',width:'100%',textAlign:'left',padding:'9px 12px',border:'none',borderBottom:'1px solid #f1f5f9',background:'#fff',cursor:'pointer',fontSize:13}}>
                    <span style={{fontWeight:700,color:'#0f172a'}}>{t.name}</span>
                    {typeof t.active_numbers === 'number' && <span style={{marginLeft:8,color:'#64748b',fontSize:12}}>{t.active_numbers} number(s)</span>}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        <div style={{display:'flex',gap:12,flexWrap:'wrap',alignItems:'flex-end'}}>
          <div style={{width:150}}>
            <div style={label}>Last N days (0 = all)</div>
            <input value={days} onChange={e => setDays(e.target.value.replace(/[^0-9]/g,''))} style={inp} inputMode="numeric"/>
          </div>
          <div style={{width:150}}>
            <div style={label}>Max numbers (0 = all)</div>
            <input value={limit} onChange={e => setLimit(e.target.value.replace(/[^0-9]/g,''))} style={inp} inputMode="numeric"/>
          </div>
          <button onClick={run} disabled={busy || running || !tenant || !cfg.bridge_configured}
            style={{padding:'9px 20px',borderRadius:8,border:'none',background:(busy || running || !tenant || !cfg.bridge_configured) ? '#cbd5e1' : BRAND,color:'#fff',fontSize:13,fontWeight:700,cursor:(busy || running || !tenant || !cfg.bridge_configured) ? 'default' : 'pointer'}}>
            {running ? 'Running…' : busy ? 'Starting…' : 'Run backfill'}
          </button>
        </div>
        <p style={{fontSize:11.5,color:'#94a3b8',margin:'10px 0 0'}}>
          Tip: each un-named number costs one name lookup. Start with a recent window and a limit, then widen it.
        </p>
      </div>

      <div style={{fontSize:13,fontWeight:700,color:'#0f172a',marginBottom:8}}>{tenant ? `Recent runs for ${tenant.name}` : 'Recent runs'}</div>
      {jobs.length === 0 ? (
        <p style={{fontSize:12.5,color:'#94a3b8'}}>No runs yet.</p>
      ) : (
        <div style={{display:'flex',flexDirection:'column',gap:8}}>
          {jobs.map(j => {
            const [fg,bg] = BADGE[j.status] || ['#475569','#f1f5f9'];
            return (
              <div key={j.id} style={{border:'1px solid #e8edf3',borderRadius:10,padding:'11px 14px',background:'#fff'}}>
                <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
                  <span style={{padding:'2px 9px',borderRadius:999,background:bg,color:fg,fontSize:11,fontWeight:800,textTransform:'capitalize'}}>{j.status}</span>
                  {!tenant && <span style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>{j.tenant}</span>}
                  <span style={{fontSize:12.5,color:'#475569'}}>processed {j.processed}{j.total_estimate ? ` / ${j.total_estimate}` : ''} · saved {j.saved} · {j.named} named</span>
                  <span style={{marginLeft:'auto',fontSize:11.5,color:'#94a3b8'}}>{when(j.started_at || j.created_at)}{j.created_by ? ` · ${j.created_by}` : ''}</span>
                </div>
                {(j.status === 'running' || j.status === 'pending') && (
                  <div style={{height:6,borderRadius:999,background:'#eef2f7',marginTop:9,overflow:'hidden'}}>
                    <div style={{height:'100%',width:`${j.percent || 0}%`,background:BRAND,transition:'width .4s'}}/>
                  </div>
                )}
                {j.status === 'failed' && j.error && <div style={{fontSize:12,color:'#991b1b',marginTop:6}}>{j.error}</div>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default CallerBackfillTab;
