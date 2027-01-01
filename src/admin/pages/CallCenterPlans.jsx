import React, { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Toast, AppContext, BRAND, ErrorState, LoadingState, RED, adminFetch, useBreakpoint } from '../core';

// ─── Call Center Plans ─────────────────────────────────────────────────────────
// Edit the call-center packages (price, limits, features) — a change is live for
// customers immediately — and handle the requests customers send. There is no
// online payment: an admin confirms payment off-platform, then activates here.
const CC_FLAG_LABELS = {
  smart_routing:   'Smart routing (round-robin / ring-all)',
  working_hours:   'Working hours & after-hours rules',
  ai_summaries:    'AI call summaries (marketing flag only)',
  call_forwarding: 'Call forwarding / transfers',
};

// Capabilities every customer has today. A plan that never stored one keeps it ON (the voice service
// treats a missing switch as ON), so the editor shows them ticked and only an explicit untick turns one off.
const CC_CAPABILITY_LABELS = {
  browser_calling: 'Answer calls in the browser',
  phone_answering: 'Answer calls on a phone',
  inbound_routing: 'Route incoming calls to teams',
  queues:          'Waiting queues',
  call_recording:  'Call recording',
  reporting:       'Call reports & analytics',
};

const CC_LIMIT_FIELDS = [
  ['max_agents',                'Agents'],
  ['max_numbers',               'Business numbers'],
  ['max_ivr_menus',             'IVR menus'],
  ['included_minutes',          'Inbound minutes / period'],
  ['included_outbound_minutes', 'Outbound minutes / period'],
];

function ccLimitText(v) { return v === null || v === undefined ? 'Unlimited' : Number(v).toLocaleString(); }

