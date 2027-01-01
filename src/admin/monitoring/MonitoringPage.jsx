// Platform > System Monitoring. The ten tabs are addresses of their own (/admin/monitoring/<tab>), drawn by the portal's shell.
// What a person may open is asked from the server first; every request is checked there again.
import React, { useCallback, useContext, useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ShieldCheck } from 'lucide-react';
import { adminFetch, AppContext, ErrorState, errorText, LoadingState, PageHead, SidePanel } from '../core';
import { API, stamp } from './parts';
import { Overview, Servers, Storage } from './ServerTabs';
import { Applications, Services } from './AppTabs';
import { ApiPerformance, Database } from './DataTabs';
import { Logs } from './LogsTab';
import { Errors } from './ErrorsTab';
import { Alerts } from './AlertsTab';
import './monitoring.css';

const TABS = { '': Overview, servers: Servers, applications: Applications, services: Services, database: Database, api: ApiPerformance, logs: Logs, errors: Errors, alerts: Alerts, storage: Storage };

function AccessPanel({ onClose }) {
  const { onLogout, showToast } = useContext(AppContext);
  const [data, setData] = useState(null);
  const [audit, setAudit] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState('');
  useEffect(() => {
    adminFetch(`${API}/access/grants`, {}, onLogout).then((r) => (r?.success ? setData(r.data) : setError(errorText(r?.error) || r?.detail || 'Could not be read.')));
    adminFetch(`${API}/audit`, {}, onLogout).then((r) => r?.success && setAudit(r.data.entries));
  }, [onLogout]);
  const toggle = async (user, permission, granted) => {
    setSaving(`${user.id}${permission}`);
    const r = await adminFetch(`${API}/access/grants`, { method: 'POST', body: JSON.stringify({ user_id: user.id, permission, granted }) }, onLogout);
    setSaving('');
    if (r?.success) { setData(r.data); showToast(granted ? 'Access given' : 'Access removed'); } else showToast(errorText(r?.error) || 'Not saved', 'error');
  };
  return (
    <SidePanel title="Who can open System Monitoring" onClose={onClose}>
      {error ? <ErrorState message={error}/> : !data ? <LoadingState/> : (
        <div className="sa-stack">
          <p className="sa-note">Being staff is not enough: each part is given to a person here. {data.note}</p>
          {data.staff.map((u) => (
            <fieldset key={u.id} style={{ border: '1px solid var(--line)', borderRadius: 6, padding: '8px 12px' }}>
              <legend style={{ padding: '0 4px', fontWeight: 600, overflowWrap: 'anywhere' }}>{u.email}{u.super_admin ? ' (super admin)' : ''}</legend>
              {Object.entries(data.labels).map(([key, label]) => (
                <label key={key} style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '3px 0' }}>
                  <input type="checkbox" checked={u.permissions[key]} disabled={u.super_admin || saving === `${u.id}${key}`} onChange={(e) => toggle(u, key, e.target.checked)}/>{label}
                </label>
              ))}
            </fieldset>
          ))}
          {audit && audit.length > 0 && (
            <div><div style={{ fontWeight: 600, marginBottom: 4 }}>Recent activity</div>
              <ul className="sa-list" style={{ border: '1px solid var(--line)', borderRadius: 6 }}>
                {audit.slice(0, 40).map((a, i) => <li key={i} style={{ display: 'block' }}><span style={{ fontWeight: 500 }}>{a.action}</span>{a.target ? ` · ${a.target}` : ''}<div className="sa-note">{a.who} · {stamp(a.at)}</div></li>)}
              </ul></div>
          )}
        </div>
      )}
    </SidePanel>
  );
}

export default function MonitoringPage() {
  const { onLogout, setActive } = useContext(AppContext);
  const { pathname } = useLocation();
  const tab = pathname.replace(/^\/admin\/monitoring\/?/, '').replace(/\/$/, '');
  const [access, setAccess] = useState(null);
  const [error, setError] = useState('');
  const [panel, setPanel] = useState(false);
  const ask = useCallback(() => {
    setError('');
    adminFetch(`${API}/access`, {}, onLogout)
      .then((r) => (r?.success ? setAccess(r.data) : setError(r?.error?.code === 'NO_ANSWER' ? errorText(r.error) : 'System Monitoring is not available on this server yet. It arrives with the next server update.')))
      .catch((e) => setError(e?.message || 'The server did not answer.'));
  }, [onLogout]);
  useEffect(() => { ask(); }, [ask]);

  if (error) return <div className="senda-card"><ErrorState message={error} onRetry={ask}/></div>;
  if (!access) return <LoadingState/>;
  if (!access.permissions['monitoring.view']) {
    return <div className="senda-card"><div className="sa-state"><b>You do not have access to System Monitoring.</b><span>It is given to each person separately. Ask a super admin to give it to you from this page.</span></div></div>;
  }
  const Tab = TABS[tab] || Overview;
  return (
    <div>
      {access.can_grant && <PageHead><button type="button" className="senda-btn senda-btn-ghost" onClick={() => setPanel(true)}><ShieldCheck size={14}/>Access</button></PageHead>}
      <Tab key={tab} access={access} open={setActive}/>
      {panel && <AccessPanel onClose={() => setPanel(false)}/>}
    </div>
  );
}
