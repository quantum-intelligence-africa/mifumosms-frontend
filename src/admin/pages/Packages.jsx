import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AMBER, AppContext, BRAND, Badge, CYAN, ChartTooltip, GREEN, LoadingState, ORANGE, PINK, RED, SectionHeader, VIOLET, adminFetch,
  compactNumber,
  useBreakpoint,
} from '../core';

function parseNumberLoose(v) {
  if (typeof v === 'number') return v;
  const s = (v || '').toString().replace(/[^0-9.,-]/g, '').trim();
  if (!s) return null;
  const cleaned = s.replace(/,/g, '');
  const num = Number(cleaned);
  return Number.isFinite(num) ? num : null;
}

// ─── Packages Analytics Tab (SMS + WhatsApp + Custom) ────────────────────────
const WA_GREEN = '#25D366';

export function PackagesTab() {
  const { onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';

  const [smsPkgs,    setSmsPkgs]    = useState([]);
  const [waPkgs,     setWaPkgs]     = useState([]);
  const [smsAnl,     setSmsAnl]     = useState({});
  const [waAnl,      setWaAnl]      = useState({});
  const [senderFee,    setSenderFee]    = useState(null);
  const [senderList,   setSenderList]   = useState([]);
  const [senderSummary,setSenderSummary]= useState({});
  const [allTx,        setAllTx]        = useState([]);
  const [selectedPkg,  setSelectedPkg]  = useState(null);
  const [loading,    setLoading]    = useState(true);
  const [error,      setError]      = useState(null);
  const [section,    setSection]    = useState('sms');

  const fetchAll = useCallback(() => {
    setLoading(true); setError(null);
    // Helper: rescue a fetch that throws (404/network) so it doesn't reject Promise.all.
    const optional = (p) => p.catch(() => ({ success:false, __optional:true }));

    Promise.all([
      // Critical: failure here triggers the warning banner.
      adminFetch('/packages',                              {}, onLogout),
      adminFetch('/packages/analytics',                    {}, onLogout),
      adminFetch('/packages?type=whatsapp',                {}, onLogout),
      adminFetch('/packages/analytics?type=whatsapp',      {}, onLogout),
      // /custom-sms-purchases endpoints removed — they 404 on this backend.
      // Custom-deal stats are derived from /transactions where source === 'custom_sms_purchase'.
      // Sender data also lives inside /transactions filtered by source === 'senderid_request_payment'.
      optional(adminFetch('/api/messaging/sender-requests/fee/', {}, onLogout)),
      optional(adminFetch('/transactions?limit=500&page=1',      {}, onLogout)),
    ]).then(([sr, sa, wr, wa, fee, tx]) => {
      if (sr.success) setSmsPkgs(sr.data || []);
      if (sa.success) setSmsAnl(sa.data || {});
      if (wr.success) setWaPkgs(wr.data || []);
      if (wa.success) setWaAnl(wa.data || {});
      if (fee?.success) {
        setSenderFee({
          amount:   fee.amount   ?? fee.data?.amount   ?? null,
          currency: fee.currency || fee.data?.currency || 'TZS',
        });
      }
      if (tx?.success) {
        setAllTx(tx.data || []);
        const senderRows = (tx.data || []).filter(t => t.source === 'senderid_request_payment');
        const completed  = senderRows.filter(t => (t.status||'').toLowerCase() === 'completed');
        const pending    = senderRows.filter(t => (t.status||'').toLowerCase() === 'pending');
        const failed     = senderRows.filter(t => (t.status||'').toLowerCase() === 'failed');
        setSenderList(senderRows);
        setSenderSummary({
          total_count:     senderRows.length,
          completed_count: completed.length,
          pending_count:   pending.length,
          failed_count:    failed.length,
          total_revenue:   completed.reduce((s,t) => s + Number(t.amount || 0), 0),
        });
      }
      // Banner only fires when the package *lists* themselves can't load.
      // Analytics endpoints have client-side fallbacks (totals derived from the lists).
      const criticalFailed = !sr?.success && !wr?.success;
      if (criticalFailed) setError('Some data could not be loaded — showing available data.');
    }).catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  // ── Aggregate totals ──────────────────────────────────────────────────────
  const smsRev    = smsAnl.total_revenue    ?? smsPkgs.reduce((s,p)=>s+(p.total_revenue||0),0);
  const waRev     = waAnl.total_revenue     ?? waPkgs.reduce((s,p)=>s+(p.total_revenue||0),0);

  // Custom deals are derived from /transactions where source === 'custom_sms_purchase'
  // (or package === "Bulk/Custom") — the dedicated /custom-sms-purchases endpoints 404.
  const customFromTx = (allTx || []).filter(t =>
    (t.source||'') === 'custom_sms_purchase' ||
    (t.package||'').trim().toLowerCase() === 'bulk/custom'
  );
  const effectiveCustomList = customFromTx;

  const customAmt = (p) => Number(p.amount) || parseNumberLoose(p.total_price) || 0;
  const customStatusOk = (p) => ['completed','success.'].includes((p.status||'').toLowerCase());

  const custRev = effectiveCustomList.filter(customStatusOk).reduce((s,p) => s + customAmt(p), 0);
  // Sender-ID registration only counts completed payments toward revenue.
  const senderRev = senderSummary.total_revenue
    ?? senderList.filter(p => (p.status||'').toLowerCase() === 'completed')
                 .reduce((s,p) => s + (Number(p.amount) || 0), 0);
  const totalRev  = smsRev + waRev + custRev + senderRev;

  const smsBuyers     = smsAnl.total_buyers   ?? smsPkgs.reduce((s,p)=>s+(p.purchase_count||0),0);
  const waBuyers      = waAnl.total_buyers    ?? waPkgs.reduce((s,p)=>s+(p.purchase_count||0),0);
  const custBuyers    = effectiveCustomList.length;
  const custCompleted = effectiveCustomList.filter(customStatusOk).length;
  const custPending   = effectiveCustomList.filter(p => (p.status||'').toLowerCase() === 'pending').length;
  const custFailed    = effectiveCustomList.filter(p => (p.status||'').toLowerCase() === 'failed').length;
  const senderTotal   = senderSummary.total_count     ?? senderList.length;
  const senderDone    = senderSummary.completed_count ?? senderList.filter(p => (p.status||'').toLowerCase() === 'completed').length;
  const senderPending = senderSummary.pending_count   ?? senderList.filter(p => (p.status||'').toLowerCase() === 'pending').length;
  const totalBuyers   = smsBuyers + waBuyers + custBuyers + senderDone;

  const custAvg = custBuyers > 0 ? custRev / custBuyers : 0;
  const custMax = Math.max(0, ...effectiveCustomList.map(customAmt));

  // ── Chart data ────────────────────────────────────────────────────────────
  const revMix = [
    { name:'SMS',       value: Math.round(smsRev),    color: BRAND     },
    { name:'WhatsApp',  value: Math.round(waRev),     color: WA_GREEN  },
    { name:'Custom',    value: Math.round(custRev),   color: VIOLET    },
    { name:'Sender ID', value: Math.round(senderRev), color: CYAN      },
  ].filter(d => d.value > 0);

  // Group /transactions by package name → unique buyers + completed revenue.
  // Source of truth for the "Buyers per Package" chart since /packages itself
  // returns stale purchase_count / total_revenue on this backend.
  const txStatsByPackage = (() => {
    const map = new Map();
    (allTx || []).forEach(t => {
      const key = (t.package || '').trim().toLowerCase();
      if (!key) return;
      if (!map.has(key)) map.set(key, { buyers: new Set(), revenue: 0, total: 0, completed: 0 });
      const entry = map.get(key);
      entry.total += 1;
      const buyer = t.user_id || t.user_email;
      if (buyer) entry.buyers.add(buyer);
      if (['completed','success.'].includes((t.status||'').toLowerCase())) {
        entry.completed += 1;
        entry.revenue += Number(t.amount || 0);
      }
    });
    return map;
  })();

  // Per-package metrics for the chart:
  //  - Purchases = total transactions for that package (volume signal)
  //  - Buyers    = unique users who bought (depth signal)
  //  - Revenue   = completed-only TZS, shown in thousands on the right axis
  const buyerChartFor = (p) => {
    const stats = txStatsByPackage.get((p.name || '').trim().toLowerCase());
    const purchases = stats ? stats.total       : (p.purchase_count || 0);
    const buyers    = stats ? stats.buyers.size : (p.purchase_count || 0);
    const revenue   = stats ? stats.revenue     : (p.total_revenue   || 0);
    return {
      name: p.name,
      Purchases: purchases,
      Buyers: buyers,
      Revenue: Math.round(revenue / 1000),
    };
  };

  const smsBuyerChart = smsPkgs.map(buyerChartFor);
  const waBuyerChart  = waPkgs.map(buyerChartFor);

  // Aggregate totals across every SMS + WhatsApp package shown in the chart.
  // Unique buyers must dedupe across packages (one user may buy several plans).
  const allChartRows = [...smsBuyerChart, ...waBuyerChart];
  const totalPurchases = allChartRows.reduce((s, d) => s + (d.Purchases || 0), 0);
  const totalChartRev  = allChartRows.reduce((s, d) => s + (d.Revenue || 0), 0) * 1000;
  const totalUniqueBuyers = (() => {
    const ids = new Set();
    [...smsPkgs, ...waPkgs].forEach(p => {
      const stats = txStatsByPackage.get((p.name || '').trim().toLowerCase());
      if (stats) stats.buyers.forEach(id => ids.add(id));
    });
    return ids.size;
  })();
  const activePackages = allChartRows.filter(d => (d.Purchases || 0) > 0).length;

  const PKG_COLORS = [BRAND, GREEN, AMBER, VIOLET, CYAN, ORANGE, PINK];

  // ── Package card renderer ─────────────────────────────────────────────────
  const PkgCard = ({ p, accent, onClick, isOpen = false }) => (
    <div
      className="senda-card"
      onClick={onClick}
      title={onClick ? (isOpen ? 'Click to collapse details' : 'Click to see purchases for this package') : undefined}
      style={{
        padding: 18,
       
        position: 'relative',
        opacity: p.active === false ? 0.55 : 1,
        cursor: onClick ? 'pointer' : 'default',
        transition: 'transform .12s, box-shadow .12s, outline-color .12s',
        outline: isOpen ? `2px solid ${accent}` : '2px solid transparent',
        outlineOffset: isOpen ? 1 : 0,
        boxShadow: isOpen ? `0 8px 28px ${accent}26` : undefined,
      }}
      onMouseEnter={onClick && !isOpen ? (e)=>{ e.currentTarget.style.boxShadow='0 6px 20px rgba(15,23,42,.10)'; e.currentTarget.style.transform='translateY(-1px)'; } : undefined}
      onMouseLeave={onClick && !isOpen ? (e)=>{ e.currentTarget.style.boxShadow=''; e.currentTarget.style.transform=''; } : undefined}
    >
      {p.popular && (
        <div style={{position:'absolute',top:12,right:12,background:accent,color:'#fff',
          fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:99,letterSpacing:'.08em'}}>
          POPULAR
        </div>
      )}
      {p.active === false && (
        <div style={{position:'absolute',top:12,right:p.popular?80:12,background:'#f1f5f9',color:'#64748b',
          fontSize:12,fontWeight:700,padding:'2px 8px',borderRadius:99,letterSpacing:'.08em'}}>
          INACTIVE
        </div>
      )}
      <div style={{fontSize:12,fontWeight:700,color:'#cbd5e1',marginBottom:3}}>{p.id}</div>
      <div style={{fontSize:17,fontWeight:700,color:'#0f172a',marginBottom:2}}>{p.name}</div>
      <div style={{fontSize:12,color:'#64748b',marginBottom:14,minHeight:18}}>{p.desc || ''}</div>

      {/* Core metrics row */}
      <div style={{display:'grid',gridTemplateColumns:'1fr 1fr 1fr',gap:8,marginBottom:14}}>
        {[
          { label:'Credits',  value:(p.credits||0).toLocaleString(), color: accent },
          { label:'Price TZS', value: compactNumber(p.price||0), color:'#0f172a' },
          { label:'TZS/unit',  value:p.per_sms ?? p.per_conversation ?? '—', color: GREEN },
        ].map(m=>(
          <div key={m.label} style={{background:'#f8fafc',borderRadius:8,padding:'8px 10px'}}>
            <div style={{fontSize:15,fontWeight:700,color:m.color}}>{m.value}</div>
            <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:1}}>{m.label}</div>
          </div>
        ))}
      </div>

      {/* Purchase analytics */}
      {(p.purchase_count != null || p.total_revenue != null) && (
        <div style={{borderTop:'1px solid #f1f5f9',paddingTop:12,display:'flex',gap:16}}>
          {p.purchase_count != null && (
            <div>
              <div style={{fontSize:16,fontWeight:700,color:BRAND}}>{(p.purchase_count||0).toLocaleString()}</div>
              <div style={{fontSize:12,color:'#64748b',fontWeight:700}}>Buyers</div>
            </div>
          )}
          {p.total_revenue != null && (
            <div>
              <div style={{fontSize:16,fontWeight:700,color:GREEN}}>{compactNumber(p.total_revenue)} TZS</div>
              <div style={{fontSize:12,color:'#64748b',fontWeight:700}}>Revenue</div>
            </div>
          )}
        </div>
      )}
    </div>
  );

  // ── Sections ──────────────────────────────────────────────────────────────
  const sections = [
    { id:'sms',      label:'SMS Packages',          count: smsPkgs.length             },
    { id:'whatsapp', label:'WhatsApp Packages',     count: waPkgs.length              },
    { id:'custom',   label:'Custom Deals',          count: effectiveCustomList.length },
    { id:'senderid', label:'Sender ID Reg',         count: senderTotal                },
  ];

  const groupLabel = {fontSize:12,fontWeight:700,color:'#64748b',margin:'14px 0 6px'};
  const statGrid   = {display:'grid',gridTemplateColumns:'repeat(auto-fill,minmax(160px,1fr))',gap:10,marginBottom:12};

  if (loading) return <LoadingState label="Loading package analytics..."/>;

  return (
    <div className="senda-fade-in">
      {error && (
        <div style={{padding:'10px 14px',background:'#fef3c7',border:'1px solid #fde68a',borderRadius:10,marginBottom:16,fontSize:13,color:'#92400e'}}>
          {error}
        </div>
      )}

      {/* ── Cross-channel KPI strip ── */}
      <div style={groupLabel}>Channel Summary</div>
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(140px,1fr))',gap:10,marginBottom:14}}>
        {[
          { label:'Total Revenue',    value: compactNumber(totalRev)  + ' TZS',  accent: BRAND   },
          { label:'SMS Revenue',      value: compactNumber(smsRev)    + ' TZS',  accent: BRAND   },
          { label:'WhatsApp Revenue', value: compactNumber(waRev)     + ' TZS',  accent: WA_GREEN},
          { label:'Custom Revenue',   value: compactNumber(custRev)   + ' TZS',  accent: VIOLET  },
          { label:'Sender ID Revenue',value: compactNumber(senderRev) + ' TZS',  accent: CYAN    },
          { label:'Total Buyers',     value: totalBuyers.toLocaleString(),        accent: AMBER   },
          { label:'Custom Buyers',    value: custBuyers.toLocaleString(),         accent: ORANGE  },
          { label:'Sender ID Reqs',   value: `${senderDone} / ${senderTotal}`,    accent: CYAN    },
          {
            label:'Sender ID Fee',
            value: senderFee && senderFee.amount != null
              ? `${Number(senderFee.amount).toLocaleString()} ${senderFee.currency}`
              : '—',
            accent: CYAN,
          },
        ].map(k => (
          <div key={k.label} className="senda-card" style={{padding:'14px 16px'}}>
            <div style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>{k.value}</div>
            <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:3}}>{k.label}</div>
          </div>
        ))}
      </div>

      {/* ── Sender ID Fee callout ── */}
      <div className="senda-card" style={{
        display:'flex', alignItems:'center', justifyContent:'space-between', gap:14, flexWrap:'wrap',
        padding:'14px 18px', marginBottom:20,
       
      }}>
        <div style={{display:'flex',alignItems:'center',gap:14,minWidth:0}}>
          <div style={{minWidth:0}}>
            <div style={{fontSize:13,fontWeight:700,color:'#0f172a',letterSpacing:'.01em'}}>Sender ID Registration Fee</div>
            <div style={{fontSize:12,color:'#64748b',marginTop:2,lineHeight:1.4}}>
              One-time charge per sender-name approval request. Source: <code style={{fontSize:12,color:'#475569'}}>/api/messaging/sender-requests/fee/</code>
            </div>
          </div>
        </div>
        <div style={{textAlign:'right',flexShrink:0}}>
          {senderFee && senderFee.amount != null ? (
            <>
              <div style={{fontSize:22,fontWeight:700,color:CYAN,lineHeight:1,letterSpacing:'-.5px'}}>
                {Number(senderFee.amount).toLocaleString()} <span style={{fontSize:13,fontWeight:700,color:'#64748b'}}>{senderFee.currency}</span>
              </div>
              <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:4}}>per request</div>
            </>
          ) : (
            <div style={{fontSize:12,color:'#64748b'}}>Fee unavailable</div>
          )}
        </div>
      </div>

      {/* ── Charts row ── */}
      <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'1fr 2fr',gap:16,marginBottom:20}}>
        {/* Revenue channel mix donut */}
        <div className="senda-card" style={{padding:20}}>
          <SectionHeader title="Revenue by Channel" subtitle="SMS · WhatsApp · Custom"/>
          <div style={{height:200}}>
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie data={revMix} cx="50%" cy="50%" innerRadius="52%" outerRadius="80%"
                  paddingAngle={4} dataKey="value" nameKey="name">
                  {revMix.map((d,i)=><Cell key={i} fill={d.color}/>)}
                </Pie>
                <Tooltip formatter={v=>`${compactNumber(v)} TZS`}
                  contentStyle={{borderRadius:10,border:'none',background:'#1e293b',color:'#f1f5f9'}}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div style={{display:'flex',justifyContent:'space-around',marginTop:4}}>
            {revMix.map(d=>(
              <div key={d.name} style={{textAlign:'center'}}>
                <div style={{fontSize:12,fontWeight:700,color:d.color}}>{totalRev>0?((d.value/totalRev)*100).toFixed(1):0}%</div>
                <div style={{fontSize:12,color:'#64748b'}}>{d.name}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Per-package activity (SMS + WA combined) */}
        <div className="senda-card" style={{padding:20}}>
          <SectionHeader
            title="Activity per Package"
            subtitle={`${activePackages} active package${activePackages!==1?'s':''} · ${totalPurchases.toLocaleString()} total purchases`}
          />

          {/* ─ Aggregate totals across all packages ─ */}
          <div style={{
            display:'grid', gridTemplateColumns:'repeat(auto-fit,minmax(110px,1fr))',
            gap:8, marginBottom:14,
          }}>
            {[
              { label:'Purchases', value: totalPurchases.toLocaleString(),       color: BRAND  },
              { label:'Buyers',    value: totalUniqueBuyers.toLocaleString(),    color: VIOLET },
              { label:'Revenue',   value: `${compactNumber(totalChartRev)} TZS`, color: GREEN  },
              { label:'Packages',  value: `${activePackages} / ${allChartRows.length}`, color: AMBER  },
            ].map(s => (
              <div key={s.label} style={{
                padding:'8px 12px', borderRadius:8,
                background:`${s.color}10`, borderLeft:`3px solid ${s.color}`,
              }}>
                <div style={{fontSize:15, fontWeight:700, color:s.color, lineHeight:1}}>{s.value}</div>
                <div style={{fontSize:12, fontWeight:700, color:'#64748b', marginTop:3}}>{s.label}</div>
              </div>
            ))}
          </div>

          <div style={{height:220}}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={[...smsBuyerChart.map(d=>({...d,type:'SMS'})), ...waBuyerChart.map(d=>({...d,type:'WA'}))]}
                margin={{top:6,right:10,left:0,bottom:0}}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                <XAxis dataKey="name" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                <YAxis yAxisId="left"  allowDecimals={false} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={32}/>
                <YAxis yAxisId="right" orientation="right" tickFormatter={v=>`${v}K`} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false} width={36}/>
                <Tooltip content={<ChartTooltip/>}/>
                <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                <Bar yAxisId="left"  dataKey="Purchases" name="Purchases"   fill={BRAND}        radius={[4,4,0,0]} barSize={11} isAnimationActive={false}/>
                <Bar yAxisId="left"  dataKey="Buyers"    name="Unique buyers" fill={VIOLET}      radius={[4,4,0,0]} barSize={11} isAnimationActive={false}/>
                <Bar yAxisId="right" dataKey="Revenue"   name="Revenue (K TZS)" fill={`${GREEN}AA`} radius={[4,4,0,0]} barSize={11} isAnimationActive={false}/>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ── Section switcher ── */}
      <div className="tab-wrapper" style={{marginBottom:20}}>
        {sections.map(s=>(
          <button key={s.id} className={`tab-btn${section===s.id?' active':''}`} onClick={()=>{ setSection(s.id); }}>
            {s.label}
            <span style={{marginLeft:6,fontSize:12,background:section===s.id?`${BRAND}18`:'#f1f5f9',
              color:section===s.id?BRAND:'#94a3b8',padding:'1px 6px',borderRadius:99,fontWeight:700}}>
              {s.count}
            </span>
          </button>
        ))}
      </div>

      {/* ── SMS Packages ── */}
      {section === 'sms' && (
        smsPkgs.length === 0
          ? <div style={{padding:'40px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No SMS packages found.</div>
          : <ExpandableGrid
              items={smsPkgs}
              getId={(p) => p.id}
              selectedId={selectedPkg?._channel === 'sms' ? selectedPkg.id : null}
              renderItem={(p, i) => (
                <PkgCard
                  key={p.id}
                  p={p}
                  accent={PKG_COLORS[i % PKG_COLORS.length]}
                  isOpen={selectedPkg?.id === p.id}
                  onClick={() => setSelectedPkg(curr => curr?.id === p.id ? null : { ...p, _channel:'sms' })}
                />
              )}
              renderDetail={() => {
                const idx = smsPkgs.findIndex(p => p.id === selectedPkg.id);
                return (
                  <PackageDetailPanel
                    pkg={selectedPkg}
                    transactions={allTx}
                    accent={PKG_COLORS[(idx < 0 ? 0 : idx) % PKG_COLORS.length]}
                    onClose={() => setSelectedPkg(null)}
                  />
                );
              }}
            />
      )}

      {/* ── WhatsApp Packages ── */}
      {section === 'whatsapp' && (
        waPkgs.length === 0
          ? <div style={{padding:'40px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No WhatsApp packages found.</div>
          : <ExpandableGrid
              items={waPkgs}
              getId={(p) => p.id}
              selectedId={selectedPkg?._channel === 'whatsapp' ? selectedPkg.id : null}
              renderItem={(p) => (
                <PkgCard
                  key={p.id}
                  p={p}
                  accent={WA_GREEN}
                  isOpen={selectedPkg?.id === p.id}
                  onClick={() => setSelectedPkg(curr => curr?.id === p.id ? null : { ...p, _channel:'whatsapp' })}
                />
              )}
              renderDetail={() => (
                <PackageDetailPanel
                  pkg={selectedPkg}
                  transactions={allTx}
                  accent={WA_GREEN}
                  onClose={() => setSelectedPkg(null)}
                />
              )}
            />
      )}

      {/* ── Custom Deals ── */}
      {section === 'custom' && (
        <div>
          {/* Custom KPIs */}
          <div style={groupLabel}>Custom Deals Metrics</div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:10,marginBottom:20}}>
            {[
              { label:'Custom Purchases',  value: custBuyers.toLocaleString(),                accent: VIOLET  },
              { label:'Completed',         value: custCompleted.toLocaleString(),             accent: GREEN   },
              { label:'Pending',           value: custPending.toLocaleString(),               accent: AMBER   },
              { label:'Failed',            value: custFailed.toLocaleString(),                accent: RED     },
              { label:'Total Revenue',     value: compactNumber(custRev) + ' TZS',            accent: GREEN   },
              { label:'Avg Deal Size',     value: compactNumber(custAvg) + ' TZS',            accent: BRAND   },
              { label:'Largest Deal',      value: compactNumber(custMax) + ' TZS',            accent: ORANGE  },
            ].map(k=>(
              <div key={k.label} className="senda-card" style={{padding:'16px 18px'}}>
                <div style={{fontSize:22,fontWeight:700,color:'#0f172a',letterSpacing:'-.5px'}}>{k.value}</div>
                <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:4}}>{k.label}</div>
              </div>
            ))}
          </div>

          {/* Custom purchases table */}
          {effectiveCustomList.length === 0
            ? <div style={{padding:'40px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No custom purchase records found.</div>
            : (
              <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
                <div style={{overflowX:'auto'}}>
                  <table className="senda-table" style={{minWidth:780}}>
                    <thead>
                      <tr>
                        <th>ID</th><th>Customer</th><th>Credits</th>
                        <th>Amount (TZS)</th><th>Cost/Unit</th>
                        <th>Method</th><th>Status</th><th>Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {effectiveCustomList.map(c=>{
                        const amt = customAmt(c);
                        const credits = c.credits || c.sms_credits || 0;
                        const perUnit = c.per_sms ?? c.cost_per_unit ?? (credits ? (amt / credits).toFixed(2) : '—');
                        return (
                          <tr key={c.id}>
                            <td style={{fontWeight:600,color:VIOLET,fontSize:12}}>{c.id}</td>
                            <td style={{maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap',fontSize:12}}>{c.user_email||c.customer||'—'}</td>
                            <td style={{fontWeight:600}}>{Number(credits).toLocaleString()}</td>
                            <td style={{fontWeight:700, color: customStatusOk(c) ? GREEN : '#0f172a'}}>{Number(amt).toLocaleString()}</td>
                            <td style={{fontSize:12,color:'#475569'}}>{perUnit}</td>
                            <td><span style={{fontSize:12,background:'#f1f5f9',padding:'2px 8px',borderRadius:6}}>{c.method || '—'}</span></td>
                            <td><Badge status={c.status}/></td>
                            <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
                              {c.created_at ? new Date(c.created_at).toLocaleDateString() : (c.date || '—')}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <div style={{padding:'10px 16px',borderTop:'1px solid #f1f5f9',fontSize:12,color:'#64748b'}}>
                  {effectiveCustomList.length} custom deal{effectiveCustomList.length!==1?'s':''} · {custCompleted} completed · {custPending} pending · {custFailed} failed · Revenue {compactNumber(custRev)} TZS
                </div>
              </div>
            )
          }
        </div>
      )}

      {/* ── Sender ID Registration ── */}
      {section === 'senderid' && (
        <div>
          {/* Sender-reg KPIs */}
          <div style={groupLabel}>Sender ID Metrics</div>
          <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:10,marginBottom:20}}>
            {[
              { label:'Total Requests',    value: senderTotal.toLocaleString(),                  accent: BRAND  },
              { label:'Completed',         value: senderDone.toLocaleString(),                   accent: GREEN  },
              { label:'Pending',           value: senderPending.toLocaleString(),                accent: AMBER  },
              { label:'Failed',            value: (senderSummary.failed_count ?? 0).toLocaleString(), accent: RED },
              { label:'Revenue (TZS)',     value: compactNumber(senderRev),                      accent: CYAN   },
              { label:'Current Fee',       value: senderFee?.amount != null ? `${Number(senderFee.amount).toLocaleString()} ${senderFee.currency||'TZS'}` : '—', accent: CYAN   },
            ].map(k=>(
              <div key={k.label} className="senda-card" style={{padding:'16px 18px'}}>
                <div style={{fontSize:22,fontWeight:700,color:'#0f172a',letterSpacing:'-.5px'}}>{k.value}</div>
                <div style={{fontSize:12,color:'#64748b',fontWeight:700,marginTop:4}}>{k.label}</div>
              </div>
            ))}
          </div>

          {/* Sender-reg payments table */}
          {senderList.length === 0 ? (
            <div style={{padding:'40px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No sender ID registration payments found.</div>
          ) : (
            <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
              <div style={{overflowX:'auto'}}>
                <table className="senda-table" style={{minWidth:780}}>
                  <thead>
                    <tr>
                      <th>ID</th><th>User</th><th>Package</th>
                      <th>Amount (TZS)</th><th>Method</th>
                      <th>Reference</th><th>Status</th><th>Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {senderList.map(p=>(
                      <tr key={p.id}>
                        <td style={{fontWeight:600,color:CYAN,fontSize:12}}>{p.id}</td>
                        <td style={{fontSize:12,color:'#475569',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.user_email || p.user_id}</td>
                        <td style={{fontSize:12}}>{p.package || 'Sender ID Reg'}</td>
                        <td style={{fontWeight:700,color: (p.status||'').toLowerCase()==='completed' ? GREEN : '#0f172a'}}>{Number(p.amount||0).toLocaleString()}</td>
                        <td><span style={{fontSize:12,background:'#f1f5f9',padding:'2px 8px',borderRadius:6}}>{p.method || '—'}</span></td>
                        <td style={{fontSize:12,color:'#64748b',fontFamily:'ui-monospace,Menlo,monospace',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.ref || '—'}</td>
                        <td><Badge status={p.status}/></td>
                        <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{p.date || (p.created_at ? new Date(p.created_at).toLocaleDateString() : '—')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div style={{padding:'10px 16px',borderTop:'1px solid #f1f5f9',fontSize:12,color:'#64748b'}}>
                {senderList.length} request{senderList.length!==1?'s':''} · {senderDone} completed · {senderPending} pending · Revenue {compactNumber(senderRev)} TZS
              </div>
            </div>
          )}
        </div>
      )}

    </div>
  );
}

// ─── Row-aware expandable grid ────────────────────────────────────────────────
// CSS-grid with auto-fill; when one item is selected, drops a full-width detail
// row IMMEDIATELY after the row containing that item (not at the end of the grid).
// Tracks the live column count via ResizeObserver so the insertion point follows
// the layout as the viewport changes.
function ExpandableGrid({ items, selectedId, renderItem, renderDetail, getId, minColPx = 260, gap = 14 }) {
  const ref = useRef(null);
  const [cols, setCols] = useState(1);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => {
      const tracks = getComputedStyle(node).gridTemplateColumns.split(' ').filter(Boolean).length;
      setCols(Math.max(1, tracks));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(node);
    return () => ro.disconnect();
  }, []);

  const selectedIdx = selectedId ? items.findIndex(it => getId(it) === selectedId) : -1;
  const rowOf       = selectedIdx >= 0 ? Math.floor(selectedIdx / cols) : -1;
  const insertAfter = rowOf >= 0 ? Math.min((rowOf + 1) * cols - 1, items.length - 1) : -1;

  return (
    <div
      ref={ref}
      style={{
        display:'grid',
        gridTemplateColumns: `repeat(auto-fill, minmax(${minColPx}px, 1fr))`,
        gap,
      }}
    >
      {items.map((it, i) => (
        <React.Fragment key={getId(it)}>
          {renderItem(it, i)}
          {i === insertAfter && (
            <div style={{gridColumn: '1 / -1'}}>{renderDetail()}</div>
          )}
        </React.Fragment>
      ))}
    </div>
  );
}

// ─── Inline package detail panel ──────────────────────────────────────────────
// Drops down below the package grid for the clicked card. Filters /transactions
// where t.package === pkg.name (case-insensitive). Animated, color-matched,
// click-the-card-again to collapse, or the inline Close button.
function PackageDetailPanel({ pkg, transactions, accent, onClose }) {
  const target = (pkg.name || '').trim().toLowerCase();
  const rows = (transactions || []).filter(t => (t.package || '').trim().toLowerCase() === target);

  const completed = rows.filter(t => ['completed','success.'].includes((t.status||'').toLowerCase()));
  const pending   = rows.filter(t => (t.status||'').toLowerCase() === 'pending');
  const failed    = rows.filter(t => (t.status||'').toLowerCase() === 'failed');
  const revenue   = completed.reduce((s,t) => s + Number(t.amount || 0), 0);
  const credits   = completed.reduce((s,t) => s + Number(t.credits || 0), 0);
  const buyers    = new Set(rows.map(t => t.user_id || t.user_email).filter(Boolean)).size;

  const KPI = ({ label, value, color = '#0f172a' }) => (
    <div style={{padding:'10px 12px', background:'#fff', borderRadius:8, boxShadow:'0 1px 2px rgba(15,23,42,.04)'}}>
      <div style={{fontSize:18, fontWeight:700, color}}>{value}</div>
      <div style={{fontSize:12, fontWeight:700, color:'#64748b', marginTop:3}}>{label}</div>
    </div>
  );

  return (
    <div
      style={{
        marginTop:14,
        background: '#f8fafc',
        border:`1px solid ${accent}33`,
       
        borderRadius:12,
        overflow:'hidden',
        animation:'pkgPanelDown .22s ease-out',
        boxShadow:`0 6px 20px ${accent}1A`,
      }}
    >
      {/* Header */}
      <div style={{padding:'14px 18px', display:'flex', alignItems:'center', justifyContent:'space-between', gap:12, borderBottom:`1px solid ${accent}1F`}}>
        <div style={{display:'flex', alignItems:'center', gap:12, minWidth:0}}>
          <div style={{
            width:40, height:40, borderRadius:10, background: accent,
            display:'flex', alignItems:'center', justifyContent:'center',
            color:'#fff', fontWeight:700, fontSize:14, flexShrink:0,
          }}>
            {(pkg.name || '?').charAt(0).toUpperCase()}
          </div>
          <div style={{minWidth:0}}>
            <div style={{display:'flex', alignItems:'center', gap:8, flexWrap:'wrap'}}>
              <span style={{fontSize:16, fontWeight:700, color:'#0f172a'}}>{pkg.name}</span>
              <span style={{fontSize:12, fontWeight:700, padding:'2px 8px', borderRadius:99, background:`${accent}18`, color:accent}}>
                {pkg._channel === 'whatsapp' ? 'WhatsApp' : 'SMS'}
              </span>
              <span style={{fontSize:12, fontWeight:700, color:'#cbd5e1', letterSpacing:'.07em'}}>{pkg.id}</span>
            </div>
            <div style={{fontSize:12, color:'#64748b', marginTop:2}}>
              {(pkg.credits||0).toLocaleString()} credits · {compactNumber(pkg.price||0)} TZS · {pkg.per_sms ?? pkg.per_conversation ?? '—'} TZS/unit
            </div>
          </div>
        </div>
        <button
          onClick={onClose}
          style={{border:'none', background:'#fff', borderRadius:8, padding:'6px 12px', fontSize:12, fontWeight:600, color:'#475569', cursor:'pointer', boxShadow:'0 1px 2px rgba(15,23,42,.06)'}}
        >Collapse ▴</button>
      </div>

      {/* Body */}
      <div style={{padding:'14px 18px 18px'}}>
        {/* KPI strip */}
        <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fit, minmax(120px, 1fr))', gap:10, marginBottom:14}}>
          <KPI label="Purchases"   value={rows.length.toLocaleString()}      color={accent}/>
          <KPI label="Completed"   value={completed.length.toLocaleString()} color={GREEN}/>
          <KPI label="Pending"     value={pending.length.toLocaleString()}   color={AMBER}/>
          <KPI label="Failed"      value={failed.length.toLocaleString()}    color={RED}/>
          <KPI label="Revenue TZS" value={compactNumber(revenue)}             color={GREEN}/>
          <KPI label="Credits Sold"value={compactNumber(credits)}             color={VIOLET}/>
          <KPI label="Buyers"      value={buyers.toLocaleString()}            color={CYAN}/>
        </div>

        {/* Transactions table */}
        {rows.length === 0 ? (
          <div style={{padding:'30px 20px', textAlign:'center', color:'#64748b', fontSize:13, background:'#fff', borderRadius:10, border:'1px dashed #e2e8f0'}}>
            No purchases found for <strong style={{color:'#475569'}}>{pkg.name}</strong> in the loaded transaction sample.
          </div>
        ) : (
          <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
            <div style={{overflowX:'auto'}}>
              <table className="senda-table" style={{minWidth:760}}>
                <thead>
                  <tr>
                    <th>Txn ID</th><th>User</th><th>Amount</th><th>Credits</th>
                    <th>Method</th><th>Reference</th><th>Status</th><th>Date</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map(t => (
                    <tr key={t.id}>
                      <td style={{fontWeight:600, color:accent, fontSize:12}}>{t.id}</td>
                      <td style={{fontSize:12, color:'#475569', maxWidth:180, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{t.user_email || t.user_id}</td>
                      <td style={{fontWeight:700, color: ['completed','success.'].includes((t.status||'').toLowerCase()) ? GREEN : '#0f172a'}}>{Number(t.amount||0).toLocaleString()}</td>
                      <td style={{fontSize:12}}>{Number(t.credits||0).toLocaleString()}</td>
                      <td><span style={{fontSize:12, background:'#f1f5f9', padding:'2px 8px', borderRadius:6}}>{t.method || '—'}</span></td>
                      <td style={{fontSize:12, color:'#64748b', fontFamily:'ui-monospace,Menlo,monospace', maxWidth:180, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{t.ref || '—'}</td>
                      <td><Badge status={t.status}/></td>
                      <td style={{fontSize:12, color:'#64748b', whiteSpace:'nowrap'}}>{t.date || (t.created_at ? new Date(t.created_at).toLocaleDateString() : '—')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div style={{padding:'10px 16px', borderTop:'1px solid #f1f5f9', fontSize:12, color:'#64748b'}}>
              {rows.length} purchase{rows.length!==1?'s':''} · {completed.length} completed · {pending.length} pending · {failed.length} failed · Revenue {compactNumber(revenue)} TZS
            </div>
          </div>
        )}
      </div>

      <style>{`@keyframes pkgPanelDown {
        from { opacity: 0; transform: translateY(-8px); max-height: 0; }
        to   { opacity: 1; transform: translateY(0);   max-height: 2000px; }
      }`}</style>
    </div>
  );
}

export default PackagesTab;
