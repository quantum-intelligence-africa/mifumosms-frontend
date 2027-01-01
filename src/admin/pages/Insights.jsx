import React, { useCallback, useEffect, useState } from 'react';
import {
  Area, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts';
import { AlertTriangle, DollarSign, Download, MessageSquare, MoonStar, Tag, UserCheck, UserX, Wallet } from 'lucide-react';
import {
  AMBER, AppContext, BRAND, Badge, CYAN, ChartTooltip, GREEN, LoadingState, ORANGE, RED, VIOLET, adminFetch, compactNumber,
  downloadEngagementCsv,
  useBreakpoint,
} from '../core';
import { buildOwnerResolver } from '../shared/buildOwnerResolver';

// ─── Toggleable chart/table panel (generic) ───────────────────────────────────
// Renders a card with header + Chart/Table toggle. Each metric supplies its own
// `renderChart()` and `renderTable()` so charts can vary (Area, Bar, Pie, etc).
function ToggleablePanel({ title, subtitle, color, hasData = true, emptyMsg = 'No data.', renderChart, renderTable, footer, headerAction }) {
  const [view, setView] = useState('chart');

  const TabBtn = ({ id, label }) => (
    <button
      onClick={() => setView(id)}
      style={{
        height:26, padding:'0 11px', borderRadius:6, border:'none', cursor:'pointer',
        fontSize:12, fontWeight:600,
        background: view === id ? color : '#f1f5f9',
        color:      view === id ? '#fff' : '#64748b',
        transition:'all .15s',
      }}
    >{label}</button>
  );

  return (
    <div className="senda-card" style={{overflow:'hidden',display:'flex',flexDirection:'column'}}>
      <div style={{padding:'14px 18px',borderBottom:'1px solid #f1f5f9',display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:8,flexWrap:'wrap'}}>
        <div style={{minWidth:0,flex:1}}>
          <h4 style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>{title}</h4>
          {subtitle && <p style={{fontSize:12,color:'#64748b',marginTop:2}}>{subtitle}</p>}
        </div>
        <div style={{display:'flex',gap:6,flexShrink:0,alignItems:'center'}}>
          {headerAction}
          <TabBtn id="chart" label="Chart"/>
          <TabBtn id="table" label="Table"/>
        </div>
      </div>

      {!hasData ? (
        <div style={{padding:'40px 18px',textAlign:'center',color:'#64748b',fontSize:12}}>{emptyMsg}</div>
      ) : (
        <div style={{flex:1,minHeight:0}}>{view === 'chart' ? renderChart() : renderTable()}</div>
      )}

      {hasData && footer && (
        <div style={{padding:'8px 18px',borderTop:'1px solid #f1f5f9',fontSize:12,color:'#64748b'}}>
          {typeof footer === 'function' ? footer(view) : footer}
        </div>
      )}
    </div>
  );
}

// Helpers used by Insights panels
const InsightsChartBox = ({ children, height = 280 }) => (
  <div style={{padding:'12px 18px 14px',height}}>
    <ResponsiveContainer width="100%" height="100%">{children}</ResponsiveContainer>
  </div>
);

// Standard axis-title style + helpers — keeps every chart self-explanatory.
const AXIS_TITLE_STYLE = { fontSize:12, fill: '#475569', fontWeight: 700, textAnchor: 'middle' };

const xAxisTitle = (text) => ({ value: text, position: 'insideBottom', offset: -6, style: AXIS_TITLE_STYLE });

const yAxisTitle = (text) => ({ value: text, angle: -90, position: 'insideLeft', offset: 0, style: AXIS_TITLE_STYLE });

const CHART_MARGIN = { top: 10, right: 16, left: 14, bottom: 28 };

// Click any row to drill into per-row detail. Each item must carry __key
// (unique) and may optionally set __highlight (light background row).
function ExpandableTable({ headers, items, renderRow, renderDetail, maxHeight = 320, accent = '#0A5CDB' }) {
  const [openKey, setOpenKey] = useState(null);
  return (
    <div style={{maxHeight, overflowY:'auto'}}>
      <table className="senda-table" style={{width:'100%'}}>
        <thead>
          <tr>
            {headers.map(h => <th key={h}>{h}</th>)}
            <th style={{width:30}}/>
          </tr>
        </thead>
        <tbody>
          {items.map((item, i) => {
            const key = item.__key ?? i;
            const isOpen = openKey === key;
            const baseBg = isOpen ? '#eff6ff' : (item.__highlight ? '#f8fafc' : undefined);
            return (
              <React.Fragment key={key}>
                <tr
                  onClick={() => setOpenKey(isOpen ? null : key)}
                  style={{cursor:'pointer', background:baseBg, transition:'background .12s'}}
                  title={isOpen ? 'Click to collapse' : 'Click to see details'}
                >
                  {renderRow(item, i)}
                  <td style={{textAlign:'center', color: isOpen ? accent : '#cbd5e1', fontSize:13, fontWeight:700, userSelect:'none'}}>
                    {isOpen ? '▾' : '▸'}
                  </td>
                </tr>
                {isOpen && renderDetail && (
                  <tr key={`${key}-d`}>
                    <td colSpan={headers.length + 1} style={{padding:'14px 18px', background:'#f8fafc', borderTop:`2px solid ${accent}`, borderBottom:'1px solid #e2e8f0'}}>
                      {renderDetail(item, i)}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            );
          })}
          {items.length === 0 && (
            <tr><td colSpan={headers.length + 1} style={{padding:'30px 18px', textAlign:'center', color:'#64748b', fontSize:12}}>No data.</td></tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

// Reusable detail block: label/value grid for a user-like object.
function DetailGrid({ fields }) {
  return (
    <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(170px, 1fr))', gap:12}}>
      {fields.map((f, i) => (
        <div key={f.label + i}>
          <div style={{fontSize:12, fontWeight:700, color:'#64748b', marginBottom:3}}>{f.label}</div>
          <div style={{fontSize:12, color:'#0f172a', fontWeight:600, lineHeight:1.4, wordBreak:'break-word'}}>
            {f.value === null || f.value === undefined || f.value === '' ? <span style={{color:'#cbd5e1'}}>—</span> : f.value}
          </div>
        </div>
      ))}
    </div>
  );
}

// Build a set of partner-owner emails (e.g. development@swahilies.com) so consumers
// can filter "our own users" out of the partner-network end-customers.
function getPartnerOwnerEmails(partners = []) {
  const set = new Set();
  (partners || []).forEach(p => {
    const e = String(p.owner?.email || '').trim().toLowerCase();
    if (e) set.add(e);
  });
  return set;
}

function userDetailFields(u) {
  return [
    { label:'User ID',   value: u.id },
    { label:'Phone',     value: u.phone },
    { label:'Email',     value: u.email },
    { label:'Role',      value: u.role },
    { label:'Status',    value: u.status },
    { label:'Joined',    value: u.joined_at ? new Date(u.joined_at).toLocaleString() : null },
    { label:'Last Seen', value: u.last_seen_at ? new Date(u.last_seen_at).toLocaleString() : 'Never' },
    { label:'SMS Sent',  value: (u.sms_sent ?? 0).toLocaleString() },
    { label:'Balance',   value: `${(u.balance ?? 0).toLocaleString()} TZS` },
  ];
}

// Paginated, downloadable table for "Approved Sender · No Payment".
// Shows sender + owner phone (looked up from /users), keeps click-to-expand
// drill-down, and exposes a CSV export of the full filtered list.
// Buckets mirror the Idle Buyers bar-chart (`inactiveBuyerBuckets`).
// Used to filter "users who bought SMS/sender but haven't logged in for >7d".
const IDLE_BUYER_BUCKETS = [
  { id: 'all',     label: 'All',       min: null, max: null },
  { id: '7-14',    label: '7–14 d',    min: 7,    max: 14 },
  { id: '15-30',   label: '15–30 d',   min: 15,   max: 30 },
  { id: '31-60',   label: '31–60 d',   min: 31,   max: 60 },
  { id: '61-90',   label: '61–90 d',   min: 61,   max: 90 },
  { id: '90+',     label: '90+ d',     min: 91,   max: Infinity },
  { id: 'never',   label: 'Never seen',min: null, max: null },
];

const matchesIdleBucket = (u, bucketId) => {
  if (bucketId === 'all') return true;
  if (bucketId === 'never') return !u.last_seen_at;
  if (!u.last_seen_at) return false;
  const b = IDLE_BUYER_BUCKETS.find(x => x.id === bucketId);
  if (!b || b.min == null) return true;
  const days = Math.floor((Date.now() - new Date(u.last_seen_at).getTime()) / 86400000);
  return days >= b.min && days <= b.max;
};

// Idle Buyers table: paginated, filterable, with purchase context per row.
// Each row carries a `tx` map index so we can show "last purchase, total spent,
// purchase count" without recomputing globally inside renderRow.
function IdleBuyersTable({ rows, transactions = [] }) {
  const [page, setPage]       = useState(1);
  const [openKey, setOpenKey] = useState(null);
  const [bucket, setBucket]   = useState('all');
  const PER = 15;
  const DAY = 86400000;
  const now = Date.now();

  useEffect(() => { setPage(1); }, [rows.length, bucket]);

  // Pre-compute purchase stats per user once. Successful transactions only.
  const txStatsByUser = React.useMemo(() => {
    const map = new Map();
    transactions.forEach(t => {
      const status = String(t.status || '').toLowerCase();
      if (status && status !== 'completed' && status !== 'success') return;
      const id    = t.user_id || t.user;
      const email = String(t.user_email || '').toLowerCase();
      const amt   = Number(t.amount || t.total || t.total_price || 0);
      const date  = t.created_at ? new Date(t.created_at) : null;
      const apply = (k) => {
        if (!k) return;
        const cur = map.get(k) || { count: 0, total: 0, lastDate: null, sources: new Set() };
        cur.count += 1;
        cur.total += amt;
        if (date && (!cur.lastDate || date > cur.lastDate)) cur.lastDate = date;
        if (t.source) cur.sources.add(t.source);
        map.set(k, cur);
      };
      apply(id);
      apply(email);
    });
    return map;
  }, [transactions]);

  const statsFor = (u) => {
    const byId    = u.id    && txStatsByUser.get(u.id);
    const byEmail = u.email && txStatsByUser.get(String(u.email).toLowerCase());
    return byId || byEmail || { count: 0, total: 0, lastDate: null, sources: new Set() };
  };

  const filteredRows = React.useMemo(
    () => rows.filter(u => matchesIdleBucket(u, bucket)),
    [rows, bucket]
  );

  const bucketCounts = React.useMemo(() => {
    const counts = {};
    IDLE_BUYER_BUCKETS.forEach(b => {
      counts[b.id] = b.id === 'all' ? rows.length : rows.filter(u => matchesIdleBucket(u, b.id)).length;
    });
    return counts;
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PER));
  const safePage   = Math.min(page, totalPages);
  const paged      = filteredRows.slice((safePage - 1) * PER, safePage * PER);

  const handleDownload = () => {
    if (filteredRows.length === 0) return;
    // Per request: Insights CSVs export only Name + Phone (no email / no other fields).
    const headers = ['Name','Phone'];
    const escape = (c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`;
    const lines  = [headers.map(escape).join(',')];
    filteredRows.forEach(u => {
      lines.push([u.name || '', u.phone || ''].map(escape).join(','));
    });
    const tag = bucket === 'all' ? 'all' : bucket.replace(/[^a-z0-9-]/gi, '');
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `idle-buyers-${tag}-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const pageBtn = (label, onClick, disabled) => (
    <button onClick={onClick} disabled={disabled}
      style={{padding:'4px 10px', background:'#f1f5f9', color:'#475569', border:'none', borderRadius:6,
        fontSize:12, fontWeight:600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .5 : 1}}>
      {label}
    </button>
  );

  const activeLabel = IDLE_BUYER_BUCKETS.find(b => b.id === bucket)?.label;

  // Inline mini-chart data — every bucket except "all" so the chart and the
  // chips agree, and clicking a bar sets the active bucket.
  const chartData = IDLE_BUYER_BUCKETS.filter(b => b.id !== 'all').map(b => ({
    id: b.id,
    label: b.label,
    count: bucketCounts[b.id] || 0,
    isActive: bucket === b.id,
  }));

  return (
    <div>
      {/* Inline distribution chart — visible without toggling to Chart view */}
      <div style={{padding:'10px 18px 0'}}>
        <div style={{fontSize:12, fontWeight:700, color:'#64748b', marginBottom:4}}>
          Distribution by days since last login
        </div>
        <div style={{height:90}}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{top:6,right:8,left:0,bottom:0}}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
              <XAxis dataKey="label" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
              <YAxis allowDecimals={false} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={28}/>
              <Tooltip content={<ChartTooltip/>}/>
              <Bar dataKey="count" name="Idle buyers" radius={[4,4,0,0]} barSize={22} isAnimationActive={false}
                onClick={(d) => d?.id && setBucket(d.id)} cursor="pointer">
                {chartData.map((d, i) => (
                  <Cell key={i} fill={d.isActive ? AMBER : `${AMBER}88`} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Bucket chips — same data, mirrors the chart */}
      <div style={{padding:'10px 18px 0', display:'flex', flexWrap:'wrap', gap:6, alignItems:'center'}}>
        <span style={{fontSize:12, fontWeight:700, color:'#64748b', marginRight:4}}>Days since last login</span>
        {IDLE_BUYER_BUCKETS.map(b => {
          const isActive = bucket === b.id;
          const count = bucketCounts[b.id] || 0;
          if (b.id !== 'all' && count === 0) return null;
          return (
            <button key={b.id} onClick={() => setBucket(b.id)}
              style={{
                height:26, padding:'0 10px', borderRadius:99, border:'none', cursor:'pointer',
                fontSize:12, fontWeight:600,
                background: isActive ? AMBER : '#f1f5f9',
                color:      isActive ? '#fff' : '#475569',
              }}>
              {b.label}
              <span style={{
                marginLeft:5, fontSize:12, fontWeight:700,
                background: isActive ? 'rgba(255,255,255,.25)' : '#e2e8f0',
                color:      isActive ? '#fff' : '#94a3b8',
                padding:'1px 6px', borderRadius:99,
              }}>{count}</span>
            </button>
          );
        })}
      </div>

      {/* Toolbar */}
      <div style={{padding:'10px 18px', borderBottom:'1px solid #f1f5f9', display:'flex',
        justifyContent:'space-between', alignItems:'center', gap:8, flexWrap:'wrap'}}>
        <span style={{fontSize:12, color:'#475569', fontWeight:600}}>
          {filteredRows.length === 0
            ? bucket === 'all' ? 'No idle buyers right now.' : 'No buyers match this bucket.'
            : `${(safePage-1)*PER + 1}–${Math.min(safePage*PER, filteredRows.length)} of ${filteredRows.length}${bucket !== 'all' ? ` (${rows.length} total)` : ''}`}
        </span>
        <button onClick={handleDownload} disabled={filteredRows.length === 0}
          style={{display:'inline-flex', alignItems:'center', gap:6, padding:'7px 12px',
            background: filteredRows.length === 0 ? '#f1f5f9' : AMBER,
            color:      filteredRows.length === 0 ? '#94a3b8' : '#fff',
            border:'none', borderRadius:7, fontSize:12, fontWeight:700,
            cursor: filteredRows.length === 0 ? 'not-allowed' : 'pointer'}}>
          <Download size={13} strokeWidth={2.4}/>
          Download CSV ({filteredRows.length}{bucket !== 'all' ? ` · ${activeLabel}` : ''})
        </button>
      </div>

      {/* Table */}
      <div style={{maxHeight: 380, overflowY:'auto'}}>
        <table className="senda-table" style={{width:'100%'}}>
          <thead>
            <tr>
              <th>User</th><th>Phone</th><th>Last Seen</th><th>Purchases</th><th>Total Spent</th><th style={{width:30}}/>
            </tr>
          </thead>
          <tbody>
            {paged.map((u, i) => {
              const key  = u.id || u.email || `r${(safePage-1)*PER + i}`;
              const isOpen = openKey === key;
              const days = u.last_seen_at ? Math.floor((now - new Date(u.last_seen_at).getTime()) / DAY) : null;
              const st   = statsFor(u);
              return (
                <React.Fragment key={key}>
                  <tr onClick={() => setOpenKey(isOpen ? null : key)}
                    style={{cursor:'pointer', background: isOpen ? '#fffbeb' : undefined, transition:'background .12s'}}
                    title={isOpen ? 'Click to collapse' : 'Click for details'}>
                    <td>
                      <div style={{fontWeight:600,fontSize:12,color:'#0f172a',maxWidth:140,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.name || '—'}</div>
                      <div style={{fontSize:12,color:'#64748b',maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.email || '—'}</div>
                    </td>
                    <td style={{fontSize:12, color:'#475569', fontFamily:'ui-monospace, Menlo, monospace', whiteSpace:'nowrap'}}>{u.phone || '—'}</td>
                    <td style={{fontSize:12, color:'#64748b', whiteSpace:'nowrap'}}>
                      {u.last_seen_at ? new Date(u.last_seen_at).toLocaleDateString() : 'Never'}
                      {days != null && <div style={{fontSize:12,color:AMBER,fontWeight:700}}>{days} d ago</div>}
                    </td>
                    <td style={{fontSize:12,fontWeight:700,color:'#0f172a'}}>{st.count}</td>
                    <td style={{fontSize:12,fontWeight:700,color:GREEN,whiteSpace:'nowrap'}}>{st.total.toLocaleString()} TZS</td>
                    <td style={{textAlign:'center', fontWeight:700, color: isOpen ? AMBER : '#cbd5e1', userSelect:'none'}}>{isOpen ? '▾' : '▸'}</td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={6} style={{padding:'14px 18px', background:'#f8fafc', borderTop:`2px solid ${AMBER}`, borderBottom:'1px solid #e2e8f0'}}>
                        <DetailGrid fields={[
                          ...userDetailFields(u),
                          { label:'Days idle',        value: days === null ? 'Never seen' : <span style={{color:AMBER, fontWeight:700}}>{days} days</span> },
                          { label:'Successful purchases', value: st.count },
                          { label:'Total spent',      value: <span style={{color:GREEN, fontWeight:700}}>{st.total.toLocaleString()} TZS</span> },
                          { label:'Last purchase',    value: st.lastDate ? new Date(st.lastDate).toLocaleString() : '—' },
                          { label:'Purchase sources', value: st.sources.size ? [...st.sources].join(', ') : '—' },
                        ]}/>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {paged.length === 0 && (
              <tr><td colSpan={6} style={{padding:'30px 18px', textAlign:'center', color:'#64748b', fontSize:12}}>No data.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{padding:'10px 18px', display:'flex', justifyContent:'space-between', alignItems:'center', gap:6, borderTop:'1px solid #f1f5f9'}}>
          <span style={{fontSize:12, color:'#64748b'}}>Page {safePage} / {totalPages}</span>
          <div style={{display:'flex', gap:4}}>
            {pageBtn('«',      () => setPage(1),                            safePage === 1)}
            {pageBtn('← Prev', () => setPage(p => Math.max(1, p - 1)),      safePage === 1)}
            {pageBtn('Next →', () => setPage(p => Math.min(totalPages, p+1)), safePage === totalPages)}
            {pageBtn('»',      () => setPage(totalPages),                   safePage === totalPages)}
          </div>
        </div>
      )}
    </div>
  );
}

// Buckets mirror the Inactive Users bar-chart so the filter chips match its axis.
const INACTIVE_USER_BUCKETS = [
  { id: 'all',       label: 'All',       min: null, max: null },
  { id: '30-60',     label: '30–60 d',   min: 30,   max: 60 },
  { id: '60-90',     label: '60–90 d',   min: 60,   max: 90 },
  { id: '90-180',    label: '90–180 d',  min: 90,   max: 180 },
  { id: '180+',      label: '180+ d',    min: 180,  max: Infinity },
  { id: 'never',     label: 'Never',     min: null, max: null }, // never logged in
  { id: 'suspended', label: 'Suspended', min: null, max: null }, // suspended account
];

const matchesUserBucket = (u, bucketId) => {
  if (bucketId === 'all') return true;
  if (bucketId === 'suspended') return (u.status || '').toLowerCase() === 'suspended';
  // For day-range buckets, suspended users are excluded so they don't double-count.
  if ((u.status || '').toLowerCase() === 'suspended') return false;
  if (bucketId === 'never') return !u.last_seen_at;
  if (!u.last_seen_at) return false;
  const b = INACTIVE_USER_BUCKETS.find(x => x.id === bucketId);
  if (!b || b.min == null) return true;
  const days = Math.floor((Date.now() - new Date(u.last_seen_at).getTime()) / 86400000);
  return days >= b.min && days <= b.max;
};

function InactiveUsersTable({ rows }) {
  const [page, setPage]       = useState(1);
  const [openKey, setOpenKey] = useState(null);
  const [bucket, setBucket]   = useState('all');
  const PER = 15;
  const DAY = 86400000;
  const now = Date.now();

  useEffect(() => { setPage(1); }, [rows.length, bucket]);

  const filteredRows = React.useMemo(
    () => rows.filter(u => matchesUserBucket(u, bucket)),
    [rows, bucket]
  );

  const bucketCounts = React.useMemo(() => {
    const counts = {};
    INACTIVE_USER_BUCKETS.forEach(b => {
      counts[b.id] = b.id === 'all' ? rows.length : rows.filter(u => matchesUserBucket(u, b.id)).length;
    });
    return counts;
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PER));
  const safePage   = Math.min(page, totalPages);
  const paged      = filteredRows.slice((safePage - 1) * PER, safePage * PER);

  const handleDownload = () => {
    if (filteredRows.length === 0) return;
    // Insights CSVs export only Name + Phone.
    const headers = ['Name','Phone'];
    const escape = (c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`;
    const lines = [headers.map(escape).join(',')];
    filteredRows.forEach(u => {
      lines.push([u.name || '', u.phone || ''].map(escape).join(','));
    });
    const bucketTag = bucket === 'all' ? 'all' : bucket.replace(/[^a-z0-9-]/gi, '');
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `inactive-users-${bucketTag}-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const pageBtn = (label, onClick, disabled) => (
    <button onClick={onClick} disabled={disabled}
      style={{padding:'4px 10px', background:'#f1f5f9', color:'#475569', border:'none', borderRadius:6,
        fontSize:12, fontWeight:600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .5 : 1}}>
      {label}
    </button>
  );

  const activeBucketLabel = INACTIVE_USER_BUCKETS.find(b => b.id === bucket)?.label;

  return (
    <div>
      {/* Bucket filter chips — match the chart's axis */}
      <div style={{padding:'10px 18px 0', display:'flex', flexWrap:'wrap', gap:6, alignItems:'center'}}>
        <span style={{fontSize:12, fontWeight:700, color:'#64748b', marginRight:4}}>Inactivity range</span>
        {INACTIVE_USER_BUCKETS.map(b => {
          const isActive = bucket === b.id;
          const count    = bucketCounts[b.id] || 0;
          if (b.id !== 'all' && count === 0) return null;
          return (
            <button key={b.id} onClick={() => setBucket(b.id)}
              style={{
                height:26, padding:'0 10px', borderRadius:99, border:'none', cursor:'pointer',
                fontSize:12, fontWeight:600,
                background: isActive ? RED : '#f1f5f9',
                color:      isActive ? '#fff' : '#475569',
                transition:'background .12s, color .12s',
              }}>
              {b.label}
              <span style={{
                marginLeft:5, fontSize:12, fontWeight:700,
                background: isActive ? 'rgba(255,255,255,.25)' : '#e2e8f0',
                color:      isActive ? '#fff' : '#94a3b8',
                padding:'1px 6px', borderRadius:99,
              }}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Toolbar — counts + download */}
      <div style={{padding:'10px 18px', borderBottom:'1px solid #f1f5f9', display:'flex',
        justifyContent:'space-between', alignItems:'center', gap:8, flexWrap:'wrap'}}>
        <span style={{fontSize:12, color:'#475569', fontWeight:600}}>
          {filteredRows.length === 0
            ? bucket === 'all' ? 'No inactive users.' : 'No users match this bucket.'
            : `${(safePage-1)*PER + 1}–${Math.min(safePage*PER, filteredRows.length)} of ${filteredRows.length}${bucket !== 'all' ? ` (${rows.length} total)` : ''}`}
        </span>
        <button onClick={handleDownload} disabled={filteredRows.length === 0}
          style={{display:'inline-flex', alignItems:'center', gap:6, padding:'7px 12px',
            background: filteredRows.length === 0 ? '#f1f5f9' : RED,
            color:      filteredRows.length === 0 ? '#94a3b8' : '#fff',
            border:'none', borderRadius:7, fontSize:12, fontWeight:700,
            cursor: filteredRows.length === 0 ? 'not-allowed' : 'pointer'}}>
          <Download size={13} strokeWidth={2.4}/>
          Download CSV ({filteredRows.length}{bucket !== 'all' ? ` · ${activeBucketLabel}` : ''})
        </button>
      </div>

      {/* Table */}
      <div style={{maxHeight: 380, overflowY:'auto'}}>
        <table className="senda-table" style={{width:'100%'}}>
          <thead>
            <tr>
              <th>User</th><th>Email</th><th>Phone</th><th>Last Seen</th><th>Status</th><th style={{width:30}}/>
            </tr>
          </thead>
          <tbody>
            {paged.map((u, i) => {
              const key    = u.id || u.email || `r${(safePage-1)*PER + i}`;
              const isOpen = openKey === key;
              const days   = u.last_seen_at ? Math.floor((now - new Date(u.last_seen_at).getTime()) / DAY) : null;
              const reason = (u.status||'').toLowerCase() === 'suspended' ? 'Suspended account'
                           : days === null ? 'Has never logged in'
                           : `${days} days since last seen`;
              return (
                <React.Fragment key={key}>
                  <tr onClick={() => setOpenKey(isOpen ? null : key)}
                    style={{cursor:'pointer', background: isOpen ? '#fef2f2' : undefined, transition:'background .12s'}}
                    title={isOpen ? 'Click to collapse' : 'Click for details'}>
                    <td style={{fontWeight:600, fontSize:12, color:'#0f172a'}}>{u.name || '—'}</td>
                    <td style={{fontSize:12, color:'#64748b', maxWidth:160, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{u.email || '—'}</td>
                    <td style={{fontSize:12, color:'#475569', fontFamily:'ui-monospace, Menlo, monospace', whiteSpace:'nowrap'}}>{u.phone || '—'}</td>
                    <td style={{fontSize:12, color:'#64748b', whiteSpace:'nowrap'}}>{u.last_seen_at ? new Date(u.last_seen_at).toLocaleDateString() : 'Never'}</td>
                    <td><Badge status={u.status}/></td>
                    <td style={{textAlign:'center', fontWeight:700, color: isOpen ? RED : '#cbd5e1', userSelect:'none'}}>{isOpen ? '▾' : '▸'}</td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={6} style={{padding:'14px 18px', background:'#f8fafc', borderTop:`2px solid ${RED}`, borderBottom:'1px solid #e2e8f0'}}>
                        <DetailGrid fields={[
                          ...userDetailFields(u),
                          { label:'Reason inactive', value: <span style={{color:RED, fontWeight:700}}>{reason}</span> },
                        ]}/>
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {paged.length === 0 && (
              <tr><td colSpan={6} style={{padding:'30px 18px', textAlign:'center', color:'#64748b', fontSize:12}}>No data.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{padding:'10px 18px', display:'flex', justifyContent:'space-between', alignItems:'center', gap:6, borderTop:'1px solid #f1f5f9'}}>
          <span style={{fontSize:12, color:'#64748b'}}>Page {safePage} / {totalPages}</span>
          <div style={{display:'flex', gap:4}}>
            {pageBtn('«',      () => setPage(1),                              safePage === 1)}
            {pageBtn('← Prev', () => setPage(p => Math.max(1, p - 1)),        safePage === 1)}
            {pageBtn('Next →', () => setPage(p => Math.min(totalPages, p+1)), safePage === totalPages)}
            {pageBtn('»',      () => setPage(totalPages),                     safePage === totalPages)}
          </div>
        </div>
      )}
    </div>
  );
}

// Buckets must mirror the chart's `approvedAgeBuckets` so the filter labels match
// what the user sees on the chart axis.
const APPROVED_AGE_BUCKETS = [
  { id: 'all',     label: 'All',     min: null, max: null },
  { id: 'lt7',     label: '< 7 d',   min: 0,    max: 7 },
  { id: '7-30',    label: '7–30 d',  min: 7,    max: 30 },
  { id: '30-60',   label: '30–60 d', min: 30,   max: 60 },
  { id: '60-90',   label: '60–90 d', min: 60,   max: 90 },
  { id: '90+',     label: '90+ d',   min: 90,   max: Infinity },
  { id: 'unknown', label: 'Unknown', min: null, max: null },
];

const matchesBucket = (s, bucketId) => {
  if (bucketId === 'all') return true;
  const ts = s.approved_at || s.created_at;
  if (bucketId === 'unknown') return !ts;
  if (!ts) return false;
  const b = APPROVED_AGE_BUCKETS.find(x => x.id === bucketId);
  if (!b) return true;
  const days = Math.floor((Date.now() - new Date(ts).getTime()) / 86400000);
  return days >= b.min && days <= b.max;
};

function ApprovedNoPaymentTable({ rows, users, partners = [] }) {
  const [page, setPage] = useState(1);
  const [openKey, setOpenKey] = useState(null);
  const [bucket, setBucket]  = useState('all');
  const PER = 15;

  // Reset to page 1 when source data or filter changes.
  useEffect(() => { setPage(1); }, [rows.length, bucket]);

  // Apply bucket filter once; everything else (counts, paging, CSV) flows from this.
  const filteredRows = React.useMemo(
    () => rows.filter(s => matchesBucket(s, bucket)),
    [rows, bucket]
  );

  // Per-chip counts so the filter pills show how many rows fall in each bucket.
  const bucketCounts = React.useMemo(() => {
    const counts = {};
    APPROVED_AGE_BUCKETS.forEach(b => {
      counts[b.id] = b.id === 'all' ? rows.length : rows.filter(s => matchesBucket(s, b.id)).length;
    });
    return counts;
  }, [rows]);

  const totalPages = Math.max(1, Math.ceil(filteredRows.length / PER));
  const safePage   = Math.min(page, totalPages);
  const paged      = filteredRows.slice((safePage - 1) * PER, safePage * PER);

  const lookupOwner = React.useMemo(() => buildOwnerResolver(users, partners), [users, partners]);

  const handleDownload = () => {
    if (filteredRows.length === 0) return;
    // Insights CSVs export only Name + Phone. Owner name comes from the
    // resolved user record (falls back to the sender name itself).
    const headers = ['Name','Phone'];
    const escape = (c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`;
    const lines = [headers.map(escape).join(',')];
    filteredRows.forEach(s => {
      const u = lookupOwner(s);
      const name  = u?.name || s.name || s.sender_name || s.sender_id || '';
      const phone = u?.phone || '';
      lines.push([name, phone].map(escape).join(','));
    });
    // Filename reflects the active bucket so files don't collide.
    const bucketTag = bucket === 'all' ? 'all' : bucket.replace(/[^a-z0-9-]/gi, '');
    const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url  = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `approved-sender-no-credits-${bucketTag}-${new Date().toISOString().slice(0,10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const pageBtn = (label, onClick, disabled) => (
    <button onClick={onClick} disabled={disabled}
      style={{padding:'4px 10px', background:'#f1f5f9', color:'#475569', border:'none', borderRadius:6,
        fontSize:12, fontWeight:600, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? .5 : 1}}>
      {label}
    </button>
  );

  return (
    <div>
      {/* Bucket filter chips — match the chart's day-range axis */}
      <div style={{padding:'10px 18px 0', display:'flex', flexWrap:'wrap', gap:6, alignItems:'center'}}>
        <span style={{fontSize:12, fontWeight:700, color:'#64748b', marginRight:4}}>Days since approval</span>
        {APPROVED_AGE_BUCKETS.map(b => {
          const isActive = bucket === b.id;
          const count    = bucketCounts[b.id] || 0;
          // Hide buckets with zero rows except 'all' (always shown)
          if (b.id !== 'all' && count === 0) return null;
          return (
            <button key={b.id} onClick={()=>setBucket(b.id)}
              style={{
                height:26, padding:'0 10px', borderRadius:99, border:'none', cursor:'pointer',
                fontSize:12, fontWeight:600,
                background: isActive ? '#0A5CDB' : '#f1f5f9',
                color:      isActive ? '#fff'    : '#475569',
                transition:'background .12s, color .12s',
              }}>
              {b.label}
              <span style={{
                marginLeft:5, fontSize:12, fontWeight:700,
                background: isActive ? 'rgba(255,255,255,.25)' : '#e2e8f0',
                color:      isActive ? '#fff' : '#94a3b8',
                padding:'1px 6px', borderRadius:99,
              }}>
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Toolbar — counts + download */}
      <div style={{padding:'10px 18px', borderBottom:'1px solid #f1f5f9', display:'flex',
        justifyContent:'space-between', alignItems:'center', gap:8, flexWrap:'wrap'}}>
        <span style={{fontSize:12, color:'#475569', fontWeight:600}}>
          {filteredRows.length === 0
            ? bucket === 'all' ? 'No senders to show.' : 'No senders match this bucket.'
            : `${(safePage-1)*PER + 1}–${Math.min(safePage*PER, filteredRows.length)} of ${filteredRows.length}${bucket !== 'all' ? ` (${rows.length} total)` : ''}`}
        </span>
        <button onClick={handleDownload} disabled={filteredRows.length === 0}
          style={{display:'inline-flex', alignItems:'center', gap:6, padding:'7px 12px',
            background: filteredRows.length === 0 ? '#f1f5f9' : '#0A5CDB',
            color:      filteredRows.length === 0 ? '#94a3b8' : '#fff',
            border:'none', borderRadius:7, fontSize:12, fontWeight:700,
            cursor: filteredRows.length === 0 ? 'not-allowed' : 'pointer'}}>
          <Download size={13} strokeWidth={2.4}/>
          Download CSV ({filteredRows.length}{bucket !== 'all' ? ` · ${APPROVED_AGE_BUCKETS.find(b=>b.id===bucket)?.label || ''}` : ''})
        </button>
      </div>

      {/* Table */}
      <div style={{maxHeight: 380, overflowY:'auto'}}>
        <table className="senda-table" style={{width:'100%'}}>
          <thead>
            <tr>
              <th>Sender</th><th>Owner</th><th>Phone</th><th>Approved</th><th style={{width:30}}/>
            </tr>
          </thead>
          <tbody>
            {paged.map((s, i) => {
              const key    = s.id || `r${(safePage-1)*PER + i}`;
              const isOpen = openKey === key;
              const u      = lookupOwner(s);
              const ts     = s.approved_at || s.created_at;
              return (
                <React.Fragment key={key}>
                  <tr
                    onClick={() => setOpenKey(isOpen ? null : key)}
                    style={{cursor:'pointer', background: isOpen ? '#eff6ff' : undefined, transition:'background .12s'}}
                    title={isOpen ? 'Click to collapse' : 'Click for details'}
                  >
                    <td style={{fontWeight:700, fontSize:12, color:'#0f172a'}}>{s.name || s.sender_name || s.sender_id || '—'}</td>
                    <td style={{fontSize:12, color:'#64748b', maxWidth:160, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                      <div style={{display:'flex',alignItems:'center',gap:4}}>
                        <span style={{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u?.name || s.user_email || s.user || s.owner || '—'}</span>
                        {u?._source === 'partner_customer' && (
                          <span title={`Partner customer of ${u._partner_name}`}
                            style={{flexShrink:0,fontSize:12,fontWeight:700,padding:'1px 6px',borderRadius:99,background:'#fef3c7',color:'#92400e',letterSpacing:'.04em'}}>
                            P
                          </span>
                        )}
                        {u?._source === 'partner_unmatched' && (
                          <span title={`Owned via partner email ${u._partner_email} but no customer matched`}
                            style={{flexShrink:0,fontSize:12,fontWeight:700,padding:'1px 6px',borderRadius:99,background:'#fef2f2',color:'#b91c1c',letterSpacing:'.04em'}}>
                            P?
                          </span>
                        )}
                      </div>
                    </td>
                    <td style={{fontSize:12, color:'#475569', fontFamily:'ui-monospace, Menlo, monospace', whiteSpace:'nowrap'}}>{u?.phone || '—'}</td>
                    <td style={{fontSize:12, color:'#64748b', whiteSpace:'nowrap'}}>{ts ? new Date(ts).toLocaleDateString() : '—'}</td>
                    <td style={{textAlign:'center', fontWeight:700, color: isOpen ? '#0A5CDB' : '#cbd5e1', userSelect:'none'}}>{isOpen ? '▾' : '▸'}</td>
                  </tr>
                  {isOpen && (
                    <tr>
                      <td colSpan={5} style={{padding:'14px 18px', background:'#f8fafc', borderTop:'2px solid #0A5CDB', borderBottom:'1px solid #e2e8f0'}}>
                        <div style={{fontSize:12, fontWeight:700, color:'#0A5CDB', marginBottom:6}}>Sender</div>
                        <DetailGrid fields={[
                          { label:'Sender Name', value: s.name || s.sender_name || s.sender_id },
                          { label:'Sender ID',   value: s.id || s.sender_id },
                          { label:'Status',      value: <Badge status={s.status || 'approved'}/> },
                          { label:'Approved on', value: ts ? new Date(ts).toLocaleString() : '—' },
                        ]}/>
                        <div style={{fontSize:12, fontWeight:700, color:'#0A5CDB', marginTop:14, marginBottom:6}}>
                          {u?._source === 'partner_customer' ? `Owner · resolved via partner ${u._partner_name}` : `Owner ${u ? '' : '(not in loaded sample)'}`}
                        </div>
                        {u && u._source !== 'partner_customer' ? (
                          <DetailGrid fields={userDetailFields(u)}/>
                        ) : u ? (
                          <DetailGrid fields={[
                            { label:'Customer Name', value: u.name },
                            { label:'Phone',         value: u.phone },
                            { label:'Email',         value: u.email },
                            { label:'Tenant ID',     value: u._tenant_id },
                            { label:'Partner',       value: u._partner_name },
                            { label:'Partner Email', value: u._partner_email },
                          ]}/>
                        ) : (
                          <DetailGrid fields={[
                            { label:'Owner ID',    value: s.user_id || s.user },
                            { label:'Owner Email', value: s.user_email || s.owner },
                          ]}/>
                        )}
                      </td>
                    </tr>
                  )}
                </React.Fragment>
              );
            })}
            {paged.length === 0 && (
              <tr><td colSpan={5} style={{padding:'30px 18px', textAlign:'center', color:'#64748b', fontSize:12}}>No data.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{padding:'10px 18px', display:'flex', justifyContent:'space-between', alignItems:'center', gap:6, borderTop:'1px solid #f1f5f9'}}>
          <span style={{fontSize:12, color:'#64748b'}}>Page {safePage} / {totalPages}</span>
          <div style={{display:'flex', gap:4}}>
            {pageBtn('«',      () => setPage(1),                        safePage === 1)}
            {pageBtn('← Prev', () => setPage(p => Math.max(1, p-1)),    safePage === 1)}
            {pageBtn('Next →', () => setPage(p => Math.min(totalPages, p+1)), safePage === totalPages)}
            {pageBtn('»',      () => setPage(totalPages),               safePage === totalPages)}
          </div>
        </div>
      )}
    </div>
  );
}

// Year filter chips — used by Panel 1 (Registrations) so admins can scope the
// chart and per-month rows to a specific year, e.g. "2025" or "2026", or
// "All years" to keep the lifetime-spanning view.
function RegYearChips({ years = [], value, onChange }) {
  return (
    <div style={{padding:'10px 18px 0', display:'flex', flexWrap:'wrap', gap:6, alignItems:'center'}}>
      <span style={{fontSize:12, fontWeight:700, color:'#64748b', marginRight:4}}>Year</span>
      <button onClick={() => onChange(null)}
        style={{
          height:26, padding:'0 12px', borderRadius:99, border:'none', cursor:'pointer',
          fontSize:12, fontWeight:600,
          background: value == null ? '#0A5CDB' : '#f1f5f9',
          color:      value == null ? '#fff'    : '#475569',
        }}>
        All years
      </button>
      {years.map(yr => {
        const isActive = value === yr;
        return (
          <button key={yr} onClick={() => onChange(yr)}
            style={{
              height:26, padding:'0 12px', borderRadius:99, border:'none', cursor:'pointer',
              fontSize:12, fontWeight:600,
              background: isActive ? '#0A5CDB' : '#f1f5f9',
              color:      isActive ? '#fff'    : '#475569',
            }}>
            {yr}
          </button>
        );
      })}
    </div>
  );
}

// ─── Insights Tab ─────────────────────────────────────────────────────────────
// Eight admin signals, each with a Chart/Table toggle:
//  1. Registrations (daily / weekly / monthly)
//  2. Paid vs Unpaid this month
//  3. Buyers inactive > 7 days
//  4. Total messages sent (monthly volume)
//  5. Inactive users (last_seen_at > 30d or suspended)
//  6. Failed messages (delivery breakdown)
//  7. Revenue (total + monthly)
//  8. Approved sender · no payment
export function InsightsTab() {
  const { onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [period, setPeriod]   = useState('current_year');
  // "Our users only" — strip partner-owner emails (Swahilis et al) from every
  // client-side computation. Defaults ON because that's the typical admin lens.
  const [excludePartners, setExcludePartners] = useState(true);
  // Registrations year filter — null = all years, else only that year's months.
  const [regYearFilter, setRegYearFilter] = useState(null);
  const [stats, setStats]               = useState(null);
  const [seriesReg, setSeriesReg]       = useState([]); // registrations_monthly
  const [seriesPay, setSeriesPay]       = useState([]); // paying_vs_non_paying_monthly
  const [seriesRev, setSeriesRev]       = useState([]); // revenue_monthly
  const [generatedAt, setGeneratedAt]   = useState(null);
  const [monthlySMS, setMonthlySMS]     = useState([]);
  const [users, setUsers]               = useState([]);
  const [usersMeta, setUsersMeta]       = useState({});
  const [senderIds, setSenderIds]       = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [partners, setPartners]         = useState([]);

  const fetchAll = useCallback(() => {
    const year = new Date().getFullYear();
    setLoading(true);
    setError(null);
    const optional = (p) => p.catch(() => ({ success:false }));

    // /analytics/summary is the single source of truth for KPIs + the 3 monthly series.
    // Per docs we MUST NOT pair it with /analytics/users/growth or /analytics/revenue/monthly
    // — they desync. The other endpoints are auxiliary (for drill-down lists / per-month SMS).
    Promise.all([
      adminFetch(`/analytics/summary?period=${period}`, {}, onLogout),
      optional(adminFetch(`/analytics/sms/monthly?year=${year}`, {}, onLogout)),
      adminFetch(`/users?limit=500&page=1`, {}, onLogout),
      adminFetch(`/sender-ids?status=approved&limit=200&page=1`, {}, onLogout),
      adminFetch(`/transactions?limit=500&page=1&status=success`, {}, onLogout),
      optional(adminFetch(`/partners`, {}, onLogout)),
    ]).then(([s, ms, u, sid, tx, pr]) => {
      if (s.success) {
        setStats(s.data?.stats || null);
        const series = s.data?.series || {};
        setSeriesReg(series.registrations_monthly || []);
        setSeriesPay(series.paying_vs_non_paying_monthly || []);
        setSeriesRev(series.revenue_monthly || []);
        setGeneratedAt(s.data?.generated_at || null);
      }
      if (ms?.success) setMonthlySMS(ms.data || []);
      if (u.success)   { setUsers(u.data || []); setUsersMeta(u.meta || {}); }
      if (sid.success) setSenderIds(sid.data || []);
      if (tx.success)  setTransactions(tx.data || []);
      if (pr?.success) setPartners(pr.data || []);

      // Don't gate the warning on the optional fetches.
      const anyFailed = [s,u,sid,tx].some(x => !x.success);
      if (anyFailed) setError('Some metrics could not be loaded — partial view shown.');
    }).catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout, period]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Derive metrics ─────────────────────────────────────────────────────────
  // Per the /analytics/summary docs: read stats.<key>.value for math, .label for display.
  // Lists for drill-down still come from /users, /sender-ids, /transactions.
  const now = Date.now();
  const DAY = 86400000;

  // Helper: read stat value with safe fallback.
  const stat = (key, fallback = 0) => stats?.[key]?.value ?? fallback;
  const statLabel = (key) => stats?.[key]?.label;

  // ── Partner exclusion ─────────────────────────────────────────────────────
  // Build a set of partner-owner emails so we can strip them from every
  // client-side computation when "Our users only" is enabled.
  const partnerEmails = React.useMemo(
    () => getPartnerOwnerEmails(partners),
    [partners]
  );
  const isPartnerUser = (u) => partnerEmails.has(String(u?.email || '').toLowerCase());
  const isPartnerSender = (s) => {
    const e = String(s?.owner_email || s?.user_email || '').toLowerCase();
    return partnerEmails.has(e);
  };
  const isPartnerTx = (t) => {
    const e = String(t?.user_email || '').toLowerCase();
    return partnerEmails.has(e);
  };

  const filteredUsers     = excludePartners ? users.filter(u => !isPartnerUser(u))      : users;
  const filteredSenderIds = excludePartners ? senderIds.filter(s => !isPartnerSender(s)): senderIds;
  const filteredTx        = excludePartners ? transactions.filter(t => !isPartnerTx(t)) : transactions;

  // Some KPIs come from the server (which counts ALL users). When excluding partners
  // we recompute the user-related ones client-side so the headline matches the table.
  // Server stats stay authoritative for SMS/revenue (platform-wide metrics anyway).

  // 1. Registrations — server-provided when "all", client-derived from joined_at when filtering.
  const regToday   = excludePartners
    ? filteredUsers.filter(u => u.joined_at && (now - new Date(u.joined_at).getTime()) < DAY).length
    : stat('registrations_today');
  const regWeek    = excludePartners
    ? filteredUsers.filter(u => u.joined_at && (now - new Date(u.joined_at).getTime()) < 7*DAY).length
    : stat('registrations_this_week');
  const regMonth   = excludePartners
    ? filteredUsers.filter(u => u.joined_at && (now - new Date(u.joined_at).getTime()) < 30*DAY).length
    : stat('registrations_this_month');
  const totalUsers = excludePartners
    ? filteredUsers.length
    : stat('total_users', usersMeta.total ?? users.length);

  // 2. Paying vs non-paying — when excluding partners, derive from filtered transactions
  // (a "paying user" = at least one completed credit purchase) so partner-account
  // payments don't inflate the conversion number.
  // Definition: PAID = at least one transaction with status completed/success (any source,
  // including Sender-ID registration fees). UNPAID = no successful transaction ever
  // (only failed attempts, or never paid).
  let paidCount, unpaidCount;
  if (excludePartners) {
    const buyerIds = new Set();
    filteredTx.forEach(t => {
      const status = String(t.status || '').toLowerCase();
      if (status && status !== 'completed' && status !== 'success') return;
      const id = t.user_id || t.user || t.user_email;
      if (id) buyerIds.add(id);
    });
    paidCount   = filteredUsers.filter(u => buyerIds.has(u.id) || buyerIds.has(u.email)).length;
    unpaidCount = Math.max(filteredUsers.length - paidCount, 0);
  } else {
    paidCount   = stat('paying_users');
    unpaidCount = stat('non_paying_users', Math.max(totalUsers - paidCount, 0));
  }
  const conversionPct = totalUsers ? Math.round(paidCount / totalUsers * 100) : 0;

  // 3. Buyers inactive >7d — list always derived from filtered users + transactions.
  const buyerIdsAll = new Set(filteredTx.map(t => t.user_id || t.user || t.user_email).filter(Boolean));
  const inactiveBuyers = filteredUsers.filter(u => {
    const id = u.id || u.email;
    if (!buyerIdsAll.has(id)) return false;
    if (!u.last_seen_at) return true;
    return (now - new Date(u.last_seen_at).getTime()) > 7*DAY;
  });
  const idleBuyersCount = excludePartners ? inactiveBuyers.length : stat('purchasers_inactive_7d');

  // 4. Total messages sent — platform-wide; server is authoritative either way.
  const smsSent      = stat('sms_sent');
  const smsAllTime   = stat('total_messages_all_time');

  // 5. Inactive users — list from filtered users; headline from server unless filtering.
  const inactiveUsers = filteredUsers.filter(u => {
    if (u.status === 'suspended') return true;
    if (!u.last_seen_at) return true;
    return (now - new Date(u.last_seen_at).getTime()) > 30*DAY;
  });
  const inactiveUsersCount = excludePartners ? inactiveUsers.length : stat('inactive_users');
  const inactivePct = totalUsers ? Math.round((inactiveUsersCount / totalUsers) * 100) : 0;

  // 6. Failed messages — derive period delivery breakdown from summary stats.
  const failed       = stat('failed_messages');
  const failedAll    = stat('failed_messages_all_time');
  const failRatePct  = stats?.delivery_fail_rate?.value ?? null; // server-provided %
  const deliveredApprox = Math.max(smsSent - failed, 0);
  const totalDel = smsSent;
  const failPct  = failRatePct != null ? failRatePct.toFixed(1) : (totalDel ? ((failed / totalDel) * 100).toFixed(1) : '0.0');
  const deliveryArr = [
    { name:'Delivered', value: deliveredApprox, color: GREEN },
    { name:'Failed',    value: failed,          color: RED   },
  ].filter(d => d.value > 0);

  // 7. Revenue — period & all-time both from server.
  const totalRevenue   = stat('total_revenue_all_time');
  const periodRevenue  = stat('revenue_tzs');
  // "This month" revenue = the latest entry of revenue_monthly (last index).
  const thisMonthRev = seriesRev.length ? Number(seriesRev[seriesRev.length - 1].amount || 0) : 0;

  // 8. Approved sender · no payment.
  // Three-way join: filteredUsers ⨝ filteredSenderIds ⨝ filteredTx.
  //   1. Index OUR users by id and lowercased email.
  //   2. Build the credit-buyer set from filteredTx (completed, non-sender-fee).
  //   3. Take only senders whose owner exists in OUR user index AND is not in the buyer set.
  // Effect: partner-account approvals (owner_email = developer@swahilies.com) are dropped
  // entirely, and remaining approved senders surface their owners' contact info.
  const userByKey = new Map();
  filteredUsers.forEach(u => {
    if (u.id)    userByKey.set(u.id, u);
    if (u.email) userByKey.set(String(u.email).toLowerCase(), u);
  });

  const creditBuyerIds    = new Set();
  const creditBuyerEmails = new Set();
  filteredTx.forEach(t => {
    if (t.source === 'senderid_request_payment') return;
    const status = String(t.status || '').toLowerCase();
    if (status && status !== 'completed' && status !== 'success') return;
    const id    = t.user_id || t.user;
    const email = t.user_email;
    if (id)    creditBuyerIds.add(id);
    if (email) creditBuyerEmails.add(String(email).toLowerCase());
  });

  const approvedNoPayment = filteredSenderIds.filter(s => {
    if (s.status && String(s.status).toLowerCase() !== 'approved') return false;
    const ownerId    = s.owner_id || s.user_id || s.user || s.owner;
    const ownerEmail = String(s.user_email || s.owner_email || s.email || '').toLowerCase();
    // Owner MUST be one of OUR users (filteredUsers excludes partner emails).
    const ownerIsOurUser = (ownerId && userByKey.has(ownerId)) || (ownerEmail && userByKey.has(ownerEmail));
    if (!ownerIsOurUser) return false;
    // ...and must not appear in the credit-buyer set.
    if (ownerId    && creditBuyerIds.has(ownerId))       return false;
    if (ownerEmail && creditBuyerEmails.has(ownerEmail)) return false;
    return true;
  });

  // ── Monthly series (all from /analytics/summary `series.*`) ──────────────
  // Server returns 12 contiguous months ending in current month; no gap-fill needed.
  const MONTH_LABELS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const yearNow = new Date().getFullYear();

  // Registrations series — derived directly from the user roster so the chart,
  // counts, and drill-down lists always agree on the same data source.
  // Window: earliest joined_at → current month (full system lifetime, not just
  // trailing 12 months). If only the last 12 months have data the chart still
  // looks identical, but if the system is younger the chart shows fewer months
  // (e.g. just Feb→May for a 4-month-old install) and never shows empty leading
  // months. The audience toggle picks which roster (filteredUsers vs all users).
  const regSeries = (() => {
    const sourceUsers = excludePartners ? filteredUsers : users;
    if (sourceUsers.length === 0) return [];

    let earliest = null;
    sourceUsers.forEach(u => {
      if (!u.joined_at) return;
      const d = new Date(u.joined_at);
      if (Number.isNaN(d.getTime())) return;
      if (!earliest || d < earliest) earliest = d;
    });
    if (!earliest) return [];

    const MONTH_NAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const endNow = new Date();
    let yr = earliest.getFullYear();
    let m  = earliest.getMonth();
    const cells = [];
    // Walk forward month by month until we reach the current calendar month.
    while (yr < endNow.getFullYear() || (yr === endNow.getFullYear() && m <= endNow.getMonth())) {
      cells.push({ year: yr, monthIdx: m + 1, label: MONTH_NAMES[m] });
      m++; if (m > 11) { m = 0; yr++; }
    }

    // Compute monthly counts + a running cumulative total for the trend line.
    let cumulative = 0;
    const showYear = cells[0].year !== cells[cells.length - 1].year;
    return cells.map(({ year, monthIdx, label }) => {
      const start = new Date(year, monthIdx - 1, 1);
      const end   = new Date(year, monthIdx,     1);
      const count = sourceUsers.filter(u => {
        if (!u.joined_at) return false;
        const d = new Date(u.joined_at);
        return d >= start && d < end;
      }).length;
      cumulative += count;
      return {
        month: showYear ? `${label} '${String(year).slice(2)}` : label,
        new_users: count,
        cumulative,
        year,
        monthIdx,
      };
    });
  })();
  // Years present in the registration data — used by the year-filter chips.
  const regYears = React.useMemo(() => {
    const set = new Set();
    regSeries.forEach(r => { if (r.year != null) set.add(r.year); });
    return [...set].sort((a, b) => a - b);
  }, [regSeries]);

  // Year filter chip state. `null` = show all years.
  const visibleRegSeries = regYearFilter == null
    ? regSeries
    : regSeries.filter(r => r.year === regYearFilter);
  const regMax    = Math.max(1, ...visibleRegSeries.map(r => r.new_users || 0));
  const regCumMax = Math.max(1, ...visibleRegSeries.map(r => r.cumulative || 0));

  // Revenue series:
  //  - "All" → server's revenue_monthly (canonical, all platform).
  //  - "Our users only" → derive from filteredTx so chart matches the drill-down list.
  const revenueSeries = excludePartners
    ? (() => {
        const monthsBack = (seriesRev || []).map(r => ({ year: r.year, month: r.month, label: r.label }));
        const fallback = ['Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May'];
        const months = monthsBack.length ? monthsBack : fallback.map((m,i) => ({ year:yearNow, month:i+1, label:m }));
        return months.map(({ year, month, label }) => {
          const start = new Date(year, month - 1, 1);
          const end   = new Date(year, month,     1);
          const amount = filteredTx.reduce((sum, t) => {
            if (!t.created_at) return sum;
            const status = String(t.status || '').toLowerCase();
            if (status && status !== 'completed' && status !== 'success') return sum;
            const d = new Date(t.created_at);
            if (d < start || d >= end) return sum;
            return sum + Number(t.amount || t.total || t.total_price || 0);
          }, 0);
          return { month: label, revenue: amount, value: amount, year, monthIdx: month };
        });
      })()
    : (seriesRev || []).map(r => ({
        month: r.label, revenue: r.amount, value: r.amount, year: r.year, monthIdx: r.month,
      }));
  const revenueMax = Math.max(1, ...revenueSeries.map(r => r.revenue || 0));

  // Paying-vs-non-paying snapshot at end of each month.
  // - "All audience" → server-cumulative series (matches all platform users).
  // - "Our users only" → derive from filteredUsers + filteredTx so partner accounts
  //   don't bias the conversion picture.
  const paidUnpaidSeries = excludePartners
    ? (() => {
        // Build per-month sets from filtered transactions, joined to filtered user roster.
        const monthsBack = (seriesPay || []).map(r => ({ year: r.year, month: r.month, label: r.label }));
        const fallbackMonths = ['Jun','Jul','Aug','Sep','Oct','Nov','Dec','Jan','Feb','Mar','Apr','May'];
        const months = monthsBack.length ? monthsBack : fallbackMonths.map((m,i) => ({ year:yearNow, month:i+1, label:m }));
        return months.map(({ year, month, label }) => {
          const monthEnd = new Date(year, month, 0, 23, 59, 59); // last second of that month
          // Cumulative payers: any filtered tx with status=completed/success AND
          // created_at <= monthEnd. ALL successful transactions count, including
          // Sender-ID registration fees — once a user has paid, they're "paid".
          const payerKey = new Set();
          filteredTx.forEach(t => {
            const status = String(t.status || '').toLowerCase();
            if (status && status !== 'completed' && status !== 'success') return;
            if (!t.created_at) return;
            if (new Date(t.created_at) > monthEnd) return;
            const id = t.user_id || t.user || t.user_email;
            if (id) payerKey.add(id);
          });
          // Cumulative total filtered users: joined_at <= monthEnd
          const total = filteredUsers.filter(u => u.joined_at && new Date(u.joined_at) <= monthEnd).length;
          const paid  = filteredUsers.filter(u => u.joined_at && new Date(u.joined_at) <= monthEnd && (payerKey.has(u.id) || payerKey.has(u.email))).length;
          return { month: label, paid, unpaid: Math.max(total - paid, 0), total, year, monthIdx: month };
        });
      })()
    : (seriesPay || []).map(r => ({
        month: r.label, paid: r.paying || 0, unpaid: r.non_paying || 0, total: r.total || 0,
        year: r.year, monthIdx: r.month,
      }));
  const paidUnpaidMax = Math.max(1, ...paidUnpaidSeries.map(r => Math.max(r.paid, r.unpaid, r.total)));

  // Monthly SMS: still from /analytics/sms/monthly (not part of summary endpoint).
  const smsSeries = monthlySMS.length > 0 ? monthlySMS : MONTH_LABELS.map(m => ({ month:m, sent:0, delivered:0 }));
  const smsMax    = Math.max(1, ...smsSeries.map(m => m.sent || m.value || 0));

  // ── Bucket builders for chart views ────────────────────────────────────────
  const bucketByGap = (rows, gapField, brackets) => {
    const buckets = brackets.map(b => ({ ...b, count: 0 }));
    rows.forEach(r => {
      const ts = r[gapField];
      if (!ts) { const nv = buckets.find(b => b.label === 'Never' || b.label === 'Unknown'); if (nv) nv.count++; return; }
      const days = Math.floor((now - new Date(ts).getTime()) / DAY);
      const b = buckets.find(x => x.min !== -1 && days >= x.min && days <= x.max);
      if (b) b.count++;
    });
    return buckets;
  };
  const inactiveBuyerBuckets = () => bucketByGap(inactiveBuyers, 'last_seen_at', [
    { label:'7–14 d',  min:7,  max:14 },
    { label:'15–30 d', min:15, max:30 },
    { label:'31–60 d', min:31, max:60 },
    { label:'61–90 d', min:61, max:90 },
    { label:'90+ d',   min:91, max:Infinity },
    { label:'Never',   min:-1, max:-1 },
  ]);
  const inactiveUserBuckets = () => {
    const buckets = [
      { label:'30–60 d',  min:30,  max:60,  count:0 },
      { label:'60–90 d',  min:60,  max:90,  count:0 },
      { label:'90–180 d', min:90,  max:180, count:0 },
      { label:'180+ d',   min:180, max:Infinity, count:0 },
      { label:'Never',    min:-1,  max:-1,  count:0 },
      { label:'Suspended',min:-2,  max:-2,  count:0 },
    ];
    inactiveUsers.forEach(u => {
      if (u.status === 'suspended') { buckets[5].count++; return; }
      if (!u.last_seen_at) { buckets[4].count++; return; }
      const days = Math.floor((now - new Date(u.last_seen_at).getTime()) / DAY);
      const b = buckets.find(x => x.min >= 0 && days >= x.min && days <= x.max);
      if (b) b.count++;
    });
    return buckets;
  };
  const approvedAgeBuckets = () => {
    const buckets = [
      { label:'< 7 d',   min:0,  max:7,   count:0 },
      { label:'7–30 d',  min:7,  max:30,  count:0 },
      { label:'30–60 d', min:30, max:60,  count:0 },
      { label:'60–90 d', min:60, max:90,  count:0 },
      { label:'90+ d',   min:90, max:Infinity, count:0 },
      { label:'Unknown', min:-1, max:-1,  count:0 },
    ];
    approvedNoPayment.forEach(s => {
      const ts = s.approved_at || s.created_at;
      if (!ts) { buckets[5].count++; return; }
      const days = Math.floor((now - new Date(ts).getTime()) / DAY);
      const b = buckets.find(x => x.min !== -1 && days >= x.min && days <= x.max);
      if (b) b.count++;
    });
    return buckets;
  };

  // ── Render ────────────────────────────────────────────────────────────────
  if (loading) return <LoadingState label="Loading insights…"/>;

  const KPI = ({ Icon, label, value, sub, color }) => (
    <div className="senda-card" style={{padding:'14px 16px',minHeight:88}}>
      <div style={{display:'flex',gap:10,alignItems:'flex-start'}}>
        <div style={{minWidth:0,flex:1}}>
          <div style={{fontSize:12,fontWeight:700,color:'#64748b',lineHeight:1.2,marginBottom:4}}>{label}</div>
          <div style={{fontSize:20,fontWeight:700,color:'#0f172a',lineHeight:1,letterSpacing:'-.5px'}}>{value}</div>
          {sub && <div style={{fontSize:12,color:'#64748b',marginTop:4,lineHeight:1.3}}>{sub}</div>}
        </div>
      </div>
    </div>
  );

  return (
    <div className="senda-fade-in">
      {error && (
        <div style={{padding:'10px 14px',marginBottom:14,background:'#fef3c7',border:`1px solid ${AMBER}`,borderRadius:8,fontSize:12,color:'#78350f'}}>
          {error}
        </div>
      )}

      <div style={{marginBottom:14, display:'flex', justifyContent:'space-between', alignItems:'flex-start', gap:12, flexWrap:'wrap'}}>
        <div>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a'}}>Operational Insights</h3>
          <p style={{fontSize:12,color:'#64748b',marginTop:2}}>
            One round-trip from <code style={{fontSize:12,color:'#475569'}}>/analytics/summary</code>.
            {generatedAt && <> · Generated {new Date(generatedAt).toLocaleTimeString()}</>}
          </p>
        </div>
        <div style={{display:'flex', alignItems:'center', gap:10, flexWrap:'wrap'}}>
          {/* Audience scope — strips partner-owner emails from every client-side metric. */}
          <div style={{display:'flex', alignItems:'center', gap:6, flexWrap:'wrap'}}>
            <span style={{fontSize:12, fontWeight:700, color:'#64748b'}}>Audience</span>
            {[
              { id:true,  label:'Our users only' },
              { id:false, label:'All (incl. partners)' },
            ].map(opt => {
              const isActive = excludePartners === opt.id;
              return (
                <button key={String(opt.id)} onClick={() => setExcludePartners(opt.id)}
                  title={opt.id ? `Excludes ${partnerEmails.size} partner-owner email${partnerEmails.size!==1?'s':''}` : 'Includes partner-network end-customers'}
                  style={{
                    height:28, padding:'0 11px', borderRadius:7, border:'none', cursor:'pointer',
                    fontSize:12, fontWeight:600,
                    background: isActive ? '#0A5CDB' : '#f1f5f9',
                    color:      isActive ? '#fff'    : '#64748b',
                    transition:'background .12s',
                  }}>{opt.label}</button>
              );
            })}
          </div>
          {/* Period selector — drives period-scoped stats (sms_sent, failed, revenue_tzs, etc.) */}
          <div style={{display:'flex', alignItems:'center', gap:6, flexWrap:'wrap'}}>
            <span style={{fontSize:12, fontWeight:700, color:'#64748b'}}>Period</span>
            {[
              { id:'today',         label:'Today' },
              { id:'current_month', label:'This Month' },
              { id:'last_month',    label:'Last Month' },
              { id:'current_year',  label:'This Year' },
            ].map(p => (
              <button key={p.id} onClick={() => setPeriod(p.id)}
                style={{
                  height:28, padding:'0 11px', borderRadius:7, border:'none', cursor:'pointer',
                  fontSize:12, fontWeight:600,
                  background: period === p.id ? BRAND : '#f1f5f9',
                  color:      period === p.id ? '#fff' : '#64748b',
                  transition:'background .12s',
                }}>{p.label}</button>
            ))}
          </div>
        </div>
      </div>

      {/* ── At-a-glance KPI strip — sourced from stats.<key>.value/.label ── */}
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'}}>User Metrics</div>
      <div style={{display:'grid',gridTemplateColumns:`repeat(auto-fit,minmax(${isMobile?160:200}px,1fr))`,gap:12,marginBottom:16}}>
        <KPI Icon={UserCheck}     color={BRAND}     label="Registrations · Today"  value={statLabel('registrations_today') || regToday.toLocaleString()} sub={`${regWeek} this week · ${regMonth} this month`}/>
        <KPI Icon={DollarSign}    color={GREEN}     label="Paying vs Non-Paying"   value={`${paidCount} / ${unpaidCount}`} sub={`${conversionPct}% have paid`}/>
        <KPI Icon={MoonStar}      color={AMBER}     label="Buyers inactive > 7d"   value={(statLabel('purchasers_inactive_7d') || idleBuyersCount).toLocaleString()} sub="Paying users, no recent login"/>
        <KPI Icon={UserX}         color={RED}       label="Inactive Users"         value={statLabel('inactive_users') || inactiveUsersCount.toLocaleString()} sub={`${inactivePct}% · last seen > 30d`}/>
      </div>
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'}}>Message Metrics</div>
      <div style={{display:'grid',gridTemplateColumns:`repeat(auto-fit,minmax(${isMobile?160:200}px,1fr))`,gap:12,marginBottom:16}}>
        <KPI Icon={MessageSquare} color={VIOLET}    label="Total Messages Sent"    value={statLabel('sms_sent') || compactNumber(smsSent)} sub={`${compactNumber(smsAllTime)} all time`}/>
        <KPI Icon={AlertTriangle} color={ORANGE}    label="Failed Messages"        value={statLabel('failed_messages') || failed.toLocaleString()} sub={`${failPct}% fail rate · ${failedAll} all time`}/>
      </div>
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'}}>Revenue & Senders</div>
      <div style={{display:'grid',gridTemplateColumns:`repeat(auto-fit,minmax(${isMobile?160:200}px,1fr))`,gap:12,marginBottom:18}}>
        <KPI Icon={Wallet}        color={CYAN}      label="Revenue · All Time"     value={statLabel('total_revenue_all_time') || `${compactNumber(totalRevenue)} TZS`} sub={`${compactNumber(periodRevenue)} TZS this period`}/>
        <KPI Icon={Tag}           color={'#0A5CDB'} label="Approved · No Credits"  value={(statLabel('approved_unpaid_sender_ids') || approvedNoPayment.length).toLocaleString()} sub="Approved sender, owner never bought credits"/>
      </div>

      {/* ── 8 toggleable panels (chart ⇄ table) ─────────────────────────── */}
      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:14}}>

        {/* 1 — Registrations */}
        <ToggleablePanel
          title="Registrations · Trend Over Time"
          subtitle={(() => {
            const span = regSeries.length;
            const first = regSeries[0]?.month;
            const last  = regSeries[span - 1]?.month;
            return `Today ${regToday} · Week ${regWeek} · Month ${regMonth}${span ? ` · ${span} month${span!==1?'s':''} (${first} → ${last})` : ''}`;
          })()}
          color={BRAND}
          hasData={regSeries.length > 0 || users.length > 0}
          emptyMsg="No registration data available."
          renderChart={() => (
            <>
              <RegYearChips years={regYears} value={regYearFilter} onChange={setRegYearFilter}/>
              <InsightsChartBox height={300}>
                <ComposedChart data={visibleRegSeries} margin={CHART_MARGIN}>
                  <defs>
                    <linearGradient id="regGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={BRAND} stopOpacity={0.35}/>
                      <stop offset="95%" stopColor={BRAND} stopOpacity={0.02}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                  <XAxis
                    dataKey="month"
                    label={xAxisTitle(
                      regYearFilter != null
                        ? `Month (${regYearFilter})`
                        : visibleRegSeries[0]?.year !== visibleRegSeries[visibleRegSeries.length-1]?.year
                          ? 'Month (across years)'
                          : `Month (${visibleRegSeries[0]?.year || yearNow})`
                    )}
                    tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                    interval={0}
                  />
                  <YAxis
                    yAxisId="left"
                    allowDecimals={false}
                    domain={[0, Math.ceil(regMax * 1.2)]}
                    label={yAxisTitle('New users / month')}
                    tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={56}
                  />
                  <YAxis
                    yAxisId="right"
                    orientation="right"
                    allowDecimals={false}
                    domain={[0, Math.ceil(regCumMax * 1.1)]}
                    tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={40}
                  />
                  <Tooltip content={<ChartTooltip/>}/>
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                  <Area
                    yAxisId="left"
                    type="monotone"
                    dataKey="new_users"
                    name="New / month"
                    stroke={BRAND}
                    fill="url(#regGrad)"
                    strokeWidth={2.5}
                    dot={{r:3, fill:BRAND, stroke:'#fff', strokeWidth:1.5}}
                    activeDot={{r:5}}
                    isAnimationActive={false}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="cumulative"
                    name="Cumulative total"
                    stroke={GREEN}
                    strokeWidth={2}
                    strokeDasharray="4 3"
                    dot={{r:2.5, fill:GREEN}}
                    activeDot={{r:4}}
                    isAnimationActive={false}
                  />
                </ComposedChart>
              </InsightsChartBox>
            </>
          )}
          renderTable={() => {
            const yearFilteredSeries = regYearFilter == null ? regSeries : regSeries.filter(r => r.year === regYearFilter);
            const aggregateItems = [
              { __key:'today',  label:'Today',     count: regToday,   filter: u => u.joined_at && (now - new Date(u.joined_at).getTime()) < DAY,    __highlight:true },
              { __key:'week',   label:'This Week', count: regWeek,    filter: u => u.joined_at && (now - new Date(u.joined_at).getTime()) < 7*DAY,   __highlight:true },
              { __key:'month',  label:'This Month',count: regMonth,   filter: u => u.joined_at && (now - new Date(u.joined_at).getTime()) < 30*DAY,  __highlight:true },
              { __key:'all',    label:'All Time',  count: totalUsers, filter: () => true,                                                            __highlight:true },
            ];
            const monthItems = yearFilteredSeries.map((g, i) => {
              // The trailing 12-month series spans years (e.g. Jun 2025 → May 2026),
              // so use the row's own (year, monthIdx) instead of array index.
              const yr  = g.year;
              const m0  = (g.monthIdx ?? (i + 1)) - 1; // 0-based for Date.getMonth()
              return {
                __key:`m-${i}`, label:g.month, count:g.new_users || 0,
                filter: u => {
                  if (!u.joined_at) return false;
                  const d = new Date(u.joined_at);
                  return (yr == null || d.getFullYear() === yr) && d.getMonth() === m0;
                },
              };
            });
            const downloadPeriod = (item) => {
              const matched = filteredUsers.filter(item.filter);
              if (matched.length === 0) return;
              const slug = String(item.label).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
              downloadEngagementCsv(
                `registrations-${slug || 'period'}-${new Date().toISOString().slice(0,10)}.csv`,
                ['Name','Phone'],
                matched.map(u => [u.name || '', u.phone || '']),
              );
            };
            return (
              <>
              <RegYearChips years={regYears} value={regYearFilter} onChange={setRegYearFilter}/>
              <ExpandableTable
                accent={BRAND}
                headers={['Period','Count','CSV']}
                items={[...aggregateItems, ...monthItems]}
                renderRow={(item) => {
                  const matchedCount = filteredUsers.filter(item.filter).length;
                  return (
                    <>
                      <td style={{fontWeight: item.__highlight ? 700 : 600, fontSize:12, color:'#0f172a'}}>{item.label}</td>
                      <td style={{fontSize:12, color: item.__highlight ? BRAND : '#64748b', fontWeight:600}}>{Number(item.count||0).toLocaleString()}</td>
                      <td style={{width:60}}>
                        <button
                          onClick={(e) => { e.stopPropagation(); downloadPeriod(item); }}
                          disabled={matchedCount === 0}
                          title={matchedCount === 0 ? 'No users to export' : `Download ${matchedCount} user${matchedCount===1?'':'s'} (Name + Phone)`}
                          style={{
                            display:'inline-flex',alignItems:'center',gap:4,
                            padding:'4px 9px',borderRadius:6,border:'none',
                            background: matchedCount === 0 ? '#f1f5f9' : BRAND,
                            color:      matchedCount === 0 ? '#94a3b8' : '#fff',
                            fontSize:12,fontWeight:700,
                            cursor: matchedCount === 0 ? 'not-allowed' : 'pointer',
                          }}>
                          <Download size={11} strokeWidth={2.4}/>
                          {matchedCount}
                        </button>
                      </td>
                    </>
                  );
                }}
                renderDetail={(item) => {
                  const matched = filteredUsers.filter(item.filter);
                  if (matched.length === 0) return <div style={{fontSize:12, color:'#64748b'}}>No registered users in this period (within loaded sample of {users.length}).</div>;
                  return (
                    <div>
                      <div style={{fontSize:12, color:'#475569', marginBottom:8, fontWeight:600}}>
                        Showing {Math.min(matched.length, 10)} of {matched.length} users registered in <span style={{color:BRAND}}>{item.label}</span>
                      </div>
                      <table className="senda-table" style={{width:'100%'}}>
                        <thead><tr><th>Name</th><th>Email</th><th>Phone</th><th>Joined</th><th>SMS</th></tr></thead>
                        <tbody>
                          {matched.slice(0,10).map((u,j) => (
                            <tr key={u.id || u.email || j}>
                              <td style={{fontWeight:600,fontSize:12,color:'#0f172a'}}>{u.name || '—'}</td>
                              <td style={{fontSize:12,color:'#64748b',maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.email || '—'}</td>
                              <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{u.phone || '—'}</td>
                              <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{u.joined_at ? new Date(u.joined_at).toLocaleDateString() : '—'}</td>
                              <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{(u.sms_sent ?? 0).toLocaleString()}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
                }}
              />
              </>
            );
          }}
        />

        {/* 2 — Paid vs Unpaid (per month) */}
        <ToggleablePanel
          title="Paid vs Unpaid · Monthly"
          subtitle={`${paidCount} paid this month · ${conversionPct}% conversion · grouped by month of ${yearNow}`}
          color={GREEN}
          hasData={users.length > 0 || transactions.length > 0}
          emptyMsg="No user or transaction data loaded."
          renderChart={() => (
            <InsightsChartBox>
              <BarChart data={paidUnpaidSeries} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis
                  dataKey="month"
                  label={xAxisTitle(`Month (${yearNow})`)}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  domain={[0, Math.ceil(paidUnpaidMax * 1.2)]}
                  label={yAxisTitle('Users')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={48}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                <Bar dataKey="paid"   name="Paid users"   fill={GREEN}     radius={[3,3,0,0]} barSize={10} isAnimationActive={false}/>
                <Bar dataKey="unpaid" name="Unpaid users" fill={'#cbd5e1'} radius={[3,3,0,0]} barSize={10} isAnimationActive={false}/>
              </BarChart>
            </InsightsChartBox>
          )}
          renderTable={() => {
            // ── Period-bounded paid/unpaid analyzer ─────────────────────────
            // For an arbitrary period [start, end):
            //   paid   = users with at least one successful tx in [start, end)
            //   unpaid = users who joined in [start, end) AND have never paid (any time).
            // For "All Time": paid = all paid users ever; unpaid = registered users who never paid.
            const isSuccess = (t) => {
              const s = String(t.status || '').toLowerCase();
              return s === 'completed' || s === 'success';
            };
            const userKeys = (u) => {
              const k = [];
              if (u.id) k.push(u.id);
              if (u.email) k.push(String(u.email).toLowerCase());
              return k;
            };
            // Has-ever-paid index — needed for unpaid detection in any period.
            const paidEverSet = new Set();
            filteredTx.forEach(t => {
              if (!isSuccess(t)) return;
              const id    = t.user_id || t.user;
              const email = String(t.user_email || '').toLowerCase();
              if (id)    paidEverSet.add(id);
              if (email) paidEverSet.add(email);
            });
            const userPaidEver = (u) => userKeys(u).some(k => paidEverSet.has(k));

            const periodStats = (start, end) => {
              const paidIds = new Set();
              filteredTx.forEach(t => {
                if (!isSuccess(t) || !t.created_at) return;
                const d = new Date(t.created_at);
                if (start && d < start) return;
                if (end   && d >= end)  return;
                const id    = t.user_id || t.user;
                const email = String(t.user_email || '').toLowerCase();
                if (id)    paidIds.add(id);
                if (email) paidIds.add(email);
              });
              const paidUsers = filteredUsers.filter(u => userKeys(u).some(k => paidIds.has(k)));
              const unpaidUsers = filteredUsers.filter(u => {
                if (!u.joined_at) return false;
                const d = new Date(u.joined_at);
                if (start && d < start) return false;
                if (end   && d >= end)  return false;
                return !userPaidEver(u);
              });
              return { paidUsers, unpaidUsers };
            };
            const allTimeStats = () => ({
              paidUsers:   filteredUsers.filter(userPaidEver),
              unpaidUsers: filteredUsers.filter(u => !userPaidEver(u)),
            });

            // Aggregate windows.
            const todayStart = new Date(); todayStart.setHours(0,0,0,0);
            const weekStart  = new Date(Date.now() - 7 * 86400000);
            const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0,0,0,0);

            const buildItem = (key, label, statsObj, opts = {}) => {
              const paid   = statsObj.paidUsers.length;
              const unpaid = statsObj.unpaidUsers.length;
              const total  = paid + unpaid;
              return {
                __key: key, label, paid, unpaid,
                conv: total ? Math.round((paid / total) * 100) : 0,
                paidUsers:   statsObj.paidUsers,
                unpaidUsers: statsObj.unpaidUsers,
                __highlight: !!opts.highlight,
                periodEnd: opts.periodEnd || null,
              };
            };

            const aggregates = [
              buildItem('today', 'Today',      periodStats(todayStart, null), { highlight:true }),
              buildItem('week',  'This Week',  periodStats(weekStart,  null), { highlight:true }),
              buildItem('month', 'This Month', periodStats(monthStart, null), { highlight:true }),
              buildItem('all',   'All Time',   allTimeStats(),                { highlight:true }),
            ];

            // 12 trailing-month rows mirroring the chart's labels but using
            // PERIOD-BOUNDED logic (paid in that month, joined in that month
            // and never paid). Different from the chart's cumulative bars on
            // purpose — the table answers "what happened in each month?".
            const monthItems = (paidUnpaidSeries || []).map((r, i) => {
              const yr = r.year || yearNow;
              const m  = r.monthIdx || (i + 1); // 1-based
              const start = new Date(yr, m - 1, 1);
              const end   = new Date(yr, m,     1);
              const stats = periodStats(start, end);
              return buildItem(`m-${i}`, r.month, stats, { periodEnd: end });
            });

            const items = [...aggregates, ...monthItems];

            // ── CSV export helper for unpaid users ─────────────────────────
            // monthEnd = null  → "now" (current cumulative snapshot)
            // monthEnd = Date  → cumulative as of that month-end
            const buildPayerKey = (cutoff) => {
              const set = new Set();
              filteredTx.forEach(t => {
                // Any successful transaction (any source) makes a user "paid".
                const status = String(t.status || '').toLowerCase();
                if (status && status !== 'completed' && status !== 'success') return;
                if (!t.created_at) return;
                if (cutoff && new Date(t.created_at) > cutoff) return;
                const id    = t.user_id || t.user;
                const email = String(t.user_email || '').toLowerCase();
                if (id)    set.add(id);
                if (email) set.add(email);
              });
              return set;
            };
            const computeUnpaid = (cutoff) => {
              const payerKey = buildPayerKey(cutoff);
              return filteredUsers.filter(u => {
                if (cutoff && (!u.joined_at || new Date(u.joined_at) > cutoff)) return false;
                return !payerKey.has(u.id) && !payerKey.has(String(u.email || '').toLowerCase());
              });
            };
            const downloadUnpaidCsv = (rows, tag) => {
              if (!rows.length) return;
              // Insights CSVs export only Name + Phone.
              const headers = ['Name','Phone'];
              const escape = (c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`;
              const lines  = [headers.map(escape).join(',')];
              rows.forEach(u => {
                lines.push([u.name || '', u.phone || ''].map(escape).join(','));
              });
              const safeTag = String(tag || 'all').replace(/[^a-z0-9-]/gi, '');
              const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
              const url  = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `unpaid-users-${safeTag}-${new Date().toISOString().slice(0,10)}.csv`;
              document.body.appendChild(a); a.click(); document.body.removeChild(a);
              URL.revokeObjectURL(url);
            };

            const allUnpaid = computeUnpaid(null);

            return (
              <>
                {/* Top toolbar — download every unpaid user (current snapshot) */}
                <div style={{padding:'10px 18px', borderBottom:'1px solid #f1f5f9', display:'flex',
                  justifyContent:'space-between', alignItems:'center', gap:8, flexWrap:'wrap'}}>
                  <span style={{fontSize:12, color:'#475569', fontWeight:600}}>
                    {allUnpaid.length === 0
                      ? 'No unpaid users right now.'
                      : `${allUnpaid.length} unpaid user${allUnpaid.length !== 1 ? 's' : ''} as of today`}
                  </span>
                  <button onClick={() => downloadUnpaidCsv(allUnpaid, 'now')} disabled={allUnpaid.length === 0}
                    style={{display:'inline-flex', alignItems:'center', gap:6, padding:'7px 12px',
                      background: allUnpaid.length === 0 ? '#f1f5f9' : GREEN,
                      color:      allUnpaid.length === 0 ? '#94a3b8' : '#fff',
                      border:'none', borderRadius:7, fontSize:12, fontWeight:700,
                      cursor: allUnpaid.length === 0 ? 'not-allowed' : 'pointer'}}>
                    <Download size={13} strokeWidth={2.4}/>
                    Download Unpaid CSV ({allUnpaid.length})
                  </button>
                </div>

              <ExpandableTable
                accent={GREEN}
                headers={['Period','Paid','Unpaid','Conv.']}
                items={items}
                renderRow={(item) => (
                  <>
                    <td style={{fontWeight: item.__highlight?700:600, fontSize:12, color: item.__highlight?BRAND:'#0f172a'}}>{item.label}</td>
                    <td style={{fontSize:12,fontWeight:600,color:GREEN}}>{item.paid.toLocaleString()}</td>
                    <td style={{fontSize:12,fontWeight:600,color:'#64748b'}}>{item.unpaid.toLocaleString()}</td>
                    <td style={{fontSize:12,color: item.__highlight?BRAND:'#64748b',fontWeight: item.__highlight?700:400}}>{item.conv}%</td>
                  </>
                )}
                renderDetail={(item) => {
                  // The aggregate/per-month rows already carry full paidUsers/unpaidUsers
                  // arrays (computed period-bounded). Slice the first 10 for display.
                  const paidUsersAll   = item.paidUsers   || [];
                  const unpaidUsersAll = item.unpaidUsers || [];
                  const paidUsers   = paidUsersAll.slice(0, 10);
                  const unpaidUsers = unpaidUsersAll.slice(0, 10);

                  // Cutoff for the per-row purchase activity stats: end of that period.
                  // Aggregate rows ("Today/Week/Month/All Time") use "now".
                  const monthEnd = item.periodEnd || new Date();
                  const monthTag = item.__key === 'all'   ? 'all-time'
                                : item.__key === 'today' ? 'today'
                                : item.__key === 'week'  ? 'this-week'
                                : item.__key === 'month' ? 'this-month'
                                : item.label.toLowerCase().replace(/\s+/g, '-');

                  // Compute per-user purchase stats from transactions up to monthEnd.
                  // Used to replace the Email column with actual purchase activity.
                  const userTxStats = (u) => {
                    const id    = u.id;
                    const email = String(u.email || '').toLowerCase();
                    let successCount = 0, failCount = 0, lastDate = null, totalSpent = 0;
                    filteredTx.forEach(t => {
                      if (!t.created_at) return;
                      const d = new Date(t.created_at);
                      if (d > monthEnd) return;
                      const txId    = t.user_id || t.user;
                      const txEmail = String(t.user_email || '').toLowerCase();
                      const matches = (id && txId === id) || (email && txEmail === email);
                      if (!matches) return;
                      const status = String(t.status || '').toLowerCase();
                      if (status === 'completed' || status === 'success') {
                        successCount++;
                        totalSpent += Number(t.amount || t.total || t.total_price || 0);
                        if (!lastDate || d > lastDate) lastDate = d;
                      } else if (status === 'failed') {
                        failCount++;
                      }
                    });
                    return { successCount, failCount, lastDate, totalSpent };
                  };

                  const fmtRelativeDays = (date) => {
                    if (!date) return '—';
                    const days = Math.floor((Date.now() - new Date(date).getTime()) / 86400000);
                    if (days === 0) return 'today';
                    if (days === 1) return '1 d ago';
                    if (days < 30) return `${days} d ago`;
                    const months = Math.floor(days / 30);
                    return months === 1 ? '1 mo ago' : `${months} mo ago`;
                  };

                  const Col = ({ title, rows, color, empty, isPaid }) => (
                    <div>
                      <div style={{fontSize:12, fontWeight:700, color, marginBottom:6}}>{title}</div>
                      {rows.length === 0 ? (
                        <div style={{fontSize:12, color:'#64748b'}}>{empty}</div>
                      ) : (
                        <table className="senda-table" style={{width:'100%'}}>
                          <thead>
                            <tr>
                              <th>Name</th>
                              <th>{isPaid ? 'Total Spent' : 'Activity'}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rows.map((u, j) => {
                              const stats = userTxStats(u);
                              return (
                                <tr key={u.id || u.email || j} title={u.email || ''}>
                                  <td style={{fontWeight:600,fontSize:12,maxWidth:120,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u.name || '—'}</td>
                                  <td style={{fontSize:12,whiteSpace:'nowrap'}}>
                                    {isPaid ? (
                                      <>
                                        <span style={{fontWeight:700,color:GREEN}}>{stats.totalSpent.toLocaleString()} TZS</span>
                                        <span style={{color:'#64748b',marginLeft:4}}>· {stats.successCount} purchase{stats.successCount !== 1 ? 's' : ''}</span>
                                        {stats.lastDate && <span style={{color:'#64748b',marginLeft:4}}>· last {fmtRelativeDays(stats.lastDate)}</span>}
                                      </>
                                    ) : stats.failCount > 0 ? (
                                      <>
                                        <span style={{fontWeight:700,color:RED}}>{stats.failCount} failed</span>
                                        <span style={{color:'#64748b',marginLeft:4}}>· joined {fmtRelativeDays(u.joined_at)}</span>
                                      </>
                                    ) : (
                                      <>
                                        <span style={{color:'#64748b'}}>Never paid</span>
                                        <span style={{color:'#64748b',marginLeft:4}}>· joined {fmtRelativeDays(u.joined_at)}</span>
                                      </>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  );
                  return (
                    <div>
                      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:10,gap:8,flexWrap:'wrap'}}>
                        <div style={{fontSize:12,color:'#475569',fontWeight:600}}>
                          <span style={{color:BRAND}}>{item.label}</span> · {item.paid} paid · {item.unpaid} unpaid · {item.conv}% conversion
                        </div>
                        <button
                          onClick={(e) => { e.stopPropagation(); downloadUnpaidCsv(unpaidUsersAll, monthTag); }}
                          disabled={unpaidUsersAll.length === 0}
                          style={{display:'inline-flex',alignItems:'center',gap:5,padding:'4px 10px',
                            background: unpaidUsersAll.length === 0 ? '#f1f5f9' : '#cbd5e1',
                            color:      unpaidUsersAll.length === 0 ? '#94a3b8' : '#475569',
                            border:'none', borderRadius:6, fontSize:12, fontWeight:700,
                            cursor: unpaidUsersAll.length === 0 ? 'not-allowed' : 'pointer'}}>
                          <Download size={11} strokeWidth={2.4}/>
                          CSV ({unpaidUsersAll.length})
                        </button>
                      </div>
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:14}}>
                        <Col isPaid title={`Paid (${item.paid})`}        rows={paidUsers}   color={GREEN}     empty="No paying users this month."/>
                        <Col        title={`Unpaid (${item.unpaid})`}     rows={unpaidUsers} color={'#94a3b8'} empty="No unpaid registrations this month."/>
                      </div>
                    </div>
                  );
                }}
              />
              </>
            );
          }}
        />

        {/* 3 — Idle buyers */}
        <ToggleablePanel
          title="Buyers Inactive > 7 days"
          subtitle="Bought SMS/sender, last seen > 7d. Re-engage."
          color={AMBER}
          hasData={inactiveBuyers.length > 0}
          emptyMsg="No idle buyers in current sample."
          renderChart={() => (
            <InsightsChartBox>
              <BarChart data={inactiveBuyerBuckets()} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis
                  dataKey="label"
                  label={xAxisTitle('Days since last login')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  label={yAxisTitle('Buyers')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={48}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                <Bar dataKey="count" name="Idle buyers" fill={AMBER} radius={[4,4,0,0]} barSize={30} isAnimationActive={false}/>
              </BarChart>
            </InsightsChartBox>
          )}
          renderTable={() => (
            <IdleBuyersTable rows={inactiveBuyers} transactions={filteredTx}/>
          )}
        />

        {/* 4 — Total messages sent */}
        <ToggleablePanel
          title="Total Messages Sent"
          subtitle={`${compactNumber(smsSent)} this year — month-by-month volume below`}
          color={VIOLET}
          hasData={smsSeries.some(m => (m.sent||m.value||0) > 0) || smsSent > 0}
          emptyMsg="No messages sent yet this year."
          renderChart={() => (
            <InsightsChartBox>
              <BarChart data={smsSeries} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis
                  dataKey="month"
                  label={xAxisTitle(`Month (${yearNow})`)}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                />
                <YAxis
                  tickFormatter={v=>compactNumber(v)}
                  domain={[0, Math.ceil(smsMax * 1.2)]}
                  label={yAxisTitle('Messages')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={50}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                <Bar dataKey="sent" name="Messages sent" fill={VIOLET} radius={[4,4,0,0]} barSize={18} isAnimationActive={false}/>
              </BarChart>
            </InsightsChartBox>
          )}
          renderTable={() => {
            const yearTotalSent = smsSeries.reduce((a,m) => a + Number(m.sent || m.value || 0), 0) || smsSent;
            const items = [
              { __key:'tot', label:'Total (Year)', sent: Number(smsSent || yearTotalSent), delivered: smsSeries.reduce((a,m)=>a+Number(m.delivered||0),0), failed: smsSeries.reduce((a,m)=>a+Number(m.failed||0),0), __highlight:true, isTotal:true },
              ...smsSeries.map((m, i) => ({
                __key:`m-${i}`, label:m.month,
                sent: Number(m.sent || m.value || 0),
                delivered: Number(m.delivered || 0),
                failed: Number(m.failed || 0),
                pending: Number(m.pending || 0),
              })),
            ];
            return (
              <ExpandableTable
                accent={VIOLET}
                headers={['Month','Sent','Delivered']}
                items={items}
                renderRow={(item) => (
                  <>
                    <td style={{fontWeight: item.__highlight?700:600, fontSize:12, color: item.__highlight?VIOLET:'#0f172a'}}>{item.label}</td>
                    <td style={{fontSize:12, color: item.__highlight?VIOLET:'#0f172a', fontWeight:600}}>{item.sent.toLocaleString()}</td>
                    <td style={{fontSize:12, color: GREEN, fontWeight:600}}>{item.delivered.toLocaleString()}</td>
                  </>
                )}
                renderDetail={(item) => {
                  const sent      = item.sent;
                  const delivered = item.delivered;
                  const failed    = item.failed;
                  const pending   = item.pending || Math.max(sent - delivered - failed, 0);
                  const dRate     = sent ? ((delivered/sent)*100).toFixed(1) : '0.0';
                  const fRate     = sent ? ((failed/sent)*100).toFixed(1)    : '0.0';
                  const share     = yearTotalSent ? ((sent/yearTotalSent)*100).toFixed(1) : '0.0';
                  return (
                    <DetailGrid fields={[
                      { label:'Sent',           value: sent.toLocaleString() },
                      { label:'Delivered',      value: <span style={{color:GREEN}}>{delivered.toLocaleString()} ({dRate}%)</span> },
                      { label:'Failed',         value: <span style={{color:RED}}>{failed.toLocaleString()} ({fRate}%)</span> },
                      { label:'Pending',        value: <span style={{color:AMBER}}>{pending.toLocaleString()}</span> },
                      ...(item.isTotal ? [] : [{ label:'Share of year', value: `${share}%` }]),
                    ]}/>
                  );
                }}
              />
            );
          }}
        />

        {/* 5 — Inactive users */}
        <ToggleablePanel
          title="Inactive Users"
          subtitle={`${inactiveUsers.length} users (${inactivePct}%) · last seen > 30d or suspended`}
          color={RED}
          hasData={inactiveUsers.length > 0}
          emptyMsg="All users active in the last 30 days."
          renderChart={() => (
            <InsightsChartBox>
              <BarChart data={inactiveUserBuckets()} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis
                  dataKey="label"
                  label={xAxisTitle('Days since last seen / status')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                  interval={0}
                />
                <YAxis
                  allowDecimals={false}
                  label={yAxisTitle('Users')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={48}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                <Bar dataKey="count" name="Inactive users" fill={RED} radius={[4,4,0,0]} barSize={30} isAnimationActive={false}/>
              </BarChart>
            </InsightsChartBox>
          )}
          renderTable={() => (
            <InactiveUsersTable rows={inactiveUsers}/>
          )}
        />

        {/* 6 — Failed messages */}
        <ToggleablePanel
          title="Failed Messages · This Month"
          subtitle={`${failed.toLocaleString()} failed (${failPct}% of total)`}
          color={ORANGE}
          hasData={totalDel > 0}
          emptyMsg="No delivery data yet for this month."
          renderChart={() => (
            <InsightsChartBox>
              <PieChart>
                <Pie data={deliveryArr} dataKey="value" innerRadius={55} outerRadius={90} paddingAngle={2}>
                  {deliveryArr.map((d,i) => <Cell key={i} fill={d.color}/>)}
                </Pie>
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
              </PieChart>
            </InsightsChartBox>
          )}
          renderTable={() => {
            const STATUS_INFO = {
              Delivered: { note:'Successfully accepted by handset/carrier.',                          action:'Healthy. Track moving-average trend on Overview.' },
              Failed:    { note:'Carrier rejected the message (bad number, blocked, throttled, etc.).', action:'Investigate per-network failure rates; flag low-balance senders.' },
              Pending:   { note:'In-flight or awaiting delivery receipt from carrier.',                action:'Recheck status after carrier callback window closes.' },
            };
            const items = deliveryArr.map(d => ({
              __key:d.name, status:d.name, count:d.value, color:d.color,
            }));
            return (
              <ExpandableTable
                accent={ORANGE}
                headers={['Status','Count','%']}
                items={items}
                renderRow={(d) => (
                  <>
                    <td style={{fontWeight:700,fontSize:12,color:d.color}}>{d.status}</td>
                    <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{d.count.toLocaleString()}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{totalDel ? ((d.count/totalDel)*100).toFixed(1) : '0.0'}%</td>
                  </>
                )}
                renderDetail={(d) => {
                  const info = STATUS_INFO[d.status] || {};
                  return (
                    <DetailGrid fields={[
                      { label:'Status',         value: <span style={{color:d.color, fontWeight:700}}>{d.status}</span> },
                      { label:'Count',          value: d.count.toLocaleString() },
                      { label:'Share of total', value: `${totalDel ? ((d.count/totalDel)*100).toFixed(2) : '0.00'}%` },
                      { label:'Period',         value: 'Current month' },
                      { label:'Description',    value: info.note },
                      { label:'Action',         value: info.action },
                    ]}/>
                  );
                }}
              />
            );
          }}
        />

        {/* 7 — Revenue */}
        <ToggleablePanel
          title="Revenue · Total + Monthly"
          subtitle={`${compactNumber(totalRevenue)} TZS all time · ${compactNumber(thisMonthRev)} TZS latest month`}
          color={CYAN}
          hasData={revenueSeries.some(r => (r.revenue||r.value||0) > 0) || totalRevenue > 0}
          emptyMsg="No revenue recorded yet this year."
          renderChart={() => (
            <InsightsChartBox>
              <BarChart data={revenueSeries} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis
                  dataKey="month"
                  label={xAxisTitle(`Month (${yearNow})`)}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                />
                <YAxis
                  tickFormatter={v => v >= 1000000 ? `${(v/1000000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : String(v)}
                  domain={[0, Math.ceil(revenueMax * 1.2)]}
                  label={yAxisTitle('Revenue (TZS)')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={56}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                <Bar dataKey="revenue" name="Monthly revenue (TZS)" fill={CYAN} radius={[4,4,0,0]} barSize={18} isAnimationActive={false}/>
              </BarChart>
            </InsightsChartBox>
          )}
          renderTable={() => {
            const items = [
              { __key:'tot', label:'Total (Year)', monthIdx:null, amount: Number(totalRevenue||0), __highlight:true, isTotal:true },
              ...revenueSeries.map((r, i) => ({ __key:`m-${i}`, label:r.month, monthIdx:i, amount: Number(r.revenue || r.value || 0) })),
            ];
            return (
              <ExpandableTable
                accent={CYAN}
                headers={['Month','Revenue (TZS)']}
                items={items}
                renderRow={(item) => (
                  <>
                    <td style={{fontWeight: item.__highlight?700:600, fontSize:12, color: item.__highlight?CYAN:'#0f172a'}}>{item.label}</td>
                    <td style={{fontSize:12, fontWeight:600, color: item.__highlight?CYAN:GREEN}}>{item.amount.toLocaleString()}</td>
                  </>
                )}
                renderDetail={(item) => {
                  if (item.isTotal) {
                    const monthAvg = revenueSeries.length ? Math.round(item.amount / Math.max(1, revenueSeries.filter(r=>(r.revenue||r.value||0)>0).length)) : 0;
                    const best = revenueSeries.reduce((a,r,i)=> ((r.revenue||r.value||0) > a.amount ? {month:r.month, amount:Number(r.revenue||r.value||0), idx:i} : a), {month:'—', amount:0, idx:-1});
                    return (
                      <DetailGrid fields={[
                        { label:'Year-to-date',    value: `${item.amount.toLocaleString()} TZS` },
                        { label:'Avg/active month',value: `${monthAvg.toLocaleString()} TZS` },
                        { label:'Best month',      value: `${best.month} · ${best.amount.toLocaleString()} TZS` },
                        { label:'Months with revenue', value: `${revenueSeries.filter(r=>(r.revenue||r.value||0)>0).length} of 12` },
                      ]}/>
                    );
                  }
                  const mi    = item.monthIdx;
                  // monthIdx from server series is 1-based (1..12); year may differ from yearNow
                  // (last 12 months span). Normalize by reading year from item too.
                  const yr    = item.year || yearNow;
                  const month = (typeof mi === 'number' && mi >= 1 && mi <= 12) ? (mi - 1) : 0;
                  const start = new Date(yr, month,     1);
                  const end   = new Date(yr, month + 1, 1);
                  const monthTx = filteredTx.filter(t => {
                    if (!t.created_at) return false;
                    const d = new Date(t.created_at);
                    return d >= start && d < end;
                  });
                  const userByKey = new Map();
                  filteredUsers.forEach(u => {
                    if (u.id)    userByKey.set(u.id, u);
                    if (u.email) userByKey.set(String(u.email).toLowerCase(), u);
                  });
                  const buyers = new Set(monthTx.map(t => t.user_id || t.user || t.user_email).filter(Boolean));
                  const avg    = monthTx.length ? Math.round(item.amount / monthTx.length) : 0;
                  return (
                    <div>
                      <div style={{fontSize:12,color:'#475569',marginBottom:8,fontWeight:600}}>
                        {item.label} · {monthTx.length} transactions · {buyers.size} unique buyers · avg {avg.toLocaleString()} TZS
                      </div>
                      {monthTx.length === 0 ? (
                        <div style={{fontSize:12,color:'#64748b'}}>
                          No transactions in {item.label} {excludePartners ? '(after filtering partner accounts)' : `(within loaded sample of ${transactions.length})`}.
                        </div>
                      ) : (
                        <table className="senda-table" style={{width:'100%'}}>
                          <thead><tr><th>Date</th><th>Buyer</th><th>Email</th><th>Amount (TZS)</th><th>Status</th></tr></thead>
                          <tbody>
                            {monthTx.slice(0,10).map((t, j) => {
                              const idKey = t.user_id || t.user;
                              const emailKey = String(t.user_email || '').toLowerCase();
                              const u = (idKey && userByKey.get(idKey)) || (emailKey && userByKey.get(emailKey));
                              return (
                              <tr key={t.id || j}>
                                <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{new Date(t.created_at).toLocaleDateString()}</td>
                                <td style={{fontSize:12,fontWeight:600,color:'#0f172a',maxWidth:140,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u?.name || t.user_email || t.user_id || '—'}</td>
                                <td style={{fontSize:12,color:'#64748b',maxWidth:160,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{u?.email || t.user_email || '—'}</td>
                                <td style={{fontSize:12,fontWeight:600,color:GREEN}}>{Number(t.amount || t.total || t.total_price || 0).toLocaleString()}</td>
                                <td style={{fontSize:12}}><Badge status={t.status}/></td>
                              </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      )}
                    </div>
                  );
                }}
              />
            );
          }}
        />

        {/* 8 — Approved sender · no payment */}
        <ToggleablePanel
          title="Approved Sender · No Payment"
          subtitle="Sender approved, owner has never purchased credits."
          color={'#0A5CDB'}
          hasData={approvedNoPayment.length > 0}
          emptyMsg={senderIds.length === 0
            ? 'No approved sender IDs loaded yet.'
            : 'Every approved sender owner has bought messaging credits at least once.'}
          renderChart={() => (
            <InsightsChartBox>
              <BarChart data={approvedAgeBuckets()} margin={CHART_MARGIN}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis
                  dataKey="label"
                  label={xAxisTitle('Days since approval')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  label={yAxisTitle('Senders')}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={48}
                />
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                <Bar dataKey="count" name="Approved · no payment" fill={'#0A5CDB'} radius={[4,4,0,0]} barSize={30} isAnimationActive={false}/>
              </BarChart>
            </InsightsChartBox>
          )}
          renderTable={() => (
            <ApprovedNoPaymentTable rows={approvedNoPayment} users={filteredUsers} partners={partners}/>
          )}
        />
      </div>

    </div>
  );
}

export default InsightsTab;
