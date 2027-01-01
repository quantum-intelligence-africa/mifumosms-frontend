// Overview, Servers, Services and Storage: what the server itself reports.
import React, { useContext, useState } from 'react';
import { AppContext, ErrorState, Facts, LoadingState, ToneBadge } from '../core';
import { bytes, clock, Fresh, LineChart, Meter, ms, num, Panel, pct, RangePick, span, stamp, TONE, Unavailable, useLive, WORD } from './parts';

const State = ({ status }) => <ToneBadge tone={TONE[status] || 'grey'}>{WORD[status] || status}</ToneBadge>;

function Collector({ collector }) {
  if (!collector || collector.running) return null;
  return (
    <div className="sa-warn" role="status">
      {collector.last_at
        ? `The background collector last stored a reading ${span(collector.age_seconds)} ago (one is expected every minute). History, alerts and error groups are not being updated; check the background worker and its scheduler.`
        : 'The background collector has not stored a reading yet. History, alerts and error groups start one minute after the background worker and its scheduler run with this version.'}
    </div>
  );
}

function CheckList({ checks }) {
  return (
    <ul className="sa-list">
      {checks.map((c) => (
        <li key={c.key}>
          <span className={`sa-dot ${c.status}`}/>
          <div style={{ minWidth: 0 }}><span style={{ fontWeight: 500 }}>{c.label}</span><div className="sa-note">{c.detail}</div></div>
          <div className="end"><State status={c.status}/></div>
        </li>
      ))}
    </ul>
  );
}

function Meters({ live, stale }) {
  const { cpu, memory, disks } = live;
  const fullest = [...(disks || [])].filter((d) => !d.read_only && d.used_percent != null).sort((a, b) => b.used_percent - a.used_percent)[0];
  const perCore = cpu.load && cpu.cores ? cpu.load['1m'] / cpu.cores : null;
  return (
    <div className="sm-meters">
      <Meter stale={stale} label="CPU" value={cpu.percent} detail={`${cpu.cores || '—'} cores · waiting for disk ${pct(cpu.iowait_percent)}`}/>
      <Meter stale={stale} label="Memory held by programs" value={memory.used_percent} detail={`${bytes(memory.used)} of ${bytes(memory.total)} · file cache ${bytes(memory.cache)} is given back on demand`}/>
      <Meter stale={stale} label={fullest ? `Disk ${fullest.mount}` : 'Disk'} value={fullest?.used_percent} warn={80} bad={90} detail={fullest ? `${bytes(fullest.available)} free of ${bytes(fullest.total)}` : 'No writable filesystem found'}/>
      <Meter stale={stale} label="Load (1 min) per core" value={perCore == null ? null : perCore * 100} warn={100} bad={200}
        detail={cpu.load ? `Load ${num(cpu.load['1m'], 2)} · ${num(cpu.load['5m'], 2)} · ${num(cpu.load['15m'], 2)} (1, 5, 15 min)` : 'Not reported'}/>
    </div>
  );
}

