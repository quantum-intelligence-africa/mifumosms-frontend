// Alerts: what is wrong now, the rules, who is told (email, SMS, WhatsApp) and what was sent.
import React, { useContext, useEffect, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { adminFetch, AppContext, ErrorState, LoadingState, PagerFooter, SidePanel, ToneBadge, useSettled, useUrlFilters } from '../core';
import { API, Denied, FormField, Fresh, num, Panel, Pick, query, span, stamp, Table, Unavailable, useLive, useSend, withUnit } from './parts';

const CHANNEL = { email: 'Email', sms: 'SMS', whatsapp: 'WhatsApp' };
const TABS = [['', 'Active Alerts'], ['rules', 'Rules'], ['settings', 'Notification Settings'], ['sent', 'Notification History']];
const SENT = { pending: ['grey', 'Pending'], queued: ['blue', 'Queued'], sent: ['blue', 'Sent'], delivered: ['green', 'Delivered'], failed: ['red', 'Failed'], cancelled: ['grey', 'Cancelled'] };
const SEVERITY = [['warning', 'Warning'], ['critical', 'Critical']];

export function Alerts({ access }) {
  const [f, setF] = useUrlFilters({ view: '' });
  if (access.permissions['monitoring.alerts.view'] === false) return <Denied what="alerts"/>;
  const View = { rules: Rules, settings: Recipients, sent: Sent }[f.view] || Active;
  return (
    <div>
      <div className="sm-views" role="group" aria-label="Alerts">{TABS.map(([id, label]) => <button key={id} type="button" aria-pressed={f.view === id} className={`senda-btn senda-btn-ghost senda-btn-sm${f.view === id ? ' is-on' : ''}`} onClick={() => setF({ view: id })}>{label}</button>)}</div>
      <View access={access} go={(view) => setF({ view })}/>
    </div>
  );
}

const notices = (n) => Object.entries(n).map(([state, count]) => `${count} ${SENT[state]?.[1].toLowerCase() || state}`).join(', ');

function Active({ access, go }) {
  const [f, setF] = useState({ state: 'open', server: '', application: '', severity: '' });
  const live = useLive(`alerts?${query(f)}`, access.intervals.services);
  const { send } = useSend();
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState/>;
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <div>
      <Fresh live={live}/>
      <div className="sa-stack">
        {!d.collector.running && <div className="sa-warn">Rules are checked by the background collector once a minute. {d.collector.last_at ? `Its last reading was ${span(d.collector.age_seconds)} ago, so alerts are not being raised or cleared right now.` : 'It has not run yet, so no alert can be raised.'}</div>}
        {d.told.recipients === 0 && <div className="sa-warn">Nobody is told about alerts yet. {d.can_choose_recipients ? <button type="button" className="sa-link" onClick={() => go('settings')}>Add recipients</button> : 'A person with that permission can add recipients.'}</div>}
        <section className="senda-card">
          <div className="sa-bar">
            <Pick label="Which alerts" value={f.state} onChange={set('state')} options={[['open', `Open (${num(d.counts.active + d.counts.acknowledged)})`], ['active', `Active (${num(d.counts.active)})`], ['acknowledged', `Acknowledged (${num(d.counts.acknowledged)})`], ['history', `Cleared (${num(d.counts.resolved)})`]]}/>
            <Pick label="Severity" all="Any severity" value={f.severity} onChange={set('severity')} options={SEVERITY}/>
            <Pick label="Server" all="All servers" value={f.server} onChange={set('server')} options={d.servers.map((s) => [s.hostname, s.name])}/>
            <Pick label="Application" all="All applications" value={f.application} onChange={set('application')} options={d.applications.map((a) => [a.key, a.name])}/>
          </div>
          <div className={live.stale ? 'sm-stale' : undefined}>
            <Table rows={d.alerts.length} empty={f.state === 'history' ? 'No alert has been raised and cleared yet.' : 'No alert is open.'} head={[['Alert'], ['State'], ['Where'], ['Now', 1], ['Highest', 1], ['Limit', 1], ['Started'], [f.state === 'history' ? 'Cleared' : 'Last seen'], ['Notices'], ['Action']]}>
              {d.alerts.map((a) => (
                <tr key={a.id}><td className="sm-route">{a.rule}<div className="sa-note">{a.evidence}</div></td>
                  <td><ToneBadge tone={a.state === 'active' ? (a.severity === 'critical' ? 'red' : 'amber') : a.state === 'acknowledged' ? 'blue' : 'grey'}>{a.state === 'active' ? (a.severity === 'critical' ? 'Critical' : 'Warning') : a.state === 'acknowledged' ? 'Acknowledged' : 'Cleared'}</ToneBadge>{a.acknowledged_by && <div className="sa-note">{a.acknowledged_by}</div>}</td>
                  <td>{a.component}<div className="sa-note">{[a.component !== a.host && a.host, a.application, a.service, a.environment].filter(Boolean).join(' · ')}</div></td>
                  <td className="sm-num">{withUnit(a.value, a.unit, 2)}</td><td className="sm-num">{withUnit(a.peak, a.unit, 2)}</td><td className="sm-num">{withUnit(a.threshold, a.unit, 2)}</td><td>{stamp(a.started_at)}</td><td>{stamp(a.resolved_at || a.last_seen_at)}</td>
                  <td>{notices(a.notices) || 'None'}</td>
                  <td>{a.state === 'active' && d.can_manage ? <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={async () => { if (await send(`alerts/${a.id}/acknowledge`, 'POST', null, 'Acknowledged')) live.reload(); }}>Acknowledge</button> : ''}</td></tr>
              ))}
            </Table>
          </div>
        </section>
      </div>
    </div>
  );
}

