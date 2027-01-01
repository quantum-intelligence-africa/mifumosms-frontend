import React, { useState } from 'react';
import { Clock, CreditCard, Gift, RefreshCw, Users, Wallet } from 'lucide-react';
import { AppContext, BRAND, Badge, ErrorState, LoadingState, PagerFooter, RED, SectionHeader, adminFetch, usePagedList } from '../core';

// Shared across the "All Customers" and "Low Balance" panels — direct
// customers and partner/white-label clients are tracked in the same
// tables, so admins need a way to see just one or the other instead of
// everything mixed together. Defaults to "direct" since that's the
// primary audience for credit-related admin review.
const CUSTOMER_TYPE_FILTERS = [
  { id:'direct', label:'Direct' },
  { id:'partner', label:'Partner' },
  { id:'all', label:'All' },
];

function AllBalancesPanel() {
  const { onLogout } = React.useContext(AppContext);
  const [search, setSearch] = useState('');
  const [type, setType] = useState('direct');
  const { rows, loading, error, page, setPage, hasNext, count, pageSize, setPageSize, reload } =
    usePagedList('/api/admin/v1/sms-balances/customers', { search, type }, onLogout);

  return (
    <div>
      <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search customer…" value={search}
          onChange={e=>setSearch(e.target.value)} style={{width:260,height:38,fontSize:13}}/>
        <div style={{display:'flex',gap:4}}>
          {CUSTOMER_TYPE_FILTERS.map(f=>(
            <button key={f.id} className="senda-btn senda-btn-sm" onClick={()=>setType(f.id)}
              style={{background:type===f.id?BRAND:'#f1f5f9',color:type===f.id?'#fff':'#64748b',border:'none'}}>
              {f.label}
            </button>
          ))}
        </div>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={reload}>
          <RefreshCw size={13}/> Refresh
        </button>
        <span style={{fontSize:12,color:'#64748b',marginLeft:'auto'}}>Every tenant with an approved sender ID — no threshold filter.</span>
      </div>
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={reload}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1080}}>
              <thead>
                <tr>
                  <th>Customer</th><th>Type</th><th>Email</th><th>Phone</th><th>Purchased</th><th>Used</th>
                  <th>Remaining</th><th>Sender ID</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.tenant_id}>
                    <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{r.tenant_name}</td>
                    <td><Badge status={r.customer_type === 'partner_client' ? 'partner' : 'user'}/></td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.email || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.phone || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.total_purchased ?? '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.total_used ?? '—'}</td>
                    <td style={{fontSize:12,fontWeight:700,color: r.sms_balance<=50?RED:'#0f172a'}}>{r.sms_balance}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.sender_id || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No customers with an approved sender ID yet.</div>}
          <PagerFooter pageSize={pageSize} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={hasNext} count={count} label="customers"/>
        </div>
      )}
    </div>
  );
}

