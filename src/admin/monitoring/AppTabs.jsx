// Applications and Services: what runs, where, and whether it works.
import React, { useContext, useState } from 'react';
import { ChevronLeft, Plus } from 'lucide-react';
import { AppContext, ErrorState, Facts, LoadingState, SidePanel, ToneBadge, useUrlFilters } from '../core';
import { bytes, FormField, Fresh, ms, NA, num, or, Panel, pct, Pick, query, span, stamp, State, Table, TONE, Unavailable, useLive, useSend } from './parts';
import { AlertRows, ErrorRows } from './rows';
import { ServiceRows } from './ServerTabs';

const ENVIRONMENTS = ['production', 'staging', 'development', 'testing'];

export function Applications() {
  const [at, setAt] = useUrlFilters({ id: '' });
  return at.id ? <ApplicationPage key={at.id} id={at.id} back={() => setAt({ id: '' })}/> : <ApplicationList onOpen={(id) => setAt({ id: String(id) })}/>;
}

function ApplicationForm({ app, servers, onClose, onSaved, onRemoved }) {
  const { send, saving, wrong } = useSend();
  const [form, setForm] = useState({ name: app?.name || '', codebase: app?.codebase || '', environment: app?.environment || 'production', notes: app?.notes || '', enabled: app?.enabled ?? true, servers: app?.servers.map((s) => s.id) || [] });
  const [sure, setSure] = useState(false);
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const save = async (e) => { e.preventDefault(); const got = await send(app ? `registry/applications/${app.id}` : 'registry/applications', app ? 'PATCH' : 'POST', form, app ? 'Saved' : 'Application registered'); if (got) { onSaved(); onClose(); } };
  return (
    <SidePanel title={app ? app.name : 'Register an application'} onClose={onClose} footer={<><button type="submit" form="sm-app" className="senda-btn senda-btn-primary" disabled={saving}>Save</button>
      {app && (sure ? <button type="button" className="senda-btn senda-btn-danger" disabled={saving} onClick={async () => { if (await send(`registry/applications/${app.id}`, 'DELETE', null, 'Application removed')) { onClose(); onRemoved(); } }}>Really remove {app.name}</button> : <button type="button" className="senda-btn senda-btn-danger" onClick={() => setSure(true)}>Remove</button>)}</>}>
      <form id="sm-app" className="sm-form" onSubmit={save}>
        <FormField label="Name" error={wrong.name}><input className="senda-input" required maxLength={80} value={form.name} onChange={set('name')}/></FormField>
        <FormField label="Codebase" hint="The repository's name, for example company/project. Never a key or password." error={wrong.codebase}><input className="senda-input" maxLength={160} value={form.codebase} onChange={set('codebase')}/></FormField>
        <FormField label="Environment" error={wrong.environment}><Pick label="Environment" value={form.environment} onChange={(v) => setForm((f) => ({ ...f, environment: v }))} options={ENVIRONMENTS}/></FormField>
        <fieldset className="sm-set"><legend>Runs on</legend>{servers.map((s) => <label className="sm-check" key={s.id}><input type="checkbox" checked={form.servers.includes(s.id)} onChange={(e) => setForm((f) => ({ ...f, servers: e.target.checked ? [...f.servers, s.id] : f.servers.filter((x) => x !== s.id) }))}/>{s.name}</label>)}{wrong.servers && <em role="alert">{wrong.servers}</em>}</fieldset>
        <FormField label="Notes"><input className="senda-input" maxLength={300} value={form.notes} onChange={set('notes')}/></FormField>
        {app && <label className="sm-check"><input type="checkbox" checked={form.enabled} onChange={(e) => setForm((f) => ({ ...f, enabled: e.target.checked }))}/>Watch this application</label>}
      </form>
    </SidePanel>
  );
}

const used = (r) => (r.memory_bytes == null ? null : `${bytes(r.memory_bytes)}${r.measured_parts < r.parts ? ` (${r.measured_parts} of ${r.parts} parts)` : ''}`);

