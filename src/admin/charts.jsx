import { BRAND } from './core';

/** A small trend line under a figure. A plain drawing: no chart library is loaded for it. */
function Spark({ values }) {
  const max = Math.max(...values), min = Math.min(...values), span = max - min || 1;
  const points = values.map((v, i) => `${(i / (values.length - 1)) * 100},${22 - ((v - min) / span) * 20}`).join(' ');
  return (
    <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true" style={{ display: 'block', width: '100%', height: 24, marginTop: 4 }}>
      <polyline points={points} fill="none" stroke={BRAND} strokeWidth="1.25" vectorEffect="non-scaling-stroke"/>
    </svg>
  );
}

// A figure, not a card: the label says what it is, the number is the content.
export function StatCard({ title, value, desc, sparkline, sparkKey = 'count' }) {
  const values = Array.isArray(sparkline) ? sparkline.map((d) => Number(d?.[sparkKey] || 0)) : [];
  return (
    <div className="senda-stat">
      <div className="senda-stat-label">{title}</div>
      <div className="senda-stat-value" title={typeof value === 'string' ? value : undefined}>{value}</div>
      {desc && <div className="senda-stat-desc" title={typeof desc === 'string' ? desc : undefined}>{desc}</div>}
      {values.length > 1 && values.some((v) => v > 0) && <Spark values={values}/>}
    </div>
  );
}
