import React, { useEffect, useState } from 'react';
import { AppContext, BRAND, PagerFooter, VOICE_BASE_URL, getToken, todayIso, useAdminPageSize, voiceAdminFetch } from '../core';

// Analysis Emails (SENDA staff): per organization, the language of its call-analysis emails and exactly who receives them,
// and the log of every email sent (who, when, which organization). The organization cannot change or see any of this.
export function AnalysisEmailsTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [orgs, setOrgs]       = useState([]);
  const [error, setError]     = useState(null);
  const [edit, setEdit]       = useState(null);           // { tenant_id, tenant, language, recipient_mode, text }
  const [busy, setBusy]       = useState(false);
  const [quick, setQuick]     = useState({});            // tenant_id -> text typed in the row's "Add an email" box
  const [quickBusy, setQuickBusy] = useState(null);         // tenant_id being saved
  const [fOrg, setFOrg]       = useState('');
  const [fRecipient, setFRecipient] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fDays, setFDays]     = useState('30');
  const [page, setPage]       = useState(1);
  const [log, setLog]         = useState({ count: 0, results: [] });
  const [logTick, setLogTick] = useState(0);
  const [PAGE, setPageSize] = useAdminPageSize('deliveries');
  // "Send a report now": any organization, the last 24 hours / 7 days or a day or week in the past, to any address typed here.
  const todayIso = new Date().toISOString().slice(0, 10);
  const [sn, setSn]         = useState({ tenant_id: '', period: '24h', date: todayIso, to: '', lang: '' });
  const [snBusy, setSnBusy] = useState(false);
  const [snNote, setSnNote] = useState(null);
  const errText = (res, fallback) => {
    if (typeof res.error === 'string') return res.error;
    const e = res.error || res.data;
    if (e && typeof e === 'object') return Object.values(e).flat().join(' ') || fallback;
    return fallback;
  };

  const loadOrgs = () => voiceAdminFetch('/audio/admin/delivery/', {}, onLogout).then(res => {
    if (!res.success) { setError(errText(res, 'Could not load the organizations.')); return; }
    setError(null); setOrgs(res.data || []);
  });
  useEffect(() => { loadOrgs(); }, [onLogout]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [fOrg, fRecipient, fStatus, fDays]);
  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), page_size: String(PAGE) });
    if (fOrg) params.set('tenant', fOrg);
    if (fRecipient.trim()) params.set('recipient', fRecipient.trim());
    if (fStatus) params.set('status', fStatus);
    if (fDays) params.set('days', fDays);
    const id = setTimeout(() => {
      voiceAdminFetch(`/audio/admin/deliveries/?${params}`, {}, onLogout).then(res => { if (res.success) setLog(res.data); });
    }, fRecipient ? 300 : 0);
    return () => clearTimeout(id);
  }, [fOrg, fRecipient, fStatus, fDays, page, PAGE, onLogout, logTick]);

  const snOrg = orgs.find(o => o.tenant_id === sn.tenant_id);
  const snNeedsDate = sn.period === 'day' || sn.period === 'week';
  const snLang = sn.lang || (snOrg ? snOrg.language : 'sw');
  const snPreview = async () => {
    if (!sn.tenant_id) { showToast?.('Choose an organization first.', 'error'); return; }
    const token = getToken();
    const q = snNeedsDate
      ? `days=${sn.period === 'week' ? 7 : 1}&date=${sn.date}`
      : `days=${sn.period === '7d' ? 7 : 1}&hours=${sn.period === '7d' ? 168 : 24}&date=${todayIso}`;
    const res = await fetch(`${VOICE_BASE_URL}/audio/admin/daily-report/${sn.tenant_id}/?output=pdf&lang=${snLang}&${q}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { showToast?.(res.status === 501 ? 'The PDF library is not installed on the server yet.' : 'Could not build the preview.', 'error'); return; }
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  };
  const snSend = () => {
    if (!sn.tenant_id) { showToast?.('Choose an organization first.', 'error'); return; }
    if (snNeedsDate && !sn.date) { showToast?.('Choose the date.', 'error'); return; }
    const where = sn.to.trim() ? sn.to.trim() : 'the addresses assigned to ' + (snOrg?.tenant || 'the organization');
    if (!window.confirm(`Send ${snOrg?.tenant}'s report now, as a PDF, to ${where}?`)) return;
    const body = { period: sn.period, lang: snLang };
    if (snNeedsDate) body.date = sn.date;
    if (sn.to.trim()) body.to = sn.to.trim();
    setSnBusy(true); setSnNote(null);
    voiceAdminFetch(`/audio/admin/send-report/${sn.tenant_id}/`, { method: 'POST', body: JSON.stringify(body) }, onLogout).then(res => {
      setSnBusy(false);
      if (!res.success) { const m = errText(res, 'Could not send the report.'); setSnNote({ ok: false, text: m }); showToast?.(m, 'error'); return; }
      const sent = res.data?.sent ?? 0;
      const m = sent ? `Sent to ${(res.data.recipients || []).join(', ')}. Check the inbox, and the log below.` : 'Nothing was sent.';
      setSnNote({ ok: !!sent, text: m }); showToast?.(m, sent ? 'success' : 'error');
      loadOrgs(); setLogTick(t => t + 1);
    });
  };
  const startEdit = (o) => { setTimeout(() => document.getElementById('analysis-edit-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); setEdit({ tenant_id: o.tenant_id, tenant: o.tenant, language: o.language, recipient_mode: o.recipient_mode, text: (o.assigned_recipients || []).join('\n'), defaults: o.owners_and_admins, extras: o.tenant_extra_addresses, daily: !!o.daily_report_enabled, weekly: !!o.weekly_report_enabled }); };
  // Opens the call-analysis email exactly as the organization receives it (its latest real analysis, or a marked sample). Nothing is sent.
  const previewAnalysisEmail = async (kind) => {
    const token = getToken();
    const res = await fetch(`${VOICE_BASE_URL}/audio/admin/email-preview/${edit.tenant_id}/?kind=${kind}&lang=${edit.language}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { showToast?.('Could not build the preview.', 'error'); return; }
    window.open(URL.createObjectURL(await res.blob()), '_blank');
  };
  // Opens the report exactly as it would be sent, without sending anything.
  const preview = async (output, days = 1, hours = 0) => {
    const token = getToken();
    const res = await fetch(`${VOICE_BASE_URL}/audio/admin/daily-report/${edit.tenant_id}/?output=${output}&days=${days}&lang=${edit.language}&date=${new Date().toISOString().slice(0, 10)}${hours ? `&hours=${hours}` : ''}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
    if (!res.ok) { showToast?.(res.status === 501 ? 'The PDF library is not installed on the server yet.' : 'Could not build the preview.', 'error'); return; }
    const blob = await res.blob();
    window.open(URL.createObjectURL(blob), '_blank');
  };
  // Sends the report now (a one-page PDF plus an email) to the addresses assigned to this organization, for the last 24 hours or the last 7 days.
  const sendNow = (period) => {
    const label = period === '24h' ? 'the last 24 hours' : 'the last 7 days';
    if (!window.confirm(`Send ${edit.tenant}'s report for ${label} now, as a PDF, to the addresses assigned to receive it?\n\nIf you changed the addresses above, press Save first.`)) return;
    setBusy(true);
    voiceAdminFetch(`/audio/admin/send-report/${edit.tenant_id}/`, { method: 'POST', body: JSON.stringify({ period }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.(errText(res, 'Could not send the report.'), 'error'); return; }
      const sent = res.data?.sent ?? 0;
      showToast?.(sent ? `Sent to ${(res.data.recipients || []).join(', ')}.` : 'Nothing was sent.', sent ? 'success' : 'error');
      loadOrgs();
      setLogTick(t => t + 1);
    });
  };
  const save = () => {
    setBusy(true);
    voiceAdminFetch(`/audio/admin/delivery/${edit.tenant_id}/`, { method: 'PUT', body: JSON.stringify({ language: edit.language, recipient_mode: edit.recipient_mode, assigned_recipients: edit.text, daily_report_enabled: edit.daily, weekly_report_enabled: edit.weekly }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.(errText(res, 'Could not save.'), 'error'); return; }
      showToast?.(`Saved for ${edit.tenant}.`, 'success');
      setEdit(null); loadOrgs();
    });
  };
  const saveAssigned = (o, list, okText) => {
    setQuickBusy(o.tenant_id);
    voiceAdminFetch(`/audio/admin/delivery/${o.tenant_id}/`, { method: 'PUT', body: JSON.stringify({ assigned_recipients: list }) }, onLogout).then(res => {
      setQuickBusy(null);
      if (!res.success) { showToast?.(errText(res, 'Could not save.'), 'error'); return; }
      showToast?.(okText, 'success');
      loadOrgs();
    });
  };
  const addQuick = (o, fixed) => {
    const typed = String(fixed ?? quick[o.tenant_id] ?? '').split(/[,\s;]+/).map(s => s.trim().toLowerCase()).filter(Boolean);
    if (!typed.length) { showToast?.('Type the email address first.', 'error'); return; }
    const bad = typed.filter(x => !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(x));
    if (bad.length) { showToast?.(`Not a valid email address: ${bad.join(', ')}`, 'error'); return; }
    saveAssigned(o, Array.from(new Set([...(o.assigned_recipients || []), ...typed])), `Added ${typed.join(', ')}. It now receives ${o.tenant}'s reports.`);
    setQuick(q => ({ ...q, [o.tenant_id]: '' }));
  };
  const removeQuick = (o, address) => {
    if (!window.confirm(`Stop sending ${o.tenant}'s reports to ${address}?`)) return;
    saveAssigned(o, (o.assigned_recipients || []).filter(x => x !== address), `Removed ${address}.`);
  };
  const fmt = (t) => t ? new Date(t).toLocaleString() : '—';
  const th = {padding:'9px 12px',fontSize:12,fontWeight:600,color:'#64748b',textAlign:'left',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'9px 12px',fontSize:12.5,verticalAlign:'top',color:'#334155'};
  const sel = {height:34,fontSize:12.5,width:'auto',minWidth:120};
  const KIND = { instant:'After the call', digest:'Digest', daily:'Daily report', weekly:'Weekly report', voicemail:'Voicemail alert', manual:'Sent on request', test:'Test' };

  return (
    <div style={{padding:'22px 24px',maxWidth:1500,margin:'0 auto'}}>
      <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>Analysis Emails</h2>
      <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 14px'}}>
        Set the language and recipients of each org's call-analysis emails. Full send log below. Timing lives under Voice Numbers → Report and summary emails.
      </p>
      {error && <div style={{color:'#b91c1c',fontSize:13,marginBottom:10}}>{error}</div>}

      <div style={{background:'#fff',border:'2px solid #dbeafe',borderRadius:12,padding:'14px 16px',marginBottom:16}}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Send a report now</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 10px',lineHeight:1.5}}>
          Send any organization's report (the PDF plus the email) right now, for the last 24 hours, the last 7 days, or a specific date (choose "A specific date" under Report, then pick the day), to any address you type here. Use it to check a change on your own
          address first. Leave "Send to" empty to use the addresses assigned to the organization. Every send is written to the log below.
        </p>
        <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'flex-end'}}>
          <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>Organization
            <select className="senda-input" style={{...sel,height:36,minWidth:200}} value={sn.tenant_id} onChange={e => setSn({ ...sn, tenant_id: e.target.value })}>
              <option value="">Choose…</option>{orgs.map(o => <option key={o.tenant_id} value={o.tenant_id}>{o.tenant}</option>)}
            </select>
          </label>
          <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>Report
            <select className="senda-input" style={{...sel,height:36,minWidth:190}} value={sn.period} onChange={e => setSn({ ...sn, period: e.target.value })}>
              <option value="24h">Last 24 hours</option><option value="7d">Last 7 days</option>
              <option value="day">A specific date (pick a day)</option><option value="week">A specific week (pick its last day)</option>
            </select>
          </label>
          {snNeedsDate && (
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>{sn.period === 'week' ? 'Week ending on (last day of the 7)' : 'Pick the date'}
              <input type="date" className="senda-input" style={{height:36,fontSize:13}} max={todayIso} value={sn.date} onChange={e => setSn({ ...sn, date: e.target.value })}/>
            </label>
          )}
          <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>Language
            <select className="senda-input" style={{...sel,height:36}} value={snLang} onChange={e => setSn({ ...sn, lang: e.target.value })}>
              <option value="sw">Swahili</option><option value="en">English</option>
            </select>
          </label>
        </div>
        <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2,marginTop:10}}>Send to (one or more addresses, separated by commas, up to 5)
          <input className="senda-input" style={{height:36,fontSize:13}} value={sn.to} onChange={e => setSn({ ...sn, to: e.target.value })} placeholder="you@example.com"/>
        </label>
        {snOrg && snOrg.effective_recipients?.length > 0 && (
          <div style={{fontSize:12,color:'#64748b',marginTop:4}}>
            Assigned to {snOrg.tenant}: {snOrg.effective_recipients.join(', ')} <button onClick={() => setSn({ ...sn, to: snOrg.effective_recipients.join(', ') })} style={{border:'none',background:'none',color:BRAND,fontWeight:700,cursor:'pointer',fontSize:12}}>use these</button>
          </div>
        )}
        <div style={{display:'flex',gap:8,marginTop:12,alignItems:'center',flexWrap:'wrap'}}>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={snPreview}>Preview the PDF</button>
          <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={snBusy} onClick={snSend}>{snBusy ? 'Sending…' : 'Send now'}</button>
          {snNote && <span style={{fontSize:12.5,fontWeight:600,color:snNote.ok ? '#15803d' : '#b91c1c'}}>{snNote.text}</span>}
        </div>
      </div>

      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden',marginBottom:16}}>
        <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'#f8fafc'}}><th style={th}>Organization</th><th style={th}>Language</th><th style={th}>Who receives it</th><th style={th}>Last 30 days</th><th style={th}></th></tr></thead>
            <tbody>
              {orgs.length === 0 && <tr><td colSpan={5} style={{...td,color:'#64748b'}}>No organizations yet.</td></tr>}
              {orgs.map(o => (
                <tr key={o.tenant_id} style={{borderTop:'1px solid #f1f5f9'}}>
                  <td style={td}><b>{o.tenant}</b><div style={{fontSize:12,color:'#64748b'}}>{o.ai_enabled ? 'AI analysis on' : 'AI analysis off'}{o.email_on ? '' : ' · email switched off by the organization'}{o.daily_report_enabled ? ' · daily report on' : ''}{o.weekly_report_enabled ? ' · weekly report on' : ''}</div></td>
                  <td style={td}>{o.language === 'en' ? 'English' : 'Swahili'}</td>
                  <td style={td}>
                    {o.effective_recipients.length === 0
                      ? <div style={{fontSize:12,fontWeight:700,color:'#b91c1c'}}>NOBODY: no address is assigned, so no report or analysis email is sent. Add one below.</div>
                      : <>
                          <div style={{fontSize:12,fontWeight:700,color:'#15803d'}}>{o.recipient_mode === 'everyone' ? 'OWNERS, ADMINS, THE AGENT + ASSIGNED' : 'ONLY THESE RECEIVE IT'}</div>
                          {o.effective_recipients.map(a => <div key={a}>{a}{o.assigned_recipients.includes(a) ? <><span style={{color:'#64748b'}}> (assigned by you)</span> <button type="button" title="Remove this address" disabled={quickBusy === o.tenant_id} onClick={() => removeQuick(o, a)} style={{border:'none',background:'none',color:'#b91c1c',cursor:'pointer',fontWeight:700,fontSize:12}}>✕</button></> : (o.tenant_extra_addresses.includes(a) ? <span style={{color:'#64748b'}}> (organization's list)</span> : null)}</div>)}
                        </>}
                    {o.recipient_mode !== 'everyone' && o.owners_and_admins.filter(a => !o.effective_recipients.includes(a)).length > 0 && (
                      <div style={{fontSize:12,color:'#64748b',marginTop:4,lineHeight:1.9}}>Not included (click to add):{' '}
                        {o.owners_and_admins.filter(a => !o.effective_recipients.includes(a)).map(a => (
                          <button key={a} type="button" title="Add this address to the people who receive the reports" disabled={quickBusy === o.tenant_id} onClick={() => addQuick(o, a)}
                            style={{border:'1px solid #dbeafe',background:'#eff6ff',color:BRAND,borderRadius:99,padding:'1px 9px',fontSize:12,fontWeight:700,cursor:'pointer',marginRight:4}}>+ {a}</button>
                        ))}
                      </div>
                    )}
                    <div style={{display:'flex',gap:6,marginTop:8,alignItems:'center'}}>
                      <input className="senda-input" style={{height:30,fontSize:12,width:210}} type="email" placeholder="Add an email to receive the reports" value={quick[o.tenant_id] || ''}
                        onChange={e => setQuick(q => ({ ...q, [o.tenant_id]: e.target.value }))} onKeyDown={e => { if (e.key === 'Enter') addQuick(o); }}/>
                      <button type="button" className="senda-btn senda-btn-sm senda-btn-primary" disabled={quickBusy === o.tenant_id} onClick={() => addQuick(o)}>{quickBusy === o.tenant_id ? 'Saving…' : 'Add'}</button>
                    </div>
                  </td>
                  <td style={td}>{o.sent_30d} sent{o.failed_30d ? <b style={{color:'#b91c1c'}}> · {o.failed_30d} failed</b> : null}<div style={{fontSize:12,color:'#64748b'}}>last: {fmt(o.last_sent_at)}</div></td>
                  <td style={td}>
                    <button onClick={() => startEdit(o)} style={{border:'none',background:'none',color:BRAND,fontWeight:700,cursor:'pointer'}}>Edit</button>
                    <button onClick={() => setFOrg(o.tenant_id)} style={{border:'none',background:'none',color:BRAND,fontWeight:700,cursor:'pointer'}}>Log</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {edit && (
        <div id="analysis-edit-panel" style={{background:'#fff',border:'2px solid #dbeafe',borderRadius:12,padding:'12px 16px',marginBottom:16}}>
          <div style={{fontSize:14,fontWeight:700,marginBottom:8}}>{edit.tenant}</div>
          <div style={{display:'flex',gap:14,flexWrap:'wrap',marginBottom:10}}>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>Language of the analysis email
              <select className="senda-input" style={{...sel,height:34}} value={edit.language} onChange={e => setEdit({ ...edit, language: e.target.value })}>
                <option value="sw">Swahili</option><option value="en">English</option>
              </select>
            </label>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>Who receives it
              <select className="senda-input" style={{...sel,height:34,minWidth:280}} value={edit.recipient_mode} onChange={e => setEdit({ ...edit, recipient_mode: e.target.value })}>
                <option value="default">Only assigned addresses: the organization's own list + the ones I add below</option>
                <option value="assigned_only">Only the addresses I add below (ignore the organization's own list)</option>
                <option value="everyone">Owners, admins, the agent and extra addresses (older rule)</option>
              </select>
            </label>
          </div>
          {edit.recipient_mode !== 'everyone' && (
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2,marginBottom:10}}>Addresses I assign (one per line or separated by commas)
              <textarea className="senda-input" style={{height:90,padding:8,fontSize:13}} value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} placeholder="manager@company.com"/>
            </label>
          )}
          <div style={{borderTop:'1px solid #e2e8f0',paddingTop:10,marginBottom:10}}>
            <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>The analysis email</div>
            <p style={{fontSize:12,color:'#64748b',margin:'3px 0 6px'}}>Preview what the organization gets, in the language above. Not sent.</p>
            <div style={{display:'flex',gap:8,marginBottom:12}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => previewAnalysisEmail('instant')}>Preview the email after each call</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => previewAnalysisEmail('digest')}>Preview the digest email</button>
            </div>
          </div>
          <div style={{borderTop:'1px solid #e2e8f0',paddingTop:10,marginBottom:10}}>
            <label style={{fontSize:13,fontWeight:700,color:'#0f172a',display:'flex',alignItems:'center',gap:8}}>
              <input type="checkbox" checked={edit.daily} onChange={e => setEdit({ ...edit, daily: e.target.checked })}/>
              Send the Daily Call Intelligence Report (one-page PDF + email) every evening
            </label>
            <p style={{fontSize:12,color:'#64748b',margin:'3px 0 6px'}}>
              Sent once a day after 18:00 in the org's time zone, to the same addresses and language. Preview shows today so far; not sent.
            </p>
            <div style={{display:'flex',gap:8}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => preview('html')}>Preview email</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => preview('pdf')}>Preview PDF</button>
            </div>
            <label style={{fontSize:13,fontWeight:700,color:'#0f172a',display:'flex',alignItems:'center',gap:8,marginTop:10}}>
              <input type="checkbox" checked={edit.weekly} onChange={e => setEdit({ ...edit, weekly: e.target.checked })}/>
              Also send the Weekly report (the week just ended) every Monday morning
            </label>
            <div style={{display:'flex',gap:8,marginTop:6}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => preview('html', 7)}>Preview weekly email</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => preview('pdf', 7)}>Preview weekly PDF</button>
            </div>
          </div>
          <div style={{borderTop:'1px solid #e2e8f0',paddingTop:10,marginBottom:10}}>
            <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Send the report now</div>
            <p style={{fontSize:12,color:'#64748b',margin:'3px 0 6px'}}>
              PDF and email to the assigned addresses, in the language above, covering the last 24 hours or 7 days. Preview first; not sent.
            </p>
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => preview('pdf', 1, 24)}>Preview last 24 hours (PDF)</button>
              <button className="senda-btn senda-btn-sm" disabled={busy} onClick={() => sendNow('24h')}>Send last 24 hours now</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => preview('pdf', 7, 168)}>Preview last 7 days (PDF)</button>
              <button className="senda-btn senda-btn-sm" disabled={busy} onClick={() => sendNow('7d')}>Send last 7 days now</button>
            </div>
          </div>
          <p style={{fontSize:12,color:'#64748b',margin:'0 0 8px'}}>Only assigned addresses get the analysis and the daily/weekly reports. English uses the English version; if a call has none, that email goes in Swahili and says so.</p>
          <div style={{display:'flex',gap:8}}>
            <button className="senda-btn senda-btn-sm" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}

      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:8}}>
        <span style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Emails sent</span>
        <select className="senda-input" value={fOrg} onChange={e => setFOrg(e.target.value)} style={{...sel,minWidth:200}} aria-label="Organization">
          <option value="">All organizations</option>{orgs.map(o => <option key={o.tenant_id} value={o.tenant_id}>{o.tenant}</option>)}
        </select>
        <input className="senda-input" value={fRecipient} onChange={e => setFRecipient(e.target.value)} placeholder="Search an email address" style={{height:36,fontSize:13,width:220}}/>
        <select className="senda-input" value={fStatus} onChange={e => setFStatus(e.target.value)} style={sel} aria-label="Result"><option value="">Sent and failed</option><option value="sent">Sent</option><option value="failed">Failed</option></select>
        <select className="senda-input" value={fDays} onChange={e => setFDays(e.target.value)} style={sel} aria-label="Period"><option value="1">Last 24 hours</option><option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="">All time</option></select>
      </div>
      <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
        <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'#f8fafc'}}><th style={th}>Time</th><th style={th}>Organization</th><th style={th}>Sent to</th><th style={th}>Type</th><th style={th}>Language</th><th style={th}>Calls</th><th style={th}>Result</th></tr></thead>
            <tbody>
              {log.results.length === 0 && <tr><td colSpan={7} style={{...td,color:'#64748b'}}>No emails match.</td></tr>}
              {log.results.map(r => (
                <tr key={r.id} style={{borderTop:'1px solid #f1f5f9'}} title={r.subject}>
                  <td style={td}>{fmt(r.sent_at)}</td><td style={td}><b>{r.tenant}</b></td><td style={td}>{r.recipient}</td>
                  <td style={td}>{KIND[r.kind] || r.kind}</td><td style={td}>{r.language === 'en' ? 'English' : 'Swahili'}</td><td style={td}>{r.calls_included}</td>
                  <td style={{...td,fontWeight:700,color:r.status === 'sent' ? '#15803d' : '#b91c1c'}}>{r.status === 'sent' ? 'Sent' : 'Failed'}{r.error ? <div style={{fontWeight:500,fontSize:12,color:'#64748b'}}>{r.error}</div> : null}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <PagerFooter pageSize={PAGE} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={page * PAGE < log.count} count={log.count} label="emails" />
      </div>
    </div>
  );
}

export default AnalysisEmailsTab;
