import React, { useCallback, useEffect, useState } from 'react';
import { errorText, voiceAdminFetch } from '../core';

export function VoiceCallHealthTab() {
  const [days, setDays] = useState(7);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await voiceAdminFetch(`/voice/admin/call-health/?days=${days}`);
    if (res.success) setData(res.data); else setError(errorText(res.error) || 'Call health could not be loaded.');
    setLoading(false);
  }, [days]);
  useEffect(() => { load(); }, [load]);

  const show = (v, suffix = '') => (v === null || v === undefined ? '—' : `${v}${suffix}`);
  const Stat = ({ label, value }) => (
    <div className="senda-card" style={{ padding: 12, minWidth: 130, flex: '1 1 130px' }}>
      <div style={{ fontSize:12, color: 'var(--muted)', marginBottom: 4 }}>{label}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: 'var(--text)' }}>{value}</div>
    </div>
  );
  const Side = ({ title, d }) => (
    <div style={{ marginBottom: 18 }}>
      <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px', color: 'var(--text)' }}>{title}</h3>
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <Stat label="Calls" value={show(d.total)} />
        <Stat label="Answered" value={show(d.answered)} />
        <Stat label="Answer rate" value={show(d.answer_rate, '%')} />
        <Stat label="Missed" value={show(d.missed)} />
        <Stat label="Failed" value={show(d.failed)} />
        <Stat label="Avg time to answer" value={show(d.avg_setup_seconds, ' s')} />
        <Stat label="Avg talk time" value={show(d.avg_talk_seconds, ' s')} />
      </div>
    </div>
  );

  return (
    <div style={{ maxWidth: 1100 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <h2 style={{ fontSize: 18, fontWeight: 700, margin: 0, color: 'var(--text)', flex: 1 }}>Call health</h2>
        <select className="senda-input" style={{ width: 150 }} value={days} onChange={(e) => setDays(Number(e.target.value))}>
          <option value={1}>Last 24 hours</option>
          <option value={7}>Last 7 days</option>
          <option value={30}>Last 30 days</option>
          <option value={90}>Last 90 days</option>
        </select>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={load} disabled={loading}>{loading ? 'Loading…' : 'Refresh'}</button>
      </div>
      {error && (
        <div className="senda-card" style={{ padding: 14, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 12 }}>
          <span style={{ color: 'var(--danger, #dc2626)', fontSize: 13, flex: 1 }}>{error}</span>
          <button className="senda-btn senda-btn-sm" onClick={load}>Try again</button>
        </div>
      )}
      {!data && loading && <p style={{ fontSize: 13, color: 'var(--muted)' }}>Loading call health…</p>}
      {data && (
        <>
          <Side title="Incoming calls" d={data.inbound} />
          <Side title="Outgoing calls" d={data.outbound} />
          <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px', color: 'var(--text)' }}>Measured by the mobile app</h3>
          {data.app.calls_measured === 0 ? (
            <p style={{ fontSize: 13, color: 'var(--muted)', margin: '0 0 18px' }}>No calls have been measured by the app in this period yet.</p>
          ) : (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', marginBottom: 18 }}>
              <Stat label="Calls measured" value={show(data.app.calls_measured)} />
              <Stat label="Median audio connect" value={show(data.app.median_join_ms, ' ms')} />
              <Stat label="Median time to answer" value={show(data.app.median_answer_ms, ' ms')} />
              <Stat label="Calls that reconnected" value={show(data.app.calls_that_reconnected)} />
              <Stat label="Dropped" value={show(data.app.dropped)} />
              <Stat label="Drop rate" value={show(data.app.drop_rate, '%')} />
            </div>
          )}
          <h3 style={{ fontSize: 14, fontWeight: 700, margin: '0 0 8px', color: 'var(--text)' }}>Phones registered for calls</h3>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <Stat label="Active" value={show(data.devices.active)} />
            <Stat label="Android" value={show(data.devices.android)} />
            <Stat label="iPhone" value={show(data.devices.ios)} />
          </div>
        </>
      )}
    </div>
  );
}

export default VoiceCallHealthTab;
