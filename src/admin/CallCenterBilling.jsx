// Call-center billing for SENDA staff: reports, one organization's money and balances, payments and refunds, minute packages, commercial settings,
// and the messages and background jobs behind them. Opened from senda-dashboard.jsx, which passes in its own request helpers and organization picker.
import React, { useCallback, useEffect, useState } from 'react';

const API = '/api/admin/v1/call-center/billing';
const VOICE = '/voice/admin/voice-usage/wallets';
const POOLS = { inbound: 'Inbound calls', outbound: 'Outbound calls', shared: 'Inbound and outbound' };
const KINDS = [['', 'All types'], ['plan', 'Plan'], ['annual_fee', 'Annual setup fee'], ['minutes', 'Minutes'], ['sms', 'SMS'], ['refund', 'Refund'], ['adjustment', 'SMS correction']];
const STATUSES = [['', 'Any status'], ['paid', 'Paid'], ['pending', 'Waiting'], ['failed', 'Failed'], ['refunded', 'Refunded'], ['waived', 'Waived']];
const REFUNDABLE = ['plan', 'annual_fee', 'minutes', 'sms', 'sms_custom'];

const tzs = (n, currency = 'TZS') => `${currency} ${Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 0 })}`;
const num = (n) => Number(n || 0).toLocaleString('en-US', { maximumFractionDigits: 1 });
const day = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '');
const when = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(', ', '\n') : '');
const messageOf = (res) => (typeof res?.error === 'string' ? res.error : res?.error?.message) || 'That did not work. Please try again.';
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v != null)).toString();

