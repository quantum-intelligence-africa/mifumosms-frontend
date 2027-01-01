import React, { useCallback, useEffect, useState } from 'react';
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { Activity, AlertTriangle, Clock, Eye, Globe, Layers, RefreshCw, Target, TrendingUp, UserCheck, UserPlus, Users, Zap } from 'lucide-react';
import { StatCard } from '../charts';
import {
  AMBER, AppContext, BRAND, CYAN, ChartTooltip, GREEN, LoadingState, ORANGE, RED, SectionHeader, StatTiles, ToneBadge, VIOLET,
  adminFetch,
  useBreakpoint,
} from '../core';

// ─── User Behaviour (first-party analytics, cross-tenant) ─────────────────────
// Reads /api/analytics/admin/* (IsPlatformStaff). Platform-wide by default;
// a tenant can be drilled into with ?tenant=<id>. English-only like the rest of
// this admin shell. No third-party trackers — all data is our own.
const UB_FEATURE_LABELS = {
  dashboard:'Dashboard', sms:'SMS', whatsapp:'WhatsApp', ai_copilot:'AI Assistant',
  inbox:'Inbox', contacts:'Contacts', callcenter:'Call Center', account:'Account',
  billing:'Billing', voice:'Voice', analytics:'Analytics', ivr:'IVR',
  campaigns:'Campaigns', templates:'Templates', settings:'Settings', team:'Team',
  notifications:'Notifications', integrations:'Integrations & API', partner:'Partners',
  website:'Website', auth:'Sign-in', admin:'Admin', other:'Other',
};

const UB_PIE = [BRAND, GREEN, AMBER, VIOLET, CYAN, ORANGE, RED];

function ubFeat(f){ return UB_FEATURE_LABELS[f] || (f ? f.replace(/_/g,' ').replace(/\b\w/g, c=>c.toUpperCase()) : '—'); }

function ubSecs(s){ s=Math.max(0, Math.round(s||0)); if(s<60) return `${s}s`; const m=Math.floor(s/60); if(m<60) return `${m}m ${s%60}s`; const h=Math.floor(m/60); return `${h}h ${m%60}m`; }

function ubPct(v){ return `${Math.round((v||0)*100)}%`; }

function ubNum(n){ return (n==null?0:n).toLocaleString(); }

function ubWhen(iso){ if(!iso) return '—'; try{ const d=new Date(iso); const diff=(Date.now()-d.getTime())/1000; if(diff<60) return 'just now'; if(diff<3600) return `${Math.floor(diff/60)}m ago`; if(diff<86400) return `${Math.floor(diff/3600)}h ago`; if(diff<2592000) return `${Math.floor(diff/86400)}d ago`; return d.toLocaleDateString(); }catch{ return '—'; } }

const UB_STATUS = {
  active:{label:'Active',color:GREEN,bg:'#ecfdf5'},
  unclassified:{label:'Unclassified',color:ORANGE,bg:'#fff7ed'},
  excluded:{label:'Excluded',color:'#64748b',bg:'#f1f5f9'},
  inactive:{label:'Inactive',color:AMBER,bg:'#fffbeb'},
  inaccessible:{label:'Inaccessible',color:RED,bg:'#fef2f2'},
  unknown:{label:'Unknown',color:'#64748b',bg:'#f1f5f9'},
};

function UbStatusBadge({ status }){
  const s = UB_STATUS[status] || UB_STATUS.unknown;
  return <span style={{display:'inline-flex',alignItems:'center',gap:5,fontSize:12,fontWeight:700,color:s.color,background:s.bg,border:`1px solid ${s.color}33`,borderRadius:20,padding:'2px 9px',whiteSpace:'nowrap'}}><span style={{width:6,height:6,borderRadius:'50%',background:s.color}}/>{s.label}</span>;
}

function UbField({ label, children }){
  return <div style={{display:'flex',flexDirection:'column',gap:5}}><div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>{label}</div>{children}</div>;
}

const UB_SELECT_STYLE = { height:30, padding:'0 8px', borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', color:'#475569', fontSize:12, fontWeight:600, cursor:'pointer' };

const UB_INPUT_STYLE = { height:30, padding:'0 10px', borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', color:'#475569', fontSize:12, minWidth:160 };

function UbPager({ meta, page, onPage }){
  if (!meta) return null;
  const total = meta.count || 0;
  const size = meta.page_size || 25;
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages <= 1) return <div style={{fontSize:12,color:'#64748b'}}>{ubNum(total)} total</div>;
  return (
    <div style={{display:'flex',alignItems:'center',gap:10,fontSize:12,color:'#64748b'}}>
      <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page<=1} onClick={()=>onPage(page-1)}>← Prev</button>
      <span>Page {page} of {pages} · {ubNum(total)} total</span>
      <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page>=pages} onClick={()=>onPage(page+1)}>Next →</button>
    </div>
  );
}

function UbClassifyModal({ row, onClose, onSubmit }){
  const [feature, setFeature] = useState(row.feature || '');
  const [subfeature, setSubfeature] = useState(row.subfeature || '');
  const [name, setName] = useState(row.name || '');
  const [status, setStatus] = useState(row.status === 'unclassified' ? 'active' : row.status);
  const [reason, setReason] = useState(row.exclusion_reason || '');
  const save = () => onSubmit({
    route: row.route, platform: row.platform, feature, subfeature, name, status,
    exclusion_reason: status === 'excluded' ? reason : '',
  });
  return (
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',zIndex:1000,display:'flex',alignItems:'center',justifyContent:'center',padding:16}}>
      <div onClick={e=>e.stopPropagation()} className="senda-card" style={{width:'100%',maxWidth:460,padding:22}}>
        <div style={{fontSize:15,fontWeight:700,color:'var(--text)',marginBottom:4}}>Classify page</div>
        <div style={{fontFamily:'monospace',fontSize:12,color:'#64748b',marginBottom:16,wordBreak:'break-all'}}>{row.route} <span style={{color:'#64748b'}}>[{row.platform}]</span></div>
        <div style={{display:'flex',flexDirection:'column',gap:12}}>
          <UbField label="Display name"><input style={{...UB_INPUT_STYLE,width:'100%'}} value={name} onChange={e=>setName(e.target.value)}/></UbField>
          <UbField label="Feature">
            <select style={{...UB_SELECT_STYLE,width:'100%'}} value={feature} onChange={e=>setFeature(e.target.value)}>
              <option value="">— unclassified —</option>
              {Object.keys(UB_FEATURE_LABELS).filter(k=>k!=='other').map(k=><option key={k} value={k}>{ubFeat(k)}</option>)}
            </select>
          </UbField>
          <UbField label="Subfeature"><input style={{...UB_INPUT_STYLE,width:'100%'}} value={subfeature} onChange={e=>setSubfeature(e.target.value)} placeholder="e.g. Delivery Reports"/></UbField>
          <UbField label="Status">
            <select style={{...UB_SELECT_STYLE,width:'100%'}} value={status} onChange={e=>setStatus(e.target.value)}>
              <option value="active">Active</option><option value="unclassified">Unclassified</option>
              <option value="excluded">Excluded (not counted)</option><option value="inaccessible">Inaccessible</option>
            </select>
          </UbField>
          {status==='excluded' && <UbField label="Exclusion reason"><input style={{...UB_INPUT_STYLE,width:'100%'}} value={reason} onChange={e=>setReason(e.target.value)} placeholder="why is this not a trackable page?"/></UbField>}
        </div>
        <div style={{display:'flex',gap:10,justifyContent:'flex-end',marginTop:20}}>
          <button className="senda-btn senda-btn-ghost" onClick={onClose}>Cancel</button>
          <button className="senda-btn" onClick={save} style={{background:BRAND,color:'#fff',border:'none'}}>Save</button>
        </div>
      </div>
    </div>
  );
}

