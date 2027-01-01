import React, { useContext, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { AppContext, ErrorState, Facts, fmtDate, LoadingState, PageHead, PagerFooter, SidePanel, useSettled, usePagedList, useUrlFilters } from '../core';
import { Choice, RangePicker, rangeDates } from '../shared/money';

const DEFAULTS = { q: '', action: '', range: 'all', from: '', to: '' };
const KNOWN = {
  'payment.sender_id.verify': 'Sender ID payment checked', 'payment.approve': 'Payment approved', 'payment.refund': 'Payment refunded',
  'kyc.document.viewed': 'KYC document opened', 'kyc.document.downloaded': 'KYC document downloaded', 'feature.override': 'Feature access changed', 'plan.assign': 'Plan assigned', 'plan.update': 'Plan changed', 'plan.remove': 'Plan removed',
  'plan.suspend': 'Plan suspended', 'plan.reactivate': 'Plan reactivated', 'callcenter.assign': 'Call center plan assigned',
  'callcenter.cancel': 'Call center plan cancelled', 'callcenter.agent_temporary_passwords': 'Agent passwords issued',
};
/** 'plan.assign' as words. An action that has no words yet is still readable. */
export const actionName = (a) => KNOWN[a] || a.replace(/^tenant\./, '').replace(/[._]/g, ' ').replace(/^./, (c) => c.toUpperCase());
const plain = (v) => (v == null ? '' : typeof v === 'object' ? Object.entries(v).map(([k, x]) => `${k.replace(/_/g, ' ')}: ${typeof x === 'object' ? JSON.stringify(x) : x}`).join('\n') : v === true ? 'On' : v === false ? 'Off' : String(v));

export function AuditLogTab() {
  const { onLogout } = useContext(AppContext);
  const [f, setF] = useUrlFilters(DEFAULTS);
  const [text, setText] = useState(f.q);
  const q = useSettled(text.trim());
  useEffect(() => { if (q !== f.q) setF({ q }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [q]);
  const [open, setOpen] = useState(null);
  const [from, to] = rangeDates(f.range, f.from, f.to);
  const list = usePagedList('/api/admin/v1/audit-log', { ...(f.q && { search: f.q }), ...(f.action && { action: f.action }), ...(from && { date_from: from }), ...(to && { date_to: to }) }, onLogout);
  const keep = { whiteSpace: 'pre-wrap' };

  return (
    <div>
      <PageHead><button type="button" className="senda-btn senda-btn-ghost" disabled={list.loading} onClick={list.reload}><RefreshCw size={14}/>Refresh</button></PageHead>
      <div className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Staff, customer or item" aria-label="Search changes"/></label>
          <RangePicker filters={f} setFilters={setF}/>
          <Choice label="All actions" value={f.action} onChange={(action) => setF({ action })} options={(list.summary?.actions || []).map((a) => [a, actionName(a)])}/>
        </div>
        {list.error ? <ErrorState message={list.error} onRetry={list.reload}/> : list.loading && !list.rows.length ? <LoadingState/> : !list.rows.length ? (
          <div className="sa-empty">{f.q || f.action || f.range !== 'all' ? 'No change matches these filters.' : 'No change recorded yet.'}</div>
        ) : (
          <div className={`senda-table-wrap${list.loading ? ' sa-busy' : ''}`}>
            <table className="senda-table cards">
              <thead><tr><th>Date</th><th>Staff</th><th>Action</th><th>Item</th><th>Customer</th><th aria-label="Actions"/></tr></thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Date" className="nw">{fmtDate(r.created_at)}</td>
                    <td data-label="Staff" className="clip">{r.actor}</td>
                    <td data-label="Action">{actionName(r.action)}</td>
                    <td data-label="Item" className="clip" title={r.target}>{r.target || '—'}</td>
                    <td data-label="Customer" className="clip">{r.tenant}</td>
                    <td className="n"><button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setOpen(r)}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PagerFooter {...list} label="changes"/>
      </div>
      {open && (
        <SidePanel title={actionName(open.action)} onClose={() => setOpen(null)}>
          <Facts items={[
            ['Date', fmtDate(open.created_at)], ['Staff', open.actor], ['Customer', open.tenant], ['Item', open.target], ['Reason', open.reason],
            ['Before', plain(open.before) && <span key="b" style={keep}>{plain(open.before)}</span>], ['After', plain(open.after) && <span key="a" style={keep}>{plain(open.after)}</span>],
          ]}/>
        </SidePanel>
      )}
    </div>
  );
}

export default AuditLogTab;
