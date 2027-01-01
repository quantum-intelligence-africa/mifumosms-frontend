// One recorded entry (a request or a log line), shown the same way in Live Logs and in Errors.
import React from 'react';
import { Facts, ToneBadge } from '../core';
import { ms, NA, num, or, stamp } from './parts';
import { codeTone } from './rows';

export const SIGNED = { user: 'Signed in', none: 'Unauthenticated', rejected: 'Sign-in refused', service: 'Service account', system: 'System', unknown: 'Unknown' };
export const Code = ({ value }) => (value ? <ToneBadge tone={codeTone(value)}>{value}</ToneBadge> : '—');
export const person = (u) => (u.name || u.email || (u.id ? `Account ${u.id}` : u.known ? 'Signed-in person' : SIGNED[u.status] || 'Unknown'));

export function Section({ title, children }) { return <section><h3>{title}</h3>{children}</section>; }

/** Everything that was recorded. A value that the source did not record says so. */
export function EntryFacts({ entry: e, full = true }) {
  const u = e.user || {};
  return (
    <>
      <Section title="Overview"><Facts items={[
        ['Time', stamp(e.at)], ['Severity', e.level], ['Status', e.status ? <Code key="c" value={e.status}/> : e.kind === 'request' ? or(null) : null], ['Error code', e.status >= 400 || e.error_code ? or(e.error_code) : null], ['Exception', e.exception],
        ['Duration', e.kind === 'request' ? or(e.duration_ms, ms(e.duration_ms)) : e.duration_ms != null ? ms(e.duration_ms) : null], ['Server', or(e.server)], ['Application', or(e.application)], ['Service', or(e.service)], ['Environment', or(e.environment)], ['Provider', e.provider],
      ]}/></Section>
      {(e.method || e.request_id) && <Section title="Request"><Facts items={[
        ['Method', or(e.method)], ['Endpoint', or(e.endpoint && <span className="sm-mono">/{e.endpoint}</span>)], ['Path', e.path ? <span key="p" className="sm-mono">{e.path}</span> : null], ['Parameters sent', e.query_names], ['Fields refused', e.fields], ['Request ID', or(e.request_id && <span className="sm-mono">{e.request_id}</span>)],
      ]}/></Section>}
      {e.kind === 'request' && <Section title="Origin"><Facts items={[
        ['Signed in as', person(u)], ['Email', u.email], ['User ID', u.id], ['Role', u.role], ['Sign-in', SIGNED[u.status] || NA], ['What is known about it', u.why], ['Organization', e.tenant ? e.tenant.name || e.tenant.id : NA], ['Organization ID', e.tenant?.id],
        ['IP address', e.ip ? `${e.ip}${e.ip_hidden ? ' (shortened: your account may not see it whole)' : ''}` : NA], ['Address taken from', e.ip_source ? e.ip_source : null], ['Proxy', e.proxy_ip], ['Browser or program', e.user_agent],
      ]}/></Section>}
      {full && (e.logger || e.engine || e.operation || e.provider_status) && <Section title="Technical"><Facts items={[['Logged by', e.logger], ['Database', e.engine], ['Operation', e.operation], ["Provider's own status", e.provider_status], ["Provider's request ID", e.provider_request_id]]}/></Section>}
    </>
  );
}

/** The recorded entries of one request in the order they happened. Steps that were not recorded are not guessed. */
export function Steps({ entries, current, onOpen }) {
  const start = entries.length ? Math.min(...entries.map((e) => e.at - (e.kind === 'request' ? (e.duration_ms || 0) / 1000 : 0))) : 0;
  return (
    <ol className="sm-steps">{[...entries].sort((a, b) => a.at - b.at).map((e) => (
      <li key={e.id} className={e.id === current ? 'on' : undefined}><span className="sm-mono">+{ms(Math.max(0, (e.at - start) * 1000))}</span>
        <div style={{ minWidth: 0 }}>{onOpen && e.id !== current ? <button type="button" className="sm-rowbtn" onClick={() => onOpen(e.id)}>{e.kind === 'request' ? `${e.method} ${num(e.status)}` : e.kind === 'provider' ? e.provider || 'Provider' : e.kind === 'database' ? 'Database' : e.level}</button> : <b>{e.kind === 'request' ? `Answered ${e.status || ''}` : e.level}</b>}
          <div className="sa-note" style={{ overflowWrap: 'anywhere' }}>{[e.server, e.service].filter(Boolean).join(' · ')} · {e.message}</div></div></li>
    ))}</ol>
  );
}
