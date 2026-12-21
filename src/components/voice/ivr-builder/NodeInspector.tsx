// Property panel for the currently-selected node. Renders form fields driven
// entirely by nodeMeta.ts's per-type `fields` list, so adding a new field to
// a node type only requires touching nodeMeta.ts.
import { useEffect, useRef, useState } from "react";
import { X, Trash2, Mic, Square, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NODE_META } from "./nodeMeta";
import { VoicePicker } from "@/components/voice/VoicePicker";
import { MusicPicker } from "@/components/voice/MusicPicker";
import { voiceApi } from "@/services/voiceApi";
import { callCenterApi, type Team } from "@/services/callCenterApi";
import { useLanguage } from "@/hooks/useLanguage";
import { aiAgentApi, type AgentConfigSummary } from "@/services/aiAgentApi";
import { aiKey } from "@/i18n/aiAgent";
import type { AppNodeData, IvrNodeType } from "./types";

/** Which AI assistant answers at an AI Agent step. An organization can have several live ones (one per department); the step names its own.
 *  Blank = the organization's longest-published one, which is what flows built before this choice existed use. */
const DEFAULT_ASSISTANT = "__default__";

function AiAssistantLink({ value, onPick, onLive }: { value: string; onPick: (id: string) => void; onLive?: (live: boolean) => void }) {
  const { t } = useLanguage();
  const [agents, setAgents] = useState<AgentConfigSummary[] | null>(null);
  useEffect(() => {
    let alive = true;
    aiAgentApi.agents.list().then((r) => alive && setAgents(r.success && r.data ? r.data.results : [])).catch(() => alive && setAgents([]));
    return () => { alive = false; };
  }, []);
  const all = agents ?? [];
  const liveOnes = all.filter((a) => a.status === "published" || a.status === "paused");
  const chosen = value ? all.find((a) => a.id === value) : liveOnes.slice().sort((a, b) => String(a.published_at).localeCompare(String(b.published_at)))[0];
  const isLive = chosen && (chosen.status === "published" || chosen.status === "paused");
  const draft = all.find((a) => a.status === "draft" || a.status === "test");
  const shown = chosen ?? draft;
  const greetsItself = agents !== null && Boolean(isLive);
  useEffect(() => { onLive?.(greetsItself); }, [greetsItself, onLive]);
  if (agents === null) return null;
  const key = isLive ? (chosen.status === "published" ? "ai.link.live" : "ai.link.paused") : shown ? "ai.link.draft" : "ai.link.none";
  const tone = chosen?.status === "published" ? "border-green-300 bg-green-50 text-green-900" : "border-amber-300 bg-amber-50 text-amber-900";
  return (
    <div className={`space-y-1.5 rounded-md border p-2 text-xs ${tone}`}>
      <p className="font-medium">{t(aiKey("ai.link.title"))}</p>
      {agents.filter((a) => a.status !== "archived").length > 0 && (
        <Select value={value || DEFAULT_ASSISTANT} onValueChange={(v) => onPick(v === DEFAULT_ASSISTANT ? "" : v)}>
          <SelectTrigger className="h-8 bg-white text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value={DEFAULT_ASSISTANT} className="text-xs">{t(aiKey("ai.link.default"))}</SelectItem>
            {agents.filter((a) => a.status !== "archived").map((a) => (
              <SelectItem key={a.id} value={a.id} className="text-xs">{a.name} ({t(aiKey(`ai.status.${a.status}`))})</SelectItem>
            ))}
          </SelectContent>
        </Select>
      )}
      <p>{t(aiKey(key), { name: shown?.name ?? "" })}</p>
      <a className="inline-block underline" href="/call-center/ai-assistant" target="_blank" rel="noreferrer">{t(aiKey("ai.link.open"))}</a>
    </div>
  );
}

interface NodeInspectorProps {
  nodeId: string;
  nodeType: IvrNodeType;
  data: AppNodeData;
  onChange: (patch: Record<string, unknown>) => void;
  onClose: () => void;
  onDelete: () => void;
}

