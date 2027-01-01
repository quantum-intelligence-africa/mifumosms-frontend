import React, { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, Download, Edit2, Key, Mail, MessageCircle, MessageSquare, RotateCcw, Send, Trash2, UserPlus, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import {
  AppContext, BASE_URL, BRAND, Badge, ErrorState, FIELD_LABEL, Field, GREEN, LoadingState, RED, Spinner, adminFetch, getToken,
  useBreakpoint,
} from '../core';

// ─── Users Management Tab ─────────────────────────────────────────────────────
// Full CRUD lives here for a super_admin: create, edit profile, change role,
// suspend/activate, grant/revoke IVR access, reset password, and soft-delete
// (+ restore from the "Deleted" filter) — mirrors what Django admin can do,
// gated per the role matrix in ../permissions.py (super_admin: everything
// including delete/role-change; admin: read/write profile+status+IVR only).
export function UsersTab() {
  const { showToast, onLogout, adminInfo } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isSuperAdmin = adminInfo?.role === 'super_admin';
  const [search, setSearch]       = useState('');
  const [filterRole, setFilterRole] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filter2fa, setFilter2fa] = useState('all');
  // Registration date: a month, or any from/to dates (YYYY-MM-DD). Picking a month fills both dates with its first and last day.
  const [joinedMonth, setJoinedMonth] = useState('');
  const [joinedFrom, setJoinedFrom]   = useState('');
  const [joinedTo, setJoinedTo]       = useState('');
  const [items, setItems]         = useState([]);
  const [meta, setMeta]           = useState({});
  const [page, setPage]           = useState(1);
  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [formModal, setFormModal] = useState(null); // null | 'create' | <user row> (edit)
  const [busyId, setBusyId]       = useState(null);
  const [selectedUser, setSelectedUser] = useState(null); // row whose full detail drawer is open
  const [selectedIds, setSelectedIds] = useState(() => new Set()); // users ticked for a batch message (may span pages)
  const [msgModal, setMsgModal] = useState(false);
  const PER = 15;

  // Selection helpers for the "message selected users" batch action.
  const pageIds = items.map(u => u.id);
  const allOnPageSelected = pageIds.length > 0 && pageIds.every(id => selectedIds.has(id));
  const toggleSelect = (id) => setSelectedIds(prev => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const toggleSelectAllPage = () => setSelectedIds(prev => {
    const next = new Set(prev);
    if (pageIds.every(id => next.has(id))) pageIds.forEach(id => next.delete(id));
    else pageIds.forEach(id => next.add(id));
    return next;
  });
  const clearSelection = () => setSelectedIds(new Set());

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page, limit: PER });
    if (filterRole !== 'all')   qs.set('role', filterRole);
    if (filterStatus !== 'all') qs.set('status', filterStatus);
    if (filter2fa !== 'all')    qs.set('two_factor', filter2fa);
    if (joinedFrom)             qs.set('joined_from', joinedFrom);
    if (joinedTo)               qs.set('joined_to', joinedTo);
    if (search.trim())          qs.set('search', search.trim());
    adminFetch(`/users?${qs}`, {}, onLogout)
      .then(res => {
        if (res.success) { setItems(res.data || []); setMeta(res.meta || {}); }
        else setError(res.error?.message || 'Failed to load users.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, filterRole, filterStatus, filter2fa, joinedFrom, joinedTo, search, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const total = meta.total || 0;
  const pages = meta.total_pages || 1;

  const pad2 = (n) => String(n).padStart(2, '0');
  const pickMonth = (value) => {
    setJoinedMonth(value); setPage(1);
    if (!value) { setJoinedFrom(''); setJoinedTo(''); return; }
    const [y, m] = value.split('-').map(Number);
    setJoinedFrom(`${y}-${pad2(m)}-01`);
    setJoinedTo(`${y}-${pad2(m)}-${pad2(new Date(y, m, 0).getDate())}`);
  };
  const pickDate = (which, value) => {
    setJoinedMonth(''); setPage(1);
    if (which === 'from') setJoinedFrom(value); else setJoinedTo(value);
  };
  const clearJoined = () => { setJoinedMonth(''); setJoinedFrom(''); setJoinedTo(''); setPage(1); };
  // Download the users the current filters select as a CSV file (the file needs the sign-in header, so it is fetched and saved, not opened as a link).
  const [exporting, setExporting] = useState(false);
  const exportCsv = async () => {
    setExporting(true);
    try {
      const qs = new URLSearchParams();
      if (filterRole !== 'all')   qs.set('role', filterRole);
      if (filterStatus !== 'all') qs.set('status', filterStatus);
      if (filter2fa !== 'all')    qs.set('two_factor', filter2fa);
      if (joinedFrom)             qs.set('joined_from', joinedFrom);
      if (joinedTo)               qs.set('joined_to', joinedTo);
      if (search.trim())          qs.set('search', search.trim());
      const token = getToken();
      const res = await fetch(`${BASE_URL}/api/admin/v1/users/export?${qs}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'include' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        showToast?.(body?.error?.message || (res.status === 403 ? 'Only a super admin can export users.' : 'Could not export the users.'), 'error');
        return;
      }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'senda-users.csv';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
      showToast?.(`Exported ${total} users.`, 'success');
    } catch {
      showToast?.('Could not export the users.', 'error');
    } finally {
      setExporting(false);
    }
  };
  const joinedActive = !!(joinedFrom || joinedTo);
  const dateField = { padding:'5px 8px', border:'1px solid #e2e8f0', borderRadius:8, fontSize:12.5, background:'#fff', color:'#334155' };

  // Admin-granted per-user IVR/SMS access (independent of tenant role/plan) —
  // optimistic toggle with rollback on failure, mirrors senda_voice_backend's
  // `ivr_access_enabled` column read through its shadow model.
  const toggleIvrAccess = (u) => {
    const next = !u.ivr_access_enabled;
    setItems(prev => prev.map(x => x.id === u.id ? { ...x, ivr_access_enabled: next } : x));
    adminFetch(`/users/${u.id}/ivr-access`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (!res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, ivr_access_enabled: !next } : x));
          showToast?.(res.error?.message || 'Failed to update IVR access.', 'error');
        }
      })
      .catch(() => {
        setItems(prev => prev.map(x => x.id === u.id ? { ...x, ivr_access_enabled: !next } : x));
        showToast?.('Failed to update IVR access.', 'error');
      });
  };

  const toggleSmsAccess = (u) => {
    const next = u.sms_access_enabled === false; // defaultOn: undefined/true reads as granted
    setItems(prev => prev.map(x => x.id === u.id ? { ...x, sms_access_enabled: next } : x));
    adminFetch(`/users/${u.id}/sms-access`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (!res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, sms_access_enabled: !next } : x));
          showToast?.(res.error?.message || 'Failed to update SMS access.', 'error');
        }
      })
      .catch(() => {
        setItems(prev => prev.map(x => x.id === u.id ? { ...x, sms_access_enabled: !next } : x));
        showToast?.('Failed to update SMS access.', 'error');
      });
  };

  // Team Inbox is off for every new account until staff switch it on here.
  const toggleInboxAccess = (u) => {
    const next = u.team_inbox_access_enabled !== true;
    setItems(prev => prev.map(x => x.id === u.id ? { ...x, team_inbox_access_enabled: next } : x));
    adminFetch(`/users/${u.id}/team-inbox-access`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (!res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, team_inbox_access_enabled: !next } : x));
          showToast?.(res.error?.message || 'Failed to update Team Inbox access.', 'error');
        }
      })
      .catch(() => {
        setItems(prev => prev.map(x => x.id === u.id ? { ...x, team_inbox_access_enabled: !next } : x));
        showToast?.('Failed to update Team Inbox access.', 'error');
      });
  };

  const toggleStatus = (u) => {
    const next = u.status === 'active' ? 'suspended' : 'active';
    if (next === 'suspended' && !window.confirm(`Suspend ${u.name}? They will be signed out immediately.`)) return;
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) }, onLogout)
      .then(res => {
        if (res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, status: next } : x));
          showToast?.(next === 'active' ? `${u.name} reactivated.` : `${u.name} suspended.`, 'success');
        } else {
          showToast?.(res.error?.message || 'Failed to update status.', 'error');
        }
      })
      .catch(() => showToast?.('Failed to update status.', 'error'))
      .finally(() => setBusyId(null));
  };

  const changeRole = (u, role) => {
    if (role === u.role) return;
    if (!window.confirm(`Change ${u.name}'s role to "${role.replace('_', ' ')}"?`)) return;
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }, onLogout)
      .then(res => {
        if (res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, role } : x));
          showToast?.(`${u.name} is now ${role.replace('_', ' ')}.`, 'success');
        } else {
          showToast?.(res.error?.message || 'Failed to update role.', 'error');
        }
      })
      .catch(() => showToast?.('Failed to update role.', 'error'))
      .finally(() => setBusyId(null));
  };

  const deleteUser = (u) => {
    if (!window.confirm(`Move ${u.name} to trash? They'll be signed out and unable to log in. This can be undone from the Trash filter.`)) return;
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/delete`, { method: 'DELETE' }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(`${u.name} moved to trash.`, 'success'); fetchData(); }
        else showToast?.(res.error?.message || 'Failed to delete user.', 'error');
      })
      .catch(() => showToast?.('Failed to delete user.', 'error'))
      .finally(() => setBusyId(null));
  };

  const restoreUser = (u) => {
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/restore`, { method: 'PATCH' }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(`${u.name} restored.`, 'success'); fetchData(); }
        else showToast?.(res.error?.message || 'Failed to restore user.', 'error');
      })
      .catch(() => showToast?.('Failed to restore user.', 'error'))
      .finally(() => setBusyId(null));
  };

  const resetPassword = (u) => {
    const pwd = window.prompt(`Set a new password for ${u.name} (min 8 characters). Their current password stops working immediately.\n\nLeave blank to auto-generate one instead.`);
    if (pwd === null) return;
    if (pwd && pwd.length < 8) { showToast?.('Password must be at least 8 characters.', 'error'); return; }
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/reset-password`, { method: 'POST', body: JSON.stringify(pwd ? { password: pwd } : {}) }, onLogout)
      .then(res => {
        if (res.success && res.data?.password) {
          window.prompt(`New password for ${u.name} — copy it now, it won't be shown again:`, res.data.password);
        } else if (res.success) {
          showToast?.('Password updated.', 'success');
        } else {
          showToast?.(res.error?.message || 'Failed to reset password.', 'error');
        }
      })
      .catch(() => showToast?.('Failed to reset password.', 'error'))
      .finally(() => setBusyId(null));
  };

  // Two-factor sign-in (email code) for one user. The server refuses to enable it when the user's email is not verified.
  const toggleTwoFactor = (u) => {
    const next = !u.two_factor_enabled;
    if (!next && !window.confirm(`Turn off two-factor sign-in for ${u.name}? They will log in with their password only.`)) return;
    if (next && !window.confirm(`Turn on two-factor sign-in for ${u.name}? A code will be emailed to ${u.email} every time they log in.`)) return;
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/two-factor`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, two_factor_enabled: next } : x));
          showToast?.(next ? `Two-factor turned on for ${u.name}.` : `Two-factor turned off for ${u.name}.`, 'success');
        } else {
          showToast?.(res.error?.message || 'Could not change two-factor.', 'error');
        }
      })
      .catch(() => showToast?.('Could not change two-factor.', 'error'))
      .finally(() => setBusyId(null));
  };

  // An administrator can vouch for a user's email address (for example after confirming it by phone).
  const verifyEmail = (u) => {
    if (!window.confirm(`Mark ${u.email} as verified for ${u.name}?`)) return;
    setBusyId(u.id);
    adminFetch(`/users/${u.id}/profile`, { method: 'PATCH', body: JSON.stringify({ is_verified: true }) }, onLogout)
      .then(res => {
        if (res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, is_verified: true } : x));
          showToast?.(`${u.email} marked as verified.`, 'success');
        } else {
          showToast?.(res.error?.message || 'Could not verify the email.', 'error');
        }
      })
      .catch(() => showToast?.('Could not verify the email.', 'error'))
      .finally(() => setBusyId(null));
  };

  const iconBtn = { border:'none', background:'#f1f5f9', borderRadius:8, width:28, height:28, display:'inline-flex', alignItems:'center', justifyContent:'center', cursor:'pointer', color:'#64748b' };

  return (
    <div className="senda-fade-in">
      <div style={{display:'flex',gap:10,marginBottom:16,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search by name, email..." value={search}
          onChange={e=>{setSearch(e.target.value);setPage(1);}} style={{width:bp==='mobile'?'100%':260,height:38,fontSize:13}}/>
        <div style={{display:'flex',gap:4}}>
          {['all','admin','partner','user'].map(f=>(
            <button key={f} className="senda-btn senda-btn-sm" onClick={()=>{setFilterRole(f);setPage(1);}}
              style={{background:filterRole===f?BRAND:'#f1f5f9',color:filterRole===f?'#fff':'#64748b',border:'none'}}>
              {f.charAt(0).toUpperCase()+f.slice(1)}
            </button>
          ))}
        </div>
        <div style={{display:'flex',gap:4}}>
          {['all','active','suspended','deleted'].map(f=>(
            <button key={f} className="senda-btn senda-btn-sm" onClick={()=>{setFilterStatus(f);setPage(1);}}
              style={{background:filterStatus===f?(f==='suspended'||f==='deleted'?RED:f==='active'?GREEN:BRAND):'#f1f5f9',color:filterStatus===f?'#fff':'#64748b',border:'none'}}>
              {f==='deleted' ? <><Trash2 size={12} strokeWidth={2.3}/> Trash</> : f.charAt(0).toUpperCase()+f.slice(1)}
            </button>
          ))}
        </div>
        <div style={{display:'flex',gap:4,alignItems:'center'}} title="Two-factor sign-in">
          <span style={{fontSize:12,fontWeight:700,color:'#64748b'}}>2FA</span>
          {['all','enabled','disabled'].map(f=>(
            <button key={f} className="senda-btn senda-btn-sm" onClick={()=>{setFilter2fa(f);setPage(1);}}
              style={{background:filter2fa===f?(f==='enabled'?GREEN:BRAND):'#f1f5f9',color:filter2fa===f?'#fff':'#64748b',border:'none'}}>
              {f.charAt(0).toUpperCase()+f.slice(1)}
            </button>
          ))}
        </div>
        <div style={{display:'flex',gap:6,alignItems:'center',flexWrap:'wrap'}} title="Filter by the date people registered">
          <span style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Registered</span>
          <input type="month" aria-label="Registered in month" value={joinedMonth} onChange={e=>pickMonth(e.target.value)} style={dateField}/>
          <span style={{fontSize:12,color:'#64748b'}}>or</span>
          <input type="date" aria-label="Registered from" value={joinedFrom} max={joinedTo || undefined} onChange={e=>pickDate('from', e.target.value)} style={dateField}/>
          <span style={{fontSize:12,color:'#64748b'}}>to</span>
          <input type="date" aria-label="Registered to" value={joinedTo} min={joinedFrom || undefined} onChange={e=>pickDate('to', e.target.value)} style={dateField}/>
          {joinedActive && (
            <button className="senda-btn senda-btn-sm" onClick={clearJoined} style={{background:'#fee2e2',color:'#dc2626',border:'none'}}>Clear</button>
          )}
        </div>
        <span style={{fontSize:12,color:'#64748b',marginLeft: isSuperAdmin ? 0 : 'auto'}}>{total} users{joinedActive ? ' registered in this period' : ''}</span>
        {selectedIds.size > 0 && (
          <div style={{display:'flex',alignItems:'center',gap:8,marginLeft:12,background:'#eff6ff',border:'1px solid #bfdbfe',borderRadius:10,padding:'4px 6px 4px 12px'}}>
            <span style={{fontSize:12,fontWeight:700,color:BRAND}}>{selectedIds.size} selected</span>
            <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={()=>setMsgModal(true)}>
              <Send size={13} strokeWidth={2.4}/> Message
            </button>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={clearSelection} title="Clear selection">Clear</button>
          </div>
        )}
        {isSuperAdmin && (
          <div style={{marginLeft:'auto',display:'flex',gap:8}}>
            <button className="senda-btn senda-btn-sm" disabled={exporting || total === 0} onClick={exportCsv}
              title="Download the users shown by the current filters as a CSV file"
              style={{background:'#f1f5f9',color:'#334155',border:'none',opacity:(exporting || total === 0)?.6:1}}>
              <Download size={14} strokeWidth={2.3}/> {exporting ? 'Exporting…' : 'Export CSV'}
            </button>
            <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={()=>setFormModal('create')}>
              <UserPlus size={14} strokeWidth={2.3}/> Add user
            </button>
          </div>
        )}
      </div>
      {filterStatus==='deleted' && (
        <div style={{display:'flex',alignItems:'center',gap:10,background:'#fef2f2',border:'1px solid #fecaca',color:'#991b1b',borderRadius:10,padding:'10px 14px',fontSize:13,marginBottom:14}}>
          <Trash2 size={16} strokeWidth={2.2}/>
          <span><b>Trash</b> — deleted users. They cannot sign in. Use the restore button on a row to bring a user back.</span>
        </div>
      )}

      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1180}}>
              <thead>
                <tr><th style={{width:34,textAlign:'center'}}><input type="checkbox" aria-label="Select all users on this page" checked={allOnPageSelected} onChange={toggleSelectAllPage} style={{cursor:'pointer'}}/></th><th>ID</th><th>Name</th><th>Email</th><th>Phone</th><th>Role</th><th>SMS Sent</th><th>Balance (TZS)</th><th>Status</th><th>SMS Access</th><th>IVR Access</th><th>Team Inbox</th><th>2FA</th><th>Joined</th><th>Actions</th></tr>
              </thead>
              <tbody>
                {items.map(u=>{
                  const busy = busyId === u.id;
                  const trashed = !!u.is_deleted;
                  return (
                  <tr key={u.id} style={trashed ? {opacity:.55} : (selectedIds.has(u.id) ? {background:'#f5f9ff'} : undefined)}>
                    <td style={{textAlign:'center'}}>
                      <input type="checkbox" aria-label={`Select ${u.name}`} checked={selectedIds.has(u.id)} onChange={()=>toggleSelect(u.id)} style={{cursor:'pointer'}}/>
                    </td>
                    <td
                      style={{fontWeight:600,color:BRAND,fontSize:12,cursor:'pointer',textDecoration:'underline',textDecorationStyle:'dotted',textUnderlineOffset:3}}
                      title="Click to view full details"
                      onClick={()=>setSelectedUser(u)}
                    >{u.id}</td>
                    <td
                      style={{fontWeight:600,color:'#0f172a',cursor:'pointer',textDecoration:'underline',textDecorationStyle:'dotted',textUnderlineOffset:3}}
                      title="Click to view full details"
                      onClick={()=>setSelectedUser(u)}
                    >{u.name}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>
                      {u.email}
                      {!trashed && (u.is_verified
                        ? <span title="Email verified" style={{marginLeft:6,fontSize:12,fontWeight:700,color:'#065f46',background:'#d1fae5',borderRadius:99,padding:'1px 7px'}}>Verified</span>
                        : <button onClick={()=>verifyEmail(u)} disabled={busy} title="Click to mark this email as verified"
                            style={{marginLeft:6,fontSize:12,fontWeight:700,color:'#b45309',background:'#fef3c7',border:'none',borderRadius:99,padding:'1px 7px',cursor:'pointer'}}>Unverified · Verify</button>)}
                    </td>
                    <td style={{fontFamily:'monospace',fontSize:12}}>{u.phone}</td>
                    <td>
                      {isSuperAdmin && !trashed ? (
                        <select value={u.role} disabled={busy} onChange={e=>changeRole(u, e.target.value)}
                          style={{fontSize:12,fontWeight:700,padding:'4px 6px',borderRadius:8,border:'1px solid #e2e8f0',background:'#fff',color:'#0f172a',cursor:'pointer'}}>
                          <option value="user">User</option>
                          <option value="partner">Partner</option>
                          <option value="admin">Admin</option>
                          <option value="super_admin">Super Admin</option>
                        </select>
                      ) : <Badge status={u.role}/>}
                    </td>
                    <td style={{fontWeight:600}}>{(u.sms_sent||0).toLocaleString()}</td>
                    <td style={{fontWeight:600,color:GREEN}}>{(u.balance||0).toLocaleString()}</td>
                    <td>
                      {trashed ? <Badge status="deleted"/> : (
                        <button onClick={()=>toggleStatus(u)} disabled={busy}
                          title={u.status==='active' ? 'Click to suspend' : 'Click to reactivate'}
                          style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:99,
                            border:'none',cursor:busy?'default':'pointer',fontSize:12,fontWeight:700,opacity:busy?.6:1,
                            background:u.status==='active'?'#d1fae5':'#fee2e2',
                            color:u.status==='active'?'#065f46':'#dc2626'}}>
                          <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
                          {u.status==='active' ? 'Active' : 'Suspended'}
                        </button>
                      )}
                    </td>
                    <td>
                      <button
                        onClick={()=>toggleSmsAccess(u)}
                        disabled={trashed}
                        title={u.sms_access_enabled !== false ? 'Click to revoke SMS/messaging access' : 'Click to grant SMS/messaging access'}
                        style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:99,
                          border:'none',cursor:trashed?'default':'pointer',fontSize:12,fontWeight:700,opacity:trashed?.5:1,
                          background:u.sms_access_enabled!==false?'#d1fae5':'#f1f5f9',
                          color:u.sms_access_enabled!==false?'#065f46':'#64748b'}}>
                        <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
                        {u.sms_access_enabled !== false ? 'Granted' : 'Off'}
                      </button>
                    </td>
                    <td>
                      <button
                        onClick={()=>toggleIvrAccess(u)}
                        disabled={trashed}
                        title={u.ivr_access_enabled ? 'Click to revoke Voice/IVR flow access' : 'Click to grant Voice/IVR flow access'}
                        style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:99,
                          border:'none',cursor:trashed?'default':'pointer',fontSize:12,fontWeight:700,opacity:trashed?.5:1,
                          background:u.ivr_access_enabled?'#d1fae5':'#f1f5f9',
                          color:u.ivr_access_enabled?'#065f46':'#64748b'}}>
                        <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
                        {u.ivr_access_enabled ? 'Granted' : 'Off'}
                      </button>
                    </td>
                    <td>
                      <button
                        onClick={()=>toggleInboxAccess(u)}
                        disabled={trashed}
                        title={u.team_inbox_access_enabled ? 'Click to revoke Team Inbox access' : 'Click to grant Team Inbox access'}
                        style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:99,
                          border:'none',cursor:trashed?'default':'pointer',fontSize:12,fontWeight:700,opacity:trashed?.5:1,
                          background:u.team_inbox_access_enabled?'#d1fae5':'#f1f5f9',
                          color:u.team_inbox_access_enabled?'#065f46':'#64748b'}}>
                        <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
                        {u.team_inbox_access_enabled ? 'Granted' : 'Off'}
                      </button>
                    </td>
                    <td>
                      <button
                        onClick={()=>toggleTwoFactor(u)}
                        disabled={trashed || busy}
                        title={u.two_factor_enabled ? 'Email code required at login. Click to turn off' : (u.is_verified ? 'Click to require an email code at login' : 'Email not verified: cannot turn on')}
                        style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:99,
                          border:'none',cursor:trashed||busy?'default':'pointer',fontSize:12,fontWeight:700,opacity:trashed?.5:1,
                          background:u.two_factor_enabled?'#d1fae5':'#f1f5f9',
                          color:u.two_factor_enabled?'#065f46':'#64748b'}}>
                        <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
                        {u.two_factor_enabled ? 'On' : 'Off'}
                      </button>
                    </td>
                    <td style={{fontSize:12,color:'#64748b'}}>{u.joined_at ? new Date(u.joined_at).toLocaleDateString() : '—'}</td>
                    <td>
                      <div style={{display:'flex',gap:5}}>
                        {trashed ? (
                          isSuperAdmin && (
                            <button style={iconBtn} disabled={busy} onClick={()=>restoreUser(u)} title="Restore user">
                              <RotateCcw size={13} strokeWidth={2.2}/>
                            </button>
                          )
                        ) : (
                          <>
                            <button style={iconBtn} disabled={busy} onClick={()=>setFormModal(u)} title="Edit user">
                              <Edit2 size={13} strokeWidth={2.2}/>
                            </button>
                            {isSuperAdmin && (
                              <>
                                <button style={iconBtn} disabled={busy} onClick={()=>resetPassword(u)} title="Reset password">
                                  <Key size={13} strokeWidth={2.2}/>
                                </button>
                                <button style={{...iconBtn,background:'#fee2e2',color:'#dc2626'}} disabled={busy} onClick={()=>deleteUser(u)} title="Delete user">
                                  <Trash2 size={13} strokeWidth={2.2}/>
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {items.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No users found.</div>}
          {/* Pagination */}
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
            <span style={{fontSize:12,color:'#64748b'}}>Page {page} of {pages} · {total} total</span>
            <div style={{display:'flex',gap:4}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page===1} onClick={()=>setPage(p=>p-1)} style={{opacity:page===1?.4:1}}>← Prev</button>
              {Array.from({length:Math.min(pages,7)},(_,i)=>i+1).map(p=>(
                <button key={p} className="senda-btn senda-btn-sm" onClick={()=>setPage(p)}
                  style={{background:p===page?BRAND:'#f1f5f9',color:p===page?'#fff':'#64748b',border:'none',minWidth:30}}>
                  {p}
                </button>
              ))}
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page>=pages} onClick={()=>setPage(p=>p+1)} style={{opacity:page>=pages?.4:1}}>Next →</button>
            </div>
          </div>
        </div>
      )}

      {formModal && (
        <UserFormModal
          user={formModal === 'create' ? null : formModal}
          onClose={()=>setFormModal(null)}
          onSaved={fetchData}
        />
      )}

      {selectedUser && (
        <UserDetailView
          user={selectedUser}
          onClose={()=>setSelectedUser(null)}
          onChanged={fetchData}
          isSuperAdmin={isSuperAdmin}
        />
      )}

      {msgModal && (
        <UserMessageModal
          userIds={Array.from(selectedIds)}
          onClose={()=>setMsgModal(false)}
          onSent={()=>{ setMsgModal(false); clearSelection(); }}
        />
      )}
    </div>
  );
}

// Compose and send a message to the users ticked in UsersTab, over any mix of
// Email / SMS / WhatsApp. Posts /users/message, which fans each channel out to
// the matching send path on the backend. See senda_admin/views/users_message.py.
function UserMessageModal({ userIds, onClose, onSent }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [channels, setChannels] = useState({ email: true, sms: false, whatsapp: false });
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const count = userIds.length;
  const picked = Object.keys(channels).filter(c => channels[c]);
  const toggle = (c) => setChannels(prev => ({ ...prev, [c]: !prev[c] }));

  const send = async () => {
    if (!picked.length) { showToast?.('Choose at least one channel.', 'error'); return; }
    if (!message.trim()) { showToast?.('Write a message first.', 'error'); return; }
    if (channels.email && !subject.trim()) { showToast?.('Email needs a subject.', 'error'); return; }
    setSending(true);
    try {
      const res = await adminFetch('/users/message', {
        method: 'POST',
        body: JSON.stringify({ user_ids: userIds, channels: picked, subject: subject.trim(), message: message.trim() }),
      }, onLogout);
      if (!res.success) { showToast?.(res.error?.message || 'Could not send the message.', 'error'); return; }
      const ch = res.data?.channels || {};
      const parts = [];
      if (ch.email)    parts.push(`Email: ${ch.email.queued} queued${ch.email.skipped_no_email ? `, ${ch.email.skipped_no_email} had no email` : ''}`);
      if (ch.sms)      parts.push(`SMS: ${ch.sms.queued} queued${ch.sms.skipped_no_phone ? `, ${ch.sms.skipped_no_phone} had no phone` : ''}`);
      if (ch.whatsapp) parts.push(`WhatsApp: ${ch.whatsapp.sent} sent, ${ch.whatsapp.failed} failed`);
      showToast?.(parts.join(' · ') || 'Message dispatched.', 'success');
      onSent?.();
    } catch (e) {
      showToast?.(e.message || 'Could not send the message.', 'error');
    } finally {
      setSending(false);
    }
  };

  const chanBtn = (key, label, Icon) => (
    <button type="button" onClick={()=>toggle(key)}
      style={{display:'inline-flex',alignItems:'center',gap:7,padding:'8px 14px',borderRadius:10,fontSize:13,fontWeight:700,cursor:'pointer',
        border:`1.5px solid ${channels[key] ? BRAND : '#e2e8f0'}`,
        background:channels[key] ? '#eff6ff' : '#fff',
        color:channels[key] ? BRAND : '#64748b'}}>
      <Icon size={15} strokeWidth={2.3}/> {label}
    </button>
  );

  return (
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',alignItems:'center',justifyContent:'center',zIndex:1000,padding:16}}>
      <div onClick={e=>e.stopPropagation()} className="senda-card" style={{width:'100%',maxWidth:520,background:'#fff',borderRadius:12,padding:22,maxHeight:'90vh',overflowY:'auto'}}>
        <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:12,marginBottom:4}}>
          <div>
            <h3 style={{margin:0,fontSize:17,fontWeight:700,color:'#0f172a'}}>Message {count} user{count===1?'':'s'}</h3>
            <p style={{margin:'4px 0 0',fontSize:12.5,color:'#64748b'}}>Choose the channel(s) and write your message.</p>
          </div>
          <button onClick={onClose} style={{background:'none',border:'none',cursor:'pointer',color:'#64748b',fontSize:20,lineHeight:1}}>×</button>
        </div>

        <div style={{display:'flex',gap:8,flexWrap:'wrap',margin:'16px 0 6px'}}>
          {chanBtn('email','Email', Mail)}
          {chanBtn('sms','SMS', MessageSquare)}
          {chanBtn('whatsapp','WhatsApp', MessageCircle)}
        </div>

        {channels.email && (
          <div style={{marginTop:12}}>
            <label style={{display:'block',fontSize:12,fontWeight:700,color:'#334155',marginBottom:5}}>Email subject</label>
            <input value={subject} onChange={e=>setSubject(e.target.value)} placeholder="e.g. An update from SENDA"
              style={{width:'100%',padding:'9px 11px',border:'1px solid #e2e8f0',borderRadius:9,fontSize:13.5,color:'#0f172a',boxSizing:'border-box'}}/>
          </div>
        )}

        <div style={{marginTop:12}}>
          <label style={{display:'block',fontSize:12,fontWeight:700,color:'#334155',marginBottom:5}}>Message</label>
          <textarea value={message} onChange={e=>setMessage(e.target.value)} rows={5} placeholder="Write the message your selected users will receive…"
            style={{width:'100%',padding:'10px 11px',border:'1px solid #e2e8f0',borderRadius:9,fontSize:13.5,color:'#0f172a',resize:'vertical',boxSizing:'border-box',fontFamily:'inherit'}}/>
          {channels.sms && <p style={{margin:'6px 0 0',fontSize:12,color:'#64748b'}}>SMS is sent under the platform sender and only reaches users with a phone number.</p>}
          {channels.whatsapp && <p style={{margin:'4px 0 0',fontSize:12,color:'#b45309'}}>WhatsApp only reaches users with an open 24-hour session; others are reported as failed.</p>}
        </div>

        <div style={{display:'flex',justifyContent:'flex-end',gap:8,marginTop:18}}>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={onClose} disabled={sending}>Cancel</button>
          <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={send} disabled={sending || !picked.length}>
            <Send size={13} strokeWidth={2.4}/> {sending ? 'Sending…' : `Send to ${count}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// Shared create/edit form for UsersTab — POSTs /users/create (super_admin
// only; the "+ Add user" entry point) or PATCHes /users/:id/profile (name,
// email, phone). Role/status/IVR are changed inline in the table instead,
// since those need a confirm step and shouldn't block saving a name typo.
function UserFormModal({ user, onClose, onSaved }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const editing = !!user;
  const [fullName, setFullName] = useState(user?.name || '');
  const [email, setEmail]       = useState(user?.email || '');
  const [phone, setPhone]       = useState(user?.phone || '');
  const [role, setRole]         = useState('user');
  const [password, setPassword] = useState('');
  const [saving, setSaving]     = useState(false);
  const [emailVerified, setEmailVerified] = useState(!!user?.is_verified);
  const [timezone, setTimezone] = useState(user?.timezone || 'UTC');
  const [mustChange, setMustChange] = useState(!!user?.must_change_password);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [onClose]);

  const submit = async () => {
    if (!fullName.trim() || !email.trim()) {
      showToast('Name and email are required', 'error');
      return;
    }
    const [first_name, ...rest] = fullName.trim().split(/\s+/);
    const last_name = rest.join(' ');

    setSaving(true);
    try {
      if (editing) {
        const res = await adminFetch(`/users/${user.id}/profile`, {
          method: 'PATCH',
          body: JSON.stringify({ first_name, last_name, email: email.trim(), phone_number: phone.trim(), is_verified: emailVerified, timezone: timezone.trim() || 'UTC', must_change_password: mustChange }),
        }, onLogout);
        if (res.success) {
          showToast(`${fullName.trim()} updated.`, 'success');
          onSaved && onSaved(); onClose();
        } else {
          showToast(res.error?.message || 'Failed to update user.', 'error');
        }
      } else {
        const res = await adminFetch('/users/create', {
          method: 'POST',
          body: JSON.stringify({
            first_name, last_name, email: email.trim(), phone_number: phone.trim(), role,
            ...(password.trim() ? { password: password.trim() } : {}),
          }),
        }, onLogout);
        if (res.success) {
          showToast(`${fullName.trim()} created.`, 'success');
          if (res.data?.generated_password) {
            window.prompt(`Generated password for ${fullName.trim()} — copy it now, it won't be shown again:`, res.data.generated_password);
          }
          onSaved && onSaved(); onClose();
        } else {
          showToast(res.error?.message || 'Failed to create user.', 'error');
        }
      }
    } catch {
      showToast('Network error saving user.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputSm = { height:42, fontSize:13.5, borderRadius:10 };

  return createPortal((
    <div onClick={onClose} style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(15,23,42,0.55)',
      backdropFilter:'blur(3px)',display:'flex',alignItems:'flex-start',justifyContent:'center',
      padding:'24px 16px',overflowY:'auto'}}>
      <div onClick={e=>e.stopPropagation()} className="senda-fade-up"
        style={{width:'100%',maxWidth:420,margin:'auto',background:'#fff',borderRadius:12,
          boxShadow:'0 24px 70px rgba(15,23,42,.28)',display:'flex',flexDirection:'column',
          maxHeight:'calc(100vh - 48px)',overflow:'hidden'}}>

        <div style={{display:'flex',alignItems:'center',gap:13,padding:'20px 22px',borderBottom:'1px solid #e2e8f0',flexShrink:0}}>
          <div style={{flex:1,minWidth:0}}>
            <h3 style={{fontSize:16,fontWeight:700,color:'#0f172a',letterSpacing:'-.2px'}}>{editing ? 'Edit user' : 'Add user'}</h3>
            <p style={{fontSize:12,color:'#64748b',marginTop:1}}>{editing ? `Editing ${user.id}` : 'Create a new account'}</p>
          </div>
          <button onClick={onClose} aria-label="Close" style={{border:'none',background:'#f1f5f9',borderRadius:9,
            width:32,height:32,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'#64748b',flexShrink:0}}>
            <X size={16}/>
          </button>
        </div>

        <div style={{padding:'18px 22px',overflowY:'auto',flex:1}}>
          <label style={FIELD_LABEL}>Full name</label>
          <input className="senda-input" value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="e.g. Jane Mwakalinga" style={{...inputSm,marginBottom:14}}/>

          <label style={FIELD_LABEL}>Email</label>
          <input type="email" className="senda-input" value={email} onChange={e=>setEmail(e.target.value)} placeholder="jane@example.com" style={{...inputSm,marginBottom:14}}/>

          <label style={FIELD_LABEL}>Phone <span style={{color:'#cbd5e1',fontWeight:500}}>· optional</span></label>
          <input className="senda-input" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+255700000000" style={{...inputSm,marginBottom:14}}/>

          {editing && (
            <>
              <label style={FIELD_LABEL}>Time zone</label>
              <input className="senda-input" value={timezone} onChange={e=>setTimezone(e.target.value)} placeholder="Africa/Dar_es_Salaam" style={{...inputSm,marginBottom:14}}/>
              <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,color:'#0f172a',marginBottom:10,cursor:'pointer'}}>
                <input type="checkbox" checked={emailVerified} onChange={e=>setEmailVerified(e.target.checked)}/> Email address is verified
              </label>
              <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,color:'#0f172a',marginBottom:6,cursor:'pointer'}}>
                <input type="checkbox" checked={mustChange} onChange={e=>setMustChange(e.target.checked)}/> Must choose a new password at next login
              </label>
              {user?.two_factor_enabled && email.trim().toLowerCase() !== (user.email || '').toLowerCase() && (
                <p style={{fontSize:12,color:'#b45309',background:'#fffbeb',borderRadius:8,padding:'8px 10px',marginTop:10}}>
                  Two-factor is on for this user. Login codes will go to the new email address, and the change is recorded.
                </p>
              )}
            </>
          )}

          {!editing && (
            <>
              <label style={FIELD_LABEL}>Role</label>
              <select className="senda-input" value={role} onChange={e=>setRole(e.target.value)} style={{...inputSm,background:'#fff',marginBottom:14}}>
                <option value="user">User</option>
                <option value="partner">Partner</option>
                <option value="admin">Admin</option>
                <option value="super_admin">Super Admin</option>
              </select>

              <label style={FIELD_LABEL}>Password <span style={{color:'#cbd5e1',fontWeight:500}}>· leave blank to auto-generate</span></label>
              <input type="text" className="senda-input" value={password} onChange={e=>setPassword(e.target.value)} placeholder="Leave blank to auto-generate" style={{...inputSm}}/>
            </>
          )}
        </div>

        <div style={{display:'flex',gap:10,justifyContent:'flex-end',padding:'14px 22px',borderTop:'1px solid #e2e8f0',flexShrink:0,background:'#fff'}}>
          <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={submit} disabled={saving}>
            {saving ? <><Spinner size={14} color="#fff"/> Saving…</> : editing ? 'Save changes' : 'Create user'}
          </button>
        </div>
      </div>
    </div>
  ), document.body);
}

