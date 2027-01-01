import React, { useCallback, useEffect, useState } from 'react';
import { AMBER, AppContext, BRAND, GREEN, RED, adminFetch } from '../core';
import { DefaultWhatsAppCredentials } from '../shared/DefaultWhatsAppCredentials';
import { PartnerWhatsAppCredentials } from '../shared/PartnerWhatsAppCredentials';

// ─── Dashboard ────────────────────────────────────────────────────────────────
// ─── WhatsApp chatbot switch (mifumosms_backend / chatbot.pause) ───────────────────
// Turn the automatic WhatsApp chatbot off (or back on) for each platform number. A paused number still RECEIVES messages (they appear in Team Inbox);
// the chatbot just does not answer them. Only a super admin can change it.
function WhatsAppChatbotSwitch() {
  const { showToast, onLogout, adminInfo } = React.useContext(AppContext);
  const canChange = adminInfo?.role === 'super_admin';
  const [data, setData]       = useState(null);
  const [error, setError]     = useState(null);
  const [busyId, setBusyId]   = useState(null);

  const load = useCallback(() => {
    adminFetch('/wa-chatbot', {}, onLogout)
      .then(res => { if (res.success) setData(res.data); else setError(res.error?.message || 'Failed to load the chatbot status.'); })
      .catch(e => setError(e.message));
  }, [onLogout]);
  useEffect(() => { load(); }, [load]);

  const setPaused = (n, paused) => {
    if (paused && !window.confirm(`Stop the chatbot on ${n.label}? Customers who message this number will get no automatic reply until you switch it back on. Their messages still arrive in Team Inbox.`)) return;
    setBusyId(n.phone_number_id);
    adminFetch('/wa-chatbot', { method:'PUT', body: JSON.stringify({ phone_number_id: n.phone_number_id, paused }) }, onLogout)
      .then(res => {
        if (res.success) { setData(res.data); showToast?.(paused ? 'Chatbot stopped.' : 'Chatbot is running again.', 'success'); }
        else showToast?.(res.error?.message || 'Failed to change the chatbot.', 'error');
      })
      .catch(() => showToast?.('Failed to change the chatbot.', 'error'))
      .finally(() => setBusyId(null));
  };

  if (error) return <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px',maxWidth:720}}>{error}</div>;
  if (!data) return <div style={{padding:40,textAlign:'center',color:'#64748b',fontSize:13}}>Loading…</div>;
  return (
    <div style={{display:'grid',gap:14,maxWidth:720}}>
      <p style={{fontSize:13,color:'#64748b',margin:0,lineHeight:1.55}}>
        The chatbot answers customers who message your WhatsApp number (the menu with <b>View packages</b>, <b>Talk to sales</b> and so on). Stop it here when you want to
        reply yourself. <b>Messages still arrive</b> and show in Team Inbox; only the automatic replies stop. It takes effect within a few seconds.
      </p>
      {data.numbers.length === 0 && (
        <div style={{fontSize:13,color:'#92400e',background:'#fffbeb',border:'1px solid #fde68a',borderRadius:10,padding:'12px 16px'}}>
          No platform WhatsApp number is saved yet. Add one under <b>Credentials</b> first.
        </div>)}
      {data.numbers.map(n => (
        <div key={n.phone_number_id} style={{background:'#fff',border:'1px solid #e8edf3',borderRadius:12,boxShadow:'0 1px 2px rgba(15,23,42,.04)',padding:'16px 18px',display:'flex',alignItems:'center',justifyContent:'space-between',gap:14,flexWrap:'wrap'}}>
          <div style={{minWidth:0}}>
            <div style={{fontSize:14.5,fontWeight:700,color:'#0f172a'}}>{n.label}</div>
            <div style={{fontSize:12,color:'#64748b',margin:'2px 0 8px'}}>{n.display_phone_number || n.phone_number_id}</div>
            <span style={{display:'inline-flex',alignItems:'center',gap:6,padding:'3px 11px',borderRadius:99,fontSize:12,fontWeight:700,
              background:n.paused?'#fef3c7':'#dcfce7',color:n.paused?'#92400e':'#166534'}}>
              <span style={{width:6,height:6,borderRadius:'50%',background:'currentColor'}}/>{n.paused ? 'Chatbot stopped: not replying' : 'Chatbot running: replying to customers'}
            </span>
          </div>
          {canChange ? (
            <button className="senda-btn senda-btn-sm" disabled={busyId === n.phone_number_id} onClick={()=>setPaused(n, !n.paused)}
              style={{height:38,padding:'0 18px',fontWeight:700,border:'none',opacity:busyId === n.phone_number_id ? .6 : 1,
                background:n.paused?'#16a34a':'#dc2626',color:'#fff'}}>
              {busyId === n.phone_number_id ? 'Saving…' : n.paused ? 'Start chatbot' : 'Stop chatbot'}
            </button>
          ) : <span style={{fontSize:12,color:'#64748b'}}>Only a super admin can change this.</span>}
        </div>))}
    </div>
  );
}

