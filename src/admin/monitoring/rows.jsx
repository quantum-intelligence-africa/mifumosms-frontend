// Short lists of alerts and errors, used on several tabs.
import React from 'react';
import { ToneBadge } from '../core';
import { num, stamp, Table, Unavailable } from './parts';

export const ERR = { new: ['blue', 'New'], investigating: ['amber', 'Investigating'], resolved: ['green', 'Resolved'], regressed: ['red', 'Came back'] };
export const codeTone = (code) => (code >= 500 ? 'red' : code >= 400 ? 'amber' : code >= 300 ? 'grey' : 'green');

export function AlertRows({ alerts }) {
  if (!alerts.length) return <Unavailable>No alert is open.</Unavailable>;
  return (
    <ul className="sa-list">{alerts.map((a) => (
      <li key={a.id}><span className={`sa-dot ${a.severity === 'critical' ? 'down' : 'warning'}`}/><div style={{ minWidth: 0 }}><span style={{ fontWeight: 500 }}>{a.rule}</span><div className="sa-note">{[a.component, a.application, a.evidence].filter(Boolean).join(' · ')}</div></div>
        <div className="end"><ToneBadge tone={a.state === 'acknowledged' ? 'grey' : a.severity === 'critical' ? 'red' : 'amber'}>{a.state === 'acknowledged' ? 'Acknowledged' : a.severity === 'critical' ? 'Critical' : 'Warning'}</ToneBadge><div className="sa-note">{stamp(a.started_at)}</div></div></li>
    ))}</ul>
  );
}

export function ErrorRows({ errors, onOpen, brief, empty = 'No unresolved error in the last 24 hours.' }) {
  return (
    <Table rows={errors.length} empty={empty} head={brief ? [['Error'], ['Seen', 1], ['Last seen']] : [['Error'], ['Code'], ['Status'], ['Server'], ['Application'], ['Seen', 1], ['First seen'], ['Last seen']]}>
      {errors.map((e) => (
        <tr key={e.id}><td className="sm-route"><button type="button" className="sm-rowbtn" onClick={() => onOpen(e.id)}>{e.title}</button><div className="sa-note">{[e.method && `${e.method} ${e.endpoint}`, e.error_code, e.provider, !e.endpoint && e.source].filter(Boolean).join(' · ')}</div></td>
          {!brief && <><td>{e.status_code ? <ToneBadge tone={codeTone(e.status_code)}>{e.status_code}</ToneBadge> : '—'}</td><td><ToneBadge tone={ERR[e.status][0]}>{ERR[e.status][1]}</ToneBadge></td><td>{e.server || '—'}</td><td>{e.application || '—'}</td></>}
          <td className="sm-num">{num(e.count)}</td>{!brief && <td>{stamp(e.first_seen)}</td>}<td>{stamp(e.last_seen)}</td></tr>
      ))}
    </Table>
  );
}
