import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, Badge, adminFetch, fmtDate } from '../core';

// ─── Feature Access (mifumosms_backend) ────────────────────────────────────────
// Where a SENDA admin actually grants/revokes a user's access to SMS/messaging
// and to the Voice/IVR flow builder — the place to set up what each user is
// entitled to use. `sms_access_enabled` / `ivr_access_enabled` both live on the
// shared `users` table (mifumosms_backend is the writer; senda_voice_backend
// enforces `ivr_access_enabled` read-only via `HasIvrAccess`).
// `defaultOn: true` (SMS) means a missing/undefined value from the API — e.g.
// an older backend deploy whose response doesn't include this field yet —
// still reads as granted, matching the backend's own default=True. IVR stays
// defaultOn: false, since it's deny-by-default.
const FEATURE_ACCESS_FIELDS = [
  { key: 'sms_access_enabled', endpoint: 'sms-access', label: 'SMS Access', defaultOn: true,
    grantedTitle: 'Click to revoke SMS/messaging access', offTitle: 'Click to grant SMS/messaging access',
    grantedToast: 'SMS access granted to', revokedToast: 'SMS access revoked from', failToast: 'Failed to update SMS access.' },
  { key: 'ivr_access_enabled', endpoint: 'ivr-access', label: 'IVR Access', defaultOn: false,
    grantedTitle: 'Click to revoke Voice/IVR flow access', offTitle: 'Click to grant Voice/IVR flow access',
    grantedToast: 'IVR access granted to', revokedToast: 'IVR access revoked from', failToast: 'Failed to update IVR access.' },
  { key: 'team_inbox_access_enabled', endpoint: 'team-inbox-access', label: 'Team Inbox', defaultOn: false,
    grantedTitle: 'Click to revoke Team Inbox access', offTitle: 'Click to grant Team Inbox access',
    grantedToast: 'Team Inbox access granted to', revokedToast: 'Team Inbox access revoked from', failToast: 'Failed to update Team Inbox access.' },
];

const isFeatureGranted = (u, field) => field.defaultOn ? u[field.key] !== false : u[field.key] === true;

function UserFeatureAccessTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [search, setSearch]   = useState('');
  const [items, setItems]     = useState([]);
  const [meta, setMeta]       = useState({});
  const [page, setPage]       = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const PER = 15;

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ page, limit: PER });
    if (search.trim()) qs.set('search', search.trim());
    adminFetch(`/users?${qs}`, {}, onLogout)
      .then(res => {
        if (res.success) { setItems(res.data || []); setMeta(res.meta || {}); }
        else setError(res.error?.message || 'Failed to load users.');
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [page, search, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const toggleAccess = (u, field) => {
    const next = !isFeatureGranted(u, field);
    setItems(prev => prev.map(x => x.id === u.id ? { ...x, [field.key]: next } : x));
    adminFetch(`/users/${u.id}/${field.endpoint}`, { method: 'PATCH', body: JSON.stringify({ enabled: next }) }, onLogout)
      .then(res => {
        if (!res.success) {
          setItems(prev => prev.map(x => x.id === u.id ? { ...x, [field.key]: !next } : x));
          showToast?.(res.error?.message || field.failToast, 'error');
        } else {
          showToast?.(`${next ? field.grantedToast : field.revokedToast} ${u.name}.`, 'success');
        }
      })
      .catch(() => {
        setItems(prev => prev.map(x => x.id === u.id ? { ...x, [field.key]: !next } : x));
        showToast?.(field.failToast, 'error');
      });
  };

  const total = meta.total || 0;
  const pages = meta.total_pages || 1;
  const th = {padding:'10px 16px',fontSize:12,fontWeight:700,color:'#64748b'};
  const td = {padding:'12px 16px',verticalAlign:'middle'};

  return (
    <div style={{padding:24}}>
      <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginBottom:18,flexWrap:'wrap',gap:10}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Feature Access</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>
            Grant each user SMS, IVR, or both. SMS starts on for everyone; IVR starts off until switched on here.
          </p>
        </div>
        <input className="senda-input" placeholder="Search by name, email..." value={search}
          onChange={e=>{setSearch(e.target.value);setPage(1);}} style={{width:260,height:38,fontSize:13}}/>
      </div>

      {error ? (
        <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'10px 14px'}}>
          {error}
        </div>
      ) : (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table style={{width:'100%',borderCollapse:'collapse',fontSize:13,minWidth:720}}>
              <thead>
                <tr style={{background:'#f8fafc',textAlign:'left'}}>
                  <th style={th}>Name</th>
                  <th style={th}>Email</th>
                  <th style={th}>Role</th>
                  {FEATURE_ACCESS_FIELDS.map(f => <th key={f.key} style={th}>{f.label}</th>)}
                </tr>
              </thead>
              <tbody>
                {loading ? (
                  <tr><td colSpan={3 + FEATURE_ACCESS_FIELDS.length} style={{padding:24,textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
                ) : items.length === 0 ? (
                  <tr><td colSpan={3 + FEATURE_ACCESS_FIELDS.length} style={{padding:24,textAlign:'center',color:'#64748b'}}>No users found.</td></tr>
                ) : items.map(u => (
                  <tr key={u.id}>
                    <td style={{...td,fontWeight:600,color:'#0f172a'}}>{u.name}</td>
                    <td style={{...td,fontSize:12,color:'#64748b'}}>{u.email}</td>
                    <td style={td}><Badge status={u.role}/></td>
                    {FEATURE_ACCESS_FIELDS.map(f => {
                      const granted = isFeatureGranted(u, f);
                      return (
                      <td key={f.key} style={td}>
                        <button
                          onClick={()=>toggleAccess(u, f)}
                          title={granted ? f.grantedTitle : f.offTitle}
                          style={{display:'inline-flex',alignItems:'center',gap:6,padding:'4px 10px',borderRadius:99,
                            border:'none',cursor:'pointer',fontSize:12,fontWeight:700,
                            background:granted?'#d1fae5':'#f1f5f9',
                            color:granted?'#065f46':'#64748b'}}>
                          <span style={{width:5,height:5,borderRadius:'50%',background:'currentColor'}}/>
                          {granted ? 'Granted' : 'Off'}
                        </button>
                      </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!loading && items.length > 0 && (
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
              <span style={{fontSize:12,color:'#64748b'}}>Page {page} of {pages} · {total} total</span>
              <div style={{display:'flex',gap:4}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page===1} onClick={()=>setPage(p=>p-1)} style={{opacity:page===1?.4:1}}>← Prev</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page>=pages} onClick={()=>setPage(p=>p+1)} style={{opacity:page>=pages?.4:1}}>Next →</button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── Organizations (mifumosms_backend /organizations) ──────────────────────────
// One place per organization for: overview, plan & subscription, feature access
// (plan vs explicit override), branding & domains, usage & limits, audit history.
// Reuses the existing Feature Access tab (mode switch) instead of adding a nav entry.
// Overrides sit on top of the plan: "Follow plan" removes the override; Grant/Revoke
// pins it. Every change is written to the organization's audit history by the backend.
const ORG_SECTIONS = ['Overview', 'Plan & Subscription', 'Feature Access', 'Branding & Domains', 'Usage & Limits', 'Audit History'];

const SOURCE_LABEL = { override: 'Override', plan: 'From plan', default: 'Default (existing access)', off: 'Not included' };

const LIMIT_FIELDS = [
  ['max_agents', 'Agents'], ['sms_credits', 'SMS credits'], ['call_minutes', 'Call minutes'],
  ['max_contacts', 'Contacts'], ['max_campaigns', 'Campaigns'], ['max_sms_per_month', 'SMS / month'],
];

function OrganizationDetail({ orgId, onBack }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [data, setData]       = useState(null);
  const [error, setError]     = useState(null);
  const [section, setSection] = useState(ORG_SECTIONS[0]);
  const [busy, setBusy]       = useState(false);
  const [form, setForm]       = useState({});
  const [cp, setCp]           = useState({ name: '', price: '', billing_cycle: 'monthly' });

  const load = useCallback(() => {
    adminFetch(`/organizations/${orgId}`, {}, onLogout)
      .then(res => res.success ? setData(res.data) : setError(res.error?.message || 'Failed to load organization.'))
      .catch(e => setError(e.message));
  }, [orgId, onLogout]);
  useEffect(() => { load(); }, [load]);

  const call = (path, method, body, ok) => {
    setBusy(true);
    return adminFetch(`/organizations/${orgId}${path}`, { method, body: body ? JSON.stringify(body) : undefined }, onLogout)
      .then(res => {
        if (res.success) { if (res.data?.overview) setData(res.data); else load(); if (ok) showToast?.(ok, 'success'); }
        else showToast?.(res.error?.message || 'Update failed.', 'error');
        return res;
      })
      .catch(() => showToast?.('Update failed.', 'error'))
      .finally(() => setBusy(false));
  };

  if (error) return <div style={{padding:24,color:'#b91c1c'}}>{error} <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={onBack}>Back</button></div>;
  if (!data) return <div style={{padding:24,color:'#64748b'}}>Loading…</div>;

  const { overview, subscription: sub, features, branding, usage, audit, call_center: cc, available_plans: plans } = data;
  const card = {background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,padding:16,marginBottom:14};
  const lbl = {fontSize:12,fontWeight:700,color:'#64748b',marginBottom:4};
  const f = (k, v) => setForm(p => ({ ...p, [k]: v }));
  const val = (k, d) => form[k] !== undefined ? form[k] : d;

  const savePlan = () => {
    const body = { plan_id: val('plan_id', sub?.plan.id) };
    if (form.expiry === 'none') body.no_expiry = true;
    if (form.expiry === 'months') body.months = Number(val('months', 1));
    if (form.is_complimentary !== undefined) body.is_complimentary = form.is_complimentary;
    if (form.custom_price !== undefined) body.custom_price = form.custom_price;
    if (form.trial_days !== undefined) body.trial_days = Number(form.trial_days || 0);
    const lim = {};
    LIMIT_FIELDS.forEach(([k]) => { const v = form['limit_' + k]; if (v !== undefined) lim[k] = v === '' ? null : Number(v); });
    if (Object.keys(lim).length) body.limit_overrides = { ...(sub?.limit_overrides || {}), ...lim };
    body.reason = form.reason || '';
    call('/subscription', 'PUT', body, 'Plan saved.').then(r => r?.success && setForm({}));
  };

  return (
    <div style={{padding:24}}>
      <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={onBack}>← All organizations</button>
      <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:'10px 0 12px'}}>{overview.name}</h2>
      <div style={{display:'flex',gap:6,flexWrap:'wrap',marginBottom:16}}>
        {ORG_SECTIONS.map(s => (
          <button key={s} onClick={()=>setSection(s)} className="senda-btn senda-btn-sm"
            style={{background:section===s?'#0f172a':'#f1f5f9',color:section===s?'#fff':'#475569',border:'none'}}>{s}</button>
        ))}
      </div>

      {section === 'Overview' && (
        <div style={card}>
          {[['Owner', `${overview.owner_name || ''} ${overview.owner_email}`], ['Subdomain', overview.subdomain],
            ['Status', overview.is_active ? 'Active' : 'Inactive'], ['Created', fmtDate(overview.created_at)],
            ['Platform plan', sub ? `${sub.plan.name} (${sub.status})` : 'None'],
            ['Call-center plan', cc.current ? `${cc.current.plan}${cc.current.is_trial ? ' (trial)' : ''}` : 'None'],
            ['Overrides', `${features.filter(x => x.override).length} feature(s)`],
            ['Branding', branding.published ? `Published ${fmtDate(branding.published_at)}` : 'SENDA default']].map(([k, v]) => (
            <div key={k} style={{display:'flex',gap:12,padding:'6px 0',borderBottom:'1px solid #f8fafc',fontSize:13}}>
              <span style={{width:160,color:'#64748b'}}>{k}</span><span style={{color:'#0f172a'}}>{v}</span>
            </div>))}
        </div>
      )}

      {section === 'Plan & Subscription' && (
        <>
          <div style={card}>
            <div style={lbl}>Current SMS / platform plan</div>
            {sub ? (
              <div style={{fontSize:13,color:'#0f172a',lineHeight:1.8}}>
                <b>{sub.plan.name}</b>{sub.plan.is_custom ? ' (custom)' : ''} · {sub.status}{sub.is_complimentary ? ' · complimentary' : ''}<br/>
                Price: {sub.effective_price} {sub.plan.currency}/{sub.plan.billing_cycle}{sub.custom_price ? ' (negotiated)' : ''} ·
                Ends: {fmtDate(sub.period_end)}{sub.trial_ends_at ? ` · Trial ends ${fmtDate(sub.trial_ends_at)}` : ''}
              </div>
            ) : <div style={{fontSize:13,color:'#64748b'}}>No plan assigned.</div>}
            {sub && (
              <div style={{display:'flex',gap:8,marginTop:10,flexWrap:'wrap'}}>
                {sub.status === 'suspended'
                  ? <button className="senda-btn senda-btn-sm" disabled={busy} onClick={()=>call('/subscription/reactivate','POST',{},'Reactivated.')}>Reactivate</button>
                  : <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={busy} onClick={()=>window.confirm('Suspend this plan? Plan features turn off; history is kept.') && call('/subscription/suspend','POST',{},'Suspended.')}>Suspend</button>}
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={busy} onClick={()=>window.confirm('Remove the plan assignment? The record and history are kept (status: cancelled).') && call('/subscription','DELETE',{},'Plan assignment removed.')}>Remove assignment</button>
              </div>
            )}
          </div>

          <div style={card}>
            <div style={lbl}>Assign / change plan and terms</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:10,fontSize:13}}>
              <label>Plan<select className="senda-input" value={val('plan_id', sub?.plan.id || '')} onChange={e=>f('plan_id',e.target.value)} style={{width:'100%'}}>
                <option value="">Choose…</option>
                {plans.map(p => <option key={p.id} value={p.id}>{p.name}{p.is_custom ? ' (custom)' : ''} — {p.price} {p.currency}/{p.billing_cycle}</option>)}
              </select></label>
              <label>Expiry<select className="senda-input" value={val('expiry','keep')} onChange={e=>f('expiry',e.target.value)} style={{width:'100%'}}>
                <option value="keep">Keep current</option><option value="months">Set months from now</option><option value="none">No expiry</option>
              </select></label>
              {val('expiry','keep')==='months' && <label>Months<input className="senda-input" type="number" min="1" max="120" value={val('months',1)} onChange={e=>f('months',e.target.value)} style={{width:'100%'}}/></label>}
              <label>Negotiated price<input className="senda-input" placeholder={sub ? String(sub.plan.price) : ''} value={val('custom_price', sub?.custom_price ?? '')} onChange={e=>f('custom_price',e.target.value)} style={{width:'100%'}}/></label>
              <label>Trial days (0 = none)<input className="senda-input" type="number" min="0" value={val('trial_days','')} onChange={e=>f('trial_days',e.target.value)} style={{width:'100%'}}/></label>
              <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" checked={val('is_complimentary', !!sub?.is_complimentary)} onChange={e=>f('is_complimentary',e.target.checked)}/>Complimentary (no checkout)</label>
            </div>
            <div style={{...lbl,marginTop:12}}>Quota overrides (blank = plan default)</div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(150px,1fr))',gap:10,fontSize:13}}>
              {LIMIT_FIELDS.map(([k, label]) => (
                <label key={k}>{label}<input className="senda-input" type="number" min="0" placeholder={String(sub?.effective_limits?.[k] ?? '∞')}
                  value={val('limit_' + k, sub?.limit_overrides?.[k] ?? '')} onChange={e=>f('limit_' + k, e.target.value)} style={{width:'100%'}}/></label>))}
            </div>
            <input className="senda-input" placeholder="Reason / notes (kept in audit history)" value={val('reason','')} onChange={e=>f('reason',e.target.value)} style={{width:'100%',marginTop:12}}/>
            <button className="senda-btn senda-btn-sm" style={{marginTop:10}} disabled={busy || !val('plan_id', sub?.plan.id)} onClick={savePlan}>Save plan</button>
          </div>

          <div style={card}>
            <div style={lbl}>Create customer-specific plan</div>
            <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
              <input className="senda-input" placeholder="Plan name" value={cp.name} onChange={e=>setCp({...cp,name:e.target.value})}/>
              <input className="senda-input" placeholder="Price" value={cp.price} onChange={e=>setCp({...cp,price:e.target.value})} style={{width:120}}/>
              <select className="senda-input" value={cp.billing_cycle} onChange={e=>setCp({...cp,billing_cycle:e.target.value})}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select>
              <button className="senda-btn senda-btn-sm" disabled={busy || !cp.name || cp.price===''} onClick={()=>call('/custom-plans','POST',cp,'Custom plan created. Now assign it above.').then(r=>r?.success&&setCp({name:'',price:'',billing_cycle:'monthly'}))}>Create</button>
            </div>
            <div style={{fontSize:12,color:'#64748b',marginTop:6}}>Visible only to this organization. Set its quotas after assigning, using the overrides above.</div>
          </div>

          <div style={card}>
            <div style={lbl}>Call Center / IVR plan</div>
            <div style={{fontSize:13,color:'#0f172a',marginBottom:10}}>
              {cc.current ? <><b>{cc.current.plan}</b>{cc.current.is_trial ? ' (trial)' : ''} · ends {fmtDate(cc.current.period_end)}{cc.current.days_left != null ? ` (${cc.current.days_left} days left)` : ''}</> : <span style={{color:'#64748b'}}>No active call-center plan (the entry plan's limits apply to new resources).</span>}
            </div>
            <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(200px,1fr))',gap:10,fontSize:13}}>
              <label>Plan<select className="senda-input" value={val('cc_plan','')} onChange={e=>f('cc_plan',e.target.value)} style={{width:'100%'}}>
                <option value="">Choose…</option>
                {cc.plans.map(p => <option key={p.key} value={p.key}>{p.name}{p.is_custom ? ' (custom)' : ''}{p.price ? ` — ${p.price} ${p.currency}/${p.billing_cycle}` : ''}{p.max_agents ? ` · ${p.max_agents} agents` : ''}</option>)}
              </select></label>
              <label>Type<select className="senda-input" value={val('cc_mode','assign')} onChange={e=>f('cc_mode',e.target.value)} style={{width:'100%'}}>
                <option value="assign">Assign (paid / manual)</option><option value="trial">Free trial</option>
              </select></label>
              {val('cc_mode','assign') === 'trial'
                ? <label>Trial days<input className="senda-input" type="number" min="1" value={val('cc_days',14)} onChange={e=>f('cc_days',e.target.value)} style={{width:'100%'}}/></label>
                : <label>Months<input className="senda-input" type="number" min="1" max="36" value={val('cc_months',1)} onChange={e=>f('cc_months',e.target.value)} style={{width:'100%'}}/></label>}
              <label>Payment ref / notes<input className="senda-input" value={val('cc_notes','')} onChange={e=>f('cc_notes',e.target.value)} style={{width:'100%'}}/></label>
            </div>
            <div style={{display:'flex',gap:8,marginTop:10,flexWrap:'wrap'}}>
              <button className="senda-btn senda-btn-sm" disabled={busy || !val('cc_plan','')} onClick={() => {
                const trial = val('cc_mode','assign') === 'trial';
                const body = { tenant_id: orgId, plan: val('cc_plan',''), notes: val('cc_notes','') };
                if (trial) body.days = Number(val('cc_days',14)); else { body.months = Number(val('cc_months',1)); body.payment_reference = val('cc_notes',''); }
                setBusy(true);
                adminFetch(`/call-center/subscriptions/${trial ? 'trial' : 'assign'}`, { method: 'POST', body: JSON.stringify(body) }, onLogout)
                  .then(res => { if (res.success) { showToast?.(trial ? 'Trial started.' : 'Call-center plan assigned.', 'success'); setForm(p => ({...p, cc_plan:'', cc_notes:''})); load(); } else showToast?.(res.error?.message || 'Could not assign the plan.', 'error'); })
                  .catch(() => showToast?.('Could not assign the plan.', 'error')).finally(() => setBusy(false));
              }}>{val('cc_mode','assign') === 'trial' ? 'Start trial' : 'Assign plan'}</button>
              {cc.current && <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={busy} onClick={() => {
                if (!window.confirm('Cancel the current call-center plan? History is kept.')) return;
                setBusy(true);
                adminFetch(`/call-center/subscriptions/${cc.current.id}/cancel`, { method: 'POST' }, onLogout)
                  .then(res => { if (res.success) { showToast?.('Call-center plan cancelled.', 'success'); load(); } else showToast?.(res.error?.message || 'Could not cancel.', 'error'); })
                  .finally(() => setBusy(false));
              }}>Cancel current plan</button>}
            </div>
            {cc.history.slice(0,5).map(h => <div key={h.id} style={{fontSize:12,color:'#64748b',marginTop:4}}>{h.plan} · {h.status} · {h.source} · {fmtDate(h.period_start)} → {fmtDate(h.period_end)}</div>)}
            <div style={{fontSize:12,color:'#64748b',marginTop:8}}>Plan prices, limits and custom call-center plans are edited in the Call Center Plans tab.</div>
          </div>
        </>
      )}

      {section === 'Feature Access' && (
        <div style={{...card,padding:0,overflow:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13,minWidth:640}}>
            <thead><tr style={{background:'#f8fafc',textAlign:'left'}}>
              {['Feature','Effective','Source','Override'].map(h => <th key={h} style={{padding:'10px 16px',fontSize:12,fontWeight:700,color:'#64748b'}}>{h}</th>)}
            </tr></thead>
            <tbody>{features.map(x => (
              <tr key={x.key} style={{borderTop:'1px solid #f1f5f9'}}>
                <td style={{padding:'10px 16px'}}><b>{x.name}</b><div style={{fontSize:12,color:'#64748b'}}>{x.key}</div></td>
                <td style={{padding:'10px 16px'}}><span style={{padding:'3px 10px',borderRadius:99,fontSize:12,fontWeight:700,background:x.enabled?'#d1fae5':'#f1f5f9',color:x.enabled?'#065f46':'#64748b'}}>{x.enabled ? 'On' : 'Off'}</span></td>
                <td style={{padding:'10px 16px',fontSize:12,color:'#64748b'}}>{SOURCE_LABEL[x.source]}</td>
                <td style={{padding:'10px 16px'}}>
                  {[['Grant', true], ['Revoke', false], ['Follow plan', null]].map(([label, v]) => {
                    const active = v === null ? !x.override : x.override?.enabled === v;
                    return <button key={label} disabled={busy || active} className="senda-btn senda-btn-sm"
                      onClick={()=>call(`/features/${x.key}`,'PUT',{enabled:v,reason:'Changed from dashboard'},`${x.name}: ${label.toLowerCase()}.`)}
                      style={{marginRight:4,border:'none',background:active?'#0f172a':'#f1f5f9',color:active?'#fff':'#475569'}}>{label}</button>;
                  })}
                </td>
              </tr>))}
            </tbody>
          </table>
        </div>
      )}

      {section === 'Branding & Domains' && (
        <div style={card}>
          <div style={{fontSize:13,color:'#0f172a',marginBottom:8}}>
            Branding: {branding.published ? <b>published</b> : 'not published'}{branding.display_name ? ` as “${branding.display_name}”` : ''}.
            {' '}White-label, subdomain and custom-domain access are set under <b>Feature Access</b>.
          </div>
          {branding.domains.length === 0 && <div style={{fontSize:13,color:'#64748b'}}>No white-label domains.</div>}
          {branding.domains.map(d => (
            <div key={d.id} style={{display:'flex',gap:10,alignItems:'center',padding:'6px 0',borderTop:'1px solid #f8fafc',fontSize:13}}>
              <b>{d.domain}</b><span style={{color:'#64748b'}}>{d.kind}</span>
              <span style={{color:d.verified?'#065f46':'#b45309'}}>{d.verified ? 'verified' : 'unverified'}</span>
              <button className="senda-btn senda-btn-sm senda-btn-ghost" style={{marginLeft:'auto'}} disabled={busy}
                onClick={()=>window.confirm(`Disconnect ${d.domain}?`) && call(`/domains/${d.id}/remove`,'POST',{reason:'Removed by SENDA staff'},'Domain disconnected.')}>Disconnect</button>
            </div>))}
        </div>
      )}

      {section === 'Usage & Limits' && (
        <div style={card}>
          {[['Active members', usage.members], ['Agents / supervisors', usage.agents], ['SMS credits remaining', usage.sms_credits],
            ['SMS purchased (total)', usage.sms_purchased], ['SMS used (total)', usage.sms_used]].map(([k, v]) => (
            <div key={k} style={{display:'flex',gap:12,padding:'6px 0',borderBottom:'1px solid #f8fafc',fontSize:13}}><span style={{width:200,color:'#64748b'}}>{k}</span><span>{v}</span></div>))}
          <div style={{...lbl,marginTop:12}}>Effective limits</div>
          {sub ? LIMIT_FIELDS.map(([k, label]) => (
            <div key={k} style={{fontSize:13,padding:'3px 0'}}><span style={{display:'inline-block',width:200,color:'#64748b'}}>{label}</span>{sub.effective_limits[k] ?? 'Unlimited / not set'}{sub.limit_overrides?.[k] != null ? ' (override)' : ''}</div>
          )) : <div style={{fontSize:13,color:'#64748b'}}>No plan assigned.</div>}
        </div>
      )}

      {section === 'Audit History' && (
        <div style={card}>
          {audit.length === 0 ? <div style={{fontSize:13,color:'#64748b'}}>No changes recorded yet.</div> : audit.map(a => (
            <div key={a.id} style={{padding:'8px 0',borderBottom:'1px solid #f8fafc',fontSize:13}}>
              <b>{a.action}</b> {a.target && `· ${a.target}`} <span style={{color:'#64748b'}}>— {a.actor || 'system'}, {fmtDate(a.created_at)}</span>
              {a.reason && <div style={{fontSize:12,color:'#64748b'}}>{a.reason}</div>}
              {(a.before !== null || a.after !== null) && <div style={{fontSize:12,color:'#64748b',wordBreak:'break-all'}}>{JSON.stringify(a.before)} → {JSON.stringify(a.after)}</div>}
            </div>))}
          {data.audit_total > audit.length && <div style={{fontSize:12,color:'#64748b',marginTop:8}}>Showing latest {audit.length} of {data.audit_total}.</div>}
        </div>
      )}
    </div>
  );
}

function OrganizationsPanel() {
  const { onLogout } = React.useContext(AppContext);
  const [q, setQ]         = useState('');
  const [rows, setRows]   = useState([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openId, setOpenId] = useState(null);
  const PER = 15;

  useEffect(() => {
    if (openId) return;
    setLoading(true); setError(null);
    const t = setTimeout(() => {
      adminFetch(`/organizations?${new URLSearchParams({ q: q.trim(), limit: PER, offset })}`, {}, onLogout)
        .then(res => res.success ? (setRows(res.data || []), setTotal(res.total || 0)) : setError(res.error?.message || 'Failed to load organizations.'))
        .catch(e => setError(e.message)).finally(() => setLoading(false));
    }, 250);
    return () => clearTimeout(t);
  }, [q, offset, openId, onLogout]);

  if (openId) return <OrganizationDetail orgId={openId} onBack={() => setOpenId(null)} />;

  const th = {padding:'10px 16px',fontSize:12,fontWeight:700,color:'#64748b'};
  const keys = ['white_label', 'custom_subdomain', 'custom_domain', 'advanced_call_center', 'ai_features', 'team_management'];
  return (
    <div style={{padding:24}}>
      <div style={{display:'flex',justifyContent:'space-between',marginBottom:16,flexWrap:'wrap',gap:10}}>
        <p style={{fontSize:12.5,color:'#64748b',margin:0,maxWidth:560}}>
          Open an organization to manage its plan, feature overrides, branding, usage and audit history. Per-user SMS/IVR toggles live under <b>Users</b>.
        </p>
        <input className="senda-input" placeholder="Search name, subdomain, member email…" value={q}
          onChange={e=>{setQ(e.target.value);setOffset(0);}} style={{width:280,height:38,fontSize:13}}/>
      </div>
      {error ? <div style={{color:'#b91c1c',fontSize:13}}>{error}</div> : (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:12,overflow:'auto'}}>
          <table style={{width:'100%',borderCollapse:'collapse',fontSize:13,minWidth:760}}>
            <thead><tr style={{background:'#f8fafc',textAlign:'left'}}>
              <th style={th}>Organization</th><th style={th}>Plan</th>
              {keys.map(k => <th key={k} style={th}>{k.replace(/_/g,' ')}</th>)}
            </tr></thead>
            <tbody>
              {loading ? <tr><td colSpan={2+keys.length} style={{padding:24,textAlign:'center',color:'#64748b'}}>Loading…</td></tr>
               : rows.length === 0 ? <tr><td colSpan={2+keys.length} style={{padding:24,textAlign:'center',color:'#64748b'}}>No organizations found.</td></tr>
               : rows.map(r => (
                <tr key={r.id} onClick={()=>setOpenId(r.id)} style={{cursor:'pointer',borderTop:'1px solid #f1f5f9'}}>
                  <td style={{padding:'12px 16px'}}><b>{r.name}</b><div style={{fontSize:12,color:'#64748b'}}>{r.owner_email}</div></td>
                  <td style={{padding:'12px 16px',fontSize:12}}>{r.plan ? `${r.plan} (${r.status})` : '—'}</td>
                  {keys.map(k => <td key={k} style={{padding:'12px 16px'}}><span style={{display:'inline-block',width:8,height:8,borderRadius:'50%',background:r.features[k]?'#10b981':'#cbd5e1'}} title={r.features[k]?'On':'Off'}/></td>)}
                </tr>))}
            </tbody>
          </table>
          {total > PER && (
            <div style={{display:'flex',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9'}}>
              <span style={{fontSize:12,color:'#64748b'}}>{offset + 1}–{Math.min(offset + PER, total)} of {total}</span>
              <div style={{display:'flex',gap:4}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={offset===0} onClick={()=>setOffset(o=>Math.max(0,o-PER))}>← Prev</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={offset+PER>=total} onClick={()=>setOffset(o=>o+PER)}>Next →</button>
              </div>
            </div>)}
        </div>)}
    </div>
  );
}

export function FeatureAccessTab() {
  const [mode, setMode] = useState('users');
  const pill = (id, label) => (
    <button onClick={()=>setMode(id)} className="senda-btn senda-btn-sm"
      style={{background:mode===id?'#0f172a':'#f1f5f9',color:mode===id?'#fff':'#475569',border:'none'}}>{label}</button>);
  return (
    <>
      <div style={{display:'flex',gap:6,padding:'18px 24px 0'}}>{pill('users','Users (SMS / IVR)')}{pill('orgs','Organizations')}</div>
      {mode === 'users' ? <UserFeatureAccessTab/> : <OrganizationsPanel/>}
    </>
  );
}

export default FeatureAccessTab;
