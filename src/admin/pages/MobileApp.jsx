import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, adminFetch } from '../core';

// ─── Mobile App (mifumosms_backend / senda_admin.MobileAppConfig) ─────────────
// One place to control what the SENDA mobile app does when it opens: nothing,
// an optional "update available" prompt, a blocking "update required" screen,
// or the maintenance screen. The app only ever opens the store listing saved
// here; it never installs anything by itself.
export function MobileAppTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const EMPTY = { maintenance_active:false, maintenance_title:'', maintenance_message:'',
    android_latest_version:'', android_latest_build:0, android_min_build:0, android_store_url:'',
    ios_latest_version:'', ios_min_version:'', ios_store_url:'', release_notes:'' };
  const [form, setForm]       = useState(EMPTY);
  const [info, setInfo]       = useState({ maintenance_active:false, updated_at:null, updated_by:null });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [toggling, setToggling] = useState(false);
  const [error, setError]     = useState(null);
  const [fieldError, setFieldError] = useState({ field:null, message:null });

  const apply = (d) => {
    setForm(Object.fromEntries(Object.keys(EMPTY).map(k => [k, d[k] ?? EMPTY[k]])));
    setInfo({ maintenance_active:!!d.maintenance_active, updated_at:d.updated_at, updated_by:d.updated_by });
  };

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    adminFetch('/mobile-app-config', {}, onLogout)
      .then(res => { if (res.success) apply(res.data || {}); else setError(res.error?.message || 'Failed to load the mobile app settings.'); })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const set = (k, v) => { setForm(f => ({ ...f, [k]: v })); setFieldError({ field:null, message:null }); };
  const buildValue = (v) => (v === '' ? 0 : Math.max(0, parseInt(v, 10) || 0));

  const put = (body) => adminFetch('/mobile-app-config', { method:'PUT', body: JSON.stringify(body) }, onLogout);

  const toggleMaintenance = () => {
    const next = !info.maintenance_active;
    if (next && !window.confirm('Turn maintenance mode ON?\n\nEveryone who opens the SENDA mobile app will see the maintenance screen and cannot use the app until you turn this off. Calls already in progress are not cut.')) return;
    setToggling(true);
    put({ maintenance_active: next, maintenance_title: form.maintenance_title, maintenance_message: form.maintenance_message })
      .then(res => {
        if (res.success) { apply({ ...form, ...res.data }); showToast?.(next ? 'Maintenance mode is ON. The mobile app is locked.' : 'Maintenance mode is off. The mobile app is open again.', 'success'); }
        else showToast?.(res.error?.message || 'Failed to change maintenance mode.', 'error');
      })
      .catch(() => showToast?.('Failed to change maintenance mode.', 'error'))
      .finally(() => setToggling(false));
  };

  const save = () => {
    setSaving(true); setFieldError({ field:null, message:null });
    const { maintenance_active, ...rest } = form;   // the switch above is the only thing that changes maintenance on/off
    put({ ...rest, android_latest_build: buildValue(form.android_latest_build), android_min_build: buildValue(form.android_min_build) })
      .then(res => {
        if (res.success) { apply(res.data); showToast?.('Mobile app settings saved.', 'success'); }
        else { setFieldError({ field: res.error?.field || null, message: res.error?.message || 'Failed to save.' }); showToast?.(res.error?.message || 'Failed to save.', 'error'); }
      })
      .catch(() => showToast?.('Failed to save.', 'error'))
      .finally(() => setSaving(false));
  };

  const card  = { background:'#fff', border:'1px solid #e2e8f0', borderRadius:12, padding:18, marginBottom:16 };
  const label = { display:'block', fontSize:12, fontWeight:600, color:'#334155', marginBottom:5 };
  const hint  = { fontSize:11.5, color:'#64748b', marginTop:4, lineHeight:1.45 };
  const input = (k) => ({ width:'100%', boxSizing:'border-box', padding:'8px 10px', fontSize:13, borderRadius:8, outline:'none',
    border:`1px solid ${fieldError.field===k ? '#f87171' : '#cbd5e1'}`, background:'#fff', color:'#0f172a' });
  const err = (k) => fieldError.field===k ? <div style={{fontSize:11.5,color:'#b91c1c',marginTop:4}}>{fieldError.message}</div> : null;
  const on = info.maintenance_active;
  const latest = buildValue(form.android_latest_build), minimum = buildValue(form.android_min_build);

  if (loading) return <div style={{padding:24,color:'#64748b',fontSize:13}}>Loading…</div>;
  if (error) return (
    <div style={{padding:24,maxWidth:720}}>
      <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>{error}</div>
    </div>
  );

  return (
    <div style={{padding:24,maxWidth:720}}>
      <div style={{marginBottom:18}}>
        <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Mobile App</h2>
        <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>
          Controls what the SENDA mobile app shows when it opens. The app checks this at launch; changes reach phones within moments, without a new build.
          {info.updated_at ? ` Last changed ${new Date(info.updated_at).toLocaleString()}${info.updated_by ? ` by ${info.updated_by}` : ''}.` : ''}
        </p>
      </div>

      {/* Maintenance */}
      <div style={{...card, borderColor: on ? '#fca5a5' : '#e2e8f0', background: on ? '#fef2f2' : '#fff'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16}}>
          <div>
            <div style={{fontSize:14,fontWeight:700,color:'#0f172a'}}>Maintenance mode</div>
            <div style={{fontSize:12.5,color: on ? '#b91c1c' : '#64748b',marginTop:3}}>
              {on ? 'ON — everyone who opens the app sees the maintenance screen and cannot use it.' : 'Off — the app opens normally.'}
            </div>
          </div>
          <button onClick={toggleMaintenance} disabled={toggling}
            style={{flexShrink:0,padding:'8px 16px',borderRadius:99,border:'none',cursor:toggling?'default':'pointer',fontSize:12.5,fontWeight:700,
              opacity:toggling?.6:1, background:on?'#16a34a':'#dc2626', color:'#fff'}}>
            {toggling ? 'Saving…' : on ? 'Turn off — reopen the app' : 'Turn on maintenance'}
          </button>
        </div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12,marginTop:14}}>
          <div>
            <label style={label}>Screen title (optional)</label>
            <input style={input('maintenance_title')} maxLength={80} value={form.maintenance_title} placeholder="Please wait a moment"
              onChange={e=>set('maintenance_title', e.target.value)}/>
            {err('maintenance_title')}
          </div>
          <div>
            <label style={label}>Message (optional)</label>
            <input style={input('maintenance_message')} maxLength={300} value={form.maintenance_message} placeholder="App maintenance in progress"
              onChange={e=>set('maintenance_message', e.target.value)}/>
            {err('maintenance_message')}
          </div>
        </div>
        <div style={hint}>Left empty, the app shows its own wording in the person's language (English or Kiswahili). The text is sent together with the switch, or with "Save" below.</div>
      </div>

      {/* Android */}
      <div style={card}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a',marginBottom:12}}>Android updates</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:12}}>
          <div>
            <label style={label}>Latest version name</label>
            <input style={input('android_latest_version')} value={form.android_latest_version} placeholder="1.0.47" onChange={e=>set('android_latest_version', e.target.value)}/>
            {err('android_latest_version')}
          </div>
          <div>
            <label style={label}>Latest build (versionCode)</label>
            <input type="number" min={0} style={input('android_latest_build')} value={form.android_latest_build} onChange={e=>set('android_latest_build', e.target.value)}/>
            {err('android_latest_build')}
          </div>
          <div>
            <label style={label}>Minimum build allowed</label>
            <input type="number" min={0} style={input('android_min_build')} value={form.android_min_build} onChange={e=>set('android_min_build', e.target.value)}/>
            {err('android_min_build')}
          </div>
        </div>
        <div style={hint}>
          {latest === 0 ? 'Latest build 0 = nobody is asked to update.' : `Builds below ${latest} see an optional "Update available" prompt they can close.`}{' '}
          {minimum === 0 ? 'Minimum 0 = nobody is forced.' : `Builds below ${minimum} are blocked until they update.`}{' '}
          Only enter a build once it is actually live on Google Play for everyone, or people will be sent to a store page that has nothing new.
        </div>
        <div style={{marginTop:12}}>
          <label style={label}>Google Play link</label>
          <input style={input('android_store_url')} value={form.android_store_url} placeholder="https://play.google.com/store/apps/details?id=…" onChange={e=>set('android_store_url', e.target.value)}/>
          {err('android_store_url')}
        </div>
        <div style={{marginTop:12}}>
          <label style={label}>What is new (optional, shown on the update prompt)</label>
          <input style={input('release_notes')} maxLength={500} value={form.release_notes} placeholder="Faster calls and bug fixes" onChange={e=>set('release_notes', e.target.value)}/>
          {err('release_notes')}
        </div>
      </div>

      {/* iOS */}
      <div style={card}>
        <div style={{fontSize:14,fontWeight:700,color:'#0f172a',marginBottom:4}}>iPhone updates</div>
        <div style={{...hint, marginTop:0, marginBottom:12}}>Leave empty until the app is on the App Store. iPhone versions are compared by version name.</div>
        <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:12}}>
          <div>
            <label style={label}>Latest version</label>
            <input style={input('ios_latest_version')} value={form.ios_latest_version} placeholder="1.0.47" onChange={e=>set('ios_latest_version', e.target.value)}/>
            {err('ios_latest_version')}
          </div>
          <div>
            <label style={label}>Minimum version allowed</label>
            <input style={input('ios_min_version')} value={form.ios_min_version} placeholder="empty = nobody is forced" onChange={e=>set('ios_min_version', e.target.value)}/>
            {err('ios_min_version')}
          </div>
        </div>
        <div style={{marginTop:12}}>
          <label style={label}>App Store link</label>
          <input style={input('ios_store_url')} value={form.ios_store_url} placeholder="https://apps.apple.com/app/…" onChange={e=>set('ios_store_url', e.target.value)}/>
          {err('ios_store_url')}
        </div>
      </div>

      {fieldError.message && !fieldError.field ? (
        <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px',marginBottom:12}}>{fieldError.message}</div>
      ) : null}
      <button onClick={save} disabled={saving}
        style={{padding:'9px 20px',borderRadius:8,border:'none',cursor:saving?'default':'pointer',fontSize:13,fontWeight:700,background:'#2563eb',color:'#fff',opacity:saving?.6:1}}>
        {saving ? 'Saving…' : 'Save'}
      </button>
      <span style={{fontSize:11.5,color:'#64748b',marginLeft:12}}>Only app builds that include the launch check respond to this. Older installed builds are not affected.</span>
    </div>
  );
}

export default MobileAppTab;
