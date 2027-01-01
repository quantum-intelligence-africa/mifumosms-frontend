import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ArrowDown, ArrowUp, CheckCircle2, Clock, CreditCard, Hourglass, RefreshCw, X, XCircle } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import { adminFetch, getToken, VOICE_BASE_URL } from './api';

export { adminFetch, voiceAdminFetch, getToken, rememberedFetch, lastAnswer, saveFile, fetchFile, saveBlob, openBlob, LS_KEY, BASE_URL, VOICE_BASE_URL } from './api';

// ─── Constants ────────────────────────────────────────────────────────────────
// MBT palette: restrained blue accent (used sparingly for focus, links, tabs, charts). Primary surfaces are dark charcoal.
export const BRAND   = '#0A5CDB';

export const BRAND2  = '#084BB3';

   // charcoal — primary buttons + active navigation (MBT --blue)
export const GREEN   = '#1E8E52';

export const AMBER   = '#B7791F';

export const RED     = '#C5362C';

export const VIOLET  = '#6D5BD0';

export const CYAN    = '#0E8BA8';

export const PINK    = '#B5467F';

export const ORANGE  = '#C2611A';

export function compactNumber(n) {
  if (n == null || Number.isNaN(n)) return '—';
  const abs = Math.abs(n);
  if (abs >= 1_000_000_000) return `${+(n / 1_000_000_000).toFixed(1)}B`;
  if (abs >= 1_000_000)     return `${+(n / 1_000_000).toFixed(1)}M`;
  return Math.round(n).toLocaleString();
}

// ─── App Context ───────────────────────────────────────────────────────────────
export const AppContext = React.createContext({ showToast: () => {}, onLogout: () => {}, adminInfo: null, setActive: () => {} });

// ─── Loading / Error helpers ───────────────────────────────────────────────────
export function LoadingState({ label = 'Loading…' }) {
  return <div className="sa-state" role="status"><Spinner size={16} color={BRAND}/> {label}</div>;
}

// A connection library's own words (addresses, retries, traces) mean nothing to staff; the server's log keeps them.
const readable = (m) => (/ConnectionPool|Max retries|Traceback|ProxyError|Failed to fetch|NetworkError/i.test(String(m)) ? 'The server or provider did not answer.' : m);

export function ErrorState({ message, onRetry }) {
  return (
    <div className="sa-state" role="alert">
      <AlertTriangle size={16} color={AMBER}/>
      <span><b>Could not load this.</b> {readable(message)}</span>
      {onRetry && <button className="senda-btn senda-btn-ghost senda-btn-sm" onClick={onRetry}>Try again</button>}
    </div>
  );
}

// ─── Hooks ────────────────────────────────────────────────────────────────────
export function useBreakpoint() {
  const get = () => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1200;
    return w < 640 ? 'mobile' : w < 1024 ? 'tablet' : 'desktop';
  };
  const [bp, setBp] = useState(get);
  useEffect(() => {
    const h = () => setBp(get());
    window.addEventListener('resize', h);
    return () => window.removeEventListener('resize', h);
  }, []);
  return bp;
}

// ─── Spinner ──────────────────────────────────────────────────────────────────
export function Spinner({ size=20, color='#fff' }) {
  return (
    <div className="senda-spin" style={{
      width:size, height:size, borderRadius:'50%',
      border:`2.5px solid ${color}33`,
      borderTopColor:color,
    }}/>
  );
}

// ─── Custom Tooltip ───────────────────────────────────────────────────────────
export function ChartTooltip({ active, payload, label, prefix='', suffix='' }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{background:'#1e293b',border:'none',borderRadius:6,padding:'7px 12px',boxShadow:'0 8px 24px rgba(0,0,0,.25)'}}>
      <p style={{color:'#64748b',fontSize:12,fontWeight:600,marginBottom:6}}>{label}</p>
      {payload.map((p,i)=>(
        <div key={i} style={{display:'flex',alignItems:'center',gap:8,marginTop:3}}>
          <div style={{width:8,height:8,borderRadius:'50%',background:p.color||p.fill,flexShrink:0}}/>
          <span style={{color:'#e2e8f0',fontSize:12,fontWeight:500}}>{p.name}</span>
          <span style={{color:'#f1f5f9',fontSize:13,fontWeight:600,marginLeft:'auto'}}>
            {prefix}{typeof p.value==='number' ? p.value.toLocaleString() : p.value}{suffix}
          </span>
        </div>
      ))}
    </div>
  );
}

