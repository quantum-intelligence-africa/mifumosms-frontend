import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, Clock, DollarSign, MessageSquare, MoonStar, Tag, UserCheck, UserX, Users, Wallet, XCircle, Zap } from 'lucide-react';
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, ComposedChart, Legend, Line, Pie, PieChart, ResponsiveContainer, Tooltip,
  XAxis, YAxis,
} from 'recharts';
import { StatCard } from '../charts';
import {
  AMBER, AppContext, BRAND, CYAN, ChartTooltip, GREEN, LoadingState, ORANGE, RED, SectionHeader, VIOLET, adminFetch,
  useBreakpoint,
} from '../core';

// ─── Short-lived response cache (sessionStorage): tabs paint instantly from the
// last fetched copy while a fresh request runs in the background. Cleared when
// the browser tab closes; entries expire after 5 minutes either way.
const SWR_PREFIX = 'senda-admin-cache:';

const SWR_TTL_MS = 5 * 60 * 1000;

function swrRead(key) {
  try {
    const raw = sessionStorage.getItem(SWR_PREFIX + key);
    if (!raw) return null;
    const { t, v } = JSON.parse(raw);
    return (Date.now() - t) <= SWR_TTL_MS ? v : null;
  } catch { return null; }
}

function swrWrite(key, v) {
  try { sessionStorage.setItem(SWR_PREFIX + key, JSON.stringify({ t: Date.now(), v })); } catch { /* storage full or blocked: skip */ }
}