export function CallCenterPlansTab() {
  const { onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [view,    setView]    = useState('plans');   // plans | requests
  const [plans,   setPlans]   = useState([]);
  const [subs,    setSubs]    = useState([]);
  const [subFilter, setSubFilter] = useState('pending');
  const [loading, setLoading] = useState(true);
  const [error,   setError]   = useState(null);
  const [toast,   setToast]   = useState(null);
  const [editing, setEditing] = useState(null);      // plan object, or {__new:true}
  const [acting,  setActing]  = useState(null);      // subscription being activated
  const [assign,  setAssign]  = useState(false);
  const [trialOpen, setTrialOpen] = useState(false);

  const loadPlans = useCallback(() => {
    return adminFetch('/call-center/plans', {}, onLogout).then(res => {
      if (res.success) setPlans(res.data || []);
      else setError(res.error?.message || 'Failed to load plans.');
    });
  }, [onLogout]);

  const loadSubs = useCallback(() => {
    return adminFetch(`/call-center/subscriptions?status=${subFilter}`, {}, onLogout).then(res => {
      if (res.success) setSubs(res.data || []);
      else setError(res.error?.message || 'Failed to load requests.');
    });
  }, [onLogout, subFilter]);

  useEffect(() => {
    setLoading(true); setError(null);
    Promise.all([loadPlans(), loadSubs()]).catch(e => setError(e.message)).finally(() => setLoading(false));
  }, [loadPlans, loadSubs]);

  const post = (path, body, ok) =>
    adminFetch(path, { method:'POST', body: JSON.stringify(body || {}) }, onLogout).then(res => {
      if (res.success) { setToast({ type:'success', message: ok }); return loadSubs().then(loadPlans).then(() => true); }
      setToast({ type:'error', message: res.error?.message || 'That did not work.' });
      return false;
    });

  const pendingCount = view === 'requests' && subFilter === 'pending' ? subs.length : null;

  if (loading) return <LoadingState label="Loading call-center plans..."/>;
  if (error && plans.length === 0) return <ErrorState message={error} onRetry={() => window.location.reload()}/>;

  const tabBtn = (id, label, extra) => (
    <button key={id} onClick={() => setView(id)} className="senda-btn"
      style={{ height:34, padding:'0 14px', fontSize:13, fontWeight:700, borderRadius:8, border:'none', cursor:'pointer',
        background: view === id ? BRAND : '#f1f5f9', color: view === id ? '#fff' : '#475569' }}>
      {label}{extra}
    </button>
  );

  return (
    <div className="senda-fade-in">
      {toast && <Toast message={toast.message} type={toast.type} onDone={() => setToast(null)}/>}

      <div style={{ display:'flex', flexWrap:'wrap', gap:10, alignItems:'center', justifyContent:'space-between', marginBottom:16 }}>
        <div style={{ display:'flex', gap:8 }}>
          {tabBtn('plans', 'Plans')}
          {tabBtn('requests', 'Requests', pendingCount ? ` (${pendingCount})` : '')}
          {tabBtn('notices', 'Plan expiry notices')}
        </div>
        <div style={{ display:'flex', gap:8 }}>
          <button className="senda-btn" onClick={() => setTrialOpen(true)} style={{ height:34, padding:'0 14px', fontSize:13, fontWeight:700, borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', cursor:'pointer' }}>
            Start a free trial
          </button>
          <button className="senda-btn" onClick={() => setAssign(true)} style={{ height:34, padding:'0 14px', fontSize:13, fontWeight:700, borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', cursor:'pointer' }}>
            Put an organization on a plan
          </button>
          <button className="senda-btn senda-btn-primary" onClick={() => setEditing({ __new:true })} style={{ height:34, padding:'0 14px', fontSize:13 }}>
            + New plan
          </button>
        </div>
      </div>

      {view === 'plans' && (
        <>
          <div style={{ fontSize:12, color:'#64748b', marginBottom:12 }}>
            Prices and limits are live the moment you save. An empty limit means unlimited. A plan with no price shows “Custom pricing / contact sales”.
          </div>
          <div style={{ display:'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(auto-fill, minmax(260px, 1fr))', gap:14 }}>
            {plans.map(p => (
              <div key={p.key} className="senda-card" style={{ padding:18, borderTop:`3px solid ${p.is_popular ? BRAND : '#e2e8f0'}`, opacity: p.is_active ? 1 : 0.55 }}>
                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'start', gap:8 }}>
                  <div>
                    <div style={{ fontSize:12, fontWeight:700, color:'#cbd5e1'}}>{p.key}</div>
                    <div style={{ fontSize:17, fontWeight:700, color:'#0f172a' }}>{p.name}</div>
                  </div>
                  <div style={{ display:'flex', gap:4, flexWrap:'wrap', justifyContent:'flex-end' }}>
                    {p.is_popular && <span style={{ background:BRAND, color:'#fff', fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99 }}>POPULAR</span>}
                    {!p.is_active && <span style={{ background:'#f1f5f9', color:'#64748b', fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99 }}>HIDDEN</span>}
                  </div>
                </div>
                <div style={{ fontSize:20, fontWeight:700, margin:'10px 0 2px', color:'#0f172a' }}>
                  {p.price === null ? 'Custom' : `${p.currency} ${Number(p.price).toLocaleString()}`}
                  {p.price !== null && <span style={{ fontSize:12, fontWeight:500, color:'#64748b' }}> / {p.billing_cycle === 'yearly' ? 'year' : 'month'}</span>}
                </div>
                <div style={{ fontSize:12, color:'#64748b', minHeight:18, marginBottom:10 }}>{p.tagline}</div>
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, fontSize:12, marginBottom:12 }}>
                  {CC_LIMIT_FIELDS.map(([k, label]) => (
                    <div key={k} style={{ background:'#f8fafc', borderRadius:8, padding:'6px 8px' }}>
                      <div style={{ fontWeight:700, color:'#0f172a' }}>{ccLimitText(p[k])}</div>
                      <div style={{ fontSize:12, color:'#64748b', fontWeight:700}}>{label}</div>
                    </div>
                  ))}
                </div>
                <div style={{ fontSize:12, color:'#64748b', marginBottom:12 }}>
                  {p.subscribers || 0} active subscriber{(p.subscribers || 0) === 1 ? '' : 's'}
                </div>
                <div style={{ display:'flex', gap:8 }}>
                  <button className="senda-btn senda-btn-primary" style={{ height:32, fontSize:12, flex:1 }} onClick={() => setEditing(p)}>Edit</button>
                  <button className="senda-btn" style={{ height:32, fontSize:12, borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', cursor:'pointer', padding:'0 12px' }}
                    onClick={() => post(`/call-center/plans/${p.key}/active`, { active: !p.is_active }, p.is_active ? 'Plan hidden from customers.' : 'Plan is visible to customers.')}>
                    {p.is_active ? 'Hide' : 'Show'}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {view === 'notices' && <CcExpiryNotices onLogout={onLogout}/>}

      {view === 'requests' && (
        <div className="senda-card" style={{ padding: isMobile ? 12 : 18 }}>
          <div style={{ display:'flex', gap:6, marginBottom:12, flexWrap:'wrap' }}>
            {['pending', 'awaiting_payment', 'active', 'trial', 'expired', 'all'].map(f => (
              <button key={f} onClick={() => setSubFilter(f)}
                style={{ height:28, padding:'0 12px', fontSize:12, fontWeight:700, borderRadius:99, border:'none', cursor:'pointer',
                  background: subFilter === f ? '#0f172a' : '#f1f5f9', color: subFilter === f ? '#fff' : '#475569', textTransform:'capitalize' }}>{f.replace('_', ' ')}</button>
            ))}
          </div>
          {subs.length === 0 ? (
            <div style={{ padding:30, textAlign:'center', color:'#64748b', fontSize:13 }}>Nothing here.</div>
          ) : (
            <div className="senda-table-wrap">
              <table className="senda-table">
                <thead><tr><th>Organization</th><th>Plan</th><th>Type</th><th>Status</th><th>Requested by</th><th>Period</th><th>Amount</th><th>Invoice</th><th></th></tr></thead>
                <tbody>
                  {subs.map(s => (
                    <tr key={s.id}>
                      <td style={{ fontWeight:700 }}>{s.tenant?.name}</td>
                      <td>{s.plan?.name}</td>
                      <td style={{ fontSize:12 }}>
                        {s.is_trial ? (
                          <span style={{ background:'#ede9fe', color:'#6d28d9', fontWeight:700, fontSize:12, padding:'2px 8px', borderRadius:99 }}>
                            Free trial{s.feature_overrides ? ` · ${Object.keys(s.feature_overrides).filter(k => s.feature_overrides[k]).length} features` : ''}
                          </span>
                        ) : ({ purchase:'Paid online', admin:'Assigned', request:'Requested' }[s.source] || s.source)}
                      </td>
                      <td style={{ textTransform:'capitalize' }}>{(s.status || '').replace('_', ' ')}</td>
                      <td>{s.requested_by || '—'}<div style={{ fontSize:12, color:'#64748b' }}>{s.requested_at ? new Date(s.requested_at).toLocaleDateString() : ''}</div></td>
                      <td style={{ fontSize:12 }}>{s.period_start ? `${new Date(s.period_start).toLocaleDateString()} → ${s.period_end ? new Date(s.period_end).toLocaleDateString() : 'open'}` : '—'}</td>
                      <td style={{ fontSize:12 }}>{s.amount ? `${s.currency} ${Number(s.amount).toLocaleString()}` : (s.is_trial ? 'Free' : '—')}</td>
                      <td style={{ fontSize:12 }}>
                        {s.invoice_number ? (<>
                          {s.invoice_number}
                          <div style={{ fontSize:12, color:'#64748b' }}>{s.invoice_sent_at ? `emailed ${new Date(s.invoice_sent_at).toLocaleDateString()}` : 'not emailed'}</div>
                        </>) : '—'}
                        {s.payment_reference ? <div style={{ fontSize:12, color:'#64748b' }}>ref {s.payment_reference}</div> : null}
                      </td>
                      <td style={{ whiteSpace:'nowrap' }}>
                        {s.status === 'pending' && (
                          <>
                            <button className="senda-btn senda-btn-primary" style={{ height:28, fontSize:12 }} onClick={() => setActing(s)}>Activate</button>{' '}
                            <button className="senda-btn" style={{ height:28, fontSize:12, border:'1px solid #fecaca', color:RED, background:'#fff', borderRadius:8, cursor:'pointer', padding:'0 10px' }}
                              onClick={() => { if (window.confirm(`Reject ${s.tenant?.name}'s request for ${s.plan?.name}?`)) post(`/call-center/subscriptions/${s.id}/reject`, {}, 'Request rejected.'); }}>Reject</button>
                          </>
                        )}
                        {s.invoice_number && (
                          <button className="senda-btn" style={{ height:28, fontSize:12, border:'1px solid #e2e8f0', background:'#fff', borderRadius:8, cursor:'pointer', padding:'0 10px', marginRight:6 }}
                            onClick={() => post(`/call-center/subscriptions/${s.id}/resend-invoice`, {}, 'Invoice emailed.')}>Resend invoice</button>
                        )}
                        {s.status === 'active' && (
                          <button className="senda-btn" style={{ height:28, fontSize:12, border:'1px solid #fecaca', color:RED, background:'#fff', borderRadius:8, cursor:'pointer', padding:'0 10px' }}
                            onClick={() => { if (window.confirm(`Cancel ${s.tenant?.name}'s ${s.plan?.name} plan? They fall back to the entry-plan limits for anything new.`)) post(`/call-center/subscriptions/${s.id}/cancel`, {}, 'Subscription cancelled.'); }}>Cancel</button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {editing && (
        <CcPlanEditor plan={editing} onClose={() => setEditing(null)} onLogout={onLogout}
          onSaved={(msg) => { setEditing(null); setToast({ type:'success', message: msg }); loadPlans(); }}/>
      )}
      {acting && (
        <CcActivateDialog sub={acting} onClose={() => setActing(null)}
          onConfirm={async (body) => { const ok = await post(`/call-center/subscriptions/${acting.id}/activate`, body, 'Plan activated.'); if (ok) setActing(null); }}/>
      )}
      {trialOpen && (
        <CcTrialDialog plans={plans.filter(p => p.is_active)} onClose={() => setTrialOpen(false)} onLogout={onLogout}
          onConfirm={async (body) => { const ok = await post('/call-center/subscriptions/trial', body, 'Free trial started.'); if (ok) setTrialOpen(false); }}/>
      )}
      {assign && (
        <CcAssignDialog plans={plans.filter(p => p.is_active)} onClose={() => setAssign(false)} onLogout={onLogout}
          onConfirm={async (body) => { const ok = await post('/call-center/subscriptions/assign', body, 'Organization is on the plan.'); if (ok) setAssign(false); }}/>
      )}
    </div>
  );
}

// Compact controls: the global .senda-input is sized for page-level forms, too big for a dialog.
const CC_INPUT = { height:38, minHeight:0, fontSize:14, padding:'0 12px' };

function CcModal({ title, onClose, children, footer, width = 520 }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return createPortal(
    <div onMouseDown={onClose} style={{ position:'fixed', inset:0, zIndex:3000, background:'rgba(15,23,42,.55)', display:'flex', alignItems:'center', justifyContent:'center', padding:16 }}>
      <div role="dialog" aria-modal="true" aria-label={title} onMouseDown={e => e.stopPropagation()}
        style={{ background:'#fff', borderRadius:12, width:'100%', maxWidth:width, maxHeight:'calc(100vh - 32px)', display:'flex', flexDirection:'column', boxShadow:'0 24px 60px rgba(0,0,0,.28)' }}>
        <div style={{ padding:'14px 18px', borderBottom:'1px solid #f1f5f9', display:'flex', alignItems:'center', justifyContent:'space-between', gap:12 }}>
          <div style={{ fontSize:15, fontWeight:700, color:'#0f172a' }}>{title}</div>
          <button type="button" onClick={onClose} aria-label="Close" style={{ border:'none', background:'#f1f5f9', width:28, height:28, borderRadius:8, cursor:'pointer', fontSize:16, lineHeight:1, color:'#475569' }}>×</button>
        </div>
        <div style={{ padding:18, overflowY:'auto', display:'flex', flexDirection:'column', gap:12, minHeight:0 }}>{children}</div>
        <div style={{ padding:'12px 18px', borderTop:'1px solid #f1f5f9', display:'flex', justifyContent:'flex-end', gap:8 }}>{footer}</div>
      </div>
    </div>,
    document.body
  );
}

function CcField({ label, hint, children }) {
  return (
    <label style={{ display:'block' }}>
      <div style={{ fontSize:12, fontWeight:700, color:'#475569', marginBottom:4 }}>{label}</div>
      {children}
      {hint && <div style={{ fontSize:12, color:'#64748b', marginTop:3 }}>{hint}</div>}
    </label>
  );
}

function CcPlanEditor({ plan, onClose, onSaved, onLogout }) {
  const isNew = !!plan.__new;
  const [f, setF] = useState(() => isNew
    ? { key:'', name:'', tagline:'', price:'', currency:'TZS', billing_cycle:'monthly', is_custom:false, is_popular:false, is_active:true, sort_order:100,
        max_agents:'', max_numbers:'', max_ivr_menus:'', included_minutes:'', included_outbound_minutes:'', features:'', feature_flags:{} }
    : { ...plan, price: plan.price ?? '', features: (plan.features || []).join('\n'),
        ...Object.fromEntries(CC_LIMIT_FIELDS.map(([k]) => [k, plan[k] ?? ''])) });
  const [busy, setBusy] = useState(false);
  const [err,  setErr]  = useState(null);
  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));

  const save = () => {
    setBusy(true); setErr(null);
    const body = {
      name: f.name, tagline: f.tagline, price: f.price === '' ? null : f.price, currency: f.currency, billing_cycle: f.billing_cycle,
      is_custom: f.is_custom, is_popular: f.is_popular, is_active: f.is_active, sort_order: Number(f.sort_order) || 0,
      features: String(f.features || '').split('\n').map(x => x.trim()).filter(Boolean),
      feature_flags: {
        ...Object.fromEntries(Object.keys(CC_FLAG_LABELS).map(k => [k, !!f.feature_flags?.[k]])),
        ...Object.fromEntries(Object.keys(CC_CAPABILITY_LABELS).map(k => [k, f.feature_flags?.[k] ?? true])),
      },
      ...Object.fromEntries(CC_LIMIT_FIELDS.map(([k]) => [k, f[k] === '' ? null : f[k]])),
    };
    const req = isNew
      ? adminFetch('/call-center/plans/create', { method:'POST', body: JSON.stringify({ ...body, key: f.key }) }, onLogout)
      : adminFetch(`/call-center/plans/${plan.key}`, { method:'PATCH', body: JSON.stringify(body) }, onLogout);
    req.then(res => {
      if (res.success) onSaved(isNew ? 'Plan created.' : 'Plan saved — live now.');
      else setErr(res.error?.message || 'Could not save the plan.');
    }).catch(e => setErr(e.message)).finally(() => setBusy(false));
  };

  return (
    <CcModal title={isNew ? 'New call-center plan' : `Edit ${plan.name}`} onClose={onClose}
      footer={<>
        <button className="senda-btn" onClick={onClose} disabled={busy} style={{ height:34, padding:'0 14px', border:'1px solid #e2e8f0', background:'#fff', borderRadius:8, cursor:'pointer' }}>Cancel</button>
        <button className="senda-btn senda-btn-primary" onClick={save} disabled={busy || !f.name.trim() || (isNew && !f.key.trim())} style={{ height:34, padding:'0 16px' }}>{busy ? 'Saving…' : 'Save'}</button>
      </>}>
      {err && <div style={{ background:'#fee2e2', color:'#991b1b', padding:'8px 12px', borderRadius:8, fontSize:12 }}>{err}</div>}
      {isNew && <CcField label="Key" hint="Short and permanent, e.g. enterprise. Cannot be changed later."><input className="senda-input" style={CC_INPUT} value={f.key} onChange={e => set('key', e.target.value)}/></CcField>}
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        <CcField label="Name"><input className="senda-input" style={CC_INPUT} value={f.name} onChange={e => set('name', e.target.value)}/></CcField>
        <CcField label="Sort order" hint="Lower shows first."><input className="senda-input" style={CC_INPUT} type="number" value={f.sort_order} onChange={e => set('sort_order', e.target.value)}/></CcField>
      </div>
      <CcField label="Tagline"><input className="senda-input" style={CC_INPUT} value={f.tagline} onChange={e => set('tagline', e.target.value)} maxLength={200}/></CcField>
      <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr 1fr', gap:10 }}>
        <CcField label="Price" hint="Empty = custom pricing."><input className="senda-input" style={CC_INPUT} type="number" min="0" value={f.price} onChange={e => set('price', e.target.value)}/></CcField>
        <CcField label="Currency"><input className="senda-input" style={CC_INPUT} value={f.currency} maxLength={3} onChange={e => set('currency', e.target.value.toUpperCase())}/></CcField>
        <CcField label="Billing">
          <select className="senda-input" style={CC_INPUT} value={f.billing_cycle} onChange={e => set('billing_cycle', e.target.value)}><option value="monthly">Monthly</option><option value="yearly">Yearly</option></select>
        </CcField>
      </div>
      <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginTop:4 }}>Limits <span style={{ fontWeight:500, color:'#64748b' }}>— leave empty for unlimited</span></div>
      <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
        {CC_LIMIT_FIELDS.map(([k, label]) => (
          <CcField key={k} label={label}><input className="senda-input" style={CC_INPUT} type="number" min="0" placeholder="Unlimited" value={f[k]} onChange={e => set(k, e.target.value)}/></CcField>
        ))}
      </div>
      <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginTop:4 }}>Included features</div>
      {Object.entries(CC_FLAG_LABELS).map(([k, label]) => (
        <label key={k} style={{ display:'flex', gap:8, alignItems:'center', fontSize:13 }}>
          <input type="checkbox" checked={!!f.feature_flags?.[k]} onChange={e => set('feature_flags', { ...f.feature_flags, [k]: e.target.checked })}/> {label}
        </label>
      ))}
      <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginTop:4 }}>Call center capabilities</div>
      {Object.entries(CC_CAPABILITY_LABELS).map(([k, label]) => (
        <label key={k} style={{ display:'flex', gap:8, alignItems:'center', fontSize:13 }}>
          <input type="checkbox" checked={f.feature_flags?.[k] ?? true} onChange={e => set('feature_flags', { ...f.feature_flags, [k]: e.target.checked })}/> {label}
        </label>
      ))}
      <CcField label="Extra bullet points shown on the plan card" hint="One per line (max 12).">
        <textarea className="senda-input" rows={4} style={{ height:'auto', padding:8 }} value={f.features} onChange={e => set('features', e.target.value)}/>
      </CcField>
      <div style={{ display:'flex', gap:18, flexWrap:'wrap', fontSize:13 }}>
        <label><input type="checkbox" checked={f.is_popular} onChange={e => set('is_popular', e.target.checked)}/> Mark as most popular</label>
        <label><input type="checkbox" checked={f.is_custom} onChange={e => set('is_custom', e.target.checked)}/> Custom / contact sales (no self-service request)</label>
        <label><input type="checkbox" checked={f.is_active} onChange={e => set('is_active', e.target.checked)}/> Visible to customers</label>
      </div>
    </CcModal>
  );
}

function CcActivateDialog({ sub, onClose, onConfirm }) {
  const [months, setMonths] = useState(1);
  const [ref, setRef] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <CcModal title={`Activate ${sub.plan?.name} for ${sub.tenant?.name}`} onClose={onClose} width={440}
      footer={<>
        <button className="senda-btn" onClick={onClose} disabled={busy} style={{ height:34, padding:'0 14px', border:'1px solid #e2e8f0', background:'#fff', borderRadius:8, cursor:'pointer' }}>Cancel</button>
        <button className="senda-btn senda-btn-primary" disabled={busy} style={{ height:34, padding:'0 16px' }}
          onClick={async () => { setBusy(true); await onConfirm({ months: Number(months) || 1, payment_reference: ref, notes }); setBusy(false); }}>{busy ? 'Activating…' : 'Activate'}</button>
      </>}>
      <div style={{ fontSize:12, color:'#64748b' }}>Confirm the payment first — activating switches the plan on straight away and replaces any plan they currently have.</div>
      <CcField label="Months paid for" hint="Custom plans with no months entered have no end date."><input className="senda-input" style={CC_INPUT} type="number" min="1" max="36" value={months} onChange={e => setMonths(e.target.value)}/></CcField>
      <CcField label="Payment reference"><input className="senda-input" style={CC_INPUT} value={ref} maxLength={120} onChange={e => setRef(e.target.value)} placeholder="e.g. M-Pesa transaction code"/></CcField>
      <CcField label="Notes (internal)"><input className="senda-input" style={CC_INPUT} value={notes} onChange={e => setNotes(e.target.value)}/></CcField>
    </CcModal>
  );
}

// Pick an organization from the full list (newest sign-ups included); typing narrows it.
function CcTenantPicker({ onPick, onLogout }) {
  const PAGE = 50;
  const [q, setQ] = useState('');
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [picked, setPicked] = useState(null);

  const load = useCallback((offset, replace) => {
    setLoading(true);
    return adminFetch(`/call-center/tenants?q=${encodeURIComponent(q.trim())}&limit=${PAGE}&offset=${offset}`, {}, onLogout)
      .then(res => {
        if (!res.success) return;
        setRows(prev => replace ? (res.data || []) : [...prev, ...(res.data || [])]);
        setTotal(res.total ?? 0);
        setHasMore(!!res.has_more);
      })
      .finally(() => setLoading(false));
  }, [q, onLogout]);

  useEffect(() => {
    if (picked) return undefined;
    if (q.trim().length < 2) { setRows([]); setTotal(0); setHasMore(false); setLoading(false); return undefined; }
    const t = setTimeout(() => load(0, true), 250);
    return () => clearTimeout(t);
  }, [q, picked, load]);

  const choose = (t) => { setPicked(t); onPick(t.id); };
  const planBadge = (t) => t.plan
    ? <span style={{ fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99, background: t.is_trial ? '#ede9fe' : '#dcfce7', color: t.is_trial ? '#6d28d9' : '#166534', whiteSpace:'nowrap' }}>{t.plan}{t.is_trial ? ' · trial' : ''}</span>
    : <span style={{ fontSize:12, color:'#64748b', whiteSpace:'nowrap' }}>no plan</span>;

  if (picked) {
    return (
      <CcField label="Organization">
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8, background:'#eff6ff', border:'1px solid #bfdbfe', borderRadius:8, padding:'8px 12px', fontSize:13 }}>
          <span style={{ minWidth:0 }}><strong>{picked.name}</strong><br/><span style={{ color:'#64748b', fontSize:12 }}>{picked.owner_email}</span></span>
          <span style={{ display:'flex', alignItems:'center', gap:10 }}>
            {planBadge(picked)}
            <button type="button" onClick={() => { setPicked(null); onPick(''); }} style={{ border:'none', background:'none', cursor:'pointer', color:BRAND, fontSize:12, fontWeight:700 }}>Change</button>
          </span>
        </div>
      </CcField>
    );
  }
  return (
    <CcField label={`Organization${total && q.trim().length >= 2 ? ` (${total.toLocaleString()} found)` : ''}`}>
      <input className="senda-input" style={CC_INPUT} value={q} onChange={e => setQ(e.target.value)} placeholder="Search by name, email, phone number or sender ID" autoFocus/>
      {q.trim().length < 2 ? null : <div style={{ border:'1px solid #e2e8f0', borderRadius:8, marginTop:6, maxHeight:220, overflowY:'auto', background:'#fff' }}>
        {rows.map(t => (
          <div key={t.id} onClick={() => choose(t)}
            onMouseEnter={e => { e.currentTarget.style.background = '#f8fafc'; }} onMouseLeave={e => { e.currentTarget.style.background = '#fff'; }}
            style={{ padding:'8px 12px', cursor:'pointer', fontSize:13, borderBottom:'1px solid #f1f5f9', display:'flex', justifyContent:'space-between', alignItems:'center', gap:8 }}>
            <span style={{ minWidth:0 }}>
              <strong style={{ display:'block', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{t.name}</strong>
              <span style={{ color:'#64748b', fontSize:12 }}>{t.owner_email || '—'}</span>
            </span>
            {planBadge(t)}
          </div>
        ))}
        {loading && <div style={{ padding:10, textAlign:'center', color:'#64748b', fontSize:12 }}>Loading…</div>}
        {!loading && rows.length === 0 && <div style={{ padding:14, textAlign:'center', color:'#64748b', fontSize:13 }}>No organizations found.</div>}
        {!loading && hasMore && (
          <button type="button" onClick={() => load(rows.length, false)} style={{ width:'100%', padding:10, border:'none', background:'#f8fafc', color:BRAND, fontWeight:700, fontSize:12, cursor:'pointer' }}>
            Load more
          </button>
        )}
      </div>}
    </CcField>
  );
}

function CcTrialDialog({ plans, onClose, onConfirm, onLogout }) {
  const [tenantId, setTenantId] = useState('');
  const [plan, setPlan] = useState(plans[0]?.key || '');
  const [days, setDays] = useState(14);
  const [mode, setMode] = useState('all');          // all | plan | some
  const [chosen, setChosen] = useState({});
  const [notes, setNotes] = useState('');
  const [force, setForce] = useState(false);
  const [busy, setBusy] = useState(false);
  const picked = Object.keys(CC_FLAG_LABELS).filter(k => chosen[k]);
  const body = () => ({
    tenant_id: tenantId, plan, days: Number(days) || 14, notes, force,
    ...(mode === 'all' ? { features: 'all' } : mode === 'some' ? { features: picked } : {}),
  });
  return (
    <CcModal title="Start a free trial" onClose={onClose} width={500}
      footer={<>
        <button className="senda-btn" onClick={onClose} disabled={busy} style={{ height:34, padding:'0 14px', border:'1px solid #e2e8f0', background:'#fff', borderRadius:8, cursor:'pointer' }}>Cancel</button>
        <button className="senda-btn senda-btn-primary" disabled={busy || !tenantId || !plan} style={{ height:34, padding:'0 16px' }}
          onClick={async () => { setBusy(true); await onConfirm(body()); setBusy(false); }}>{busy ? 'Starting…' : 'Start trial'}</button>
      </>}>
      <div style={{ fontSize:12, color:'#64748b' }}>
        The plan sets the limits (agents, numbers, menus, minutes); the options below set which features are switched on. The customer is emailed and notified in the app, and again before it ends.
      </div>
      <CcTenantPicker onPick={setTenantId} onLogout={onLogout}/>
      <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr', gap:10 }}>
        <CcField label="Plan (limits)"><select className="senda-input" style={CC_INPUT} value={plan} onChange={e => setPlan(e.target.value)}>{plans.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></CcField>
        <CcField label="Days" hint="1–90"><input className="senda-input" style={CC_INPUT} type="number" min="1" max="90" value={days} onChange={e => setDays(e.target.value)}/></CcField>
      </div>
      <div style={{ fontSize:12, fontWeight:700, color:'#0f172a' }}>Features during the trial</div>
      {[['all', 'Every feature'], ['plan', "Only what the plan includes"], ['some', 'Only the features I choose']].map(([v, label]) => (
        <label key={v} style={{ display:'flex', gap:8, alignItems:'center', fontSize:13 }}>
          <input type="radio" name="trial-mode" checked={mode === v} onChange={() => setMode(v)}/> {label}
        </label>
      ))}
      {mode === 'some' && (
        <div style={{ paddingLeft:22, display:'flex', flexDirection:'column', gap:6 }}>
          {Object.entries(CC_FLAG_LABELS).map(([k, label]) => (
            <label key={k} style={{ display:'flex', gap:8, alignItems:'center', fontSize:13 }}>
              <input type="checkbox" checked={!!chosen[k]} onChange={e => setChosen({ ...chosen, [k]: e.target.checked })}/> {label}
            </label>
          ))}
        </div>
      )}
      <CcField label="Notes (internal)"><input className="senda-input" style={CC_INPUT} value={notes} onChange={e => setNotes(e.target.value)}/></CcField>
      <label style={{ display:'flex', gap:8, alignItems:'center', fontSize:12, color:'#92400e' }}>
        <input type="checkbox" checked={force} onChange={e => setForce(e.target.checked)}/>
        Override: allow a repeat trial, or replace a paid plan
      </label>
    </CcModal>
  );
}

function CcAssignDialog({ plans, onClose, onConfirm, onLogout }) {
  const [tenantId, setTenantId] = useState('');
  const [plan, setPlan] = useState(plans[0]?.key || '');
  const [months, setMonths] = useState(1);
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <CcModal title="Put an organization on a plan" onClose={onClose} width={440}
      footer={<>
        <button className="senda-btn" onClick={onClose} disabled={busy} style={{ height:34, padding:'0 14px', border:'1px solid #e2e8f0', background:'#fff', borderRadius:8, cursor:'pointer' }}>Cancel</button>
        <button className="senda-btn senda-btn-primary" disabled={busy || !tenantId.trim() || !plan} style={{ height:34, padding:'0 16px' }}
          onClick={async () => { setBusy(true); await onConfirm({ tenant_id: tenantId.trim(), plan, months: Number(months) || 1, payment_reference: ref }); setBusy(false); }}>{busy ? 'Saving…' : 'Assign'}</button>
      </>}>
      <CcTenantPicker onPick={setTenantId} onLogout={onLogout}/>
      <CcField label="Plan"><select className="senda-input" style={CC_INPUT} value={plan} onChange={e => setPlan(e.target.value)}>{plans.map(p => <option key={p.key} value={p.key}>{p.name}</option>)}</select></CcField>
      <CcField label="Months paid for"><input className="senda-input" style={CC_INPUT} type="number" min="1" max="36" value={months} onChange={e => setMonths(e.target.value)}/></CcField>
      <CcField label="Payment reference"><input className="senda-input" style={CC_INPUT} value={ref} maxLength={120} onChange={e => setRef(e.target.value)}/></CcField>
    </CcModal>
  );
}

// ── Plan expiry notices (Call Center Plans > "Plan expiry notices") ─────────────
const EXN_BASE = '/call-center/expiry-notices';

const EXN_SMS_MAX = 320;

const EXN_BTN = { height:34, padding:'0 14px', fontSize:13, fontWeight:700, borderRadius:8, border:'1px solid #e2e8f0', background:'#fff', cursor:'pointer' };

// "7, 1" -> { list:[7,1], error:'' }
function exnParseDays(text) {
  const parts = String(text || '').split(/[\s,;]+/).filter(Boolean);
  const list = [];
  for (const p of parts) {
    if (!/^\d+$/.test(p)) return { list: [], error: `"${p}" is not a whole number.` };
    const n = Number(p);
    if (n < 1 || n > 60) return { list: [], error: `${n} is outside 1-60.` };
    if (list.includes(n)) return { list: [], error: `${n} is listed twice.` };
    list.push(n);
  }
  if (list.length > 8) return { list, error: 'Use at most 8 values.' };
  list.sort((a, b) => b - a);
  return { list, error: '' };
}

const exnLines = (text) => String(text || '').split(/[\n,;]+/).map(s => s.trim()).filter(Boolean);

const exnDate = (d) => d ? new Date(d).toLocaleDateString() : '—';

const exnStatusBadge = (s) => {
  const m = { sent:['#dcfce7','#166534'], failed:['#fee2e2','#991b1b'], skipped:['#f1f5f9','#475569'] }[s] || ['#f1f5f9','#475569'];
  return <span style={{ background:m[0], color:m[1], fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99 }}>{s || '—'}</span>;
};

function ExnSwitch({ label, checked, onChange, disabled, hint }) {
  return (
    <label style={{ display:'flex', gap:8, alignItems:'flex-start', fontSize:13, color: disabled ? '#94a3b8' : '#0f172a', cursor: disabled ? 'default' : 'pointer' }}>
      <input type="checkbox" style={{ marginTop:3 }} checked={!!checked} disabled={disabled} onChange={e => onChange(e.target.checked)}/>
      <span>{label}{hint && <span style={{ display:'block', fontSize:12, color:'#64748b' }}>{hint}</span>}</span>
    </label>
  );
}

function ExnDaysField({ label, text, setText, hint }) {
  const { list, error } = exnParseDays(text);
  return (
    <CcField label={label} hint={hint}>
      <input className="senda-input" style={{ ...CC_INPUT, borderColor: error ? RED : undefined }} value={text} onChange={e => setText(e.target.value)} placeholder="e.g. 7, 1"/>
      <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:6, minHeight:22 }}>
        {error
          ? <span style={{ fontSize:12, color:RED }}>{error}</span>
          : list.length === 0
            ? <span style={{ fontSize:12, color:'#64748b' }}>No warnings before the end date.</span>
            : list.map(n => <span key={n} style={{ background:'#eff6ff', color:'#084BB3', fontSize:12, fontWeight:700, padding:'2px 10px', borderRadius:99 }}>{n} day{n === 1 ? '' : 's'} before</span>)}
      </div>
    </CcField>
  );
}

function ExnErrorBox({ message, onRetry }) {
  return (
    <div style={{ padding:14, background:'#fef2f2', border:'1px solid #fecaca', borderRadius:8, color:'#991b1b', fontSize:13, display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, flexWrap:'wrap' }}>
      <span>{message}</span>
      {onRetry && <button className="senda-btn" onClick={onRetry} style={EXN_BTN}>Retry</button>}
    </div>
  );
}

function ExnSmsBox({ label, value, onChange, placeholders }) {
  const sample = { '{organization}':'Acme Ltd', '{plan}':'Business', '{date}':'25 Nov 2026', '{days}':'3' };
  const preview = String(value || '').replace(/\{(organization|plan|date|days)\}/g, m => sample[m]);
  const over = (value || '').length > EXN_SMS_MAX;
  return (
    <CcField label={label} hint={`Placeholders: ${placeholders.join('  ')}`}>
      <textarea className="senda-input" rows={3} style={{ height:'auto', padding:8, fontSize:13, borderColor: over ? RED : undefined }} value={value || ''} onChange={e => onChange(e.target.value)}/>
      <div style={{ fontSize:12, color: over ? RED : '#94a3b8', textAlign:'right' }}>{(value || '').length} / {EXN_SMS_MAX}</div>
      <div style={{ fontSize:12, background:'#f8fafc', border:'1px dashed #cbd5e1', borderRadius:8, padding:'6px 10px', color:'#334155' }}>
        <span style={{ fontSize:12, fontWeight:700, color:'#64748b'}}>Preview </span>{preview || '—'}
      </div>
    </CcField>
  );
}

// Part 1: platform-wide settings
function ExnSettingsCard({ onLogout, setToast }) {
  const [s, setS] = useState(null);
  const [paidTxt, setPaidTxt] = useState('');
  const [trialTxt, setTrialTxt] = useState('');
  const [loadErr, setLoadErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState(null);

  const load = useCallback(() => {
    setLoadErr(null);
    return adminFetch(`${EXN_BASE}/settings`, {}, onLogout)
      .then(res => {
        if (!res.success) { setLoadErr(res.error?.message || 'Could not load the settings.'); return; }
        const d = res.data || {};
        setS(d); setPaidTxt((d.paid_days || []).join(', ')); setTrialTxt((d.trial_days || []).join(', '));
      })
      .catch(e => setLoadErr(e.message || 'Could not load the settings.'));
  }, [onLogout]);
  useEffect(() => { load(); }, [load]);

  if (loadErr) return <div className="senda-card" style={{ padding:18 }}><ExnErrorBox message={loadErr} onRetry={load}/></div>;
  if (!s) return <div className="senda-card" style={{ padding:18 }}><LoadingState label="Loading settings..."/></div>;

  const set = (k, v) => setS(prev => ({ ...prev, [k]: v }));
  const paid = exnParseDays(paidTxt), trial = exnParseDays(trialTxt);
  const smsBad = (s.sms_text_expiring || '').length > EXN_SMS_MAX || (s.sms_text_ended || '').length > EXN_SMS_MAX;
  const invalid = !!paid.error || !!trial.error || smsBad;
  const placeholders = s.placeholders || ['{organization}', '{plan}', '{date}', '{days}'];

  const save = async () => {
    setBusy(true); setSaveErr(null);
    const body = {
      enabled: !!s.enabled, paid_days: paid.list, trial_days: trial.list,
      notify_ended: !!s.notify_ended, notify_payment_failed: !!s.notify_payment_failed,
      email_enabled: !!s.email_enabled, sms_enabled: !!s.sms_enabled, whatsapp_enabled: !!s.whatsapp_enabled,
      sms_text_expiring: s.sms_text_expiring || '', sms_text_ended: s.sms_text_ended || '',
      whatsapp_template_name: s.whatsapp_template_name || '', whatsapp_template_language: s.whatsapp_template_language || '',
    };
    try {
      const res = await adminFetch(`${EXN_BASE}/settings`, { method:'PUT', body: JSON.stringify(body) }, onLogout);
      if (res.success) {
        setToast({ type:'success', message:'Expiry notice settings saved.' });
        if (res.data) { setS(res.data); setPaidTxt((res.data.paid_days || []).join(', ')); setTrialTxt((res.data.trial_days || []).join(', ')); }
      } else { setSaveErr(res.error?.message || 'Could not save.'); }
    } catch (e) { setSaveErr(e.message || 'Could not save.'); }
    setBusy(false);
  };

  return (
    <div className="senda-card" style={{ padding:18, display:'flex', flexDirection:'column', gap:14 }}>
      <div>
        <div style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>1. When to warn</div>
        <div style={{ fontSize:12, color:'#64748b' }}>Platform-wide rules. The normal plan emails to account users keep working; extra contacts per organization are set in part 2.</div>
      </div>
      <ExnSwitch label={<strong>Send plan expiry notices</strong>} checked={s.enabled} onChange={v => set('enabled', v)} hint="Master switch. Off means nobody gets a notice from this feature."/>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(240px, 1fr))', gap:14 }}>
        <ExnDaysField label="Paid plans: warn this many days before" text={paidTxt} setText={setPaidTxt} hint="Whole numbers 1-60, up to 8, e.g. 7, 1"/>
        <ExnDaysField label="Free trials: warn this many days before" text={trialTxt} setText={setTrialTxt} hint="Whole numbers 1-60, up to 8, e.g. 3, 1"/>
      </div>
      <div style={{ display:'flex', gap:22, flexWrap:'wrap' }}>
        <ExnSwitch label="Tell them when the plan has ended" checked={s.notify_ended} onChange={v => set('notify_ended', v)}/>
        <ExnSwitch label="Tell them when a payment fails" checked={s.notify_payment_failed} onChange={v => set('notify_payment_failed', v)}/>
      </div>
      <div>
        <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginBottom:6 }}>Channels</div>
        <div style={{ display:'flex', gap:22, flexWrap:'wrap' }}>
          <ExnSwitch label="Email" checked={s.email_enabled} onChange={v => set('email_enabled', v)}/>
          <ExnSwitch label="SMS" checked={s.sms_enabled} onChange={v => set('sms_enabled', v)}/>
          <ExnSwitch label="WhatsApp" checked={s.whatsapp_enabled} onChange={v => set('whatsapp_enabled', v)}/>
        </div>
      </div>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(300px, 1fr))', gap:14 }}>
        <ExnSmsBox label="SMS text: plan ending soon" value={s.sms_text_expiring} onChange={v => set('sms_text_expiring', v)} placeholders={placeholders}/>
        <ExnSmsBox label="SMS text: plan ended" value={s.sms_text_ended} onChange={v => set('sms_text_ended', v)} placeholders={placeholders}/>
      </div>
      <div>
        <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginBottom:6 }}>WhatsApp template</div>
        <div style={{ display:'grid', gridTemplateColumns:'2fr 1fr', gap:10 }}>
          <CcField label="Template name"><input className="senda-input" style={CC_INPUT} value={s.whatsapp_template_name || ''} onChange={e => set('whatsapp_template_name', e.target.value)}/></CcField>
          <CcField label="Language"><input className="senda-input" style={CC_INPUT} value={s.whatsapp_template_language || ''} onChange={e => set('whatsapp_template_language', e.target.value)} placeholder="en"/></CcField>
        </div>
        <div style={{ fontSize:12, padding:'8px 10px', borderRadius:8, background: s.whatsapp_ready ? '#f0fdf4' : '#fffbeb', color: s.whatsapp_ready ? '#166534' : '#92400e' }}>
          {s.whatsapp_ready
            ? 'WhatsApp is ready: an approved template is configured.'
            : 'WhatsApp is not ready yet, so WhatsApp notices will be skipped.'}
          {' '}WhatsApp needs an approved template with 4 body variables in this order: organization, plan, end date, days left.
        </div>
      </div>
      {saveErr && <ExnErrorBox message={saveErr}/>}
      <div style={{ display:'flex', gap:10, alignItems:'center' }}>
        <button className="senda-btn senda-btn-primary" disabled={busy || invalid} onClick={save} style={{ height:36, padding:'0 18px' }}>{busy ? 'Saving…' : 'Save settings'}</button>
        {invalid && <span style={{ fontSize:12, color:RED }}>Fix the highlighted fields first.</span>}
      </div>
    </div>
  );
}

// Part 2: per-organization recipients + test
function ExnTenantForm({ tenantId, onLogout, setToast, onSaved }) {
  const [d, setD] = useState(null);
  const [f, setF] = useState(null);
  const [loadErr, setLoadErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState(null);
  const [testEvent, setTestEvent] = useState('expiring');
  const [testing, setTesting] = useState(false);
  const [testRes, setTestRes] = useState(null);
  const [testErr, setTestErr] = useState(null);

  const load = useCallback(() => {
    setLoadErr(null); setD(null); setTestRes(null);
    return adminFetch(`${EXN_BASE}/tenant/${tenantId}`, {}, onLogout)
      .then(res => {
        if (!res.success) { setLoadErr(res.error?.message || 'Could not load this organization.'); return; }
        const x = res.data || {};
        setD(x);
        setF({
          use_extra: !!x.use_extra, include_account_users: !!x.include_account_users,
          emails: (x.emails || []).join('\n'), phones: (x.phones || []).join('\n'),
          email_enabled: !!x.email_enabled, sms_enabled: !!x.sms_enabled, whatsapp_enabled: !!x.whatsapp_enabled,
          override: x.paid_days_override != null || x.trial_days_override != null,
          paid: (x.paid_days_override || []).join(', '), trial: (x.trial_days_override || []).join(', '),
        });
      })
      .catch(e => setLoadErr(e.message || 'Could not load this organization.'));
  }, [tenantId, onLogout]);
  useEffect(() => { load(); }, [load]);

  if (loadErr) return <ExnErrorBox message={loadErr} onRetry={load}/>;
  if (!d || !f) return <LoadingState label="Loading organization..."/>;

  const set = (k, v) => setF(prev => ({ ...prev, [k]: v }));
  const paid = exnParseDays(f.paid), trial = exnParseDays(f.trial);
  const invalid = f.override && (!!paid.error || !!trial.error);
  const plan = d.current_plan;

  const save = async () => {
    setBusy(true); setSaveErr(null);
    const body = {
      use_extra: f.use_extra, include_account_users: f.include_account_users,
      emails: exnLines(f.emails), phones: exnLines(f.phones),
      email_enabled: f.email_enabled, sms_enabled: f.sms_enabled, whatsapp_enabled: f.whatsapp_enabled,
      paid_days_override: f.override ? paid.list : null,
      trial_days_override: f.override ? trial.list : null,
    };
    try {
      const res = await adminFetch(`${EXN_BASE}/tenant/${tenantId}`, { method:'PUT', body: JSON.stringify(body) }, onLogout);
      if (res.success) { setToast({ type:'success', message:`Saved notice contacts for ${d.tenant_name}.` }); if (onSaved) onSaved(); await load(); }
      else setSaveErr(res.error?.message || 'Could not save.');
    } catch (e) { setSaveErr(e.message || 'Could not save.'); }
    setBusy(false);
  };

  const sendTest = async () => {
    const emails = exnLines(f.emails), phones = exnLines(f.phones);
    if (!window.confirm(`Send a test "${testEvent === 'ended' ? 'plan ended' : 'ending soon'}" notice to ${emails.length} email(s) and ${phones.length} phone number(s) typed below? Real messages will be sent.`)) return;
    setTesting(true); setTestErr(null); setTestRes(null);
    const channels = [f.email_enabled && 'email', f.sms_enabled && 'sms', f.whatsapp_enabled && 'whatsapp'].filter(Boolean);
    try {
      const res = await adminFetch(`${EXN_BASE}/test`, { method:'POST', body: JSON.stringify({ tenant_id: tenantId, event: testEvent, emails, phones, channels }) }, onLogout);
      if (res.success) setTestRes(res.data?.results || []);
      else setTestErr(res.error?.message || 'The test did not run.');
    } catch (e) { setTestErr(e.message || 'The test did not run.'); }
    setTesting(false);
  };

  const testEmails = exnLines(f.emails), testPhones = exnLines(f.phones);
  const chNames = [f.email_enabled && 'Email', f.sms_enabled && 'SMS', f.whatsapp_enabled && 'WhatsApp'].filter(Boolean);

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
      <div style={{ background:'#f8fafc', borderRadius:8, padding:'10px 12px', fontSize:13 }}>
        <strong>{d.tenant_name}</strong>
        <div style={{ color:'#64748b', fontSize:12 }}>
          {plan ? <>Current plan: <strong>{plan.name}</strong>{plan.is_trial ? ' (free trial)' : ''}, ends {exnDate(plan.period_end)}{plan.days_left != null ? ` (${plan.days_left} day${plan.days_left === 1 ? '' : 's'} left)` : ''}</> : 'No active plan.'}
        </div>
      </div>
      <div>
        <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginBottom:4 }}>Account users who already get the normal email</div>
        {(d.account_users || []).length === 0
          ? <div style={{ fontSize:12, color:'#64748b' }}>No account users found.</div>
          : <div style={{ fontSize:12, color:'#475569', display:'flex', flexDirection:'column', gap:2 }}>{d.account_users.map((u, i) => <span key={i}>{u.name || '—'} · {u.email}</span>)}</div>}
        <div style={{ marginTop:8 }}>
          <ExnSwitch label="Also email the account owners/admins" checked={f.include_account_users} onChange={v => set('include_account_users', v)}/>
        </div>
      </div>
      <ExnSwitch label={<strong>Also notify the extra contacts below</strong>} checked={f.use_extra} onChange={v => set('use_extra', v)}/>
      <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(240px, 1fr))', gap:14 }}>
        <CcField label="Extra emails" hint="One per line.">
          <textarea className="senda-input" rows={4} style={{ height:'auto', padding:8, fontSize:13 }} value={f.emails} onChange={e => set('emails', e.target.value)}/>
        </CcField>
        <CcField label="Extra phone numbers" hint="One per line. International format, e.g. +255712345678. Tanzania numbers like 0712345678 are accepted.">
          <textarea className="senda-input" rows={4} style={{ height:'auto', padding:8, fontSize:13 }} value={f.phones} onChange={e => set('phones', e.target.value)}/>
        </CcField>
      </div>
      <div>
        <div style={{ fontSize:12, fontWeight:700, color:'#0f172a', marginBottom:6 }}>Channels for this organization</div>
        <div style={{ display:'flex', gap:22, flexWrap:'wrap' }}>
          <ExnSwitch label="Email" checked={f.email_enabled} onChange={v => set('email_enabled', v)}/>
          <ExnSwitch label="SMS" checked={f.sms_enabled} onChange={v => set('sms_enabled', v)}/>
          <ExnSwitch label="WhatsApp" checked={f.whatsapp_enabled} onChange={v => set('whatsapp_enabled', v)}/>
        </div>
      </div>
      <ExnSwitch label="Use different days for this organization" checked={f.override} onChange={v => set('override', v)}/>
      {f.override && (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(240px, 1fr))', gap:14 }}>
          <ExnDaysField label="Paid plan: days before the end" text={f.paid} setText={v => set('paid', v)} hint="1-60, up to 8"/>
          <ExnDaysField label="Trial: days before the end" text={f.trial} setText={v => set('trial', v)} hint="1-60, up to 8"/>
        </div>
      )}
      {saveErr && <ExnErrorBox message={saveErr}/>}
      <div><button className="senda-btn senda-btn-primary" disabled={busy || invalid} onClick={save} style={{ height:36, padding:'0 18px' }}>{busy ? 'Saving…' : 'Save for this organization'}</button></div>

      <div style={{ borderTop:'1px solid #e2e8f0', paddingTop:14, display:'flex', flexDirection:'column', gap:10 }}>
        <div style={{ fontSize:14, fontWeight:700, color:'#0f172a' }}>Send a test</div>
        <div style={{ display:'flex', gap:14, flexWrap:'wrap', fontSize:13 }}>
          <label><input type="radio" name="exn-test-event" checked={testEvent === 'expiring'} onChange={() => setTestEvent('expiring')}/> Ending soon</label>
          <label><input type="radio" name="exn-test-event" checked={testEvent === 'ended'} onChange={() => setTestEvent('ended')}/> Plan ended</label>
        </div>
        <div style={{ fontSize:12, color:'#475569', background:'#fffbeb', border:'1px solid #fde68a', borderRadius:8, padding:'8px 10px' }}>
          This will go only to what is typed in the boxes above (not saved ones, not the account users): {testEmails.length ? testEmails.join(', ') : 'no emails'}; {testPhones.length ? testPhones.join(', ') : 'no phone numbers'}. Channels: {chNames.length ? chNames.join(', ') : 'none switched on'}.
        </div>
        <div><button className="senda-btn" disabled={testing || chNames.length === 0 || (testEmails.length + testPhones.length) === 0} onClick={sendTest} style={EXN_BTN}>{testing ? 'Sending…' : 'Send test'}</button></div>
        {testErr && <ExnErrorBox message={testErr}/>}
        {testRes && (testRes.length === 0
          ? <div style={{ fontSize:12, color:'#64748b' }}>Nothing was sent: no matching recipients.</div>
          : <div className="senda-table-wrap"><table className="senda-table">
              <thead><tr><th>Channel</th><th>Recipient</th><th>Result</th><th>Error</th></tr></thead>
              <tbody>{testRes.map((r, i) => <tr key={i}><td style={{ textTransform:'capitalize' }}>{r.channel}</td><td>{r.recipient || '—'}</td><td>{exnStatusBadge(r.status)}</td><td style={{ fontSize:12, color:RED }}>{r.error || ''}</td></tr>)}</tbody>
            </table></div>)}
      </div>
    </div>
  );
}

