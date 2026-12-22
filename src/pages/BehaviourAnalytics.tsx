import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Activity,
  Users,
  MousePointerClick,
  Gauge,
  Clock,
  Eye,
  Layers,
  AlertTriangle,
  RefreshCw,
  Loader2,
  Download,
  Calendar,
  ShieldAlert,
} from "lucide-react";
import {
  Chart as ChartJS,
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  Filler,
} from "chart.js";
import { Line, Bar, Doughnut } from "react-chartjs-2";

import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import HeatmapReplay from "@/components/analytics/HeatmapReplay";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { canManageUsers } from "@/utils/roleUtils";
import { appLanguage, appLocale } from "@/utils/appLocale";
import { buildApiUrl } from "@/config/api";
import { downloadCsv } from "@/lib/analyticsApi";
import {
  loadBehaviour,
  loadLive,
  loadUsersTable,
  usersCsvPath,
  secondsToHuman,
  type BehaviourData,
  type LiveData,
  type RangeKey,
  type SessionRow,
} from "@/lib/behaviourApi";

ChartJS.register(
  CategoryScale,
  LinearScale,
  PointElement,
  LineElement,
  BarElement,
  Title,
  Tooltip,
  Legend,
  ArcElement,
  Filler
);

const tx = (en: string, sw: string) => (appLanguage() === "sw" ? sw : en);
const nf = (n: number) => (n ?? 0).toLocaleString(appLocale());

const FEATURE_LABELS: Record<string, [string, string]> = {
  sms: ["SMS", "SMS"],
  whatsapp: ["WhatsApp", "WhatsApp"],
  ai_copilot: ["AI Copilot", "AI Copilot"],
  callcenter: ["Call Center", "Kituo cha Simu"],
  ivr: ["IVR", "IVR"],
  contacts: ["Contacts", "Anwani"],
  campaigns: ["Campaigns", "Kampeni"],
  analytics: ["Analytics", "Takwimu"],
  settings: ["Settings", "Mipangilio"],
  billing: ["Billing", "Malipo"],
  team: ["Team", "Timu"],
  dashboard: ["Dashboard", "Dashibodi"],
  inbox: ["Inbox", "Kikasha"],
  account: ["Account", "Akaunti"],
  templates: ["Templates", "Violezo"],
  notifications: ["Notifications", "Arifa"],
  integrations: ["Integrations & API", "Muunganisho & API"],
  partner: ["Partners", "Washirika"],
  website: ["Website", "Tovuti"],
  auth: ["Sign-in", "Kuingia"],
  admin: ["Admin", "Msimamizi"],
  other: ["Other", "Nyingine"],
};
const featureLabel = (f: string) => {
  const pair = FEATURE_LABELS[f];
  return pair ? tx(pair[0], pair[1]) : f;
};

const CHART_COLORS = [
  "hsl(221 83% 53%)",
  "hsl(142 71% 45%)",
  "hsl(43 96% 56%)",
  "hsl(0 72% 51%)",
  "hsl(262 83% 58%)",
  "hsl(199 89% 48%)",
  "hsl(24 95% 53%)",
  "hsl(330 81% 60%)",
];

// --------------------------------------------------------------------------
// Small presentational helpers
// --------------------------------------------------------------------------
function Kpi({ icon: Icon, label, value, hint }: { icon: React.ComponentType<{ className?: string }>; label: string; value: string; hint?: string }) {
  return (
    <Card className="glass border-0">
      <CardContent className="p-3 sm:p-4">
        <div className="flex items-center gap-2 text-text-subtle mb-1">
          <Icon className="w-4 h-4" />
          <span className="text-[11px] sm:text-xs">{label}</span>
        </div>
        <div className="text-lg sm:text-2xl font-bold text-foreground">{value}</div>
        {hint ? <div className="text-[11px] text-text-subtle mt-0.5">{hint}</div> : null}
      </CardContent>
    </Card>
  );
}