export function Overview({ access, open }) {
  const live = useLive('overview', access.intervals.resources);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading the server…"/>;
  const bad = d.services.filter((s) => s.status === 'down').length, warn = d.services.filter((s) => s.status === 'warning').length;
  return (
    <div>
      <Fresh live={live}><span>Server <b>{d.host}</b></span></Fresh>
      <div className="sa-stack">
        <Collector collector={d.collector}/>
        <Panel title="Server resources" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/servers')}>Details</button>}>
          {d.live.available ? <Meters live={d.live} stale={false}/> : <Unavailable>{d.live.reason}</Unavailable>}
        </Panel>
        <div className="sa-cols">
          <Panel className="w6" title="Services" stale={live.stale}
            end={<span className="sa-note">{bad ? `${bad} not working` : warn ? `${warn} need attention` : 'No problem found'} · <button type="button" className="sa-link" onClick={() => open('monitoring/services')}>All checks</button></span>}>
            <CheckList checks={d.services}/>
          </Panel>
          <div className="w6 sa-stack">
            <Panel title="API, last 15 minutes" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/api')}>By address</button>}>
              {d.api.available ? (
                <div className="sa-panel-body"><Facts items={[
                  ['Requests', `${num(d.api.count)} (${num(d.api.per_minute, 1)} a minute)`],
                  ['Response time', d.api.count ? `median ${ms(d.api.p50_ms)} · 95% under ${ms(d.api.p95_ms)} · 99% under ${ms(d.api.p99_ms)}` : 'No requests in this period'],
                  ['Server errors', d.api.count ? `${num(d.api.errors)} (${pct(d.api.error_rate)})` : '—'],
                  ['Slower than 1 s', d.api.count ? num(d.api.slow) : '—'],
                ]}/></div>
              ) : <Unavailable>{d.api.reason}</Unavailable>}
            </Panel>
            <Panel title="Alerts" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/alerts')}>All alerts</button>}>
              {d.alerts.open.length === 0 ? <Unavailable>No alert is open.</Unavailable> : (
                <ul className="sa-list">{d.alerts.open.map((a) => (
                  <li key={a.id}><span className={`sa-dot ${a.severity === 'critical' ? 'down' : 'warning'}`}/>
                    <div style={{ minWidth: 0 }}><span style={{ fontWeight: 500 }}>{a.rule}</span><div className="sa-note">{a.evidence}</div></div>
                    <div className="end"><ToneBadge tone={a.state === 'active' ? TONE[a.severity] || 'amber' : 'grey'}>{a.state === 'active' ? 'Active' : 'Acknowledged'}</ToneBadge></div></li>
                ))}</ul>
              )}
            </Panel>
            {d.errors && (
              <Panel title="Errors" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/errors')}>All errors</button>}>
                <div className="sa-panel-body"><Facts items={[['New', num(d.errors.new)], ['Came back after being resolved', num(d.errors.regressed)], ['Being investigated', num(d.errors.investigating)], ['Seen in the last 24 hours', num(d.errors.seen_24h)]]}/></div>
              </Panel>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function History({ minutes, setMinutes }) {
  const history = useLive(`history?minutes=${minutes}`, 60);
  const points = history.data?.points || [];
  return (
    <Panel title="History" end={<RangePick value={minutes} onChange={setMinutes}/>} stale={history.stale}>
      {!history.data ? (history.error ? <ErrorState message={history.error} onRetry={history.reload}/> : <LoadingState/>) : points.length < 2 ? (
        <Unavailable>The collector stores one reading a minute. There are {points.length ? 'too few' : 'none'} in this period yet{history.data.retention_days ? `; readings are kept for ${history.data.retention_days} days` : ''}.</Unavailable>
      ) : (
        <div className="sm-charts">
          <LineChart points={points} field="cpu_percent" label="CPU" max={100} format={pct}/>
          <LineChart points={points} field="memory_used_percent" label="Memory (programs)" max={100} format={pct}/>
          <LineChart points={points} field="load_1m" label="Load (1 min)" format={(v) => num(v, 2)}/>
          <LineChart points={points} field="disk_used_percent" label="Fullest filesystem" max={100} format={pct}/>
          <LineChart points={points} field="net_rx_per_s" label="Network received" format={(v) => bytes(v, true)}/>
          <LineChart points={points} field="net_tx_per_s" label="Network sent" format={(v) => bytes(v, true)}/>
        </div>
      )}
    </Panel>
  );
}

function VoiceServer() {
  const voice = useLive('/voice/admin/monitoring/', 10, { voice: true });
  const v = voice.data;
  return (
    <Panel title="Voice server (a separate machine)" stale={voice.stale} note={v ? `${v.host} · read ${clock(voice.at / 1000)}${voice.stale ? ' · not updating' : ''}` : undefined}>
      {!v ? <Unavailable>{voice.missing ? 'The voice server does not report its resources yet. It starts once the voice server has this update too.' : voice.denied ? 'The voice server did not accept your access to System Monitoring.' : voice.error ? `The voice server did not answer from this browser (${voice.error})` : 'Asking the voice server…'}</Unavailable>
        : !v.live.available ? <Unavailable>{v.live.reason}</Unavailable> : (
          <>
            <Meters live={v.live} stale={false}/>
            <div className="sa-panel-body"><Facts items={[['System', v.system?.os], ['Processor', v.system?.cpu_model], ['Up for', v.system?.uptime_seconds != null ? span(v.system.uptime_seconds) : null]]}/></div>
          </>
        )}
    </Panel>
  );
}

export function Servers({ access }) {
  const [processes, setProcesses] = useState(false);
  const [minutes, setMinutes] = useState(60);
  const live = useLive(`servers?info=1${processes ? '&processes=1' : ''}`, access.intervals.resources);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading the server…"/>;
  if (!d.live.available) return <div className="senda-card"><Unavailable>{d.live.reason}</Unavailable></div>;
  const { cpu, memory, disks, disk_io: io, network } = d.live;
  const sys = d.system || {};
  const memParts = [['Programs', memory.used, '#0A5CDB'], ['File cache (given back on demand)', Math.min(memory.cache, memory.total - memory.used), '#9CC0F2'], ['Free', Math.max(memory.total - memory.used - Math.min(memory.cache, memory.total - memory.used), 0), '#E9ECF2']];
  const pressure = memory.pressure?.some;
  return (
    <div>
      <Fresh live={live}><span>Server <b>{d.host}</b></span></Fresh>
      <div className="sa-stack">
        <Collector collector={d.collector}/>
        <div className="sa-cols">
          <Panel className="w6" title="CPU" note={`${pct(cpu.percent)} in use · waiting for disk ${pct(cpu.iowait_percent)}`} stale={live.stale}>
            <div className="sm-cores">
              {(cpu.per_core || []).map((v, i) => (
                <div className="sm-core" key={i}><span>Core {i + 1}</span><div className="sm-track"><i className={`t-${v >= 90 ? 'red' : v >= 75 ? 'amber' : 'green'}`} style={{ width: `${Math.min(100, v || 0)}%` }}/></div><b>{pct(v)}</b></div>
              ))}
            </div>
            <div className="sa-panel-body" style={{ paddingTop: 0 }}><Facts items={[
              ['Load (1, 5, 15 min)', cpu.load ? `${num(cpu.load['1m'], 2)} · ${num(cpu.load['5m'], 2)} · ${num(cpu.load['15m'], 2)} on ${cpu.cores} cores` : null],
              ['Running now', cpu.load ? `${num(cpu.load.running)} of ${num(cpu.load.tasks)} tasks` : null],
            ]}/></div>
          </Panel>
          <Panel className="w6" title="Memory" note={`${bytes(memory.used)} of ${bytes(memory.total)} held by programs (${pct(memory.used_percent)})`} stale={live.stale}>
            <div className="sm-mem" role="img" aria-label={`Programs ${bytes(memory.used)}, file cache ${bytes(memory.cache)}, total ${bytes(memory.total)}`}>
              {memParts.map(([name, v, color]) => <i key={name} style={{ width: `${(v / memory.total) * 100}%`, background: color }}/>)}
            </div>
            <div className="sm-legend">{memParts.map(([name, v, color]) => <span key={name}><i style={{ background: color, border: color === '#E9ECF2' ? '1px solid #C9D0DC' : 0 }}/>{name} {bytes(v)}</span>)}</div>
            <div className="sa-panel-body" style={{ paddingTop: 0 }}><Facts items={[
              ['Available to programs', `${bytes(memory.available)} (${pct(memory.available_percent)})`],
              ['Swap', memory.swap_total ? `${bytes(memory.swap_used)} of ${bytes(memory.swap_total)} (${pct(memory.swap_percent)}) · in ${num(memory.swap_in_per_s, 1)}/s · out ${num(memory.swap_out_per_s, 1)}/s` : 'No swap on this server'],
              ['Memory pressure', pressure ? `${pct(pressure.avg10)} of the last 10 s, ${pct(pressure.avg60)} of the last minute spent waiting for memory` : 'Not reported by this kernel'],
              ['Programs killed for lack of memory since start', num(memory.oom_kills)],
            ]}/></div>
          </Panel>
          <Panel className="w8" title="Disks and network" stale={live.stale}>
            <div className="senda-table-wrap"><table className="senda-table">
              <thead><tr><th>Mounted at</th><th className="sm-num">Used</th><th className="sm-num">Free</th><th className="sm-num">Size</th><th className="sm-num">File entries</th></tr></thead>
              <tbody>{disks.map((x) => <tr key={x.mount}><td>{x.mount}{x.read_only ? ' (read-only)' : ''}</td><td className="sm-num">{pct(x.used_percent)}</td><td className="sm-num">{bytes(x.available)}</td><td className="sm-num">{bytes(x.total)}</td><td className="sm-num">{pct(x.inodes_percent)}</td></tr>)}</tbody>
            </table></div>
            {io && Object.keys(io).length > 0 && <div className="senda-table-wrap"><table className="senda-table">
              <thead><tr><th>Disk</th><th className="sm-num">Reading</th><th className="sm-num">Writing</th><th className="sm-num">Busy</th></tr></thead>
              <tbody>{Object.entries(io).map(([name, v]) => <tr key={name}><td>{name}</td><td className="sm-num">{bytes(v.read_bytes_per_s, true)}</td><td className="sm-num">{bytes(v.write_bytes_per_s, true)}</td><td className="sm-num">{pct(v.busy_percent)}</td></tr>)}</tbody>
            </table></div>}
            {network && Object.keys(network).length > 0 && <div className="senda-table-wrap"><table className="senda-table">
              <thead><tr><th>Network</th><th className="sm-num">Received</th><th className="sm-num">Sent</th><th className="sm-num">Errors since start</th><th className="sm-num">Dropped</th></tr></thead>
              <tbody>{Object.entries(network).map(([name, v]) => <tr key={name}><td>{name}</td><td className="sm-num">{bytes(v.rx_bytes_per_s, true)}</td><td className="sm-num">{bytes(v.tx_bytes_per_s, true)}</td><td className="sm-num">{num(v.errors)}{v.new_errors ? ` (+${num(v.new_errors)})` : ''}</td><td className="sm-num">{num(v.dropped)}</td></tr>)}</tbody>
            </table></div>}
          </Panel>
          <Panel className="w4" title="This server" stale={live.stale}>
            <div className="sa-panel-body"><Facts items={[
              ['Name', sys.hostname || d.host], ['System', sys.os], ['Kernel', sys.kernel], ['Processor', sys.cpu_model], ['Cores', sys.cpu_cores], ['Up for', sys.uptime_seconds != null ? span(sys.uptime_seconds) : null],
              ['Started', sys.booted_at ? stamp(sys.booted_at) : null], ['Architecture', sys.architecture], ['Python', sys.python],
            ]}/></div>
          </Panel>
        </div>
        <History minutes={minutes} setMinutes={setMinutes}/>
        <Panel title="Busiest processes" stale={live.stale}
          end={<button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" aria-pressed={processes} onClick={() => setProcesses((v) => !v)}>{processes ? 'Hide' : 'Show'}</button>}>
          {!processes ? <Unavailable>Program names, memory and CPU only. Command lines and environment values are never read.</Unavailable> : !d.live.processes ? <LoadingState/> : (
            <div className="senda-table-wrap"><table className="senda-table">
              <thead><tr><th>Program</th><th className="sm-num">Process id</th><th className="sm-num">CPU</th><th className="sm-num">Memory</th><th className="sm-num">Threads</th><th>State</th></tr></thead>
              <tbody>{d.live.processes.map((p) => <tr key={p.pid}><td>{p.name}</td><td className="sm-num">{p.pid}</td><td className="sm-num">{pct(p.cpu_percent)}</td><td className="sm-num">{bytes(p.memory)}</td><td className="sm-num">{num(p.threads)}</td><td>{p.state}</td></tr>)}</tbody>
            </table></div>
          )}
        </Panel>
        <VoiceServer/>
      </div>
    </div>
  );
}

export function Services({ access }) {
  const live = useLive('services', access.intervals.services);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Checking…"/>;
  const redis = d.checks.find((c) => c.key === 'redis') || {};
  const queues = d.checks.find((c) => c.key === 'queues')?.queues || [];
  const workers = d.checks.find((c) => c.key === 'workers')?.workers || [];
  return (
    <div>
      <Fresh live={live}/>
      <div className="sa-cols">
        <Panel className="w6" title="Checks" stale={live.stale}><CheckList checks={d.checks}/></Panel>
        <div className="w6 sa-stack">
          <Panel title="Services run by the system (systemd)" stale={live.stale}>
            {!d.units.available ? <Unavailable>{d.units.reason}</Unavailable> : d.units.units.length === 0 ? <Unavailable>None of the expected services is installed on this server.</Unavailable> : (
              <div className="senda-table-wrap"><table className="senda-table">
                <thead><tr><th>Service</th><th>State</th><th className="sm-num">Restarts</th><th className="sm-num">Memory</th><th>Since</th></tr></thead>
                <tbody>{d.units.units.map((u) => <tr key={u.name}><td title={u.description}>{u.name}</td><td><ToneBadge tone={TONE[u.status]}>{u.active}{u.sub && u.sub !== u.active ? ` (${u.sub})` : ''}</ToneBadge></td><td className="sm-num">{num(u.restarts)}</td><td className="sm-num">{bytes(u.memory)}</td><td>{u.since || '—'}</td></tr>)}</tbody>
              </table></div>
            )}
          </Panel>
          <Panel title="Background work" stale={live.stale}>
            <div className="sa-panel-body"><Facts items={[
              ['Workers answering', workers.length ? workers.join(', ') : 'None answered'],
              ...queues.map((q) => [`Queue "${q.name}"`, `${num(q.waiting)} jobs waiting`]),
              ...(d.scheduled_jobs || []).map((j) => [j.label, j.last_run ? `Last run ${stamp(j.last_run)} (expected every ${span(j.expected_every_seconds)})` : 'No run seen yet']),
            ]}/></div>
          </Panel>
          {redis.version && (
            <Panel title="Redis" stale={live.stale} note="Read-only figures. No command can be sent from here.">
              <div className="sa-panel-body"><Facts items={[
                ['Version', redis.version], ['Up for', span(redis.uptime_seconds)], ['Clients', `${num(redis.clients)} connected, ${num(redis.blocked_clients)} waiting`],
                ['Memory', `${bytes(redis.memory_used)}${redis.memory_limit ? ` of ${bytes(redis.memory_limit)}` : ' (no limit set)'} · highest ${bytes(redis.memory_peak)}`],
                ['Commands a second', num(redis.ops_per_second)], ['Keys', num(redis.keys)], ['Lookups that found their key', pct(redis.hit_percent)],
                ['Keys removed for lack of memory', num(redis.evicted_keys)], ['Connections refused', num(redis.rejected_connections)],
              ]}/></div>
            </Panel>
          )}
          <Panel title="Containers"><Unavailable>{d.containers.reason}</Unavailable></Panel>
        </div>
      </div>
    </div>
  );
}

export function Storage({ access }) {
  const live = useLive('storage', access.intervals.disk);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading…"/>;
  const g = d.fullest_filesystem_growth;
  return (
    <div>
      <Fresh live={live}><span>{d.read_only}</span></Fresh>
      <div className="sa-stack">
        <Panel title="Filesystems" stale={live.stale}>
          <div className="senda-table-wrap"><table className="senda-table">
            <thead><tr><th>Mounted at</th><th>Type</th><th style={{ minWidth: 140 }}>Used</th><th className="sm-num">Used</th><th className="sm-num">Free</th><th className="sm-num">Size</th><th className="sm-num">File entries used</th></tr></thead>
            <tbody>{d.filesystems.map((x) => (
              <tr key={x.mount}><td>{x.mount}{x.read_only ? ' (read-only)' : ''}</td><td>{x.filesystem}</td>
                <td><div className="sm-track"><i className={`t-${x.read_only ? 'grey' : x.used_percent >= 90 ? 'red' : x.used_percent >= 80 ? 'amber' : 'green'}`} style={{ width: `${x.used_percent || 0}%` }}/></div></td>
                <td className="sm-num">{pct(x.used_percent)}</td><td className="sm-num">{bytes(x.available)}</td><td className="sm-num">{bytes(x.total)}</td><td className="sm-num">{pct(x.inodes_percent)}</td></tr>
            ))}</tbody>
          </table></div>
        </Panel>
        <div className="sa-cols">
          <Panel className="w6" title="What SENDA keeps on this server" note={d.folders_measured_at ? `Measured ${stamp(d.folders_measured_at)}` : undefined} stale={live.stale}>
            {d.folders.length === 0 ? <Unavailable>Folder sizes are measured by the background collector every 15 minutes. None has been measured yet.</Unavailable> : (
              <div className="senda-table-wrap"><table className="senda-table">
                <thead><tr><th>Folder</th><th className="sm-num">Size</th><th className="sm-num">Files</th></tr></thead>
                <tbody>{d.folders.map((f) => <tr key={f.key}><td>{f.label}</td><td className="sm-num">{f.complete ? '' : 'more than '}{bytes(f.bytes)}</td><td className="sm-num">{f.complete ? '' : 'more than '}{num(f.files)}</td></tr>)}</tbody>
              </table></div>
            )}
          </Panel>
          <Panel className="w6" title="Database and growth" stale={live.stale}>
            <div className="sa-panel-body"><Facts items={[
              ['Database size', d.database_bytes != null ? bytes(d.database_bytes) : 'Shown to people with database access'],
              ['Uploaded files are kept', d.object_storage.used ? `In object storage (${d.object_storage.backend}${d.object_storage.bucket ? `, ${d.object_storage.bucket}` : ''})` : d.object_storage.backend],
              ['Fullest filesystem', g ? `${pct(g.from_percent)} to ${pct(g.to_percent)} over ${num(g.days, 1)} days (${g.per_day >= 0 ? '+' : ''}${num(g.per_day, 2)} points a day)` : d.growth_note],
            ]}/></div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
