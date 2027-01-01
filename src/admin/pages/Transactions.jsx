import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  adminFetch, AppContext, BRAND, ChartTooltip, compactNumber, ErrorState, errorText, Facts, fmtDate, fmtTzs, LoadingState, ORANGE, PageHead, PagerFooter,
  saveFile, SidePanel, SortHead, StatTiles, useAdminPageSize, useSettled, useUrlFilters,
} from '../core';
import { Choice, PaymentStatus, RangePicker, rangeDates } from '../shared/money';

const DEFAULTS = { q: '', status: '', source: '', type: '', range: '90d', from: '', to: '', sort: 'date', order: 'desc', payment: '' };
const SOURCES = [
  ['payment_transaction', 'Online payment'], ['purchase', 'SMS package'], ['custom_sms_purchase', 'Custom SMS purchase'],
  ['senderid_request_payment', 'Sender ID fee'], ['manual_activity_log', 'Recorded by staff'], ['zenopay_payment', 'Older gateway'],
];
const SOURCE_NAME = Object.fromEntries(SOURCES);
const TYPES = [['sms', 'SMS credits'], ['whatsapp', 'WhatsApp credits'], ['sender_id', 'Sender ID'], ['call_center', 'Call center'], ['other', 'Other']];
const STATUSES = [['completed', 'Completed'], ['pending', 'Pending'], ['failed', 'Failed'], ['cancelled', 'Cancelled'], ['expired', 'Expired'], ['refunded', 'Refunded']];
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
const MONTH = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', month: 'short', year: '2-digit' });

function TransactionPanel({ row, onClose }) {
  const { onLogout, setActive } = useContext(AppContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setData(null); setError('');
    adminFetch(`/analytics/transactions/detail?${new URLSearchParams({ source: row.source, id: row.id })}`, {}, onLogout)
      .then((res) => (res.success ? setData(res.data) : setError(errorText(res.error)))).catch((e) => setError(e.message));
  }, [row.source, row.id, onLogout]);
  useEffect(load, [load]);
  return (
    <SidePanel title={row.reference} onClose={onClose} footer={data && (data.sender_payment_id || data.user_id) && (
      <>
        {data.sender_payment_id && <button type="button" className="senda-btn senda-btn-primary" onClick={() => setActive('senderidpayments', `?payment=${data.sender_payment_id}`)}>Open sender ID payment</button>}
        {data.sender_request_id && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => setActive('senderids', `?request=${data.sender_request_id}`)}>View request</button>}
      </>
    )}>
      <Facts items={[
        ['Status', <PaymentStatus key="s" status={row.status}/>], ['Amount', fmtTzs(row.amount)], ['Customer', row.who_purchased], ['Payment type', row.type_label],
        ['Method', row.method_label], ['Source', SOURCE_NAME[row.source] || row.source_label],
      ]}/>
      {error ? <ErrorState message={error} onRetry={load}/> : !data ? <LoadingState/> : (
        <Facts items={[
          ['Bought', data.bought], ['Payer', data.payer], ['Payer phone', data.payer_phone], ['Gateway reference', data.gateway_reference],
          ['Order', data.order_id], ['Gateway status', data.gateway_status], ['Recorded by', data.recorded_by], ['Note', data.description], ['Problem', data.error],
          ['Started', fmtDate(data.created_at)], ['Completed', row.status === 'completed' && data.completed_at && fmtDate(data.completed_at)], ['Failed', data.failed_at && fmtDate(data.failed_at)],
        ]}/>
      )}
    </SidePanel>
  );
}