// ── rules ───────────────────────────────────────────────────────────────
function raises(r) { return r.kind === 'state' ? 'It happens' : `${r.comparison === 'below' ? 'Below' : r.kind === 'count' ? 'At least' : 'Above'} ${withUnit(r.threshold, r.unit, 2)}`; }

function RulePanel({ rule, data, people, onClose, onSaved }) {
  const { send, saving, wrong } = useSend();
  const first = data.metrics[0] || {};
  const [f, setF] = useState(() => (rule ? { ...rule } : { name: '', metric: first.key, comparison: 'above', threshold: '', sustained_minutes: 5, severity: 'warning', enabled: true, notify: true, channels: [], recipients: [], cooldown_minutes: 30, escalation_minutes: 60, notify_recovery: true, server: null, application: null, service: '', environment: '' }));
  const [sure, setSure] = useState(false);
  const set = (change) => setF((x) => ({ ...x, ...change }));
  const metric = data.metrics.find((m) => m.key === f.metric) || first;
  const number = (k) => ({ type: 'number', inputMode: 'decimal', className: 'senda-input', value: f[k], onChange: (e) => set({ [k]: e.target.value }) });
  const toggle = (k, v, on) => set({ [k]: on ? [...f[k], v] : f[k].filter((x) => x !== v) });
  const save = async (e) => {
    e.preventDefault();
    const body = Object.fromEntries(['name', 'comparison', 'threshold', 'sustained_minutes', 'severity', 'enabled', 'notify', 'cooldown_minutes', 'escalation_minutes', 'notify_recovery', 'server', 'application', 'service', 'environment', ...(data.can_choose_recipients ? ['channels', 'recipients'] : [])].map((k) => [k, f[k]]));
    if (!rule) body.metric = f.metric;
    if (await send(rule ? `alerts/rules/${rule.id}` : 'alerts/rules', rule ? 'PATCH' : 'POST', body, 'Rule saved')) { onSaved(); onClose(); }
  };
  return (
    <SidePanel title={rule ? rule.name : 'New rule'} onClose={onClose} footer={<><button type="submit" form="sm-rule" className="senda-btn senda-btn-primary" disabled={saving}>Save</button>
      {rule && !rule.built_in && (sure ? <button type="button" className="senda-btn senda-btn-danger" disabled={saving} onClick={async () => { await send(`alerts/rules/${rule.id}`, 'DELETE', null, 'Rule removed'); onSaved(); onClose(); }}>Really remove this rule</button> : <button type="button" className="senda-btn senda-btn-danger" onClick={() => setSure(true)}>Remove</button>)}</>}>
      <form id="sm-rule" className="sm-form" onSubmit={save}>
        <FormField label="Name" error={wrong.name}><input className="senda-input" required maxLength={120} value={f.name} onChange={(e) => set({ name: e.target.value })}/></FormField>
        <FormField label="Measures" error={wrong.metric}>{rule ? <b style={{ fontWeight: 500 }}>{rule.metric_label}</b> : <Pick label="Measures" value={f.metric} onChange={(v) => set({ metric: v })} options={data.metrics.map((m) => [m.key, m.label])}/>}</FormField>
        {metric.kind !== 'state' && <div className="sm-two"><FormField label="Raises when" error={wrong.comparison}><Pick label="Raises when" value={f.comparison} onChange={(v) => set({ comparison: v })} options={metric.kind === 'count' ? [['above', 'At least']] : [['above', 'Above'], ['below', 'Below']]}/></FormField>
          <FormField label={`Limit${metric.unit ? ` (${metric.unit})` : ''}`} error={wrong.threshold}><input {...number('threshold')} required step="any" min={0}/></FormField></div>}
        <div className="sm-two"><FormField label="For at least (minutes)" error={wrong.sustained_minutes}><input {...number('sustained_minutes')} min={2} max={120}/></FormField><FormField label="Severity"><Pick label="Severity" value={f.severity} onChange={(v) => set({ severity: v })} options={SEVERITY}/></FormField></div>
        <div className="sm-two"><FormField label="Server" error={wrong.server}><Pick label="Server" all="Every server" value={f.server} onChange={(v) => set({ server: v ? Number(v) : null })} options={data.servers.map((s) => [s.id, s.name])}/></FormField>
          <FormField label="Application" error={wrong.application}><Pick label="Application" all="Every application" value={f.application} onChange={(v) => set({ application: v ? Number(v) : null })} options={data.applications.map((a) => [a.id, a.name])}/></FormField></div>
        <label className="sm-check"><input type="checkbox" checked={f.enabled} onChange={(e) => set({ enabled: e.target.checked })}/>Check this rule</label>
        <h3>Notices</h3>
        <label className="sm-check"><input type="checkbox" checked={f.notify} onChange={(e) => set({ notify: e.target.checked })}/>Tell people when it raises</label>
        {f.notify && <>
          <label className="sm-check"><input type="checkbox" checked={f.notify_recovery} onChange={(e) => set({ notify_recovery: e.target.checked })}/>Tell them when it clears</label>
          <div className="sm-two"><FormField label="Remind after (minutes)" hint="0 sends no reminder." error={wrong.escalation_minutes}><input {...number('escalation_minutes')} min={0} max={1440}/></FormField><FormField label="Quiet time (minutes)" hint="No new notice if it raises again this soon." error={wrong.cooldown_minutes}><input {...number('cooldown_minutes')} min={0} max={1440}/></FormField></div>
          <fieldset className="sm-set" disabled={!data.can_choose_recipients}><legend>Channels</legend>{Object.entries(CHANNEL).map(([k, label]) => <label className="sm-check" key={k}><input type="checkbox" checked={f.channels.includes(k)} onChange={(e) => toggle('channels', k, e.target.checked)}/>{label}</label>)}<small>{f.channels.length ? 'Only these, if they are switched on in Notification Settings.' : 'None ticked: every channel switched on in Notification Settings.'}</small>{wrong.channels && <em role="alert">{wrong.channels}</em>}</fieldset>
          <fieldset className="sm-set" disabled={!data.can_choose_recipients}><legend>Recipients</legend>{people === null ? <small>Loading…</small> : people.map((p) => <label className="sm-check" key={p.id}><input type="checkbox" checked={f.recipients.includes(p.id)} onChange={(e) => toggle('recipients', p.id, e.target.checked)}/>{p.name || p.address}<small>{CHANNEL[p.channel]}{p.enabled ? '' : ', switched off'}</small></label>)}<small>{f.recipients.length ? 'Only the ticked recipients.' : 'None ticked: everyone on the list.'}</small>{wrong.recipients && <em role="alert">{wrong.recipients}</em>}</fieldset>
        </>}
      </form>
    </SidePanel>
  );
}

