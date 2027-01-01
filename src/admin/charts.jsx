import React from 'react';
import { Area, AreaChart, ResponsiveContainer } from 'recharts';
import { BRAND } from './core';

// ─── StatCard ─────────────────────────────────────────────────────────────────
export function StatCard({ title, value, desc, sparkline, sparkKey = 'count' }) {
  // Per /analytics/summary docs: tiles only carry value/label/description.
  // Trends come from the 12-month `series.*` arrays — pass them as `sparkline` to
  // render a small inline area chart at the bottom of the tile.
  const hasSpark = Array.isArray(sparkline) && sparkline.length > 1
    && sparkline.some(d => Number(d?.[sparkKey] || 0) > 0);
  // A figure, not a card: the label says what it is, the number is the content. No icon and no colour per tile:
  // twelve differently coloured icons told the reader nothing the labels did not already say.
  return (
    <div className="senda-stat">
      <div className="senda-stat-label">{title}</div>
      <div className="senda-stat-value">{value}</div>
      {desc && <div className="senda-stat-desc" title={typeof desc === 'string' ? desc : undefined}>{desc}</div>}
      {hasSpark && (
        <div style={{height:28,marginTop:8}}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={sparkline} margin={{top:2,right:0,left:0,bottom:0}}>
              <Area type="monotone" dataKey={sparkKey} stroke={BRAND} strokeWidth={1.5} fill="none" dot={false} isAnimationActive={false}/>
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  );
}
