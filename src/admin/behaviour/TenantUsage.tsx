// How each tenant uses SENDA: the list of all of them, and one in detail. Choosing a tenant here (or in the
// picker beside the period) narrows every other User Behaviour screen to it, the click heatmap included.
import { useCallback, useEffect, useRef, useState } from "react";
import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { Counts, type PageRow } from "@/components/behaviour/HeatWorkspace";
import { num, pct } from "@/components/behaviour/format";
import { saveFile, voiceAdminFetch } from "../api";
import { fmtDate, fmtDay, ToneBadge, useSettled } from "../core";
import { Loaded, Pager, seconds, Table, useLoad, type Get, type Paged } from "./parts";

interface FeatureTag { feature: string; name: string; views: number }
interface TenantRow {
  id: string; name: string; owner: string; plan: string; partner_client: boolean; status: "active" | "quiet" | "never"; members: number; people: number;
  sessions: number; active_days: number; engaged_seconds: number; page_views: number; clicks: number; rage: number; dead: number; features: FeatureTag[]; last_seen: string | null;
}
interface TenantList extends Paged<TenantRow> {
  summary: { tenants: number; active: number; quiet: number; never: number; feature_reach: { feature: string; name: string; tenants: number }[] };
}
interface FeatureUse { feature: string; name: string; access: "on" | "some" | "off" | "soon"; may_open: number; people: number; views: number; clicks: number; actions: number; last: string | null; used: boolean }
interface Person { id: number; name: string; email: string; role: string; status: string; sessions: number; engaged_seconds: number; page_views: number; clicks: number; most_used: string; last_seen: string | null }
interface Point { at: string; page_views: number; clicks: number }
interface Profile {
  from: string; to: string;
  tenant: { id: string; name: string; created_at: string; is_active: boolean; partner_client: boolean; owner: string; plan: string; call_center_plan: string; members: number; last_seen: string | null };
  totals: { people: number; sessions: number; active_days: number; days: number; engaged_seconds: number; page_views: number; clicks: number; rage: number; dead: number };
  trend: { points: Point[] };
  features: FeatureUse[];
  plan_features: { key: string; name: string; enabled: boolean; source: string }[];
  results: { sms_sent: number; sms_failed: number; whatsapp_sent: number; whatsapp_failed: number; contacts_added: number; payments: number; paid: string };
  people: Person[];
  pages: PageRow[];
}
interface CallTotals { inbound_calls: number; outbound_calls: number; answered: number; missed: number; connected_minutes: number }

const STATUS = {
  active: ["green", "Active", "Opened SENDA in this period"],
  quiet: ["amber", "Quiet", "Opened SENDA before, but not in this period"],
  never: ["grey", "No visit", "Nobody from this tenant was recorded in SENDA. It can still be sending through the API."],
} as const;
const ROLES: Record<string, string> = { owner: "Owner", admin: "Admin", supervisor: "Supervisor", agent: "Agent" };
const SOURCES: Record<string, string> = { override: "set by SENDA staff", plan: "from the plan", default: "standard", off: "not in the plan" };
const some = (n: number, one: string, many: string) => `${num(n)} ${n === 1 ? one : many}`;
const Flag = ({ n, tone }: { n: number; tone: string }) => <span data-tone={n ? tone : undefined}>{num(n)}</span>;