function Rules({ access }) {
  const { onLogout } = useContext(AppContext);
  const live = useLive('alerts?state=active', access.intervals.services);
  const [open, setOpen] = useState(null);
  const [people, setPeople] = useState(null);
  useEffect(() => { adminFetch(`${API}/alerts/settings`, {}, onLogout).then((r) => setPeople(r?.success ? r.data.recipients : [])).catch(() => setPeople([])); }, [onLogout]);
  const d = live.data;
  if (!d) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState/>;
  const where = (r) => [d.servers.find((s) => s.id === r.server)?.name, d.applications.find((a) => a.id === r.application)?.name, r.service, r.environment].filter(Boolean).join(' · ') || 'Everywhere';
  const told = (r) => (!r.notify ? 'Nobody' : `${(r.channels.length ? r.channels : d.told.channels).map((c) => CHANNEL[c]).join(', ') || 'No channel on'} · ${r.recipients.length ? `${r.recipients.length} chosen` : 'everyone'}`);
  return (
    <div>
      <Panel title="Rules" stale={live.stale} end={d.can_manage ? <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setOpen('new')}><Plus size={13}/>New rule</button> : <span className="sa-note">You can see the rules; changing them needs the alert permission</span>}>
        <Table rows={d.rules.length} empty="No rule yet." head={[['Rule'], ['Raises when'], ['For at least', 1], ['Severity'], ['Where'], ['Tells'], ['State']]}>
          {d.rules.map((r) => (
            <tr key={r.id}><td className="sm-route">{d.can_manage ? <button type="button" className="sm-rowbtn" onClick={() => setOpen(r)}>{r.name}</button> : r.name}<div className="sa-note">{r.metric_label}</div></td><td>{raises(r)}</td><td className="sm-num">{r.sustained_minutes} min</td><td><ToneBadge tone={r.severity === 'critical' ? 'red' : 'amber'}>{r.severity === 'critical' ? 'Critical' : 'Warning'}</ToneBadge></td>
              <td>{where(r)}</td><td>{told(r)}</td><td>{r.enabled ? 'On' : <span className="sm-na">Off</span>}</td></tr>
          ))}
        </Table>
      </Panel>
      {open && <RulePanel rule={open === 'new' ? null : open} data={d} people={people} onClose={() => setOpen(null)} onSaved={live.reload}/>}
    </div>
  );
}

