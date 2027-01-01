import React, { useEffect, useState } from 'react';
import { AppContext, BRAND, RED, adminFetch, smsSegments } from '../core';

// ─── Sender Approval SMS Settings ──────────────────────────────────────────────
// Controls whether the approval SMS is sent when a sender name is approved AND the
// message text used — independently for direct users and partner clients.
// Backed by /api/admin/v1/sender-approval-notifications (GET + /update PATCH).
const SMS_PLACEHOLDERS = ['{sender_name}', '{name}'];

function renderSmsPreview(template) {
  return (template || '')
    .replace(/\{sender_name\}/g, 'ACME')
    .replace(/\{name\}/g, 'Asha');
}

function SenderApprovalSmsSettings() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [settings, setSettings] = useState({
    notify_direct_users: true, notify_partner_clients: true,
    direct_users_message: '', partner_clients_message: '',
    defaults: {}, placeholders: SMS_PLACEHOLDERS,
  });
  const [drafts, setDrafts]     = useState({ direct_users_message: '', partner_clients_message: '' });
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [savingKey, setSavingKey] = useState(null); // toggle currently saving
  const [savingMsg, setSavingMsg] = useState(null); // message currently saving

  const applyServer = (data) => {
    setSettings(data || {});
    setDrafts({
      direct_users_message: (data && data.direct_users_message) || '',
      partner_clients_message: (data && data.partner_clients_message) || '',
    });
  };

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    adminFetch('/api/admin/v1/sender-approval-notifications', {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (res.success) applyServer(res.data);
        else setError(res.error?.message || 'Failed to load settings.');
      })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onLogout]);

  const patch = async (payload) => {
    return adminFetch('/api/admin/v1/sender-approval-notifications/update', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }, onLogout);
  };

  const toggle = async (key) => {
    if (savingKey) return;
    const next = !settings[key];
    setSavingKey(key);
    setSettings(prev => ({ ...prev, [key]: next })); // optimistic
    try {
      const res = await patch({ [key]: next });
      if (res.success) { applyServer(res.data); showToast('Approval SMS setting updated.', 'success'); }
      else { setSettings(prev => ({ ...prev, [key]: !next })); showToast(res.error?.message || 'Failed to update setting.', 'error'); }
    } catch (e) {
      setSettings(prev => ({ ...prev, [key]: !next }));
      showToast('Network error while updating.', 'error');
    } finally { setSavingKey(null); }
  };

  const saveMessage = async (msgKey, valueOverride) => {
    if (savingMsg) return;
    const value = (valueOverride !== undefined ? valueOverride : drafts[msgKey]).trim();
    if (!value) { showToast('Message cannot be empty.', 'error'); return; }
    setSavingMsg(msgKey);
    try {
      const res = await patch({ [msgKey]: value });
      if (res.success) { applyServer(res.data); showToast('Message saved.', 'success'); }
      else { showToast(res.error?.message || 'Failed to save message.', 'error'); }
    } catch (e) {
      showToast('Network error while saving.', 'error');
    } finally { setSavingMsg(null); }
  };

  const resetMessage = (msgKey) => {
    const def = (settings.defaults && settings.defaults[msgKey]) || '';
    if (!def) { showToast('No default available.', 'error'); return; }
    setDrafts(prev => ({ ...prev, [msgKey]: def }));
    saveMessage(msgKey, def);
  };

  // Toggle switch markup (button has no focus-sensitive state → safe as a component).
  const Switch = ({ on, busy, label, onClick }) => (
    <button
      role="switch" aria-checked={on} aria-label={label}
      disabled={busy || loading} onClick={onClick}
      style={{
        position:'relative', width:46, height:26, borderRadius:13, flexShrink:0, border:'none',
        cursor:(busy||loading)?'wait':'pointer', background: on ? BRAND : '#cbd5e1',
        transition:'background .2s ease', opacity:(busy||loading)?0.7:1,
      }}>
      <span style={{
        position:'absolute', top:3, left: on ? 23 : 3, width:20, height:20, borderRadius:'50%',
        background:'#fff', transition:'left .2s ease', boxShadow:'0 1px 3px rgba(0,0,0,.25)',
      }}/>
    </button>
  );

  // Render a section inline (NOT as <Component/>) so the textarea keeps focus across renders.
  const section = (toggleKey, msgKey, title, desc) => {
    const on    = !!settings[toggleKey];
    const draft = drafts[msgKey] || '';
    const dirty = draft !== (settings[msgKey] || '');
    const isDefault = draft === ((settings.defaults && settings.defaults[msgKey]) || '');
    const busyMsg = savingMsg === msgKey;
    const segs = smsSegments(draft).segments;

    return (
      <div key={msgKey} style={{padding:'18px 0', borderTop:'1px solid #f1f5f9'}}>
        <div style={{display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:16}}>
          <div style={{minWidth:0}}>
            <p style={{fontSize:14,fontWeight:700,color:'#0f172a',margin:0}}>{title}</p>
            <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0',lineHeight:1.5}}>{desc}</p>
          </div>
          <Switch on={on} busy={savingKey===toggleKey} label={title} onClick={() => toggle(toggleKey)} />
        </div>

        <div style={{marginTop:12, opacity: on ? 1 : 0.55}}>
          <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
            Message text
          </label>
          <textarea
            value={draft}
            onChange={e => setDrafts(prev => ({ ...prev, [msgKey]: e.target.value }))}
            rows={3}
            placeholder="Enter the approval SMS message…"
            style={{
              width:'100%', boxSizing:'border-box', resize:'vertical',
              padding:'10px 12px', borderRadius:8, border:'1px solid #e2e8f0',
              fontSize:13, lineHeight:1.5, color:'#0f172a', fontFamily:'inherit', outline:'none',
            }}
          />
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:6,flexWrap:'wrap'}}>
            <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
              <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
              {SMS_PLACEHOLDERS.map(p => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDrafts(prev => ({ ...prev, [msgKey]: (prev[msgKey] || '') + p }))}
                  style={{
                    fontSize:12, fontFamily:'monospace', color:BRAND, background:'#eff6ff',
                    border:'1px solid #dbeafe', borderRadius:6, padding:'2px 6px', cursor:'pointer',
                  }}>
                  {p}
                </button>
              ))}
            </div>
            <span style={{fontSize:12,color: draft.length>800?RED:'#94a3b8'}}>
              {draft.length} chars · {segs} SMS{segs===1?'':'s'}
            </span>
          </div>

          <div style={{
            marginTop:10, padding:'10px 12px', background:'#f8fafc',
            border:'1px solid #f1f5f9', borderRadius:8,
          }}>
            <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
            <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>
              {renderSmsPreview(draft) || '—'}
            </p>
          </div>

          <div style={{display:'flex',alignItems:'center',gap:8,marginTop:10}}>
            <button
              className="senda-btn senda-btn-primary senda-btn-sm"
              disabled={!dirty || busyMsg || !draft.trim()}
              onClick={() => saveMessage(msgKey)}
              style={{opacity:(!dirty || busyMsg || !draft.trim())?0.5:1}}>
              {busyMsg ? 'Saving…' : 'Save message'}
            </button>
            {dirty && (
              <button
                className="senda-btn senda-btn-ghost senda-btn-sm"
                disabled={busyMsg}
                onClick={() => setDrafts(prev => ({ ...prev, [msgKey]: settings[msgKey] || '' }))}>
                Cancel
              </button>
            )}
            <button
              className="senda-btn senda-btn-ghost senda-btn-sm"
              disabled={busyMsg || isDefault}
              onClick={() => resetMessage(msgKey)}
              style={{marginLeft:'auto', opacity:(busyMsg||isDefault)?0.5:1}}>
              Reset to default
            </button>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="senda-card" style={{padding:24, marginBottom:20}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
        <div>
          <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>Settings</p>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>Sender Approval SMS</h3>
        </div>
      </div>
      <p style={{fontSize:13,color:'#64748b',lineHeight:1.55,margin:'10px 0 4px'}}>
        Control the confirmation SMS sent to a customer when their sender name is approved —
        the on/off switch and the message text, separately for direct users and partner clients.
        Turn the switch off to silently approve without notifying. Bonus credits are unaffected.
      </p>

      {loading ? (
        <p style={{fontSize:13,color:'#64748b',margin:'16px 0 0'}}>Loading…</p>
      ) : error ? (
        <p style={{fontSize:13,color:RED,margin:'16px 0 0'}}>{error}</p>
      ) : (
        <div style={{marginTop:8}}>
          {section('notify_direct_users', 'direct_users_message', 'Direct users',
            'Customers who registered directly on the platform.')}
          {section('notify_partner_clients', 'partner_clients_message', 'Partner clients',
            'Customers created via API by a partner / Partina.')}
        </div>
      )}
    </div>
  );
}