export function TrendChart({ points }: { points: Point[] }) {
  return (
    <div className="ubx-chart">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={points} margin={{ left: -16, right: 8, top: 8 }}>
          <CartesianGrid vertical={false} stroke="#e2e8f0" />
          <XAxis dataKey="at" tick={{ fontSize: 12 }} tickLine={false} minTickGap={24} tickFormatter={(v: string) => (v.length === 10 ? `${v.slice(8)}/${v.slice(5, 7)}` : v)} />
          <YAxis allowDecimals={false} tick={{ fontSize: 12 }} tickLine={false} axisLine={false} />
          <Tooltip />
          <Legend iconSize={10} wrapperStyle={{ fontSize: 12 }} />
          <Bar dataKey="page_views" name="Page views" fill="#93b4ea" isAnimationActive={false} maxBarSize={28} />
          <Line dataKey="clicks" name="Clicks" stroke="#0A5CDB" strokeWidth={2} dot={points.length < 3} isAnimationActive={false} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ── The picker beside the period ────────────────────────────────────────────
const names = new Map<string, string>();

export function TenantPicker({ get, tenant, onPick }: { get: Get; tenant: string; onPick: (id: string) => void }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [found, setFound] = useState<TenantRow[] | null>(null);
  const [at, setAt] = useState(0);
  const [name, setName] = useState(names.get(tenant) ?? "");
  const search = useSettled(text, 250);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setName(names.get(tenant) ?? "");
    if (!tenant || names.has(tenant)) return;
    let live = true; // opened from a link: only the id is known
    get<{ scope?: { name: string } }>("live").then((d) => {
      if (d.scope) names.set(tenant, d.scope.name);
      if (live) setName(d.scope?.name ?? "");
    }).catch(() => live && setName("Unknown tenant"));
    return () => {
      live = false;
    };
  }, [get, tenant]);

  useEffect(() => {
    if (!open) return;
    let live = true;
    get<TenantList>("tenants", { search, page_size: 8 }).then((d) => live && (setFound(d.results), setAt(0))).catch(() => live && setFound([]));
    return () => {
      live = false;
    };
  }, [get, open, search]);

  if (tenant) {
    return (
      <span className="ubx-tenant">
        <span>Tenant: <b>{name || "…"}</b></span>
        <button type="button" aria-label="Show all tenants" title="Show all tenants" onClick={() => onPick("")}>×</button>
      </span>
    );
  }
  const pick = (t: TenantRow) => {
    names.set(t.id, t.name);
    setOpen(false);
    setText("");
    onPick(t.id);
  };
  return (
    <div className="ubx-picker" ref={box} onBlur={(e) => !box.current?.contains(e.relatedTarget as Node) && setOpen(false)}>
      <input
        type="search" role="combobox" aria-label="Tenant" aria-expanded={open} aria-controls="ubx-tenants" aria-autocomplete="list"
        aria-activedescendant={open && found?.[at] ? `ubx-tenant-${at}` : undefined}
        placeholder="All tenants" value={text} autoComplete="off"
        onFocus={() => setOpen(true)}
        onChange={(e) => (setText(e.target.value), setOpen(true))}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          else if (e.key === "Enter" && open && found?.[at]) pick(found[at]);
          else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found?.length) {
            e.preventDefault();
            setOpen(true);
            setAt((n) => (n + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length);
          }
        }}
      />
      {open && (
        <ul id="ubx-tenants" role="listbox" aria-label="Tenants">
          {found === null && <li className="ubx-dim">Loading…</li>}
          {found?.length === 0 && <li className="ubx-dim">No tenant found.</li>}
          {found?.map((t, i) => (
            // The press would take the focus away and close the list before the click arrives.
            <li key={t.id} id={`ubx-tenant-${i}`} role="option" aria-selected={i === at} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(t)}>
              <span>{t.name}</span>
              <small>{t.sessions ? some(t.sessions, "session", "sessions") : STATUS[t.status][1]}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Every tenant ────────────────────────────────────────────────────────────
interface Filters { search: string; status: string; feature: string; sort: string; page: number }
interface Props {
  get: Get;
  tenant: string;
  onTenant: (id: string, section?: string) => void;
  show: (route: string) => void;
  /** Opens another section for the same tenant. */
  go: (section: string) => void;
  exportPath: (what: string, params: Record<string, string>) => string;
}

export default function TenantUsage(props: Props) {
  // Kept here, so coming back from a tenant finds the list as it was left.
  const [filters, setFilters] = useState<Filters>({ search: "", status: "", feature: "", sort: "sessions", page: 1 });
  return props.tenant ? <OneTenant key={props.tenant} {...props} /> : <AllTenants {...props} filters={filters} setFilters={setFilters} />;
}

function AllTenants({ get, onTenant, exportPath, filters, setFilters }: Props & { filters: Filters; setFilters: (f: Filters) => void }) {
  const { status, feature, sort, page } = filters;
  const search = useSettled(filters.search);
  const list = useLoad(useCallback(() => get<TenantList>("tenants", { search, status, feature, sort, page, page_size: 25 }), [get, search, status, feature, sort, page]));
  const [saving, setSaving] = useState("");
  const set = (change: Partial<Filters>) => setFilters({ ...filters, page: 1, ...change });
  const open = (t: TenantRow) => {
    names.set(t.id, t.name);
    onTenant(t.id);
  };
  const download = () => {
    setSaving("Preparing the file…");
    saveFile(exportPath("tenants", { search, status, feature, sort, export: "csv" }), "tenant-usage.csv").then(() => setSaving("")).catch((e: Error) => setSaving(e.message));
  };
  return (
    <Loaded of={list}>
      {({ summary: s, results, count, page_size }) => (
        <>
          <Counts items={[["Tenants", s.tenants], ["Active in this period", s.active], ["Quiet in this period", s.quiet], ["No visit recorded", s.never]]} />
          <div className="ubx-head">
            <span className="ubx-filters">
              <input type="search" aria-label="Find a tenant" placeholder="Tenant, or a person's name or email" value={filters.search} onChange={(e) => set({ search: e.target.value })} style={{ width: 260 }} />
              <select aria-label="Status" value={status} onChange={(e) => set({ status: e.target.value })}>
                <option value="">Every status</option><option value="active">Active</option><option value="quiet">Quiet</option><option value="never">No visit recorded</option>
              </select>
              <select aria-label="Feature used" value={feature} onChange={(e) => set({ feature: e.target.value })}>
                <option value="">Every feature</option>
                {s.feature_reach.map((f) => <option key={f.feature} value={f.feature}>Used {f.name}</option>)}
                {feature && !s.feature_reach.some((f) => f.feature === feature) && <option value={feature}>Used {feature}</option>}
              </select>
              <select aria-label="Sort by" value={sort} onChange={(e) => set({ sort: e.target.value })}>
                <option value="sessions">Most sessions</option><option value="engaged">Most time</option><option value="people">Most people</option><option value="views">Most page views</option>
                <option value="clicks">Most clicks</option><option value="features">Most features used</option><option value="trouble">Most rage and dead clicks</option>
                <option value="last_seen">Seen last</option><option value="name">Name</option>
              </select>
            </span>
            <span className="ubx-filters">
              {saving && <span className="ubx-dim" role="status">{saving}</span>}
              <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={download}>Export CSV</button>
            </span>
          </div>
          <Table
            rows={results}
            empty="No tenant matches these filters."
            onRow={open}
            columns={[
              ["Tenant", (t) => t.name, (t) => [t.owner, t.plan, t.partner_client && "Partner client"].filter(Boolean).join(" · ")],
              ["Last seen", (t) => <><ToneBadge tone={STATUS[t.status][0]} title={STATUS[t.status][2]}>{STATUS[t.status][1]}</ToneBadge>{t.last_seen && <small title={fmtDate(t.last_seen)}>{fmtDay(t.last_seen)}</small>}</>],
              ["People", (t) => `${num(t.people)} of ${num(t.members)}`, "n"],
              ["Sessions", (t) => num(t.sessions), "n"],
              ["Days", (t) => num(t.active_days), "n"],
              ["Time", (t) => (t.engaged_seconds ? seconds(t.engaged_seconds) : "–"), "n"],
              ["Views", (t) => num(t.page_views), "n"],
              ["Clicks", (t) => num(t.clicks), "n"],
              ["Rage / dead", (t) => <><Flag n={t.rage} tone="rage" /> / <Flag n={t.dead} tone="dead" /></>, "n"],
              ["Features used", (t) => (t.features.length ? <>{t.features.slice(0, 3).map((f) => f.name).join(", ")}{t.features.length > 3 && <span className="ubx-dim" title={t.features.slice(3).map((f) => f.name).join(", ")}> +{t.features.length - 3}</span>}</> : "–")],
            ]}
          />
          <Pager page={page} size={page_size} count={count} onPage={(p) => set({ page: p })} />
          {s.feature_reach.length > 0 && (
            <>
              <h3>Features, by how many active tenants used them</h3>
              <ul className="ubx-steps ubx-reach">
                {s.feature_reach.map((f) => (
                  <li key={f.feature}>
                    <button type="button" className="ubx-link" style={{ padding: 0, textAlign: "left" }} onClick={() => set({ feature: f.feature })}>{f.name}</button>
                    <span>{some(f.tenants, "tenant", "tenants")}, {pct(f.tenants, s.active)}</span>
                    <i style={{ "--part": pct(f.tenants, s.active) } as React.CSSProperties} />
                  </li>
                ))}
              </ul>
            </>
          )}
          <p className="ubx-dim">Counts the website and the phone apps. Sending through the API needs no visit, so it does not show in this list; open a tenant to see what it sent.</p>
        </>
      )}
    </Loaded>
  );
}

// ── One tenant ──────────────────────────────────────────────────────────────
/** From the voice server. It is a separate service: when it fails, the page stays, and nobody is signed out. */
function useCalls(tenant: string, from: string, to: string) {
  return useLoad(
    useCallback(async () => {
      const q = new URLSearchParams({ range: "custom", date_from: from, date_to: to, tenant });
      const answer = await voiceAdminFetch(`/voice/admin/voice-usage/?${q}`, {});
      if (!answer.success) throw new Error("The call center did not answer.");
      return answer.data.totals as CallTotals;
    }, [tenant, from, to]),
  );
}

function Results({ of: d }: { of: Profile }) {
  const calls = useCalls(d.tenant.id, d.from, d.to);
  const r = d.results;
  const c = calls.data;
  const call = (n?: number) => (calls.error ? "–" : c ? num(n) : "…");
  return (
    <>
      <Counts
        items={[
          ["SMS sent", r.sms_sent], ["SMS failed", r.sms_failed], ["WhatsApp sent", r.whatsapp_sent], ["Contacts added", r.contacts_added],
          ["Calls in", call(c?.inbound_calls)], ["Calls out", call(c?.outbound_calls)], ["Calls answered", call(c?.answered)], ["Paid", `TZS ${num(Math.round(Number(r.paid)))}`],
        ]}
      />
      <p className="ubx-dim">Counted from the messages, calls and payments themselves, the API included.
        {calls.error && <> The call numbers could not be loaded. <button type="button" className="ubx-link" onClick={calls.retry}>Try again</button></>}
      </p>
    </>
  );
}

function Access({ f, members }: { f: FeatureUse; members: number }) {
  if (f.access === "some") return <ToneBadge tone="blue">{`${num(f.may_open)} of ${num(members)}`}</ToneBadge>;
  if (f.access === "soon") return <ToneBadge tone="amber" title="Locked as Coming Soon for everyone">Coming soon</ToneBadge>;
  return <ToneBadge tone={f.access === "on" ? "green" : "grey"}>{f.access === "on" ? "On" : "Off"}</ToneBadge>;
}

function OneTenant({ get, onTenant, show, go }: Props) {
  const data = useLoad(useCallback(() => get<Profile>("tenant"), [get]));
  return (
    <Loaded of={data}>
      {(d) => {
        const { tenant: t, totals: n } = d;
        const open = d.features.filter((f) => f.access === "on" || f.access === "some");
        const unused = open.filter((f) => !f.used);
        return (
          <>
            <div className="ubx-head" style={{ marginTop: 0, alignItems: "flex-start" }}>
              <div style={{ minWidth: 0 }}>
                <button type="button" className="ubx-link" style={{ padding: 0 }} onClick={() => onTenant("")}>All tenants</button>
                <h2 className="ubx-name">{t.name}{!t.is_active && <ToneBadge tone="red">Switched off</ToneBadge>}{t.partner_client && <ToneBadge tone="blue">Partner client</ToneBadge>}</h2>
                <p className="ubx-dim" style={{ margin: 0 }}>
                  {[t.owner && `Owner: ${t.owner}`, t.plan && `Plan: ${t.plan}`, t.call_center_plan && `Call center plan: ${t.call_center_plan}`, `Customer since ${fmtDay(t.created_at)}`, t.last_seen ? `Last seen ${fmtDate(t.last_seen)}` : "No visit recorded"].filter(Boolean).join(" · ")}
                </p>
              </div>
              <span className="ubx-filters">
                <button type="button" className="senda-btn senda-btn-sm senda-btn-primary" disabled={!n.clicks} onClick={() => go("heatmap")}>Click heatmap</button>
                <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => go("journeys")}>Journeys</button>
                <button type="button" className="senda-btn senda-btn-ghost senda-btn-sm" onClick={() => go("events")}>Every click</button>
              </span>
            </div>
            <Counts
              items={[
                ["People who used it", `${num(n.people)} of ${num(t.members)}`], ["Days active", `${num(n.active_days)} of ${num(n.days)}`], ["Sessions", n.sessions], ["Engaged time", seconds(n.engaged_seconds)],
                ["Page views", n.page_views], ["Clicks", n.clicks], ["Rage clicks", n.rage, "rage"], ["Potential dead clicks", n.dead, "dead"],
              ]}
            />
            {n.sessions + n.page_views === 0 && <p className="ubx-note" style={{ marginTop: 12 }}>Nobody from this tenant opened SENDA in this period. What was sent and paid is still counted below.</p>}
            <h3>What they got done</h3>
            <Results of={d} />
            <h3>Features: access and use</h3>
            <Table
              rows={d.features}
              columns={[
                ["Feature", (f) => f.name],
                ["Access", (f) => <Access f={f} members={t.members} />],
                ["Use", (f) => (f.used ? <ToneBadge tone="green">Used</ToneBadge> : <span className="ubx-dim">{open.includes(f) ? "Not used" : "–"}</span>)],
                ["People", (f) => num(f.people), "n"], ["Page views", (f) => num(f.views), "n"], ["Clicks", (f) => num(f.clicks), "n"],
                ["Completed actions", (f) => num(f.actions), "n"], ["Last opened", (f) => (f.last ? fmtDate(f.last) : "–"), "n"],
              ]}
            />
            <p className="ubx-dim">
              "2 of 3" means that two of three members may open it. They have access to {num(open.length)} of {num(d.features.length)} features and used {num(open.length - unused.length)} of those.
              {unused.length > 0 && <> Not used in this period: {unused.map((f) => f.name).join(", ")}.</>}
            </p>
            <h3>Page views and clicks</h3>
            <TrendChart points={d.trend.points} />
            <h3>Where they go and click</h3>
            <Table
              rows={d.pages}
              onRow={(p) => show(p.route)}
              columns={[
                ["Page (opens its heatmap)", (p) => p.name, (p) => p.route], ["Views", (p) => num(p.views), "n"], ["Visitors", (p) => num(p.visitors), "n"], ["Clicks", (p) => num(p.clicks), "n"],
                ["Rage / dead", (p) => <><Flag n={p.rage} tone="rage" /> / <Flag n={p.dead} tone="dead" /></>, "n"],
              ]}
            />
            <h3>People</h3>
            <Table
              rows={d.people}
              empty="This tenant has no members."
              columns={[
                ["Person", (p) => p.name, (p) => (p.email !== p.name ? p.email : "")],
                ["Role", (p) => (p.status === "left" ? <span className="ubx-dim">No longer a member</span> : <>{ROLES[p.role] ?? p.role}{p.status !== "active" && <small>{p.status === "pending" ? "Invited" : "Suspended"}</small>}</>)],
                ["Sessions", (p) => num(p.sessions), "n"], ["Time", (p) => (p.engaged_seconds ? seconds(p.engaged_seconds) : "–"), "n"],
                ["Views", (p) => num(p.page_views), "n"], ["Clicks", (p) => num(p.clicks), "n"],
                ["Uses most", (p) => p.most_used || "–"], ["Last seen", (p) => (p.last_seen ? fmtDate(p.last_seen) : "–"), "n"],
              ]}
            />
            <h3>Plan switches</h3>
            <p className="ubx-dim">Set under Customers, Customer Accounts. The table above shows what people can really open: messaging and calls are opened by a switch on the person, so the two can differ.</p>
            <ul className="ubx-flags">
              {d.plan_features.map((f) => <li key={f.key}><ToneBadge tone={f.enabled ? "green" : "grey"}>{f.enabled ? "On" : "Off"}</ToneBadge> {f.name} <span className="ubx-dim">{SOURCES[f.source] ?? f.source}</span></li>)}
            </ul>
          </>
        );
      }}
    </Loaded>
  );
}
