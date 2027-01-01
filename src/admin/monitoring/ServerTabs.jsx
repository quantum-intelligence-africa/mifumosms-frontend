// Overview, Servers and Storage: what every watched server reports.
import React, { useContext, useState } from 'react';
import { ChevronLeft, Plus } from 'lucide-react';
import { AppContext, ErrorState, Facts, LoadingState, SidePanel, ToneBadge, useUrlFilters } from '../core';
import { bytes, CopyBlock, FormField, Fresh, LineChart, Meter, ms, NA, num, or, Panel, pct, Pick, query, RangePick, span, stamp, State, Table, TONE, toneOf, Unavailable, useLive, useSend } from './parts';
import { AlertRows, ErrorRows } from './rows';

export function Collector({ collector }) {
  if (!collector || collector.running) return null;
  return (
    <div className="sa-warn" role="status">
      {collector.last_at
        ? `The background collector last stored a reading ${span(collector.age_seconds)} ago (one is expected every minute). History, alerts and error groups are not being updated; check the background worker and its scheduler.`
        : 'The background collector has not stored a reading yet. History, alerts and error groups start one minute after the background worker and its scheduler run with this version.'}
    </div>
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

const level = (v, warn, bad) => (v == null ? <span className="sm-na">{NA}</span> : <span className={`sm-level t-${toneOf(v, warn, bad)}`}>{pct(v)}</span>);

/** One line for each server: the same table on the overview and on the Servers tab. */
function ServerTable({ servers, onOpen, full }) {
  return (
    <Table rows={servers.length} label="Servers" empty="No server is registered."
      head={[['Server'], ['State'], ['CPU', 1], ['Memory', 1], ['Disk', 1], ...(full ? [['Load (1 min)', 1], ['Up for', 1]] : []), ['Applications'], ['Alerts', 1], ['Last report']]}>
      {servers.map((s) => (
        <tr key={s.id}><td className="sm-first"><button type="button" className="sm-rowbtn" onClick={() => onOpen(s.id)}>{s.name}</button><div className="sa-note">{[s.hostname !== s.name && s.hostname, s.environment].filter(Boolean).join(' · ')}</div></td>
          <td><State status={s.status}/></td><td className="sm-num">{level(s.cpu_percent, 75, 90)}</td><td className="sm-num">{level(s.memory_percent, 75, 90)}</td><td className="sm-num">{level(s.disk_percent, 80, 90)}</td>
          {full && <><td className="sm-num">{or(s.load?.['1m'], num(s.load?.['1m'], 2))}</td><td className="sm-num">{or(s.uptime_seconds, span(s.uptime_seconds))}</td></>}
          <td>{s.applications.map((a) => a.name).join(', ') || 'None assigned'}</td><td className="sm-num">{s.alerts ? <ToneBadge tone="red">{num(s.alerts)}</ToneBadge> : 0}</td><td>{s.last_seen ? stamp(s.last_seen) : 'Never'}</td></tr>
      ))}
    </Table>
  );
}

export function Overview({ access, open }) {
  const live = useLive('overview', 15);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading the servers…"/>;
  const t = d.totals;
  const late = [t.late && `${t.late} late`, t.waiting && `${t.waiting} waiting`].filter(Boolean).join(', ');
  const numbers = [['Servers', t.servers, `${t.online} online${late ? `, ${late}` : ''}`, 'servers'], ['Offline servers', t.offline, '', 'servers', t.offline > 0], ['Applications', t.applications, `${t.healthy} healthy${t.unknown ? `, ${t.unknown} not known` : ''}`, 'applications'],
    ['Unhealthy services', t.unhealthy_services, '', 'services', t.unhealthy_services > 0], ['Active alerts', t.alerts, t.critical ? `${t.critical} critical` : '', 'alerts', t.critical > 0]];
  return (
    <div>
      <Fresh live={live}/>
      <div className="sa-stack">
        <Collector collector={d.collector}/>
        <div className="senda-card sm-totals">{numbers.map(([label, value, note, to, bad]) => <button key={label} type="button" onClick={() => open(`monitoring/${to}`)}><span>{label}</span><b className={bad ? 'bad' : undefined}>{num(value)}</b>{note && <small>{note}</small>}</button>)}</div>
        <Panel title="Servers" stale={live.stale}><ServerTable servers={d.servers} onOpen={(id) => open('monitoring/servers', `?id=${id}`)}/></Panel>
        <Panel title="Applications" stale={live.stale}>
          <Table rows={d.applications.length} empty="No application has been registered or reported yet." head={[['Application'], ['State'], ['Servers'], ['Services', 1], ['Requests, 15 min', 1], ['95% under', 1], ['Error rate', 1], ['Errors, 24 h', 1], ['Alerts', 1]]}>
            {d.applications.map((a) => (
              <tr key={a.id}><td className="sm-first"><button type="button" className="sm-rowbtn" onClick={() => open('monitoring/applications', `?id=${a.id}`)}>{a.name}</button></td><td><State status={a.status}/></td><td>{a.servers.map((s) => s.name).join(', ') || NA}</td>
                <td className="sm-num">{num(a.services.total)}{a.services.down ? ` (${a.services.down} down)` : ''}</td><td className="sm-num">{or(a.api, num(a.api?.requests))}</td><td className="sm-num">{or(a.api, ms(a.api?.p95_ms))}</td><td className="sm-num">{or(a.api, pct(a.api?.error_rate))}</td><td className="sm-num">{num(a.errors_24h)}</td><td className="sm-num">{num(a.alerts)}</td></tr>
            ))}
          </Table>
        </Panel>
        <div className="sa-cols">
          <Panel className="w6" title="Alerts" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/alerts')}>All alerts</button>}><AlertRows alerts={d.alerts}/></Panel>
          <Panel className="w6" title="Services that need attention" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/services')}>All services</button>}>
            {d.unhealthy.length === 0 ? <Unavailable>No service reports a problem.</Unavailable> : (
              <ul className="sa-list">{d.unhealthy.map((p) => <li key={p.id}><span className={`sa-dot ${p.status}`}/><div style={{ minWidth: 0 }}><span style={{ fontWeight: 500 }}>{p.name}</span><div className="sa-note">{[p.server.name, p.application?.name, p.detail].filter(Boolean).join(' · ')}</div></div><div className="end"><State status={p.status}/></div></li>)}</ul>
            )}
          </Panel>
          {d.errors && <Panel className="w12" title="Recent errors" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/errors')}>All errors</button>}><ErrorRows errors={d.errors} onOpen={(id) => open('monitoring/errors', `?id=${id}`)}/></Panel>}
        </div>
      </div>
    </div>
  );
}

// ── Servers ─────────────────────────────────────────────────────────────
export function Servers({ access }) {
  const [at, setAt] = useUrlFilters({ id: '' });
  return at.id ? <ServerPage key={at.id} id={at.id} back={() => setAt({ id: '' })}/> : <ServerList access={access} onOpen={(id) => setAt({ id: String(id) })}/>;
}

function Install({ install, name }) {
  return (
    <div className="sa-stack">
      <div className="sa-warn">The key below is shown only now. Run the three steps on {name} as an administrator. The program only reads, needs Python 3.8 or newer, and reports once a minute.</div>
      {install.steps.map((s, i) => <CopyBlock key={s.title} label={`${i + 1}. ${s.title}`} text={s.command}/>)}
    </div>
  );
}

function AddServer({ environments, onClose, onAdded }) {
  const { send, saving, wrong } = useSend();
  const [form, setForm] = useState({ name: '', hostname: '', environment: 'production', notes: '' });
  const [made, setMade] = useState(null);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const add = async (e) => { e.preventDefault(); const got = await send('registry/servers', 'POST', form, 'Server registered'); if (got) { setMade(got); onAdded(); } };
  return (
    <SidePanel wide title={made ? `Connect ${made.server.name}` : 'Register a server'} onClose={onClose}
      footer={made ? <button type="button" className="senda-btn senda-btn-primary" onClick={onClose}>Done</button> : <button type="submit" form="sm-add-server" className="senda-btn senda-btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Register'}</button>}>
      {made ? <Install install={made.install} name={made.server.name}/> : (
        <form id="sm-add-server" className="sm-form" onSubmit={add}>
          <FormField label="Name" error={wrong.name}><input className="senda-input" value={form.name} maxLength={80} required onChange={set('name')}/></FormField>
          <FormField label="Hostname" hint="What the command hostname prints on that server." error={wrong.hostname}><input className="senda-input" value={form.hostname} maxLength={80} required onChange={set('hostname')}/></FormField>
          <FormField label="Environment" error={wrong.environment}><Pick label="Environment" value={form.environment} onChange={(v) => setForm((f) => ({ ...f, environment: v }))} options={environments}/></FormField>
          <FormField label="Notes" error={wrong.notes}><input className="senda-input" value={form.notes} maxLength={300} onChange={set('notes')}/></FormField>
        </form>
      )}
    </SidePanel>
  );
}

function ServerList({ onOpen }) {
  const live = useLive('registry/servers', 15);
  const [adding, setAdding] = useState(false);
  const [env, setEnv] = useState('');
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading the servers…"/>;
  const rows = d.servers.filter((s) => !env || s.environment === env);
  return (
    <div>
      <Fresh live={live}>
        <Pick label="Environment" all="All environments" value={env} onChange={setEnv} options={[...new Set(d.servers.map((s) => s.environment))]}/>
        {d.can_manage && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setAdding(true)}><Plus size={13}/>Register a server</button>}
      </Fresh>
      <div className="sa-stack"><Collector collector={d.collector}/><section className={`senda-card${live.stale ? ' sm-stale' : ''}`}><ServerTable servers={rows} onOpen={onOpen} full/></section></div>
      {adding && <AddServer environments={d.environments} onClose={() => setAdding(false)} onAdded={live.reload}/>}
    </div>
  );
}

function EditServer({ server, onClose, onSaved, onRemoved }) {
  const { send, saving, wrong } = useSend();
  const [form, setForm] = useState({ name: server.name, environment: server.environment, notes: server.notes, enabled: server.enabled });
  const [made, setMade] = useState(null);
  const [sure, setSure] = useState('');
  const save = async (e) => { e.preventDefault(); if (await send(`registry/servers/${server.id}`, 'PATCH', form, 'Saved')) { onSaved(); onClose(); } };
  return (
    <SidePanel wide={!!made} title={made ? `New key for ${server.name}` : server.name} onClose={onClose} footer={made ? <button type="button" className="senda-btn senda-btn-primary" onClick={onClose}>Done</button> : <button type="submit" form="sm-edit-server" className="senda-btn senda-btn-primary" disabled={saving}>Save</button>}>
      {made ? <Install install={made.install} name={server.name}/> : (
        <>
          <form id="sm-edit-server" className="sm-form" onSubmit={save}>
            <FormField label="Name" error={wrong.name}><input className="senda-input" value={form.name} maxLength={80} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}/></FormField>
            <FormField label="Environment" error={wrong.environment}><Pick label="Environment" value={form.environment} onChange={(v) => setForm((f) => ({ ...f, environment: v }))} options={['production', 'staging', 'development', 'testing']}/></FormField>
            <FormField label="Notes"><input className="senda-input" value={form.notes} maxLength={300} onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}/></FormField>
            <label className="sm-check"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}/>Watch this server and raise alerts for it</label>
          </form>
          {server.kind === 'agent' && (
            <div className="sm-form">
              <h3>Connection</h3>
              <p className="sa-note">Key in use: {server.token_hint ? `${server.token_hint}…` : 'none'}. A new key ends the old one at once.</p>
              {sure === 'key' ? <div className="sm-row"><button type="button" className="senda-btn senda-btn-danger" disabled={saving} onClick={async () => { const got = await send(`registry/servers/${server.id}/key`, 'POST'); if (got) { setMade(got); onSaved(); } }}>End the old key and make a new one</button><button type="button" className="senda-btn senda-btn-ghost" onClick={() => setSure('')}>Cancel</button></div>
                : sure === 'remove' ? <div className="sm-row"><button type="button" className="senda-btn senda-btn-danger" disabled={saving} onClick={async () => { if (await send(`registry/servers/${server.id}`, 'DELETE', null, 'Server removed')) { onClose(); onRemoved(); } }}>Stop watching {server.name}</button><button type="button" className="senda-btn senda-btn-ghost" onClick={() => setSure('')}>Cancel</button></div>
                  : <div className="sm-row"><button type="button" className="senda-btn senda-btn-ghost" onClick={() => setSure('key')}>New key</button><button type="button" className="senda-btn senda-btn-danger" onClick={() => setSure('remove')}>Remove server</button></div>}
            </div>
          )}
        </>
      )}
    </SidePanel>
  );
}

