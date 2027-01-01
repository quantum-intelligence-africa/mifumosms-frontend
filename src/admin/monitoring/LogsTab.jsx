// Live Logs: the live view follows new entries; the history answers for a date and time. Filtering always happens on the server.
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Columns3, Download, Pause, Play, Search, SlidersHorizontal } from 'lucide-react';
import { adminFetch, AppContext, ErrorState, errorText, LoadingState, saveFile, SidePanel, useSettled, useUrlFilters } from '../core';
import { API, Denied, Fresh, ms, num, Pick, query as asQuery, stamp, Unavailable } from './parts';
import { Code, EntryFacts, person, Section, SIGNED, Steps } from './entry';

const KEEP = 500;
const TZ = 'Africa/Dar_es_Salaam';
const DAY = new Intl.DateTimeFormat('en-CA', { timeZone: TZ });
const PRESETS = [['5', 'Last 5 minutes'], ['15', 'Last 15 minutes'], ['60', 'Last hour'], ['360', 'Last 6 hours'], ['today', 'Today'], ['yesterday', 'Yesterday'], ['10080', 'Last 7 days'], ['43200', 'Last 30 days'], ['custom', 'Choose dates']];
/** The chosen period as the server takes it. Dates without an offset are read in the page's time zone, Dar es Salaam. */
function period(preset, from, to) {
  const now = new Date();
  if (preset === 'custom') return { from, to };
  if (preset === 'today') return { from: `${DAY.format(now)}T00:00`, to: now.toISOString() };
  if (preset === 'yesterday') return { from: `${DAY.format(new Date(now - 864e5))}T00:00`, to: `${DAY.format(now)}T00:00` };
  return { from: new Date(now - Number(preset || 60) * 60000).toISOString(), to: now.toISOString() };
}

const COLUMNS = [
  ['at', 'Time', (l) => <span title={l.logger}>{stamp(l.at)}</span>], ['level', 'Severity', (l) => <span className={`sm-sev ${l.level}`}>{l.level}</span>],
  ['user', 'User', (l, f) => (l.user.id ? <button type="button" className="sm-rowbtn" title="View this user's requests" onClick={(e) => f(e, { user: String(l.user.id) })}>{person(l.user)}</button> : <span className={l.kind === 'request' ? undefined : 'sm-na'}>{person(l.user)}</span>)],
  ['tenant', 'Organization', (l, f) => (l.tenant ? <button type="button" className="sm-rowbtn" title="View this organization's requests" onClick={(e) => f(e, { tenant: l.tenant.id })}>{l.tenant.name || l.tenant.id}</button> : '')],
  ['ip', 'IP', (l, f) => (l.ip && !l.ip_hidden ? <button type="button" className="sm-rowbtn sm-mono" title="View requests from this IP" onClick={(e) => f(e, { ip: l.ip })}>{l.ip}</button> : <span className="sm-mono">{l.ip}</span>)],
  ['method', 'Method', (l) => l.method], ['endpoint', 'Endpoint', (l) => <span className="sm-mono sm-cut" title={l.path || l.endpoint}>{l.endpoint && `/${l.endpoint}`}</span>], ['status', 'Status', (l) => (l.status ? <Code value={l.status}/> : '')],
  ['ms', 'Duration', (l) => (l.duration_ms != null ? ms(l.duration_ms) : '')], ['message', 'Message', (l) => <span className="sm-cut sm-msg" title={l.message}>{l.kind === 'request' && l.status < 400 ? '' : l.message}</span>],
  ['rid', 'Request ID', (l, f) => l.request_id && <button type="button" className="sm-rowbtn sm-mono" title="Show only this request" onClick={(e) => f(e, { request_id: l.request_id })}>{l.request_id.slice(0, 12)}</button>],
  ['server', 'Server', (l) => l.server], ['application', 'Application', (l) => l.application], ['service', 'Service', (l) => l.service], ['environment', 'Environment', (l) => l.environment], ['code', 'Error code', (l) => l.error_code],
];
const SHOWN = ['at', 'level', 'user', 'tenant', 'ip', 'method', 'endpoint', 'status', 'ms', 'message', 'rid'];
const KEY = 'senda.admin.logs.columns';
const remembered = () => { try { const v = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(v) && v.length ? v.filter((c) => COLUMNS.some(([id]) => id === c)) : SHOWN; } catch { return SHOWN; } };