// ── who is told ─────────────────────────────────────────────────────────
function AddRecipient({ channel, onSaved }) {
  const { send, saving, wrong } = useSend();
  const [f, setF] = useState({ address: '', name: '' });
  const add = async (e) => { e.preventDefault(); if (await send('alerts/recipients', 'POST', { channel, ...f }, 'Recipient added')) { setF({ address: '', name: '' }); onSaved(); } };
  const phone = channel !== 'email';
  return (
    <form className="sm-add" onSubmit={add}>
      <FormField label={phone ? 'Number' : 'Email address'} error={wrong.address || wrong.channel} hint={phone ? 'For example +255 712 345 678 or 0712 345 678.' : undefined}><input className="senda-input" required type={phone ? 'tel' : 'email'} autoComplete="off" value={f.address} onChange={(e) => setF((x) => ({ ...x, address: e.target.value }))}/></FormField>
      <FormField label="Name"><input className="senda-input" maxLength={80} autoComplete="off" value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))}/></FormField>
      <button type="submit" className="senda-btn senda-btn-ghost" disabled={saving}><Plus size={13}/>Add</button>
    </form>
  );
}

function RecipientRow({ r, can, test, usable, onSaved }) {
  const { showToast } = useContext(AppContext);
  const { send, saving, wrong } = useSend();
  const [mode, setMode] = useState('');
  const [f, setF] = useState({ address: r.address, name: r.name });
  const patch = async (body, done) => { if (await send(`alerts/recipients/${r.id}`, 'PATCH', body, done)) { setMode(''); onSaved(); } };
  const tryIt = async () => { const got = await send(`alerts/recipients/${r.id}/test`, 'POST', { accept_cost: r.channel !== 'email' }); setMode(''); if (got) showToast('The test is on its way. Its real result appears in Notification History.'); };
  if (mode === 'edit') return (
    <li className="sm-rec"><FormField label="Address" error={wrong.address}><input className="senda-input" value={f.address} onChange={(e) => setF((x) => ({ ...x, address: e.target.value }))}/></FormField><FormField label="Name"><input className="senda-input" maxLength={80} value={f.name} onChange={(e) => setF((x) => ({ ...x, name: e.target.value }))}/></FormField>
      <div className="sm-row"><button type="button" className="senda-btn senda-btn-primary senda-btn-sm" disabled={saving} onClick={() => patch(f, 'Saved')}>Save</button><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setMode('')}>Cancel</button></div></li>
  );
  return (
    <li className="sm-rec">
      <div style={{ minWidth: 0 }}><span style={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{r.address}</span><div className="sa-note">{[r.name, r.critical_only && 'critical alerts only', !r.enabled && 'switched off'].filter(Boolean).join(' · ') || 'All alerts'}</div></div>
      {mode === 'test' ? <div className="sm-ask"><span>{r.channel === 'email' ? 'Send a real test email now?' : `This sends a real ${CHANNEL[r.channel]} message, and the provider charges for it.`}</span><button type="button" className="senda-btn senda-btn-primary senda-btn-sm" disabled={saving} onClick={tryIt}>{r.channel === 'email' ? 'Send' : 'Send and accept the cost'}</button><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setMode('')}>Cancel</button></div>
        : mode === 'remove' ? <div className="sm-ask"><span>Stop telling {r.name || r.address}?</span><button type="button" className="senda-btn senda-btn-danger senda-btn-sm" disabled={saving} onClick={async () => { const got = await send(`alerts/recipients/${r.id}`, 'DELETE', null, 'Recipient removed'); if (got) { if (got.rules_now_for_everyone.length) showToast(`Now told to everyone: ${got.rules_now_for_everyone.join(', ')}`); onSaved(); } }}>Remove</button><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => setMode('')}>Cancel</button></div>
          : <div className="sm-row sm-acts">
            {can && <><label className="sm-check"><input type="checkbox" checked={r.enabled} disabled={saving} onChange={(e) => patch({ enabled: e.target.checked })}/>On</label><label className="sm-check"><input type="checkbox" checked={r.critical_only} disabled={saving} onChange={(e) => patch({ critical_only: e.target.checked })}/>Critical only</label></>}
            {test && <button type="button" className="sa-link" disabled={!usable || !r.enabled} title={usable && r.enabled ? undefined : 'Switch the channel and the recipient on first'} onClick={() => setMode('test')}>Test</button>}
            {can && <><button type="button" className="sa-link" onClick={() => { setF({ address: r.address, name: r.name }); setMode('edit'); }}>Edit</button><button type="button" className="sa-link" onClick={() => setMode('remove')}>Remove</button></>}
          </div>}
    </li>
  );
}

