import React, { useCallback, useEffect, useRef, useState } from 'react';
import { visibleInterval } from '../../hooks/useVisibilityInterval';
import { fmtDate, AppContext, BRAND, errorText, voiceAdminFetch } from '../core';
import { AudioFacts, openRecording, RecordingPlayer } from './recordings/RecordingPlayer';
import { ExportPanel } from './recordings/ExportPanel';
import './recordings/recordings.css';

// SENDA staff's read-only view of every organization's call logs: IVR path, queue and routing events, who was rung, recordings,
// AI summary. Calls an organization deleted stay here, marked deleted (the organization no longer sees them).
// Recordings, original and enhanced side by side (SENDA staff): every organization's recordings with the state of their noise-reduced copy,
// filterable by "enhanced" / "not enhanced", so the two can be heard one after the other, from the same moment.
// The impact of an enhanced copy on the transcript (SENDA staff): original and enhanced audio transcribed and compared, with a verdict and what it means.
const IMPACT_VERDICT = {
  better: ['The transcript is better with the enhanced audio', 'Cleaner audio helped the speech model: fewer invented or repeated phrases, so the summary is more reliable.', '#14743B'],
  same: ['No change in the words', "The cleaner audio is easier to listen to, but the speech model heard the same words. The model's accuracy for this language is the limit here, not the noise: try another speech model.", '#0f172a'],
  worse: ['The transcript is worse with the enhanced audio', 'On this call the cleanup removed something the speech model needed. Switch off "Transcribe the enhanced copy" or lower the strength.', '#B3261E'],
  different: ['The words changed a lot, with the same quality', 'Read both versions to see which is closer to what was said.', '#92500A'],
};

const IMPACT_QUALITY = { ok: ['OK', '#E9F5EE', '#14743B'], review: ['Needs review', '#FCF3E3', '#92500A'], failed: ['Not usable', '#FBECEB', '#B3261E'] };

function TranscriptImpactPanel({ cmp, metrics, onRun }) {
  const box = { marginTop: 10, padding:'8px 12px', background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius:6 };
  const running = cmp?.status === 'running';
  const ready = cmp?.status === 'ready' && cmp.original && cmp.enhanced;
  const v = ready ? (IMPACT_VERDICT[cmp.verdict] || IMPACT_VERDICT.same) : null;
  const pill = (q) => { const [label, bg, fg] = IMPACT_QUALITY[q] || IMPACT_QUALITY.ok; return <span style={{ padding:'1px 7px', borderRadius:4, fontSize:12, fontWeight:600, background: bg, color: fg }}>{label}</span>; };
  const cell = { padding: '6px 10px 6px 0', fontSize: 12.5, color: '#0f172a', verticalAlign: 'top' };
  return (
    <div style={box}>
      {running && <div style={{ fontSize: 13, color: '#475569' }}>Transcribing both versions... about a minute.</div>}
      {!running && cmp?.status === 'failed' && <div style={{ fontSize: 13, color: '#B3261E' }}>The comparison could not be made{cmp.error ? `: ${cmp.error}` : ''}</div>}
      {!running && !ready && cmp?.status !== 'failed' && (
        <div style={{ fontSize: 12.5, color: '#475569' }}>
          Cleaner audio sounds better, but what matters for summaries is whether the <b>words</b> came out better. This transcribes the original and the enhanced audio with the organization's own speech settings and compares them (two speech requests).
        </div>
      )}
      {ready && (
        <>
          <div style={{ fontSize: 14, fontWeight:600, color: v[2] }}>{v[0]}</div>
          <div style={{ fontSize: 12.5, color: '#475569', margin: '3px 0 10px' }}>{v[1]}</div>
          <table style={{ borderCollapse: 'collapse' }}>
            <thead><tr><th style={{ ...cell, color: '#64748b' }}></th><th style={{ ...cell, color: '#64748b' }}>Original audio</th><th style={{ ...cell, color: '#14743B' }}>Enhanced audio</th></tr></thead>
            <tbody>
              <tr><td style={cell}>Transcript quality</td><td style={cell}>{pill(cmp.original.quality)}</td><td style={cell}>{pill(cmp.enhanced.quality)}</td></tr>
              <tr><td style={cell}>Words recognised</td><td style={cell}>{cmp.original.words}</td><td style={cell}>{cmp.enhanced.words}</td></tr>
              <tr><td style={cell}>Words in a repeated phrase (a model loop over noise)</td><td style={cell}>{cmp.original.repeated_words}</td><td style={cell}>{cmp.enhanced.repeated_words}</td></tr>
              <tr><td style={cell}>Words that changed</td><td style={cell} colSpan={2}>{cmp.changed_pct}%</td></tr>
              {metrics?.before?.mean_db != null && metrics?.after?.mean_db != null && (
                <tr><td style={cell}>Level (mean dB)</td><td style={cell} colSpan={2}>{metrics.before.mean_db} → {metrics.after.mean_db}</td></tr>
              )}
            </tbody>
          </table>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
            {[['Original', cmp.original.text, '#64748b'], ['Enhanced', cmp.enhanced.text, '#14743B']].map(([label, text, color]) => (
              <div key={label} style={{ flex: '1 1 280px', minWidth: 240 }}>
                <div style={{ fontSize:12, fontWeight:600, color, marginBottom: 3 }}>{label}</div>
                <div style={{ fontSize: 12, lineHeight: 1.55, background: '#fff', border: '1px solid #e2e8f0', borderRadius:6, padding: '8px 10px', maxHeight: 150, overflowY: 'auto', whiteSpace: 'pre-wrap' }}>{text || '—'}</div>
              </div>
            ))}
          </div>
          {cmp.model && <div style={{ fontSize:12, color: '#64748b', marginTop: 6 }}>Speech model: {cmp.model} · language: {cmp.language}</div>}
        </>
      )}
      {!running && <button className="senda-btn senda-btn-sm" style={{ marginTop: 10 }} onClick={onRun}>{ready ? 'Compare again' : 'Compare the transcripts'}</button>}
    </div>
  );
}

