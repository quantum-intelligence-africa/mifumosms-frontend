import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Plus, Sparkles, X, Ban, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { quizApi, rows, type QuizCategory, type QuizQuestion } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  approved: "default", pending_review: "secondary", draft: "outline", disabled: "outline", rejected: "destructive",
};
const DIFFICULTIES = ["medium", "hard", "advanced"];
const ANY = "__any__";

export function QuizQuestions() {
  const tr = useTr();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [categories, setCategories] = useState<QuizCategory[]>([]);
  const [fStatus, setFStatus] = useState(ANY);
  const [fDifficulty, setFDifficulty] = useState(ANY);
  const [fCategory, setFCategory] = useState(ANY);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<QuizQuestion | null>(null);
  const [showGen, setShowGen] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await quizApi.listQuestions({
      status: fStatus === ANY ? undefined : fStatus,
      difficulty: fDifficulty === ANY ? undefined : fDifficulty,
      category: fCategory === ANY ? undefined : fCategory,
    });
    setQuestions(rows(res));
    setLoading(false);
  }, [fStatus, fDifficulty, fCategory]);

  useEffect(() => { quizApi.listCategories().then((r) => setCategories(rows(r))); }, []);
  useEffect(() => { load(); }, [load]);

  const review = async (q: QuizQuestion, action: "approve" | "reject" | "disable") => {
    setBusyId(q.id);
    let reason: string | undefined;
    if (action !== "approve") {
      reason = window.prompt(tr("Reason (optional)", "Sababu (si lazima)")) ?? undefined;
    }
    const res = await quizApi.reviewQuestion(q.id, action, reason);
    setBusyId(null);
    if (res.success) { toast({ title: tr("Updated", "Imesasishwa") }); load(); }
    else toast({ title: tr("Could not update", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  const catName = (q: QuizQuestion) => categories.find((c) => c.id === q.category)?.name || q.category_key;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={fStatus} onValueChange={setFStatus}>
          <SelectTrigger className="h-9 w-40"><SelectValue placeholder={tr("Status", "Hali")} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{tr("All statuses", "Hali zote")}</SelectItem>
            {["approved", "pending_review", "draft", "disabled", "rejected"].map((s) => (
              <SelectItem key={s} value={s} className="capitalize">{s.replace("_", " ")}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={fDifficulty} onValueChange={setFDifficulty}>
          <SelectTrigger className="h-9 w-36"><SelectValue placeholder={tr("Difficulty", "Ugumu")} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{tr("All levels", "Ngazi zote")}</SelectItem>
            {DIFFICULTIES.map((d) => <SelectItem key={d} value={d} className="capitalize">{d}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={fCategory} onValueChange={setFCategory}>
          <SelectTrigger className="h-9 w-44"><SelectValue placeholder={tr("Category", "Kundi")} /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ANY}>{tr("All categories", "Makundi yote")}</SelectItem>
            {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
          </SelectContent>
        </Select>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" onClick={() => setShowGen(true)}><Sparkles className="mr-1.5 h-4 w-4" />{tr("Generate with AI", "Tengeneza kwa AI")}</Button>
          <Button size="sm" onClick={() => setShowCreate(true)}><Plus className="mr-1.5 h-4 w-4" />{tr("Add question", "Ongeza swali")}</Button>
        </div>
      </div>

      {loading ? <Skeleton className="h-48 w-full" /> : questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr("No questions match.", "Hakuna maswali yanayolingana.")}</p>
      ) : (
        <div className="space-y-2">
          {questions.map((q) => (
            <Card key={q.id}>
              <CardContent className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant={STATUS_VARIANT[q.status] ?? "secondary"} className="capitalize">{q.status.replace("_", " ")}</Badge>
                    <Badge variant="outline" className="capitalize">{q.difficulty}</Badge>
                    <Badge variant="outline">{catName(q)}</Badge>
                    {q.source === "ai_generated" && <Badge variant="outline" className="gap-1"><Sparkles className="h-3 w-3" />AI</Badge>}
                    {q.accuracy !== null && <span className="text-xs text-muted-foreground">{q.accuracy}% {tr("correct", "sahihi")} ({q.times_asked})</span>}
                  </div>
                  <p className="mt-1.5 text-sm font-medium">{q.text_sw || q.text_en}</p>
                  {q.text_en && q.text_sw && <p className="text-xs text-muted-foreground">{q.text_en}</p>}
                  <p className="mt-1 text-xs"><span className="text-muted-foreground">{tr("Answer:", "Jibu:")} </span>{q.correct_answer_sw || q.correct_answer_en}</p>
                </div>
                <div className="flex gap-1.5">
                  <Button size="sm" variant="outline" disabled={busyId === q.id} onClick={() => setEditing(q)}>
                    <Pencil className="mr-1 h-3.5 w-3.5" />{tr("Edit", "Hariri")}
                  </Button>
                  {q.status !== "approved" && (
                    <Button size="sm" variant="outline" disabled={busyId === q.id} onClick={() => review(q, "approve")}>
                      <Check className="mr-1 h-3.5 w-3.5" />{tr("Approve", "Idhinisha")}
                    </Button>
                  )}
                  {q.status === "approved" && (
                    <Button size="sm" variant="outline" disabled={busyId === q.id} onClick={() => review(q, "disable")}>
                      <Ban className="mr-1 h-3.5 w-3.5" />{tr("Disable", "Zima")}
                    </Button>
                  )}
                  {q.status !== "rejected" && (
                    <Button size="sm" variant="ghost" disabled={busyId === q.id} onClick={() => review(q, "reject")}>
                      <X className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {showCreate && <QuestionDialog categories={categories} onClose={() => setShowCreate(false)} onSaved={() => { setShowCreate(false); load(); }} />}
      {editing && <QuestionDialog categories={categories} question={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {showGen && <GenerateDialog categories={categories} onClose={() => setShowGen(false)} onDone={() => { setShowGen(false); setFStatus(ANY); load(); }} />}
    </div>
  );
}

function QuestionDialog({ categories, question, onClose, onSaved }: { categories: QuizCategory[]; question?: QuizQuestion; onClose: () => void; onSaved: () => void }) {
  const tr = useTr();
  const { toast } = useToast();
  const editing = !!question;
  const [category, setCategory] = useState(question?.category ?? categories[0]?.id ?? "");
  const [difficulty, setDifficulty] = useState<string>(question?.difficulty ?? "medium");
  const [textSw, setTextSw] = useState(question?.text_sw ?? "");
  const [textEn, setTextEn] = useState(question?.text_en ?? "");
  const [ansSw, setAnsSw] = useState(question?.correct_answer_sw ?? "");
  const [ansEn, setAnsEn] = useState(question?.correct_answer_en ?? "");
  const [keyPoints, setKeyPoints] = useState((question?.key_points ?? []).join("\n"));
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const body = {
      category, difficulty: difficulty as QuizQuestion["difficulty"],
      text_sw: textSw, text_en: textEn, correct_answer_sw: ansSw, correct_answer_en: ansEn,
      key_points: keyPoints.split("\n").map((s) => s.trim()).filter(Boolean),
    };
    const res = editing ? await quizApi.updateQuestion(question!.id, body) : await quizApi.createQuestion(body);
    setSaving(false);
    if (res.success) {
      toast({ title: editing ? tr("Question updated", "Swali limesasishwa") : tr("Question added (pending review)", "Swali limeongezwa (linasubiri ukaguzi)") });
      onSaved();
    } else toast({ title: tr("Could not save", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{editing ? tr("Edit question", "Hariri swali") : tr("Add a question", "Ongeza swali")}</DialogTitle></DialogHeader>
        {editing && question?.source === "ai_generated" && (
          <p className="text-xs text-muted-foreground">
            {tr("AI-drafted — review and edit the wording and answer, then approve.",
                "Imetungwa na AI — kagua na hariri maneno na jibu, kisha idhinisha.")}
          </p>
        )}
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>{tr("Category", "Kundi")}</Label>
              <Select value={category} onValueChange={setCategory}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>{tr("Difficulty", "Ugumu")}</Label>
              <Select value={difficulty} onValueChange={setDifficulty}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{DIFFICULTIES.map((d) => <SelectItem key={d} value={d} className="capitalize">{d}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
          <Field label={tr("Question (Kiswahili)", "Swali (Kiswahili)")} value={textSw} onChange={setTextSw} />
          <Field label={tr("Question (English)", "Swali (Kiingereza)")} value={textEn} onChange={setTextEn} />
          <Field label={tr("Correct answer (Kiswahili)", "Jibu sahihi (Kiswahili)")} value={ansSw} onChange={setAnsSw} />
          <Field label={tr("Correct answer (English)", "Jibu sahihi (Kiingereza)")} value={ansEn} onChange={setAnsEn} />
          <Field label={tr("Key points (one per line)", "Hoja muhimu (moja kwa mstari)")} value={keyPoints} onChange={setKeyPoints} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{tr("Cancel", "Ghairi")}</Button>
          <Button onClick={save} disabled={saving || !category}>{saving ? tr("Saving…", "Inahifadhi…") : tr("Save", "Hifadhi")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const ALL_CATS = "__all__";

function GenerateDialog({ categories, onClose, onDone }: { categories: QuizCategory[]; onClose: () => void; onDone: () => void }) {
  const tr = useTr();
  const { toast } = useToast();
  const [category, setCategory] = useState(categories[0]?.id ?? ALL_CATS);
  const [target, setTarget] = useState(50);
  const [autoApprove, setAutoApprove] = useState(true);
  const [topic, setTopic] = useState("");
  const [useWeb, setUseWeb] = useState(true);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(0);
  const cancelled = useRef(false);
  useEffect(() => () => { cancelled.current = true; }, []);

  const run = async () => {
    setBusy(true);
    setProgress(0);
    const res = await quizApi.generateQuestions({
      category: category === ALL_CATS ? undefined : category,
      target, auto_approve: autoApprove, difficulty: "all",
      topic: topic.trim() || undefined, use_web: useWeb,
    });
    if (!res.success || !res.data) {
      setBusy(false);
      toast({ title: tr("Could not generate", "Imeshindikana kutengeneza"), description: res.error, variant: "destructive" });
      return;
    }
    // Bulk generation runs in the background (online sources + many AI calls); poll until it finishes.
    const jobId = res.data.job;
    const deadline = Date.now() + Math.min(40, Math.max(5, Math.ceil(target / 20))) * 60000;
    while (Date.now() < deadline) {
      await new Promise((r) => setTimeout(r, 3000));
      if (cancelled.current) return;
      const s = await quizApi.generationStatus(jobId);
      if (cancelled.current) return;
      if (!s.success || !s.data) continue;
      setProgress(s.data.created);
      if (s.data.status === "done") {
        setBusy(false);
        const where = autoApprove ? tr("They are live now.", "Yako hewani sasa.") : tr("They are pending your review.", "Yanasubiri ukaguzi wako.");
        toast({ title: tr(`Generated ${s.data.created} questions`, `Yametengenezwa maswali ${s.data.created}`), description: where });
        onDone();
        return;
      }
      if (s.data.status === "failed") {
        setBusy(false);
        toast({ title: tr("Could not generate", "Imeshindikana kutengeneza"), description: s.data.detail || s.data.error, variant: "destructive" });
        return;
      }
    }
    setBusy(false);
    toast({ title: tr("Still generating in the background", "Bado inatengeneza nyuma"), description: tr("It keeps running — refresh the list in a bit to see more.", "Inaendelea — onyesha upya orodha baadaye kuona zaidi.") });
    onDone();
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{tr("Generate questions with AI", "Tengeneza maswali kwa AI")}</DialogTitle></DialogHeader>
        <p className="text-xs text-muted-foreground">
          {tr("Builds a bank across all difficulty levels, grounded in online sources (Wikipedia, English + Swahili) and any material you added, skipping duplicates. The bigger the approved bank, the more each caller gets a different random set.",
              "Hujenga hazina katika ngazi zote za ugumu, ikitokana na vyanzo vya mtandaoni (Wikipedia, Kiingereza + Kiswahili) na maarifa uliyoongeza, ikiruka marudio. Kadiri hazina iliyoidhinishwa inavyokuwa kubwa, ndivyo kila mpigaji anavyopata seti tofauti kwa nasibu.")}
        </p>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>{tr("Category", "Kundi")}</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_CATS}>{tr("All categories", "Makundi yote")}</SelectItem>
                {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>{tr("How many to generate", "Idadi ya kutengeneza")}</Label>
            <Input type="number" min={1} max={50000} value={target}
                   onChange={(e) => setTarget(Math.max(1, Math.min(50000, Number(e.target.value) || 1)))} />
            <p className="text-[11px] text-muted-foreground">
              {tr("Spread across all levels. Large numbers run for a while in the background (many AI calls). Start a few hundred, then scale up.",
                  "Inasambazwa katika ngazi zote. Idadi kubwa huendeshwa kwa muda nyuma (miito mingi ya AI). Anza mia chache, kisha ongeza.")}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label>{tr("Topic (optional)", "Mada (hiari)")}</Label>
            <Input value={topic} onChange={(e) => setTopic(e.target.value)}
                   placeholder={tr("e.g. Mount Kilimanjaro, solar system…", "mf. Mlima Kilimanjaro, mfumo wa jua…")} />
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="space-y-0.5 pr-3">
              <Label className="cursor-pointer">{tr("Approve automatically", "Idhinisha kiotomatiki")}</Label>
              <p className="text-[11px] text-muted-foreground">
                {tr("Make them askable immediately (needed at scale). Off = saved for your review first.",
                    "Yafanye yaweze kuulizwa mara moja (inahitajika kwa wingi). Zima = yahifadhiwe kwa ukaguzi kwanza.")}
              </p>
            </div>
            <Switch checked={autoApprove} onCheckedChange={setAutoApprove} />
          </div>
          <div className="flex items-center justify-between rounded-md border p-3">
            <div className="space-y-0.5 pr-3">
              <Label className="cursor-pointer">{tr("Use online sources", "Tumia vyanzo vya mtandaoni")}</Label>
              <p className="text-[11px] text-muted-foreground">
                {tr("Pull real, citable facts from the web (Tanzania + worldwide).",
                    "Vuta ukweli halisi unaoweza kuthibitishwa kutoka mtandaoni (Tanzania + dunia nzima).")}
              </p>
            </div>
            <Switch checked={useWeb} onCheckedChange={setUseWeb} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>{tr("Cancel", "Ghairi")}</Button>
          <Button onClick={run} disabled={busy}>
            <Sparkles className="mr-1.5 h-4 w-4" />
            {busy ? (progress ? tr(`Generating… ${progress}/${target}`, `Inatengeneza… ${progress}/${target}`) : tr("Generating…", "Inatengeneza…")) : tr("Generate", "Tengeneza")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Textarea value={value} onChange={(e) => onChange(e.target.value)} rows={2} />
    </div>
  );
}
