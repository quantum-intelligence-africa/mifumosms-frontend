import React, { useCallback, useEffect, useState } from 'react';
import { AppContext, BRAND, BROADCAST_API, SectionHeader, adminFetch } from '../core';

// ─── SMS Templates (ready-made broadcast messages) ──────────────────────────
const TEMPLATE_CATEGORIES = [
  { id:'A', label:'Kuanzisha matumizi' },
  { id:'B', label:'Kushawishi kununua credits' },
  { id:'C', label:'Kurudisha watumiaji' },
  { id:'D', label:'Kuongeza matumizi' },
  { id:'E', label:'Ofa na mauzo' },
  { id:'F', label:'Kujenga uaminifu' },
];

export function SmsTemplatesTab() {
  const { showToast, onLogout, setActive } = React.useContext(AppContext);
  const [templates, setTemplates] = useState([]);
  const [loading, setLoading] = useState(true);
  const [category, setCategory] = useState('A');
  const [editingId, setEditingId] = useState(null);
  const [editBody, setEditBody] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/templates`, { method:'GET' }, onLogout);
      if (res.success) setTemplates(res.data || []);
    } catch {} finally { setLoading(false); }
  }, [onLogout]);
  useEffect(() => { load(); }, [load]);

  const startEdit = (t) => { setEditingId(t.id); setEditBody(t.body); };
  const cancelEdit = () => { setEditingId(null); setEditBody(''); };

  const saveEdit = async (t) => {
    const body = editBody.trim();
    if (!body) { showToast('Message cannot be empty', 'error'); return; }
    setSaving(true);
    try {
      const res = await adminFetch(`${BROADCAST_API}/broadcasts/templates/${t.id}`, {
        method:'PATCH', body: JSON.stringify({ body }),
      }, onLogout);
      if (res.success) { showToast('Template updated', 'success'); cancelEdit(); load(); }
      else showToast(res.error?.message || 'Failed to update template', 'error');
    } catch { showToast('Network error updating template', 'error'); }
    finally { setSaving(false); }
  };

  const useForBroadcast = (t) => {
    try {
      sessionStorage.setItem('senda_broadcast_draft', JSON.stringify({ id: t.id, body: t.body }));
    } catch {}
    setActive('broadcast');
  };

  const grouped = templates.filter(t => (t.category || '') === category);
  const uncategorized = templates.filter(t => !t.category);

  return (
    <div className="senda-fade-in">
      <SectionHeader title="SMS Templates" subtitle="Ready-made Swahili marketing SMS. Edit, then send to the Broadcast composer." />

      <div style={{ display:'flex', flexWrap:'wrap', gap:6, margin:'14px 0' }}>
        {TEMPLATE_CATEGORIES.map(c => (
          <button key={c.id} type="button" onClick={() => setCategory(c.id)}
            className="senda-btn senda-btn-sm"
            style={{
              border: category===c.id ? `1.5px solid ${BRAND}` : '1.5px solid #e2e8f0',
              background: category===c.id ? `${BRAND}14` : '#fff',
              color: category===c.id ? BRAND : '#475569', fontWeight:700,
            }}>
            {c.id}. {c.label}
          </button>
        ))}
      </div>

      {loading ? (
        <p style={{ color:'#64748b', fontSize:13 }}>Loading…</p>
      ) : (
        <div style={{ display:'grid', gap:10 }}>
          {grouped.length === 0 && (
            <p style={{ color:'#64748b', fontSize:13 }}>No templates in this category.</p>
          )}
          {grouped.map(t => {
            const isEditing = editingId === t.id;
            return (
              <div key={t.id} className="senda-card" style={{ padding:'14px 16px' }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, marginBottom:8 }}>
                  <span style={{ fontSize:12, fontWeight:700, color:'#0f172a' }}>{t.name}</span>
                  <span className="senda-badge" style={{ background:'#eff6ff', color:BRAND }}>
                    Used {t.usage_count || 0}×
                  </span>
                </div>
                {isEditing ? (
                  <textarea value={editBody} onChange={e=>setEditBody(e.target.value)} rows={4}
                    className="senda-input" style={{ height:'auto', padding:'10px 12px', resize:'vertical', lineHeight:1.5, fontSize:13 }}/>
                ) : (
                  <p style={{ fontSize:13, color:'#334155', lineHeight:1.6, margin:0, whiteSpace:'pre-wrap' }}>{t.body}</p>
                )}
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginTop:10, gap:8, flexWrap:'wrap' }}>
                  <span style={{ fontSize:12, color:'#64748b' }}>
                    {t.last_used_at ? `Last used ${new Date(t.last_used_at).toLocaleString()}` : 'Never used yet'}
                  </span>
                  <div style={{ display:'flex', gap:8 }}>
                    {isEditing ? (
                      <>
                        <button type="button" onClick={cancelEdit} disabled={saving}
                          className="senda-btn senda-btn-sm" style={{ border:'1.5px solid #e2e8f0', background:'#fff', color:'#64748b' }}>
                          Cancel
                        </button>
                        <button type="button" onClick={()=>saveEdit(t)} disabled={saving}
                          className="senda-btn senda-btn-sm" style={{ border:'none', background:BRAND, color:'#fff', fontWeight:700 }}>
                          {saving ? 'Saving…' : 'Save'}
                        </button>
                      </>
                    ) : (
                      <>
                        <button type="button" onClick={()=>startEdit(t)}
                          className="senda-btn senda-btn-sm" style={{ border:'1.5px solid #e2e8f0', background:'#fff', color:'#475569' }}>
                          Edit
                        </button>
                        <button type="button" onClick={()=>useForBroadcast(t)}
                          className="senda-btn senda-btn-sm" style={{ border:'none', background:BRAND, color:'#fff', fontWeight:700 }}>
                          Use for broadcast
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {category === 'A' && uncategorized.length > 0 && (
            <>
              <p style={{ fontSize:12, fontWeight:700, color:'#64748b', marginTop:14 }}>Uncategorized (saved from the Broadcast composer)</p>
              {uncategorized.map(t => (
                <div key={t.id} className="senda-card" style={{ padding:'14px 16px' }}>
                  <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:10, marginBottom:8 }}>
                    <span style={{ fontSize:12, fontWeight:700, color:'#0f172a' }}>{t.name}</span>
                    <span className="senda-badge" style={{ background:'#eff6ff', color:BRAND }}>Used {t.usage_count || 0}×</span>
                  </div>
                  <p style={{ fontSize:13, color:'#334155', lineHeight:1.6, margin:0, whiteSpace:'pre-wrap' }}>{t.body}</p>
                  <div style={{ display:'flex', justifyContent:'flex-end', marginTop:10 }}>
                    <button type="button" onClick={()=>useForBroadcast(t)}
                      className="senda-btn senda-btn-sm" style={{ border:'none', background:BRAND, color:'#fff', fontWeight:700 }}>
                      Use for broadcast
                    </button>
                  </div>
                </div>
              ))}
            </>
          )}
        </div>
      )}
    </div>
  );
}

export default SmsTemplatesTab;
