// The frame around every admin page: menu, header, page tabs and the page itself.
import { Component, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Bell, ChevronDown, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Search, X } from 'lucide-react';
import { useLocation, useNavigate } from 'react-router-dom';
import { visibleInterval } from '../hooks/useVisibilityInterval';
import { adminFetch, leavePage, voiceAdminFetch } from './api';
import { AppContext, ErrorState, LoadingState, useBreakpoint } from './core';
import { navFor, placeOf } from './nav';
import { PAGES, prefetch } from './pages';

const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch { return fallback; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* remembered for this visit only */ } };

/** What waits for staff, for the bell and the menu. Asked once a minute while the window is in view. */
function useAttention() {
  const [items, setItems] = useState([]);
  useEffect(() => {
    let alive = true;
    const load = async () => {
      const [main, voice] = await Promise.all([
        adminFetch('/api/admin/v1/attention', { keep: true }).catch(() => null),
        voiceAdminFetch('/audio/admin/alerts/', { keep: true }).catch(() => null),
      ]);
      if (!alive) return;
      const found = Array.isArray(main?.data?.items) ? main.data.items.filter((i) => i.count > 0) : [];
      const open = voice?.success && Number(voice.data?.open_count);
      if (open) found.push({ page: 'analysisalerts', label: 'Open call analysis alerts', count: open });
      setItems(found);
    };
    load();
    const stop = visibleInterval(load, 60000);
    window.addEventListener('senda:alerts-changed', load);
    return () => { alive = false; stop(); window.removeEventListener('senda:alerts-changed', load); };
  }, []);
  return items;
}

/** A button that opens a small panel; closes on Escape, on a click outside and when something in it is chosen. */
function PopMenu({ label, button, children }) {
  const [open, setOpen] = useState(false);
  const box = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setOpen(false); };
    const key = (e) => { if (e.key === 'Escape') { setOpen(false); box.current?.querySelector('button')?.focus(); } };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [open]);
  return (
    <div className="sa-menu" ref={box}>
      <button type="button" className="sa-icon" aria-label={label} title={label} aria-expanded={open} onClick={() => setOpen((v) => !v)}>{button}</button>
      {open && <div className="sa-pop" onClick={(e) => { if (e.target.closest('a,button')) setOpen(false); }}>{children}</div>}
    </div>
  );
}

function NavLink({ entry, here, open, count, rail }) {
  const [id] = entry.pages[0];
  const active = here?.entry === entry;
  return (
    <a href={`/admin/${id}`} className={`senda-nav-item${active ? ' active' : ''}`} aria-current={active ? 'page' : undefined}
      onPointerEnter={() => prefetch(id)} onFocus={() => prefetch(id)}
      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); open(id); }}>
      {!rail && <entry.Icon size={16} strokeWidth={1.75} aria-hidden="true"/>}
      <span>{entry.label}</span>
      {count > 0 && <span className="sa-count">{count > 999 ? '999+' : count}</span>}
    </a>
  );
}

function NavList({ groups, here, open, counts }) {
  const [openMap, setOpenMap] = useState(() => read('senda.admin.menu', {}));
  const [query, setQuery] = useState('');
  const needle = query.trim().toLowerCase();
  const isOpen = (g) => openMap[g.title] ?? g === here?.group;
  const toggle = (g) => setOpenMap((m) => { const next = { ...m, [g.title]: !isOpen(g) }; write('senda.admin.menu', next); return next; });
  const countOf = (e) => e.pages.reduce((n, [id]) => n + (counts[id] || 0), 0);
  const hits = needle
    ? groups.flatMap((g) => g.entries.flatMap((e) => e.pages.filter(([, label]) => `${label} ${e.label} ${g.title}`.toLowerCase().includes(needle))
      .map(([id, label]) => ({ Icon: e.Icon, label: e.pages.length > 1 ? `${e.label}: ${label}` : label, pages: [[id, label]] }))))
    : null;
  return (
    <>
      <div className="sa-find">
        <Search size={14} aria-hidden="true"/>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Find a page" aria-label="Find a page"
          onKeyDown={(e) => { if (e.key === 'Enter' && hits?.length) { open(hits[0].pages[0][0]); setQuery(''); } if (e.key === 'Escape') setQuery(''); }}/>
      </div>
      {hits && (hits.length
        ? hits.map((e) => <NavLink key={e.pages[0][0]} entry={e} open={(id) => { open(id); setQuery(''); }}/>)
        : <p className="sa-note" style={{ padding: '4px 8px' }}>No page found.</p>)}
      {!hits && groups.map((g) => (g.entries.length === 1
        ? <NavLink key={g.title} entry={g.entries[0]} here={here} open={open}/>
        : (
          <div key={g.title}>
            <button type="button" className="sa-group" aria-expanded={isOpen(g)} onClick={() => toggle(g)}>{g.title}<ChevronDown size={14} aria-hidden="true"/></button>
            {isOpen(g) && g.entries.map((e) => <NavLink key={e.label} entry={e} here={here} open={open} count={countOf(e)}/>)}
          </div>
        )))}
    </>
  );
}

