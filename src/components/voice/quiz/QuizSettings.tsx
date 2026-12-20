import { useEffect, useState } from "react";
import { Rocket, Save, Pause } from "lucide-react";
import { voiceApi } from "@/services/voiceApi";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { quizApi, type QuizConfig } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";

type Props = { config: QuizConfig; onChange: (c: QuizConfig) => void; onReload: () => void };

const EDITABLE: (keyof QuizConfig)[] = [
  "name", "default_language", "greeting_sw", "greeting_en", "rules_intro_sw", "rules_intro_en", "personality",
  "questions_per_session", "pct_medium", "pct_hard", "pct_advanced", "adaptive_difficulty", "marks_per_question",
  "partial_credit", "passing_score", "max_attempts_per_participant_per_day", "max_participants_per_day",
  "repeat_question_cooldown_days", "record_calls", "require_consent", "recording_notice_sw", "recording_notice_en",
  "rewards_enabled", "require_reward_approval", "tts_model", "tts_voice_sw", "tts_voice_en", "stt_model",
  "llm_model", "grading_model", "speaking_speed",
];

export function QuizSettings({ config, onChange, onReload }: Props) {
  const tr = useTr();
  const { toast } = useToast();
  const [form, setForm] = useState<QuizConfig>(config);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<Array<{ id: string; phone_number: string; display_name: string }>>([]);

  useEffect(() => {
    voiceApi.get<Array<{ id: string; phone_number: string; display_name: string }>>("/voice/accounts/")
      .then((r) => { if (r.success && Array.isArray(r.data)) setAccounts(r.data); });
  }, []);

  const set = <K extends keyof QuizConfig>(k: K, v: QuizConfig[K]) => setForm((f) => ({ ...f, [k]: v }));

  const setVoiceAccount = async (accountId: string | null) => {
    setBusy(true);
    const res = await quizApi.updateConfig(config.id, { voice_account: accountId });
    setBusy(false);
    if (res.success && res.data) { onChange(res.data); setForm(res.data); }
    else toast({ title: tr("Could not attach the number", "Imeshindikana kuambatanisha namba"), description: res.error, variant: "destructive" });
  };

  const save = async () => {
    setSaving(true);
    const body: Partial<QuizConfig> = {};
    for (const k of EDITABLE) (body as Record<string, unknown>)[k] = form[k];
    const res = await quizApi.updateConfig(config.id, body);
    setSaving(false);
    if (res.success && res.data) { onChange(res.data); setForm(res.data); toast({ title: tr("Saved", "Imehifadhiwa") }); }
    else toast({ title: tr("Could not save", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  const action = async (a: "publish" | "pause") => {
    setBusy(true);
    const res = await quizApi.configAction(config.id, a);
    setBusy(false);
    if (res.success && res.data) { onChange(res.data); setForm(res.data); toast({ title: a === "publish" ? tr("Published", "Imechapishwa") : tr("Paused", "Imesimamishwa") }); }
    else toast({ title: tr("Could not update", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  const setNumber = async (enabled: boolean) => {
    setBusy(true);
    const res = await quizApi.setNumber(config.id, enabled);
    setBusy(false);
    if (res.success) {
      toast({ title: enabled ? tr("Quiz is live on the number", "Jaribio liko hewani kwenye namba") : tr("Taken offline", "Limeondolewa hewani"),
              description: res.data?.warning || undefined });
      onReload();
    } else {
      toast({ title: tr("Could not change the number", "Imeshindikana kubadili namba"), description: res.error, variant: "destructive" });
    }
  };

  const mixSum = form.pct_medium + form.pct_hard + form.pct_advanced;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">
          {config.status === "published"
            ? tr("This quiz is live. Saving applies your changes — questions per call, difficulty mix, scoring — to the NEXT call right away (a call in progress keeps its current settings).",
                 "Jaribio hili liko hewani. Kuhifadhi kunatumia mabadiliko yako — maswali kwa simu, mchanganyiko wa ugumu, alama — kwenye simu INAYOFUATA mara moja (simu inayoendelea inabaki na mipangilio yake).")
            : tr("Edit the quiz, then Publish so it can answer calls. Switching the number live rings the AI quiz host on real calls.",
                 "Hariri jaribio, kisha Chapisha ili liweze kujibu simu. Kuwasha namba hewani huwasha mwenyeji wa AI kwenye simu halisi.")}
        </p>
        <div className="flex gap-2">
          <Button size="sm" onClick={save} disabled={saving}><Save className="mr-1.5 h-4 w-4" />{saving ? tr("Saving…", "Inahifadhi…") : tr("Save", "Hifadhi")}</Button>
          {config.status !== "published"
            ? <Button size="sm" variant="default" onClick={() => action("publish")} disabled={busy}><Rocket className="mr-1.5 h-4 w-4" />{tr("Publish", "Chapisha")}</Button>
            : <Button size="sm" variant="outline" onClick={() => action("pause")} disabled={busy}><Pause className="mr-1.5 h-4 w-4" />{tr("Pause", "Simamisha")}</Button>}
        </div>
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Basics", "Misingi")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-2">
          <TextField label={tr("Name", "Jina")} value={form.name} onChange={(v) => set("name", v)} />
          <div className="space-y-1.5">
            <Label>{tr("Default language", "Lugha chaguomsingi")}</Label>
            <Select value={form.default_language} onValueChange={(v) => set("default_language", v as QuizConfig["default_language"])}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="sw">Kiswahili</SelectItem><SelectItem value="en">English</SelectItem></SelectContent>
            </Select>
          </div>
          <AreaField className="sm:col-span-2" label={tr("Greeting (Kiswahili)", "Salamu (Kiswahili)")} value={form.greeting_sw} onChange={(v) => set("greeting_sw", v)} />
          <AreaField className="sm:col-span-2" label={tr("Greeting (English)", "Salamu (Kiingereza)")} value={form.greeting_en} onChange={(v) => set("greeting_en", v)} />
          <AreaField className="sm:col-span-2" label={tr("Host personality", "Tabia ya mwenyeji")} value={form.personality} onChange={(v) => set("personality", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Questions & scoring", "Maswali na alama")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-3">
          <NumField label={tr("Questions per call", "Maswali kwa simu")} value={form.questions_per_session} onChange={(v) => set("questions_per_session", v)} />
          <NumField label={tr("Marks per question", "Alama kwa swali")} value={form.marks_per_question} onChange={(v) => set("marks_per_question", v)} />
          <NumField label={tr("Passing score %", "Alama ya kufaulu %")} value={form.passing_score} onChange={(v) => set("passing_score", v)} />
          <NumField label={tr("% Medium", "% Wastani")} value={form.pct_medium} onChange={(v) => set("pct_medium", v)} />
          <NumField label={tr("% Hard", "% Ngumu")} value={form.pct_hard} onChange={(v) => set("pct_hard", v)} />
          <NumField label={tr("% Advanced", "% Juu")} value={form.pct_advanced} onChange={(v) => set("pct_advanced", v)} />
          <div className="sm:col-span-3 text-xs text-muted-foreground">{tr("Difficulty mix total", "Jumla ya mchanganyiko")}: {mixSum}% {mixSum !== 100 && <span className="text-amber-600">({tr("usually 100", "kawaida 100")})</span>}</div>
          <ToggleField label={tr("Adaptive difficulty", "Ugumu unaobadilika")} value={form.adaptive_difficulty} onChange={(v) => set("adaptive_difficulty", v)} />
          <ToggleField label={tr("Partial credit", "Alama za sehemu")} value={form.partial_credit} onChange={(v) => set("partial_credit", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Participation limits", "Mipaka ya ushiriki")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-3">
          <NumField label={tr("Attempts / caller / day", "Majaribio / mpigaji / siku")} value={form.max_attempts_per_participant_per_day} onChange={(v) => set("max_attempts_per_participant_per_day", v)} />
          <NumField label={tr("Max participants / day (0=∞)", "Washiriki / siku (0=∞)")} value={form.max_participants_per_day} onChange={(v) => set("max_participants_per_day", v)} />
          <NumField label={tr("Repeat cooldown (days)", "Kipindi cha kurudia (siku)")} value={form.repeat_question_cooldown_days} onChange={(v) => set("repeat_question_cooldown_days", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Recording & rewards", "Kurekodi na zawadi")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-2">
          <ToggleField label={tr("Record calls", "Rekodi simu")} value={form.record_calls} onChange={(v) => set("record_calls", v)} />
          <ToggleField label={tr("Announce recording / consent", "Tangaza kurekodi / ridhaa")} value={form.require_consent} onChange={(v) => set("require_consent", v)} />
          <ToggleField label={tr("Rewards enabled", "Zawadi zimewashwa")} value={form.rewards_enabled} onChange={(v) => set("rewards_enabled", v)} />
          <ToggleField label={tr("Require approval before payout", "Hitaji idhini kabla ya malipo")} value={form.require_reward_approval} onChange={(v) => set("require_reward_approval", v)} />
          <AreaField className="sm:col-span-2" label={tr("Recording notice (Kiswahili)", "Taarifa ya kurekodi (Kiswahili)")} value={form.recording_notice_sw} onChange={(v) => set("recording_notice_sw", v)} />
          <AreaField className="sm:col-span-2" label={tr("Recording notice (English)", "Taarifa ya kurekodi (Kiingereza)")} value={form.recording_notice_en} onChange={(v) => set("recording_notice_en", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Voice & models (optional)", "Sauti na modeli (si lazima)")}</CardTitle></CardHeader>
        <CardContent className="grid gap-3 pt-0 sm:grid-cols-2">
          <p className="sm:col-span-2 text-xs text-muted-foreground">{tr("Leave blank to use the platform defaults. Set a Swahili-tuned voice here without changing the general AI line.", "Acha wazi kutumia chaguomsingi. Weka sauti maalum ya Kiswahili hapa bila kubadili laini ya kawaida ya AI.")}</p>
          <TextField label={tr("TTS voice (Kiswahili)", "Sauti ya TTS (Kiswahili)")} value={form.tts_voice_sw} onChange={(v) => set("tts_voice_sw", v)} />
          <TextField label={tr("TTS voice (English)", "Sauti ya TTS (Kiingereza)")} value={form.tts_voice_en} onChange={(v) => set("tts_voice_en", v)} />
          <TextField label={tr("TTS model", "Modeli ya TTS")} value={form.tts_model} onChange={(v) => set("tts_model", v)} />
          <TextField label={tr("STT model", "Modeli ya STT")} value={form.stt_model} onChange={(v) => set("stt_model", v)} />
          <TextField label={tr("Conversation LLM", "LLM ya mazungumzo")} value={form.llm_model} onChange={(v) => set("llm_model", v)} />
          <TextField label={tr("Grading LLM", "LLM ya kusahihisha")} value={form.grading_model} onChange={(v) => set("grading_model", v)} />
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{tr("Phone number", "Namba ya simu")}</CardTitle></CardHeader>
        <CardContent className="space-y-3 pt-0">
          <div className="space-y-1.5">
            <Label>{tr("Number this quiz answers", "Namba jaribio linalojibu")}</Label>
            <Select value={config.voice_account ?? "__none__"} onValueChange={(v) => setVoiceAccount(v === "__none__" ? null : v)}>
              <SelectTrigger><SelectValue placeholder={tr("Choose a number", "Chagua namba")} /></SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">{tr("Not set", "Haijawekwa")}</SelectItem>
                {accounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.phone_number}{a.display_name ? ` · ${a.display_name}` : ""}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">{tr("Add numbers on the Phone numbers page. The number's callback in Africa's Talking must point at the LiveKit trunk.", "Ongeza namba katika ukurasa wa Namba za simu. Callback ya namba katika Africa's Talking lazima ielekee kwenye trunk ya LiveKit.")}</p>
          </div>
          {config.voice_account && (
            <>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => setNumber(true)} disabled={busy || config.status !== "published"}>{tr("Go live", "Washa hewani")}</Button>
                <Button size="sm" variant="outline" onClick={() => setNumber(false)} disabled={busy}>{tr("Take offline", "Ondoa hewani")}</Button>
              </div>
              {config.status !== "published" && <p className="text-xs text-amber-600">{tr("Publish the quiz before going live.", "Chapisha jaribio kabla ya kuliwasha hewani.")}</p>}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function TextField({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return <div className={`space-y-1.5 ${className ?? ""}`}><Label>{label}</Label><Input value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}
function AreaField({ label, value, onChange, className }: { label: string; value: string; onChange: (v: string) => void; className?: string }) {
  return <div className={`space-y-1.5 ${className ?? ""}`}><Label>{label}</Label><Textarea rows={2} value={value} onChange={(e) => onChange(e.target.value)} /></div>;
}
function NumField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return <div className="space-y-1.5"><Label>{label}</Label><Input type="number" value={value} onChange={(e) => onChange(Number(e.target.value))} /></div>;
}
function ToggleField({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return <div className="flex items-center justify-between rounded-md border px-3 py-2"><Label className="cursor-pointer">{label}</Label><Switch checked={value} onCheckedChange={onChange} /></div>;
}