function ServerPage({ id, back }) {
  const { setActive: open } = useContext(AppContext);
  const live = useLive(`registry/servers/${id}`, 10);
  const [editing, setEditing] = useState(false);
  const d = live.data;
  const top = <button type="button" className="sa-link sm-back" onClick={back}><ChevronLeft size={14}/>All servers</button>;
  if (!d) return <div>{top}{live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading the server…"/>}</div>;
  const { server: s, info, live: now } = d;
  const memory = now.memory || {}, disks = now.disks || [], network = Object.entries(now.network || {}), io = Object.entries(now.disk_io || {});
  const cached = memory.total ? Math.max(Math.min(memory.cache || 0, memory.total - memory.used), 0) : 0;
  const memParts = memory.total ? [['Programs', memory.used, '#0A5CDB'], ['File cache (given back on demand)', cached, '#9CC0F2'], ['Free', Math.max(memory.total - memory.used - cached, 0), '#E9ECF2']] : [];
  const pressure = memory.pressure?.some;
  return (
    <div>
      <div className="sm-title">{top}<h2>{s.name}</h2><State status={s.status}/><span className="sa-note">{[s.hostname, s.environment, s.last_seen ? `last report ${stamp(s.last_seen)}` : 'has not reported yet'].join(' · ')}</span>
        {d.can_manage && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setEditing(true)}>Edit</button>}</div>
      <Fresh live={live}/>
      <div className="sa-stack">
        {['late', 'offline'].includes(s.status) && <div className="sa-warn">This server has stopped reporting. The values below are from {stamp(s.last_seen)}.</div>}
        {s.status === 'waiting' ? <Panel title="Waiting for the first report"><Unavailable>Nothing has been received from this server yet. It appears here a minute after the agent is started on it.</Unavailable></Panel> : (
          <>
            <Panel title="Resources" stale={live.stale}><Meters live={{ cpu: { percent: now.cpu_percent, cores: info.cpu_cores, iowait_percent: now.iowait_percent, load: now.load }, memory, disks }} stale={false}/></Panel>
            <div className="sa-cols">
              <Panel className="w6" title="CPU and memory" stale={live.stale}>
                {(now.per_core || []).length > 0 && <div className="sm-cores">{now.per_core.map((v, i) => <div className="sm-core" key={i}><span>Core {i + 1}</span><div className="sm-track"><i className={`t-${toneOf(v, 75, 90)}`} style={{ width: `${Math.min(100, v || 0)}%` }}/></div><b>{pct(v)}</b></div>)}</div>}
                {memParts.length > 0 && <><div className="sm-mem" role="img" aria-label={`Programs ${bytes(memory.used)}, file cache ${bytes(memory.cache)}, total ${bytes(memory.total)}`}>{memParts.map(([name, v, color]) => <i key={name} style={{ width: `${(v / memory.total) * 100}%`, background: color }}/>)}</div>
                  <div className="sm-legend">{memParts.map(([name, v, color]) => <span key={name}><i style={{ background: color }}/>{name} {bytes(v)}</span>)}</div></>}
                <div className="sa-panel-body" style={{ paddingTop: 0 }}><Facts items={[
                  ['Available to programs', memory.available != null ? `${bytes(memory.available)} (${pct(memory.available_percent)})` : null],
                  ['Swap', memory.swap_total ? `${bytes(memory.swap_used)} of ${bytes(memory.swap_total)} (${pct(memory.swap_percent)})${memory.swap_in_per_s != null ? ` · in ${num(memory.swap_in_per_s, 1)}/s · out ${num(memory.swap_out_per_s, 1)}/s` : ''}` : memory.swap_total === 0 ? 'No swap on this server' : NA],
                  ['Memory pressure', pressure ? `${pct(pressure.avg10)} of the last 10 s, ${pct(pressure.avg60)} of the last minute spent waiting for memory` : NA],
                  ['Programs killed for lack of memory', memory.oom_kills != null ? `${num(memory.oom_kills)} since the server started` : null],
                ]}/></div>
              </Panel>
              <Panel className="w6" title="This server" stale={live.stale}>
                <div className="sa-panel-body"><Facts items={[['Hostname', s.hostname], ['System', info.os], ['Kernel', info.kernel], ['Processor', info.cpu_model], ['Cores', info.cpu_cores], ['Memory', info.memory_total && bytes(info.memory_total)], ['Up for', info.uptime_seconds != null ? span(info.uptime_seconds) : null],
                  ['Started', info.booted_at ? stamp(info.booted_at) : null], ['Architecture', info.architecture], ['Read by', s.kind === 'local' ? 'This application' : s.kind === 'internal' ? 'The SENDA service running on it' : `The SENDA agent ${d.agent.version || ''}${d.agent.memory_bytes ? `, using ${bytes(d.agent.memory_bytes)}` : ''}`],
                  ['Reports lost', d.agent.dropped ? num(d.agent.dropped) : null], ['Notes', s.notes]]}/></div>
              </Panel>
              <Panel className="w12" title="Applications on this server" stale={live.stale}>
                <Table rows={d.deployments.length} empty="No application has been assigned to this server." head={[['Application'], ['Runs as'], ['Version'], ['Last updated']]}>
                  {d.deployments.map((x) => <tr key={x.application.id}><td><button type="button" className="sm-rowbtn" onClick={() => open('monitoring/applications', `?id=${x.application.id}`)}>{x.application.name}</button></td><td>{or(x.method)}</td><td className="sm-mono">{or([x.version, x.commit?.slice(0, 8)].filter(Boolean).join(' · '))}</td><td>{x.deployed_at ? stamp(x.deployed_at) : NA}</td></tr>)}
                </Table>
              </Panel>
              <Panel className="w6" title="Disks" stale={live.stale}>
                <Table rows={disks.length} empty={NA} head={[['Mounted at'], ['Used', 1], ['Free', 1], ['Size', 1], ['File entries', 1]]}>
                  {disks.map((x) => <tr key={x.mount}><td>{x.mount}{x.read_only ? ' (read-only)' : ''}</td><td className="sm-num">{level(x.used_percent, 80, 90)}</td><td className="sm-num">{bytes(x.available)}</td><td className="sm-num">{bytes(x.total)}</td><td className="sm-num">{or(x.inodes_percent, pct(x.inodes_percent))}</td></tr>)}
                </Table>
                {io.length > 0 && <Table head={[['Disk'], ['Reading', 1], ['Writing', 1], ['Busy', 1]]}>{io.map(([name, v]) => <tr key={name}><td>{name}</td><td className="sm-num">{bytes(v.read_bytes_per_s, true)}</td><td className="sm-num">{bytes(v.write_bytes_per_s, true)}</td><td className="sm-num">{pct(v.busy_percent)}</td></tr>)}</Table>}
              </Panel>
              <Panel className="w6" title="Network" stale={live.stale}>
                <Table rows={network.length} empty={NA} head={[['Network'], ['Received', 1], ['Sent', 1], ['Errors', 1], ['Dropped', 1]]}>
                  {network.map(([name, v]) => <tr key={name}><td>{name}</td><td className="sm-num">{bytes(v.rx_bytes_per_s, true)}</td><td className="sm-num">{bytes(v.tx_bytes_per_s, true)}</td><td className="sm-num">{or(v.errors, num(v.errors))}</td><td className="sm-num">{or(v.dropped, num(v.dropped))}</td></tr>)}
                </Table>
              </Panel>
              <Panel className="w12" title="Services" stale={live.stale}><ServiceRows rows={d.services} empty="No service was reported from this server."/></Panel>
              {(d.containers.rows.length > 0 || d.containers.note) && <Panel className="w12" title="Containers" stale={live.stale}>{d.containers.rows.length ? <ServiceRows rows={d.containers.rows}/> : <Unavailable>{{ 'not installed': 'Docker is not installed on this server.', 'not read': 'Docker is installed, but the agent may not read it.', read: 'Docker is installed and no container runs.' }[d.containers.note] || d.containers.note}</Unavailable>}</Panel>}
              {d.databases.length > 0 && <Panel className="w12" title="Databases" stale={live.stale}><Table head={[['Database'], ['Engine'], ['Used by'], ['State']]}>{d.databases.map((x) => <tr key={x.id}><td>{x.name}</td><td>{or(x.engine)}</td><td>{x.applications.map((a) => a.name).join(', ') || 'Not assigned'}</td><td><State status={x.status}/></td></tr>)}</Table></Panel>}
              <Panel className="w12" title="Alerts on this server" stale={live.stale}><AlertRows alerts={d.alerts}/></Panel>
              {now.processes?.length > 0 && (
                <Panel className="w12" title="Busiest processes" note="Names only; command lines are never read" stale={live.stale}>
                  <Table head={[['Program'], ['Process id', 1], ['CPU', 1], ['Memory', 1], ['Threads', 1], ['State']]}>{now.processes.map((p) => <tr key={p.pid}><td>{p.name}</td><td className="sm-num">{p.pid}</td><td className="sm-num">{or(p.cpu_percent, pct(p.cpu_percent))}</td><td className="sm-num">{bytes(p.memory)}</td><td className="sm-num">{or(p.threads, num(p.threads))}</td><td>{or(p.state)}</td></tr>)}</Table>
                </Panel>
              )}
            </div>
            <History server={s.hostname}/>
          </>
        )}
      </div>
      {editing && <EditServer server={s} onClose={() => setEditing(false)} onSaved={live.reload} onRemoved={back}/>}
    </div>
  );
}