function ApplicationList({ onOpen }) {
  const live = useLive('registry/applications', 15);
  const [adding, setAdding] = useState(false);
  const [server, setServer] = useState('');
  const [env, setEnv] = useState('');
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState/>;
  const rows = d.applications.filter((a) => (!server || a.servers.some((s) => String(s.id) === server)) && (!env || a.environment === env));
  return (
    <div>
      <Fresh live={live}>
        <Pick label="Server" all="All servers" value={server} onChange={setServer} options={d.servers.map((s) => [String(s.id), s.name])}/><Pick label="Environment" all="All environments" value={env} onChange={setEnv} options={[...new Set(d.applications.map((a) => a.environment))]}/>
        {d.can_manage && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setAdding(true)}><Plus size={13}/>Register an application</button>}
      </Fresh>
      <section className={`senda-card${live.stale ? ' sm-stale' : ''}`}>
        <Table rows={rows.length} empty="No application matches." head={[['Application'], ['State'], ['Servers'], ['Runs as'], ['Version'], ['Services', 1], ['Memory', 1], ['95% under', 1], ['Error rate', 1], ['Errors, 24 h', 1]]}>
          {rows.map((a) => (
            <tr key={a.id}><td className="sm-first"><button type="button" className="sm-rowbtn" onClick={() => onOpen(a.id)}>{a.name}</button><div className="sa-note">{[a.codebase, a.environment].filter(Boolean).join(' · ')}</div></td><td><State status={a.status}/></td><td>{a.servers.map((s) => s.name).join(', ') || NA}</td><td>{or(a.method)}</td>
              <td className="sm-mono">{or([a.version, a.commit?.slice(0, 8)].filter(Boolean).join(' · '))}</td><td className="sm-num">{num(a.services.total)}{a.services.down ? ` (${a.services.down} down)` : ''}</td><td className="sm-num">{or(used(a.resources))}</td><td className="sm-num">{or(a.api, ms(a.api?.p95_ms))}</td><td className="sm-num">{or(a.api, pct(a.api?.error_rate))}</td><td className="sm-num">{num(a.errors_24h)}</td></tr>
          ))}
        </Table>
      </section>
      {adding && <ApplicationForm servers={d.servers} onClose={() => setAdding(false)} onSaved={live.reload}/>}
    </div>
  );
}

function ApplicationPage({ id, back }) {
  const { setActive: open } = useContext(AppContext);
  const live = useLive(`registry/applications/${id}`, 15);
  const list = useLive('registry/servers', 0);
  const [editing, setEditing] = useState(false);
  const d = live.data;
  const top = <button type="button" className="sa-link sm-back" onClick={back}><ChevronLeft size={14}/>All applications</button>;
  if (!d) return <div>{top}{live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState/>}</div>;
  const a = d.application, t = d.api?.total;
  return (
    <div>
      <div className="sm-title">{top}<h2>{a.name}</h2><State status={a.status}/><span className="sa-note">{[a.codebase, a.environment].filter(Boolean).join(' · ')}</span>{d.can_manage && list.data && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setEditing(true)}>Edit</button>}</div>
      <Fresh live={live}/>
      <div className="sa-cols">
        <Panel className="w6" title="Where it runs" stale={live.stale}>
          <Table rows={a.deployments.length} empty="No server reports this application, and none was chosen." head={[['Server'], ['State'], ['Runs as'], ['Version'], ['Last updated']]}>
            {a.deployments.map((x) => <tr key={x.server.id}><td><button type="button" className="sm-rowbtn" onClick={() => open('monitoring/servers', `?id=${x.server.id}`)}>{x.server.name}</button></td><td><State status={x.server.status}/></td><td>{or(x.method)}</td><td className="sm-mono">{or([x.version, x.commit?.slice(0, 8)].filter(Boolean).join(' · '))}</td><td>{x.deployed_at ? stamp(x.deployed_at) : NA}</td></tr>)}
          </Table>
        </Panel>
        <Panel className="w6" title="API and resources" stale={live.stale} note={t ? 'Last hour' : undefined}>
          <div className="sa-panel-body"><Facts items={[['Requests', t ? `${num(t.count)} (${num(t.per_minute, 1)} a minute)` : NA], ['Response time', t ? `median ${ms(t.p50_ms)} · 95% under ${ms(t.p95_ms)} · 99% under ${ms(t.p99_ms)}` : NA], ['Server errors', t ? `${num(t.errors)} (${pct(t.error_rate)})` : NA], ['Timeouts (over 30 s)', t ? num(t.timeouts) : NA],
            ['Memory of its own services', used(a.resources) || NA], ['CPU of its own services', a.resources.cpu_percent != null ? pct(a.resources.cpu_percent) : NA], ['Found', a.discovered ? 'Reported by a server' : 'Registered by staff'], ['Notes', a.notes]]}/></div>
        </Panel>
        <Panel className="w12" title="Services" stale={live.stale}><ServiceRows rows={d.services} empty="No service belongs to this application yet. Assign one on the Services tab."/></Panel>
        {d.api && <Panel className="w12" title="Busiest addresses, last hour" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/api')}>API Performance</button>}><Table head={[['Address'], ['Requests', 1], ['Median', 1], ['95%', 1], ['Errors', 1]]}>{d.api.routes.map((r) => <tr key={`${r.method} ${r.route}`}><td className="sm-mono sm-route"><b>{r.method}</b> /{r.route}</td><td className="sm-num">{num(r.count)}</td><td className="sm-num">{ms(r.p50_ms)}</td><td className="sm-num">{ms(r.p95_ms)}</td><td className="sm-num">{num(r.errors)}</td></tr>)}</Table></Panel>}
        {d.databases.length > 0 && <Panel className="w12" title="Databases" stale={live.stale}><Table head={[['Database'], ['Engine'], ['Server'], ['State']]}>{d.databases.map((x) => <tr key={x.id}><td>{x.name}</td><td>{or(x.engine)}</td><td>{x.server.name}</td><td><State status={x.status}/></td></tr>)}</Table></Panel>}
        <Panel className="w6" title="Alerts" stale={live.stale}><AlertRows alerts={d.alerts}/></Panel>
        {d.errors && <Panel className="w6" title="Recent errors" stale={live.stale} end={<button type="button" className="sa-link" onClick={() => open('monitoring/errors', `?application=${encodeURIComponent(a.key)}`)}>All of them</button>}><ErrorRows errors={d.errors} onOpen={(e) => open('monitoring/errors', `?id=${e}`)} brief/></Panel>}
      </div>
      {editing && <ApplicationForm app={a} servers={list.data.servers} onClose={() => setEditing(false)} onSaved={live.reload} onRemoved={back}/>}
    </div>
  );
}

