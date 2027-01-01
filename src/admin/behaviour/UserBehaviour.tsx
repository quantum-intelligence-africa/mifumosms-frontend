// "SENDA Admin | User Behaviour": how people really use the product, from recorded visits and clicks.
// Every number is read from the analytics API for the chosen period; nothing is estimated here.
import { useCallback, useEffect, useMemo, useState, type ComponentType } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import AccessPanel from "./AccessPanel";

import HeatWorkspace, { Choice, Counts, type Device, type HeatmapAnswer, type PageRow } from "@/components/behaviour/HeatWorkspace";
import { eat, elementName, kindName, num, pct, type ElementRow } from "@/components/behaviour/format";
import { visibleInterval } from "@/hooks/useVisibilityInterval";
import { Loaded, Pager, seconds, Table, title, useLoad, type Column, type Get, type Paged } from "./parts";
import TenantUsage, { TenantPicker, TrendChart } from "./TenantUsage";

type Answer = { success: boolean; data: never; error?: { message?: string } | string; message?: string };
type AdminFetch = (path: string, options: RequestInit, onLogout: () => void) => Promise<Answer>;

const SECTIONS = [
  ["overview", "Overview"],
  ["tenants", "Tenants"],
  ["heatmap", "Click Heatmap"],
  ["pages", "Page Analytics"],
  ["journeys", "User Journeys"],
  ["events", "Events"],
  ["devices", "Device Analytics"],
  ["insights", "Behaviour Insights"],
  ["reports", "Reports"],
  ["access", "Access"],
] as const;
type Section = (typeof SECTIONS)[number][0];
const RANGES = [["today", "Today"], ["yesterday", "Yesterday"], ["7d", "Last 7 days"], ["30d", "Last 30 days"], ["90d", "Last 90 days"], ["custom", "Custom dates"]];
const DEVICES: [Device, string][] = [["", "All"], ["mobile", "Mobile"], ["tablet", "Tablet"], ["desktop", "Desktop"]];
const WHY: Record<string, string> = { no_response: "Nothing changed after the click", not_a_control: "Looks clickable but is not", unknown: "No response seen" };

const today = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

interface Shared {
  get: Get;
  /** Open the heatmap on a page, and on one element of it. */
  show: (route: string, key?: string) => void;
}

// ── Overview ────────────────────────────────────────────────────────────────
interface Flow { key: string; name: string; started: number; completed: number; abandoned: number; completion_rate: number | null; steps: { name: string; sessions: number; left: number }[] }
interface DeviceRow { device: string; visitors: number; sessions: number; page_views: number; clicks: number; rage: number; dead: number; avg_engaged_seconds: number }
interface OverviewData {
  totals: { visitors: number; sessions: number; page_views: number; clicks: number; rage: number; dead: number; avg_engaged_seconds: number };
  first_recorded: string | null;
  trend: { unit: string; points: { at: string; page_views: number; visitors: number; clicks: number }[] };
  devices: DeviceRow[];
  top_pages: PageRow[];
  top_elements: ElementRow[];
  features: { feature: string; visitors: number; views: number }[];
  workflows: Flow[];
  workflows_since: string | null;
}
interface LiveData { window_minutes: number; active_sessions: number; page_views: number; clicks: number; devices: Record<string, number>; current_pages: { route: string; sessions: number }[] }

const elementColumns: Column<ElementRow>[] = [
  ["Element", (e) => elementName(e), (e) => e.route],
  ["Clicks", (e) => num(e.clicks), "n"],
  ["Rage", (e) => <span data-tone={e.rage ? "rage" : undefined}>{num(e.rage)}</span>, "n"],
  ["Potential dead", (e) => <span data-tone={e.dead ? "dead" : undefined}>{num(e.dead)}</span>, "n"],
];

