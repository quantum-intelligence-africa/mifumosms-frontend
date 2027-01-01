import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CreditCard, DollarSign, Wallet, Zap } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AppContext, BRAND, Badge, CYAN, ChartTooltip, GREEN, LoadingState, ORANGE, SectionHeader, VIOLET, adminFetch, compactNumber,
  fmtTzs, todayIso,
  useBreakpoint,
} from '../core';

// ─── Transactions Tab ─────────────────────────────────────────────────────────
// Source slug → label + accent (per /analytics/transactions/admin docs).
const TXN_SOURCE_META = {
  payment_transaction:      { label:'Direct Gateway',             color: BRAND     },
  purchase:                 { label:'SMS Package Purchase',       color: GREEN     },
  custom_sms_purchase:      { label:'Custom SMS Purchase',        color: VIOLET    },
  senderid_request_payment: { label:'Sender ID Reg Fee',          color: CYAN      },
  manual_activity_log:      { label:'Manual Entry',               color: ORANGE    },
  zenopay_payment:          { label:'Zenopay (Legacy)',           color: '#64748b' },
};

function isoDaysAgo(d) { const x = new Date(); x.setDate(x.getDate() - d); return x.toISOString().slice(0,10); }

function firstOfMonth(){ const x = new Date(); x.setDate(1); return x.toISOString().slice(0,10); }

function firstOfYear() { return `${new Date().getFullYear()}-01-01`; }