const EMPTY = { mode: '', preset: '60', from: '', to: '', search: '', level: '', status: '', server: '', application: '', service: '', environment: '', method: '', endpoint: '', user: '', ip: '', tenant: '', auth: '', min_ms: '', code: '', request_id: '', kind: '', provider: '', fingerprint: '' };
const MORE = ['service', 'environment', 'method', 'endpoint', 'user', 'ip', 'tenant', 'auth', 'min_ms', 'code', 'request_id', 'kind', 'provider'];
const LABEL = { user: 'User', ip: 'IP', tenant: 'Organization', request_id: 'Request', fingerprint: 'One error', endpoint: 'Endpoint', code: 'Error code', provider: 'Provider', min_ms: 'At least ms', auth: 'Sign-in', kind: 'Kind', service: 'Service', environment: 'Environment', method: 'Method' };

function EntryPanel({ id, onClose, onFilter, open }) {
  const { onLogout } = useContext(AppContext);
  const [at, setAt] = useState(id);
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => { let on = true; setD(null); setError(''); adminFetch(`${API}/logs/entry/${encodeURIComponent(at)}`, {}, onLogout).then((r) => on && (r?.success ? setD(r.data) : setError(errorText(r?.error) || 'Could not be read.'))).catch((e) => on && setError(e.message)); return () => { on = false; }; }, [at, onLogout]);
  const e = d?.entry;
  return (
    <SidePanel wide title={e ? (e.kind === 'request' ? `${e.method} request` : 'Log entry') : 'Entry'} onClose={onClose} footer={e && <>
      {e.user.id && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => onFilter({ user: String(e.user.id) })}>View user requests</button>}
      {e.ip && !e.ip_hidden && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => onFilter({ ip: e.ip })}>View requests from this IP</button>}
      {e.endpoint && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => onFilter({ endpoint: e.endpoint })}>View this endpoint</button>}
      {d.group && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => open('monitoring/errors', `?id=${d.group}`)}>Open the error</button>}</>}>
      {error ? <ErrorState message={error}/> : !e ? <LoadingState/> : (
        <>
          <pre className="sm-pre">{e.message || '—'}</pre>
          <EntryFacts entry={e}/>
          {e.ip && !e.ip_hidden && <p className="sa-note" style={{ marginTop: 8 }}>An IP address is not proof of who someone is: many people can share one.</p>}
          {(d.related.length > 0) && <Section title={`Recorded for this request (${d.related.filter((x) => x.id !== e.id).length + 1})`}><Steps entries={[e, ...d.related.filter((x) => x.id !== e.id)]} current={e.id} onOpen={setAt}/></Section>}
        </>
      )}
    </SidePanel>
  );
}