// Part 3: upcoming expiries
function ExnUpcoming({ onLogout, onOpen, refreshKey }) {
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const load = useCallback(() => {
    setErr(null); setRows(null);
    return adminFetch(`${EXN_BASE}/upcoming?days=${days}`, {}, onLogout)
      .then(res => { if (res.success) setRows(res.data || []); else setErr(res.error?.message || 'Could not load upcoming expiries.'); })
      .catch(e => setErr(e.message || 'Could not load upcoming expiries.'));
  }, [days, onLogout]);
  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <div className="senda-card" style={{ padding:18 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:12 }}>
        <div style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>3. Coming up</div>
        <div style={{ display:'flex', gap:6 }}>
          {[14, 30, 60].map(n => (
            <button key={n} onClick={() => setDays(n)} style={{ height:28, padding:'0 12px', fontSize:12, fontWeight:700, borderRadius:99, border:'none', cursor:'pointer', background: days === n ? '#0f172a' : '#f1f5f9', color: days === n ? '#fff' : '#475569' }}>{n} days</button>
          ))}
        </div>
      </div>
      {err ? <ExnErrorBox message={err} onRetry={load}/>
        : rows === null ? <LoadingState label="Loading..."/>
        : rows.length === 0 ? <div style={{ padding:24, textAlign:'center', color:'#64748b', fontSize:13 }}>No plans end in the next {days} days.</div>
        : (
          <div className="senda-table-wrap"><table className="senda-table">
            <thead><tr><th>Organization</th><th>Plan</th><th>Ends on</th><th>Days left</th><th>Notices already sent</th><th>Extra contacts</th></tr></thead>
            <tbody>
              {rows.map(r => {
                const soon = r.days_left != null && r.days_left <= 7;
                return (
                  <tr key={r.tenant_id} onClick={() => onOpen(r.tenant_id)} style={{ cursor:'pointer', background: soon ? '#fff7ed' : undefined }}>
                    <td style={{ fontWeight:700 }}>{r.tenant_name}</td>
                    <td>{r.plan}{r.is_trial && <span style={{ marginLeft:6, background:'#ede9fe', color:'#6d28d9', fontSize:12, fontWeight:700, padding:'1px 6px', borderRadius:99 }}>TRIAL</span>}</td>
                    <td>{exnDate(r.period_end)}</td>
                    <td style={{ fontWeight:700, color: soon ? '#c2410c' : undefined }}>{r.days_left}</td>
                    <td style={{ fontSize:12 }}>{(r.notices_sent || []).length ? r.notices_sent.map(n => `${n}d`).join(', ') : 'none yet'}</td>
                    <td style={{ fontSize:12 }}>{r.extra_emails || 0} email, {r.extra_phones || 0} phone</td>
                  </tr>
                );
              })}
            </tbody>
          </table></div>
        )}
    </div>
  );
}

