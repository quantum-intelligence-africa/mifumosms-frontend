import React, { useContext, useEffect, useRef, useState } from 'react';
import { Download, Maximize2, ZoomIn, ZoomOut } from 'lucide-react';
import { AppContext, fetchFile, LoadingState, saveBlob } from '../core';

export const kycPath = (id) => `/kyc-documents/${encodeURIComponent(id)}`;

const PROBLEM = {
  FILE_MISSING: 'File missing', STORAGE_UNAVAILABLE: 'Storage unavailable', PERMISSION_DENIED: 'Permission denied', NOT_ALLOWED: 'Permission denied',
  UNSUPPORTED_FORMAT: 'Cannot be shown here', NOT_FOUND: 'No such document',
};
const STEPS = [1, 1.5, 2, 3, 4];

export const fileSize = (n) => (n == null ? '' : n < 1024 ? `${n} bytes` : n < 1048576 ? `${Math.round(n / 1024)} KB` : `${(n / 1048576).toFixed(1)} MB`);

/** Downloads the original file of one document. */
export function KycDownload({ id, name, disabled, className = 'senda-btn senda-btn-sm senda-btn-ghost' }) {
  const { showToast } = useContext(AppContext);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { saveBlob(await fetchFile(`${kycPath(id)}/download`), name || `document-${id}`); }
    catch (e) { showToast(`${PROBLEM[e.code] || 'Download failed'}. ${e.message}`, 'error'); }
    finally { setBusy(false); }
  };
  return <button type="button" className={className} disabled={busy || disabled} onClick={save}><Download size={14}/>{busy ? 'Downloading…' : 'Download'}</button>;
}

/** One document shown in place: a picture with zoom, or a PDF in the browser's own viewer. The copy held in memory goes when this closes. */
export function KycFile({ id, name, height = 420 }) {
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);
  const [turn, setTurn] = useState(0);
  const [zoom, setZoom] = useState(0);
  const box = useRef(null);

  useEffect(() => {
    const stop = new AbortController();
    let url;
    setFile(null); setProblem(null); setZoom(0);
    fetchFile(`${kycPath(id)}/preview`, stop.signal)
      .then((blob) => { if (stop.signal.aborted) return; url = URL.createObjectURL(blob); setFile({ url, pdf: blob.type === 'application/pdf' }); })
      .catch((e) => { if (!stop.signal.aborted) setProblem(e); });
    return () => { stop.abort(); if (url) URL.revokeObjectURL(url); };
  }, [id, turn]);

  const step = (by) => setZoom((z) => Math.min(STEPS.length - 1, Math.max(0, z + by)));

  if (problem) {
    return (
      <div className="sa-state" role="alert" style={{ flexDirection: 'column' }}>
        <b>{PROBLEM[problem.code] || 'Document unavailable'}</b>
        <span>{problem.message}</span>
        {!['UNSUPPORTED_FORMAT', 'NOT_ALLOWED', 'NOT_FOUND', 'FILE_MISSING'].includes(problem.code) && (
          <button type="button" className="senda-btn senda-btn-sm senda-btn-ghost" onClick={() => setTurn((t) => t + 1)}>Try again</button>
        )}
      </div>
    );
  }
  if (!file) return <LoadingState label="Opening document…"/>;
  if (file.pdf) return <iframe title={name || 'Document'} src={file.url} className="sa-doc" style={{ height }}/>;
  return (
    <div>
      <div className="sa-doc-tools">
        <button type="button" className="sa-icon" aria-label="Zoom out" disabled={!zoom} onClick={() => step(-1)}><ZoomOut size={16}/></button>
        <span aria-live="polite">{Math.round(STEPS[zoom] * 100)}%</span>
        <button type="button" className="sa-icon" aria-label="Zoom in" disabled={zoom === STEPS.length - 1} onClick={() => step(1)}><ZoomIn size={16}/></button>
        <button type="button" className="sa-icon" aria-label="Fit to view" disabled={!zoom} onClick={() => { setZoom(0); box.current?.scrollTo(0, 0); }}><Maximize2 size={16}/></button>
      </div>
      <div ref={box} className="sa-doc" style={{ height }} tabIndex={0} role="group" aria-label={name || 'Document'}>
        <img src={file.url} alt={name || 'Document'} onError={() => setProblem({ message: 'The stored file is damaged or is not a picture. Download it to check.' })}
          style={{ width: `${STEPS[zoom] * 100}%`, height: `${STEPS[zoom] * 100}%` }}/>
      </div>
    </div>
  );
}
