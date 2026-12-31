// Voicemail — a simple inbox of the messages callers left (and missed calls with none),
// kept deliberately plain: who called, what they said, whether you've called back, how long,
// and when. Distinct from Recordings (which is every call's audio). Data comes from the
// missed-calls endpoint; this page only reads and lets you listen.
import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronLeft, ChevronRight, Columns3, PhoneIncoming, PhoneCall, RefreshCw, Search } from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuLabel, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { PageSizeSelect, usePageSize } from "@/components/ui/ListPager";
import { PlayButton, RecordingPlayerBar, useRecordingPlayer } from "@/components/voice/RecordingPlayerBar";
import { useDialer } from "@/contexts/DialerContext";
import { appLocale } from "@/utils/appLocale";
import { cn } from "@/lib/utils";
import { callCenterApi, type MissedCall, type Voicemail as VoicemailMsg } from "@/services/callCenterApi";

type ColKey = "message" | "followup" | "length" | "time";
const COLS_KEY = "voice-voicemail-cols";
const COL_LABELS: Record<ColKey, string> = { message: "Message", followup: "Follow-up", length: "Length", time: "Time" };

const OPEN_STATUSES = new Set(["new", "assigned", "scheduled", "contacted", "unreachable"]);
const DONE_STATUSES = new Set(["called_back", "resolved"]);

const fmtLen = (s: number | null | undefined) => {
  if (!s || s <= 0) return "—";
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${s % 60}s` : `${s}s`;
};

const ago = (iso: string, suffix = true) => {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1) return "just now";
  const unit = m < 60 ? `${m}m` : m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`;
  return suffix ? `${unit} ago` : unit;
};

/** What the caller left: the transcript/summary, or a plain note when there is none yet. */
function messageText(r: MissedCall): { text: string; muted: boolean } {
  const vm = r.voicemail;
  if (!vm) return { text: "Hung up without leaving a message", muted: true };
  // AnalysisJobFull result shape varies by backend version; read its summary/transcript loosely.
  const ai = vm.analysis as { status?: string; result?: { summary?: string; transcript?: string } } | null;
  if (ai?.status === "completed") {
    const msg = ai.result?.summary || ai.result?.transcript;
    if (msg) return { text: msg, muted: false };
    return { text: "No clear message", muted: true };
  }
  if (ai?.status === "pending" || ai?.status === "processing") return { text: "Transcribing…", muted: true };
  return { text: "Not transcribed yet", muted: true };
}