// Part 4: sent notices log
function ExnLog({ onLogout, refreshKey }) {
  const [tenantId, setTenantId] = useState('');
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [pickerKey, setPickerKey] = useState(0);
  const load = useCallback(() => {
    setErr(null); setRows(null);
    return adminFetch(`${EXN_BASE}/log?tenant_id=${encodeURIComponent(tenantId)}&limit=100`, {}, onLogout)
      .then(res => { if (res.success) setRows(res.data || []); else setErr(res.error?.message || 'Could not load the log.'); })
      .catch(e => setErr(e.message || 'Could not load the log.'));
  }, [tenantId, onLogout]);
  useEffect(() => { load(); }, [load, refreshKey]);

  return (
    <div className="senda-card" style={{ padding:18 }}>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:10, flexWrap:'wrap', marginBottom:8 }}>
        <div style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>4. Sent notices</div>
        <div style={{ display:'flex', gap:8 }}>
          {tenantId && <button className="senda-btn" style={EXN_BTN} onClick={() => { setTenantId(''); setPickerKey(k => k + 1); }}>Show all organizations</button>}
          <button className="senda-btn" style={EXN_BTN} onClick={load}>Refresh</button>
        </div>
      </div>
      <div style={{ maxWidth:420 }}><CcTenantPicker key={pickerKey} onPick={setTenantId} onLogout={onLogout}/></div>
      <div style={{ fontSize:12, color:'#64748b', marginBottom:10 }}>Pick an organization to filter; otherwise the latest 100 notices across all organizations are shown.</div>
      {err ? <ExnErrorBox message={err} onRetry={load}/>
        : rows === null ? <LoadingState label="Loading..."/>
        : rows.length === 0 ? <div style={{ padding:24, textAlign:'center', color:'#64748b', fontSize:13 }}>No notices have been sent yet.</div>
        : (
          <div className="senda-table-wrap"><table className="senda-table">
            <thead><tr><th>Time</th><th>Organization</th><th>Event</th><th>Channel</th><th>Recipient</th><th>Status</th><th>Error</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td style={{ fontSize:12, whiteSpace:'nowrap' }}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                  <td style={{ fontWeight:700 }}>{r.tenant_name}{r.is_test && <span style={{ marginLeft:6, background:'#f1f5f9', color:'#475569', fontSize:12, fontWeight:700, padding:'1px 6px', borderRadius:99 }}>TEST</span>}</td>
                  <td style={{ fontSize:12 }}>{r.event}</td>
                  <td style={{ textTransform:'capitalize' }}>{r.channel}</td>
                  <td style={{ fontSize:12 }}>{r.recipient}</td>
                  <td>{exnStatusBadge(r.status)}</td>
                  <td style={{ fontSize:12, color:RED }}>{r.error || ''}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
    </div>
  );
}

