import React, { lazy, Suspense, useContext, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AppContext, BRAND, ChartTooltip, compactNumber, CYAN, errorText, fmtDate, fmtTzs, LoadingState, PageHead, StatTiles } from '../core';
import { PaymentStatus, rangeDates } from '../shared/money';
import { useKept } from '../overview/useKept';
import { actionName } from './AuditLog';
import { HEALTH } from './SystemHealth';

const Figures = lazy(() => import('../overview/Figures').then((m) => ({ default: m.Figures })));
const PERIODS = [['today', 'Today', 'today'], ['current_month', 'This month', 'this month'], ['last_month', 'Last month', 'last month'], ['current_year', 'This year', 'this year']];
const DAYS = { today: 'today', current_month: 'month', last_month: 'last_month', current_year: 'year' };
const axis = { tick: { fontSize: 12, fill: '#55607A' }, axisLine: false, tickLine: false };
const ago = (iso) => { const d = Math.floor((Date.now() - new Date(iso)) / 864e5); return d < 1 ? 'today' : d === 1 ? '1 day' : `${d} days`; };

/** A part of the dashboard. It fails or loads on its own, without taking the page with it. */
function Panel({ title, action, span, source, empty, children }) {
  return (
    <section className={`senda-card ${span}`}>
      <div className="sa-panel-head"><h3>{title}</h3>{action}</div>
      {!source.data ? (
        <div className="sa-state">{source.error ? <><span>{errorText(source.error)}</span><button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => source.reload()}>Try again</button></> : 'Loading…'}</div>
      ) : empty ? <div className="sa-empty">{empty}</div> : children}
    </section>
  );
}

