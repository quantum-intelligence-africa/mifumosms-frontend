// Dashboard > All figures: every platform figure and chart of a period, with the profit calculation.
import React from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AMBER, AppContext, BRAND, ChartTooltip, compactNumber, ErrorState, GREEN, LoadingState, RED, SectionHeader, todayIso } from '../core';
import { StatCard } from '../charts';
import { ProfitOfPeriod } from './ProfitOfPeriod';
import { useKept } from './useKept';

const axis = { tick: { fontSize: 12, fill: '#55607A' }, axisLine: false, tickLine: false };
const grid = <CartesianGrid stroke="#EEF0F4" vertical={false}/>;
const legend = <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }}/>;

function Panel({ title, note, wide, children }) {
  return (
    <section className={`senda-card ${wide ? 'w8' : 'w4'}`}>
      <div className="sa-panel-head"><h3>{title}</h3>{note && <span className="sa-note">{note}</span>}</div>
      <div className="sa-chart" role="img" aria-label={title}><ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer></div>
    </section>
  );
}

const PEOPLE = [
  ['total_users', 'Customers', 'reg', 'count'], ['active_users', 'Active', null], ['registrations_today', 'New today'], ['registrations_this_week', 'New this week'],
  ['registrations_this_month', 'New this month'], ['paying_users', 'Paying', 'pay', 'paying'], ['non_paying_users', 'Not paying', 'pay', 'non_paying'],
  ['inactive_users', 'Not signed in for 30 days'], ['purchasers_inactive_7d', 'Paying, away 7 days'],
];
const MESSAGES = [
  ['sms_sent', 'SMS sent', 'sms', 'sent'], ['failed_messages', 'SMS failed'], ['delivery_fail_rate', 'Failure rate'], ['avg_delivery_time_seconds', 'Average delivery time'],
  ['total_messages_all_time', 'Messages, all time'], ['failed_messages_all_time', 'SMS failed, all time'],
];
const MONEY = [
  ['revenue_tzs', 'Revenue', 'rev', 'amount'], ['total_revenue_all_time', 'Revenue, all time'], ['approved_sender_ids', 'Sender IDs approved'],
  ['pending_sender_id_approvals', 'Sender IDs waiting'], ['approved_unpaid_sender_ids', 'Approved without payment'],
];