// ─── Section Header ───────────────────────────────────────────────────────────
export function SectionHeader({ title, subtitle, actions }) {
  return (
    <div className="sa-section">
      <h3>{title}</h3>
      {subtitle && <span className="sa-note">{subtitle}</span>}
      {actions && <div className="sa-actions">{actions}</div>}
    </div>
  );
}

// The top of a page. The title is already in the header bar, so a page only says what the title cannot:
// its actions (shown in the header bar, or above the content on a phone) and, rarely, one short note.
export function PageHead({ note, children }) {
  const [slot, setSlot] = useState(null);
  // Before the first paint, so that the buttons never appear in the page first and then jump to the header.
  useLayoutEffect(() => { setSlot(document.getElementById('sa-header-actions')); }, []);
  const small = useBreakpoint() === 'mobile';
  return (
    <>
      {children && (small || !slot
        ? <div className="sa-actions sa-actions-top">{children}</div>
        : createPortal(<div className="sa-actions">{children}</div>, slot))}
      {note && <p className="sa-note sa-pagenote">{note}</p>}
    </>
  );
}

// ─── Status Badge ─────────────────────────────────────────────────────────────
export function Badge({ status }) {
  const map = {
    completed:       ['badge-green',  'Completed'],
    approved:        ['badge-green',  'Approved'],
    success:         ['badge-green',  'Success'],
    active:          ['badge-green',  'Active'],
    sent:            ['badge-green',  'Sent'],
    failed:          ['badge-red',    'Failed'],
    rejected:        ['badge-red',    'Rejected'],
    suspended:       ['badge-red',    'Suspended'],
    pending:         ['badge-amber',  'Pending'],
    processing:      ['badge-blue',   'Processing'],
    await_payment:   ['badge-orange', 'Await Payment'],
    require_changes: ['badge-cyan',   'Require Changes'],
    promotional:     ['badge-violet', 'Promo'],
    transactional:   ['badge-blue',   'Trans'],
    super_admin:     ['badge-red',    'Super Admin'],
    admin:           ['badge-violet', 'Admin'],
    partner:         ['badge-cyan',   'Partner'],
    user:            ['badge-blue',   'User'],
    deleted:         ['badge-gray',   'Deleted'],
    platinum:        ['badge-violet', 'Platinum'],
    gold:            ['badge-amber',  'Gold'],
    silver:          ['badge-gray',   'Silver'],
    expired:         ['badge-red',    'Expired'],
    expiring_soon:   ['badge-amber',  'Expiring Soon'],
    cancelled:       ['badge-gray',   'Cancelled'],
    refunded:        ['badge-gray',   'Refunded'],
    exhausted:       ['badge-orange', 'Exhausted'],
    skipped:         ['badge-gray',   'Skipped'],
  };
  const [cls, label] = map[status?.toLowerCase()] || ['badge-gray', status];
  return <span className={`senda-badge ${cls}`}>{label}</span>;
}

export function fmtTzs(n) {
  return `TZS ${Math.round(Number(n || 0)).toLocaleString('en-US')}`;
}

// Today's date in East Africa, as YYYY-MM-DD.
export function todayIso() { return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10); }

// ─── Sender IDs Tab ───────────────────────────────────────────────────────────
export const STATUS_META = {
  approved:        { label:'Approved',        color:GREEN,   bg:'#E9F5EE', Icon:CheckCircle2, desc:'Active & live on network'         },
  pending:         { label:'Pending Review',  color:AMBER,   bg:'#FCF3E3', Icon:Hourglass,    desc:'Awaiting admin review'            },
  processing:      { label:'Processing',      color:BRAND,   bg:'#EEF4FD', Icon:RefreshCw,    desc:'An admin is working on it now'    },
  await_payment:   { label:'Await Payment',   color:ORANGE,  bg:'#ffedd5', Icon:CreditCard,   desc:'Invoice issued, payment pending'  },
  rejected:        { label:'Rejected',        color:RED,     bg:'#FBECEB', Icon:XCircle,      desc:'Declined — policy violation'      },
  require_changes: { label:'Require Changes', color:CYAN,    bg:'#cffafe', Icon:Clock,        desc:'Admin requested document changes' },
};