// ─── Low SMS Credit Warning Settings ───────────────────────────────────────────
// Admin control for the warning SMS sent when a tenant's credits fall to/below a
// threshold. Backed by /api/admin/v1/low-credit-warning (GET + /update PATCH).
const LOW_CREDIT_PLACEHOLDERS = ['{credits}', '{name}', '{threshold}'];

function LowCreditWarningSettings() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [settings, setSettings] = useState({
    enabled: true, threshold: 100, sender_id: '', message: '', zero_credit_message: '', resend_cooldown_days: 2,
    campaign: { enabled: false, last_run_at: null, last_checked: 0, last_sent: 0 },
    defaults: {}, placeholders: LOW_CREDIT_PLACEHOLDERS,
  });
  const [drafts, setDrafts]   = useState({ threshold: '100', sender_id: '', message: '', zero_credit_message: '', resend_cooldown_days: '2' });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [savingToggle, setSavingToggle] = useState(false);
  const [savingForm, setSavingForm]     = useState(false);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [runningNow, setRunningNow] = useState(false);

  const applyServer = (data) => {
    const d = data || {};
    setSettings(d);
    setDrafts({
      threshold: String(d.threshold ?? 100),
      sender_id: d.sender_id || '',
      message: d.message || '',
      zero_credit_message: d.zero_credit_message || '',
      resend_cooldown_days: String(d.resend_cooldown_days ?? 2),
    });
  };

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    adminFetch('/api/admin/v1/low-credit-warning', {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (res.success) applyServer(res.data);
        else setError(res.error?.message || 'Failed to load settings.');
      })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onLogout]);

  const patch = (payload) => adminFetch('/api/admin/v1/low-credit-warning/update', {
    method: 'PATCH', body: JSON.stringify(payload),
  }, onLogout);

  const toggleEnabled = async () => {
    if (savingToggle) return;
    const next = !settings.enabled;
    setSavingToggle(true);
    setSettings(prev => ({ ...prev, enabled: next })); // optimistic
    try {
      const res = await patch({ enabled: next });
      if (res.success) { applyServer(res.data); showToast('Low credit warning ' + (next ? 'enabled.' : 'disabled.'), 'success'); }
      else { setSettings(prev => ({ ...prev, enabled: !next })); showToast(res.error?.message || 'Failed to update.', 'error'); }
    } catch (e) {
      setSettings(prev => ({ ...prev, enabled: !next }));
      showToast('Network error while updating.', 'error');
    } finally { setSavingToggle(false); }
  };

  const toggleCampaign = async () => {
    if (savingCampaign) return;
    const next = !settings.campaign?.enabled;
    setSavingCampaign(true);
    setSettings(prev => ({ ...prev, campaign: { ...prev.campaign, enabled: next } })); // optimistic
    try {
      const res = await patch({ campaign_enabled: next });
      if (res.success) { applyServer(res.data); showToast('Recurring campaign ' + (next ? 'resumed.' : 'paused.'), 'success'); }
      else { setSettings(prev => ({ ...prev, campaign: { ...prev.campaign, enabled: !next } })); showToast(res.error?.message || 'Failed to update.', 'error'); }
    } catch (e) {
      setSettings(prev => ({ ...prev, campaign: { ...prev.campaign, enabled: !next } }));
      showToast('Network error while updating.', 'error');
    } finally { setSavingCampaign(false); }
  };

  const runCampaignNow = async () => {
    if (runningNow) return;
    setRunningNow(true);
    try {
      const res = await adminFetch('/api/admin/v1/low-credit-warning/campaign/run-now', { method: 'POST', body: '{}' }, onLogout);
      if (res.success) {
        showToast(`Checked ${res.data.checked}, sent ${res.data.sent}.`, 'success');
        setSettings(prev => ({ ...prev, campaign: {
          ...prev.campaign, last_run_at: new Date().toISOString(),
          last_checked: res.data.checked, last_sent: res.data.sent,
        } }));
      } else {
        showToast(res.error?.message || 'Failed to run campaign.', 'error');
      }
    } catch (e) { showToast('Network error while running campaign.', 'error'); }
    finally { setRunningNow(false); }
  };

  const saveForm = async () => {
    if (savingForm) return;
    const threshold = parseInt(drafts.threshold, 10);
    if (isNaN(threshold) || threshold < 0) { showToast('Threshold must be a number ≥ 0.', 'error'); return; }
    const resendCooldownDays = parseInt(drafts.resend_cooldown_days, 10);
    if (isNaN(resendCooldownDays) || resendCooldownDays < 1) { showToast('Resend interval must be a number ≥ 1.', 'error'); return; }
    const message = drafts.message.trim();
    if (!message) { showToast('Message cannot be empty.', 'error'); return; }
    const zeroCreditMessage = drafts.zero_credit_message.trim();
    if (!zeroCreditMessage) { showToast('Zero-credit message cannot be empty.', 'error'); return; }
    setSavingForm(true);
    try {
      const res = await patch({
        threshold, sender_id: drafts.sender_id.trim(), message,
        zero_credit_message: zeroCreditMessage, resend_cooldown_days: resendCooldownDays,
      });
      if (res.success) { applyServer(res.data); showToast('Settings saved.', 'success'); }
      else { showToast(res.error?.message || 'Failed to save.', 'error'); }
    } catch (e) {
      showToast('Network error while saving.', 'error');
    } finally { setSavingForm(false); }
  };

  const resetMessage = () => {
    const def = (settings.defaults && settings.defaults.message) || '';
    if (!def) { showToast('No default available.', 'error'); return; }
    setDrafts(prev => ({ ...prev, message: def }));
  };

  const resetZeroCreditMessage = () => {
    const def = (settings.defaults && settings.defaults.zero_credit_message) || '';
    if (!def) { showToast('No default available.', 'error'); return; }
    setDrafts(prev => ({ ...prev, zero_credit_message: def }));
  };

  const dirty = drafts.threshold !== String(settings.threshold ?? '')
    || (drafts.sender_id || '') !== (settings.sender_id || '')
    || (drafts.message || '') !== (settings.message || '')
    || (drafts.zero_credit_message || '') !== (settings.zero_credit_message || '')
    || drafts.resend_cooldown_days !== String(settings.resend_cooldown_days ?? '');

  const preview = (drafts.message || '')
    .replace(/\{credits\}/g, '50')
    .replace(/\{name\}/g, 'Asha')
    .replace(/\{threshold\}/g, String(parseInt(drafts.threshold, 10) || 0));
  const segs = smsSegments(drafts.message || '').segments;

  const zeroPreview = (drafts.zero_credit_message || '')
    .replace(/\{credits\}/g, '0')
    .replace(/\{name\}/g, 'Asha')
    .replace(/\{threshold\}/g, String(parseInt(drafts.threshold, 10) || 0));
  const zeroSegs = smsSegments(drafts.zero_credit_message || '').segments;

  return (
    <div className="senda-card" style={{padding:24, marginBottom:20}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
        <div>
          <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>Settings</p>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>Low SMS Credit Warning</h3>
        </div>
      </div>
      <p style={{fontSize:13,color:'#64748b',lineHeight:1.55,margin:'10px 0 4px'}}>
        Warn <strong>any tenant</strong> — direct customers and partner/white-label clients alike —
        when their SMS credits drop to or below the threshold, always using the tenant's own
        approved sender ID when they have one (never a generic sender for a white-label client).
        Each tenant gets exactly <strong>two SMS per low-balance episode</strong>, each sent once:
        one the moment credits cross the threshold, and a separate one the moment credits actually
        reach zero — not a repeating resend. (The "Recurring reminder campaign" below is an optional
        extra on top of those two, off by default.)
        A <strong>push / in-app</strong> notification is also sent on each drop while low, for tenants
        with a dashboard login (partner/white-label clients don't have one, so SMS-only for them).
        The list below shows only tenants that <strong>already have an approved sender ID</strong> and have
        <strong> received credits before</strong> — a tenant that never purchased or received any credits
        isn't "running low," it simply never engaged, so it's left out entirely.
      </p>

      {loading ? (
        <p style={{fontSize:13,color:'#64748b',margin:'16px 0 0'}}>Loading…</p>
      ) : error ? (
        <p style={{fontSize:13,color:RED,margin:'16px 0 0'}}>{error}</p>
      ) : (
        <div style={{marginTop:8}}>
          {/* Enable toggle */}
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16,padding:'16px 0',borderTop:'1px solid #f1f5f9'}}>
            <div>
              <p style={{fontSize:14,fontWeight:700,color:'#0f172a',margin:0}}>Enabled</p>
              <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0',lineHeight:1.5}}>Send the warning SMS automatically when credits run low.</p>
            </div>
            <button
              role="switch" aria-checked={!!settings.enabled} aria-label="Enabled"
              disabled={savingToggle} onClick={toggleEnabled}
              style={{
                position:'relative', width:46, height:26, borderRadius:13, flexShrink:0, border:'none',
                cursor:savingToggle?'wait':'pointer', background: settings.enabled ? BRAND : '#cbd5e1',
                transition:'background .2s ease', opacity:savingToggle?0.7:1,
              }}>
              <span style={{position:'absolute',top:3,left: settings.enabled ? 23 : 3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
            </button>
          </div>

          <div style={{paddingTop:16, borderTop:'1px solid #f1f5f9', opacity: settings.enabled ? 1 : 0.55}}>
            {/* Threshold + sender id */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:14}}>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                  Threshold (credits)
                </label>
                <input
                  type="number" min="0" className="senda-input" value={drafts.threshold}
                  onChange={e => setDrafts(prev => ({ ...prev, threshold: e.target.value }))}
                  style={{height:40,fontSize:13}}/>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>Warn when remaining credits ≤ this number.</p>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                  Sender ID
                </label>
                <input
                  className="senda-input" value={drafts.sender_id} placeholder="SENDA (default)"
                  onChange={e => setDrafts(prev => ({ ...prev, sender_id: e.target.value }))}
                  style={{height:40,fontSize:13}}/>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>Leave blank to use the platform default.</p>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                  Resend every (days)
                </label>
                <input
                  type="number" min="1" className="senda-input" value={drafts.resend_cooldown_days}
                  onChange={e => setDrafts(prev => ({ ...prev, resend_cooldown_days: e.target.value }))}
                  style={{height:40,fontSize:13}}/>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>How often to resend while at or below threshold.</p>
              </div>
            </div>

            {/* Recurring campaign controls */}
            <div style={{marginTop:16,padding:'12px 14px',background: settings.campaign?.enabled ? '#f0fdf4' : '#fef2f2',border:`1px solid ${settings.campaign?.enabled ? '#dcfce7' : '#fee2e2'}`,borderRadius:10}}>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
                <div>
                  <p style={{fontSize:13,fontWeight:700,color:'#0f172a',margin:0,display:'flex',alignItems:'center',gap:6}}>
                    Recurring reminder campaign
                    <span style={{fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:6,color:'#fff',background:settings.campaign?.enabled?'#16a34a':'#94a3b8'}}>
                      {settings.campaign?.enabled ? 'Running' : 'Paused'}
                    </span>
                  </p>
                  <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>
                    {settings.campaign?.last_run_at
                      ? `Last checked ${new Date(settings.campaign.last_run_at).toLocaleString()} — ${settings.campaign.last_checked} checked, ${settings.campaign.last_sent} sent.`
                      : 'Has not run yet.'}
                  </p>
                </div>
                <div style={{display:'flex',gap:8,flexShrink:0}}>
                  <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={runningNow || !settings.campaign?.enabled}
                    onClick={runCampaignNow} style={{opacity:(runningNow||!settings.campaign?.enabled)?0.5:1}}>
                    {runningNow ? 'Running…' : 'Run now'}
                  </button>
                  <button className="senda-btn senda-btn-sm" disabled={savingCampaign}
                    onClick={toggleCampaign}
                    style={{background:settings.campaign?.enabled?'#fee2e2':'#dcfce7',color:settings.campaign?.enabled?RED:'#16a34a',border:'none',opacity:savingCampaign?0.6:1}}>
                    {savingCampaign ? 'Saving…' : settings.campaign?.enabled ? 'Pause campaign' : 'Resume campaign'}
                  </button>
                </div>
              </div>
            </div>

            {/* Message */}
            <div style={{marginTop:14}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Message text</label>
              <textarea
                value={drafts.message} rows={3}
                onChange={e => setDrafts(prev => ({ ...prev, message: e.target.value }))}
                placeholder="Enter the low-credit warning message…"
                style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:'10px 12px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,lineHeight:1.5,color:'#0f172a',fontFamily:'inherit',outline:'none'}}/>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:6,flexWrap:'wrap'}}>
                <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                  <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
                  {LOW_CREDIT_PLACEHOLDERS.map(p => (
                    <button key={p} type="button"
                      onClick={() => setDrafts(prev => ({ ...prev, message: (prev.message || '') + p }))}
                      style={{fontSize:12,fontFamily:'monospace',color:BRAND,background:'#eff6ff',border:'1px solid #dbeafe',borderRadius:6,padding:'2px 6px',cursor:'pointer'}}>
                      {p}
                    </button>
                  ))}
                </div>
                <span style={{fontSize:12,color:(drafts.message||'').length>800?RED:'#94a3b8'}}>
                  {(drafts.message||'').length} chars · {segs} SMS{segs===1?'':'s'}
                </span>
              </div>

              <div style={{marginTop:10,padding:'10px 12px',background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:8}}>
                <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
                <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{preview || '—'}</p>
              </div>

              <div style={{marginTop:8}}>
                <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                  onClick={resetMessage}>
                  Reset message
                </button>
              </div>
            </div>

            {/* Zero-credit message — the second, separate one-shot notice */}
            <div style={{marginTop:18,paddingTop:16,borderTop:'1px solid #f1f5f9'}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                Zero-credit message text
              </label>
              <p style={{fontSize:12,color:'#64748b',margin:'0 0 8px'}}>
                Sent once, separately from the message above, the moment a tenant's credits actually reach zero.
              </p>
              <textarea
                value={drafts.zero_credit_message} rows={3}
                onChange={e => setDrafts(prev => ({ ...prev, zero_credit_message: e.target.value }))}
                placeholder="Enter the zero-credit notice…"
                style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:'10px 12px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,lineHeight:1.5,color:'#0f172a',fontFamily:'inherit',outline:'none'}}/>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:6,flexWrap:'wrap'}}>
                <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                  <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
                  {LOW_CREDIT_PLACEHOLDERS.map(p => (
                    <button key={p} type="button"
                      onClick={() => setDrafts(prev => ({ ...prev, zero_credit_message: (prev.zero_credit_message || '') + p }))}
                      style={{fontSize:12,fontFamily:'monospace',color:BRAND,background:'#eff6ff',border:'1px solid #dbeafe',borderRadius:6,padding:'2px 6px',cursor:'pointer'}}>
                      {p}
                    </button>
                  ))}
                </div>
                <span style={{fontSize:12,color:(drafts.zero_credit_message||'').length>800?RED:'#94a3b8'}}>
                  {(drafts.zero_credit_message||'').length} chars · {zeroSegs} SMS{zeroSegs===1?'':'s'}
                </span>
              </div>

              <div style={{marginTop:10,padding:'10px 12px',background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:8}}>
                <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
                <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{zeroPreview || '—'}</p>
              </div>

              <div style={{marginTop:8}}>
                <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                  onClick={resetZeroCreditMessage}>
                  Reset zero-credit message
                </button>
              </div>
            </div>

            <div style={{display:'flex',alignItems:'center',gap:8,marginTop:16,paddingTop:16,borderTop:'1px solid #f1f5f9'}}>
              <button className="senda-btn senda-btn-primary senda-btn-sm"
                disabled={!dirty || savingForm}
                onClick={saveForm}
                style={{opacity:(!dirty||savingForm)?0.5:1}}>
                {savingForm ? 'Saving…' : 'Save changes'}
              </button>
              {dirty && (
                <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                  onClick={() => applyServer(settings)}>
                  Cancel
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const PENDING_PAYMENT_PLACEHOLDERS = ['{name}', '{credits}', '{amount}'];

function PendingPaymentReminderSettingsCard() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [settings, setSettings] = useState({
    enabled: true, wait_hours: 5, remind_interval_hours: 12, max_age_days: 2, message: '',
    defaults: {}, placeholders: PENDING_PAYMENT_PLACEHOLDERS,
  });
  const [drafts, setDrafts]   = useState({ wait_hours: '5', remind_interval_hours: '12', max_age_days: '2', message: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [savingToggle, setSavingToggle] = useState(false);
  const [savingForm, setSavingForm]     = useState(false);

  const applyServer = (data) => {
    const d = data || {};
    setSettings(d);
    setDrafts({
      wait_hours: String(d.wait_hours ?? 5),
      remind_interval_hours: String(d.remind_interval_hours ?? 12),
      max_age_days: String(d.max_age_days ?? 2),
      message: d.message || '',
    });
  };

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    adminFetch('/api/admin/v1/pending-payment-reminder', {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (res.success) applyServer(res.data);
        else setError(res.error?.message || 'Failed to load settings.');
      })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onLogout]);

  const patch = (payload) => adminFetch('/api/admin/v1/pending-payment-reminder/update', {
    method: 'PATCH', body: JSON.stringify(payload),
  }, onLogout);

  const toggleEnabled = async () => {
    if (savingToggle) return;
    const next = !settings.enabled;
    setSavingToggle(true);
    setSettings(prev => ({ ...prev, enabled: next })); // optimistic
    try {
      const res = await patch({ enabled: next });
      if (res.success) { applyServer(res.data); showToast('Pending payment reminder ' + (next ? 'enabled.' : 'disabled.'), 'success'); }
      else { setSettings(prev => ({ ...prev, enabled: !next })); showToast(res.error?.message || 'Failed to update.', 'error'); }
    } catch (e) {
      setSettings(prev => ({ ...prev, enabled: !next }));
      showToast('Network error while updating.', 'error');
    } finally { setSavingToggle(false); }
  };

  const saveForm = async () => {
    if (savingForm) return;
    const waitHours = parseInt(drafts.wait_hours, 10);
    if (isNaN(waitHours) || waitHours < 0) { showToast('Wait hours must be a number ≥ 0.', 'error'); return; }
    const remindInterval = parseInt(drafts.remind_interval_hours, 10);
    if (isNaN(remindInterval) || remindInterval < 1) { showToast('Repeat interval must be a number ≥ 1.', 'error'); return; }
    const maxAgeDays = parseInt(drafts.max_age_days, 10);
    if (isNaN(maxAgeDays) || maxAgeDays < 1) { showToast('Max age (days) must be a number ≥ 1.', 'error'); return; }
    const message = drafts.message.trim();
    if (!message) { showToast('Message cannot be empty.', 'error'); return; }
    setSavingForm(true);
    try {
      const res = await patch({ wait_hours: waitHours, remind_interval_hours: remindInterval, max_age_days: maxAgeDays, message });
      if (res.success) { applyServer(res.data); showToast('Settings saved.', 'success'); }
      else { showToast(res.error?.message || 'Failed to save.', 'error'); }
    } catch (e) {
      showToast('Network error while saving.', 'error');
    } finally { setSavingForm(false); }
  };

  const resetMessage = () => {
    const def = (settings.defaults && settings.defaults.message) || '';
    if (!def) { showToast('No default available.', 'error'); return; }
    setDrafts(prev => ({ ...prev, message: def }));
  };

  const dirty = drafts.wait_hours !== String(settings.wait_hours ?? '')
    || drafts.remind_interval_hours !== String(settings.remind_interval_hours ?? '')
    || drafts.max_age_days !== String(settings.max_age_days ?? '')
    || (drafts.message || '') !== (settings.message || '');

  const preview = (drafts.message || '')
    .replace(/\{name\}/g, 'Asha')
    .replace(/\{credits\}/g, '1,000')
    .replace(/\{amount\}/g, '18,000');
  const segs = smsSegments(drafts.message || '').segments;

  return (
    <div className="senda-card" style={{padding:24, marginBottom:20}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
        <div>
          <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>Settings</p>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>Pending Payment Reminder</h3>
        </div>
      </div>
      <p style={{fontSize:13,color:'#64748b',lineHeight:1.55,margin:'10px 0 4px'}}>
        Sent (SMS, from the platform's <strong>SENDA</strong> sender ID) to a customer who started a
        mobile-money payment for SMS/WhatsApp credits but never completed it — covers both package
        and custom-amount purchases. Also drives the in-app "complete your payment" popup.
      </p>

      {loading ? (
        <p style={{fontSize:13,color:'#64748b',margin:'16px 0 0'}}>Loading…</p>
      ) : error ? (
        <p style={{fontSize:13,color:RED,margin:'16px 0 0'}}>{error}</p>
      ) : (
        <div style={{marginTop:8}}>
          {/* Enable toggle */}
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16,padding:'16px 0',borderTop:'1px solid #f1f5f9'}}>
            <div>
              <p style={{fontSize:14,fontWeight:700,color:'#0f172a',margin:0}}>Enabled</p>
              <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0',lineHeight:1.5}}>Send the reminder (SMS + in-app popup) for unpaid orders.</p>
            </div>
            <button
              role="switch" aria-checked={!!settings.enabled} aria-label="Enabled"
              disabled={savingToggle} onClick={toggleEnabled}
              style={{
                position:'relative', width:46, height:26, borderRadius:13, flexShrink:0, border:'none',
                cursor:savingToggle?'wait':'pointer', background: settings.enabled ? BRAND : '#cbd5e1',
                transition:'background .2s ease', opacity:savingToggle?0.7:1,
              }}>
              <span style={{position:'absolute',top:3,left: settings.enabled ? 23 : 3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
            </button>
          </div>

          <div style={{paddingTop:16, borderTop:'1px solid #f1f5f9', opacity: settings.enabled ? 1 : 0.55}}>
            {/* Wait hours + repeat interval */}
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:14}}>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                  Wait before first reminder (hours)
                </label>
                <input
                  type="number" min="0" className="senda-input" value={drafts.wait_hours}
                  onChange={e => setDrafts(prev => ({ ...prev, wait_hours: e.target.value }))}
                  style={{height:40,fontSize:13}}/>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>Give the mobile money prompt time to complete first.</p>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                  Repeat every (hours)
                </label>
                <input
                  type="number" min="1" className="senda-input" value={drafts.remind_interval_hours}
                  onChange={e => setDrafts(prev => ({ ...prev, remind_interval_hours: e.target.value }))}
                  style={{height:40,fontSize:13}}/>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>12h ≈ twice a day, until paid.</p>
              </div>
              <div>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>
                  Stop reminding after (days)
                </label>
                <input
                  type="number" min="1" className="senda-input" value={drafts.max_age_days}
                  onChange={e => setDrafts(prev => ({ ...prev, max_age_days: e.target.value }))}
                  style={{height:40,fontSize:13}}/>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>Don't nag orders older than this — they're probably abandoned.</p>
              </div>
            </div>

            {/* Message */}
            <div style={{marginTop:14}}>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Message text</label>
              <textarea
                value={drafts.message} rows={3}
                onChange={e => setDrafts(prev => ({ ...prev, message: e.target.value }))}
                placeholder="Enter the pending-payment reminder message…"
                style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:'10px 12px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,lineHeight:1.5,color:'#0f172a',fontFamily:'inherit',outline:'none'}}/>
              <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:6,flexWrap:'wrap'}}>
                <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                  <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
                  {PENDING_PAYMENT_PLACEHOLDERS.map(p => (
                    <button key={p} type="button"
                      onClick={() => setDrafts(prev => ({ ...prev, message: (prev.message || '') + p }))}
                      style={{fontSize:12,fontFamily:'monospace',color:BRAND,background:'#eff6ff',border:'1px solid #dbeafe',borderRadius:6,padding:'2px 6px',cursor:'pointer'}}>
                      {p}
                    </button>
                  ))}
                </div>
                <span style={{fontSize:12,color:(drafts.message||'').length>800?RED:'#94a3b8'}}>
                  {(drafts.message||'').length} chars · {segs} SMS{segs===1?'':'s'}
                </span>
              </div>

              <div style={{marginTop:10,padding:'10px 12px',background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:8}}>
                <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
                <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{preview || '—'}</p>
              </div>

              <div style={{display:'flex',alignItems:'center',gap:8,marginTop:12}}>
                <button className="senda-btn senda-btn-primary senda-btn-sm"
                  disabled={!dirty || savingForm}
                  onClick={saveForm}
                  style={{opacity:(!dirty||savingForm)?0.5:1}}>
                  {savingForm ? 'Saving…' : 'Save changes'}
                </button>
                {dirty && (
                  <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                    onClick={() => applyServer(settings)}>
                    Cancel
                  </button>
                )}
                <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                  onClick={resetMessage} style={{marginLeft:'auto'}}>
                  Reset message
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const SENDER_ID_NUDGE_PLACEHOLDERS = ['{name}'];

function SenderIdNudgeSettingsCard() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [settings, setSettings] = useState({
    enabled: true, message: '', defaults: {}, placeholders: SENDER_ID_NUDGE_PLACEHOLDERS,
  });
  const [drafts, setDrafts]   = useState({ message: '' });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [savingToggle, setSavingToggle] = useState(false);
  const [savingForm, setSavingForm]     = useState(false);

  const applyServer = (data) => {
    const d = data || {};
    setSettings(d);
    setDrafts({ message: d.message || '' });
  };

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    adminFetch('/api/admin/v1/sender-id-nudge', {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (res.success) applyServer(res.data);
        else setError(res.error?.message || 'Failed to load settings.');
      })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onLogout]);

  const patch = (payload) => adminFetch('/api/admin/v1/sender-id-nudge/update', {
    method: 'PATCH', body: JSON.stringify(payload),
  }, onLogout);

  const toggleEnabled = async () => {
    if (savingToggle) return;
    const next = !settings.enabled;
    setSavingToggle(true);
    setSettings(prev => ({ ...prev, enabled: next })); // optimistic
    try {
      const res = await patch({ enabled: next });
      if (res.success) { applyServer(res.data); showToast('Sender ID nudge ' + (next ? 'enabled.' : 'disabled.'), 'success'); }
      else { setSettings(prev => ({ ...prev, enabled: !next })); showToast(res.error?.message || 'Failed to update.', 'error'); }
    } catch (e) {
      setSettings(prev => ({ ...prev, enabled: !next }));
      showToast('Network error while updating.', 'error');
    } finally { setSavingToggle(false); }
  };

  const saveForm = async () => {
    if (savingForm) return;
    const message = drafts.message.trim();
    if (!message) { showToast('Message cannot be empty.', 'error'); return; }
    setSavingForm(true);
    try {
      const res = await patch({ message });
      if (res.success) { applyServer(res.data); showToast('Settings saved.', 'success'); }
      else { showToast(res.error?.message || 'Failed to save.', 'error'); }
    } catch (e) {
      showToast('Network error while saving.', 'error');
    } finally { setSavingForm(false); }
  };

  const resetMessage = () => {
    const def = (settings.defaults && settings.defaults.message) || '';
    if (!def) { showToast('No default available.', 'error'); return; }
    setDrafts(prev => ({ ...prev, message: def }));
  };

  const dirty = (drafts.message || '') !== (settings.message || '');

  const preview = (drafts.message || '').replace(/\{name\}/g, 'Asha');
  const segs = smsSegments(drafts.message || '').segments;

  return (
    <div className="senda-card" style={{padding:24, marginBottom:20}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
        <div>
          <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>Settings</p>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>Register Sender ID Nudge</h3>
        </div>
      </div>
      <p style={{fontSize:13,color:'#64748b',lineHeight:1.55,margin:'10px 0 4px'}}>
        One-time SMS (from the platform's <strong>system sender</strong>, set in "Platform messaging" below) sent right after a new user
        verifies their phone number, telling them to register a Sender ID (their business name) so
        their messages don't send under the shared default.
      </p>

      {loading ? (
        <p style={{fontSize:13,color:'#64748b',margin:'16px 0 0'}}>Loading…</p>
      ) : error ? (
        <p style={{fontSize:13,color:RED,margin:'16px 0 0'}}>{error}</p>
      ) : (
        <div style={{marginTop:8}}>
          {/* Enable toggle */}
          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16,padding:'16px 0',borderTop:'1px solid #f1f5f9'}}>
            <div>
              <p style={{fontSize:14,fontWeight:700,color:'#0f172a',margin:0}}>Enabled</p>
              <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0',lineHeight:1.5}}>Send the nudge SMS right after phone verification.</p>
            </div>
            <button
              role="switch" aria-checked={!!settings.enabled} aria-label="Enabled"
              disabled={savingToggle} onClick={toggleEnabled}
              style={{
                position:'relative', width:46, height:26, borderRadius:13, flexShrink:0, border:'none',
                cursor:savingToggle?'wait':'pointer', background: settings.enabled ? BRAND : '#cbd5e1',
                transition:'background .2s ease', opacity:savingToggle?0.7:1,
              }}>
              <span style={{position:'absolute',top:3,left: settings.enabled ? 23 : 3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
            </button>
          </div>

          <div style={{paddingTop:16, borderTop:'1px solid #f1f5f9', opacity: settings.enabled ? 1 : 0.55}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Message text</label>
            <textarea
              value={drafts.message} rows={3}
              onChange={e => setDrafts(prev => ({ ...prev, message: e.target.value }))}
              placeholder="Enter the Sender ID registration nudge message…"
              style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:'10px 12px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,lineHeight:1.5,color:'#0f172a',fontFamily:'inherit',outline:'none'}}/>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:8,marginTop:6,flexWrap:'wrap'}}>
              <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
                <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
                {SENDER_ID_NUDGE_PLACEHOLDERS.map(p => (
                  <button key={p} type="button"
                    onClick={() => setDrafts(prev => ({ ...prev, message: (prev.message || '') + p }))}
                    style={{fontSize:12,fontFamily:'monospace',color:BRAND,background:'#eff6ff',border:'1px solid #dbeafe',borderRadius:6,padding:'2px 6px',cursor:'pointer'}}>
                    {p}
                  </button>
                ))}
              </div>
              <span style={{fontSize:12,color:(drafts.message||'').length>800?RED:'#94a3b8'}}>
                {(drafts.message||'').length} chars · {segs} SMS{segs===1?'':'s'}
              </span>
            </div>

            <div style={{marginTop:10,padding:'10px 12px',background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:8}}>
              <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
              <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{preview || '—'}</p>
            </div>

            <div style={{display:'flex',alignItems:'center',gap:8,marginTop:12}}>
              <button className="senda-btn senda-btn-primary senda-btn-sm"
                disabled={!dirty || savingForm}
                onClick={saveForm}
                style={{opacity:(!dirty||savingForm)?0.5:1}}>
                {savingForm ? 'Saving…' : 'Save changes'}
              </button>
              {dirty && (
                <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                  onClick={() => applyServer(settings)}>
                  Cancel
                </button>
              )}
              <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                onClick={resetMessage} style={{marginLeft:'auto'}}>
                Reset message
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Platform messaging switches ────────────────────────────────────────────
// The platform's own sender NAME for system messages (welcome nudge, low-credit notices, verification codes) and the switch that cleans
// hidden characters out of SMS text. Both take effect within about 30 seconds, with no restart and no .env edit. The provider that
// carries the sender always comes from that sender's own assignment (Sender IDs), never from here.
function PlatformMessagingCard() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [data, setData]       = useState(null);
  const [name, setName]       = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [busy, setBusy]       = useState(false);

  const apply = (d) => { setData(d); setName(d?.system_sender_name || ''); };
  useEffect(() => {
    let alive = true;
    adminFetch('/api/admin/v1/platform-messaging', {}, onLogout).then(res => {
      if (!alive) return;
      if (res.success) apply(res.data); else setError(res.error?.message || 'Failed to load settings.');
    }).catch(e => { if (alive) setError(e.message); }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onLogout]);

  const patch = (payload, okMessage) => {
    setBusy(true);
    return adminFetch('/api/admin/v1/platform-messaging/update', { method: 'PATCH', body: JSON.stringify(payload) }, onLogout).then(res => {
      if (res.success) { apply(res.data); showToast(okMessage, 'success'); }
      else showToast(res.error?.message || 'Could not save.', 'error');
    }).catch(() => showToast('Network error while saving.', 'error')).finally(() => setBusy(false));
  };

  const assignment = data?.system_sender_assignment;
  const dirty = (name || '').trim() !== (data?.system_sender_name || '');
  return (
    <div className="senda-card" style={{padding:24, marginBottom:20}}>
      <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>Settings</p>
      <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>Platform messaging</h3>
      {loading ? <p style={{fontSize:13,color:'#64748b',margin:'16px 0 0'}}>Loading…</p>
        : error ? <p style={{fontSize:13,color:RED,margin:'16px 0 0'}}>{error}</p> : (
        <div style={{marginTop:8}}>
          <div style={{padding:'14px 0',borderTop:'1px solid #f1f5f9'}}>
            <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>System sender name</label>
            <p style={{fontSize:12,color:'#64748b',margin:'0 0 8px',lineHeight:1.5}}>
              The platform's own sender for system messages (welcome nudge, low-credit notices, verification codes). Leave blank to use the default.
              The SMS provider is taken from this sender's assignment in Sender IDs, never guessed.
            </p>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}>
              <input className="senda-input" value={name} maxLength={11} onChange={e => setName(e.target.value)} placeholder="e.g. SENDA" aria-label="System sender name"
                style={{height:36,fontSize:13,width:180}}/>
              <button className="senda-btn senda-btn-primary senda-btn-sm" disabled={!dirty || busy}
                onClick={() => patch({ system_sender_name: (name || '').trim() }, 'System sender saved.')} style={{opacity:(!dirty||busy)?0.5:1}}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
            <p style={{fontSize:12,margin:'8px 0 0',color: assignment ? '#15803d' : '#b45309'}}>
              In use: <b>{data?.system_sender_in_use}</b> · {assignment
                ? 'assigned to ' + assignment.provider_name + ' (' + assignment.provider_type + ')'
                : 'no approved sender of this name is assigned to a provider yet: system messages will use the platform default provider, which may reject it. Approve it under Sender IDs and assign its provider.'}
            </p>
          </div>
          <div style={{padding:'14px 0',borderTop:'1px solid #f1f5f9'}}>
            <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:16}}>
              <div>
                <p style={{fontSize:14,fontWeight:700,color:'#0f172a',margin:0}}>Call center sign-up link</p>
                <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0',lineHeight:1.5}}>
                  Give this link to people who want the call center service. They register with the normal sign-up and, while this is on, get call center access straight away
                  (and no SMS menu). They still need a number assigned to you before they can take calls. Off = they register normally and you switch their access on yourself.
                </p>
              </div>
              <button role="switch" aria-checked={!!data?.call_center_signup_grants_access} aria-label="Call center sign-up grants access" disabled={busy}
                onClick={() => patch({ call_center_signup_grants_access: !data.call_center_signup_grants_access }, !data.call_center_signup_grants_access ? 'Call center sign-up now grants access.' : 'Call center sign-up no longer grants access.')}
                style={{position:'relative',width:46,height:26,borderRadius:13,flexShrink:0,border:'none',cursor:busy?'wait':'pointer',background:data?.call_center_signup_grants_access?BRAND:'#cbd5e1',transition:'background .2s ease',opacity:busy?0.7:1}}>
                <span style={{position:'absolute',top:3,left:data?.call_center_signup_grants_access?23:3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
              </button>
            </div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginTop:10}}>
              <input className="senda-input" readOnly value={window.location.origin + '/call-center/signup'} aria-label="Call center sign-up link" onFocus={e => e.target.select()}
                style={{height:36,fontSize:13,flex:'1 1 280px',minWidth:240}}/>
              <button className="senda-btn senda-btn-primary senda-btn-sm"
                onClick={() => navigator.clipboard?.writeText(window.location.origin + '/call-center/signup').then(() => showToast('Link copied.', 'success'), () => showToast('Could not copy: select the link and copy it.', 'error'))}>
                Copy link
              </button>
            </div>
          </div>
          <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:16,padding:'14px 0 0',borderTop:'1px solid #f1f5f9'}}>
            <div>
              <p style={{fontSize:14,fontWeight:700,color:'#0f172a',margin:0}}>Clean hidden characters from SMS text</p>
              <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0',lineHeight:1.5}}>
                Removes invisible characters (from Word, WhatsApp, websites) before a message is counted and sent, so it keeps the cheaper 160-character size. Letters, accents,
                emoji and normal punctuation are never changed. Applies to new sends within about 30 seconds.
              </p>
            </div>
            <button role="switch" aria-checked={!!data?.sms_text_sanitize} aria-label="Clean hidden characters" disabled={busy}
              onClick={() => patch({ sms_text_sanitize: !data.sms_text_sanitize }, !data.sms_text_sanitize ? 'Hidden-character cleaning is on.' : 'Hidden-character cleaning is off.')}
              style={{position:'relative',width:46,height:26,borderRadius:13,flexShrink:0,border:'none',cursor:busy?'wait':'pointer',background:data?.sms_text_sanitize?BRAND:'#cbd5e1',transition:'background .2s ease',opacity:busy?0.7:1}}>
              <span style={{position:'absolute',top:3,left:data?.sms_text_sanitize?23:3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Free Credit Expiry Settings ────────────────────────────────────────────
// Admin control for the 200-free-SMS trial grant (given once per direct
// customer, on their first completed SMS purchase of at least the configured
// minimum, after their sender ID is approved) and its 21-day expiry.
// Backed by /api/admin/v1/free-credit-expiry (GET + /update PATCH).
const FREE_CREDIT_WARNING_PLACEHOLDERS = ['{name}', '{remaining_credits}', '{days_left}', '{expiry_date}'];

const FREE_CREDIT_EXPIRED_PLACEHOLDERS = ['{name}'];

function FreeCreditExpirySettings() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const empty = {
    warning_enabled: true, expired_enabled: true,
    min_purchase_credits_for_bonus: 1000,
    period_days: 21, warning_days_before: 3,
    warning_sender_id: '', warning_message: '',
    expired_sender_id: '', expired_message: '',
    campaign: {
      warning: { last_run_at: null, last_checked: 0, last_sent: 0 },
      expired: { last_run_at: null, last_checked: 0, last_sent: 0 },
    },
    defaults: {},
  };
  const [settings, setSettings] = useState(empty);
  const [drafts, setDrafts]     = useState({
    min_purchase_credits_for_bonus: '1000',
    period_days: '21', warning_days_before: '3',
    warning_sender_id: '', warning_message: '',
    expired_sender_id: '', expired_message: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [savingToggle, setSavingToggle] = useState(null); // 'warning' | 'expired' | null
  const [savingForm, setSavingForm]     = useState(false);
  const [runningNow, setRunningNow]     = useState(false);

  const applyServer = (data) => {
    const d = data || {};
    setSettings(d);
    setDrafts({
      min_purchase_credits_for_bonus: String(d.min_purchase_credits_for_bonus ?? 1000),
      period_days: String(d.period_days ?? 21),
      warning_days_before: String(d.warning_days_before ?? 3),
      warning_sender_id: d.warning_sender_id || '',
      warning_message: d.warning_message || '',
      expired_sender_id: d.expired_sender_id || '',
      expired_message: d.expired_message || '',
    });
  };

  useEffect(() => {
    let alive = true;
    setLoading(true); setError(null);
    adminFetch('/api/admin/v1/free-credit-expiry', {}, onLogout)
      .then(res => {
        if (!alive) return;
        if (res.success) applyServer(res.data);
        else setError(res.error?.message || 'Failed to load settings.');
      })
      .catch(e => { if (alive) setError(e.message); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [onLogout]);

  const patch = (payload) => adminFetch('/api/admin/v1/free-credit-expiry/update', {
    method: 'PATCH', body: JSON.stringify(payload),
  }, onLogout);

  const toggle = async (key, label) => {
    if (savingToggle) return;
    const next = !settings[key];
    setSavingToggle(key);
    setSettings(prev => ({ ...prev, [key]: next })); // optimistic
    try {
      const res = await patch({ [key]: next });
      if (res.success) { applyServer(res.data); showToast(`${label} ${next ? 'enabled.' : 'disabled.'}`, 'success'); }
      else { setSettings(prev => ({ ...prev, [key]: !next })); showToast(res.error?.message || 'Failed to update.', 'error'); }
    } catch (e) {
      setSettings(prev => ({ ...prev, [key]: !next }));
      showToast('Network error while updating.', 'error');
    } finally { setSavingToggle(null); }
  };

  const runCampaignNow = async () => {
    if (runningNow) return;
    setRunningNow(true);
    try {
      const res = await adminFetch('/api/admin/v1/free-credit-expiry/campaign/run-now', { method: 'POST', body: '{}' }, onLogout);
      if (res.success) {
        showToast(res.message || 'Campaign checked.', 'success');
        const now = new Date().toISOString();
        setSettings(prev => ({ ...prev, campaign: {
          warning: { last_run_at: now, last_checked: res.data.warning.checked, last_sent: res.data.warning.sent },
          expired: { last_run_at: now, last_checked: res.data.expired.checked, last_sent: res.data.expired.sent },
        } }));
      } else {
        showToast(res.error?.message || 'Failed to run campaign.', 'error');
      }
    } catch (e) { showToast('Network error while running campaign.', 'error'); }
    finally { setRunningNow(false); }
  };

  const saveForm = async () => {
    if (savingForm) return;
    const min_purchase_credits_for_bonus = parseInt(drafts.min_purchase_credits_for_bonus, 10);
    const period_days = parseInt(drafts.period_days, 10);
    const warning_days_before = parseInt(drafts.warning_days_before, 10);
    if (isNaN(min_purchase_credits_for_bonus) || min_purchase_credits_for_bonus < 1) { showToast('Minimum purchase must be a number ≥ 1 credit.', 'error'); return; }
    if (isNaN(period_days) || period_days < 1) { showToast('Expiry period must be a number ≥ 1 day.', 'error'); return; }
    if (isNaN(warning_days_before) || warning_days_before < 0) { showToast('Warning days-before must be a number ≥ 0.', 'error'); return; }
    if (!drafts.warning_message.trim()) { showToast('Warning message cannot be empty.', 'error'); return; }
    if (!drafts.expired_message.trim()) { showToast('Expired message cannot be empty.', 'error'); return; }

    setSavingForm(true);
    try {
      const res = await patch({
        min_purchase_credits_for_bonus, period_days, warning_days_before,
        warning_sender_id: drafts.warning_sender_id.trim(),
        warning_message: drafts.warning_message,
        expired_sender_id: drafts.expired_sender_id.trim(),
        expired_message: drafts.expired_message,
      });
      if (res.success) { applyServer(res.data); showToast('Settings saved.', 'success'); }
      else { showToast(res.error?.message || 'Failed to save.', 'error'); }
    } catch (e) {
      showToast('Network error while saving.', 'error');
    } finally { setSavingForm(false); }
  };

  const dirty = drafts.min_purchase_credits_for_bonus !== String(settings.min_purchase_credits_for_bonus ?? '')
    || drafts.period_days !== String(settings.period_days ?? '')
    || drafts.warning_days_before !== String(settings.warning_days_before ?? '')
    || (drafts.warning_sender_id || '') !== (settings.warning_sender_id || '')
    || (drafts.warning_message || '') !== (settings.warning_message || '')
    || (drafts.expired_sender_id || '') !== (settings.expired_sender_id || '')
    || (drafts.expired_message || '') !== (settings.expired_message || '');

  const warningPreview = (drafts.warning_message || '')
    .replace(/\{name\}/g, 'Asha')
    .replace(/\{remaining_credits\}/g, '120')
    .replace(/\{days_left\}/g, String(parseInt(drafts.warning_days_before, 10) || 0))
    .replace(/\{expiry_date\}/g, new Date().toISOString().slice(0, 10));
  const expiredPreview = (drafts.expired_message || '').replace(/\{name\}/g, 'Asha');

  return (
    <div className="senda-card" style={{padding:24, marginBottom:20}}>
      <div style={{display:'flex',alignItems:'flex-start',justifyContent:'space-between',gap:8}}>
        <div>
          <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:0}}>Settings</p>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:'3px 0 0'}}>Free Credit Expiry</h3>
        </div>
      </div>
      <p style={{fontSize:13,color:'#64748b',lineHeight:1.55,margin:'10px 0 4px'}}>
        Direct customers get a one-time 200-credit free SMS grant, but only once they have
        <strong> both</strong> an approved sender ID <strong>and</strong> complete their first real
        purchase of at least the minimum below — approval alone no longer grants it. The 21-day
        expiry (below) counts from that purchase. A warning is sent before expiry, and a
        final notice once credits become unavailable.
      </p>

      {loading ? (
        <p style={{fontSize:13,color:'#64748b',margin:'16px 0 0'}}>Loading…</p>
      ) : error ? (
        <p style={{fontSize:13,color:RED,margin:'16px 0 0'}}>{error}</p>
      ) : (
        <div style={{marginTop:8}}>
          {/* Amount (fixed) + eligibility + period */}
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:14,padding:'16px 0',borderTop:'1px solid #f1f5f9'}}>
            <div>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Free credits granted</label>
              <input type="text" disabled value="200 (fixed)" className="senda-input"
                style={{height:40,fontSize:13,color:'#64748b',cursor:'not-allowed'}}/>
            </div>
            <div>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Min. first purchase (credits)</label>
              <input type="number" min="1" className="senda-input" value={drafts.min_purchase_credits_for_bonus}
                onChange={e => setDrafts(prev => ({ ...prev, min_purchase_credits_for_bonus: e.target.value }))}
                style={{height:40,fontSize:13}}/>
            </div>
            <div>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Expires after (days)</label>
              <input type="number" min="1" className="senda-input" value={drafts.period_days}
                onChange={e => setDrafts(prev => ({ ...prev, period_days: e.target.value }))}
                style={{height:40,fontSize:13}}/>
            </div>
            <div>
              <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Warn (days before expiry)</label>
              <input type="number" min="0" className="senda-input" value={drafts.warning_days_before}
                onChange={e => setDrafts(prev => ({ ...prev, warning_days_before: e.target.value }))}
                style={{height:40,fontSize:13}}/>
            </div>
          </div>

          {/* Campaign status — both checks run automatically every 30 minutes (Celery beat) */}
          <div style={{padding:'12px 14px',background:'#f0fdf4',border:'1px solid #dcfce7',borderRadius:10,marginBottom:4}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,flexWrap:'wrap'}}>
              <div>
                <p style={{fontSize:13,fontWeight:700,color:'#0f172a',margin:0}}>Automatic campaign</p>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>
                  Runs every 30 minutes. Warning: {settings.campaign?.warning?.last_run_at
                    ? `checked ${new Date(settings.campaign.warning.last_run_at).toLocaleString()} — ${settings.campaign.warning.last_checked} checked, ${settings.campaign.warning.last_sent} sent`
                    : 'has not run yet'}.
                  {' '}Expired: {settings.campaign?.expired?.last_run_at
                    ? `checked ${new Date(settings.campaign.expired.last_run_at).toLocaleString()} — ${settings.campaign.expired.last_checked} checked, ${settings.campaign.expired.last_sent} sent`
                    : 'has not run yet'}.
                </p>
                <p style={{fontSize:12,color:'#64748b',margin:'4px 0 0'}}>Use the toggles below to pause/resume each notice type independently.</p>
              </div>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={runningNow}
                onClick={runCampaignNow} style={{opacity:runningNow?0.5:1,flexShrink:0}}>
                {runningNow ? 'Running…' : 'Run now'}
              </button>
            </div>
          </div>

          {/* Expiry warning */}
          <div style={{paddingTop:16,borderTop:'1px solid #f1f5f9'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16}}>
              <div>
                <p style={{fontSize:13,fontWeight:700,color:'#0f172a',margin:0}}>Expiry warning</p>
                <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0'}}>Sent once, before free credits expire.</p>
              </div>
              <button role="switch" aria-checked={!!settings.warning_enabled} aria-label="Expiry warning enabled"
                disabled={savingToggle==='warning_enabled'} onClick={() => toggle('warning_enabled', 'Expiry warning')}
                style={{position:'relative',width:46,height:26,borderRadius:13,flexShrink:0,border:'none',
                  cursor:savingToggle==='warning_enabled'?'wait':'pointer', background: settings.warning_enabled ? BRAND : '#cbd5e1',
                  transition:'background .2s ease', opacity:savingToggle==='warning_enabled'?0.7:1}}>
                <span style={{position:'absolute',top:3,left: settings.warning_enabled ? 23 : 3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
              </button>
            </div>

            <div style={{marginTop:12,opacity:settings.warning_enabled?1:0.55}}>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:14}}>
                <div>
                  <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Sender ID</label>
                  <input className="senda-input" value={drafts.warning_sender_id} placeholder="SENDA (default)"
                    onChange={e => setDrafts(prev => ({ ...prev, warning_sender_id: e.target.value }))}
                    style={{height:40,fontSize:13}}/>
                </div>
              </div>
              <div style={{marginTop:14}}>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Message text</label>
                <textarea value={drafts.warning_message} rows={3}
                  onChange={e => setDrafts(prev => ({ ...prev, warning_message: e.target.value }))}
                  placeholder="Enter the expiry-warning message…"
                  style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:'10px 12px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,lineHeight:1.5,color:'#0f172a',fontFamily:'inherit',outline:'none'}}/>
                <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginTop:6}}>
                  <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
                  {FREE_CREDIT_WARNING_PLACEHOLDERS.map(p => (
                    <button key={p} type="button"
                      onClick={() => setDrafts(prev => ({ ...prev, warning_message: (prev.warning_message || '') + p }))}
                      style={{fontSize:12,fontFamily:'monospace',color:BRAND,background:'#eff6ff',border:'1px solid #dbeafe',borderRadius:6,padding:'2px 6px',cursor:'pointer'}}>
                      {p}
                    </button>
                  ))}
                </div>
                <div style={{marginTop:10,padding:'10px 12px',background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:8}}>
                  <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
                  <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{warningPreview || '—'}</p>
                </div>
              </div>
            </div>
          </div>

          {/* Expired notice */}
          <div style={{paddingTop:16,marginTop:16,borderTop:'1px solid #f1f5f9'}}>
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16}}>
              <div>
                <p style={{fontSize:13,fontWeight:700,color:'#0f172a',margin:0}}>Expired notice</p>
                <p style={{fontSize:12,color:'#64748b',margin:'3px 0 0'}}>Sent once free credits become unavailable.</p>
              </div>
              <button role="switch" aria-checked={!!settings.expired_enabled} aria-label="Expired notice enabled"
                disabled={savingToggle==='expired_enabled'} onClick={() => toggle('expired_enabled', 'Expired notice')}
                style={{position:'relative',width:46,height:26,borderRadius:13,flexShrink:0,border:'none',
                  cursor:savingToggle==='expired_enabled'?'wait':'pointer', background: settings.expired_enabled ? BRAND : '#cbd5e1',
                  transition:'background .2s ease', opacity:savingToggle==='expired_enabled'?0.7:1}}>
                <span style={{position:'absolute',top:3,left: settings.expired_enabled ? 23 : 3,width:20,height:20,borderRadius:'50%',background:'#fff',transition:'left .2s ease',boxShadow:'0 1px 3px rgba(0,0,0,.25)'}}/>
              </button>
            </div>

            <div style={{marginTop:12,opacity:settings.expired_enabled?1:0.55}}>
              <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:14}}>
                <div>
                  <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Sender ID</label>
                  <input className="senda-input" value={drafts.expired_sender_id} placeholder="SENDA (default)"
                    onChange={e => setDrafts(prev => ({ ...prev, expired_sender_id: e.target.value }))}
                    style={{height:40,fontSize:13}}/>
                </div>
              </div>
              <div style={{marginTop:14}}>
                <label style={{fontSize:12,fontWeight:700,color:'#475569',display:'block',marginBottom:6}}>Message text</label>
                <textarea value={drafts.expired_message} rows={3}
                  onChange={e => setDrafts(prev => ({ ...prev, expired_message: e.target.value }))}
                  placeholder="Enter the expired-credits message…"
                  style={{width:'100%',boxSizing:'border-box',resize:'vertical',padding:'10px 12px',borderRadius:8,border:'1px solid #e2e8f0',fontSize:13,lineHeight:1.5,color:'#0f172a',fontFamily:'inherit',outline:'none'}}/>
                <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap',marginTop:6}}>
                  <span style={{fontSize:12,color:'#64748b'}}>Placeholders:</span>
                  {FREE_CREDIT_EXPIRED_PLACEHOLDERS.map(p => (
                    <button key={p} type="button"
                      onClick={() => setDrafts(prev => ({ ...prev, expired_message: (prev.expired_message || '') + p }))}
                      style={{fontSize:12,fontFamily:'monospace',color:BRAND,background:'#eff6ff',border:'1px solid #dbeafe',borderRadius:6,padding:'2px 6px',cursor:'pointer'}}>
                      {p}
                    </button>
                  ))}
                </div>
                <div style={{marginTop:10,padding:'10px 12px',background:'#f8fafc',border:'1px solid #f1f5f9',borderRadius:8}}>
                  <p style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'0 0 4px'}}>Preview</p>
                  <p style={{fontSize:13,color:'#334155',margin:0,lineHeight:1.5,whiteSpace:'pre-wrap'}}>{expiredPreview || '—'}</p>
                </div>
              </div>
            </div>
          </div>

          <div style={{display:'flex',alignItems:'center',gap:8,marginTop:18,paddingTop:16,borderTop:'1px solid #f1f5f9'}}>
            <button className="senda-btn senda-btn-primary senda-btn-sm"
              disabled={!dirty || savingForm}
              onClick={saveForm}
              style={{opacity:(!dirty||savingForm)?0.5:1}}>
              {savingForm ? 'Saving…' : 'Save changes'}
            </button>
            {dirty && (
              <button className="senda-btn senda-btn-ghost senda-btn-sm" disabled={savingForm}
                onClick={() => applyServer(settings)}>
                Cancel
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export function SettingsTab() {
  return (
    <div className="senda-fade-in">
      <SenderApprovalSmsSettings />
      <LowCreditWarningSettings />
      <FreeCreditExpirySettings />
      <PendingPaymentReminderSettingsCard />
      <SenderIdNudgeSettingsCard />
      <PlatformMessagingCard />
    </div>
  );
}

export default SettingsTab;
