import React, { useCallback, useEffect, useState } from 'react';
import { Bell, ChevronDown, Download, RefreshCw, Search } from 'lucide-react';
import { AppContext, BASE_URL, PagerFooter, adminFetch, getToken } from '../core';

// Inbox Data Deletion (super admin): organizations whose owner or admin asked for the shared Team Inbox data (conversations, messages, notes,
// WhatsApp call records) to be erased. Only that data goes; accounts and everything else stay. Nothing is deleted until it is approved here,
// approving needs the organization name typed out, and the erasure is permanent.
// Book-a-demo leads from the public SENDA website. Admins triage them by status.
// API: GET /api/admin/v1/demo-requests (list), /:id/update (PATCH status+note), /export (CSV).
const DEMO_STATUSES = [
  { id: 'new',       label: 'New' },
  { id: 'contacted', label: 'Contacted' },
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'won',       label: 'Won' },
  { id: 'lost',      label: 'Lost' },
];

function demoTone(s) {
  return ({
    new:       { bg:'#dbeafe', fg:'#084BB3' },
    contacted: { bg:'#fef3c7', fg:'#b45309' },
    scheduled: { bg:'#e0e7ff', fg:'#4338ca' },
    won:       { bg:'#dcfce7', fg:'#15803d' },
    lost:      { bg:'#f1f5f9', fg:'#64748b' },
  }[s]) || { bg:'#f1f5f9', fg:'#475569' };
}

