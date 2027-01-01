import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Clock, Megaphone, RefreshCw, Search, Send, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { AppContext, BRAND, BROADCAST_API, RED, adminFetch, smsSegments, useBreakpoint } from '../core';

const AUDIENCES = [
  { id:'direct_users', label:'Direct Users', desc:'Accounts registered directly on the platform.' },
  { id:'partners',     label:'Partners',     desc:'Clients of a specific partner — pick the partner below, then message its users.' },
];

const SEGMENTS = [
  { id:'all',            label:'All eligible',                 desc:'Everyone with an approved sender ID.' },
  { id:'never_used',     label:'Never used SMS',               desc:'Have an approved sender but have never sent any SMS.' },
  { id:'low_usage',      label:'Uses SMS slowly (1–100)',      desc:'Approved sender, but has sent only a few SMS.' },
  { id:'credits_unused', label:'Has credits · never used',    desc:'Hold SMS credits but have never sent.' },
  { id:'no_purchase',    label:'Approved sender · no purchase', desc:'Have an approved sender ID but never bought credits.' },
];

// ─── WhatsApp broadcast (admin) ─────────────────────────────────────────────────
// Broadcast to SENDA users over WhatsApp, the way the SMS broadcast does over SMS. It uses the same campaign engine as the WhatsApp campaigns page
// (consent and opt-out rules, per-recipient tracking, retries, delivery reports), sending from the platform WhatsApp number saved under WhatsApp
// Credentials and an approved template read live from WhatsApp.
const WA_PURPOSES = [
  ['marketing', 'Marketing / promotion', true], ['reactivation', 'Customer reactivation', true], ['product_update', 'Product update', true],
  ['account', 'Account notification', false], ['payment_reminder', 'Payment reminder', false], ['outage', 'Service outage notice', false], ['other', 'Other', false],
];

const WA_STATUS = {
  draft:['#f1f5f9','#475569'], scheduled:['#dbeafe','#1e40af'], queued:['#dbeafe','#1e40af'], sending:['#fef3c7','#92400e'], paused:['#fde68a','#92400e'],
  completed:['#d1fae5','#065f46'], failed:['#fee2e2','#991b1b'], cancelled:['#f1f5f9','#475569'],
};

// A numbered section of the WhatsApp broadcast page: a title, a one-line explanation, and the content.
function WaStep({ n, title, sub, action, children }) {
  return (
    <section style={{background:'#fff',border:'1px solid #e8edf3',borderRadius:12,boxShadow:'0 1px 2px rgba(15,23,42,.04)',overflow:'hidden'}}>
      <header style={{display:'flex',alignItems:'center',gap:12,padding:'14px 20px',borderBottom:'1px solid #e2e8f0',background:'#fbfcfe'}}>
        {n && <span aria-hidden="true" style={{width:26,height:26,borderRadius:'50%',background:'#0A5CDB',color:'#fff',fontSize:13,fontWeight:700,display:'inline-flex',alignItems:'center',justifyContent:'center',flexShrink:0}}>{n}</span>}
        <div style={{minWidth:0,flex:1}}>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>{title}</h3>
          {sub && <div style={{fontSize:12.5,color:'#64748b',marginTop:2}}>{sub}</div>}
        </div>
        {action}
      </header>
      {children}
    </section>
  );
}

// One big number with a label, coloured by meaning (green: good, amber: attention, slate: neutral).
function WaStat({ value, label, tone }) {
  const t = { green:['#f0fdf4','#bbf7d0','#166534'], amber:['#fffbeb','#fde68a','#92400e'], slate:['#f8fafc','#e2e8f0','#0f172a'] }[tone] || ['#f8fafc','#e2e8f0','#0f172a'];
  return (
    <div style={{background:t[0],border:`1px solid ${t[1]}`,borderRadius:12,padding:'12px 16px'}}>
      <div style={{fontSize:28,fontWeight:700,lineHeight:1.1,color:t[2]}}>{Number(value || 0).toLocaleString()}</div>
      <div style={{fontSize:12.5,color:'#64748b',marginTop:2}}>{label}</div>
    </div>
  );
}