function SimpleTable({ head, rows, empty }: { head: string[]; rows: (string | number)[][]; empty: string }) {
  if (!rows.length) return <div className="text-sm text-text-subtle py-6 text-center">{empty}</div>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-xs sm:text-sm">
        <thead>
          <tr className="text-left text-text-subtle border-b border-border-subtle">
            {head.map((h) => (
              <th key={h} className="py-2 pr-3 font-medium whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-b border-border-subtle/50">
              {r.map((c, j) => (
                <td key={j} className="py-1.5 pr-3 whitespace-nowrap">{typeof c === "number" ? nf(c) : c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const chartOpts = {
  responsive: true,
  maintainAspectRatio: false,
  plugins: { legend: { display: true, labels: { boxWidth: 12, font: { size: 11 } } } },
  scales: { y: { beginAtZero: true, ticks: { font: { size: 10 } } }, x: { ticks: { font: { size: 10 } } } },
};

// --------------------------------------------------------------------------
// Page
// --------------------------------------------------------------------------
export default function BehaviourAnalytics() {
  const { user } = useAuth();
  const isAdmin = useMemo(() => canManageUsers(user), [user]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [range, setRange] = useState<RangeKey>("30d");
  const [data, setData] = useState<BehaviourData | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("overview");

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const d = await loadBehaviour(range, false);
      setData(d);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    if (isAdmin) void refresh();
  }, [isAdmin, refresh]);

  if (!isAdmin) {
    return (
      <div className="flex h-screen bg-background">
        <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <div className="flex-1 flex flex-col h-screen">
          <AppHeader onMenuClick={() => setSidebarOpen(true)} />
          <div className="flex-1 flex items-center justify-center p-6">
            <Card className="glass border-0 max-w-md">
              <CardContent className="p-8 text-center">
                <ShieldAlert className="w-10 h-10 mx-auto mb-3 text-amber-500" />
                <h2 className="text-lg font-semibold mb-1">{tx("Admins only", "Wasimamizi pekee")}</h2>
                <p className="text-sm text-text-subtle">
                  {tx(
                    "User-behaviour analytics are available to organization owners and admins.",
                    "Takwimu za tabia za watumiaji zinapatikana kwa wamiliki na wasimamizi wa shirika."
                  )}
                </p>
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col h-screen">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <div className="flex-1 overflow-y-auto">
          <div className="p-2 sm:p-3 lg:p-4 xl:p-6">
            <div className="max-w-[1600px] mx-auto">
              {/* Header */}
              <div className="flex flex-col lg:flex-row lg:items-center justify-between mb-4 gap-3">
                <div>
                  <h1 className="font-heading text-lg sm:text-xl lg:text-2xl font-bold flex items-center gap-2">
                    <Activity className="w-5 h-5 text-primary" />
                    {tx("Analytics & User Behaviour", "Takwimu & Tabia za Watumiaji")}
                  </h1>
                  <p className="text-xs sm:text-sm text-text-subtle">
                    {tx(
                      "How your team and customers actually use SENDA.",
                      "Jinsi timu na wateja wako wanavyotumia SENDA."
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Select value={range} onValueChange={(v) => setRange(v as RangeKey)}>
                    <SelectTrigger className="w-32 glass-subtle border-0 text-xs h-8">
                      <Calendar className="w-3 h-3 mr-1" />
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="glass">
                      <SelectItem value="24h">{tx("Last 24h", "Saa 24")}</SelectItem>
                      <SelectItem value="7d">{tx("Last 7 days", "Siku 7")}</SelectItem>
                      <SelectItem value="30d">{tx("Last 30 days", "Siku 30")}</SelectItem>
                      <SelectItem value="90d">{tx("Last 90 days", "Siku 90")}</SelectItem>
                      <SelectItem value="1y">{tx("Last year", "Mwaka 1")}</SelectItem>
                    </SelectContent>
                  </Select>
                  <Button variant="outline" size="sm" className="h-8" onClick={() => void refresh()} disabled={loading}>
                    {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
                  </Button>
                </div>
              </div>

              {data?.failed?.length ? (
                <div className="mb-3 text-[11px] text-amber-600 flex items-center gap-1">
                  <AlertTriangle className="w-3 h-3" />
                  {tx("Some sections could not load:", "Baadhi ya sehemu hazikupakia:")} {data.failed.join(", ")}
                </div>
              ) : null}

              <Tabs value={tab} onValueChange={setTab}>
                <TabsList className="flex flex-wrap h-auto gap-1 bg-transparent p-0 mb-3">
                  {[
                    ["overview", tx("Overview", "Muhtasari")],
                    ["features", tx("Features", "Vipengele")],
                    ["behaviour", tx("Behaviour", "Tabia")],
                    ["heatmap", tx("Heatmap", "Ramani-joto")],
                    ["devices", tx("Devices", "Vifaa")],
                    ["performance", tx("Performance", "Utendaji")],
                    ["users", tx("Users", "Watumiaji")],
                    ["live", tx("Live", "Moja kwa moja")],
                  ].map(([v, label]) => (
                    <TabsTrigger key={v} value={v} className="text-xs data-[state=active]:bg-primary/10">
                      {label}
                    </TabsTrigger>
                  ))}
                </TabsList>

                <TabsContent value="overview">
                  <OverviewTab data={data} loading={loading} />
                </TabsContent>
                <TabsContent value="features">
                  <FeaturesTab data={data} />
                </TabsContent>
                <TabsContent value="behaviour">
                  <BehaviourTab data={data} />
                </TabsContent>
                <TabsContent value="heatmap">
                  {tab === "heatmap" ? <HeatmapReplay range={range} /> : null}
                </TabsContent>
                <TabsContent value="devices">
                  <DevicesTab data={data} />
                </TabsContent>
                <TabsContent value="performance">
                  <PerformanceTab data={data} />
                </TabsContent>
                <TabsContent value="users">
                  <UsersTab range={range} />
                </TabsContent>
                <TabsContent value="live">
                  <LiveTab active={tab === "live"} />
                </TabsContent>
              </Tabs>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// --------------------------------------------------------------------------
// Tabs
// --------------------------------------------------------------------------
function OverviewTab({ data, loading }: { data: BehaviourData | null; loading: boolean }) {
  const o = data?.overview;
  if (loading && !o) return <Loading />;
  if (!o) return <Empty />;
  const dwm = o.dau_wau_mau || { dau: 0, wau: 0, mau: 0 };
  const series = data?.active?.series || [];
  const lineData = {
    labels: series.map((p) => p.date?.slice(5) || ""),
    datasets: [
      {
        label: tx("Active users", "Watumiaji hai"),
        data: series.map((p) => p.active_users),
        borderColor: CHART_COLORS[0],
        backgroundColor: "hsl(221 83% 53% / 0.15)",
        fill: true,
        tension: 0.35,
      },
      {
        label: tx("Sessions", "Vipindi"),
        data: series.map((p) => p.sessions),
        borderColor: CHART_COLORS[1],
        backgroundColor: "transparent",
        tension: 0.35,
      },
    ],
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 sm:gap-3">
        <Kpi icon={Activity} label={tx("Active now", "Hai sasa")} value={nf(o.active_users_now)} />
        <Kpi icon={Users} label={tx("Total users", "Jumla ya watumiaji")} value={nf(o.total_users)} />
        <Kpi icon={Users} label={tx("New users", "Watumiaji wapya")} value={nf(o.new_users)} />
        <Kpi icon={RefreshCw} label={tx("Returning", "Warudiao")} value={nf(o.returning_users)} />
        <Kpi icon={Layers} label={tx("Sessions", "Vipindi")} value={nf(o.total_sessions)} />
        <Kpi icon={Clock} label={tx("Avg active time", "Wastani wa muda hai")} value={secondsToHuman(o.avg_active_seconds)} />
        <Kpi icon={Eye} label={tx("Page views", "Mionekano ya kurasa")} value={nf(o.total_page_views)} />
        <Kpi icon={Layers} label={tx("Most-used feature", "Kipengele kinachotumika zaidi")} value={featureLabel(o.most_used_feature || "-")} />
        <Kpi icon={Gauge} label={tx("Feature adoption", "Matumizi ya vipengele")} value={`${Math.round((o.feature_adoption || 0) * 100)}%`} />
        <Kpi icon={AlertTriangle} label={tx("Failed interactions", "Mwingiliano uliokwama")} value={nf(o.failed_interactions)} />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
        <Card className="glass border-0 lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{tx("Active users & sessions", "Watumiaji hai & vipindi")}</CardTitle>
          </CardHeader>
          <CardContent className="h-64">
            {series.length ? <Line data={lineData} options={chartOpts} /> : <Empty />}
          </CardContent>
        </Card>
        <Card className="glass border-0">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm">{tx("Active users", "Watumiaji hai")} (DAU / WAU / MAU)</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-2">
            <StatLine label={tx("Daily (DAU)", "Kila siku")} value={dwm.dau} />
            <StatLine label={tx("Weekly (WAU)", "Kila wiki")} value={dwm.wau} />
            <StatLine label={tx("Monthly (MAU)", "Kila mwezi")} value={dwm.mau} />
            <div className="pt-2 text-[11px] text-text-subtle">
              {tx("Unique visitors", "Wageni wa kipekee")}: {nf(o.unique_visitors)}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function StatLine({ label, value }: { label: string; value: number }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-text-subtle">{label}</span>
      <span className="text-lg font-semibold">{nf(value)}</span>
    </div>
  );
}

function FeaturesTab({ data }: { data: BehaviourData | null }) {
  const feats = data?.features;
  if (!feats) return <Empty />;
  const top = [...feats].sort((a, b) => b.total_actions - a.total_actions);
  const barData = {
    labels: top.map((f) => featureLabel(f.feature)),
    datasets: [
      {
        label: tx("Actions", "Vitendo"),
        data: top.map((f) => f.total_actions),
        backgroundColor: CHART_COLORS[0],
      },
      {
        label: tx("Unique users", "Watumiaji wa kipekee"),
        data: top.map((f) => f.unique_users),
        backgroundColor: CHART_COLORS[1],
      },
    ],
  };
  return (
    <div className="space-y-4">
      <Card className="glass border-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm">{tx("Feature usage", "Matumizi ya vipengele")}</CardTitle>
        </CardHeader>
        <CardContent className="h-72">{top.length ? <Bar data={barData} options={chartOpts} /> : <Empty />}</CardContent>
      </Card>
      <Card className="glass border-0">
        <CardContent className="p-3">
          <SimpleTable
            head={[
              tx("Feature", "Kipengele"),
              tx("Users", "Watumiaji"),
              tx("Visits", "Ziara"),
              tx("Actions", "Vitendo"),
              tx("Avg time", "Wastani"),
            ]}
            rows={top.map((f) => [
              featureLabel(f.feature),
              f.unique_users,
              f.total_visits,
              f.total_actions,
              secondsToHuman(f.avg_active_seconds),
            ])}
            empty={tx("No feature usage yet.", "Hakuna matumizi bado.")}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function BehaviourTab({ data }: { data: BehaviourData | null }) {
  const pages = data?.pages;
  const clicks = data?.clicks;
  const friction = data?.friction;
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
      <Card className="glass border-0">
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tx("Popular pages", "Kurasa maarufu")}</CardTitle></CardHeader>
        <CardContent className="p-3">
          <SimpleTable
            head={[tx("Page", "Ukurasa"), tx("Views", "Mionekano"), tx("Users", "Watumiaji")]}
            rows={(pages?.popular_pages || []).map((p) => [p.path, p.views, p.unique_users])}
            empty={tx("No page views yet.", "Hakuna mionekano bado.")}
          />
        </CardContent>
      </Card>
      <Card className="glass border-0">
        <CardHeader className="pb-2"><CardTitle className="text-sm flex items-center gap-1"><MousePointerClick className="w-4 h-4" />{tx("Top clicks", "Mibonyezo ya juu")}</CardTitle></CardHeader>
        <CardContent className="p-3">
          <SimpleTable
            head={[tx("Element", "Kipengele"), tx("Page", "Ukurasa"), tx("Clicks", "Mibonyezo")]}
            rows={(clicks || []).map((c) => [c.label, c.path, c.clicks])}
            empty={tx("No clicks recorded yet.", "Hakuna mibonyezo bado.")}
          />
        </CardContent>
      </Card>
      <Card className="glass border-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            {tx("Friction", "Vikwazo")}
            <Badge variant="outline" className="text-[10px]">{tx("Rage", "Hasira")}: {nf(friction?.rage_total || 0)}</Badge>
            <Badge variant="outline" className="text-[10px]">{tx("Dead", "Mfu")}: {nf(friction?.dead_total || 0)}</Badge>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3">
          <SimpleTable
            head={[tx("Rage-clicked", "Zilizobonyezwa kwa hasira"), tx("Page", "Ukurasa"), tx("Count", "Idadi")]}
            rows={(friction?.rage_clicks || []).map((c) => [c.label, c.path, c.count])}
            empty={tx("No rage clicks — good!", "Hakuna mibonyezo ya hasira — vizuri!")}
          />
        </CardContent>
      </Card>
      <Card className="glass border-0">
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tx("Abandoned workflows", "Mtiririko ulioachwa")}</CardTitle></CardHeader>
        <CardContent className="p-3">
          <SimpleTable
            head={[tx("Feature", "Kipengele"), tx("Entered", "Waliingia"), tx("Abandoned", "Walioacha"), "%"]}
            rows={(friction?.abandoned_workflows || []).map((a) => [
              featureLabel(a.feature),
              a.entered,
              a.abandoned,
              `${Math.round(a.abandon_rate * 100)}%`,
            ])}
            empty={tx("Nothing abandoned.", "Hakuna kilichoachwa.")}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function DevicesTab({ data }: { data: BehaviourData | null }) {
  const d = data?.devices;
  if (!d) return <Empty />;
  const doughnut = (rows: { key: string; sessions: number }[]) => ({
    labels: rows.map((r) => r.key || "unknown"),
    datasets: [{ data: rows.map((r) => r.sessions), backgroundColor: CHART_COLORS }],
  });
  const doughnutOpts = { responsive: true, maintainAspectRatio: false, plugins: { legend: { position: "bottom" as const, labels: { font: { size: 10 }, boxWidth: 10 } } } };
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
      <DonutCard title={tx("Platform", "Jukwaa")} rows={d.platform} make={doughnut} opts={doughnutOpts} />
      <DonutCard title={tx("Device type", "Aina ya kifaa")} rows={d.device_category} make={doughnut} opts={doughnutOpts} />
      <DonutCard title={tx("Operating system", "Mfumo wa uendeshaji")} rows={d.os} make={doughnut} opts={doughnutOpts} />
      <DonutCard title={tx("Browser", "Kivinjari")} rows={d.browser} make={doughnut} opts={doughnutOpts} />
      <DonutCard title={tx("Screen size", "Ukubwa wa skrini")} rows={d.screen_sizes} make={doughnut} opts={doughnutOpts} />
    </div>
  );
}

function DonutCard({
  title,
  rows,
  make,
  opts,
}: {
  title: string;
  rows: { key: string; sessions: number }[];
  make: (r: { key: string; sessions: number }[]) => { labels: string[]; datasets: { data: number[]; backgroundColor: string[] }[] };
  opts: object;
}) {
  const has = rows && rows.some((r) => r.sessions > 0);
  return (
    <Card className="glass border-0">
      <CardHeader className="pb-2"><CardTitle className="text-sm">{title}</CardTitle></CardHeader>
      <CardContent className="h-56">{has ? <Doughnut data={make(rows)} options={opts} /> : <Empty />}</CardContent>
    </Card>
  );
}

function PerformanceTab({ data }: { data: BehaviourData | null }) {
  const p = data?.performance;
  if (!p) return <Empty />;
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Kpi icon={Gauge} label={tx("API calls", "Miito ya API")} value={nf(p.api_total)} />
        <Kpi icon={AlertTriangle} label={tx("API failures", "Kushindwa kwa API")} value={nf(p.api_failed)} />
        <Kpi icon={Gauge} label={tx("API error rate", "Kiwango cha makosa")} value={`${Math.round((p.api_error_rate || 0) * 100)}%`} />
        <Kpi icon={AlertTriangle} label={tx("JS errors", "Makosa ya JS")} value={nf(p.errors_total)} />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
        <Card className="glass border-0">
          <CardHeader className="pb-2"><CardTitle className="text-sm">{tx("Slowest pages", "Kurasa za polepole")}</CardTitle></CardHeader>
          <CardContent className="p-3">
            <SimpleTable
              head={[tx("Page", "Ukurasa"), tx("Avg (ms)", "Wastani (ms)"), tx("Samples", "Sampuli")]}
              rows={p.slowest_pages.map((r) => [r.path, r.avg_ms, r.samples])}
              empty={tx("No page-load samples.", "Hakuna sampuli.")}
            />
          </CardContent>
        </Card>
        <Card className="glass border-0">
          <CardHeader className="pb-2"><CardTitle className="text-sm">{tx("Slowest API endpoints", "API za polepole")}</CardTitle></CardHeader>
          <CardContent className="p-3">
            <SimpleTable
              head={[tx("Endpoint", "Kiunganishi"), tx("Avg (ms)", "Wastani (ms)"), tx("Failed", "Zilizoshindwa")]}
              rows={p.slowest_endpoints.map((r) => [r.endpoint, r.avg_ms, r.failed])}
              empty={tx("No API samples.", "Hakuna sampuli.")}
            />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function UsersTab({ range }: { range: RangeKey }) {
  const [rows, setRows] = useState<SessionRow[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [device, setDevice] = useState("");
  const [loading, setLoading] = useState(false);
  const pageSize = 25;

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadUsersTable(range, { page, page_size: pageSize, search: search || undefined, device: device || undefined });
      setRows(res.results || []);
      setCount(res.count || 0);
    } catch {
      setRows([]);
      setCount(0);
    } finally {
      setLoading(false);
    }
  }, [range, page, search, device]);

  useEffect(() => {
    void load();
  }, [load]);

  const exportCsv = async () => {
    try {
      let token = "";
      try {
        token = localStorage.getItem("access_token") || "";
      } catch {
        /* ignore */
      }
      const res = await fetch(buildApiUrl(usersCsvPath(range)), {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const text = await res.text();
      downloadCsv(`user-activity-${range}.csv`, text.replace(/^\ufeff/, ""));
    } catch {
      /* ignore */
    }
  };

  const totalPages = Math.max(1, Math.ceil(count / pageSize));

  return (
    <Card className="glass border-0">
      <CardHeader className="pb-2">
        <div className="flex flex-col sm:flex-row gap-2 sm:items-center justify-between">
          <CardTitle className="text-sm">{tx("User activity", "Shughuli za watumiaji")} ({nf(count)})</CardTitle>
          <div className="flex items-center gap-2">
            <Input
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
              }}
              placeholder={tx("Search user…", "Tafuta mtumiaji…")}
              className="h-8 w-40 text-xs"
            />
            <Select value={device || "all"} onValueChange={(v) => { setPage(1); setDevice(v === "all" ? "" : v); }}>
              <SelectTrigger className="h-8 w-28 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{tx("All devices", "Vifaa vyote")}</SelectItem>
                <SelectItem value="desktop">{tx("Desktop", "Kompyuta")}</SelectItem>
                <SelectItem value="mobile">{tx("Mobile", "Simu")}</SelectItem>
                <SelectItem value="tablet">{tx("Tablet", "Tableti")}</SelectItem>
              </SelectContent>
            </Select>
            <Button variant="outline" size="sm" className="h-8" onClick={() => void exportCsv()}>
              <Download className="w-3.5 h-3.5 mr-1" /> CSV
            </Button>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-3">
        {loading ? (
          <Loading />
        ) : (
          <SimpleTable
            head={[
              tx("Identity", "Utambulisho"),
              tx("Role", "Jukumu"),
              tx("Last feature", "Kipengele cha mwisho"),
              tx("Device", "Kifaa"),
              tx("Duration", "Muda"),
              tx("Last active", "Mara ya mwisho"),
              tx("Status", "Hali"),
            ]}
            rows={rows.map((r) => [
              r.identity,
              r.role,
              featureLabel(r.last_feature),
              `${r.device}/${r.browser || "-"}`,
              secondsToHuman(r.duration_seconds),
              new Date(r.last_active).toLocaleString(appLocale()),
              r.status,
            ])}
            empty={tx("No activity in this range.", "Hakuna shughuli katika kipindi hiki.")}
          />
        )}
        <div className="flex items-center justify-between mt-3 text-xs">
          <span className="text-text-subtle">{tx("Page", "Ukurasa")} {page}/{totalPages}</span>
          <div className="flex gap-1">
            <Button variant="outline" size="sm" className="h-7" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
              {tx("Prev", "Nyuma")}
            </Button>
            <Button variant="outline" size="sm" className="h-7" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
              {tx("Next", "Mbele")}
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

function LiveTab({ active }: { active: boolean }) {
  const [live, setLive] = useState<LiveData | null>(null);

  useEffect(() => {
    if (!active) return;
    let stop = false;
    const tick = async () => {
      try {
        const d = await loadLive(false);
        if (!stop) setLive(d);
      } catch {
        /* ignore */
      }
    };
    void tick();
    const id = setInterval(tick, 15000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, [active]);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Kpi icon={Activity} label={tx("Active users", "Watumiaji hai")} value={nf(live?.active_users || 0)} />
        <Kpi icon={Layers} label={tx("Active sessions", "Vipindi hai")} value={nf(live?.active_sessions || 0)} />
        <Kpi icon={Users} label={tx("Visitors", "Wageni")} value={nf(live?.active_visitors || 0)} />
      </div>
      <Card className="glass border-0">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
            {tx("Live now", "Hai sasa")}
            <span className="text-[11px] text-text-subtle font-normal">
              ({tx("last", "dakika")} {live?.window_minutes || 5} {tx("min", "zilizopita")})
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="p-3">
          <SimpleTable
            head={[
              tx("Identity", "Utambulisho"),
              tx("Current page", "Ukurasa wa sasa"),
              tx("Feature", "Kipengele"),
              tx("Device", "Kifaa"),
              tx("Duration", "Muda"),
            ]}
            rows={(live?.sessions || []).map((s) => [
              s.identity,
              s.current_path || "-",
              featureLabel(s.last_feature),
              s.device,
              secondsToHuman(s.duration_seconds),
            ])}
            empty={tx("Nobody active right now.", "Hakuna aliye hai sasa.")}
          />
        </CardContent>
      </Card>
    </div>
  );
}

// --------------------------------------------------------------------------
function Loading() {
  return (
    <div className="flex items-center justify-center py-16 text-text-subtle">
      <Loader2 className="w-6 h-6 animate-spin" />
    </div>
  );
}
function Empty() {
  return <div className="text-sm text-text-subtle py-10 text-center">{tx("No data yet.", "Hakuna data bado.")}</div>;
}