// Local draft text for a comma-separated list field. Kept as component-local
// state (seeded once from the incoming value) rather than derived from
// `value` on every render — deriving the display string by re-joining the
// parsed array fights the user mid-typing (e.g. typing "1, " immediately
// collapses back to "1" because a trailing separator parses to nothing).
// NodeInspector is remounted (via `key={nodeId}`) whenever the selected node
// changes, so this local seed is always correct for the node being edited.
function ListField({
  fieldId,
  label,
  required,
  value,
  placeholder,
  helpText,
  onChange,
}: {
  fieldId: string;
  label: string;
  required?: boolean;
  value: unknown;
  placeholder?: string;
  helpText?: string;
  onChange: (list: string[]) => void;
}) {
  const [text, setText] = useState(() => (Array.isArray(value) ? (value as string[]).join(", ") : (value as string) ?? ""));

  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId} className="text-xs">
        {label}
        {required && <span className="text-destructive"> *</span>}
      </Label>
      <Input
        id={fieldId}
        value={text}
        placeholder={placeholder}
        onChange={(e) => {
          const raw = e.target.value;
          setText(raw);
          onChange(
            raw
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean),
          );
        }}
        className="h-8 text-xs"
      />
      {helpText && <p className="text-[10px] text-muted-foreground">{helpText}</p>}
    </div>
  );
}

interface AgentOption {
  id: string;
  name: string;
  phone_number: string;
  department: string;
  is_active: boolean;
}

const TYPE_MANUALLY = "__manual__";

// The "Timu" picker on a transfer box: the call is routed to that team's
// available agents at call time, so no phone number is stored on the node.
const NO_TEAM = "__no_team__";