// ─── Overview Tab ─────────────────────────────────────────────────────────────
// Money at a glance on the Overview: revenue, cost and profit of SMS, sender ID purchases and the call center (IVR) for the chosen period, with the
// calculation written out. The figures come from the same worked-out numbers as Billing > Net Profit (/net-profit/period), so the two always agree.
// Cost needs the three "what it costs us" rates; they can be set right here. Until one is set that product shows revenue only (never a made-up profit).
function OverviewProfit({ period }) {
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
  const tone = (p) => (p == null ? '#94a3b8' : p >= 0 ? '#059669' : '#dc2626');
  const periodName = (data?.period?.label || { today: 'Today', current_month: 'This month', last_month: 'Last month', current_year: 'This year' }[period] || '').toLowerCase();

  const wrap = { marginBottom: 18 };
  const label = { fontSize:12, fontWeight: 700, color: '#64748b', marginBottom: 6 };

  if (loading && !data) {
    const box = { height: 76, borderRadius: 10, background: 'linear-gradient(90deg,#f1f5f9,#e8edf3,#f1f5f9)' };
    return (
      <div style={wrap}>
        <div style={label}>Money · Revenue, Cost and Profit</div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 12 }}>{[0, 1, 2, 3].map(i => <div key={i} style={box} />)}</div>
        <div style={{ ...box, height: 150 }} />
      </div>
    );
  }
  if (failed || !data) {
    return (
      <div style={wrap}>
        <div style={label}>Money · Revenue, Cost and Profit</div>
        <div style={{ fontSize: 12, color: '#dc2626' }}>Could not load revenue, cost and profit. <button type="button" onClick={load} style={{ border: 'none', background: 'none', color: BRAND, cursor: 'pointer', fontWeight: 700 }}>Try again</button></div>
      </div>
    );
  }

  const t = data.total;
  const missing = t.missing || [];
  const names = { sms: 'SMS', sender_id: 'Sender IDs', call_center: 'Call center' };
  const noRate = <span style={{ color: '#dc2626', fontWeight: 600 }}>No cost set</span>;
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

  const bigCard = (title, value, color, sub) => (
    <div className="senda-card" style={{ padding: 16 }}>
      <div style={{ fontSize:12, color: '#64748b', fontWeight: 700}}>{title}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: color || '#0f172a', marginTop: 4 }}>{value}</div>
      {sub && <div style={{ fontSize:12, color: '#64748b', marginTop: 3 }}>{sub}</div>}
    </div>
  );
  const field = (key, text, ph) => (
    <div>
      <label style={{ fontSize:12, color: '#64748b', display: 'block', marginBottom: 4 }}>{text}</label>
      <input type="number" min="0" step="0.01" value={draft[key]} placeholder={ph} onChange={e => setDraft({ ...draft, [key]: e.target.value })}
        className="senda-input" style={{ width: 190, height: 34 }} />
    </div>
  );

  return (
    <div style={{ ...wrap, opacity: loading ? 0.55 : 1, transition: 'opacity .15s' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
        <div style={{ ...label, marginBottom: 0 }}>Money · Revenue, Cost and Profit · {periodName}</div>
        <div style={{ display: 'flex', gap: 8 }}>
          {!showRates && <button type="button" onClick={() => setEditing(true)} className="senda-btn senda-btn-sm" style={{ border: '1px solid #e2e8f0', background: '#fff', color: '#475569', fontWeight: 600 }}>Edit costs</button>}
          <button type="button" onClick={() => navigate('/admin/netprofit')} className="senda-btn senda-btn-sm" style={{ border: '1px solid #e2e8f0', background: '#fff', color: '#475569', fontWeight: 600 }}>Month by month →</button>
        </div>
      </div>

      <div style={{ fontSize: 12, color: '#475569', lineHeight: 1.55, marginBottom: 10 }}>
        <b>Profit = Revenue − Cost.</b> Revenue is what customers paid us for each product. Cost is what we pay the providers: the quantity used × the cost you set for it.
        An estimate, not a check against provider invoices.
      </div>

      {missing.length > 0 && (
        <div style={{ fontSize: 12, color: '#92400e', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 8, padding: '8px 12px', marginBottom: 10 }}>
          Profit is not shown yet because the cost of <b>{missing.map(k => names[k]).join(', ')}</b> is not set. Enter it below (use 0 if it costs us nothing).
        </div>
      )}

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(170px,1fr))', gap: 12, marginBottom: 12 }}>
        {bigCard('Total revenue', tzs(t.revenue), null, 'All money in, all products')}
        {bigCard('Total cost', tzs(t.cost), null, missing.length ? 'Only the costs that are set' : 'What we pay providers')}
        {bigCard('Net profit', t.profit == null ? '—' : tzs(t.profit), tone(t.profit), t.profit == null ? 'Set the missing costs' : 'Revenue − cost')}
        {bigCard('Margin', pct(t.margin_pct), tone(t.margin_pct), 'Profit ÷ revenue')}
      </div>

      <div className="senda-card" style={{ overflow: 'hidden', marginBottom: 12 }}>
        <div className="senda-table-wrap">
          <table className="senda-table">
            <thead><tr><th>Category</th><th>Revenue</th><th>Cost</th><th>Profit</th><th>Margin</th><th>How it is worked out</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.key}>
                  <td style={{ fontWeight: 700 }}>{r.name}</td>
                  <td>{tzs(r.sec.revenue)}</td>
                  <td>{r.sec.cost == null ? noRate : tzs(r.sec.cost)}</td>
                  <td style={{ fontWeight: 700, color: tone(r.sec.profit) }}>{tzs(r.sec.profit)}</td>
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
                <td style={{ fontWeight: 700 }}>Other</td><td>{tzs(data.other.revenue)}</td><td>—</td><td>—</td><td>—</td>
                <td style={{ fontSize:12, color: '#64748b' }}>Manual entries staff recorded. Counted in the total, with no cost.</td>
              </tr>
              <tr style={{ background: '#f8fafc' }}>
                <td style={{ fontWeight: 700 }}>All together</td><td style={{ fontWeight: 700 }}>{tzs(t.revenue)}</td><td style={{ fontWeight: 700 }}>{tzs(t.cost)}</td>
                <td style={{ fontWeight: 700, color: tone(t.profit) }}>{tzs(t.profit)}</td><td style={{ fontWeight: 700 }}>{pct(t.margin_pct)}</td>
                <td style={{ fontSize:12, color: '#64748b' }}>SMS + Sender IDs + Call center + Other</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {showRates && (
        <div className="senda-card" style={{ padding: '14px 16px' }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', marginBottom: 4 }}>What each product costs us</div>
          <p style={{ fontSize:12, color: '#64748b', margin: '0 0 10px' }}>
            The amount we pay upstream. Leave a box empty if you do not know it yet. Changing a value works out cost and profit again for every period.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'flex-end' }}>
            {field('sms', 'SMS: cost per segment (TZS)', '13')}
            {field('sender', 'Sender ID: cost per registration (TZS)', '10000')}
            {field('minute', 'Call center: cost per minute (TZS)', '17')}
            {field('number', 'Call center: cost of one phone number (TZS)', '150000')}
            <button type="button" onClick={saveRates} disabled={saving} className="senda-btn senda-btn-sm"
              style={{ height: 34, border: 'none', background: BRAND, color: '#fff', fontWeight: 700, opacity: saving ? 0.6 : 1 }}>{saving ? 'Saving…' : 'Save costs'}</button>
            {missing.length === 0 && <button type="button" onClick={() => { setEditing(false); if (rate) setDraft(draftFrom(rate)); }} className="senda-btn senda-btn-sm" style={{ height: 34, border: '1px solid #e2e8f0', background: '#fff', color: '#475569' }}>Cancel</button>}
          </div>
        </div>
      )}
    </div>
  );
}