function Summary({ period, name }) {
  const { onLogout, setActive } = useContext(AppContext);
  const [from, to] = rangeDates(DAYS[period]);
  const sources = {
    summary: useKept(`/analytics/summary?period=${period}`, onLogout),
    more: useKept(`/analytics/dashboard?period=${period}`, onLogout),
    money: useKept(`/analytics/transactions/admin?status=all&limit=6&top_n=1&date_from=${from}&date_to=${to}`, onLogout),
    health: useKept('/api/admin/v1/system-health', onLogout),
    waiting: useKept('/api/admin/v1/attention', onLogout),
    changes: useKept('/api/admin/v1/audit-log?limit=6', onLogout),
  };
  const { summary, more, money, health, waiting, changes } = sources;
  const loading = Object.values(sources).some((s) => s.loading);
  const s = summary.data?.stats, m = more.data, t = money.data?.totals;
  const n = (v) => (v == null ? '—' : v.toLocaleString());
  const Open = ({ to: page, search, children }) => <button type="button" className="sa-link" onClick={() => setActive(page, search)}>{children}</button>;
  const problems = (health.data?.checks || []).filter((c) => c.status === 'warning' || c.status === 'down');
  const alerts = [
    ...problems.map((c) => ({ key: c.key, tone: c.status, text: `${c.label}: ${c.detail}`, page: 'systemhealth' })),
    ...(waiting.data?.items || []).filter((i) => i.page !== 'senderids').map((i) => ({ key: i.page, tone: 'warning', text: i.label, count: i.count, page: i.page, search: i.search })),
    ...(s?.approved_unpaid_sender_ids.value ? [{ key: 'unpaid', tone: 'warning', text: 'Approved sender IDs without a payment', count: s.approved_unpaid_sender_ids.value, page: 'approvedsenders' }] : []),
  ];

  return (
    <>
      <PageHead>
        {more.at && !loading && <span className="sa-note hide-mobile">Updated {fmtDate(more.at).slice(-5)}</span>}
        <button type="button" className="senda-btn senda-btn-ghost" disabled={loading} onClick={() => Object.values(sources).forEach((x) => x.reload(true))}><RefreshCw size={14}/>Refresh</button>
      </PageHead>
      <StatTiles items={[
        { label: 'Total customers', value: n(s?.total_users.value), hint: s && `${n(s.registrations_this_month.value)} new this month`, onClick: () => setActive('users') },
        { label: 'Revenue', value: t ? fmtTzs(t.total_revenue) : '—', hint: name, onClick: () => setActive('transactions', `?range=${DAYS[period]}`) },
        { label: 'Transactions', value: n(t?.transaction_count), hint: money.data?.status_counts.pending ? `${n(money.data.status_counts.pending)} more not paid` : name, onClick: () => setActive('transactions', `?range=${DAYS[period]}`) },
        { label: 'SMS sent', value: n(s?.sms_sent.value), hint: s && `${s.delivery_fail_rate.label} failed`, onClick: () => setActive('smsbysender') },
        { label: 'WhatsApp messages', value: n(m?.whatsapp.sent), hint: m && (m.whatsapp.failed ? `${n(m.whatsapp.failed)} failed` : name), onClick: () => setActive('whatsapp') },
        { label: 'Calls', value: m && !m.calls ? '—' : n(m?.calls?.count), hint: m && (m.calls ? `${n(Math.round(m.calls.minutes))} minutes` : 'Not available'), onClick: () => setActive('calllogs') },
      ]}/>
      <div className="sa-cols">
        <Panel title="Revenue trend" action={<span className="sa-note">Last 12 months, TZS</span>} span="w8" source={summary}>
          <div className="sa-chart tall" role="img" aria-label="Revenue per month, last 12 months">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.data?.series.revenue_monthly}>
                <CartesianGrid stroke="#EEF0F4" vertical={false}/><XAxis dataKey="label" {...axis}/><YAxis tickFormatter={compactNumber} width={48} {...axis}/>
                <Tooltip content={<ChartTooltip/>} cursor={{ fill: '#F3F5F8' }}/><Bar dataKey="amount" name="Revenue (TZS)" fill={BRAND} maxBarSize={28} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Pending approvals" span="w4" source={more} empty={m && !m.pending_approvals.length && 'No sender ID is waiting.'}
          action={s?.pending_sender_id_approvals.value > 0 && <Open to="senderids" search="?status=pending">All {n(s.pending_sender_id_approvals.value)}</Open>}>
          <ul className="sa-list">
            {m?.pending_approvals.slice(0, 5).map((r) => (
              <li key={r.id}>
                <div style={{ minWidth: 0 }}><Open to="senderids" search={`?request=${r.id}`}>{r.sender_id}</Open><div className="sa-note" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.customer}</div></div>
                <div className="end sa-note">{ago(r.created_at)}<div>{r.paid ? 'Paid' : 'Not paid'}</div></div>
              </li>
            ))}
          </ul>
        </Panel>
        <Panel title="Messaging activity" action={<span className="sa-note">Sent per month</span>} span="w8" source={more}>
          <div className="sa-chart" role="img" aria-label="SMS and WhatsApp messages sent per month, last 12 months">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={m?.messages_monthly}>
                <CartesianGrid stroke="#EEF0F4" vertical={false}/><XAxis dataKey="label" {...axis}/><YAxis tickFormatter={compactNumber} width={48} {...axis}/>
                <Tooltip content={<ChartTooltip/>} cursor={{ fill: '#F3F5F8' }}/><Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }}/>
                <Bar dataKey="sms" name="SMS" stackId="m" fill={BRAND} maxBarSize={28} isAnimationActive={false}/><Bar dataKey="whatsapp" name="WhatsApp" stackId="m" fill={CYAN} maxBarSize={28} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="System health" span="w4" source={health} action={<Open to="systemhealth">Details</Open>}>
          <ul className="sa-list">
            {(health.data?.checks || []).filter((c) => ['database', 'jobs_general', 'jobs_sms', 'sms', 'whatsapp', 'payments'].includes(c.key)).map((c) => (
              <li key={c.key} title={c.detail}><span className={`sa-dot ${c.status}`}/><span>{c.label}</span><span className="end sa-note">{HEALTH[c.status][1]}</span></li>
            ))}
          </ul>
        </Panel>
        <Panel title="Recent transactions" span="w8" source={money} empty={money.data && !money.data.transactions.length && `No transaction ${name}.`} action={<Open to="transactions">All transactions</Open>}>
          <div className="senda-table-wrap">
            <table className="senda-table cards">
              <thead><tr><th>Customer</th><th>Type</th><th className="n">Amount</th><th>Status</th><th>Date</th></tr></thead>
              <tbody>
                {money.data?.transactions.map((r) => (
                  <tr key={`${r.source}:${r.id}`}>
                    <td data-label="Customer" className="clip">{r.who_purchased}</td><td data-label="Type">{r.type_label}</td><td data-label="Amount" className="n nw">{fmtTzs(r.amount)}</td>
                    <td data-label="Status"><PaymentStatus status={r.status}/></td><td data-label="Date" className="nw">{fmtDate(r.date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <Panel title="Operational alerts" span="w4" source={health.data ? health : waiting} empty={!alerts.length && 'Nothing needs attention.'}>
          <ul className="sa-list">
            {alerts.map((a) => <li key={a.key}><span className={`sa-dot ${a.tone}`}/><Open to={a.page} search={a.search}>{a.text}</Open>{a.count > 0 && <b className="end" style={{ fontWeight: 600 }}>{n(a.count)}</b>}</li>)}
          </ul>
        </Panel>
        <Panel title="Customer growth" span="w8" source={summary} action={<span className="sa-note">New customers per month</span>}>
          <div className="sa-chart" role="img" aria-label="New customers per month, last 12 months">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={summary.data?.series.registrations_monthly}>
                <CartesianGrid stroke="#EEF0F4" vertical={false}/><XAxis dataKey="label" {...axis}/><YAxis allowDecimals={false} width={48} {...axis}/>
                <Tooltip content={<ChartTooltip/>}/><Area dataKey="count" name="New customers" stroke={BRAND} fill={BRAND} fillOpacity={0.08} strokeWidth={2} isAnimationActive={false}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Recent activity" span="w4" source={changes} empty={changes.data && !changes.data.length && 'No change by staff yet.'} action={<Open to="auditlog">Audit log</Open>}>
          <ul className="sa-list">
            {changes.data?.map((c) => <li key={c.id}><div style={{ minWidth: 0 }}>{actionName(c.action)}<div className="sa-note" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.tenant} · {c.actor}</div></div><span className="end sa-note">{fmtDate(c.created_at).slice(0, 6)}</span></li>)}
          </ul>
        </Panel>
      </div>
    </>
  );
}

export function OverviewTab() {
  const figures = useLocation().pathname.endsWith('/figures');
  const [period, setPeriod] = useState('current_month');
  const name = PERIODS.find(([id]) => id === period)[2];
  return (
    <div>
      <div className="sa-actions" role="group" aria-label="Period" style={{ marginBottom: 12, gap: 4 }}>
        {PERIODS.map(([id, label]) => <button key={id} type="button" className={`senda-btn senda-btn-sm${period === id ? ' is-on' : ''}`} aria-pressed={period === id} onClick={() => setPeriod(id)}>{label}</button>)}
      </div>
      {figures ? <Suspense fallback={<LoadingState/>}><Figures period={period} periodName={name}/></Suspense> : <Summary period={period} name={name}/>}
    </div>
  );
}

export default OverviewTab;