/** The narrow menu: one icon per group; a group opens beside it. */
function Rail({ groups, here, open, counts }) {
  const [fly, setFly] = useState(null); // { group, top }
  const box = useRef(null);
  useEffect(() => {
    if (!fly) return undefined;
    const away = (e) => { if (!box.current?.contains(e.target)) setFly(null); };
    const key = (e) => { if (e.key === 'Escape') setFly(null); };
    document.addEventListener('pointerdown', away);
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('pointerdown', away); document.removeEventListener('keydown', key); };
  }, [fly]);
  return (
    <div ref={box}>
      {groups.map((g) => (
        <div key={g.title}>
          <button type="button" title={g.title} aria-label={g.title} aria-expanded={g.entries.length > 1 ? fly?.group === g : undefined}
            className={`senda-nav-item${here?.group === g ? ' active' : ''}`}
            onClick={(e) => {
              if (g.entries.length === 1) { setFly(null); open(g.entries[0].pages[0][0]); return; }
              const top = Math.min(e.currentTarget.getBoundingClientRect().top, window.innerHeight - (g.entries.length * 30 + 56));
              setFly(fly?.group === g ? null : { group: g, top: Math.max(8, top) });
            }}>
            <g.Icon size={18} strokeWidth={1.75} aria-hidden="true"/>
          </button>
          {fly?.group === g && (
            <div className="sa-flyout" style={{ top: fly.top }}>
              <b>{g.title}</b>
              {g.entries.map((e) => <NavLink key={e.label} entry={e} here={here} count={e.pages.reduce((n, [id]) => n + (counts[id] || 0), 0)} open={(id) => { setFly(null); open(id); }}/>)}
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Drawer({ onClose, children }) {
  const panel = useRef(null);
  useEffect(() => {
    const before = document.activeElement;
    panel.current?.querySelector('button')?.focus();
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', key);
    return () => { document.removeEventListener('keydown', key); before?.focus?.(); };
  }, [onClose]);
  return (
    <>
      <div className="sa-veil" onClick={onClose}/>
      <aside className="sa-drawer" ref={panel} role="dialog" aria-modal="true" aria-label="Menu">
        <div className="sa-brand">SENDA Admin<button type="button" className="sa-icon" aria-label="Close menu" onClick={onClose}><X size={18}/></button></div>
        <nav aria-label="Admin">{children}</nav>
      </aside>
    </>
  );
}

/** One page failing must not take the menu down with it. */
class PageGuard extends Component {
  state = { error: null };
  static getDerivedStateFromError(error) { return { error }; }
  componentDidCatch(error) { console.error('Admin page failed', error); }
  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const missing = /import|module|chunk|load/i.test(String(error?.message));
    return <ErrorState message={missing ? 'The page could not be downloaded. Check the connection, or reload if SENDA was just updated.' : 'This page ran into a problem.'} onRetry={() => (missing ? window.location.reload() : this.setState({ error: null }))}/>;
  }
}

/** Ends the page's open requests when it is left. */
function Page({ children }) {
  useEffect(() => leavePage, []);
  return children;
}

export default function Shell({ onLogout, adminInfo, showToast }) {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const path = pathname.replace(/^\/admin\/?/, '').replace(/\/$/, '');
  // System Monitoring is given to each person separately: the server says whether this one has it (super admins always do).
  const [monitoring, setMonitoring] = useState(adminInfo?.role === 'super_admin');
  useEffect(() => {
    if (adminInfo?.role === 'super_admin') { setMonitoring(true); return undefined; }
    let alive = true;
    adminFetch('/api/admin/v1/monitoring/access', { keep: true }).then((r) => alive && setMonitoring(!!r?.data?.permissions?.['monitoring.view'])).catch(() => {});
    return () => { alive = false; };
  }, [adminInfo?.role]);
  const onMonitoring = path === 'monitoring' || path.startsWith('monitoring/'); // someone sent here by a link gets the page's own explanation
  // User Behaviour is the same: its menu entries show for the staff the server says may read it.
  const [behaviour, setBehaviour] = useState({ behaviour: adminInfo?.role === 'super_admin', heatmap: adminInfo?.role === 'super_admin' });
  useEffect(() => {
    if (adminInfo?.role === 'super_admin') { setBehaviour({ behaviour: true, heatmap: true }); return undefined; }
    let alive = true;
    adminFetch('/api/analytics/admin/access/', { keep: true }).then((r) => {
      const p = r?.data?.permissions || {};
      if (alive) setBehaviour({ behaviour: !!p['platform.analytics.view'], heatmap: !!p['platform.analytics.view'] && !!p['platform.analytics.heatmap.view'] });
    }).catch(() => {});
    return () => { alive = false; };
  }, [adminInfo?.role]);
  const onBehaviour = path === 'userbehaviour' || path.startsWith('userbehaviour/');
  const groups = useMemo(() => navFor(adminInfo?.role, { monitoring: monitoring || onMonitoring, behaviour: behaviour.behaviour || onBehaviour, heatmap: behaviour.heatmap || path.startsWith('userbehaviour/heatmap') }),
    [adminInfo?.role, monitoring, onMonitoring, behaviour, onBehaviour, path]);
  const here = placeOf(path, groups);
  const size = useBreakpoint();
  const isMobile = size === 'mobile';
  const [narrow, setNarrow] = useState(() => read('senda.admin.narrow', null));
  const rail = narrow ?? size === 'tablet';
  const [drawer, setDrawer] = useState(false);
  const closeDrawer = useCallback(() => setDrawer(false), []);
  const body = useRef(null);
  const attention = useAttention();
  const counts = useMemo(() => Object.fromEntries(attention.map((a) => [a.page, a.count])), [attention]);

  const open = useCallback((id, search = '') => { setDrawer(false); navigate({ pathname: `/admin/${id}`, search }); }, [navigate]);
  // An unknown address, or a page this member of staff may not open, leads to the dashboard.
  useEffect(() => { if (!here) navigate('/admin/overview', { replace: true }); }, [here, navigate]);

  const title = here ? (here.entry.pages.length > 1 ? here.entry.label : here.label) : '';
  const tabTitle = here?.id.startsWith('userbehaviour') ? 'User Behaviour' : title; // one title for all its sections
  useEffect(() => { if (tabTitle) document.title = `SENDA Admin | ${tabTitle}`; }, [tabTitle]);
  const pageId = here ? here.id.split('/')[0] : null;
  useEffect(() => { body.current?.scrollTo({ top: 0 }); }, [pageId]);

  const context = useMemo(() => ({ showToast, onLogout, adminInfo, setActive: open }), [showToast, onLogout, adminInfo, open]);
  const Screen = pageId && PAGES[pageId];
  const menu = { groups, here, open, counts };
  const total = attention.reduce((n, a) => n + a.count, 0);

  return (
    <AppContext.Provider value={context}>
      <div className="sa-frame">
        {!isMobile && (
          <aside className={`sa-side${rail ? ' rail' : ''}`}>
            <div className="sa-brand"><img src="/favicon.svg" alt="SENDA" width={22} height={22}/>{!rail && <>SENDA <span>Admin</span></>}</div>
            <nav aria-label="Admin">{rail ? <Rail {...menu}/> : <NavList {...menu}/>}</nav>
            <div className="sa-side-foot">
              <button type="button" className="senda-nav-item" aria-label={rail ? 'Widen menu' : 'Narrow menu'} title={rail ? 'Widen menu' : undefined}
                onClick={() => { setNarrow(!rail); write('senda.admin.narrow', !rail); }}>
                {rail ? <PanelLeftOpen size={16} strokeWidth={1.75}/> : <><PanelLeftClose size={16} strokeWidth={1.75}/><span>Narrow menu</span></>}
              </button>
            </div>
          </aside>
        )}
        <div className="sa-main">
          <header className="sa-head">
            {isMobile && <button type="button" className="sa-icon" aria-label="Open menu" onClick={() => setDrawer(true)}><Menu size={20}/></button>}
            <h1>{!isMobile && here && here.group.title !== 'Overview' && <span className="sa-crumb">{here.group.title}<i>/</i></span>}{title}</h1>
            <div className="sa-head-end">
              <div id="sa-header-actions"/>
              <PopMenu label={total ? `Notifications, ${total} waiting` : 'Notifications'} button={<><Bell size={17} strokeWidth={1.75}/>{total > 0 && <em>{total > 99 ? '99+' : total}</em>}</>}>
                {attention.length === 0 && <p>Nothing is waiting.</p>}
                {attention.map((a) => <NavLink key={a.page} entry={{ Icon: Bell, label: a.label, pages: [[a.page]] }} count={a.count} open={(id) => open(id, a.search || '')} rail/>)}
              </PopMenu>
              <PopMenu label="Your account" button={<span className="sa-avatar">{(adminInfo?.name || adminInfo?.email || 'A').charAt(0).toUpperCase()}</span>}>
                <p><b>{adminInfo?.name || 'Admin'}</b>{adminInfo?.email}<br/>{adminInfo?.role === 'super_admin' ? 'Super admin' : 'Staff'}</p>
                <hr/>
                <button type="button" className="senda-nav-item" onClick={onLogout}><LogOut size={16} strokeWidth={1.75}/><span>Sign out</span></button>
              </PopMenu>
            </div>
          </header>
          <main ref={body} className="sa-body">
            <div className="sa-page">
              {here && here.entry.pages.length > 1 && (
                <nav className="sa-tabs" aria-label={here.entry.label}>
                  {here.entry.pages.map(([id, label]) => (
                    <a key={id} href={`/admin/${id}`} aria-current={id === here.id ? 'page' : undefined} onPointerEnter={() => prefetch(id)}
                      onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(id); }}>{label}</a>
                  ))}
                </nav>
              )}
              {Screen && (
                <PageGuard key={pageId}>
                  <Suspense fallback={<LoadingState/>}><Page><Screen/></Page></Suspense>
                </PageGuard>
              )}
            </div>
          </main>
        </div>
        {isMobile && drawer && <Drawer onClose={closeDrawer}><NavList {...menu}/></Drawer>}
      </div>
    </AppContext.Provider>
  );
}