function CcExpiryNotices({ onLogout }) {
  const [toast, setToast] = useState(null);
  const [sel, setSel] = useState(null);       // { id, viaPicker }
  const [refreshKey, setRefreshKey] = useState(0);
  const formRef = React.useRef(null);

  const openFromTable = (id) => {
    setSel({ id, viaPicker:false });
    setTimeout(() => { if (formRef.current) formRef.current.scrollIntoView({ behavior:'smooth', block:'start' }); }, 50);
  };

  return (
    <div style={{ display:'flex', flexDirection:'column', gap:16 }}>
      {toast && <Toast message={toast.message} type={toast.type} onDone={() => setToast(null)}/>}
      <ExnSettingsCard onLogout={onLogout} setToast={setToast}/>

      <div ref={formRef} className="senda-card" style={{ padding:18, display:'flex', flexDirection:'column', gap:12 }}>
        <div>
          <div style={{ fontSize:16, fontWeight:700, color:'#0f172a' }}>2. Who gets it</div>
          <div style={{ fontSize:12, color:'#64748b' }}>Choose an organization to add extra contacts, change its channels or days, and send a test.</div>
        </div>
        {(!sel || sel.viaPicker) && (
          <CcTenantPicker onPick={(id) => setSel(id ? { id, viaPicker:true } : null)} onLogout={onLogout}/>
        )}
        {sel && !sel.viaPicker && (
          <div><button className="senda-btn" style={EXN_BTN} onClick={() => setSel(null)}>Choose a different organization</button></div>
        )}
        {sel
          ? <ExnTenantForm key={sel.id} tenantId={sel.id} onLogout={onLogout} setToast={setToast} onSaved={() => setRefreshKey(k => k + 1)}/>
          : <div style={{ padding:16, textAlign:'center', color:'#64748b', fontSize:13 }}>No organization chosen yet. Search above, or click a row under “Coming up”.</div>}
      </div>

      <ExnUpcoming onLogout={onLogout} onOpen={openFromTable} refreshKey={refreshKey}/>
      <ExnLog onLogout={onLogout} refreshKey={refreshKey}/>
    </div>
  );
}

export default CallCenterPlansTab;
