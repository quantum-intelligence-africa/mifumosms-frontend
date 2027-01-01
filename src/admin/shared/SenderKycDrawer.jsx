import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { AppContext, BRAND, Badge, RED, SENDER_ACTION_META, STATUS_META, adminFetch } from '../core';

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
  const { onLogout } = React.useContext(AppContext);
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
  return createPortal(
    <div onClick={onClose} style={{position:'fixed',inset:0,background:'rgba(15,23,42,.45)',display:'flex',justifyContent:'flex-end',zIndex:1000}}>
      <div onClick={e=>e.stopPropagation()} style={{width:'min(640px,100%)',height:'100%',background:'#fff',display:'flex',flexDirection:'column'}}>
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',padding:'16px 20px',borderBottom:'1px solid #e2e8f0'}}>
          <div>
            <h3 style={{fontSize:15,fontWeight:700,color:'#0f172a',margin:0}}>{detail.row.name}</h3>
            <div style={{fontSize:12,color:'#64748b',fontFamily:'monospace',marginTop:2}}>{detail.row.id}</div>
          </div>
          <button className="senda-btn senda-btn-sm" onClick={onClose} style={{height:32,border:'1.5px solid #e2e8f0',background:'#fff'}}><X size={16}/></button>
        </div>
        <div style={{flex:1,overflowY:'auto',padding:'18px 20px'}}>
          {detail.loading ? <div style={{color:'#64748b',fontSize:13}}>Loading…</div>
           : detail.error ? <div style={{color:'#dc2626',fontSize:13}}>{detail.error}</div>
           : (() => {
              const d = detail.data || {};
              const docs = d.documents || [];
              return (
              <>
                <div style={{display:'grid',gridTemplateColumns:'auto 1fr',gap:'8px 16px',fontSize:13,marginBottom:18}}>
                  <span style={{color:'#64748b'}}>Status</span><span><Badge status={detail.row.status}/></span>
                  <span style={{color:'#64748b'}}>Type</span><span style={{color:'#0f172a'}}>{d.type || detail.row.type || '—'}</span>
                  <span style={{color:'#64748b'}}>Company</span><span style={{color:'#0f172a'}}>{d.company || detail.row.company || '—'}</span>
                  <span style={{color:'#64748b'}}>Owner</span><span style={{color:'#0f172a'}}>{d.owner_name || '—'}{d.owner_email ? ` · ${d.owner_email}` : ''}</span>
                  <span style={{color:'#64748b'}}>Purpose</span><span style={{color:'#0f172a'}}>{d.purpose || detail.row.purpose || '—'}</span>
                  <span style={{color:'#64748b'}}>Network</span><span style={{color:'#0f172a'}}>{d.network || detail.row.network || '—'}</span>
                </div>

                {/* Rejection / change reason — why KYC is needed */}
                {(detail.row.status === 'rejected' || detail.row.status === 'require_changes') && (d.notes || detail.row.notes) && (
                  <div style={{fontSize:13,color:'#b91c1c',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:10,padding:'12px 14px',marginBottom:18}}>
                    <div style={{fontSize:12,fontWeight:700,marginBottom:4}}>Reason</div>
                    {d.notes || detail.row.notes}
                  </div>
                )}

                {/* KYC documents */}
                <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:8}}>KYC documents ({docs.length})</div>
                {docs.length === 0 ? (
                  <div style={{fontSize:13,color:'#64748b',background:'#f8fafc',border:'1px dashed #e2e8f0',borderRadius:10,padding:'14px',marginBottom:18}}>
                    No KYC documents uploaded for this sender name.
                  </div>
                ) : (
                  <div style={{display:'flex',flexDirection:'column',gap:10,marginBottom:18}}>
                    {docs.map((doc, i) => {
                      const fname = (doc.name || '').split('/').pop() || `Document ${i+1}`;
                      return (
                        <div key={i} style={{border:'1px solid #e2e8f0',borderRadius:10,overflow:'hidden'}}>
                          <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10,padding:'10px 14px',background:'#f8fafc'}}>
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
        </div>

        {/* ── Action footer: accept / reject / change status ── */}
        {onProcess && (
          <div style={{borderTop:'1px solid #e2e8f0',padding:'14px 20px',background:'#fff',flexShrink:0}}>
            <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginBottom:10}}>Process this sender ID</div>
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
                    <button key={a} onClick={()=>setAction(a)} disabled={processing}
                      style={{display:'flex',alignItems:'center',gap:6,height:38,padding:'0 16px',borderRadius:9,border:'none',
                        cursor:processing?'default':'pointer',fontSize:13,fontWeight:700,background:m.color,color:'#fff',opacity:processing?.6:1}}>
                      {React.createElement(m.Icon,{size:15,strokeWidth:2.5})}{m.label}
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
                      placeholder="Invoice number (optional)…" className="senda-input" style={{height:38,fontSize:13}}/>
                  )}
                  {needsProvider && (
                    <div style={{display:'flex',flexDirection:'column',gap:4}}>
                      <label style={{fontSize:12,fontWeight:700,color:'#475569'}}>SMS provider to assign <span style={{color:RED}}>*</span></label>
                      <select value={providerId} onChange={e=>setProviderId(e.target.value)}
                        className="senda-input" style={{height:38,fontSize:13,cursor:'pointer'}}>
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
                      style={{display:'flex',alignItems:'center',gap:6,height:38,padding:'0 18px',borderRadius:9,border:'none',
                        cursor:canSubmit?'pointer':'default',fontSize:13,fontWeight:700,background:m.color,color:'#fff',opacity:canSubmit?1:.5}}>
                      {processing ? 'Working…' : <>Confirm {m.label}</>}
                    </button>
                    <button onClick={()=>setAction(null)} disabled={processing}
                      style={{height:38,padding:'0 16px',borderRadius:9,border:'1.5px solid #e2e8f0',background:'#fff',color:'#475569',
                        fontWeight:600,fontSize:13,cursor:processing?'default':'pointer',opacity:processing?.6:1}}>
                      Cancel
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        )}
      </div>
    </div>, document.body);
}