function Overview({ get, show }: Shared) {
  const main = useLoad(useCallback(() => get<OverviewData>("overview"), [get]));
  const [live, setLive] = useState<LiveData | null>(null);
  useEffect(() => {
    let on = true;
    const load = () => void get<LiveData>("live").then((d) => on && setLive(d)).catch(() => undefined);
    load();
    const stop = visibleInterval(load, 20_000); // pauses while the tab is hidden
    return () => {
      on = false;
      stop();
    };
  }, [get]);
  return (
    <Loaded of={main}>
      {({ totals: t, ...d }) => {
        const phone = d.devices.find((x) => x.device === "mobile")?.sessions ?? 0;
        const desk = d.devices.find((x) => x.device === "desktop")?.sessions ?? 0;
        const visitors = Math.max(t.visitors, 1);
        return (
          <>
            <Counts
              items={[
                ["Visitors", t.visitors], ["Sessions", t.sessions], ["Page views", t.page_views], ["Clicks", t.clicks],
                ["Average engaged time", seconds(t.avg_engaged_seconds)], ["Rage clicks", t.rage, "rage"], ["Potential dead clicks", t.dead, "dead"],
                ["Mobile / desktop", `${pct(phone, t.sessions)} / ${pct(desk, t.sessions)}`],
              ]}
            />
            {live && (
              <p className="ubx-note" style={{ marginTop: 12 }}>
                <b>Now:</b> {num(live.active_sessions)} active {live.active_sessions === 1 ? "session" : "sessions"}, {num(live.page_views)} page views and {num(live.clicks)} clicks in the last {live.window_minutes} minutes.
                {live.current_pages.length > 0 && <> On {live.current_pages.slice(0, 4).map((p) => `${p.route} (${p.sessions})`).join(", ")}.</>}
              </p>
            )}
            <h3>Page views and clicks</h3>
            <TrendChart points={d.trend.points} />
            <div className="ubx-cols">
              <section>
                <h3>Most clicked elements</h3>
                <Table rows={d.top_elements} onRow={(e) => show(e.route, e.key)} columns={elementColumns} />
              </section>
              <section>
                <h3>Most visited pages</h3>
                <Table
                  rows={d.top_pages}
                  onRow={(p) => show(p.route)}
                  columns={[["Page", (p) => p.name, (p) => p.route], ["Views", (p) => num(p.views), "n"], ["Visitors", (p) => num(p.visitors), "n"], ["Clicks", (p) => num(p.clicks), "n"]]}
                />
              </section>
              <section>
                <h3>Workflows</h3>
                <Flows flows={d.workflows} since={d.workflows_since} short />
              </section>
              <section>
                <h3>Feature use</h3>
                <ul className="ubx-steps">
                  {d.features.map((f) => (
                    <li key={f.feature}>
                      <span>{title(f.feature)}</span>
                      <span>{num(f.visitors)} {f.visitors === 1 ? "visitor" : "visitors"}, {pct(f.visitors, visitors)}</span>
                      <i style={{ "--part": pct(f.visitors, visitors) } as React.CSSProperties} />
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            {d.first_recorded && <p className="ubx-dim" style={{ marginTop: 16 }}>Clicks have been recorded since {eat(d.first_recorded)} (East Africa Time).</p>}
          </>
        );
      }}
    </Loaded>
  );
}

function Flows({ flows, since, short }: { flows: Flow[]; since: string | null; short?: boolean }) {
  const started = flows.filter((f) => f.started);
  const idle = flows.filter((f) => !f.started);
  return (
    <>
      <Table
        rows={started}
        empty="Nobody started a workflow in this period."
        columns={[
          ["Workflow", (f) => (short ? f.name : <><b>{f.name}</b><FlowSteps flow={f} /></>)],
          ["Started", (f) => num(f.started), "n"],
          ["Completed", (f) => `${num(f.completed)} (${pct(f.completed, f.started)})`, "n"],
          ["Abandoned", (f) => num(f.abandoned), "n"],
        ]}
      />
      {since && <p className="ubx-dim">Completion is recorded since {eat(since)}; earlier visits are left out.</p>}
      {!since && <p className="ubx-dim">Completion is not recorded yet. It starts with the first visit after this version goes live.</p>}
      {!short && idle.length > 0 && <p className="ubx-dim">Not started in this period: {idle.map((f) => f.name).join(", ")}.</p>}
    </>
  );
}

const FlowSteps = ({ flow }: { flow: Flow }) => (
  <ul className="ubx-steps" style={{ margin: "8px 0 0", maxWidth: 460 }}>
    {flow.steps.map((s) => (
      <li key={s.name}>
        <span>{s.name}</span>
        <span>{num(s.sessions)} {s.left > 0 && <span className="ubx-dim">({num(s.left)} left here)</span>}</span>
        <i style={{ "--part": pct(s.sessions, flow.started) } as React.CSSProperties} />
      </li>
    ))}
  </ul>
);

// ── Interactions (under the heatmap, and in Events) ─────────────────────────
interface Interaction {
  id: string; at: string; route: string; label: string; type: string; interaction: string; device: string;
  viewport: [number | null, number | null]; x: number | null; y: number | null; layer: string; rage: number; dead: string; session: string;
}

function Interactions({ get, route = "", elementKey = "", flags, kinds }: { get: Get; route?: string; elementKey?: string; flags?: boolean; kinds?: boolean }) {
  const [page, setPage] = useState(1);
  const [flag, setFlag] = useState<"" | "rage" | "dead">("");
  const [kind, setKind] = useState("");
  useEffect(() => setPage(1), [get, route, elementKey, flag, kind]);
  const list = useLoad(
    useCallback(() => get<Paged<Interaction>>("interactions", { route, key: elementKey, flag, kind, page, page_size: 20 }), [get, route, elementKey, flag, kind, page]),
  );
  return (
    <section>
      <div className="ubx-head">
        <h3>{elementKey ? "Clicks on the selected element" : "Recorded clicks"}</h3>
        <span className="ubx-filters">
          {kinds && (
            <select aria-label="Kind of click" value={kind} onChange={(e) => setKind(e.target.value)}>
              <option value="">Every kind</option>
              {["button", "link", "navigation", "menu", "tab", "submit", "field", "search", "select", "toggle", "content"].map((k) => <option key={k} value={k}>{title(k)}</option>)}
            </select>
          )}
          {flags && <Choice label="Problems" value={flag} onChange={setFlag} options={[["", "All"], ["rage", "Rage"], ["dead", "Potential dead"]]} />}
        </span>
      </div>
      <Loaded of={list}>
        {(d) => (
          <>
            <Table
              rows={d.results}
              columns={[
                ["Time (EAT)", (c) => eat(c.at)],
                ["Element", (c) => <>{c.label || kindName(c.type)}<small>{route ? title(c.interaction || c.type) : c.route}{c.layer ? `, in a ${c.layer}` : ""}</small></>],
                ["Device", (c) => <>{title(c.device || "unknown")}<small>{c.viewport[0] ? `${c.viewport[0]} × ${c.viewport[1]}` : ""}</small></>],
                ["Position", (c) => (c.x == null ? "–" : `${c.x}, ${c.y}`), "n"],
                ["Result", (c) => (c.rage ? <span data-tone="rage">Rage, {c.rage} clicks</span> : c.dead ? <span data-tone="dead">Potential dead<small>{WHY[c.dead] ?? WHY.unknown}</small></span> : "Normal")],
                ["Session", (c) => <small>{c.session}</small>],
              ]}
            />
            <Pager page={d.page} size={d.page_size} count={d.count} onPage={setPage} />
          </>
        )}
      </Loaded>
    </section>
  );
}

// ── Pages, journeys, events, devices, insights ──────────────────────────────
function Pages({ get, show }: Shared) {
  const list = useLoad(useCallback(() => get<{ pages: PageRow[] }>("pages"), [get]));
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"views" | "clicks" | "rage" | "dead" | "exit_rate">("views");
  return (
    <Loaded of={list}>
      {({ pages }) => {
        const q = search.trim().toLowerCase();
        const rows = pages.filter((p) => (p.views || p.clicks || q) && `${p.name} ${p.route} ${p.feature}`.toLowerCase().includes(q)).sort((a, b) => (b[sort] ?? 0) - (a[sort] ?? 0));
        const quiet = pages.filter((p) => !p.views && !p.clicks).length;
        return (
          <>
            <div className="ubx-head">
              <input type="search" placeholder="Find a page" aria-label="Find a page" value={search} onChange={(e) => setSearch(e.target.value)} className="senda-input" style={{ maxWidth: 260 }} />
              <span className="ubx-filters">
                <select aria-label="Sort by" value={sort} onChange={(e) => setSort(e.target.value as typeof sort)}>
                  <option value="views">Most views</option><option value="clicks">Most clicks</option><option value="rage">Most rage clicks</option>
                  <option value="dead">Most potential dead clicks</option><option value="exit_rate">Highest exit rate</option>
                </select>
              </span>
            </div>
            <Table
              rows={rows}
              onRow={(p) => show(p.route)}
              columns={[
                ["Page", (p) => p.name, (p) => p.route],
                ["Views", (p) => num(p.views), "n"], ["Visitors", (p) => num(p.visitors), "n"], ["Clicks", (p) => num(p.clicks), "n"],
                ["Clicks per view", (p) => p.clicks_per_view ?? "–", "n"],
                ["Rage", (p) => <span data-tone={p.rage ? "rage" : undefined}>{num(p.rage)}</span>, "n"],
                ["Potential dead", (p) => <span data-tone={p.dead ? "dead" : undefined}>{num(p.dead)}</span>, "n"],
                ["Exit rate", (p) => (p.exit_rate == null ? "–" : pct(p.exit_rate, 1)), "n"],
              ]}
            />
            {quiet > 0 && !q && <p className="ubx-dim">{quiet} pages had no visit in this period. Search for one to open it.</p>}
          </>
        );
      }}
    </Loaded>
  );
}

interface JourneyData {
  workflows: Flow[]; workflows_since: string | null; paths: { pages: string[]; sessions: number }[]; moves: { from: string; to: string; count: number }[];
  entries: { route: string; sessions: number }[]; truncated: boolean;
}
function Journeys({ get }: Shared) {
  const data = useLoad(useCallback(() => get<JourneyData>("journeys"), [get]));
  return (
    <Loaded of={data}>
      {(d) => (
        <>
          <h3>Workflows, by session</h3>
          <Flows flows={d.workflows} since={d.workflows_since} />
          <h3>Most common paths</h3>
          <Table rows={d.paths} columns={[["Pages in order", (p) => p.pages.join(" → ")], ["Sessions", (p) => num(p.sessions), "n"]]} />
          <div className="ubx-cols">
            <section>
              <h3>From page to page</h3>
              <Table rows={d.moves} columns={[["From", (m) => m.from], ["To", (m) => m.to], ["Times", (m) => num(m.count), "n"]]} />
            </section>
            <section>
              <h3>Where visits start</h3>
              <Table rows={d.entries} columns={[["Page", (e) => e.route], ["Sessions", (e) => num(e.sessions), "n"]]} />
            </section>
          </div>
          {d.truncated && <p className="ubx-dim">This period is very busy: paths are read from the first 200,000 page views. Workflows count every session.</p>}
        </>
      )}
    </Loaded>
  );
}

function Events({ get }: Shared) {
  const events = useLoad(useCallback(() => get<{ events: { event: string; count: number; visitors: number; last: string }[] }>("interactions", { events: 1, page_size: 1 }), [get]));
  return (
    <>
      <Interactions get={get} flags kinds />
      <h3>Completed actions</h3>
      <Loaded of={events}>
        {(d) => (
          <Table
            rows={d.events}
            empty="No completed actions were recorded in this period."
            columns={[["Action", (e) => title(e.event)], ["Times", (e) => num(e.count), "n"], ["Visitors", (e) => num(e.visitors), "n"], ["Last (EAT)", (e) => eat(e.last), "n"]]}
          />
        )}
      </Loaded>
    </>
  );
}

interface DevicesData { devices: DeviceRow[]; os: Key[]; browser: Key[]; platforms: Key[]; screens: { key: string; clicks: number }[] }
type Key = { key: string; sessions: number };
function Devices({ get }: Shared) {
  const data = useLoad(useCallback(() => get<DevicesData>("devices"), [get]));
  const split = (name: string, rows: Key[]) => (
    <section>
      <h3>{name}</h3>
      <Table rows={rows} columns={[[name, (r) => title(r.key)], ["Sessions", (r) => num(r.sessions), "n"]]} />
    </section>
  );
  return (
    <Loaded of={data}>
      {(d) => (
        <>
          <Table
            rows={d.devices}
            columns={[
              ["Device", (r) => title(r.device)], ["Visitors", (r) => num(r.visitors), "n"], ["Sessions", (r) => num(r.sessions), "n"], ["Page views", (r) => num(r.page_views), "n"],
              ["Clicks", (r) => num(r.clicks), "n"], ["Rage", (r) => num(r.rage), "n"], ["Potential dead", (r) => num(r.dead), "n"], ["Engaged time", (r) => seconds(r.avg_engaged_seconds), "n"],
            ]}
          />
          <div className="ubx-cols">
            {split("System", d.os)}
            {split("Browser", d.browser)}
            <section>
              <h3>Screen width</h3>
              <Table rows={d.screens} columns={[["Size", (r) => r.key.toUpperCase()], ["Clicks", (r) => num(r.clicks), "n"]]} />
            </section>
            {split("Website and app", d.platforms)}
          </div>
        </>
      )}
    </Loaded>
  );
}

interface InsightsData { items: { kind: string; severity: string; title: string; detail: string; route: string; key: string; label: string }[]; rules: Record<string, number> }
function Insights({ get, show }: Shared) {
  const data = useLoad(useCallback(() => get<InsightsData>("insights"), [get]));
  const worst = useLoad(useCallback(() => get<Paged<ElementRow>>("elements", { flag: "dead", page_size: 10 }), [get]));
  const rage = useLoad(useCallback(() => get<Paged<ElementRow>>("elements", { flag: "rage", page_size: 10 }), [get]));
  return (
    <>
      <Loaded of={data}>
        {(d) => (
          <>
            {d.items.length ? (
              <ul className="ubx-findings">
                {d.items.map((i, n) => (
                  <li key={n}>
                    <div>
                      <b>{i.title}</b>{i.route && <> · {i.key ? `${elementName({ label: i.label, key: i.key, type: "" })} on ` : ""}{i.route}</>}
                      <p>{i.detail}</p>
                    </div>
                    {i.route && <button type="button" className="ubx-link" onClick={() => show(i.route, i.key)}>Show on the page</button>}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="ubx-note">Nothing stands out in this period, or there is too little data to say.</p>
            )}
            <p className="ubx-dim" style={{ marginTop: 10 }}>
              A rage click is {d.rules.rage_clicks} or more clicks in one place within {d.rules.rage_ms} ms. A potential dead click is one with no visible response within {d.rules.dead_ms} ms; it can still have worked.
            </p>
          </>
        )}
      </Loaded>
      <div className="ubx-cols">
        <section><h3>Most rage clicks</h3><Loaded of={rage}>{(d) => <Table rows={d.results} empty="No rage clicks in this period." onRow={(e) => show(e.route, e.key)} columns={elementColumns} />}</Loaded></section>
        <section><h3>Most potential dead clicks</h3><Loaded of={worst}>{(d) => <Table rows={d.results} empty="No potential dead clicks in this period." onRow={(e) => show(e.route, e.key)} columns={elementColumns} />}</Loaded></section>
      </div>
    </>
  );
}

const SCREENS: Partial<Record<Section, ComponentType<Shared>>> = { overview: Overview, pages: Pages, journeys: Journeys, events: Events, devices: Devices, insights: Insights };

export default function UserBehaviour({ adminFetch, onLogout, Reports }: { adminFetch: AdminFetch; onLogout: () => void; Reports: ComponentType<{ tenant: string; onTenant: (id: string) => void }> }) {
  const go = useNavigate();
  const place = useLocation();
  const section = (SECTIONS.find(([id]) => place.pathname.split("/")[3] === id)?.[0] ?? "overview") as Section;
  // The filters live in the address, so a view can be reloaded, bookmarked and sent to a colleague.
  const query = useMemo(() => new URLSearchParams(place.search), [place.search]);
  const range = RANGES.some(([id]) => id === query.get("range")) ? query.get("range")! : "7d";
  const from = query.get("from") || today();
  const to = query.get("to") || today();
  const device = (DEVICES.some(([id]) => id === query.get("device")) ? query.get("device") : "") as Device;
  const route = query.get("page") || "";
  const selected = query.get("element") || "";
  const tenant = query.get("tenant") || "";

  // A filter replaces the address; another section or tenant is a new place, so the browser's Back returns from it.
  const move = useCallback(
    (change: Record<string, string>, to = section as string) => {
      const next = new URLSearchParams(window.location.search);
      for (const [k, v] of Object.entries(change)) if (v) next.set(k, v); else next.delete(k);
      go({ pathname: `/admin/userbehaviour/${to}`, search: next.toString() }, { replace: to === section && !("tenant" in change) });
    },
    [go, section],
  );

  const period = `${range === "custom" ? `${range}:${from}:${to}` : range}:${tenant}`;
  const pathOf = useCallback(
    (what: string, params: Record<string, string | number> = {}, dev: string = device) => {
      const q = new URLSearchParams({ range });
      if (range === "custom") {
        q.set("from", from);
        q.set("to", to);
      }
      if (dev) q.set("device", dev);
      if (tenant) q.set("tenant", tenant);
      for (const [k, v] of Object.entries(params)) if (v !== "") q.set(k, String(v));
      return `/api/analytics/admin/behaviour/${what}/?${q}`;
    },
    [range, from, to, device, tenant],
  );
  const fetchFor = useCallback(
    async <T,>(what: string, params: Record<string, string | number> = {}, dev: string = device): Promise<T> => {
      const answer = await adminFetch(pathOf(what, params, dev), {}, onLogout);
      if (!answer.success) throw new Error((typeof answer.error === "string" ? answer.error : answer.error?.message) || answer.message || "This could not be loaded.");
      return answer.data as T;
    },
    [adminFetch, onLogout, pathOf, device],
  );
  const get = fetchFor as Get;
  const loadPages = useCallback((d: Device) => fetchFor<{ pages: PageRow[] }>("pages", {}, d).then((r) => r.pages), [fetchFor]);
  const loadHeatmap = useCallback((r: string, d: Device) => fetchFor<HeatmapAnswer>("heatmap", { route: r }, d), [fetchFor]);
  const show = useCallback((r: string, key = "") => move({ page: r, element: key }, "heatmap"), [move]);
  const setRoute = useCallback((r: string) => move({ page: r, element: "" }), [move]);
  // Another tenant has other busy pages, so the heatmap picks its page again.
  const setTenant = useCallback((id: string, to?: string) => move({ tenant: id, page: "", element: "" }, to), [move]);

  useEffect(() => {
    document.title = "SENDA Admin | User Behaviour";
  }, [section]);

  // The server decides who may read this. Nothing is asked for, and nothing is drawn, until it has answered.
  const [access, setAccess] = useState<{ view: boolean; heatmap: boolean; canGrant: boolean } | null>(null);
  const [accessError, setAccessError] = useState("");
  useEffect(() => {
    let alive = true;
    adminFetch("/api/analytics/admin/access/", {}, onLogout)
      .then((a) => {
        if (!alive) return;
        const d = a.data as unknown as { permissions?: Record<string, boolean>; can_grant?: boolean } | undefined;
        if (!a.success || !d) { setAccessError("Your access could not be checked. Reload the page to try again."); return; }
        setAccess({ view: !!d.permissions?.["platform.analytics.view"], heatmap: !!d.permissions?.["platform.analytics.heatmap.view"], canGrant: !!d.can_grant });
      })
      .catch(() => alive && setAccessError("Your access could not be checked. Reload the page to try again."));
    return () => { alive = false; };
  }, [adminFetch, onLogout]);
  const askAccess = useCallback((path: string, options: RequestInit) => adminFetch(path, options, onLogout) as never, [adminFetch, onLogout]);

  if (!access) return <div className="ubx-admin"><p className="ubx-note" role={accessError ? "alert" : "status"}>{accessError || "Checking your access…"}</p></div>;
  if (!access.view) {
    return (
      <div className="ubx-admin">
        <section role="alert">
          <h3 style={{ margin: "0 0 8px", fontSize: 15 }}>No access to User Behaviour</h3>
          <p className="ubx-note" style={{ margin: 0 }}>This part of SENDA Admin is open only to staff a super admin has authorized. Ask a super admin to give you access.</p>
        </section>
      </div>
    );
  }
  const sections = SECTIONS.filter(([id]) => (id !== "heatmap" || access.heatmap) && (id !== "access" || access.canGrant));
  const shown = sections.some(([id]) => id === section) ? section : "overview";

  const Screen = SCREENS[shown];
  return (
    <div className="ubx-admin">
      <div className="ubx-head" style={{ marginTop: 0 }}>
        <div className="ubx-filters">
          {shown !== "reports" && shown !== "access" && (
            <select aria-label="Period" value={range} onChange={(e) => move({ range: e.target.value, ...(e.target.value === "custom" ? { from, to } : { from: "", to: "" }) })}>
              {RANGES.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          )}
          {shown !== "reports" && shown !== "access" && range === "custom" && (
            <>
              <input type="date" aria-label="From" value={from} max={to} onChange={(e) => e.target.value && move({ from: e.target.value })} />
              <input type="date" aria-label="To" value={to} min={from} max={today()} onChange={(e) => e.target.value && move({ to: e.target.value })} />
            </>
          )}
          {shown !== "reports" && shown !== "access" && shown !== "heatmap" && (
            <select aria-label="Device" value={device} onChange={(e) => move({ device: e.target.value })}>
              {DEVICES.map(([id, name]) => <option key={id} value={id}>{id ? name : "All devices"}</option>)}
            </select>
          )}
          <TenantPicker get={get} tenant={tenant} onPick={setTenant} />
        </div>
      </div>
      <nav className="ubx-sections" aria-label="User Behaviour">
        {sections.map(([id, name]) => (
          <a
            key={id}
            href={`/admin/userbehaviour/${id}${tenant ? `?tenant=${tenant}` : ""}`}
            aria-current={id === shown ? "page" : undefined}
            onClick={(e) => {
              if (e.metaKey || e.ctrlKey || e.shiftKey) return;
              e.preventDefault();
              move({}, id);
            }}
          >
            {name}
          </a>
        ))}
      </nav>
      {shown === "heatmap" && (
        <HeatWorkspace
          period={period}
          loadPages={loadPages}
          loadHeatmap={loadHeatmap}
          route={route}
          onRoute={setRoute}
          device={device}
          onDevice={(d) => move({ device: d })}
          selected={selected}
          onSelect={(key) => move({ element: key })}
        >
          {route && <Interactions get={get} route={route} elementKey={selected} flags />}
        </HeatWorkspace>
      )}
      {shown === "tenants" && <TenantUsage get={get} tenant={tenant} onTenant={setTenant} show={show} go={(to) => move({}, to)} exportPath={pathOf} />}
      {shown === "reports" && <Reports tenant={tenant} onTenant={setTenant} />}
      {shown === "access" && <AccessPanel ask={askAccess} />}
      {Screen && <Screen get={get} show={show} />}
    </div>
  );
}
