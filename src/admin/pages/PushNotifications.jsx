import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Bell, CheckCircle2, Clock, RefreshCw, Search, Send, Users, X, XCircle } from 'lucide-react';
import { StatCard } from '../charts';
import { fmtDate, adminFetch, AppContext, BRAND, FIELD_LABEL, GREEN, PageHead, RED, Spinner, useBreakpoint, VIOLET } from '../core';

// ─── Push Notifications Tab ─────────────────────────────────────────────────────
// Admin audit + control surface for Web Push. Lists every push dispatched to
// users (automated events, system, manual sends, broadcasts and tests), with
// filters, delivery stats, a broadcast composer and per-row resend.
const PUSH_STATUS_STYLE = {
  sent:    { bg:'#E9F5EE', color:'#14743B', label:'Sent' },
  failed:  { bg:'#FBECEB', color:'#8F1D17', label:'Failed' },
  skipped: { bg:'#f1f5f9', color:'#475569', label:'Skipped' },
  pending: { bg:'#FCF3E3', color:'#92400e', label:'Pending' },
};

const PUSH_SOURCE_STYLE = {
  event:     { bg:'#F3F7FD', color:'#084BB3', label:'Event' },
  system:    { bg:'#F3F5F8', color:'#4A5468', label:'System' },
  manual:    { bg:'#ecfeff', color:'#0e7490', label:'Manual' },
  broadcast: { bg:'#fff7ed', color:'#c2410c', label:'Broadcast' },
  test:      { bg:'#f1f5f9', color:'#475569', label:'Test' },
};

function PushPill({ map, value }) {
  const s = map[value] || { bg:'#f1f5f9', color:'#475569', label:value || '—' };
  return (
    <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'1px 7px',borderRadius:4,
      fontSize:12,fontWeight:600,background:s.bg,color:s.color}}>
      {s.label}
    </span>
  );
}

const fmtTime = (iso) => {
  if (!iso) return '—';
  try { return fmtDate(iso); } catch { return iso; }
};

