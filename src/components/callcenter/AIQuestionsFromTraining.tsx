// The last step of "Teach it": the trained assistant asks questions about what it was taught.
// One click turns on question calls, creates (or reuses) the assistant's question set and starts writing questions from its
// Teach/Knowledge sources. There is nothing else to set up and no second thing to publish: Publish at the top makes it all live.
import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { StepBadge } from "@/components/callcenter/StepBadge";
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
  /** The number shown in the step badge. */
  step?: number;
  /** A Teach draft is waiting to be saved: the questions should be written from the saved version. */
  draftPending?: boolean;
}

export function AIQuestionsFromTraining({ config, settings, onChanged, onOpenQuestions, step = 3, draftPending = false }: Props) {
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

  const sizes = [50, 100, 200, 500];
  return (
    <Card className="border-primary/30">
      <CardContent className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <StepBadge n={step} done={on} />
          <div>
            <h3 className="text-base font-semibold">{tr("Make it ask questions", "Mfanye aulize maswali")}</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {tr("The same assistant greets, answers and asks questions about what you taught it, with the same greeting, AI and voice. One setup, one Publish.",
                  "Msaidizi yuleyule anasalimu, anajibu na kuuliza maswali kuhusu ulichomfundisha, kwa salamu, AI na sauti ileile. Usanidi mmoja, Chapisha mara moja.")}
            </p>
            {on && <p className="mt-1 text-xs font-medium text-green-700">{tr("Question calls are on for this assistant.", "Simu za maswali zimewashwa kwa msaidizi huyu.")}</p>}
          </div>
        </div>
        {draftPending && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            {tr("You have a draft waiting in step 2. Save it first, so the questions are written from what you approved.", "Una rasimu inayosubiri kwenye hatua ya 2. Ihifadhi kwanza, ili maswali yaandikwe kutokana na ulichokubali.")}
          </p>
        )}
        {!trained && !on && !draftPending && (
          <p className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
            {tr("Teach the assistant first (step 1 and 2), or add documents in the Knowledge tab. Documents work too.", "Mfundishe msaidizi kwanza (hatua ya 1 na 2), au ongeza nyaraka kwenye kichupo cha Maarifa. Nyaraka pia zinatosha.")}
          </p>
        )}
        <div className="space-y-2">
          <Label htmlFor="qft-count">{tr("Size of the question bank", "Ukubwa wa benki ya maswali")}</Label>
          <div className="flex flex-wrap items-center gap-2">
            {sizes.map((n) => (
              <Button key={n} type="button" size="sm" variant={count === n ? "default" : "outline"} onClick={() => setCount(n)} disabled={busy}>{n}</Button>
            ))}
            <Input id="qft-count" type="number" min={1} max={500} className="w-24" value={count} onChange={(e) => setCount(Number(e.target.value) || 1)} disabled={busy} />
          </div>
          <ul className="ml-5 list-disc space-y-0.5 text-xs text-muted-foreground">
            <li>{tr("Each caller gets only a few of them, picked at random. A bigger bank means fewer repeats.", "Kila mpigaji anapata machache tu, yakichaguliwa bila mpangilio. Benki kubwa inamaanisha marudio machache.")}</li>
            <li>{tr("How many a caller gets is set in Questions & scoring, under Settings.", "Idadi anayopata mpigaji inawekwa kwenye Maswali na alama, chini ya Mipangilio.")}</li>
            <li>{tr("Writing again replaces the earlier AI-written questions. Questions you typed yourself stay.", "Kutengeneza tena kunabadilisha maswali ya awali yaliyoandikwa na AI. Uliyoandika mwenyewe yanabaki.")}</li>
            <li>{tr("Written by the AI and model chosen in step 1.", "Yanaandikwa na AI na modeli iliyochaguliwa kwenye hatua ya 1.")}</li>
          </ul>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button onClick={() => void run()} disabled={busy || archived || draftPending || (!trained && !on)}>
            {busy
              ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{tr("Setting up…", "Inaandaa…")}</>
              : <><Sparkles className="mr-2 h-4 w-4" />{on ? tr("Write new questions", "Andika maswali mapya") : tr("Turn on questions and write them", "Washa maswali na uyaandike")}</>}
          </Button>
          {on && <Button variant="outline" onClick={onOpenQuestions} disabled={busy}>{tr("Review questions and scoring", "Kagua maswali na alama")}</Button>}
        </div>
        {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}
        <p className="border-t pt-3 text-xs text-muted-foreground">
          {tr("Last step: press Publish at the top of the page. The greeting, knowledge and questions all go live together.", "Hatua ya mwisho: bonyeza Chapisha juu ya ukurasa. Salamu, maarifa na maswali vyote vinaanza kazi pamoja.")}
        </p>
      </CardContent>
    </Card>
  );
}