function LowBalanceCustomersPanel() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [type, setType] = useState('direct');
  const [resending, setResending] = useState(null);
  const [broadcasting, setBroadcasting] = useState(false);
  const { rows, loading, error, page, setPage, hasNext, count, pageSize, setPageSize, summary, reload } =
    usePagedList('/api/admin/v1/low-credit-warning/customers', { search, status: statusFilter, type }, onLogout);

  const resend = async (tenantId) => {
    if (resending) return;
    setResending(tenantId);
    try {
      const res = await adminFetch(`/api/admin/v1/low-credit-warning/customers/${tenantId}/resend`, { method: 'POST', body: '{}' }, onLogout);
      if (res.success) { showToast(res.data?.sent ? 'Low-balance SMS resent.' : 'Notification logged (SMS not sent — check delivery status).', res.data?.sent ? 'success' : 'info'); reload(); }
      else showToast(res.error?.message || 'Failed to resend.', 'error');
    } catch (e) { showToast('Network error while resending.', 'error'); }
    finally { setResending(null); }
  };

  const sendToAll = async () => {
    if (broadcasting || count === 0) return;
    const label = statusFilter==='all' ? 'all' : statusFilter==='low' ? 'the "Still has credits"' : 'the "Used it all"';
    const typeLabel = type==='all' ? '' : ` ${type}`;
    if (!window.confirm(`Send the low-balance SMS to ${label}${typeLabel} ${count} customer${count===1?'':'s'} shown by this filter${search?` matching "${search}"`:''}?\n\nEach customer is notified through their own approved sender ID.`)) return;
    setBroadcasting(true);
    try {
      const res = await adminFetch('/api/admin/v1/low-credit-warning/customers/broadcast', {
        method: 'POST', body: JSON.stringify({ status: statusFilter, type, search }),
      }, onLogout);
      if (res.success) {
        const d = res.data || {};
        showToast(`Sent to ${d.sent ?? 0} of ${d.total ?? 0}${d.skipped_no_phone ? ` — ${d.skipped_no_phone} skipped (no phone)` : ''}${d.failed ? ` — ${d.failed} failed` : ''}.`, 'success');
        reload();
      } else {
        showToast(res.error?.message || 'Failed to send.', 'error');
      }
    } catch (e) { showToast('Network error while sending.', 'error'); }
    finally { setBroadcasting(false); }
  };

  return (
    <div>
      <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search customer…" value={search}
          onChange={e=>setSearch(e.target.value)} style={{width:260,height:38,fontSize:13}}/>
        <div style={{display:'flex',gap:4}}>
          {['all','low','exhausted'].map(f=>(
            <button key={f} className="senda-btn senda-btn-sm" onClick={()=>setStatusFilter(f)}
              style={{background:statusFilter===f?BRAND:'#f1f5f9',color:statusFilter===f?'#fff':'#64748b',border:'none'}}>
              {f==='all'?'All':f==='low'?`Still has credits${summary?.low!=null?` (${summary.low})`:''}`:`Used it all${summary?.exhausted!=null?` (${summary.exhausted})`:''}`}
            </button>
          ))}
        </div>
        <div style={{display:'flex',gap:4}}>
          {CUSTOMER_TYPE_FILTERS.map(f=>(
            <button key={f.id} className="senda-btn senda-btn-sm" onClick={()=>setType(f.id)}
              style={{background:type===f.id?BRAND:'#f1f5f9',color:type===f.id?'#fff':'#64748b',border:'none'}}>
              {f.label}
            </button>
          ))}
        </div>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={reload}>
          <RefreshCw size={13}/> Refresh
        </button>
        <button className="senda-btn senda-btn-sm senda-btn-primary" disabled={broadcasting || count===0}
          onClick={sendToAll} style={{marginLeft:'auto',opacity:(broadcasting||count===0)?0.6:1}}>
          {broadcasting ? 'Sending…' : `Send to All (${count})`}
        </button>
      </div>
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={reload}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1220}}>
              <thead>
                <tr>
                  <th>Customer</th><th>Type</th><th>Email</th><th>Phone</th><th>Purchased</th><th>Used</th>
                  <th>Remaining</th><th>Status</th><th>Threshold</th><th>Sender ID</th><th>Last Notified</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.tenant_id}>
                    <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{r.tenant_name}</td>
                    <td><Badge status={r.customer_type === 'partner_client' ? 'partner' : 'user'}/></td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.email || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.phone || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.total_purchased ?? '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.total_used ?? '—'}</td>
                    <td style={{fontSize:12,fontWeight:700,color:RED}}>{r.sms_balance}</td>
                    <td>
                      <span style={{fontSize:12,fontWeight:600,padding:'2px 8px',borderRadius:6,
                        background:r.status==='exhausted'?'#fef2f2':'#fffbeb',
                        color:r.status==='exhausted'?RED:'#b45309'}}>
                        {r.status==='exhausted'?'Used it all':'Still has credits'}
                      </span>
                    </td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.threshold}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.sender_id || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.last_notified_at ? new Date(r.last_notified_at).toLocaleString() : 'never'}</td>
                    <td>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={resending===r.tenant_id}
                        onClick={()=>resend(r.tenant_id)} style={{fontSize:12}}>
                        {resending===r.tenant_id ? 'Sending…' : 'Resend'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No customers at or below the low-balance threshold.</div>}
          <PagerFooter pageSize={pageSize} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={hasNext} count={count} label="customers"/>
        </div>
      )}
    </div>
  );
}

