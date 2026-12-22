import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import {
  Workflow, Phone, PhoneCall, Sparkles, Voicemail, ChevronRight,
  PhoneIncoming, PhoneMissed, PhoneOff, Percent, Clock,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useLanguage } from "@/hooks/useLanguage";
import { Card, CardContent } from "@/components/ui/card";
import { callAnalyticsApi, type AnalyticsFilters, type Summary, type Activity } from "@/services/callAnalyticsApi";

type RangeKey = "today" | "7d" | "30d" | "90d" | "all";

const RANGES: Array<{ key: RangeKey; label: string }> = [
  { key: "today", label: "Today" },
  { key: "7d", label: "7 days" },
  { key: "30d", label: "30 days" },
  { key: "90d", label: "90 days" },
  { key: "all", label: "All" },
];

const iso = (d: Date) => d.toISOString().slice(0, 10);

function filtersFor(key: RangeKey): AnalyticsFilters {
  if (key === "today") return { range: "today" };
  if (key === "7d") return { range: "last_7" };
  if (key === "30d") return { range: "last_30" };
  const to = new Date();
  const from = new Date();
  if (key === "90d") from.setDate(from.getDate() - 89);
  else from.setFullYear(2015, 0, 1); // "all"
  return { range: "custom", date_from: iso(from), date_to: iso(to) };
}

const nf = new Intl.NumberFormat();
const pct = (ratio: number | null) => (ratio == null ? "—" : `${Math.round(ratio * 100)}%`);
const mmss = (s: number | null) => {
  if (!s) return "0:00";
  const m = Math.floor(s / 60);
  return `${m}:${String(Math.round(s % 60)).padStart(2, "0")}`;
};

function Kpi({ icon: Icon, label, value, accent = "text-muted-foreground", delta }: {
  icon: typeof Phone; label: string; value: string; accent?: string; delta?: ReactNode;
}) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <Icon className={`h-4 w-4 ${accent}`} strokeWidth={1.8} />
      <div className="mt-2 flex items-baseline gap-1.5">
        <span className="text-xl font-semibold tabular-nums text-foreground">{value}</span>
        {delta}
      </div>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}