export function Figures({ period, periodName }) {
  const { onLogout } = React.useContext(AppContext);
  const year = todayIso().slice(0, 4);
  const summary = useKept(`/analytics/summary?period=${period}`, onLogout);
  const sms = useKept(`/analytics/sms/monthly?year=${year}`, onLogout);
  const networks = useKept('/analytics/networks/performance?period=current_month', onLogout);
  const rate = useKept(`/analytics/sms/delivery-rate-trend?year=${year}&ma_window=3`, onLogout);

  if (!summary.data) return summary.error ? <div className="senda-card"><ErrorState message={summary.error} onRetry={summary.reload}/></div> : <LoadingState/>;
  const { stats, series } = summary.data;
  const trends = { reg: series.registrations_monthly, pay: series.paying_vs_non_paying_monthly, rev: series.revenue_monthly, sms: (sms.data || []).slice(0, Number(todayIso().slice(5, 7))) };
  // "TZS" goes in front of an amount everywhere in the portal.
  const label = (s) => (s ? String(s.label).replace(/^(.*) TZS$/, 'TZS $1') : '—');
  const grid3 = (title, rows, note) => (
    <section>
      <SectionHeader title={title} subtitle={note}/>
      <div className="senda-stat-grid" style={{ marginBottom: 0 }}>
        {rows.map(([key, name, trend, field]) => <StatCard key={key} title={name} value={label(stats[key])} sparkline={trend ? trends[trend] : undefined} sparkKey={field}/>)}
      </div>
    </section>
  );
  const rates = (rate.data || []).map((d, i) => (i >= Number(todayIso().slice(5, 7)) ? { month: d.month } : { month: d.month, rate: d.delivery_rate, average: d.moving_avg_3 }));

  return (
    <div className="sa-stack" style={{ opacity: summary.loading ? 0.75 : 1 }}>
      <ProfitOfPeriod period={period}/>
      {grid3('Customers', PEOPLE, `Active counts ${periodName}`)}
      {grid3('Messages', MESSAGES, `Sent and failed count ${periodName}`)}
      {grid3('Revenue and sender IDs', MONEY)}
      <div className="sa-cols">
        <Panel title={`SMS in ${year}`} note="Per month" wide>
          <ComposedChart data={sms.data || []}>
            {grid}<XAxis dataKey="month" {...axis}/><YAxis tickFormatter={compactNumber} width={44} {...axis}/><Tooltip content={<ChartTooltip/>}/>{legend}
            <Bar dataKey="sent" name="Sent" fill={BRAND} maxBarSize={14} isAnimationActive={false}/>
            <Bar dataKey="delivered" name="Delivered" fill={GREEN} maxBarSize={14} isAnimationActive={false}/>
            <Bar dataKey="failed" name="Failed" fill={RED} maxBarSize={14} isAnimationActive={false}/>
          </ComposedChart>
        </Panel>
        <section className="senda-card w4">
          <div className="sa-panel-head"><h3>Networks</h3><span className="sa-note">Delivered this month</span></div>
          {(networks.data || []).length === 0 ? <div className="sa-empty">{networks.loading ? 'Loading…' : networks.error || 'No SMS this month.'}</div> : (
            <ul className="sa-list">
              {networks.data.map((n) => (
                <li key={n.network} style={{ display: 'block' }}>
                  <div style={{ display: 'flex', gap: 12, marginBottom: 4 }}><span>{n.network}</span><span className="sa-note" style={{ marginLeft: 'auto' }}>{(n.volume || 0).toLocaleString()} SMS</span><b style={{ fontWeight: 600 }}>{n.delivery_rate}%</b></div>
                  <div className="sa-share"><i style={{ width: `${n.delivery_rate}%` }}/></div>
                </li>
              ))}
            </ul>
          )}
        </section>
        <Panel title="Delivery rate" note={`${year}, with the 3-month average`} wide>
          <ComposedChart data={rates}>
            {grid}<XAxis dataKey="month" {...axis}/><YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} width={44} {...axis}/><Tooltip content={<ChartTooltip suffix="%"/>}/>{legend}
            <Bar dataKey="rate" name="Delivery rate" fill={BRAND} fillOpacity={0.35} barSize={16} isAnimationActive={false}/>
            <Line dataKey="average" name="3-month average" stroke={AMBER} strokeWidth={2} dot={{ r: 2 }} isAnimationActive={false}/>
          </ComposedChart>
        </Panel>
        <Panel title="Sign-ups" note="Last 12 months">
          <AreaChart data={series.registrations_monthly}>
            {grid}<XAxis dataKey="label" {...axis}/><YAxis allowDecimals={false} width={36} {...axis}/><Tooltip content={<ChartTooltip/>}/>
            <Area dataKey="count" name="New customers" stroke={BRAND} fill={BRAND} fillOpacity={0.08} strokeWidth={2} isAnimationActive={false}/>
          </AreaChart>
        </Panel>
        <Panel title="Revenue" note="Last 12 months, TZS" wide>
          <BarChart data={series.revenue_monthly}>
            {grid}<XAxis dataKey="label" {...axis}/><YAxis tickFormatter={compactNumber} width={48} {...axis}/><Tooltip content={<ChartTooltip/>} cursor={{ fill: '#F3F5F8' }}/>
            <Bar dataKey="amount" name="Revenue (TZS)" fill={BRAND} maxBarSize={28} isAnimationActive={false}/>
          </BarChart>
        </Panel>
        <Panel title="Paying customers" note="End of each month">
          <BarChart data={series.paying_vs_non_paying_monthly}>
            {grid}<XAxis dataKey="label" {...axis}/><YAxis allowDecimals={false} tickFormatter={compactNumber} width={40} {...axis}/><Tooltip content={<ChartTooltip/>} cursor={{ fill: '#F3F5F8' }}/>{legend}
            <Bar dataKey="paying" name="Paying" stackId="u" fill={GREEN} isAnimationActive={false}/>
            <Bar dataKey="non_paying" name="Not paying" stackId="u" fill="#CBD2DE" isAnimationActive={false}/>
          </BarChart>
        </Panel>
      </div>
    </div>
  );
}
