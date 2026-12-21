// "Teach it": paste text (or give a web address) and SENDA drafts the assistant's purpose, tone, greeting, goodbye and facts, for review.
// Below it, "Learn from your calls": questions callers asked that the assistant could not answer; the owner writes the true answer.
// Nothing here changes what callers hear: it all goes to the DRAFT, which is published separately.
import { useEffect, useRef, useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/hooks/useLanguage";
import { aiKey } from "@/i18n/aiAgent";
import { aiAgentApi, type AgentConfig, type AgentSettings, type LearnResult, type ProviderInfo, type TeachJob, type TeachProposal } from "@/services/aiAgentApi";
import { describeError } from "@/services/callCenterApi";
import { AIQuestionsFromTraining } from "@/components/callcenter/AIQuestionsFromTraining";
import { StepBadge } from "@/components/callcenter/StepBadge";
import { useTr } from "@/components/voice/quiz/tr";

interface Props {
  config: AgentConfig;
  settings: AgentSettings;
  meta: { name: string; purpose: string; personality: string };
  /** Called after the draft changed on the server, so the page reloads it. */
  onChanged: () => void;
  /** The AI providers that can write text; the owner may pick a different one for teaching than the assistant answers calls with. */
  providers: ProviderInfo[];
  /** Opens the "Questions & scoring" tab. */
  onOpenQuestions?: () => void;
}

const SAME = "__same__";
const savedChoice = (id: string): { provider: string; model: string } => {
  try {
    return { provider: SAME, model: "", ...JSON.parse(localStorage.getItem(`senda_teach_ai:${id}`) || "{}") };
  } catch {
    return { provider: SAME, model: "" };
  }
};

const MAX_KNOWLEDGE = 12000;

/** Wait for a background job: asks every 2 seconds, up to about ten minutes (a long text on a slow AI provider takes a while). */
async function waitFor<T>(jobId: string, onProgress?: (p: { done: number; total: number }) => void): Promise<TeachJob<T>> {
  for (let i = 0; i < 300; i++) {
    const res = await aiAgentApi.teach.job<T>(jobId);
    if (res.success && res.data && (res.data.status === "done" || res.data.status === "failed")) return res.data;
    if (res.success && res.data?.progress) onProgress?.(res.data.progress);
    await new Promise((r) => setTimeout(r, 2000));
  }
  return { id: jobId, kind: "teach", status: "failed", error: "It is taking too long. Try again in a moment.", result: null };
}

export function AITeachPanel({ config, settings, meta, onChanged, providers, onOpenQuestions }: Props) {
  const { t } = useLanguage();
  const { toast } = useToast();
  const tr = useTr();
  const archived = config.status === "archived";

  // which AI does the reading (remembered on this computer)
  const reasoningProviders = providers.filter((p) => p.roles.includes("reasoning"));
  const [aiProvider, setAiProvider] = useState(() => savedChoice(config.id).provider);
  const [aiModel, setAiModel] = useState(() => savedChoice(config.id).model);
  const choice = () => ({ provider_id: aiProvider === SAME ? undefined : aiProvider, model: aiModel.trim() || undefined });
  const remember = (provider: string, model: string) => {
    setAiProvider(provider);
    setAiModel(model);
    try {
      localStorage.setItem(`senda_teach_ai:${config.id}`, JSON.stringify({ provider, model }));
    } catch {
      /* storage can be blocked: the choice is simply not remembered */
    }
  };

  // the models the chosen provider really offers (so nobody has to guess a model name)
  const [models, setModels] = useState<{ provider: string; list: string[] } | null>(null);
  const [modelsError, setModelsError] = useState("");
  useEffect(() => {
    let alive = true;
    setModels(null);
    setModelsError("");
    void aiAgentApi.teach.models(config.id, aiProvider === SAME ? undefined : aiProvider).then((res) => {
      if (!alive) return;
      if (res.success && res.data) setModels({ provider: res.data.provider, list: res.data.models });
      else setModelsError(describeError(res));
    });
    return () => {
      alive = false;
    };
  }, [config.id, aiProvider]);

  // teach
  const [text, setText] = useState("");
  const [url, setUrl] = useState("");
  const [mode, setMode] = useState<"replace" | "merge">(settings.knowledge.trim() ? "merge" : "replace");
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<TeachProposal | null>(null);
  const [saving, setSaving] = useState(false);
  const draftRef = useRef<HTMLDivElement>(null);
  // a new draft is shown right away: bring step 2 into view
  useEffect(() => {
    if (draft) draftRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [draft]);

  // learn
  const [days, setDays] = useState(30);
  const [looking, setLooking] = useState(false);
  const [learned, setLearned] = useState<LearnResult | null>(null);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [learnError, setLearnError] = useState("");

  const teach = async (fromDocs = false) => {
    setWorking(true);
    setProgress(null);
    setError("");
    setDraft(null);
    const start = await aiAgentApi.teach.start(config.id, { text, url: url.trim() || undefined, from_knowledge: fromDocs || undefined, mode, ...choice() });
    if (!start.success || !start.data) {
      setWorking(false);
      setError(describeError(start) || t(aiKey("ai.teach.failed")));
      return;
    }
    const job = await waitFor<TeachProposal>(start.data.id, setProgress);
    setWorking(false);
    setProgress(null);
    if (job.status === "done" && job.result) setDraft(job.result);
    else setError(job.error || t(aiKey("ai.teach.failed")));
  };

  const applyDraft = async () => {
    if (!draft) return;
    setSaving(true);
    const res = await aiAgentApi.agents.update(config.id, {
      name: meta.name,
      purpose: draft.purpose,
      personality: draft.personality,
      settings: {
        ...settings,
        greeting: draft.greeting,
        closing: draft.closing,
        knowledge: draft.knowledge,
        default_language: settings.languages.includes(draft.language) ? draft.language : settings.default_language,
      },
    });
    setSaving(false);
    if (res.success) {
      toast({ title: t(aiKey("ai.teach.saved")) });
      setDraft(null);
      setText("");
      setUrl("");
      onChanged();
    } else {
      setError(describeError(res) || t(aiKey("ai.teach.failed")));
    }
  };

  const look = async () => {
    setLooking(true);
    setLearnError("");
    setLearned(null);
    setAnswers({});
    const start = await aiAgentApi.teach.learn(config.id, days, choice());
    if (!start.success || !start.data) {
      setLooking(false);
      setLearnError(describeError(start) || t(aiKey("ai.learn.failed")));
      return;
    }
    const job = await waitFor<LearnResult>(start.data.id);
    setLooking(false);
    if (job.status === "done" && job.result) setLearned(job.result);
    else setLearnError(job.error || t(aiKey("ai.learn.failed")));
  };

  const submitAnswers = async (dismiss: string[] = []) => {
    const items = Object.entries(answers).filter(([, a]) => a.trim()).map(([question, answer]) => ({ question, answer: answer.trim() }));
    if (!items.length && !dismiss.length) return;
    const res = await aiAgentApi.teach.apply(config.id, { items, dismiss });
    if (res.success && res.data) {
      if (items.length) toast({ title: t(aiKey("ai.learn.added"), { n: res.data.added }) });
      const done = new Set([...items.map((i) => i.question), ...dismiss]);
      setLearned((prev) => (prev ? { ...prev, questions: prev.questions.filter((q) => !done.has(q.question)) } : prev));
      setAnswers((prev) => Object.fromEntries(Object.entries(prev).filter(([q]) => !done.has(q))));
      if (items.length) onChanged();
    } else {
      setLearnError(describeError(res) || t(aiKey("ai.learn.failed")));
    }
  };

  const edit = (key: keyof Pick<TeachProposal, "purpose" | "personality" | "greeting" | "closing" | "knowledge">, value: string) =>
    setDraft((d) => (d ? { ...d, [key]: value } : d));

  const trained = settings.knowledge.trim().length > 0;
  const questionsOn = Boolean(settings.quiz?.enabled);
  const chosenAi = `${aiProvider === SAME ? tr("the assistant's own AI", "AI ya msaidizi mwenyewe") : (reasoningProviders.find((p) => p.id === aiProvider)?.name ?? "")}${aiModel.trim() ? ` · ${aiModel.trim()}` : ""}`;

  return (
    <div className="space-y-4">
      {/* where things stand, at a glance */}
      <div className="grid gap-2 sm:grid-cols-3">
        {[
          { n: 1, done: trained, label: tr("Knowledge", "Maarifa"), hint: trained ? tr("Taught", "Amefundishwa") : tr("Not taught yet", "Bado hajafundishwa") },
          { n: 2, done: Boolean(settings.greeting?.trim()), label: tr("Greeting and goodbye", "Salamu na kuaga"), hint: settings.greeting?.trim() ? tr("Written", "Imeandikwa") : tr("Standard greeting is used", "Salamu ya kawaida inatumika") },
          { n: 3, done: questionsOn, label: tr("Questions", "Maswali"), hint: questionsOn ? tr("Question calls on", "Simu za maswali zimewashwa") : tr("Off", "Zimezimwa") },
        ].map((s) => (
          <div key={s.n} className="flex items-center gap-3 rounded-lg border border-border bg-card p-3">
            <StepBadge n={s.n} done={s.done} />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{s.label}</p>
              <p className="truncate text-xs text-muted-foreground">{s.hint}</p>
            </div>
          </div>
        ))}
      </div>

      {/* STEP 1: give it knowledge */}
      <Card>
        <CardContent className="space-y-4 p-4">
          <div className="flex items-start gap-3">
            <StepBadge n={1} done={trained && !draft} />
            <div>
              <h3 className="text-base font-semibold">{tr("Teach it", "Mfundishe")}</h3>
              <p className="mt-1 text-sm text-muted-foreground">
                {tr("Paste what it should know or how it should behave, add a web address, or use the documents in the Knowledge tab. SENDA writes a draft. Nothing is saved until you approve it in step 2.",
                    "Bandika kile anachopaswa kujua au jinsi ya kuwa, weka anwani ya tovuti, au tumia nyaraka za kichupo cha Maarifa. SENDA huandika rasimu. Hakuna kinachohifadhiwa hadi uikubali kwenye hatua ya 2.")}
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="teach-text">{t(aiKey("ai.teach.paste"))}</Label>
            <Textarea id="teach-text" rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={t(aiKey("ai.teach.paste_ph"))} disabled={archived || working} />
            <p className="text-xs text-muted-foreground">{tr(`${text.trim().length} characters. At least 40 are needed.`, `Herufi ${text.trim().length}. Zinahitajika angalau 40.`)}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="teach-url">{t(aiKey("ai.teach.url"))}</Label>
            <Input id="teach-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder={t(aiKey("ai.teach.url_ph"))} disabled={archived || working} />
          </div>

          <fieldset className="grid gap-2 sm:grid-cols-2" disabled={working}>
            <legend className="sr-only">{tr("What to do with what it already knows", "Afanye nini na anachojua tayari")}</legend>
            {(["replace", "merge"] as const).map((m) => (
              <label key={m} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${mode === m ? "border-primary bg-primary/5" : "border-border"}`}>
                <input type="radio" name="teach-mode" className="mt-1" checked={mode === m} onChange={() => setMode(m)} />
                <span>
                  <span className="block font-medium">{m === "replace" ? tr("Start fresh", "Anza upya") : tr("Add to what it knows", "Ongeza kwa anachojua")}</span>
                  <span className="block text-xs text-muted-foreground">
                    {m === "replace" ? tr("Replaces what it was taught before.", "Inabadilisha alichofundishwa awali.") : tr("Keeps what it was taught and adds the new facts.", "Inabaki na alichofundishwa na kuongeza ukweli mpya.")}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>

          <div className="flex flex-wrap items-center gap-3">
            <Button onClick={() => void teach()} disabled={archived || working || (text.trim().length < 40 && !url.trim())}>
              {working
                ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{progress && progress.total > 1 ? t(aiKey("ai.teach.progress"), { done: Math.min(progress.done + 1, progress.total), total: progress.total }) : t(aiKey("ai.teach.working"))}</>
                : <><Sparkles className="mr-2 h-4 w-4" />{tr("Write the draft from this text", "Andika rasimu kutoka maandishi haya")}</>}
            </Button>
            <Button variant="outline" onClick={() => void teach(true)} disabled={archived || working}>
              {tr("Use my uploaded documents instead", "Tumia nyaraka nilizopakia")}
            </Button>
          </div>
          {error && <p role="alert" className="rounded-md bg-red-50 p-3 text-sm text-red-800">{error}</p>}

          <details className="rounded-md border border-border p-3">
            <summary className="cursor-pointer text-sm">
              <span className="font-medium">{tr("AI that reads and writes", "AI inayosoma na kuandika")}</span>
              <span className="text-muted-foreground">: {chosenAi}</span>
            </summary>
            <div className="mt-3 space-y-2">
              <div className="flex flex-wrap items-end gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="teach-ai">{t(aiKey("ai.teach.ai"))}</Label>
                  <select id="teach-ai" value={aiProvider} onChange={(e) => remember(e.target.value, e.target.value === aiProvider ? aiModel : "")} disabled={working} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                    <option value={SAME}>{t(aiKey("ai.teach.ai_same"))}</option>
                    {reasoningProviders.map((p) => (
                      <option key={p.id} value={p.id} disabled={p.is_active === false}>{p.is_active === false ? t(aiKey("ai.teach.ai_off"), { name: p.name }) : p.name}</option>
                    ))}
                  </select>
                </div>
                <div className="min-w-[220px] flex-1 space-y-1.5">
                  <Label htmlFor="teach-model">{t(aiKey("ai.teach.model"))}</Label>
                  <Input id="teach-model" list="teach-models" value={aiModel} onChange={(e) => remember(aiProvider, e.target.value)} placeholder={t(aiKey("ai.teach.model_ph"))} disabled={working} />
                  <datalist id="teach-models">{models?.list.map((m) => <option key={m} value={m} />)}</datalist>
                </div>
              </div>
              {models && models.list.length > 0 && <p className="text-xs text-muted-foreground">{t(aiKey("ai.teach.models_loaded"), { n: models.list.length, provider: models.provider })}</p>}
              {models && aiModel.trim() && models.list.length > 0 && !models.list.includes(aiModel.trim()) && (
                <p className="text-xs text-amber-700">{t(aiKey("ai.teach.model_unknown"), { provider: models.provider })}</p>
              )}
              {modelsError && <p className="text-xs text-amber-700">{t(aiKey("ai.teach.models_failed"), { reason: modelsError })}</p>}
              <p className="text-xs text-muted-foreground">
                {tr("This AI writes the draft and also writes the questions in step 3. Your choice is remembered on this computer.",
                    "AI hii huandika rasimu na pia maswali ya hatua ya 3. Chaguo lako linakumbukwa kwenye kompyuta hii.")}
              </p>
              {reasoningProviders.filter((p) => p.is_active !== false).length < 2 && <p className="text-xs text-amber-700">{t(aiKey("ai.teach.ai_missing"))}</p>}
            </div>
          </details>
        </CardContent>
      </Card>

      {/* STEP 2: review the draft */}
      {draft ? (
        <Card ref={draftRef} className="border-primary/40">
          <CardContent className="space-y-4 p-4">
            <div className="flex items-start gap-3">
              <StepBadge n={2} />
              <div>
                <h3 className="text-base font-semibold">{tr("Check the draft and save it", "Kagua rasimu kisha uihifadhi")}</h3>
                <p className="mt-1 text-sm text-muted-foreground">{tr("Change anything you like. It is saved to the assistant only when you press Save. Callers keep hearing the published version until you publish.", "Badilisha unachotaka. Inahifadhiwa kwa msaidizi ukibonyeza Hifadhi tu. Wapigaji wanaendelea kusikia toleo lililochapishwa hadi uchapishe.")}</p>
              </div>
            </div>
            {draft.warnings.length > 0 && (
              <div className="rounded-md bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-medium">{t(aiKey("ai.teach.warnings"))}</p>
                <ul className="ml-5 list-disc">{draft.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              </div>
            )}
            {draft.gaps.length > 0 && (
              <details className="rounded-md bg-blue-50 p-3 text-sm text-blue-900">
                <summary className="cursor-pointer font-medium">{t(aiKey("ai.teach.gaps"))} ({draft.gaps.length})</summary>
                <ul className="ml-5 mt-2 list-disc">{draft.gaps.map((g) => <li key={g}>{g}</li>)}</ul>
              </details>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5"><Label>{t(aiKey("ai.purpose"))}</Label><Textarea rows={3} value={draft.purpose} onChange={(e) => edit("purpose", e.target.value)} maxLength={300} /></div>
              <div className="space-y-1.5"><Label>{t(aiKey("ai.personality"))}</Label><Textarea rows={3} value={draft.personality} onChange={(e) => edit("personality", e.target.value)} maxLength={300} /></div>
              <div className="space-y-1.5"><Label>{t(aiKey("ai.f.greeting"))}</Label><Textarea rows={3} value={draft.greeting} onChange={(e) => edit("greeting", e.target.value)} maxLength={600} /></div>
              <div className="space-y-1.5"><Label>{t(aiKey("ai.f.closing"))}</Label><Textarea rows={3} value={draft.closing} onChange={(e) => edit("closing", e.target.value)} maxLength={400} /></div>
            </div>
            <div className="space-y-1.5">
              <Label>{t(aiKey("ai.f.knowledge"))}</Label>
              <Textarea rows={14} value={draft.knowledge} onChange={(e) => edit("knowledge", e.target.value)} />
              <p className={`text-xs ${draft.knowledge.length > MAX_KNOWLEDGE ? "text-red-700" : "text-muted-foreground"}`}>{t(aiKey("ai.teach.chars"), { n: draft.knowledge.length, max: MAX_KNOWLEDGE })}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button onClick={() => void applyDraft()} disabled={saving || draft.knowledge.length > MAX_KNOWLEDGE || !draft.knowledge.trim()}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{tr("Save to the assistant", "Hifadhi kwa msaidizi")}
              </Button>
              <Button variant="outline" onClick={() => setDraft(null)} disabled={saving}>{t(aiKey("ai.teach.discard"))}</Button>
            </div>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex items-center gap-3 p-4">
            <StepBadge n={2} done={trained} />
            <p className="text-sm text-muted-foreground">
              {trained
                ? tr("Saved. The assistant knows what you taught it. Teach it again above to change it.", "Imehifadhiwa. Msaidizi anajua ulichomfundisha. Mfundishe tena juu ili kubadilisha.")
                : tr("Your draft appears here once step 1 finishes. You check it, then save it.", "Rasimu yako itaonekana hapa hatua ya 1 ikikamilika. Unaikagua kisha unaihifadhi.")}
            </p>
          </CardContent>
        </Card>
      )}

      {/* STEP 3: questions */}
      <AIQuestionsFromTraining config={config} settings={settings} onChanged={onChanged} onOpenQuestions={() => onOpenQuestions?.()} step={3} draftPending={Boolean(draft)} />

      {/* extra: learn from calls */}
      <Card>
        <CardContent className="p-4">
          <details className="group">
            <summary className="flex cursor-pointer list-none items-start justify-between gap-3">
              <span>
                <span className="block text-base font-semibold">{t(aiKey("ai.learn.title"))}</span>
                <span className="mt-1 block text-sm text-muted-foreground">{t(aiKey("ai.learn.help"))}</span>
              </span>
              <span className="shrink-0 text-xs text-primary group-open:hidden">{tr("Open", "Fungua")}</span>
            </summary>
            <div className="mt-4 space-y-4">
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="learn-days">{t(aiKey("ai.learn.days"))}</Label>
              <select id="learn-days" value={days} onChange={(e) => setDays(Number(e.target.value))} className="h-9 rounded-md border border-input bg-background px-2 text-sm">
                {[7, 30, 90].map((d) => <option key={d} value={d}>{t(aiKey(`ai.learn.d${d}`))}</option>)}
              </select>
            </div>
            <Button variant="outline" onClick={() => void look()} disabled={archived || looking}>
              {looking ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />{t(aiKey("ai.learn.working"))}</> : t(aiKey("ai.learn.find"))}
            </Button>
          </div>
          {learnError && <p role="alert" className="text-sm text-red-700">{learnError}</p>}
          {learned && (
            <div className="space-y-3">
              {learned.note && <p className="text-xs text-muted-foreground">{learned.note}</p>}
              {learned.questions.length === 0 && <p className="text-sm text-muted-foreground">{t(aiKey("ai.learn.none"))}</p>}
              {learned.questions.map((q) => (
                <div key={q.question} className="space-y-2 rounded-lg border border-border p-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-medium">{q.question}</p>
                    <span className="text-xs text-muted-foreground">{t(aiKey("ai.learn.asked"), { n: q.count })} · {t(aiKey(q.why === "handed_over" ? "ai.learn.handed" : "ai.learn.not_sure"))}</span>
                  </div>
                  {q.examples.slice(0, 2).map((e) => <p key={e.call_id + e.text} className="text-xs italic text-muted-foreground">“{e.text}”</p>)}
                  <Textarea rows={2} value={answers[q.question] ?? ""} onChange={(e) => setAnswers((prev) => ({ ...prev, [q.question]: e.target.value }))} placeholder={t(aiKey("ai.learn.answer_ph"))} maxLength={500} />
                  <Button size="sm" variant="ghost" onClick={() => void submitAnswers([q.question])}>{t(aiKey("ai.learn.ignore"))}</Button>
                </div>
              ))}
              {learned.questions.length > 0 && (
                <Button onClick={() => void submitAnswers()} disabled={!Object.values(answers).some((a) => a.trim())}>{t(aiKey("ai.learn.add"))}</Button>
              )}
            </div>
          )}
            </div>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