export default function VoiceOverview() {
  const navigate = useNavigate();
  const { t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [range, setRange] = useState<RangeKey>("30d");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [activity, setActivity] = useState<Activity | null>(null);
  const [loading, setLoading] = useState(true);
  const [noAccess, setNoAccess] = useState(false);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const f = filtersFor(range);
    setLoading(true);
    setFailed(false);
    Promise.all([callAnalyticsApi.summary(f), callAnalyticsApi.activity(f)])
      .then(([s, a]) => { if (!cancelled) { setSummary(s); setActivity(a); setNoAccess(false); } })
      .catch((e: Error & { status?: number }) => {
        if (cancelled) return;
        if (e.status === 403) setNoAccess(true);           // no reporting entitlement → show the hub instead
        else setFailed(true);                              // anything else: say so, instead of showing empty figures
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [range, attempt]);

  const k = summary?.kpis;
  const totalChange = k?.total_calls.change ?? null;

  const bars = useMemo(() => {
    const points = activity?.points ?? [];
    const max = Math.max(1, ...points.map((p) => p.incoming + p.outgoing));
    return points.map((p) => ({ label: p.bucket.slice(5), total: p.incoming + p.outgoing, h: ((p.incoming + p.outgoing) / max) * 100 }));
  }, [activity]);

  // Reaching this page means Voice/IVR access; reporting is a separate entitlement.
  const hub = [
    { href: "/voice/ivr", icon: Workflow, title: t("nav.ivr_flows"), description: t("voice.overview.ivr_flows_desc") },
    { href: "/voice/numbers", icon: Phone, title: t("nav.phone_numbers"), description: t("voice.overview.phone_numbers_desc") },
    { href: "/voice/calls", icon: PhoneCall, title: t("nav.calls"), description: t("voice.overview.calls_desc") },
    { href: "/voice/recordings", icon: Voicemail, title: t("nav.recordings"), description: t("voice.overview.recordings_desc") },
    { href: "/voice/ai-settings", icon: Sparkles, title: t("nav.ai_call_intelligence"), description: t("voice.overview.ai_settings_desc") },
  ];

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-5">
          <div className="mx-auto max-w-5xl">
            {/* Header: title + range */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h1 className="text-lg font-semibold tracking-tight text-foreground">Overview</h1>
              <div className="flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5">
                {RANGES.map((r) => (
                  <button
                    key={r.key}
                    onClick={() => setRange(r.key)}
                    className={[
                      "h-7 rounded-md px-3 text-xs font-medium transition-colors",
                      range === r.key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                    ].join(" ")}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {failed && !noAccess && (
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-foreground">
                <span>The figures could not be loaded.</span>
                <button onClick={() => setAttempt((n) => n + 1)} className="h-7 rounded-md border border-border bg-card px-3 text-xs font-medium hover:bg-muted">
                  Try again
                </button>
              </div>
            )}

            {noAccess ? (
              // No reporting access: a compact hub to the voice sections.
              <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                {hub.map((s) => (
                  <Card key={s.href} className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => navigate(s.href)}>
                    <CardContent className="flex items-center gap-3 p-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10">
                        <s.icon className="h-4 w-4 text-primary" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">{s.title}</p>
                        <p className="mt-0.5 text-xs text-muted-foreground">{s.description}</p>
                      </div>
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <>
                <div className="mt-5">
                  <h2 className="text-sm font-semibold text-foreground">Call activity</h2>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {RANGES.find((r) => r.key === range)?.label} · {summary?.period.timezone ?? ""}
                  </p>
                </div>

                {/* KPI cards */}
                <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                  {loading && !summary ? (
                    Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[76px] animate-pulse rounded-lg border border-border bg-card" />)
                  ) : (
                    <>
                      <Kpi
                        icon={PhoneCall} label="Total calls" value={nf.format(k?.total_calls.value ?? 0)}
                        delta={totalChange != null ? (
                          <span className={`text-[11px] font-medium ${totalChange < 0 ? "text-destructive" : "text-emerald-600"}`}>
                            {totalChange > 0 ? "+" : ""}{(totalChange * 100).toFixed(1)}%
                          </span>
                        ) : undefined}
                      />
                      <Kpi icon={PhoneIncoming} label="Answered" value={nf.format(k?.answered.value ?? 0)} accent="text-emerald-600" />
                      <Kpi icon={PhoneMissed} label="Missed" value={nf.format(k?.missed.value ?? 0)} accent="text-destructive" />
                      <Kpi icon={PhoneOff} label="Failed" value={nf.format(k?.failed.value ?? 0)} accent="text-muted-foreground" />
                      <Kpi icon={Percent} label="Answer rate" value={pct(k?.answer_rate.value ?? null)} />
                      <Kpi icon={Clock} label="Avg talk" value={mmss(k?.avg_talk_seconds.value ?? null)} />
                    </>
                  )}
                </div>

                {/* By-day bar chart */}
                <div className="mt-3 rounded-lg border border-border bg-card p-4">
                  <p className="text-xs text-muted-foreground">Calls per day</p>
                  {bars.length === 0 ? (
                    <p className="py-10 text-center text-xs text-muted-foreground">No calls in this period.</p>
                  ) : (
                    <div className="mt-4 overflow-x-auto">
                      <div className="flex min-w-full items-end gap-1.5" style={{ height: 160 }}>
                        {bars.map((b, i) => (
                          <div key={i} className="flex min-w-[14px] flex-1 flex-col items-center justify-end gap-1">
                            <span className="text-[10px] font-medium tabular-nums text-foreground/70">{b.total || ""}</span>
                            <div
                              className="w-full rounded-t bg-primary/85 transition-all"
                              style={{ height: `${Math.max(b.total > 0 ? 4 : 0, b.h)}%`, maxWidth: 40 }}
                              title={`${b.label}: ${b.total}`}
                            />
                          </div>
                        ))}
                      </div>
                      <div className="mt-1.5 flex min-w-full gap-1.5">
                        {bars.map((b, i) => (
                          <div key={i} className="min-w-[14px] flex-1 text-center text-[9px] text-muted-foreground" style={{ maxWidth: 40 }}>
                            {bars.length <= 31 ? b.label : i % 7 === 0 ? b.label : ""}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}
