import React, { useEffect, useState } from 'react';
import { visibleInterval } from '../../hooks/useVisibilityInterval';
import { AppContext, voiceAdminFetch } from '../core';

// Call Failure Alerts (SENDA staff). A dedicated page — not a popup — to see every "forwarded line out of airtime" alert
// that went out (SMS / WhatsApp / email, and whether each actually sent), the organizations whose calls are failing right
// now, and the automatic-alert settings (send after N minutes of continued failure, once per cooldown).
export function VoiceAlertsTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [data, setData]   = useState(null);
  const [loading, setLoading] = useState(true);
  const [cfg, setCfg]     = useState(null);
  const [busy, setBusy]   = useState({});   // { tenantId: true } while sending
  const [tpls, setTpls]   = useState(null); // { configured, templates:[{name,language,status,category}], detail }
  const [tplBusy, setTplBusy] = useState(false);
  // One-off service announcement sent to chosen organizations. SMS and email are independent channels, each with
  // its own switch + its own content (SMS short, email longer with a subject).
  const [annChSms, setAnnChSms]     = useState(true);
  const [annChEmail, setAnnChEmail] = useState(true);
  const [annSms, setAnnSms]   = useState('');
  const [annSub, setAnnSub]   = useState('SENDA: Taarifa ya Huduma ya Simu');
  const [annBody, setAnnBody] = useState('');
  const [announcing, setAnnouncing] = useState(false);
  const [ccOrgs, setCcOrgs]   = useState(null);   // [{id,name}] call-center orgs
  const [annPick, setAnnPick] = useState([]);     // selected org ids
  const [annSearch, setAnnSearch] = useState('');
  const loadCcOrgs = () => voiceAdminFetch('/voice/admin/voice-usage/cc-organizations/', {}, onLogout).then(res => { if (res.success) setCcOrgs(res.data?.organizations || []); });
  const toggleOrg = (id) => setAnnPick(p => p.includes(id) ? p.filter(x => x !== id) : [...p, id]);
  const annFiltered = (ccOrgs || []).filter(o => !annSearch.trim() || (o.name || '').toLowerCase().includes(annSearch.trim().toLowerCase()));
  const sendAnnouncement = () => {
    if (annPick.length === 0) { showToast?.('Select at least one organization.', 'error'); return; }
    const sms = annChSms ? annSms.trim() : '';
    const body = annChEmail ? annBody.trim() : '';
    if (!sms && !body) { showToast?.('Enter an SMS and/or an email message (and switch its channel on).', 'error'); return; }
    const chans = [sms && 'SMS', body && 'email'].filter(Boolean).join(' + ');
    if (!window.confirm(`Send this announcement by ${chans} to ${annPick.length} organization(s)?\n\nReal messages will be sent.`)) return;
    setAnnouncing(true);
    voiceAdminFetch('/voice/admin/voice-usage/announce/', { method: 'POST', body: JSON.stringify({
      tenant_ids: annPick, send_sms: !!sms, send_email: !!body,
      sms_message: sms, email_subject: annSub.trim(), email_body: body,
    }) }, onLogout).then(res => {
      setAnnouncing(false);
      if (!res.success) { showToast?.(errText(res, 'Could not send the announcement.'), 'error'); return; }
      showToast?.(`Announcement sending to ${res.data?.queued ?? 0} organization(s). Results appear in the alerts list below.`, 'success');
      setAnnPick([]);
      setTimeout(load, 2500);
    }).catch(() => { setAnnouncing(false); showToast?.('Network error while sending the announcement.', 'error'); });
  };
  const errText = (res, fb) => typeof res.error === 'string' ? res.error : (res.error?.message || res.error?.detail || fb);
  const fmtT = (t) => t ? new Date(t).toLocaleString() : '—';
  const load = () => voiceAdminFetch('/voice/admin/voice-usage/service-alerts/', {}, onLogout).then(res => {
    setLoading(false);
    if (res.success) { setData(res.data); setCfg(res.data.settings); }
  });
  const loadTemplates = () => {
    setTplBusy(true);
    return voiceAdminFetch('/voice/admin/voice-usage/whatsapp-templates/', {}, onLogout).then(res => {
      setTplBusy(false);
      if (res.success) setTpls(res.data);
      else showToast?.(errText(res, 'Could not fetch templates.'), 'error');
    }).catch(() => setTplBusy(false));
  };
  useEffect(() => { load(); loadTemplates(); loadCcOrgs(); return visibleInterval(load, 60000); }, []);  // eslint-disable-line
  const saveCfg = () => voiceAdminFetch('/voice/admin/voice-usage/service-alerts/', { method: 'PUT', body: JSON.stringify(cfg) }, onLogout).then(res => {
    if (!res.success) { showToast?.(errText(res, 'Could not save.'), 'error'); return; }
    setData(res.data); setCfg(res.data.settings); showToast?.('Saved.', 'success');
  });
  const sendNow = (tenantId, name) => {
    if (busy[tenantId]) return;
    setBusy(b => ({ ...b, [tenantId]: true }));
    voiceAdminFetch(`/voice/admin/voice-usage/organization/${tenantId}/notify-service/`, { method: 'POST', body: '{}' }, onLogout).then(res => {
      setBusy(b => ({ ...b, [tenantId]: false }));
      if (!res.success) { showToast?.(errText(res, 'Could not send.'), 'error'); return; }
      const d = res.data;
      const parts = [d.sms_sent ? 'SMS ✓' : `SMS ✗${d.sms_reason ? ' — ' + d.sms_reason : ''}`, d.whatsapp_sent ? 'WhatsApp ✓' : `WhatsApp ✗${d.whatsapp_reason ? ' — ' + d.whatsapp_reason : ''}`, d.emailed ? 'email ✓' : 'no email'];
      showToast?.(`${name}: ${parts.join(' · ')}`, (d.sms_sent || d.whatsapp_sent) ? 'success' : 'info');
      load();
    }).catch(() => setBusy(b => ({ ...b, [tenantId]: false })));
  };
  const Chip = ({ ok, label, reason }) => (
    <span title={reason || ''} style={{display:'inline-block',padding:'1px 7px',borderRadius:999,fontSize:12,fontWeight:700,
      background: ok ? '#dcfce7' : '#fee2e2', color: ok ? '#166534' : '#b91c1c', marginRight:4}}>{label} {ok ? '✓' : '✗'}</span>
  );
  const failing = data?.failing_now || [];
  const alerts = data?.alerts || [];
  const senderSet = (cfg?.billing_sms_sender_id || '').trim();
  const waSet = (cfg?.notify_wa_template || '').trim();
  return (
    <div style={{padding:'20px 24px',maxWidth:1100,margin:'0 auto'}}>
      <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:'0 0 2px'}}>Call Failure Alerts</h2>
      <div style={{fontSize:13,color:'#64748b',marginBottom:16}}>When an organization's calls stop connecting, the number its calls are forwarded to has usually run out of airtime. Warn the organization by SMS + WhatsApp so the partner sees it clearly and tops it up.</div>
      {(!senderSet || !waSet) && (
        <div style={{background:'#fffbeb',border:'1px solid #fde68a',borderRadius:8,padding:'8px 12px',fontSize:12,color:'#92400e',marginBottom:14}}>
          {!senderSet && <div>⚠ No SMS sender ID set — SMS alerts won't send. Set it in Voice Usage → Monthly billing.</div>}
          {!waSet && <div>⚠ No approved WhatsApp template set — WhatsApp alerts won't send. Set it in Voice Usage → Monthly billing.</div>}
        </div>
      )}

      {/* Automatic alerts */}
      {cfg && (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,marginBottom:16}}>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:14,fontWeight:700,color:'#0f172a'}}>
            <input type="checkbox" checked={!!cfg.failed_call_alert_enabled} onChange={e => setCfg({ ...cfg, failed_call_alert_enabled: e.target.checked })}/>
            Send the alert automatically when calls keep failing
          </label>
          <div style={{fontSize:12,color:'#64748b',margin:'4px 0 12px'}}>A watcher checks every few minutes. An organization is alerted once its calls have been failing to connect for the delay below (with no connected call in between), then not again until the cooldown passes.</div>
          <div style={{display:'flex',gap:14,flexWrap:'wrap'}}>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Send after (minutes of continued failure)
              <input className="senda-input" type="number" min="1" style={{height:32,width:120}} value={cfg.failed_call_alert_delay_minutes} onChange={e => setCfg({ ...cfg, failed_call_alert_delay_minutes: e.target.value })}/>
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Don't repeat for (minutes)
              <input className="senda-input" type="number" min="1" style={{height:32,width:120}} value={cfg.failed_call_alert_cooldown_minutes} onChange={e => setCfg({ ...cfg, failed_call_alert_cooldown_minutes: e.target.value })}/>
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3}}>Min. failed calls first
              <input className="senda-input" type="number" min="1" style={{height:32,width:120}} value={cfg.failed_call_alert_min} onChange={e => setCfg({ ...cfg, failed_call_alert_min: e.target.value })}/>
            </label>
          </div>
          <label style={{fontSize:12,color:'#64748b',display:'block',margin:'12px 0 3px'}}>Message sent to the organization (placeholder: {'{org}'})</label>
          <textarea className="senda-input" style={{width:'100%',minHeight:70,fontSize:13,resize:'vertical'}} value={cfg.failed_call_alert_message || ''} placeholder={data?.default_message || ''} onChange={e => setCfg({ ...cfg, failed_call_alert_message: e.target.value })}/>
          <div style={{fontSize:12,color:'#64748b',marginTop:3,display:'flex',justifyContent:'space-between',gap:10,flexWrap:'wrap'}}>
            <span style={{flex:1,minWidth:200}}>Leave blank to use the default Swahili message. Sent by SMS + WhatsApp. Kept to one SMS segment (≤160 chars including the organization name — a longer message is trimmed). Use {'{org}'} for the organization name.</span>
            <span style={{fontWeight:600,whiteSpace:'nowrap',color:(cfg.failed_call_alert_message||'').length>160?'#c0392b':'#94a3b8'}}>{(cfg.failed_call_alert_message||'').length}/160</span>
          </div>
          <button className="senda-btn senda-btn-sm" style={{marginTop:10}} onClick={saveCfg}>Save settings</button>
        </div>
      )}

      {/* One-off service announcement (e.g. a planned-downtime notice) sent to chosen organizations now. */}
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,marginBottom:16}}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Send a service announcement</div>
        <div style={{fontSize:12,color:'#64748b',margin:'4px 0 12px'}}>Send a one-off message to selected organizations now — e.g. a planned-downtime notice. Delivered by SMS + email (and WhatsApp where an approved template allows). Each send is recorded in the alerts list below.</div>
        {/* Channels: SMS and email are independent — switch each on/off and give each its own content (SMS short, email longer). */}
        <div style={{display:'flex',gap:18,flexWrap:'wrap',alignItems:'center',marginBottom:10}}>
          <label style={{display:'flex',alignItems:'center',gap:7,fontSize:13,fontWeight:600,color:'#334155',cursor:'pointer'}}>
            <input type="checkbox" checked={annChSms} onChange={e=>setAnnChSms(e.target.checked)}/> SMS
          </label>
          <label style={{display:'flex',alignItems:'center',gap:7,fontSize:13,fontWeight:600,color:'#334155',cursor:'pointer'}}>
            <input type="checkbox" checked={annChEmail} onChange={e=>setAnnChEmail(e.target.checked)}/> Email
          </label>
          <span style={{fontSize:12,color:'#64748b'}}>Use <strong>{'{org}'}</strong> for the organization's name in any field.</span>
        </div>

        {annChSms && (
          <div style={{marginBottom:12}}>
            <label style={{fontSize:12,color:'#64748b',display:'block',marginBottom:4}}>SMS message (short)</label>
            <textarea className="senda-input" style={{width:'100%',minHeight:70,fontSize:13,resize:'vertical'}} value={annSms} onChange={e=>setAnnSms(e.target.value)}
              placeholder={"SENDA: Habari {org}, huduma ya simu imesimama kwa muda (hitilafu ya mtoa huduma, sio SENDA). Inarejea ndani ya saa 48. SMS zinaenda kawaida. Samahani."}/>
            <div style={{fontSize:12,textAlign:'right',color:(annSms.length>160)?'#c2410c':'#94a3b8',marginTop:2}}>{annSms.length} chars{annSms.length>160?` · ${Math.ceil(annSms.length/153)} SMS segments (higher cost)`:' / 160'}</div>
          </div>
        )}

        {annChEmail && (
          <div style={{marginBottom:12}}>
            <label style={{fontSize:12,color:'#64748b',display:'block',marginBottom:4}}>Email subject</label>
            <input className="senda-input" value={annSub} onChange={e=>setAnnSub(e.target.value)} style={{height:36,marginBottom:8}} placeholder="SENDA: Taarifa ya Huduma ya Simu"/>
            <label style={{fontSize:12,color:'#64748b',display:'block',marginBottom:4}}>Email message (longer — no 160 limit)</label>
            <textarea className="senda-input" style={{width:'100%',minHeight:120,fontSize:13,resize:'vertical'}} value={annBody} onChange={e=>setAnnBody(e.target.value)}
              placeholder={"Mteja Wetu Mpendwa,\n\nTunakujulisha kuhusu hitilafu ya muda kwenye huduma ya simu nchini Tanzania, iliyosababishwa na mtoa huduma wa mtandao (sio SENDA). Huduma za SMS zinaendelea kawaida. Tunatarajia kurejesha ndani ya saa 48.\n\nTunaomba radhi kwa usumbufu.\nTimu ya SENDA"}/>
          </div>
        )}

        {/* Choose which organizations to send to */}
        <div style={{display:'flex',alignItems:'center',gap:8,flexWrap:'wrap',marginBottom:6}}>
          <label style={{fontSize:12,fontWeight:700,color:'#334155'}}>Send to these organizations</label>
          <span style={{fontSize:12,color:'#64748b'}}>· {annPick.length} selected</span>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:26,marginLeft:'auto'}} onClick={() => setAnnPick(annFiltered.map(o => o.id))}>Select all{annSearch?' shown':''}</button>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{height:26}} onClick={() => setAnnPick([])}>Clear</button>
        </div>
        <input className="senda-input" value={annSearch} onChange={e => setAnnSearch(e.target.value)} placeholder="Search organizations by name…" style={{height:34,marginBottom:6}}/>
        <div style={{border:'1px solid #e2e8f0',borderRadius:8,maxHeight:220,overflowY:'auto',background:'#fafbfe'}}>
          {ccOrgs === null ? <div style={{padding:12,fontSize:12,color:'#64748b'}}>Loading organizations…</div>
            : annFiltered.length === 0 ? <div style={{padding:12,fontSize:12,color:'#64748b'}}>{(ccOrgs.length===0)?'No Call Center organizations found.':'No match.'}</div>
            : annFiltered.map(o => {
              const on = annPick.includes(o.id);
              return (
                <label key={o.id} style={{display:'flex',alignItems:'center',gap:10,padding:'8px 12px',borderBottom:'1px solid #f1f5f9',cursor:'pointer',background:on?'#eef5ff':'transparent'}}>
                  <input type="checkbox" checked={on} onChange={() => toggleOrg(o.id)}/>
                  <span style={{fontSize:13,color:'#1f2430'}}>{o.name}</span>
                </label>
              );
            })}
        </div>

        <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',marginTop:10}}>
          <button className="senda-btn senda-btn-sm senda-btn-primary" style={{marginLeft:'auto',opacity:(announcing||annPick.length===0)?0.6:1}} disabled={announcing||annPick.length===0} onClick={sendAnnouncement}>{announcing?'Sending…':`Send to ${annPick.length||''} organization${annPick.length===1?'':'s'}`}</button>
        </div>
        <div style={{fontSize:12,color:'#64748b',marginTop:8}}>Real messages are sent to each selected organization on the switched-on channels. WhatsApp free-text isn't available (Meta requires an approved template), so use SMS + email.</div>
      </div>

      {/* Plan expiry reminders */}
      {cfg && (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,marginBottom:16}}>
          <label style={{display:'flex',alignItems:'center',gap:8,fontSize:14,fontWeight:700,color:'#0f172a'}}>
            <input type="checkbox" checked={!!cfg.plan_expiry_alert_enabled} onChange={e => setCfg({ ...cfg, plan_expiry_alert_enabled: e.target.checked })}/>
            Remind organizations before their plan ends
          </label>
          <div style={{fontSize:12,color:'#64748b',margin:'4px 0 12px'}}>Each organization is reminded by SMS + WhatsApp + email before its call-center plan expires, so it renews before customer calls stop connecting. SENDA ops are emailed a summary too. One reminder per threshold, per subscription.</div>
          <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3,maxWidth:260}}>Remind this many days before (comma-separated)
            <input className="senda-input" style={{height:32}} value={cfg.plan_expiry_alert_days || ''} placeholder="7,3,1" onChange={e => setCfg({ ...cfg, plan_expiry_alert_days: e.target.value })}/>
          </label>
          <label style={{fontSize:12,color:'#64748b',display:'block',margin:'12px 0 3px'}}>Message sent to the organization (placeholders: {'{org}'} and {'{days}'})</label>
          <textarea className="senda-input" style={{width:'100%',minHeight:70,fontSize:13,resize:'vertical'}} value={cfg.plan_expiry_alert_message || ''} placeholder={data?.default_expiry_message || ''} onChange={e => setCfg({ ...cfg, plan_expiry_alert_message: e.target.value })}/>
          <div style={{fontSize:12,color:'#64748b',marginTop:3}}>Leave blank to use the default Swahili message. This same text is sent by SMS and WhatsApp.</div>
          <button className="senda-btn senda-btn-sm" style={{marginTop:10}} onClick={saveCfg}>Save settings</button>
        </div>
      )}

      {/* Channels: WhatsApp template (from Meta) + SMS sender */}
      {cfg && (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,marginBottom:16}}>
          <div style={{display:'flex',alignItems:'center',gap:8,marginBottom:2}}>
            <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Message channels</div>
            <span style={{flex:1}}/>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={tplBusy} onClick={loadTemplates}>{tplBusy ? 'Loading…' : '↻ Refresh templates from Meta'}</button>
          </div>
          <div style={{fontSize:12,color:'#64748b',marginBottom:12}}>These are used by every voice alert and bill. The WhatsApp template list is pulled live from your Meta WhatsApp account.</div>
          <div style={{display:'flex',gap:16,flexWrap:'wrap'}}>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3,flex:1,minWidth:280}}>WhatsApp template (from Meta)
              {tpls && tpls.configured && (tpls.templates || []).length > 0 ? (
                <select className="senda-input" style={{height:34,fontSize:13}} value={cfg.notify_wa_template || ''}
                  onChange={e => {
                    const t = (tpls.templates || []).find(x => x.name === e.target.value);
                    setCfg({ ...cfg, notify_wa_template: e.target.value, notify_wa_language: (t && t.language) || cfg.notify_wa_language || 'en' });
                  }}>
                  <option value="">— choose an approved template —</option>
                  {(tpls.templates || []).map(t => (
                    <option key={t.name + t.language} value={t.name} disabled={(t.status || '').toUpperCase() !== 'APPROVED'}>
                      {t.name} · {t.language} {(t.status || '').toUpperCase() === 'APPROVED' ? '✓' : `(${t.status})`}
                    </option>
                  ))}
                </select>
              ) : (
                <>
                  <input className="senda-input" style={{height:34,fontSize:13}} placeholder="template name" value={cfg.notify_wa_template || ''} onChange={e => setCfg({ ...cfg, notify_wa_template: e.target.value })}/>
                  <span style={{fontSize:12,color:'#b45309'}}>{tpls ? (tpls.detail || 'No templates returned — type the name, or check WhatsApp is configured on the platform.') : 'Loading templates…'}</span>
                </>
              )}
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3,width:120}}>Language
              <input className="senda-input" style={{height:34,fontSize:13}} value={cfg.notify_wa_language || ''} onChange={e => setCfg({ ...cfg, notify_wa_language: e.target.value })}/>
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:3,width:160}}>SMS sender ID
              <input className="senda-input" style={{height:34,fontSize:13}} value={cfg.billing_sms_sender_id || ''} onChange={e => setCfg({ ...cfg, billing_sms_sender_id: e.target.value })}/>
            </label>
          </div>
          <div style={{fontSize:12,color:'#64748b',marginTop:6}}>The template must have exactly one body variable ({'{{1}}'}) — the alert text fills it. Only <b>APPROVED</b> templates can send.</div>
          <button className="senda-btn senda-btn-sm" style={{marginTop:10}} onClick={saveCfg}>Save channels</button>
        </div>
      )}

      {/* Failing right now */}
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16,marginBottom:16}}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a',marginBottom:2}}>Failing right now {failing.length > 0 && <span style={{color:'#b91c1c'}}>({failing.length})</span>}</div>
        <div style={{fontSize:12,color:'#64748b',marginBottom:10}}>Organizations with calls that are not connecting, and no connected call since. Send the alert now, or let the automatic watcher do it.</div>
        {loading ? <div style={{color:'#64748b',fontSize:13}}>Loading…</div> : failing.length === 0 ? (
          <div style={{color:'#16a34a',fontSize:13}}>✓ No organizations are currently failing to connect.</div>
        ) : failing.map(f => (
          <div key={f.tenant_id} style={{display:'flex',alignItems:'center',gap:12,padding:'8px 0',borderTop:'1px solid #f1f5f9'}}>
            <div style={{flex:1}}>
              <div style={{fontWeight:600,color:'#0f172a',fontSize:13}}>{f.name}</div>
              <div style={{fontSize:12,color:'#b91c1c'}}>{f.failed_calls} failed call{f.failed_calls === 1 ? '' : 's'} · failing for {f.minutes_failing} min · since {fmtT(f.since)}</div>
            </div>
            <button className="senda-btn senda-btn-sm" disabled={!!busy[f.tenant_id]} onClick={() => sendNow(f.tenant_id, f.name)}>{busy[f.tenant_id] ? 'Sending…' : 'Send alert now'}</button>
          </div>
        ))}
      </div>

      {/* Alert log */}
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,padding:16}}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a',marginBottom:4}}>Alerts sent</div>
        {/* Summary: how many real email addresses and phone numbers were sent to successfully across every send below.
            "Sent" means the mail server / SMS provider accepted it — not a carrier delivery receipt. */}
        {(() => {
          const listOf = (s) => (s || '').split(',').map(x => x.trim()).filter(Boolean);
          const emailsReached = alerts.reduce((n, a) => n + (a.emailed ? listOf(a.recipients_emails).length : 0), 0);
          const smsReached    = alerts.reduce((n, a) => n + (a.sms_sent ? listOf(a.recipients_phones).length : 0), 0);
          return (
            <div style={{fontSize:12,color:'#64748b',marginBottom:12}}>
              Across {alerts.length} send{alerts.length === 1 ? '' : 's'}: <b style={{color:'#166534'}}>{emailsReached}</b> email address{emailsReached === 1 ? '' : 'es'} and <b style={{color:'#166534'}}>{smsReached}</b> phone number{smsReached === 1 ? '' : 's'} sent to successfully. <span style={{color:'#64748b'}}>“Sent” = accepted by the mail server / SMS provider, not a carrier delivery receipt.</span>
            </div>
          );
        })()}
        {alerts.length === 0 ? <div style={{color:'#64748b',fontSize:13}}>No alerts have been sent yet.</div> : (
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:12.5}}>
              <thead><tr style={{textAlign:'left',color:'#64748b',borderBottom:'2px solid #e2e8f0'}}>
                <th style={{padding:'6px 8px'}}>Time</th><th style={{padding:'6px 8px'}}>Organization</th><th style={{padding:'6px 8px'}}>How</th>
                <th style={{padding:'6px 8px'}}>Channels</th><th style={{padding:'6px 8px'}}>Sent to (real recipients)</th><th style={{padding:'6px 8px'}}>Message</th>
              </tr></thead>
              <tbody>
                {alerts.map(a => {
                  const emails = (a.recipients_emails || '').split(',').map(x => x.trim()).filter(Boolean);
                  const phones = (a.recipients_phones || '').split(',').map(x => x.trim()).filter(Boolean);
                  return (
                  <tr key={a.id} style={{borderBottom:'1px solid #f1f5f9',verticalAlign:'top'}}>
                    <td style={{padding:'6px 8px',whiteSpace:'nowrap',color:'#475569'}}>{fmtT(a.created_at)}</td>
                    <td style={{padding:'6px 8px',color:'#0f172a'}}>{a.tenant}{a.failed_calls ? <div style={{color:'#64748b'}}>{a.failed_calls} failed</div> : null}</td>
                    <td style={{padding:'6px 8px'}}><span style={{padding:'1px 7px',borderRadius:999,fontSize:12,background: a.trigger === 'auto' ? '#e0e7ff' : '#f1f5f9',color:'#475569'}}>{a.trigger === 'auto' ? 'automatic' : 'manual'}</span></td>
                    <td style={{padding:'6px 8px',whiteSpace:'nowrap'}}>
                      <Chip ok={a.sms_sent} label="SMS" reason={a.sms_reason}/>
                      <Chip ok={a.whatsapp_sent} label="WhatsApp" reason={a.whatsapp_reason}/>
                      <Chip ok={a.emailed} label="Email"/>
                    </td>
                    <td style={{padding:'6px 8px',color:'#64748b',maxWidth:280,fontSize:12}}>
                      <div style={{display:'flex',flexDirection:'column',gap:4}}>
                        <div title={phones.join('\n')}>
                          <b style={{color: a.sms_sent ? '#166534' : '#b91c1c'}}>SMS → {phones.length} number{phones.length === 1 ? '' : 's'}</b>
                          {phones.length ? <span> · {phones.join(', ')}</span> : <span style={{color:'#64748b'}}> · none on file</span>}
                        </div>
                        <div title={emails.join('\n')}>
                          <b style={{color: a.emailed ? '#166534' : '#b91c1c'}}>Email → {emails.length} address{emails.length === 1 ? '' : 'es'}</b>
                          {emails.length ? <span> · {emails.join(', ')}</span> : <span style={{color:'#64748b'}}> · none on file</span>}
                        </div>
                      </div>
                    </td>
                    <td style={{padding:'6px 8px',color:'#475569',maxWidth:300}}>{a.message}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

export default VoiceAlertsTab;