function UbPageDrawer({ data, onClose }){
  const d = data || {};
  return (
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',zIndex:1000,display:'flex',justifyContent:'flex-end'}}>
      <div onClick={e=>e.stopPropagation()} style={{width:'100%',maxWidth:520,height:'100%',background:'#fff',overflowY:'auto',padding:24,boxShadow:'-8px 0 24px rgba(0,0,0,.12)'}}>
        {d.loading ? <LoadingState label="Loading page…"/> : (
          <>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,marginBottom:4}}>
              <div style={{fontSize:16,fontWeight:700,color:'var(--text)'}}>{d.name||d.route}</div>
              <button onClick={onClose} style={{border:'none',background:'none',cursor:'pointer',fontSize:22,lineHeight:1,color:'#64748b'}}>×</button>
            </div>
            <div style={{fontFamily:'monospace',fontSize:12,color:'#64748b',marginBottom:12,wordBreak:'break-all'}}>{d.route} <span style={{color:'#64748b'}}>[{d.platform}]</span></div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',marginBottom:16}}>
              <UbStatusBadge status={d.status}/>
              <span style={{fontSize:12,fontWeight:600,color:'#64748b',background:'#f1f5f9',borderRadius:20,padding:'2px 9px'}}>{ubFeat(d.feature)}{d.subfeature?` · ${d.subfeature}`:''}</span>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,marginBottom:18}}>
              {[['Views',ubNum(d.views)],['Actions',ubNum(d.actions)],['Users',ubNum(d.unique_users)],['Visitors',ubNum(d.unique_visitors)],['Avg engaged',ubSecs(d.avg_active_seconds)],['Last visit',ubWhen(d.last_visit)]].map(([k,v])=>(
                <div key={k} style={{background:'#f8fafc',borderRadius:10,padding:'10px 12px'}}><div style={{fontSize:18,fontWeight:700,color:'var(--text)'}}>{v}</div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>{k}</div></div>
              ))}
            </div>
            {(d.prev_pages||[]).length>0 && <UbMiniList title="Came from" rows={d.prev_pages}/>}
            {(d.next_pages||[]).length>0 && <UbMiniList title="Went to" rows={d.next_pages}/>}
            {(d.devices||[]).length>0 && <UbMiniKV title="Devices" rows={d.devices}/>}
            {(d.tenants||[]).length>0 && (
              <div style={{marginTop:16}}>
                <div style={{fontSize:12,fontWeight:700,color:'var(--text)',marginBottom:8}}>Tenants</div>
                {d.tenants.map((t,i)=>(<div key={i} style={{display:'flex',justifyContent:'space-between',fontSize:12,padding:'4px 0',borderBottom:'1px solid #f1f5f9'}}><span style={{color:'#475569'}}>{t.tenant_name}</span><span style={{fontWeight:600}}>{ubNum(t.views)}</span></div>))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

function UbMiniList({ title, rows }){
  return <div style={{marginTop:12}}><div style={{fontSize:12,fontWeight:700,color:'var(--text)',marginBottom:6}}>{title}</div>{rows.map((r,i)=>(<div key={i} style={{display:'flex',justifyContent:'space-between',fontSize:12,padding:'3px 0'}}><span style={{fontFamily:'monospace',color:'#64748b',maxWidth:360,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.route}</span><span style={{fontWeight:600}}>{ubNum(r.count)}</span></div>))}</div>;
}

function UbMiniKV({ title, rows }){
  return <div style={{marginTop:12}}><div style={{fontSize:12,fontWeight:700,color:'var(--text)',marginBottom:6}}>{title}</div>{rows.map((r,i)=>(<div key={i} style={{display:'flex',justifyContent:'space-between',fontSize:12,padding:'3px 0'}}><span style={{color:'#64748b'}}>{r.key}</span><span style={{fontWeight:600}}>{ubNum(r.count)}</span></div>))}</div>;
}

function UbJourneyDrawer({ data, onClose }){
  const steps = data?.steps || [];
  const s = data?.session || {};
  return (
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',zIndex:1000,display:'flex',justifyContent:'flex-end'}}>
      <div onClick={e=>e.stopPropagation()} style={{width:'100%',maxWidth:520,height:'100%',background:'#fff',overflowY:'auto',padding:24,boxShadow:'-8px 0 24px rgba(0,0,0,.12)'}}>
        {data?.loading ? <LoadingState label="Loading journey…"/> : (
          <>
            <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,marginBottom:4}}>
              <div style={{fontSize:16,fontWeight:700,color:'var(--text)'}}>{s.identity||'Session'}</div>
              <button onClick={onClose} style={{border:'none',background:'none',cursor:'pointer',fontSize:22,lineHeight:1,color:'#64748b'}}>×</button>
            </div>
            <div style={{fontSize:12,color:'#64748b',marginBottom:16}}>{[s.role,s.platform,s.device,s.browser].filter(Boolean).join(' · ')} · {ubSecs(s.active_seconds)} engaged · {ubNum(s.page_views)} pages</div>
            <div style={{position:'relative',paddingLeft:18}}>
              {steps.map((st,i)=>(
                <div key={i} style={{position:'relative',paddingBottom:14}}>
                  <span style={{position:'absolute',left:-18,top:3,width:9,height:9,borderRadius:'50%',background:st.category==='navigation'?BRAND:GREEN}}/>
                  {i<steps.length-1 && <span style={{position:'absolute',left:-14,top:12,bottom:0,width:1,background:'#e2e8f0'}}/>}
                  <div style={{fontSize:12.5,fontWeight:600,color:'var(--text)'}}>{st.event_name}</div>
                  <div style={{fontSize:12,color:'#64748b',fontFamily:'monospace',wordBreak:'break-all'}}>{st.route||st.path||''}{st.subfeature?` · ${st.subfeature}`:''}</div>
                  <div style={{fontSize:12,color:'#64748b'}}>{st.ts ? new Date(st.ts).toLocaleTimeString() : ''}</div>
                </div>
              ))}
              {steps.length===0 && <div style={{fontSize:12,color:'var(--muted)'}}>No recorded steps.</div>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function UbPills({ value, onChange, options }){
  return (
    <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
      {options.map(o => (
        <button key={o.id} onClick={()=>onChange(o.id)} style={{
          height:30, padding:'0 12px', borderRadius:8, border:'1px solid '+(value===o.id?BRAND:'#e2e8f0'),
          background: value===o.id?BRAND:'#f1f5f9', color: value===o.id?'#fff':'#475569',
          fontWeight:600, fontSize:12, cursor:'pointer', whiteSpace:'nowrap',
        }}>{o.label}</button>
      ))}
    </div>
  );
}

function UbBreakdownPie({ title, rows }){
  const data = (rows||[]).slice(0,7);
  const total = data.reduce((a,r)=>a+(r.sessions||0),0);
  return (
    <div className="senda-card" style={{padding:20}}>
      <div style={{fontSize:13,fontWeight:700,color:'var(--text)',marginBottom:10}}>{title}</div>
      {total===0 ? <div style={{fontSize:12,color:'var(--muted)',padding:'24px 0',textAlign:'center'}}>No data</div> : (
        <div style={{height:200}}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data} dataKey="sessions" nameKey="key" cx="50%" cy="50%" innerRadius={42} outerRadius={70} paddingAngle={2}>
                {data.map((_,i)=><Cell key={i} fill={UB_PIE[i%UB_PIE.length]}/>)}
              </Pie>
              <Tooltip content={<ChartTooltip/>}/>
              <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
            </PieChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}

export function UserBehaviourTab(){
  const { onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const chartH = isMobile ? 190 : bp === 'tablet' ? 220 : 280;

  const [view, setView] = useState('insights');
  const [range, setRange] = useState('30d');
  const [tenantId, setTenantId] = useState('');
  const [tenantName, setTenantName] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [ov, setOv] = useState(null);
  const [series, setSeries] = useState([]);
  const [feat, setFeat] = useState([]);
  const [tenants, setTenants] = useState([]);
  const [dev, setDev] = useState(null);
  const [perf, setPerf] = useState(null);
  const [live, setLive] = useState(null);
  // All Pages & Locations
  const [pages, setPages] = useState(null);
  const [pFilters, setPFilters] = useState({ platform:'web', feature:'', status:'', search:'' });
  const [pPage, setPPage] = useState(1);
  const [pageDetail, setPageDetail] = useState(null);
  const [classifyRow, setClassifyRow] = useState(null);
  // Users & Journeys
  const [users, setUsers] = useState(null);
  const [uPage, setUPage] = useState(1);
  const [uSearch, setUSearch] = useState('');
  const [journey, setJourney] = useState(null);
  // Engagement + Coverage
  const [eng, setEng] = useState(null);
  const [cov, setCov] = useState(null);
  const [covPlatform, setCovPlatform] = useState('');
  // Insights summary (data health + fix list + usage extremes)
  const [ins, setIns] = useState(null);
  const [showSilent, setShowSilent] = useState(false);

  const scopeQ = useCallback((base) => {
    const sep = base.includes('?') ? '&' : '?';
    return tenantId ? `${base}${sep}tenant=${encodeURIComponent(tenantId)}` : base;
  }, [tenantId]);

  const fetchLive = useCallback((quiet) => {
    if (!quiet) { setLoading(true); setError(null); }
    adminFetch(scopeQ('/api/analytics/admin/live/'), {}, onLogout)
      .then(r => { if (r.success) setLive(r.data); else if(!quiet) setError(r.error?.message || r.message || 'Failed to load live activity.'); })
      .catch(e => { if(!quiet) setError(e.message); })
      .finally(() => { if(!quiet) setLoading(false); });
  }, [scopeQ, onLogout]);

  const load = useCallback(() => {
    setLoading(true); setError(null);
    const rng = `range=${range}`;
    const fail = (r, msg) => setError(r?.error?.message || r?.message || msg);
    if (view === 'overview') {
      Promise.all([
        adminFetch(scopeQ(`/api/analytics/admin/overview/?${rng}`), {}, onLogout),
        adminFetch(scopeQ(`/api/analytics/admin/active-users/?${rng}`), {}, onLogout).catch(()=>({success:false})),
        tenantId ? Promise.resolve({success:false}) : adminFetch(`/api/analytics/admin/tenants/?${rng}`, {}, onLogout).catch(()=>({success:false})),
      ]).then(([o, s, t]) => {
        if (o.success) setOv(o.data); else fail(o, 'Failed to load overview.');
        setSeries(s && s.success ? (s.data?.series || []) : []);
        if (!tenantId) setTenants(t && t.success ? (t.data?.tenants || []) : []);
      }).catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'features') {
      const calls = [ adminFetch(scopeQ(`/api/analytics/admin/features/?${rng}`), {}, onLogout) ];
      if (!tenantId) calls.push(adminFetch(`/api/analytics/admin/tenants/?${rng}`, {}, onLogout).catch(()=>({success:false})));
      Promise.all(calls).then(([f, t]) => {
        if (f.success) setFeat(f.data?.features || []); else fail(f, 'Failed to load features.');
        setTenants(t && t.success ? (t.data?.tenants || []) : []);
      }).catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'devices') {
      adminFetch(scopeQ(`/api/analytics/admin/devices/?${rng}`), {}, onLogout)
        .then(d => { if (d.success) setDev(d.data); else fail(d, 'Failed to load devices.'); })
        .catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'performance') {
      adminFetch(scopeQ(`/api/analytics/admin/performance/?${rng}`), {}, onLogout)
        .then(p => { if (p.success) setPerf(p.data); else fail(p, 'Failed to load performance.'); })
        .catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'engagement') {
      adminFetch(scopeQ(`/api/analytics/admin/engagement/?${rng}`), {}, onLogout)
        .then(e => { if (e.success) setEng(e.data); else fail(e, 'Failed to load engagement.'); })
        .catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'coverage') {
      const q = covPlatform ? `?platform=${covPlatform}` : '';
      adminFetch(`/api/analytics/admin/coverage/${q}`, {}, onLogout)
        .then(c => { if (c.success) setCov(c.data); else fail(c, 'Failed to load coverage.'); })
        .catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'insights') {
      adminFetch(`/api/analytics/admin/insights/?${rng}`, {}, onLogout)
        .then(r => { if (r.success) setIns(r.data); else fail(r, 'Failed to load the insights summary.'); })
        .catch(e=>setError(e.message)).finally(()=>setLoading(false));
    } else if (view === 'live') {
      fetchLive(false);
    } else {
      setLoading(false);
    }
  }, [view, range, tenantId, scopeQ, onLogout, fetchLive, covPlatform]);

  useEffect(() => { load(); }, [load]);

  // All Pages & Locations — its own fetch (filters + pagination)
  const fetchPages = useCallback(() => {
    setLoading(true); setError(null);
    const p = pFilters;
    const qp = new URLSearchParams({ range, platform: p.platform || 'all', page: String(pPage), page_size: '25' });
    if (p.feature) qp.set('feature', p.feature);
    if (p.status) qp.set('status', p.status);
    if (p.search) qp.set('search', p.search);
    adminFetch(scopeQ(`/api/analytics/admin/pages/?${qp.toString()}`), {}, onLogout)
      .then(r => { if (r.success) setPages(r.data); else setError(r.error?.message || r.message || 'Failed to load pages.'); })
      .catch(e=>setError(e.message)).finally(()=>setLoading(false));
  }, [pFilters, pPage, range, scopeQ, onLogout]);
  useEffect(() => { if (view === 'pages') fetchPages(); }, [view, fetchPages]);

  // Users & Journeys — session list
  const fetchUsers = useCallback(() => {
    setLoading(true); setError(null);
    const qp = new URLSearchParams({ range, page: String(uPage), page_size: '25' });
    if (uSearch) qp.set('search', uSearch);
    adminFetch(scopeQ(`/api/analytics/admin/users/?${qp.toString()}`), {}, onLogout)
      .then(r => { if (r.success) setUsers(r.data); else setError(r.error?.message || r.message || 'Failed to load users.'); })
      .catch(e=>setError(e.message)).finally(()=>setLoading(false));
  }, [uPage, uSearch, range, scopeQ, onLogout]);
  useEffect(() => { if (view === 'journeys') fetchUsers(); }, [view, fetchUsers]);

  const openJourney = useCallback((sessionId) => {
    setJourney({ loading:true, session_id:sessionId });
    adminFetch(scopeQ(`/api/analytics/admin/journey/?session=${sessionId}`), {}, onLogout)
      .then(r => { if (r.success) setJourney(r.data); else { setJourney(null); setError(r.error?.message || 'Failed to load journey.'); } })
      .catch(e=>{ setJourney(null); setError(e.message); });
  }, [scopeQ, onLogout]);

  const openPageDetail = useCallback((route, platform) => {
    setPageDetail({ loading:true, route });
    const qp = new URLSearchParams({ range, route, platform: platform || 'web' });
    adminFetch(scopeQ(`/api/analytics/admin/page-detail/?${qp.toString()}`), {}, onLogout)
      .then(r => { if (r.success) setPageDetail(r.data); else { setPageDetail(null); setError(r.error?.message || 'Failed to load page.'); } })
      .catch(e=>{ setPageDetail(null); setError(e.message); });
  }, [range, scopeQ, onLogout]);

  const submitClassify = useCallback((payload) => {
    adminFetch('/api/analytics/admin/classify/', { method:'POST', body: JSON.stringify(payload) }, onLogout)
      .then(r => {
        if (r.success) { setClassifyRow(null); if (view==='coverage') load(); else fetchPages(); }
        else setError(r.error?.message || r.message || 'Failed to classify page.');
      })
      .catch(e=>setError(e.message));
  }, [onLogout, view, load, fetchPages]);

  // Live view auto-refreshes every 15s without a loading flash.
  useEffect(() => {
    if (view !== 'live') return;
    const id = setInterval(() => fetchLive(true), 15000);
    return () => clearInterval(id);
  }, [view, fetchLive]);

  const trend = series.map(d => ({ ...d, label: d.date ? d.date.slice(5) : '' }));

  const drillInto = (t) => { setTenantId(t.tenant_id); setTenantName(t.tenant_name || t.tenant_id); setView('overview'); };
  const clearTenant = () => { setTenantId(''); setTenantName(''); };
  const scopeLabel = tenantId ? (tenantName || 'One tenant') : 'All tenants + anonymous';
  const refreshBtn = (
    <button onClick={load} className="senda-btn senda-btn-ghost senda-btn-sm" style={{display:'flex',alignItems:'center',gap:6}}>
      <RefreshCw size={13} strokeWidth={2.2}/> Refresh
    </button>
  );

  return (
    <div className="senda-fade-in">
      <SectionHeader
        title="User Behaviour"
        subtitle={`First-party activity & engagement analytics — ${scopeLabel}`}
        actions={refreshBtn}
      />

      {/* Controls */}
      <div className="senda-card" style={{padding:'14px 16px',marginBottom:16,display:'flex',gap:14,flexWrap:'wrap',alignItems:'center'}}>
        <div style={{display:'flex',flexDirection:'column',gap:6}}>
          <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Scope</div>
          <div style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}>
            <button onClick={clearTenant} style={{
              height:30, padding:'0 12px', borderRadius:8, border:'1px solid '+(!tenantId?BRAND:'#e2e8f0'),
              background: !tenantId?BRAND:'#f1f5f9', color: !tenantId?'#fff':'#475569', fontWeight:600, fontSize:12, cursor:'pointer',
            }}>All tenants</button>
            {tenantId && (
              <span style={{display:'inline-flex',alignItems:'center',gap:8,height:30,padding:'0 6px 0 12px',borderRadius:8,background:'#eff6ff',border:'1px solid #bfdbfe',fontSize:12,fontWeight:600,color:BRAND}}>
                {tenantName || 'Selected tenant'}
                <button onClick={clearTenant} title="Back to all tenants" style={{border:'none',background:'none',cursor:'pointer',color:BRAND,fontSize:15,lineHeight:1,padding:'0 4px'}}>×</button>
              </span>
            )}
          </div>
        </div>
        <div style={{display:'flex',flexDirection:'column',gap:6}}>
          <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Period</div>
          <UbPills value={range} onChange={setRange}
            options={[{id:'24h',label:'24h'},{id:'7d',label:'7 days'},{id:'30d',label:'30 days'},{id:'90d',label:'90 days'}]}/>
        </div>
      </div>

      {/* Sub-view switcher */}
      <div style={{marginBottom:16}}>
        <UbPills value={view} onChange={setView} options={[
          {id:'insights',label:'Insights'},
          {id:'overview',label:'Overview'},
          {id:'features',label:'Features'},
          {id:'pages',label:'All Pages'},
          {id:'journeys',label:'Journeys'},
          {id:'engagement',label:'Engagement'},
          {id:'devices',label:'Devices'},
          {id:'performance',label:'Performance'},
          {id:'live',label:'Live'},
          {id:'coverage',label:'Coverage'},
        ]}/>
      </div>

      {error && (
        <div style={{ padding:'10px 14px', background:'#fef3c7', border:'1px solid #fde68a', borderRadius:10, marginBottom:16, fontSize:13, color:'#92400e', display:'flex', alignItems:'center', gap:8 }}>
          <AlertTriangle size={14} strokeWidth={2} color='#92400e' style={{flexShrink:0}}/> {error}
        </div>
      )}

      {loading ? (
        <LoadingState label="Loading behaviour analytics..."/>
      ) : (
        <>
          {/* ── INSIGHTS (data health + fix list + usage extremes) ── */}
          {view==='insights' && ins && (() => {
            const h = ins.health || {};
            const vol = h.volumes || {};
            const used = (ins.features && ins.features.used) || [];
            const neverUsed = (ins.features && ins.features.never_used) || [];
            const leastUsed = (ins.features && ins.features.least_used) || [];
            const issues = ins.issues || [];
            const sev = { red:{tone:'red',label:'Fix now'}, amber:{tone:'amber',label:'Should fix'}, info:{tone:'blue',label:'Worth knowing'} };
            const maxActions = used.length ? (used[0].total_actions || 1) : 1;
            return (
              <>
                <StatTiles items={[
                  { label:'Events collected', value: ubNum(vol.events) },
                  { label:'Sessions', value: ubNum(vol.sessions) },
                  { label:'Clicks', value: ubNum(vol.clicks) },
                  { label:'Client errors', value: ubNum(vol.errors), tone: vol.errors ? RED : GREEN },
                  { label:'Tracking coverage', value: `${h.coverage_pct ?? 0}%`, tone: (h.coverage_pct||0) >= 80 ? GREEN : AMBER, hint:`${ubNum(h.untracked_pages)} pages never visited` },
                  { label:'Newest event', value: ubWhen(h.last_event_at) },
                ]}/>

                <div className="senda-card" style={{marginBottom:16,padding:'14px 18px'}}>
                  <SectionHeader title="What needs attention" subtitle="Computed from the data itself — red: collection or aggregation is broken; amber: data is incomplete or users hit problems; blue: improvement input."/>
                  {issues.length === 0 ? (
                    <div style={{padding:'14px 0',fontSize:13,color:GREEN,fontWeight:600}}>Everything checks out: data is flowing, attributed and current.</div>
                  ) : (
                    <div style={{display:'flex',flexDirection:'column',gap:10,marginTop:6}}>
                      {issues.map((it,i)=>(
                        <div key={i} style={{display:'flex',gap:12,alignItems:'flex-start',flexWrap:'wrap',padding:'10px 12px',borderRadius:10,background: it.severity==='red' ? '#fef2f2' : it.severity==='amber' ? '#fffbeb' : '#eff6ff', border:'1px solid '+(it.severity==='red' ? '#fecaca' : it.severity==='amber' ? '#fde68a' : '#bfdbfe')}}>
                          <ToneBadge tone={(sev[it.severity]||{}).tone || 'grey'}>{(sev[it.severity]||{}).label || it.severity}</ToneBadge>
                          <div style={{flex:1,minWidth:220}}>
                            <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>
                              {it.title}{it.count!=null && <span style={{marginLeft:6,fontWeight:700,color:'#64748b'}}>· {ubNum(it.count)}</span>}
                            </div>
                            <div style={{fontSize:12,color:'#475569',marginTop:2}}>{it.detail}</div>
                          </div>
                          {it.where==='coverage' && <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={()=>setView('coverage')}>Open Coverage</button>}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:16,marginBottom:16}}>
                  <div className="senda-card" style={{padding:'14px 18px'}}>
                    <SectionHeader title="Is the data correct?" subtitle="How complete and attributable the collected events are."/>
                    <table className="senda-table" style={{marginTop:6}}>
                      <tbody>
                        <tr><td>Events without a feature</td><td style={{textAlign:'right',fontWeight:700,color:((h.missing||{}).no_feature_pct||0)>20?'#b45309':'#0f172a'}}>{(h.missing||{}).no_feature_pct ?? 0}%</td></tr>
                        <tr><td>Events without a route</td><td style={{textAlign:'right',fontWeight:700}}>{(h.missing||{}).no_route_pct ?? 0}%</td></tr>
                        <tr><td>Events without a session</td><td style={{textAlign:'right',fontWeight:700}}>{(h.missing||{}).no_session_pct ?? 0}%</td></tr>
                        <tr><td>Anonymous (pre-login) share</td><td style={{textAlign:'right',fontWeight:700}}>{(h.missing||{}).anonymous_pct ?? 0}%</td></tr>
                        <tr><td>Unknown event names</td><td style={{textAlign:'right',fontWeight:700,color:h.unknown_total?'#b45309':'#0f172a'}}>{ubNum(h.unknown_total)}</td></tr>
                        <tr><td>Routes awaiting classification</td><td style={{textAlign:'right',fontWeight:700,color:h.unclassified_routes?'#b45309':'#0f172a'}}>{ubNum(h.unclassified_routes)}</td></tr>
                        <tr><td>Daily rollups up to</td><td style={{textAlign:'right',fontWeight:700,color:((h.rollup_lag_days??99)>2)?'#b91c1c':'#0f172a'}}>{h.rollup_daily_date || 'never'}</td></tr>
                        <tr><td>Failed API calls seen by clients</td><td style={{textAlign:'right',fontWeight:700,color:h.failed_api?'#b45309':'#0f172a'}}>{ubNum(h.failed_api)}</td></tr>
                      </tbody>
                    </table>
                  </div>
                  <div className="senda-card" style={{padding:'14px 18px'}}>
                    <SectionHeader title="Where the data comes from" subtitle="Per platform — zero on a released platform means its tracking is not wired."/>
                    <table className="senda-table" style={{marginTop:6}}>
                      <thead><tr><th>Platform</th><th style={{textAlign:'right'}}>Events</th><th style={{textAlign:'right'}}>Sessions</th></tr></thead>
                      <tbody>
                        {(h.platforms||[]).map(p=>(
                          <tr key={p.platform}>
                            <td style={{fontWeight:600,textTransform:'capitalize'}}>{p.platform}</td>
                            <td style={{textAlign:'right'}}>{ubNum(p.events)}</td>
                            <td style={{textAlign:'right'}}>{ubNum(p.sessions)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {(h.unknown_events||[]).length>0 && (
                      <>
                        <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'12px 0 6px'}}>Most frequent unknown event names</div>
                        <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                          {h.unknown_events.map(u=>(<span key={u.event_name} style={{fontFamily:'monospace',fontSize:11,background:'#fff7ed',border:'1px solid #fed7aa',borderRadius:6,padding:'2px 8px'}}>{u.event_name} ×{ubNum(u.count)}</span>))}
                        </div>
                      </>
                    )}
                    {(h.silent_events||[]).length>0 && (
                      <div style={{marginTop:12}}>
                        <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={()=>setShowSilent(s=>!s)}>
                          {showSilent?'Hide':'Show'} {h.silent_events.length} defined events that never fired
                        </button>
                        {showSilent && (
                          <div style={{display:'flex',flexWrap:'wrap',gap:6,marginTop:8}}>
                            {h.silent_events.map(se=>(<span key={se.event_name} title={`${se.category} · ${ubFeat(se.feature)}`} style={{fontFamily:'monospace',fontSize:11,background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:6,padding:'2px 8px'}}>{se.event_name}</span>))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'3fr 2fr',gap:16,marginBottom:16}}>
                  <div className="senda-card" style={{padding:'14px 18px'}}>
                    <SectionHeader title="Most used features" subtitle="Ranked by tracked actions in this period, across all tenants."/>
                    <table className="senda-table" style={{marginTop:6}}>
                      <thead><tr><th>#</th><th>Feature</th><th style={{textAlign:'right'}}>Actions</th><th style={{textAlign:'right'}}>Users</th><th style={{width:'30%'}}></th></tr></thead>
                      <tbody>
                        {used.slice(0,12).map((f,i)=>(
                          <tr key={f.feature}>
                            <td style={{color:'#64748b'}}>{i+1}</td>
                            <td style={{fontWeight:600}}>{f.label || ubFeat(f.feature)}</td>
                            <td style={{textAlign:'right'}}>{ubNum(f.total_actions)}</td>
                            <td style={{textAlign:'right'}}>{ubNum(f.unique_users)}</td>
                            <td><div style={{height:7,borderRadius:4,background:'#f1f5f9',overflow:'hidden'}}><div style={{width:`${Math.max(2,Math.round(100*(f.total_actions||0)/maxActions))}%`,height:'100%',background:BRAND,borderRadius:4}}/></div></td>
                          </tr>
                        ))}
                        {used.length===0 && <tr><td colSpan={5} style={{textAlign:'center',color:'#64748b',padding:18}}>No feature activity in this period.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div className="senda-card" style={{padding:'14px 18px'}}>
                    <SectionHeader title="Never & barely used" subtitle="Where to improve, promote or retire."/>
                    <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'6px 0'}}>No usage at all this period</div>
                    {neverUsed.length===0 ? <div style={{fontSize:12,color:GREEN,fontWeight:600}}>Every feature saw some use.</div> : (
                      <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                        {neverUsed.map(f=>(<span key={f.feature} style={{fontSize:12,fontWeight:600,background:'#fef2f2',border:'1px solid #fecaca',color:'#b91c1c',borderRadius:20,padding:'3px 10px'}}>{f.label}</span>))}
                      </div>
                    )}
                    {leastUsed.length>0 && (
                      <>
                        <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'}}>Least used (but alive)</div>
                        <table className="senda-table">
                          <tbody>
                            {leastUsed.map(f=>(<tr key={f.feature}><td style={{fontWeight:600}}>{f.label || ubFeat(f.feature)}</td><td style={{textAlign:'right',fontSize:12,color:'#475569'}}>{ubNum(f.total_actions)} actions · {ubNum(f.unique_users)} users</td></tr>))}
                          </tbody>
                        </table>
                      </>
                    )}
                    {((ins.pages||{}).never_visited||[]).length>0 && (
                      <>
                        <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'}}>Pages nobody has ever opened ({ubNum((ins.pages||{}).never_visited_count)})</div>
                        <div style={{display:'flex',flexWrap:'wrap',gap:6}}>
                          {(ins.pages.never_visited||[]).slice(0,12).map(p=>(<span key={`${p.platform}:${p.route}`} title={ubFeat(p.feature)} style={{fontFamily:'monospace',fontSize:11,background:'#f1f5f9',border:'1px solid #e2e8f0',borderRadius:6,padding:'2px 8px'}}>{p.route}</span>))}
                        </div>
                      </>
                    )}
                  </div>
                </div>
                <div style={{fontSize:12,color:'#64748b',marginBottom:16}}>This summary is always platform-wide (all tenants + anonymous), whatever scope is selected above.</div>
              </>
            );
          })()}

          {/* ── OVERVIEW ── */}
          {view==='overview' && ov && (
            <>
              {!tenantId && (
                <div className="senda-card" style={{marginBottom:16,overflow:'hidden'}}>
                  <div style={{padding:'14px 18px 2px'}}>
                    <SectionHeader title="Tenants" subtitle="Organizations active in this period — click one to drill into it"/>
                  </div>
                  <div className="senda-table-wrap">
                    <table className="senda-table">
                      <thead><tr><th>Organization</th><th>Active users</th><th>Sessions</th><th>Engaged time</th><th></th></tr></thead>
                      <tbody>
                        {tenants.map(t => (
                          <tr key={t.tenant_id} onClick={()=>drillInto(t)} style={{cursor:'pointer'}}>
                            <td style={{fontWeight:600}}>{t.tenant_name || t.tenant_id}</td>
                            <td>{ubNum(t.active_users)}</td>
                            <td>{ubNum(t.sessions)}</td>
                            <td>{ubSecs(t.active_seconds)}</td>
                            <td style={{textAlign:'right',color:BRAND,fontWeight:700,fontSize:12,whiteSpace:'nowrap'}}>View →</td>
                          </tr>
                        ))}
                        {tenants.length===0 && <tr><td colSpan={5} style={{textAlign:'center',color:'var(--muted)'}}>No tenant activity yet in this period.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
              <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:16}}>
                {[
                  { title:'Active Now', value:ubNum(ov.active_users_now), desc:'users in the last 5 min', icon:Activity, accent:GREEN },
                  { title:'Active Users', value:ubNum(ov.total_users), desc:'in this period', icon:Users, accent:BRAND },
                  { title:'New Users', value:ubNum(ov.new_users), desc:'first seen this period', icon:UserPlus, accent:CYAN },
                  { title:'Returning', value:ubNum(ov.returning_users), desc:'seen before', icon:UserCheck, accent:VIOLET },
                  { title:'Sessions', value:ubNum(ov.total_sessions), desc:'visits', icon:Layers, accent:BRAND },
                  { title:'Avg Engaged', value:ubSecs(ov.avg_active_seconds), desc:'active time / session', icon:Clock, accent:AMBER },
                  { title:'Page Views', value:ubNum(ov.total_page_views), desc:'screens viewed', icon:Eye, accent:BRAND },
                  { title:'Events', value:ubNum(ov.total_events), desc:'tracked actions', icon:Zap, accent:ORANGE },
                  { title:'Unique Visitors', value:ubNum(ov.unique_visitors), desc:'incl. anonymous', icon:Globe, accent:CYAN },
                  { title:'Feature Adoption', value:ubPct(ov.feature_adoption), desc:'of the catalogue', icon:Target, accent:GREEN },
                  { title:'Friction', value:ubNum(ov.failed_interactions), desc:'dead + rage clicks', icon:AlertTriangle, accent:RED },
                  { title:'Top Feature', value:ubFeat(ov.most_used_feature), desc:'most used', icon:TrendingUp, accent:BRAND },
                ].map(c => <StatCard key={c.title} {...c}/>)}
              </div>

              {ov.dau_wau_mau && (
                <div className="senda-card" style={{padding:'14px 18px',marginBottom:16,display:'flex',gap:28,flexWrap:'wrap'}}>
                  {[['DAU',ov.dau_wau_mau.dau],['WAU',ov.dau_wau_mau.wau],['MAU',ov.dau_wau_mau.mau]].map(([k,v])=>(
                    <div key={k}>
                      <div style={{fontSize:22,fontWeight:700,color:'var(--text)'}}>{ubNum(v)}</div>
                      <div style={{fontSize:12,fontWeight:700,color:'var(--muted)',letterSpacing:'.05em'}}>{k}</div>
                    </div>
                  ))}
                  <div style={{flex:1,minWidth:120,alignSelf:'center',fontSize:12,color:'#64748b'}}>
                    Daily / weekly / monthly active users (distinct, signed-in).
                  </div>
                </div>
              )}

              <div className="senda-card overview-chart-card" style={{padding:20}}>
                <SectionHeader title="Active users & sessions" subtitle="Daily trend over the selected period"/>
                <div className="chart-h-responsive" style={{height:chartH}}>
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart data={trend} margin={{top:4,right:8,left:0,bottom:0}}>
                      <defs>
                        <linearGradient id="ubUsers" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={BRAND} stopOpacity={0.3}/>
                          <stop offset="95%" stopColor={BRAND} stopOpacity={0.02}/>
                        </linearGradient>
                        <linearGradient id="ubVisitors" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor={CYAN} stopOpacity={0.25}/>
                          <stop offset="95%" stopColor={CYAN} stopOpacity={0.02}/>
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                      <XAxis dataKey="label" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                      <YAxis tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} allowDecimals={false}/>
                      <Tooltip content={<ChartTooltip/>}/>
                      <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                      <Area type="monotone" dataKey="active_users" name="Active users" stroke={BRAND} fill="url(#ubUsers)" strokeWidth={2}/>
                      <Area type="monotone" dataKey="active_visitors" name="Visitors" stroke={CYAN} fill="url(#ubVisitors)" strokeWidth={2}/>
                      <Line type="monotone" dataKey="sessions" name="Sessions" stroke={AMBER} strokeWidth={2} dot={false}/>
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {/* ── FEATURES ── */}
          {view==='features' && (
            <>
              <div className="senda-card overview-chart-card" style={{padding:20,marginBottom:16}}>
                <SectionHeader title="Feature usage" subtitle="Tracked actions per feature"/>
                {feat.length===0 ? <div style={{fontSize:12,color:'var(--muted)',padding:'24px 0',textAlign:'center'}}>No activity in this period.</div> : (
                  <div className="chart-h-responsive" style={{height:chartH}}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={feat.slice(0,12).map(f=>({...f, name:ubFeat(f.feature)}))} margin={{top:4,right:8,left:0,bottom:0}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                        <XAxis dataKey="name" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} interval={0} angle={isMobile?-30:0} textAnchor={isMobile?'end':'middle'} height={isMobile?60:30}/>
                        <YAxis tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} allowDecimals={false}/>
                        <Tooltip content={<ChartTooltip/>}/>
                        <Bar dataKey="total_actions" name="Actions" fill={BRAND} radius={[3,3,0,0]} barSize={22}/>
                        <Bar dataKey="unique_users" name="Users" fill={`${GREEN}cc`} radius={[3,3,0,0]} barSize={22}/>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>

              <div className="senda-table-wrap" style={{marginBottom:16}}>
                <table className="senda-table">
                  <thead><tr><th>Feature</th><th>Users</th><th>Visitors</th><th>Visits</th><th>Actions</th><th>Avg engaged</th></tr></thead>
                  <tbody>
                    {feat.map(f=>(
                      <tr key={f.feature}>
                        <td style={{fontWeight:600}}>{ubFeat(f.feature)}</td>
                        <td>{ubNum(f.unique_users)}</td>
                        <td>{ubNum(f.unique_visitors)}</td>
                        <td>{ubNum(f.total_visits)}</td>
                        <td>{ubNum(f.total_actions)}</td>
                        <td>{ubSecs(f.avg_active_seconds)}</td>
                      </tr>
                    ))}
                    {feat.length===0 && <tr><td colSpan={6} style={{textAlign:'center',color:'var(--muted)'}}>No data</td></tr>}
                  </tbody>
                </table>
              </div>

              {!tenantId && (
                <div className="senda-card overview-chart-card" style={{padding:20}}>
                  <SectionHeader title="Tenants by active users" subtitle="Top organizations in this period"/>
                  {tenants.length===0 ? <div style={{fontSize:12,color:'var(--muted)',padding:'24px 0',textAlign:'center'}}>No data</div> : (
                    <div className="chart-h-responsive" style={{height:chartH}}>
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart layout="vertical" data={tenants.slice(0,12).map(t=>({...t, name:t.tenant_name||t.tenant_id}))} margin={{top:4,right:16,left:8,bottom:0}}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false}/>
                          <XAxis type="number" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} allowDecimals={false}/>
                          <YAxis type="category" dataKey="name" tick={{fontSize:12,fill:'#64748b'}} axisLine={false} tickLine={false} width={isMobile?90:150}/>
                          <Tooltip content={<ChartTooltip/>}/>
                          <Bar dataKey="active_users" name="Active users" fill={VIOLET} radius={[0,3,3,0]} barSize={16}/>
                        </BarChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* ── ALL PAGES & LOCATIONS ── */}
          {view==='pages' && (
            <>
              <div className="senda-card" style={{padding:'12px 14px',marginBottom:14,display:'flex',gap:12,flexWrap:'wrap',alignItems:'flex-end'}}>
                <UbField label="Platform">
                  <select style={UB_SELECT_STYLE} value={pFilters.platform} onChange={e=>{setPPage(1);setPFilters(f=>({...f,platform:e.target.value}));}}>
                    <option value="web">Web</option><option value="android">Android</option><option value="ios">iOS</option><option value="all">All platforms</option>
                  </select>
                </UbField>
                <UbField label="Feature">
                  <select style={UB_SELECT_STYLE} value={pFilters.feature} onChange={e=>{setPPage(1);setPFilters(f=>({...f,feature:e.target.value}));}}>
                    <option value="">All features</option>
                    {Object.keys(UB_FEATURE_LABELS).filter(k=>k!=='other').map(k=><option key={k} value={k}>{ubFeat(k)}</option>)}
                  </select>
                </UbField>
                <UbField label="Status">
                  <select style={UB_SELECT_STYLE} value={pFilters.status} onChange={e=>{setPPage(1);setPFilters(f=>({...f,status:e.target.value}));}}>
                    <option value="">Any status</option><option value="active">Active</option><option value="unclassified">Unclassified</option><option value="excluded">Excluded</option><option value="inaccessible">Inaccessible</option>
                  </select>
                </UbField>
                <UbField label="Search (Enter)">
                  <input style={UB_INPUT_STYLE} placeholder="route or name…" defaultValue={pFilters.search}
                    onKeyDown={e=>{ if(e.key==='Enter'){ setPPage(1); setPFilters(f=>({...f,search:e.target.value.trim()})); } }}/>
                </UbField>
              </div>
              <div style={{fontSize:12,color:'#64748b',marginBottom:8}}>Every discovered page is listed — including zero-activity and unclassified routes. Click a row for its detail; classify unclassified routes with the button.</div>
              <div className="senda-table-wrap" style={{marginBottom:12}}>
                <table className="senda-table">
                  <thead><tr><th>Page</th><th>Route</th><th>Feature</th><th>Subfeature</th><th>Status</th><th>Users</th><th>Views</th><th>Actions</th><th>Avg</th><th>Last visit</th><th></th></tr></thead>
                  <tbody>
                    {(pages?.results||[]).map(p=>(
                      <tr key={p.platform+p.route} style={{cursor:'pointer'}} onClick={()=>openPageDetail(p.route,p.platform)}>
                        <td style={{fontWeight:600}}>{p.name||'—'}</td>
                        <td style={{fontFamily:'monospace',fontSize:12,color:'#64748b',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={p.route}>{p.route}</td>
                        <td>{ubFeat(p.feature)}</td>
                        <td style={{color:'#64748b'}}>{p.subfeature||'—'}</td>
                        <td><UbStatusBadge status={p.status}/></td>
                        <td>{ubNum(p.unique_users)}</td>
                        <td>{ubNum(p.views)}</td>
                        <td>{ubNum(p.actions)}</td>
                        <td>{ubSecs(p.avg_active_seconds)}</td>
                        <td style={{whiteSpace:'nowrap',color:'#64748b',fontSize:12}}>{ubWhen(p.last_visited)}</td>
                        <td onClick={e=>e.stopPropagation()} style={{textAlign:'right'}}>
                          {p.status==='unclassified'
                            ? <button className="senda-btn senda-btn-sm" onClick={()=>setClassifyRow(p)} style={{background:ORANGE,color:'#fff',border:'none'}}>Classify</button>
                            : <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={()=>setClassifyRow(p)}>Edit</button>}
                        </td>
                      </tr>
                    ))}
                    {(pages && (pages.results||[]).length===0) && <tr><td colSpan={11} style={{textAlign:'center',color:'var(--muted)'}}>No pages match these filters.</td></tr>}
                  </tbody>
                </table>
              </div>
              <UbPager meta={pages} page={pPage} onPage={setPPage}/>
            </>
          )}

          {/* ── USER JOURNEYS ── */}
          {view==='journeys' && (
            <>
              <div className="senda-card" style={{padding:'12px 14px',marginBottom:14,display:'flex',gap:12,alignItems:'flex-end',flexWrap:'wrap'}}>
                <UbField label="Search (Enter)">
                  <input style={UB_INPUT_STYLE} placeholder="email or session…" defaultValue={uSearch}
                    onKeyDown={e=>{ if(e.key==='Enter'){ setUPage(1); setUSearch(e.target.value.trim()); } }}/>
                </UbField>
                <div style={{fontSize:12,color:'#64748b',alignSelf:'center'}}>Click a session to replay its chronological journey.</div>
              </div>
              <div className="senda-table-wrap" style={{marginBottom:12}}>
                <table className="senda-table">
                  <thead><tr><th>Who</th><th>Role</th><th>Device</th><th>Last feature</th><th>Pages</th><th>Engaged</th><th>Started</th><th>Status</th></tr></thead>
                  <tbody>
                    {(users?.results||[]).map(s=>(
                      <tr key={s.session_id} style={{cursor:'pointer'}} onClick={()=>openJourney(s.session_id)}>
                        <td style={{fontWeight:600,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={s.identity}>{s.identity}</td>
                        <td>{s.role}</td>
                        <td>{[s.platform,s.device].filter(Boolean).join(' · ')||'—'}</td>
                        <td>{ubFeat(s.last_feature)}</td>
                        <td>{ubNum(s.page_views)}</td>
                        <td>{ubSecs(s.active_seconds)}</td>
                        <td style={{whiteSpace:'nowrap',color:'#64748b',fontSize:12}}>{ubWhen(s.started_at)}</td>
                        <td>{(()=>{ const col=s.status==='online'?GREEN:s.status==='idle'?AMBER:s.status==='ended'?'#94a3b8':RED; return <span style={{display:'inline-flex',alignItems:'center',gap:5,fontSize:12,fontWeight:600,color:col}}><span style={{width:7,height:7,borderRadius:'50%',background:col}}/>{s.status}</span>; })()}</td>
                      </tr>
                    ))}
                    {(users && (users.results||[]).length===0) && <tr><td colSpan={8} style={{textAlign:'center',color:'var(--muted)'}}>No sessions in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
              <UbPager meta={users} page={uPage} onPage={setUPage}/>
            </>
          )}

          {/* ── ENGAGEMENT ── */}
          {view==='engagement' && eng && (
            <>
              <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:16}}>
                {[
                  { title:'Avg Engaged', value:ubSecs(eng.avg_active_seconds), desc:'active time / session', icon:Clock, accent:AMBER },
                  { title:'Total Engaged', value:ubSecs(eng.total_active_seconds), desc:'active time (sum)', icon:Activity, accent:BRAND },
                  { title:'Sessions', value:ubNum(eng.total_sessions), desc:'in this period', icon:Layers, accent:BRAND },
                  { title:'Avg Page Views', value:(eng.avg_page_views||0).toLocaleString(), desc:'per session', icon:Eye, accent:CYAN },
                ].map(c => <StatCard key={c.title} {...c}/>)}
              </div>
              <div style={{display:'grid',gap:12,gridTemplateColumns:isMobile?'1fr':'1fr 1fr',marginBottom:16}}>
                <div className="senda-card overview-chart-card" style={{padding:20}}>
                  <SectionHeader title="Session engagement" subtitle="Sessions by active-time bucket"/>
                  <div className="chart-h-responsive" style={{height:chartH}}>
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={eng.distribution||[]} margin={{top:4,right:8,left:0,bottom:0}}>
                        <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                        <XAxis dataKey="bucket" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                        <YAxis tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} allowDecimals={false}/>
                        <Tooltip content={<ChartTooltip/>}/>
                        <Bar dataKey="sessions" name="Sessions" fill={VIOLET} radius={[3,3,0,0]} barSize={28}/>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
                <div className="senda-table-wrap">
                  <table className="senda-table">
                    <thead><tr><th>Most engaging features</th><th>Avg engaged</th><th>Sessions</th></tr></thead>
                    <tbody>
                      {(eng.by_feature||[]).slice(0,12).map((f,i)=>(<tr key={i}><td style={{fontWeight:600}}>{ubFeat(f.feature)}</td><td>{ubSecs(f.avg_active_seconds)}</td><td>{ubNum(f.sessions)}</td></tr>))}
                      {(eng.by_feature||[]).length===0 && <tr><td colSpan={3} style={{textAlign:'center',color:'var(--muted)'}}>No data</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}

          {/* ── TRACKING COVERAGE ── */}
          {view==='coverage' && cov && (
            <>
              <div style={{marginBottom:14}}>
                <UbPills value={covPlatform} onChange={setCovPlatform} options={[
                  {id:'',label:'All platforms'},{id:'web',label:'Web'},{id:'android',label:'Android'},{id:'ios',label:'iOS'},
                ]}/>
              </div>
              <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:16}}>
                {[
                  { title:'Coverage', value:`${cov.coverage_pct}%`, desc:'eligible routes tracked', icon:Target, accent:(cov.coverage_pct>=80?GREEN:cov.coverage_pct>=50?AMBER:RED) },
                  { title:'Discovered', value:ubNum(cov.total_discovered), desc:'routes registered', icon:Globe, accent:BRAND },
                  { title:'Tracked', value:ubNum(cov.tracked), desc:'have activity', icon:Activity, accent:GREEN },
                  { title:'Untracked', value:ubNum(cov.untracked), desc:'eligible, no activity', icon:Eye, accent:AMBER },
                  { title:'Unclassified', value:ubNum(cov.unclassified), desc:'need review', icon:AlertTriangle, accent:(cov.unclassified>0?ORANGE:GREEN) },
                  { title:'Excluded', value:ubNum(cov.excluded), desc:'not counted', icon:Layers, accent:'#94a3b8' },
                ].map(c => <StatCard key={c.title} {...c}/>)}
              </div>

              <div className="senda-card" style={{padding:'16px 18px',marginBottom:16}}>
                <div style={{display:'flex',justifyContent:'space-between',fontSize:12,fontWeight:600,color:'#64748b',marginBottom:8}}>
                  <span>Tracking coverage of eligible routes</span><span>{cov.tracked}/{cov.eligible}</span>
                </div>
                <div style={{height:12,borderRadius:8,background:'#f1f5f9',overflow:'hidden'}}>
                  <div style={{height:'100%',width:`${cov.coverage_pct}%`,background:cov.coverage_pct>=80?GREEN:cov.coverage_pct>=50?AMBER:RED,transition:'width .4s'}}/>
                </div>
                {cov.unclassified>0 && <div style={{fontSize:12,color:ORANGE,marginTop:8,fontWeight:600}}>⚠ {cov.unclassified} route{cov.unclassified>1?'s':''} need classification — coverage is capped until they're reviewed.</div>}
              </div>

              {(cov.unclassified_routes||[]).length>0 && (
                <div className="senda-card" style={{marginBottom:16,overflow:'hidden'}}>
                  <div style={{padding:'14px 18px 2px'}}><SectionHeader title="Unclassified — review required" subtitle="Discovered routes with no feature assigned — classify them so nothing is hidden"/></div>
                  <div className="senda-table-wrap">
                    <table className="senda-table">
                      <thead><tr><th>Route</th><th>Platform</th><th>Name</th><th>Visits</th><th>First seen</th><th></th></tr></thead>
                      <tbody>
                        {cov.unclassified_routes.map((p,i)=>(
                          <tr key={i}>
                            <td style={{fontFamily:'monospace',fontSize:12,color:'#64748b'}}>{p.route}</td>
                            <td>{p.platform}</td>
                            <td>{p.name||'—'}</td>
                            <td>{ubNum(p.visit_count)}</td>
                            <td style={{color:'#64748b',fontSize:12,whiteSpace:'nowrap'}}>{ubWhen(p.first_discovered)}</td>
                            <td style={{textAlign:'right'}}><button className="senda-btn senda-btn-sm" onClick={()=>setClassifyRow(p)} style={{background:ORANGE,color:'#fff',border:'none'}}>Classify</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(cov.untracked_routes||[]).length>0 && (
                <div className="senda-card" style={{marginBottom:16,overflow:'hidden'}}>
                  <div style={{padding:'14px 18px 2px'}}><SectionHeader title="Zero-activity pages" subtitle="Classified routes with no visits yet in the registry — kept visible, never hidden"/></div>
                  <div className="senda-table-wrap">
                    <table className="senda-table">
                      <thead><tr><th>Route</th><th>Platform</th><th>Feature</th><th>Subfeature</th></tr></thead>
                      <tbody>
                        {cov.untracked_routes.slice(0,100).map((p,i)=>(
                          <tr key={i}><td style={{fontFamily:'monospace',fontSize:12,color:'#64748b'}}>{p.route}</td><td>{p.platform}</td><td>{ubFeat(p.feature)}</td><td style={{color:'#64748b'}}>{p.subfeature||'—'}</td></tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {(cov.excluded_routes||[]).length>0 && (
                <div className="senda-table-wrap">
                  <table className="senda-table">
                    <thead><tr><th>Excluded route</th><th>Platform</th><th>Reason</th></tr></thead>
                    <tbody>{cov.excluded_routes.map((p,i)=>(<tr key={i}><td style={{fontFamily:'monospace',fontSize:12,color:'#64748b'}}>{p.route}</td><td>{p.platform}</td><td style={{color:'#64748b'}}>{p.exclusion_reason||'—'}</td></tr>))}</tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* ── DEVICES ── */}
          {view==='devices' && dev && (
            <>
              <div style={{display:'grid',gap:12,gridTemplateColumns:isMobile?'1fr':'repeat(auto-fit,minmax(260px,1fr))',marginBottom:16}}>
                <UbBreakdownPie title="Platform" rows={dev.platform}/>
                <UbBreakdownPie title="Device type" rows={dev.device_category}/>
                <UbBreakdownPie title="Browser" rows={dev.browser}/>
                <UbBreakdownPie title="Operating system" rows={dev.os}/>
              </div>
              <div className="senda-card overview-chart-card" style={{padding:20}}>
                <SectionHeader title="Screen widths" subtitle="Sessions by viewport width (web)"/>
                <div className="chart-h-responsive" style={{height:chartH}}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={dev.screen_sizes||[]} margin={{top:4,right:8,left:0,bottom:0}}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                      <XAxis dataKey="key" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                      <YAxis tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} allowDecimals={false}/>
                      <Tooltip content={<ChartTooltip/>}/>
                      <Bar dataKey="sessions" name="Sessions" fill={CYAN} radius={[3,3,0,0]} barSize={28}/>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}

          {/* ── PERFORMANCE ── */}
          {view==='performance' && perf && (
            <>
              <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:16}}>
                {[
                  { title:'API Calls', value:ubNum(perf.api_total), desc:'measured', icon:Activity, accent:BRAND },
                  { title:'API Error Rate', value:ubPct(perf.api_error_rate), desc:`${ubNum(perf.api_failed)} failed`, icon:AlertTriangle, accent:(perf.api_error_rate>0.05?RED:GREEN) },
                  { title:'JS Errors', value:ubNum(perf.errors_total), desc:'client-side', icon:Zap, accent:(perf.errors_total>0?AMBER:GREEN) },
                  { title:'Slow Endpoints', value:ubNum((perf.slowest_endpoints||[]).length), desc:'tracked', icon:Clock, accent:VIOLET },
                ].map(c => <StatCard key={c.title} {...c}/>)}
              </div>

              <div style={{display:'grid',gap:12,gridTemplateColumns:isMobile?'1fr':'1fr 1fr',marginBottom:16}}>
                <div className="senda-table-wrap">
                  <table className="senda-table">
                    <thead><tr><th>Slowest endpoints</th><th>Avg</th><th>Samples</th><th>Failed</th></tr></thead>
                    <tbody>
                      {(perf.slowest_endpoints||[]).map((r,i)=>(
                        <tr key={i}><td style={{maxWidth:220,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={r.endpoint}>{r.endpoint}</td><td>{ubNum(r.avg_ms)} ms</td><td>{ubNum(r.samples)}</td><td>{ubNum(r.failed)}</td></tr>
                      ))}
                      {(perf.slowest_endpoints||[]).length===0 && <tr><td colSpan={4} style={{textAlign:'center',color:'var(--muted)'}}>No data</td></tr>}
                    </tbody>
                  </table>
                </div>
                <div className="senda-table-wrap">
                  <table className="senda-table">
                    <thead><tr><th>Slowest pages</th><th>Avg</th><th>Samples</th></tr></thead>
                    <tbody>
                      {(perf.slowest_pages||[]).map((r,i)=>(
                        <tr key={i}><td style={{maxWidth:220,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={r.path}>{r.path}</td><td>{ubNum(r.avg_ms)} ms</td><td>{ubNum(r.samples)}</td></tr>
                      ))}
                      {(perf.slowest_pages||[]).length===0 && <tr><td colSpan={3} style={{textAlign:'center',color:'var(--muted)'}}>No data</td></tr>}
                    </tbody>
                  </table>
                </div>
              </div>

              {(perf.errors_by_type||[]).length>0 && (
                <div className="senda-table-wrap">
                  <table className="senda-table">
                    <thead><tr><th>Error type</th><th>Count</th></tr></thead>
                    <tbody>{perf.errors_by_type.map((r,i)=>(<tr key={i}><td>{r.error_type}</td><td>{ubNum(r.count)}</td></tr>))}</tbody>
                  </table>
                </div>
              )}
            </>
          )}

          {/* ── LIVE ── */}
          {view==='live' && live && (
            <>
              <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:16}}>
                {[
                  { title:'Active Sessions', value:ubNum(live.active_sessions), desc:`last ${live.window_minutes||5} min`, icon:Activity, accent:GREEN },
                  { title:'Active Users', value:ubNum(live.active_users), desc:'signed-in', icon:Users, accent:BRAND },
                  { title:'Active Visitors', value:ubNum(live.active_visitors), desc:'incl. anonymous', icon:Globe, accent:CYAN },
                ].map(c => <StatCard key={c.title} {...c}/>)}
              </div>
              <div style={{fontSize:12,color:'#64748b',marginBottom:8,display:'flex',alignItems:'center',gap:6}}>
                <span style={{width:8,height:8,borderRadius:'50%',background:GREEN,display:'inline-block'}}/> Auto-refreshing every 15s
              </div>
              <div className="senda-table-wrap">
                <table className="senda-table">
                  <thead><tr><th>Who</th><th>Role</th><th>Device</th><th>On</th><th>Duration</th><th>Status</th></tr></thead>
                  <tbody>
                    {(live.sessions||[]).map(s=>(
                      <tr key={s.session_id}>
                        <td style={{fontWeight:600,maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={s.identity}>{s.identity}</td>
                        <td>{s.role}</td>
                        <td>{[s.platform, s.device, s.browser].filter(Boolean).join(' · ')||'—'}</td>
                        <td style={{maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={s.current_path}>{ubFeat(s.last_feature)}{s.current_path?` · ${s.current_path}`:''}</td>
                        <td>{ubSecs(s.duration_seconds)}</td>
                        <td>{(()=>{ const col = s.status==='online'?GREEN:s.status==='idle'?AMBER:s.status==='ended'?'#94a3b8':RED; return (<span style={{display:'inline-flex',alignItems:'center',gap:5,fontSize:12,fontWeight:600,color:col}}><span style={{width:7,height:7,borderRadius:'50%',background:col,display:'inline-block'}}/>{s.status}</span>); })()}</td>
                      </tr>
                    ))}
                    {(live.sessions||[]).length===0 && <tr><td colSpan={6} style={{textAlign:'center',color:'var(--muted)'}}>Nobody active right now</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}

      {pageDetail && <UbPageDrawer data={pageDetail} onClose={()=>setPageDetail(null)}/>}
      {journey && <UbJourneyDrawer data={journey} onClose={()=>setJourney(null)}/>}
      {classifyRow && <UbClassifyModal row={classifyRow} onClose={()=>setClassifyRow(null)} onSubmit={submitClassify}/>}
    </div>
  );
}

export default UserBehaviourTab;
