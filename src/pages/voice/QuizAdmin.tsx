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
  onConfigChange?: (id: string) => void;
};

export default function QuizAdmin({ embedded = false, configuredId = "", onConfigChange }: QuizAdminProps) {
  const tr = useTr();
  const { toast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<QuizConfig | null>(null);
  const [newName, setNewName] = useState("SENDA Knowledge Challenge");
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await quizApi.listConfigs();
    const list = rows(res);
    setConfig(list[0] ?? null);
    setLoading(false);
  }, []);

  useEffect(() => { load(); }, [load]);

  const create = async () => {
    setCreating(true);
    const res = await quizApi.createConfig({ name: newName.trim() || "SENDA Knowledge Challenge", default_language: "sw" });
    setCreating(false);
    if (res.success && res.data) {
      setConfig(res.data);
      onConfigChange?.(res.data.id);
      toast({ title: tr("Quiz created", "Jaribio limeundwa"), description: tr("Default categories and reward tiers were added.", "Makundi na zawadi chaguomsingi vimeongezwa.") });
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

  if (!config) {
    return shell(
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Brain className="h-5 w-5 text-primary" /> {tr("SENDA Knowledge Challenge", "Changamoto ya Maarifa ya SENDA")}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-muted-foreground">
            {tr("Configure the questions, scoring and rewards for the Knowledge Challenge. Calls run through the selected AI Assistant in your normal IVR flow.",
                "Sanidi maswali, alama na zawadi za Changamoto ya Maarifa. Simu zitaendeshwa kupitia Msaidizi wa AI aliyechaguliwa kwenye mtiririko wako wa kawaida wa IVR.")}
          </p>
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="quiz-name">{tr("Quiz name", "Jina la jaribio")}</Label>
            <Input id="quiz-name" value={newName} onChange={(e) => setNewName(e.target.value)} />
          </div>
          <Button onClick={create} disabled={creating}>
            <Plus className="mr-1.5 h-4 w-4" />
            {creating ? tr("Creating…", "Inaunda…") : tr("Create quiz", "Unda jaribio")}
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
            <h1 className="text-xl font-bold tracking-tight text-foreground">{config.name}</h1>
            <p className="mt-0.5 text-sm text-foreground/60">{tr("SENDA Knowledge Challenge", "Changamoto ya Maarifa ya SENDA")}</p>
          </div>
        </div>
        <Badge variant={STATUS_VARIANT[config.status] ?? "secondary"} className="capitalize">{config.status}</Badge>
      </header>

      {embedded && (
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
            <p className="text-sm text-muted-foreground">
              {configuredId === config.id
                ? tr("This Challenge is connected to the selected AI Assistant.", "Changamoto hii imeunganishwa na Msaidizi wa AI aliyechaguliwa.")
                : tr("Connect this Challenge to the selected AI Assistant to run it from an AI Agent node in your IVR.", "Unganisha Changamoto hii na Msaidizi wa AI aliyechaguliwa ili iendeshwe kupitia nodi ya Wakala wa AI kwenye IVR yako.")}
            </p>
            <Button
              size="sm"
              variant={configuredId === config.id ? "outline" : "default"}
              onClick={() => onConfigChange?.(config.id)}
              disabled={configuredId === config.id}
            >
              {configuredId === config.id
                ? tr("Connected", "Imeunganishwa")
                : tr("Connect to this assistant", "Unganisha na msaidizi huyu")}
            </Button>
          </CardContent>
        </Card>
      )}

      <Tabs defaultValue="overview" className="w-full">
        <TabsList className="flex w-full flex-wrap justify-start">
          <TabsTrigger value="overview">{tr("Overview", "Muhtasari")}</TabsTrigger>
          <TabsTrigger value="questions">{tr("Questions", "Maswali")}</TabsTrigger>
          <TabsTrigger value="calls">{tr("Call history", "Historia ya simu")}</TabsTrigger>
          <TabsTrigger value="participants">{tr("Participants", "Washiriki")}</TabsTrigger>
          <TabsTrigger value="rewards">{tr("Rewards", "Zawadi")}</TabsTrigger>
          <TabsTrigger value="settings">{tr("Settings", "Mipangilio")}</TabsTrigger>
        </TabsList>
        <TabsContent value="overview" className="mt-3"><QuizOverview /></TabsContent>
        <TabsContent value="questions" className="mt-3"><QuizQuestions /></TabsContent>
        <TabsContent value="calls" className="mt-3"><QuizCalls /></TabsContent>
        <TabsContent value="participants" className="mt-3"><QuizParticipants /></TabsContent>
        <TabsContent value="rewards" className="mt-3"><QuizRewards configId={config.id} /></TabsContent>
        <TabsContent value="settings" className="mt-3"><QuizSettings config={config} onChange={setConfig} /></TabsContent>
      </Tabs>
    </>,
  );
}
