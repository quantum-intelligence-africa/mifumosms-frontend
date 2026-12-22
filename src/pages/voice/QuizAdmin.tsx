import { useCallback, useEffect, useState } from "react";
import { Brain, Plus } from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { quizApi, rows, type QuizConfig } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";
import { QuizOverview } from "@/components/voice/quiz/QuizOverview";
import { QuizQuestions } from "@/components/voice/quiz/QuizQuestions";
import { QuizParticipants } from "@/components/voice/quiz/QuizParticipants";
import { QuizCalls } from "@/components/voice/quiz/QuizCalls";
import { QuizRewards } from "@/components/voice/quiz/QuizRewards";
import { QuizSettings } from "@/components/voice/quiz/QuizSettings";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline"> = {
  published: "default",
  draft: "secondary",
  paused: "outline",
  archived: "outline",
};

type QuizAdminProps = {
  embedded?: boolean;
  configuredId?: string;
  assistantId: string;
  assistantName: string;
  assistantModelLabel: string;
  onConfigChange?: (id: string) => void;
};

export default function QuizAdmin({
  embedded = false, configuredId = "", assistantId, assistantName, assistantModelLabel, onConfigChange,
}: QuizAdminProps) {
  const tr = useTr();
  const { toast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [config, setConfig] = useState<QuizConfig | null>(null);
  const [newName, setNewName] = useState("Question set");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    const res = await quizApi.listConfigs();
    if (!res.success) {
      // A failed load must not look like "no question set yet": that screen offers to create a second one.
      setLoadError(res.error || "Request failed");
      setLoading(false);
      return;
    }
    const list = rows(res);
    setConfig(list.find((item) => item.id === configuredId) ?? list[0] ?? null);
    setLoading(false);
  }, [configuredId]);

  useEffect(() => { load(); }, [load]);

  // One assistant, one set of questions: inside the assistant page the set is linked automatically, with no second "use it" step.
  useEffect(() => {
    if (embedded && config && configuredId !== config.id) onConfigChange?.(config.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, config?.id, configuredId]);

  const create = async () => {
    setCreating(true);
    const res = await quizApi.createConfig({ name: newName.trim() || "Question set", default_language: "sw" });
    setCreating(false);
    if (res.success && res.data) {
      setConfig(res.data);
      onConfigChange?.(res.data.id);
      toast({ title: tr("Question set created", "Seti ya maswali imeundwa"), description: tr("Default categories and reward tiers were added.", "Makundi na zawadi chaguomsingi vimeongezwa.") });
    } else {
      toast({ title: tr("Could not create the quiz", "Imeshindikana kuunda jaribio"), description: res.error, variant: "destructive" });
    }
  };

  const shell = (body: React.ReactNode) => embedded ? (
    <div className="space-y-3.5">{body}</div>
  ) : (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden p-3 lg:p-4">
          <div className="mx-auto max-w-5xl space-y-3.5">{body}</div>
        </main>
      </div>
    </div>
  );

  if (loading) {
    return shell(<div className="space-y-3"><Skeleton className="h-10 w-72" /><Skeleton className="h-64 w-full" /></div>);
  }

  if (loadError) {
    return shell(
      <Card>
        <CardContent className="flex flex-col items-start gap-3 p-4">
          <p className="text-sm font-medium text-foreground">{tr("The questions could not be loaded.", "Maswali hayakuweza kupakiwa.")}</p>
          <p className="text-sm text-muted-foreground">{loadError}</p>
          <Button size="sm" variant="outline" onClick={load}>{tr("Try again", "Jaribu tena")}</Button>
        </CardContent>
      </Card>,
    );
  }

  if (!config) {
    return shell(
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
          <Brain className="h-5 w-5 text-primary" /> {tr("Questions & scoring", "Maswali na alama")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {tr("This is not a second AI assistant: calls use this assistant's greeting, model, voice and Teach/Knowledge. Set only questions, scoring and rewards here.",
                "Huyu si msaidizi mwingine wa AI: simu hutumia salamu, modeli, sauti na Mafunzo/Maarifa ya msaidizi huyu. Weka maswali, alama na zawadi pekee hapa.")}
          </p>
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="quiz-name">{tr("Question set name", "Jina la seti ya maswali")}</Label>
            <Input id="quiz-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <Button onClick={create} disabled={creating}>
            <Plus className="mr-1.5 h-4 w-4" />
            {creating ? tr("Creating…", "Inaunda…") : tr("Create question set", "Unda seti ya maswali")}
          </Button>
        </CardContent>
      </Card>,
    );
  }

  return shell(
    <>
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Brain className="h-6 w-6 text-primary" />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">{tr("Questions & scoring", "Maswali na alama")}</h1>
            <p className="mt-0.5 text-sm text-foreground/60">{assistantName} · {assistantModelLabel}</p>
          </div>
        </div>
        {embedded
          ? <Badge variant="secondary">{tr("Goes live with the assistant", "Inaanza kazi na msaidizi")}</Badge>
          : <Badge variant={STATUS_VARIANT[config.status] ?? "secondary"} className="capitalize">{config.status}</Badge>}
      </header>

      {embedded && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
            <div className="min-w-0 space-y-1">
            <p className="text-sm text-muted-foreground">
              {tr(`${assistantName} is one trained assistant: it greets, answers and asks these questions with the same greeting, model, voice and Teach/Knowledge sources. Press Publish at the top to put it all live.`,
                  `${assistantName} ni msaidizi mmoja aliyefundishwa: anasalimu, anajibu na kuuliza maswali haya kwa salamu, modeli, sauti na vyanzo vya Mafunzo/Maarifa vilevile. Bonyeza Chapisha juu ili vyote vianze kazi.`)}
            </p>
            <p className="text-xs font-medium text-foreground">{assistantModelLabel}</p>
            </div>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="questions" className="w-full">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="overview">{tr("Overview", "Muhtasari")}</TabsTrigger>
          <TabsTrigger value="questions">{tr("Questions", "Maswali")}</TabsTrigger>
          <TabsTrigger value="calls">{tr("Call history", "Historia ya simu")}</TabsTrigger>
          <TabsTrigger value="participants">{tr("Participants", "Washiriki")}</TabsTrigger>
          <TabsTrigger value="rewards">{tr("Rewards", "Zawadi")}</TabsTrigger>
          <TabsTrigger value="settings">{tr("Settings", "Mipangilio")}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-3"><QuizOverview /></TabsContent>
        <TabsContent value="questions" className="mt-3"><QuizQuestions assistantId={assistantId} assistantModelLabel={assistantModelLabel} /></TabsContent>
        <TabsContent value="calls" className="mt-3"><QuizCalls /></TabsContent>
        <TabsContent value="participants" className="mt-3"><QuizParticipants /></TabsContent>
        <TabsContent value="rewards" className="mt-3"><QuizRewards configId={config.id} /></TabsContent>
        <TabsContent value="settings" className="mt-3"><QuizSettings config={config} onChange={setConfig} embedded={embedded} /></TabsContent>
      </Tabs>
    </>,
  );
}