const FREE_CREDIT_SOURCES = [
  { id:'all', label:'All' },
  { id:'purchase_backed', label:'✓ Purchase-backed' },
  { id:'legacy', label:'Legacy (approval-only)' },
];

function FreeCreditExpiryCustomersPanel() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const [status, setStatus] = useState('all');
  const [source, setSource] = useState('all');
  const [search, setSearch] = useState('');
  const [resending, setResending] = useState(null);
  const [syncing, setSyncing] = useState(false);
  const { rows, loading, error, page, setPage, hasNext, count, pageSize, setPageSize, summary, reload } =
    usePagedList('/api/admin/v1/free-credit-expiry/customers', { search, status, source }, onLogout);

  const resend = async (grantId, type) => {
    const key = `${grantId}:${type}`;
    if (resending) return;
    setResending(key);
    try {
      const res = await adminFetch(`/api/admin/v1/free-credit-expiry/customers/${grantId}/resend`, {
        method: 'POST', body: JSON.stringify({ type }),
      }, onLogout);
      if (res.success) { showToast(res.data?.sent ? 'Notice resent.' : 'Notification logged (SMS not sent — check delivery status).', res.data?.sent ? 'success' : 'info'); reload(); }
      else showToast(res.error?.message || 'Failed to resend.', 'error');
    } catch (e) { showToast('Network error while resending.', 'error'); }
    finally { setResending(null); }
  };

  const revoke = async (grantId, tenantName, remaining) => {
    const key = `${grantId}:revoke`;
    if (resending) return;
    if (!window.confirm(`Take back the free credits from "${tenantName}" now?\n\nThis deducts the remaining ${remaining} free credits from their SMS balance immediately, instead of waiting for the natural expiry date.`)) return;
    setResending(key);
    try {
      const res = await adminFetch(`/api/admin/v1/free-credit-expiry/customers/${grantId}/revoke`, { method: 'POST', body: '{}' }, onLogout);
      if (res.success) { showToast(res.message || `Took back ${res.data?.deducted ?? 0} credits.`, 'success'); reload(); }
      else showToast(res.error?.message || 'Failed to take back credits.', 'error');
    } catch (e) { showToast('Network error while taking back credits.', 'error'); }
    finally { setResending(null); }
  };

  const sync = async () => {
    if (syncing) return;
    setSyncing(true);
    try {
      const res = await adminFetch('/api/admin/v1/free-credit-expiry/customers/sync', { method: 'POST', body: '{}' }, onLogout);
      if (res.success) { showToast(res.message || 'Synced.', 'success'); reload(); }
      else showToast(res.error?.message || 'Failed to sync.', 'error');
    } catch (e) { showToast('Network error while syncing.', 'error'); }
    finally { setSyncing(false); }
  };

  return (
    <div>
      <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search customer…" value={search}
          onChange={e=>setSearch(e.target.value)} style={{width:260,height:38,fontSize:13}}/>
        <div style={{display:'flex',gap:4}}>
          {['all','active','expiring_soon','exhausted','expired'].map(f=>(
            <button key={f} className="senda-btn senda-btn-sm" onClick={()=>setStatus(f)}
              style={{background:status===f?BRAND:'#f1f5f9',color:status===f?'#fff':'#64748b',border:'none'}}>
              {f==='all'?'All':f==='expiring_soon'?'Expiring Soon':f.charAt(0).toUpperCase()+f.slice(1)}
            </button>
          ))}
        </div>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={reload}>
          <RefreshCw size={13}/> Refresh
        </button>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={syncing} onClick={sync}
          style={{marginLeft:'auto',opacity:syncing?0.6:1}} title="Historical reconciliation only — backfills a tracking row for customers who already received the bonus under the OLD approval-only rule, before the purchase requirement existed. It does not grant new bonuses and ignores the purchase requirement, by design.">
          {syncing ? 'Syncing…' : 'Sync legacy grants'}
        </button>
      </div>
      <div style={{display:'flex',gap:4,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <span style={{fontSize:12,color:'#64748b',fontWeight:700,marginRight:2}}>SOURCE</span>
        {FREE_CREDIT_SOURCES.map(f=>(
          <button key={f.id} className="senda-btn senda-btn-sm" onClick={()=>setSource(f.id)}
            style={{background:source===f.id?(f.id==='purchase_backed'?'#16a34a':BRAND):'#f1f5f9',color:source===f.id?'#fff':'#64748b',border:'none'}}>
            {f.label}
          </button>
        ))}
      </div>
      {summary && (
        <div style={{display:'flex',gap:16,marginBottom:14,flexWrap:'wrap'}}>
          <div className="senda-card" style={{padding:'10px 16px'}}>
            <div style={{fontSize:12,color:'#64748b'}}>Total granted</div>
            <div style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>{summary.total}</div>
          </div>
          <div className="senda-card" style={{padding:'10px 16px'}} title="Grants proven by a real, paid, completed purchase — the current rule.">
            <div style={{fontSize:12,color:'#16a34a'}}>✓ Purchase-backed</div>
            <div style={{fontSize:18,fontWeight:700,color:'#16a34a'}}>{summary.purchase_backed ?? 0} <span style={{fontSize:12,fontWeight:400,color:'#64748b'}}>of {summary.total}</span></div>
          </div>
          {!!(summary.legacy_approval_only) && (
            <div className="senda-card" style={{padding:'10px 16px'}} title="Created before the purchase requirement existed — no purchase to show.">
              <div style={{fontSize:12,color:'#64748b'}}>Legacy (approval-only)</div>
              <div style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>{summary.legacy_approval_only}</div>
            </div>
          )}
          <div className="senda-card" style={{padding:'10px 16px'}}>
            <div style={{fontSize:12,color:'#64748b'}}>Have used some free credits</div>
            <div style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>{summary.used_any} <span style={{fontSize:12,fontWeight:400,color:'#64748b'}}>of {summary.total}</span></div>
          </div>
          <div className="senda-card" style={{padding:'10px 16px'}}>
            <div style={{fontSize:12,color:'#64748b'}}>Total free credits used</div>
            <div style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>{summary.total_credits_used}</div>
          </div>
        </div>
      )}
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={reload}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1480}}>
              <thead>
                <tr>
                  <th>Customer</th><th>Email</th><th>Free Credits Left</th><th>Used</th><th>SMS Used</th><th>SMS Balance</th><th>Sender ID</th>
                  <th>Triggered by</th><th>Granted</th><th>Expires</th><th>Status</th><th></th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.grant_id}>
                    <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{r.tenant_name}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.email || '—'}</td>
                    <td style={{fontSize:12,fontWeight:700,color:'#0f172a'}}>{r.free_credits_remaining}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.free_credits_used} / {r.free_credits_initial}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.sms_used}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.sms_balance}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.sender_id || '—'}</td>
                    <td style={{fontSize:12,whiteSpace:'nowrap'}}>
                      {r.triggering_purchase ? (
                        <span style={{color:'#16a34a',fontWeight:600}} title={`Invoice ${r.triggering_purchase.invoice_number} — ${r.triggering_purchase.credits} credits for TZS ${r.triggering_purchase.amount.toLocaleString()}, completed ${r.triggering_purchase.completed_at ? new Date(r.triggering_purchase.completed_at).toLocaleString() : '—'}`}>
                          ✓ {r.triggering_purchase.credits} credits · TZS {r.triggering_purchase.amount.toLocaleString()}
                        </span>
                      ) : (
                        <span style={{color:'#64748b'}} title="No linked purchase — this grant predates the purchase requirement (created by the one-time backfill under the old approval-only rule).">
                          Legacy (approval-only)
                        </span>
                      )}
                    </td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.granted_at ? new Date(r.granted_at).toLocaleDateString() : '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.expires_at ? new Date(r.expires_at).toLocaleDateString() : '—'}</td>
                    <td><Badge status={r.status}/></td>
                    <td style={{whiteSpace:'nowrap'}}>
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!!resending}
                        onClick={()=>resend(r.grant_id, 'warning')} style={{fontSize:12}}>
                        {resending===`${r.grant_id}:warning` ? '…' : 'Resend warning'}
                      </button>
                      {' '}
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!!resending || r.status !== 'expired'}
                        onClick={()=>resend(r.grant_id, 'expired')} style={{fontSize:12, opacity: r.status !== 'expired' ? 0.5 : 1}}
                        title={r.status !== 'expired' ? 'Only available once this grant has expired.' : undefined}>
                        {resending===`${r.grant_id}:expired` ? '…' : 'Resend expired'}
                      </button>
                      {' '}
                      <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!!resending || r.status === 'expired'}
                        onClick={()=>revoke(r.grant_id, r.tenant_name, r.free_credits_remaining)}
                        style={{fontSize:12, color:RED, opacity: r.status === 'expired' ? 0.5 : 1}}
                        title={r.status === 'expired' ? 'Already expired — nothing left to take back.' : 'Deduct the remaining free credits now, before the natural expiry date.'}>
                        {resending===`${r.grant_id}:revoke` ? '…' : 'Take back'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No customers match this filter. If you expect direct customers here, try "Sync missing grants" above.</div>}
          <PagerFooter pageSize={pageSize} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={hasNext} count={count} label="grants"/>
        </div>
      )}
    </div>
  );
}