// One round-trip from /analytics/summary delivers the 20 KPI tiles + 3 monthly
// series. Auxiliary endpoints (sms/monthly, networks/performance, delivery-rate-trend)
// supply the SMS-detail charts that aren't part of the summary payload.
export function OverviewTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [loading, setLoading]     = useState(true);
  const [error, setError]         = useState(null);
  const [period, setPeriod]       = useState('current_year');
  const [statsData, setStatsData] = useState(null);
  const [seriesReg, setSeriesReg] = useState([]); // registrations_monthly
  const [seriesPay, setSeriesPay] = useState([]); // paying_vs_non_paying_monthly
  const [seriesRev, setSeriesRev] = useState([]); // revenue_monthly
  const [generatedAt, setGeneratedAt] = useState(null);
  const [monthlySMS, setMonthlySMS]   = useState([]);
  const [networkPerf, setNetworkPerf] = useState([]);
  const [delivRate, setDelivRate]     = useState([]);

  const fetchAll = useCallback(() => {
    const year = new Date().getFullYear();
    const cacheKey = `overview:${period}:${year}`;
    const optional = (p) => p.catch(() => ({ success:false }));

    const apply = ([summary, sms, networks, trend]) => {
      if (summary.success) {
        setStatsData(summary.data?.stats || null);
        const series = summary.data?.series || {};
        setSeriesReg(series.registrations_monthly || []);
        setSeriesPay(series.paying_vs_non_paying_monthly || []);
        setSeriesRev(series.revenue_monthly || []);
        setGeneratedAt(summary.data?.generated_at || null);
      }
      if (sms?.success) setMonthlySMS(sms.data || []);
      if (networks?.success) {
        const netColors = [BRAND, GREEN, AMBER, VIOLET, CYAN];
        setNetworkPerf((networks.data || []).map((n, i) => ({
          ...n, rate: n.delivery_rate, vol: n.volume, color: netColors[i % netColors.length],
        })));
      }
      if (trend?.success) {
        setDelivRate((trend.data || []).map(d => ({
          month: d.month,
          'Delivery Rate': d.delivery_rate,
          'MA-3': d.moving_avg_3,
        })));
      }
      if (!summary.success) setError(summary.error?.message || summary.message || 'Failed to load summary.');
    };

    // Paint instantly from the last fetched copy; the fresh numbers replace it when they arrive.
    const cached = swrRead(cacheKey);
    if (cached) { apply(cached); setLoading(false); setError(null); }
    else { setLoading(true); setError(null); }

    // Per docs: /analytics/summary is the ONLY endpoint the overview should call for KPIs +
    // the 3 monthly series. Pairing it with /users/growth or /revenue/monthly desyncs totals.
    Promise.all([
      adminFetch(`/analytics/summary?period=${period}`, {}, onLogout),
      optional(adminFetch(`/analytics/sms/monthly?year=${year}`, {}, onLogout)),
      optional(adminFetch(`/analytics/networks/performance?period=current_month`, {}, onLogout)),
      optional(adminFetch(`/analytics/sms/delivery-rate-trend?year=${year}&ma_window=3`, {}, onLogout)),
    ]).then((results) => {
      apply(results);
      if (results[0]?.success) swrWrite(cacheKey, results);
    }).catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout, period]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Stat helpers ──────────────────────────────────────────────────────────
  // Per /analytics/summary docs:
  //   - tiles only carry value/label/description (no change/change_label/change_direction).
  //   - trends live in `data.series` (12 contiguous months) — render as sparklines.
  //   - use `value` for math, `label` for display.
  const s = (key) => statsData?.[key] || null;
  const sLabel = (key, fallback = '—') => s(key)?.label ?? fallback;
  const sDesc  = (key, fallback = '')  => s(key)?.description || fallback;

  // Series for the sparklines — supplied by the same /analytics/summary call.
  const sparkRegistrations = (seriesReg || []);
  const sparkRevenue       = (seriesRev || []);
  const sparkPaying        = (seriesPay || []);
  // Approximate non-paying trend from the same series (total − paying).
  const sparkNonPaying     = (seriesPay || []).map(r => ({ ...r, non_paying: r.non_paying ?? Math.max((r.total||0) - (r.paying||0), 0) }));
  // Outbound SMS volume per month — auxiliary, only kept for these sparklines.
  const sparkSmsSent       = (monthlySMS || []).map(r => ({ ...r, sent: r.sent || r.value || 0 }));

  // Compose the 20-tile catalog. Grouped clusters render with section headers.
  const userTiles = !statsData ? [] : [
    { title:'Total Users',         value: sLabel('total_users'),               desc:sDesc('total_users'),               icon:Users,       accent:BRAND,    sparkline:sparkRegistrations, sparkKey:'count' },
    { title:'Active Users',        value: sLabel('active_users'),              desc:sDesc('active_users'),              icon:UserCheck,   accent:GREEN  },
    { title:'New · Today',         value: sLabel('registrations_today'),       desc:sDesc('registrations_today',  'New today'),         icon:UserCheck, accent:CYAN, sparkline:sparkRegistrations, sparkKey:'count' },
    { title:'New · This Week',     value: sLabel('registrations_this_week'),   desc:sDesc('registrations_this_week','ISO week'),        icon:UserCheck, accent:CYAN, sparkline:sparkRegistrations, sparkKey:'count' },
    { title:'New · This Month',    value: sLabel('registrations_this_month'),  desc:sDesc('registrations_this_month','Calendar month'), icon:UserCheck, accent:CYAN, sparkline:sparkRegistrations, sparkKey:'count' },
    { title:'Paying Users',        value: sLabel('paying_users'),              desc:sDesc('paying_users'),              icon:DollarSign,  accent:GREEN,    sparkline:sparkPaying,        sparkKey:'paying' },
    { title:'Non-Paying',          value: sLabel('non_paying_users'),          desc:sDesc('non_paying_users'),          icon:Users,       accent:'#94a3b8',sparkline:sparkNonPaying,     sparkKey:'non_paying' },
    { title:'Inactive Users',      value: sLabel('inactive_users'),            desc:sDesc('inactive_users'),            icon:UserX,       accent:RED    },
    { title:'Idle Buyers (>7d)',   value: sLabel('purchasers_inactive_7d'),    desc:sDesc('purchasers_inactive_7d'),    icon:MoonStar,    accent:AMBER  },
  ];

  const messageTiles = !statsData ? [] : [
    { title:'SMS Sent',            value: sLabel('sms_sent'),                  desc:sDesc('sms_sent'),                  icon:MessageSquare, accent:VIOLET, sparkline:sparkSmsSent, sparkKey:'sent' },
    { title:'Failed (Period)',     value: sLabel('failed_messages'),           desc:sDesc('failed_messages'),           icon:AlertTriangle, accent:ORANGE },
    { title:'Failed (All time)',   value: sLabel('failed_messages_all_time'),  desc:sDesc('failed_messages_all_time','Lifetime'), icon:XCircle,       accent:RED    },
    { title:'Total Msgs (All time)',value:sLabel('total_messages_all_time'),   desc:sDesc('total_messages_all_time','Outbound, all providers'), icon:MessageSquare, accent:BRAND, sparkline:sparkSmsSent, sparkKey:'sent' },
    { title:'Fail Rate',           value: sLabel('delivery_fail_rate'),        desc:sDesc('delivery_fail_rate'),        icon:AlertTriangle, accent:RED    },
    { title:'Avg Delivery',        value: sLabel('avg_delivery_time_seconds'), desc:sDesc('avg_delivery_time_seconds'), icon:Zap,           accent:GREEN  },
  ];

  const revenueTiles = !statsData ? [] : [
    { title:'Revenue (Period)',    value: sLabel('revenue_tzs'),               desc:sDesc('revenue_tzs'),               icon:Wallet,    accent:AMBER, sparkline:sparkRevenue, sparkKey:'amount' },
    { title:'Revenue (All time)',  value: sLabel('total_revenue_all_time'),    desc:sDesc('total_revenue_all_time','Lifetime'), icon:Wallet,    accent:GREEN, sparkline:sparkRevenue, sparkKey:'amount' },
  ];

  const senderTiles = !statsData ? [] : [
    { title:'Approved',            value: sLabel('approved_sender_ids'),       desc:sDesc('approved_sender_ids'),       icon:Tag,    accent:CYAN  },
    { title:'Pending Approvals',   value: sLabel('pending_sender_id_approvals'),desc:sDesc('pending_sender_id_approvals'),icon:Clock, accent:AMBER },
    { title:'Approved · No Pay',   value: sLabel('approved_unpaid_sender_ids'),desc:sDesc('approved_unpaid_sender_ids'),icon:Tag,    accent:'#0A5CDB' },
  ];

  // ── Series-derived chart data (already 12 contiguous months from server) ──
  const regChart = (seriesReg || []).map(r => ({ month: r.label, count: r.count }));
  const revChart = (seriesRev || []).map(r => ({ month: r.label, revenue: r.amount }));
  const payChart = (seriesPay || []).map(r => ({
    month: r.label,
    Paying: r.paying || 0,
    'Non-paying': r.non_paying || 0,
    Total: r.total || 0,
  }));

  // Period delivery breakdown — derived from stats so it stays consistent with KPI tiles.
  const periodSent     = s('sms_sent')?.value ?? 0;
  const periodFailed   = s('failed_messages')?.value ?? 0;
  const deliveredApprox = Math.max(periodSent - periodFailed, 0);
  const deliveryPie = [
    { name:'Delivered', value: deliveredApprox, color: GREEN },
    { name:'Failed',    value: periodFailed,    color: RED   },
  ].filter(d => d.value > 0);
  const totalPie = deliveryPie.reduce((acc, d) => acc + d.value, 0);

  const chartH = isMobile ? 180 : bp === 'tablet' ? 200 : 260;

  if (loading) return <LoadingState label="Loading analytics..."/>;

  return (
    <div className="senda-fade-in">
      {error && (
        <div style={{ padding:'10px 14px', background:'#fef3c7', border:'1px solid #fde68a', borderRadius:10, marginBottom:16, fontSize:13, color:'#92400e', display:'flex', alignItems:'center', gap:8 }}>
          <AlertTriangle size={14} strokeWidth={2} color='#92400e' style={{flexShrink:0}}/> {error}
        </div>
      )}

      {/* Header: title + period selector */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'flex-start',gap:12,flexWrap:'wrap',marginBottom:14}}>
        <div>
          <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a'}}>Overview</h3>
          <p style={{fontSize:12,color:'#64748b',marginTop:2}}>
            One round-trip from <code style={{fontSize:12,color:'#475569'}}>/analytics/summary</code>
            {generatedAt && <> · Generated {new Date(generatedAt).toLocaleTimeString()}</>}
          </p>
        </div>
        <div style={{display:'flex',alignItems:'center',gap:6,flexWrap:'wrap'}}>
          <span style={{fontSize:12,fontWeight:700,color:'#64748b'}}>Period</span>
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
              }}>{p.label}</button>
          ))}
        </div>
      </div>

      <OverviewProfit period={period}/>

      {/* ── Users (9 tiles) ─────────────────────────────────────────────── */}
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Users · Registrations · Engagement</div>
      <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:isMobile?14:18}}>
        {userTiles.map(c => <StatCard key={c.title} {...c}/>)}
      </div>

      {/* ── Messages (6 tiles) ─────────────────────────────────────────── */}
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Messages · Delivery Quality</div>
      <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:isMobile?14:18}}>
        {messageTiles.map(c => <StatCard key={c.title} {...c}/>)}
      </div>

      {/* ── Revenue (2 tiles) ──────────────────────────────────────────── */}
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Revenue</div>
      <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:isMobile?14:18}}>
        {revenueTiles.map(c => <StatCard key={c.title} {...c}/>)}
      </div>

      {/* ── Sender IDs (3 tiles) ───────────────────────────────────────── */}
      <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:6}}>Sender IDs</div>
      <div className="senda-stat-grid" style={{display:'grid',gap:12,marginBottom:isMobile?16:24}}>
        {senderTiles.map(c => <StatCard key={c.title} {...c}/>)}
      </div>

      {/* Row 1: SMS Volume vs Delivery */}
      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'2fr 1fr',gap:isMobile?12:16,marginBottom:isMobile?12:16}}>
        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="SMS Volume & Delivery Analysis" subtitle="Sent vs Delivered vs Failed — 12-month comparison"/>
          <div className="chart-h-responsive" style={{height:chartH}}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlySMS} margin={{top:4,right:8,left:0,bottom:0}}>
                <defs>
                  <linearGradient id="sentGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={BRAND} stopOpacity={0.3}/>
                    <stop offset="95%" stopColor={BRAND} stopOpacity={0.02}/>
                  </linearGradient>
                  <linearGradient id="delivGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={GREEN} stopOpacity={0.3}/>
                    <stop offset="95%" stopColor={GREEN} stopOpacity={0.02}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis dataKey="month" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis tickFormatter={v=>`${(v/1000).toFixed(0)}K`} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                <Area type="monotone" dataKey="sent" name="Sent" stroke={BRAND} fill="url(#sentGrad)" strokeWidth={2}/>
                <Area type="monotone" dataKey="delivered" name="Delivered" stroke={GREEN} fill="url(#delivGrad)" strokeWidth={2}/>
                <Bar dataKey="failed" name="Failed" fill={`${RED}cc`} radius={[3,3,0,0]} barSize={8}/>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Delivery Pie — derived from period stats (sms_sent − failed_messages) */}
        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="Delivery Status" subtitle="Period (delivered = sent − failed)"/>
          <div className="chart-h-responsive" style={{height:chartH}}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={deliveryPie} cx="50%" cy="50%" innerRadius="55%" outerRadius="80%"
                  paddingAngle={3} dataKey="value" nameKey="name" isAnimationActive={false}>
                  {deliveryPie.map((d,i) => <Cell key={i} fill={d.color} stroke="#fff" strokeWidth={2}/>)}
                </Pie>
                <Tooltip formatter={(v)=>v.toLocaleString()} contentStyle={{borderRadius:10,border:'none',background:'#1e293b',color:'#f1f5f9'}}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
              </PieChart>
            </ResponsiveContainer>
          </div>
          {totalPie > 0 && (
            <div style={{display:'flex',justifyContent:'space-around',marginTop:8}}>
              {deliveryPie.map(d=>(
                <div key={d.name} style={{textAlign:'center'}}>
                  <div style={{fontSize:13,fontWeight:700,color:d.color}}>{((d.value/totalPie)*100).toFixed(1)}%</div>
                  <div style={{fontSize:12,color:'#64748b'}}>{d.name}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Row 2: Registrations + Paying vs Non-paying — both from server series */}
      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 1fr',gap:isMobile?12:16,marginBottom:isMobile?12:16}}>
        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="Registrations" subtitle="New users per month — last 12 months"/>
          <div className="chart-h-responsive" style={{height:chartH}}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={regChart} margin={{top:4,right:8,left:0,bottom:0}}>
                <defs>
                  <linearGradient id="regChartGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={BRAND} stopOpacity={0.30}/>
                    <stop offset="95%" stopColor={BRAND} stopOpacity={0.02}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis dataKey="month" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis allowDecimals={false} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                <Area type="monotone" dataKey="count" name="New users" stroke={BRAND} fill="url(#regChartGrad)" strokeWidth={2.5}
                  dot={{r:3, fill:BRAND, stroke:'#fff', strokeWidth:1.5}} activeDot={{r:5}} isAnimationActive={false}/>
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="Paying vs Non-Paying" subtitle="End-of-month cumulative — last 12 months"/>
          <div className="chart-h-responsive" style={{height:chartH}}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={payChart} margin={{top:4,right:8,left:0,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis dataKey="month" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis allowDecimals={false} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12}}/>
                <Bar dataKey="Paying"     stackId="users" fill={GREEN}     radius={[0,0,0,0]} isAnimationActive={false}/>
                <Bar dataKey="Non-paying" stackId="users" fill={'#cbd5e1'} radius={[3,3,0,0]} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 2b: Revenue monthly — from server series */}
      <div style={{display:'grid',gridTemplateColumns:'1fr',gap:isMobile?12:16,marginBottom:isMobile?12:16}}>
        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="Revenue · Last 12 Months" subtitle="From canonical aggregator (matches transactions/admin totals)"/>
          <div className="chart-h-responsive" style={{height:chartH}}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={revChart} margin={{top:4,right:8,left:0,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis dataKey="month" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis tickFormatter={v=> v >= 1000000 ? `${(v/1000000).toFixed(1)}M` : v >= 1000 ? `${(v/1000).toFixed(0)}K` : String(v)}
                  tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="square" iconSize={10} wrapperStyle={{fontSize:12}}/>
                <Bar dataKey="revenue" name="Revenue (TZS)" fill={AMBER} radius={[4,4,0,0]} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Row 3: Delivery Rate Trend + Network Performance */}
      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'2fr 1fr',gap:isMobile?12:16}}>
        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="Delivery Rate Trend (with 3-Month MA)" subtitle="Rate % and moving average overlay — quality monitoring"/>
          <div className="chart-h-responsive" style={{height:chartH}}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={delivRate} margin={{top:4,right:8,left:0,bottom:0}}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis dataKey="month" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis domain={[91,100]} tickFormatter={v=>`${v}%`} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <Tooltip content={<ChartTooltip suffix="%"/>}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                <Bar dataKey="Delivery Rate" fill={`${BRAND}55`} radius={[4,4,0,0]} barSize={16}/>
                <Line type="monotone" dataKey="MA-3" name="3-Mo Moving Avg" stroke={AMBER} strokeWidth={2.5} dot={false} strokeDasharray="6 3"/>
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="senda-card overview-chart-card" style={{padding:20}}>
          <SectionHeader title="Network Performance" subtitle="Delivery rate by carrier"/>
          <div style={{display:'flex',flexDirection:'column',gap:12,marginTop:4}}>
            {networkPerf.map(n=>(
              <div key={n.network}>
                <div style={{display:'flex',justifyContent:'space-between',marginBottom:4}}>
                  <span style={{fontSize:12,fontWeight:600,color:'#334155'}}>{n.network}</span>
                  <span style={{fontSize:12,fontWeight:700,color:n.color}}>{n.rate}%</span>
                </div>
                <div style={{background:'#f1f5f9',borderRadius:99,height:6,overflow:'hidden'}}>
                  <div style={{width:`${n.rate}%`,background:n.color,height:'100%',borderRadius:99,transition:'width .8s ease'}}/>
                </div>
                <div style={{fontSize:12,color:'#64748b',marginTop:2}}>{(n.vol||0).toLocaleString()} SMS</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default OverviewTab;
