// Database and API Performance.
import React, { useState } from 'react';
import { Search } from 'lucide-react';
import { ErrorState, Facts, LoadingState, ToneBadge, useSettled } from '../core';
import { bytes, clock, Denied, Fresh, LineChart, ms, num, or, Panel, pct, Pick, query, RangePick, span, stamp, State, Table, Unavailable, useLive } from './parts';

// ── Database ────────────────────────────────────────────────────────────
/** Every database that was reported or read, each with its server. Deep readings exist for the one this application itself uses. */
export function Database({ access }) {
  const may = access.permissions['monitoring.database.view'];
  const list = useLive(may ? 'registry/databases' : '', 30);
  const [chosen, setChosen] = useState(null);
  if (!may) return <Denied what="database diagnostics"/>;
  const rows = list.data?.databases || [];
  const open = rows.find((r) => r.id === chosen) || rows.find((r) => r.local) || rows[0];
  return (
    <div className="sa-stack">
      {rows.length > 0 && (
        <Panel title="Databases" note="Choose one to see its readings" stale={list.stale}>
          <Table rows={rows.length} empty="" head={[['Database'], ['Engine'], ['Server'], ['Used by'], ['State'], ['Size', 1], ['Connections', 1], ['Answers in', 1], ['Checked']]}>
            {rows.map((r) => (
              <tr key={r.id} className={open?.id === r.id ? 'sm-on' : undefined}>
                <td><button type="button" className="sm-rowbtn" aria-pressed={open?.id === r.id} onClick={() => setChosen(r.id)}>{r.name}</button></td><td>{or(r.engine)}</td><td>{r.server.name}</td><td>{r.applications.map((a) => a.name).join(', ') || 'Not assigned'}</td>
                <td><State status={r.status}/></td><td className="sm-num">{or(r.latest.size_bytes, bytes(r.latest.size_bytes))}</td><td className="sm-num">{or(r.latest.connections, num(r.latest.connections))}</td><td className="sm-num">{or(r.latest.ping_ms, ms(r.latest.ping_ms))}</td><td>{stamp(r.seen_at)}</td>
              </tr>
            ))}
          </Table>
        </Panel>
      )}
      {open && !open.local ? (
        <Panel title={`${open.name} on ${open.server.name}`}><Unavailable>Only its name, its server and whether it answers are reported from there. Sessions, locks and slow queries are read for the database this application itself uses.</Unavailable></Panel>
      ) : <DatabaseDetails access={access}/>}
    </div>
  );
}

function DatabaseDetails({ access }) {
  const [detail, setDetail] = useState(false);
  const live = useLive(`database${detail ? '?detail=1' : ''}`, access.intervals.database);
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
  const [server, setServer] = useState('');
  const [application, setApplication] = useState('');
  const search = useSettled(text.trim(), 350);
  const live = useLive(`api-performance?${query({ minutes, sort, search, server, application })}`, access.intervals.api);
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
      <Fresh live={live}>
        <Pick label="Server" all="All servers" value={server} onChange={setServer} options={[...new Set(d.sources.map((x) => x.server))]}/>
        <Pick label="Application" all="All applications" value={application} onChange={setApplication} options={[...new Set(d.sources.map((x) => x.application))]}/>
      </Fresh>
      <div className="sa-stack">
        <Panel title={`${application || server ? [application, server].filter(Boolean).join(' on ') : 'All servers and applications together'}, last ${RANGE_LABEL(minutes)}`} stale={live.stale}>
          <div className="sa-panel-body" style={{ paddingBottom: 0 }}><Facts items={[
            ['Requests', `${num(t.count)} (${num(t.per_minute, 1)} a minute)`],
            ['Response time', t.count ? `average ${ms(t.avg_ms)} · median ${ms(t.p50_ms)} · 95% under ${ms(t.p95_ms)} · 99% under ${ms(t.p99_ms)}` : 'No requests in this period'],
            ['Server errors (5xx)', t.count ? `${num(t.errors)} (${pct(t.error_rate)})` : '—'], ['Slower than 1 s', t.count ? num(t.slow) : '—'], ['Timeouts (over 30 s)', t.count ? num(t.timeouts) : '—'],
          ]}/></div>
          <div className="sm-charts">
            <LineChart points={series} field="per_minute" label="Requests a minute" format={(v) => num(v, 1)}/>
            <LineChart points={series} field="p95_ms" label="95% of requests finished within" format={ms}/>
            <LineChart points={series} field="errors" label="Server errors" format={(v) => num(v)} color="#C5362C"/>
          </div>
          <p className="sa-note" style={{ padding: '0 12px 12px' }}>{d.measured}</p>
        </Panel>
        {d.by_source.length > 1 && (
          <Panel title="Each application on its own" stale={live.stale}>
            <Table rows={d.by_source.length} empty="" head={[['Application'], ['Server'], ['Requests', 1], ['A minute', 1], ['Median', 1], ['95%', 1], ['99%', 1], ['Errors', 1], ['Error rate', 1], ['Timeouts', 1]]}>
              {d.by_source.map((x) => <tr key={`${x.source.application}@${x.source.server}`}><td><button type="button" className="sm-rowbtn" onClick={() => { setApplication(x.source.application); setServer(x.source.server); }}>{x.source.application}</button></td><td>{x.source.server}</td>
                <td className="sm-num">{num(x.count)}</td><td className="sm-num">{num(x.per_minute, 1)}</td><td className="sm-num">{x.count ? ms(x.p50_ms) : '—'}</td><td className="sm-num">{x.count ? ms(x.p95_ms) : '—'}</td><td className="sm-num">{x.count ? ms(x.p99_ms) : '—'}</td><td className="sm-num">{num(x.errors)}</td><td className="sm-num">{x.count ? pct(x.error_rate) : '—'}</td><td className="sm-num">{num(x.timeouts)}</td></tr>)}
            </Table>
          </Panel>
        )}
        {d.findings.length > 0 && (
          <Panel title="Worth a look" note="From the measurements only; no cause is assumed" stale={live.stale}>
            <ul className="sa-list">{d.findings.map((f, i) => <li key={i}><span className={`sa-dot ${f.kind === 'errors' ? 'down' : 'warning'}`}/><div style={{ minWidth: 0 }}><span className="sm-mono">{f.route.replace(' ', ' /')}</span><div className="sa-note">{f.evidence}</div></div></li>)}</ul>
          </Panel>
        )}
        <section className="senda-card">
          {bar}
          <div className={live.stale ? 'sm-stale' : undefined}>
            <Table rows={d.routes.length} empty={search ? 'No address matches.' : 'No requests were answered in this period.'}
              head={[['Address'], ['Requests', 1], ['A minute', 1], ['Average', 1], ['Median', 1], ['95%', 1], ['99%', 1], ['Errors', 1], ['Error rate', 1], ['Over 1 s', 1], ['Timeouts', 1]]}>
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