// One Team Inbox notification on each of the person's devices. "Accepted" is what Google, Apple or the browser's push service answered;
// "Received" appears only when the device itself confirmed it.
function PushDevices({ logId }) {
  const { onLogout } = React.useContext(AppContext);
  const [rows, setRows] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let gone = false;
    adminFetch(`/api/notifications/admin/push-logs/${logId}/devices/`, {}, onLogout)
      .then(r => { if (!gone) { if (r.success) setRows(r.data); else setFailed(true); } })
      .catch(() => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [logId, onLogout]);
  if (failed) return <span style={{fontSize:12,color:RED}}>The device list could not be loaded.</span>;
  if (!rows) return <Spinner size={14} color={BRAND}/>;
  if (!rows.length) return <span style={{fontSize:12,color:'#64748b'}}>No device was tried for this notification.</span>;
  return (
    <table className="senda-table" style={{background:'#fff'}}>
      <thead><tr><th>Device</th><th>Channel</th><th>Status</th><th>Attempts</th><th>Last attempt</th><th>Received</th><th>Answer</th></tr></thead>
      <tbody>
        {rows.map(d => (
          <tr key={d.id}>
            <td>{d.device || 'Not named'}</td><td>{d.channel_display}</td><td style={{fontWeight:600}}>{d.status_display}</td><td>{d.attempts}</td>
            <td style={{whiteSpace:'nowrap'}}>{d.attempted_at ? fmtTime(d.attempted_at) : '—'}</td>
            <td style={{whiteSpace:'nowrap'}}>{d.delivered_at ? fmtTime(d.delivered_at) : 'Not confirmed'}</td>
            <td style={{fontSize:12,color:'#475569',overflowWrap:'anywhere'}}>{d.error || d.provider_response || '—'}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function PushBroadcastModal({ onClose, onSent, editing }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [mode, setMode]     = useState(editing ? 'schedule' : 'now'); // 'now' | 'schedule'
  const [title, setTitle]   = useState(editing?.title || '');
  const [body, setBody]     = useState(editing?.body || '');
  const [url, setUrl]       = useState(editing?.url || '');
  const [target, setTarget] = useState(editing?.target || 'subscribed');
  const [frequency, setFrequency] = useState(editing?.frequency || 'daily');
  const [sendTime, setSendTime]   = useState((editing?.send_time || '09:00').slice(0,5));
  const [weekdays, setWeekdays]   = useState(editing?.weekdays || [0]);
  const [sending, setSending]     = useState(false);

  const toggleDay = (d) => setWeekdays(prev => prev.includes(d) ? prev.filter(x=>x!==d) : [...prev, d].sort((a,b)=>a-b));

  // Lock background scroll + close on Escape while the modal is open.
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
    if (!title.trim()) { showToast('Title is required', 'error'); return; }

    if (mode === 'now') {
      setSending(true);
      try {
        const res = await adminFetch('/api/notifications/admin/push-send/', {
          method: 'POST',
          body: JSON.stringify({ title: title.trim(), body: body.trim(), url: url.trim(), target }),
        }, onLogout);
        if (res.success) {
          showToast(res.message || `Push delivered to ${res.delivered} device(s)`, 'success');
          onSent && onSent(); onClose();
        } else {
          showToast(res.error?.message || res.error || 'Failed to send push', 'error');
        }
      } catch { showToast('Network error sending push', 'error'); }
      finally { setSending(false); }
      return;
    }

    // Schedule (create or update)
    if (frequency === 'weekly' && weekdays.length === 0) {
      showToast('Pick at least one day for a weekly schedule', 'error'); return;
    }
    setSending(true);
    const payload = {
      title: title.trim(), body: body.trim(), url: url.trim(), target,
      frequency, send_time: sendTime, weekdays: frequency === 'weekly' ? weekdays : [],
    };
    try {
      const path = editing
        ? `/api/notifications/admin/push-schedules/${editing.id}/`
        : '/api/notifications/admin/push-schedules/';
      const res = await adminFetch(path, {
        method: editing ? 'PATCH' : 'POST',
        body: JSON.stringify(payload),
      }, onLogout);
      if (res.success) {
        showToast(editing ? 'Schedule updated' : 'Schedule created', 'success');
        onSent && onSent(); onClose();
      } else {
        showToast(res.error?.message || res.error || 'Failed to save schedule', 'error');
      }
    } catch { showToast('Network error saving schedule', 'error'); }
    finally { setSending(false); }
  };

  const inputSm = { height:42, fontSize:13, borderRadius:6 };
  const subtitle = editing ? 'Update this recurring message'
    : mode === 'now' ? 'Deliver instantly to your audience'
    : 'Send automatically on a repeating schedule';

  // Render through a portal to <body> so the fixed overlay covers the whole
  // viewport — otherwise a transformed ancestor (the tab's fade animation keeps
  // a transform via fill:both) would clip and contain it.
  return createPortal((
    <div onClick={onClose} style={{position:'fixed',inset:0,zIndex:1000,background:'rgba(15,23,42,0.55)',
      backdropFilter:'blur(3px)',display:'flex',alignItems:'flex-start',justifyContent:'center',
      padding:'20px 12px',overflowY:'auto'}}>
      <div onClick={e=>e.stopPropagation()}
        style={{width:'100%',maxWidth:460,margin:'auto',background:'#fff',borderRadius:6,
          boxShadow:'0 24px 70px rgba(15,23,42,.28)',display:'flex',flexDirection:'column',
          maxHeight:'calc(100vh - 48px)',overflow:'hidden'}}>

        {/* Header */}
        <div style={{display:'flex',alignItems:'center',gap:13,padding:'16px',borderBottom:'1px solid #e2e8f0',flexShrink:0}}>
          <div style={{flex:1,minWidth:0}}>
            <h3 style={{fontSize:14,fontWeight:600,color:'#0f172a',letterSpacing:'-.2px'}}>{editing ? 'Edit schedule' : 'New push'}</h3>
            <p style={{fontSize:12,color:'#64748b',marginTop:1}}>{subtitle}</p>
          </div>
          <button onClick={onClose} aria-label="Close" style={{border:'none',background:'#f1f5f9',borderRadius:6,
            width:32,height:32,display:'flex',alignItems:'center',justifyContent:'center',cursor:'pointer',color:'#64748b',flexShrink:0}}>
            <X size={16}/>
          </button>
        </div>

        {/* Body (scrollable) */}
        <div style={{padding:'12px 16px',overflowY:'auto',flex:1}}>
          {!editing && (
            <div style={{position:'relative',display:'flex',background:'#f1f5f9',padding:4,borderRadius:6,marginBottom:16}}>
              <div style={{position:'absolute',top:4,bottom:4,left:mode==='now'?4:'50%',width:'calc(50% - 4px)',
                background:'#fff',borderRadius:6,transition:'left .2s ease'}}/>
              {[['now','Send now'],['schedule','Schedule recurring']].map(([id,label])=>(
                <button key={id} onClick={()=>setMode(id)} style={{flex:1,position:'relative',zIndex:1,
                  padding:'9px 8px',border:'none',background:'transparent',cursor:'pointer',
                  fontSize:13,fontWeight:600,fontFamily:'inherit',
                  color: mode===id ? BRAND : '#64748b',transition:'color .2s'}}>{label}</button>
              ))}
            </div>
          )}

          <label style={FIELD_LABEL}>Title</label>
          <input className="senda-input" value={title} onChange={e=>setTitle(e.target.value)} placeholder="e.g. Weekly tips & updates" style={{...inputSm,marginBottom:14}}/>

          <label style={FIELD_LABEL}>Message</label>
          <textarea value={body} onChange={e=>setBody(e.target.value)} rows={3} placeholder="Notification body…"
            className="senda-input" style={{height:'auto',fontSize:13,borderRadius:6,padding:'7px 12px',marginBottom:14,resize:'vertical',lineHeight:1.55}}/>

          <label style={FIELD_LABEL}>Click-through URL <span style={{color:'#64748b',fontWeight:500}}>· optional</span></label>
          <input className="senda-input" value={url} onChange={e=>setUrl(e.target.value)} placeholder="/dashboard" style={{...inputSm,marginBottom:14}}/>

          {mode === 'schedule' && (
            <div style={{background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:6,padding:12,marginBottom:14}}>
              <div style={{display:'flex',gap:12,flexWrap:'wrap'}}>
                <div style={{flex:'1 1 140px'}}>
                  <label style={FIELD_LABEL}>Frequency</label>
                  <select className="senda-input" value={frequency} onChange={e=>setFrequency(e.target.value)} style={{...inputSm,background:'#fff'}}>
                    <option value="daily">Every day</option>
                    <option value="weekly">Every week</option>
                    <option value="once">Once</option>
                  </select>
                </div>
                <div style={{flex:'1 1 110px'}}>
                  <label style={FIELD_LABEL}>Time</label>
                  <input type="time" className="senda-input" value={sendTime} onChange={e=>setSendTime(e.target.value)} style={{...inputSm,background:'#fff'}}/>
                </div>
              </div>

              {frequency === 'weekly' && (
                <div style={{marginTop:14}}>
                  <label style={FIELD_LABEL}>Days of week</label>
                  <div style={{display:'flex',gap:6,flexWrap:'wrap'}}>
                    {WEEKDAY_LABELS.map((lbl, d) => {
                      const on = weekdays.includes(d);
                      return (
                        <button key={d} onClick={()=>toggleDay(d)} style={{
                          minWidth:42,height:32,padding:'0 8px',borderRadius:6,cursor:'pointer',fontSize:12,fontWeight:600,fontFamily:'inherit',
                          border: on ? `1.5px solid ${BRAND}` : '1.5px solid #e2e8f0',
                          background: on ?'#E3ECFB':'transparent', color: on ?'#084BB3':'#55607A',
                          transition:'all .15s',
                        }}>{lbl}</button>
                      );
                    })}
                  </div>
                </div>
              )}
              <p style={{fontSize:12,color:'#64748b',marginTop:12,display:'flex',alignItems:'center',gap:5}}>
                <Clock size={12} strokeWidth={2}/> Platform timezone · Africa/Dar es Salaam
              </p>
            </div>
          )}

          <label style={FIELD_LABEL}>Audience</label>
          <select className="senda-input" value={target} onChange={e=>setTarget(e.target.value)} style={{...inputSm}}>
            <option value="subscribed">Subscribed users (have enabled push)</option>
            <option value="all">All active users</option>
            <option value="tenant">My tenant only</option>
          </select>
        </div>

        {/* Footer (sticky) */}
        <div style={{display:'flex',gap:10,justifyContent:'flex-end',padding:'10px 12px',borderTop:'1px solid #e2e8f0',flexShrink:0,background:'#fff'}}>
          <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={onClose} disabled={sending}>Cancel</button>
          <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={submit} disabled={sending}>
            {sending ? <><Spinner size={14} color="#fff"/> Saving…</>
              : mode==='now' ? <><Send size={14} strokeWidth={2.2}/> Send broadcast</>
              : <><Clock size={14} strokeWidth={2.2}/> {editing ? 'Save schedule' : 'Create schedule'}</>}
          </button>
        </div>
      </div>
    </div>
  ), document.body);
}

export function PushNotificationsTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [stats, setStats]     = useState(null);
  const [rows, setRows]       = useState([]);
  const [meta, setMeta]       = useState({ page:1, total_pages:1, total:0 });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [resendingId, setResendingId] = useState(null);
  const [openId, setOpenId] = useState(null); // the Team Inbox notification whose devices are shown
  const [showCompose, setShowCompose] = useState(false);
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [schedules, setSchedules] = useState([]);

  // Filters
  const [search, setSearch]   = useState('');
  const [statusF, setStatusF] = useState('');
  const [sourceF, setSourceF] = useState('');
  const [page, setPage]       = useState(1);

  const fetchStats = useCallback(() => {
    adminFetch('/api/notifications/admin/push-stats/', {}, onLogout)
      .then(res => { if (res.success) setStats(res.data); })
      .catch(() => {});
  }, [onLogout]);

  const fetchLogs = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page:String(page), limit:'25' });
    if (search.trim()) qs.set('search', search.trim());
    if (statusF) qs.set('status', statusF);
    if (sourceF) qs.set('source', sourceF);
    adminFetch(`/api/notifications/admin/push-logs/?${qs}`, {}, onLogout)
      .then(res => {
        if (res.success) { setRows(res.data || []); setMeta(res.meta || { page:1, total_pages:1, total:0 }); }
        else setError(res.error?.message || res.error || 'Failed to load push logs.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout, page, search, statusF, sourceF]);

  const fetchSchedules = useCallback(() => {
    adminFetch('/api/notifications/admin/push-schedules/', {}, onLogout)
      .then(res => { if (res.success) setSchedules(res.data || []); })
      .catch(() => {});
  }, [onLogout]);

  useEffect(() => { fetchStats(); }, [fetchStats]);
  useEffect(() => { fetchLogs(); }, [fetchLogs]);
  useEffect(() => { fetchSchedules(); }, [fetchSchedules]);
  useEffect(() => { setPage(1); }, [search, statusF, sourceF]);

  const refreshAll = () => { fetchStats(); fetchLogs(); fetchSchedules(); };

  const toggleSchedule = async (s) => {
    const res = await adminFetch(`/api/notifications/admin/push-schedules/${s.id}/`, {
      method: 'PATCH', body: JSON.stringify({ is_active: !s.is_active }),
    }, onLogout);
    if (res.success) { showToast(s.is_active ? 'Schedule paused' : 'Schedule resumed', 'success'); fetchSchedules(); }
    else showToast('Failed to update schedule', 'error');
  };

  const deleteSchedule = async (s) => {
    if (!window.confirm(`Delete the schedule "${s.title}"?`)) return;
    const res = await adminFetch(`/api/notifications/admin/push-schedules/${s.id}/`, { method:'DELETE' }, onLogout);
    if (res.success) { showToast('Schedule deleted', 'success'); fetchSchedules(); }
    else showToast('Failed to delete schedule', 'error');
  };

  const scheduleSummary = (s) => {
    const time = (s.send_time || '').slice(0,5);
    if (s.frequency === 'daily') return `Every day at ${time}`;
    if (s.frequency === 'once')  return `Once at ${time}`;
    const days = (s.weekdays || []).map(d => WEEKDAY_LABELS[d]).join(', ');
    return `Weekly (${days || '—'}) at ${time}`;
  };

  const handleResend = async (id) => {
    setResendingId(id);
    try {
      const res = await adminFetch(`/api/notifications/admin/push-logs/${id}/resend/`, { method:'POST' }, onLogout);
      if (res.success) showToast('Push re-sent successfully', 'success');
      else showToast(`Resend ${res.status || 'failed'}: ${res.log?.error_message || res.error || ''}`, 'error');
      refreshAll();
    } catch {
      showToast('Network error on resend', 'error');
    } finally {
      setResendingId(null);
    }
  };


  const statCards = stats ? [
    { title:'Pushes (7 days)', value:Number(stats.last_7_days||0).toLocaleString(), desc:`${Number(stats.today||0).toLocaleString()} today · ${Number(stats.total||0).toLocaleString()} all-time`, icon:Bell, accent:BRAND },
    { title:'Accepted rate', value:`${stats.delivery_rate ?? 0}%`, desc:`${Number(stats.devices_delivered||0).toLocaleString()} of ${Number(stats.devices_targeted||0).toLocaleString()} devices accepted by the push service`, icon:CheckCircle2, accent:GREEN },
    { title:'Failed', value:Number(stats.failed||0).toLocaleString(), desc:`${Number(stats.skipped||0).toLocaleString()} skipped (recipient has no device)`, icon:XCircle, accent:RED },
    { title:'Active devices', value:Number(stats.active_subscriptions||0).toLocaleString(), desc:`${Number(stats.subscribed_users||0).toLocaleString()} users subscribed`, icon:Users, accent:VIOLET },
  ] : [];

  return (
    <div>
      <PageHead>
            <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={refreshAll}>
              <RefreshCw size={14} strokeWidth={2.2}/> Refresh
            </button>
            <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={()=>{ setEditingSchedule(null); setShowCompose(true); }}>
              <Send size={14} strokeWidth={2.2}/> New push
            </button>
          </PageHead>

      {/* Stat cards */}
      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr 1fr':'repeat(auto-fill,minmax(220px,1fr))',gap:12,marginBottom:16}}>
        {statCards.length ? statCards.map(c => <StatCard key={c.title} {...c}/>) : (
          [0,1,2,3].map(i => <div key={i} className="senda-card" style={{height:104,opacity:.5}}/>)
        )}
      </div>

      {/* Recurring schedules */}
      {schedules.length > 0 && (
        <div style={{marginBottom:16}}>
          <div style={{fontSize:12,fontWeight:600,color:'#64748b',marginBottom:10,display:'flex',alignItems:'center',gap:6}}>
            <Clock size={13} strokeWidth={2.2}/> Recurring schedules ({schedules.length})
          </div>
          <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'repeat(auto-fill,minmax(min(300px,100%),1fr))',gap:12}}>
            {schedules.map(s => (
              <div key={s.id} className="senda-card" style={{padding:'10px 12px',opacity:s.is_active?1:0.6}}>
                <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8}}>
                  <div style={{minWidth:0}}>
                    <div style={{fontWeight:600,color:'#0f172a',fontSize:13,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{s.title}</div>
                    <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{scheduleSummary(s)}</div>
                  </div>
                  <PushPill map={PUSH_STATUS_STYLE} value={s.is_active ? 'sent' : 'skipped'}/>
                </div>
                <div style={{fontSize:12,color:'#64748b',marginTop:8,display:'flex',gap:12,flexWrap:'wrap'}}>
                  <span>{s.target_display || s.target}</span>
                  {s.total_runs > 0 && <span>· sent {s.total_runs}×</span>}
                  {s.next_run_at && s.is_active && <span>· next {fmtDate(s.next_run_at)}</span>}
                </div>
                <div style={{display:'flex',gap:8,marginTop:12,borderTop:'1px solid #f1f5f9',paddingTop:10}}>
                  <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={()=>{ setEditingSchedule(s); setShowCompose(true); }}>Edit</button>
                  <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={()=>toggleSchedule(s)}>{s.is_active ? 'Pause' : 'Resume'}</button>
                  <button className="senda-btn senda-btn-danger senda-btn-sm" onClick={()=>deleteSchedule(s)} style={{marginLeft:'auto'}}>Delete</button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Filter bar */}
      <div className="senda-card" style={{padding:12,marginBottom:16,display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
        <div style={{position:'relative',flex:'1 1 220px',minWidth:180}}>
          <Search size={15} strokeWidth={2} color="#94a3b8" style={{position:'absolute',left:12,top:'50%',transform:'translateY(-50%)',pointerEvents:'none'}}/>
          <input className="senda-input" value={search} onChange={e=>setSearch(e.target.value)}
            placeholder="Search title, message or user email…" style={{height:32,paddingLeft:36,fontSize:13}}/>
        </div>
        <select className="senda-input" value={statusF} onChange={e=>setStatusF(e.target.value)} style={{height:32,width:'auto',fontSize:13}}>
          <option value="">All statuses</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
          <option value="skipped">Skipped</option>
          <option value="pending">Pending</option>
        </select>
        <select className="senda-input" value={sourceF} onChange={e=>setSourceF(e.target.value)} style={{height:32,width:'auto',fontSize:13}}>
          <option value="">All sources</option>
          <option value="event">Event</option>
          <option value="system">System</option>
          <option value="manual">Manual</option>
          <option value="broadcast">Broadcast</option>
          <option value="test">Test</option>
        </select>
      </div>

      {/* Table */}
      <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
        {loading ? (
          <div style={{padding:'60px 0',display:'flex',justifyContent:'center'}}><Spinner size={26} color={BRAND}/></div>
        ) : error ? (
          <div style={{padding:'24px 12px',textAlign:'center',color:RED,fontSize:13}}>{error}</div>
        ) : rows.length === 0 ? (
          <div style={{padding:'48px 20px',textAlign:'center',color:'#64748b'}}>
            <Bell size={28} strokeWidth={1.6} style={{opacity:.4,marginBottom:8}}/>
            <p style={{fontSize:13}}>No push notifications match your filters yet.</p>
          </div>
        ) : (
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:880}}>
              <thead>
                <tr>
                  <th>Time</th><th>Recipient</th><th>Notification</th><th>Source</th>
                  <th>Status</th><th>Devices</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <React.Fragment key={r.id}>
                  <tr>
                    <td style={{whiteSpace:'nowrap',color:'#64748b'}}>
                      <div style={{fontSize:12}}>{fmtTime(r.created_at)}</div>
                      <div style={{fontSize:12,color:'#64748b'}}>{r.time_ago}</div>
                    </td>
                    <td>
                      {(r.user_name || r.user_email) ? (
                        <>
                          <div style={{fontWeight:600,color:'#0f172a',fontSize:12.5}}>{r.user_name || r.user_email}</div>
                          {r.user_email && r.user_name && <div style={{fontSize:12,color:'#64748b'}}>{r.user_email}</div>}
                          {r.tenant_name && <div style={{fontSize:12,color:'#64748b'}}>{r.tenant_name}</div>}
                        </>
                      ) : (
                        <div style={{fontWeight:600,color:'#475569',fontSize:12.5,display:'inline-flex',alignItems:'center',gap:5}}>
                          <Users size={12} strokeWidth={2.2} style={{color:'#64748b'}}/>
                          {r.audience === 'tenant' && r.tenant_name
                            ? `Tenant · ${r.tenant_name}`
                            : (r.audience_display || 'All subscribers')}
                        </div>
                      )}
                    </td>
                    <td style={{maxWidth:300}}>
                      <div style={{fontWeight:600,color:'#0f172a',fontSize:12.5,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.title}</div>
                      {r.body && <div style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{r.body}</div>}
                      {r.error_message && r.status === 'failed' && (
                        <div style={{fontSize:12,color:RED,marginTop:2,whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}} title={r.error_message}>⚠ {r.error_message}</div>
                      )}
                    </td>
                    <td><PushPill map={PUSH_SOURCE_STYLE} value={r.source}/></td>
                    <td><PushPill map={PUSH_STATUS_STYLE} value={r.status}/></td>
                    <td style={{whiteSpace:'nowrap',color:'#475569',fontSize:12}}>
                      {r.category === 'inbox' ? (
                        <button className="senda-btn senda-btn-ghost senda-btn-sm" aria-expanded={openId===r.id} onClick={()=>setOpenId(openId===r.id ? null : r.id)}>
                          {r.devices_delivered}/{r.devices_targeted} {openId===r.id ? 'Hide' : 'Show'}
                        </button>
                      ) : `${r.devices_delivered}/${r.devices_targeted}`}
                    </td>
                    <td style={{textAlign:'right',whiteSpace:'nowrap'}}>
                      {r.category !== 'inbox' && (r.status === 'failed' || r.status === 'sent') && r.user_email && (
                        <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={resendingId===r.id}
                          onClick={()=>handleResend(r.id)} title="Resend this push">
                          {resendingId===r.id ? <Spinner size={13} color={BRAND}/> : <RefreshCw size={13} strokeWidth={2.2}/>}
                          {!isMobile && (resendingId===r.id ? ' Sending' : ' Resend')}
                        </button>
                      )}
                    </td>
                  </tr>
                  {openId===r.id && <tr><td colSpan={7} style={{background:'#F8FAFC'}}><PushDevices logId={r.id}/></td></tr>}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {!loading && !error && rows.length > 0 && (
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:14,flexWrap:'wrap',gap:8}}>
          <span style={{fontSize:12,color:'#64748b'}}>
            Page {meta.page} of {meta.total_pages} · {Number(meta.total||0).toLocaleString()} total
          </span>
          <div style={{display:'flex',gap:8}}>
            <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Previous</button>
            <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page>=(meta.total_pages||1)} onClick={()=>setPage(p=>p+1)}>Next</button>
          </div>
        </div>
      )}

      {showCompose && (
        <PushBroadcastModal
          editing={editingSchedule}
          onClose={()=>{ setShowCompose(false); setEditingSchedule(null); }}
          onSent={refreshAll}
        />
      )}
    </div>
  );
}

export default PushNotificationsTab;