// Reuses the existing system-wide outbound SMS audit log (same source as the
// "System SMS Log" page), scoped to the three credit-alert categories this
// tab cares about — the endpoint only filters by one category at a time.
const CREDIT_ALERT_CATEGORIES = [
  { value: 'low_credit_warning', label: 'Low balance warning' },
  { value: 'free_credit_expiry_warning', label: 'Free credit expiring soon' },
  { value: 'free_credit_expired', label: 'Free credit expired' },
];

function SmsAlertsHistoryPanel() {
  const { onLogout } = React.useContext(AppContext);
  const [category, setCategory] = useState(CREDIT_ALERT_CATEGORIES[0].value);
  const [status, setStatus] = useState('');
  const params = { category };
  if (status) params.status = status;
  const { rows, loading, error, page, setPage, hasNext, count, pageSize, setPageSize, reload } =
    usePagedList('/api/admin/v1/system-sms-logs', params, onLogout);

  return (
    <div>
      <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <select className="senda-input" value={category} onChange={e=>setCategory(e.target.value)} style={{height:38,fontSize:13,width:220}}>
          {CREDIT_ALERT_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
        <select className="senda-input" value={status} onChange={e=>setStatus(e.target.value)} style={{height:38,fontSize:13,width:160}}>
          <option value="">All statuses</option>
          <option value="sent">Sent</option>
          <option value="failed">Failed</option>
        </select>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={reload}>
          <RefreshCw size={13}/> Refresh
        </button>
      </div>
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={reload}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:900}}>
              <thead>
                <tr>
                  <th>Customer</th><th>Recipient</th><th>Sender ID</th>
                  <th>Status</th><th>Error</th><th>Date</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.id}>
                    <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{r.tenant_name || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.recipient_phone || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.sender_id_used || '—'}</td>
                    <td><Badge status={r.status}/></td>
                    <td style={{fontSize:12,color:RED,maxWidth:220,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{r.error_message || ''}</td>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{r.created_at ? new Date(r.created_at).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No notifications logged yet.</div>}
          <PagerFooter pageSize={pageSize} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={hasNext} count={count} label="notifications"/>
        </div>
      )}
    </div>
  );
}

