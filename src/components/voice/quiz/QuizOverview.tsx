import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { quizApi, type QuizDashboard } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";

function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="text-2xl font-bold text-foreground">{value}</div>
        <div className="mt-1 text-xs font-medium text-foreground/70">{label}</div>
        {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
      </CardContent>
    </Card>
  );
}

export function QuizOverview() {
  const tr = useTr();
  const [data, setData] = useState<QuizDashboard | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    quizApi.dashboard().then((res) => { setData(res.data ?? null); setLoading(false); });
  }, []);

  if (loading) return <div className="grid gap-3 sm:grid-cols-3"><Skeleton className="h-24" /><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;
  if (!data) return <p className="text-sm text-muted-foreground">{tr("No data yet.", "Hakuna data bado.")}</p>;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={tr("Calls today", "Simu leo")} value={data.sessions_today} hint={tr(`${data.sessions_total} all time`, `${data.sessions_total} muda wote`)} />
        <Stat label={tr("Completed", "Zilizokamilika")} value={data.completed_total} />
        <Stat label={tr("Participants", "Washiriki")} value={data.participants_total} hint={data.participants_blocked ? tr(`${data.participants_blocked} blocked`, `${data.participants_blocked} wamezuiwa`) : undefined} />
        <Stat label={tr("Average score", "Wastani wa alama")} value={`${data.avg_score_pct}%`} />
        <Stat label={tr("Questions approved", "Maswali yaliyoidhinishwa")} value={data.questions_approved} hint={data.questions_pending ? tr(`${data.questions_pending} awaiting review`, `${data.questions_pending} yanasubiri ukaguzi`) : undefined} />
        <Stat label={tr("Rewards pending", "Zawadi zinazosubiri")} value={data.rewards_pending} />
        <Stat label={tr("Rewards approved", "Zawadi zilizoidhinishwa")} value={data.rewards_approved} />
        <Stat label={tr("Rewards paid", "Zawadi zilizolipwa")} value={data.rewards_paid} />
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Recent calls", "Simu za hivi karibuni")}</CardTitle></CardHeader>
        <CardContent className="space-y-2 pt-0">
          {data.recent_sessions.length === 0 && <p className="text-sm text-muted-foreground">{tr("No calls yet.", "Hakuna simu bado.")}</p>}
          {data.recent_sessions.map((s) => (
            <div key={s.id} className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <div className="min-w-0">
                <div className="truncate font-medium">{s.participant_phone || tr("Unknown caller", "Mpigaji asiyejulikana")}</div>
                <div className="text-xs text-muted-foreground">{new Date(s.created_at).toLocaleString()} · {s.questions_asked} {tr("questions", "maswali")}</div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">{Math.round(s.score_pct)}%</span>
                <Badge variant={s.passed ? "default" : "secondary"} className="capitalize">{s.status.replace("_", " ")}</Badge>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