/** Where the money of the chosen days came from. Settled payments only. */
function Analysis({ data }) {
  const { totals: t, trend, breakdown_by_source: sources, breakdown_by_type: types, top_buyers: buyers } = data;
  const points = trend.points.map((p) => ({ ...p, label: (trend.unit === 'day' ? DAY : MONTH).format(new Date(`${p.date}T00:00:00Z`)) }));
  const share = (n) => (t.total_revenue ? Math.round((n / t.total_revenue) * 1000) / 10 : 0);
  const Shares = ({ rows, name }) => (
    <ul className="sa-list">
      {rows.map((r) => (
        <li key={name(r)} style={{ display: 'block' }}>
          <div style={{ display: 'flex', gap: 12, marginBottom: 4 }}><span>{name(r)}</span><span className="sa-note" style={{ marginLeft: 'auto' }}>{r.count.toLocaleString()} · {share(r.amount)}%</span><b style={{ fontWeight: 600 }}>{fmtTzs(r.amount)}</b></div>
          <div className="sa-share"><i style={{ width: `${share(r.amount)}%` }}/></div>
        </li>
      ))}
    </ul>
  );
  const manualCount = sources.find((s) => s.source === 'manual_activity_log')?.count || 0;
  if (!t.transaction_count) return null;
  return (
    <div className="sa-cols">
      <section className="senda-card w8">
        <div className="sa-panel-head"><h3>Payment trend</h3><span className="sa-note">{trend.unit === 'day' ? 'Per day' : 'Per month'}</span></div>
        <div className="sa-chart" role="img" aria-label={`Payments ${trend.unit === 'day' ? 'per day' : 'per month'}, ${fmtTzs(t.total_revenue)} in total`}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={points}>
              <CartesianGrid stroke="#EEF0F4" vertical={false}/>
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: '#55607A' }} axisLine={false} tickLine={false} minTickGap={24}/>
              <YAxis tickFormatter={compactNumber} tick={{ fontSize: 12, fill: '#55607A' }} axisLine={false} tickLine={false} width={48}/>
              <Tooltip content={<ChartTooltip/>} cursor={{ fill: '#F3F5F8' }}/>
              <Bar dataKey="automated" name="Automated" stackId="a" fill={BRAND} maxBarSize={28} isAnimationActive={false}/>
              <Bar dataKey="manual" name="Manual" stackId="a" fill={ORANGE} maxBarSize={28} isAnimationActive={false}/>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>
      <section className="senda-card w4">
        <div className="sa-panel-head"><h3>Manual and automated</h3></div>
        <Shares name={(r) => r.name} rows={[
          { name: 'Automated', amount: t.automated_total, count: t.transaction_count - manualCount }, { name: 'Manual', amount: t.manual_total, count: manualCount },
        ]}/>
      </section>
      <section className="senda-card w4"><div className="sa-panel-head"><h3>Revenue by source</h3></div><Shares rows={sources} name={(r) => SOURCE_NAME[r.source] || r.label}/></section>
      <section className="senda-card w4"><div className="sa-panel-head"><h3>Revenue by type</h3></div><Shares rows={types} name={(r) => r.label}/></section>
      <section className="senda-card w4">
        <div className="sa-panel-head"><h3>Top customers</h3></div>
        <ul className="sa-list">
          {buyers.map((b) => (
            <li key={b.tenant_id || b.buyer_name}><span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{b.buyer_name}{b.is_manual && <span className="sa-note"> (recorded by staff)</span>}</span>
              <span className="end"><span className="sa-note">{b.transaction_count} · </span><b style={{ fontWeight: 600 }}>{fmtTzs(b.total_spent)}</b></span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export function TransactionsTab() {
  const { onLogout, showToast } = useContext(AppContext);
  const [f, setF] = useUrlFilters(DEFAULTS);
  const [text, setText] = useState(f.q);
  const q = useSettled(text.trim());
  useEffect(() => { if (q !== f.q) setF({ q }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [q]);

  const [pageSize, setPageSize] = useAdminPageSize('transactions', 20);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const turn = useRef(0);

  const [from, to] = rangeDates(f.range, f.from, f.to);
  const query = new URLSearchParams({
    status: f.status || 'all', sort: f.sort, order: f.order, ...(from ? { date_from: from } : { period: 'all' }), ...(to && { date_to: to }),
    ...(f.q && { search: f.q }), ...(f.source && { source: f.source }), ...(f.type && { type: f.type }),
  }).toString();
  // Another filter starts at page 1.
  const [place, setPlace] = useState({ query, page: 1 });
  if (place.query !== query) setPlace({ query, page: 1 });
  const page = place.query === query ? place.page : 1;
  const setPage = (next) => setPlace((p) => ({ ...p, page: typeof next === 'function' ? next(p.page) : next }));

  const load = useCallback((refresh) => {
    const mine = ++turn.current;
    setLoading(true); setError('');
    adminFetch(`/analytics/transactions/admin?${query}&top_n=8&limit=${pageSize}&offset=${(page - 1) * pageSize}${refresh ? '&refresh=1' : ''}`, {}, onLogout)
      .then((res) => { if (mine === turn.current) { if (res.success) setData(res.data); else setError(res.message || errorText(res.error) || 'The transactions could not be loaded.'); } })
      .catch((e) => { if (mine === turn.current) setError(e.message); })
      .finally(() => { if (mine === turn.current) setLoading(false); });
  }, [query, page, pageSize, onLogout]);
  useEffect(() => { load(); }, [load]);

  const save = async () => {
    setSaving(true);
    try { await saveFile(`/analytics/transactions/export?${query}`, 'senda-transactions.csv'); } catch (e) { showToast(e.message, 'error'); }
    setSaving(false);
  };
  const t = data?.totals;
  const total = data?.pagination.total || 0;
  const rows = data?.transactions || [];
  const open = f.payment && rows.find((r) => r.id === f.payment);
  const filtered = f.q || f.status || f.source || f.type || f.range !== DEFAULTS.range;

  return (
    <div className="sa-stack">
      <PageHead>
        {data && !loading && <span className="sa-note hide-mobile">Updated {fmtDate(data.generated_at).slice(-5)}</span>}
        <button type="button" className="senda-btn senda-btn-ghost" disabled={saving || !total} onClick={save}><Download size={14}/>{saving ? 'Preparing…' : 'Export'}</button>
        <button type="button" className="senda-btn senda-btn-ghost" disabled={loading} onClick={() => load(true)}><RefreshCw size={14}/>Refresh</button>
      </PageHead>
      <div style={{ marginBottom: -16 }}>
        <StatTiles items={[
          { label: 'Total revenue', value: t ? fmtTzs(t.total_revenue) : '—' },
          { label: 'Paid transactions', value: t ? t.transaction_count.toLocaleString() : '—' },
          { label: 'Average transaction', value: t ? fmtTzs(t.average_transaction_value) : '—' },
          { label: 'Manual', value: t ? fmtTzs(t.manual_total) : '—' },
          { label: 'Automated', value: t ? fmtTzs(t.automated_total) : '—' },
        ]}/>
      </div>
      <div className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Customer or reference" aria-label="Search transactions"/></label>
          <RangePicker filters={f} setFilters={setF}/>
          <Choice label="All statuses" value={f.status} onChange={(status) => setF({ status })} options={STATUSES.map(([id, name]) => [id, data ? `${name} (${(data.status_counts[id] || 0).toLocaleString()})` : name])}/>
          <Choice label="All sources" value={f.source} onChange={(source) => setF({ source })} options={SOURCES}/>
          <Choice label="All types" value={f.type} onChange={(type) => setF({ type })} options={TYPES}/>
          {filtered && <button type="button" className="senda-btn senda-btn-sm" onClick={() => { setText(''); setF({ ...DEFAULTS, payment: '', sort: f.sort, order: f.order }); }}>Clear</button>}
        </div>
        {error ? <ErrorState message={error} onRetry={() => load()}/> : !data ? <LoadingState/> : !rows.length ? (
          <div className={`sa-empty${loading ? ' sa-busy' : ''}`}>{filtered ? 'No transaction matches these filters.' : 'No transactions yet.'}</div>
        ) : (
          <div className={`senda-table-wrap${loading ? ' sa-busy' : ''}`}>
            <table className="senda-table cards">
              <thead><tr>
                <th>Reference</th><SortHead id="customer" label="Customer" filters={f} setFilters={setF}/><th>Payment type</th><SortHead id="amount" label="Amount" filters={f} setFilters={setF} className="n"/>
                <th>Method</th><th>Status</th><SortHead id="date" label="Date" filters={f} setFilters={setF}/><th aria-label="Actions"/>
              </tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.source}:${r.id}`}>
                    <td data-label="Reference" className="clip"><button type="button" className="sa-link" onClick={() => setF({ payment: r.id })}>{r.reference}</button></td>
                    <td data-label="Customer" className="clip" title={r.who_purchased}>{r.who_purchased}</td>
                    <td data-label="Type">{r.is_manual ? <span title={r.title}>{r.title || 'Manual entry'}</span> : r.type_label}</td>
                    <td data-label="Amount" className="n nw">{fmtTzs(r.amount)}</td>
                    <td data-label="Method" className="nw">{r.method_label}</td>
                    <td data-label="Status"><PaymentStatus status={r.status}/></td>
                    <td data-label="Date" className="nw">{fmtDate(r.date)}</td>
                    <td className="n"><button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" aria-label={`View transaction ${r.reference}`} onClick={() => setF({ payment: r.id })}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PagerFooter page={page} setPage={setPage} hasNext={page * pageSize < total} count={total} label="transactions" pageSize={pageSize} setPageSize={setPageSize}/>
      </div>
      {data && <Analysis data={data}/>}
      {open && <TransactionPanel key={open.id} row={open} onClose={() => setF({ payment: '' })}/>}
    </div>
  );
}

export default TransactionsTab;
