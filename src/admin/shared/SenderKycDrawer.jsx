import React, { useEffect, useState } from 'react';
import { AppContext, BRAND, Badge, ErrorState, Facts, fmtDate, fmtTzs, LoadingState, RED, SidePanel, SENDER_ACTION_META, STATUS_META, adminFetch } from '../core';
import { PaymentStatus } from './money';

// Every status a sender ID can be moved to. The backend allows any status to follow
// any other (review is not linear: KYC lands late, rejections get reopened), so the
// drawer offers all of them bar the one the sender is already on.
const SENDER_STATUSES = ['pending', 'processing', 'approved', 'await_payment', 'require_changes', 'rejected'];

// Mirrors senda_admin VALID_TRANSITIONS on the backend (PATCH /sender-ids/<id>/status).
// 'active' and 'cancelled' are listed as sources only — a sender can be moved out of
// them, but the portal doesn't offer them as targets.
const SENDER_TRANSITIONS = Object.fromEntries(
  [...SENDER_STATUSES, 'active', 'cancelled'].map(
    from => [from, SENDER_STATUSES.filter(to => to !== from)]
  )
);

// Reusable right-side drawer showing a sender ID's KYC documents + rejection reason,
// and — when `onProcess` is supplied — an action footer to accept / reject / change
// the status. `detail` is { row, data, loading, error } or null.
// `onProcess(spec, { notes, invoice_no, notify })` PATCHes the status; returns { ok }.
export function SenderKycDrawer({ detail, onClose, onProcess, processing }) {
  const { onLogout, setActive } = React.useContext(AppContext);
  const [action, setAction]   = useState(null); // chosen target status (spec key) or null
  const [notes, setNotes]     = useState('');
  const [invoice, setInvoice] = useState('');
  const [notify, setNotify]   = useState(true);
  const [providerId, setProviderId] = useState('');
  const [providers, setProviders]   = useState([]);
  // Reset the action panel whenever a different sender ID is opened; preselect the
  // sender's currently-assigned provider (from the detail payload) if there is one.
  const rowId = detail?.row?.id;
  const assignedProviderId = detail?.data?.provider_id || '';
  useEffect(() => {
    setAction(null); setNotes(''); setInvoice(''); setNotify(true);
    setProviderId(assignedProviderId);
  }, [rowId, assignedProviderId]);
  // Lazy-load the global provider list the first time an approval is started.
  useEffect(() => {
    if (action === 'approved' && providers.length === 0) {
      adminFetch('/sms-providers', {}, onLogout)
        .then(res => { if (res.success) setProviders(res.data || []); })
        .catch(() => {});
    }
  }, [action, providers.length, onLogout]);
  if (!detail) return null;
  const isImage = (n) => /\.(png|jpe?g|gif|webp|bmp)$/i.test(n || '');
  const curr    = detail.row.status;
  const allowed = SENDER_TRANSITIONS[curr] || [];
  const actions = onProcess && (
    <div style={{width:'100%'}}>
            <div style={{fontSize:12,fontWeight:600,color:'#64748b',marginBottom:8}}>Process this sender ID</div>
            {allowed.length === 0 ? (
              <div style={{fontSize:12,color:'#64748b'}}>
                No further actions available for “{STATUS_META[curr]?.label || curr || '—'}”.
              </div>
            ) : !action ? (
              <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>
                {allowed.map(a => {
                  const m = SENDER_ACTION_META[a];
                  if (!m) return null;
                  return (
                    <button key={a} type="button" className={`senda-btn ${a==='approved'?'senda-btn-primary':'senda-btn-ghost'}`}
                      style={a==='rejected'?{color:RED}:undefined} onClick={()=>setAction(a)} disabled={processing}>
                      {m.label}
                    </button>
                  );
                })}
              </div>
            ) : (() => {
              const m = SENDER_ACTION_META[action];
              // A provider is the only hard requirement (approval registers the name
              // with it and sends the approval SMS from it). Notes and the invoice
              // number are offered on every action but never block the move.
              const needsProvider = action === 'approved';
              const notePlaceholder = {
                rejected:        'Reason for rejection — shown to the customer (optional)…',
                require_changes: 'What the applicant must change — shown to the customer (optional)…',
                processing:      'Where this request stands, e.g. “Submitted to Beem, awaiting provider approval” (optional)…',
              }[action] || 'Internal note about this change (optional)…';
              const canSubmit     = !processing && (!needsProvider || providerId);
              return (
                <div style={{display:'flex',flexDirection:'column',gap:10}}>
                  <div style={{fontSize:13,color:'#0f172a'}}>
                    Set <b>{detail.row.name}</b> to <b style={{color:m.color}}>{m.label}</b>
                  </div>
                  <textarea value={notes} onChange={e=>setNotes(e.target.value)} rows={3}
                    placeholder={notePlaceholder}
                    className="senda-input" style={{fontSize:13,resize:'vertical',padding:'8px 10px'}}/>
                  {action === 'await_payment' && (
                    <input value={invoice} onChange={e=>setInvoice(e.target.value)}
                      placeholder="Invoice number (optional)…" className="senda-input" style={{height:32,fontSize:13}}/>
                  )}
                  {needsProvider && (
                    <div style={{display:'flex',flexDirection:'column',gap:4}}>
                      <label style={{fontSize:12,fontWeight:600,color:'#475569'}}>SMS provider to assign <span style={{color:RED}}>*</span></label>
                      <select value={providerId} onChange={e=>setProviderId(e.target.value)}
                        className="senda-input" style={{height:32,fontSize:13,cursor:'pointer'}}>
                        <option value="">Select a provider…</option>
                        {providers.filter(p=>p.id).map(p => <option key={p.id} value={p.id}>{p.name}{p.is_default ? ' · default' : ''}</option>)}
                      </select>
                      {providers.length === 0 && <span style={{fontSize:12,color:'#64748b'}}>Loading providers…</span>}
                      <span style={{fontSize:12,color:'#64748b'}}>The sender registers with this gateway; the approval SMS goes out from it.</span>
                    </div>
                  )}
                  {action === 'approved' && (
                    <label style={{display:'flex',alignItems:'flex-start',gap:8,fontSize:12,color:'#475569',cursor:'pointer',lineHeight:1.4}}>
                      <input type="checkbox" checked={notify} onChange={e=>setNotify(e.target.checked)} style={{marginTop:2}}/>
                      <span>Send approval SMS &amp; add bonus credits. Uncheck for a silent re-approval (e.g. a sender auto-rejected by the Beem sync).</span>
                    </label>
                  )}
                  <div style={{display:'flex',gap:8}}>
                    <button disabled={!canSubmit}
                      onClick={async () => {
                        const opts = {};
                        if (notes.trim())   opts.notes = notes.trim();
                        if (invoice.trim()) opts.invoice_no = invoice.trim();
                        if (needsProvider)  opts.provider_id = providerId;
                        if (action === 'approved') opts.notify = notify;
                        const r = await onProcess(action, opts);
                        if (r?.ok) { setAction(null); setNotes(''); setInvoice(''); setNotify(true); }
                      }}
                      style={{display:'flex',alignItems:'center',gap:6,height:32,padding:'0 12px',borderRadius:6,border:'none',
                        cursor:canSubmit?'pointer':'default',fontSize:13,fontWeight:600,background:m.color,color:'#fff',opacity:canSubmit?1:.5}}>
                      {processing ? 'Working…' : <>Confirm {m.label}</>}
                    </button>
                    <button onClick={()=>setAction(null)} disabled={processing}
                      style={{height:32,padding:'0 12px',borderRadius:6,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',
                        fontWeight:600,fontSize:13,cursor:processing?'default':'pointer',opacity:processing?.6:1}}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
  );
  return (
    <SidePanel title={detail.row.name} onClose={onClose} footer={actions}>
          {detail.loading ? <LoadingState/>
           : detail.error ? <ErrorState message={detail.error}/>
           : (() => {
              const d = detail.data || {};
              const docs = d.documents || [];
              return (
              <>
                <Facts items={[
                  ['Request', detail.row.id],
                  ['Status', <Badge key="s" status={detail.row.status}/>],
                  ['Type', d.type || detail.row.type],
                  ['Company', d.company || detail.row.company],
                  ['Owner', [d.owner_name, d.owner_email].filter(Boolean).join(' · ')],
                  ['Purpose', d.purpose || detail.row.purpose],
                  ['Network', d.network || detail.row.network],
                ]}/>
                {'payment' in d && (
                  <>
                    <h3>Payment</h3>
                    {d.payment ? (
                      <Facts items={[
                        ['Reference', <button key="r" type="button" className="sa-link" onClick={() => setActive('senderidpayments', `?payment=${d.payment.id}`)}>{d.payment.reference}</button>],
                        ['Amount', fmtTzs(d.payment.amount)],
                        ['Status', <PaymentStatus key="p" status={d.payment.status}/>],
                        [d.payment.paid_at ? 'Paid' : 'Started', fmtDate(d.payment.paid_at || d.payment.created_at)],
                      ]}/>
                    ) : <p className="sa-note">No payment for this request.</p>}
                  </>
                )}

                {/* Rejection / change reason — why KYC is needed */}
                {(detail.row.status === 'rejected' || detail.row.status === 'require_changes') && (d.notes || detail.row.notes) && (
                  <div style={{fontSize:13,color:'#B3261E',background:'#FDF5F4',border:'1px solid #fecaca',borderRadius:6,padding:'8px 12px',marginBottom:16}}>
                    <div style={{fontSize:12,fontWeight:600,marginBottom:4}}>Reason</div>
                    {d.notes || detail.row.notes}
                  </div>
                )}

                {/* KYC documents */}
                <h3>KYC documents ({docs.length})</h3>
                {docs.length === 0 ? (
                  <div style={{fontSize:13,color:'#64748b',background:'#f8fafc',border:'1px dashed #e2e8f0',borderRadius:6,padding:'14px',marginBottom:16}}>
                    No KYC documents uploaded for this sender name.
                  </div>
                ) : (
                  <div style={{display:'flex',flexDirection:'column',gap:10,marginBottom:16}}>
                    {docs.map((doc, i) => {
                      const fname = (doc.name || '').split('/').pop() || `Document ${i+1}`;
                      return (
                        <div key={i} style={{border:'1px solid #e2e8f0',borderRadius:6,overflow:'hidden'}}>
                          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,padding:'7px 12px',background:'#f8fafc'}}>
                            <span style={{fontSize:12,color:'#0f172a',fontWeight:600,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}} title={fname}>{fname}</span>
                            {doc.url
                              ? <a href={doc.url} target="_blank" rel="noopener noreferrer"
                                  className="senda-btn senda-btn-sm" style={{height:28,fontSize:12,textDecoration:'none',border:`1.5px solid ${BRAND}`,color:BRAND,background:'#fff',whiteSpace:'nowrap'}}>
                                  Open / Download
                                </a>
                              : <span style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>File unavailable</span>}
                          </div>
                          {doc.url && (isImage(fname)
                            ? <img src={doc.url} alt={fname} style={{display:'block',width:'100%',maxHeight:280,objectFit:'contain',background:'#fff'}}/>
                            : <iframe title={fname} src={doc.url} style={{display:'block',width:'100%',height:320,border:'none',background:'#fff'}}/>)}
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
              );
           })()}
    </SidePanel>
  );
}