export default function Voicemail() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [rows, setRows] = useState<MissedCall[]>([]);
  const [count, setCount] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize("voice-voicemail", 50);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState("all"); // all | with
  const [follow, setFollow] = useState("all");   // all | waiting | done
  const [callingId, setCallingId] = useState<string | null>(null);
  const [cols, setCols] = useState<Record<ColKey, boolean>>(() => {
    try { const raw = localStorage.getItem(COLS_KEY); if (raw) return { message: true, followup: true, length: true, time: true, ...JSON.parse(raw) }; } catch { /* defaults */ }
    return { message: true, followup: true, length: true, time: true };
  });
  const player = useRecordingPlayer();
  const { openDialer } = useDialer();

  const toggleCol = (k: ColKey) => setCols((prev) => {
    const next = { ...prev, [k]: !prev[k] };
    try { localStorage.setItem(COLS_KEY, JSON.stringify(next)); } catch { /* not remembered */ }
    return next;
  });

  useEffect(() => {
    const id = setTimeout(() => setSearch(query.trim()), 300);
    return () => clearTimeout(id);
  }, [query]);

  const params = useMemo(() => {
    const p: Record<string, string> = {};
    if (message === "with") p.voicemail = "true";
    if (follow === "waiting") p.status = "open";
    else if (follow === "done") p.status = "resolved";
    else p.status = "all";
    if (search) p.q = search;
    return p;
  }, [message, follow, search]);

  useEffect(() => setPage(1), [params]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const res = await callCenterApi.missed.list({ ...params, page, page_size: pageSize });
    if (res.success && res.data) {
      setRows(res.data.results);
      setCount(res.data.count);
    } else setError(res.error || "Could not load voicemails.");
    setLoading(false);
  }, [params, page, pageSize]);

  useEffect(() => { void load(); }, [load]);

  const listen = (r: MissedCall, vm: VoicemailMsg) =>
    player.toggle({
      id: vm.id, recordingId: vm.id, url: vm.storage_path, title: r.caller_number,
      subtitle: new Date(vm.created_at).toLocaleString(appLocale(), { dateStyle: "medium", timeStyle: "short" }),
      direction: "inbound", durationSeconds: vm.duration_seconds,
    });

  // Call the person back via the global dialer; if this was still waiting, record that it was called back.
  const callBack = async (r: MissedCall) => {
    openDialer(r.caller_number);
    if (!OPEN_STATUSES.has(r.status)) return;
    setCallingId(r.id);
    await callCenterApi.missed.update(r.id, { status: "called_back" });
    setCallingId(null);
    void load();
  };

  const pages = Math.max(1, Math.ceil(count / pageSize));
  const start = (page - 1) * pageSize;

  const followBadge = (r: MissedCall) => {
    if (DONE_STATUSES.has(r.status)) return <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">Called back</Badge>;
    if (r.status === "unresolved") return <Badge variant="outline" className="text-muted-foreground">Closed</Badge>;
    if (OPEN_STATUSES.has(r.status)) return <Badge className="border-amber-200 bg-amber-50 text-amber-700">Waiting</Badge>;
    return <Badge variant="outline">{r.status}</Badge>;
  };
  const followSub = (r: MissedCall) => {
    if (DONE_STATUSES.has(r.status)) return r.assigned_to_name || (r.last_followup_at ? ago(r.last_followup_at) : "");
    if (OPEN_STATUSES.has(r.status)) return `for ${ago(r.call_started_at, false)}`;
    return "";
  };

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className={cn("flex-1 overflow-y-auto overflow-x-hidden app-gutter", player.track && "pb-28")}>
          <div className="app-page space-y-3">
            <h1 className="text-xl font-bold tracking-tight text-foreground">Voicemail</h1>

            {/* Filters */}
            <div className="flex flex-wrap items-center gap-2">
              <Select value={message} onValueChange={setMessage}>
                <SelectTrigger className="h-9 w-40" aria-label="Message"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="with">With a message</SelectItem>
                </SelectContent>
              </Select>
              <Select value={follow} onValueChange={setFollow}>
                <SelectTrigger className="h-9 w-40" aria-label="Follow-up"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Any follow-up</SelectItem>
                  <SelectItem value="waiting">Waiting</SelectItem>
                  <SelectItem value="done">Called back</SelectItem>
                </SelectContent>
              </Select>
              <div className="relative min-w-[220px] flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by number or name" className="h-9 pl-9" aria-label="Search voicemails" />
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="outline" size="sm" className="h-9"><Columns3 className="mr-1.5 h-3.5 w-3.5" />Columns</Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Show columns</DropdownMenuLabel>
                  {(Object.keys(COL_LABELS) as ColKey[]).map((k) => (
                    <DropdownMenuCheckboxItem key={k} checked={cols[k]} onCheckedChange={() => toggleCol(k)}>{COL_LABELS[k]}</DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
              <Button variant="outline" size="icon" className="h-9 w-9" onClick={load} aria-label="Refresh"><RefreshCw className="h-4 w-4" /></Button>
            </div>

            {error && (
              <Card><CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                <AlertCircle className="h-10 w-10 text-destructive" />
                <p className="text-sm text-muted-foreground">{error}</p>
                <Button variant="outline" size="sm" onClick={load}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />Try again</Button>
              </CardContent></Card>
            )}

            {!error && loading && <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>}

            {!error && !loading && rows.length === 0 && (
              <Card><CardContent className="flex flex-col items-center gap-2 p-10 text-center">
                <PhoneIncoming className="h-10 w-10 text-muted-foreground" />
                <h3 className="text-base font-semibold text-foreground">No voicemails</h3>
                <p className="text-sm text-muted-foreground">Messages callers leave will appear here.</p>
              </CardContent></Card>
            )}

            {!error && !loading && rows.length > 0 && (
              <Card className="overflow-hidden p-0">
                <div className="overflow-x-auto">
                  <Table className="stack-table">
                    <TableHeader>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableHead>Caller</TableHead>
                        {cols.message && <TableHead>Message</TableHead>}
                        {cols.followup && <TableHead>Follow-up</TableHead>}
                        {cols.length && <TableHead>Length</TableHead>}
                        {cols.time && <TableHead>Time</TableHead>}
                        <TableHead className="w-24 text-right" />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {rows.map((r) => {
                        const started = new Date(r.call_started_at);
                        const msg = messageText(r);
                        const len = r.voicemail?.duration_seconds ?? r.waited_seconds;
                        return (
                          <TableRow key={r.id}>
                            <TableCell className="stack-main whitespace-nowrap align-top">
                              <span className="inline-flex items-center gap-1.5 font-mono text-sm font-semibold text-foreground">
                                <PhoneIncoming className="h-3.5 w-3.5 shrink-0 text-emerald-600" />{r.caller_number}
                              </span>
                            </TableCell>
                            {cols.message && (
                              <TableCell className="max-w-[520px] align-top">
                                <p className={cn("line-clamp-2 text-sm", msg.muted ? "text-muted-foreground" : "text-foreground/90")} title={msg.text}>{msg.text}</p>
                              </TableCell>
                            )}
                            {cols.followup && (
                              <TableCell className="whitespace-nowrap align-top">
                                {followBadge(r)}
                                {followSub(r) && <p className="mt-0.5 text-[11px] text-muted-foreground">{followSub(r)}</p>}
                              </TableCell>
                            )}
                            {cols.length && <TableCell className="whitespace-nowrap align-top font-mono text-sm tabular-nums text-foreground">{fmtLen(len)}</TableCell>}
                            {cols.time && (
                              <TableCell className="whitespace-nowrap align-top">
                                <p className="text-sm text-foreground">{ago(r.call_started_at)}</p>
                                <p className="text-xs text-muted-foreground">{started.toLocaleTimeString(appLocale(), { hour: "2-digit", minute: "2-digit" })}</p>
                              </TableCell>
                            )}
                            <TableCell className="align-top text-right">
                              <div className="flex items-center justify-end gap-1">
                                <Button size="icon" variant="ghost" className="h-8 w-8" title="Call back" aria-label="Call back" disabled={callingId === r.id} onClick={() => callBack(r)}>
                                  <PhoneCall className="h-4 w-4" />
                                </Button>
                                {r.voicemail && (
                                  <PlayButton active={player.isCurrent(r.voicemail.id)} playing={player.isPlaying(r.voicemail.id)} onClick={() => listen(r, r.voicemail!)} />
                                )}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2">
                  <PageSizeSelect value={pageSize} onChange={(n) => { setPageSize(n); setPage(1); }} disabled={loading} />
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="tabular-nums">{start + 1}–{start + rows.length} of {count.toLocaleString()} messages</span>
                    <div className="flex items-center gap-1">
                      <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Previous page" disabled={page <= 1 || loading} onClick={() => setPage((p) => p - 1)}><ChevronLeft className="h-4 w-4" /></Button>
                      <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Next page" disabled={page >= pages || loading} onClick={() => setPage((p) => p + 1)}><ChevronRight className="h-4 w-4" /></Button>
                    </div>
                  </div>
                </div>
              </Card>
            )}
          </div>
        </main>
      </div>
      <RecordingPlayerBar track={player.track} playing={player.playing} onPlayingChange={player.setPlaying} onClose={player.close} />
    </div>
  );
}