// Two-factor sign-in for one user: status, where codes go, who changed it, recent code activity, and an on/off switch.
function TwoFactorCard({ userId, onChanged }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [info, setInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr]   = useState(null);

  const load = useCallback(() => {
    adminFetch(`/users/${userId}/two-factor`, {}, onLogout)
      .then(res => { if (res.success) { setInfo(res.data); setErr(null); } else setErr(res.error?.message || 'Could not load two-factor.'); })
      .catch(() => setErr('Could not load two-factor.'));
  }, [userId, onLogout]);
  useEffect(() => { load(); }, [load]);

  const change = (enabled) => {
    if (!window.confirm(enabled ? `Require an email code at login for ${info.name}?` : `Turn off two-factor for ${info.name}?`)) return;
    setBusy(true);
    adminFetch(`/users/${userId}/two-factor`, { method: 'PATCH', body: JSON.stringify({ enabled }) }, onLogout)
      .then(res => {
        if (res.success) { setInfo(res.data); showToast?.(enabled ? 'Two-factor turned on.' : 'Two-factor turned off.', 'success'); onChanged && onChanged(); }
        else showToast?.(res.error?.message || 'Could not change two-factor.', 'error');
      })
      .catch(() => showToast?.('Could not change two-factor.', 'error'))
      .finally(() => setBusy(false));
  };

  const outcomeColor = { success: '#065f46', failure: '#dc2626', info: '#64748b' };
  return (
    <div className="senda-card" style={{padding:20}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:12,flexWrap:'wrap'}}>
        <h3 style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Two-factor sign-in</h3>
        {info && (
          <button className={`senda-btn senda-btn-sm ${info.two_factor_enabled ? '' : 'senda-btn-primary'}`} disabled={busy || (!info.two_factor_enabled && !info.can_enable)}
            onClick={()=>change(!info.two_factor_enabled)}
            style={info.two_factor_enabled ? {background:'#fee2e2',color:'#dc2626',border:'none'} : undefined}>
            {busy ? 'Saving…' : info.two_factor_enabled ? 'Turn off' : 'Turn on'}
          </button>
        )}
      </div>
      {err && <p style={{fontSize:13,color:'#dc2626'}}>{err}</p>}
      {!info && !err && <p style={{fontSize:13,color:'#64748b'}}>Loading…</p>}
      {info && (
        <>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:14}}>
            <Field label="Status" value={info.two_factor_enabled ? 'On' : 'Off'}/>
            <Field label="Method" value={info.method ? 'Email code' : '—'}/>
            <Field label="Code sent to" value={info.destination || '—'}/>
            <Field label="Email verified" value={info.email_verified ? 'Yes' : 'No'}/>
            <Field label="Turned on" value={info.enabled_at ? new Date(info.enabled_at).toLocaleString() : '—'}/>
            <Field label="Last changed" value={info.updated_at ? `${new Date(info.updated_at).toLocaleString()}${info.updated_by ? ' by ' + info.updated_by : ''}` : '—'}/>
          </div>
          {!info.two_factor_enabled && !info.can_enable && (
            <p style={{fontSize:12,color:'#b45309',background:'#fffbeb',borderRadius:8,padding:'8px 10px',marginTop:12}}>{info.cannot_enable_reason} Mark the email as verified in Edit user, then turn this on.</p>
          )}
          <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'16px 0 6px'}}>Recent activity</p>
          {(info.recent_events || []).length === 0 ? <p style={{fontSize:13,color:'#64748b'}}>No activity yet.</p> : (
            <ul style={{listStyle:'none',margin:0,padding:0,display:'grid',gap:6}}>
              {info.recent_events.slice(0, 10).map(ev => (
                <li key={ev.id} style={{display:'flex',justifyContent:'space-between',gap:10,fontSize:12.5}}>
                  <span style={{color:outcomeColor[ev.outcome] || '#64748b',fontWeight:600}}>
                    {ev.label}{ev.actor ? ` · ${ev.actor}` : ''}{ev.detail ? ` · ${ev.detail}` : ''}
                  </span>
                  <span style={{color:'#64748b',whiteSpace:'nowrap'}}>{new Date(ev.at).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

// Passkeys for one user: credentials (metadata only), revoke, "require passkey" policy, and the global switch for super admins.
function PasskeysCard({ userId, isSuperAdmin }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [info, setInfo]     = useState(null);
  const [global, setGlobal] = useState(null);
  const [busy, setBusy]     = useState(false);
  const [err, setErr]       = useState(null);

  const load = useCallback(() => {
    adminFetch(`/users/${userId}/passkeys`, {}, onLogout)
      .then(res => { if (res.success) { setInfo(res.data); setErr(null); } else setErr(res.error?.message || 'Could not load passkeys.'); })
      .catch(() => setErr('Could not load passkeys.'));
    adminFetch('/passkey-settings', {}, onLogout).then(res => { if (res.success) setGlobal(res.data); }).catch(() => {});
  }, [userId, onLogout]);
  useEffect(() => { load(); }, [load]);

  const revoke = (pk) => {
    if (!window.confirm(`Revoke the passkey "${pk.name}"? It stops working immediately and ${info.name} is notified by email.`)) return;
    setBusy(true);
    adminFetch(`/users/${userId}/passkeys/${pk.id}/revoke`, { method: 'POST' }, onLogout)
      .then(res => { if (res.success) { setInfo(res.data); showToast?.('Passkey revoked.', 'success'); } else showToast?.(res.error?.message || 'Could not revoke.', 'error'); })
      .catch(() => showToast?.('Could not revoke.', 'error'))
      .finally(() => setBusy(false));
  };
  const setRequired = (required) => {
    if (!window.confirm(required ? `Require ${info.name} to sign in with a passkey? Password sign-in will be refused while they have a passkey registered.` : `Allow ${info.name} to sign in with a password again?`)) return;
    setBusy(true);
    adminFetch(`/users/${userId}/passkey-policy`, { method: 'PATCH', body: JSON.stringify({ required }) }, onLogout)
      .then(res => { if (res.success) { setInfo(i => ({ ...i, passkey_required: res.data.passkey_required })); showToast?.('Policy saved.', 'success'); } else showToast?.(res.error?.message || 'Could not save.', 'error'); })
      .catch(() => showToast?.('Could not save.', 'error'))
      .finally(() => setBusy(false));
  };
  const toggleGlobal = () => {
    const next = !global.passkeys_enabled;
    if (!window.confirm(next ? 'Turn passkey sign-in on for everyone?' : 'Turn passkey sign-in off platform-wide? Existing passkeys are kept; people sign in with their password.')) return;
    setBusy(true);
    adminFetch('/passkey-settings', { method: 'PATCH', body: JSON.stringify({ passkeys_enabled: next }) }, onLogout)
      .then(res => { if (res.success) { setGlobal(res.data); showToast?.('Setting saved.', 'success'); } else showToast?.(res.error?.message || 'Could not save.', 'error'); })
      .catch(() => showToast?.('Could not save.', 'error'))
      .finally(() => setBusy(false));
  };

  return (
    <div className="senda-card" style={{padding:20}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,marginBottom:12,flexWrap:'wrap'}}>
        <h3 style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Passkeys</h3>
        {info && (
          <button className={`senda-btn senda-btn-sm ${info.passkey_required ? '' : 'senda-btn-primary'}`} disabled={busy}
            onClick={()=>setRequired(!info.passkey_required)}
            style={info.passkey_required ? {background:'#fee2e2',color:'#dc2626',border:'none'} : undefined}>
            {info.passkey_required ? 'Stop requiring passkey' : 'Require passkey'}
          </button>
        )}
      </div>
      {err && <p style={{fontSize:13,color:'#dc2626'}}>{err}</p>}
      {!info && !err && <p style={{fontSize:13,color:'#64748b'}}>Loading…</p>}
      {info && (
        <>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:14,marginBottom:12}}>
            <Field label="Registered passkeys" value={(info.passkeys || []).filter(p => !p.revoked_at).length}/>
            <Field label="Passkey required" value={info.passkey_required ? 'Yes (password sign-in refused once they have one)' : 'No'}/>
          </div>
          {(info.passkeys || []).length === 0 ? <p style={{fontSize:13,color:'#64748b'}}>No passkeys registered.</p> : (
            <ul style={{listStyle:'none',margin:0,padding:0,display:'grid',gap:8}}>
              {info.passkeys.map(pk => (
                <li key={pk.id} style={{display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,fontSize:12.5,flexWrap:'wrap'}}>
                  <span style={{color:pk.revoked_at ? '#94a3b8' : '#0f172a',fontWeight:600}}>
                    {pk.name} · {pk.rp_id}{pk.revoked_at ? ' · revoked' : ''}
                    <span style={{display:'block',fontWeight:400,color:'#64748b'}}>
                      Added {new Date(pk.created_at).toLocaleDateString()} · {pk.last_used_at ? `last used ${new Date(pk.last_used_at).toLocaleString()}` : 'never used'}
                    </span>
                  </span>
                  {!pk.revoked_at && <button className="senda-btn senda-btn-sm" disabled={busy} onClick={()=>revoke(pk)} style={{background:'#fee2e2',color:'#dc2626',border:'none'}}>Revoke</button>}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {global && (
        <div style={{marginTop:16,paddingTop:12,borderTop:'1px solid #e2e8f0',display:'flex',justifyContent:'space-between',alignItems:'center',gap:10,flexWrap:'wrap'}}>
          <p style={{fontSize:12.5,color:'#475569'}}>
            Platform passkey sign-in: <strong>{global.passkeys_enabled ? 'On' : 'Off'}</strong> · {global.users_with_passkeys} user(s), {global.total_credentials} credential(s)
          </p>
          {isSuperAdmin && <button className="senda-btn senda-btn-sm" disabled={busy} onClick={toggleGlobal}>{global.passkeys_enabled ? 'Turn off' : 'Turn on'}</button>}
        </div>
      )}
    </div>
  );
}

// ─── User Detail Drawer ─────────────────────────────────────────────────────────
// Opened by clicking a user's name/ID in UsersTab. One full-page view for
// "everything concerning that user" — profile, balance, sender IDs,
// transactions — with every action (edit, role, status, IVR, reset password,
// delete/restore) available right here instead of only in the table row.
function UserDetailView({ user, onClose, onChanged, isSuperAdmin }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [detail, setDetail]         = useState(null);
  const [loading, setLoading]       = useState(true);
  const [error, setError]           = useState(null);
  const [activeView, setActiveView] = useState('overview'); // overview | senderids | transactions
  const [senderIds, setSenderIds]           = useState([]);
  const [senderIdsLoading, setSenderIdsLoading] = useState(true);
  const [transactions, setTransactions]         = useState([]);
  const [transactionsLoading, setTransactionsLoading] = useState(true);
  const [busy, setBusy]     = useState(false);
  const [editing, setEditing] = useState(false);

  const fetchDetail = useCallback(() => {
    setLoading(true); setError(null);
    adminFetch(`/users/${user.id}`, {}, onLogout)
      .then(res => {
        if (res.success) setDetail(res.data);
        else setError(res.error?.message || 'Failed to load user.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [user.id, onLogout]);

  useEffect(() => { fetchDetail(); }, [fetchDetail]);

  useEffect(() => {
    setSenderIdsLoading(true);
    adminFetch(`/sender-ids?user_id=${encodeURIComponent(user.id)}&limit=50`, {}, onLogout)
      .then(res => { if (res.success) setSenderIds(res.data || []); })
      .catch(() => {})
      .finally(() => setSenderIdsLoading(false));
  }, [user.id, onLogout]);

  useEffect(() => {
    setTransactionsLoading(true);
    adminFetch(`/transactions?user_id=${encodeURIComponent(user.id)}&limit=50`, {}, onLogout)
      .then(res => { if (res.success) setTransactions(res.data || []); })
      .catch(() => {})
      .finally(() => setTransactionsLoading(false));
  }, [user.id, onLogout]);

  // Lock background scroll while the drawer is open.
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prevOverflow; };
  }, []);

  const d = detail || user; // fall back to the row data while detail loads
  const refreshAll = () => { fetchDetail(); onChanged && onChanged(); };

  const toggleStatus = () => {
    const next = d.status === 'active' ? 'suspended' : 'active';
    if (next === 'suspended' && !window.confirm(`Suspend ${d.name}? They will be signed out immediately.`)) return;
    setBusy(true);
    adminFetch(`/users/${user.id}/status`, { method: 'PATCH', body: JSON.stringify({ status: next }) }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(next === 'active' ? `${d.name} reactivated.` : `${d.name} suspended.`, 'success'); refreshAll(); }
        else showToast?.(res.error?.message || 'Failed to update status.', 'error');
      })
      .catch(() => showToast?.('Failed to update status.', 'error'))
      .finally(() => setBusy(false));
  };

  const changeRole = (role) => {
    if (role === d.role) return;
    if (!window.confirm(`Change ${d.name}'s role to "${role.replace('_', ' ')}"?`)) return;
    setBusy(true);
    adminFetch(`/users/${user.id}/role`, { method: 'PATCH', body: JSON.stringify({ role }) }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(`${d.name} is now ${role.replace('_', ' ')}.`, 'success'); refreshAll(); }
        else showToast?.(res.error?.message || 'Failed to update role.', 'error');
      })
      .catch(() => showToast?.('Failed to update role.', 'error'))
      .finally(() => setBusy(false));
  };

  const toggleIvr = () => {
    const next = !d.ivr_access_enabled;
    setBusy(true);
    adminFetch(`/users/${user.id}/ivr-access`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(next ? 'IVR access granted.' : 'IVR access revoked.', 'success'); refreshAll(); }
        else showToast?.(res.error?.message || 'Failed to update IVR access.', 'error');
      })
      .catch(() => showToast?.('Failed to update IVR access.', 'error'))
      .finally(() => setBusy(false));
  };

  const toggleSms = () => {
    const next = d.sms_access_enabled === false; // defaultOn: undefined/true reads as granted
    setBusy(true);
    adminFetch(`/users/${user.id}/sms-access`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(next ? 'SMS access granted.' : 'SMS access revoked.', 'success'); refreshAll(); }
        else showToast?.(res.error?.message || 'Failed to update SMS access.', 'error');
      })
      .catch(() => showToast?.('Failed to update SMS access.', 'error'))
      .finally(() => setBusy(false));
  };

  const resetPassword = () => {
    const pwd = window.prompt(`Set a new password for ${d.name} (min 8 characters). Their current password stops working immediately.\n\nLeave blank to auto-generate one instead.`);
    if (pwd === null) return;
    if (pwd && pwd.length < 8) { showToast?.('Password must be at least 8 characters.', 'error'); return; }
    setBusy(true);
    adminFetch(`/users/${user.id}/reset-password`, { method: 'POST', body: JSON.stringify(pwd ? { password: pwd } : {}) }, onLogout)
      .then(res => {
        if (res.success && res.data?.password) {
          window.prompt(`New password for ${d.name} — copy it now, it won't be shown again:`, res.data.password);
        } else if (res.success) {
          showToast?.('Password updated.', 'success');
        } else {
          showToast?.(res.error?.message || 'Failed to reset password.', 'error');
        }
      })
      .catch(() => showToast?.('Failed to reset password.', 'error'))
      .finally(() => setBusy(false));
  };

  const deleteUser = () => {
    if (!window.confirm(`Move ${d.name} to trash? They'll be signed out and unable to log in. This can be undone from the Trash filter.`)) return;
    setBusy(true);
    adminFetch(`/users/${user.id}/delete`, { method: 'DELETE' }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(`${d.name} moved to trash.`, 'success'); onChanged && onChanged(); onClose(); }
        else showToast?.(res.error?.message || 'Failed to delete user.', 'error');
      })
      .catch(() => showToast?.('Failed to delete user.', 'error'))
      .finally(() => setBusy(false));
  };

  const restoreUser = () => {
    setBusy(true);
    adminFetch(`/users/${user.id}/restore`, { method: 'PATCH' }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(`${d.name} restored.`, 'success'); refreshAll(); }
        else showToast?.(res.error?.message || 'Failed to restore user.', 'error');
      })
      .catch(() => showToast?.('Failed to restore user.', 'error'))
      .finally(() => setBusy(false));
  };

  const actionBtn = { border:'none', borderRadius:8, height:32, padding:'0 12px', display:'inline-flex', alignItems:'center', gap:6, cursor:'pointer', fontSize:12, fontWeight:700 };

  return createPortal((
    <div style={{position:'fixed',inset:0,zIndex:9000,background:'#f8fafc',display:'flex',flexDirection:'column',overflow:'hidden'}}>

      {/* ── Top bar ── */}
      <div style={{minHeight:64,background:'#fff',borderBottom:'1px solid #e2e8f0',display:'flex',alignItems:'center',padding:'10px 24px',gap:16,flexShrink:0,boxShadow:'0 1px 4px rgba(0,0,0,.04)',flexWrap:'wrap'}}>
        <button onClick={onClose} style={{display:'flex',alignItems:'center',gap:6,border:'none',background:'#f1f5f9',borderRadius:8,height:34,padding:'0 12px',cursor:'pointer',fontSize:13,fontWeight:600,color:'#475569',flexShrink:0}}>
          ← Back
        </button>
        <div style={{flex:'1 1 240px',minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap'}}>
            <span style={{fontSize:16,fontWeight:700,color:'#0f172a',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{d.name}</span>
            <Badge status={d.is_deleted ? 'deleted' : d.role}/>
            {!d.is_deleted && <Badge status={d.status}/>}
          </div>
          <div style={{fontSize:12,color:'#64748b',marginTop:1}}>{d.email} · {d.phone || '—'} · {d.id}</div>
        </div>
        <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
          {!d.is_deleted && (
            <button style={{...actionBtn,background:'#f1f5f9',color:'#475569'}} disabled={busy} onClick={()=>setEditing(true)}>
              <Edit2 size={13} strokeWidth={2.2}/> Edit
            </button>
          )}
          {!d.is_deleted && (
            <button style={{...actionBtn,background:d.status==='active'?'#fee2e2':'#d1fae5',color:d.status==='active'?'#dc2626':'#065f46'}} disabled={busy} onClick={toggleStatus}>
              {d.status==='active' ? <Ban size={13} strokeWidth={2.2}/> : <CheckCircle2 size={13} strokeWidth={2.2}/>}
              {d.status==='active' ? 'Suspend' : 'Activate'}
            </button>
          )}
          {!d.is_deleted && (
            <button style={{...actionBtn,background:d.sms_access_enabled!==false?'#fee2e2':'#d1fae5',color:d.sms_access_enabled!==false?'#dc2626':'#065f46'}} disabled={busy} onClick={toggleSms}>
              {d.sms_access_enabled !== false ? 'Revoke SMS' : 'Grant SMS'}
            </button>
          )}
          {!d.is_deleted && (
            <button style={{...actionBtn,background:d.ivr_access_enabled?'#fee2e2':'#d1fae5',color:d.ivr_access_enabled?'#dc2626':'#065f46'}} disabled={busy} onClick={toggleIvr}>
              {d.ivr_access_enabled ? 'Revoke IVR' : 'Grant IVR'}
            </button>
          )}
          {isSuperAdmin && !d.is_deleted && (
            <button style={{...actionBtn,background:'#f1f5f9',color:'#475569'}} disabled={busy} onClick={resetPassword}>
              <Key size={13} strokeWidth={2.2}/> Reset password
            </button>
          )}
          {isSuperAdmin && (
            d.is_deleted ? (
              <button style={{...actionBtn,background:'#d1fae5',color:'#065f46'}} disabled={busy} onClick={restoreUser}>
                <RotateCcw size={13} strokeWidth={2.2}/> Restore
              </button>
            ) : (
              <button style={{...actionBtn,background:'#fee2e2',color:'#dc2626'}} disabled={busy} onClick={deleteUser}>
                <Trash2 size={13} strokeWidth={2.2}/> Delete
              </button>
            )
          )}
        </div>
      </div>

      {/* ── Tab switcher ── */}
      <div style={{background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'0 24px',display:'flex',gap:0,flexShrink:0,overflowX:'auto'}}>
        {[
          { id:'overview',     label:'Overview' },
          { id:'senderids',    label:'Sender IDs',   count: senderIds.length },
          { id:'transactions', label:'Transactions', count: transactions.length },
        ].map(t=>(
          <button key={t.id} onClick={()=>setActiveView(t.id)}
            style={{height:42,padding:'0 18px',border:'none',background:'transparent',cursor:'pointer',
              fontSize:13,fontWeight:activeView===t.id?700:500,
              color:activeView===t.id?BRAND:'#64748b',
              borderBottom:activeView===t.id?`2px solid ${BRAND}`:'2px solid transparent',
              display:'flex',alignItems:'center',gap:7,transition:'all .15s',flexShrink:0,
            }}>
            {t.label}
            {t.count != null && (
              <span style={{padding:'1px 7px',borderRadius:99,fontSize:12,fontWeight:700,
                background:activeView===t.id?`${BRAND}18`:'#f1f5f9',
                color:activeView===t.id?BRAND:'#94a3b8'}}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── Body ── */}
      <div style={{flex:1,overflowY:'auto',padding:24}}>
        {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchDetail}/> : (
          <>
            {activeView === 'overview' && (
              <div style={{display:'flex',flexDirection:'column',gap:16}}>
                <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
                  {[
                    { label:'SMS Sent',        value:(d.sms_sent||0).toLocaleString() },
                    { label:'Balance (TZS)',   value:(d.balance||0).toLocaleString() },
                    { label:'Sender IDs',      value:(d.sender_ids_count ?? senderIds.length).toLocaleString() },
                    { label:'Transactions',    value:(d.transactions_count ?? transactions.length).toLocaleString() },
                    { label:'Total Spent',     value:(d.total_spent||0).toLocaleString() },
                  ].map(k=>(
                    <div key={k.label} className="senda-card" style={{padding:'14px 18px',minWidth:140,flex:'1 1 140px'}}>
                      <p style={{fontSize:12,color:'#64748b',fontWeight:700}}>{k.label}</p>
                      <p style={{fontSize:20,fontWeight:700,color:'#0f172a',marginTop:4}}>{k.value}</p>
                    </div>
                  ))}
                </div>

                <div className="senda-card" style={{padding:20}}>
                  <h3 style={{fontSize:14,fontWeight:700,color:'#0f172a',marginBottom:12}}>Profile</h3>
                  <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(200px,1fr))',gap:14}}>
                    <Field label="Full name" value={d.name}/>
                    <Field label="Email" value={d.email}/>
                    <Field label="Phone" value={d.phone || '—'}/>
                    <Field label="Role" value={(d.role||'').replace('_',' ')}/>
                    <Field label="Status" value={d.is_deleted ? 'Deleted' : d.status}/>
                    <Field label="Tenant" value={d.tenant_name || '—'}/>
                    <div>
                      <Field label="Email verified" value={d.is_verified ? 'Yes' : 'No'}/>
                      {!d.is_verified && (
                        <button className="senda-btn senda-btn-sm senda-btn-primary" style={{marginTop:6}} disabled={busy}
                          onClick={()=>{
                            if (!window.confirm(`Mark ${d.email} as verified for ${d.name}?`)) return;
                            setBusy(true);
                            adminFetch(`/users/${user.id}/profile`, { method: 'PATCH', body: JSON.stringify({ is_verified: true }) }, onLogout)
                              .then(res => { if (res.success) { showToast?.('Email marked as verified.', 'success'); refreshAll(); } else showToast?.(res.error?.message || 'Could not verify the email.', 'error'); })
                              .catch(() => showToast?.('Could not verify the email.', 'error'))
                              .finally(() => setBusy(false));
                          }}>Verify email</button>
                      )}
                    </div>
                    <Field label="Phone verified" value={d.phone_verified ? 'Yes' : 'No'}/>
                    <Field label="SMS access" value={d.sms_access_enabled !== false ? 'Granted' : 'Off'}/>
                    <Field label="IVR access" value={d.ivr_access_enabled ? 'Granted' : 'Off'}/>
                    <Field label="Team Inbox access" value={d.team_inbox_access_enabled ? 'Granted' : 'Off'}/>
                    <Field label="Joined" value={d.joined_at ? new Date(d.joined_at).toLocaleString() : '—'}/>
                    <Field label="Last seen" value={d.last_seen_at ? new Date(d.last_seen_at).toLocaleString() : 'Never'}/>
                  </div>
                </div>

                {!d.is_deleted && <TwoFactorCard userId={user.id} onChanged={refreshAll}/>}

                {!d.is_deleted && <PasskeysCard userId={user.id} isSuperAdmin={isSuperAdmin}/>}

                {isSuperAdmin && !d.is_deleted && (
                  <div className="senda-card" style={{padding:20}}>
                    <h3 style={{fontSize:14,fontWeight:700,color:'#0f172a',marginBottom:10}}>Role</h3>
                    <select value={d.role} disabled={busy} onChange={e=>changeRole(e.target.value)}
                      style={{fontSize:13,fontWeight:600,padding:'8px 12px',borderRadius:10,border:'1px solid #e2e8f0',background:'#fff',color:'#0f172a',cursor:'pointer'}}>
                      <option value="user">User</option>
                      <option value="partner">Partner</option>
                      <option value="admin">Admin</option>
                      <option value="super_admin">Super Admin</option>
                    </select>
                  </div>
                )}
              </div>
            )}

            {activeView === 'senderids' && (
              senderIdsLoading ? <LoadingState/> : senderIds.length === 0 ? (
                <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No sender IDs for this user.</div>
              ) : (
                <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
                  <div style={{overflowX:'auto'}}>
                    <table className="senda-table" style={{minWidth:640}}>
                      <thead>
                        <tr><th>Sender ID</th><th>Type</th><th>Status</th><th>Requested</th></tr>
                      </thead>
                      <tbody>
                        {senderIds.map(s=>(
                          <tr key={s.id}>
                            <td style={{fontWeight:600,color:'#0f172a'}}>{s.name || s.sender_name || s.requested_sender_id || s.sender_id}</td>
                            <td style={{fontSize:12,color:'#64748b'}}>{s.request_type || s.type || '—'}</td>
                            <td><Badge status={s.status}/></td>
                            <td style={{fontSize:12,color:'#64748b'}}>{s.created_at ? new Date(s.created_at).toLocaleDateString() : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            )}

            {activeView === 'transactions' && (
              transactionsLoading ? <LoadingState/> : transactions.length === 0 ? (
                <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No transactions for this user.</div>
              ) : (
                <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
                  <div style={{overflowX:'auto'}}>
                    <table className="senda-table" style={{minWidth:640}}>
                      <thead>
                        <tr><th>ID</th><th>Package</th><th style={{textAlign:'right'}}>Amount (TZS)</th><th>Method</th><th>Status</th><th>Date</th></tr>
                      </thead>
                      <tbody>
                        {transactions.map(t=>(
                          <tr key={t.id}>
                            <td style={{fontWeight:600,color:BRAND,fontSize:12}}>{t.id}</td>
                            <td style={{fontSize:12}}>{t.package}</td>
                            <td style={{textAlign:'right',fontWeight:600}}>{(t.amount||0).toLocaleString()}</td>
                            <td style={{fontSize:12,color:'#64748b'}}>{t.method}</td>
                            <td><Badge status={t.status}/></td>
                            <td style={{fontSize:12,color:'#64748b'}}>{t.date}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            )}
          </>
        )}
      </div>

      {editing && (
        <UserFormModal user={d} onClose={()=>setEditing(false)} onSaved={refreshAll}/>
      )}
    </div>
  ), document.body);
}

export default UsersTab;