function WhatsAppSetup({ s, onSaved }) {
  const { send, saving, wrong } = useSend();
  const [number, setNumber] = useState(s.whatsapp_phone_number_id || '');
  const [pick, setPick] = useState(s.whatsapp_template ? `${s.whatsapp_template}|${s.whatsapp_language}` : '');
  const live = useLive(`alerts/whatsapp?${query({ number })}`, 0);
  const d = live.data;
  const t = d?.templates.find((x) => `${x.name}|${x.language}` === pick);
  return (
    <div className="sm-form">
      <p className="sa-note">WhatsApp lets a business start a conversation only with a template Meta has approved. Choose one of the platform's own approved templates; its text places are filled with the alert.</p>
      {!d ? (live.error ? <ErrorState message={live.error} onRetry={live.reload}/> : <LoadingState/>) : d.numbers.length === 0 ? <Unavailable>No WhatsApp number of the platform itself is active.</Unavailable> : (
        <>
          <FormField label="Sends from"><Pick label="Sends from" all="Choose a number" value={number} onChange={(v) => { setNumber(v); setPick(''); }} options={d.numbers.map((n) => [n.phone_number_id || n.id, n.label || n.display || n.name || n.phone_number_id || n.id])}/></FormField>
          {d.problem && <div className="sa-warn">{d.problem}</div>}
          {number && !d.problem && <FormField label="Template" error={wrong.whatsapp_template} hint={d.templates.length ? undefined : 'This number has no approved template.'}><Pick label="Template" all="Choose a template" value={pick} onChange={setPick} options={d.templates.filter((x) => x.fits).map((x) => [`${x.name}|${x.language}`, `${x.name} (${x.language}, ${x.category.toLowerCase()})`])}/></FormField>}
          {t && <pre className="sm-pre">{t.body}</pre>}
          {t && t.category === 'MARKETING' && <p className="sa-note">This is a marketing template. WhatsApp may hold marketing messages back; a utility template is the better choice for alerts.</p>}
          <div className="sm-row"><button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" disabled={saving || !pick} onClick={async () => { const [whatsapp_template, whatsapp_language] = pick.split('|'); if (await send('alerts/settings', 'PATCH', { whatsapp_phone_number_id: number, whatsapp_template, whatsapp_language }, 'Template saved')) onSaved(); }}>Use this template</button></div>
        </>
      )}
    </div>
  );
}