// ── Services ────────────────────────────────────────────────────────────
function ServicePanel({ part, data, onClose, onSaved }) {
  const { send, saving } = useSend();
  const save = async (body, done) => { if (await send(`registry/services/${part.id}`, 'PATCH', body, done)) { onSaved(); onClose(); } };
  const [app, setApp] = useState(part.application ? String(part.application.id) : '');
  const [role, setRole] = useState(part.role || '');
  return (
    <SidePanel title={part.name} onClose={onClose} footer={data.can_manage && <><button type="button" className="senda-btn senda-btn-primary" disabled={saving} onClick={() => save({ application: app ? Number(app) : null, role }, 'Saved')}>Save</button>{part.manual && <button type="button" className="senda-btn senda-btn-ghost" disabled={saving} onClick={() => save({ automatic: true }, 'The server decides again from its next report')}>Undo manual choice</button>}
      <button type="button" className="senda-btn senda-btn-ghost" disabled={saving} onClick={() => save({ hidden: !part.hidden }, part.hidden ? 'Shown again' : 'Hidden')}>{part.hidden ? 'Show again' : 'Hide'}</button></>}>
      <Facts items={[['Server', part.server.name], ['State', <State key="s" status={part.status}/>], ['Detail', part.detail], ['State since', part.status_since && stamp(part.status_since)], ['Identifier', part.ref], ['Found through', part.source], ['Process id', part.pid], ['CPU', or(part.cpu_percent, pct(part.cpu_percent))], ['Memory', or(part.memory_bytes, bytes(part.memory_bytes))], ['Restarts', or(part.restarts, num(part.restarts))], ['Running since', part.started_at ? stamp(part.started_at) : NA]]}/>
      {data.can_manage && <div className="sm-form"><FormField label="Belongs to"><Pick label="Application" all="Not assigned" value={app} onChange={setApp} options={data.applications.map((a) => [String(a.id), a.name])}/></FormField><FormField label="Does the work of"><Pick label="Role" all="Not said" value={role} onChange={setRole} options={data.roles}/></FormField></div>}
    </SidePanel>
  );
}

export function Services({ access }) {
  const [f, setF] = useUrlFilters({ server: '', application: '', status: '', environment: '', hidden: '', view: '' });
  const live = useLive(f.view === 'checks' ? '' : `registry/services?${query({ server: f.server, application: f.application, status: f.status, environment: f.environment, hidden: f.hidden })}`, access.intervals.services);
  const [part, setPart] = useState(null);
  const d = live.data;
  const views = <div className="sm-views" role="group" aria-label="View">{[['', 'All servers'], ['checks', 'API server checks']].map(([id, label]) => <button key={id} type="button" aria-pressed={f.view === id} className={`senda-btn senda-btn-ghost senda-btn-sm${f.view === id ? ' is-on' : ''}`} onClick={() => setF({ view: id })}>{label}</button>)}</div>;
  if (f.view === 'checks') return <div>{views}<ServerChecks access={access}/></div>;
  return (
    <div>
      {views}
      <Fresh live={live}/>
      <section className="senda-card">
        <div className="sa-bar">
          <Pick label="Server" all="All servers" value={f.server} onChange={(v) => setF({ server: v })} options={(d?.servers || []).map((s) => [s.hostname, s.name])}/>
          <Pick label="Application" all="All applications" value={f.application} onChange={(v) => setF({ application: v })} options={[...(d?.applications || []).map((a) => [a.key, a.name]), ['none', 'Not assigned']]}/>
          <Pick label="State" all="Any state" value={f.status} onChange={(v) => setF({ status: v })} options={[['ok', 'Working'], ['warning', 'Needs attention'], ['down', 'Not working'], ['unknown', 'Not known']]}/>
          <Pick label="Environment" all="All environments" value={f.environment} onChange={(v) => setF({ environment: v })} options={ENVIRONMENTS}/>
          <label className="sm-check"><input type="checkbox" checked={f.hidden === '1'} onChange={(e) => setF({ hidden: e.target.checked ? '1' : '' })}/>Show hidden</label>
        </div>
        {!d ? (live.error ? <ErrorState message={live.error} onRetry={live.reload}/> : <LoadingState/>) : <div className={live.stale ? 'sm-stale' : undefined}><ServiceRows rows={d.services} empty="No service matches." onOpen={setPart}/></div>}
      </section>
      {part && <ServicePanel part={part} data={d} onClose={() => setPart(null)} onSaved={live.reload}/>}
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

export function ServerChecks({ access }) {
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