function PendingPaymentCustomersPanel() {
  const { onLogout } = React.useContext(AppContext);
  const [search, setSearch] = useState('');
  const { rows, loading, error, page, setPage, hasNext, count, pageSize, setPageSize, reload } =
    usePagedList('/api/admin/v1/pending-payment-reminder/customers', { search }, onLogout);

  return (
    <div>
      <p style={{fontSize:12,color:'#64748b',margin:'0 0 14px',lineHeight:1.5}}>
        Customers who were actually sent the "complete your payment" SMS reminder for a still-pending
        order, within the configured max-age window — not every unpaid order, just the ones nagged so far.
      </p>
      <div style={{display:'flex',gap:10,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search customer…" value={search}
          onChange={e=>setSearch(e.target.value)} style={{width:260,height:38,fontSize:13}}/>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={reload}>
          <RefreshCw size={13}/> Refresh
        </button>
      </div>
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={reload}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:1100}}>
              <thead>
                <tr>
                  <th>Customer</th><th>Email</th><th>Phone</th><th>Order</th><th>Amount</th>
                  <th>Credits</th><th>Order age</th><th>Reminder sent</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.transaction_id}>
                    <td style={{fontSize:12,fontWeight:600,color:'#0f172a'}}>{r.buyer_name || r.tenant_name}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.buyer_email || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.buyer_phone || '—'}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.invoice_number}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>TZS {Number(r.amount).toLocaleString()}</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.credits ?? '—'} <span style={{color:'#cbd5e1'}}>{r.purchase_type}</span></td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.age_hours}h</td>
                    <td style={{fontSize:12,color:'#64748b'}}>{r.last_reminder_sms_at ? new Date(r.last_reminder_sms_at).toLocaleString() : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {rows.length === 0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No reminders sent yet within the current max-age window.</div>}
          <PagerFooter pageSize={pageSize} setPageSize={setPageSize} page={page} setPage={setPage} hasNext={hasNext} count={count} label="customers"/>
        </div>
      )}
    </div>
  );
}

