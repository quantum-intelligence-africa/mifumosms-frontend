import React, { useEffect, useState } from 'react';
import { AppContext, BRAND, VOICE_BASE_URL, getToken, todayIso, voiceAdminFetch } from '../core';

// WhatsApp Reports (SENDA staff): the call-center report sent on WhatsApp as a PDF. Per organization: who receives it, the language, a "send now"
// for any period, and the log of every WhatsApp sent (who, when, which organization). The organization cannot change or see any of this.
export function AnalysisWhatsAppTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [orgs, setOrgs]     = useState([]);
  const [error, setError]   = useState(null);
  const [cfg, setCfg]       = useState(null);            // the approved template reports use (platform-wide) + whether SENDA's number is ready
  const [cfgBusy, setCfgBusy] = useState(false);
  const [edit, setEdit]     = useState(null);            // { tenant_id, tenant, language, on, text }
  const [busy, setBusy]     = useState(false);
  const [fOrg, setFOrg]     = useState('');
  const [fRecipient, setFRecipient] = useState('');
  const [fStatus, setFStatus] = useState('');
  const [fDays, setFDays]   = useState('30');
  const [page, setPage]     = useState(1);
  const [log, setLog]       = useState({ count: 0, results: [], page_size: 25 });
  const [logTick, setLogTick] = useState(0);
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
  useEffect(() => { loadOrgs(); voiceAdminFetch('/audio/admin/report-whatsapp/', {}, onLogout).then(res => { if (res.success) setCfg(res.data); }).catch(() => {}); }, [onLogout]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { setPage(1); }, [fOrg, fRecipient, fStatus, fDays]);
  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), page_size: '25' });
    if (fOrg) params.set('tenant', fOrg);
    if (fRecipient.trim()) params.set('recipient', fRecipient.trim());
    if (fStatus) params.set('status', fStatus);
    if (fDays) params.set('days', fDays);
    voiceAdminFetch(`/audio/admin/whatsapp-log/?${params}`, {}, onLogout).then(res => { if (res.success) setLog(res.data); }).catch(() => {});
  }, [page, fOrg, fRecipient, fStatus, fDays, logTick, onLogout]);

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
    const where = sn.to.trim() || (snOrg?.whatsapp_recipients?.length ? snOrg.whatsapp_recipients.join(', ') : 'the assigned numbers');
    if (!window.confirm(`Send ${snOrg?.tenant}'s report now, as a PDF on WhatsApp, to ${where}?`)) return;
    const body = { period: sn.period, lang: snLang };
    if (snNeedsDate) body.date = sn.date;
    if (sn.to.trim()) body.to = sn.to.trim();
    setSnBusy(true); setSnNote(null);
    voiceAdminFetch(`/audio/admin/send-report-whatsapp/${sn.tenant_id}/`, { method: 'POST', body: JSON.stringify(body) }, onLogout).then(res => {
      setSnBusy(false);
      if (!res.success) {
        const m = errText(res, 'WhatsApp did not accept it. Check the template name and that it is approved.');
        setSnNote({ ok: false, text: m }); showToast?.(m, 'error'); setLogTick(t => t + 1); return;
      }
      const m = `Sent to ${(res.data.recipients || []).join(', ')}. Check the phone, and the log below.`;
      setSnNote({ ok: true, text: m }); showToast?.(m, 'success'); loadOrgs(); setLogTick(t => t + 1);
    });
  };
  const refreshCfg = () => {
    setCfgBusy(true);
    voiceAdminFetch('/audio/admin/report-whatsapp/?refresh=1', {}, onLogout).then(res => {
      setCfgBusy(false);
      if (!res.success) { showToast?.(errText(res, 'Could not read the templates from WhatsApp.'), 'error'); return; }
      setCfg(res.data); showToast?.('Read again from WhatsApp.', 'success');
    }).catch(() => setCfgBusy(false));
  };
  const saveCfg = () => {
    setCfgBusy(true);
    voiceAdminFetch('/audio/admin/report-whatsapp/', { method: 'PUT', body: JSON.stringify({ template_name: cfg.template_name, language_code: cfg.language_code }) }, onLogout).then(res => {
      setCfgBusy(false);
      if (!res.success) { showToast?.(errText(res, 'Could not save the template.'), 'error'); return; }
      setCfg(res.data); showToast?.(res.data.automatic ? 'Saved. The template is chosen automatically.' : 'WhatsApp template saved.', 'success');
    });
  };
  const startEdit = (o) => setEdit({ tenant_id: o.tenant_id, tenant: o.tenant, language: o.language, on: !!o.whatsapp_enabled, text: (o.whatsapp_recipients || []).join('\n') });
  const save = () => {
    setBusy(true);
    voiceAdminFetch(`/audio/admin/delivery/${edit.tenant_id}/`, { method: 'PUT', body: JSON.stringify({ language: edit.language, whatsapp_enabled: edit.on, whatsapp_recipients: edit.text }) }, onLogout).then(res => {
      setBusy(false);
      if (!res.success) { showToast?.(errText(res, 'Could not save.'), 'error'); return; }
      showToast?.(`Saved for ${edit.tenant}.`, 'success');
      setEdit(null); loadOrgs();
    });
  };

  const fmt = (t) => t ? new Date(t).toLocaleString() : '—';
  const th = {padding:'9px 12px',fontSize:12,fontWeight:600,color:'#64748b',textAlign:'left',whiteSpace:'nowrap',background:'#f8fafc',borderBottom:'1px solid #e5e9f0'};
  const td = {padding:'9px 12px',fontSize:12.5,verticalAlign:'top',color:'#334155'};
  const sel = {height:34,fontSize:12.5,width:'auto',minWidth:120};
  const KIND = { daily:'Daily report', weekly:'Weekly report', manual:'Sent on request', test:'Test' };
  const card = {background:'#fff',border:'1px solid #e2e8f0',borderRadius:10,overflow:'hidden',marginBottom:16};
  const pages = Math.max(1, Math.ceil((log.count || 0) / (log.page_size || 25)));

  return (
    <div style={{padding:'22px 24px',maxWidth:1500,margin:'0 auto'}}>
      <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0,letterSpacing:'-.01em'}}>WhatsApp Reports</h2>
      <p style={{fontSize:12.5,color:'#64748b',margin:'3px 0 14px'}}>
        The call-center report as a PDF on WhatsApp, on the same schedule as email. Pick who receives it per organization. Full send log below.
      </p>
      {error && <div style={{color:'#b91c1c',fontSize:13,marginBottom:10}}>{error}</div>}

      {cfg && (() => {
        const own = cfg._own ?? !!cfg.template_name;                         // true = staff picked a template; false = automatic
        const available = cfg.available || [];
        const langName = (c) => ({ sw: 'Swahili', en: 'English' }[String(c).split('_')[0]] || c);
        const describe = (lang) => cfg.resolved?.[lang] ? `${cfg.resolved[lang].name} (${cfg.resolved[lang].language})` : null;
        const autoOk = !!(cfg.resolved?.sw || cfg.resolved?.en);
        const pill = (text, good) => <span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:good ? '#dcfce7' : '#fef3c7',color:good ? '#166534' : '#92400e'}}>{text}</span>;
        const radio = (checked, label, onPick, sub) => (
          <label style={{display:'flex',gap:8,alignItems:'flex-start',cursor:'pointer',padding:'6px 0'}}>
            <input type="radio" checked={checked} onChange={onPick} style={{marginTop:3}}/>
            <span><b style={{fontSize:13,color:'#0f172a'}}>{label}</b>{sub}</span>
          </label>);
        return (
          <div style={{...card,padding:'12px 16px'}}>
            <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap'}}>
              <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Template</div>
              {pill(cfg.number_ready ? "SENDA's WhatsApp number is ready" : "SENDA's WhatsApp number is not saved or not active (Admin, WhatsApp, Credentials)", cfg.number_ready)}
              {!own && (autoOk ? pill('Automatic: a template is chosen for you', true) : pill('Automatic: no approved template fits yet, nothing is sent', false))}
              {own && !cfg.template_name && pill('Pick a template below', false)}
            </div>
            <p style={{fontSize:12,color:'#64748b',margin:'6px 0 6px'}}>
              A template fits when it is <b>approved</b> by WhatsApp, has a <b>document</b> header (the PDF) and exactly 5 body variables in this order: {(cfg.variables || []).map((v, i) => `{{${i + 1}}} ${v}`).join(', ')}.
              Create it in Meta in Swahili (sw) and English (en); each report uses the language chosen for the organization.
            </p>
            {radio(!own, 'Choose it automatically (recommended)', () => setCfg({ ...cfg, _own: false, template_name: '' }),
              <div style={{fontSize:12,color:'#64748b',marginTop:2}}>
                {autoOk
                  ? <>Swahili reports use <b>{describe('sw') || 'nothing yet'}</b>; English reports use <b>{describe('en') || 'nothing yet'}</b>. It is read from WhatsApp, so a new approved template is picked up by itself.</>
                  : <>The approved template that fits is picked from WhatsApp for each report. None fits yet, so nothing is sent until one is approved.</>}
              </div>)}
            {radio(own, 'Use a template I choose', () => setCfg({ ...cfg, _own: true, template_name: cfg.template_name || (available[0]?.name || '') }),
              own ? (
                <div style={{marginTop:6}}>
                  {available.length > 0
                    ? <select value={cfg.template_name} onChange={e => setCfg({ ...cfg, _own: true, template_name: e.target.value })} className="senda-input" style={{height:36,fontSize:13,minWidth:280}}>
                        {!available.some(t => t.name === cfg.template_name) && <option value={cfg.template_name}>{cfg.template_name || 'Choose…'}</option>}
                        {available.map(t => <option key={t.name} value={t.name}>{t.name} ({t.languages.map(langName).join(' + ')})</option>)}
                      </select>
                    : <input value={cfg.template_name} onChange={e => setCfg({ ...cfg, _own: true, template_name: e.target.value })} placeholder="template_name" className="senda-input" style={{height:36,fontSize:13,minWidth:280}}/>}
                </div>) : null)}
            {cfg.templates_problem && <div style={{fontSize:12,color:'#92400e',marginTop:4}}>{cfg.templates_problem}</div>}
            <div style={{display:'flex',gap:8,flexWrap:'wrap',marginTop:8}}>
              <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={cfgBusy || (own && !cfg.template_name)} onClick={saveCfg}>{cfgBusy ? 'Working…' : 'Save'}</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={cfgBusy} onClick={refreshCfg}>Read the templates from WhatsApp again</button>
            </div>
          </div>);
      })()}

      <div style={{background:'#fff',border:'2px solid #dbeafe',borderRadius:12,padding:'14px 16px',marginBottom:16}}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Send a report now</div>
        <p style={{fontSize:12,color:'#64748b',margin:'3px 0 10px',lineHeight:1.5}}>
          Send any organization's report (the PDF) on WhatsApp right now, for the last 24 hours, the last 7 days, or a specific date, to any number you type here. Use it to check a change on your own
          phone first. Leave "Send to" empty to use the numbers assigned to the organization. Every send is written to the log below.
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
        <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2,marginTop:10}}>Send to (one or more WhatsApp numbers, separated by commas, up to 5)
          <input className="senda-input" style={{height:36,fontSize:13}} value={sn.to} onChange={e => setSn({ ...sn, to: e.target.value })} placeholder="0712 345 678"/>
        </label>
        {snOrg && snOrg.whatsapp_recipients?.length > 0 && (
          <div style={{fontSize:12,color:'#64748b',marginTop:4}}>
            Assigned to {snOrg.tenant}: {snOrg.whatsapp_recipients.join(', ')} <button onClick={() => setSn({ ...sn, to: snOrg.whatsapp_recipients.join(', ') })} style={{border:'none',background:'none',color:BRAND,fontWeight:700,cursor:'pointer',fontSize:12}}>use these</button>
          </div>
        )}
        <div style={{display:'flex',gap:8,marginTop:12,alignItems:'center',flexWrap:'wrap'}}>
          <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={snPreview}>Preview the PDF</button>
          <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={snBusy} onClick={snSend}>{snBusy ? 'Sending…' : 'Send now'}</button>
          {snNote && <span style={{fontSize:12.5,fontWeight:600,color:snNote.ok ? '#15803d' : '#b91c1c'}}>{snNote.text}</span>}
        </div>
      </div>

      <div style={card}>
        <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'#f8fafc'}}><th style={th}>Organization</th><th style={th}>Language</th><th style={th}>Who receives it</th><th style={th}>Last 30 days</th><th style={th}></th></tr></thead>
            <tbody>
              {orgs.length === 0 && <tr><td colSpan={5} style={{...td,color:'#64748b'}}>No organizations yet.</td></tr>}
              {orgs.map(o => (
                <tr key={o.tenant_id} style={{borderTop:'1px solid #f1f5f9'}}>
                  <td style={td}><b>{o.tenant}</b><div style={{fontSize:12,color:'#64748b'}}>{o.daily_report_enabled ? 'daily report on' : 'daily report off'}{o.weekly_report_enabled ? ' · weekly report on' : ''}</div></td>
                  <td style={td}>{o.language === 'en' ? 'English' : 'Swahili'}</td>
                  <td style={td}>
                    {!o.whatsapp_enabled
                      ? <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>OFF: not sent on WhatsApp</div>
                      : (o.whatsapp_recipients || []).length === 0
                        ? <div style={{fontSize:12,fontWeight:700,color:'#b91c1c'}}>NOBODY: no number is assigned, so nothing is sent</div>
                        : <>
                            <div style={{fontSize:12,fontWeight:700,color:'#15803d'}}>ONLY THESE RECEIVE IT</div>
                            {o.whatsapp_recipients.map(n => <div key={n}>+{n}</div>)}
                          </>}
                    {!o.whatsapp_enabled && (o.whatsapp_recipients || []).length > 0 && <div style={{fontSize:12,color:'#64748b',marginTop:3}}>Saved but not used: {o.whatsapp_recipients.map(n => `+${n}`).join(', ')}</div>}
                  </td>
                  <td style={td}>{o.whatsapp_sent_30d} sent{o.whatsapp_failed_30d ? <b style={{color:'#b91c1c'}}> · {o.whatsapp_failed_30d} failed</b> : null}<div style={{fontSize:12,color:'#64748b'}}>last: {fmt(o.whatsapp_last_sent_at)}</div></td>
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
        <div style={{background:'#fff',border:'2px solid #dbeafe',borderRadius:12,padding:'12px 16px',marginBottom:16}}>
          <div style={{fontSize:14,fontWeight:700,marginBottom:8}}>{edit.tenant}</div>
          <label style={{fontSize:13,fontWeight:700,color:'#0f172a',display:'flex',alignItems:'center',gap:8}}>
            <input type="checkbox" checked={edit.on} onChange={e => setEdit({ ...edit, on: e.target.checked })}/>
            Send the daily and weekly report (PDF) on WhatsApp
          </label>
          <p style={{fontSize:12,color:'#64748b',margin:'3px 0 8px'}}>
            It goes out at the same times as the email report, so the daily and weekly reports must be switched on for this organization (under Analysis Emails). One phone number per line.
          </p>
          <div style={{display:'flex',gap:14,flexWrap:'wrap',marginBottom:10}}>
            <label style={{fontSize:12,color:'#64748b',display:'flex',flexDirection:'column',gap:2}}>Language of the report
              <select className="senda-input" style={{...sel,height:34}} value={edit.language} onChange={e => setEdit({ ...edit, language: e.target.value })}>
                <option value="sw">Swahili</option><option value="en">English</option>
              </select>
            </label>
          </div>
          <textarea value={edit.text} onChange={e => setEdit({ ...edit, text: e.target.value })} rows={4} placeholder={'0712 345 678\n0713 345 678'}
            style={{width:'100%',boxSizing:'border-box',padding:'8px 10px',border:'1px solid #e2e8f0',borderRadius:8,fontSize:13,fontFamily:'inherit'}}/>
          <div style={{display:'flex',gap:8,marginTop:10}}>
            <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
            <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>)}

      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:10}}>
        <b style={{fontSize:14,color:'#0f172a'}}>Sent on WhatsApp</b>
        <select className="senda-input" style={{...sel,height:36}} value={fOrg} onChange={e => setFOrg(e.target.value)}>
          <option value="">All organizations</option>{orgs.map(o => <option key={o.tenant_id} value={o.tenant_id}>{o.tenant}</option>)}
        </select>
        <input className="senda-input" style={{height:36,fontSize:13,minWidth:200}} value={fRecipient} onChange={e => setFRecipient(e.target.value)} placeholder="Search a phone number"/>
        <select className="senda-input" style={{...sel,height:36}} value={fStatus} onChange={e => setFStatus(e.target.value)}>
          <option value="">Sent and failed</option><option value="sent">Sent</option><option value="failed">Failed</option>
        </select>
        <select className="senda-input" style={{...sel,height:36}} value={fDays} onChange={e => setFDays(e.target.value)}>
          <option value="7">Last 7 days</option><option value="30">Last 30 days</option><option value="90">Last 90 days</option><option value="">All time</option>
        </select>
      </div>
      <div style={card}>
        <div style={{overflowX:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse'}}>
            <thead><tr style={{background:'#f8fafc'}}><th style={th}>When</th><th style={th}>Organization</th><th style={th}>Phone</th><th style={th}>Kind</th><th style={th}>Status</th></tr></thead>
            <tbody>
              {log.results.length === 0 && <tr><td colSpan={5} style={{...td,color:'#64748b'}}>No WhatsApp reports sent yet.</td></tr>}
              {log.results.map(r => (
                <tr key={r.id} style={{borderTop:'1px solid #f1f5f9'}}>
                  <td style={td}>{fmt(r.sent_at)}</td><td style={td}>{r.tenant}</td><td style={{...td,fontFamily:'monospace'}}>+{r.recipient}</td><td style={td}>{KIND[r.kind] || r.kind}</td>
                  <td style={td}><span style={{fontWeight:700,color:r.status === 'sent' ? '#15803d' : '#b91c1c'}}>{r.status}</span>{r.error && <div style={{fontSize:12,color:'#b91c1c',maxWidth:420,whiteSpace:'normal'}}>{r.error}</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pages > 1 && (
          <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'10px 14px',borderTop:'1px solid #f1f5f9',fontSize:12.5,color:'#64748b'}}>
            <span>{log.count} sent · page {page} of {pages}</span>
            <div style={{display:'flex',gap:8}}>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </div>)}
      </div>
    </div>
  );
}

export default AnalysisWhatsAppTab;
