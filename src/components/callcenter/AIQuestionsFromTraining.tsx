// The last step of "Teach it": the trained assistant asks questions about what it was taught.
// One click turns on question calls, creates (or reuses) the assistant's question set and starts writing questions from its
// Teach/Knowledge sources. There is nothing else to set up and no second thing to publish: Publish at the top makes it all live.
import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { useTr } from "@/components/voice/quiz/tr";
import { aiAgentApi, type AgentConfig, type AgentSettings } from "@/services/aiAgentApi";
import { describeError } from "@/services/callCenterApi";
import { quizApi, rows } from "@/services/quizApi";

/** The AI and model picked in "AI used for teaching" (the Teach tab remembers them on this computer): the questions are written by it too. */
function teachingChoice(assistantId: string): { provider_id?: string; model?: string } {
  try {
    const saved = JSON.parse(localStorage.getItem(`senda_teach_ai:${assistantId}`) || "{}") as { provider?: string; model?: string };
    return { provider_id: saved.provider && saved.provider !== "__same__" ? saved.provider : undefined, model: saved.model?.trim() || undefined };
  } catch {
    return {};
  }
}

interface Props {
  config: AgentConfig;
  settings: AgentSettings;
  /** Called after the assistant changed on the server, so the page reloads it. */
  onChanged: () => void;
  /** Opens the "Questions & scoring" tab (to review the questions, set the score and rewards). */
  onOpenQuestions: () => void;
}

export function AIQuestionsFromTraining({ config, settings, onChanged, onOpenQuestions }: Props) {
  const tr = useTr();
  const { toast } = useToast();
  const [count, setCount] = useState(100);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const on = Boolean(settings.quiz?.enabled);
  const trained = settings.knowledge.trim().length > 0;
  const archived = config.status === "archived";

  const run = async () => {
    setBusy(true);
    setError("");
    try {
      // 1. the assistant's question set: the one already linked, else the organization's first, else a new one
      let setId = settings.quiz?.config_id ?? "";
      if (!setId) {
        const existing = rows(await quizApi.listConfigs()).filter((c) => c.status !== "archived");
        if (existing[0]) {
          setId = existing[0].id;
        } else {
          const created = await quizApi.createConfig({ name: `${config.name} questions`, default_language: settings.default_language });
          if (!created.success || !created.data) {
            setError(created.error || tr("Could not create the question set.", "Imeshindikana kuunda seti ya maswali."));
            return;
          }
          setId = created.data.id;
        }
      }
      // 2. turn question calls on for this assistant (this also saves any other unsaved edits to it)
      if (!on || settings.quiz?.config_id !== setId) {
        const saved = await aiAgentApi.agents.update(config.id, { settings: { ...settings, quiz: { enabled: true, config_id: setId } } });
        if (!saved.success) {
          setError(describeError(saved));
          return;
        }
      }
      // 3. write the questions from what it was taught (its Teach text and its document passages, the RAG store), with the assistant's own model
      const job = await quizApi.generateQuestions({
        assistant_id: config.id, from_training: true, replace_existing: true, ...teachingChoice(config.id), target: Math.max(1, Math.min(count, 500)), auto_approve: true, difficulty: "all",
        use_web: false, language: settings.default_language,
      });
      if (!job.success) {
        setError(job.error || tr("Could not start writing questions.", "Imeshindikana kuanza kutengeneza maswali."));
        onChanged();
        return;
      }
      toast({
        title: tr("Your assistant will now ask questions", "Msaidizi wako sasa atauliza maswali"),
        description: tr("Questions are being written from its training. Press Publish at the top when you are ready.",
                        "Maswali yanatengenezwa kutoka kwenye mafunzo yake. Bonyeza Chapisha juu ukiwa tayari."),
      });
      onChanged();
      onOpenQuestions();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="border-primary/30">
      <CardContent className="space-y-3 p-4">
        <div>
          <h3 className="flex items-center gap-2 text-base font-semibold">
            <Sparkles className="h-4 w-4 text-primary" />
            {tr("Make it ask questions from this training", "Mfanye aulize maswali kutoka kwenye mafunzo haya")}
          </h3>
          <p className="mt-1 text-sm text-muted-foreground">
            {tr("One trained assistant: it greets, answers and asks questions about what you taught it, with the same greeting, model and voice. No second setup and no second publish.",
                "Msaidizi mmoja aliyefundishwa: anasalimu, anajibu na kuuliza maswali kuhusu ulichomfundisha, kwa salamu, modeli na sauti vilevile. Hakuna usanidi wa pili wala kuchapisha mara ya pili.")}
          </p>
          {on && <p className="mt-1 text-xs font-medium text-green-700">{tr("Question calls are on for this assistant.", "Simu za maswali zimewashwa kwa msaidizi huyu.")}</p>}
        </div>
        {!trained && !on && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            {tr("Nothing is saved from Teach yet. Press \"Use this draft\" above, or add documents in Knowledge (documents work too), then write the questions.", "Bado hakuna kilichohifadhiwa kutoka Mfundishe. Bonyeza \"Tumia rasimu hii\" juu, au ongeza nyaraka kwenye Maarifa (nyaraka pia zinatosha), kisha tengeneza maswali.")}
          </p>
        )}
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="qft-count">{tr("How many questions to write", "Maswali mangapi ya kutengeneza")}</Label>
            <Input id="qft-count" type="number" min={1} max={500} className="w-32" value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} disabled={busy} />
          </div>
          <Button onClick={() => void run()} disabled={busy || archived}>
            {busy
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{tr("Setting up…", "Inaandaa…")}</>
              : on ? tr("Write more questions", "Tengeneza maswali zaidi") : tr("Turn on questions and write them", "Washa maswali na uyatengeneze")}
          </Button>
          {on && <Button variant="outline" onClick={onOpenQuestions} disabled={busy}>{tr("Review questions & scoring", "Kagua maswali na alama")}</Button>}
        </div>
        <p className="text-xs text-muted-foreground">
          {tr("Each time you write questions, the earlier AI-written ones are replaced by the new ones (questions you wrote by hand stay). They are written by the AI and model chosen in ‘AI used for teaching’ above. This is the size of the question bank, not how many a caller gets. Each call asks only the number set in Questions & scoring > Settings, picked at random from the bank, so a bigger bank means fewer repeats. You can write more at any time.",
              "Kila unapotengeneza maswali, yale ya awali yaliyoandikwa na AI hubadilishwa na mapya (maswali uliyoandika mwenyewe yanabaki). Yanaandikwa na AI na modeli uliyochagua kwenye ‘AI inayotumika kufundisha’ juu. Hii ni ukubwa wa benki ya maswali, si idadi ambayo mpigaji anapata. Kila simu inauliza idadi iliyowekwa kwenye Maswali na alama > Mipangilio, yakichaguliwa bila mpangilio kutoka benki, kwa hivyo benki kubwa inamaanisha marudio machache. Unaweza kutengeneza zaidi wakati wowote.")}
        </p>
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      </CardContent>
    </Card>
  );
}