function Recipients() {
  const live = useLive('alerts/settings', 0);
  const { send, saving, wrong } = useSend();
  const [limits, setLimits] = useState(null);
  const [setup, setSetup] = useState(false);
  const d = live.data;
  useEffect(() => { if (d) setLimits({ hourly_limit_email: d.settings.hourly_limit_email, hourly_limit_sms: d.settings.hourly_limit_sms, hourly_limit_whatsapp: d.settings.hourly_limit_whatsapp, log_days: d.settings.log_days, error_days: d.settings.error_days, sms_sender: d.settings.sms_sender }); }, [d]);
  if (!d || !limits) return live.error ? <div className="senda-card"><ErrorState message={live.error} onRetry={live.reload}/></div> : <LoadingState/>;
  const s = d.settings, can = d.can_manage;
  const change = async (body, done) => { if (await send('alerts/settings', 'PATCH', body, done)) live.reload(); };
  const box = (k, label, max, hint) => <FormField label={label} error={wrong[k]} hint={hint}><input type="number" className="senda-input" min={1} max={max} disabled={!can} value={limits[k]} onChange={(e) => setLimits((x) => ({ ...x, [k]: e.target.value }))}/></FormField>;
  const about = { email: d.ready.email?.from && `From ${d.ready.email.from}`, sms: d.ready.sms?.ready && `Sender ID ${d.ready.sms.sender}${d.ready.sms.provider ? ` through ${d.ready.sms.provider}` : ''}`, whatsapp: d.ready.whatsapp?.ready && `Template ${d.ready.whatsapp.template}` };
  return (
    <div className="sa-stack">
      <div className="sa-cols">
        {Object.entries(CHANNEL).map(([c, label]) => {
          const on = s.channels.includes(c), ready = d.ready[c] || {}, mine = d.recipients.filter((r) => r.channel === c);
          return (
            <Panel key={c} className="w4" title={label} end={<label className="sm-check"><input type="checkbox" checked={on} disabled={!can || saving} onChange={(e) => change({ channels: e.target.checked ? [...s.channels, c] : s.channels.filter((x) => x !== c) }, `${label} ${e.target.checked ? 'switched on' : 'switched off'}`)}/>{on ? 'On' : 'Off'}</label>}>
              <div className="sa-panel-body" style={{ paddingBottom: 0 }}>{ready.ready ? <span className="sa-note">{about[c] || 'Ready'}</span> : <span className="sm-need">{ready.problem || 'Not set up on the server.'}</span>}
                {c === 'whatsapp' && can && <> <button type="button" className="sa-link" aria-expanded={setup} onClick={() => setSetup((v) => !v)}>{ready.ready ? 'Change' : 'Set up'}</button></>}</div>
              {c === 'whatsapp' && setup && <div className="sa-panel-body"><WhatsAppSetup s={s} onSaved={() => { setSetup(false); live.reload(); }}/></div>}
              {mine.length === 0 ? <Unavailable>No recipient yet.</Unavailable> : <ul className="sa-list">{mine.map((r) => <RecipientRow key={`${r.id}${r.address}${r.name}`} r={r} can={can} test={d.can_test} usable={on && ready.ready} onSaved={live.reload}/>)}</ul>}
              {can && <AddRecipient channel={c} onSaved={live.reload}/>}
            </Panel>
          );
        })}
      </div>
      <Panel title="Limits" note={s.updated_by ? `Last changed by ${s.updated_by}, ${stamp(s.updated_at)}` : undefined}>
        <form className="sm-limits" onSubmit={(e) => { e.preventDefault(); change(limits, 'Saved'); }}>
          {box('hourly_limit_email', 'Emails an hour', 200)}{box('hourly_limit_sms', 'SMS an hour', 100)}{box('hourly_limit_whatsapp', 'WhatsApp an hour', 100)}{box('log_days', 'Keep logs (days)', 30)}{box('error_days', 'Keep errors (days)', 90)}
          <FormField label="SMS Sender ID" error={wrong.sms_sender} hint="Empty uses the platform's own."><input className="senda-input" maxLength={20} disabled={!can} value={limits.sms_sender} onChange={(e) => setLimits((x) => ({ ...x, sms_sender: e.target.value }))}/></FormField>
          {can && <button type="submit" className="senda-btn senda-btn-primary" disabled={saving}>Save</button>}
        </form>
      </Panel>
    </div>
  );
}