// Button meta per target status (label + colour + icon).
export const SENDER_ACTION_META = {
  approved:        { label:'Approve',            color:GREEN,  Icon:CheckCircle2 },
  rejected:        { label:'Reject',             color:RED,    Icon:XCircle      },
  require_changes: { label:'Request Changes',    color:CYAN,   Icon:Clock        },
  processing:      { label:'Move to Processing', color:BRAND,  Icon:RefreshCw    },
  await_payment:   { label:'Await Payment',      color:ORANGE, Icon:CreditCard   },
  pending:         { label:'Move to Pending',    color:AMBER,  Icon:Hourglass    },
};

export function Field({ label, value }) {
  return (
    <div>
      <p style={{fontSize:12,color:'#64748b',fontWeight:600,marginBottom:3}}>{label}</p>
      <p style={{fontSize:13,color:'#0f172a',fontWeight:600}}>{value}</p>
    </div>
  );
}

 // ISO: Mon=0 … Sun=6

export const FIELD_LABEL = {display:'block',fontSize:12,fontWeight:600,color:'#64748b',marginBottom:6};

// Low-balance customers, free-credit expiry customers, and notification
// history/delivery-status — backed by /api/admin/v1/low-credit-warning/customers,
// /api/admin/v1/free-credit-expiry/customers and /api/admin/v1/system-sms-logs.
// Matches the SendaAdminPagination envelope: {success, data: [...], meta: {total, has_next, ...}}.
export function usePagedList(basePath, extraParams, onLogout) {
  const [rows, setRows]       = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError]     = useState(null);
  const [page, setPage]       = useState(1);
  const [hasNext, setHasNext] = useState(false);
  const [count, setCount]     = useState(0);
  const [summary, setSummary] = useState(null);
  const [pageSize, setPageSize] = useAdminPageSize(`list:${basePath}`, 20);
  const paramsKey = JSON.stringify(extraParams);
  const latest = useRef(0);

  const fetchPage = useCallback((p) => {
    const turn = ++latest.current;   // a slow answer to an earlier filter must not replace a newer one
    setLoading(true); setError(null);
    const qs = new URLSearchParams({ ...extraParams, page: String(p), limit: String(pageSize) });
    return adminFetch(`${basePath}?${qs.toString()}`, {}, onLogout)
      .then(res => {
        if (turn !== latest.current) return;
        if (res.success) {
          setRows(Array.isArray(res.data) ? res.data : []);
          setHasNext(!!res.meta?.has_next);
          setCount(res.meta?.total || 0);
          setSummary(res.summary || null);
        } else {
          setError(res.error?.message || 'Failed to load data.');
        }
      })
      .catch(e => { if (turn === latest.current) setError(e.message); })
      .finally(() => { if (turn === latest.current) setLoading(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [basePath, paramsKey, onLogout, pageSize]);

  // New filters start at page 1, in the same step, so that the old page number is not asked for first.
  const [paramsOfPage, setParamsOfPage] = useState(paramsKey);
  if (paramsOfPage !== paramsKey) { setParamsOfPage(paramsKey); setPage(1); }
  useEffect(() => { fetchPage(page); }, [fetchPage, page]);

  return { rows, loading, error, page, setPage, hasNext, count, summary, pageSize, setPageSize, reload: () => fetchPage(page) };
}

// Rows-per-page choices for every admin list; the servers accept up to 1000 per request.
const PAGE_SIZE_CHOICES = [20, 50, 100, 200, 500, 1000];

// A page size the admin picked, remembered in this browser per list (storage trouble just means the default).
export function useAdminPageSize(key, fallback = 50) {
  const storageKey = `senda.admin.pageSize.${key}`;
  const [size, setSizeState] = useState(() => {
    try { const n = Number(localStorage.getItem(storageKey)); return PAGE_SIZE_CHOICES.includes(n) ? n : fallback; } catch { return fallback; }
  });
  const setSize = useCallback((n) => {
    setSizeState(n);
    try { localStorage.setItem(storageKey, String(n)); } catch { /* keep it for this visit only */ }
  }, [storageKey]);
  return [size, setSize];
}

export function PagerFooter({ page, setPage, hasNext, count, label, pageSize, setPageSize }) {
  if (count === 0 && page === 1) return null;
  const pages = pageSize ? Math.max(1, Math.ceil(count / pageSize)) : null;
  return (
    <div className="sa-pager">
      <span>{count.toLocaleString()} {label}</span>
      {setPageSize && (
        <label>
          Rows
          <select className="senda-input" value={pageSize} onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}>
            {PAGE_SIZE_CHOICES.map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      )}
      <div>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={page<=1} onClick={()=>setPage(p=>Math.max(1,p-1))}>Previous</button>
        <span>Page {page}{pages ? ` of ${pages}` : ''}</span>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" disabled={!hasNext} onClick={()=>setPage(p=>p+1)}>Next</button>
      </div>
    </div>
  );
}

// Admin test bench for an external Swahili ASR (speech-to-text) server. Paste the current model URL + key (the dev tunnel
// rotates, so these live in the UI, not a redeploy), upload a clip, and see the transcription + how long it took. The key is
// sent only to our backend, which forwards it to the model — it never reaches the model straight from the browser.
// What went wrong, as text: the fetch helpers return either a sentence or { code, message }.
export function errorText(e) {
  if (!e) return '';
  if (typeof e === 'string') return e;
  return String(e.message || e.detail || e.code || 'Something went wrong.');
}

// Voice Test (SENDA staff): hear SENDA's own Swahili voices and pick one. Lists the voices the voice server has, then
// speaks a sentence in the chosen one. The key goes only to the SENDA server, which forwards it; nothing is saved there.
// One sentence in SENDA's own Swahili voice. Making it outlasts a web request, so the server makes it in the background and we ask
// until it is ready. Returns { res } (the audio), { error }, or null when the page was left.
export async function makeSendaSpeech(text, voice, alive) {
  const call = (path, method, body) => {
    const token = getToken();
    return fetch(`${VOICE_BASE_URL}${path}`, {
      method, credentials: 'include',
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  };
  const started = await call('/voice/admin/tts-test/', 'POST', { text, voice });
  const info = await started.json().catch(() => ({}));
  if (!started.ok || !info.job) return { error: info?.detail || `Request failed (${started.status}).` };
  const giveUpAt = Date.now() + 6 * 60 * 1000;
  while (alive()) {
    let answer = null;
    try { answer = await call(`/voice/admin/tts-test/?job=${info.job}`, 'GET'); } catch { /* a network blip: ask again */ }
    if (answer && answer.ok && (answer.headers.get('content-type') || '').includes('audio')) return { res: answer };
    if (answer && answer.status !== 202 && answer.status < 500) {
      const body = await answer.json().catch(() => ({}));
      return { error: body?.detail || `Request failed (${answer.status}).` };
    }
    if (Date.now() > giveUpAt) return { error: 'The audio is taking too long. Try again in a few minutes.' };
    await new Promise(resolve => setTimeout(resolve, 3000));
  }
  return null;
}

// ─── Admin page kit: the same few building blocks on every page, so pages look and behave alike ───
// Tiles: a row of key figures. A tile with onClick is a filter shortcut (the selected one is outlined).
export function StatTiles({ items }) {
  return (
    <div className="senda-stat-grid">
      {items.map(t => {
        const Tag = t.onClick ? 'button' : 'div';
        return (
          <Tag key={t.label} type={t.onClick ? 'button' : undefined} onClick={t.onClick} aria-pressed={t.onClick ? !!t.selected : undefined}
            className={`senda-stat${t.selected ? ' selected' : ''}`}>
            <div className="senda-stat-label">{t.label}</div>
            <div className="senda-stat-value" style={t.tone ? { color: t.tone } : undefined}>{t.value}</div>
            {t.hint && <div className="senda-stat-desc" title={typeof t.hint === 'string' ? t.hint : undefined}>{t.hint}</div>}
          </Tag>
        );
      })}
    </div>
  );
}

// A small status label: tone is one of green, red, amber, blue, grey.
export function ToneBadge({ tone = 'grey', children, title }) {
  return <span title={title} className={`senda-badge badge-${tone === 'grey' ? 'gray' : tone}`}>{children}</span>;
}

// Every date and time in the portal is East Africa Time, whatever the clock of the computer says.
const TZ = 'Africa/Dar_es_Salaam';
const DAY = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric' });
const DAY_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
const asDate = (d) => { const x = d ? new Date(d) : null; return x && !Number.isNaN(x.getTime()) ? x : null; };
export const fmtDay = (d) => { const x = asDate(d); return x ? DAY.format(x) : '—'; };
export const fmtDate = (d) => { const x = asDate(d); return x ? DAY_TIME.format(x) : '—'; };

/** A value that follows `value` once it has stopped changing, so a search asks the server once and not for every letter. */
export function useSettled(value, ms = 300) {
  const [settled, setSettled] = useState(value);
  useEffect(() => { const t = setTimeout(() => setSettled(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return settled;
}

/** Filters kept in the address (/admin/page?status=pending), so that a link, a reload and the back button show the same list. */
export function useUrlFilters(defaults) {
  const { search, pathname } = useLocation();
  const navigate = useNavigate();
  const values = useMemo(() => {
    const q = new URLSearchParams(search);
    return Object.fromEntries(Object.entries(defaults).map(([k, v]) => [k, q.get(k) ?? v]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);
  const set = useCallback((change) => {
    const q = new URLSearchParams(window.location.search);
    for (const [k, v] of Object.entries(change)) { if (v == null || v === '' || v === defaults[k]) q.delete(k); else q.set(k, v); }
    navigate({ pathname, search: q.toString() }, { replace: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [navigate, pathname]);
  return [values, set];
}

/** Details of one row, beside the list. Closes on Escape, on the cross and on a click outside. */
export function SidePanel({ title, onClose, footer, children, wide }) {
  const box = useRef(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const before = document.activeElement;
    box.current?.focus();
    const key = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const stops = [...box.current.querySelectorAll('button:not(:disabled),a[href],input,select,textarea')];
      const edge = e.shiftKey ? stops[0] : stops[stops.length - 1];
      if (document.activeElement === edge || document.activeElement === box.current) {
        e.preventDefault();
        (e.shiftKey ? stops[stops.length - 1] : stops[0])?.focus();
      }
    };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.({ preventScroll: true }); };
  }, []);
  return createPortal(
    <>
      <div className="sa-veil" style={{ zIndex: 400 }} onClick={onClose}/>
      <section ref={box} className={`sa-side-panel${wide ? ' wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <header><h2>{title}</h2><button type="button" className="sa-icon" aria-label="Close" onClick={onClose}><X size={18}/></button></header>
        <div>{children}</div>
        {footer && <footer>{footer}</footer>}
      </section>
    </>,
    document.body,
  );
}

/** Name and value pairs. Pairs without a value are left out. */
export function Facts({ items }) {
  return <dl className="sa-kv">{items.filter(([, v]) => v != null && v !== '').map(([k, v]) => <React.Fragment key={k}><dt>{k}</dt><dd>{v}</dd></React.Fragment>)}</dl>;
}

/** The heading of a column that the server can sort by. */
export function SortHead({ id, label, filters, setFilters, className }) {
  const on = filters.sort === id, up = on && filters.order === 'asc';
  return (
    <th className={className} aria-sort={on ? (up ? 'ascending' : 'descending') : 'none'}>
      <button type="button" className="sa-sort" onClick={() => setFilters({ sort: id, order: on && !up ? 'asc' : 'desc' })}>
        {label}{on && (up ? <ArrowUp size={12}/> : <ArrowDown size={12}/>)}
      </button>
    </th>
  );
}

// The name a new provider gets until the admin types their own (shared by the provider forms below).
export const defaultNameFor = (type) => ({ huggingface: 'Hugging Face', elevenlabs: 'ElevenLabs', openai: 'OpenAI', anthropic: 'Anthropic Claude' }[type] || type);

// ─── Sidebar ──────────────────────────────────────────────────────────────────
// ─── Broadcast Tab (Admin Broadcast Messaging) ──────────────────────────────
export const BROADCAST_API = '/api/admin/v1';

export function smsSegments(text) {
  const len = (text || '').length;
  if (len === 0) return { len:0, segments:0 };
  // GSM-7 single 160 / multipart 153 (approximation; matches portal display).
  const segments = len <= 160 ? 1 : Math.ceil(len / 153);
  return { len, segments };
}

// Build + trigger a CSV download. UTF-8 with BOM so Excel reads Swahili / accented
// names correctly. `headers` is an array of column titles, `rows` is array of
// arrays whose order matches `headers`.
export function downloadEngagementCsv(filename, headers, rows) {
  const escape = (c) => `"${String(c == null ? '' : c).replace(/"/g, '""')}"`;
  const lines = [headers.map(escape).join(',')];
  rows.forEach(row => lines.push(row.map(escape).join(',')));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function Toast({ message, type = 'success', onDone }) {
  useEffect(() => {
    // An error stays longer: it usually has to be read, not just noticed.
    const t = setTimeout(onDone, type === 'error' ? 7000 : 3500);
    return () => clearTimeout(t);
  }, [onDone, type]);
  return <div className={`sa-toast ${type}`} role={type === 'error' ? 'alert' : 'status'}>{message}</div>;
}