function TeamField({
  fieldId,
  label,
  helpText,
  value,
  onPick,
}: {
  fieldId: string;
  label: string;
  helpText?: string;
  value: unknown;
  onPick: (team: Team | null) => void;
}) {
  const { t } = useLanguage();
  const [teams, setTeams] = useState<Team[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    callCenterApi.teams.list().then((res) => {
      if (!cancelled) setTeams(res.success && res.data ? res.data.filter((x) => x.is_active) : []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const current = typeof value === "string" && value ? value : NO_TEAM;
  // A deleted/inactive team stays visible (so the author can see and clear it).
  const missing = current !== NO_TEAM && teams !== null && !teams.some((x) => x.id === current);

  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId} className="text-xs">{label}</Label>
      <Select
        value={current}
        onValueChange={(v) => onPick(v === NO_TEAM ? null : teams?.find((x) => x.id === v) ?? null)}
        disabled={teams === null}
      >
        <SelectTrigger id={fieldId} className="h-8 text-xs">
          <SelectValue placeholder={teams === null ? t("voice.calls.loading") : t("cc.ivr.team_placeholder")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_TEAM} className="text-xs">{t("cc.ivr.route_number")}</SelectItem>
          {missing && <SelectItem value={current} className="text-xs">⚠ {t("cc.ivr.team_label")}?</SelectItem>}
          {(teams ?? []).map((x) => (
            <SelectItem key={x.id} value={x.id} className="text-xs">{x.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      {teams !== null && teams.length === 0 && <p className="text-[10px] text-amber-600">{t("cc.ivr.no_teams")}</p>}
      {helpText && <p className="text-[10px] text-muted-foreground">{helpText}</p>}
    </div>
  );
}

// The "Mhudumu" picker on a transfer box: choosing a person fills in the
// number and the spoken name, so the author never types a phone number.
function AgentField({
  fieldId,
  label,
  helpText,
  value,
  onPick,
}: {
  fieldId: string;
  label: string;
  helpText?: string;
  value: unknown;
  onPick: (agent: AgentOption | null) => void;
}) {
  const { t } = useLanguage();
  const [agents, setAgents] = useState<AgentOption[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    voiceApi.get<AgentOption[]>("/voice/agents/?active=true").then((res) => {
      if (!cancelled) setAgents(res.success && res.data ? res.data : []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const current = typeof value === "string" && value ? value : TYPE_MANUALLY;

  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId} className="text-xs">
        {label}
      </Label>
      <Select
        value={current}
        onValueChange={(v) => onPick(v === TYPE_MANUALLY ? null : agents?.find((a) => a.id === v) ?? null)}
        disabled={agents === null}
      >
        <SelectTrigger id={fieldId} className="h-8 text-xs">
          <SelectValue placeholder={agents === null ? t("voice.calls.loading") : t("voice.ivr_builder.inspector.choose_agent")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TYPE_MANUALLY} className="text-xs">
            {t("voice.ivr_builder.inspector.enter_number_manually")}
          </SelectItem>
          {(agents ?? []).map((a) => (
            <SelectItem key={a.id} value={a.id} className="text-xs">
              {a.name}
              {a.department ? ` · ${a.department}` : ""} — {a.phone_number}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {agents !== null && agents.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">
          {t("voice.ivr_builder.inspector.no_agents_desc", { voice_ivr: t("nav.voice_ivr"), voice_agents: t("nav.voice_agents") })}
        </p>
      ) : (
        helpText && <p className="text-[10px] text-muted-foreground">{helpText}</p>
      )}
    </div>
  );
}

// The "Wahudumu anaoweza kuunganisha nao" picker on an AI Agent box: a
// checkbox list rather than a single Select, since the AI itself chooses
// one of several at call time (see voice/services.py::_pick_ai_response) —
// this field only narrows which agents it's allowed to pick from.
function AgentMultiSelectField({
  fieldId,
  label,
  helpText,
  value,
  onChange,
}: {
  fieldId: string;
  label: string;
  helpText?: string;
  value: unknown;
  onChange: (ids: string[], agents: AgentOption[]) => void;
}) {
  const { t } = useLanguage();
  const [agents, setAgents] = useState<AgentOption[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    voiceApi.get<AgentOption[]>("/voice/agents/?active=true").then((res) => {
      if (!cancelled) setAgents(res.success && res.data ? res.data : []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selected = new Set(Array.isArray(value) ? (value as string[]) : []);

  return (
    <div className="space-y-1">
      <Label className="text-xs">{label}</Label>
      {agents === null ? (
        <p className="text-[10px] text-muted-foreground">{t("voice.calls.loading")}</p>
      ) : agents.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">
          {t("voice.ivr_builder.inspector.no_agents_desc_short", { voice_ivr: t("nav.voice_ivr"), voice_agents: t("nav.voice_agents") })}
        </p>
      ) : (
        <div className="max-h-32 space-y-1 overflow-y-auto rounded-md border p-2">
          {agents.map((a) => (
            <div key={a.id} className="flex items-center gap-2">
              <Checkbox
                id={`${fieldId}-${a.id}`}
                checked={selected.has(a.id)}
                onCheckedChange={(checked) => {
                  const next = new Set(selected);
                  if (checked) next.add(a.id);
                  else next.delete(a.id);
                  onChange(
                    Array.from(next),
                    agents.filter((agent) => next.has(agent.id)),
                  );
                }}
              />
              <Label htmlFor={`${fieldId}-${a.id}`} className="text-xs font-normal">
                {a.name}
                {a.department ? ` · ${a.department}` : ""}
              </Label>
            </div>
          ))}
        </div>
      )}
      {helpText && <p className="text-[10px] text-muted-foreground">{helpText}</p>}
    </div>
  );
}

interface PromptOption {
  id: string;
  name: string;
  kind: "text" | "audio";
  text: string;
  voice: string;
  audio_url: string;
}

// The "Tumia kutoka Maktaba ya Ujumbe" picker on a Play box: choosing a
// saved message fills the text (and voice) or the recorded-audio link,
// clearing whichever one it replaces so the two never disagree about what
// gets spoken. "Andika/pakia mwenyewe" leaves the fields for manual editing.
function PromptLibraryField({
  fieldId,
  label,
  helpText,
  value,
  onPick,
}: {
  fieldId: string;
  label: string;
  helpText?: string;
  value: unknown;
  onPick: (prompt: PromptOption | null) => void;
}) {
  const { t } = useLanguage();
  const [prompts, setPrompts] = useState<PromptOption[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    voiceApi.get<PromptOption[]>("/voice/ivr/prompts/").then((res) => {
      if (!cancelled) setPrompts(res.success && res.data ? res.data : []);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const current = typeof value === "string" && value ? value : TYPE_MANUALLY;

  return (
    <div className="space-y-1">
      <Label htmlFor={fieldId} className="text-xs">
        {label}
      </Label>
      <Select
        value={current}
        onValueChange={(v) => onPick(v === TYPE_MANUALLY ? null : prompts?.find((p) => p.id === v) ?? null)}
        disabled={prompts === null}
      >
        <SelectTrigger id={fieldId} className="h-8 text-xs">
          <SelectValue placeholder={prompts === null ? t("voice.calls.loading") : t("voice.ivr_builder.inspector.choose_prompt")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={TYPE_MANUALLY} className="text-xs">
            {t("voice.ivr_builder.inspector.enter_manually_below")}
          </SelectItem>
          {(prompts ?? []).map((p) => (
            <SelectItem key={p.id} value={p.id} className="text-xs">
              {p.kind === "audio" ? "🔊 " : "📝 "}
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {prompts !== null && prompts.length === 0 ? (
        <p className="text-[10px] text-muted-foreground">
          {t("voice.ivr_builder.inspector.no_prompts_desc", { voice_ivr: t("nav.voice_ivr"), audio_prompts: t("nav.audio_prompts") })}
        </p>
      ) : (
        helpText && <p className="text-[10px] text-muted-foreground">{helpText}</p>
      )}
    </div>
  );
}

function AudioPromptField({ fieldId, label, helpText, value, onChange }: {
  fieldId: string;
  label: string;
  helpText?: string;
  value: unknown;
  onChange: (patch: Record<string, unknown>) => void;
}) {
  const [prompts, setPrompts] = useState<PromptOption[] | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const fileRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();

  useEffect(() => {
    let cancelled = false;
    voiceApi.get<PromptOption[]>("/voice/ivr/prompts/").then((res) => {
      if (!cancelled) setPrompts(res.success && res.data ? res.data : []);
    });
    return () => {
      cancelled = true;
      recorderRef.current?.stop();
    };
  }, []);

  const upload = async (file: File) => {
    setBusy(true);
    const form = new FormData();
    form.set("name", `Salamu ya AI ${new Date().toISOString()}`);
    form.set("audio_file", file);
    const res = await voiceApi.postForm<PromptOption>("/voice/ivr/prompts/upload/", form);
    setBusy(false);
    if (res.success && res.data) {
      onChange({ library_prompt_id: res.data.id, audio_url: res.data.audio_url, prompt: "" });
      setPrompts((current) => [...(current ?? []), res.data!]);
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorder(stream);
    chunksRef.current = [];
    recorder.ondataavailable = (event) => chunksRef.current.push(event.data);
    recorder.onstop = () => {
      stream.getTracks().forEach((track) => track.stop());
      const type = recorder.mimeType || "audio/webm";
      void upload(new File([new Blob(chunksRef.current, { type })], "ai-greeting.webm", { type }));
    };
    recorderRef.current = recorder;
    recorder.start();
    setRecording(true);
  };

  const stopRecording = () => {
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  };

  const current = typeof value === "string" && value ? value : TYPE_MANUALLY;
  return (
    <div className="space-y-2">
      <Label htmlFor={fieldId} className="text-xs">{label}</Label>
      <Select value={current} onValueChange={(v) => {
        const prompt = prompts?.find((item) => item.id === v);
        if (prompt) onChange({ library_prompt_id: prompt.id, audio_url: prompt.audio_url, prompt: "" });
        else onChange({ library_prompt_id: "" });
      }} disabled={prompts === null || busy}>
        <SelectTrigger id={fieldId} className="h-8 text-xs"><SelectValue placeholder={t("voice.ivr_builder.inspector.enter_manually_below")} /></SelectTrigger>
        <SelectContent>
          <SelectItem value={TYPE_MANUALLY} className="text-xs">{t("pg.NodeInspector.0989")}</SelectItem>
          {(prompts ?? []).filter((p) => p.kind === "audio").map((p) => (
            <SelectItem key={p.id} value={p.id} className="text-xs">🔊 {p.name}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Input
        value={typeof fieldsValue(value) === "string" ? fieldsValue(value) : ""}
        placeholder="https://example.com/salamu.mp3"
        onChange={(event) => onChange({ library_prompt_id: "", audio_url: event.target.value, prompt: "" })}
        className="h-8 text-xs"
      />
      {typeof fieldsValue(value) === "string" && fieldsValue(value) ? (
        <div className="space-y-1 rounded-md border bg-muted/30 p-2">
          <p className="text-[10px] font-medium text-muted-foreground">{t("pg.NodeInspector.0990")}</p>
          <audio controls preload="metadata" src={fieldsValue(value) as string} className="h-8 w-full" />
        </div>
      ) : null}
      <input ref={fileRef} type="file" accept="audio/*" className="hidden" onChange={(event) => {
        const file = event.target.files?.[0];
        if (file) void upload(file);
        event.currentTarget.value = "";
      }} />
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Upload className="mr-1 h-3 w-3" /> {t("pg.NodeInspector.0991")}
        </Button>
        <Button type="button" variant="outline" size="sm" className="h-8 text-xs" disabled={busy} onClick={recording ? stopRecording : () => void startRecording()}>
          {recording ? <Square className="mr-1 h-3 w-3" /> : <Mic className="mr-1 h-3 w-3" />}
          {recording ? t("pg.NodeInspector.0992") : t("pg.NodeInspector.0993")}
        </Button>
      </div>
      {helpText && <p className="text-[10px] text-muted-foreground">{helpText}</p>}
    </div>
  );
}

function fieldsValue(value: unknown) {
  return value;
}

import { AiWriteButton } from "./AiWriteButton";

export function NodeInspector({ nodeId, nodeType, data, onChange, onClose, onDelete }: NodeInspectorProps) {
  const { t } = useLanguage();
  const [assistantGreets, setAssistantGreets] = useState(false);
  const meta = NODE_META[nodeType];
  const fields = data.fields ?? {};

  return (
    <Card className="absolute left-3 right-3 top-3 z-10 w-auto shadow-lg sm:right-auto sm:w-72">
      <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
        <div className="min-w-0">
          <CardTitle className="text-sm">{meta.label}</CardTitle>
          <p className="truncate text-[11px] text-muted-foreground">{meta.description}</p>
        </div>
        <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={onClose} aria-label={t("voice.ivr_builder.inspector.close_aria")}>
          <X className="h-3.5 w-3.5" />
        </Button>
      </CardHeader>
      <CardContent className="max-h-[60vh] space-y-3 overflow-y-auto pb-3">
        {nodeType === "ai_agent" && (
          <label className="flex items-start gap-2 rounded-md border p-2 text-xs">
            <Checkbox checked={Boolean(fields.ai_off)} onCheckedChange={(v) => onChange({ ai_off: v === true })} className="mt-0.5" />
            <span>
              <span className="font-medium">Do not use AI on this step</span>
              <br />
              <span className="text-muted-foreground">The step plays its own message below, then the call carries on to the next step, as an ordinary flow. No AI listens or decides.</span>
            </span>
          </label>
        )}
        {nodeType === "ai_agent" && !fields.ai_off && <AiAssistantLink value={String(fields.ai_agent_id ?? "")} onPick={(id) => onChange({ ai_agent_id: id })} onLive={setAssistantGreets} />}
        {meta.fields.length === 0 && (
          <p className="text-xs text-muted-foreground">{t("voice.ivr_builder.inspector.no_settings")}</p>
        )}
        {meta.fields.map((field) => {
          const responseMode = nodeType === "ai_agent"
            ? ((fields.response_mode as string) || (fields.audio_url ? "audio" : "text"))
            : "";
          // A live assistant greets callers with its own greeting (AI Assistant → Teach), so the step's own first-message fields are not used.
          if (nodeType === "ai_agent" && assistantGreets && !fields.ai_off && ["response_mode", "prompt", "audio_url"].includes(field.key)) return null;
          if (nodeType === "ai_agent" && assistantGreets && !fields.ai_off && field.type === "audio_prompt") return null;
          if (nodeType === "ai_agent" && field.key === "prompt" && responseMode === "audio") return null;
          if (nodeType === "ai_agent" && field.type === "audio_prompt" && responseMode === "text") return null;
          const value = fields[field.key];
          const fieldId = `${nodeId}-${field.key}`;

          // Routed to a team: who answers is decided at call time, so the
          // single-agent / multi-agent / phone-number fields don't apply.
          if (
            nodeType === "call_forward" &&
            fields.team_id &&
            ["agent_id", "agent_ids", "destination"].includes(field.key)
          ) {
            return null;
          }

          if (field.type === "team") {
            return (
              <TeamField
                key={field.key}
                fieldId={fieldId}
                label={field.label}
                helpText={field.helpText}
                value={value}
                onPick={(team) =>
                  onChange(
                    team
                      // Choosing a team clears any hand-picked agent/number so the
                      // saved node can't hold two conflicting destinations.
                      ? { team_id: team.id, agent_name: team.name, agent_id: "", agent_ids: [], destination: "" }
                      : { team_id: "", agent_name: "" },
                  )
                }
              />
            );
          }

          if (field.type === "agent") {
            return (
              <AgentField
                key={field.key}
                fieldId={fieldId}
                label={field.label}
                helpText={field.helpText}
                value={value}
                onPick={(agent) =>
                  onChange(
                    agent
                      ? { agent_id: agent.id, destination: agent.phone_number, agent_name: agent.department || agent.name }
                      : { agent_id: "" },
                  )
                }
              />
            );
          }

          if (field.type === "agent_multiselect") {
            return (
              <AgentMultiSelectField
                key={field.key}
                fieldId={fieldId}
                label={field.label}
                helpText={field.helpText}
                value={value}
                onChange={(ids, selectedAgents) =>
                  onChange({
                    [field.key]: ids,
                    ...(nodeType === "call_forward"
                      ? {
                          destination: selectedAgents.map((agent) => agent.phone_number).join(", "),
                          agent_name: selectedAgents.map((agent) => agent.name).join(", "),
                        }
                      : {}),
                  })
                }
              />
            );
          }

          if (field.type === "prompt_library") {
            return (
              <PromptLibraryField
                key={field.key}
                fieldId={fieldId}
                label={field.label}
                helpText={field.helpText}
                value={value}
                onPick={(prompt) =>
                  onChange(
                    prompt
                      ? prompt.kind === "audio"
                        ? { library_prompt_id: prompt.id, audio_url: prompt.audio_url, prompt: "" }
                        : { library_prompt_id: prompt.id, prompt: prompt.text, audio_url: "", ...(prompt.voice ? { voice: prompt.voice } : {}) }
                      : { library_prompt_id: "" },
                  )
                }
              />
            );
          }

          if (field.type === "music") {
            return (
              <div key={field.key} className="space-y-1">
                <Label className="text-xs">{field.label}</Label>
                <MusicPicker value={(value as string) ?? ""} onChange={(url) => onChange({ [field.key]: url })} />
                {field.helpText && <p className="text-[10px] text-muted-foreground">{field.helpText}</p>}
              </div>
            );
          }

          if (field.type === "voice") {
            return (
              <div key={field.key} className="space-y-1">
                <Label className="text-xs">{field.label}</Label>
                <VoicePicker
                  value={(value as string) ?? ""}
                  onChange={(voice) => onChange({ [field.key]: voice })}
                  sampleText={String(fields["prompt"] ?? "")}
                />
                {field.helpText && <p className="text-[10px] text-muted-foreground">{field.helpText}</p>}
              </div>
            );
          }

          if (field.type === "audio_prompt") {
            return <AudioPromptField key={field.key} fieldId={fieldId} label={field.label} helpText={field.helpText} value={fields["audio_url"]} onChange={onChange} />;
          }

          if (field.type === "checkbox") {
            return (
              <div key={field.key} className="flex items-center gap-2">
                <Checkbox
                  id={fieldId}
                  checked={value === undefined ? !!field.defaultValue : !!value}
                  onCheckedChange={(checked) => onChange({ [field.key]: !!checked })}
                />
                <Label htmlFor={fieldId} className="text-xs font-normal">
                  {field.label}
                </Label>
              </div>
            );
          }

          if (field.type === "select") {
            const current = nodeType === "ai_agent" && field.key === "response_mode"
              ? responseMode
              : (value as string) ?? (field.defaultValue as string) ?? "";
            return (
              <div key={field.key} className="space-y-1">
                <Label htmlFor={fieldId} className="text-xs">
                  {field.label}
                  {field.required && <span className="text-destructive"> *</span>}
                </Label>
                <Select
                  value={current}
                  onValueChange={(v) => {
                    if (nodeType === "ai_agent" && field.key === "response_mode") {
                      onChange(
                        v === "audio"
                          ? { response_mode: v, prompt: "" }
                          : { response_mode: v, audio_url: "", library_prompt_id: "" },
                      );
                    } else {
                      onChange({ [field.key]: v });
                    }
                  }}
                >
                  <SelectTrigger id={fieldId} className="h-8 text-xs">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(field.options ?? []).map((opt) => (
                      <SelectItem key={opt} value={opt} className="text-xs">
                        {field.key === "response_mode"
                          ? opt === "audio"
                            ? t("pg.NodeInspector.0994")
                            : t("pg.NodeInspector.0995")
                          : opt}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            );
          }

          if (field.type === "textarea") {
            return (
              <div key={field.key} className="space-y-1">
                <Label htmlFor={fieldId} className="text-xs">
                  {field.label}
                  {field.required && <span className="text-destructive"> *</span>}
                </Label>
                <Textarea
                  id={fieldId}
                  value={(value as string) ?? ""}
                  placeholder={field.placeholder}
                  onChange={(e) => onChange({ [field.key]: e.target.value })}
                  rows={3}
                  className="text-xs"
                />
                {field.key !== "business_description" && (
                  <AiWriteButton
                    field={field.label}
                    nodeType={nodeType}
                    current={(value as string) ?? ""}
                    onText={(text) => onChange({ [field.key]: text })}
                  />
                )}
              </div>
            );
          }

          if (field.type === "list") {
            return (
              <ListField
                key={field.key}
                fieldId={fieldId}
                label={field.label}
                required={field.required}
                value={value}
                placeholder={field.placeholder}
                helpText={field.helpText}
                onChange={(list) => onChange({ [field.key]: list })}
              />
            );
          }

          return (
            <div key={field.key} className="space-y-1">
              <Label htmlFor={fieldId} className="text-xs">
                {field.label}
                {field.required && <span className="text-destructive"> *</span>}
              </Label>
              <Input
                id={fieldId}
                type={field.type === "number" ? "number" : "text"}
                value={(value as string | number) ?? ((field.defaultValue as string | number) ?? "")}
                placeholder={field.placeholder}
                onChange={(e) => onChange({ [field.key]: field.type === "number" ? Number(e.target.value) : e.target.value })}
                className="h-8 text-xs"
              />
              {field.helpText && <p className="text-[10px] text-muted-foreground">{field.helpText}</p>}
            </div>
          );
        })}

        {nodeType !== "start" && (
          <Button variant="outline" size="sm" className="w-full text-destructive hover:text-destructive" onClick={onDelete}>
            <Trash2 className="mr-1.5 h-3.5 w-3.5" />
            {t("voice.ivr_builder.inspector.delete_node")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
