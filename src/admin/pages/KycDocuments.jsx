import React, { useContext, useEffect, useState } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import { adminFetch, AppContext, Badge, ErrorState, Facts, fmtDate, LoadingState, PagerFooter, SidePanel, SortHead, STATUS_META, usePagedList, useSettled, useUrlFilters } from '../core';
import { Choice, RangePicker, rangeDates } from '../shared/money';
import { fileSize, KycDownload, KycFile, kycPath } from '../shared/KycFile';

const DEFAULTS = { q: '', status: '', range: 'all', from: '', to: '', sort: 'uploaded', order: 'desc' };
const STATUSES = ['approved', 'pending', 'processing', 'await_payment', 'require_changes', 'rejected'].map((id) => [id, STATUS_META[id].label]).concat([['active', 'Active']]);
const STATE = { missing: 'File missing', unavailable: 'Storage unavailable' };

/** One document: the file itself and what is known about it. */
function DocumentPanel({ row, onClose }) {
  const { onLogout } = useContext(AppContext);
  const [d, setD] = useState(row);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    let here = true;
    adminFetch(kycPath(row.id), {}, onLogout)
      .then((res) => { if (here) { if (res.success) setD(res.data); else setProblem(res.error?.message || 'The details did not load.'); } })
      .catch((e) => { if (here) setProblem(e.message); });
    return () => { here = false; };
  }, [row.id, onLogout]);
  const gone = STATE[d.file_state];
  return (
    <SidePanel wide title={`${d.sender_name || 'Document'}: ${d.file_name || `document ${d.id}`}`} onClose={onClose}
      footer={<KycDownload id={d.id} name={d.file_name} disabled={!!gone} className="senda-btn senda-btn-primary"/>}>
      {gone ? <div className="sa-state" role="alert" style={{ flexDirection: 'column' }}><b>{gone}</b><span>Document unavailable. The record is kept; the customer can upload the file again.</span></div>
        : d.can_preview ? <KycFile id={d.id} name={d.file_name}/>
        : <div className="sa-state">This kind of file ({d.file_format}) cannot be shown here. Download it instead.</div>}
      <h3>Details</h3>
      <Facts items={[
        ['Document ID', d.id], ['Sender name', d.sender_name], ['Owner', d.owner_name], ['Email', d.owner_email], ['Company', d.company],
        ['Document type', d.file_format], ['File size', fileSize(d.file_size)], ['Uploaded', fmtDate(d.uploaded_at)], ['Status', <Badge key="s" status={d.status}/>],
      ]}/>
      <h3>Verification history</h3>
      {problem ? <p className="sa-note">{problem}</p> : !d.verification_history ? <p className="sa-note">Loading…</p> : !d.verification_history.length ? <p className="sa-note">No change recorded yet.</p> : (
        <ol className="sa-steps">
          {d.verification_history.map((h, i) => (
            <li key={i}><b>{STATUS_META[h.status]?.label || h.status || 'Updated'}</b><div className="sa-note">{fmtDate(h.changed_at)}{h.changed_by ? `, ${h.changed_by}` : ''}</div>{h.note && <div>{h.note}</div>}</li>
          ))}
        </ol>
      )}
    </SidePanel>
  );
}

/** Every uploaded KYC file. Files are opened by document id through the server, never by a public address. */
export function KycDocumentsList() {
  const { onLogout } = useContext(AppContext);
  const [f, setF] = useUrlFilters(DEFAULTS);
  const [text, setText] = useState(f.q);
  const q = useSettled(text.trim());
  useEffect(() => { if (q !== f.q) setF({ q }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [q]);
  const [open, setOpen] = useState(null);
  const [from, to] = rangeDates(f.range, f.from, f.to);
  const list = usePagedList('/kyc-documents', {
    sort: `${f.order === 'asc' ? '' : '-'}${f.sort}`, ...(f.q && { search: f.q }), ...(f.status && { status: f.status }), ...(from && { date_from: from }), ...(to && { date_to: to }),
  }, onLogout);
  const head = { filters: f, setFilters: setF };

  return (
    <>
      <div className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Sender, owner, company or file" aria-label="Search documents"/></label>
          <Choice label="All statuses" value={f.status} onChange={(status) => setF({ status })} options={STATUSES}/>
          <RangePicker filters={f} setFilters={setF}/>
          <button type="button" className="senda-btn senda-btn-ghost" disabled={list.loading} onClick={list.reload}><RefreshCw size={14}/>Refresh</button>
        </div>
        {list.error ? <ErrorState message={list.error} onRetry={list.reload}/> : list.loading && !list.rows.length ? <LoadingState/> : !list.rows.length ? (
          <div className="sa-empty">{f.q || f.status || f.range !== 'all' ? 'No document matches these filters.' : 'No KYC document uploaded yet.'}</div>
        ) : (
          <div className={`senda-table-wrap${list.loading ? ' sa-busy' : ''}`}>
            <table className="senda-table cards">
              <thead><tr>
                <th>Document ID</th><SortHead id="sender" label="Sender name" {...head}/><SortHead id="owner" label="Owner" {...head}/><SortHead id="company" label="Company" {...head}/>
                <th>Document type</th><SortHead id="status" label="Status" {...head}/><SortHead id="uploaded" label="Uploaded" {...head}/><th aria-label="Actions"/>
              </tr></thead>
              <tbody>
                {list.rows.map((d) => (
                  <tr key={d.id}>
                    <td data-label="Document ID" className="nw">{d.id}</td>
                    <td data-label="Sender name"><b>{d.sender_name || '—'}</b></td>
                    <td data-label="Owner" className="clip" title={d.owner_email}>{d.owner_email || '—'}</td>
                    <td data-label="Company" className="clip" title={d.company}>{d.company || '—'}</td>
                    <td data-label="Document type" title={d.file_name}>{STATE[d.file_state] ? <span style={{ color: '#B3261E' }}>{STATE[d.file_state]}</span> : d.file_format}</td>
                    <td data-label="Status"><Badge status={d.status}/></td>
                    <td data-label="Uploaded" className="nw">{fmtDate(d.uploaded_at)}</td>
                    <td className="n"><span className="sa-acts">
                      <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setOpen(d)}>View</button>
                      <KycDownload id={d.id} name={d.file_name} disabled={!!STATE[d.file_state]}/>
                    </span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PagerFooter {...list} label="documents"/>
      </div>
      {open && <DocumentPanel key={open.id} row={open} onClose={() => setOpen(null)}/>}
    </>
  );
}
