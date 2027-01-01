// Exports of many recordings (SENDA staff). The voice server opens every file, keeps the ones with real audio of the chosen length, and packs them in the
// background; this panel shows what it reports. Every number here comes from the server.
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { visibleInterval } from '../../../hooks/useVisibilityInterval';
import { AppContext, ToneBadge, fmtDate, voiceAdminFetch } from '../../core';

const BASE = '/voice/admin/recordings';
const n = (v) => Number(v || 0).toLocaleString('en-GB');
const size = (b) => (b == null ? '' : b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : b >= 1024 ** 2 ? `${(b / 1024 ** 2).toFixed(0)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
const span = (s) => (s >= 3600 ? `${(s / 3600).toFixed(1)} hours` : `${Math.round(s / 60)} minutes`);
const TONE = { ready: 'green', failed: 'red', cancelled: 'grey', expired: 'grey', queued: 'amber', running: 'blue', validating: 'blue' };

export function ExportPanel({ filters, onClose, onFinished }) {
  const { onLogout, showToast } = useContext(AppContext);
  const [low, setLow] = useState('45');
  const [high, setHigh] = useState('');
  const [version, setVersion] = useState('original');
  const [counts, setCounts] = useState(null);
  const [problem, setProblem] = useState('');
  const [jobs, setJobs] = useState(null);
  const [busy, setBusy] = useState('');
  const [finished, setFinished] = useState(0);
  const asked = useRef(0);

  const choice = { ...filters, min_seconds: low.trim(), max_seconds: high.trim(), version };
  const query = new URLSearchParams(Object.entries(choice).filter(([, v]) => v !== '' && v != null)).toString();
  useEffect(() => {
    const mine = ++asked.current;
    const t = setTimeout(async () => {
      const res = await voiceAdminFetch(`${BASE}/export-counts/?${query}`, {}, onLogout).catch(() => ({ success: false, error: 'The voice server did not answer.' }));
      if (mine !== asked.current) return;
      if (res.success) { setCounts(res.data); setProblem(''); } else { setCounts(null); setProblem(String(res.error)); }
    }, 350);
    return () => clearTimeout(t);
  }, [query, onLogout, finished]);

  const loadJobs = useCallback(() => voiceAdminFetch(`${BASE}/exports/`, {}, onLogout).then((r) => { if (r.success) setJobs(r.data.results); }).catch(() => {}), [onLogout]);
  useEffect(() => { loadJobs(); }, [loadJobs]);
  const active = jobs?.find((j) => j.active);
  useEffect(() => (active ? visibleInterval(loadJobs, 3000) : undefined), [active?.id, loadJobs]);

  // An export opens files nobody had looked at yet: once it is over, the numbers here and the list below are read again.
  const was = useRef(undefined);
  useEffect(() => { if (was.current && !active) { setFinished((v) => v + 1); onFinished?.(); } was.current = active?.id; }, [active?.id, onFinished]);

  const start = async () => {
    setBusy('start');
    const res = await voiceAdminFetch(`${BASE}/exports/`, { method: 'POST', body: JSON.stringify(choice) }, onLogout).catch(() => ({ success: false, error: 'The voice server did not answer.' }));
    setBusy('');
    if (res.success) showToast?.('The export has started. You can leave this page; it goes on in the background.', 'success');
    else showToast?.(String(res.error), 'error');
    loadJobs();
  };
  const stop = async (job) => {
    setBusy(job.id);
    await voiceAdminFetch(`${BASE}/exports/${job.id}/`, { method: 'DELETE' }, onLogout).catch(() => {});
    setBusy(''); loadJobs();
  };
  const save = async (job) => {
    setBusy(job.id);
    const res = await voiceAdminFetch(`${BASE}/exports/${job.id}/link/`, { method: 'POST' }, onLogout).catch(() => ({ success: false, error: 'The voice server did not answer.' }));
    setBusy('');
    if (!res.success) { showToast?.(String(res.error), 'error'); loadJobs(); return; }
    const a = document.createElement('a');
    a.href = res.data.url; a.rel = 'noreferrer';
    document.body.appendChild(a); a.click(); a.remove();
  };

  const period = filters.from || filters.to ? `${filters.from || 'the first recording'} to ${filters.to || 'today'}` : 'all dates';
  return (
    <section className="senda-card rec-export" aria-label="Export recordings">
      <div className="sa-panel-head"><h3>Export recordings</h3><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={onClose}>Close</button></div>
      <p className="sa-note">Uses the filters above ({period}{filters.q ? `, search "${filters.q}"` : ''}). Every file is opened and its real length is measured before it goes into the ZIP. Shorter recordings stay in SENDA and can still be played and downloaded one by one.</p>
      <div className="rec-form">
        <label>Audio<select className="senda-input" value={version} onChange={(e) => setVersion(e.target.value)}><option value="original">Original</option><option value="enhanced">Enhanced</option></select></label>
        <label>Shortest length (seconds)<input className="senda-input" inputMode="numeric" value={low} onChange={(e) => setLow(e.target.value.replace(/\D/g, ''))}/></label>
        <label>Longest length (optional)<input className="senda-input" inputMode="numeric" value={high} placeholder="No limit" onChange={(e) => setHigh(e.target.value.replace(/\D/g, ''))}/></label>
        <button type="button" className="senda-btn senda-btn-primary" onClick={start} disabled={!!busy || !!active || !counts?.matching || !counts.can_check}>{busy === 'start' ? 'Starting…' : 'Start export'}</button>
      </div>
      {problem && <div className="rec-note bad" role="alert">{problem}</div>}
      {counts && !counts.can_check && <div className="rec-note bad" role="alert">ffmpeg is not installed on the voice server, so lengths cannot be verified and nothing can be exported.</div>}
      {counts && (
        <dl className="rec-counts">
          {[['Matching', counts.matching], ['Ready to export', counts.eligible], ['Too short', counts.short], ...(high ? [['Too long', counts.long]] : []), ['Not playable', counts.invalid], ['File missing', counts.missing],
            ['Could not be fetched', counts.unreachable], ['Not checked yet', counts.unchecked]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{n(v)}</dd></div>)}
        </dl>
      )}
      {counts?.unchecked > 0 && <p className="sa-note">{n(counts.unchecked)} files have not been opened yet. The export opens them, so the final number can be higher than "Ready to export".</p>}

      {jobs?.length > 0 && <h4 className="rec-h4">Exports</h4>}
      {jobs?.map((j) => (
        <div key={j.id} className="rec-job">
          <div className="rec-job-top">
            <ToneBadge tone={TONE[j.status] || 'grey'}>{j.stage}</ToneBadge>
            <span>{fmtDate(j.created_at)}{j.created_by ? ` · ${j.created_by}` : ''} · {j.version === 'enhanced' ? 'enhanced' : 'original'} · {j.min_seconds} s or longer{j.max_seconds != null ? `, at most ${j.max_seconds} s` : ''}</span>
            <span className="rec-job-end">
              {j.active && <button type="button" className="senda-btn senda-btn-sm" disabled={busy === j.id || j.stage === 'Cancelling'} onClick={() => stop(j)}>Cancel</button>}
              {j.downloadable && <button type="button" className="senda-btn senda-btn-primary senda-btn-sm" disabled={busy === j.id} onClick={() => save(j)}>Download ZIP ({size(j.file_size)})</button>}
            </span>
          </div>
          {j.active && j.total > 0 && (
            <div className="sm-track" role="progressbar" aria-label="Recordings looked at" aria-valuemin={0} aria-valuemax={j.total} aria-valuenow={j.processed}><i className="t-blue" style={{ width: `${(j.processed / j.total) * 100}%` }}/></div>
          )}
          <div className="sa-note">
            {n(j.processed)} of {n(j.total)} looked at · {n(j.included)} in the ZIP{j.audio_seconds ? ` (${span(j.audio_seconds)} of audio)` : ''} · {n(j.too_short)} too short{j.too_long ? ` · ${n(j.too_long)} too long` : ''} · {n(j.invalid)} not playable · {n(j.missing)} missing{j.unreachable ? ` · ${n(j.unreachable)} could not be fetched` : ''}
            {j.message && j.status !== 'ready' ? <><br/>{j.message}</> : null}{j.downloadable && j.expires_at ? <><br/>The ZIP is kept until {fmtDate(j.expires_at)}.</> : null}
          </div>
        </div>
      ))}
    </section>
  );
}
