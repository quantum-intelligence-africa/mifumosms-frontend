import React, { useEffect, useState } from 'react';
import { AppContext, BRAND, SectionHeader, adminFetch } from '../core';

// ─── Net Profit: SMS, sender IDs and call center on their own, then all together ───────────────
// Each product is compared only with its own cost. The costs are admin-set rates (what we pay upstream), applied to every month shown. A product with no
// rate yet shows its revenue but no cost/profit (never a fake 100% margin), and the combined total says its cost is incomplete.
export function CallCenterTopUpAdminTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [cfg, setCfg] = useState(null);
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState('');
  const [q, setQ] = useState('');
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ organization_id: '', amount: '', phone_number: '', mobile_money_provider: 'vodacom', note: '' });
  // Start-a-top-up: choose to send an STK prompt now, or create a shareable payment link for the customer.
  const [mode, setMode] = useState('prompt'); // 'prompt' | 'link'
  const [orgQuery, setOrgQuery] = useState('');
  const [orgResults, setOrgResults] = useState([]);
  const [orgOpen, setOrgOpen] = useState(false);
  const [selectedOrg, setSelectedOrg] = useState(null); // { id, name }
  const [createdLink, setCreatedLink] = useState('');

  const loadCfg = async () => { const r = await adminFetch('/api/admin/v1/call-center/topup-settings', {}, onLogout); if (r.success) setCfg(r.data); };
  const loadRows = async () => {
    const qs = new URLSearchParams();
    if (filter) qs.set('status', filter);
    if (q.trim()) qs.set('q', q.trim());
    const r = await adminFetch(`/api/admin/v1/call-center/topups?${qs.toString()}`, {}, onLogout);
    if (r.success) setRows(r.data || []);
  };
  useEffect(() => { loadCfg(); }, []);
  useEffect(() => { loadRows(); }, [filter]); // eslint-disable-line react-hooks/exhaustive-deps

  // Organization search-by-name (debounced): no need to know the tenant UUID.
  useEffect(() => {
    if (selectedOrg) return; // already picked one
    const q = orgQuery.trim();
    if (!q) { setOrgResults([]); setOrgOpen(false); return; }
    const h = setTimeout(async () => {
      const r = await adminFetch(`/api/admin/v1/call-center/tenants?q=${encodeURIComponent(q)}&limit=20`, {}, onLogout);
      if (r.success) { setOrgResults(r.data || []); setOrgOpen(true); }
    }, 300);
    return () => clearTimeout(h);
  }, [orgQuery, selectedOrg]); // eslint-disable-line react-hooks/exhaustive-deps

  const pickOrg = (o) => { setSelectedOrg(o); setForm(f => ({ ...f, organization_id: o.id })); setOrgQuery(o.name); setOrgResults([]); setOrgOpen(false); };
  const clearOrg = () => { setSelectedOrg(null); setForm(f => ({ ...f, organization_id: '' })); setOrgQuery(''); setOrgResults([]); setOrgOpen(false); };

  const saveCfg = async () => {
    setSaving(true);
    const body = { enabled: cfg.enabled, tzs_per_minute: Number(cfg.tzs_per_minute) || 0, min_amount: Number(cfg.min_amount) || 0, max_amount: Number(cfg.max_amount) || 0, meter: cfg.meter };
    const r = await adminFetch('/api/admin/v1/call-center/topup-settings', { method: 'PATCH', body: JSON.stringify(body) }, onLogout);
    setSaving(false);
    if (r.success) { setCfg(r.data); showToast('Top-up settings saved', 'success'); } else showToast(r.error || 'Could not save', 'error');
  };
  const resetCreate = () => { setForm({ organization_id: '', amount: '', phone_number: '', mobile_money_provider: 'vodacom', note: '' }); clearOrg(); };
  const createTopup = async () => {
    setCreating(true);
    const r = await adminFetch('/api/admin/v1/call-center/topups/create', { method: 'POST', body: JSON.stringify({ ...form, amount: Number(form.amount) || 0 }) }, onLogout);
    setCreating(false);
    if (r.success) { showToast('Top-up started — the customer gets a payment prompt', 'success'); resetCreate(); loadRows(); }
    else showToast(r.error || 'Could not start top-up', 'error');
  };
  const createLink = async () => {
    setCreating(true);
    setCreatedLink('');
    const r = await adminFetch('/api/admin/v1/call-center/topups/create-link', { method: 'POST', body: JSON.stringify({ organization_id: form.organization_id, amount: Number(form.amount) || 0, note: form.note || '' }) }, onLogout);
    setCreating(false);
    if (r.success) { setCreatedLink(r.data?.link_url || ''); showToast('Payment link created — share it with the customer', 'success'); loadRows(); }
    else showToast(r.error || 'Could not create the link', 'error');
  };
  const copyLink = () => { if (createdLink && navigator.clipboard) navigator.clipboard.writeText(createdLink).then(() => showToast('Link copied', 'success')).catch(() => {}); };

  const money = (n) => 'TZS ' + Number(n || 0).toLocaleString('en-US');
  const input = { padding: '8px 10px', border: '1px solid #cbd5e1', borderRadius: 8, fontSize: 14, width: '100%', boxSizing: 'border-box' };
  const btn = (bg) => ({ padding: '9px 14px', background: bg, color: '#fff', border: 'none', borderRadius: 8, fontWeight: 600, cursor: 'pointer' });
  const card = { background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, padding: 16, marginBottom: 16 };
  const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, alignItems: 'end' };

  return (
    <div>
      <SectionHeader title="Call Center Top-ups" subtitle="Set the per-minute rate, monitor top-ups, and start a top-up for an organization." />

      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 10 }}>Rate & availability</div>
        {!cfg ? <div style={{ color: '#64748b' }}>Loading…</div> : (
          <>
            <div style={grid}>
              <label>Enabled<br/><select value={cfg.enabled ? '1' : '0'} onChange={e => setCfg({ ...cfg, enabled: e.target.value === '1' })} style={input}><option value="1">On</option><option value="0">Off</option></select></label>
              <label>TZS per minute<br/><input type="number" value={cfg.tzs_per_minute} onChange={e => setCfg({ ...cfg, tzs_per_minute: e.target.value })} style={input}/></label>
              <label>Min amount<br/><input type="number" value={cfg.min_amount} onChange={e => setCfg({ ...cfg, min_amount: e.target.value })} style={input}/></label>
              <label>Max amount<br/><input type="number" value={cfg.max_amount} onChange={e => setCfg({ ...cfg, max_amount: e.target.value })} style={input}/></label>
              <label>Meter<br/><select value={cfg.meter} onChange={e => setCfg({ ...cfg, meter: e.target.value })} style={input}><option value="shared">Shared</option><option value="inbound">Inbound</option><option value="outbound">Outbound</option></select></label>
              <button onClick={saveCfg} disabled={saving} style={btn(BRAND)}>{saving ? 'Saving…' : 'Save'}</button>
            </div>
            {!cfg.active ? <div style={{ color: '#b45309', marginTop: 8, fontSize: 13 }}>Top-ups are OFF. Enable it and set a rate above 0 for the Top Up button to appear for customers.</div> : null}
          </>
        )}
      </div>

      <div style={card}>
        <div style={{ fontWeight: 700, marginBottom: 10 }}>Start a top-up for an organization</div>

        {/* Choose how to collect payment: push an STK prompt now, or create a shareable link to send the customer. */}
        <div style={{ display: 'inline-flex', background: '#f1f5f9', borderRadius: 10, padding: 3, marginBottom: 14 }}>
          {[['prompt', 'Send prompt'], ['link', 'Create link']].map(([k, lbl]) => (
            <button key={k} onClick={() => { setMode(k); setCreatedLink(''); }}
              style={{ padding: '7px 16px', borderRadius: 8, border: 'none', cursor: 'pointer', fontWeight: 600, fontSize: 13,
                background: mode === k ? '#fff' : 'transparent', color: mode === k ? '#0f172a' : '#64748b',
                boxShadow: mode === k ? '0 1px 2px rgba(0,0,0,0.08)' : 'none' }}>{lbl}</button>
          ))}
        </div>

        <div style={grid}>
          {/* Organization: search by name, pick from the list (no UUID needed). */}
          <label style={{ position: 'relative' }}>Organization
            {selectedOrg ? (
              <div style={{ ...input, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selectedOrg.name}</span>
                <span onClick={clearOrg} style={{ cursor: 'pointer', color: '#64748b', fontWeight: 700, flexShrink: 0 }}>✕</span>
              </div>
            ) : (
              <input value={orgQuery} onChange={e => setOrgQuery(e.target.value)} onFocus={() => orgResults.length && setOrgOpen(true)} placeholder="Search by name…" style={input} autoComplete="off"/>
            )}
            {orgOpen && !selectedOrg && orgResults.length > 0 ? (
              <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 20, background: '#fff', border: '1px solid #e2e8f0', borderRadius: 8, boxShadow: '0 8px 24px rgba(2,6,23,0.12)', maxHeight: 240, overflowY: 'auto', marginTop: 2 }}>
                {orgResults.map(o => (
                  <div key={o.id} onClick={() => pickOrg(o)} style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: '1px solid #f1f5f9' }}
                    onMouseEnter={e => e.currentTarget.style.background = '#f8fafc'} onMouseLeave={e => e.currentTarget.style.background = '#fff'}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{o.name}</div>
                    {o.owner_email ? <div style={{ fontSize:12, color: '#64748b' }}>{o.owner_email}{o.plan ? ` · ${o.plan}` : ''}</div> : null}
                  </div>
                ))}
              </div>
            ) : null}
          </label>
          <label>Amount (TZS)<br/><input type="number" value={form.amount} onChange={e => setForm({ ...form, amount: e.target.value })} style={input}/></label>
          {mode === 'prompt' ? <label>Customer phone<br/><input value={form.phone_number} onChange={e => setForm({ ...form, phone_number: e.target.value })} placeholder="0744…" style={input}/></label> : null}
          {mode === 'prompt' ? <label>Provider<br/><select value={form.mobile_money_provider} onChange={e => setForm({ ...form, mobile_money_provider: e.target.value })} style={input}><option value="vodacom">M-Pesa (Vodacom)</option><option value="airtel">Airtel Money</option><option value="tigo">Mixx by Yas</option><option value="halotel">Halotel</option></select></label> : null}
          {mode === 'prompt'
            ? <button onClick={createTopup} disabled={creating || !form.organization_id || !form.amount || !form.phone_number} style={btn('#16a34a')}>{creating ? 'Starting…' : 'Send payment prompt'}</button>
            : <button onClick={createLink} disabled={creating || !form.organization_id || !form.amount} style={btn('#16a34a')}>{creating ? 'Creating…' : 'Create payment link'}</button>}
        </div>

        {mode === 'link' && createdLink ? (
          <div style={{ marginTop: 12, padding: 12, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 10 }}>
            <div style={{ fontSize: 13, fontWeight: 600, color: '#166534', marginBottom: 6 }}>Payment link ready — send it to the customer</div>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
              <input readOnly value={createdLink} onFocus={e => e.target.select()} style={{ ...input, flex: 1, minWidth: 220, fontFamily: 'monospace', fontSize: 12 }}/>
              <button onClick={copyLink} style={btn(BRAND)}>Copy</button>
            </div>
          </div>
        ) : null}

        {cfg ? <div style={{ color: '#64748b', marginTop: 8, fontSize: 13 }}>Minutes = amount ÷ {cfg.tzs_per_minute || 0} TZS/min. {mode === 'prompt' ? 'The customer approves on their phone; minutes credit automatically.' : 'The customer opens the link, enters their phone and pays; minutes credit automatically.'}</div> : null}
      </div>

      <div style={{ ...card, marginBottom: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
          <div style={{ fontWeight: 700, flex: 1 }}>Top-ups</div>
          <select value={filter} onChange={e => setFilter(e.target.value)} style={{ ...input, width: 150 }}><option value="">All statuses</option><option value="pending">Pending</option><option value="completed">Completed</option><option value="failed">Failed</option><option value="expired">Expired</option></select>
          <input value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => e.key === 'Enter' && loadRows()} placeholder="Search org / phone / ref" style={{ ...input, width: 220 }}/>
          <button onClick={loadRows} style={btn(BRAND)}>Search</button>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead><tr style={{ textAlign: 'left', color: '#64748b', borderBottom: '1px solid #e2e8f0' }}>{['Organization','Amount','Minutes','Status','Credited','Phone','Reference','Created'].map(h => <th key={h} style={{ padding: '8px 6px' }}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.length === 0 ? <tr><td colSpan={8} style={{ padding: 16, color: '#64748b' }}>No top-ups.</td></tr> : rows.map(r => (
                <tr key={r.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                  <td style={{ padding: '8px 6px' }}>{r.organization}</td>
                  <td style={{ padding: '8px 6px' }}>{money(r.amount)}</td>
                  <td style={{ padding: '8px 6px' }}>{Number(r.minutes).toLocaleString()}</td>
                  <td style={{ padding: '8px 6px' }}>{r.status}</td>
                  <td style={{ padding: '8px 6px' }}>{r.credited ? '✓' : '—'}</td>
                  <td style={{ padding: '8px 6px' }}>{r.phone_number}</td>
                  <td style={{ padding: '8px 6px', fontFamily: 'monospace', fontSize: 12 }}>{r.reference || '—'}</td>
                  <td style={{ padding: '8px 6px' }}>{(r.created_at || '').slice(0, 16).replace('T', ' ')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default CallCenterTopUpAdminTab;