/** Parts that run: systemd units, containers and programs, with only the numbers the system keeps for each. */
export function ServiceRows({ rows, empty, onOpen }) {
  return (
    <Table rows={rows.length} empty={empty} head={[['Service'], ['State'], ['Server'], ['Application'], ['CPU', 1], ['Memory', 1], ['Restarts', 1], ['Running since'], ['Checked']]}>
      {rows.map((p) => (
        <tr key={p.id}><td className="sm-first">{onOpen ? <button type="button" className="sm-rowbtn" onClick={() => onOpen(p)}>{p.name}</button> : p.name}<div className="sa-note">{[p.role, p.source, p.detail].filter(Boolean).join(' · ')}</div></td><td><State status={p.status}/></td><td>{p.server.name}</td><td>{p.application?.name || 'Not assigned'}</td>
          <td className="sm-num">{or(p.cpu_percent, pct(p.cpu_percent))}</td><td className="sm-num">{or(p.memory_bytes, bytes(p.memory_bytes))}</td><td className="sm-num">{or(p.restarts, num(p.restarts))}</td><td>{p.started_at ? stamp(p.started_at) : NA}</td><td>{p.checked_at ? stamp(p.checked_at) : NA}</td></tr>
      ))}
    </Table>
  );
}

function History({ server }) {
  const [minutes, setMinutes] = useState(60);
  const history = useLive(`history?${query({ minutes, server })}`, 60);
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

export function Storage({ access }) {
  const live = useLive('storage', access.intervals.disk);
  const servers = useLive('registry/storage', 60);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState label="Reading…"/>;
  const g = d.fullest_filesystem_growth;
  return (
    <div>
      <Fresh live={live}><span>{d.read_only}</span></Fresh>
      <div className="sa-stack">
        {(servers.data?.servers || []).filter((x) => !x.local).map((x) => (
          <Panel key={x.id} title={x.name} stale={servers.stale || ['late', 'offline'].includes(x.status)} note={x.last_seen ? `Reported ${stamp(x.last_seen)}` : 'Nothing reported yet'}>
            <Table rows={x.filesystems.length} empty={NA} head={[['Mounted at'], ['Used', 1], ['Free', 1], ['Size', 1], ['File entries used', 1]]}>{x.filesystems.map((f) => <tr key={f.mount}><td>{f.mount}</td><td className="sm-num">{level(f.used_percent, 80, 90)}</td><td className="sm-num">{bytes(f.available)}</td><td className="sm-num">{bytes(f.total)}</td><td className="sm-num">{or(f.inodes_percent, pct(f.inodes_percent))}</td></tr>)}</Table>
            {x.folders.length > 0 && <Table head={[['Folder'], ['Size', 1], ['Files', 1]]}>{x.folders.map((f) => <tr key={f.key || f.label}><td>{f.label}</td><td className="sm-num">{f.complete === false ? 'more than ' : ''}{bytes(f.bytes)}</td><td className="sm-num">{or(f.files, num(f.files))}</td></tr>)}</Table>}
          </Panel>
        ))}
        <Panel title={`${servers.data?.servers.find((x) => x.local)?.name || 'API server'}: filesystems`} stale={live.stale}>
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
