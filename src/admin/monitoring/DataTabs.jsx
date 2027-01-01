// Database, API Performance, Live Logs, Errors and Alerts.
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Copy, Download, Pause, Play, Search } from 'lucide-react';
import { adminFetch, AppContext, ErrorState, errorText, Facts, LoadingState, saveFile, SidePanel, ToneBadge, useSettled } from '../core';
import { API, bytes, clock, Fresh, LineChart, ms, num, Panel, pct, RangePick, span, stamp, TONE, Unavailable, useLive, withUnit } from './parts';

const Denied = ({ what }) => <div className="senda-card"><Unavailable>You do not have access to {what}. A super admin can give it under Access on the Overview tab.</Unavailable></div>;
const Table = ({ head, children, empty, rows }) => (rows === 0 ? <Unavailable>{empty}</Unavailable> : (
  <div className="senda-table-wrap"><table className="senda-table"><thead><tr>{head.map(([label, right]) => <th key={label} className={right ? 'sm-num' : undefined}>{label}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
));

// ── Database ────────────────────────────────────────────────────────────
export function Database({ access }) {
  const [detail, setDetail] = useState(false);
  const live = useLive(access.permissions['monitoring.database.view'] ? `database${detail ? '?detail=1' : ''}` : '', access.intervals.database);
  if (!access.permissions['monitoring.database.view']) return <Denied what="database diagnostics"/>;
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading the database's own statistics…"/>;
  if (!d.available) return <div className="senda-card"><Unavailable>{d.reason}</Unavailable></div>;
  const o = d.overview, a = d.activity, x = d.detail;
  const problems = [...(o.problems || []), ...(a.problems || [])];
  return (
    <div>
      <Fresh live={live}><span>Read-only. Nothing here can change, cancel or stop anything in the database.</span></Fresh>
      <div className="sa-stack">
        {problems.length > 0 && <div className="sa-warn">Some figures could not be read by the application's database user: {problems.map((p) => p.part).join(', ')}.</div>}
        <div className="sa-cols">
          <Panel className="w6" title="Database" stale={live.stale}>
            <div className="sa-panel-body"><Facts items={[
              ['Name', o.name], ['PostgreSQL', o.version], ['Size', bytes(o.size_bytes)], ['Running since', stamp(o.started_at)], ['A trivial query takes', ms(o.ping_ms)],
              ['Reads answered from memory', pct(o.cache_hit_percent)], ['Deadlocks since the statistics began', num(o.deadlocks)],
              ['Temporary files written', `${num(o.temp_files)} (${bytes(o.temp_bytes)})`], ['Transactions', `${num(o.commits)} committed, ${num(o.rollbacks)} rolled back`],
            ]}/></div>
          </Panel>
          <Panel className="w6" title="Connections" stale={live.stale} note={`${num(o.connections)} of ${num(o.max_connections)} on the database server (${pct(o.connections_percent)})`}>
            <div className="sa-panel-body"><Facts items={[
              ...(o.by_state || []).map((s) => [`This database: ${s.state}`, num(s.n)]),
              ['Sessions waiting for a lock', num(o.locks_waiting)],
            ]}/></div>
          </Panel>
        </div>
        <Panel title={`Transactions open longer than ${a.min_seconds} s`} stale={live.stale}>
          <Table rows={a.long_running.length} empty="None right now." head={[['Session'], ['State'], ['Open for', 1], ['Query running for', 1], ['Waiting on'], ['Query (values removed)']]}>
            {a.long_running.map((r) => <tr key={r.pid}><td>{r.pid}</td><td>{r.state}</td><td className="sm-num">{span(r.transaction_seconds)}</td><td className="sm-num">{span(r.query_seconds)}</td><td>{r.wait_event || '—'}</td><td className="sm-mono sm-route">{r.query}</td></tr>)}
          </Table>
        </Panel>
        <Panel title="Sessions blocked by another session" stale={live.stale}>
          <Table rows={a.blocked.length} empty="None right now." head={[['Session'], ['Waiting', 1], ['On'], ['Blocked by'], ['Query (values removed)']]}>
            {a.blocked.map((r) => <tr key={r.pid}><td>{r.pid}</td><td className="sm-num">{span(r.waiting_seconds)}</td><td>{r.relation || r.locktype} ({r.mode})</td><td>{(r.blocked_by || []).join(', ')}</td><td className="sm-mono sm-route">{r.query}</td></tr>)}
          </Table>
        </Panel>
        {!detail ? (
          <div className="senda-card"><div className="sa-state"><span>Slow queries, table sizes and index use are heavier to read, so they load only when asked for and are then read at most once a minute.</span>
            <button type="button" className="senda-btn senda-btn-ghost" onClick={() => setDetail(true)}>Load tables, indexes and slow queries</button></div></div>
        ) : !x ? <LoadingState/> : (
          <>
            <Panel title="Queries that took the most time" note={`Read ${clock(x.read_at)}`} stale={live.stale}>
              {!x.slow_queries.available ? <Unavailable>{x.slow_queries.reason}</Unavailable> : (
                <Table rows={x.slow_queries.queries.length} empty="No query statistics yet." head={[['Query (values removed)'], ['Calls', 1], ['Total', 1], ['Average', 1], ['Slowest', 1], ['Rows', 1]]}>
                  {x.slow_queries.queries.map((q) => <tr key={q.id}><td className="sm-mono sm-route">{q.query}</td><td className="sm-num">{num(q.calls)}</td><td className="sm-num">{ms(Number(q.total_ms))}</td><td className="sm-num">{ms(Number(q.mean_ms))}</td><td className="sm-num">{ms(Number(q.max_ms))}</td><td className="sm-num">{num(q.rows)}</td></tr>)}
                </Table>
              )}
            </Panel>
            <Panel title="Largest tables" stale={live.stale}>
              <Table rows={x.tables.length} empty="No tables." head={[['Table'], ['Size', 1], ['Indexes', 1], ['Rows (estimate)', 1], ['Whole-table reads', 1], ['Index reads', 1], ['Dead rows', 1], ['Last cleaned']]}>
                {x.tables.map((t) => <tr key={t.table}><td>{t.table}</td><td className="sm-num">{bytes(t.total_bytes)}</td><td className="sm-num">{bytes(t.index_bytes)}</td><td className="sm-num">{num(Math.max(t.rows_estimate, 0))}</td><td className="sm-num">{num(t.seq_scan)}</td><td className="sm-num">{num(t.idx_scan)}</td><td className="sm-num">{num(t.dead_rows)}</td><td>{t.last_autovacuum ? stamp(t.last_autovacuum) : '—'}</td></tr>)}
              </Table>
            </Panel>
            <div className="sa-cols">
              <Panel className="w6" title="Large tables often read row by row" note="Things to look at, not a verdict" stale={live.stale}>
                <Table rows={x.indexes.often_scanned.length} empty="None found in the statistics." head={[['Table'], ['Whole-table reads', 1], ['Rows per read', 1], ['Rows', 1]]}>
                  {x.indexes.often_scanned.map((t) => <tr key={t.table}><td>{t.table}</td><td className="sm-num">{num(t.seq_scan)}</td><td className="sm-num">{num(t.rows_per_scan)}</td><td className="sm-num">{num(t.live_rows)}</td></tr>)}
                </Table>
              </Panel>
              <Panel className="w6" title="Indexes not used since the statistics began" note="Nothing is dropped from here" stale={live.stale}>
                <Table rows={x.indexes.unused.length + x.indexes.invalid.length} empty="None larger than 1 MB." head={[['Index'], ['Table'], ['Size', 1]]}>
                  {x.indexes.invalid.map((i) => <tr key={i.index}><td>{i.index} <ToneBadge tone="red">invalid</ToneBadge></td><td>{i.table}</td><td className="sm-num">—</td></tr>)}
                  {x.indexes.unused.map((i) => <tr key={i.index}><td>{i.index}</td><td>{i.table}</td><td className="sm-num">{bytes(i.bytes)}</td></tr>)}
                </Table>
              </Panel>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// ── API performance ─────────────────────────────────────────────────────
const SORTS = [['count', 'Most requests'], ['p95_ms', 'Slowest (95%)'], ['avg_ms', 'Slowest on average'], ['error_rate', 'Most server errors'], ['slow', 'Most over 1 s']];
export function ApiPerformance({ access }) {
  const [minutes, setMinutes] = useState(15);
  const [sort, setSort] = useState('count');
  const [text, setText] = useState('');
  const search = useSettled(text.trim(), 350);
  const live = useLive(`api-performance?minutes=${minutes}&sort=${sort}${search ? `&search=${encodeURIComponent(search)}` : ''}`, access.intervals.api);
  const voice = useLive(`/voice/admin/monitoring/?minutes=${minutes}`, 30, { voice: true });
  const d = live.data;
  const bar = (
    <div className="sa-bar">
      <label className="sa-search"><Search size={14}/><input className="senda-input" style={{ paddingLeft: 28, width: '100%' }} placeholder="Find an address" aria-label="Find an address" value={text} onChange={(e) => setText(e.target.value)}/></label>
      <RangePick value={minutes} onChange={setMinutes}/>
      <select className="senda-input" aria-label="Order" value={sort} onChange={(e) => setSort(e.target.value)}>{SORTS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select>
    </div>
  );
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading request timings…"/>;
  if (!d.available) return <div className="senda-card"><Unavailable>{d.reason}</Unavailable></div>;
  const t = d.total;
  const series = d.series.map((p) => ({ ...p, per_minute: p.count / (d.step_seconds / 60) }));
  return (
    <div>
      <Fresh live={live}/>
      <div className="sa-stack">
        <Panel title={`All addresses, last ${RANGE_LABEL(minutes)}`} stale={live.stale}>
          <div className="sa-panel-body" style={{ paddingBottom: 0 }}><Facts items={[
            ['Requests', `${num(t.count)} (${num(t.per_minute, 1)} a minute)`],
            ['Response time', t.count ? `average ${ms(t.avg_ms)} · median ${ms(t.p50_ms)} · 95% under ${ms(t.p95_ms)} · 99% under ${ms(t.p99_ms)}` : 'No requests in this period'],
            ['Server errors (5xx)', t.count ? `${num(t.errors)} (${pct(t.error_rate)})` : '—'], ['Slower than 1 s', t.count ? num(t.slow) : '—'], ['Slower than 30 s', t.count ? num(t.timeouts) : '—'],
          ]}/></div>
          <div className="sm-charts">
            <LineChart points={series} field="per_minute" label="Requests a minute" format={(v) => num(v, 1)}/>
            <LineChart points={series} field="p95_ms" label="95% of requests finished within" format={ms}/>
            <LineChart points={series} field="errors" label="Server errors" format={(v) => num(v)} color="#C5362C"/>
          </div>
          <p className="sa-note" style={{ padding: '0 12px 12px' }}>{d.measured}</p>
        </Panel>
        {d.findings.length > 0 && (
          <Panel title="Worth a look" note="From the measurements only; no cause is assumed" stale={live.stale}>
            <ul className="sa-list">{d.findings.map((f, i) => <li key={i}><span className={`sa-dot ${f.kind === 'errors' ? 'down' : 'warning'}`}/><div style={{ minWidth: 0 }}><span className="sm-mono">{f.route.replace(' ', ' /')}</span><div className="sa-note">{f.evidence}</div></div></li>)}</ul>
          </Panel>
        )}
        <section className="senda-card">
          {bar}
          <div className={live.stale ? 'sm-stale' : undefined}>
            <Table rows={d.routes.length} empty={search ? 'No address matches.' : 'No requests were answered in this period.'}
              head={[['Address'], ['Requests', 1], ['A minute', 1], ['Average', 1], ['Median', 1], ['95%', 1], ['99%', 1], ['Errors', 1], ['Error rate', 1], ['Over 1 s', 1], ['Over 30 s', 1]]}>
              {d.routes.map((r) => (
                <tr key={`${r.method} ${r.route}`}><td className="sm-mono sm-route"><b>{r.method}</b> /{r.route}</td><td className="sm-num">{num(r.count)}</td><td className="sm-num">{num(r.per_minute, 1)}</td><td className="sm-num">{ms(r.avg_ms)}</td>
                  <td className="sm-num">{ms(r.p50_ms)}</td><td className="sm-num">{ms(r.p95_ms)}</td><td className="sm-num">{ms(r.p99_ms)}</td><td className="sm-num">{num(r.errors)}</td><td className="sm-num">{pct(r.error_rate)}</td><td className="sm-num">{num(r.slow)}</td><td className="sm-num">{num(r.timeouts)}</td></tr>
              ))}
            </Table>
            {d.route_count > d.routes.length && <p className="sa-note" style={{ padding: 12 }}>Showing {d.routes.length} of {num(d.route_count)} addresses. Use the search to narrow down.</p>}
          </div>
        </section>
        <Panel title="Calls pages (answered by the voice server)" stale={voice.stale} note={voice.data ? `Voice server ${voice.data.host} · read ${clock(voice.at / 1000)}` : undefined}>
          {!voice.data ? <Unavailable>{voice.missing ? 'The voice server does not report its timings yet. It starts once the voice server has this update too.' : voice.denied ? 'The voice server did not accept your access to System Monitoring.' : voice.error ? `The voice server did not answer from this browser (${voice.error})` : 'Asking the voice server…'}</Unavailable>
            : !voice.data.api.available ? <Unavailable>{voice.data.api.reason}</Unavailable> : (
              <>
                <Table rows={voice.data.api.calls.length} empty="No call-related address of the voice server was requested in this period." head={[['Address'], ['Requests', 1], ['Average', 1], ['Median', 1], ['95%', 1], ['99%', 1], ['Errors', 1], ['Over 1 s', 1]]}>
                  {voice.data.api.calls.map((r) => <tr key={`${r.method} ${r.route}`}><td className="sm-mono sm-route"><b>{r.method}</b> /{r.route}</td><td className="sm-num">{num(r.count)}</td><td className="sm-num">{ms(r.avg_ms)}</td><td className="sm-num">{ms(r.p50_ms)}</td><td className="sm-num">{ms(r.p95_ms)}</td><td className="sm-num">{ms(r.p99_ms)}</td><td className="sm-num">{num(r.errors)}</td><td className="sm-num">{num(r.slow)}</td></tr>)}
                </Table>
                <p className="sa-note" style={{ padding: '8px 12px' }}>The customer Calls list is the address <span className="sm-mono">GET /api/voice/calls/</span>. All voice server addresses together: {num(voice.data.api.total.count)} requests, 95% under {ms(voice.data.api.total.p95_ms)}, {num(voice.data.api.total.errors)} server errors.</p>
              </>
            )}
          {d.calls.routes.length > 0 && (
            <Table rows={d.calls.routes.length} empty="" head={[['Call-related address of this server'], ['Requests', 1], ['Median', 1], ['95%', 1], ['Errors', 1]]}>
              {d.calls.routes.map((r) => <tr key={`${r.method} ${r.route}`}><td className="sm-mono sm-route"><b>{r.method}</b> /{r.route}</td><td className="sm-num">{num(r.count)}</td><td className="sm-num">{ms(r.p50_ms)}</td><td className="sm-num">{ms(r.p95_ms)}</td><td className="sm-num">{num(r.errors)}</td></tr>)}
            </Table>
          )}
        </Panel>
      </div>
    </div>
  );
}
const RANGE_LABEL = (m) => (m < 60 ? `${m} minutes` : m < 1440 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${m / 1440} day${m === 1440 ? '' : 's'}`);

// ── Live logs ───────────────────────────────────────────────────────────
const KEEP = 1000;
export function Logs({ access }) {
  const { onLogout, showToast } = useContext(AppContext);
  const may = access.permissions['monitoring.logs.view'];
  const [filters, setFilters] = useState({ level: '', service: '', search: '', request_id: '' });
  const settled = useSettled(filters, 350);
  const [lines, setLines] = useState([]);
  const [state, setState] = useState({ at: 0, error: '', loading: true, available: true, reason: '', more: true });
  const [paused, setPaused] = useState(false);
  const cursor = useRef('');
  const busy = useRef(false);
  const round = useRef(0);
  const box = useRef(null);
  const query = useMemo(() => Object.entries(settled).filter(([, v]) => v).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&'), [settled]);

  const pull = useCallback(async (fresh) => {
    if (busy.current && !fresh) return;
    busy.current = true;
    const mine = fresh ? (round.current += 1) : round.current;
    try {
      const r = await adminFetch(`${API}/logs?${query}${!fresh && cursor.current ? `&cursor=${cursor.current}` : ''}`, {}, onLogout);
      if (mine !== round.current) return;
      if (!r?.success) { setState((s) => ({ ...s, loading: false, error: errorText(r?.error) || r?.detail || 'The server did not answer.' })); return; }
      const d = r.data;
      if (!d.available) { setState({ at: Date.now(), error: '', loading: false, available: false, reason: d.reason, more: false }); return; }
      cursor.current = d.cursor || cursor.current;
      const near = box.current ? box.current.scrollHeight - box.current.scrollTop - box.current.clientHeight < 60 : true;
      setLines((old) => (fresh ? d.lines : [...old, ...d.lines].slice(-KEEP)));
      setState((s) => ({ at: Date.now(), error: '', loading: false, available: true, reason: '', more: fresh ? d.lines.length >= 200 : s.more }));
      if (near) requestAnimationFrame(() => { if (box.current) box.current.scrollTop = box.current.scrollHeight; });
    } catch (e) {
      if (mine === round.current && e?.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: e?.message || 'The server did not answer.' }));
    } finally { if (mine === round.current) busy.current = false; }
  }, [query, onLogout]);

  useEffect(() => { if (!may) return; cursor.current = ''; setLines([]); setState((s) => ({ ...s, loading: true })); pull(true); }, [pull, may]);
  useEffect(() => {
    if (!may || paused) return undefined;
    const id = window.setInterval(() => { if (!document.hidden) pull(false); }, access.intervals.logs * 1000);
    const back = () => { if (!document.hidden) pull(false); };
    document.addEventListener('visibilitychange', back);
    return () => { window.clearInterval(id); document.removeEventListener('visibilitychange', back); };
  }, [pull, paused, may, access.intervals.logs]);
  useEffect(() => () => { round.current += 1; }, []);

  const older = async () => {
    if (!lines.length) return;
    const r = await adminFetch(`${API}/logs?${query}&older_than=${lines[0].id}`, {}, onLogout);
    if (r?.success && r.data.available) { setLines((old) => [...r.data.lines, ...old].slice(0, KEEP)); setState((s) => ({ ...s, more: r.data.lines.length >= 200 })); }
  };
  const copy = async () => {
    const text = lines.map((l) => `${stamp(l.at)} ${l.level} ${l.service} ${l.request_id ? `[${l.request_id}] ` : ''}${l.message}`).join('\n');
    try { await navigator.clipboard.writeText(text); showToast(`${lines.length} cleaned lines copied`); } catch { showToast('The browser did not allow copying', 'error'); }
  };
  const save = async () => { try { await saveFile(`${API}/logs/export?${query}`, 'senda-logs.csv'); } catch (e) { showToast(e.message || 'The export failed', 'error'); } };
  const set = (k) => (e) => setFilters((f) => ({ ...f, [k]: e.target.value }));

  if (!may) return <Denied what="live logs"/>;
  const age = state.at ? (Date.now() - state.at) / 1000 : null;
  const stale = !!state.at && !paused && (!!state.error || age > access.intervals.logs * 3 + 2);
  return (
    <div>
      <Fresh live={{ at: state.at, age, stale, error: state.error, paused, seconds: access.intervals.logs }}>
        <span>Secrets, codes, phone numbers and message texts are removed before a line is stored and again before it is shown.</span>
      </Fresh>
      <section className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" style={{ paddingLeft: 28, width: '100%' }} placeholder="Find in messages" aria-label="Find in messages" value={filters.search} onChange={set('search')}/></label>
          <select className="senda-input" aria-label="Severity" value={filters.level} onChange={set('level')}><option value="">All severities</option><option value="WARNING">Warnings and errors</option><option value="ERROR">Errors only</option><option value="INFO">Info and above</option></select>
          <select className="senda-input" aria-label="Service" value={filters.service} onChange={set('service')}><option value="">All services</option><option value="api">API</option><option value="worker">Worker</option><option value="scheduler">Scheduler</option><option value="command">Commands</option></select>
          <input className="senda-input" style={{ width: 150 }} placeholder="Request id" aria-label="Request id" value={filters.request_id} onChange={set('request_id')}/>
          <span style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>{paused ? <><Play size={13}/>Resume</> : <><Pause size={13}/>Pause</>}</button>
            <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={!lines.length} onClick={copy}><Copy size={13}/>Copy</button>
            <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={save}><Download size={13}/>Export</button>
          </span>
        </div>
        {!state.available ? <Unavailable>{state.reason}</Unavailable> : state.loading && !lines.length ? <LoadingState/> : state.error && !lines.length ? <ErrorState message={state.error} onRetry={() => pull(true)}/> : (
          <div className={`sm-logs${stale ? ' sm-stale' : ''}`} ref={box} tabIndex={0} aria-label="Log lines">
            <table>
              <thead><tr><th>Time</th><th>Severity</th><th>Service</th><th className="sm-wide">Environment</th><th>Message</th><th className="sm-wide">Request id</th></tr></thead>
              <tbody>
                {state.more && lines.length > 0 && <tr><td colSpan={6} style={{ textAlign: 'center' }}><button type="button" className="sm-rowbtn" onClick={older}>Load older lines</button></td></tr>}
                {lines.length === 0 && <tr><td colSpan={6} className="sa-empty">No line matches{query ? ' these filters' : ''} yet. New lines appear here as the application writes them.</td></tr>}
                {lines.map((l) => (
                  <tr key={l.id} className={`l-${l.level}`}>
                    <td title={l.logger}><span className="sm-date">{stamp(l.at).slice(0, -8)}</span>{clock(l.at)}</td><td><span className={`sm-sev ${l.level}`}>{l.level}</span></td><td>{l.service}</td><td className="sm-wide">{l.environment}</td><td className="msg">{l.message}</td>
                    <td className="sm-wide">{l.request_id ? <button type="button" className="sm-rowbtn sm-mono" title="Show only this request" onClick={() => setFilters((f) => ({ ...f, request_id: l.request_id }))}>{l.request_id}</button> : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="sa-note" style={{ padding: '8px 12px' }}>Showing {num(lines.length)} lines (the page keeps the newest {num(KEEP)}). The server keeps the newest few thousand lines of the API, the worker and the scheduler; older history stays in the server's own journal. Opening and exporting logs is recorded.</p>
      </section>
    </div>
  );
}

// ── Errors ──────────────────────────────────────────────────────────────
const ERR = { new: ['blue', 'New'], investigating: ['amber', 'Investigating'], resolved: ['green', 'Resolved'], regressed: ['red', 'Came back'] };
function ErrorPanel({ id, onClose, onChanged }) {
  const { onLogout, showToast } = useContext(AppContext);
  const [e, setE] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  useEffect(() => { let on = true; adminFetch(`${API}/errors/${id}`, {}, onLogout).then((r) => { if (!on) return; if (r?.success) { setE(r.data.error); setNote(r.data.error.note || ''); } else setError(errorText(r?.error) || 'Could not be read.'); }); return () => { on = false; }; }, [id, onLogout]);
  const mark = async (status) => {
    setSaving(true);
    const r = await adminFetch(`${API}/errors/${id}`, { method: 'POST', body: JSON.stringify({ status, note }) }, onLogout);
    setSaving(false);
    if (r?.success) { setE(r.data.error); showToast(`Marked ${ERR[status][1].toLowerCase()}`); onChanged(); } else showToast(errorText(r?.error) || 'Not saved', 'error');
  };
  return (
    <SidePanel title="Error" onClose={onClose} footer={e && (
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        {e.status !== 'investigating' && <button type="button" className="senda-btn senda-btn-ghost" disabled={saving} onClick={() => mark('investigating')}>Investigating</button>}
        {e.status !== 'resolved' && <button type="button" className="senda-btn senda-btn-primary" disabled={saving} onClick={() => mark('resolved')}>Mark resolved</button>}
        {e.status === 'resolved' && <button type="button" className="senda-btn senda-btn-ghost" disabled={saving} onClick={() => mark('new')}>Reopen</button>}
      </div>
    )}>
      {error ? <ErrorState message={error}/> : !e ? <LoadingState/> : (
        <div className="sa-stack">
          <div><ToneBadge tone={ERR[e.status][0]}>{ERR[e.status][1]}</ToneBadge> <b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{e.title}</b></div>
          <Facts items={[['Kind', e.kind], ['Logged by', e.source], ['Service', e.service], ['Times seen', num(e.count)], ['First seen', stamp(e.first_seen)], ['Last seen', stamp(e.last_seen)],
            ['Request id of the newest', e.sample.request_id], ['Status set by', e.status_by], ['Resolved', e.resolved_at ? stamp(e.resolved_at) : null]]}/>
          <div><div className="sa-note" style={{ marginBottom: 4 }}>Newest occurrence (secrets and personal details removed)</div><pre className="sm-pre">{e.sample.message || '—'}</pre></div>
          {e.sample.trace && <div><div className="sa-note" style={{ marginBottom: 4 }}>Where it happened</div><pre className="sm-pre">{e.sample.trace}</pre></div>}
          <label><div className="sa-note" style={{ marginBottom: 4 }}>Note for colleagues (saved with the next status change)</div>
            <textarea className="senda-input" rows={2} maxLength={300} style={{ width: '100%', height: 'auto' }} value={note} onChange={(ev) => setNote(ev.target.value)}/></label>
          <p className="sa-note">An error is marked resolved only by a person. If it happens again after that, it is marked "came back".</p>
        </div>
      )}
    </SidePanel>
  );
}

export function Errors({ access }) {
  const may = access.permissions['monitoring.errors.view'];
  const [status, setStatus] = useState('open');
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const search = useSettled(text.trim(), 350);
  useEffect(() => { setPage(1); }, [status, search]);
  const live = useLive(may ? `errors?status=${status}&page=${page}${search ? `&search=${encodeURIComponent(search)}` : ''}` : '', 30);
  if (!may) return <Denied what="errors"/>;
  const d = live.data;
  return (
    <div>
      <Fresh live={live}>{d && <span>{d.how}</span>}</Fresh>
      <section className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" style={{ paddingLeft: 28, width: '100%' }} placeholder="Find an error" aria-label="Find an error" value={text} onChange={(e) => setText(e.target.value)}/></label>
          <select className="senda-input" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="open">Not resolved{d ? ` (${num(d.counts.new + d.counts.investigating + d.counts.regressed)})` : ''}</option>
            {Object.entries(ERR).map(([id, [, label]]) => <option key={id} value={id}>{label}{d ? ` (${num(d.counts[id])})` : ''}</option>)}
            <option value="all">All</option>
          </select>
        </div>
        {!d ? (live.error ? <ErrorState message={live.error} onRetry={live.reload}/> : <LoadingState/>) : (
          <div className={live.stale ? 'sm-stale' : undefined}>
            <Table rows={d.errors.length} empty={search || status !== 'open' ? 'No error matches.' : 'No unresolved error has been logged.'} head={[['Error'], ['Status'], ['Service'], ['Times seen', 1], ['First seen'], ['Last seen']]}>
              {d.errors.map((e) => (
                <tr key={e.id}><td className="sm-route"><button type="button" className="sm-rowbtn" onClick={() => setOpen(e.id)}>{e.title}</button><div className="sa-note">{[e.kind, e.source].filter(Boolean).join(' · ')}</div></td>
                  <td><ToneBadge tone={ERR[e.status][0]}>{ERR[e.status][1]}</ToneBadge></td><td>{e.service}</td><td className="sm-num">{num(e.count)}</td><td>{stamp(e.first_seen)}</td><td>{stamp(e.last_seen)}</td></tr>
              ))}
            </Table>
            {d.total > d.page_size && (
              <div className="sa-bar" style={{ borderBottom: 0, borderTop: '1px solid var(--line)' }}>
                <span className="sa-note">{num((page - 1) * d.page_size + 1)} to {num(Math.min(page * d.page_size, d.total))} of {num(d.total)}</span>
                <span style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
                  <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
                  <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={page * d.page_size >= d.total} onClick={() => setPage(page + 1)}>Next</button>
                </span>
              </div>
            )}
          </div>
        )}
      </section>
      {open && <ErrorPanel id={open} onClose={() => setOpen(null)} onChanged={live.reload}/>}
    </div>
  );
}

// ── Alerts ──────────────────────────────────────────────────────────────
function RuleRow({ rule, can, onSaved }) {
  const { onLogout, showToast } = useContext(AppContext);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const send = async (body) => {
    setSaving(true);
    const r = await adminFetch(`${API}/alerts/rules/${rule.id}`, { method: 'PATCH', body: JSON.stringify(body) }, onLogout);
    setSaving(false);
    if (r?.success) { setDraft(null); showToast('Rule saved'); onSaved(); } else showToast(errorText(r?.error) || 'Not saved', 'error');
  };
  const edit = draft || rule;
  return (
    <tr>
      <td className="sm-first">{rule.name}<div className="sa-note">{rule.metric_label}</div></td>
      <td className="sm-num">{draft ? <input className="senda-input sm-small" type="number" min="0" step="any" aria-label={`Threshold for ${rule.name}`} value={draft.threshold} onChange={(e) => setDraft({ ...draft, threshold: e.target.value })}/> : `${rule.comparison} ${withUnit(rule.threshold, rule.unit, 2)}`}</td>
      <td className="sm-num">{draft ? <input className="senda-input sm-small" type="number" min="2" max="120" aria-label={`Minutes for ${rule.name}`} value={draft.sustained_minutes} onChange={(e) => setDraft({ ...draft, sustained_minutes: e.target.value })}/> : `${rule.sustained_minutes} min`}</td>
      <td>{draft ? <select className="senda-input" aria-label={`Severity of ${rule.name}`} value={draft.severity} onChange={(e) => setDraft({ ...draft, severity: e.target.value })}><option value="warning">Warning</option><option value="critical">Critical</option></select> : <ToneBadge tone={rule.severity === 'critical' ? 'red' : 'amber'}>{rule.severity === 'critical' ? 'Critical' : 'Warning'}</ToneBadge>}</td>
      <td><label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={edit.enabled} disabled={!can || saving || !!draft} onChange={(e) => send({ enabled: e.target.checked })}/>{rule.enabled ? 'On' : 'Off'}</label></td>
      <td><label style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={edit.notify} disabled={!can || saving || !!draft} onChange={(e) => send({ notify: e.target.checked })}/>Email</label></td>
      {can && <td style={{ whiteSpace: 'nowrap' }}>{draft
        ? <><button type="button" className="senda-btn senda-btn-primary senda-btn-sm" disabled={saving} onClick={() => send({ threshold: Number(draft.threshold), sustained_minutes: Number(draft.sustained_minutes), severity: draft.severity })}>Save</button>{' '}<button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setDraft(null)}>Cancel</button></>
        : <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setDraft({ threshold: rule.threshold, sustained_minutes: rule.sustained_minutes, severity: rule.severity })}>Change</button>}</td>}
    </tr>
  );
}

export function Alerts({ access }) {
  const { onLogout, showToast } = useContext(AppContext);
  const [state, setState] = useState('open');
  const live = useLive(`alerts?state=${state}`, access.intervals.services);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState/>;
  const acknowledge = async (id) => {
    const r = await adminFetch(`${API}/alerts/${id}/acknowledge`, { method: 'POST' }, onLogout);
    if (r?.success) { showToast('Acknowledged'); live.reload(); } else showToast(errorText(r?.error) || 'Not saved', 'error');
  };
  return (
    <div>
      <Fresh live={live}><span>{d.notifications.note}</span></Fresh>
      <div className="sa-stack">
        {!d.collector.running && <div className="sa-warn">Rules are checked by the background collector once a minute. {d.collector.last_at ? `Its last reading was ${span(d.collector.age_seconds)} ago, so alerts are not being raised or cleared right now.` : 'It has not run yet, so no alert can be raised.'}</div>}
        <section className="senda-card">
          <div className="sa-bar">
            <select className="senda-input" aria-label="Which alerts" value={state} onChange={(e) => setState(e.target.value)}>
              <option value="open">Open ({num(d.counts.active + d.counts.acknowledged)})</option><option value="active">Active ({num(d.counts.active)})</option>
              <option value="acknowledged">Acknowledged ({num(d.counts.acknowledged)})</option><option value="history">History ({num(d.counts.resolved)})</option>
            </select>
          </div>
          <div className={live.stale ? 'sm-stale' : undefined}>
            <Table rows={d.alerts.length} empty={state === 'history' ? 'No alert has been raised and cleared yet.' : 'No alert is open.'} head={[['Alert'], ['State'], ['Now', 1], ['Highest', 1], ['Started'], [state === 'history' ? 'Cleared' : 'Last seen'], ['Told'], ['']]}>
              {d.alerts.map((a) => (
                <tr key={a.id}><td className="sm-route">{a.rule}<div className="sa-note">{a.evidence}</div></td>
                  <td><ToneBadge tone={a.state === 'active' ? TONE[a.severity] || 'amber' : a.state === 'acknowledged' ? 'blue' : 'grey'}>{a.state === 'active' ? (a.severity === 'critical' ? 'Critical' : 'Warning') : a.state === 'acknowledged' ? 'Acknowledged' : 'Cleared'}</ToneBadge>{a.acknowledged_by && <div className="sa-note">{a.acknowledged_by}</div>}</td>
                  <td className="sm-num">{withUnit(a.value, a.unit, 2)}</td><td className="sm-num">{withUnit(a.peak, a.unit, 2)}</td><td>{stamp(a.started_at)}</td><td>{stamp(a.resolved_at || a.last_seen_at)}</td>
                  <td>{a.notifications.length ? a.notifications.map((n) => (n.sent ? `${n.kind} by email` : `${n.kind}: not sent (${n.skipped || 'failed'})`)).join('; ') : '—'}</td>
                  <td>{a.state === 'active' && d.can_manage && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => acknowledge(a.id)}>Acknowledge</button>}</td></tr>
              ))}
            </Table>
          </div>
        </section>
        <Panel title="Rules" note={d.can_manage ? 'A rule raises an alert only after its condition held for the whole period' : 'You can see the rules; changing them needs the alert permission'} stale={live.stale}>
          <div className="senda-table-wrap"><table className="senda-table">
            <thead><tr><th>Rule</th><th className="sm-num">Raises when</th><th className="sm-num">For at least</th><th>Severity</th><th>Watching</th><th>Tell by</th>{d.can_manage && <th/>}</tr></thead>
            <tbody>{d.rules.map((r) => <RuleRow key={r.id} rule={r} can={d.can_manage} onSaved={live.reload}/>)}</tbody>
          </table></div>
        </Panel>
      </div>
    </div>
  );
}