export function TransactionsTab() {
  const { onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  // Filters
  const [dateFrom,   setDateFrom]   = useState('');             // YYYY-MM-DD; empty = backend default (90d ago)
  const [dateTo,     setDateTo]     = useState('');             // YYYY-MM-DD; empty = now
  const [source,     setSource]     = useState('all');
  const [manualOnly, setManualOnly] = useState(false);
  const [search,     setSearch]     = useState('');             // client-side text filter
  const [statusFilter, setStatusFilter] = useState('all');
  const [activePeriod, setActivePeriod] = useState('all_time'); // chip highlight

  // Pagination (offset/limit per docs)
  const PER = 25;
  const [offset, setOffset] = useState(0);

  // Data
  const [data, setData]       = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ top_n: '10', limit: String(PER), offset: String(offset) });
    if (dateFrom)            qs.set('date_from', dateFrom);
    if (dateTo)              qs.set('date_to', dateTo);
    if (source !== 'all')    qs.set('source', source);
    if (manualOnly)          qs.set('manual_only', 'true');

    adminFetch(`/analytics/transactions/admin?${qs}`, {}, onLogout)
      .then(res => {
        if (!res?.success) { setError(res?.message || res?.error?.message || 'Failed to load transactions.'); return; }
        setData(res.data || null);
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [dateFrom, dateTo, source, manualOnly, offset, onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Period chips → set date_from / date_to and reset offset.
  const setPeriod = (key) => {
    setActivePeriod(key);
    setOffset(0);
    if (key === 'today')      { setDateFrom(todayIso());     setDateTo(todayIso()); }
    else if (key === 'week')  { setDateFrom(isoDaysAgo(7));  setDateTo(todayIso()); }
    else if (key === 'month') { setDateFrom(firstOfMonth()); setDateTo(todayIso()); }
    else if (key === 'year')  { setDateFrom(firstOfYear());  setDateTo(todayIso()); }
    else                      { setDateFrom('');             setDateTo(''); } // all_time
  };

  // Derived data (with safe defaults).
  const totals       = data?.totals       || {};
  const periodTotals = data?.period_totals || {};
  const breakdown    = data?.breakdown_by_source || [];
  const topBuyers    = data?.top_buyers    || [];
  const transactions = data?.transactions  || [];
  const pagination   = data?.pagination    || { total: 0, returned: 0 };
  const period       = data?.period        || {};

  // Status filter & search (client-side over the fetched page).
  const visibleRows = transactions.filter(t => {
    if (statusFilter !== 'all' && (t.status || '').toLowerCase() !== statusFilter) return false;
    const q = search.toLowerCase();
    if (!q) return true;
    return (
      (t.who_purchased || '').toLowerCase().includes(q) ||
      (t.what_for      || '').toLowerCase().includes(q) ||
      (t.reference     || '').toLowerCase().includes(q) ||
      (t.id            || '').toLowerCase().includes(q)
    );
  });

  // Manual vs automated pie data
  const manualVsAuto = (totals.manual_total || totals.automated_total)
    ? [
        { name:'Automated', value: totals.automated_total || 0, fill: BRAND  },
        { name:'Manual',    value: totals.manual_total    || 0, fill: ORANGE },
      ].filter(d => d.value > 0)
    : [];

  // Period chip definitions
  const PERIOD_CHIPS = [
    { id:'today',     label:'Today',      pt:'today'      },
    { id:'week',      label:'This Week',  pt:'this_week'  },
    { id:'month',     label:'This Month', pt:'this_month' },
    { id:'year',      label:'This Year',  pt:'this_year'  },
    { id:'all_time',  label:'All Time',   pt:'all_time'   },
  ];

  const groupLabel = {fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'};
  const statGrid   = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:10,marginBottom:12};

  return (
    <div className="senda-fade-in">
      {error && (
        <div style={{padding:'10px 14px',background:'#fef3c7',border:'1px solid #fde68a',borderRadius:10,marginBottom:16,fontSize:13,color:'#92400e'}}>
          {error}
        </div>
      )}

      {/* ── Header KPIs ────────────────────────────────────────────────── */}
      <div style={groupLabel}>Key Performance Indicators</div>
      <div style={{display:'grid',gridTemplateColumns:`repeat(auto-fit,minmax(${isMobile?160:200}px,1fr))`,gap:12,marginBottom:16}}>
        {[
          { label:'Total Revenue',      value: fmtTzs(totals.total_revenue),                                                              accent: BRAND,   Icon: Wallet         },
          { label:'Transactions',       value: (totals.transaction_count ?? 0).toLocaleString(),                                          accent: VIOLET,  Icon: CreditCard     },
          { label:'Avg Ticket',         value: fmtTzs(Math.round(totals.average_transaction_value || 0)),                                 accent: GREEN,   Icon: DollarSign     },
          { label:'Manual Total',       value: fmtTzs(totals.manual_total),                                                                accent: ORANGE,  Icon: AlertTriangle  },
          { label:'Automated Total',    value: fmtTzs(totals.automated_total),                                                             accent: BRAND,   Icon: Zap            },
        ].map(c => (
          <div key={c.label} className="senda-card" style={{padding:'14px 16px'}}>
            <div style={{display:'flex',gap:10,alignItems:'center'}}>
              <div style={{minWidth:0}}>
                <div style={{fontSize:16,fontWeight:700,color:'#0f172a',letterSpacing:'-.3px',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis'}}>{c.value}</div>
                <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:3}}>{c.label}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Period chips (Today/Week/Month/Year/All Time) ──────────────── */}
      <div style={{display:'grid',gridTemplateColumns:`repeat(auto-fit,minmax(${isMobile?140:160}px,1fr))`,gap:8,marginBottom:16}}>
        {PERIOD_CHIPS.map(p => {
          const stat = periodTotals[p.pt] || { amount:0, count:0 };
          const isActive = activePeriod === p.id;
          return (
            <button
              key={p.id}
              onClick={()=>setPeriod(p.id)}
              className="senda-card"
              style={{
                textAlign:'left', padding:'12px 14px', cursor:'pointer',
                border:`1px solid ${isActive ? BRAND : 'transparent'}`,
                background: isActive ? `${BRAND}10` : '#fff',
              }}
            >
              <div style={{fontSize:12,color:'#64748b',fontWeight:700}}>{p.label}</div>
              <div style={{fontSize:15,fontWeight:700,color:'#0f172a',marginTop:4,letterSpacing:'-.3px'}}>{compactNumber(stat.amount)} TZS</div>
              <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{(stat.count || 0).toLocaleString()} txn{stat.count!==1?'s':''}</div>
            </button>
          );
        })}
      </div>

      {/* ── Filters row ────────────────────────────────────────────────── */}
      <div className="senda-card" style={{padding:'12px 14px',marginBottom:14}}>
        <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr 1fr':'auto auto 1fr auto auto',gap:10,alignItems:'end'}}>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:3}}>From</div>
            <input type="date" className="senda-input" value={dateFrom} onChange={e=>{ setDateFrom(e.target.value); setOffset(0); setActivePeriod(''); }} style={{height:34,fontSize:12}}/>
          </div>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:3}}>To</div>
            <input type="date" className="senda-input" value={dateTo}   onChange={e=>{ setDateTo(e.target.value);   setOffset(0); setActivePeriod(''); }} style={{height:34,fontSize:12}}/>
          </div>
          <div style={{minWidth:0}}>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:3}}>Search (page)</div>
            <input className="senda-input" placeholder="Customer, description, reference…" value={search} onChange={e=>setSearch(e.target.value)} style={{height:34,fontSize:12,width:'100%'}}/>
          </div>
          <div>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:3}}>Source</div>
            <select className="senda-input" value={source} onChange={e=>{ setSource(e.target.value); setOffset(0); }} style={{height:34,fontSize:12}}>
              <option value="all">All sources</option>
              {Object.entries(TXN_SOURCE_META).map(([slug, meta]) => (
                <option key={slug} value={slug}>{meta.label}</option>
              ))}
            </select>
          </div>
          <label style={{display:'flex',alignItems:'center',gap:6,fontSize:12,color:'#475569',cursor:'pointer',height:34}}>
            <input type="checkbox" checked={manualOnly} onChange={e=>{ setManualOnly(e.target.checked); setOffset(0); }} style={{accentColor:ORANGE}}/>
            Manual only
          </label>
        </div>

        {/* Status sub-filter */}
        <div style={{display:'flex',gap:6,marginTop:10,flexWrap:'wrap',alignItems:'center'}}>
          <span style={{fontSize:12,fontWeight:700,color:'#64748b',marginRight:4}}>Status</span>
          {['all','completed','pending','failed'].map(s => (
            <button key={s} className="senda-btn senda-btn-sm" onClick={()=>setStatusFilter(s)}
              style={{background: statusFilter===s ? BRAND : '#f1f5f9', color: statusFilter===s ? '#fff' : '#64748b', border:'none'}}>
              {s.charAt(0).toUpperCase()+s.slice(1)}
            </button>
          ))}
          {(period.start || period.end) && (
            <span style={{marginLeft:'auto',fontSize:12,color:'#64748b'}}>
              {period.start ? new Date(period.start).toLocaleDateString() : '…'} → {period.end ? new Date(period.end).toLocaleDateString() : '…'}
            </span>
          )}
        </div>
      </div>

      {loading ? <LoadingState/> : !data ? null : (
        <>
          {/* ── Charts row: source bar + manual/auto donut + top buyers ───── */}
          <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'2fr 1fr',gap:14,marginBottom:14}}>
            {/* Source breakdown */}
            <div className="senda-card" style={{padding:18}}>
              <SectionHeader title="Revenue by Source" subtitle="Aggregator-canonical totals for the selected window"/>
              {breakdown.length === 0 ? (
                <div style={{padding:'30px 0',textAlign:'center',color:'#64748b',fontSize:12}}>No revenue in this window.</div>
              ) : (
                <div style={{height:240}}>
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={breakdown.map(b => ({ ...b, fill: TXN_SOURCE_META[b.source]?.color || BRAND }))} layout="vertical" margin={{top:6,right:24,left:8,bottom:6}}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" horizontal={false}/>
                      <XAxis type="number" tickFormatter={v=>compactNumber(v)} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                      <YAxis type="category" dataKey="label" tick={{fontSize:12,fill:'#475569'}} axisLine={false} tickLine={false} width={140}/>
                      <Tooltip content={<ChartTooltip/>}/>
                      <Bar dataKey="amount" name="Revenue (TZS)" radius={[0,6,6,0]} barSize={18} isAnimationActive={false}>
                        {breakdown.map((d, i) => <Cell key={i} fill={TXN_SOURCE_META[d.source]?.color || BRAND}/>)}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              )}
            </div>

            {/* Manual vs Automated + Top Buyers stacked in right column */}
            <div style={{display:'flex',flexDirection:'column',gap:14}}>
              <div className="senda-card" style={{padding:18}}>
                <SectionHeader title="Manual vs Automated" subtitle="Recorded entries split"/>
                {manualVsAuto.length === 0 ? (
                  <div style={{padding:'24px 0',textAlign:'center',color:'#64748b',fontSize:12}}>—</div>
                ) : (() => {
                  const mvaTotal = manualVsAuto.reduce((s,d) => s + d.value, 0);
                  return (
                    <>
                      <div style={{height:220}}>
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart margin={{top:6,right:6,bottom:6,left:6}}>
                            <Pie
                              data={manualVsAuto}
                              dataKey="value"
                              nameKey="name"
                              cx="50%" cy="50%"
                              innerRadius={48}
                              outerRadius={78}
                              paddingAngle={2}
                              isAnimationActive={false}
                              label={({ percent }) => percent > 0.04 ? `${(percent*100).toFixed(0)}%` : ''}
                              labelLine={false}
                            >
                              {manualVsAuto.map((d,i)=><Cell key={i} fill={d.fill} stroke="#fff" strokeWidth={2}/>)}
                            </Pie>
                            <Tooltip
                              formatter={(v, n) => [fmtTzs(v), n]}
                              contentStyle={{borderRadius:10,border:'none',background:'#1e293b',color:'#f1f5f9'}}
                              itemStyle={{color:'#f1f5f9'}}
                            />
                            <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12, paddingTop:4}}/>
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      {/* Always-visible numeric breakdown so values don't depend on hover/click. */}
                      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:8,marginTop:6}}>
                        {manualVsAuto.map(d => (
                          <div key={d.name} style={{borderLeft:`3px solid ${d.fill}`,padding:'6px 10px',background:'#f8fafc',borderRadius:6}}>
                            <div style={{fontSize:12,fontWeight:700,color:'#64748b'}}>{d.name}</div>
                            <div style={{fontSize:13,fontWeight:700,color:'#0f172a',lineHeight:1.2,marginTop:2}}>{fmtTzs(d.value)}</div>
                            <div style={{fontSize:12,color:'#64748b',marginTop:1}}>{mvaTotal ? ((d.value/mvaTotal)*100).toFixed(1) : '0.0'}%</div>
                          </div>
                        ))}
                      </div>
                    </>
                  );
                })()}
              </div>
            </div>
          </div>

          {/* ── Top Buyers leaderboard ─────────────────────────────────────── */}
          <div className="senda-card" style={{padding:18,marginBottom:14}}>
            <SectionHeader title="Top Customers" subtitle={`Highest spend in window (top ${Math.min(topBuyers.length, 10)})`}/>
            {topBuyers.length === 0 ? (
              <div style={{padding:'30px 0',textAlign:'center',color:'#64748b',fontSize:12}}>No buyers in this window.</div>
            ) : (
              <div style={{overflowX:'auto'}}>
                <table className="senda-table" style={{width:'100%',minWidth:540}}>
                  <thead><tr><th>#</th><th>Customer</th><th>Total Spent</th><th>Txns</th><th>Type</th></tr></thead>
                  <tbody>
                    {topBuyers.map((b, i) => (
                      <tr key={b.tenant_id || `${b.buyer_name}-${i}`}>
                        <td style={{fontSize:12,fontWeight:700,color:'#cbd5e1',width:28}}>{i+1}</td>
                        <td style={{fontWeight:700,color:'#0f172a',fontSize:13}}>{b.buyer_name || '—'}</td>
                        <td style={{fontWeight:700,color:GREEN,fontSize:13}}>{fmtTzs(b.total_spent)}</td>
                        <td style={{fontSize:12,color:'#64748b',fontWeight:600}}>{(b.transaction_count || 0).toLocaleString()}</td>
                        <td>
                          <span style={{
                            fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99,
                            background: b.is_manual ? `${ORANGE}18` : `${BRAND}10`,
                            color:      b.is_manual ? ORANGE : BRAND,
                            
                          }}>
                            {b.is_manual ? 'Manual' : 'Automated'}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* ── Transactions table ─────────────────────────────────────────── */}
          <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
            <div style={{padding:'12px 16px',borderBottom:'1px solid #f1f5f9',display:'flex',alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',gap:6}}>
              <div style={{fontSize:13,fontWeight:700,color:'#0f172a'}}>Transactions</div>
              <span style={{fontSize:12,color:'#64748b'}}>
                {visibleRows.length} shown · {pagination.returned || 0} on page · {pagination.total || 0} total
              </span>
            </div>
            <div style={{overflowX:'auto'}}>
              <table className="senda-table" style={{minWidth:880}}>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>For</th>
                    <th>Source</th>
                    <th>Amount</th>
                    <th>Reference</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(t => {
                    const meta = TXN_SOURCE_META[t.source] || { label: t.source_label || 'Other', color: '#64748b' };
                    return (
                      <tr key={t.id}>
                        <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{t.date ? new Date(t.date).toLocaleString() : '—'}</td>
                        <td style={{maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                          <div style={{display:'flex',alignItems:'center',gap:6}}>
                            {t.is_manual && <span title="Manual entry" style={{width:6,height:6,borderRadius:'50%',background:ORANGE,flexShrink:0,display:'inline-block'}}/>}
                            <span style={{fontSize:12,fontWeight:600,color:'#0f172a',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.who_purchased || '—'}</span>
                          </div>
                        </td>
                        <td style={{fontSize:12,color:'#475569',maxWidth:240,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{t.what_for || t.title || '—'}</td>
                        <td>
                          <span style={{
                            fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99,
                            background: `${meta.color}18`, color: meta.color,
                            whiteSpace:'nowrap',
                          }}>
                            {t.source_label || meta.label}
                          </span>
                        </td>
                        <td style={{fontWeight:700, color: GREEN}}>{Number(t.amount||0).toLocaleString()} {t.currency || 'TZS'}</td>
                        <td><code style={{fontSize:12,color:'#64748b',background:'#f1f5f9',padding:'2px 6px',borderRadius:4}}>{t.reference || '—'}</code></td>
                        <td><Badge status={t.status}/></td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            {visibleRows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No transactions match the current filter.</div>}

            {/* Offset/limit pagination */}
            <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'12px 16px',borderTop:'1px solid #f1f5f9',flexWrap:'wrap',gap:8}}>
              <span style={{fontSize:12,color:'#64748b'}}>
                Showing {Math.min(offset+1, pagination.total||0)}–{Math.min(offset + (pagination.returned||0), pagination.total||0)} of {pagination.total || 0}
              </span>
              <div style={{display:'flex',gap:4}}>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={offset === 0}
                  onClick={()=>setOffset(o => Math.max(0, o - PER))}
                  style={{opacity: offset === 0 ? .4 : 1}}>← Prev</button>
                <button className="senda-btn senda-btn-sm senda-btn-ghost"
                  disabled={offset + PER >= (pagination.total || 0)}
                  onClick={()=>setOffset(o => o + PER)}
                  style={{opacity: offset + PER >= (pagination.total || 0) ? .4 : 1}}>Next →</button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export default TransactionsTab;