function WaBroadcastPanel() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const call = useCallback(async (method, path, body) => {
    const res = await adminFetch(`/api/wa-campaigns${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }, onLogout);
    return res;
  }, [onLogout]);

  const [numbers, setNumbers]     = useState(null);
  const [kinds, setKinds]         = useState([]);
  const [numberId, setNumberId]   = useState('');
  const [templates, setTemplates] = useState([]);
  const [tplState, setTplState]   = useState({ loading:false, error:null });
  const [tplKey, setTplKey]       = useState('');
  const [map, setMap]             = useState({});
  const [audMode, setAudMode]     = useState('senda');
  // Same audiences and segments as the SMS broadcast: direct users, or one partner's clients, narrowed by how they use SMS.
  const [segAudience, setSegAudience] = useState('direct_users');
  const [partnerId, setPartnerId]     = useState('');
  const [partners, setPartners]       = useState([]);
  const [segment, setSegment]         = useState('all');
  const [needSender, setNeedSender]   = useState(true);
  const [kind, setKind]           = useState('all');
  // People the admin removed from the list (by number). They are never messaged; "Add back" returns them.
  const [excluded, setExcluded]   = useState([]);
  const [skipSent, setSkipSent]   = useState(false);   // skip numbers that already received this template
  const [scheduleOn, setScheduleOn] = useState(false);
  const [firstRun, setFirstRun]   = useState('');      // datetime-local
  const [repeat, setRepeat]       = useState('once');  // once | daily | weekly | monthly
  const [until, setUntil]         = useState('');
  const [schedules, setSchedules] = useState([]);
  const [peopleQuery, setPeopleQuery] = useState('');
  const [peoplePage, setPeoplePage]   = useState(1);
  const [days, setDays]           = useState('30');
  const [threshold, setThreshold] = useState('10');
  const [phones, setPhones]       = useState('');
  const [name, setName]           = useState('');
  const [purpose, setPurpose]     = useState('marketing');
  const [consent, setConsent]     = useState(false);
  const [preview, setPreview]     = useState(null);
  const [draftId, setDraftId]     = useState(null);
  const [busy, setBusy]           = useState('');
  const [error, setError]         = useState(null);
  const [recent, setRecent]       = useState([]);
  const [reportId, setReportId]   = useState(null);

  const template = templates.find(t => `${t.name}|${t.language}` === tplKey);
  const isMarketing = WA_PURPOSES.find(p => p[0] === purpose)?.[2];
  const field = { width:'100%', padding:'9px 11px', border:'1px solid #e2e8f0', borderRadius:8, fontSize:13, boxSizing:'border-box', background:'#fff' };
  const lbl   = { fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:4 };

  const loadRecent = useCallback(() => {
    call('GET', '/').then(r => { if (r.results) setRecent(r.results.slice(0, 8)); }).catch(() => {});
    call('GET', '/recurring/').then(r => { if (r.results) setSchedules(r.results); }).catch(() => {});
  }, [call]);

  useEffect(() => {
    call('GET', '/numbers/').then(r => {
      const list = r.results || [];
      setNumbers(list);
      if (list[0]) setNumberId(list[0].phone_number_id);
      if (r.success === false) setError(r.message || 'WhatsApp broadcasting is not available to your account.');
    }).catch(e => { setNumbers([]); setError(e.message); });
    call('GET', '/senda-users/kinds/').then(r => setKinds(r.kinds || [])).catch(() => {});
    adminFetch(`${BROADCAST_API}/broadcasts/partinas`, { method:'GET' }, onLogout).then(r => { if (r.success) setPartners(r.data || []); }).catch(() => {});
    loadRecent();
  }, [call, loadRecent]);

  const loadTemplates = useCallback((pid, refresh) => {
    if (!pid) return;
    setTplState({ loading:true, error:null });
    call('GET', `/templates/?phone_number_id=${encodeURIComponent(pid)}${refresh ? '&refresh=1' : ''}`).then(r => {
      if (r.success === false) { setTemplates([]); setTplState({ loading:false, error:r.message || 'Could not load the templates.' }); return; }
      setTemplates((r.results || []).filter(t => t.supported)); setTplState({ loading:false, error:null });
    }).catch(e => { setTemplates([]); setTplState({ loading:false, error:e.message }); });
  }, [call]);

  useEffect(() => { setTplKey(''); setMap({}); loadTemplates(numberId); }, [numberId, loadTemplates]);
  useEffect(() => { setPreview(null); }, [numberId, tplKey, map, audMode, segAudience, partnerId, segment, needSender, kind, days, threshold, phones, purpose, consent, skipSent]);
  // A different audience starts with a clean list; removing or adding back a person re-checks the list straight away.
  useEffect(() => { setExcluded([]); setPeopleQuery(''); setPeoplePage(1); }, [audMode, segAudience, partnerId, segment, needSender, kind, days, threshold, phones]);
  useEffect(() => { if (preview && draftId) { void check(); } }, [excluded]); // eslint-disable-line react-hooks/exhaustive-deps

  const pick = (key) => {
    setTplKey(key);
    const t = templates.find(x => `${x.name}|${x.language}` === key);
    setMap(Object.fromEntries((t?.tokens || []).map((tok, i) => [tok, { source: i === 0 ? 'name' : 'static', text: '' }])));
  };

  const draft = () => ({
    name: name.trim() || `Admin broadcast ${new Date().toLocaleDateString()}`, purpose, phone_number_id: numberId,
    template_name: template?.name, language_code: template?.language, consent_attested: !!consent,
    param_map: (template?.tokens || []).map(tok => { const m = map[tok] || { source:'name', text:'' }; return { token: tok, source: m.source === 'static' ? `static:${m.text}` : m.source, default: m.default || '' }; }),
    audience: { excluded_phones: excluded, skip_already_received: skipSent, ...(audMode === 'segment' ? { segment_users: { audience: segAudience, partner_id: segAudience === 'partners' ? partnerId : '', segment, require_sender: needSender } }
      : audMode === 'senda' ? { senda_users: { kind, days: Number(days) || 0, threshold: Number(threshold) || 0 } }
      : { phones: phones.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean) }) },
  });

  // Saves the draft and asks the server who would receive it. Throws a readable message when it cannot.
  const runCheck = async () => {
    const body = draft();
    const saved = draftId ? await call('PATCH', `/${draftId}/`, body) : await call('POST', '/', body);
    if (!saved.campaign) throw new Error(saved.message || 'Could not save the draft.');
    setDraftId(saved.campaign.id);
    const p = await call('POST', '/preview/', { ...body, campaign_id: saved.campaign.id });
    if (p.success === false) throw new Error(p.message || 'Could not check the recipients.');
    setPreview(p);
    return { id: saved.campaign.id, p };
  };

  const check = async () => {
    setBusy('check'); setError(null);
    try { await runCheck(); } catch (e) { setError(e.message); } finally { setBusy(''); }
  };

  const finish = (message) => { showToast?.(message, 'success'); setDraftId(null); setPreview(null); setName(''); setScheduleOn(false); setFirstRun(''); setRepeat('once'); setUntil(''); loadRecent(); };

  const send = async () => {
    if (!preview || !draftId) return;
    if (!window.confirm(`Send this WhatsApp message to ${preview.eligible} people now?`)) return;
    setBusy('send');
    try {
      const r = await call('POST', `/${draftId}/launch/`, { launch_token: `${draftId}-${Date.now()}`, confirm_recipients: preview.eligible });
      if (r.campaign) finish('WhatsApp broadcast started.'); else setError(r.message || 'Could not start the broadcast.');
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };

  // One time later, or repeating (every day / week / month). Recipients are worked out again at each run, so people who join later are included.
  const saveSchedule = async () => {
    if (!firstRun) return;
    setBusy('schedule'); setError(null);
    try {
      const { id, p } = await runCheck();
      if (!p.can_launch || p.eligible === 0) { setError((p.problems || [])[0] || 'Nobody in this audience can receive it.'); return; }
      const at = new Date(firstRun).toISOString();
      if (repeat !== 'once') {
        const r = await call('POST', '/recurring/', { campaign_id: id, frequency: repeat, interval: 1, first_run_at: at, until: until ? new Date(until).toISOString() : undefined });
        if (!r.recurrence) { setError(r.message || 'Could not save the schedule.'); return; }
        finish('Repeating WhatsApp broadcast saved.');
      } else {
        const r = await call('POST', `/${id}/launch/`, { launch_token: `${id}-${Date.now()}`, confirm_recipients: p.eligible, scheduled_at: at });
        if (!r.campaign) { setError(r.message || 'Could not schedule the broadcast.'); return; }
        finish('WhatsApp broadcast scheduled.');
      }
    } catch (e) { setError(e.message); } finally { setBusy(''); }
  };

  const setScheduleActive = async (row, active) => { await call('POST', `/recurring/${row.id}/`, { active }); loadRecent(); };
  const removeSchedule = async (row) => { if (window.confirm('Stop and remove this repeating broadcast?')) { await call('DELETE', `/recurring/${row.id}/`); loadRecent(); } };

  const canSend = !!preview && preview.can_launch && preview.eligible > 0 && !busy;
  // Say what is missing, so a greyed-out button is never a mystery.
  const missing = [
    !template && 'Choose an approved template.',
    audMode === 'segment' && segAudience === 'partners' && !partnerId && 'Choose the partner.',
    audMode === 'phones' && !phones.trim() && 'Enter at least one phone number.',
    template && isMarketing && !consent && 'Tick the box confirming these people agreed to receive marketing messages from SENDA on WhatsApp.',
    template && (template.tokens || []).some(tok => map[tok]?.source === 'static' && !(map[tok]?.text || '').trim()) && 'Fill in the text for every template value.',
  ].filter(Boolean);
  const canCheck = !!template && !busy && (audMode === 'senda' || (audMode === 'segment' && (segAudience === 'direct_users' || partnerId)) || (audMode === 'phones' && phones.trim())) && (!isMarketing || consent)
    && (template.tokens || []).every(tok => (map[tok]?.source !== 'static') || (map[tok]?.text || '').trim());

  if (numbers === null) return <div style={{padding:24,color:'#64748b',fontSize:13}}>Loading…</div>;
  if (numbers.length === 0) return (
    <div style={{padding:24,maxWidth:640}}>
      <div style={{fontSize:13,color:'#92400e',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'12px 16px'}}>
        {error || <>No WhatsApp number is available for broadcasting. Save the platform number under <b>WhatsApp Credentials</b> (with its WABA ID) while signed in with the account that owns it.</>}
      </div>
    </div>);

  const stepBody = { padding:'18px 20px', display:'grid', gap:16 };
  const hint = { fontSize:12, color:'#64748b', margin:'4px 0 0', lineHeight:1.5 };
  const pill = (bg, color) => ({ display:'inline-block', padding:'2px 10px', borderRadius:99, fontSize:12, fontWeight:700, background:bg, color, whiteSpace:'nowrap' });
  const noWrap = { whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' };
  const sourceLabel = { name:"Each person's name", phone:'Phone number', email:'Email', static:'Same text for everyone…' };

  return (
    <div style={{padding:'0 0 48px',maxWidth:1440,display:'grid',gap:18}}>
      <div>
        <h2 style={{fontSize:20,fontWeight:700,color:'#0f172a',margin:0}}>WhatsApp Broadcast</h2>
        <p style={{fontSize:13,color:'#64748b',margin:'4px 0 0',maxWidth:760,lineHeight:1.55}}>
          Send an approved WhatsApp template to your users. People who opted out, are suppressed or have an invalid number are left out automatically,
          and you see exactly who will receive it before anything is sent.
        </p>
      </div>
      {error && <div role="alert" style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>{error}</div>}

      <style>{`.wab-grid{display:grid;gap:18px;align-items:start;grid-template-columns:minmax(0,1fr)}.wab-form,.wab-preview{display:grid;gap:18px;min-width:0}@media (min-width:1100px){.wab-grid{grid-template-columns:minmax(0,1.6fr) minmax(0,1fr)}.wab-preview{order:-1}}`}</style>
      <div className="wab-grid">
      <div className="wab-form">
      {/* 1 — the message */}
      <WaStep n="1" title="Message" sub="Pick the WhatsApp number and the approved template to send.">
        <div style={stepBody}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:14}}>
            <div>
              <label style={lbl} htmlFor="wab-num">Send from</label>
              <select id="wab-num" style={field} value={numberId} onChange={e=>setNumberId(e.target.value)}>
                {numbers.map(n => <option key={n.phone_number_id} value={n.phone_number_id}>{n.label}</option>)}
              </select>
            </div>
            <div>
              <label style={lbl} htmlFor="wab-purpose">What is this message?</label>
              <select id="wab-purpose" style={field} value={purpose} onChange={e=>setPurpose(e.target.value)}>
                {WA_PURPOSES.map(p => <option key={p[0]} value={p[0]}>{p[1]}</option>)}
              </select>
            </div>
          </div>
          <div>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
              <label style={lbl} htmlFor="wab-tpl">Approved template</label>
              <button className="senda-btn senda-btn-sm" disabled={tplState.loading} onClick={()=>loadTemplates(numberId, true)}
                style={{background:'#f1f5f9',color:'#475569',border:'none',marginBottom:4}}>{tplState.loading ? 'Loading…' : 'Refresh from WhatsApp'}</button>
            </div>
            <select id="wab-tpl" style={field} value={tplKey} disabled={tplState.loading || templates.length===0} onChange={e=>pick(e.target.value)}>
              <option value="">{tplState.loading ? 'Loading templates…' : templates.length ? 'Choose a template…' : 'No usable approved templates found'}</option>
              {templates.map(t => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language}) · {t.category.charAt(0) + t.category.slice(1).toLowerCase()}</option>)}
            </select>
            {tplState.error && <p style={{...hint,color:'#b91c1c'}}>{tplState.error}</p>}
          </div>
          {template && (
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(300px,1fr))',gap:18,alignItems:'start'}}>
              <div>
                <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>How it looks</div>
                <div style={{background:'#e7f5ec',borderRadius:12,padding:14}}>
                  <div style={{background:'#fff',borderRadius:'4px 12px 12px 12px',padding:'10px 12px',fontSize:13.5,color:'#0f172a',whiteSpace:'pre-wrap',lineHeight:1.5,boxShadow:'0 1px 1px rgba(0,0,0,.08)',maxWidth:420}}>
                    {template.header && <div style={{fontWeight:700,marginBottom:4}}>{template.header}</div>}
                    {template.body}
                    {template.footer && <div style={{fontSize:12,color:'#64748b',marginTop:6}}>{template.footer}</div>}
                  </div>
                </div>
              </div>
              {(template.tokens || []).length > 0 && (
                <div style={{display:'grid',gap:10}}>
                  <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Fill in the template values</div>
                  {template.tokens.map(tok => (
                    <div key={tok} style={{display:'grid',gap:6,background:'#f8fafc',border:'1px solid #e2e8f0',borderRadius:10,padding:10}}>
                      <div style={{fontSize:12.5,fontWeight:700,color:'#334155'}}>{`{{${tok}}}`} <span style={{fontWeight:500,color:'#64748b'}}>becomes</span></div>
                      <select style={field} aria-label={`Value for ${tok}`} value={map[tok]?.source || 'name'} onChange={e=>setMap(m=>({...m,[tok]:{...m[tok],source:e.target.value}}))}>
                        {Object.entries(sourceLabel).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                      </select>
                      {map[tok]?.source === 'static'
                        ? <input style={field} placeholder="Type the text" value={map[tok]?.text || ''} onChange={e=>setMap(m=>({...m,[tok]:{...m[tok],text:e.target.value}}))}/>
                        : <input style={field} placeholder="If it is empty, use… (optional)" value={map[tok]?.default || ''} onChange={e=>setMap(m=>({...m,[tok]:{...m[tok],default:e.target.value}}))}/>}
                    </div>))}
                </div>)}
            </div>)}
        </div>
      </WaStep>

      {/* 2 — who */}
      <WaStep n="2" title="Who to send to" sub="Everyone, a group chosen by how they use SMS, or your own list of numbers.">
        <div style={stepBody}>
          <div role="tablist" style={{display:'inline-flex',gap:4,padding:4,background:'#f1f5f9',borderRadius:10,justifySelf:'start',flexWrap:'wrap'}}>
            {[['senda','All users / by activity'],['segment','Users by SMS segment'],['phones','Phone numbers']].map(([id,label]) => (
              <button key={id} role="tab" aria-selected={audMode===id} onClick={()=>setAudMode(id)}
                style={{border:'none',cursor:'pointer',padding:'7px 14px',borderRadius:8,fontSize:13,fontWeight:700,background:audMode===id?'#fff':'transparent',color:audMode===id?'#0f172a':'#64748b',boxShadow:audMode===id?'0 1px 2px rgba(15,23,42,.12)':'none'}}>{label}</button>))}
          </div>

          {audMode === 'segment' ? (
            <div style={{display:'grid',gap:14}}>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(260px,1fr))',gap:14}}>
                <div>
                  <label style={lbl} htmlFor="wab-seg-aud">Audience</label>
                  <select id="wab-seg-aud" style={field} value={segAudience} onChange={e=>setSegAudience(e.target.value)}>
                    {AUDIENCES.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}
                  </select>
                </div>
                {segAudience === 'partners' && (
                  <div>
                    <label style={lbl} htmlFor="wab-seg-partner">Partner</label>
                    <select id="wab-seg-partner" style={field} value={partnerId} onChange={e=>setPartnerId(e.target.value)}>
                      <option value="">Choose a partner…</option>
                      {partners.map(p => <option key={p.partner_id} value={p.partner_id}>{p.name} ({p.clients_count} clients)</option>)}
                    </select>
                  </div>)}
                <div>
                  <label style={lbl} htmlFor="wab-seg">Recipient segment</label>
                  <select id="wab-seg" style={field} value={segment} onChange={e=>setSegment(e.target.value)}>
                    {SEGMENTS.map(sg => <option key={sg.id} value={sg.id}>{sg.label}</option>)}
                  </select>
                  <p style={hint}>{SEGMENTS.find(sg => sg.id === segment)?.desc}</p>
                </div>
              </div>
              <label style={{display:'flex',gap:10,alignItems:'flex-start',fontSize:13,color:'#334155',cursor:'pointer'}}>
                <input type="checkbox" checked={needSender} onChange={e=>setNeedSender(e.target.checked)} style={{marginTop:3}}/>
                <span><b>Same people as the SMS broadcast.</b> Only people with an approved SMS sender ID. Untick to include everyone with a phone number.</span>
              </label>
            </div>
          ) : audMode === 'senda' ? (
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:14}}>
              <div style={{gridColumn:'span 2',minWidth:240}}>
                <label style={lbl} htmlFor="wab-kind">Who</label>
                <select id="wab-kind" style={field} value={kind} onChange={e=>setKind(e.target.value)}>
                  {kinds.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
                </select>
                {kind === 'all' && <p style={hint}>Every active direct SENDA user with a phone number (partners' clients and staff are not included). You can remove people from the list before sending.</p>}
              </div>
              {kind !== 'all' && <div><label style={lbl} htmlFor="wab-days">Days (N)</label><input id="wab-days" style={field} inputMode="numeric" value={days} onChange={e=>setDays(e.target.value)}/></div>}
              {kind !== 'all' && <div><label style={lbl} htmlFor="wab-thr">Credits (N)</label><input id="wab-thr" style={field} inputMode="numeric" value={threshold} onChange={e=>setThreshold(e.target.value)}/></div>}
            </div>
          ) : (
            <div>
              <label style={lbl} htmlFor="wab-ph">Phone numbers (international format, one per line)</label>
              <textarea id="wab-ph" style={{...field,minHeight:96,fontFamily:'monospace'}} value={phones} placeholder={'+255712345678\n+255754000111'} onChange={e=>setPhones(e.target.value)}/>
            </div>
          )}

          <div style={{borderTop:'1px solid #e2e8f0',paddingTop:14,display:'grid',gap:12}}>
            <div>
              <label style={lbl} htmlFor="wab-name">Broadcast name <span style={{fontWeight:500,color:'#64748b'}}>(optional, for your records)</span></label>
              <input id="wab-name" style={{...field,maxWidth:420}} value={name} maxLength={160} onChange={e=>setName(e.target.value)} placeholder="e.g. Reactivation, November"/>
            </div>
            <label style={{display:'flex',gap:10,alignItems:'flex-start',fontSize:13,color:'#334155',cursor:'pointer'}}>
              <input type="checkbox" checked={skipSent} onChange={e=>setSkipSent(e.target.checked)} style={{marginTop:3}}/>
              <span><b>Skip recipients who already received this exact message.</b> Good for repeating broadcasts, so nobody gets it twice.</span>
            </label>
            {isMarketing && (
              <label style={{display:'flex',gap:10,alignItems:'flex-start',fontSize:13,color:'#78350f',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'10px 12px',cursor:'pointer'}}>
                <input type="checkbox" checked={consent} onChange={e=>setConsent(e.target.checked)} style={{marginTop:3}}/>
                <span><b>Permission to send marketing.</b> I confirm these people agreed to receive marketing messages from SENDA on WhatsApp.</span>
              </label>)}
            <label style={{display:'flex',alignItems:'center',gap:10,fontSize:13,color:'#334155',cursor:'pointer'}}>
              <input type="checkbox" checked={scheduleOn} onChange={e=>setScheduleOn(e.target.checked)}/>
              <Clock size={14} color={scheduleOn ? BRAND : '#94a3b8'} strokeWidth={2.2}/>
              <span><b>Schedule this broadcast</b> to run automatically (like a campaign)</span>
            </label>
            {scheduleOn && (
              <div style={{padding:16,borderRadius:12,border:`1.5px solid ${BRAND}33`,background:`${BRAND}08`,display:'grid',gap:12}}>
                <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(220px,1fr))',gap:12}}>
                  <div>
                    <label style={lbl} htmlFor="wab-first">First send</label>
                    <input id="wab-first" type="datetime-local" style={field} value={firstRun} onChange={e=>setFirstRun(e.target.value)}/>
                  </div>
                  <div>
                    <label style={lbl} htmlFor="wab-repeat">Repeat</label>
                    <select id="wab-repeat" style={field} value={repeat} onChange={e=>setRepeat(e.target.value)}>
                      <option value="once">Once, at the chosen time</option><option value="daily">Every day</option>
                      <option value="weekly">Every week (same weekday)</option><option value="monthly">Every month (same date)</option>
                    </select>
                  </div>
                  {repeat !== 'once' && (
                    <div>
                      <label style={lbl} htmlFor="wab-until">Stop repeating after <span style={{fontWeight:500,color:'#64748b'}}>(optional)</span></label>
                      <input id="wab-until" type="datetime-local" style={field} value={until} onChange={e=>setUntil(e.target.value)}/>
                    </div>)}
                </div>
                <div style={{fontSize:12,color:'#64748b',lineHeight:1.55}}>
                  Recipients are checked again at each run, so people who join later are included
                  {skipSent ? ', and people who already received this message are skipped.' : '. Tick “Skip recipients who already received this exact message” to avoid repeats.'} Times are in your browser's time zone.
                </div>
              </div>)}
          </div>
        </div>
      </WaStep>

      </div>
      <div className="wab-preview">
      {/* 3 — review and send */}
      <WaStep n="3" title="Review and send" sub="Preview who will receive it, remove anyone you do not want, then send.">
        <div style={stepBody}>
          <div style={{display:'flex',gap:10,flexWrap:'wrap',alignItems:'center'}}>
            <button className="senda-btn senda-btn-sm" onClick={check} disabled={!canCheck}
              style={{height:40,padding:'0 18px',border:`1.5px solid ${BRAND}`,color:BRAND,background:'#fff',fontWeight:700,opacity:canCheck?1:.5,cursor:canCheck?'pointer':'not-allowed'}}>
              {busy==='check' ? 'Checking…' : preview ? 'Refresh preview' : 'Preview recipients'}
            </button>
            {scheduleOn ? (
              <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={saveSchedule} disabled={!canCheck || !firstRun}
                style={{height:40,padding:'0 18px',fontWeight:700,opacity:(canCheck && firstRun)?1:.5,cursor:(canCheck && firstRun)?'pointer':'not-allowed'}}>
                <Clock size={15} strokeWidth={2.2} style={{marginRight:6}}/>{busy==='schedule' ? 'Saving…' : 'Save schedule'}
              </button>
            ) : (
              <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={send} disabled={!canSend}
                style={{height:40,padding:'0 18px',fontWeight:700,opacity:canSend?1:.5,cursor:canSend?'pointer':'not-allowed'}}>
                <Send size={15} strokeWidth={2.2} style={{marginRight:6}}/>{busy==='send' ? 'Starting…' : preview ? `Send to ${preview.eligible} people` : 'Send Broadcast'}
              </button>)}
          </div>
          {missing.length > 0 && <div style={{fontSize:12.5,color:'#92400e',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:8,padding:'8px 12px'}}>{missing.map((m, i) => <div key={i}>• {m}</div>)}</div>}
          {missing.length === 0 && !scheduleOn && !preview && <div style={{fontSize:12.5,color:'#64748b'}}>Run a preview to see how many recipients are eligible before sending.</div>}
          {scheduleOn && !preview && missing.length === 0 && <div style={{fontSize:12.5,color:'#64748b'}}>Save schedule checks the recipients first, then schedules it.</div>}

          {preview && (<>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:12}}>
              <WaStat value={preview.eligible} label="will receive it" tone="green"/>
              <WaStat value={preview.skipped} label="left out" tone="amber"/>
              <WaStat value={preview.audience} label="in the audience" tone="slate"/>
            </div>
            {(preview.skipped_by_reason || []).length > 0 && (
              <div style={{fontSize:12.5,color:'#475569'}}>Left out: {preview.skipped_by_reason.map(r => `${r.label} (${r.count})`).join(' · ')}</div>)}
            {(preview.problems || []).map((p, i) => <div key={i} style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'8px 12px'}}>{p}</div>)}
            {preview.credits && !preview.credits.enough && <div style={{fontSize:13,color:'#b91c1c'}}>Not enough WhatsApp credits: needs {preview.credits.required}, you have {preview.credits.available}.</div>}

            {(preview.people || []).length > 0 && (() => {
              const all = preview.people;
              const q = peopleQuery.trim().toLowerCase();
              const shown = q ? all.filter(u => `${u.name} ${u.email} ${u.business} ${u.phone}`.toLowerCase().includes(q)) : all;
              const PER_PAGE = 25;
              const pages = Math.max(1, Math.ceil(shown.length / PER_PAGE));
              const page = Math.min(peoplePage, pages);
              const rows = shown.slice((page - 1) * PER_PAGE, page * PER_PAGE);
              const has = (k) => all.some(u => u[k] !== undefined && u[k] !== '');
              const isOut = (u) => excluded.includes(u.id);
              const toggle = (u) => setExcluded(x => x.includes(u.id) ? x.filter(i => i !== u.id) : [...x, u.id]);
              const removeShown = () => setExcluded(x => Array.from(new Set([...x, ...shown.filter(u => u.will_receive).map(u => u.id)])));
              const th = { whiteSpace:'nowrap' };
              return (
                <div style={{border:'1px solid #e8edf3',borderRadius:12,overflow:'hidden'}}>
                  <div style={{display:'flex',gap:10,alignItems:'center',flexWrap:'wrap',padding:'10px 14px',background:'#f8fafc',borderBottom:'1px solid #e8edf3'}}>
                    <input style={{...field,width:280,padding:'7px 11px'}} placeholder="Search name, email or business" aria-label="Search people" value={peopleQuery}
                      onChange={e=>{setPeopleQuery(e.target.value);setPeoplePage(1);}}/>
                    <span style={{fontSize:12.5,color:'#64748b'}}>{shown.length} {q ? 'found' : 'people'}</span>
                    <span style={{marginLeft:'auto',display:'flex',gap:8,flexWrap:'wrap'}}>
                      {q && shown.some(u => u.will_receive) && <button className="senda-btn senda-btn-sm" onClick={removeShown} style={{background:'#fee2e2',color:'#dc2626',border:'none'}}>Remove these {shown.filter(u => u.will_receive).length}</button>}
                      {excluded.length > 0 && <button className="senda-btn senda-btn-sm" onClick={()=>setExcluded([])} style={{background:'#e0f2fe',color:'#0369a1',border:'none'}}>Add back all removed ({excluded.length})</button>}
                    </span>
                  </div>
                  <div style={{overflowX:'auto'}}>
                    <table className="senda-table" style={{width:'100%',fontSize:13}}>
                      <thead><tr>
                        <th style={th}>Name</th>{has('email') && <th style={th}>Email</th>}{has('business') && <th style={th}>Business</th>}<th style={th}>Phone</th>
                        {has('registered') && <th style={th}>Registered</th>}{has('last_seen') && <th style={th}>Last seen</th>}{has('credits') && <th style={th}>Credits</th>}{has('used') && <th style={th}>SMS used</th>}
                        <th style={th}>Status</th><th style={{...th,textAlign:'right',position:'sticky',right:0,background:'#f8fafc'}}> </th>
                      </tr></thead>
                      <tbody>
                        {rows.map(u => (
                          <tr key={u.id} style={{opacity:isOut(u)?.6:1}}>
                            <td style={{...noWrap,maxWidth:200,fontWeight:600,color:'#0f172a'}} title={u.name}>{u.name || '—'}</td>
                            {has('email') && <td style={{...noWrap,maxWidth:260,color:'#475569'}} title={u.email}>{u.email}</td>}
                            {has('business') && <td style={{...noWrap,maxWidth:200}} title={u.business}>{u.business}</td>}
                            <td style={{fontFamily:'monospace',whiteSpace:'nowrap',color:'#475569'}}>{u.phone}</td>
                            {has('registered') && <td style={{whiteSpace:'nowrap',color:'#64748b'}}>{u.registered || '—'}</td>}
                            {has('last_seen') && <td style={{whiteSpace:'nowrap',color:'#64748b'}}>{u.last_seen || 'never'}</td>}
                            {has('credits') && <td>{u.credits}</td>}{has('used') && <td>{u.used}</td>}
                            <td style={{minWidth:130}}>{u.will_receive ? <span style={pill('#dcfce7','#166534')}>Will receive</span> : (<>
                              <span style={pill('#fef3c7','#92400e')}>{isOut(u) ? 'Removed' : 'Left out'}</span>
                              {!isOut(u) && u.reason && <div style={{fontSize:12,color:'#92400e',marginTop:2,maxWidth:220,whiteSpace:'normal',lineHeight:1.3}}>{u.reason}</div>}
                            </>)}</td>
                            <td style={{textAlign:'right',whiteSpace:'nowrap',position:'sticky',right:0,background:'#fff'}}>
                              {(u.will_receive || isOut(u)) && (
                                <button className="senda-btn senda-btn-sm" onClick={()=>toggle(u)}
                                  style={{background:isOut(u)?'#e0f2fe':'#fee2e2',color:isOut(u)?'#0369a1':'#dc2626',border:'none'}}>{isOut(u) ? 'Add back' : 'Remove'}</button>)}
                            </td>
                          </tr>))}
                        {rows.length === 0 && <tr><td colSpan={10} style={{padding:20,textAlign:'center',color:'#64748b'}}>Nobody matches your search.</td></tr>}
                      </tbody>
                    </table>
                  </div>
                  <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,flexWrap:'wrap',padding:'10px 14px',borderTop:'1px solid #e8edf3',fontSize:12.5,color:'#64748b'}}>
                    <span>{all.length >= 3000 ? 'Showing the first 3,000 people; everyone eligible still receives it.' : `Page ${page} of ${pages}`}</span>
                    <span style={{display:'flex',gap:8}}>
                      <button className="senda-btn senda-btn-sm" disabled={page<=1} onClick={()=>setPeoplePage(page-1)} style={{background:'#f1f5f9',color:'#334155',border:'none',opacity:page<=1?.5:1}}>Previous</button>
                      <button className="senda-btn senda-btn-sm" disabled={page>=pages} onClick={()=>setPeoplePage(page+1)} style={{background:'#f1f5f9',color:'#334155',border:'none',opacity:page>=pages?.5:1}}>Next</button>
                    </span>
                  </div>
                </div>);
            })()}

            {(preview.samples || []).slice(0, 2).map(s => (
              <div key={s.phone} style={{background:'#e7f5ec',borderRadius:12,padding:12}}>
                <div style={{fontSize:12,color:'#4d7c5b',marginBottom:6}}>Example for {s.name || s.phone}</div>
                <div style={{background:'#fff',borderRadius:'4px 12px 12px 12px',padding:'9px 12px',fontSize:13,color:'#0f172a',whiteSpace:'pre-wrap',maxWidth:460,boxShadow:'0 1px 1px rgba(0,0,0,.08)'}}>{s.text}</div>
              </div>))}
          </>)}
        </div>
      </WaStep>
      </div>
      </div>

      {schedules.length > 0 && (
        <WaStep title="Repeating broadcasts" sub="These run automatically.">
          <div style={{...stepBody,gap:0,padding:'4px 20px 10px'}}>
            {schedules.map(r => (
              <div key={r.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',padding:'12px 0',borderTop:'1px solid #f1f5f9'}}>
                <div style={{minWidth:0}}>
                  <div style={{fontSize:13.5,fontWeight:600,color:'#0f172a'}}>{r.name}</div>
                  <div style={{fontSize:12,color:'#64748b'}}>{({daily:'Every day',weekly:'Every week',monthly:'Every month'})[r.frequency] || r.frequency} · next {new Date(r.next_run_at).toLocaleString()} · ran {r.run_count} times{r.active ? '' : ' · paused'}</div>
                </div>
                <div style={{display:'flex',gap:8}}>
                  <button className="senda-btn senda-btn-sm" onClick={()=>setScheduleActive(r, !r.active)} style={{background:'#f1f5f9',color:'#334155',border:'none'}}>{r.active ? 'Pause' : 'Resume'}</button>
                  <button className="senda-btn senda-btn-sm" onClick={()=>removeSchedule(r)} style={{background:'#fee2e2',color:'#dc2626',border:'none'}}>Remove</button>
                </div>
              </div>))}
          </div>
        </WaStep>)}

      {reportId && <WaReport id={reportId} onClose={()=>setReportId(null)}/>}
      <WaStep title="Recent WhatsApp broadcasts" sub="The latest ones, with how they are going." action={<button className="senda-btn senda-btn-sm" onClick={loadRecent} style={{background:'#f1f5f9',color:'#475569',border:'none'}}>Refresh</button>}>
        <div style={{...stepBody,gap:0,padding:'4px 20px 10px'}}>
          {recent.length === 0 ? <div style={{fontSize:13,color:'#64748b',padding:'12px 0'}}>Nothing sent yet.</div> : recent.map(c => (
            <div key={c.id} style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,flexWrap:'wrap',padding:'12px 0',borderTop:'1px solid #f1f5f9'}}>
              <div style={{minWidth:0}}>
                <div style={{fontSize:13.5,fontWeight:600,color:'#0f172a'}}>{c.name}</div>
                <div style={{fontSize:12,color:'#64748b'}}>{c.template_name} · {c.stats.recipients} people · sent {c.stats.submitted} · delivered {c.stats.delivered} · read {c.stats.read} · failed {c.stats.failed}</div>
              </div>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:(WA_STATUS[c.status]||WA_STATUS.draft)[0],color:(WA_STATUS[c.status]||WA_STATUS.draft)[1]}}>{c.status}</span>
                <button onClick={()=>setReportId(c.id)} style={{background:'none',border:'none',padding:0,cursor:'pointer',fontSize:12.5,color:'#0A5CDB',fontWeight:600}}>Full report</button>
              </div>
            </div>))}
        </div>
      </WaStep>
    </div>
  );
}

// One WhatsApp broadcast's report inside the admin portal (the customer app's report page needs a separate customer sign-in).
function WaReport({ id, onClose }) {
  const { onLogout } = React.useContext(AppContext);
  const [c, setC]           = useState(null);
  const [rows, setRows]     = useState([]);
  const [count, setCount]   = useState(0);
  const [page, setPage]     = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [status, setStatus] = useState('');
  const [q, setQ]           = useState('');
  const [error, setError]   = useState(null);
  useEffect(() => { adminFetch(`/api/wa-campaigns/${id}/`, {}, onLogout).then(r => r.campaign ? setC(r.campaign) : setError(r.message || 'Could not load the report.')).catch(e => setError(e.message)); }, [id, onLogout]);
  useEffect(() => {
    const t = setTimeout(() => {
      adminFetch(`/api/wa-campaigns/${id}/recipients/?page=${page}${status ? `&status=${status}` : ''}${q ? `&q=${encodeURIComponent(q)}` : ''}`, {}, onLogout)
        .then(r => { if (r.results) { setRows(r.results); setCount(r.count || 0); setPageSize(r.page_size || 25); } }).catch(() => {});
    }, q ? 300 : 0);
    return () => clearTimeout(t);
  }, [id, page, status, q, onLogout]);
  const st = c ? (WA_STATUS[c.status] || WA_STATUS.draft) : WA_STATUS.draft;
  const stat = c?.stats || {};
  const pages = Math.max(1, Math.ceil(count / pageSize));
  const th = { textAlign:'left', padding:'9px 12px', fontSize:12, fontWeight:700, color:'#64748b', whiteSpace:'nowrap' };
  const td = { padding:'10px 12px', fontSize:12.5, borderTop:'1px solid #f1f5f9', whiteSpace:'nowrap' };
  const when = v => v ? new Date(v).toLocaleString() : '—';
  const pageBtn = (label, disabled, go) => (
    <button className="senda-btn senda-btn-sm" disabled={disabled} onClick={go} style={{background:'#f1f5f9',color:'#475569',border:'none',opacity:disabled?.5:1}}>{label}</button>);
  return (
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',zIndex:1000,display:'flex',alignItems:'flex-start',justifyContent:'center',padding:'4vh 16px',overflowY:'auto'}}>
      <div onClick={e=>e.stopPropagation()} style={{background:'#fff',borderRadius:12,width:'100%',maxWidth:980,boxShadow:'0 20px 50px rgba(15,23,42,.25)',overflow:'hidden'}}>
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
          <div style={{minWidth:0}}>
            <div style={{fontSize:16,fontWeight:700,color:'#0f172a'}}>{c ? c.name : 'Report'}</div>
            {c && <div style={{fontSize:12.5,color:'#64748b',marginTop:2}}>{c.template_name} · {c.audience_label || ''} · {when(c.started_at || c.scheduled_at || c.created_at)} · <span style={{padding:'2px 9px',borderRadius:99,fontSize:12,fontWeight:700,background:st[0],color:st[1]}}>{c.status}</span></div>}
          </div>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{background:'#f1f5f9',color:'#475569',border:'none'}}>Close</button>
        </div>
        {error && <div style={{margin:16,fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>{error}</div>}
        {c && (<div style={{padding:'16px 20px',display:'grid',gap:14}}>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',gap:10}}>
            <WaStat value={stat.recipients} label="People" tone="slate"/><WaStat value={stat.sent} label="Sent" tone="green"/><WaStat value={stat.delivered} label="Delivered" tone="green"/>
            <WaStat value={stat.read} label="Read" tone="green"/><WaStat value={stat.failed} label="Failed" tone={stat.failed ? 'amber' : 'slate'}/><WaStat value={stat.skipped} label="Left out" tone="slate"/>
          </div>
          {(c.skipped_by_reason || []).length > 0 && <div style={{fontSize:12.5,color:'#64748b'}}>Left out: {c.skipped_by_reason.map(x => `${x.label} (${x.count})`).join(' · ')}</div>}
          {(c.failures_by_error || []).length > 0 && <div style={{fontSize:12.5,color:'#991b1b',background:'#fef2f2',borderRadius:10,padding:'8px 12px'}}>Why some failed: {c.failures_by_error.map(x => `${x.message || x.code} (${x.count})`).join(' · ')}</div>}
          {c.failure_reason && <div style={{fontSize:12.5,color:'#991b1b'}}>{c.failure_reason}</div>}
          {c.returned && <div style={{fontSize:12.5,color:'#166534',background:'#f0fdf4',borderRadius:10,padding:'8px 12px'}}>{c.returned.count} of {c.returned.of} signed in afterwards. <span style={{color:'#64748b'}}>{c.returned.note}</span></div>}
          <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
            <input value={q} onChange={e=>{ setPage(1); setQ(e.target.value); }} placeholder="Search name or number" style={{padding:'8px 11px',border:'1px solid #e2e8f0',borderRadius:8,fontSize:13,minWidth:200}}/>
            <select value={status} onChange={e=>{ setPage(1); setStatus(e.target.value); }} style={{padding:'8px 10px',border:'1px solid #e2e8f0',borderRadius:8,fontSize:13,background:'#fff'}}>
              <option value="">All people</option>{['read','delivered','sent','submitted','failed','skipped','pending'].map(x => <option key={x} value={x}>{x}</option>)}
            </select>
            <span style={{fontSize:12.5,color:'#64748b',alignSelf:'center'}}>{count} people</span>
          </div>
          <div style={{overflowX:'auto',border:'1px solid #e2e8f0',borderRadius:10}}>
            <table style={{width:'100%',borderCollapse:'collapse'}}>
              <thead><tr style={{background:'#fbfcfe'}}><th style={th}>Name</th><th style={th}>Phone</th><th style={th}>Status</th><th style={th}>Sent</th><th style={th}>Delivered</th><th style={th}>Read</th><th style={th}>Detail</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td colSpan={7} style={{...td,textAlign:'center',color:'#64748b',padding:24}}>No people match.</td></tr>}
                {rows.map(r => (<tr key={r.id}>
                  <td style={{...td,fontWeight:600}}>{r.name || '—'}</td><td style={{...td,fontFamily:'monospace'}}>{r.phone}</td>
                  <td style={td}><span style={{fontWeight:700,color:r.status==='failed'?'#dc2626':r.status==='skipped'?'#92400e':'#0f172a'}}>{r.status}</span></td>
                  <td style={{...td,color:'#64748b'}}>{when(r.submitted_at)}</td><td style={{...td,color:'#64748b'}}>{when(r.delivered_at)}</td><td style={{...td,color:'#64748b'}}>{when(r.read_at)}</td>
                  <td style={{...td,color:'#64748b',maxWidth:260,overflow:'hidden',textOverflow:'ellipsis'}}>{r.error_message || r.skip_detail || r.skip_reason || ''}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
          {pages > 1 && (<div style={{display:'flex',justifyContent:'space-between',alignItems:'center',fontSize:12.5,color:'#64748b'}}>
            <span>Page {page} of {pages}</span>
            <div style={{display:'flex',gap:8}}>{pageBtn('Previous', page<=1, ()=>setPage(page-1))}{pageBtn('Next', page>=pages, ()=>setPage(page+1))}</div>
          </div>)}
        </div>)}
        {!c && !error && <div style={{padding:40,textAlign:'center',color:'#64748b',fontSize:13}}>Loading…</div>}
      </div>
    </div>
  );
}

// Every WhatsApp broadcast sent from the admin portal, newest first, with how each one went. "Full report" opens the per-person report.
function WaHistory() {
  const { onLogout } = React.useContext(AppContext);
  const [rows, setRows]       = useState([]);
  const [page, setPage]       = useState(1);
  const [total, setTotal]     = useState(0);
  const [pageSize, setPageSize] = useState(25);
  const [status, setStatus]   = useState('');
  const [openId, setOpenId]   = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError]     = useState(null);
  const load = useCallback(() => {
    setLoading(true); setError(null);
    adminFetch(`/api/wa-campaigns/?page=${page}${status ? `&status=${status}` : ''}`, {}, onLogout)
      .then(r => { if (r.results) { setRows(r.results); setTotal(r.count || 0); setPageSize(r.page_size || 25); } else setError(r.message || 'Could not load the history.'); })
      .catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [page, status, onLogout]);
  useEffect(() => { load(); }, [load]);
  const th = { textAlign:'left', padding:'10px 14px', fontSize:12, fontWeight:700, color:'#64748b', whiteSpace:'nowrap' };
  const td = { padding:'12px 14px', fontSize:13, color:'#0f172a', borderTop:'1px solid #f1f5f9', whiteSpace:'nowrap' };
  const num = (v, color) => <span style={{fontWeight:700,color}}>{Number(v || 0).toLocaleString()}</span>;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <WaStep title="WhatsApp broadcast history" sub="Everything sent from here, newest first."
      action={<div style={{display:'flex',gap:8}}>
        <select value={status} onChange={e=>{ setPage(1); setStatus(e.target.value); }} style={{padding:'7px 10px',border:'1px solid #e2e8f0',borderRadius:8,fontSize:12.5,background:'#fff'}}>
          <option value="">All statuses</option>{['completed','sending','queued','scheduled','draft','paused','failed','cancelled'].map(x => <option key={x} value={x}>{x}</option>)}
        </select>
        <button className="senda-btn senda-btn-sm" onClick={load} style={{background:'#f1f5f9',color:'#475569',border:'none'}}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>}>
      {error && <div style={{margin:16,fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>{error}</div>}
      <div style={{overflowX:'auto'}}>
        <table style={{width:'100%',borderCollapse:'collapse'}}>
          <thead><tr style={{background:'#fbfcfe'}}>
            <th style={th}>Date</th><th style={th}>Name</th><th style={th}>Audience</th><th style={th}>Status</th><th style={th}>People</th>
            <th style={th}>Sent</th><th style={th}>Delivered</th><th style={th}>Read</th><th style={th}>Failed</th><th style={th}></th>
          </tr></thead>
          <tbody>
            {rows.length === 0 && <tr><td colSpan={10} style={{...td,textAlign:'center',color:'#64748b',padding:32}}>{loading ? 'Loading…' : 'No WhatsApp broadcasts yet.'}</td></tr>}
            {rows.map(c => { const st = WA_STATUS[c.status] || WA_STATUS.draft; return (
              <tr key={c.id}>
                <td style={{...td,color:'#64748b'}}>{new Date(c.started_at || c.scheduled_at || c.created_at).toLocaleString()}</td>
                <td style={{...td,maxWidth:240,overflow:'hidden',textOverflow:'ellipsis'}}><div style={{fontWeight:600,overflow:'hidden',textOverflow:'ellipsis'}}>{c.name}</div><div style={{fontSize:12,color:'#64748b'}}>{c.template_name}</div></td>
                <td style={td}>{c.audience_label || '—'}</td>
                <td style={td}><span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:st[0],color:st[1]}}>{c.status}</span></td>
                <td style={td}>{num(c.stats.recipients, '#0f172a')}</td>
                <td style={td}>{num(c.stats.sent, '#16a34a')}</td>
                <td style={td}>{num(c.stats.delivered, '#0A5CDB')}</td>
                <td style={td}>{num(c.stats.read, '#7c3aed')}</td>
                <td style={td}>{num(c.stats.failed, c.stats.failed ? '#dc2626' : '#94a3b8')}</td>
                <td style={td}><button onClick={()=>setOpenId(c.id)} style={{background:'none',border:'none',padding:0,cursor:'pointer',fontSize:12.5,color:'#0A5CDB',fontWeight:700}}>Full report</button></td>
              </tr>); })}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',padding:'12px 16px',borderTop:'1px solid #f1f5f9',fontSize:12.5,color:'#64748b'}}>
          <span>{total} broadcasts · page {page} of {pages}</span>
          <div style={{display:'flex',gap:8}}>
            <button className="senda-btn senda-btn-sm" disabled={page<=1} onClick={()=>setPage(page-1)} style={{background:'#f1f5f9',color:'#475569',border:'none',opacity:page<=1?.5:1}}>Previous</button>
            <button className="senda-btn senda-btn-sm" disabled={page>=pages} onClick={()=>setPage(page+1)} style={{background:'#f1f5f9',color:'#475569',border:'none',opacity:page>=pages?.5:1}}>Next</button>
          </div>
        </div>)}
      {openId && <WaReport id={openId} onClose={()=>setOpenId(null)}/>}
    </WaStep>
  );
}

export function BroadcastTab() {
  const [channel, setChannel] = useState('sms');
  const [waView, setWaView] = useState('compose');
  const pill = (id, label) => (
    <button onClick={()=>setChannel(id)} className="senda-btn senda-btn-sm"
      style={{background:channel===id?'#0f172a':'#f1f5f9',color:channel===id?'#fff':'#475569',border:'none'}}>{label}</button>);
  return (
    <>
      <div style={{display:'flex',gap:6,marginBottom:14,alignItems:'center',flexWrap:'wrap'}}>
        {pill('sms','SMS')}{pill('whatsapp','WhatsApp')}
        {channel === 'whatsapp' && (<>
          <span style={{width:1,height:20,background:'#e2e8f0',margin:'0 6px'}}/>
          {[['compose','Compose'],['history','History']].map(([id,label]) => (
            <button key={id} onClick={()=>setWaView(id)} className="senda-btn senda-btn-sm"
              style={{background:waView===id?'#0A5CDB':'#fff',color:waView===id?'#fff':'#475569',border:waView===id?'none':'1px solid #e2e8f0'}}>{label}</button>))}
        </>)}
      </div>
      {channel === 'sms' ? <SmsBroadcastTab/> : waView === 'history' ? <WaHistory/> : <WaBroadcastPanel/>}
    </>
  );
}

function SmsBroadcastTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [view, setView]               = useState('compose'); // 'compose' | 'history' | 'scheduled'
  const [audience, setAudience]       = useState('direct_users');
  const [segment, setSegment]         = useState('all');
  const [partnerId, setPartnerId]     = useState('');
  const [partinas, setPartinas]       = useState([]);
  const [loadingPartinas, setLoadingPartinas] = useState(false);
  const [message, setMessage]         = useState('');
  const [skipSent, setSkipSent]       = useState(true);
  // Sender identity: 'tenant' = each user's own approved sender ID (default);
  // 'custom' = one shared sender name (customSenderId) for everyone in the audience.
  const [senderMode, setSenderMode]   = useState('tenant');
  const [customSenderId, setCustomSenderId] = useState('SENDA');
  const [templates, setTemplates]     = useState([]);
  const [savingTpl, setSavingTpl]     = useState(false);
  // Which saved template (if any) is behind the current draft — sent along with
  // the broadcast so the backend can count this as a real use of that template.
  const [selectedTemplateId, setSelectedTemplateId] = useState(null);

  // Scheduling (recurring/automatic broadcasts)
  const [scheduleOn, setScheduleOn]   = useState(false);
  const [frequency, setFrequency]     = useState('daily'); // 'once' | 'daily' | 'weekly'
  const [sendTime, setSendTime]       = useState('09:00');
  const [weekdays, setWeekdays]       = useState([]);       // ISO Mon=0..Sun=6
  const [scheduleName, setScheduleName] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [schedules, setSchedules]     = useState([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);

  // Single direct message (search a sender / type a number)
  const [singleMode, setSingleMode]   = useState('search'); // 'search' | 'number'
  const [senderQuery, setSenderQuery] = useState('');
  const [senderResults, setSenderResults] = useState([]);
  const [searchingSenders, setSearchingSenders] = useState(false);
  const [selectedSender, setSelectedSender] = useState(null);
  const [singlePhone, setSinglePhone] = useState('');
  const [singleSenderId, setSingleSenderId] = useState('');
  const [singleMessage, setSingleMessage] = useState('');
  const [sendingSingle, setSendingSingle] = useState(false);
  const [singleHistory, setSingleHistory]       = useState([]);
  const [loadingSingleHistory, setLoadingSingleHistory] = useState(false);

  const [preview, setPreview]         = useState(null);
  const [previewing, setPreviewing]   = useState(false);
  // Tenant ids the admin manually removed from the preview list — kept out of the
  // send even though they're otherwise eligible. Cleared whenever a fresh preview
  // is loaded (new audience/segment/sender choice, or a manual refresh).
  const [excludedIds, setExcludedIds] = useState(() => new Set());
  const [recipientSearch, setRecipientSearch] = useState('');

  const [sending, setSending]         = useState(false);
  const [progress, setProgress]       = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const [history, setHistory]         = useState([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [logs, setLogs]               = useState(null); // { broadcast, rows, summary }
  const [logsFilter, setLogsFilter]   = useState('all'); // 'all' | 'failed' | 'sent'
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [resending, setResending]     = useState({}); // { [rowKey]: 'sending' | 'sent' }
  const [resendingAll, setResendingAll] = useState(false);
  const [editPhone, setEditPhone]     = useState({}); // { [rowKey]: typed number for a failed row }

  const pollRef = useRef(null);

  const stopPolling = useCallback(() => {
    if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
  }, []);
  useEffect(() => stopPolling, [stopPolling]);

  // Re-resolve eligibility whenever audience, partner, segment, or sender identity
  // changes; clears the stale preview so the sender column always reflects the choice.
  useEffect(() => { setPreview(null); setExcludedIds(new Set()); }, [audience, partnerId, segment, senderMode, customSenderId]);

  // Load the partner list the first time the admin targets Partners.
  useEffect(() => {
    if (audience !== 'partners' || partinas.length || loadingPartinas) return;
    setLoadingPartinas(true);
    adminFetch(`${BROADCAST_API}/broadcasts/partinas`, { method:'GET' }, onLogout)
      .then(res => { if (res.success) setPartinas(res.data || []); })
      .catch(() => {})
      .finally(() => setLoadingPartinas(false));
  }, [audience, partinas.length, loadingPartinas, onLogout]);

  // Saved templates: load once, apply into the composer, save the current draft.
  const loadTemplates = useCallback(async () => {
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/templates`, { method:'GET' }, onLogout);
      if (res.success) setTemplates(res.data || []);
    } catch {}
  }, [onLogout]);
  useEffect(() => { loadTemplates(); }, [loadTemplates]);

  const applyTemplate = useCallback((id) => {
    const t = templates.find(x => x.id === id);
    if (t) { setMessage(t.body); setSelectedTemplateId(t.id); }
  }, [templates]);

  // The SMS Templates tab's "Use for broadcast" button stashes a draft here
  // instead of lifting shared state — picked up once, on mount, then cleared.
  useEffect(() => {
    let draft = null;
    try { draft = JSON.parse(sessionStorage.getItem('senda_broadcast_draft') || 'null'); } catch {}
    if (draft && draft.body) {
      setMessage(draft.body);
      setSelectedTemplateId(draft.id || null);
      sessionStorage.removeItem('senda_broadcast_draft');
    }
  }, []);

  const saveTemplate = useCallback(async () => {
    if (!message.trim()) { showToast('Write a message first', 'error'); return; }
    const name = (window.prompt('Template name?') || '').trim();
    if (!name) return;
    setSavingTpl(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/templates`, {
        method:'POST', body: JSON.stringify({ name, body: message }),
      }, onLogout);
      if (res.success) { showToast('Template saved', 'success'); loadTemplates(); }
      else showToast(res.error?.message || 'Failed to save template', 'error');
    } catch { showToast('Network error saving template', 'error'); }
    finally { setSavingTpl(false); }
  }, [message, onLogout, showToast, loadTemplates]);

  const doPreview = useCallback(async () => {
    setPreviewing(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/preview`, {
        method:'POST', body: JSON.stringify({
          audience, partner_id: partnerId || undefined, segment, message,
          sender_mode: senderMode, custom_sender_id: senderMode === 'custom' ? customSenderId : undefined,
        }),
      }, onLogout);
      if (res.success) { setPreview(res.data); setExcludedIds(new Set()); }
      else showToast(res.error?.message || 'Failed to load recipients', 'error');
    } catch { showToast('Network error loading preview', 'error'); }
    finally { setPreviewing(false); }
  }, [audience, partnerId, segment, message, senderMode, customSenderId, onLogout, showToast]);

  const pollProgress = useCallback((id) => {
    stopPolling();
    pollRef.current = setInterval(async () => {
      try {
        const res = await adminFetch(`${BROADCAST_API}/broadcasts/${id}`, { method:'GET' }, onLogout);
        if (res.success) {
          setProgress(res.data);
          if (res.data.is_complete) {
            stopPolling();
            setSending(false);
            showToast(
              res.data.status === 'completed'
                ? `Broadcast complete — ${res.data.success_count} sent, ${res.data.failed_count} failed`
                : 'Broadcast finished with errors', res.data.failed_count ? 'error' : 'success');
          }
        }
      } catch {}
    }, 2000);
  }, [onLogout, showToast, stopPolling]);

  const doSend = useCallback(async () => {
    setConfirmOpen(false);
    setSending(true);
    setProgress(null);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/create`, {
        method:'POST',
        body: JSON.stringify({
          audience, partner_id: partnerId || undefined, segment, message, skip_already_sent: skipSent,
          sender_mode: senderMode, custom_sender_id: senderMode === 'custom' ? customSenderId : undefined,
          excluded_tenant_ids: excludedIds.size ? Array.from(excludedIds) : undefined,
          template_id: selectedTemplateId || undefined,
        }),
      }, onLogout);
      if (res.success) {
        setProgress({
          broadcast_id: res.data.broadcast_id, status:'pending', audience,
          total_planned: res.data.eligible_count, success_count:0, failed_count:0,
          skipped_count:0, processed:0, progress_pct:0, is_complete:false,
        });
        pollProgress(res.data.broadcast_id);
      } else {
        setSending(false);
        showToast(res.error?.message || 'Failed to start broadcast', 'error');
      }
    } catch { setSending(false); showToast('Network error starting broadcast', 'error'); }
  }, [audience, partnerId, segment, message, skipSent, senderMode, customSenderId, excludedIds, selectedTemplateId, onLogout, showToast, pollProgress]);

  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts?limit=50`, { method:'GET' }, onLogout);
      if (res.success) setHistory(res.data || []);
    } catch {} finally { setLoadingHistory(false); }
  }, [onLogout]);
  useEffect(() => { if (view === 'history') loadHistory(); }, [view, loadHistory]);

  // ── Scheduled (recurring) broadcasts ──
  const loadSchedules = useCallback(async () => {
    setLoadingSchedules(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/schedules`, { method:'GET' }, onLogout);
      if (res.success) setSchedules(res.data || []);
    } catch {} finally { setLoadingSchedules(false); }
  }, [onLogout]);
  useEffect(() => { if (view === 'scheduled') loadSchedules(); }, [view, loadSchedules]);

  const saveSchedule = useCallback(async () => {
    setSavingSchedule(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/schedules`, {
        method:'POST',
        body: JSON.stringify({
          name: scheduleName.trim() || undefined,
          audience, partner_id: partnerId || undefined, segment, message,
          skip_already_sent: skipSent,
          sender_mode: senderMode, custom_sender_id: senderMode === 'custom' ? customSenderId : undefined,
          frequency, send_time: sendTime, weekdays: frequency === 'weekly' ? weekdays : [],
        }),
      }, onLogout);
      if (res.success) {
        showToast('Schedule saved — it will run automatically', 'success');
        setScheduleOn(false); setScheduleName('');
        setView('scheduled'); loadSchedules();
      } else showToast(res.error?.message || 'Failed to save schedule', 'error');
    } catch { showToast('Network error saving schedule', 'error'); }
    finally { setSavingSchedule(false); }
  }, [scheduleName, audience, partnerId, segment, message, skipSent, senderMode, customSenderId, frequency, sendTime, weekdays, onLogout, showToast, loadSchedules]);

  const toggleSchedule = useCallback(async (s) => {
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/schedules/${s.id}`, {
        method:'PATCH', body: JSON.stringify({ is_active: !s.is_active }),
      }, onLogout);
      if (res.success) loadSchedules();
      else showToast(res.error?.message || 'Failed to update schedule', 'error');
    } catch { showToast('Network error', 'error'); }
  }, [onLogout, showToast, loadSchedules]);

  const deleteSchedule = useCallback(async (s) => {
    if (!window.confirm(`Delete schedule${s.name ? ` "${s.name}"` : ''}? It will stop running.`)) return;
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/schedules/${s.id}`, { method:'DELETE' }, onLogout);
      if (res.success) { showToast('Schedule deleted', 'success'); loadSchedules(); }
      else showToast(res.error?.message || 'Failed to delete', 'error');
    } catch { showToast('Network error', 'error'); }
  }, [onLogout, showToast, loadSchedules]);

  // Edit a saved schedule (label, message, repeat and time). The audience stays as it was created: to change it, make a new schedule.
  const [editing, setEditing] = useState(null);   // the schedule being edited, or null
  const [editForm, setEditForm] = useState(null);
  const [savingEdit, setSavingEdit] = useState(false);
  const openEdit = useCallback((s) => {
    setEditing(s);
    setEditForm({ name: s.name || '', message: s.message || '', frequency: s.frequency, send_time: s.send_time || '08:00', weekdays: [...(s.weekdays || [])], skip_already_sent: !!s.skip_already_sent });
  }, []);
  const saveEdit = useCallback(async () => {
    if (!editing || !editForm) return;
    if (!editForm.message.trim()) { showToast('The message cannot be empty', 'error'); return; }
    if (editForm.frequency === 'weekly' && editForm.weekdays.length === 0) { showToast('Pick at least one weekday', 'error'); return; }
    setSavingEdit(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/schedules/${editing.id}`, {
        method:'PATCH',
        body: JSON.stringify({ ...editForm, name: editForm.name.trim(), weekdays: editForm.frequency === 'weekly' ? editForm.weekdays : [] }),
      }, onLogout);
      if (res.success) { showToast('Schedule updated', 'success'); setEditing(null); setEditForm(null); loadSchedules(); }
      else showToast(res.error?.message || 'Failed to update schedule', 'error');
    } catch { showToast('Network error', 'error'); }
    finally { setSavingEdit(false); }
  }, [editing, editForm, onLogout, showToast, loadSchedules]);

  // ── Single direct message ──
  // Debounced sender search (name / account / phone / email).
  useEffect(() => {
    if (singleMode !== 'search') return;
    const q = senderQuery.trim();
    if (q.length < 2) { setSenderResults([]); return; }
    let cancelled = false;
    setSearchingSenders(true);
    const t = setTimeout(async () => {
      try {
        const res = await adminFetch(`${BROADCAST_API}/broadcasts/sender-search?search=${encodeURIComponent(q)}`, { method:'GET' }, onLogout);
        if (!cancelled && res.success) setSenderResults(res.data || []);
      } catch {} finally { if (!cancelled) setSearchingSenders(false); }
    }, 300);
    return () => { cancelled = true; clearTimeout(t); };
  }, [senderQuery, singleMode, onLogout]);

  // History of direct (single) messages — stored under the admin_single_send category.
  const loadSingleHistory = useCallback(async () => {
    setLoadingSingleHistory(true);
    try {
      const res = await adminFetch('/api/admin/v1/system-sms-logs?category=admin_single_send&limit=50', { method:'GET' }, onLogout);
      if (res.success) setSingleHistory(res.data || []);
    } catch {} finally { setLoadingSingleHistory(false); }
  }, [onLogout]);

  useEffect(() => { if (view === 'single') loadSingleHistory(); }, [view, loadSingleHistory]);

  const sendSingle = useCallback(async () => {
    const body = { message: singleMessage };
    if (singleMode === 'search') {
      if (!selectedSender) { showToast('Pick a recipient from the search results', 'error'); return; }
      body.sender_request_id = selectedSender.sender_request_id;
    } else {
      if (!singlePhone.trim()) { showToast('Enter a phone number', 'error'); return; }
      body.phone = singlePhone.trim();
      if (singleSenderId.trim()) body.sender_id = singleSenderId.trim();
    }
    setSendingSingle(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/send-single`, {
        method:'POST', body: JSON.stringify(body),
      }, onLogout);
      if (res.success) {
        showToast(`Sent to ${res.data.to} as “${res.data.sender_id}”`, 'success');
        setSingleMessage(''); setSelectedSender(null); setSenderQuery(''); setSenderResults([]); setSinglePhone('');
        loadSingleHistory();
      } else showToast(res.error?.message || 'Failed to send', 'error');
    } catch { showToast('Network error sending message', 'error'); }
    finally { setSendingSingle(false); }
  }, [singleMessage, singleMode, selectedSender, singlePhone, singleSenderId, onLogout, showToast, loadSingleHistory]);

  const loadLogs = useCallback(async (b, filter = 'all') => {
    setLoadingLogs(true);
    try {
      const qs = new URLSearchParams({ limit: '100' });
      if (filter !== 'all') qs.set('status', filter);
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/${b.broadcast_id}/logs?${qs.toString()}`, { method:'GET' }, onLogout);
      if (res.success) {
        setLogs({ broadcast:b, rows: res.data || [], summary: res.summary || null });
        setLogsFilter(filter);
        setResending({});
        setEditPhone({});
      }
    } catch { showToast('Failed to load audit log', 'error'); }
    finally { setLoadingLogs(false); }
  }, [onLogout, showToast]);

  // Flip one audit row to "sent" and keep the Sent/Failed summary in sync. Used by
  // both single-row and bulk resend so a successful resend persists visually.
  const markRowSent = useCallback((key, newPhone) => {
    setLogs(l => {
      if (!l) return l;
      const idx = Number(key);
      const wasFailed = l.rows[idx]?.delivery_status === 'failed';
      const rows = l.rows.map((r,i) => i === idx
        ? { ...r, delivery_status:'sent', error_message:null, ...(newPhone ? { recipient_phone:newPhone } : {}) }
        : r);
      const summary = (l.summary && wasFailed)
        ? { ...l.summary, sent:(l.summary.sent||0)+1, failed: Math.max(0,(l.summary.failed||0)-1) }
        : l.summary;
      return { ...l, rows, summary };
    });
  }, []);

  // Resend one audit row: prefer the log-resend endpoint (updates the same row so the
  // change survives a reload); fall back to single-send for older rows without an id.
  const resendLogRow = useCallback((row, phoneOverride) => (
    row.id
      ? adminFetch(`${BROADCAST_API}/broadcasts/logs/${row.id}/resend`, {
          method:'POST', body: JSON.stringify(phoneOverride ? { phone: phoneOverride } : {}),
        }, onLogout)
      : adminFetch(`${BROADCAST_API}/broadcasts/send-single`, {
          method:'POST',
          body: JSON.stringify({ phone: phoneOverride || row.recipient_phone, message: row.message_body, ...(row.sender_name_used ? { sender_id: row.sender_name_used } : {}) }),
        }, onLogout)
  ), [onLogout]);

  // Resend every failed recipient currently loaded in the audit log, one after another.
  const resendAllFailed = useCallback(async () => {
    if (!logs) return;
    const failed = logs.rows
      .map((r, i) => ({ r, i }))
      .filter(({ r, i }) => r.delivery_status === 'failed'
        && ((editPhone[`${i}`] || '').trim() || r.recipient_phone) && r.message_body);
    if (failed.length === 0) { showToast('No failed messages with a recorded body to resend', 'error'); return; }
    setResendingAll(true);
    let ok = 0, fail = 0;
    for (const { r, i } of failed) {
      const key = `${i}`;
      const phoneOverride = (editPhone[key] || '').trim() || undefined;
      setResending(s => ({ ...s, [key]: 'sending' }));
      try {
        const res = await resendLogRow(r, phoneOverride);
        if (res.success) {
          ok++;
          setResending(s => ({ ...s, [key]: 'sent' }));
          markRowSent(key, res.data?.to);
        } else {
          fail++;
          setResending(s => { const n = { ...s }; delete n[key]; return n; });
        }
      } catch {
        fail++;
        setResending(s => { const n = { ...s }; delete n[key]; return n; });
      }
    }
    setResendingAll(false);
    showToast(`Resend complete — ${ok} sent${fail ? `, ${fail} failed` : ''}`, fail ? 'error' : 'success');
  }, [logs, editPhone, resendLogRow, markRowSent, showToast]);

  // Resend a single failed audit-log row. Uses the number typed on the row (if any),
  // else the originally recorded recipient — so an admin can fix a bad/missing number.
  const resendRow = useCallback(async (row, key) => {
    const phoneOverride = (editPhone[key] || '').trim();
    const phone = phoneOverride || row.recipient_phone;
    if (!phone) { showToast('Add a phone number to resend', 'error'); return; }
    if (!row.message_body) { showToast('No message body recorded — cannot resend', 'error'); return; }
    setResending(s => ({ ...s, [key]: 'sending' }));
    try {
      const res = await resendLogRow(row, phoneOverride || undefined);
      if (res.success) {
        showToast(`Resent to ${res.data.to} as “${res.data.sender_id}”`, 'success');
        setResending(s => ({ ...s, [key]: 'sent' }));
        markRowSent(key, res.data?.to);
      } else {
        showToast(res.error?.message || 'Resend failed', 'error');
        setResending(s => { const n = { ...s }; delete n[key]; return n; });
      }
    } catch {
      showToast('Network error resending message', 'error');
      setResending(s => { const n = { ...s }; delete n[key]; return n; });
    }
  }, [editPhone, resendLogRow, markRowSent, showToast]);

  const seg = smsSegments(message);
  const stats = preview?.stats;
  const visibleRecipients = (preview?.recipients || []).filter(r => !excludedIds.has(r.tenant_id));
  const recipientQuery = recipientSearch.trim().toLowerCase();
  const searchedRecipients = recipientQuery
    ? visibleRecipients.filter(r => [r.sender_name, r.email, r.tenant_name].some(v => (v || '').toLowerCase().includes(recipientQuery)))
    : visibleRecipients;
  const eligibleCount = stats ? Math.max(0, stats.eligible - excludedIds.size) : 0;
  const removeRecipient = (tenantId) => setExcludedIds(prev => new Set(prev).add(tenantId));
  const live = progress && !progress.is_complete && sending;
  const partnerNeeded = audience === 'partners' && !partnerId;
  const canPreview = !partnerNeeded && !previewing && !live;
  const canSend = !!stats && eligibleCount > 0 && message.trim().length > 0 && !partnerNeeded && !sending;
  const weekdaysOk = frequency !== 'weekly' || weekdays.length > 0;
  const canSchedule = message.trim().length > 0 && !partnerNeeded && !!sendTime && weekdaysOk && !savingSchedule;
  const toggleWeekday = (d) => setWeekdays(w => w.includes(d) ? w.filter(x=>x!==d) : [...w, d].sort((a,b)=>a-b));
  const singleSeg = smsSegments(singleMessage);
  const canSendSingle = singleMessage.trim().length > 0 && !sendingSingle &&
    (singleMode === 'search' ? !!selectedSender : singlePhone.trim().length > 0);

  const Pill = ({ children, color }) => (
    <span style={{ display:'inline-block', padding:'2px 10px', borderRadius:99, fontSize:12,
      fontWeight:700, background:`${color}1a`, color }}>{children}</span>
  );
  const statusColor = (s) => s === 'completed' ? '#16a34a' : s === 'failed' ? '#dc2626'
    : s === 'running' ? BRAND : '#64748b';

  return (
    <div className="senda-fade-in">
      {/* Sub-nav */}
      <div style={{ display:'flex', gap:8, marginBottom:18 }}>
        {[{id:'compose',label:'Compose'},{id:'single',label:'Direct message'},{id:'scheduled',label:'Scheduled'},{id:'history',label:'History'}].map(t => (
          <button key={t.id} onClick={()=>setView(t.id)}
            className="senda-btn senda-btn-sm"
            style={{ background: view===t.id ? BRAND : '#fff', color: view===t.id ? '#fff' : '#475569',
              border:`1.5px solid ${view===t.id ? BRAND : '#e2e8f0'}`, height:34 }}>
            {t.label}
          </button>
        ))}
      </div>

      {view === 'compose' && (
        <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'minmax(0,1.6fr) minmax(0,1fr)', gap:18, alignItems:'start' }}>
          {/* Compose card */}
          <div className="senda-card" style={{ padding:22 }}>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:16 }}>
              <Megaphone size={20} color={BRAND} strokeWidth={2.2}/>
              <h3 style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>New Broadcast</h3>
            </div>

            <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:8 }}>Target audience</label>
            <div style={{ display:'flex', flexDirection:'column', gap:10, marginBottom:18 }}>
              {AUDIENCES.map(a => (
                <button key={a.id} onClick={()=>setAudience(a.id)} disabled={live}
                  style={{ textAlign:'left', padding:'12px 14px', borderRadius:11, cursor: live?'default':'pointer',
                    border:`1.5px solid ${audience===a.id ? BRAND : '#e2e8f0'}`,
                    background: audience===a.id ? `${BRAND}0d` : '#fff', transition:'all .15s' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <span style={{ width:16, height:16, borderRadius:'50%', flexShrink:0,
                      border:`5px solid ${audience===a.id ? BRAND : '#cbd5e1'}`, background:'#fff' }}/>
                    <span style={{ fontSize:14, fontWeight:700, color:'#0f172a' }}>{a.label}</span>
                  </div>
                  <div style={{ fontSize:12, color:'#64748b', marginTop:4, marginLeft:24 }}>{a.desc}</div>
                </button>
              ))}
            </div>

            {audience === 'partners' && (
              <div style={{ marginBottom:18 }}>
                <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:8 }}>Partner — whose clients to message</label>
                <select value={partnerId} onChange={e=>setPartnerId(e.target.value)} disabled={live || loadingPartinas}
                  className="senda-input" style={{ cursor: live ? 'default':'pointer' }}>
                  <option value="">{loadingPartinas ? 'Loading partners…' : 'Select a partner…'}</option>
                  {partinas.map(p => (
                    <option key={p.partner_id} value={p.partner_id}>
                      {p.name}{p.account_id ? ` · ${p.account_id}` : ''} — {p.clients_count} client{p.clients_count!==1?'s':''}
                    </option>
                  ))}
                </select>
                {!loadingPartinas && partinas.length === 0 && <div style={{ fontSize:12, color:'#64748b', marginTop:6 }}>No partners found.</div>}
                {partnerNeeded && <div style={{ fontSize:12, color:'#d97706', marginTop:6 }}>Choose a partner to continue.</div>}
              </div>
            )}

            <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:8 }}>Send under</label>
            <div style={{ display:'flex', gap:10, marginBottom: senderMode === 'custom' ? 10 : 18 }}>
              {[
                { id:'tenant', label:"Each user's own sender ID", desc:'Sent under every recipient’s own approved sender name.' },
                { id:'custom', label:'One shared sender ID',       desc:'Send the whole audience under a single sender name.' },
              ].map(m => (
                <button key={m.id} onClick={()=>setSenderMode(m.id)} disabled={live}
                  style={{ flex:1, textAlign:'left', padding:'11px 13px', borderRadius:11, cursor: live?'default':'pointer',
                    border:`1.5px solid ${senderMode===m.id ? BRAND : '#e2e8f0'}`,
                    background: senderMode===m.id ? `${BRAND}0d` : '#fff', transition:'all .15s' }}>
                  <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                    <span style={{ width:15, height:15, borderRadius:'50%', flexShrink:0,
                      border:`5px solid ${senderMode===m.id ? BRAND : '#cbd5e1'}`, background:'#fff' }}/>
                    <span style={{ fontSize:13, fontWeight:700, color:'#0f172a' }}>{m.label}</span>
                  </div>
                  <div style={{ fontSize:12, color:'#64748b', marginTop:4, marginLeft:23 }}>{m.desc}</div>
                </button>
              ))}
            </div>
            {senderMode === 'custom' && (
              <div style={{ marginBottom:18 }}>
                <input value={customSenderId} onChange={e=>setCustomSenderId(e.target.value)} disabled={live}
                  placeholder="SENDA" maxLength={64} className="senda-input"/>
                <div style={{ fontSize:12, color:'#64748b', marginTop:6 }}>
                  Every recipient with a phone number is eligible — their own sender ID status doesn't matter, since the SMS is sent under this one shared name (defaults to SENDA). The name itself must be an approved sender ID so the gateway accepts it.
                </div>
              </div>
            )}

            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, marginBottom:8 }}>
              <label style={{ fontSize:12, fontWeight:700, color:'#334155' }}>Message</label>
              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <select defaultValue="" onChange={e=>{ if(e.target.value){ applyTemplate(e.target.value); e.target.value=''; } }}
                  disabled={live || templates.length===0}
                  className="senda-input" style={{ height:30, width:'auto', fontSize:12, padding:'0 8px', cursor:'pointer' }}>
                  <option value="">{templates.length ? 'Load template…' : 'No templates'}</option>
                  {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                </select>
                <button type="button" onClick={saveTemplate} disabled={live || savingTpl || !message.trim()}
                  className="senda-btn senda-btn-sm" style={{ height:30, fontSize:12, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', opacity:(!message.trim()||savingTpl)?.5:1 }}>
                  {savingTpl ? 'Saving…' : 'Save as template'}
                </button>
              </div>
            </div>
            <textarea value={message} onChange={e=>setMessage(e.target.value)} disabled={live}
              rows={5} placeholder="Type the SMS to broadcast… e.g. Habari ndugu {{name}}, ..."
              className="senda-input" style={{ height:'auto', padding:'12px 14px', resize:'vertical', lineHeight:1.5 }}/>
            <div style={{ fontSize:12, color:'#64748b', marginTop:6 }}>
              {seg.len} chars · {seg.segments} SMS segment{seg.segments!==1?'s':''} · optional: add <code style={{ background:'#f1f5f9', padding:'1px 5px', borderRadius:4, color:'#475569' }}>{'{{name}}'}</code> to insert each recipient's name from the database
            </div>
            {selectedTemplateId && (
              <div style={{ fontSize:12, color:'#0A5CDB', marginTop:6, display:'flex', alignItems:'center', gap:6 }}>
                Using template: {templates.find(t=>t.id===selectedTemplateId)?.name || selectedTemplateId} — sending will count as a use of it.
                <button type="button" onClick={()=>setSelectedTemplateId(null)} disabled={live}
                  style={{ border:'none', background:'none', color:'#64748b', textDecoration:'underline', cursor:'pointer', fontSize:12, padding:0 }}>
                  Detach
                </button>
              </div>
            )}

            <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', margin:'18px 0 8px' }}>Recipient segment</label>
            <select value={segment} onChange={e=>setSegment(e.target.value)} disabled={live}
              className="senda-input" style={{ cursor: live ? 'default':'pointer' }}>
              {SEGMENTS.map(s => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <div style={{ fontSize:12, color:'#64748b', marginTop:6 }}>{SEGMENTS.find(s=>s.id===segment)?.desc}</div>

            <label style={{ display:'flex', alignItems:'center', gap:8, marginTop:14, cursor:'pointer', fontSize:13, color:'#334155' }}>
              <input type="checkbox" checked={skipSent} onChange={e=>setSkipSent(e.target.checked)} disabled={live}/>
              Skip recipients who already received this exact message
            </label>

            {/* Schedule / automate */}
            <label style={{ display:'flex', alignItems:'center', gap:8, marginTop:12, cursor:'pointer', fontSize:13, color:'#334155' }}>
              <input type="checkbox" checked={scheduleOn} onChange={e=>setScheduleOn(e.target.checked)} disabled={live}/>
              <Clock size={14} color={scheduleOn ? BRAND : '#94a3b8'} strokeWidth={2.2}/>
              Schedule this broadcast to run automatically (like a campaign)
            </label>

            {scheduleOn && (
              <div style={{ marginTop:12, padding:'16px', borderRadius:12, border:`1.5px solid ${BRAND}33`, background:`${BRAND}08`, display:'flex', flexDirection:'column', gap:14 }}>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 140px', gap:12 }}>
                  <div>
                    <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:6 }}>Repeat</label>
                    <select value={frequency} onChange={e=>setFrequency(e.target.value)} className="senda-input" style={{ cursor:'pointer' }}>
                      <option value="once">Once — at the chosen time</option>
                      <option value="daily">Every day</option>
                      <option value="weekly">Every week — on chosen days</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:6 }}>Time</label>
                    <input type="time" value={sendTime} onChange={e=>setSendTime(e.target.value)} className="senda-input"/>
                  </div>
                </div>

                {frequency === 'weekly' && (
                  <div>
                    <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:6 }}>On these days</label>
                    <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((d,i) => (
                        <button key={d} type="button" onClick={()=>toggleWeekday(i)}
                          style={{ width:42, height:34, borderRadius:8, fontSize:12, fontWeight:700, cursor:'pointer',
                            border:`1.5px solid ${weekdays.includes(i) ? BRAND : '#e2e8f0'}`,
                            background: weekdays.includes(i) ? BRAND : '#fff', color: weekdays.includes(i) ? '#fff' : '#475569' }}>
                          {d}
                        </button>
                      ))}
                    </div>
                    {weekdays.length === 0 && <div style={{ fontSize:12, color:'#d97706', marginTop:6 }}>Pick at least one day.</div>}
                  </div>
                )}

                <div>
                  <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:6 }}>Label (optional)</label>
                  <input type="text" value={scheduleName} onChange={e=>setScheduleName(e.target.value)} placeholder="e.g. Daily welcome SMS" className="senda-input"/>
                </div>

                <div style={{ fontSize:12, color:'#64748b', lineHeight:1.5 }}>
                  Recipients are re-checked each run, so new {audience === 'partners' ? 'partner clients' : 'users'} are picked up automatically. Times use the server timezone.
                </div>
              </div>
            )}

            <div style={{ display:'flex', gap:10, marginTop:20 }}>
              <button className="senda-btn senda-btn-sm" onClick={doPreview} disabled={!canPreview}
                style={{ height:40, border:`1.5px solid ${BRAND}`, color:BRAND, background:'#fff', fontWeight:700, opacity: canPreview ? 1 : .5, cursor: canPreview ? 'pointer':'not-allowed' }}>
                {previewing ? 'Checking…' : 'Preview recipients'}
              </button>
              {scheduleOn ? (
                <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={saveSchedule} disabled={!canSchedule}
                  style={{ height:40, fontWeight:700, opacity: canSchedule ? 1 : .5, cursor: canSchedule ? 'pointer':'not-allowed' }}>
                  <Clock size={15} strokeWidth={2.2} style={{ marginRight:6 }}/>{savingSchedule ? 'Saving…' : 'Save schedule'}
                </button>
              ) : (
                <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={()=>setConfirmOpen(true)}
                  disabled={!canSend}
                  style={{ height:40, fontWeight:700, opacity: canSend ? 1 : .5, cursor: canSend ? 'pointer':'not-allowed' }}>
                  <Send size={15} strokeWidth={2.2} style={{ marginRight:6 }}/>Send Broadcast
                </button>
              )}
            </div>
            {!scheduleOn && !stats && <div style={{ fontSize:12, color:'#64748b', marginTop:10 }}>Run a preview to see how many recipients are eligible before sending.</div>}
            {scheduleOn && <div style={{ fontSize:12, color:'#64748b', marginTop:10 }}>The schedule sends automatically — no preview needed. Manage saved schedules under the “Scheduled” tab.</div>}
          </div>

          {/* Right column: preview / live progress */}
          <div style={{ display:'flex', flexDirection:'column', gap:18 }}>
            {/* Nothing to show yet: say what this side is for instead of leaving it blank */}
            {!progress && !stats && (
              <div className="senda-card" style={{ padding:'28px 24px', background:'#fff', border:'1.5px dashed #dbe3ee' }}>
                <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a', margin:0 }}>Who will receive this?</h3>
                <p style={{ fontSize:13, color:'#64748b', margin:'6px 0 16px', lineHeight:1.55 }}>
                  Choose your audience and write the message, then click <b>Preview recipients</b>. You will see here:
                </p>
                {['How many people are eligible, and why anyone is left out', 'A sample of the message as each person will get it', 'The live progress once you send'].map((t, i) => (
                  <div key={i} style={{ display:'flex', gap:10, alignItems:'flex-start', fontSize:13, color:'#334155', marginBottom:10 }}>
                    <span style={{ width:20, height:20, borderRadius:'50%', background:`${BRAND}14`, color:BRAND, fontSize:12, fontWeight:700, display:'inline-flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>{i + 1}</span>
                    <span>{t}</span>
                  </div>
                ))}
              </div>
            )}
            {progress && (
              <div className="senda-card" style={{ padding:20 }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12 }}>
                  <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>{live ? 'Sending…' : 'Last broadcast'}</h3>
                  <Pill color={statusColor(progress.status)}>{progress.status}</Pill>
                </div>
                <div style={{ height:10, borderRadius:99, background:'#e2e8f0', overflow:'hidden' }}>
                  <div style={{ width:`${progress.progress_pct||0}%`, height:'100%', borderRadius:99,
                    background:BRAND, transition:'width .4s' }}/>
                </div>
                <div style={{ fontSize:12, color:'#64748b', marginTop:6 }}>
                  {progress.processed||0} / {progress.total_planned||0} processed ({progress.progress_pct||0}%)
                </div>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, marginTop:16 }}>
                  {[
                    { label:'Sent',     value:progress.success_count, color:'#16a34a' },
                    { label:'Failed',   value:progress.failed_count,  color:'#dc2626' },
                    { label:'Skipped',  value:progress.skipped_count, color:'#d97706' },
                    { label:'SMS used', value:progress.sms_used,      color:BRAND },
                  ].map(s => (
                    <div key={s.label} style={{ textAlign:'center', padding:'12px 6px', borderRadius:11, background:'#f8fafc', border:'1px solid #e2e8f0' }}>
                      <div style={{ fontSize:22, fontWeight:700, color:s.color }}>{(s.value||0).toLocaleString()}</div>
                      <div style={{ fontSize:12, color:'#64748b', fontWeight:600 }}>{s.label}</div>
                    </div>
                  ))}
                </div>
                {live && <div style={{ fontSize:12, color:'#64748b', marginTop:12, display:'flex', alignItems:'center', gap:6 }}>
                  <RefreshCw size={12} className="senda-spin"/> Live — refreshing every 2s</div>}
                {progress.last_error && <div style={{ fontSize:12, color:'#dc2626', marginTop:10 }}>Last error: {progress.last_error}</div>}
              </div>
            )}

            {stats && !live && (
              <div className="senda-card" style={{ padding:20 }}>
                <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a', marginBottom:4 }}>Eligible recipients</h3>
                <div style={{ display:'flex', alignItems:'baseline', gap:10, marginBottom:4 }}>
                  <span style={{ fontSize:40, fontWeight:700, color:BRAND, lineHeight:1 }}>{eligibleCount.toLocaleString()}</span>
                  <span style={{ fontSize:13, color:'#64748b' }}>of {stats.total_in_audience.toLocaleString()} in audience</span>
                </div>
                <div style={{ fontSize:12, color:'#64748b', marginBottom:14 }}>
                  Excluded: <b>{stats.excluded_no_phone}</b> with no phone
                  {senderMode !== 'custom' && <>, <b>{stats.excluded_no_sender}</b> with no approved sender ID</>}
                  {segment !== 'all' && <>, <b>{stats.excluded_by_segment}</b> outside “{SEGMENTS.find(s=>s.id===segment)?.label}” (of {stats.with_approved_sender} eligible before this filter)</>}
                  {excludedIds.size > 0 && <>, <b>{excludedIds.size}</b> you removed below</>}.
                  These will <b>not</b> receive the message.
                </div>
                {message.trim() && visibleRecipients[0]?.tenant_name && (
                  <div style={{ marginBottom:14, padding:'10px 12px', borderRadius:10, background:'#f0f9ff', border:'1px solid #e0f2fe' }}>
                    <div style={{ fontSize:12, fontWeight:700, color:'#0369a1', marginBottom:4 }}>
                      Example — as {visibleRecipients[0].tenant_name} will receive it
                    </div>
                    <div style={{ fontSize:12.5, color:'#0f172a', lineHeight:1.55, whiteSpace:'pre-wrap' }}>
                      {message
                        .replace(/\{\{\s*(name|business_name)\s*\}\}/g, visibleRecipients[0].tenant_name)
                        .replace(/\{\s*(name|business_name)\s*\}/g, visibleRecipients[0].tenant_name)}
                    </div>
                  </div>
                )}
                {visibleRecipients.length > 0 && (
                  <input type="search" value={recipientSearch} onChange={e=>setRecipientSearch(e.target.value)}
                    placeholder="Search sender ID, email or name…"
                    style={{ width:'100%', boxSizing:'border-box', marginBottom:8, padding:'8px 12px', fontSize:12.5, border:'1px solid #e2e8f0', borderRadius:10, outline:'none' }}/>
                )}
                {visibleRecipients.length > 0 ? (
                  <div style={{ maxHeight:280, overflowY:'auto', border:'1px solid #e2e8f0', borderRadius:10 }}>
                    <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                      <thead>
                        <tr style={{ position:'sticky', top:0, background:'#f8fafc' }}>
                          <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Recipient</th>
                          <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Phone</th>
                          <th style={{ textAlign:'left', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Sender Name</th>
                          <th style={{ textAlign:'right', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Credits</th>
                          <th style={{ textAlign:'right', padding:'8px 12px', color:'#64748b', fontWeight:700 }}>Used</th>
                          <th style={{ width:36 }}></th>
                        </tr>
                      </thead>
                      <tbody>
                        {searchedRecipients.length === 0 && (
                          <tr><td colSpan={6} style={{ padding:'14px 12px', color:'#64748b', textAlign:'center' }}>No recipient matches “{recipientSearch}”.</td></tr>
                        )}
                        {searchedRecipients.map((r,i) => (
                          <tr key={r.tenant_id || i} style={{ borderTop:'1px solid #f1f5f9' }}>
                            <td style={{ padding:'8px 12px', color:'#0f172a' }}>
                              {r.tenant_name || '—'}
                              {r.email && <div style={{ fontSize:12, color:'#64748b' }}>{r.email}</div>}
                            </td>
                            <td style={{ padding:'8px 12px', color:'#64748b', fontFamily:'monospace' }}>{r.phone_masked}</td>
                            <td style={{ padding:'8px 12px' }}><Pill color={BRAND}>{r.sender_name}</Pill></td>
                            <td style={{ padding:'8px 12px', textAlign:'right', color:'#0f172a' }}>{(r.credits||0).toLocaleString()}</td>
                            <td style={{ padding:'8px 12px', textAlign:'right', color:'#64748b' }}>{(r.used||0).toLocaleString()}</td>
                            <td style={{ padding:'8px 6px', textAlign:'center' }}>
                              <button type="button" title="Remove from this send" onClick={()=>removeRecipient(r.tenant_id)}
                                style={{ background:'none', border:'none', cursor:'pointer', padding:4, borderRadius:6, color:'#64748b', display:'inline-flex' }}
                                onMouseEnter={e=>{e.currentTarget.style.color=RED; e.currentTarget.style.background='#fef2f2';}}
                                onMouseLeave={e=>{e.currentTarget.style.color='#94a3b8'; e.currentTarget.style.background='none';}}>
                                <X size={14} strokeWidth={2.2}/>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : <div style={{ fontSize:12, color:'#64748b' }}>No eligible recipients in this audience.</div>}
                {preview.recipients_truncated && <div style={{ fontSize:12, color:'#64748b', marginTop:8 }}>Showing first {preview.recipients.length} — full list will be messaged.</div>}
              </div>
            )}
          </div>
        </div>
      )}

      {view === 'single' && (
       <>
        <div style={{ display:'grid', gridTemplateColumns:isMobile?'1fr':'minmax(0,1fr) minmax(0,1fr)', gap:18, alignItems:'start' }}>
          <div className="senda-card" style={{ padding:22 }}>
            <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:6 }}>
              <Send size={18} color={BRAND} strokeWidth={2.2}/>
              <h3 style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>Send a direct message</h3>
            </div>
            <div style={{ fontSize:12, color:'#64748b', marginBottom:16 }}>Search a sender name to message its owner, or type any phone number.</div>

            {/* Mode toggle */}
            <div style={{ display:'flex', gap:8, marginBottom:16 }}>
              {[{id:'search',label:'Search sender / user'},{id:'number',label:'Type a number'}].map(m => (
                <button key={m.id} onClick={()=>setSingleMode(m.id)}
                  className="senda-btn senda-btn-sm"
                  style={{ flex:1, height:36, fontWeight:700, fontSize:12.5,
                    background: singleMode===m.id ? BRAND : '#fff', color: singleMode===m.id ? '#fff' : '#475569',
                    border:`1.5px solid ${singleMode===m.id ? BRAND : '#e2e8f0'}` }}>
                  {m.label}
                </button>
              ))}
            </div>

            {singleMode === 'search' ? (
              <div style={{ marginBottom:16 }}>
                <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:8 }}>Search by sender name, business, phone or email</label>
                <div style={{ position:'relative' }}>
                  <Search size={15} color="#94a3b8" style={{ position:'absolute', left:12, top:'50%', transform:'translateY(-50%)' }}/>
                  <input value={senderQuery} onChange={e=>{ setSenderQuery(e.target.value); setSelectedSender(null); }}
                    placeholder="e.g. SENDA, Kuza, 0712…" className="senda-input" style={{ paddingLeft:36 }}/>
                </div>

                {selectedSender ? (
                  <div style={{ marginTop:12, padding:'12px 14px', borderRadius:11, border:`1.5px solid ${BRAND}`, background:`${BRAND}0d` }}>
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10 }}>
                      <div style={{ minWidth:0 }}>
                        <div style={{ fontSize:14, fontWeight:700, color:'#0f172a' }}>{selectedSender.account_name || '—'}</div>
                        <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>
                          <Pill color={BRAND}>{selectedSender.sender_id}</Pill> · {selectedSender.phone_masked || 'no phone'}{selectedSender.owner_email ? ` · ${selectedSender.owner_email}` : ''}
                        </div>
                      </div>
                      <button onClick={()=>setSelectedSender(null)} className="senda-btn senda-btn-sm" style={{ height:30, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569' }}>Change</button>
                    </div>
                    {!selectedSender.has_phone && <div style={{ fontSize:12, color:'#dc2626', marginTop:8 }}>This user has no phone on record — switch to “Type a number”.</div>}
                  </div>
                ) : (senderQuery.trim().length >= 2) && (
                  <div style={{ marginTop:10, border:'1px solid #e2e8f0', borderRadius:11, maxHeight:260, overflowY:'auto' }}>
                    {searchingSenders ? <div style={{ padding:14, fontSize:12, color:'#64748b' }}>Searching…</div>
                     : senderResults.length === 0 ? <div style={{ padding:14, fontSize:12, color:'#64748b' }}>No approved senders match “{senderQuery.trim()}”.</div>
                     : senderResults.map(r => (
                      <button key={r.sender_request_id} onClick={()=>{ setSelectedSender(r); }}
                        style={{ display:'block', width:'100%', textAlign:'left', padding:'10px 14px', border:'none', borderBottom:'1px solid #f1f5f9', background:'#fff', cursor:'pointer' }}>
                        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10 }}>
                          <span style={{ fontSize:13, fontWeight:700, color:'#0f172a' }}>{r.account_name || '—'}</span>
                          <Pill color={BRAND}>{r.sender_id}</Pill>
                        </div>
                        <div style={{ fontSize:12, color:'#64748b', marginTop:3 }}>
                          {r.has_phone ? r.phone_masked : 'no phone'}{r.owner_email ? ` · ${r.owner_email}` : ''}{r.provider ? ` · ${r.provider}` : ''}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ marginBottom:16 }}>
                <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:8 }}>Recipient phone number</label>
                <input value={singlePhone} onChange={e=>setSinglePhone(e.target.value)}
                  placeholder="+255…, 0712…, 0654… — any format" className="senda-input"/>
                <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', margin:'14px 0 8px' }}>Sender name <span style={{ color:'#64748b', fontWeight:500 }}>(optional — defaults to SENDA)</span></label>
                <input value={singleSenderId} onChange={e=>setSingleSenderId(e.target.value)} maxLength={11}
                  placeholder="e.g. SENDA" className="senda-input"/>
              </div>
            )}

            <label style={{ fontSize:12, fontWeight:700, color:'#334155', display:'block', marginBottom:8 }}>Message</label>
            <textarea value={singleMessage} onChange={e=>setSingleMessage(e.target.value)} rows={5}
              placeholder="Type the SMS…" className="senda-input" style={{ height:'auto', padding:'12px 14px', resize:'vertical', lineHeight:1.5 }}/>
            <div style={{ fontSize:12, color:'#64748b', marginTop:6 }}>{singleSeg.len} chars · {singleSeg.segments} SMS segment{singleSeg.segments!==1?'s':''}</div>

            <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={sendSingle} disabled={!canSendSingle}
              style={{ height:42, marginTop:18, width:'100%', fontWeight:700, opacity: canSendSingle ? 1 : .5, cursor: canSendSingle ? 'pointer':'not-allowed' }}>
              <Send size={15} strokeWidth={2.2} style={{ marginRight:6 }}/>{sendingSingle ? 'Sending…' : 'Send message'}
            </button>
          </div>

          <div className="senda-card" style={{ padding:20 }}>
            <h3 style={{ fontSize:14, fontWeight:700, color:'#0f172a', marginBottom:10 }}>How it works</h3>
            <ul style={{ margin:0, paddingLeft:18, fontSize:12.5, color:'#475569', lineHeight:1.7 }}>
              <li><b>Search sender / user</b> — find an approved sender name (or its owner by business, phone or email) and the message goes to that user’s phone, sent under their own approved sender ID.</li>
              <li><b>Type a number</b> — send to any phone in any format (<code style={{ background:'#f1f5f9', padding:'1px 5px', borderRadius:4 }}>+255…</code>, <code style={{ background:'#f1f5f9', padding:'1px 5px', borderRadius:4 }}>07…</code>, <code style={{ background:'#f1f5f9', padding:'1px 5px', borderRadius:4 }}>06…</code>, or bare). The number is normalised automatically.</li>
              <li>Sends are recorded in the audit log under <i>admin_single_send</i>.</li>
            </ul>
          </div>
        </div>

        {/* Direct message history */}
        <div className="senda-card" style={{ padding:0, marginTop:18, overflow:'hidden' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
            <div>
              <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>Direct message history</h3>
              <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>Your most recent direct (single) sends.</div>
            </div>
            <button onClick={loadSingleHistory} disabled={loadingSingleHistory}
              className="senda-btn senda-btn-sm" style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', fontWeight:700 }}>
              {loadingSingleHistory ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
              <thead>
                <tr style={{ background:'#f8fafc' }}>
                  {['Recipient','Sender Used','Message','Status','Date/Time'].map(h => (
                    <th key={h} style={{ textAlign:'left', padding:'10px 16px', color:'#64748b', fontWeight:700, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {loadingSingleHistory && singleHistory.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding:20, color:'#64748b' }}>Loading…</td></tr>
                ) : singleHistory.length === 0 ? (
                  <tr><td colSpan={5} style={{ padding:20, color:'#64748b' }}>No direct messages sent yet.</td></tr>
                ) : singleHistory.map(r => (
                  <tr key={r.id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 16px' }}>
                      <div style={{ color:'#0f172a' }}>{r.tenant_name || '—'}</div>
                      <div style={{ color:'#64748b', fontFamily:'monospace' }}>{r.recipient_phone}</div>
                    </td>
                    <td style={{ padding:'10px 16px' }}><Pill color={BRAND}>{r.sender_id_used || '—'}</Pill></td>
                    <td style={{ padding:'10px 16px', color:'#475569', maxWidth:280 }}>
                      <div style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }} title={r.message_body || ''}>{r.message_body || '—'}</div>
                    </td>
                    <td style={{ padding:'10px 16px' }}>
                      <Pill color={r.status==='sent' ? '#16a34a' : '#dc2626'}>{r.status}</Pill>
                      {r.error_message && <div style={{ color:'#dc2626', fontSize:12, marginTop:3 }}>{r.error_message}</div>}
                    </td>
                    <td style={{ padding:'10px 16px', color:'#64748b', whiteSpace:'nowrap' }}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
       </>
      )}

      {view === 'scheduled' && (() => {
        const repeatOf = (s) => s.frequency === 'once' ? 'Once'
          : s.frequency === 'daily' ? `Daily · ${s.send_time}`
          : `Weekly · ${(s.weekdays||[]).map(d=>['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][d]).join(', ')} · ${s.send_time}`;
        const audienceOf = (s) => `${AUDIENCES.find(a=>a.id===s.audience)?.label || s.audience}${s.partner_name ? ` · ${s.partner_name}` : ''}`;
        return (<>
        <div className="senda-card" style={{ padding:0, overflow:'hidden' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, padding:'16px 20px', borderBottom:'1px solid #e2e8f0', flexWrap:'wrap' }}>
            <div style={{ minWidth:0 }}>
              <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>Scheduled broadcasts</h3>
              <div style={{ fontSize:12, color:'#64748b', marginTop:2 }}>Automatic recurring campaigns. Create one from the Compose tab.</div>
            </div>
            <button className="senda-btn senda-btn-sm" onClick={loadSchedules} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', flexShrink:0 }}>
              <RefreshCw size={13} strokeWidth={2.2} style={{ marginRight:6 }}/>Refresh
            </button>
          </div>
          {loadingSchedules ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>Loading…</div>
           : schedules.length === 0 ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>No schedules yet. Tick “Schedule this broadcast” in Compose to create one.</div>
           : isMobile ? (
            /* Mobile: stacked cards */
            <div style={{ display:'flex', flexDirection:'column', gap:12, padding:16 }}>
              {schedules.map(s => (
                <div key={s.id} style={{ border:'1px solid #e2e8f0', borderRadius:12, padding:14, opacity:s.is_active?1:.7 }}>
                  <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:10, marginBottom:8 }}>
                    <div style={{ fontWeight:700, color:'#0f172a', fontSize:14, minWidth:0, wordBreak:'break-word' }}>{s.name || 'Untitled schedule'}</div>
                    <Pill color={s.is_active ? '#16a34a' : '#94a3b8'}>{s.is_active ? 'Active' : 'Paused'}</Pill>
                  </div>
                  <div style={{ display:'grid', gridTemplateColumns:'auto 1fr', gap:'4px 10px', fontSize:12.5, color:'#475569', marginBottom:10 }}>
                    <span style={{ color:'#64748b' }}>Audience</span><span>{audienceOf(s)}</span>
                    <span style={{ color:'#64748b' }}>Repeat</span><span>{repeatOf(s)}</span>
                    <span style={{ color:'#64748b' }}>Next run</span><span>{s.is_active && s.next_run_at ? new Date(s.next_run_at).toLocaleString() : '—'}</span>
                    <span style={{ color:'#64748b' }}>Runs</span><span>{s.total_runs || 0}</span>
                  </div>
                  <div style={{ fontSize:12.5, color:'#475569', background:'#f8fafc', borderRadius:8, padding:'8px 10px', marginBottom:12, lineHeight:1.5, maxHeight:66, overflow:'hidden' }}>{s.message}</div>
                  <div style={{ display:'flex', gap:8 }}>
                    <button className="senda-btn senda-btn-sm" onClick={()=>openEdit(s)}
                      style={{ flex:1, height:34, border:'1.5px solid #bfdbfe', background:'#fff', color:'#0A5CDB', fontWeight:700 }}>
                      Edit
                    </button>
                    <button className="senda-btn senda-btn-sm" onClick={()=>toggleSchedule(s)}
                      style={{ flex:1, height:34, border:'1.5px solid #e2e8f0', background:'#fff', color:s.is_active ? '#d97706' : '#16a34a', fontWeight:700 }}>
                      {s.is_active ? 'Pause' : 'Resume'}
                    </button>
                    <button className="senda-btn senda-btn-sm" onClick={()=>deleteSchedule(s)}
                      style={{ flex:1, height:34, border:'1.5px solid #fecaca', background:'#fff', color:'#dc2626', fontWeight:700 }}>
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            /* Tablet/desktop: table in a horizontal-scroll wrapper so actions never clip */
            <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', minWidth:860, borderCollapse:'collapse', fontSize:13 }}>
              <thead>
                <tr style={{ background:'#f8fafc' }}>
                  {['Label','Audience','Repeat','Next run','Runs','Status','Message',''].map(h => (
                    <th key={h} style={{ textAlign:'left', padding:'10px 14px', color:'#64748b', fontWeight:700, fontSize:12, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {schedules.map(s => (
                  <tr key={s.id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 14px', color:'#0f172a', fontWeight:600 }}>{s.name || '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#475569' }}>{audienceOf(s)}</td>
                    <td style={{ padding:'10px 14px', color:'#475569' }}>{repeatOf(s)}</td>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{s.is_active && s.next_run_at ? new Date(s.next_run_at).toLocaleString() : '—'}</td>
                    <td style={{ padding:'10px 14px', color:'#475569', fontWeight:700 }}>{s.total_runs || 0}</td>
                    <td style={{ padding:'10px 14px' }}><Pill color={s.is_active ? '#16a34a' : '#94a3b8'}>{s.is_active ? 'Active' : 'Paused'}</Pill></td>
                    <td style={{ padding:'10px 14px', color:'#475569', maxWidth:220, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{s.message}</td>
                    <td style={{ padding:'10px 14px', whiteSpace:'nowrap' }}>
                      <button className="senda-btn senda-btn-sm" onClick={()=>openEdit(s)}
                        style={{ height:30, border:'1.5px solid #bfdbfe', background:'#fff', color:'#0A5CDB', fontWeight:700, marginRight:8 }}>
                        Edit
                      </button>
                      <button className="senda-btn senda-btn-sm" onClick={()=>toggleSchedule(s)}
                        style={{ height:30, border:'1.5px solid #e2e8f0', background:'#fff', color:s.is_active ? '#d97706' : '#16a34a', fontWeight:700, marginRight:8 }}>
                        {s.is_active ? 'Pause' : 'Resume'}
                      </button>
                      <button className="senda-btn senda-btn-sm" onClick={()=>deleteSchedule(s)}
                        style={{ height:30, border:'1.5px solid #fecaca', background:'#fff', color:'#dc2626', fontWeight:700 }}>
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
        {editing && editForm && createPortal((() => {
          const seg = smsSegments(editForm.message);
          const field = { fontSize:12.5, fontWeight:700, color:'#334155', display:'block', marginBottom:7 };
          const freqs = [['once','Once'],['daily','Every day'],['weekly','Every week']];
          return (
          <div onClick={()=>!savingEdit && setEditing(null)} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.5)', zIndex:9999, display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
            <div onClick={e=>e.stopPropagation()} style={{ background:'#fff', borderRadius:12, width:'100%', maxWidth:600, maxHeight:'calc(100vh - 32px)', display:'flex', flexDirection:'column', overflow:'hidden', boxShadow:'0 24px 60px rgba(15,23,42,.35)' }}>
              <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12, padding:'20px 24px 14px', borderBottom:'1px solid #e2e8f0' }}>
                <div style={{ minWidth:0 }}>
                  <h3 style={{ fontSize:18, fontWeight:700, color:'#0f172a', margin:0 }}>Edit scheduled broadcast</h3>
                  <div style={{ fontSize:12.5, color:'#64748b', marginTop:6, display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                    <span>Sends to</span>
                    <span style={{ background:'#eff6ff', color:'#084BB3', borderRadius:99, padding:'3px 11px', fontWeight:700 }}>{audienceOf(editing)}</span>
                    <span style={{ color:'#64748b' }}>· audience is fixed, changes apply from the next run</span>
                  </div>
                </div>
                <button type="button" aria-label="Close" onClick={()=>setEditing(null)} disabled={savingEdit}
                  style={{ border:'none', background:'#f1f5f9', color:'#475569', width:32, height:32, borderRadius:10, cursor:'pointer', fontSize:18, lineHeight:1, flexShrink:0 }}>×</button>
              </div>

              <div style={{ padding:'20px 24px', overflowY:'auto', display:'grid', gap:20 }}>
                <div>
                  <label style={field}>Label <span style={{ color:'#64748b', fontWeight:500 }}>(optional, only you see it)</span></label>
                  <input className="senda-input" value={editForm.name} maxLength={120} onChange={e=>setEditForm(f=>({ ...f, name:e.target.value }))}/>
                </div>

                <div>
                  <label style={field}>Message</label>
                  <textarea className="senda-input" rows={6} value={editForm.message} onChange={e=>setEditForm(f=>({ ...f, message:e.target.value }))}
                    style={{ height:'auto', padding:'12px 14px', resize:'vertical', lineHeight:1.55 }}/>
                  <div style={{ display:'flex', justifyContent:'space-between', gap:10, flexWrap:'wrap', fontSize:12, color:'#64748b', marginTop:6 }}>
                    <span>Use {'{{name}}'} and {'{{business_name}}'} to personalise</span>
                    <span>{seg.len} characters · {seg.segments} SMS segment{seg.segments!==1?'s':''}</span>
                  </div>
                </div>

                <div style={{ background:'#f8fafc', border:'1px solid #e2e8f0', borderRadius:12, padding:16, display:'grid', gap:14 }}>
                  <div style={{ fontSize:13, fontWeight:700, color:'#0f172a' }}>When to send</div>
                  <div style={{ display:'flex', gap:6, background:'#e2e8f0', padding:4, borderRadius:12 }}>
                    {freqs.map(([v, lbl]) => (
                      <button key={v} type="button" onClick={()=>setEditForm(f=>({ ...f, frequency:v }))}
                        style={{ flex:1, height:36, border:'none', borderRadius:9, cursor:'pointer', fontSize:13, fontWeight:700, background:editForm.frequency===v ? '#fff' : 'transparent', color:editForm.frequency===v ? '#084BB3' : '#64748b', boxShadow:editForm.frequency===v ? '0 1px 3px rgba(15,23,42,.15)' : 'none' }}>{lbl}</button>
                    ))}
                  </div>
                  {editForm.frequency === 'weekly' && (
                    <div style={{ display:'flex', gap:6, flexWrap:'wrap' }}>
                      {['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((lbl, d) => {
                        const on = editForm.weekdays.includes(d);
                        return (
                          <button key={d} type="button" onClick={()=>setEditForm(f=>({ ...f, weekdays: on ? f.weekdays.filter(x=>x!==d) : [...f.weekdays, d].sort() }))}
                            style={{ flex:'1 1 56px', height:36, borderRadius:10, border:'1.5px solid '+(on ? '#0A5CDB' : '#dbe2ec'), background:on ? '#0A5CDB' : '#fff', color:on ? '#fff' : '#475569', fontSize:12.5, fontWeight:700, cursor:'pointer' }}>{lbl}</button>
                        );
                      })}
                    </div>
                  )}
                  <div style={{ display:'flex', alignItems:'center', gap:12 }}>
                    <label style={{ ...field, marginBottom:0 }}>At</label>
                    <input className="senda-input" type="time" value={editForm.send_time} onChange={e=>setEditForm(f=>({ ...f, send_time:e.target.value }))} style={{ maxWidth:170 }}/>
                  </div>
                </div>

                <label style={{ display:'flex', alignItems:'center', gap:10, fontSize:13.5, color:'#334155', cursor:'pointer' }}>
                  <input type="checkbox" checked={editForm.skip_already_sent} onChange={e=>setEditForm(f=>({ ...f, skip_already_sent:e.target.checked }))} style={{ width:18, height:18 }}/>
                  Skip people who already received this message
                </label>
              </div>

              <div style={{ display:'flex', gap:10, justifyContent:'flex-end', padding:'14px 24px', borderTop:'1px solid #e2e8f0', background:'#fff' }}>
                <button className="senda-btn senda-btn-sm" disabled={savingEdit} onClick={()=>setEditing(null)} style={{ height:40, padding:'0 20px', border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569', fontWeight:700 }}>Cancel</button>
                <button className="senda-btn senda-btn-primary senda-btn-sm" disabled={savingEdit} onClick={saveEdit} style={{ height:40, padding:'0 24px', fontWeight:700 }}>{savingEdit ? 'Saving…' : 'Save changes'}</button>
              </div>
            </div>
          </div>
          );
        })(), document.body)}
        </>);})()}

      {view === 'history' && (
        <div className="senda-card" style={{ padding:0, overflow:'hidden' }}>
          <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
            <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>Broadcast history</h3>
            <button className="senda-btn senda-btn-sm" onClick={loadHistory} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569' }}>
              <RefreshCw size={13} strokeWidth={2.2} style={{ marginRight:6 }}/>Refresh
            </button>
          </div>
          {loadingHistory ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>Loading…</div>
           : history.length === 0 ? <div style={{ padding:24, color:'#64748b', fontSize:13 }}>No broadcasts yet.</div>
           : (
            <div style={{ overflowX:'auto' }}>
            <table style={{ width:'100%', minWidth:820, borderCollapse:'collapse', fontSize:13 }}>
              <thead>
                <tr style={{ background:'#f8fafc' }}>
                  {['Date','Audience','Target','Status','Sent','Failed','SMS used','Message',''].map(h => (
                    <th key={h} style={{ textAlign:'left', padding:'10px 14px', color:'#64748b', fontWeight:700, fontSize:12, whiteSpace:'nowrap' }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {history.map(b => (
                  <tr key={b.broadcast_id} style={{ borderTop:'1px solid #f1f5f9' }}>
                    <td style={{ padding:'10px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{b.created_at ? new Date(b.created_at).toLocaleString() : '—'}</td>
                    <td style={{ padding:'10px 14px' }}>{AUDIENCES.find(a=>a.id===b.audience)?.label || b.audience}</td>
                    <td style={{ padding:'10px 14px', color:'#475569' }}>{b.partner_name || (b.audience==='direct_users' ? '—' : '')}</td>
                    <td style={{ padding:'10px 14px' }}><Pill color={statusColor(b.status)}>{b.status}</Pill></td>
                    <td style={{ padding:'10px 14px', color:'#16a34a', fontWeight:700 }}>{b.success_count}</td>
                    <td style={{ padding:'10px 14px', color:'#dc2626', fontWeight:700 }}>{b.failed_count}</td>
                    <td style={{ padding:'10px 14px', color:BRAND, fontWeight:700 }}>{(b.sms_used||0).toLocaleString()}</td>
                    <td style={{ padding:'10px 14px', color:'#475569', maxWidth:240, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{b.message}</td>
                    <td style={{ padding:'10px 14px' }}>
                      <button className="senda-btn senda-btn-sm" onClick={()=>loadLogs(b)} style={{ height:30, border:'1.5px solid #e2e8f0', background:'#fff', color:BRAND, fontWeight:700 }}>Audit log</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          )}
        </div>
      )}

      {/* Confirm dialog */}
      {confirmOpen && stats && createPortal(
        <div onClick={()=>setConfirmOpen(false)} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:16 }}>
          <div onClick={e=>e.stopPropagation()} className="senda-card" style={{ padding:24, maxWidth:420, width:'100%' }}>
            <h3 style={{ fontSize:17, fontWeight:700, color:'#0f172a', marginBottom:10 }}>Send broadcast?</h3>
            <p style={{ fontSize:13, color:'#475569', lineHeight:1.6 }}>
              This will message <b>{eligibleCount.toLocaleString()}</b> recipient{eligibleCount!==1?'s':''}
              {audience === 'partners' && preview?.partner_name ? <> from partner <b>{preview.partner_name}</b></> : ' (direct users)'}
              {senderMode === 'custom'
                ? <>, all under the shared sender <b>{preview?.shared_sender_id || customSenderId || 'SENDA'}</b>.</>
                : <>, each under their own approved sender name.</>}
              {stats.excluded_no_sender>0 && <> <b>{stats.excluded_no_sender}</b> without an approved sender ID will be skipped.</>}
              {excludedIds.size>0 && <> <b>{excludedIds.size}</b> you removed will be skipped.</>}
            </p>
            <div style={{ display:'flex', gap:10, marginTop:20, justifyContent:'flex-end' }}>
              <button className="senda-btn senda-btn-sm" onClick={()=>setConfirmOpen(false)} style={{ height:38, border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569' }}>Cancel</button>
              <button className="senda-btn senda-btn-primary senda-btn-sm" onClick={doSend} style={{ height:38, fontWeight:700 }}>Send now</button>
            </div>
          </div>
        </div>, document.body)}

      {/* Audit log drawer */}
      {logs && createPortal(
        <div onClick={()=>setLogs(null)} style={{ position:'fixed', inset:0, background:'rgba(15,23,42,.45)', display:'flex', justifyContent:'flex-end', zIndex:1000 }}>
          <div onClick={e=>e.stopPropagation()} style={{ width:'min(720px,100%)', height:'100%', background:'#fff', display:'flex', flexDirection:'column' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:'1px solid #e2e8f0' }}>
              <div>
                <h3 style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>Audit log</h3>
                <div style={{ fontSize:12, color:'#64748b', fontFamily:'monospace' }}>{logs.broadcast.broadcast_id}</div>
              </div>
              <button className="senda-btn senda-btn-sm" onClick={()=>setLogs(null)} style={{ height:32, border:'1.5px solid #e2e8f0', background:'#fff' }}><X size={16}/></button>
            </div>

            {/* Summary + filter + bulk resend toolbar */}
            {logs.summary && (
              <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, flexWrap:'wrap', padding:'12px 20px', borderBottom:'1px solid #e2e8f0', background:'#f8fafc' }}>
                <div style={{ display:'flex', gap:8 }}>
                  {[
                    { id:'all',    label:`All ${logs.summary.total}`,        color:'#475569' },
                    { id:'sent',   label:`Sent ${logs.summary.sent}`,        color:'#16a34a' },
                    { id:'failed', label:`Failed ${logs.summary.failed}`,    color:'#dc2626' },
                  ].map(f => (
                    <button key={f.id} onClick={()=>loadLogs(logs.broadcast, f.id)} disabled={loadingLogs}
                      className="senda-btn senda-btn-sm"
                      style={{ height:30, padding:'0 12px', fontWeight:700, fontSize:12,
                        background: logsFilter===f.id ? f.color : '#fff',
                        color: logsFilter===f.id ? '#fff' : f.color,
                        border:`1.5px solid ${logsFilter===f.id ? f.color : '#e2e8f0'}` }}>
                      {f.label}
                    </button>
                  ))}
                </div>
                {(() => {
                  const loadedFailed = logs.rows.filter(r => r.delivery_status === 'failed').length;
                  if (loadedFailed === 0) return null;
                  return (
                    <button onClick={resendAllFailed} disabled={resendingAll || loadingLogs}
                      className="senda-btn senda-btn-sm"
                      style={{ height:30, padding:'0 14px', fontWeight:700, fontSize:12,
                        background: BRAND, color:'#fff', border:`1.5px solid ${BRAND}`,
                        opacity: (resendingAll || loadingLogs) ? .6 : 1,
                        cursor: (resendingAll || loadingLogs) ? 'default' : 'pointer' }}>
                      {resendingAll ? 'Resending all…' : `Resend all failed (${loadedFailed})`}
                    </button>
                  );
                })()}
              </div>
            )}

            <div style={{ flex:1, overflowY:'auto' }}>
              {loadingLogs && <div style={{ padding:14, fontSize:12, color:'#64748b' }}>Loading…</div>}
              <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12 }}>
                <thead>
                  <tr style={{ position:'sticky', top:0, background:'#f8fafc' }}>
                    {['Recipient','Sender Used','Status','Date/Time'].map(h => (
                      <th key={h} style={{ textAlign:'left', padding:'8px 14px', color:'#64748b', fontWeight:700 }}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {logs.rows.length === 0 ? (
                    <tr><td colSpan={4} style={{ padding:20, color:'#64748b' }}>No sends recorded yet.</td></tr>
                  ) : logs.rows.map((r,i) => (
                    <tr key={i} style={{ borderTop:'1px solid #f1f5f9' }}>
                      <td style={{ padding:'8px 14px' }}>
                        <div style={{ color:'#0f172a' }}>{r.tenant_name || '—'}</div>
                        <div style={{ color:'#64748b', fontFamily:'monospace' }}>{r.recipient_phone}</div>
                      </td>
                      <td style={{ padding:'8px 14px' }}><Pill color={BRAND}>{r.sender_name_used}</Pill></td>
                      <td style={{ padding:'8px 14px' }}>
                        <Pill color={r.delivery_status==='sent' ? '#16a34a' : '#dc2626'}>{r.delivery_status}</Pill>
                        {r.error_message && <div style={{ color:'#dc2626', fontSize:12, marginTop:3 }}>{r.error_message}</div>}
                        {r.delivery_status === 'failed' && (() => {
                          const key = `${i}`;
                          const sending = resending[key] === 'sending';
                          const hasValidPhone = /^255[67]\d{8}$/.test((r.recipient_phone || '').replace(/\D/g, ''));
                          return (
                            <div style={{ display:'flex', alignItems:'center', gap:6, marginTop:6, flexWrap:'wrap' }}>
                              <input
                                type="tel"
                                value={editPhone[key] ?? (hasValidPhone ? '' : (r.recipient_phone || ''))}
                                onChange={e=>setEditPhone(s=>({ ...s, [key]: e.target.value }))}
                                placeholder="2556XXXXXXXX"
                                disabled={sending}
                                title="Add or fix this recipient's number, then resend"
                                style={{ height:26, width:140, padding:'0 8px', fontSize:12, fontFamily:'monospace',
                                  border:'1.5px solid #e2e8f0', borderRadius:6, color:'#0f172a' }} />
                              <button
                                onClick={()=>resendRow(r, key)}
                                disabled={sending}
                                className="senda-btn senda-btn-sm"
                                style={{ height:26, padding:'0 12px', fontWeight:700,
                                  border:`1.5px solid ${BRAND}`, background:'#fff', color:BRAND,
                                  cursor: sending ? 'default' : 'pointer', opacity: sending ? .6 : 1 }}>
                                {sending ? 'Resending…' : (hasValidPhone ? 'Resend' : 'Save & resend')}
                              </button>
                            </div>
                          );
                        })()}
                      </td>
                      <td style={{ padding:'8px 14px', color:'#64748b', whiteSpace:'nowrap' }}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>, document.body)}
    </div>
  );
}

export default BroadcastTab;