export function CreditAlertsTab() {
  const [sub, setSub] = useState('all_balances');
  const tabs = [
    { id:'all_balances', label:'All Customers', Icon:Users },
    { id:'low_balance', label:'Low Balance', Icon:Wallet },
    { id:'free_credit',  label:'Free Credit Expiry', Icon:Gift },
    { id:'pending_payment', label:'Pending Payments', Icon:CreditCard },
    { id:'history',      label:'Notification History', Icon:Clock },
  ];
  return (
    <div className="senda-fade-in">
      <SectionHeader title="Credit Alerts" subtitle="Low-balance and free-credit-expiry notifications."/>
      <div style={{display:'flex',gap:4,marginBottom:16,flexWrap:'wrap'}}>
        {tabs.map(t => (
          <button key={t.id} className="senda-btn senda-btn-sm" onClick={()=>setSub(t.id)}
            style={{background:sub===t.id?BRAND:'#f1f5f9',color:sub===t.id?'#fff':'#64748b',border:'none',display:'flex',alignItems:'center',gap:6}}>
            <t.Icon size={13}/> {t.label}
          </button>
        ))}
      </div>
      {sub === 'all_balances' && <AllBalancesPanel/>}
      {sub === 'low_balance' && <LowBalanceCustomersPanel/>}
      {sub === 'free_credit' && <FreeCreditExpiryCustomersPanel/>}
      {sub === 'pending_payment' && <PendingPaymentCustomersPanel/>}
      {sub === 'history' && <SmsAlertsHistoryPanel/>}
    </div>
  );
}

export default CreditAlertsTab;
