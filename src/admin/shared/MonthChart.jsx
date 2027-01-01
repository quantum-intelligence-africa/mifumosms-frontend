// The small charts of the Dashboard and of Transactions. The drawing library is large, so it comes after the figures and tables of the page.
import React from 'react';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { ChartTooltip, compactNumber } from '../core';

const axis = { tick: { fontSize: 12, fill: '#55607A' }, axisLine: false, tickLine: false };

/** series: [key, name, colour]. Bars stand on each other; `area` draws one line with a tint below it. */
export default function MonthChart({ data, series, area, legend }) {
  const Chart = area ? AreaChart : BarChart;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <Chart data={data}>
        <CartesianGrid stroke="#EEF0F4" vertical={false}/>
        <XAxis dataKey="label" minTickGap={12} {...axis}/>
        <YAxis allowDecimals={false} tickFormatter={compactNumber} width={48} {...axis}/>
        <Tooltip content={<ChartTooltip/>} cursor={area ? undefined : { fill: '#F3F5F8' }}/>
        {legend && <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }}/>}
        {series.map(([key, name, colour]) => (area
          ? <Area key={key} dataKey={key} name={name} stroke={colour} fill={colour} fillOpacity={0.08} strokeWidth={2} isAnimationActive={false}/>
          : <Bar key={key} dataKey={key} name={name} stackId="a" fill={colour} maxBarSize={28} isAnimationActive={false}/>))}
      </Chart>
    </ResponsiveContainer>
  );
}