export function Logs({ access }) {
  const { onLogout, showToast, setActive: open } = useContext(AppContext);
  const may = access.permissions['monitoring.logs.view'];
  const [url, setUrl] = useUrlFilters(EMPTY);
  const [typed, setTyped] = useState(url);              // what is in the boxes; the address and the server follow when typing stops
  const settled = useSettled(typed, 400);
  const [columns, setColumns] = useState(remembered);
  const [choosing, setChoosing] = useState(false);
  const [more, setMore] = useState(() => MORE.some((k) => url[k]));
  const [lines, setLines] = useState([]);
  const [held, setHeld] = useState([]);                 // arrived while the person is reading further down
  const [state, setState] = useState({ at: 0, error: '', loading: true, reason: '', next: '' });
  const [info, setInfo] = useState({ choices: {}, kept: {} });
  const [paused, setPaused] = useState(false);
  const [entry, setEntry] = useState('');
  const [saving, setSaving] = useState('');
  const history = typed.mode === 'history';
  const cursor = useRef(''), round = useRef(0), busy = useRef(false), box = useRef(null), stop = useRef(null);
  useEffect(() => { setUrl(settled); }, [settled, setUrl]);
  const filters = useMemo(() => { const { mode, preset, from, to, ...rest } = settled; return rest; }, [settled]);
  const filterKey = asQuery(filters);
  const span = useMemo(() => (settled.mode === 'history' ? period(settled.preset, settled.from, settled.to) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [settled.mode, settled.preset, settled.from, settled.to, filterKey]);
  const ready = !span || settled.preset !== 'custom' || (span.from && span.to);

  const load = useCallback(async (how) => {             // 'fresh' | 'new' (live) | 'next' (the following page of the history)
    if (!ready || (busy.current && how !== 'fresh')) return;
    if (how === 'fresh') { stop.current?.abort(); round.current += 1; }
    const mine = round.current, control = new AbortController();
    stop.current = control; busy.current = true;
    const q = asQuery({ ...filters, ...(span ? { mode: 'history', ...span, limit: 100 } : { mode: 'live' }), cursor: how === 'fresh' ? '' : cursor.current, ...(how === 'fresh' ? { choices: 1 } : {}) });
    try {
      const r = await adminFetch(`${API}/logs?${q}`, { signal: control.signal }, onLogout);
      if (mine !== round.current) return;
      if (!r?.success) { if (how === 'fresh') setLines([]); setState((s) => ({ ...s, loading: false, error: errorText(r?.error) || r?.detail || 'The server did not answer.' })); return; }
      const d = r.data;
      setInfo((i) => ({ choices: d.choices || i.choices, kept: d.kept, export: d.can_export, inspect: d.can_inspect, lost: d.not_recorded }));
      if (!d.available) { setState({ at: Date.now(), error: '', loading: false, reason: d.reason, next: '' }); return; }
      if (span) { cursor.current = d.next || ''; setLines((old) => (how === 'fresh' ? d.lines : [...old, ...d.lines])); setHeld([]); } else {
        cursor.current = d.cursor || cursor.current;
        const got = [...d.lines].reverse();
        if (how === 'fresh') { setLines(got); setHeld([]); } else if (got.length) { if ((box.current?.scrollTop || 0) > 40) setHeld((h) => [...got, ...h].slice(0, KEEP)); else setLines((old) => [...got, ...old].slice(0, KEEP)); }
      }
      setState({ at: Date.now(), error: '', loading: false, reason: '', next: d.next || '' });
    } catch (e) { if (mine === round.current && e?.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: e?.message || 'The server did not answer.' })); } finally { if (mine === round.current) busy.current = false; }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filterKey, span, ready, onLogout]);

  useEffect(() => { if (!may) return; cursor.current = ''; setState((s) => ({ ...s, loading: true, error: '', next: '' })); if (box.current) box.current.scrollTop = 0; load('fresh'); }, [load, may]);
  useEffect(() => {
    if (!may || paused || history) return undefined;
    const id = window.setInterval(() => { if (!document.hidden) load('new'); }, access.intervals.logs * 1000);
    return () => window.clearInterval(id);
  }, [load, paused, history, may, access.intervals.logs]);
  useEffect(() => () => { round.current += 1; stop.current?.abort(); }, []);

  if (!may) return <Denied what="the logs"/>;
  const set = (change) => setTyped((f) => ({ ...f, ...change }));
  const text = (k) => ({ value: typed[k], onChange: (e) => set({ [k]: e.target.value }) });
  const only = (event, change) => { event?.stopPropagation?.(); setEntry(''); setMore(true); set(change); };
  const release = () => { setLines((old) => [...held, ...old].slice(0, KEEP)); setHeld([]); if (box.current) box.current.scrollTop = 0; };
  const keep = (next) => { setColumns(next); try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* this visit only */ } };
  const save = async (kind) => {
    setSaving(kind);
    const p = span || { from: new Date(Date.now() - 3600e3).toISOString(), to: new Date().toISOString() };
    try { await saveFile(`${API}/logs/export?${asQuery({ ...filters, ...p, format_as: kind })}`, `senda-logs.${kind}`); } catch (e) { showToast(e.message || 'The export failed', 'error'); }
    setSaving('');
  };
  const shown = COLUMNS.filter(([id]) => columns.includes(id));
  const chips = Object.keys(LABEL).filter((k) => typed[k]);
  const age = state.at ? (Date.now() - state.at) / 1000 : null;
  const c = info.choices || {};
  return (
    <div>
      {history ? <div className="sm-fresh" role="status"><span className="sa-dot"/><span>History · live updates are paused{state.at ? ` · ${num(lines.length)} entries shown` : ''} · times in Dar es Salaam</span></div>
        : <Fresh live={{ at: state.at, age, stale: !!state.at && !paused && (!!state.error || age > access.intervals.logs * 3 + 2), error: state.error, paused, seconds: access.intervals.logs }}><span>Times in Dar es Salaam</span></Fresh>}
      <section className="senda-card">
        <div className="sa-bar">
          <div className="sm-views" role="group" aria-label="Mode">{[['', 'Live'], ['history', 'History']].map(([id, label]) => <button key={id} type="button" aria-pressed={typed.mode === id} className={`senda-btn senda-btn-ghost senda-btn-sm${typed.mode === id ? ' is-on' : ''}`} onClick={() => set({ mode: id })}>{label}</button>)}</div>
          {history && <Pick label="Period" value={typed.preset} onChange={(v) => set({ preset: v, ...(v === 'custom' && !typed.from ? { from: `${DAY.format(new Date())}T00:00`, to: `${DAY.format(new Date())}T23:59` } : {}) })} options={PRESETS}/>}
          {history && typed.preset === 'custom' && <><input type="datetime-local" className="senda-input" aria-label="From" {...text('from')}/><input type="datetime-local" className="senda-input" aria-label="To" {...text('to')}/></>}
          <label className="sa-search"><Search size={14}/><input className="senda-input" placeholder="Find in messages, paths and codes" aria-label="Find in messages, paths and codes" {...text('search')}/></label>
          <Pick label="Status" all="Any status" value={typed.status} onChange={(v) => set({ status: v })} options={[['errors', 'All errors'], ['4xx', '4XX errors'], ['5xx', '5XX errors'], ...[200, 400, 401, 403, 404, 409, 422, 429, 500, 502, 503, 504].map((n) => [String(n), String(n)])]}/>
          <Pick label="Severity" all="Any severity" value={typed.level} onChange={(v) => set({ level: v })} options={[['INFO', 'Info and above'], ['WARNING', 'Warnings and above'], ['ERROR', 'Errors and above'], ['CRITICAL', 'Critical']]}/>
          <Pick label="Server" all="All servers" value={typed.server} onChange={(v) => set({ server: v })} options={c.servers}/>
          <Pick label="Application" all="All applications" value={typed.application} onChange={(v) => set({ application: v })} options={c.applications}/>
          <button type="button" className={`senda-btn senda-btn-ghost senda-btn-sm${more ? ' is-on' : ''}`} aria-expanded={more} onClick={() => setMore((m) => !m)}><SlidersHorizontal size={13}/>More filters</button>
          <span className="sm-end">
            {!history && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? <><Play size={13}/>Resume</> : <><Pause size={13}/>Pause</>}</button>}
            <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" aria-expanded={choosing} onClick={() => setChoosing((v) => !v)}><Columns3 size={13}/>Columns</button>
            {info.export && <><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={!!saving} onClick={() => save('csv')}><Download size={13}/>{saving === 'csv' ? 'Saving…' : 'CSV'}</button><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={!!saving} onClick={() => save('json')}>{saving === 'json' ? 'Saving…' : 'JSON'}</button></>}
          </span>
        </div>
        {more && (
          <div className="sa-bar sm-more">
            {info.inspect && <><input className="senda-input" placeholder="User: name, email or ID" aria-label="User" {...text('user')}/><input className="senda-input" placeholder="IP address" aria-label="IP address" {...text('ip')}/></>}
            <input className="senda-input" placeholder="Organization" aria-label="Organization" {...text('tenant')}/>
            <Pick label="Sign-in" all="Any sign-in" value={typed.auth} onChange={(v) => set({ auth: v })} options={Object.entries(SIGNED)}/>
            <Pick label="Method" all="Any method" value={typed.method} onChange={(v) => set({ method: v })} options={['GET', 'POST', 'PUT', 'PATCH', 'DELETE']}/>
            <input className="senda-input" placeholder="Endpoint" aria-label="Endpoint" {...text('endpoint')}/>
            <input className="senda-input" placeholder="Error code" aria-label="Error code" {...text('code')}/>
            <input className="senda-input" placeholder="Request ID" aria-label="Request ID" {...text('request_id')}/>
            <input className="senda-input sm-small" inputMode="numeric" placeholder="Min ms" aria-label="Took at least, in milliseconds" value={typed.min_ms} onChange={(e) => set({ min_ms: e.target.value.replace(/\D/g, '') })}/>
            <Pick label="Kind" all="Every kind" value={typed.kind} onChange={(v) => set({ kind: v })} options={[['request', 'Requests'], ['log', 'Log lines'], ['database', 'Database errors'], ['provider', 'Provider errors']]}/>
            <Pick label="Service" all="All services" value={typed.service} onChange={(v) => set({ service: v })} options={c.services}/>
            <Pick label="Environment" all="All environments" value={typed.environment} onChange={(v) => set({ environment: v })} options={c.environments}/>
          </div>
        )}
        {choosing && <div className="sa-bar sm-columns" role="group" aria-label="Columns">{COLUMNS.map(([id, label]) => <label className="sm-check" key={id}><input type="checkbox" checked={columns.includes(id)} disabled={id === 'at'} onChange={(e) => keep(e.target.checked ? COLUMNS.map(([x]) => x).filter((x) => x === id || columns.includes(x)) : columns.filter((x) => x !== id))}/>{label}</label>)}<button type="button" className="sa-link" onClick={() => keep(SHOWN)}>Usual columns</button></div>}
        {chips.length > 0 && <div className="sa-bar sm-chips">{chips.map((k) => <button key={k} type="button" title="Remove this filter" onClick={() => set({ [k]: '' })}>{LABEL[k]}: {k === 'auth' ? SIGNED[typed[k]] : typed[k].slice(0, 40)} ×</button>)}<button type="button" className="clear" onClick={() => setTyped((f) => ({ ...EMPTY, mode: f.mode, preset: f.preset, from: f.from, to: f.to }))}>Clear all</button></div>}
        {typed.ip && <p className="sa-note" style={{ padding: '6px 12px 0' }}>Requests from one IP address can come from different people.</p>}
        {state.reason ? <Unavailable>{state.reason}</Unavailable> : state.error && (history || !lines.length) ? <ErrorState message={state.error} onRetry={() => load('fresh')}/> : state.loading && !lines.length ? <LoadingState/> : (
          <div className={`sm-logs${state.loading ? ' sm-stale' : ''}`} ref={box} tabIndex={0} aria-label="Entries" aria-busy={state.loading}>
            {held.length > 0 && <button type="button" className="sm-new" onClick={release}>{num(held.length)} new {held.length === 1 ? 'entry' : 'entries'}</button>}
            <table>
              <thead><tr>{shown.map(([id, label]) => <th key={id}>{label}</th>)}</tr></thead>
              <tbody>
                {lines.length === 0 && <tr><td colSpan={shown.length} className="sa-empty">{history ? 'Nothing was recorded that matches in this period.' : 'Nothing matches yet. New entries appear here as they are recorded.'}</td></tr>}
                {lines.map((l) => (
                  <tr key={l.id} className={`l-${l.level} sm-click`} onClick={() => { if (!window.getSelection()?.toString()) setEntry(l.id); }}>
                    {shown.map(([id, , cell]) => <td key={id}>{id === 'at' ? <button type="button" className="sm-rowbtn" aria-label={`Open the entry of ${stamp(l.at)}`} onClick={(e) => { e.stopPropagation(); setEntry(l.id); }}>{stamp(l.at)}</button> : cell(l, only)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {history && state.next && <div className="sa-state" style={{ minHeight: 0, padding: 10 }}><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => load('next')}>Show the next 100</button></div>}
        <p className="sa-note" style={{ padding: '8px 12px' }}>
          {info.kept.ordinary_days ? `Ordinary entries are kept for ${info.kept.ordinary_days} days, warnings and errors for ${info.kept.error_days}. ` : ''}Passwords, tokens, codes and message texts are never recorded. Opening, searching for a person and exporting are written to the audit list.{info.lost ? ` ${num(info.lost)} entries were not recorded because the application was too busy.` : ''}
          {!info.export ? '' : ' An export holds at most 5,000 entries.'}</p>
      </section>
      {entry && <EntryPanel key={entry} id={entry} onClose={() => setEntry('')} onFilter={(change) => only(null, change)} open={open}/>}
    </div>
  );
}
