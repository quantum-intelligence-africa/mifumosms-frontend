import React, { useCallback, useEffect, useState } from 'react';
import { adminFetch, AppContext, BRAND, fmtDate } from '../core';

// ─── WhatsApp verification codes (mifumosms_backend / wa_campaigns.WAPlatformSettings) ─────
// Where a SENDA super admin decides whether sign-up / password-reset codes are delivered over WhatsApp
// (falling back to SMS when WhatsApp cannot deliver). Nothing is read from the server's .env file.
// The codes are still generated and checked by the existing verification; this only picks the channel.
export function WaOtpTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [form, setForm]       = useState({ enabled:false, template_name:'', template_language:'en', phone_number_id:'' });
  const [info, setInfo]       = useState({ active:false, has_credential:false, saved:false, updated_at:null, numbers:[] });
  const [templates, setTemplates] = useState([]);
  const [tplState, setTplState]   = useState({ loading:false, error:null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [error, setError]     = useState(null);

  const apply = (d) => {
    setForm({ enabled:!!d.enabled, template_name:d.template_name||'', template_language:d.template_language||'en', phone_number_id:d.phone_number_id||(d.numbers?.[0]?.phone_number_id)||'' });
    setInfo({ active:!!d.active, has_credential:!!d.has_credential, saved:!!d.saved, updated_at:d.updated_at, numbers:d.numbers||[] });
  };

  // The templates are read live from WhatsApp for the chosen number, so nothing is typed from memory.
  const loadTemplates = useCallback((pid) => {
    if (!pid) { setTemplates([]); return; }
    setTplState({ loading:true, error:null });
    adminFetch(`/wa-otp-settings/templates?phone_number_id=${encodeURIComponent(pid)}`, {}, onLogout)
      .then(res => {
        if (res.success) { setTemplates(res.data || []); setTplState({ loading:false, error:null }); }
        else { setTemplates([]); setTplState({ loading:false, error:res.error?.message || 'Could not load the templates.' }); }
      })
      .catch(e => { setTemplates([]); setTplState({ loading:false, error:e.message }); });
  }, [onLogout]);

  useEffect(() => {
    adminFetch('/wa-otp-settings', {}, onLogout)
      .then(res => { if (res.success) apply(res.data); else setError(res.error?.message || 'Failed to load the settings.'); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { if (!loading) loadTemplates(form.phone_number_id); }, [loading, form.phone_number_id, loadTemplates]);

  const save = () => {
    setSaving(true);
    adminFetch('/wa-otp-settings', { method:'PUT', body: JSON.stringify(form) }, onLogout)
      .then(res => {
        if (res.success) { apply(res.data); showToast?.('WhatsApp verification settings saved.', 'success'); }
        else showToast?.(res.error?.message || 'Failed to save the settings.', 'error');
      })
      .catch(() => showToast?.('Failed to save the settings.', 'error'))
      .finally(() => setSaving(false));
  };

  const label = { fontSize:12.5, fontWeight:600, color:'#334155', display:'block', marginBottom:6 };
  const input = { width:'100%', height:42, padding:'0 12px', border:'1px solid #d9e0ea', borderRadius:6, fontSize:13, boxSizing:'border-box', background:'#fff', color:'#0f172a', outline:'none' };
  const hint  = { fontSize:12, color:'#64748b', margin:'6px 0 0', lineHeight:1.5 };
  const chosen = `${form.template_name}|${form.template_language}`;
  const inList = templates.some(t => `${t.name}|${t.language}` === chosen);
  const blocked = saving || (form.enabled && !inList);
  const status = info.active && info.has_credential ? ['Live', '#E9F5EE', '#14743B']
    : info.active ? ['On, but no WhatsApp number found', '#FCF3E3', '#92400e'] : ['Off', '#f1f5f9', '#475569'];
  const card = { background:'#fff', border:'1px solid #e2e8f0', borderRadius:6, padding:'16px' };
  const step = (n) => <span style={{display:'inline-flex',alignItems:'center',justifyContent:'center',width:22,height:22,borderRadius:99,background:'#F3F7FD',color:'#084BB3',fontSize:12,fontWeight:600,marginRight:8}}>{n}</span>;
  const picked = templates.find(t=>`${t.name}|${t.language}`===chosen);

  return (
    <div style={{maxWidth:900}}>
      {error ? (
        <div style={{fontSize:13,color:'#B3261E',background:'#FDF5F4',border:'1px solid #fecaca',borderRadius:6,padding:'7px 12px'}}>{error}</div>
      ) : loading ? (
        <div style={{padding:12,textAlign:'center',color:'#64748b',fontSize:13}}>Loading…</div>
      ) : (
        <div style={{display:'grid',gap:16}}>
          <div style={{...card,display:'flex',alignItems:'center',justifyContent:'space-between',gap:16}}>
            <div>
              <div style={{display:'flex',alignItems:'center',gap:10}}>
                <span style={{fontSize:14,fontWeight:600,color:'#0f172a'}}>Deliver codes over WhatsApp</span>
                <span style={{padding:'1px 7px',borderRadius:4,fontSize:12,fontWeight:600,background:status[1],color:status[2]}}>{status[0]}</span>
              </div>
              <div style={{fontSize:12.5,color:'#64748b',marginTop:4}}>Turn it on, choose the number and the template below, then press Save.</div>
            </div>
            <button type="button" role="switch" aria-checked={!!form.enabled} aria-label="Deliver codes over WhatsApp" onClick={()=>setForm(f=>({...f,enabled:!f.enabled}))}
              style={{position:'relative',width:50,height:28,borderRadius:99,border:'none',cursor:'pointer',flexShrink:0,transition:'background .15s',background:form.enabled?'#1B7F45':'#cbd5e1'}}>
              <span style={{position:'absolute',top:3,left:form.enabled?25:3,width:22,height:22,borderRadius:99,background:'#fff',transition:'left .15s'}} />
            </button>
          </div>

          {info.numbers.length === 0 ? (
            <div style={{fontSize:13,color:'#92400e',background:'#FDF8EE',border:'1px solid #fde68a',borderRadius:6,padding:'8px 12px'}}>
              No active platform WhatsApp number is saved yet. Add one under <b>WhatsApp Credentials</b> (Phone Number ID, access token and WABA ID), then come back.
            </div>
          ) : (
            <div style={{...card,display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(300px,100%),1fr))',gap:16,alignItems:'start'}}>
              <div>
                <label style={label} htmlFor="wa-otp-pid">{step(1)}Send from this WhatsApp number</label>
                <select id="wa-otp-pid" style={input} value={form.phone_number_id}
                  onChange={e=>setForm(f=>({...f,phone_number_id:e.target.value,template_name:'',template_language:'en'}))}>
                  {info.numbers.map(n => <option key={n.phone_number_id} value={n.phone_number_id}>{n.label}{n.display_phone_number ? ` · ${n.display_phone_number}` : ''}</option>)}
                </select>
                <p style={hint}>Codes are sent from this number.</p>
              </div>
              <div>
                <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8}}>
                  <label style={label} htmlFor="wa-otp-tpl">{step(2)}Approved template</label>
                  <button type="button" onClick={()=>loadTemplates(form.phone_number_id)} disabled={tplState.loading}
                    style={{height:28,padding:'0 12px',borderRadius:6,border:'1px solid #d9e0ea',background:'#fff',color:'#334155',fontSize:12,fontWeight:600,cursor:'pointer',marginBottom:6}}>{tplState.loading ? 'Loading…' : 'Refresh'}</button>
                </div>
                <select id="wa-otp-tpl" style={input} value={inList ? chosen : ''} disabled={tplState.loading || templates.length===0}
                  onChange={e=>{ const [name, language] = e.target.value.split('|'); setForm(f=>({...f,template_name:name||'',template_language:language||'en'})); }}>
                  <option value="">{tplState.loading ? 'Loading templates…' : templates.length ? 'Choose a template…' : 'No approved templates found'}</option>
                  {templates.map(t => <option key={`${t.name}|${t.language}`} value={`${t.name}|${t.language}`}>{t.name} ({t.language}){t.has_copy_button ? ' · copy-code button' : ''}</option>)}
                </select>
                {picked && <p style={hint}>{({AUTHENTICATION:'Authentication',UTILITY:'Utility',MARKETING:'Marketing'})[picked.category] || picked.category} template · {picked.language}{picked.has_copy_button ? ' · with copy-code button' : ''}</p>}
                {tplState.error && <p style={{...hint,color:'#B3261E'}}>{tplState.error}</p>}
                {!tplState.error && !tplState.loading && templates.length===0 && <p style={hint}>No approved template was found on this number's WhatsApp Business Account. Check that the WABA ID under WhatsApp Credentials is the account that owns the template.</p>}
                {form.template_name && !inList && !tplState.loading && !tplState.error && <p style={{...hint,color:'#92400e'}}>The saved template "{form.template_name}" ({form.template_language}) is no longer in the approved list. Choose another.</p>}
                {picked && picked.category !== 'AUTHENTICATION' && <p style={{...hint,color:'#92400e'}}>WhatsApp designs <b>Authentication</b> templates for codes. This one is not, so it works only if its body takes the code as {'{{1}}'}.</p>}
              </div>
            </div>
          )}

          <div style={{display:'flex',alignItems:'center',gap:12,flexWrap:'wrap'}}>
            <button type="button" onClick={save} disabled={blocked}
              style={{height:32,padding:'0 14px',borderRadius:6,border:'none',background:BRAND,color:'#fff',fontSize:13,fontWeight:600,cursor:blocked?'not-allowed':'pointer',opacity:blocked?.5:1}}>{saving ? 'Saving…' : 'Save settings'}</button>
            {form.enabled && !inList && <span style={{fontSize:12.5,color:'#92400e'}}>Choose a template to turn this on.</span>}
            {info.updated_at && <span style={{fontSize:12.5,color:'#64748b'}}>Last saved {fmtDate(info.updated_at)}</span>}
          </div>
        </div>
      )}
    </div>
  );
}

export default WaOtpTab;
