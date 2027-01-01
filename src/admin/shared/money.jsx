// What the finance pages share: names of payment types and statuses, and the range picker.
import React from 'react';
import { ToneBadge, todayIso } from '../core';

const STATUS = {
  completed: ['green', 'Completed'], pending: ['amber', 'Pending'], failed: ['red', 'Failed'],
  cancelled: ['grey', 'Cancelled'], expired: ['grey', 'Expired'], refunded: ['blue', 'Refunded'],
};
export function PaymentStatus({ status }) {
  const [tone, text] = STATUS[status] || ['grey', status || 'Unknown'];
  return <ToneBadge tone={tone}>{text}</ToneBadge>;
}

// Plain dates in East Africa Time, counted on the calendar (never through the computer's own clock).
const shift = (iso, days) => { const d = new Date(`${iso}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + days); return d.toISOString().slice(0, 10); };
export const RANGES = [
  ['today', 'Today'], ['7d', 'Last 7 days'], ['30d', 'Last 30 days'], ['month', 'This month'], ['last_month', 'Last month'], ['90d', 'Last 90 days'],
  ['year', 'This year'], ['all', 'All time'], ['custom', 'Choose dates'],
];
/** First and last day of a named range ('' = no limit). */
export function rangeDates(range, from = '', to = '') {
  const today = todayIso();
  switch (range) {
    case 'today': return [today, today];
    case '7d': return [shift(today, -6), today];
    case '30d': return [shift(today, -29), today];
    case '90d': return [shift(today, -89), today];
    case 'month': return [`${today.slice(0, 7)}-01`, today];
    case 'last_month': { const end = shift(`${today.slice(0, 7)}-01`, -1); return [`${end.slice(0, 7)}-01`, end]; }
    case 'year': return [`${today.slice(0, 4)}-01-01`, today];
    case 'custom': return [from, to];
    default: return ['', ''];
  }
}

export function RangePicker({ filters, setFilters }) {
  return (
    <>
      <select className="senda-input" aria-label="Date range" value={filters.range} onChange={(e) => setFilters({ range: e.target.value, from: '', to: '' })}>
        {RANGES.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
      </select>
      {filters.range === 'custom' && (
        <>
          <input type="date" className="senda-input" aria-label="From" value={filters.from} max={filters.to || undefined} onChange={(e) => setFilters({ from: e.target.value })}/>
          <input type="date" className="senda-input" aria-label="To" value={filters.to} min={filters.from || undefined} onChange={(e) => setFilters({ to: e.target.value })}/>
        </>
      )}
    </>
  );
}

export const Choice = ({ label, value, onChange, options }) => (
  <select className="senda-input" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{label}</option>
    {options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
  </select>
);
