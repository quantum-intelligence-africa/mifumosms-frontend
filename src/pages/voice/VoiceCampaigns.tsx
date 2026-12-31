// Outbound voice campaigns (tenant): list, create an announcement, import recipients, launch, and monitor live outcomes.
// Backend: senda-voice voice/views_campaigns.py. Config-heavy work (IVR/AI flows) reuses the IVR builder; this page covers
// the announcement end-to-end plus live monitoring for every mode.
import { useCallback, useEffect, useRef, useState } from "react";
import { Megaphone, Plus, Play, Pause, Square, Upload, RefreshCw, Download, Trash2, PhoneOutgoing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { useToast } from "@/hooks/use-toast";
import { voiceApi } from "@/services/voiceApi";

interface Campaign {
  id: string; name: string; status: string; mode: string; total_recipients: number; eligible_recipients: number;
  estimated_cost: string; estimated_currency: string; consent_attested: boolean; message_template_id: string | null;
  message_text?: string; message_voice?: string;
  stats?: Record<string, number>;
}
interface Recipient { id: string; phone: string; name: string; status: string; outcome: string; attempts: number; message_percent: number }

const STATUS_TONE: Record<string, string> = {
  running: "bg-emerald-100 text-emerald-800", queued: "bg-blue-100 text-blue-800", scheduled: "bg-blue-100 text-blue-800",
  paused: "bg-amber-100 text-amber-800", completed: "bg-slate-100 text-slate-700", cancelled: "bg-slate-100 text-slate-500",
  failed: "bg-red-100 text-red-800", draft: "bg-slate-100 text-slate-600",
};
const ACTIVE = new Set(["queued", "running", "scheduled"]);

export default function VoiceCampaigns() {
  const { toast } = useToast();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [list, setList] = useState<Campaign[]>([]);
  const [sel, setSel] = useState<Campaign | null>(null);
  const [recips, setRecips] = useState<Recipient[]>([]);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", message: "", consent: false, mode: "announcement", flowId: "", voiceId: "", concurrency: 20 });
  const [flows, setFlows] = useState<{ id: string; name: string; status: string }[]>([]);
  const [voices, setVoices] = useState<{ id: string; label: string; gender: string; language: string }[]>([]);
  const [previewing, setPreviewing] = useState(false);
  const [paste, setPaste] = useState("");
  const [msgDraft, setMsgDraft] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const load = useCallback(async () => {
    const res = await voiceApi.get<Campaign[]>("/voice/campaigns/");
    if (res.success && res.data) setList(res.data);
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    voiceApi.get<{ id: string; name: string; status: string }[]>("/voice/ivr/").then((r) => {
      if (r.success && r.data) setFlows(r.data.filter((f) => f.status === "published"));
    });
    voiceApi.get<{ id: string; label: string; gender: string; language: string }[]>("/voice/ivr/voices/").then((r) => {
      if (r.success && r.data) setVoices(r.data);
    });
  }, []);

  const previewVoice = async () => {
    const text = form.message.trim() || "Habari, karibu kwenye huduma yetu.";
    setPreviewing(true);
    const res = await voiceApi.postAudio("/voice/ivr/voices/preview/", { voice: form.voiceId, text: text.slice(0, 300) });
    setPreviewing(false);
    if (res.error || !res.blob) { toast({ title: res.error || "Could not play the preview.", variant: "destructive" }); return; }
    new Audio(URL.createObjectURL(res.blob)).play().catch(() => {});
  };

  const openCampaign = useCallback(async (id: string) => {
    setMsgDraft(null);
    const res = await voiceApi.get<Campaign>(`/voice/campaigns/${id}/`);
    if (res.success && res.data) setSel(res.data);
    const rr = await voiceApi.get<{ results: Recipient[] }>(`/voice/campaigns/${id}/recipients/?page_size=100`);
    if (rr.success && rr.data) setRecips(rr.data.results);
  }, []);

  // Poll the selected campaign while it is active.
  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (sel && ACTIVE.has(sel.status)) {
      pollRef.current = setInterval(() => { if (document.hidden) return; void openCampaign(sel.id); void load(); }, 5000);
    }
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [sel, openCampaign, load]);

  const create = async () => {
    if (!form.name.trim()) { toast({ title: "Enter a campaign name.", variant: "destructive" }); return; }
    if (form.mode === "announcement" && !form.message.trim()) { toast({ title: "Enter a message to play.", variant: "destructive" }); return; }
    if (form.mode !== "announcement" && form.mode !== "direct" && !form.flowId) { toast({ title: "Pick a published flow for this mode.", variant: "destructive" }); return; }
    if (!form.consent) { toast({ title: "Confirm you have a lawful basis to call this audience.", variant: "destructive" }); return; }
    setBusy(true);
    let templateId: string | undefined;
    if (form.mode === "announcement") {
      const tpl = await voiceApi.post<{ id: string }>("/voice/campaigns/templates/", { name: form.name, kind: "tts", text: form.message, voice: form.voiceId });
      templateId = tpl.success ? tpl.data?.id : undefined;
    }
    const res = await voiceApi.post<Campaign>("/voice/campaigns/", {
      name: form.name, mode: form.mode, consent_attested: true,
      message_template_id: templateId, concurrency: form.concurrency,
      ivr_flow_id: (form.mode === "announcement" || form.mode === "direct") ? undefined : form.flowId,
    });
    setBusy(false);
    if (!res.success) { toast({ title: res.error || "Could not create the campaign.", variant: "destructive" }); return; }
    setCreating(false); setForm({ name: "", message: "", consent: false, mode: "announcement", flowId: "", voiceId: "", concurrency: 20 }); await load();
    if (res.data) void openCampaign(res.data.id);
  };

  const importPaste = async () => {
    if (!sel || !paste.trim()) return;
    setBusy(true);
    const res = await voiceApi.post<{ created: number; valid: number; invalid: number; duplicate: number }>(
      `/voice/campaigns/${sel.id}/recipients/paste/`, { numbers: paste, commit: true });
    setBusy(false);
    if (!res.success) { toast({ title: res.error || "Import failed.", variant: "destructive" }); return; }
    toast({ title: `Added ${res.data?.created ?? 0} (${res.data?.invalid ?? 0} invalid, ${res.data?.duplicate ?? 0} duplicate).` });
    setPaste(""); void openCampaign(sel.id);
  };

  const importFile = async (file: File) => {
    if (!sel) return;
    setBusy(true);
    const form = new FormData(); form.append("file", file);
    const preview = await voiceApi.postForm<{ mapping: Record<string, number> }>(`/voice/campaigns/${sel.id}/recipients/upload/`, form);
    if (preview.success && preview.data) {
      const form2 = new FormData(); form2.append("file", file);
      form2.append("mapping", JSON.stringify(preview.data.mapping)); form2.append("commit", "true");
      const res = await voiceApi.postForm<{ created: number }>(`/voice/campaigns/${sel.id}/recipients/upload/`, form2);
      if (res.success) toast({ title: `Imported ${res.data?.created ?? 0} recipients.` });
    }
    setBusy(false); void openCampaign(sel.id);
  };

  const act = async (action: string) => {
    if (!sel) return;
    setBusy(true);
    const res = await voiceApi.post<Campaign>(`/voice/campaigns/${sel.id}/${action}/`, {});
    setBusy(false);
    if (!res.success) { toast({ title: res.error || "Action failed.", variant: "destructive" }); return; }
    if (res.data) setSel(res.data); await load();
  };

  const redial = async () => {
    if (!sel) return;
    const n = (Number(st.no_answer) || 0) + (Number(st.busy) || 0) + (Number(st.failed) || 0);
    if (n === 0) { toast({ title: "No unanswered numbers to call again." }); return; }
    if (!window.confirm(`Call the ${n} number(s) that did not answer (no answer / busy / failed) again?`)) return;
    setBusy(true);
    const res = await voiceApi.post<Campaign & { requeued?: number }>(`/voice/campaigns/${sel.id}/redial/`, {});
    setBusy(false);
    if (!res.success) { toast({ title: res.error || "Could not redial.", variant: "destructive" }); return; }
    toast({ title: `Re-queued ${res.data?.requeued ?? 0} number(s) to call again.` });
    if (res.data) setSel(res.data); await load();
  };

  const saveMessage = async () => {
    if (!sel || !sel.message_template_id || msgDraft === null) return;
    setBusy(true);
    const res = await voiceApi.patch(`/voice/campaigns/templates/${sel.message_template_id}/`, { text: msgDraft });
    setBusy(false);
    if (!res.success) { toast({ title: res.error || "Could not save the message.", variant: "destructive" }); return; }
    toast({ title: "Announcement message saved." });
    setMsgDraft(null); await openCampaign(sel.id);
  };

  const del = async (c: Campaign, e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (ACTIVE.has(c.status) || c.status === "paused") {
      toast({ title: "Cancel the campaign before deleting it.", variant: "destructive" }); return;
    }
    if (!window.confirm(`Delete "${c.name}"? This removes the campaign and its recipients. This cannot be undone.`)) return;
    const res = await voiceApi.delete(`/voice/campaigns/${c.id}/`);
    if (!res.success) { toast({ title: res.error || "Could not delete the campaign.", variant: "destructive" }); return; }
    if (sel?.id === c.id) { setSel(null); setRecips([]); }
    toast({ title: "Campaign deleted." }); await load();
  };

  const st = sel?.stats || {};
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden app-gutter">
          <div className="app-page space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Megaphone className="h-5 w-5 text-primary" />
          <h1 className="text-xl font-bold tracking-tight text-foreground">Voice Campaigns</h1>
        </div>
        <Button size="sm" onClick={() => setCreating((v) => !v)}><Plus className="mr-1 h-4 w-4" />New campaign</Button>
      </div>

      {creating && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">New announcement campaign</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <Input placeholder="Campaign name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <div className="flex flex-wrap gap-2">
              <select value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground">
                <option value="announcement">Announcement (play a message)</option>
                <option value="direct">Direct call (no message / flow)</option>
                <option value="ivr">IVR menu (keypad)</option>
                <option value="ai">AI voice agent</option>
                <option value="live_agent">Connect to a human agent</option>
              </select>
              {form.mode !== "announcement" && form.mode !== "direct" && (
                <select value={form.flowId} onChange={(e) => setForm({ ...form, flowId: e.target.value })}
                  className="h-9 min-w-[200px] flex-1 rounded-md border border-input bg-background px-2 text-sm text-foreground">
                  <option value="">Choose a published flow…</option>
                  {flows.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
                </select>
              )}
            </div>
            {form.mode === "announcement" ? (
              <div className="space-y-1.5">
                <Textarea placeholder="Message to play (text-to-speech). E.g. Habari {name}, karibu kwenye tukio letu…" value={form.message}
                  onChange={(e) => setForm({ ...form, message: e.target.value })} rows={3} />
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">Insert (optional):</span>
                  {["name", "company", "reference"].map((v) => (
                    <button key={v} type="button" onClick={() => setForm((f) => ({ ...f, message: `${f.message}{${v}}` }))}
                      className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-foreground hover:bg-muted">{`{${v}}`}</button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Variables are filled per person from your imported file ({`{name}`} = their name column). Each is optional — if a person has no value, it is simply left out. Any extra column in your file works too, e.g. {`{balance}`}.
                </p>
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <span className="text-xs text-muted-foreground">Voice:</span>
                  <select value={form.voiceId} onChange={(e) => setForm({ ...form, voiceId: e.target.value })}
                    className="h-8 flex-1 rounded-md border border-input bg-background px-2 text-sm">
                    <option value="">Default (Swahili)</option>
                    {voices.map((v) => <option key={v.id} value={v.id}>{v.label} · {v.language}{v.gender ? ` · ${v.gender}` : ""}</option>)}
                  </select>
                  <Button size="sm" variant="outline" type="button" onClick={previewVoice} disabled={previewing}>
                    {previewing ? "Playing…" : "Preview"}
                  </Button>
                </div>
              </div>
            ) : form.mode === "direct" ? (
              <p className="text-xs text-muted-foreground">
                Direct mode places a plain call to each number with <span className="font-medium">no announcement, menu or flow</span>. The line simply connects (no automated audio) and the campaign records the outcome (answered / no answer / busy) as usual. Use this to just reach the numbers — nothing is played.
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                This mode runs your chosen flow on each answered call ({form.mode === "ai" ? "the flow's AI agent node" : form.mode === "live_agent" ? "its transfer/queue to an agent" : "its keypad menu"}).
                Build flows under <span className="font-medium">Voice → IVR Flows</span>.
                {flows.length === 0 && " No published flows yet — publish one first."}
              </p>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs text-muted-foreground">Simultaneous calls:</span>
              <Input type="number" min={1} max={40} value={form.concurrency}
                onChange={(e) => setForm({ ...form, concurrency: Math.max(1, Math.min(40, Number(e.target.value) || 1)) })}
                className="h-8 w-20" />
              <span className="text-xs text-muted-foreground">How many numbers are dialed at once (1–40). The list is worked through automatically; higher = faster. Africa's Talking allows up to ~40 at a time.</span>
            </div>
            <label className="flex items-start gap-2 text-sm text-muted-foreground">
              <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })} className="mt-1" />
              I confirm this organization has a lawful basis and permission to call these recipients.
            </label>
            <div className="flex gap-2">
              <Button size="sm" onClick={create} disabled={busy}>Create</Button>
              <Button size="sm" variant="outline" onClick={() => setCreating(false)}>Cancel</Button>
            </div>
          </CardContent>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base">Campaigns</CardTitle></CardHeader>
          <CardContent className="space-y-1">
            {list.length === 0 && <p className="text-sm text-muted-foreground">No campaigns yet.</p>}
            {list.map((c) => (
              <div key={c.id} role="button" tabIndex={0} onClick={() => void openCampaign(c.id)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") void openCampaign(c.id); }}
                className={`group flex w-full cursor-pointer items-center justify-between gap-2 rounded-md border px-3 py-2 text-left text-sm ${sel?.id === c.id ? "border-primary bg-primary/5" : "border-border"}`}>
                <span className="min-w-0 flex-1 truncate font-medium">{c.name}</span>
                <Badge className={STATUS_TONE[c.status] || ""}>{c.status}</Badge>
                <button type="button" title="Delete campaign" onClick={(e) => void del(c, e)}
                  className="rounded p-1 text-muted-foreground opacity-0 transition-opacity hover:bg-destructive/10 hover:text-destructive group-hover:opacity-100">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </CardContent>
        </Card>

        {sel ? (
          <Card>
            <CardHeader className="pb-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">{sel.name} <Badge className={STATUS_TONE[sel.status] || ""}>{sel.status}</Badge></CardTitle>
                <div className="flex flex-wrap gap-2">
                  {sel.status === "draft" && <Button size="sm" onClick={() => act("launch")} disabled={busy}><Play className="mr-1 h-4 w-4" />Launch</Button>}
                  {ACTIVE.has(sel.status) && <Button size="sm" variant="outline" onClick={() => act("pause")} disabled={busy}><Pause className="mr-1 h-4 w-4" />Pause</Button>}
                  {sel.status === "paused" && <Button size="sm" onClick={() => act("resume")} disabled={busy}><Play className="mr-1 h-4 w-4" />Resume</Button>}
                  {(ACTIVE.has(sel.status) || sel.status === "paused") && <Button size="sm" variant="destructive" onClick={() => act("cancel")} disabled={busy}><Square className="mr-1 h-4 w-4" />Cancel</Button>}
                  {sel.status !== "draft" && ((Number(st.no_answer) || 0) + (Number(st.busy) || 0) + (Number(st.failed) || 0)) > 0 && (
                    <Button size="sm" variant="outline" onClick={() => void redial()} disabled={busy}>
                      <PhoneOutgoing className="mr-1 h-4 w-4" />Redial unanswered ({(Number(st.no_answer) || 0) + (Number(st.busy) || 0) + (Number(st.failed) || 0)})
                    </Button>
                  )}
                  <Button size="sm" variant="outline" onClick={() => void openCampaign(sel.id)}><RefreshCw className="h-4 w-4" /></Button>
                  <a href={`${voiceApi.baseUrl}/voice/campaigns/${sel.id}/export/`} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="outline"><Download className="h-4 w-4" /></Button>
                  </a>
                </div>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              {sel.mode === "announcement" && sel.message_template_id && (
                <div className="space-y-2 rounded-md border p-3">
                  <p className="text-sm font-medium">Announcement message</p>
                  <Textarea value={msgDraft ?? sel.message_text ?? ""} onChange={(e) => setMsgDraft(e.target.value)} rows={3}
                    placeholder="The words played to each person. E.g. Habari {name}, karibu…" />
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-xs text-muted-foreground">Insert (optional):</span>
                    {["name", "company", "reference"].map((v) => (
                      <button key={v} type="button" onClick={() => setMsgDraft(`${msgDraft ?? sel.message_text ?? ""}{${v}}`)}
                        className="rounded border px-1.5 py-0.5 font-mono text-[11px] text-foreground hover:bg-muted">{`{${v}}`}</button>
                    ))}
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" onClick={() => void saveMessage()} disabled={busy || msgDraft === null || msgDraft === (sel.message_text ?? "")}>Save message</Button>
                    {msgDraft !== null && <Button size="sm" variant="outline" onClick={() => setMsgDraft(null)}>Cancel</Button>}
                  </div>
                  <p className="text-xs text-muted-foreground">Changing the words updates what future / redialed calls announce. Calls already placed are not changed.</p>
                </div>
              )}
              {sel.status === "draft" && (
                <div className="space-y-2 rounded-md border p-3">
                  <p className="text-sm font-medium">Import recipients</p>
                  <Textarea placeholder="Paste phone numbers (comma or new line) — +255..., 0765..." value={paste}
                    onChange={(e) => setPaste(e.target.value)} rows={2} />
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={importPaste} disabled={busy || !paste.trim()}>Add pasted numbers</Button>
                    <label className="inline-flex cursor-pointer items-center gap-1 text-sm text-primary">
                      <Upload className="h-4 w-4" />CSV / Excel
                      <input type="file" accept=".csv,.xlsx,.xls" className="hidden"
                        onChange={(e) => { const f = e.target.files?.[0]; if (f) void importFile(f); }} />
                    </label>
                    <a className="text-xs text-muted-foreground underline" href={`${voiceApi.baseUrl}/voice/campaigns/recipients-sample/`}>sample template</a>
                  </div>
                  <p className="text-xs text-muted-foreground">{sel.total_recipients} recipients imported.</p>
                </div>
              )}

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {[["Recipients", st.recipients], ["In progress", st.in_progress], ["Answered", st.answered],
                  ["Completed", st.message_completed], ["No answer", st.no_answer], ["Opted out", st.opted_out]].map(([label, n]) => (
                  <div key={label as string} className="rounded-md border p-2 text-center">
                    <div className="text-lg font-semibold">{(n as number) ?? 0}</div>
                    <div className="text-[11px] text-muted-foreground">{label}</div>
                  </div>
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead><tr className="text-left text-xs text-muted-foreground">
                    <th className="py-1 pr-3">Phone</th><th className="py-1 pr-3">Name</th><th className="py-1 pr-3">Status</th><th className="py-1 pr-3">Outcome</th><th className="py-1">Played</th>
                  </tr></thead>
                  <tbody>
                    {recips.length === 0 && <tr><td colSpan={5} className="py-2 text-muted-foreground">No recipients yet.</td></tr>}
                    {recips.map((r) => (
                      <tr key={r.id} className="border-t">
                        <td className="py-1 pr-3 font-mono">{r.phone}</td><td className="py-1 pr-3">{r.name}</td>
                        <td className="py-1 pr-3"><Badge className={STATUS_TONE[r.status] || "bg-slate-100 text-slate-700"}>{r.status.replace(/_/g, " ")}</Badge></td>
                        <td className="py-1 pr-3">{r.outcome}</td><td className="py-1">{r.message_percent}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        ) : (
          <Card><CardContent className="p-8 text-center text-sm text-muted-foreground">Select a campaign, or create one.</CardContent></Card>
        )}
      </div>
          </div>
        </main>
      </div>
    </div>
  );
}