function WhatsAppSend({ partners }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [scope, setScope]         = useState('default');
  const [mode, setMode]           = useState('single');
  const [recipients, setRecipients] = useState('');
  const [templates, setTemplates] = useState([]);
  const [tplLoading, setTplLoading] = useState(false);
  const [tplIdx, setTplIdx]       = useState('');
  const [variables, setVariables] = useState([]);
  const [sending, setSending]     = useState(false);
  const [result, setResult]       = useState(null);

  const loadTemplates = React.useCallback((sc) => {
    setTplLoading(true); setTemplates([]); setTplIdx(''); setVariables([]);
    adminFetch(`/whatsapp/templates?scope=${encodeURIComponent(sc)}`, {}, onLogout)
      .then(res => {
        if (res.success) setTemplates(res.data?.templates || []);
        else showToast && showToast(res.error?.message || 'Failed to load templates', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setTplLoading(false));
  }, [onLogout, showToast]);

  useEffect(() => { loadTemplates(scope); }, [scope, loadTemplates]);

  const tpl = tplIdx !== '' ? templates[Number(tplIdx)] : null;
  const onPickTpl = (idx) => {
    setTplIdx(idx);
    const t = idx !== '' ? templates[Number(idx)] : null;
    setVariables(t ? Array.from({ length: t.variable_count || 0 }, () => '') : []);
  };

  const send = () => {
    if (!tpl) { showToast && showToast('Pick a template', 'error'); return; }
    const recips = recipients.split(/[\s,;]+/).map(s => s.trim()).filter(Boolean);
    if (mode === 'single' && recips.length === 0) { showToast && showToast('Add at least one recipient', 'error'); return; }
    setSending(true); setResult(null);
    const body = {
      scope, mode,
      template_name: tpl.name, language: tpl.language || 'en',
      variables,
      recipients: recips,
    };
    adminFetch('/whatsapp/send', { method: 'POST', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        if (res.success) { setResult(res.data); showToast && showToast(res.message || 'Sent', 'success'); }
        else showToast && showToast(res.error?.message || 'Send failed', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setSending(false));
  };

  const labelStyle = { fontSize:12, fontWeight: 700, color: '#475569', marginBottom: 5, display: 'block'};
  const isDefault = scope === 'default';

  return (
    <div className="senda-card" style={{ padding: 22, maxWidth: 760 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Send using</label>
          <select className="senda-input" style={{ width: '100%' }} value={scope} onChange={e => { setScope(e.target.value); if (e.target.value === 'default') setMode('single'); }}>
            <option value="default">Platform Default (our number)</option>
            {partners.map(p => (
              <option key={p.partner_id} value={p.partner_id}>
                {(p.name || p.owner_email)}{p.credential?.configured ? '' : ' — no creds'}
              </option>
            ))}
          </select>
        </div>
        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Mode</label>
          <div style={{ display: 'flex', gap: 8 }}>
            {['single', 'broadcast'].map(m => (
              <button key={m} onClick={() => setMode(m)} disabled={m === 'broadcast' && isDefault}
                style={{ flex: 1, height: 38, borderRadius: 9, fontSize: 12, fontWeight: 700, cursor: (m === 'broadcast' && isDefault) ? 'not-allowed' : 'pointer',
                  border: mode === m ? `1px solid ${BRAND}` : '1px solid #e2e8f0',
                  background: mode === m ? `${BRAND}10` : '#fff', color: mode === m ? BRAND : '#64748b', opacity: (m === 'broadcast' && isDefault) ? .5 : 1 }}>
                {m === 'single' ? 'Single / test' : "Partner's clients"}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div style={{ marginBottom: 14 }}>
        <label style={labelStyle}>Approved template {tplLoading ? '(loading…)' : `(${templates.length})`}</label>
        <select className="senda-input" style={{ width: '100%' }} value={tplIdx} onChange={e => onPickTpl(e.target.value)}>
          <option value="">Select a template…</option>
          {templates.map((t, i) => <option key={`${t.name}-${t.language}-${i}`} value={i}>{t.name} · {t.language}{t.category ? ` · ${t.category}` : ''}</option>)}
        </select>
        {tpl?.body_text && <div style={{ fontSize: 12, color: '#64748b', background: '#f8fafc', border: '1px solid #f1f5f9', borderRadius: 8, padding: '8px 12px', marginTop: 8, whiteSpace: 'pre-wrap' }}>{tpl.body_text}</div>}
      </div>

      {variables.length > 0 && (
        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Template variables</label>
          {variables.map((v, i) => (
            <input key={i} className="senda-input" style={{ width: '100%', marginBottom: 8 }} placeholder={`Value for {{${i + 1}}}`}
              value={v} onChange={e => setVariables(prev => prev.map((x, j) => j === i ? e.target.value : x))} />
          ))}
        </div>
      )}

      {mode === 'single' ? (
        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Recipients (E.164, comma or newline separated)</label>
          <textarea className="senda-input" style={{ width: '100%', minHeight: 70, fontFamily: 'monospace', fontSize: 12 }}
            placeholder={'+255700000001\n+255700000002'} value={recipients} onChange={e => setRecipients(e.target.value)} />
        </div>
      ) : (
        <div style={{ fontSize: 12, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '10px 12px', marginBottom: 14 }}>
          This sends the template to this partner's active client contacts. Admin sends are capped — for full broadcasts use the app's Campaigns.
        </div>
      )}

      <button onClick={send} disabled={sending || !tpl}
        style={{ height: 40, padding: '0 22px', border: 'none', borderRadius: 9, background: BRAND, color: '#fff', fontWeight: 700, fontSize: 13, cursor: (sending || !tpl) ? 'default' : 'pointer', opacity: (sending || !tpl) ? .6 : 1 }}>
        {sending ? 'Sending…' : 'Send template'}
      </button>

      {result && (
        <div style={{ marginTop: 18, borderTop: '1px solid #f1f5f9', paddingTop: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 8 }}>
            Sent {result.sent}/{result.attempted} · Failed {result.failed}
            {result.capped ? ` · audience ${result.total_audience}, capped at ${result.cap}` : ''}
          </div>
          <div style={{ maxHeight: 200, overflowY: 'auto' }}>
            {(result.results || []).map((r, i) => (
              <div key={i} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, padding: '4px 0', borderBottom: '1px solid #f8fafc' }}>
                <code style={{ color: '#475569' }}>{r.to}</code>
                <span style={{ color: r.success ? GREEN : RED, fontWeight: 700 }}>{r.success ? 'sent' : (r.error || 'failed')}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function WhatsAppTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [sub, setSub]         = useState('credentials');
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(null); // partner_id currently being edited

  const load = React.useCallback(() => {
    setLoading(true);
    adminFetch('/whatsapp-credentials', {}, onLogout)
      .then(res => {
        if (res.success) setData(res.data);
        else showToast && showToast(res.error?.message || 'Failed to load WhatsApp credentials', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [onLogout, showToast]);
  useEffect(() => { load(); }, [load]);

  const partners = (data?.partners) || [];

  const statusPill = (c) => {
    if (!c?.configured) return { t: 'Not set', bg: '#f1f5f9', fg: '#94a3b8' };
    if (!c?.is_active)  return { t: 'Disabled', bg: `${RED}12`, fg: RED };
    if (c?.verified)    return { t: 'Verified', bg: `${GREEN}18`, fg: GREEN };
    return { t: 'Unverified', bg: `${AMBER}18`, fg: AMBER };
  };

  return (
    <div className="senda-fade-in">
      <div style={{ marginBottom: 16 }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, color: '#0f172a', margin: 0 }}>WhatsApp</h2>
        <p style={{ fontSize: 12.5, color: '#64748b', margin: '4px 0 0' }}>
          Save the Meta WhatsApp credentials used to send messages — the platform default for normal customers,
          and each partner's own number for that partner and all of their clients — and send approved templates.
        </p>
      </div>

      {/* Sub-tabs */}
      <div style={{ display: 'flex', gap: 6, marginBottom: 18 }}>
        {[{ id: 'credentials', label: 'Credentials' }, { id: 'send', label: 'Send Message' }, { id: 'chatbot', label: 'Chatbot' }].map(t => (
          <button key={t.id} onClick={() => setSub(t.id)}
            style={{ height: 36, padding: '0 16px', borderRadius: 9, fontSize: 13, fontWeight: 700, cursor: 'pointer',
              border: sub === t.id ? `1px solid ${BRAND}` : '1px solid #e2e8f0',
              background: sub === t.id ? `${BRAND}10` : '#fff', color: sub === t.id ? BRAND : '#64748b' }}>
            {t.label}
          </button>
        ))}
      </div>

      {loading ? (
        <div style={{ padding: 60, textAlign: 'center', color: '#64748b', fontSize: 13 }}>Loading…</div>
      ) : sub === 'send' ? (
        <WhatsAppSend partners={partners} />
      ) : sub === 'chatbot' ? (
        <WhatsAppChatbotSwitch />
      ) : (
        <>
          {/* Platform default */}
          <DefaultWhatsAppCredentials />

          {/* Partners */}
          <div className="senda-card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ padding: '14px 18px', borderBottom: '1px solid #f1f5f9', fontSize: 14, fontWeight: 700, color: '#0f172a' }}>
              Partner Credentials <span style={{ color: '#64748b', fontWeight: 600 }}>· {partners.length}</span>
            </div>
            {partners.length === 0 && (
              <div style={{ padding: 30, textAlign: 'center', color: '#64748b', fontSize: 13 }}>No partners found.</div>
            )}
            {partners.map(p => {
              const pill = statusPill(p.credential);
              const isEditing = editing === p.partner_id;
              return (
                <div key={p.partner_id} style={{ borderBottom: '1px solid #f8fafc' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 18px' }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: 13 }}>{p.name || p.owner_email}</div>
                      <div style={{ fontSize:12, color: '#64748b' }}>{p.owner_email} · {p.customers_count} client{p.customers_count !== 1 ? 's' : ''}</div>
                    </div>
                    <span style={{ padding: '2px 10px', borderRadius: 99, fontSize:12, fontWeight: 700, background: pill.bg, color: pill.fg }}>{pill.t}</span>
                    <button onClick={() => setEditing(isEditing ? null : p.partner_id)}
                      style={{ height: 32, padding: '0 14px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', color: BRAND, fontWeight: 700, fontSize: 12, cursor: 'pointer' }}>
                      {isEditing ? 'Close' : 'Edit'}
                    </button>
                  </div>
                  {isEditing && (
                    <div style={{ background: '#fafbfc', borderTop: '1px solid #f1f5f9' }}>
                      <PartnerWhatsAppCredentials partner={{ id: p.partner_id, name: p.name, owner: { email: p.owner_email } }} />
                    </div>
                  )}
                </div>
              );
            })}
            <div style={{ padding: '10px 18px' }}>
              <button onClick={load} style={{ height: 30, padding: '0 12px', borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', color: '#64748b', fontWeight: 600, fontSize: 12, cursor: 'pointer' }}>↻ Refresh</button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default WhatsAppTab;