// ── what was sent ───────────────────────────────────────────────────────
function Sent() {
  const [f, setF] = useState({ channel: '', status: '', kind: '', from: '', to: '' });
  const [text, setText] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState(null);
  const search = useSettled(text.trim(), 350);
  const key = query({ ...f, search });
  useEffect(() => { setPage(1); }, [key]);
  const live = useLive(`alerts/deliveries?${key}&page=${page}`, 15);
  const d = live.data;
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  return (
    <div>
      <Fresh live={live}/>
      <section className="senda-card">
        <div className="sa-bar">
          <label className="sa-search"><Search size={14}/><input className="senda-input" placeholder="Find a subject or recipient" aria-label="Find a subject or recipient" value={text} onChange={(e) => setText(e.target.value)}/></label>
          <Pick label="Channel" all="All channels" value={f.channel} onChange={set('channel')} options={Object.entries(CHANNEL)}/>
          <Pick label="Result" all="Any result" value={f.status} onChange={set('status')} options={Object.entries(SENT).map(([k, [, label]]) => [k, label])}/>
          <Pick label="Kind" all="Every kind" value={f.kind} onChange={set('kind')} options={Object.entries(d?.kinds || {})}/>
          <input type="date" className="senda-input" aria-label="From" value={f.from} onChange={(e) => set('from')(e.target.value)}/><input type="date" className="senda-input" aria-label="To" value={f.to} onChange={(e) => set('to')(e.target.value)}/>
        </div>
        {!d ? (live.error ? <ErrorState message={live.error} onRetry={live.reload}/> : <LoadingState/>) : (
          <div className={live.stale ? 'sm-stale' : undefined}>
            <Table rows={d.deliveries.length} empty={key ? 'No notice matches.' : 'No notice has been sent yet.'} head={[['Time'], ['Notice'], ['Kind'], ['Channel'], ['Recipient'], ['Result'], ['Tries', 1]]}>
              {d.deliveries.map((x) => <tr key={x.id}><td>{stamp(x.created_at)}</td><td className="sm-route"><button type="button" className="sm-rowbtn" onClick={() => setOpen(x)}>{x.subject}</button></td><td>{x.kind_label}</td><td>{CHANNEL[x.channel]}</td><td>{x.name || x.address}{x.name && <div className="sa-note">{x.address}</div>}</td>
                <td><ToneBadge tone={SENT[x.status][0]}>{SENT[x.status][1]}</ToneBadge>{x.reason && <div className="sa-note sm-route">{x.reason}</div>}{x.next_try_at && <div className="sa-note">Next try {stamp(x.next_try_at)}</div>}</td><td className="sm-num">{num(x.attempts)}</td></tr>)}
            </Table>
            {d.total > d.page_size && <PagerFooter page={page} setPage={setPage} hasNext={page * d.page_size < d.total} count={d.total} label="notices" pageSize={d.page_size}/>}
          </div>
        )}
        <p className="sa-note" style={{ padding: '8px 12px' }}>"Sent" means the provider accepted the notice. "Delivered" appears only when the provider reports that it arrived. Email gives no such report here.</p>
      </section>
      {open && (
        <SidePanel title={open.subject} onClose={() => setOpen(null)}>
          <div className="sm-row"><ToneBadge tone={SENT[open.status][0]}>{SENT[open.status][1]}</ToneBadge><span className="sa-note">{CHANNEL[open.channel]} to {open.address}</span></div>
          <h3>What it said</h3><pre className="sm-pre">{(open.lines || []).map((l) => (Array.isArray(l) ? l.join(': ') : String(l))).join('\n') || open.subject}</pre>
          <h3>Tries</h3>{open.tries.length === 0 ? <p className="sa-note">None yet.</p> : <ul className="sm-history">{open.tries.map((t, i) => <li key={i}><b>{t.ok ? 'Accepted' : 'Refused'}</b> {stamp(t.at)}<div className="sa-note">{t.detail}</div></li>)}</ul>}
        </SidePanel>
      )}
    </div>
  );
}
