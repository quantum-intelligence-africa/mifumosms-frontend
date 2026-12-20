import { useCallback, useEffect, useRef, useState } from "react";
import { Check, Plus, Sparkles, X, Ban, Pencil, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { quizApi, rows, type QuizCategory, type QuizQuestion, type QuizGenerationJob, type QuizGenerationProvider } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";

const STATUS_VARIANT: Record<string, "default" | "secondary" | "outline" | "destructive"> = {
  approved: "default", pending_review: "secondary", draft: "outline", disabled: "outline", rejected: "destructive",
};
const DIFFICULTIES = ["medium", "hard", "advanced"];
const ANY = "__any__";
// Rows per page the admin can pick — small by default for a snappy page, up to 10000 to review/clear a huge bank at once.
const PAGE_SIZES = [25, 50, 100, 250, 500, 1000, 2500, 5000, 10000];
const DEFAULT_PAGE_SIZE = 25;

export function QuizQuestions() {
  const tr = useTr();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [questions, setQuestions] = useState<QuizQuestion[]>([]);
  const [categories, setCategories] = useState<QuizCategory[]>([]);
  const [fStatus, setFStatus] = useState(ANY);
  const [fDifficulty, setFDifficulty] = useState(ANY);
  const [fCategory, setFCategory] = useState(ANY);
  const [search, setSearch] = useState("");   // raw text in the box
  const [query, setQuery] = useState("");     // debounced value actually sent to the server
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [count, setCount] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());  // ids ticked for bulk delete (cleared on any reload)
  const [bulkBusy, setBulkBusy] = useState(false);

  const [showCreate, setShowCreate] = useState(false);
  const [editing, setEditing] = useState<QuizQuestion | null>(null);
  const [showGen, setShowGen] = useState(false);
  const [activeJob, setActiveJob] = useState<QuizGenerationJob | null>(null);
  const pollRef = useRef<{ cancelled: boolean } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setSelected(new Set());  // the visible set is about to change — drop any ticked rows so a stale id can't be deleted
    const res = await quizApi.listQuestions({
      status: fStatus === ANY ? undefined : fStatus,
      difficulty: fDifficulty === ANY ? undefined : fDifficulty,
      category: fCategory === ANY ? undefined : fCategory,
      q: query || undefined,
      page, page_size: pageSize,
    });
    setQuestions(rows(res));
    setCount(res.success && res.data ? res.data.count : 0);
    setLoading(false);
  }, [fStatus, fDifficulty, fCategory, query, page, pageSize]);

  // Follow a background generation run to completion. Generation runs on the server regardless of the browser; this only
  // keeps the on-page banner in sync, so the admin can start a run, close the dialog, and keep working.
  const trackJob = useCallback((job: QuizGenerationJob) => {
    if (pollRef.current) pollRef.current.cancelled = true;
    const token = { cancelled: false };
    pollRef.current = token;
    setActiveJob(job);
    (async () => {
      let current = job;
      while (!token.cancelled && (current.status === "queued" || current.status === "running")) {
        await new Promise((r) => setTimeout(r, 3000));
        if (token.cancelled) return;
        const s = await quizApi.generationStatus(current.job);
        if (token.cancelled) return;
        if (!s.success || !s.data) continue;
        current = s.data;
        setActiveJob(s.data);
      }
      if (token.cancelled) return;
      if (current.status === "done") {
        toast({ title: tr(`Generated ${current.created} questions`, `Yametengenezwa maswali ${current.created}`),
                description: current.auto_approve ? tr("They're live now.", "Yako hewani sasa.") : tr("They're pending your review.", "Yanasubiri ukaguzi wako.") });
        setFStatus(ANY);
      } else if (current.status === "failed") {
        toast({ title: tr("Generation failed", "Kutengeneza kumeshindikana"), description: current.detail || current.error, variant: "destructive" });
      }
      load();
      // leave the finished state visible briefly, then clear the banner
      setTimeout(() => { if (!token.cancelled) setActiveJob(null); }, 4000);
    })();
  }, [load, toast, tr]);

  // trackJob's identity changes each render (useTr returns a fresh fn), so hold the latest via a ref and run the resume
  // effect ONCE on mount — otherwise it would re-fetch the job list on every render.
  const trackJobRef = useRef(trackJob);
  trackJobRef.current = trackJob;

  useEffect(() => { quizApi.listCategories().then((r) => setCategories(rows(r))); }, []);
  useEffect(() => { load(); }, [load]);

  // Debounce the search box into the query sent to the server; jump back to page 1 whenever a filter or the search changes.
  useEffect(() => {
    const t = setTimeout(() => setQuery(search.trim()), 350);
    return () => clearTimeout(t);
  }, [search]);
  useEffect(() => { setPage(1); }, [fStatus, fDifficulty, fCategory, query, pageSize]);
  // If approving/rejecting (or a filter) shrinks the bank below the current page, step back so we never strand an empty page.
  useEffect(() => {
    const tp = Math.max(1, Math.ceil(count / pageSize));
    if (!loading && page > tp) setPage(tp);
  }, [count, loading, page, pageSize]);

  // On mount, resume any run still in flight (survives a page reload or navigating away and back).
  useEffect(() => {
    let cancelled = false;
    quizApi.listGenerationJobs().then((r) => {
      if (cancelled) return;
      const jobs = r.success && r.data ? r.data : [];
      const live = jobs.find((j) => j.status === "running" || j.status === "queued");
      if (live) trackJobRef.current(live);
    });
    return () => { cancelled = true; if (pollRef.current) pollRef.current.cancelled = true; };
  }, []);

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

  const toggleOne = (id: string) => setSelected((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });
  const allOnPageSelected = questions.length > 0 && questions.every((q) => selected.has(q.id));
  const toggleAllOnPage = () => setSelected((prev) => {
    const next = new Set(prev);
    if (allOnPageSelected) questions.forEach((q) => next.delete(q.id));
    else questions.forEach((q) => next.add(q.id));
    return next;
  });

  const deleteSelected = async () => {
    const ids = [...selected];
    if (!ids.length) return;
    if (!window.confirm(tr(`Delete ${ids.length} selected question(s)? This cannot be undone.`,
                           `Futa maswali ${ids.length} uliyochagua? Hatua hii haiwezi kutenduliwa.`))) return;
    setBulkBusy(true);
    const res = await quizApi.bulkDeleteQuestions({ ids });
    setBulkBusy(false);
    if (res.success) { toast({ title: tr(`Deleted ${res.data?.deleted ?? ids.length}`, `Yamefutwa ${res.data?.deleted ?? ids.length}`) }); load(); }
    else toast({ title: tr("Could not delete", "Imeshindikana kufuta"), description: res.error, variant: "destructive" });
  };

  // Delete every question matching the CURRENT filters/search (all pages, not just what's on screen).
  const deleteAllMatching = async () => {
    if (!count) return;
    const scoped = fStatus !== ANY || fDifficulty !== ANY || fCategory !== ANY || !!query;
    const msg = scoped
      ? tr(`Delete all ${count} questions matching the current filters? This cannot be undone.`,
           `Futa maswali yote ${count} yanayolingana na vichujio vya sasa? Hatua hii haiwezi kutenduliwa.`)
      : tr(`Delete ALL ${count} questions in the bank? This cannot be undone.`,
           `Futa maswali YOTE ${count} kwenye hazina? Hatua hii haiwezi kutenduliwa.`);
    if (!window.confirm(msg)) return;
    setBulkBusy(true);
    const res = await quizApi.bulkDeleteQuestions({
      all: true,
      status: fStatus === ANY ? undefined : fStatus,
      difficulty: fDifficulty === ANY ? undefined : fDifficulty,
      category: fCategory === ANY ? undefined : fCategory,
      q: query || undefined,
    });
    setBulkBusy(false);
    if (res.success) { toast({ title: tr(`Deleted ${res.data?.deleted ?? count}`, `Yamefutwa ${res.data?.deleted ?? count}`) }); setPage(1); load(); }
    else toast({ title: tr("Could not delete", "Imeshindikana kufuta"), description: res.error, variant: "destructive" });
  };

  const totalPages = Math.max(1, Math.ceil(count / pageSize));
  const from = count === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(count, page * pageSize);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={search} onChange={(e) => setSearch(e.target.value)}
               placeholder={tr("Search questions or answers…", "Tafuta maswali au majibu…")}
               className="h-9 w-full sm:w-56" />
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

      {activeJob && (
        <Card className="border-primary/40 bg-primary/5">
          <CardContent className="flex items-center gap-3 p-3">
            <Sparkles className={`h-4 w-4 shrink-0 text-primary ${activeJob.status === "queued" || activeJob.status === "running" ? "animate-pulse" : ""}`} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">
                {activeJob.status === "done" ? tr(`Generated ${activeJob.created} questions`, `Yametengenezwa maswali ${activeJob.created}`)
                  : activeJob.status === "failed" ? tr("Generation stopped", "Kutengeneza kumesimama")
                  : tr("Generating questions in the background", "Inatengeneza maswali nyuma")}
                {activeJob.category_name ? ` · ${activeJob.category_name}` : ""}
              </p>
              <p className="text-xs text-muted-foreground">
                {activeJob.status === "running" || activeJob.status === "queued"
                  ? (activeJob.target > 0
                      ? tr(`${activeJob.created} of ${activeJob.target} so far — you can leave this page and keep working.`,
                           `${activeJob.created} kati ya ${activeJob.target} hadi sasa — unaweza kuondoka na kuendelea na kazi.`)
                      : tr("Working… you can leave this page and keep working.", "Inafanya kazi… unaweza kuondoka na kuendelea na kazi."))
                  : activeJob.status === "failed"
                    ? (activeJob.detail || activeJob.error || tr("Please try again.", "Tafadhali jaribu tena."))
                    : (activeJob.auto_approve ? tr("They're live now.", "Yako hewani sasa.") : tr("They're pending your review.", "Yanasubiri ukaguzi wako."))}
              </p>
            </div>
            {(activeJob.status === "running" || activeJob.status === "queued") && activeJob.target > 0 && (
              <span className="shrink-0 text-sm tabular-nums text-muted-foreground">
                {Math.min(100, Math.round((activeJob.created / activeJob.target) * 100))}%
              </span>
            )}
          </CardContent>
        </Card>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>
          {count === 1 ? tr("1 question", "swali 1") : tr(`${count} questions`, `maswali ${count}`)}
          {query ? tr(` matching “${query}”`, ` yanayolingana na “${query}”`) : ""}
        </span>
        <div className="flex items-center gap-2">
          {count > pageSize && <span className="tabular-nums">{tr(`${from}–${to} of ${count}`, `${from}–${to} kati ya ${count}`)}</span>}
          <span>{tr("Per page", "Kwa ukurasa")}</span>
          <Select value={String(pageSize)} onValueChange={(v) => setPageSize(Number(v))}>
            <SelectTrigger className="h-7 w-24"><SelectValue /></SelectTrigger>
            <SelectContent>
              {PAGE_SIZES.map((n) => <SelectItem key={n} value={String(n)}>{n.toLocaleString()}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {!loading && questions.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-md border bg-muted/30 px-3 py-2 text-xs">
          <label className="flex cursor-pointer items-center gap-2">
            <Checkbox checked={allOnPageSelected} onCheckedChange={toggleAllOnPage} />
            {tr("Select page", "Chagua ukurasa")}
          </label>
          <span className="text-muted-foreground">{tr(`${selected.size} selected`, `${selected.size} yamechaguliwa`)}</span>
          <div className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" disabled={bulkBusy || selected.size === 0}
                    onClick={deleteSelected} className="text-destructive hover:text-destructive">
              <Trash2 className="mr-1 h-3.5 w-3.5" />{tr("Delete selected", "Futa yaliyochaguliwa")}
            </Button>
            <Button size="sm" variant="outline" disabled={bulkBusy || count === 0}
                    onClick={deleteAllMatching} className="text-destructive hover:text-destructive">
              <Trash2 className="mr-1 h-3.5 w-3.5" />{tr(`Delete all (${count})`, `Futa yote (${count})`)}
            </Button>
          </div>
        </div>
      )}

      {loading ? <Skeleton className="h-48 w-full" /> : questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr("No questions match.", "Hakuna maswali yanayolingana.")}</p>
      ) : (
        <div className="space-y-2">
          {questions.map((q) => (
            <Card key={q.id} className={selected.has(q.id) ? "ring-1 ring-primary/40" : undefined}>
              <CardContent className="flex flex-wrap items-start justify-between gap-3 p-3">
                <Checkbox className="mt-1" checked={selected.has(q.id)} onCheckedChange={() => toggleOne(q.id)}
                          aria-label={tr("Select question", "Chagua swali")} />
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

      {count > pageSize && (
        <div className="flex items-center justify-between gap-2 pt-1">
          <span className="text-xs text-muted-foreground tabular-nums">{tr(`Page ${page} of ${totalPages}`, `Ukurasa ${page} wa ${totalPages}`)}</span>
          <div className="flex gap-1.5">
            <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage((p) => Math.max(1, p - 1))}>{tr("Previous", "Iliyopita")}</Button>
            <Button size="sm" variant="outline" disabled={page >= totalPages || loading} onClick={() => setPage((p) => p + 1)}>{tr("Next", "Ifuatayo")}</Button>
          </div>
        </div>
      )}

      {showCreate && <QuestionDialog categories={categories} onClose={() => setShowCreate(false)} onSaved={() => { setShowCreate(false); load(); }} />}
      {editing && <QuestionDialog categories={categories} question={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      {showGen && <GenerateDialog categories={categories} onClose={() => setShowGen(false)} onStarted={(job) => { setShowGen(false); trackJob(job); }} />}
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

function GenerateDialog({ categories, onClose, onStarted }: { categories: QuizCategory[]; onClose: () => void; onStarted: (job: QuizGenerationJob) => void }) {
  const tr = useTr();
  const { toast } = useToast();
  const [category, setCategory] = useState(categories[0]?.id ?? ALL_CATS);
  const [target, setTarget] = useState(50);
  const [autoApprove, setAutoApprove] = useState(true);
  const [topic, setTopic] = useState("");
  const [useWeb, setUseWeb] = useState(true);
  const [providerId, setProviderId] = useState("__platform_default__");
  const [providers, setProviders] = useState<QuizGenerationProvider[]>([]);
  const [providerLoadError, setProviderLoadError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    quizApi.listGenerationProviders().then((res) => {
      if (!active) return;
      if (res.success && res.data) setProviders(res.data);
      else setProviderLoadError(res.error || "provider list request failed");
    }).catch((error: unknown) => {
      if (active) setProviderLoadError(error instanceof Error ? error.message : "provider list request failed");
    });
    return () => { active = false; };
  }, []);

  // Fire-and-forget: kick off the run on the server and hand the job back to the page, which shows a live progress banner.
  // Generation keeps running on the worker whether or not this dialog (or the browser) stays open.
  const run = async () => {
    setBusy(true);
    const res = await quizApi.generateQuestions({
      category: category === ALL_CATS ? undefined : category,
      target, auto_approve: autoApprove, difficulty: "all",
      topic: topic.trim() || undefined, use_web: useWeb, language: "sw",
      provider_id: providerId === "__platform_default__" ? undefined : providerId,
    });
    setBusy(false);
    if (!res.success || !res.data) {
      toast({ title: tr("Could not start", "Imeshindikana kuanza"), description: res.error, variant: "destructive" });
      return;
    }
    toast({ title: tr("Generating in the background", "Inatengeneza nyuma"),
            description: tr("You can close this and keep working — progress shows on the Questions page.",
                            "Unaweza kufunga na kuendelea na kazi — maendeleo yanaonekana kwenye ukurasa wa Maswali.") });
    onStarted(res.data);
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
          <div className="space-y-1.5">
            <Label>{tr("AI provider", "Mtoa huduma wa AI")}</Label>
            <Select value={providerId} onValueChange={setProviderId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__platform_default__">
                  {tr("Current platform default", "Mtoa huduma chaguomsingi wa mfumo")}
                </SelectItem>
                {providers.map((provider) => (
                  <SelectItem key={provider.id} value={provider.id}>
                    {provider.name} ({provider.provider_type}{provider.model ? ` · ${provider.model}` : ""})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              {providerLoadError
                ? `${tr("Could not load configured providers.", "Imeshindikana kupakia watoa huduma.")} ${providerLoadError}`
                : tr("Choose Claude here to use it only for these quiz questions; other AI features keep their existing provider.",
                    "Chagua Claude hapa ili aitumike kwa maswali haya pekee; huduma nyingine za AI zitaendelea kutumia mtoa huduma wake wa sasa.")}
            </p>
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
            {busy ? tr("Starting…", "Inaanza…") : tr("Generate in background", "Tengeneza nyuma")}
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
