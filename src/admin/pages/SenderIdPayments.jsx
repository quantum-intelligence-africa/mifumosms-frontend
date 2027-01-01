import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Download, RefreshCw, Search } from 'lucide-react';
import {
  adminFetch, AppContext, Badge, ErrorState, errorText, Facts, fmtDate, fmtTzs, LoadingState, PageHead, PagerFooter, saveFile, SidePanel, SortHead, StatTiles,
  useSettled, usePagedList, useUrlFilters,
} from '../core';
import { Choice, PaymentStatus, RangePicker, rangeDates } from '../shared/money';

const API = '/api/admin/v1/sender-id-payments';
const DEFAULTS = { q: '', status: '', range: 'all', from: '', to: '', sort: 'date', order: 'desc', payment: '' };

/** One payment: what it was for, what happened to it, and the request it belongs to. */
function PaymentPanel({ id, onClose, onChanged }) {
  const { onLogout, showToast, setActive } = useContext(AppContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const shown = useRef(id);
  shown.current = id;

  const load = useCallback(() => {
    setData(null); setError('');
    adminFetch(`${API}/${encodeURIComponent(id)}`, {}, onLogout).then((res) => {
      if (shown.current !== id) return;
      if (res.success) setData(res.data); else setError(errorText(res.error));
    }).catch((e) => setError(e.message));
  }, [id, onLogout]);
  useEffect(load, [load]);

  const verify = async () => {
    setBusy(true);
    try {
      const res = await adminFetch(`${API}/${encodeURIComponent(id)}/verify`, { method: 'POST' }, onLogout);
      if (res.success) { if (shown.current === id) setData(res.data); showToast(res.message, res.data.status === 'completed' ? 'success' : 'info'); onChanged(); }
      else showToast(errorText(res.error), 'error');
    } catch { showToast('The payment could not be checked. Nothing was changed.', 'error'); }
    finally { setBusy(false); }
  };
  const save = () => saveFile(`${API}/export?id=${encodeURIComponent(id)}`, `sender-id-payment-${data.reference}.csv`).catch((e) => showToast(e.message, 'error'));

  return (
    <SidePanel title={data ? data.reference : 'Payment'} onClose={onClose} footer={data && (
      <>
        {data.can_verify && <button type="button" className="senda-btn senda-btn-primary" disabled={busy} onClick={verify}>{busy ? 'Asking the gateway…' : 'Verify payment'}</button>}
        {data.request && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => setActive('senderids', `?request=${data.request.id}`)}>View sender ID request</button>}
        <button type="button" className="senda-btn senda-btn-ghost" onClick={save}><Download size={14}/>Export</button>
      </>
    )}>
      {error ? <ErrorState message={error} onRetry={load}/> : !data ? <LoadingState/> : (
        <>
          <Facts items={[
            ['Status', <PaymentStatus key="s" status={data.status}/>],
            ['Amount', fmtTzs(data.amount)],
            ['Sender ID', data.sender_id],
            ['Customer', data.customer],
            ['Paid by', data.payer],
            ['Email', data.customer_email],
            ['Method', data.method],
            ['Gateway status', data.gateway_status],
            ['Started', fmtDate(data.created_at)],
            ['Paid', data.paid_at && fmtDate(data.paid_at)],
          ]}/>
          {data.status === 'completed' && data.request?.status === 'pending' && <p className="sa-warn" style={{ marginTop: 12 }}>Paid. The sender ID still has to be reviewed.</p>}
          <h3>Sender ID request</h3>
          {data.request ? (
            <Facts items={[
              ['Reference', <button key="r" type="button" className="sa-link" onClick={() => setActive('senderids', `?request=${data.request.id}`)}>{data.request.reference}</button>],
              ['Status', <Badge key="b" status={data.request.status}/>],
              ['Requested', fmtDate(data.request.created_at)],
              ['Reviewed', data.request.reviewed_at && fmtDate(data.request.reviewed_at)],
            ]}/>
          ) : <p className="sa-note">The request was deleted. The payment is kept.</p>}
          <h3>History</h3>
          <ol className="sa-steps">
            {data.history.map((h, i) => <li key={i}><b style={{ fontWeight: 600 }}>{h.what}</b><div className="sa-note">{[fmtDate(h.at), h.detail, h.by].filter(Boolean).join(' · ')}</div></li>)}
          </ol>
          {data.other_payments.length > 0 && (
            <>
              <h3>Other payments of this customer</h3>
              <ul className="sa-list" style={{ margin: '0 -12px' }}>
                {data.other_payments.map((o) => (
                  <li key={o.id}><div><b style={{ fontWeight: 600 }}>{o.sender_id}</b><div className="sa-note">{fmtDate(o.created_at)}</div></div><div className="end">{fmtTzs(o.amount)}<div><PaymentStatus status={o.status}/></div></div></li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </SidePanel>
  );
}

export function SenderIdPaymentsTab() {
  const { onLogout, showToast, setActive } = useContext(AppContext);
  const [f, setF] = useUrlFilters(DEFAULTS);
  const [text, setText] = useState(f.q);
  const q = useSettled(text.trim());
  useEffect(() => { if (q !== f.q) setF({ q }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [q]);

  const [from, to] = rangeDates(f.range, f.from, f.to);
  const params = { sort: f.sort, order: f.order, ...(f.q && { search: f.q }), ...(f.status && { status: f.status }), ...(from && { date_from: from }), ...(to && { date_to: to }) };
  const list = usePagedList(API, params, onLogout);
  const s = list.summary;
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try { await saveFile(`${API}/export?${new URLSearchParams(params)}`, 'senda-sender-id-payments.csv'); } catch (e) { showToast(e.message, 'error'); }
    setSaving(false);
  };
  const pick = (status) => setF({ status: f.status === status ? '' : status });
  const num = (n) => (s ? (n || 0).toLocaleString() : '—');
  const filtered = f.q || f.status || f.range !== 'all';

  return (
    <div>
      <PageHead>
        <button type="button" className="senda-btn senda-btn-ghost" disabled={saving || !list.count} onClick={save}><Download size={14}/>{saving ? 'Preparing…' : 'Export'}</button>
        <button type="button" className="senda-btn senda-btn-ghost" disabled={list.loading} onClick={list.reload}><RefreshCw size={14}/>Refresh</button>
      </PageHead>
      <StatTiles items={[
        { label: 'Total payments', value: num(s?.total), onClick: () => setF({ status: '' }), selected: !f.status },
        { label: 'Amount received', value: s ? fmtTzs(s.amount_received) : '—', hint: s ? `${s.completed.toLocaleString()} paid` : undefined, onClick: () => pick('completed'), selected: f.status === 'completed' },
        { label: 'Pending verification', value: num(s?.pending), hint: s?.pending ? fmtTzs(s.amount_pending) : undefined, onClick: () => pick('pending'), selected: f.status === 'pending' },
        { label: 'Failed', value: num(s?.failed), onClick: () => pick('failed'), selected: f.status === 'failed' },
      ]}/>
      <div className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Customer, sender ID or reference" aria-label="Search payments"/></label>
          <RangePicker filters={f} setFilters={setF}/>
          <Choice label="All statuses" value={f.status} onChange={(status) => setF({ status })} options={[['completed', 'Completed'], ['pending', 'Pending'], ['failed', 'Failed']]}/>
          {filtered && <button type="button" className="senda-btn senda-btn-sm" onClick={() => { setText(''); setF({ q: '', status: '', range: 'all', from: '', to: '' }); }}>Clear</button>}
        </div>
        {list.error ? <ErrorState message={list.error} onRetry={list.reload}/> : list.loading && !list.rows.length ? <LoadingState/> : !list.rows.length ? (
          <div className="sa-empty">{filtered ? 'No payment matches these filters.' : 'No sender ID payment yet.'}</div>
        ) : (
          <div className={`senda-table-wrap${list.loading ? ' sa-busy' : ''}`}>
            <table className="senda-table cards">
              <thead><tr>
                <th>Payment reference</th><SortHead id="customer" label="Customer" filters={f} setFilters={setF}/><SortHead id="sender_id" label="Sender ID" filters={f} setFilters={setF}/>
                <th>Request</th><SortHead id="amount" label="Amount" filters={f} setFilters={setF} className="n"/><th>Method</th><th>Status</th><SortHead id="date" label="Date" filters={f} setFilters={setF}/><th aria-label="Actions"/>
              </tr></thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id}>
                    <td data-label="Payment" className="clip"><button type="button" className="sa-link" onClick={() => setF({ payment: r.id })}>{r.reference}</button></td>
                    <td data-label="Customer" className="clip" title={r.customer}>{r.customer}</td>
                    <td data-label="Sender ID" style={{ fontWeight: 600 }}>{r.sender_id}</td>
                    <td data-label="Request" className="nw">{r.request_id ? <button type="button" className="sa-link" onClick={() => setActive('senderids', `?request=${r.request_id}`)}>{r.request_reference}</button> : 'Deleted'}</td>
                    <td data-label="Amount" className="n nw">{fmtTzs(r.amount)}</td>
                    <td data-label="Method">{r.method}</td>
                    <td data-label="Status"><PaymentStatus status={r.status}/></td>
                    <td data-label="Date" className="nw">{fmtDate(r.paid_at || r.created_at)}</td>
                    <td className="n"><button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" aria-label={`View payment ${r.reference}`} onClick={() => setF({ payment: r.id })}>View</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PagerFooter {...list} label="payments"/>
      </div>
      {f.payment && <PaymentPanel id={f.payment} onClose={() => setF({ payment: '' })} onChanged={list.reload}/>}
    </div>
  );
}

export default SenderIdPaymentsTab;