const box = { padding: 16, marginBottom: 14 };
const grid = (min = 170) => ({ display: 'grid', gridTemplateColumns: `repeat(auto-fit,minmax(${min}px,1fr))`, gap: 12 });
const row = { display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' };
const muted = { fontSize: 12, color: '#64748b' };
const plain = { height: 36, padding: '0 14px', fontSize: 13, fontWeight: 600, borderRadius: 8, border: '1px solid #e2e8f0', background: '#fff', color: '#0f172a', cursor: 'pointer' };
const field = { height: 38, background: '#fff' };

const Ctx = React.createContext(null);
const useAdmin = () => React.useContext(Ctx);

function Btn({ primary, style, ...p }) {
  return <button type="button" className={`senda-btn${primary ? ' senda-btn-primary' : ''}`} {...p} style={{ ...(primary ? { height: 36, padding: '0 16px', fontSize: 13 } : plain), opacity: p.disabled ? 0.55 : 1, ...style }}/>;
}
function Card({ title, actions, children }) {
  return (
    <section className="senda-card" style={box}>
      {(title || actions) && <div style={{ ...row, justifyContent: 'space-between', marginBottom: 12 }}><h4 style={{ fontSize: 15, fontWeight: 700, margin: 0, color: '#0f172a' }}>{title}</h4><div style={row}>{actions}</div></div>}
      {children}
    </section>
  );
}
function Field({ label, hint, children }) {
  return <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#475569' }}>{label}<div style={{ marginTop: 4 }}>{children}</div>{hint && <div style={{ ...muted, fontWeight: 400, marginTop: 3 }}>{hint}</div>}</label>;
}
const Input = (p) => <input className="senda-input" {...p} style={{ ...field, ...p.style }}/>;
const Pick = ({ options, ...p }) => <select className="senda-input" {...p} style={{ ...field, ...p.style }}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
const Check = ({ label, hint, checked, onChange }) => (
  <label style={{ display: 'flex', gap: 9, alignItems: 'flex-start', fontSize: 13, color: '#0f172a', cursor: 'pointer', padding: '5px 0' }}>
    <input type="checkbox" checked={!!checked} onChange={e => onChange(e.target.checked)} style={{ width: 16, height: 16, marginTop: 1 }}/>
    <span>{label}{hint && <span style={{ ...muted, display: 'block' }}>{hint}</span>}</span>
  </label>
);
function Status({ value }) {
  const good = ['paid', 'sent', 'active', 'completed', 'ok'].includes(value), bad = ['failed', 'expired', 'overdue'].includes(value), wait = ['pending', 'due', 'grace', 'awaiting_payment'].includes(value);
  return <span className={`senda-badge ${good ? 'badge-green' : bad ? 'badge-red' : wait ? 'badge-amber' : 'badge-gray'}`} style={{ whiteSpace: 'nowrap' }}>{String(value || '').replace(/_/g, ' ')}</span>;
}
/** A table that scrolls inside its own box, so the page itself never does. */
function Table({ head, rows, empty = 'Nothing here yet.' }) {
  if (!rows.length) return <p style={{ ...muted, fontSize: 13, margin: 0 }}>{empty}</p>;
  return (
    <div className="senda-table-wrap" style={{ overflowX: 'auto' }}>
      <table className="senda-table">
        <thead><tr>{head.map((h, i) => <th key={h + i} scope="col" style={{ whiteSpace: 'nowrap' }}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((cells, i) => <tr key={cells.key ?? i}>{cells.map((c, k) => <td key={k} style={{ fontVariantNumeric: 'tabular-nums', whiteSpace: typeof c === 'string' && c.includes('\n') ? 'pre' : undefined }}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}
const keyed = (key, cells) => Object.assign(cells, { key });
function Figures({ items }) {
  return <dl style={{ ...grid(150), margin: 0 }}>{items.map(([l, v, h]) => <div key={l}><dt style={muted}>{l}</dt><dd style={{ margin: '2px 0 0', fontSize: 16, fontWeight: 700, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>{v}</dd>{h && <div style={muted}>{h}</div>}</div>)}</dl>;
}
/** A small form in a dialog. onSave returns an error message, or nothing when it worked. */
function FormDialog({ title, intro, save = 'Save', danger, onSave, onClose, children }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { const k = (e) => e.key === 'Escape' && onClose(); window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, [onClose]);
  const submit = async (e) => { e.preventDefault(); setBusy(true); setError(''); const message = await onSave(); setBusy(false); if (message) setError(message); };
  return (
    <div onMouseDown={onClose} style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(15,23,42,.5)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 14 }}>
      <form role="dialog" aria-modal="true" aria-label={title} onSubmit={submit} onMouseDown={e => e.stopPropagation()} style={{ background: '#fff', borderRadius: 12, width: '100%', maxWidth: 460, maxHeight: '92vh', overflowY: 'auto', padding: 18, display: 'grid', gap: 12 }}>
        <h4 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: '#0f172a' }}>{title}</h4>
        {intro && <p style={{ ...muted, fontSize: 13, margin: 0 }}>{intro}</p>}
        {children}
        {error && <div role="alert" style={{ background: '#fee2e2', color: '#991b1b', padding: '8px 12px', borderRadius: 8, fontSize: 13 }}>{error}</div>}
        <div style={{ ...row, justifyContent: 'flex-end' }}><Btn onClick={onClose} disabled={busy}>Cancel</Btn>
          <button type="submit" className="senda-btn senda-btn-primary" disabled={busy} style={{ height: 36, padding: '0 16px', fontSize: 13, ...(danger ? { background: '#dc2626' } : {}) }}>{busy ? 'Saving…' : save}</button></div>
      </form>
    </div>
  );
}
/** Load something, show that it is loading or failed, and offer to try again. */
function useLoad(fetcher, deps) {
  const [state, setState] = useState({ data: null, error: '', loading: true });
  const run = useCallback(() => {
    let live = true;
    setState(s => ({ ...s, loading: true }));
    fetcher().then(res => live && setState(res.success ? { data: res.data, error: '', loading: false } : { data: null, error: messageOf(res), loading: false }))
      .catch(() => live && setState({ data: null, error: 'Could not reach the server.', loading: false }));
    return () => { live = false; };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(run, [run]);
  return [state, run];
}
function Loaded({ state, retry, children }) {
  if (state.error) return <Card><div role="alert" style={{ ...row, color: '#991b1b', fontSize: 13 }}>{state.error}<Btn onClick={retry}>Try again</Btn></div></Card>;
  if (!state.data) return <Card><p style={{ ...muted, fontSize: 13, margin: 0 }}>Loading…</p></Card>;
  return children(state.data);
}

// ─── Report ───────────────────────────────────────────────────────────────
function Report() {
  const { get } = useAdmin();
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const now = new Date();
  const [range, setRange] = useState({ from: iso(new Date(now.getFullYear(), now.getMonth(), 1)), to: iso(now) });
  const [state, retry] = useLoad(() => get(`${API}/analytics?${qs(range)}`), [range.from, range.to]);
  const lines = [['plan', 'Monthly plans'], ['annual_fee', 'Annual setup fee'], ['minutes', 'Minutes'], ['sms', 'SMS']];
  return (
    <>
      <div style={{ ...row, marginBottom: 12 }}>
        <Input type="date" aria-label="From" value={range.from} max={range.to} onChange={e => e.target.value && setRange({ ...range, from: e.target.value })} style={{ width: 155 }}/>
        <span style={muted}>to</span>
        <Input type="date" aria-label="To" value={range.to} min={range.from} onChange={e => e.target.value && setRange({ ...range, to: e.target.value })} style={{ width: 155 }}/>
      </div>
      <Loaded state={state} retry={retry}>{d => (
        <>
          <Card title="Money">
            <Table head={['', 'Cash collected', 'Revenue earned', 'Prepaid, still owed']} rows={[
              ...lines.map(([k, l]) => [l, tzs(d.collected[k]), tzs(d.recognized[k]), tzs(d.prepaid[k])]),
              ['Refunds', `- ${tzs(d.collected.refunds)}`, '', ''],
              [<strong key="t">Total</strong>, <strong key="c">{tzs(d.collected.net)}</strong>, <strong key="r">{tzs(d.recognized.total)}</strong>, <strong key="p">{tzs(d.prepaid.total)}</strong>],
            ]}/>
            <p style={{ ...muted, margin: '10px 0 0' }}>Collected is money received in this period. Earned is what customers used up: plans and the annual fee day by day, minutes and SMS as they are used, at the price paid. Prepaid is what customers have paid for and not used yet, as of now.</p>
          </Card>
          <Card title="Customers and payments"><Figures items={[
            ['Active plans', num(d.subscriptions.active)], ['Free trials', num(d.subscriptions.trial)], ['Ended, not renewed', num(d.subscriptions.ended_not_renewed)], ['Failed plan payments', num(d.subscriptions.failed_renewals)],
            ['Payment success', d.payments.success_percent == null ? 'No payments' : `${d.payments.success_percent}%`, `${num(d.payments.paid)} paid, ${num(d.payments.failed)} failed`],
          ]}/></Card>
          <Card title="Minutes and SMS"><Figures items={[
            ['Minutes bought', num(d.minutes.bought)], ['Purchased minutes used', d.minutes.available ? num(d.minutes.used) : 'Not available'], ['Purchased minutes left', d.minutes.available ? num(d.minutes.left) : 'Not available'],
            ['SMS bought', num(d.sms.bought)], ['SMS used', num(d.sms.used)], ['SMS left', num(d.sms.left)],
          ]}/></Card>
          <div style={grid(300)}>
            <Card title="Collected by organization"><Table head={['Organization', 'Collected']} rows={d.by_tenant.map(t => keyed(t.tenant_id, [t.tenant, tzs(t.amount)]))} empty="No payments in this period."/></Card>
            <Card title="Collected by plan"><Table head={['Plan', 'Collected']} rows={d.by_plan.map(p => [p.plan, tzs(p.amount)])} empty="No plan payments in this period."/></Card>
          </div>
        </>
      )}</Loaded>
    </>
  );
}

// ─── One organization ─────────────────────────────────────────────────────
function Organization({ id }) {
  const { get, send, voice, toast } = useAdmin();
  const [state, retry] = useLoad(() => get(`${API}/tenants/${id}`), [id]);
  const [wallet, retryWallet] = useLoad(() => voice(`${VOICE}/${id}/`), [id]);
  const [form, setForm] = useState(null); // {type, ...values}
  const [refunding, setRefunding] = useState(null);
  const set = (patch) => setForm(f => ({ ...f, ...patch }));
  const done = (text) => { setForm(null); toast(text, 'success'); retry(); retryWallet(); };
  const save = async () => {
    if (form.type === 'minutes') {
      const res = await voice(`${VOICE}/${id}/adjust/`, { method: 'POST', body: JSON.stringify({ pool: form.pool, minutes: Number(form.minutes), reason: form.reason, notify: form.notify }) });
      return res.success ? done('Minutes changed.') : messageOf(res);
    }
    if (form.type === 'sms') {
      const res = await send(`${API}/tenants/${id}/adjust-sms`, 'POST', { sms: form.sms, reason: form.reason });
      return res.success ? done('SMS balance changed.') : messageOf(res);
    }
    const res = await send(`${API}/tenants/${id}/annual-fee`, 'POST', { action: form.action, amount: form.amount, reference: form.reference, reason: form.reason });
    return res.success ? done(form.action === 'waive' ? 'Annual fee waived.' : 'Annual fee recorded.') : messageOf(res);
  };
  const reason = <Field label="Reason" hint="Kept in the record with your name."><Input required minLength={3} maxLength={300} value={form?.reason || ''} onChange={e => set({ reason: e.target.value })}/></Field>;
  return (
    <Loaded state={state} retry={retry}>{d => (
      <>
        <Card title={d.tenant.name} actions={d.lock.locked && <Status value="overdue"/>}>
          <Figures items={[
            ['Plan', d.plan.subscription?.plan.name || 'None', <Status key="s" value={d.plan.state}/>], ['Next renewal', day(d.plan.next_renewal) || 'None', d.plan.cancel_at_period_end ? 'Will not be renewed' : ''],
            ['Annual setup fee', { off: 'Not charged', exempt: 'Not charged', none: 'With first plan', paid: d.annual_fee.waived ? 'Waived' : 'Paid', due: 'Due', overdue: 'Overdue' }[d.annual_fee.state], d.annual_fee.period_end ? `Until ${day(d.annual_fee.period_end)}` : ''],
            ['SMS balance', num(d.sms.balance), `${num(d.sms.used_30_days)} used in 30 days`],
          ]}/>
          <div style={{ ...row, marginTop: 14 }}>
            <Btn onClick={() => setForm({ type: 'minutes', pool: 'shared', minutes: '', reason: '', notify: true })}>Add or remove minutes</Btn>
            <Btn onClick={() => setForm({ type: 'sms', sms: '', reason: '' })}>Add or remove SMS</Btn>
            <Btn onClick={() => setForm({ type: 'fee', action: 'paid', amount: Number(d.annual_fee.amount) || '', reference: '', reason: '' })}>Record annual fee</Btn>
          </div>
        </Card>
        <Loaded state={wallet} retry={retryWallet}>{w => (
          <>
            <Card title="Calling minutes">
              {w.purchased.locked && <p style={{ background: '#fef3c7', color: '#78350f', padding: '8px 12px', borderRadius: 8, fontSize: 13, marginTop: 0 }}>{num(w.purchased.locked_minutes)} purchased minutes are locked: {{ subscription: 'the plan has ended', annual_fee: 'the annual setup fee is overdue' }[w.purchased.lock_reason] || w.purchased.lock_reason}.</p>}
              <Table head={['', 'Included', 'Used', 'Purchased, usable', 'Purchased, locked', 'Used beyond both']} rows={w.meters.map(m => [POOLS[m.meter], m.limit == null ? 'Not limited' : num(m.limit), num(m.used), num(m.purchased_usable), num(m.purchased_locked), num(m.uncovered)])}/>
              <p style={{ ...muted, margin: '10px 0 0' }}>Purchased in total {num(w.purchased.purchased)}, used {num(w.purchased.used)}, corrected {num(w.purchased.adjusted)}, refunded {num(w.purchased.refunded)}. Now left: {num(w.purchased.total)}.</p>
            </Card>
            <Card title="Purchased minutes, in and out"><Table head={['When', 'What', 'For', 'Change', 'Balance after', 'Note', 'By']} rows={w.entries.results.map(e => keyed(e.id, [when(e.at), { purchase: 'Bought', usage: 'Used by a call', usage_return: 'Returned', refund: 'Refund', adjustment: 'Correction' }[e.kind], POOLS[e.pool], `${e.minutes > 0 ? '+' : ''}${num(e.minutes)}`, num(e.balance_after), e.reason, e.actor]))} empty="No minutes bought yet."/></Card>
          </>
        )}</Loaded>
        <Card title="Payments"><Payments rows={d.transactions} onRefund={setRefunding}/></Card>
        <Card title="Plan history"><Table head={['Plan', 'Status', 'From', 'To', 'Paid']} rows={d.subscriptions.map(s => keyed(s.id, [`${s.plan?.name || ''}${s.is_trial ? ' (trial)' : ''}`, <Status key="s" value={s.status}/>, day(s.period_start), day(s.period_end), s.amount ? tzs(s.amount, s.currency) : '']))}/></Card>
        <Card title="Annual setup fee history"><Table head={['Status', 'Amount', 'From', 'To', 'Reference', 'Note']} rows={d.annual_fees.map(f => keyed(f.id, [<Status key="s" value={f.status}/>, tzs(f.amount, f.currency), day(f.period_start), day(f.period_end), f.reference || f.number, f.note]))}/></Card>
        <Card title="SMS corrections"><Table head={['When', 'What', 'Change', 'Before', 'After', 'Reason', 'By']} rows={d.sms_adjustments.map(a => keyed(a.id, [when(a.at), a.kind, num(a.sms), num(a.before), num(a.after), a.reason, a.by]))}/></Card>
        <Card title="Messages sent"><Deliveries rows={d.alerts}/></Card>
        <Card title="Staff changes"><Audit rows={d.audit}/></Card>
        {refunding && <RefundDialog payment={refunding} onClose={() => setRefunding(null)} onDone={() => { setRefunding(null); retry(); retryWallet(); }}/>}
        {form && (
          <FormDialog title={{ minutes: 'Add or remove minutes', sms: 'Add or remove SMS', fee: 'Annual setup fee' }[form.type]} onSave={save} onClose={() => setForm(null)}
            intro={{ minutes: 'Changes the purchased balance, which never expires. Use a minus sign to take minutes away.', sms: 'Use a minus sign to take SMS away.', fee: 'Record a fee paid outside the app, or waive one term.' }[form.type]}>
            {form.type === 'minutes' && <>
              <Field label="Minutes for"><Pick options={Object.entries(POOLS)} value={form.pool} onChange={e => set({ pool: e.target.value })}/></Field>
              <Field label="Minutes"><Input required type="number" step="1" value={form.minutes} onChange={e => set({ minutes: e.target.value })}/></Field>
              {Number(form.minutes) > 0 && <Check label="Tell the customer" checked={form.notify} onChange={v => set({ notify: v })}/>}
            </>}
            {form.type === 'sms' && <Field label="SMS"><Input required type="number" step="1" value={form.sms} onChange={e => set({ sms: e.target.value })}/></Field>}
            {form.type === 'fee' && <>
              <Field label="What to do"><Pick options={[['paid', 'Record a payment'], ['waive', 'Waive one term']]} value={form.action} onChange={e => set({ action: e.target.value })}/></Field>
              {form.action === 'paid' && <><Field label="Amount received (TZS)"><Input required type="number" min="1" value={form.amount} onChange={e => set({ amount: e.target.value })}/></Field>
                <Field label="Payment reference"><Input required value={form.reference} onChange={e => set({ reference: e.target.value })}/></Field></>}
            </>}
            {reason}
          </FormDialog>
        )}
      </>
    )}</Loaded>
  );
}
function Organizations() {
  const { TenantPicker, voice, onLogout } = useAdmin();
  const [id, setId] = useState('');
  const [state, retry] = useLoad(() => voice(`${VOICE}/`), []);
  return (
    <>
      <Card><div style={{ maxWidth: 520 }}><TenantPicker key={id ? 'picked' : 'open'} onPick={setId} onLogout={onLogout}/></div>{id && <div style={{ marginTop: 8 }}><Btn onClick={() => setId('')}>All organizations</Btn></div>}</Card>
      {id ? <Organization id={id}/> : (
        <Loaded state={state} retry={retry}>{d => (
          <Card title="Purchased minutes still owed">
            <Figures items={[['Minutes left', num(d.totals.left)], ['Of these, locked', num(d.totals.locked)], ['Worth', tzs(d.totals.value), 'At the price paid'], ['Bought in 30 days', num(d.totals.bought_30_days)], ['Used in 30 days', num(d.totals.used_30_days)]]}/>
            <div style={{ marginTop: 14 }}><Table head={['Organization', 'For', 'Left', 'Used', 'Worth', 'State', '']} rows={d.wallets.map(w => keyed(w.tenant_id + w.pool, [w.tenant, POOLS[w.pool], num(w.balance), num(w.used), tzs(w.value), w.lock_reason ? 'Locked' : 'Usable', <Btn key="o" onClick={() => setId(w.tenant_id)}>Open</Btn>]))} empty="No organization has bought minutes yet."/></div>
          </Card>
        )}</Loaded>
      )}
    </>
  );
}

// ─── Payments, refunds, undelivered payments ──────────────────────────────
function Payments({ rows, onRefund, withTenant }) {
  return <Table head={['When', ...(withTenant ? ['Organization'] : []), 'Type', 'Description', 'Amount', 'Status', 'Reference', '']} rows={rows.map(r => keyed(r.kind + r.id, [
    when(r.date), ...(withTenant ? [r.tenant] : []), r.type, <>{r.description}{r.reason && <span style={{ ...muted, display: 'block' }}>{r.reason}</span>}</>, Number(r.amount) ? <span key="a" style={{ whiteSpace: 'nowrap' }}>{tzs(r.amount, r.currency)}</span> : '', <Status key="s" value={r.status}/>,
    <span key="r" style={{ ...muted, wordBreak: 'break-all' }}>{r.reference || r.number}</span>, r.status === 'paid' && Number(r.amount) > 0 && REFUNDABLE.includes(r.kind) ? <Btn key="b" onClick={() => onRefund(r)}>Refund</Btn> : '',
  ]))} empty="No payments match."/>;
}
function RefundDialog({ payment, onClose, onDone }) {
  const { send, toast } = useAdmin();
  const [f, setF] = useState({ amount: Number(payment.amount), reason: '', reference: '' });
  const save = async () => {
    const res = await send(`${API}/refunds`, 'POST', { kind: payment.kind, id: payment.id, ...f });
    if (!res.success) return messageOf(res);
    toast('Refund recorded.', 'success');
    onDone();
  };
  const taken = { minutes: 'The minutes that are still unused are taken back from the customer.', sms: 'The SMS that are still unused are taken back from the customer.', sms_custom: 'The SMS that are still unused are taken back from the customer.', plan: 'The plan of this payment ends now.', annual_fee: 'The fee counts as unpaid again.' }[payment.kind];
  return (
    <FormDialog title="Record a refund" danger save="Record refund" onClose={onClose} onSave={save} intro={`${payment.description}. Send the money back yourself first: this records it and does not move money. ${taken}`}>
      <Field label={`Amount refunded (${payment.currency})`}><Input required type="number" min="1" max={Number(payment.amount)} value={f.amount} onChange={e => setF({ ...f, amount: e.target.value })}/></Field>
      <Field label="Refund reference"><Input value={f.reference} onChange={e => setF({ ...f, reference: e.target.value })} placeholder="Mobile money code"/></Field>
      <Field label="Reason"><Input required minLength={3} value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })}/></Field>
    </FormDialog>
  );
}
function PaymentsTab() {
  const { get, send, file, toast } = useAdmin();
  const empty = { q: '', kind: '', status: '', from: '', to: '' };
  const [draft, setDraft] = useState(empty);
  const [f, setF] = useState({ ...empty, page: 1 });
  const [state, retry] = useLoad(() => get(`${API}/transactions?${qs(f)}`), [f]);
  const [stuck, retryStuck] = useLoad(() => get(`${API}/reconciliation`), []);
  const [refunding, setRefunding] = useState(null);
  const [delivering, setDelivering] = useState(null);
  const [reason, setReason] = useState('');
  const apply = (patch) => { const next = { ...draft, ...patch }; setDraft(next); setF({ ...next, page: 1 }); };
  return (
    <>
      {stuck.data?.length > 0 && (
        <Card title="Paid but not delivered">
          <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>The payment provider confirmed these, but the SMS were not added. Check each one, then deliver it.</p>
          <Table head={['When', 'Organization', 'Description', 'Amount', '']} rows={stuck.data.map(r => keyed(r.id, [when(r.date), r.tenant, r.description, tzs(r.amount), <Btn key="d" onClick={() => { setReason(''); setDelivering(r); }}>Deliver</Btn>]))}/>
        </Card>
      )}
      <Card>
        <form onSubmit={e => { e.preventDefault(); apply({}); }} style={{ ...row, marginBottom: 12 }}>
          <Input type="search" aria-label="Search payments" placeholder="Organization, description or reference" value={draft.q} onChange={e => setDraft({ ...draft, q: e.target.value })} style={{ width: 280, maxWidth: '100%' }}/>
          <Pick aria-label="Type" options={KINDS} value={draft.kind} onChange={e => apply({ kind: e.target.value })} style={{ width: 160 }}/>
          <Pick aria-label="Status" options={STATUSES} value={draft.status} onChange={e => apply({ status: e.target.value })} style={{ width: 130 }}/>
          <Input type="date" aria-label="From" value={draft.from} onChange={e => apply({ from: e.target.value })} style={{ width: 150 }}/><Input type="date" aria-label="To" value={draft.to} onChange={e => apply({ to: e.target.value })} style={{ width: 150 }}/>
          <button type="submit" className="senda-btn senda-btn-primary" style={{ height: 36, padding: '0 14px', fontSize: 13 }}>Search</button>
          <Btn onClick={async () => { if (!(await file(`${API}/transactions?${qs({ ...f, page: '', export: 'csv' })}`, 'billing-transactions.csv'))) toast('Could not download the file.', 'error'); }}>Download CSV</Btn>
        </form>
        {state.error && <div role="alert" style={{ color: '#991b1b', fontSize: 13 }}>{state.error}</div>}
        {state.data && (
          <div style={{ opacity: state.loading ? 0.6 : 1 }}>
            <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>{num(state.data.count)} records{state.data.from ? ` since ${day(state.data.from)}` : ''}. {Object.entries(state.data.totals).map(([c, v]) => `Paid ${tzs(v.paid, c)}, refunded ${tzs(v.refunded, c)}`).join('. ')}</p>
            <Payments rows={state.data.results} withTenant onRefund={setRefunding}/>
            <Pager data={state.data} onPage={page => setF({ ...f, page })}/>
          </div>
        )}
      </Card>
      {refunding && <RefundDialog payment={refunding} onClose={() => setRefunding(null)} onDone={() => { setRefunding(null); retry(); }}/>}
      {delivering && (
        <FormDialog title="Deliver a paid purchase" save="Deliver" intro={`${delivering.tenant}: ${delivering.description}`} onClose={() => setDelivering(null)} onSave={async () => {
          const res = await send(`${API}/reconciliation`, 'POST', { kind: delivering.kind, id: delivering.id, reason });
          if (!res.success) return messageOf(res);
          setDelivering(null); toast('Delivered.', 'success'); retryStuck(); retry();
        }}><Field label="Reason"><Input required minLength={3} value={reason} onChange={e => setReason(e.target.value)}/></Field></FormDialog>
      )}
    </>
  );
}
function Pager({ data, onPage }) {
  if (data.count <= data.page_size) return null;
  const last = Math.ceil(data.count / data.page_size);
  return <div style={{ ...row, justifyContent: 'flex-end', marginTop: 12 }}><span style={muted}>Page {data.page} of {last}</span><Btn disabled={data.page <= 1} onClick={() => onPage(data.page - 1)}>Previous</Btn><Btn disabled={data.page >= last} onClick={() => onPage(data.page + 1)}>Next</Btn></div>;
}

// ─── Minute packages ──────────────────────────────────────────────────────
function Packages() {
  const { get, send, toast } = useAdmin();
  const [state, retry] = useLoad(() => get(`${API}/packages`), []);
  const [f, setF] = useState(null);
  const set = (patch) => setF(v => ({ ...v, ...patch }));
  const save = async () => {
    const body = { name: f.name, description: f.description, meter: f.meter, minutes: f.minutes, price: f.price, sort_order: f.sort_order || 0, is_popular: !!f.is_popular, is_active: !!f.is_active };
    const res = f.id ? await send(`${API}/packages/${f.id}`, 'PATCH', body) : await send(`${API}/packages`, 'POST', body);
    if (!res.success) return messageOf(res);
    setF(null); toast('Package saved. Customers see it now.', 'success'); retry();
  };
  return (
    <Loaded state={state} retry={retry}>{d => (
      <Card title="Minute packages" actions={<Btn primary onClick={() => setF({ name: '', description: '', meter: 'shared', minutes: '', price: '', sort_order: 10, is_active: true })}>New package</Btn>}>
        <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>Bought minutes never expire. Changing a price or hiding a package never touches minutes already bought. SMS packages are under Plans & Packages. The price for an amount of the customer's choice is under Top-ups and links.</p>
        <Table head={['Name', 'Minutes', 'For', 'Price', 'Per minute', 'State', '']} rows={d.map(p => keyed(p.id, [<>{p.name}{p.is_popular && <span className="senda-badge badge-blue" style={{ marginLeft: 6 }}>Popular</span>}</>, num(p.minutes), POOLS[p.meter], tzs(p.price, p.currency), `${p.currency} ${p.per_minute}`, p.is_active ? 'On sale' : 'Hidden', <Btn key="e" onClick={() => setF({ ...p, price: Number(p.price) })}>Edit</Btn>]))} empty="No packages yet. Customers can't buy minutes by package until you add one."/>
        {f && (
          <FormDialog title={f.id ? `Edit ${f.name}` : 'New minute package'} onSave={save} onClose={() => setF(null)}>
            <Field label="Name"><Input required maxLength={80} value={f.name} onChange={e => set({ name: e.target.value })}/></Field>
            <div style={grid(130)}><Field label="Minutes"><Input required type="number" min="1" value={f.minutes} onChange={e => set({ minutes: e.target.value })}/></Field><Field label="Price (TZS)"><Input required type="number" min="1000" value={f.price} onChange={e => set({ price: e.target.value })}/></Field></div>
            <Field label="Minutes for"><Pick options={Object.entries(POOLS)} value={f.meter} onChange={e => set({ meter: e.target.value })}/></Field>
            <Field label="Short note (optional)"><Input maxLength={200} value={f.description || ''} onChange={e => set({ description: e.target.value })}/></Field>
            <Field label="Order" hint="Lower shows first."><Input type="number" min="0" value={f.sort_order} onChange={e => set({ sort_order: e.target.value })}/></Field>
            <div><Check label="On sale" checked={f.is_active} onChange={v => set({ is_active: v })}/><Check label="Mark as popular" checked={f.is_popular} onChange={v => set({ is_popular: v })}/></div>
          </FormDialog>
        )}
      </Card>
    )}</Loaded>
  );
}

// ─── Settings ─────────────────────────────────────────────────────────────
const days = (text) => String(text).split(/[\s,]+/).filter(Boolean).map(Number);
function SettingsTab() {
  const { get, send, toast } = useAdmin();
  const [state, retry] = useLoad(() => get(`${API}/settings`), []);
  const [audit, retryAudit] = useLoad(() => get(`${API}/audit`), []);
  const [f, setF] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (state.data) setF({ ...state.data, annual_fee_amount: Number(state.data.annual_fee_amount), annual_reminder_days: state.data.annual_reminder_days.join(', '), sms_alert_thresholds: state.data.sms_alert_thresholds.join(', '),
      sms_expiry_days: state.data.sms_expiry_days ?? '', annual_fee_exempt_before: (state.data.annual_fee_exempt_before || '').slice(0, 10) });
  }, [state.data]);
  const set = (k) => (v) => setF(p => ({ ...p, [k]: v?.target ? v.target.value : v }));
  const save = async (e) => {
    e.preventDefault(); setBusy(true); setError('');
    const b = { ...f, annual_reminder_days: days(f.annual_reminder_days), sms_alert_thresholds: days(f.sms_alert_thresholds), sms_expiry_days: f.sms_expiry_days || null };
    ['annual_fee_currency', 'sms_expiry_from', 'updated_at', 'updated_by'].forEach(k => delete b[k]);
    const was = (state.data.annual_fee_exempt_before || '').slice(0, 10);
    // Left alone unless it was edited: when the fee is first switched on, the server exempts the customers who are already here.
    if (f.annual_fee_exempt_before === was) delete b.annual_fee_exempt_before; else b.annual_fee_exempt_before = f.annual_fee_exempt_before ? `${f.annual_fee_exempt_before}T00:00:00+03:00` : null;
    const res = await send(`${API}/settings`, 'PATCH', b);
    setBusy(false);
    if (!res.success) return setError(messageOf(res));
    toast('Settings saved.', 'success'); retry(); retryAudit();
  };
  const n = (k, p) => <Input type="number" min="0" value={f[k]} onChange={set(k)} {...p}/>;
  return (
    <>
      <Loaded state={state} retry={retry}>{d => f && (
        <form onSubmit={save}>
          <Card title="Plans">
            <p style={{ ...muted, fontSize: 13, marginTop: 0 }}>Plan prices, minutes and limits are under Call Center Plans.</p>
            <div style={grid(230)}><Field label="Grace days after a plan ends" hint="The plan and purchased minutes keep working for this long. 0 means none.">{n('subscription_grace_days', { max: 60 })}</Field></div>
            <Check label="Customers can move to a smaller plan" hint="It starts when the paid period ends." checked={f.allow_scheduled_downgrade} onChange={set('allow_scheduled_downgrade')}/>
            <Check label="Stop outgoing calls when there is no active plan" hint="Incoming calls already need one. Calls in progress are never cut." checked={f.block_outbound_without_plan} onChange={set('block_outbound_without_plan')}/>
          </Card>
          <Card title="Annual setup fee">
            <Check label="Charge the annual setup fee" hint="Added to a new customer's first plan payment, then once each term." checked={f.annual_fee_enabled} onChange={set('annual_fee_enabled')}/>
            <div style={{ ...grid(190), marginTop: 8 }}>
              <Field label="Amount (TZS)">{n('annual_fee_amount')}</Field><Field label="Months it covers">{n('annual_fee_months', { min: 1, max: 60 })}</Field><Field label="Grace days">{n('annual_fee_grace_days')}</Field>
              <Field label="Reminder days before it is due" hint="0 is the day itself."><Input value={f.annual_reminder_days} onChange={set('annual_reminder_days')}/></Field>
              <Field label="Don't charge customers who joined before" hint="Empty: set to today when you switch the fee on."><Input type="date" value={f.annual_fee_exempt_before} onChange={set('annual_fee_exempt_before')}/></Field>
            </div>
            <Check label="Lock calling when it is overdue" hint="After the grace days, until it is paid." checked={f.annual_fee_locks} onChange={set('annual_fee_locks')}/>
          </Card>
          <Card title="Low-balance alerts">
            <div style={grid(230)}>
              <div><Check label="SMS alerts" checked={f.sms_alerts_enabled} onChange={set('sms_alerts_enabled')}/><Check label="Minute alerts" hint="The levels for minutes are set per plan under Voice Usage." checked={f.minute_alerts_enabled} onChange={set('minute_alerts_enabled')}/></div>
              <div><Check label="By email" checked={f.alert_email} onChange={set('alert_email')}/><Check label="By SMS" hint="SENDA pays for these." checked={f.alert_sms} onChange={set('alert_sms')}/><Check label="By phone notification" checked={f.alert_push} onChange={set('alert_push')}/></div>
              <Field label="SMS levels (% left)"><Input value={f.sms_alert_thresholds} onChange={set('sms_alert_thresholds')}/></Field>
              <Field label="Tries before giving up on a message">{n('alert_max_attempts', { min: 1, max: 10 })}</Field>
            </div>
          </Card>
          <Card title="SMS expiry"><div style={grid(230)}><Field label="Days until purchased SMS expire" hint="Empty: never. Only SMS bought after you set this can expire.">{n('sms_expiry_days', { placeholder: 'Never' })}</Field></div></Card>
          {error && <div role="alert" style={{ background: '#fee2e2', color: '#991b1b', padding: '8px 12px', borderRadius: 8, fontSize: 13, marginBottom: 10 }}>{error}</div>}
          <div style={{ ...row, marginBottom: 14 }}><button type="submit" className="senda-btn senda-btn-primary" disabled={busy} style={{ height: 38, padding: '0 20px' }}>{busy ? 'Saving…' : 'Save settings'}</button>{d.updated_by && <span style={muted}>Last changed {when(d.updated_at)} by {d.updated_by}</span>}</div>
        </form>
      )}</Loaded>
      <Loaded state={audit} retry={retryAudit}>{d => <Card title="Changes to settings and packages"><Audit rows={d}/></Card>}</Loaded>
    </>
  );
}
const showValue = (v) => (v === true ? 'on' : v === false ? 'off' : v == null || v === '' ? 'none' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));
function Audit({ rows }) {
  return <Table head={['When', 'Who', 'What', 'Change', 'Reason']} rows={rows.map(a => [when(a.at), a.by, a.action.replace(/^billing\./, '').replace(/[._]/g, ' '),
    <div key="c" style={{ fontSize: 12 }}>{Object.keys(a.after || {}).filter(k => showValue(a.before?.[k]) !== showValue(a.after[k])).map(k => <div key={k}>{k.replace(/_/g, ' ')}: {a.before && k in a.before ? `${showValue(a.before[k])} to ` : ''}{showValue(a.after[k])}</div>)}</div>, a.reason])} empty="No changes yet."/>;
}

// ─── Messages and jobs ────────────────────────────────────────────────────
function Deliveries({ rows, withTenant, onRetry }) {
  return <Table head={['When', ...(withTenant ? ['Organization'] : []), 'Message', 'How', 'To', 'Status', 'Tries', ...(onRetry ? [''] : [])]} rows={rows.map(r => keyed(r.id, [when(r.at), ...(withTenant ? [r.tenant] : []), r.title, { email: 'Email', sms: 'SMS', push: 'Phone', in_app: 'In the app' }[r.channel] || r.channel, r.to,
    <><Status value={r.status}/>{r.error && <span style={{ ...muted, display: 'block', maxWidth: 260 }}>{r.error}</span>}</>, r.attempts, ...(onRetry ? [r.status === 'failed' ? <Btn key="r" onClick={() => onRetry(r)}>Send again</Btn> : ''] : [])]))} empty="No messages yet."/>;
}
function Activity() {
  const { get, send, toast } = useAdmin();
  const [f, setF] = useState({ status: '', channel: '', page: 1 });
  const [log, retry] = useLoad(() => get(`${API}/alerts?${qs(f)}`), [f]);
  const [jobs, retryJobs] = useLoad(() => get(`${API}/jobs`), []);
  const again = async (r) => { const res = await send(`${API}/alerts`, 'POST', { id: r.id }); toast(res.success ? 'It will be sent again in a moment.' : messageOf(res), res.success ? 'success' : 'error'); retry(); };
  return (
    <>
      <Card title="Messages" actions={<><Pick aria-label="Status" options={[['', 'Any status'], ['sent', 'Sent'], ['pending', 'Waiting'], ['failed', 'Failed'], ['skipped', 'Skipped']]} value={f.status} onChange={e => setF({ ...f, status: e.target.value, page: 1 })} style={{ width: 130 }}/>
        <Pick aria-label="Channel" options={[['', 'Any way'], ['email', 'Email'], ['sms', 'SMS'], ['push', 'Phone'], ['in_app', 'In the app']]} value={f.channel} onChange={e => setF({ ...f, channel: e.target.value, page: 1 })} style={{ width: 120 }}/></>}>
        <Loaded state={log} retry={retry}>{d => <><Deliveries rows={d.results} withTenant onRetry={again}/><Pager data={d} onPage={page => setF({ ...f, page })}/></>}</Loaded>
      </Card>
      <Loaded state={jobs} retry={retryJobs}>{d => (
        <Card title="Background jobs" actions={<Btn onClick={retryJobs}>Refresh</Btn>}>
          <p style={{ ...muted, fontSize: 13, marginTop: 0, color: d.failed_7_days ? '#991b1b' : '#64748b' }}>{d.failed_7_days ? `${d.failed_7_days} failed in the last 7 days.` : 'None failed in the last 7 days.'}</p>
          <Table head={['Started', 'Job', 'Result', 'Details']} rows={d.runs.map(r => [when(r.started_at), r.name.replace(/_/g, ' '), <Status key="s" value={!r.finished_at ? 'running' : r.ok ? 'ok' : 'failed'}/>, <span key="d" style={{ ...muted, wordBreak: 'break-word' }}>{r.error || Object.entries(r.result || {}).filter(([, v]) => v).map(([k, v]) => `${k.replace(/_/g, ' ')} ${showValue(v)}`).join(', ')}</span>])} empty="No runs recorded yet."/>
        </Card>
      )}</Loaded>
    </>
  );
}

const TABS = [['report', 'Report', Report], ['organizations', 'Organizations', Organizations], ['payments', 'Payments and refunds', PaymentsTab], ['packages', 'Minute packages', Packages], ['settings', 'Settings', SettingsTab], ['activity', 'Messages and jobs', Activity]];

export default function CallCenterBilling({ adminFetch, voiceAdminFetch, getToken, baseUrl, TenantPicker, onLogout, showToast }) {
  const [tab, setTab] = useState('report');
  const Current = TABS.find(([k]) => k === tab)[2];
  const value = React.useMemo(() => ({
    TenantPicker, onLogout, toast: showToast,
    get: (path) => adminFetch(path, {}, onLogout),
    send: (path, method, body) => adminFetch(path, { method, body: JSON.stringify(body) }, onLogout).catch(() => ({ success: false, error: 'Could not reach the server.' })),
    voice: (path, options = {}) => voiceAdminFetch(path, options, onLogout).catch(() => ({ success: false, error: 'Could not reach the call service.' })),
    file: async (path, name) => {
      const res = await fetch(`${baseUrl}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } }).catch(() => null);
      if (!res?.ok) return false;
      const a = document.createElement('a'); a.href = URL.createObjectURL(await res.blob()); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000);
      return true;
    },
  }), [adminFetch, voiceAdminFetch, getToken, baseUrl, TenantPicker, onLogout, showToast]);
  return (
    <Ctx.Provider value={value}>
      <div role="tablist" aria-label="Call center billing" style={{ ...row, gap: 6, marginBottom: 14 }}>
        {TABS.map(([k, label]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className="senda-btn" style={{ height: 34, padding: '0 13px', fontSize: 13, fontWeight: 600, borderRadius: 8, border: 'none', cursor: 'pointer', background: tab === k ? '#0a5cdb' : '#e8edf3', color: tab === k ? '#fff' : '#334155' }}>{label}</button>)}
      </div>
      <Current/>
    </Ctx.Provider>
  );
}