export function VoiceRecordingsTab() {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [sound, setSound] = useState('');   // what the file check found: '' = any
  const [exporting, setExporting] = useState(false);
  const [open, setOpen] = useState({});   // recording id -> its transcript comparison is expanded
  const audio = useRef({});   // recording id -> { original, enhanced } <audio> elements

  const load = useCallback(() => {
    const qs = new URLSearchParams({ status, page: String(page), page_size: '25' });
    if (search) qs.set('q', search);
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    if (sound) qs.set('audio', sound);
    return voiceAdminFetch(`/voice/admin/recordings/?${qs}`, {}, onLogout).then(res => {
      if (res.success) { setData(res.data); setError(''); } else setError(errorText(res.error) || 'Could not load the recordings.');
    });
  }, [status, page, search, from, to, sound, onLogout]);
  useEffect(() => { load(); }, [load]);
  // while copies are being made, or a transcript comparison is running, refresh the list so results appear without a reload
  const waiting = !!data && data.results.some(r => r.status === 'pending' || r.status === 'processing' || r.compare?.status === 'running');
  useEffect(() => { if (!waiting) return undefined; return visibleInterval(load, 6000); }, [waiting, load]);
  useEffect(() => { const t = setTimeout(() => { setSearch(q.trim()); setPage(1); }, 350); return () => clearTimeout(t); }, [q]);

  const make = (row, force) => {
    setBusyId(row.recording_id);
    voiceAdminFetch(`/voice/admin/recordings/${row.recording_id}/enhance/`, { method: 'POST', body: JSON.stringify({ force }) }, onLogout).then(res => {
      setBusyId('');
      if (res.success) { showToast?.('The enhanced copy is being made. It will appear here in a moment.', 'success'); load(); }
      else showToast?.(res.error || 'Could not start the enhancement.', 'error');
    });
  };

  // One recording as a file: the server opens it first, so a missing or broken one gives a reason instead of a file that does not play.
  const saveOne = async (row, version) => {
    setBusyId(`${row.recording_id}:${version}`);
    const res = await openRecording(row.recording_id, version, true, onLogout).catch(() => ({ success: false, error: 'The voice server did not answer.' }));
    setBusyId('');
    if (!res.success) { showToast?.(String(res.error), 'error'); load(); return; }
    const a = document.createElement('a');
    a.href = res.data.download_url; a.rel = 'noreferrer';
    document.body.appendChild(a); a.click(); a.remove();
  };

  const compareTranscripts = (row) => {
    setOpen(o => ({ ...o, [row.recording_id]: true }));
    voiceAdminFetch(`/voice/admin/recordings/${row.recording_id}/compare/`, { method: 'POST' }, onLogout).then(res => {
      if (res.success) { showToast?.('Transcribing both versions: the result appears here in about a minute.', 'success'); load(); }
      else showToast?.(res.error || 'Could not start the comparison.', 'error');
    });
  };

  // Hearing the other version from the same moment: pause this one, start the other at the same second.
  const compare = (row, from) => {
    const els = audio.current[row.recording_id] || {};
    const here = els[from], there = els[from === 'original' ? 'enhanced' : 'original'];
    if (!here || !there) { showToast?.('Press Play on both versions once, then switch between them.', 'info'); return; }
    const at = here.currentTime;
    here.pause();
    there.currentTime = at;
    there.play().catch(() => {});
  };
  const onlyOne = (row, which) => {
    Object.entries(audio.current).forEach(([id, els]) => Object.entries(els || {}).forEach(([k, el]) => {
      if (el && !(id === row.recording_id && k === which) && !el.paused) el.pause();
    }));
  };

  const chip = (id, label, count) => (
    <button key={id} onClick={() => { setStatus(id); setPage(1); }}
      style={{padding:'6px 13px',borderRadius:4,border:status === id ? `1.5px solid ${BRAND}` : '1px solid #e2e8f0',background:status === id ? `${BRAND}12` : '#fff',
        color:status === id ? BRAND : '#475569',fontSize:12.5,fontWeight:status === id ? 800 : 600,cursor:'pointer'}}>
      {label}{typeof count === 'number' ? <span style={{marginLeft:6,color:'#64748b',fontWeight:600}}>{count}</span> : null}
    </button>
  );
  const sm = data?.summary;
  const label = { fontSize:12, fontWeight:600, color: '#64748b', marginBottom: 4 };
  const statusText = { pending: 'Waiting to be enhanced', processing: 'Enhancing...', failed: 'Enhancement failed', skipped: 'Nothing to enhance (silent)', none: 'Not enhanced yet' };
  const pages = data ? Math.max(1, Math.ceil(data.count / data.page_size)) : 1;

  return (
    <div>
      <div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:14}}>
        {chip('all', 'All', sm?.all)}
        {chip('enhanced', 'Enhanced', sm?.enhanced)}
        {chip('not_enhanced', 'Not enhanced', sm?.not_enhanced)}
        {chip('waiting', 'Waiting', sm?.waiting)}
        {chip('failed', 'Failed', sm?.failed)}
        <button type="button" className="senda-btn senda-btn-primary" style={{marginLeft:'auto'}} aria-expanded={exporting} onClick={() => setExporting(v => !v)}>Export recordings</button>
      </div>
      <div className="rec-filters">
        <input className="senda-input" placeholder="Search a number or organization..." aria-label="Search a number or organization" value={q} onChange={e => setQ(e.target.value)}/>
        <label>From<input type="date" className="senda-input" value={from} max={to || undefined} onChange={e => { setFrom(e.target.value); setPage(1); }}/></label>
        <label>To<input type="date" className="senda-input" value={to} min={from || undefined} onChange={e => { setTo(e.target.value); setPage(1); }}/></label>
        <label>Audio file<select className="senda-input" value={sound} onChange={e => { setSound(e.target.value); setPage(1); }}>
          <option value="">Any</option><option value="valid">Playable</option><option value="short">Shorter than 45 seconds</option><option value="invalid">Not playable</option>
          <option value="missing">File missing</option><option value="unreachable">Could not be fetched</option><option value="unchecked">Not checked yet</option>
        </select></label>
        {(from || to || sound || q) && <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => { setFrom(''); setTo(''); setSound(''); setQ(''); setPage(1); }}>Clear filters</button>}
      </div>
      {exporting && <ExportPanel filters={{ status, q: search, from, to, audio: sound }} onClose={() => setExporting(false)} onFinished={load}/>}

      {error && <div style={{fontSize:13,color:'#B3261E',background:'#FDF5F4',border:'1px solid #fecaca',borderRadius:6,padding:'7px 12px',marginBottom:14}}>{error}</div>}
      {!data && !error && <div style={{color:'#64748b',fontSize:13}}>Loading...</div>}
      {data && data.results.length === 0 && (
        <div style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:6,padding:'28px 16px',textAlign:'center',color:'#64748b',fontSize:13}}>
          {status === 'enhanced' ? 'No enhanced recordings yet. Switch to "Not enhanced" and press "Make enhanced copy" on one.' : 'No recordings match.'}
        </div>
      )}

      {data && data.results.map(row => {
        const ready = !!row.enhanced_url;
        const inProgress = row.status === 'pending' || row.status === 'processing';
        return (
          <div key={row.recording_id} style={{background:'#fff',border:'1px solid #e2e8f0',borderRadius:6,padding:'8px 12px',marginBottom:10}}>
            <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:10}}>
              <b style={{fontSize:13,color:'#0f172a'}}>{row.tenant}</b>
              <span style={{fontSize:12.5,color:'#475569'}}>{row.direction === 'outbound' ? 'to' : 'from'} {(row.direction === 'outbound' ? row.to_number : row.from_number) || '-'}</span>
              <span style={{fontSize:12,color:'#64748b'}}>{row.created_at ? fmtDate(row.created_at) : ''}{row.duration_seconds ? ` · call ${Math.floor(row.duration_seconds / 60)}m ${row.duration_seconds % 60}s` : ''}</span>
              <AudioFacts audio={row.audio}/>
              <span style={{marginLeft:'auto',padding:'1px 7px',borderRadius:4,fontSize:12,fontWeight:600,
                background:ready ? '#E9F5EE' : row.status === 'failed' ? '#FBECEB' : '#f1f5f9',color:ready ? '#14743B' : row.status === 'failed' ? '#B3261E' : '#64748b'}}>
                {ready ? `Enhanced · ${row.engine}${row.intensity ? ' · ' + row.intensity : ''}` : (statusText[row.status] || 'Not enhanced yet')}
              </span>
            </div>
            <div style={{display:'flex',gap:16,flexWrap:'wrap'}}>
              <div style={{flex:'1 1 300px',minWidth:260}}>
                <div style={label}>Original</div>
                <RecordingPlayer id={row.recording_id} version="original" url={row.original_url} audio={row.audio} onDisk={row.on_disk}
                  register={el => { (audio.current[row.recording_id] ||= {}).original = el; }} onPlay={() => onlyOne(row, 'original')}/>
                <div style={{display:'flex',gap:12,marginTop:4,fontSize:12}}>
                  <button type="button" onClick={() => saveOne(row, 'original')} disabled={busyId === `${row.recording_id}:original`} style={{border:'none',background:'none',color:BRAND,fontWeight:600,cursor:'pointer',padding:0,fontSize:12}}>{busyId === `${row.recording_id}:original` ? 'Checking the file…' : 'Download'}</button>
                  {ready && <button onClick={() => compare(row, 'original')} style={{border:'none',background:'none',color:BRAND,fontWeight:600,cursor:'pointer',padding:0,fontSize:12}}>Hear the enhanced from here</button>}
                </div>
              </div>
              <div style={{flex:'1 1 300px',minWidth:260}}>
                <div style={{...label,color:ready ? '#14743B' : '#64748b'}}>Enhanced</div>
                {ready ? (
                  <>
                    <RecordingPlayer id={row.recording_id} version="enhanced" url={row.enhanced_url} audio={row.enhanced_audio} onDisk
                      register={el => { (audio.current[row.recording_id] ||= {}).enhanced = el; }} onPlay={() => onlyOne(row, 'enhanced')}/>
                    <div style={{display:'flex',gap:12,marginTop:4,fontSize:12,alignItems:'center'}}>
                      <button type="button" onClick={() => saveOne(row, 'enhanced')} disabled={busyId === `${row.recording_id}:enhanced`} style={{border:'none',background:'none',color:BRAND,fontWeight:600,cursor:'pointer',padding:0,fontSize:12}}>{busyId === `${row.recording_id}:enhanced` ? 'Checking the file…' : 'Download'}</button>
                      <button onClick={() => compare(row, 'enhanced')} style={{border:'none',background:'none',color:BRAND,fontWeight:600,cursor:'pointer',padding:0,fontSize:12}}>Hear the original from here</button>
                      <button onClick={() => setOpen(o => ({ ...o, [row.recording_id]: !o[row.recording_id] }))} style={{border:'none',background:'none',color:BRAND,fontWeight:600,cursor:'pointer',padding:0,fontSize:12}}>See the impact on the words</button>
                      <button onClick={() => make(row, true)} disabled={busyId === row.recording_id || inProgress} style={{border:'none',background:'none',color:'#64748b',cursor:'pointer',padding:0,fontSize:12,marginLeft:'auto'}}>Make it again</button>
                    </div>
                  </>
                ) : (
                  <div style={{display:'flex',alignItems:'center',gap:10,minHeight:36,flexWrap:'wrap'}}>
                    <span style={{fontSize:12.5,color:row.status === 'failed' ? '#B3261E' : '#64748b'}} title={row.error || undefined}>
                      {statusText[row.status] || 'Not enhanced yet'}{row.status === 'failed' && row.error ? `: ${row.error}` : ''}
                    </span>
                    {!inProgress && (
                      <button className="senda-btn senda-btn-sm" disabled={busyId === row.recording_id} onClick={() => make(row, false)}>
                        {busyId === row.recording_id ? 'Starting...' : row.status === 'failed' ? 'Retry' : 'Make enhanced copy'}
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
            {ready && open[row.recording_id] && <TranscriptImpactPanel cmp={row.compare} metrics={row.metrics} onRun={() => compareTranscripts(row)}/>}
          </div>
        );
      })}

      {data && pages > 1 && (
        <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',marginTop:8}}>
          <span style={{fontSize:12,color:'#64748b'}}>Page {data.page} of {pages} · {data.count} recordings</span>
          <div style={{display:'flex',gap:8}}>
            <button className="senda-btn senda-btn-sm" disabled={page <= 1} onClick={() => setPage(p => Math.max(1, p - 1))}>Prev</button>
            <button className="senda-btn senda-btn-sm" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</button>
          </div>
        </div>
      )}
    </div>
  );
}

export default VoiceRecordingsTab;
