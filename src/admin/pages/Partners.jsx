import React, { useCallback, useEffect, useState } from 'react';
import { Ban, CheckCircle2, DollarSign, Handshake, Hourglass, MessageSquare, Users, Wallet } from 'lucide-react';
import { Area, Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import {
  AMBER, AppContext, BASE_URL, BRAND, Badge, CYAN, ChartTooltip, ErrorState, GREEN, LoadingState, ORANGE, RED, SectionHeader,
  VIOLET, adminFetch,
  useBreakpoint,
} from '../core';
import { PartnerWhatsAppCredentials } from '../shared/PartnerWhatsAppCredentials';

// ─── Partners Tab ─────────────────────────────────────────────────────────────
const TIER_COLOR = { Platinum:'#0A5CDB', Gold:AMBER, Silver:'#94a3b8' };

// Where a partner's sender-name callback is added. Save the address once; from then on every change to a sender name of this partner or
// of any of its clients (approved, rejected, requires changes, renamed...) is pushed there automatically, and retried until their server accepts it.
const CALLBACK_RESULT = {
  delivered:  { t: 'Delivered',  c: GREEN },
  pending:    { t: 'Retrying',   c: AMBER },
  failed:     { t: 'Gave up',    c: RED },
  skipped:    { t: 'Skipped',    c: '#94a3b8' },
  superseded: { t: 'Replaced by a newer change', c: '#94a3b8' },
};

function PartnerSenderCallback({ partner }) {
  const { onLogout, showToast } = React.useContext(AppContext);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving]   = useState(false);
  const [testing, setTesting] = useState(false);
  const [info, setInfo]       = useState(null);
  const [url, setUrl]         = useState('');
  const [key, setKey]         = useState('');
  const [newKey, setNewKey]   = useState('');   // the key we generated, shown once
  const [testResult, setTestResult] = useState(null);

  const apply = (d) => { setInfo(d); setUrl(d.callback_url || ''); };

  const load = React.useCallback(() => {
    adminFetch(`/partners/${partner.id}/sender-callback`, {}, onLogout)
      .then(res => {
        if (res.success) apply(res.data || {});
        else showToast && showToast(res.error?.message || 'Failed to load the callback settings', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setLoading(false));
  }, [partner.id, onLogout, showToast]);

  useEffect(() => { setLoading(true); load(); }, [load]);

  const save = (regenerate = false) => {
    if (!url.trim()) { showToast && showToast('Enter the callback URL', 'error'); return; }
    setSaving(true);
    const body = { callback_url: url.trim(), regenerate_key: regenerate };
    if (key.trim()) body.api_key = key.trim();
    adminFetch(`/partners/${partner.id}/sender-callback`, { method: 'PUT', body: JSON.stringify(body) }, onLogout)
      .then(res => {
        if (res.success) {
          apply(res.data || {});
          setNewKey(res.data?.generated_key || '');
          setKey('');
          setTestResult(null);
          showToast && showToast('Saved. Sender-name changes are now pushed to this address.', 'success');
        } else showToast && showToast(res.error?.message || 'Save failed', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setSaving(false));
  };

  const test = () => {
    setTesting(true);
    setTestResult(null);
    adminFetch(`/partners/${partner.id}/sender-callback/test`, { method: 'POST' }, onLogout)
      .then(res => {
        if (res.success) setTestResult(res.data);
        else showToast && showToast(res.error?.message || 'Test failed', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'))
      .finally(() => setTesting(false));
  };

  const remove = () => {
    if (!window.confirm('Stop pushing sender-name changes to this partner? The saved address and key are removed.')) return;
    adminFetch(`/partners/${partner.id}/sender-callback`, { method: 'DELETE' }, onLogout)
      .then(res => {
        if (res.success) { apply(res.data || {}); setNewKey(''); setKey(''); setTestResult(null); showToast && showToast('Callback removed', 'success'); }
        else showToast && showToast(res.error?.message || 'Remove failed', 'error');
      })
      .catch(e => showToast && showToast(e.message, 'error'));
  };

  const labelStyle = { fontSize:12, fontWeight: 700, color: '#475569', marginBottom: 5, display: 'block'};
  const btn = (primary, disabled) => ({
    height: 38, padding: '0 18px', borderRadius: 9, fontWeight: 700, fontSize: 13, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? .6 : 1,
    ...(primary ? { border: 'none', background: BRAND, color: '#fff' } : { border: '1px solid #e2e8f0', background: '#fff', color: '#475569' }),
  });

  if (loading) return <div style={{ padding: 60, textAlign: 'center', color: '#64748b', fontSize: 13 }}>Loading callback settings…</div>;

  const on = !!info?.enabled;
  const counts = info?.counts || {};
  return (
    <div style={{ flex: 1, overflowY: 'auto', padding: '20px 24px 32px' }}>
      <div className="senda-card" style={{ maxWidth: 760, padding: 22 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <span style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Sender ID Callback</span>
          <span style={{ padding: '2px 10px', borderRadius: 99, fontSize:12, fontWeight: 700, background: on ? `${GREEN}18` : '#f1f5f9', color: on ? GREEN : '#94a3b8' }}>
            {on ? 'Pushing automatically' : 'Not set'}
          </span>
        </div>
        <div style={{ fontSize: 12, color: '#64748b', marginBottom: 18, lineHeight: 1.5 }}>
          Add the address of <strong>{partner.name || 'this partner'}</strong>'s server. Every change to a sender name of this partner and of its
          {partner.customers ? <> {partner.customers.length}</> : null} clients (approved, rejected, requires changes, cancelled, renamed) is then sent
          there on its own. If their server does not answer, we keep trying for about a day, so nothing is lost.
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>Callback URL *</label>
          <input className="senda-input" style={{ width: '100%' }} placeholder="http://54.177.196.168/Api/smsUpdate" value={url} onChange={e => setUrl(e.target.value)} />
        </div>

        <div style={{ marginBottom: 14 }}>
          <label style={labelStyle}>API key {info?.api_key_set ? '(leave blank to keep the current one)' : '(optional — one is made for you)'}</label>
          <input className="senda-input" type="password" autoComplete="new-password" style={{ width: '100%' }}
            placeholder={info?.api_key_set ? `Stored ${info.masked_key} — type to replace` : "Their server's key, or leave blank"}
            value={key} onChange={e => setKey(e.target.value)} />
          <div style={{ fontSize:12, color: '#64748b', marginTop: 5 }}>
            Sent with every call as <code>Authorization: Bearer …</code> and <code>X-API-KEY</code>, so their server can check it is us.
          </div>
        </div>

        {newKey && (
          <div style={{ fontSize: 12, background: `${AMBER}14`, border: `1px solid ${AMBER}55`, borderRadius: 8, padding: '10px 12px', marginBottom: 14, wordBreak: 'break-all' }}>
            <strong>Copy this key now — it is shown only once.</strong> Give it to the partner if their server checks it:
            <div style={{ marginTop: 6, fontFamily: 'monospace', fontSize: 12.5, color: '#0f172a' }}>{newKey}</div>
          </div>
        )}

        {url.trim().toLowerCase().startsWith('http://') && (
          <div style={{ fontSize:12, color: '#92400e', marginBottom: 14 }}>
            This address is not secure (http). The key and the sender names travel unencrypted. Use https if their server has it.
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button onClick={() => save(false)} disabled={saving} style={btn(true, saving)}>{saving ? 'Saving…' : (on ? 'Update callback' : 'Save callback')}</button>
          <button onClick={test} disabled={testing || !on} style={btn(false, testing || !on)}>{testing ? 'Sending…' : 'Send a test'}</button>
          {on && <button onClick={() => save(true)} disabled={saving} style={btn(false, saving)}>Make a new key</button>}
          {on && <button onClick={remove} style={{ ...btn(false, false), color: RED, borderColor: `${RED}55` }}>Remove</button>}
        </div>

        {testResult && (
          <div style={{ fontSize: 12, marginTop: 14, padding: '9px 12px', borderRadius: 8, background: testResult.ok ? `${GREEN}12` : `${RED}0c`, border: `1px solid ${testResult.ok ? GREEN : RED}44`, color: '#0f172a' }}>
            <strong style={{ color: testResult.ok ? GREEN : RED }}>
              {testResult.ok ? `Their server accepted it (HTTP ${testResult.http_status}).` : (testResult.http_status ? `Their server answered HTTP ${testResult.http_status}.` : 'Could not reach their server.')}
            </strong>
            {testResult.detail ? <div style={{ marginTop: 4, color: '#475569', wordBreak: 'break-word' }}>{testResult.detail}</div> : null}
            <div style={{ marginTop: 4, color: '#64748b' }}>The test carries a sample sender "TESTSENDER" marked <code>action: "test"</code>; nothing is stored here.</div>
          </div>
        )}
      </div>

      <div className="senda-card" style={{ maxWidth: 760, padding: 22, marginTop: 16 }}>
        <div style={{ fontSize: 14, fontWeight: 700, color: '#0f172a', marginBottom: 10 }}>What has been sent</div>
        <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap', fontSize: 12, color: '#475569', marginBottom: 12 }}>
          {['delivered', 'pending', 'failed'].map(s => (
            <span key={s}><strong style={{ color: CALLBACK_RESULT[s].c, fontSize: 15 }}>{counts[s] || 0}</strong> {CALLBACK_RESULT[s].t.toLowerCase()}</span>
          ))}
        </div>
        {(info?.recent || []).length === 0
          ? <div style={{ fontSize: 12, color: '#64748b' }}>Nothing sent yet. It starts with the next sender-name change.</div>
          : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ textAlign: 'left', color: '#64748b', fontSize:12}}>
                    <th style={{ padding: '6px 8px' }}>When</th><th style={{ padding: '6px 8px' }}>Sender name</th>
                    <th style={{ padding: '6px 8px' }}>Change</th><th style={{ padding: '6px 8px' }}>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {info.recent.map(r => {
                    const res = CALLBACK_RESULT[r.status] || { t: r.status, c: '#475569' };
                    return (
                      <tr key={r.id} style={{ borderTop: '1px solid #f1f5f9' }}>
                        <td style={{ padding: '7px 8px', color: '#64748b', whiteSpace: 'nowrap' }}>{new Date(r.created_at).toLocaleString()}</td>
                        <td style={{ padding: '7px 8px', fontWeight: 600, color: '#0f172a' }}>{r.sender_name || '—'}</td>
                        <td style={{ padding: '7px 8px' }}>{r.action}</td>
                        <td style={{ padding: '7px 8px' }}>
                          <span style={{ color: res.c, fontWeight: 700 }}>{res.t}</span>
                          {r.http_status ? <span style={{ color: '#64748b' }}> · HTTP {r.http_status}</span> : null}
                          {r.status === 'pending' && r.attempts ? <span style={{ color: '#64748b' }}> · try {r.attempts}</span> : null}
                          {r.error && r.status !== 'delivered' ? <div style={{ color: '#64748b', fontSize:12 }}>{r.error}</div> : null}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        <button onClick={load} style={{ ...btn(false, false), height: 32, marginTop: 12, fontSize: 12 }}>Refresh</button>
      </div>
    </div>
  );
}

function PartnerSenderIdsModal({ partner, onClose }) {
  const { onLogout } = React.useContext(AppContext);
  const [senderIds, setSenderIds]       = useState([]);
  const [apiSummary, setApiSummary]     = useState(null);
  const [loadedPages, setLoadedPages]   = useState(0);
  const [totalPages, setTotalPages]     = useState(1);
  const [loading, setLoading]           = useState(true);
  const [error, setError]               = useState(null);
  const [source, setSource]             = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch]             = useState('');
  const [activeView, setActiveView]     = useState('customers');
  const [custSearch, setCustSearch]     = useState('');

  useEffect(() => {
    setLoading(true);
    setError(null);
    setSenderIds([]);
    setApiSummary(null);
    setLoadedPages(0);
    setTotalPages(1);

    const externalBase = (partner.api_url || partner.base_url || '').replace(/\/$/, '');

    if (externalBase) {
      setSource(externalBase);

      const fetchPage = (page) =>
        fetch(`${externalBase}/api/user-senders?limit=100&page=${page}`, {
          method: 'GET',
          headers: { 'Accept': 'application/json' },
          credentials: 'include',
        }).then(r => r.json());

      // Fetch page 1 first to get meta + summary
      fetchPage(1)
        .then(res => {
          const rows  = res.data ?? res.results ?? res.sender_ids ?? (Array.isArray(res) ? res : []);
          const meta  = res.meta || {};
          const pages = meta.total_pages || 1;

          if (res.summary) setApiSummary(res.summary);
          setTotalPages(pages);
          setLoadedPages(1);
          setSenderIds(rows);

          // Fetch remaining pages in parallel if any
          if (pages > 1) {
            const remaining = Array.from({ length: pages - 1 }, (_, i) => fetchPage(i + 2));
            Promise.all(remaining)
              .then(responses => {
                const extra = responses.flatMap(r =>
                  r.data ?? r.results ?? r.sender_ids ?? (Array.isArray(r) ? r : [])
                );
                setSenderIds(prev => [...prev, ...extra]);
                setLoadedPages(pages);
              })
              .catch(() => {/* partial data already shown */});
          }
        })
        .catch(e => setError(e.message))
        .finally(() => setLoading(false));

    } else {
      setSource(BASE_URL);
      const qs = new URLSearchParams({ limit: 100 });
      if (partner.id)      qs.set('partner_id', partner.id);
      if (partner.user_id) qs.set('user_id', partner.user_id);
      adminFetch(`/sender-ids?${qs}`, {}, onLogout)
        .then(res => {
          if (res.success) {
            setSenderIds(res.data || []);
            if (res.summary) setApiSummary(res.summary);
          } else {
            setError(res.error?.message || 'Failed to load sender IDs.');
          }
        })
        .catch(e => setError(e.message))
        .finally(() => setLoading(false));
    }
  }, [partner, onLogout]);

  const tierColor = TIER_COLOR[partner.tier] || BRAND;

  // Prefer API-supplied summary for true totals; fall back to counting loaded rows
  const statusCounts = React.useMemo(() => {
    if (apiSummary) {
      return {
        all:             apiSummary.total            ?? senderIds.length,
        approved:        apiSummary.approved         ?? 0,
        pending:         apiSummary.pending          ?? 0,
        rejected:        apiSummary.rejected         ?? 0,
        require_changes: apiSummary.require_changes  ?? 0,
        await_payment:   apiSummary.await_payment    ?? 0,
      };
    }
    const map = { all: senderIds.length };
    senderIds.forEach(s => {
      const k = (s.status || 'unknown').toLowerCase();
      map[k] = (map[k] || 0) + 1;
    });
    return map;
  }, [apiSummary, senderIds]);

  const filtered = senderIds.filter(s => {
    const matchStatus = statusFilter === 'all' || (s.status || '').toLowerCase() === statusFilter;
    const q = search.toLowerCase();
    const matchSearch = !q ||
      (s.name || s.sender_name || s.sender_id || '').toLowerCase().includes(q) ||
      (s.user_email || s.user || s.owner || '').toLowerCase().includes(q);
    return matchStatus && matchSearch;
  });

  const STATUS_FILTERS = [
    { key: 'all',              label: 'All',             color: BRAND  },
    { key: 'approved',         label: 'Approved',        color: GREEN  },
    { key: 'pending',          label: 'Pending',         color: AMBER  },
    { key: 'rejected',         label: 'Rejected',        color: RED    },
    { key: 'require_changes',  label: 'Require Changes', color: CYAN   },
    { key: 'await_payment',    label: 'Await Payment',   color: VIOLET },
  ].filter(f => f.key === 'all' || (statusCounts[f.key] || 0) > 0);

  return (
    <div style={{position:'fixed',inset:0,zIndex:9000,background:'#f8fafc',display:'flex',flexDirection:'column',overflow:'hidden'}}>

      {/* ── Top bar ── */}
      <div style={{height:64,background:'#fff',borderBottom:'1px solid #e2e8f0',display:'flex',alignItems:'center',padding:'0 24px',gap:16,flexShrink:0,boxShadow:'0 1px 4px rgba(0,0,0,.04)'}}>
        <button onClick={onClose} style={{display:'flex',alignItems:'center',gap:6,border:'none',background:'#f1f5f9',borderRadius:8,height:34,padding:'0 12px',cursor:'pointer',fontSize:13,fontWeight:600,color:'#475569',flexShrink:0}}>
          ← Back
        </button>
        <div style={{flex:1,minWidth:0}}>
          <div style={{display:'flex',alignItems:'center',gap:8}}>
            <span style={{fontSize:16,fontWeight:700,color:'#0f172a',overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{partner.name}</span>
            <span style={{padding:'2px 9px',borderRadius:99,fontSize:12,fontWeight:700,background:`${tierColor}18`,color:tierColor,flexShrink:0}}>{partner.tier}</span>
            <Badge status={partner.status}/>
          </div>
          <div style={{fontSize:12,color:'#64748b',marginTop:1}}>
            {partner.owner?.email || partner.contact || '—'}
          </div>
        </div>
        <code style={{fontSize:12,color:'#cbd5e1',display:'none'}}>{source}</code>
      </div>

      {/* ── Tab switcher ── */}
      <div style={{background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'0 24px',display:'flex',gap:0,flexShrink:0}}>
        {[
          { id:'customers', label:'Partina Network', count: (partner.customers || []).length },
          { id:'whatsapp',  label:'WhatsApp Credentials' },
          { id:'callback',  label:'Sender ID Callback' },
        ].map(t=>(
          <button key={t.id} onClick={()=>setActiveView(t.id)}
            style={{height:42,padding:'0 18px',border:'none',background:'transparent',cursor:'pointer',
              fontSize:13,fontWeight:activeView===t.id?700:500,
              color:activeView===t.id?BRAND:'#64748b',
              borderBottom:activeView===t.id?`2px solid ${BRAND}`:'2px solid transparent',
              display:'flex',alignItems:'center',gap:7,transition:'all .15s',flexShrink:0,
            }}>
            {t.label}
            {t.count != null && (
              <span style={{padding:'1px 7px',borderRadius:99,fontSize:12,fontWeight:700,
                background:activeView===t.id?`${BRAND}18`:'#f1f5f9',
                color:activeView===t.id?BRAND:'#94a3b8'}}>
                {t.count}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* ── KPI strip (Sender IDs view) ── */}
      {activeView === 'senders' && !error && (
        <div style={{background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'12px 24px',display:'flex',gap:32,alignItems:'center',flexShrink:0,overflowX:'auto'}}>
          {[
            { label:'Total Sender IDs', value: statusCounts['all']             || 0, color: BRAND  },
            { label:'Approved',         value: statusCounts['approved']        || 0, color: GREEN  },
            { label:'Pending',          value: statusCounts['pending']         || 0, color: AMBER  },
            { label:'Rejected',         value: statusCounts['rejected']        || 0, color: RED    },
            { label:'Require Changes',  value: statusCounts['require_changes'] || 0, color: CYAN   },
            { label:'Await Payment',    value: statusCounts['await_payment']   || 0, color: VIOLET },
          ].map(k => (
            <div key={k.label} style={{flexShrink:0}}>
              <div style={{fontSize:22,fontWeight:700,color:k.color,lineHeight:1}}>
                {loading ? '…' : k.value}
              </div>
              <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginTop:3}}>{k.label}</div>
            </div>
          ))}
          {/* Background pagination progress */}
          {!loading && totalPages > 1 && loadedPages < totalPages && (
            <div style={{marginLeft:'auto',display:'flex',alignItems:'center',gap:8,flexShrink:0}}>
              <div style={{width:14,height:14,borderRadius:'50%',border:`2px solid ${BRAND}`,borderTopColor:'transparent',animation:'spin 0.7s linear infinite'}}/>
              <span style={{fontSize:12,color:'#64748b'}}>Loading page {loadedPages}/{totalPages}…</span>
            </div>
          )}
        </div>
      )}

      {/* ── Sender IDs view: Filter + Search bar + Table ── */}
      {activeView === 'senders' && (
        <>
          <div style={{background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'10px 24px',display:'flex',alignItems:'center',gap:10,flexShrink:0,flexWrap:'wrap'}}>
            <div style={{display:'flex',gap:4,flexWrap:'wrap'}}>
              {STATUS_FILTERS.map(f => (
                <button key={f.key} onClick={()=>setStatusFilter(f.key)}
                  style={{height:30,padding:'0 11px',borderRadius:7,border:'none',cursor:'pointer',fontSize:12,fontWeight:600,
                    background: statusFilter===f.key ? f.color : '#f1f5f9',
                    color: statusFilter===f.key ? '#fff' : '#64748b',
                    transition:'all .15s',
                  }}>
                  {f.label}
                  <span style={{marginLeft:5,fontSize:12,fontWeight:700,
                    background: statusFilter===f.key ? 'rgba(255,255,255,.25)' : '#e2e8f0',
                    color: statusFilter===f.key ? '#fff' : '#94a3b8',
                    padding:'1px 5px',borderRadius:99}}>
                    {statusCounts[f.key] || 0}
                  </span>
                </button>
              ))}
            </div>
            <input
              value={search} onChange={e=>setSearch(e.target.value)}
              placeholder="Search sender name or user…"
              className="senda-input"
              style={{height:32,fontSize:12,width:220,marginLeft:'auto'}}
            />
            <span style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
              {filtered.length} result{filtered.length!==1?'s':''}
              {loadedPages < totalPages && <span style={{color:AMBER}}> · loading…</span>}
            </span>
          </div>
          <div style={{flex:1,overflowY:'auto',padding:'0 24px 24px'}}>
            {loading ? (
              <div style={{padding:60,textAlign:'center',color:'#64748b',fontSize:13}}>Loading sender IDs…</div>
            ) : error ? (
              <div style={{padding:40,textAlign:'center',color:RED,fontSize:13}}>{error}</div>
            ) : senderIds.length === 0 ? (
              <div style={{padding:60,textAlign:'center',color:'#64748b',fontSize:13}}>No sender IDs found for this partner.</div>
            ) : (
              <div className="senda-card senda-table-wrap" style={{marginTop:16,overflow:'hidden'}}>
                <div style={{overflowX:'auto'}}>
                  <table className="senda-table" style={{minWidth:640}}>
                    <thead>
                      <tr>
                        <th>#</th><th>Sender Name</th><th>User / Owner</th><th>Status</th><th>Registered</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filtered.map((s, i) => (
                        <tr key={s.id || i}>
                          <td style={{fontSize:12,color:'#cbd5e1',fontWeight:600,width:40}}>{i + 1}</td>
                          <td style={{fontWeight:700,color:'#0f172a'}}>{s.name || s.sender_name || s.sender_id || '—'}</td>
                          <td style={{fontSize:12,color:'#64748b',maxWidth:200,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>
                            {s.user_email || s.user || s.owner || s.contact || '—'}
                          </td>
                          <td><Badge status={s.status}/></td>
                          <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
                            {s.created_at ? new Date(s.created_at).toLocaleDateString() : (s.date || '—')}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {filtered.length === 0 && (
                  <div style={{padding:'28px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No sender IDs match this filter.</div>
                )}
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Partina Network view: customers from /partners response ── */}
      {activeView === 'customers' && (() => {
        const customers = partner.customers || [];
        const networkNames = [...new Set(customers.map(c => c.partina_network_name).filter(Boolean))];
        const q = custSearch.toLowerCase();
        const filteredCusts = customers.filter(c =>
          !q ||
          (c.name || '').toLowerCase().includes(q) ||
          (c.partina_network_name || '').toLowerCase().includes(q) ||
          (c.phone || '').includes(q) ||
          (c.email || '').toLowerCase().includes(q)
        );
        const totalCredits   = customers.reduce((s,c) => s + (c.credits||0), 0);
        const totalPurchased = customers.reduce((s,c) => s + (c.total_purchased||0), 0);
        const totalUsed      = customers.reduce((s,c) => s + (c.total_used||0), 0);
        const activeCount    = customers.filter(c => c.is_active).length;

        return (
          <>
            {/* KPI strip */}
            <div style={{background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'12px 24px',display:'flex',gap:32,alignItems:'center',flexShrink:0,overflowX:'auto'}}>
              {[
                { label:'Total Customers',   value: customers.length,                       color: BRAND  },
                { label:'Active',            value: activeCount,                            color: GREEN  },
                { label:'Network Name(s)',   value: networkNames.length || 1,               color: VIOLET },
                { label:'Credits Balance',   value: totalCredits.toLocaleString(),          color: CYAN   },
                { label:'Total Purchased',   value: totalPurchased.toLocaleString(),        color: ORANGE },
                { label:'Total Used',        value: totalUsed.toLocaleString(),             color: AMBER  },
              ].map(k => (
                <div key={k.label} style={{flexShrink:0}}>
                  <div style={{fontSize:20,fontWeight:700,color:k.color,lineHeight:1}}>{k.value}</div>
                  <div style={{fontSize:12,fontWeight:700,color:'#64748b',marginTop:3}}>{k.label}</div>
                </div>
              ))}
              {networkNames.length > 0 && (
                <div style={{marginLeft:'auto',display:'flex',gap:6,flexWrap:'wrap',alignItems:'center',flexShrink:0}}>
                  {networkNames.map(n => (
                    <span key={n} style={{padding:'3px 10px',borderRadius:99,background:`${BRAND}12`,color:BRAND,fontSize:12,fontWeight:700,whiteSpace:'nowrap'}}>
                      {n}
                    </span>
                  ))}
                </div>
              )}
            </div>

            {/* Search bar */}
            <div style={{background:'#fff',borderBottom:'1px solid #e2e8f0',padding:'10px 24px',display:'flex',alignItems:'center',gap:10,flexShrink:0,flexWrap:'wrap'}}>
              <input
                value={custSearch} onChange={e=>setCustSearch(e.target.value)}
                placeholder="Search customer, network name, phone…"
                className="senda-input"
                style={{height:32,fontSize:12,width:280}}
              />
              <span style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap',marginLeft:'auto'}}>
                {filteredCusts.length} of {customers.length} customer{customers.length!==1?'s':''}
              </span>
            </div>

            {/* Table */}
            <div style={{flex:1,overflowY:'auto',padding:'0 24px 24px'}}>
              {customers.length === 0 ? (
                <div style={{padding:60,textAlign:'center',color:'#64748b',fontSize:13}}>No customers linked to this partner network.</div>
              ) : (
                <div className="senda-card senda-table-wrap" style={{marginTop:16,overflow:'hidden'}}>
                  <div style={{overflowX:'auto'}}>
                    <table className="senda-table" style={{minWidth:780}}>
                      <thead>
                        <tr>
                          <th style={{width:36}}>#</th>
                          <th>Customer Name</th>
                          <th>Partina Network (Sender)</th>
                          <th>Phone</th>
                          <th style={{textAlign:'right'}}>Credits</th>
                          <th style={{textAlign:'right'}}>Purchased</th>
                          <th style={{textAlign:'right'}}>Used</th>
                          <th>Active</th>
                          <th>Joined</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredCusts.map((c, i) => (
                          <tr key={c.tenant_id || i}>
                            <td style={{fontSize:12,color:'#cbd5e1',fontWeight:600}}>{i + 1}</td>
                            <td style={{fontWeight:600,color:'#0f172a',maxWidth:180,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}
                                title={c.name}>{c.name || '—'}</td>
                            <td>
                              <span style={{display:'inline-block',padding:'2px 9px',borderRadius:99,fontSize:12,fontWeight:700,background:`${BRAND}12`,color:BRAND,whiteSpace:'nowrap'}}>
                                {c.partina_network_name || '—'}
                              </span>
                            </td>
                            <td style={{fontFamily:'monospace',fontSize:12,whiteSpace:'nowrap',color:'#475569'}}>{c.phone && c.phone !== '+' ? c.phone : '—'}</td>
                            <td style={{textAlign:'right',fontWeight:700,color:c.credits>0?GREEN:'#94a3b8'}}>{(c.credits||0).toLocaleString()}</td>
                            <td style={{textAlign:'right',fontWeight:600,color:'#475569'}}>{(c.total_purchased||0).toLocaleString()}</td>
                            <td style={{textAlign:'right',fontWeight:600,color:'#64748b'}}>{(c.total_used||0).toLocaleString()}</td>
                            <td>
                              <span style={{display:'inline-block',padding:'2px 8px',borderRadius:99,fontSize:12,fontWeight:700,
                                background:c.is_active?`${GREEN}18`:`${RED}12`,
                                color:c.is_active?GREEN:RED}}>
                                {c.is_active?'Active':'Inactive'}
                              </span>
                            </td>
                            <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>
                              {c.created_at ? new Date(c.created_at).toLocaleDateString() : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {filteredCusts.length === 0 && (
                    <div style={{padding:'28px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No customers match your search.</div>
                  )}
                  <div style={{padding:'10px 16px',borderTop:'1px solid #f1f5f9',fontSize:12,color:'#64748b',display:'flex',justifyContent:'space-between',flexWrap:'wrap',gap:4}}>
                    <span>{customers.length} customer{customers.length!==1?'s':''} · {networkNames.join(', ') || '—'}</span>
                    <span>Balance: {totalCredits.toLocaleString()} · Purchased: {totalPurchased.toLocaleString()} · Used: {totalUsed.toLocaleString()}</span>
                  </div>
                </div>
              )}
            </div>
          </>
        );
      })()}

      {/* ── WhatsApp Credentials view ── */}
      {activeView === 'whatsapp' && <PartnerWhatsAppCredentials partner={partner} />}

      {/* ── Sender ID Callback view ── */}
      {activeView === 'callback' && <PartnerSenderCallback partner={partner} />}
    </div>
  );
}

export function PartnersTab() {
  const { showToast, onLogout } = React.useContext(AppContext);
  const bp = useBreakpoint();
  const isMobile = bp === 'mobile';
  const [items, setItems]                     = useState([]);
  const [summary, setSummary]                 = useState({});
  const [revTrend, setRevTrend]               = useState([]);
  const [loading, setLoading]                 = useState(true);
  const [error, setError]                     = useState(null);
  const [filter, setFilter]                   = useState('all');
  const [search, setSearch]                   = useState('');
  const [selectedPartner, setSelectedPartner] = useState(null);

  const fetchData = useCallback(() => {
    setLoading(true); setError(null);
    Promise.all([
      adminFetch('/partners', {}, onLogout),
      adminFetch('/partners/analytics/revenue-trend?months=6', {}, onLogout),
    ]).then(([pRes, rRes]) => {
      if (pRes.success) {
        setItems(pRes.data || []);
        if (pRes.summary) setSummary(pRes.summary);
      } else {
        setError(pRes.error?.message || 'Failed to load partners.');
      }
      if (rRes.success) setRevTrend(rRes.data || []);
    }).catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [onLogout]);

  useEffect(() => { fetchData(); }, [fetchData]);

  // Prefer API summary for accurate platform-wide counts
  const totalPartners  = summary.total         ?? items.length;
  const activeCount    = summary.active        ?? items.filter(p=>p.status==='active').length;
  const pendingCount   = summary.pending       ?? items.filter(p=>p.status==='pending').length;
  const suspendedCount = summary.suspended     ?? items.filter(p=>p.status==='suspended').length;
  const totalClients   = summary.total_clients ?? items.reduce((s,p)=>{
    const cnt = p.clients ?? p.customers_count ?? (p.customers||[]).length ?? 0;
    return s + cnt;
  }, 0);
  // Compute credits/purchased/used from customers arrays (from /partners response)
  const totalCredBal   = items.reduce((s,p)=>(p.customers||[]).reduce((ss,c)=>ss+(c.credits||0),s),0);
  const totalPurchased = items.reduce((s,p)=>(p.customers||[]).reduce((ss,c)=>ss+(c.total_purchased||0),s),0);
  const totalUsed      = items.reduce((s,p)=>(p.customers||[]).reduce((ss,c)=>ss+(c.total_used||0),s),0);

  // Table filter runs on the loaded items array
  const filtered = items.filter(p => {
    const ms = filter==='all' || p.status===filter;
    const q  = search.toLowerCase();
    return ms && (!q || (p.name||'').toLowerCase().includes(q) || (p.contact||'').includes(q) || (p.region||'').toLowerCase().includes(q));
  });

  return (
    <div className="senda-fade-in">
      {/* ── KPI cards ── */}
      <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(160px,1fr))',gap:12,marginBottom:20}}>
        {[
          {l:'Total Partners',  v:totalPartners,                               c:BRAND,  Icon:Handshake},
          {l:'Active',          v:activeCount,                               c:GREEN,  Icon:CheckCircle2},
          {l:'Pending',         v:pendingCount,                              c:AMBER,  Icon:Hourglass},
          {l:'Suspended',       v:suspendedCount,                            c:RED,    Icon:Ban},
          {l:'Total Clients',    v:totalClients.toLocaleString(),             c:VIOLET, Icon:Users},
          {l:'Credits Balance',  v:totalCredBal.toLocaleString(),            c:GREEN,  Icon:Wallet},
          {l:'Total Purchased',  v:totalPurchased.toLocaleString(),          c:ORANGE, Icon:DollarSign},
          {l:'Total Used',       v:totalUsed.toLocaleString(),               c:CYAN,   Icon:MessageSquare},
        ].map(x=>(
          <div key={x.l} className="senda-card" style={{padding:'12px 14px'}}>
            <div style={{display:'flex',gap:8,alignItems:'center'}}>
              <div>
                <div style={{fontSize:18,fontWeight:700,color:'#0f172a'}}>{x.v}</div>
                <div style={{fontSize:12,color:'#64748b',fontWeight:700}}>{x.l}</div>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* ── Analytics charts ── */}
      {!loading && !error && (
        <div style={{display:'grid',gridTemplateColumns:isMobile?'1fr':'2fr 1fr',gap:16,marginBottom:20}}>
          <div className="senda-card" style={{padding:20}}>
            <SectionHeader title="Partner Revenue & Commission Trend" subtitle="6-month growth with commission overlay"/>
            <div style={{height:isMobile?160:200}}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={revTrend} margin={{top:4,right:8,left:0,bottom:0}}>
                  <defs>
                    <linearGradient id="partnerRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%"  stopColor={BRAND} stopOpacity={0.25}/>
                      <stop offset="95%" stopColor={BRAND} stopOpacity={0.02}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f1f5f9" vertical={false}/>
                  <XAxis dataKey="month" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                  <YAxis yAxisId="left"  tickFormatter={v=>`${(v/1000000).toFixed(1)}M`} tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                  <YAxis yAxisId="right" orientation="right" tick={{fontSize:12,fill:'#94a3b8'}} axisLine={false} tickLine={false}/>
                  <Tooltip content={<ChartTooltip/>}/>
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{fontSize:12}}/>
                  <Area yAxisId="left" type="monotone" dataKey="revenue" name="Revenue (TZS)" stroke={BRAND} fill="url(#partnerRevGrad)" strokeWidth={2}/>
                  <Bar yAxisId="left" dataKey="commission" name="Commission" fill={`${GREEN}99`} radius={[4,4,0,0]} barSize={12}/>
                  <Line yAxisId="right" type="monotone" dataKey="clients" name="Active Clients" stroke={VIOLET} strokeWidth={2.5} dot={{r:3,fill:VIOLET}}/>
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}

      {/* ── Header ── */}
      <div style={{display:'flex',justifyContent:'space-between',alignItems:'center',marginBottom:12,flexWrap:'wrap',gap:8}}>
        <div>
          <h2 style={{fontSize:18,fontWeight:700,color:'#0f172a',margin:0}}>Partner Directory</h2>
          <p style={{fontSize:12.5,color:'#64748b',margin:'4px 0 0'}}>{filtered.length} partners shown</p>
        </div>
      </div>

      {/* ── Filters ── */}
      <div style={{display:'flex',gap:8,marginBottom:14,flexWrap:'wrap',alignItems:'center'}}>
        <input className="senda-input" placeholder="Search partner, email, region…" value={search}
          onChange={e=>setSearch(e.target.value)} style={{width:isMobile?'100%':240,height:36,fontSize:13}}/>
        <div style={{display:'flex',gap:4}}>
          {[['all','All'],['active','Active'],['pending','Pending'],['suspended','Suspended']].map(([k,l])=>(
            <button key={k} className="senda-btn senda-btn-sm" onClick={()=>setFilter(k)}
              style={{background:filter===k?BRAND:'#f1f5f9',color:filter===k?'#fff':'#64748b',border:'none'}}>
              {l} ({k==='all'?totalPartners:k==='active'?activeCount:k==='pending'?pendingCount:suspendedCount})
            </button>
          ))}
        </div>
        <button className="senda-btn senda-btn-sm senda-btn-ghost" onClick={fetchData} style={{fontSize:12}}>↻ Refresh</button>
      </div>

      {/* ── Table ── */}
      {loading ? <LoadingState/> : error ? <ErrorState message={error} onRetry={fetchData}/> : (
        <div className="senda-card senda-table-wrap" style={{overflow:'hidden'}}>
          <div style={{overflowX:'auto'}}>
            <table className="senda-table" style={{minWidth:860}}>
              <thead>
                <tr>
                  <th>ID</th><th>Agency Name</th><th>Contact</th><th>Region</th>
                  <th>Tier</th><th>Sender IDs</th><th>Clients</th>
                  <th style={{textAlign:'right'}}>Credits Balance</th>
                  <th style={{textAlign:'right'}}>Total Purchased</th>
                  <th style={{textAlign:'right'}}>Total Used</th>
                  <th>Status</th><th>Joined</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map(p=>{
                  const custs = p.customers || [];
                  const credBal   = custs.reduce((s,c) => s + (c.credits||0), 0);
                  const purchased = custs.reduce((s,c) => s + (c.total_purchased||0), 0);
                  const used      = custs.reduce((s,c) => s + (c.total_used||0), 0);
                  const clientCnt = p.clients ?? p.customers_count ?? custs.length ?? 0;
                  return (
                  <tr key={p.id}>
                    <td
                      style={{fontWeight:600,color:BRAND,fontSize:12,cursor:'pointer',textDecoration:'underline',textDecorationStyle:'dotted',textUnderlineOffset:3}}
                      title="Click to view sender IDs"
                      onClick={()=>setSelectedPartner(p)}
                    >{p.id}</td>
                    <td style={{fontWeight:700,color:'#0f172a'}}>{p.name}</td>
                    <td style={{fontSize:12,color:'#64748b',maxWidth:150,overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'}}>{p.contact}</td>
                    <td style={{fontSize:12}}>{p.region}</td>
                    <td>
                      <span style={{display:'inline-flex',alignItems:'center',gap:5,padding:'2px 9px',borderRadius:99,fontSize:12,fontWeight:700,background:`${TIER_COLOR[p.tier]||BRAND}18`,color:TIER_COLOR[p.tier]||BRAND}}>
                        <span style={{width:6,height:6,borderRadius:'50%',background:TIER_COLOR[p.tier]||BRAND,flexShrink:0,display:'inline-block'}}/>
                        {p.tier || '—'}
                      </span>
                    </td>
                    <td style={{fontWeight:600,color:CYAN,cursor:'pointer'}} onClick={()=>setSelectedPartner(p)}>
                      {p.sender_id_count ?? p.sender_ids_count ?? p.sender_ids ?? (
                        <span style={{fontSize:12,color:BRAND,textDecoration:'underline',textDecorationStyle:'dotted',textUnderlineOffset:3}}>View</span>
                      )}
                    </td>
                    <td style={{fontWeight:600}}>{clientCnt.toLocaleString()}</td>
                    <td style={{textAlign:'right',fontWeight:700,color:credBal>0?GREEN:'#94a3b8'}}>{credBal.toLocaleString()}</td>
                    <td style={{textAlign:'right',fontWeight:600,color:'#475569'}}>{purchased.toLocaleString()}</td>
                    <td style={{textAlign:'right',fontWeight:600,color:'#64748b'}}>{used.toLocaleString()}</td>
                    <td><Badge status={p.status}/></td>
                    <td style={{fontSize:12,color:'#64748b',whiteSpace:'nowrap'}}>{p.join_date ? new Date(p.join_date).toLocaleDateString() : '—'}</td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {filtered.length===0 && <div style={{padding:'32px 20px',textAlign:'center',color:'#64748b',fontSize:13}}>No partners match the current filter.</div>}
        </div>
      )}

      {selectedPartner && (
        <PartnerSenderIdsModal partner={selectedPartner} onClose={()=>setSelectedPartner(null)}/>
      )}
    </div>
  );
}

export default PartnersTab;
