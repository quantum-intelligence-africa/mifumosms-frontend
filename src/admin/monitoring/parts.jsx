// Shared pieces of System Monitoring: the live-reading hook, the "how fresh is this" line, meters, a small line chart and formats.
// Nothing here makes up a value: a reading that is missing is shown as "—", and one that stopped updating is marked as such.
import React, { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { adminFetch, AppContext, errorText, ToneBadge, voiceAdminFetch } from '../core';

export const API = '/api/admin/v1/monitoring';
export const TONE = { ok: 'green', warning: 'amber', down: 'red', unknown: 'grey', critical: 'red', online: 'green', late: 'amber', offline: 'red', waiting: 'grey', disabled: 'grey' };
export const WORD = { ok: 'Working', warning: 'Needs attention', down: 'Not working', unknown: 'Not known', online: 'Online', late: 'Late', offline: 'Offline', waiting: 'Waiting for its first report', disabled: 'Switched off' };
export const NA = 'Not available';
/** A missing value is said to be missing, never filled in. */
export const or = (value, text) => (value == null || value === '' ? <span className="sm-na">{NA}</span> : text ?? value);
export const State = ({ status }) => <ToneBadge tone={TONE[status] || 'grey'}>{WORD[status] || status}</ToneBadge>;
export const query = (values) => { const q = new URLSearchParams(Object.entries(values).filter(([, v]) => v !== '' && v != null).map(([k, v]) => [k, String(v)])).toString(); return q; };

const TZ = 'Africa/Dar_es_Salaam';
const CLOCK = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', second: '2-digit' });
const STAMP = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' });
const toDate = (v) => (v == null || v === '' ? null : new Date(typeof v === 'number' ? v * 1000 : v));
export const clock = (v) => { const d = toDate(v); return d && !Number.isNaN(d.getTime()) ? CLOCK.format(d) : '—'; };
export const stamp = (v) => { const d = toDate(v); return d && !Number.isNaN(d.getTime()) ? STAMP.format(d) : '—'; };
export const num = (v, digits = 0) => (v == null || Number.isNaN(Number(v)) ? '—' : Number(v).toLocaleString('en-GB', { maximumFractionDigits: digits }));
export const pct = (v) => (v == null ? '—' : `${num(v, 1)}%`);
/** A value with its unit: no space before %, one before anything else. */
export const withUnit = (v, unit, digits = 1) => (v == null ? '—' : `${num(v, digits)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`);
export const ms = (v) => (v == null ? '—' : v >= 1000 ? `${num(v / 1000, 2)} s` : `${num(v, v < 10 ? 1 : 0)} ms`);
export function bytes(v, perSecond) {
  if (v == null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let n = Number(v), i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i += 1; }
  return `${n.toLocaleString('en-GB', { maximumFractionDigits: n >= 100 || i === 0 ? 0 : 1 })} ${units[i]}${perSecond ? '/s' : ''}`;
}
export function span(seconds) {
  if (seconds == null) return '—';
  const s = Math.max(0, Math.round(seconds));
  if (s < 90) return `${s} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  if (s < 172800) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}
export const toneOf = (value, warn, bad) => (value == null ? 'grey' : value >= bad ? 'red' : value >= warn ? 'amber' : 'green');

/**
 * Asks `path` now and then every `seconds` while the browser tab is visible and the page is not paused.
 * One request at a time (a slow answer is never overtaken by a newer one), cancelled when the page is left.
 * `stale` turns true when the last answer is older than three intervals or the last try failed: the page then says so.
 */
export function useLive(path, seconds, { paused = false, voice = false } = {}) {
  const { onLogout } = useContext(AppContext);
  const [state, setState] = useState({ data: null, error: '', at: 0, denied: false });
  const [, tick] = useState(0);
  const busy = useRef(false);
  const alive = useRef(true);
  const current = useRef(path);
  current.current = path;

  const load = useCallback(async () => {
    if (busy.current || !path) return;
    busy.current = true;
    const asked = path;
    try {
      // The voice server is another machine with its own address; it answers plain JSON.
      const r = voice ? await voiceAdminFetch(asked, {}, onLogout) : await adminFetch(`${API}/${asked}`, {}, onLogout);
      if (!alive.current || current.current !== asked) return;
      if (r?.success) setState({ data: r.data, error: '', at: Date.now(), denied: false, missing: false });
      else setState((s) => ({ ...s, error: errorText(r?.error) || r?.detail || 'The server did not answer.', denied: r?.status === 403 || /access|permission/i.test(r?.detail || ''), missing: r?.status === 404 }));
    } catch (e) {
      if (alive.current && current.current === asked && e?.name !== 'AbortError') setState((s) => ({ ...s, error: e?.message || 'The server did not answer.' }));
    } finally { busy.current = false; }
  }, [path, onLogout, voice]);

  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  useEffect(() => { setState({ data: null, error: '', at: 0, denied: false }); busy.current = false; }, [path]);
  useEffect(() => {
    if (!path) return undefined;
    load();
    if (paused || !seconds) return undefined;
    const id = window.setInterval(() => { if (!document.hidden) load(); }, seconds * 1000);
    const back = () => { if (!document.hidden) load(); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', back); };
  }, [path, seconds, paused, load]);
  // The age shown on the page moves on even when no answer arrives.
  useEffect(() => { const id = window.setInterval(() => { if (!document.hidden) tick((n) => n + 1); }, 1000); return () => window.clearInterval(id); }, []);

  const age = state.at ? (Date.now() - state.at) / 1000 : null;
  const stale = !!state.at && (!!state.error || (!paused && !!seconds && age > seconds * 3 + 2));
  return { ...state, age, stale, reload: load, seconds, paused };
}

/** Says how fresh the values under it are. Values that stopped updating are never left looking live. */
export function Fresh({ live, children }) {
  const { at, age, stale, error, paused, seconds } = live;
  let dot = 'ok', text = `Live · every ${seconds} s · updated ${clock(at / 1000)}`;
  if (!at) { dot = error ? 'down' : ''; text = error || 'Reading…'; }
  else if (stale) { dot = 'warning'; text = `Not updating · these are the values from ${clock(at / 1000)} (${span(age)} ago)${error ? ` · ${error}` : ''}`; }
  else if (paused) { dot = ''; text = `Paused · values from ${clock(at / 1000)}`; }
  return (
    <div className="sm-fresh" role="status" aria-live="polite">
      <span className={`sa-dot ${dot}`}/><span className={stale ? 'sm-stale-text' : undefined}>{text}</span>
      {children && <span className="sm-fresh-end">{children}</span>}
    </div>
  );
}

/** A labelled bar from 0 to 100%. The colour says how close to full it is; the number is always written out. */
export function Meter({ label, value, detail, warn = 75, bad = 90, stale }) {
  const tone = toneOf(value, warn, bad);
  return (
    <div className={`sm-meter${stale ? ' sm-stale' : ''}`}>
      <div className="sm-meter-top"><span>{label}</span><b>{pct(value)}</b></div>
      <div className="sm-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value ?? undefined}>
        <i className={`t-${tone}`} style={{ width: `${Math.min(100, Math.max(0, value || 0))}%` }}/>
      </div>
      {detail && <div className="sa-note">{detail}</div>}
    </div>
  );
}

/** One line over time, drawn directly (no chart library). Gaps in the readings stay gaps. Hover or focus reads a point out. */
export function LineChart({ points, field, label, format = (v) => num(v, 1), max, height = 120, color = '#0A5CDB' }) {
  const [hover, setHover] = useState(null);
  const rows = (points || []).filter((p) => p.at != null);
  const values = rows.map((p) => p[field]).filter((v) => v != null);
  if (rows.length < 2 || !values.length) return <div className="sm-chart-empty" style={{ height }}>{label}: not enough readings yet</div>;
  const top = max ?? (Math.max(...values) * 1.15 || 1), t0 = rows[0].at, t1 = rows[rows.length - 1].at || t0 + 1;
  const x = (p) => ((p.at - t0) / (t1 - t0 || 1)) * 100, y = (v) => 100 - (Math.min(v, top) / top) * 100;
  const segments = [];
  let run = [];
  rows.forEach((p) => { if (p[field] == null) { if (run.length) segments.push(run); run = []; } else run.push(`${x(p).toFixed(2)},${y(p[field]).toFixed(2)}`); });
  if (run.length) segments.push(run);
  const at = hover != null ? rows[hover] : null;
  const move = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const share = Math.min(1, Math.max(0, (e.clientX - box.left) / box.width));
    const want = t0 + share * (t1 - t0);
    let best = 0;
    rows.forEach((p, i) => { if (Math.abs(p.at - want) < Math.abs(rows[best].at - want)) best = i; });
    setHover(best);
  };
  return (
    <figure className="sm-chart">
      <figcaption><span>{label}</span><b>{at ? `${at[field] == null ? 'no reading' : format(at[field])} · ${stamp(at.at)}` : `now ${format(values[values.length - 1])} · highest ${format(Math.max(...values))}`}</b></figcaption>
      <div className="sm-chart-box" style={{ height }} onPointerMove={move} onPointerLeave={() => setHover(null)}>
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={`${label}: latest ${format(values[values.length - 1])}, highest ${format(Math.max(...values))}`}>
          {[25, 50, 75].map((g) => <line key={g} x1="0" x2="100" y1={g} y2={g} stroke="#E6E9EF" strokeWidth="1" vectorEffect="non-scaling-stroke"/>)}
          {segments.map((s, i) => <polyline key={i} points={s.join(' ')} fill="none" stroke={color} strokeWidth="1.5" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>)}
          {at && at[field] != null && <line x1={x(at)} x2={x(at)} y1="0" y2="100" stroke="#94A0B4" strokeWidth="1" vectorEffect="non-scaling-stroke"/>}
        </svg>
        <span className="sm-axis top">{format(top)}</span><span className="sm-axis bottom">0</span>
      </div>
      <div className="sm-chart-x"><span>{stamp(t0)}</span><span>{stamp(t1)}</span></div>
    </figure>
  );
}

export function Panel({ title, note, end, children, className = '', stale }) {
  return (
    <section className={`senda-card ${className}`}>
      <div className="sa-panel-head"><h3>{title}</h3>{end}{note && !end && <span className="sa-note">{note}</span>}</div>
      <div className={stale ? 'sm-stale' : undefined}>{children}</div>
    </section>
  );
}

export const Unavailable = ({ children }) => <div className="sa-empty">{children}</div>;

/** The ranges the stored history can be looked at (the collector keeps 30 days). */
export const RANGES = [[15, '15 min'], [60, '1 hour'], [360, '6 hours'], [1440, '24 hours'], [10080, '7 days'], [43200, '30 days']];
export function RangePick({ value, onChange, label = 'Period' }) {
  return (
    <select className="senda-input" style={{ width: 'auto' }} aria-label={label} value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {RANGES.map(([m, text]) => <option key={m} value={m}>{text}</option>)}
    </select>
  );
}

export const Denied = ({ what }) => <div className="senda-card"><Unavailable>You do not have access to {what}. A super admin can give it under Access on this page.</Unavailable></div>;
export const Table = ({ head, children, empty, rows, label }) => (rows === 0 ? <Unavailable>{empty}</Unavailable> : (
  <div className="senda-table-wrap"><table className="senda-table" aria-label={label}><thead><tr>{head.map(([text, right]) => <th key={text} className={right ? 'sm-num' : undefined}>{text}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
));

/** A filter: the first choice is "everything", the rest are strings or [value, text] pairs. */
export function Pick({ label, all, value, onChange, options = [], disabled }) {
  const list = options.map((o) => (Array.isArray(o) ? o : [o, o]));
  if (value && !list.some(([v]) => String(v) === String(value))) list.push([value, value]);
  return (
    <select className="senda-input" aria-label={label} disabled={disabled} value={value ?? ''} onChange={(e) => onChange(e.target.value)}>
      {all != null && <option value="">{all}</option>}
      {list.map(([v, text]) => <option key={v} value={v}>{text}</option>)}
    </select>
  );
}

/** A labelled field of a form, with the server's own sentence under it when it refused the value. */
export function FormField({ label, error, hint, children }) {
  return <label className="sm-field"><span>{label}</span>{children}{error ? <em role="alert">{error}</em> : hint ? <small>{hint}</small> : null}</label>;
}

/** Sends a change and reports what the server said. Resolves to the data, or null when it was refused. */
export function useSend() {
  const { onLogout, showToast } = useContext(AppContext);
  const [saving, setSaving] = useState(false);
  const [wrong, setWrong] = useState({});
  const send = useCallback(async (path, method, body, done) => {
    setSaving(true); setWrong({});
    try {
      const r = await adminFetch(`${API}/${path}`, { method, ...(body ? { body: JSON.stringify(body) } : {}) }, onLogout);
      if (r?.success) { if (done) showToast(done); return r.data; }
      const text = errorText(r?.error) || r?.detail || 'Not saved';
      if (r?.error?.field) setWrong({ [r.error.field]: text }); else showToast(text, 'error');
      return null;
    } catch (e) { showToast(e?.message || 'The server did not answer.', 'error'); return null; } finally { setSaving(false); }
  }, [onLogout, showToast]);
  return { send, saving, wrong };
}

/** Text that can be copied, such as a command. */
export function CopyBlock({ text, label }) {
  const { showToast } = useContext(AppContext);
  const copy = async () => { try { await navigator.clipboard.writeText(text); showToast('Copied'); } catch { showToast('The browser did not allow copying. Select the text instead.', 'error'); } };
  return <div className="sm-copy"><div><span>{label}</span><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={copy}>Copy</button></div><pre className="sm-pre">{text}</pre></div>;
}
