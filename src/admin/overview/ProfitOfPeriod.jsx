import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { adminFetch, AppContext, ErrorState, LoadingState, SectionHeader, StatTiles } from '../core';

// Money at a glance on the Overview: revenue, cost and profit of SMS, sender ID purchases and the call center (IVR) for the chosen period, with the
// calculation written out. The figures come from the same worked-out numbers as Billing > Net Profit (/net-profit/period), so the two always agree.
// Cost needs the three "what it costs us" rates; they can be set right here. Until one is set that product shows revenue only (never a made-up profit).
export function ProfitOfPeriod({ period }) {
  const { showToast, onLogout } = React.useContext(AppContext);
  const navigate = useNavigate();
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed]   = useState(false);
  const [rate, setRate]       = useState(null);
  const [draft, setDraft]     = useState({ sms: '', sender: '', minute: '', number: '' });
  const [editing, setEditing] = useState(false);
  const [saving, setSaving]   = useState(false);

  const draftFrom = (r) => ({
    sms: r.cost_per_segment > 0 ? String(r.cost_per_segment) : '',
    sender: r.cost_per_sender_id != null ? String(r.cost_per_sender_id) : '',
    minute: r.cost_per_call_minute != null ? String(r.cost_per_call_minute) : '',
    number: r.cost_per_phone_number != null ? String(r.cost_per_phone_number) : '',
  });

  const load = useCallback(() => {
    setLoading(true);
    setFailed(false);
    adminFetch(`/api/admin/v1/net-profit/period?period=${period}`, {}, onLogout)
      .then(res => {
        if (res.success) { setData(res.data); setRate(res.data.rates); setDraft(draftFrom(res.data.rates)); }
        else setFailed(true);
      }).catch(() => setFailed(true)).finally(() => setLoading(false));
  }, [period, onLogout]);
  useEffect(() => { load(); }, [load]);

  const saveRates = async () => {
    const num = (v) => (v.trim() === '' ? null : parseFloat(v));
    const body = { cost_per_segment: num(draft.sms) ?? 0, cost_per_sender_id: num(draft.sender), cost_per_call_minute: num(draft.minute), cost_per_phone_number: num(draft.number) };
    for (const v of Object.values(body)) if (v != null && (isNaN(v) || v < 0)) { showToast?.('Enter numbers of 0 or more, or leave a box empty.', 'error'); return; }
    setSaving(true);
    try {
      const res = await adminFetch('/api/admin/v1/net-profit/cost-rate', { method: 'PATCH', body: JSON.stringify(body) }, onLogout);
      if (res.success) { showToast?.('Costs saved. Profit is worked out again.', 'success'); setEditing(false); load(); }
      else showToast?.(res.error?.message || 'Could not save the costs', 'error');
    } catch { showToast?.('Network error saving the costs', 'error'); }
    finally { setSaving(false); }
  };

  const tzs = (n) => (n == null ? '—' : `TZS ${Math.round(n).toLocaleString()}`);
  const n0 = (n) => Math.round(n || 0).toLocaleString();
  const pct = (p) => (p == null ? '—' : `${p}%`);
  const tone = (p) => (p == null ? '#94a3b8' : p >= 0 ? '#14743B' : '#B3261E');
  const periodName = (data?.period?.label || { today: 'Today', current_month: 'This month', last_month: 'Last month', current_year: 'This year' }[period] || '').toLowerCase();

  if (loading && !data) return <section className="senda-card"><LoadingState/></section>;
  if (failed || !data) return <section className="senda-card"><ErrorState message="Revenue, cost and profit could not be loaded." onRetry={load}/></section>;

  const t = data.total;
  const missing = t.missing || [];
  const names = { sms: 'SMS', sender_id: 'Sender IDs', call_center: 'Call center' };
  const noRate = <span style={{ color: '#B3261E', fontWeight: 600 }}>No cost set</span>;
  const showRates = editing || missing.length > 0;

  const rows = [
    {
      key: 'sms', name: 'SMS', sec: data.sms,
      revenue: 'SMS package purchases and custom SMS purchases',
      cost: data.sms.has_rate ? `${n0(data.sms.segments_sent)} SMS segments sent × TZS ${data.sms.cost_per_segment}` : 'Set the cost per SMS segment',
    },
    {
      key: 'sender_id', name: 'Sender ID purchases', sec: data.sender_id,
      revenue: 'Sender ID registration fees that customers paid',
      cost: data.sender_id.has_rate ? `${n0(data.sender_id.count)} paid registrations × TZS ${Math.round(data.sender_id.cost_each).toLocaleString()}` : 'Set the cost of one registration',
    },
    {
      key: 'call_center', name: 'Call center / IVR', sec: data.call_center, numbers: data.call_center.numbers || [], numbersCount: data.call_center.numbers_bought || 0,
      revenue: 'Call-center plan payments (free trials are not revenue)',
      cost: !data.call_center.has_minute_rate || !data.call_center.has_number_rate
        ? `Set the cost ${[!data.call_center.has_minute_rate && 'per call minute', !data.call_center.has_number_rate && 'of one phone number'].filter(Boolean).join(' and ')}`
        : !data.call_center.data_available ? 'Call minutes or phone numbers could not be read here'
        : `${n0(data.call_center.minutes)} billable minutes × TZS ${data.call_center.cost_per_minute} + ${n0(data.call_center.numbers_bought)} phone number${data.call_center.numbers_bought === 1 ? '' : 's'} bought × TZS ${Math.round(data.call_center.cost_per_number).toLocaleString()}`,
    },
  ];

  const field = (key, text, ph) => (
    <div>
      <label style={{ fontSize:12, color: '#64748b', display: 'block', marginBottom: 4 }}>{text}</label>
      <input type="number" min="0" step="0.01" value={draft[key]} placeholder={ph} onChange={e => setDraft({ ...draft, [key]: e.target.value })}
        className="senda-input" style={{ width: 190, height:32 }} />
    </div>
  );

  return (
    <section style={{ opacity: loading ? 0.55 : 1 }}>
      <SectionHeader title={`Revenue, cost and profit, ${periodName}`} actions={(
        <>
          {!showRates && <button type="button" onClick={() => setEditing(true)} className="senda-btn senda-btn-sm senda-btn-ghost">Edit costs</button>}
          <button type="button" onClick={() => navigate('/admin/netprofit')} className="senda-btn senda-btn-sm senda-btn-ghost">Month by month</button>
        </>
      )}/>
      {missing.length > 0 && (
        <p className="sa-warn" style={{ marginBottom: 12 }}>
          Costs are not complete for {missing.map(k => names[k] || k).join(', ')}, so total profit cannot be shown yet. Set them below.
        </p>
      )}
      <StatTiles items={[
        { label: 'Total revenue', value: tzs(t.revenue) },
        { label: 'Total cost', value: tzs(t.cost), hint: missing.length ? 'Only the costs that are set' : undefined },
        { label: 'Net profit', value: t.profit == null ? '—' : tzs(t.profit), tone: t.profit == null ? undefined : tone(t.profit), hint: 'An estimate, not provider invoices' },
        { label: 'Margin', value: pct(t.margin_pct), tone: t.margin_pct == null ? undefined : tone(t.margin_pct) },
      ]}/>

      <div className="senda-card" style={{ overflow: 'hidden', marginBottom: 12 }}>
        <div className="senda-table-wrap">
          <table className="senda-table">
            <thead><tr><th>Category</th><th>Revenue</th><th>Cost</th><th>Profit</th><th>Margin</th><th>How it is worked out</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <td style={{ fontWeight:600 }}>{r.name}</td>
                  <td>{tzs(r.sec.revenue)}</td>
                  <td>{r.sec.cost == null ? noRate : tzs(r.sec.cost)}</td>
                  <td style={{ fontWeight:600, color: tone(r.sec.profit) }}>{tzs(r.sec.profit)}</td>
                  <td>{pct(r.sec.margin_pct)}</td>
                  <td style={{ fontSize:12, color: '#64748b', minWidth: 230 }}>
                    <div><b>Revenue:</b> {r.revenue}</div>
                    <div><b>Cost:</b> {r.cost}{r.sec.cost != null ? ` = ${tzs(r.sec.cost)}` : ''}</div>
                    {r.key === 'call_center' && r.sec.data_available && (
                      <div><b>Phone numbers counted:</b> {r.numbers.length === 0 ? 'none added in this period'
                        : <>{r.numbers.slice(0, 6).map(n => n.number).join(', ')}{r.numbersCount > 6 ? ` and ${r.numbersCount - 6} more` : ''}</>}
                        <span style={{ color: '#64748b' }}> (from Voice Numbers, each number once)</span></div>
                    )}
                  </td>
                </tr>
              ))}
              <tr>
                <td style={{ fontWeight:600 }}>Other</td><td>{tzs(data.other.revenue)}</td><td>—</td><td>—</td><td>—</td>
                <td style={{ fontSize:12, color: '#64748b' }}>Manual entries staff recorded. Counted in the total, with no cost.</td>
              </tr>
              <tr style={{ background: '#f8fafc' }}>
                <td style={{ fontWeight:600 }}>All together</td><td style={{ fontWeight:600 }}>{tzs(t.revenue)}</td><td style={{ fontWeight:600 }}>{tzs(t.cost)}</td>
                <td style={{ fontWeight:600, color: tone(t.profit) }}>{tzs(t.profit)}</td><td style={{ fontWeight:600 }}>{pct(t.margin_pct)}</td>
                <td style={{ fontSize:12, color: '#64748b' }}>SMS + Sender IDs + Call center + Other</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {showRates && (
        <div className="senda-card" style={{ padding:'10px 12px' }}>
          <div style={{ fontSize: 13, fontWeight:600, color: '#0f172a', marginBottom: 4 }}>What each product costs us</div>
          <p className="sa-note" style={{ marginBottom: 10 }}>Leave a box empty if the cost is not known. A change applies to every period.</p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            {field('sms', 'SMS: cost per segment (TZS)', '13')}
            {field('sender', 'Sender ID: cost per registration (TZS)', '10000')}
            {field('minute', 'Call center: cost per minute (TZS)', '17')}
            {field('number', 'Call center: cost of one phone number (TZS)', '150000')}
            <button type="button" onClick={saveRates} disabled={saving} className="senda-btn senda-btn-primary">{saving ? 'Saving…' : 'Save costs'}</button>
            {missing.length === 0 && <button type="button" onClick={() => { setEditing(false); if (rate) setDraft(draftFrom(rate)); }} className="senda-btn senda-btn-ghost">Cancel</button>}
          </div>
        </div>
      )}
    </section>
  );
}
