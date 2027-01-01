import React, { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AMBER, AppContext, BASE_URL, BRAND, Badge, CYAN, ChartTooltip, ErrorState, GREEN, LoadingState, ORANGE, RED, SectionHeader,
  adminFetch, getToken,
  useBreakpoint,
} from '../core';

// ─── Login Activity Tab ───────────────────────────────────────────────────────
// Recency filter chips for the user-last-logins table.
// Each chip maps cleanly to the documented endpoint params.
const RECENCY_FILTERS = [
  { id:'all',      label:'All',                params:{} },
  { id:'7d',       label:'Active · last 7 d',  params:{ inactive_days: 0 /* unused — handled client-side in summary */ }, summary:'active_last_7_days' },
  { id:'30d',      label:'Active · last 30 d', params:{}, summary:'active_last_30_days' },
  { id:'inactive', label:'Inactive · 30+ d',   params:{ inactive_days:30, order:'asc' }, summary:'inactive_30_days_or_more' },
  { id:'never',    label:'Never logged in',    params:{ never_logged_in:'true', order:'asc' }, summary:'never_logged_in' },
];

export function LoginActivityTab() {
  const { onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  // ── View toggle: "Recency" (one row per user) vs "Events" (per-attempt audit) ──
  const [view, setView] = useState('recency');

  // ── Recency view state (driven by /users/last-logins) ────────────────────
  const [recencyRows,    setRecencyRows]    = useState([]);
  const [recencySummary, setRecencySummary] = useState({});
  const [recencyMeta,    setRecencyMeta]    = useState({});
  const [recencyLoading, setRecencyLoading] = useState(true);
  const [recencyError,   setRecencyError]   = useState(null);
  const [search,         setSearch]         = useState('');
  const [recencyChip,    setRecencyChip]    = useState('all');
  const [statusFilter,   setStatusFilter]   = useState('all');
  const [roleFilter,     setRoleFilter]     = useState('all');
  const [sortField,      setSortField]      = useState('last_login_at');
  const [sortOrder,      setSortOrder]      = useState('desc');
  const [page,           setPage]           = useState(1);
  const PER = 25;

  // ── Events view state (driven by /auth/activity) ──────────────────────────
  const [evItems,    setEvItems]    = useState([]);
  const [evSummary,  setEvSummary]  = useState({});
  const [evMeta,     setEvMeta]     = useState({});
  const [dailyData,  setDailyData]  = useState([]);
  const [blockedIps, setBlockedIps] = useState([]);
  const [evLoading,  setEvLoading]  = useState(true);
  const [evError,    setEvError]    = useState(null);
  const [evFilter,   setEvFilter]   = useState('all');        // status
  const [evSearch,   setEvSearch]   = useState('');
  const [evSearchQ,  setEvSearchQ]  = useState('');           // debounced evSearch
  const [evDisposable, setEvDisposable] = useState('all');    // all | yes | no
  const [evRole,     setEvRole]     = useState('all');
  const [evBlocked,  setEvBlocked]  = useState('all');        // all | yes | no
  const [evDateFrom, setEvDateFrom] = useState('');
  const [evDateTo,   setEvDateTo]   = useState('');
  const [evIp,       setEvIp]       = useState('');
  const [evPage,     setEvPage]     = useState(1);
  const [showBlocked, setShowBlocked] = useState(false);
  const [evNotice,   setEvNotice]   = useState(null);         // { type:'ok'|'err', text }
  const [evBusy,     setEvBusy]     = useState(false);
  const EV_PER = 25;

  // ── Recency fetch ────────────────────────────────────────────────────────
  const fetchRecency = useCallback(() => {
    setRecencyLoading(true); setRecencyError(null);
    const qs = new URLSearchParams({
      page: String(page),
      limit: String(PER),
      sort: sortField,
      order: sortOrder,
    });
    if (search.trim())          qs.set('search', search.trim());
    if (statusFilter !== 'all') qs.set('status', statusFilter);
    if (roleFilter !== 'all')   qs.set('role', roleFilter);
    if (recencyChip === 'inactive') { qs.set('inactive_days', '30'); qs.set('order', 'asc'); }
    if (recencyChip === 'never')    { qs.set('never_logged_in', 'true'); qs.set('order', 'asc'); }
    if (recencyChip === '7d')       qs.set('inactive_days', '0');  // sentinel — backend-side ignored, sorts to recent first
    if (recencyChip === '30d')      qs.set('inactive_days', '0');

    adminFetch(`/users/last-logins?${qs}`, {}, onLogout)
      .then(res => {
        if (!res.success) {
          setRecencyError(res.error?.message || res.message || 'Failed to load login recency.');
          return;
        }
        let rows = res.data || [];
        // Active-7d / Active-30d are derived client-side because the docs only
        // give us `inactive_days` (i.e. >= N days). Apply them on the page.
        if (recencyChip === '7d' || recencyChip === '30d') {
          const cutoff = Date.now() - (recencyChip === '7d' ? 7 : 30) * 86400000;
          rows = rows.filter(r => r.last_login_at && new Date(r.last_login_at).getTime() >= cutoff);
        }
        setRecencyRows(rows);
        setRecencySummary(res.summary || {});
        setRecencyMeta(res.meta || {});
      })
      .catch(e => setRecencyError(e.message))
      .finally(() => setRecencyLoading(false));
  }, [onLogout, page, search, recencyChip, statusFilter, roleFilter, sortField, sortOrder]);

  useEffect(() => { fetchRecency(); }, [fetchRecency]);
  // Reset to page 1 whenever filters change.
  useEffect(() => { setPage(1); }, [search, recencyChip, statusFilter, roleFilter, sortField, sortOrder]);

  // ── Events fetch (audit trail) ───────────────────────────────────────────
  // Filters shared by the table query and the CSV export, so the file always
  // matches what the admin is looking at.
  const evFilterParams = useCallback(() => {
    const qs = new URLSearchParams();
    if (evSearchQ.trim())        qs.set('search', evSearchQ.trim());
    if (evFilter !== 'all')      qs.set('status', evFilter);
    if (evDisposable !== 'all')  qs.set('disposable', evDisposable);
    if (evRole !== 'all')        qs.set('role', evRole);
    if (evBlocked !== 'all')     qs.set('blocked', evBlocked);
    if (evDateFrom)              qs.set('date_from', evDateFrom);
    if (evDateTo)                qs.set('date_to', evDateTo);
    if (evIp.trim())             qs.set('ip', evIp.trim());
    return qs;
  }, [evSearchQ, evFilter, evDisposable, evRole, evBlocked, evDateFrom, evDateTo, evIp]);

  const fetchEvents = useCallback(() => {
    setEvLoading(true); setEvError(null);
    const qs = evFilterParams();
    qs.set('page', String(evPage));
    qs.set('limit', String(EV_PER));
    Promise.all([
      adminFetch(`/auth/activity?${qs}`, {}, onLogout),
      adminFetch('/auth/activity/daily?days=7', {}, onLogout),
      adminFetch('/auth/activity/blocked-ips', {}, onLogout),
    ]).then(([actRes, dailyRes, blockedRes]) => {
      if (actRes.success) {
        setEvItems(actRes.data || []);
        setEvSummary(actRes.summary || {});
        setEvMeta(actRes.meta || {});
      } else setEvError(actRes.error?.message || 'Failed to load activity.');
      if (dailyRes.success) setDailyData(dailyRes.data || []);
      if (blockedRes.success) setBlockedIps(blockedRes.data || []);
    }).catch(e => setEvError(e.message))
      .finally(() => setEvLoading(false));
  }, [onLogout, evFilterParams, evPage]);

  useEffect(() => { if (view === 'events') fetchEvents(); }, [view, fetchEvents]);

  // Debounce free-text search so we don't query on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setEvSearchQ(evSearch), 300);
    return () => clearTimeout(t);
  }, [evSearch]);
  // Any filter change returns to the first page.
  useEffect(() => { setEvPage(1); }, [evSearchQ, evFilter, evDisposable, evRole, evBlocked, evDateFrom, evDateTo, evIp]);

  const flash = (type, text) => {
    setEvNotice({ type, text });
    setTimeout(() => setEvNotice(n => (n && n.text === text ? null : n)), 5000);
  };

  // Authenticated CSV download of the *filtered* audit trail (server-side, up to 20k rows).
  const handleExportEvents = async () => {
    setEvBusy(true);
    try {
      const token = getToken();
      const res = await fetch(`${BASE_URL}/auth/activity/export?${evFilterParams()}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        credentials: 'include',
      });
      if (!res.ok) {
        let msg = 'Export failed.';
        try { msg = (await res.json()).error?.message || msg; } catch {}
        flash('err', msg);
        return;
      }
      const total = Number(res.headers.get('X-Total-Rows') || 0);
      const exported = Number(res.headers.get('X-Exported-Rows') || 0);
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `senda-login-audit-${new Date().toISOString().slice(0,10)}.csv`;
      document.body.appendChild(a); a.click(); document.body.removeChild(a);
      URL.revokeObjectURL(url);
      flash('ok', total > exported
        ? `Exported the newest ${exported.toLocaleString()} of ${total.toLocaleString()} rows — narrow the filters to get the rest.`
        : `Exported ${exported.toLocaleString()} rows.`);
    } catch (e) {
      flash('err', e.message || 'Export failed.');
    } finally {
      setEvBusy(false);
    }
  };

  // Security actions. Each confirms first because they take effect immediately.
  const runAction = async (path, options, okText) => {
    setEvBusy(true);
    try {
      const res = await adminFetch(path, options, onLogout);
      if (res.success) { flash('ok', res.data?.message || res.message || okText); fetchEvents(); }
      else flash('err', res.error?.message || 'Action failed.');
    } catch (e) {
      flash('err', e.message || 'Action failed.');
    } finally {
      setEvBusy(false);
    }
  };

  const handleBlockIp = (ip) => {
    const input = window.prompt(`Block ${ip} for how many days? (0 = permanent)`, '30');
    if (input === null) return;
    const days = Number(input.trim());
    if (!Number.isInteger(days) || days < 0) { flash('err', 'Enter a whole number of days (0 for permanent).'); return; }
    runAction('/auth/activity/block-ip', {
      method: 'POST',
      body: JSON.stringify({ ip, days, reason: 'Blocked from login activity review' }),
    }, `${ip} blocked.`);
  };

  const handleUnblockIp = (ip) => {
    if (!window.confirm(`Unblock ${ip}?`)) return;
    runAction(`/auth/activity/block-ip/${encodeURIComponent(ip)}`, { method: 'DELETE' }, `${ip} unblocked.`);
  };

  const handleToggleUser = (l) => {
    const suspend = l.user_status !== 'suspended';
    const verb = suspend ? 'Suspend' : 'Reactivate';
    if (!window.confirm(`${verb} account ${l.user_email}?`)) return;
    runAction('/auth/activity/block-user', {
      method: 'POST',
      body: JSON.stringify({ user_id: l.raw_user_id, email: l.user_email, action: suspend ? 'suspend' : 'activate' }),
    }, `${l.user_email} ${suspend ? 'suspended' : 'reactivated'}.`);
  };

  // ── CSV export of the current recency page ───────────────────────────────
  const handleDownloadCsv = () => {
    if (recencyRows.length === 0) return;
    const headers = ['User ID','Name','Email','Role','Status','Last Login (ISO)','Last Login (relative)','Has Ever Logged In','Joined'];
    const escape = (c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`;
    const lines = [headers.map(escape).join(',')];
    recencyRows.forEach(u => {
      lines.push([
        u.id || '',
        u.name || '',
        u.email || '',
        u.role || '',
        u.status || '',
        u.last_login_at || '',
        u.last_login_relative || '',
        u.has_ever_logged_in ? 'yes' : 'no',
        u.joined_at || '',
      ].map(escape).join(','));
    });
    const tag = recencyChip === 'all' ? 'all' : recencyChip.replace(/[^a-z0-9-]/gi, '');
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `user-last-logins-${tag}-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  // ── Filtered events list (client-side text/status filters) ───────────────
  // Filtering, paging and KPIs now come from the server (/auth/activity).
  const evSuccessRate = evSummary.total > 0 ? Number(evSummary.success_rate).toFixed(1) : '—';
  const evTotalPages  = evMeta.total_pages || 1;
  const evFiltersActive = !!(evSearchQ || evFilter !== 'all' || evDisposable !== 'all' || evRole !== 'all'
    || evBlocked !== 'all' || evDateFrom || evDateTo || evIp);
  const clearEvFilters = () => {
    setEvSearch(''); setEvSearchQ(''); setEvFilter('all'); setEvDisposable('all'); setEvRole('all');
    setEvBlocked('all'); setEvDateFrom(''); setEvDateTo(''); setEvIp('');
  };

  // ── Pagination derived from server meta ───────────────────────────────────
  const totalPages = recencyMeta.total_pages || 1;
  const safePage   = Math.min(page, totalPages);
  const total      = recencyMeta.total || 0;

  const pageBtn = (label, onClick, disabled) => (
    <button onClick={onClick} disabled={disabled} className="senda-btn senda-btn-sm senda-btn-ghost"
      style={{opacity: disabled ? .4 : 1, minWidth:32}}>
      {label}
    </button>
  );

  // Color a "never logged in" row red when account is older than 7 days (per docs tip #4).
  const isStaleNeverLogin = (u) =>
    !u.has_ever_logged_in && u.joined_at && (Date.now() - new Date(u.joined_at).getTime()) > 7*86400000;

  return (
    <div className="senda-fade-in">
      <div style={{marginBottom:18}}>
        <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Login Activity</h2>
        <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>Logins and failed sign-in attempts.</p>
      </div>

      {/* ── KPI strip — driven entirely by /users/last-logins `summary` ─── */}
      <div style={{display:'grid',gridTemplateColumns:`repeat(auto-fit,minmax(${isMobile?140:180}px,1fr))`,gap:12,marginBottom:18}}>
        {[
          { label:'Total Users',         value: recencySummary.total_users,             color: BRAND  },
          { label:'Ever Logged In',      value: recencySummary.ever_logged_in,          color: GREEN  },
          { label:'Never Logged In',     value: recencySummary.never_logged_in,         color: RED    },
          { label:'Active · Last 7 d',   value: recencySummary.active_last_7_days,      color: GREEN  },
          { label:'Active · Last 30 d',  value: recencySummary.active_last_30_days,     color: CYAN   },
          { label:'Inactive · 30+ d',    value: recencySummary.inactive_30_days_or_more,color: ORANGE },
        ].map(k => (
          <div key={k.label} className="senda-card" style={{padding:'14px 16px'}}>
            <div style={{fontSize:22,fontWeight:700,color:'#0f172a',letterSpacing:'-.4px',lineHeight:1}}>
              {k.value != null ? Number(k.value).toLocaleString() : '—'}
            </div>
            <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:5}}>{k.label}</div>
          </div>
        ))}
      </div>

      {/* ── View switcher ────────────────────────────────────────────────── */}
      <div style={{display:'flex',gap:6,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <span style={{fontSize:12,fontWeight:700,color:'#64748b',marginRight:4}}>View</span>
        {[
          { id:'recency', label:'User Recency',  desc:'one row per user' },
          { id:'events',  label:'Login Events',  desc:'audit trail' },
        ].map(v => {
          const isActive = view === v.id;
          return (
            <button key={v.id} onClick={() => setView(v.id)} className="senda-btn senda-btn-sm"
              style={{background: isActive ? BRAND : '#f1f5f9', color: isActive ? '#fff' : '#64748b', border:'none'}}
              title={v.desc}>
              {v.label}
            </button>
          );
        })}
        {view === 'recency' && (
          <button onClick={handleDownloadCsv} disabled={recencyRows.length === 0}
            style={{display:'inline-flex',alignItems:'center',gap:6,padding:'7px 12px',marginLeft:'auto',
              background: recencyRows.length === 0 ? '#f1f5f9' : BRAND, color: recencyRows.length === 0 ? '#94a3b8' : '#fff',
              border:'none',borderRadius:7,fontSize:12,fontWeight:700,cursor: recencyRows.length === 0 ? 'not-allowed' : 'pointer'}}>
            <Download size={13} strokeWidth={2.4}/>
            Download CSV ({recencyRows.length})
          </button>
        )}
      </div>

      {view === 'recency' ? (
        <>
          {/* Recency chips — match summary semantics so the active chip's number
              and the table content are always in agreement. */}
          <div style={{display:'flex',gap:6,marginBottom:10,flexWrap:'wrap',alignItems:'center'}}>
            <span style={{fontSize:12,fontWeight:700,color:'#64748b',marginRight:4}}>Recency</span>
            {RECENCY_FILTERS.map(f => {
              const isActive = recencyChip === f.id;
              const count    = f.summary ? recencySummary[f.summary] : recencySummary.total_users;
              return (
                <button key={f.id} onClick={() => setRecencyChip(f.id)} className="senda-btn senda-btn-sm"
                  style={{background: isActive ? BRAND : '#f1f5f9', color: isActive ? '#fff' : '#64748b', border:'none'}}>
                  {f.label}{count != null && <span style={{marginLeft:5,fontSize:12,fontWeight:700,
                    background: isActive ? 'rgba(255,255,255,.25)' : '#e2e8f0',
                    color: isActive ? '#fff' : '#94a3b8',
                    padding:'1px 6px',borderRadius:99}}>{count}</span>}
                </button>
              );
            })}
          </div>

          {/* Search + status + role + sort */}
          <div style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
            <input className="senda-input" placeholder="Search email or name…"
              value={search} onChange={e=>setSearch(e.target.value)}
              style={{width:isMobile?'100%':240,height:34,fontSize:12}}/>
            <select className="senda-input" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}
              style={{height:34,fontSize:12}}>
              <option value="all">All statuses</option>
              <option value="active">Active</option>
              <option value="suspended">Suspended</option>
            </select>
            <select className="senda-input" value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}
              style={{height:34,fontSize:12}}>
              <option value="all">All roles</option>
              <option value="user">User</option>
              <option value="partner">Partner</option>
              <option value="admin">Admin</option>
              <option value="super_admin">Super Admin</option>
            </select>
            <select className="senda-input" value={sortField} onChange={e=>setSortField(e.target.value)}
              style={{height:34,fontSize:12}}>
              <option value="last_login_at">Sort: Last Login</option>
              <option value="created_at">Sort: Joined</option>
              <option value="email">Sort: Email</option>
            </select>
            <button onClick={() => setSortOrder(o => o === 'desc' ? 'asc' : 'desc')}
              className="senda-btn senda-btn-sm senda-btn-ghost"
              title="Toggle sort order">
              {sortOrder === 'desc' ? '↓ Desc' : '↑ Asc'}
            </button>
            <span style={{fontSize:12,color:'#64748b',marginLeft:'auto'}}>{total} matching</span>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchRecency}
              style={{fontSize:12}}>↻ Refresh</button>
          </div>

          {/* Recency table */}
          {recencyLoading ? <LoadingState/> : recencyError ? <ErrorState message={recencyError} onRetry={fetchRecency}/> : (
            <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
              <div style={{overflowX:'auto'}}>
                <table className="senda-table" style={{minWidth:780}}>
                  <thead>
                    <tr>
                      <th>User ID</th><th>Name</th><th>Email</th><th>Role</th><th>Status</th>
                      <th>Last Login</th><th>Joined</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recencyRows.map(u => {
                      const stale = isStaleNeverLogin(u);
                      return (
                        <tr key={u.id} style={stale ? {background:'#fef2f2'} : undefined}
                          title={u.last_login_at ? new Date(u.last_login_at).toLocaleString() : 'Has never logged in'}>
                          <td style={{fontWeight:600,color:BRAND,fontSize:12}}>{u.id}</td>
                          <td style={{fontSize:12,fontWeight:600,color:'#0f172a',maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.name || '—'}</td>
                          <td style={{fontSize:12,color:'#64748b',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.email}</td>
                          <td><Badge status={u.role}/></td>
                          <td><Badge status={u.status}/></td>
                          <td style={{fontSize:12,color: u.has_ever_logged_in ? '#475569' : RED, fontWeight: u.has_ever_logged_in ? 500 : 700, whiteSpace:'nowrap'}}>
                            {u.last_login_relative || (u.has_ever_logged_in ? '—' : 'never')}
                          </td>
                          <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{u.joined_at ? new Date(u.joined_at).toLocaleDateString() : '—'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {recencyRows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No users match this filter.</div>}

              {/* Server-driven pagination */}
              {totalPages > 1 && (
                <div style={{padding:'12px 16px',borderTop:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:8}}>
                  <span style={{fontSize:12,color:'#64748b'}}>
                    Page {safePage} of {totalPages} · {total.toLocaleString()} users
                  </span>
                  <div style={{display:'flex',gap:4}}>
                    {pageBtn('«',      () => setPage(1),                              safePage === 1)}
                    {pageBtn('‹ Prev', () => setPage(p => Math.max(1, p - 1)),        safePage === 1)}
                    {pageBtn('Next ›', () => setPage(p => Math.min(totalPages, p+1)), safePage === totalPages)}
                    {pageBtn('»',      () => setPage(totalPages),                     safePage === totalPages)}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      ) : (
        <>
          {/* ── Events view (audit trail from /auth/activity) ─────────────── */}
          <div style={{display:'grid',gridTemplateColumns:bp==='mobile'?'1fr':'2fr 1fr',gap:16,marginBottom:18}}>
            <div className="senda-card" style={{padding:20}}>
              <SectionHeader title="Login Activity (Last 7 Days)" subtitle="Successful vs failed login attempts"/>
              <div style={{height:150}}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={dailyData} margin={{top:4,right:8,left:0,bottom:0}}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                    <XAxis dataKey="date" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                    <YAxis tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                    <Tooltip content={<ChartTooltip/>}/>
                    <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                    <Bar dataKey="success" name="Success" fill={GREEN} radius={[4,4,0,0]} barSize={14} isAnimationActive={false}/>
                    <Bar dataKey="failed"  name="Failed"  fill={RED}   radius={[4,4,0,0]} barSize={14} isAnimationActive={false}/>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="senda-card" style={{padding:20,display:'flex',flexDirection:'column',gap:12}}>
              <SectionHeader title="Auth Health" subtitle="From login event log"/>
              {[
                {l:'Total Attempts',     v:evSummary.total,                       c:BRAND},
                {l:'Successful',         v:evSummary.success,                     c:GREEN},
                {l:'Failed',             v:evSummary.failed,                      c:RED},
                {l:'Success Rate',       v:evSuccessRate === '—' ? '—' : `${evSuccessRate}%`, c:Number(evSuccessRate)>90?GREEN:AMBER},
                {l:'Disposable Emails',  v:evSummary.disposable_count,            c:AMBER},
                {l:'Unique IPs',         v:evSummary.unique_ips,                  c:BRAND},
                {l:'Blocked IPs',        v:evSummary.blocked_ips_count,           c:RED},
              ].map(x=>(
                <div key={x.l} style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'6px 0',borderBottom:'1px solid #f1f5f9'}}>
                  <span style={{fontSize:12,color:'#64748b'}}>{x.l}</span>
                  <span style={{fontSize:14,fontWeight:700,color:x.c}}>{x.v != null ? (typeof x.v === 'number' ? x.v.toLocaleString() : x.v) : '—'}</span>
                </div>
              ))}
            </div>
          </div>

          {/* ── Triage: noisiest IPs (24h) + most-used disposable domains ───── */}
          {((evSummary.top_failed_ips || []).length > 0 || (evSummary.top_disposable_domains || []).length > 0) && (
            <div style={{display:'grid',gridTemplateColumns:bp==='mobile'?'1fr':'1fr 1fr',gap:16,marginBottom:18}}>
              <div className="senda-card" style={{padding:20}}>
                <SectionHeader title="Top Failing IPs" subtitle="Last 24 hours — candidates to block"/>
                {(evSummary.top_failed_ips || []).length === 0 && <div style={{fontSize:12,color:'#64748b'}}>No failed attempts in the last 24 hours.</div>}
                {(evSummary.top_failed_ips || []).map(r => (
                  <div key={r.ip} style={{display:'flex',alignItems:'center',gap:10,padding:'7px 0',borderBottom:'1px solid #f1f5f9'}}>
                    <button onClick={()=>{ setEvIp(r.ip); }} title="Filter events to this IP"
                      style={{fontFamily:'monospace',fontSize:12,color:BRAND,background:'none',border:'none',cursor:'pointer',padding:0}}>{r.ip}</button>
                    <span style={{fontSize:12,color:'#64748b'}}>{r.failed} failed · {r.distinct_emails} email{r.distinct_emails === 1 ? '' : 's'}</span>
                    <span style={{marginLeft:'auto'}}>
                      {r.is_blocked
                        ? <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={evBusy} onClick={()=>handleUnblockIp(r.ip)} style={{fontSize:12}}>Unblock</button>
                        : <button className="senda-btn senda-btn-sm" disabled={evBusy} onClick={()=>handleBlockIp(r.ip)} style={{fontSize:12,background:RED,color:'#fff',border:'none'}}>Block</button>}
                    </span>
                  </div>
                ))}
              </div>
              <div className="senda-card" style={{padding:20}}>
                <SectionHeader title="Disposable Domains" subtitle="Most-used temporary email providers"/>
                {(evSummary.top_disposable_domains || []).length === 0 && <div style={{fontSize:12,color:'#64748b'}}>No disposable-domain activity recorded.</div>}
                {(evSummary.top_disposable_domains || []).map(d => (
                  <div key={d.domain} style={{display:'flex',alignItems:'center',gap:10,padding:'7px 0',borderBottom:'1px solid #f1f5f9'}}>
                    <button onClick={()=>{ setEvDisposable('yes'); setEvSearch(d.domain); }} title="Filter events to this domain"
                      style={{fontSize:12,color:'#b45309',background:'none',border:'none',cursor:'pointer',padding:0}}>{d.domain}</button>
                    <span style={{marginLeft:'auto',fontSize:12,fontWeight:700,color:'#0f172a'}}>{Number(d.count).toLocaleString()}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {evNotice && (
            <div role="status" style={{marginBottom:12,padding:'10px 14px',borderRadius:8,fontSize:12,fontWeight:600,
              background: evNotice.type === 'ok' ? '#ecfdf5' : '#fef2f2',
              color: evNotice.type === 'ok' ? '#047857' : '#b91c1c',
              border: `1px solid ${evNotice.type === 'ok' ? '#a7f3d0' : '#fecaca'}`}}>
              {evNotice.text}
            </div>
          )}

          <div style={{display:'flex',gap:10,marginBottom:10,flexWrap:'wrap',alignItems:'center'}}>
            <input className="senda-input" placeholder="Search email, domain, IP, device, reason..." value={evSearch}
              onChange={e=>setEvSearch(e.target.value)}
              style={{width:bp==='mobile'?'100%':280,height:38,fontSize:13}}/>
            <div style={{display:'flex',gap:4}}>
              {['all','success','failed'].map(f=>(
                <button key={f} className="senda-btn senda-btn-sm" onClick={()=>setEvFilter(f)}
                  style={{background:evFilter===f?BRAND:'#f1f5f9',color:evFilter===f?'#fff':'#64748b',border:'none'}}>
                  {f.charAt(0).toUpperCase()+f.slice(1)}
                </button>
              ))}
            </div>
            <span style={{fontSize:12,color:'#64748b',marginLeft:'auto'}}>{Number(evMeta.total || 0).toLocaleString()} events</span>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchEvents} style={{fontSize:12}}>↻ Refresh</button>
            <button onClick={handleExportEvents} disabled={evBusy || !evMeta.total}
              title="Download every event matching the current filters"
              style={{display:'inline-flex',alignItems:'center',gap:6,padding:'7px 12px',
                background: (evBusy || !evMeta.total) ? '#f1f5f9' : BRAND, color: (evBusy || !evMeta.total) ? '#94a3b8' : '#fff',
                border:'none',borderRadius:7,fontSize:12,fontWeight:700,cursor:(evBusy || !evMeta.total) ? 'not-allowed' : 'pointer'}}>
              <Download size={13} strokeWidth={2.4}/> Export CSV
            </button>
          </div>

          <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
            {[
              { label:'Email',   value:evDisposable, set:setEvDisposable, opts:[['all','All emails'],['yes','Disposable only'],['no','Standard only']] },
              { label:'Role',    value:evRole,       set:setEvRole,       opts:[['all','All roles'],['admin','Admin'],['partner','Partner'],['user','User']] },
              { label:'IP',      value:evBlocked,    set:setEvBlocked,    opts:[['all','Any IP'],['yes','Blocked IPs'],['no','Not blocked']] },
            ].map(f => (
              <select key={f.label} aria-label={f.label} className="senda-input" value={f.value} onChange={e=>f.set(e.target.value)}
                style={{height:34,fontSize:12,width:'auto'}}>
                {f.opts.map(([v,t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            ))}
            <input className="senda-input" placeholder="Exact IP" value={evIp} onChange={e=>setEvIp(e.target.value)}
              style={{width:130,height:34,fontSize:12,fontFamily:'monospace'}}/>
            <label style={{fontSize:12,color:'#64748b',display:'inline-flex',alignItems:'center',gap:5}}>From
              <input type="date" className="senda-input" value={evDateFrom} max={evDateTo || undefined} onChange={e=>setEvDateFrom(e.target.value)} style={{height:34,fontSize:12,width:'auto'}}/>
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'inline-flex',alignItems:'center',gap:5}}>To
              <input type="date" className="senda-input" value={evDateTo} min={evDateFrom || undefined} onChange={e=>setEvDateTo(e.target.value)} style={{height:34,fontSize:12,width:'auto'}}/>
            </label>
            {evFiltersActive && (
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={clearEvFilters} style={{fontSize:12}}>Clear filters</button>
            )}
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={()=>setShowBlocked(s=>!s)} style={{fontSize:12,marginLeft:'auto'}}>
              {showBlocked ? 'Hide' : 'Manage'} blocked IPs ({blockedIps.filter(b=>b.is_active !== false).length})
            </button>
          </div>

          {showBlocked && (
            <div className="senda-card" style={{padding:16,marginBottom:14}}>
              <SectionHeader title="Blocked IPs" subtitle="Blocked addresses are refused at login and recorded as failed attempts"/>
              {blockedIps.length === 0 && <div style={{fontSize:12,color:'#64748b'}}>No IPs are blocked.</div>}
              {blockedIps.map(b => (
                <div key={b.ip} style={{display:'flex',alignItems:'center',gap:12,padding:'7px 0',borderBottom:'1px solid #f1f5f9',flexWrap:'wrap'}}>
                  <span style={{fontFamily:'monospace',fontSize:12,fontWeight:600}}>{b.ip}</span>
                  <span style={{fontSize:12,color:'#64748b',flex:'1 1 200px'}}>{b.reason || '—'}</span>
                  <span style={{fontSize:12,color:'#64748b'}}>{b.expires_at ? `until ${new Date(b.expires_at).toLocaleDateString()}` : 'permanent'}</span>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={evBusy} onClick={()=>handleUnblockIp(b.ip)} style={{fontSize:12}}>Unblock</button>
                </div>
              ))}
            </div>
          )}

          {evLoading ? <LoadingState/> : evError ? <ErrorState message={evError} onRetry={fetchEvents}/> : (
            <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
              <div style={{overflowX:'auto'}}>
                <table className="senda-table" style={{minWidth:960}}>
                  <thead>
                    <tr><th>Log ID</th><th>Email</th><th>IP Address</th><th>Device</th><th>Role</th><th>Status</th><th>Reason</th><th>Time</th><th>Actions</th></tr>
                  </thead>
                  <tbody>
                    {evItems.map(l=>(
                      <tr key={l.id} style={l.is_disposable ? {background:'#fffbeb'} : undefined}>
                        <td style={{fontWeight:600,color:BRAND,fontSize:12}}>{l.id}</td>
                        <td style={{maxWidth:220,fontSize:12}}>
                          <div style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={l.user_email}>{l.user_email||l.user}</div>
                          {l.is_disposable && (
                            <span title={`${l.domain} is a disposable / temporary email provider`}
                              style={{display:'inline-block',marginTop:2,padding:'1px 6px',borderRadius:4,fontSize:12,fontWeight:700,letterSpacing:'.05em',background:'#fef3c7',color:'#92400e'}}>
                              DISPOSABLE · {l.domain}
                            </span>
                          )}
                          {l.user_status === 'suspended' && (
                            <span style={{display:'inline-block',marginTop:2,marginLeft:l.is_disposable?4:0,padding:'1px 6px',borderRadius:4,fontSize:12,fontWeight:700,letterSpacing:'.05em',background:'#fee2e2',color:'#991b1b'}}>SUSPENDED</span>
                          )}
                        </td>
                        <td style={{fontFamily:'monospace',fontSize:12,color:'#475569'}}>
                          {l.ip}
                          {l.is_ip_blocked && (
                            <span style={{marginLeft:6,padding:'1px 6px',borderRadius:4,fontSize:12,fontWeight:700,fontFamily:'inherit',background:'#fee2e2',color:'#991b1b'}}>BLOCKED</span>
                          )}
                        </td>
                        <td style={{fontSize:12,maxWidth:140,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{l.device}</td>
                        <td><Badge status={l.role}/></td>
                        <td><Badge status={l.status}/></td>
                        <td style={{fontSize:12,color:'#64748b',maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={l.reason}>{l.reason || '—'}</td>
                        <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}} title={l.time ? new Date(l.time).toLocaleString() : ''}>{l.time_relative || (l.time ? new Date(l.time).toLocaleString() : '—')}</td>
                        <td style={{whiteSpace:'nowrap'}}>
                          {l.is_ip_blocked
                            ? <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={evBusy} onClick={()=>handleUnblockIp(l.ip)} style={{fontSize:12}}>Unblock IP</button>
                            : <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={evBusy} onClick={()=>handleBlockIp(l.ip)} style={{fontSize:12,color:RED}}>Block IP</button>}
                          {l.raw_user_id && (
                            <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={evBusy} onClick={()=>handleToggleUser(l)}
                              style={{fontSize:12,marginLeft:4,color:l.user_status === 'suspended' ? GREEN : RED}}>
                              {l.user_status === 'suspended' ? 'Reactivate' : 'Suspend'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {evItems.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No activity records found.</div>}
              {evTotalPages > 1 && (
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'10px 14px',borderTop:'1px solid #f1f5f9'}}>
                  <span style={{fontSize:12,color:'#64748b'}}>Page {evPage} of {evTotalPages}</span>
                  <div style={{display:'flex',gap:6}}>
                    {pageBtn('← Prev', () => setEvPage(p => Math.max(1, p - 1)), evPage <= 1)}
                    {pageBtn('Next →', () => setEvPage(p => Math.min(evTotalPages, p + 1)), evPage >= evTotalPages)}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

export default LoginActivityTab;
