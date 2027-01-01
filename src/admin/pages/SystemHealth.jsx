import React, { useCallback, useContext, useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { adminFetch, AppContext, ErrorState, errorText, fmtDate, LoadingState, PageHead, ToneBadge, voiceAdminFetch } from '../core';
import { visibleInterval } from '../../hooks/useVisibilityInterval';

export const HEALTH = { ok: ['green', 'Working'], warning: ['amber', 'Needs attention'], down: ['red', 'Not working'], unknown: ['grey', 'Not known'] };
const GROUPS = [
  ['Platform', ['database', 'cache', 'jobs_general', 'jobs_sms', 'queue']],
  ['Messaging', ['sms_queue', 'sms', 'whatsapp', 'sender_registration']],
  ['Voice and payments', ['voice_server', 'calls', 'payments']],
];

export function SystemHealthTab() {
  const { onLogout, setActive } = useContext(AppContext);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (again) => {
    setLoading(true);
    const [main, voice] = await Promise.all([
      adminFetch(`/api/admin/v1/system-health${again ? '?refresh=1' : ''}`, {}, onLogout).catch((e) => ({ error: e.message })),
      voiceAdminFetch('/audio/admin/alerts/').then((r) => ({ ok: !!r.success })).catch(() => ({ ok: false })),
    ]);
    if (main.success) {
      const checks = [...main.data.checks, {
        key: 'voice_server', label: 'Voice server', status: voice.ok ? 'ok' : 'down', detail: voice.ok ? 'Answers' : 'No answer from this browser',
      }];
      const states = new Set(checks.map((c) => c.status));
      setData({ ...main.data, checks, status: states.has('down') ? 'down' : states.has('warning') ? 'warning' : 'ok' });
      setError('');
    } else setError(errorText(main.error) || 'The checks could not be made.');
    setLoading(false);
  }, [onLogout]);
  useEffect(() => { load(); return visibleInterval(() => load(), 60000); }, [load]);

  const byKey = Object.fromEntries((data?.checks || []).map((c) => [c.key, c]));
  const LINKS = { sms_queue: 'systemsms', calls: 'voicehealth', payments: 'transactions', sender_registration: 'senderids', whatsapp: 'whatsapp', sms: 'smsintelligence' };
  const unknown = data ? data.checks.filter((c) => c.status === 'unknown').length : 0;
  return (
    <div>
      <PageHead><button type="button" className="senda-btn senda-btn-ghost" disabled={loading} onClick={() => load(true)}><RefreshCw size={14}/>Check again</button></PageHead>
      {error && <div className="senda-card" style={{ marginBottom: 16 }}><ErrorState message={error} onRetry={() => load(true)}/></div>}
      {!data ? !error && <LoadingState label="Checking…"/> : (
        <div className="sa-stack">
          <div className="senda-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '4px 12px', padding: '10px 12px' }}>
            <span className={`sa-dot ${data.status}`}/>
            <b style={{ fontWeight: 600 }}>{data.status === 'ok' ? (unknown ? `No problem found, ${unknown} not known yet` : 'Everything checked is working') : data.status === 'warning' ? 'Something needs attention' : 'Something is not working'}</b>
            <span className="sa-note" style={{ marginLeft: 'auto' }}>Checked {fmtDate(data.checked_at)}</span>
          </div>
          <div className="sa-cols">
            {GROUPS.map(([title, keys]) => (
              <section key={title} className="senda-card w4">
                <div className="sa-panel-head"><h3>{title}</h3></div>
                <ul className="sa-list">
                  {keys.filter((k) => byKey[k]).map((k) => {
                    const c = byKey[k], [tone, word] = HEALTH[c.status];
                    return (
                      <li key={k}>
                        <div style={{ minWidth: 0 }}>{LINKS[k] ? <button type="button" className="sa-link" onClick={() => setActive(LINKS[k])}>{c.label}</button> : <span style={{ fontWeight: 500 }}>{c.label}</span>}<div className="sa-note">{c.detail}</div></div>
                        <div className="end"><ToneBadge tone={tone}>{word}</ToneBadge></div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export default SystemHealthTab;