// Who gets alerted (email / SMS / WhatsApp) on each new demo lead, and how.
// Backed by /api/admin/v1/demo-lead-notifications (GET + /update PATCH + /test POST).
function DemoLeadNotificationsPanel() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [open, setOpen]       = useState(false);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded]   = useState(false);
  const [saving, setSaving]   = useState(false);
  const [testing, setTesting] = useState(false);
  const [data, setData] = useState({
    enabled:false, notify_emails:'', notify_phones:'', notify_whatsapp:'',
    sms_sender_id:'', wa_template:'', wa_language:'en', available_senders:[],
  });

  const applyServer = (d) => setData(prev => ({ ...prev, ...(d||{}) }));

  const loadSettings = useCallback(() => {
    setLoading(true);
    adminFetch('/api/admin/v1/demo-lead-notifications', {}, onLogout)
      .then(res => { if (res.success) { applyServer(res.data); setLoaded(true); } else showToast?.(res.error?.message || 'Could not load lead-alert settings.', 'error'); })
      .catch(() => showToast?.('Could not load lead-alert settings.', 'error'))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { if (open && !loaded) loadSettings(); }, [open, loaded, loadSettings]);

  const field = (k, v) => setData(prev => ({ ...prev, [k]: v }));

  const save = async () => {
    if (saving) return;
    setSaving(true);
    try {
      const res = await adminFetch('/api/admin/v1/demo-lead-notifications/update', { method:'PATCH', body: JSON.stringify({
        enabled: !!data.enabled,
        notify_emails: data.notify_emails || '', notify_phones: data.notify_phones || '', notify_whatsapp: data.notify_whatsapp || '',
        sms_sender_id: data.sms_sender_id || '', wa_template: data.wa_template || '', wa_language: data.wa_language || 'en',
      }) }, onLogout);
      if (res.success) { applyServer(res.data); showToast?.('Lead-alert settings saved.', 'success'); }
      else showToast?.(res.error?.message || 'Could not save.', 'error');
    } catch { showToast?.('Network error while saving.', 'error'); }
    finally { setSaving(false); }
  };

  const sendTest = async () => {
    if (testing) return;
    setTesting(true);
    try {
      const res = await adminFetch('/api/admin/v1/demo-lead-notifications/test', { method:'POST', body:'{}' }, onLogout);
      if (res.success) showToast?.(res.message || 'Test alert sent.', 'success');
      else showToast?.(res.error?.message || 'Could not send the test.', 'error');
    } catch { showToast?.('Network error while sending the test.', 'error'); }
    finally { setTesting(false); }
  };

  const label = (t) => <div style={{fontSize:12,color:'#64748b',fontWeight:600,marginBottom:4}}>{t}</div>;

  return (
    <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
      <button onClick={()=>setOpen(o=>!o)} style={{all:'unset',cursor:'pointer',boxSizing:'border-box',width:'100%',display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px'}}>
        <div style={{display:'flex',alignItems:'center',gap:8}}>
          <Bell size={15} color="#0A5CDB"/>
          <span style={{fontWeight:700,color:'#0f172a',fontSize:14}}>Lead alerts</span>
          <span style={{fontSize:12,padding:'2px 8px',borderRadius:999,background:data.enabled?'#dcfce7':'#f1f5f9',color:data.enabled?'#166534':'#64748b',fontWeight:600}}>{data.enabled?'On':'Off'}</span>
        </div>
        <ChevronDown size={16} style={{transform:open?'rotate(180deg)':'none',transition:'transform .15s',color:'#64748b'}}/>
      </button>
      {open && (
        <div style={{borderTop:'1px solid #e2e8f0',padding:16,display:'grid',gap:14}}>
          <p style={{fontSize:13,color:'#64748b',margin:0}}>Alert the demo/sales team on every new "Book a demo" lead. Any channel left blank is skipped.</p>
          {loading && !loaded ? <div style={{color:'#64748b',fontSize:13}}>Loading…</div> : (
          <>
            <label style={{display:'flex',alignItems:'center',gap:8,fontSize:13,fontWeight:600,color:'#0f172a'}}>
              <input type="checkbox" checked={!!data.enabled} onChange={e=>field('enabled', e.target.checked)}/>
              Send alerts for new demo requests
            </label>
            <div>{label('Emails (comma-separated)')}<input className="senda-input" value={data.notify_emails} onChange={e=>field('notify_emails', e.target.value)} placeholder="sales@yourco.com, ops@yourco.com"/></div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>
              <div>{label('SMS numbers (E.164)')}<input className="senda-input" value={data.notify_phones} onChange={e=>field('notify_phones', e.target.value)} placeholder="+2557..., +2557..."/></div>
              <div>{label('SMS sender ID')}<input className="senda-input" list="demo-lead-senders" value={data.sms_sender_id} onChange={e=>field('sms_sender_id', e.target.value)} placeholder="SENDA (default)"/>
                <datalist id="demo-lead-senders">{(data.available_senders||[]).map(s=><option key={s} value={s}/>)}</datalist>
              </div>
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>
              <div>{label('WhatsApp numbers (E.164)')}<input className="senda-input" value={data.notify_whatsapp} onChange={e=>field('notify_whatsapp', e.target.value)} placeholder="+2557..."/></div>
              <div>{label('WhatsApp template')}<input className="senda-input" value={data.wa_template} onChange={e=>field('wa_template', e.target.value)} placeholder="demo_lead_alert"/></div>
              <div>{label('Template language')}<input className="senda-input" value={data.wa_language} onChange={e=>field('wa_language', e.target.value)} placeholder="en"/></div>
            </div>
            <p style={{fontSize:12,color:'#64748b',margin:0}}>WhatsApp needs an approved template whose body has 5 variables in order: name, company, email, phone, interest.</p>
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={save} disabled={saving}>{saving?'Saving…':'Save'}</button>
              <button className="senda-btn senda-btn-sm" onClick={sendTest} disabled={testing}>{testing?'Sending…':'Send test'}</button>
            </div>
          </>)}
        </div>
      )}
    </div>
  );
}

export function DemoRequestsTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [status, setStatus]   = useState('new');
  const [search, setSearch]   = useState('');
  const [rows, setRows]       = useState(null);
  const [summary, setSummary] = useState({});
  const [meta, setMeta]       = useState({});
  const [page, setPage]       = useState(1);
  const [error, setError]     = useState(null);
  const [openId, setOpenId]   = useState(null);
  const [note, setNote]       = useState('');
  const [busy, setBusy]       = useState(false);

  const load = useCallback(() => {
    const qs = new URLSearchParams({ status, page: String(page) });
    if (search.trim()) qs.set('search', search.trim());
    adminFetch(`/api/admin/v1/demo-requests?${qs}`, {}, onLogout)
      .then(res => {
        if (res.success) { setRows(res.data || []); setSummary(res.summary || {}); setMeta(res.meta || {}); setError(null); }
        else setError(res.error?.message || 'Could not load demo requests.');
      })
      .catch(() => setError('Could not load demo requests.'));
  }, [status, search, page, onLogout]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setPage(1); }, [status, search]);

  const open = (row) => {
    if (openId === row.id) { setOpenId(null); return; }
    setOpenId(row.id); setNote(row.admin_note || '');
  };

  const update = (row, body, okMessage) => {
    setBusy(true);
    adminFetch(`/api/admin/v1/demo-requests/${row.id}/update`, { method: 'PATCH', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        if (res.success) { showToast?.(okMessage || 'Updated.', 'success'); load(); }
        else showToast?.(res.error?.message || 'That did not work.', 'error');
      })
      .catch(() => showToast?.('That did not work. Try again.', 'error'))
      .finally(() => setBusy(false));
  };

  const exportCsv = async () => {
    try {
      const qs = new URLSearchParams({ status });
      if (search.trim()) qs.set('search', search.trim());
      const token = getToken();
      const res = await fetch(`${BASE_URL}/api/admin/v1/demo-requests/export?${qs}`, { headers: token ? { Authorization: `Bearer ${token}` } : {}, credentials: 'include' });
      if (!res.ok) { showToast?.('Could not export the demo requests.', 'error'); return; }
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement('a');
      a.href = url;
      a.download = (res.headers.get('Content-Disposition') || '').match(/filename="([^"]+)"/)?.[1] || 'demo-requests.csv';
      document.body.appendChild(a); a.click(); a.remove();
      URL.revokeObjectURL(url);
    } catch { showToast?.('Could not export the demo requests.', 'error'); }
  };

  const fmtDateTime = (iso) => { try { return new Date(iso).toLocaleString(); } catch { return iso; } };

  return (
    <div style={{display:'grid',gap:16}}>
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap'}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>Demo Requests</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>Leads from the website's "Book a demo" form.</p>
        </div>
        <button className="senda-btn senda-btn-sm" onClick={exportCsv}><Download size={14}/> Export CSV</button>
      </div>

      <DemoLeadNotificationsPanel />

      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
        {DEMO_STATUSES.map(s => (
          <button key={s.id} className={`senda-btn senda-btn-sm${status===s.id?' senda-btn-primary':''}`} onClick={()=>{ setStatus(s.id); setOpenId(null); }}>
            {s.label}{summary[s.id] ? ` (${summary[s.id]})` : ''}
          </button>
        ))}
        <div style={{position:'relative',marginLeft:'auto'}}>
          <Search size={14} style={{position:'absolute',left:10,top:'50%',transform:'translateY(-50%)',color:'#64748b'}}/>
          <input className="senda-input" style={{paddingLeft:30,height:32,fontSize:13}} placeholder="Name, company, email, phone..." value={search} onChange={e=>setSearch(e.target.value)} />
        </div>
        <button className="senda-btn senda-btn-sm" onClick={load}><RefreshCw size={14}/> Refresh</button>
      </div>

      {error && <div style={{padding:12,background:'#fee2e2',color:'#dc2626',borderRadius:8,fontSize:13}}>{error}</div>}

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
        <div style={{overflowX:'auto'}}>
          <table className="senda-table" style={{width:'100%',fontSize:13}}>
            <thead>
              <tr><th>Submitted</th><th>Name</th><th>Company</th><th>Email</th><th>Phone</th><th>Agents</th><th>Interest</th><th>Status</th></tr>
            </thead>
            <tbody>
              {rows === null && <tr><td colSpan={8} style={{padding:20,textAlign:'center',color:'#64748b'}}>Loading...</td></tr>}
              {rows && rows.length === 0 && <tr><td colSpan={8} style={{padding:20,textAlign:'center',color:'#64748b'}}>No demo requests here.</td></tr>}
              {rows && rows.map(row => {
                const t = demoTone(row.status);
                const interest = row.selected_plan || row.use_case || '-';
                return (
                  <React.Fragment key={row.id}>
                    <tr style={{cursor:'pointer'}} onClick={()=>open(row)}>
                      <td style={{whiteSpace:'nowrap'}}>{fmtDateTime(row.created_at)}</td>
                      <td style={{fontWeight:600,color:'#0f172a'}}>{row.full_name}</td>
                      <td>{row.company}</td>
                      <td>{row.work_email}</td>
                      <td style={{whiteSpace:'nowrap'}}>{row.phone}</td>
                      <td>{row.agent_count || '-'}</td>
                      <td style={{textTransform:'capitalize'}}>{interest}</td>
                      <td><span style={{background:t.bg,color:t.fg,padding:'2px 8px',borderRadius:999,fontSize:12,fontWeight:600}}>{row.status_label || row.status}</span></td>
                    </tr>
                    {openId === row.id && (
                      <tr><td colSpan={8} style={{background:'#f8fafc',padding:16}}>
                        <div style={{display:'grid',gap:14}}>
                          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:12}}>
                            <div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>Work email</div><div><a href={`mailto:${row.work_email}`} style={{color:'#0A5CDB'}}>{row.work_email}</a></div></div>
                            <div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>Phone</div><div><a href={`tel:${row.phone}`} style={{color:'#0A5CDB'}}>{row.phone}</a></div></div>
                            <div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>Agents</div><div>{row.agent_count || '-'}</div></div>
                            <div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>Plan / Use case</div><div style={{textTransform:'capitalize'}}>{interest}</div></div>
                            <div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>Referral</div><div>{row.referral_source || '-'}</div></div>
                            <div><div style={{fontSize:12,color:'#64748b',fontWeight:600}}>Came from</div><div>{row.originating_page || '-'}</div></div>
                          </div>
                          <div>
                            <div style={{fontSize:12,color:'#64748b',fontWeight:600}}>What they want to improve</div>
                            <div style={{whiteSpace:'pre-wrap',marginTop:2}}>{row.wants_to_improve || '-'}</div>
                          </div>
                          {row.reviewed_by && (
                            <div style={{fontSize:12,color:'#64748b'}}>Last updated by {row.reviewed_by}{row.reviewed_at ? ` - ${fmtDateTime(row.reviewed_at)}` : ''}</div>
                          )}
                          <div>
                            <div style={{fontSize:12,color:'#64748b',fontWeight:600,marginBottom:4}}>Internal note</div>
                            <textarea className="senda-input" style={{width:'100%',minHeight:70,fontSize:13}} value={note} onChange={e=>setNote(e.target.value)} placeholder="What was discussed, next step..." />
                          </div>
                          <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
                            <span style={{fontSize:12,color:'#64748b'}}>Move to:</span>
                            {DEMO_STATUSES.filter(s=>s.id!==row.status).map(s => (
                              <button key={s.id} className="senda-btn senda-btn-sm" disabled={busy} onClick={()=>update(row, { status: s.id, admin_note: note }, `Marked ${s.label}.`)}>{s.label}</button>
                            ))}
                            <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={busy} style={{marginLeft:'auto'}} onClick={()=>update(row, { admin_note: note }, 'Note saved.')}>Save note</button>
                          </div>
                        </div>
                      </td></tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        <PagerFooter page={page} setPage={setPage} hasNext={meta.has_next} count={meta.total || 0} label="requests" />
      </div>
    </div>
  );
}

export default DemoRequestsTab;
