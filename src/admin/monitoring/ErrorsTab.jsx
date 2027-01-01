// Errors: problems grouped by what failed and where, and everything recorded about each.
import React, { useContext, useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { adminFetch, AppContext, ErrorState, errorText, Facts, LoadingState, PagerFooter, SidePanel, ToneBadge, useSettled, useUrlFilters } from '../core';
import { API, Denied, Fresh, LineChart, ms, NA, num, or, Pick, query, stamp, useLive, useSend } from './parts';
import { Code, EntryFacts, person, Section, Steps } from './entry';
import { ERR, ErrorRows } from './rows';

const CATEGORY = { http: 'Refused or failed request', application: 'Application', database: 'Database', provider: 'Outside provider' };

function Occurrence({ row }) {
  return (
    <details className="sm-occ"><summary><span>{stamp(row.at)}</span>{row.status ? <Code value={row.status}/> : null}<span>{person(row.user)}</span><span className="sm-mono">{row.ip}</span><span>{row.duration_ms != null ? ms(row.duration_ms) : ''}</span></summary><EntryFacts entry={row}/></details>
  );
}

function ErrorPanel({ id, onClose, onChanged, onOpen }) {
  const { onLogout, setActive: open } = useContext(AppContext);
  const { send, saving } = useSend();
  const [d, setD] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  useEffect(() => { let on = true; adminFetch(`${API}/errors/${id}`, {}, onLogout).then((r) => { if (!on) return; if (r?.success) { setD(r.data); setNote(r.data.error.note || ''); } else setError(errorText(r?.error) || 'Could not be read.'); }).catch((e) => on && setError(e.message)); return () => { on = false; }; }, [id, onLogout]);
  const mark = async (status) => { const got = await send(`errors/${id}`, 'POST', { status, note }, `Marked ${ERR[status][1].toLowerCase()}`); if (got) { setD(got); onChanged(); } };
  const e = d?.error, s = e?.sample || {}, first = d?.occurrences?.[0], n = d?.numbers;
  return (
    <SidePanel wide title="Error" onClose={onClose} footer={e && <>
      {e.status !== 'investigating' && e.status !== 'resolved' && <button type="button" className="senda-btn senda-btn-ghost" disabled={saving} onClick={() => mark('investigating')}>Start investigating</button>}
      {e.status !== 'resolved' ? <button type="button" className="senda-btn senda-btn-primary" disabled={saving} onClick={() => mark('resolved')}>Mark resolved</button> : <button type="button" className="senda-btn senda-btn-ghost" disabled={saving} onClick={() => mark('new')}>Reopen</button>}
      {d.can.logs && <button type="button" className="senda-btn senda-btn-ghost" onClick={() => open('monitoring/logs', `?mode=history&preset=10080&fingerprint=${e.fingerprint}`)}>Show in the logs</button>}</>}>
      {error ? <ErrorState message={error}/> : !e ? <LoadingState/> : (
        <>
          <div className="sm-row"><ToneBadge tone={ERR[e.status][0]}>{ERR[e.status][1]}</ToneBadge>{e.status_code && <Code value={e.status_code}/>}<b style={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{e.title}</b></div>
          <Section title="Overview"><Facts items={[['Kind', CATEGORY[e.category] || e.category], ['Status returned', or(e.status_code)], ['Error code', or(e.error_code)], ['Exception', e.kind], ['Server', or(e.server)], ['Application', or(e.application)], ['Service', or(e.service)], ['Environment', or(e.environment)], ['Endpoint', e.endpoint ? <span key="e" className="sm-mono">{e.method} /{e.endpoint}</span> : NA],
            ['Seen', e.count === 1 ? 'Once' : `${num(e.count)} times`], ['First seen', stamp(e.first_seen)], ['Last seen', stamp(e.last_seen)]]}/></Section>
          <Section title="What was recorded"><pre className="sm-pre">{s.message || NA}</pre></Section>
          {e.provider && <Section title="Outside provider"><Facts items={[['Provider', e.provider], ["The provider's own status", or(s.provider_status)], ["The provider's request ID", or(s.provider_request_id)], ['Status SENDA returned', or(e.status_code)]]}/></Section>}
          {!d.can.details ? <p className="sa-note" style={{ marginTop: 12 }}>Your account may see that this error exists. Its technical details need the permission "Open an error's technical details".</p> : (
            <>
              {d.hints.length > 0 && <Section title="What the records show"><ul className="sm-hints">{d.hints.map((h, i) => <li key={i}>{h.text}</li>)}</ul><p className="sa-note">Counted from stored entries. They show where to look, not the cause.</p></Section>}
              <Section title={`Last ${n.days} days`}><Facts items={[['Stored occurrences', num(n.stored)], ['Requests affected', num(n.requests)], ['Signed-in people affected', num(n.users)], ['Organizations', num(n.tenants)], ['IP addresses', num(n.ips)]]}/>{n.by_hour.length > 1 && <LineChart points={n.by_hour} field="count" label="Each hour it happened" format={(v) => num(v)} height={70} color="#C5362C"/>}</Section>
              {s.trace && <Section title="Where it happened"><pre className="sm-pre">{s.trace}</pre></Section>}
              {!s.trace && s.where && <Section title="Where it happened"><pre className="sm-pre">{s.where}</pre></Section>}
              {first ? <><h3>The newest occurrence</h3><EntryFacts entry={first} full={false}/></> : <p className="sa-note" style={{ marginTop: 12 }}>The single occurrences are no longer stored.</p>}
              {d.logs === null ? null : d.logs.length > 0 && <Section title="Recorded for the same request"><Steps entries={d.logs} current={first?.id}/></Section>}
              {d.occurrences.length > 1 && <Section title={`Earlier occurrences (newest ${d.occurrences.length})`}>{d.occurrences.slice(1).map((row) => <Occurrence key={row.id} row={row}/>)}</Section>}
              {d.similar.length > 0 && <Section title="Similar errors"><ul className="sa-list sm-tight">{d.similar.map((x) => <li key={x.id}><div style={{ minWidth: 0 }}><button type="button" className="sm-rowbtn" onClick={() => onOpen(x.id)}>{x.title}</button><div className="sa-note">{Array.isArray(x.why) ? x.why.join(', ') : x.why} · {num(x.count)} times · {stamp(x.last_seen)}</div></div></li>)}</ul></Section>}
            </>
          )}
          <Section title="Investigation">
            {e.history.length > 0 && <ul className="sm-history">{[...e.history].reverse().map((h, i) => <li key={i}><b>{ERR[h.to]?.[1] || h.to}</b> {stamp(h.at)}{h.by ? ` by ${h.by}` : ''}{h.note && <div className="sa-note">{h.note}</div>}</li>)}</ul>}
            <label className="sm-field"><span>Note for colleagues, saved with the next status change</span><textarea className="senda-input" rows={2} maxLength={300} value={note} onChange={(ev) => setNote(ev.target.value)}/></label>
            <p className="sa-note">Only a person marks an error resolved. If it happens again after that, it is marked "Came back".</p>
          </Section>
        </>
      )}
    </SidePanel>
  );
}

const EMPTY = { status: 'open', code: '', server: '', application: '', service: '', environment: '', provider: '', category: '', sort: '', search: '', id: '' };
export function Errors({ access }) {
  const may = access.permissions['monitoring.errors.view'];
  const [f, setF] = useUrlFilters(EMPTY);
  const [text, setText] = useState(f.search);
  const [page, setPage] = useState(1);
  const search = useSettled(text.trim(), 350);
  const { id, search: _, ...rest } = f;
  const key = query({ ...rest, search });
  useEffect(() => { setPage(1); }, [key]);
  const live = useLive(may ? `errors?${key}&page=${page}` : '', 30);
  if (!may) return <Denied what="errors"/>;
  const d = live.data, c = d?.choices || {}, n = d?.counts;
  return (
    <div>
      <Fresh live={live}/>
      <section className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" placeholder="Find an error, endpoint, code or provider" aria-label="Find an error" value={text} onChange={(e) => setText(e.target.value)}/></label>
          <Pick label="Investigation" value={f.status} onChange={(v) => setF({ status: v })} options={[['open', `Not resolved${n ? ` (${num(n.new + n.investigating + n.regressed)})` : ''}`], ...Object.entries(ERR).map(([k, [, label]]) => [k, `${label}${n ? ` (${num(n[k])})` : ''}`]), ['all', 'All']]}/>
          <Pick label="Status code" all="Any status code" value={f.code} onChange={(v) => setF({ code: v })} options={[['4xx', '4XX errors'], ['5xx', '5XX errors'], ...(c.codes || []).map((x) => [String(x), String(x)])]}/>
          <Pick label="Kind" all="Every kind" value={f.category} onChange={(v) => setF({ category: v })} options={Object.entries(CATEGORY)}/>
          <Pick label="Server" all="All servers" value={f.server} onChange={(v) => setF({ server: v })} options={c.servers}/>
          <Pick label="Application" all="All applications" value={f.application} onChange={(v) => setF({ application: v })} options={c.applications}/>
          <Pick label="Service" all="All services" value={f.service} onChange={(v) => setF({ service: v })} options={c.services}/>
          {c.providers?.length > 0 && <Pick label="Provider" all="All providers" value={f.provider} onChange={(v) => setF({ provider: v })} options={c.providers}/>}
          <Pick label="Order" value={f.sort} onChange={(v) => setF({ sort: v })} options={[['', 'Newest first'], ['count', 'Most often'], ['first_seen', 'First seen']]}/>
        </div>
        {!d ? (live.error ? <ErrorState message={live.error} onRetry={live.reload}/> : <LoadingState/>) : (
          <div className={live.stale ? 'sm-stale' : undefined}>
            <ErrorRows errors={d.errors} onOpen={(x) => setF({ id: String(x) })} empty={key === 'status=open' ? 'No unresolved error has been recorded.' : 'No error matches.'}/>
            {d.total > d.page_size && <PagerFooter page={page} setPage={setPage} hasNext={page * d.page_size < d.total} count={d.total} label="errors" pageSize={d.page_size}/>}
          </div>
        )}
      </section>
      {id && <ErrorPanel key={id} id={id} onClose={() => setF({ id: '' })} onChanged={live.reload} onOpen={(x) => setF({ id: String(x) })}/>}
    </div>
  );
}
