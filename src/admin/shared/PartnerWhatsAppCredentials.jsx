import React, { useEffect, useState } from 'react';
import { AMBER, AppContext, BRAND, GREEN, RED, adminFetch } from '../core';

export function PartnerWhatsAppCredentials({ partner }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [loading, setLoading]     = useState(true);
  const [saving, setSaving]       = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [cred, setCred]           = useState(null);
  const [form, setForm]           = useState({
    label: '', phone_number_id: '', access_token: '',
    waba_id: '', verify_token: '', graph_api_base: '', is_active: true,
  });

  const load = React.useCallback(() => {
    setLoading(true);
    adminFetch(`/partners/${partner.id}/whatsapp-credentials`, {}, onLogout)
      .then(res => {
        if (res.success) {
          const d = res.data || {};
          setCred(d);
          setForm({
            label: d.label || '', phone_number_id: d.phone_number_id || '',
            access_token: '', waba_id: d.waba_id || '', verify_token: d.verify_token || '',
            graph_api_base: d.graph_api_base || '', is_active: d.is_active !== false,
          });
        } else {
          showToast && showToast(res.error?.message || 'Failed to load WhatsApp credentials', 'error');
        }
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [partner.id, onLogout, showToast]);

  useEffect(() => { load(); }, [load]);

  const setF = (k, v) => setForm(p => ({ ...p, [k]: v }));

  const save = () => {
    if (!form.phone_number_id.trim()) { showToast && showToast('Phone Number ID is required', 'error'); return; }
    if (!cred?.access_token_set && !form.access_token.trim()) {
      showToast && showToast('Access Token is required', 'error'); return;
    }
    setSaving(true);
    const body = {
      label: form.label.trim(), phone_number_id: form.phone_number_id.trim(),
      waba_id: form.waba_id.trim(), verify_token: form.verify_token.trim(),
      graph_api_base: form.graph_api_base.trim(), is_active: form.is_active,
    };
    if (form.access_token.trim()) body.access_token = form.access_token.trim();
    adminFetch(`/partners/${partner.id}/whatsapp-credentials`, { method: 'PUT', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        if (res.success) { showToast && showToast('WhatsApp credentials saved', 'success'); load(); }
        else showToast && showToast(res.error?.message || 'Save failed', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setSaving(false));
  };

  const verify = () => {
    setVerifying(true);
    adminFetch(`/partners/${partner.id}/whatsapp-credentials/verify`, { method: 'POST' }, onLogout)
      .then(res => {
        if (res.success) showToast && showToast('Credentials verified with Meta', 'success');
        else showToast && showToast(res.error?.message || 'Verification failed', 'error');
        load();
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setVerifying(false));
  };

  const labelStyle = { fontSize:12, fontWeight: 700, color: '#475569', marginBottom: 5, display: 'block'};
  const fieldWrap  = { marginBottom: 14 };

  if (loading) {
    return <div style={{ padding: 60, textAlign: 'center', color: '#64748b', fontSize: 13 }}>Loading WhatsApp credentials…</div>;
  }

  const statusPill = (() => {
    if (!cred?.configured) return { t: 'Not configured', bg: '#f1f5f9', fg: '#94a3b8' };
    if (!cred?.is_active)  return { t: 'Disabled',       bg: `${RED}12`,  fg: RED };
    if (cred?.verified)    return { t: 'Verified',       bg: `${GREEN}18`, fg: GREEN };
    return { t: 'Unverified', bg: `${AMBER}18`, fg: AMBER };
  })();

  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 32px' }}>
      <div className="senda-card" style={{ maxWidth: 720, padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Partner WhatsApp Credentials</span>
          <span style={{ padding: '2px 10px', borderRadius: 99, fontSize:12, fontWeight: 700, background: statusPill.bg, color: statusPill.fg }}>
            {statusPill.t}
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 18, lineHeight: 1.5 }}>
          Meta WhatsApp Cloud API credentials used to send <strong>this partner's</strong> messages —
          and the messages of every client/sub-tenant they create.
          {cred?.display_phone_number ? <> Connected number: <strong>{cred.display_phone_number}</strong>.</> : null}
        </div>

        <div style={fieldWrap}>
          <label style={labelStyle}>Label</label>
          <input className="senda-input" style={{ width: '100%' }} placeholder="Business / WABA name"
            value={form.label} onChange={e => setF('label', e.target.value)} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div style={fieldWrap}>
            <label style={labelStyle}>Phone Number ID *</label>
            <input className="senda-input" style={{ width: '100%' }} placeholder="e.g. 123456789012345"
              value={form.phone_number_id} onChange={e => setF('phone_number_id', e.target.value)} />
          </div>
          <div style={fieldWrap}>
            <label style={labelStyle}>WABA ID</label>
            <input className="senda-input" style={{ width: '100%' }} placeholder="Optional"
              value={form.waba_id} onChange={e => setF('waba_id', e.target.value)} />
          </div>
        </div>

        <div style={fieldWrap}>
          <label style={labelStyle}>Access Token {cred?.access_token_set ? '(leave blank to keep current)' : '*'}</label>
          <input className="senda-input" type="password" autoComplete="new-password" style={{ width: '100%' }}
            placeholder={cred?.access_token_set ? `Stored ${cred.masked_token} — type to replace` : 'Meta long-lived / system-user token'}
            value={form.access_token} onChange={e => setF('access_token', e.target.value)} />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
          <div style={fieldWrap}>
            <label style={labelStyle}>Verify Token</label>
            <input className="senda-input" style={{ width: '100%' }} placeholder="Webhook verify token"
              value={form.verify_token} onChange={e => setF('verify_token', e.target.value)} />
          </div>
          <div style={fieldWrap}>
            <label style={labelStyle}>Graph API Base</label>
            <input className="senda-input" style={{ width: '100%' }} placeholder="https://graph.facebook.com/v24.0"
              value={form.graph_api_base} onChange={e => setF('graph_api_base', e.target.value)} />
          </div>
        </div>

        <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 600, color: '#475569', margin: '4px 0 18px', cursor: 'pointer' }}>
          <input type="checkbox" checked={form.is_active} onChange={e => setF('is_active', e.target.checked)} />
          Active
        </label>

        {cred?.last_verify_error && !cred?.verified && (
          <div style={{ fontSize: 12, color: RED, background: `${RED}0c`, border: `1px solid ${RED}33`, borderRadius: 8, padding: '8px 12px', marginBottom: 14 }}>
            {cred.last_verify_error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10 }}>
          <button onClick={save} disabled={saving}
            style={{ height: 38, padding: '0 18px', border: 'none', borderRadius: 9, background: BRAND, color: '#fff', fontWeight: 700, fontSize: 13, cursor: saving ? 'default' : 'pointer', opacity: saving ? .6 : 1 }}>
            {saving ? 'Saving…' : (cred?.configured ? 'Update credentials' : 'Save credentials')}
          </button>
          <button onClick={verify} disabled={verifying || !cred?.configured}
            style={{ height: 38, padding: '0 18px', borderRadius: 9, border: '1px solid #e2e8f0', background: '#fff', color: '#475569', fontWeight: 700, fontSize: 13, cursor: (verifying || !cred?.configured) ? 'default' : 'pointer', opacity: (verifying || !cred?.configured) ? .6 : 1 }}>
            {verifying ? 'Verifying…' : 'Verify with Meta'}
          </button>
        </div>
      </div>
    </div>
  );
}
