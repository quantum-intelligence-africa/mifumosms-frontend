// Calls — every real call the business's numbers handled, laid out like a
// call-centre console: who called, which agent took it, when, how long, and
// what the AI made of it. One play button per row; playback lives in the
// bar at the bottom of the page.
import { PageSizeSelect, usePageSize } from "@/components/ui/ListPager";
import { appLocale } from "@/utils/appLocale";
import { useCallback, useEffect, useRef, useState, Fragment } from "react";
import { Trash2, ChevronDown, ChevronUp, ChevronLeft, ChevronRight, PhoneCall, PhoneIncoming, PhoneOutgoing, PhoneMissed, AlertCircle, RefreshCw, Search, Sparkles, Loader2 } from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { voiceApi } from "@/services/voiceApi";
import { useLanguage } from "@/hooks/useLanguage";
import { CALL_ENDED_EVENT } from "@/contexts/DialerContext";
import {
  AgentChip,
  PlayButton,
  RecordingPlayerBar,
  formatLength,
  formatSize,
  useRecordingPlayer,
} from "@/components/voice/RecordingPlayerBar";
import { cn } from "@/lib/utils";
import { CallAnalysisPanel } from "@/components/callcenter/CallAnalysisPanel";
import { AiSessionPanel } from "@/components/callcenter/AiSessionPanel";
import { useAuth } from "@/contexts/AuthContext";
import { forgetLists, recallList, rememberList } from "@/lib/recentLists";
import { isCallCenterSupervisor } from "@/utils/roleUtils";
import type { AnalysisJobFull } from "@/services/callCenterApi";

interface PaginatedResponse<T> {
  /** null when the rows were asked for without the total (`total=skip`); the total then comes from its own request. */
  count: number | null;
  next: string | null;
  previous: string | null;
  results: T[];
}

interface AgentSummary {
  id: string;
  name: string;
  phone_number: string;
  department: string;
}

interface RowRecording {
  id: string;
  storage_path: string;
  duration_seconds: number | null;
  size_bytes: number | null;
  count: number;
}

interface RowAnalysis {
  status: "pending" | "processing" | "completed" | "failed";
  sentiment: string;
  summary: string;
  intent: string;
  /** Why nothing was sent to the speech service: "too_short" or "no_speech". */
  skip_reason?: string;
}

interface CallSummary {
  id: string;
  direction: "inbound" | "outbound";
  /** The other party's saved contact name (or cached registered-name lookup); "" when unknown. */
  contact_name?: string;
  from_number: string;
  to_number: string;
  agent_number: string;
  agent: AgentSummary | null;
  status: string;
  provider_status: string;
  /** The server's one verdict (same on every screen). Older responses may not have it. */
  is_missed?: boolean;
  /** Follow-up status of this missed call (same as the Missed calls page); null when it was not missed. */
  followup_status?: string | null;
  call_outcome?: string;
  /** Why the call ended this way (queue timeout, asked for a callback, ...); "" when there is nothing more to say. */
  outcome_detail?: string;
  /** For a call nobody took: the agents (branches) it rang and the team it was sent to; null when answered or unknown. */
  missed_for?: { agents: string[]; team: string | null } | null;
  agent_name?: string;
  /** The agent who actually answered (from the answered attempt), kept even when the call's agent FK is unset. */
  answered_by?: { id: string | null; name: string; endpoint: string } | null;
  is_simulated: boolean;
  started_at: string;
  ended_at: string | null;
  duration_seconds: number | null;
  recording: RowRecording | null;
  analysis: RowAnalysis | null;
  /** Set when this caller rang the same line more than once that day: this row is the latest call, `calls` has every one of them. */
  group?: { count: number; answered: number; calls: CallSummary[] } | null;
  /** Set when this is an outbound call placed by a voice campaign — the campaign it belongs to. Null for normal calls. */
  campaign?: { id: string; name: string } | null;
}

type AnalysisJob = AnalysisJobFull;

interface CallRecordingItem {
  id: string;
  storage_path: string;
  duration_seconds: number | null;
  size_bytes: number | null;
  created_at: string;
  analysis: AnalysisJob | null;
}

interface CallDetail extends CallSummary {
  execution_log: Array<{ node_id: string; node_type: string; message: string }>;
  recordings: CallRecordingItem[];
}

type Tab = "all" | "inbound" | "outbound" | "answered" | "missed";
type Range = "7" | "30" | "90" | "all";
type T = ReturnType<typeof useLanguage>["t"];

const MISSED = new Set(["noanswer", "no_answer", "notanswered", "busy", "aborted", "failed", "rejected", "cancelled", "canceled"]);
const isMissed = (call: Pick<CallSummary, "status" | "provider_status" | "duration_seconds" | "is_missed">) =>
  call.is_missed ?? (call.status === "failed" || MISSED.has((call.provider_status || "").toLowerCase()) || (call.status === "completed" && !call.duration_seconds));

/** The person on the other end: the caller for a call that came in, the customer for one that went out. */
const otherParty = (call: Pick<CallSummary, "direction" | "from_number" | "to_number">) =>
  (call.direction === "outbound" ? call.to_number : call.from_number) || "—";

const sentimentVariant = (s: string): "default" | "secondary" | "destructive" | "outline" => {
  const v = s.toLowerCase();
  if (v === "positive") return "default";
  if (v === "negative") return "destructive";
  if (v) return "secondary";
  return "outline";
};

// Raw statuses as the telephony provider reports them — translated to a
// label a non-technical user reads at a glance, rather than surfaced
// verbatim (e.g. "aborted", "technical_failure").
const outcomeLabelKey = (raw: string): Parameters<T>[0] | null => {
  switch (raw) {
    case "success":
    case "completed":
      return "voice.calls.outcome_completed";
    case "failed":
      return "voice.calls.outcome_failed";
    case "busy":
      return "voice.calls.outcome_busy";
    case "noanswer":
    case "no_answer":
    case "notanswered":
      return "voice.calls.outcome_no_answer";
    case "aborted":
      return "voice.calls.outcome_aborted";
    case "rejected":
      return "voice.calls.outcome_rejected";
    case "cancelled":
    case "canceled":
      return "voice.calls.outcome_cancelled";
    case "technical_failure":
      return "voice.calls.outcome_technical_failure";
    case "ringing":
      return "voice.calls.outcome_ringing";
    case "in_progress":
      return "voice.calls.outcome_in_progress";
    default:
      return null;
  }
};

/** A list that has not answered after this long shows its error and "Try again" instead of placeholders that never end. */
const LIST_TIMEOUT_MS = 20_000;

const OUTCOME_LABELS = ["answered", "missed", "voicemail", "abandoned", "rejected", "failed"];

const outcomeLabel = (call: CallSummary, t: T) => {
  // The server's verdict first, so this page can never say something different from Call history.
  if (call.call_outcome && OUTCOME_LABELS.includes(call.call_outcome)) return t(`cc.history.outcome_${call.call_outcome}` as never);
  const raw = (call.provider_status || call.status || "").trim().toLowerCase();
  const key = outcomeLabelKey(raw);
  if (key) return t(key);
  const s = raw.replace(/_/g, " ");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export default function CallHistory({ initialTab = "all" }: { initialTab?: Tab } = {}) {
  const { t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { user } = useAuth();
  const [calls, setCalls] = useState<CallSummary[]>([]);
  // null = not known yet: the rows are shown first and the total is filled in when its own request answers
  const [count, setCount] = useState<number | null>(null);
  // true while rows on screen are being replaced by a fresh copy (a remembered list, or the previous filter's rows)
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize("voice-calls");
  const [hasNext, setHasNext] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, CallDetail>>({});
  const [detailLoading, setDetailLoading] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>(initialTab);
  const [range, setRange] = useState<Range>("30"); // a month by default: the whole history is a lot to group and page on every visit
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [agentId, setAgentId] = useState("all");
  const [sentiment, setSentiment] = useState("any");
  const [selectedCallIds, setSelectedCallIds] = useState<Set<string>>(new Set());
  const [openSummaries, setOpenSummaries] = useState<Set<string>>(new Set()); // AI summaries expanded via "Read more"
  const [openCallers, setOpenCallers] = useState<Set<string>>(new Set()); // long caller names expanded via "Read more"
  const [analyzing, setAnalyzing] = useState(false);
  const [analysisMessage, setAnalysisMessage] = useState<string | null>(null);
  // Deleting call logs is allowed only while SENDA support has switched it on for this organization (owners/admins only).
  const [deleteUntil, setDeleteUntil] = useState<string | null>(null);
  const [deleteMode, setDeleteMode] = useState<null | "selected" | "matching">(null);
  const [deleteText, setDeleteText] = useState("");
  const [deleting, setDeleting] = useState(false);
  const player = useRecordingPlayer();

  useEffect(() => {
    voiceApi.get<{ allowed: boolean; expires_at: string | null }>("/voice/calls/deletion/").then((res) => {
      if (res.success && res.data?.allowed) setDeleteUntil(res.data.expires_at);
    });
  }, []);
  const deletionAllowed = !!deleteUntil && new Date(deleteUntil).getTime() > Date.now();

  useEffect(() => {
    voiceApi.get<AgentSummary[]>("/voice/agents/").then((res) => res.success && res.data && setAgents(res.data));
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setSearch(query.trim()), 350);
    return () => clearTimeout(timer);
  }, [query]);

  const TABS: Array<[Tab, string]> = [
    ["all", t("voice.calls.tab_all")],
    ["inbound", t("voice.calls.tab_inbound")],
    ["outbound", t("voice.calls.tab_outbound")],
    ["answered", t("voice.calls.tab_answered")],
    ["missed", t("voice.calls.tab_missed")],
  ];
  const RANGES: Array<[Range, string]> = [
    ["7", t("voice.calls.range_7")],
    ["30", t("voice.calls.range_30")],
    ["90", t("voice.calls.range_90")],
    ["all", t("voice.calls.range_all")],
  ];

  const tRef = useRef(t);
  tRef.current = t;
  const reqSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const shownRef = useRef(0);
  shownRef.current = calls.length;
  const listPrefix = `calls|${user?.id ?? ""}|`;
  const fetchCalls = useCallback(
    async (pageNum: number, append: boolean, quiet = false) => {
      // quiet: refresh the rows in place (no loading skeleton, nothing collapses) after an action such as Analyze
      if (!append) abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      const seq = ++reqSeqRef.current;
      const params = new URLSearchParams({ page: String(pageNum), page_size: String(pageSize), group: "caller" });
      if (tab === "inbound" || tab === "outbound") params.set("direction", tab);
      if (tab === "answered") params.set("outcome", "answered");
      if (tab === "missed") params.set("missed", "true");
      if (range !== "all") params.set("days", range);
      if (search) params.set("q", search);
      if (agentId !== "all") params.set("agent", agentId);
      if (sentiment !== "any") params.set("sentiment", sentiment);
      const listKey = `${listPrefix}${params}`;
      if (append) setIsLoadingMore(true);
      else if (!quiet) {
        // A list seen in the last few minutes is shown at once and marked as updating; otherwise rows already on screen stay,
        // dimmed, until the new ones arrive. The placeholders are only for a first load with nothing to show.
        const kept = recallList<{ calls: CallSummary[]; count: number | null; hasNext: boolean }>(listKey);
        if (kept) {
          setCalls(kept.calls);
          setCount(kept.count);
          setHasNext(kept.hasNext);
          setPage(pageNum);
          setIsLoading(false);
          setIsRefreshing(true);
        } else if (shownRef.current > 0) {
          setCount(null);
          setIsRefreshing(true);
        } else {
          setIsLoading(true);
        }
      }
      if (!quiet) setError(null);
      // The rows come without the total (the server answers faster that way); the total follows from its own request.
      const res = await voiceApi.get<PaginatedResponse<CallSummary>>(`/voice/calls/?${params}&total=skip`, { signal: ctrl.signal, timeoutMs: LIST_TIMEOUT_MS });
      if (seq !== reqSeqRef.current || res.cancelled) return;
      if (res.success && res.data) {
        const rows = res.data.results;
        const next = Boolean(res.data.next);
        let total = res.data.count;
        setCalls((prev) => (append ? [...prev, ...rows] : rows));
        setHasNext(next);
        setPage(pageNum);
        if (typeof total === "number") setCount(total);
        else if (!next && pageNum === 1) setCount((total = rows.length)); // the whole list is on screen: nothing to ask
        else if (!quiet && !append) setCount(null);
        if (!append) rememberList(listKey, { calls: rows, count: total, hasNext: next });
        setIsLoading(false);
        setIsLoadingMore(false);
        setIsRefreshing(false);
        if (typeof total !== "number") {
          const counted = await voiceApi.get<{ count: number }>(`/voice/calls/?${params}&total=only`, { signal: ctrl.signal, timeoutMs: LIST_TIMEOUT_MS });
          if (seq !== reqSeqRef.current || counted.cancelled) return;
          if (counted.success && typeof counted.data?.count === "number") {
            setCount(counted.data.count);
            if (!append) rememberList(listKey, { calls: rows, count: counted.data.count, hasNext: next });
          }
        }
        return;
      }
      if (!quiet) setError(res.error || tRef.current("voice.calls.error_loading"));
      setIsLoading(false);
      setIsLoadingMore(false);
      setIsRefreshing(false);
    },
    [tab, range, search, agentId, sentiment, pageSize, listPrefix],
  );

  useEffect(() => {
    fetchCalls(1, false);
    return () => abortRef.current?.abort();
  }, [fetchCalls]);

  // The global dialer (sidebar "Piga simu") announces finished calls so this
  // list picks them up without a manual refresh. Refresh in place so rows stay visible.
  useEffect(() => {
    const refresh = () => {
      forgetLists(listPrefix); // a new call makes every remembered list of calls out of date
      fetchCalls(1, false, true);
    };
    window.addEventListener(CALL_ENDED_EVENT, refresh);
    return () => window.removeEventListener(CALL_ENDED_EVENT, refresh);
  }, [fetchCalls, listPrefix]);

  useEffect(() => {
    setSelectedCallIds(new Set());
    setAnalysisMessage(null);
  }, [tab, range, search, agentId, sentiment]);

  const toggleSelected = (callId: string) => {
    setSelectedCallIds((previous) => {
      const next = new Set(previous);
      if (next.has(callId)) next.delete(callId);
      else next.add(callId);
      return next;
    });
  };

  const runDelete = async () => {
    if (!deleteMode || deleting) return;
    setDeleting(true);
    const body = deleteMode === "selected"
      ? { ids: [...selectedCallIds] }
      : {
          all_matching: true,
          filters: {
            direction: tab === "inbound" || tab === "outbound" ? tab : undefined, missed: tab === "missed" ? "true" : undefined, outcome: tab === "answered" ? "answered" : undefined,
            days: range !== "all" ? range : undefined, q: search || undefined, agent: agentId !== "all" ? agentId : undefined,
            sentiment: sentiment !== "any" ? sentiment : undefined,
          },
        };
    const res = await voiceApi.post<{ deleted: number; skipped_live: number }>("/voice/calls/delete/", body);
    setDeleting(false);
    if (!res.success || !res.data) {
      setError(res.error || t("voice.calls.delete_failed"));
      setDeleteMode(null);
      return;
    }
    setDeleteMode(null);
    setDeleteText("");
    setSelectedCallIds(new Set());
    setAnalysisMessage(
      t("voice.calls.delete_done", { count: res.data.deleted }) + (res.data.skipped_live ? ` · ${t("voice.calls.delete_skipped_live", { count: res.data.skipped_live })}` : ""),
    );
    setDetails({});
    forgetLists(listPrefix);
    await fetchCalls(1, false);
  };

  // force = re-run even if a call was already analysed (its first analysis produced no usable summary — e.g. a
  // transcription that failed — so pressing Analyze again should redo it, not be skipped as "already analysed").
  const analyzeSelected = async (callIds: string[], force = false) => {
    if (!callIds.length || analyzing) return;
    setAnalyzing(true);
    setAnalysisMessage(null);
    const res = await voiceApi.post<{ queued: number; reason?: string }>("/audio/analyze-calls/", { call_ids: callIds, force });
    if (res.success && res.data) {
      setAnalysisMessage(
        res.data.queued > 0
          ? t("voice.calls.analysis_queued", { count: res.data.queued })
          : t(res.data.reason === "busy" ? "voice.calls.analysis_busy" : "voice.calls.analysis_done"),
      );
      setSelectedCallIds(new Set());
      forgetLists(listPrefix);
      await fetchCalls(1, false, true);
      // refresh only the calls that were opened, in place, so the open rows stay open
      const opened = Object.keys(details).filter((id) => callIds.includes(id));
      for (const id of opened) {
        const detail = await voiceApi.get<CallDetail>(`/voice/calls/${id}/`);
        if (detail.success && detail.data) setDetails((prev) => ({ ...prev, [id]: detail.data as CallDetail }));
      }
    } else {
      setError(res.error || t("voice.calls.analysis_error"));
    }
    setAnalyzing(false);
  };

  const toggleExpand = async (callId: string) => {
    if (expandedId === callId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(callId);
    if (!details[callId]) {
      setDetailLoading(callId);
      const res = await voiceApi.get<CallDetail>(`/voice/calls/${callId}/`);
      if (res.success && res.data) setDetails((prev) => ({ ...prev, [callId]: res.data as CallDetail }));
      setDetailLoading(null);
    }
  };

  const seekCall = (call: CallSummary, rec: { id: string; storage_path: string; duration_seconds: number | null }, seconds: number) => {
    const when = new Date(call.started_at).toLocaleString(appLocale(), { dateStyle: "medium", timeStyle: "short" });
    player.seek({
      id: rec.id, recordingId: rec.id, url: rec.storage_path, title: otherParty(call), subtitle: [call.agent?.name, when].filter(Boolean).join(" · "),
      direction: call.direction, durationSeconds: rec.duration_seconds,
    }, seconds);
  };

  const refreshDetail = async (callId: string) => {
    const res = await voiceApi.get<CallDetail>(`/voice/calls/${callId}/`);
    if (res.success && res.data) setDetails((prev) => ({ ...prev, [callId]: res.data as CallDetail }));
  };

  const playCall = (call: CallSummary, rec: { id: string; storage_path: string; duration_seconds: number | null }) => {
    const when = new Date(call.started_at).toLocaleString(appLocale(), { dateStyle: "medium", timeStyle: "short" });
    player.toggle({
      id: rec.id,
      recordingId: rec.id,
      url: rec.storage_path,
      title: otherParty(call),
      subtitle: [call.agent?.name, when].filter(Boolean).join(" · "),
      direction: call.direction,
      durationSeconds: rec.duration_seconds,
    });
  };

  const filtered = search || tab !== "all" || range !== "all" || agentId !== "all" || sentiment !== "any";
  // A grouped row stands for every call in it: selecting the row selects them all.
  const idsOf = (call: CallSummary) => (call.group ? call.group.calls.map((c) => c.id) : [call.id]);
  // Analysis needs a recording, so "analyze this number" means every recorded call in the group — not just the
  // representative row. (A number with five calls gets all five analysed, each with its own transcript/summary.)
  const recordedIdsOf = (call: CallSummary) =>
    (call.group ? call.group.calls : [call]).filter((c) => c.recording).map((c) => c.id);
  const selectableCalls = calls.filter((call) => Boolean(call.recording) || deletionAllowed);
  const allSelectableSelected = selectableCalls.length > 0 && selectableCalls.every((call) => idsOf(call).every((id) => selectedCallIds.has(id)));
  const toggleMany = (ids: string[]) =>
    setSelectedCallIds((previous) => {
      const next = new Set(previous);
      const all = ids.every((id) => next.has(id));
      ids.forEach((id) => (all ? next.delete(id) : next.add(id)));
      return next;
    });

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className={cn("flex-1 overflow-y-auto overflow-x-hidden app-gutter", player.track && "pb-28")}>
          <div className="app-page space-y-3">
            {/* On phones the period buttons always sit on their own row: sharing a row with the title made them drop down, and the
                whole list with them, as soon as the count line grew longer than "Loading". */}
            <header className="flex flex-col items-start gap-3 sm:flex-row sm:flex-wrap sm:items-end sm:justify-between">
              <div>
                <h1 className="text-xl font-bold tracking-tight text-foreground">{t("nav.calls")}</h1>
                <p className="mt-0.5 text-sm text-foreground/60">
                  {isLoading ? t("voice.calls.loading") : count === null ? t("voice.calls.counting") : t("voice.calls.count_subtitle", { count: count.toLocaleString() })}
                  {isRefreshing && <span className="ml-2 inline-flex items-center gap-1 text-xs text-muted-foreground" role="status"><Loader2 className="h-3 w-3 animate-spin" />{t("voice.calls.updating")}</span>}
                </p>
              </div>
              <div className="inline-flex rounded-lg border border-border bg-card p-0.5" role="group" aria-label={t("voice.calls.range_group_label")}>
                {RANGES.map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setRange(value)}
                    className={cn(
                      "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                      range === value ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </header>

            <div className="inline-flex rounded-lg bg-muted p-0.5" role="tablist">
              {TABS.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="tab"
                  aria-selected={tab === value}
                  onClick={() => setTab(value)}
                  className={cn(
                    "rounded-md px-3.5 py-1.5 text-sm font-medium transition-colors",
                    tab === value ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("voice.calls.search_placeholder")}
                  className="h-10 pl-9"
                  aria-label={t("voice.calls.search_aria")}
                />
              </div>

              {(analysisMessage || selectedCallIds.size > 0) && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
                  <p className="text-sm text-foreground/80">
                    {analysisMessage || t("voice.calls.selected_count", { count: selectedCallIds.size })}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {selectedCallIds.size > 0 && calls.some((c) => selectedCallIds.has(c.id) && recordedIdsOf(c).length > 0) && (
                      <Button size="sm" onClick={() => analyzeSelected(calls.filter((c) => selectedCallIds.has(c.id)).flatMap((c) => recordedIdsOf(c)))} disabled={analyzing}>

                        {analyzing ? t("voice.calls.analysis_running") : t("voice.calls.analyze_selected")}
                      </Button>
                    )}
                    {deletionAllowed && selectedCallIds.size > 0 && (
                      <Button size="sm" variant="destructive" onClick={() => { setDeleteText(""); setDeleteMode("selected"); }}>
                        <Trash2 className="mr-1.5 h-3.5 w-3.5" />{t("voice.calls.delete_selected")}
                      </Button>
                    )}
                  </div>
                </div>
              )}
              {deletionAllowed && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
                  <p className="text-xs text-foreground/80">{t("voice.calls.delete_allowed_until", { time: new Date(deleteUntil as string).toLocaleString(appLocale(), { dateStyle: "medium", timeStyle: "short" }) })}</p>
                  <Button size="sm" variant="outline" disabled={!count || isRefreshing} onClick={() => { setDeleteText(""); setDeleteMode("matching"); }}>
                    <Trash2 className="mr-1.5 h-3.5 w-3.5" />{t("voice.calls.delete_matching", { count: count ?? 0 })}
                  </Button>
                </div>
              )}
              <Select value={agentId} onValueChange={setAgentId}>
                <SelectTrigger className="h-10 w-full sm:w-40" aria-label={t("voice.calls.agent_aria")}>
                  <SelectValue placeholder={t("voice.calls.all_agents")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("voice.calls.all_agents")}</SelectItem>
                  {agents.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select value={sentiment} onValueChange={setSentiment}>
                <SelectTrigger className="h-10 w-full sm:w-40" aria-label={t("voice.calls.sentiment_aria")}>
                  <SelectValue placeholder={t("voice.calls.any_sentiment")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">{t("voice.calls.any_sentiment")}</SelectItem>
                  <SelectItem value="positive">{t("voice.calls.sentiment_positive")}</SelectItem>
                  <SelectItem value="neutral">{t("voice.calls.sentiment_neutral")}</SelectItem>
                  <SelectItem value="negative">{t("voice.calls.sentiment_negative")}</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {error && (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                  <AlertCircle className="h-10 w-10 text-destructive" />
                  <p className="text-sm text-muted-foreground">{error}</p>
                  <Button variant="outline" size="sm" onClick={() => fetchCalls(1, false)}>
                    <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
                    {t("common.try_again")}
                  </Button>
                </CardContent>
              </Card>
            )}

            {!error && isLoading && (
              <div className="space-y-2">
                {Array.from({ length: 6 }).map((_, i) => (
                  <Skeleton key={i} className="h-12" />
                ))}
              </div>
            )}

            {!error && !isLoading && calls.length === 0 && (
              <Card>
                <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
                  <PhoneCall className="h-10 w-10 text-muted-foreground" />
                  <h3 className="text-base font-semibold text-foreground">
                    {filtered ? t("voice.calls.no_match_title") : t("voice.calls.no_calls_title")}
                  </h3>
                  <p className="text-sm text-muted-foreground">
                    {filtered ? t("voice.calls.no_match_desc") : t("voice.calls.no_calls_desc")}
                  </p>
                </CardContent>
              </Card>
            )}

            {!error && !isLoading && calls.length > 0 && (
              <Card className={cn("overflow-hidden p-0 transition-opacity", isRefreshing && "pointer-events-none opacity-60")} aria-busy={isRefreshing}>
                <div className="overflow-x-auto">
                  {/* w-auto so columns size to content and pack left: no giant empty AI-summary gap pushing
                      Sentiment/Actions off-screen. Any slack sits as trailing space on the right instead. */}
                  <Table className="stack-table w-auto">
                    <TableHeader>
                      <TableRow className="bg-muted/50 hover:bg-muted/50">
                        <TableHead className="w-12">
                          <input
                            type="checkbox"
                            aria-label={t("voice.calls.select_all_recorded")}
                            checked={allSelectableSelected}
                            onChange={() => {
                              setSelectedCallIds(
                                allSelectableSelected ? new Set() : new Set(selectableCalls.flatMap(idsOf)),
                              );
                            }}
                            disabled={!selectableCalls.length}
                            className="h-4 w-4 rounded border-border accent-primary"
                          />
                        </TableHead>
                        <TableHead className="w-10 pr-0" aria-label={t("voice.calls.col_play")} />
                        <TableHead>{t("voice.calls.col_caller")}</TableHead>
                        <TableHead>{t("voice.calls.col_agent")}</TableHead>
                        <TableHead className="min-w-[160px] max-w-[460px]">{t("voice.calls.col_ai_summary")}</TableHead>
                        <TableHead>{t("voice.calls.col_sentiment")}</TableHead>
                        <TableHead>{t("voice.calls.col_length")}</TableHead>
                        <TableHead>{t("voice.calls.col_time")}</TableHead>
                        <TableHead className="w-28 text-right">{t("voice.calls.actions")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {calls.map((call) => {
                        const expanded = expandedId === call.id;
                        const detail = details[call.id];
                        const missed = isMissed(call);
                        const rec = call.recording;
                        const started = new Date(call.started_at);
                        const Icon = missed ? PhoneMissed : call.direction === "outbound" ? PhoneOutgoing : PhoneIncoming;
                        const iconTone = missed ? "text-destructive" : call.direction === "outbound" ? "text-blue-600" : "text-emerald-600";
                        const party = otherParty(call);
                        const callerOpen = openCallers.has(call.id);
                        const subtitle =
                          call.analysis?.intent ||
                          (missed
                            ? `${outcomeLabel(call, t)}${call.outcome_detail ? ` · ${t(`cc.history.detail_${call.outcome_detail}` as never)}` : ""}${call.followup_status ? ` · ${t("cc.calls.followup", { status: t(`cc.missed.status_${call.followup_status}` as never) })}` : ""}`
                            : call.direction === "outbound"
                              ? t("voice.calls.outbound_call")
                              : t("voice.calls.inbound_call"));
                        return (
                          <Fragment key={call.id}>
                            <TableRow
                              className={cn("cursor-pointer", rec && player.isCurrent(rec.id) && "bg-primary/5 hover:bg-primary/5")}
                              onClick={() => toggleExpand(call.id)}
                            >
                              <TableCell className="pr-0" onClick={(event) => event.stopPropagation()}>
                                <input
                                  type="checkbox"
                                  aria-label={t("voice.calls.select_call")}
                                  checked={idsOf(call).every((id) => selectedCallIds.has(id))}
                                  onChange={() => toggleMany(idsOf(call))}
                                  disabled={!rec && !deletionAllowed}
                                  className="h-4 w-4 rounded border-border accent-primary"
                                />
                              </TableCell>
                              <TableCell className="pr-0">
                                {rec ? (
                                  <PlayButton active={player.isCurrent(rec.id)} playing={player.isPlaying(rec.id)} onClick={() => playCall(call, rec)} />
                                ) : (
                                  <span className="flex h-8 w-8 items-center justify-center rounded-full border border-dashed border-border text-muted-foreground/50" title={t("voice.calls.no_recording")}>
                                    <Icon className="h-3.5 w-3.5" />
                                  </span>
                                )}
                              </TableCell>
                              <TableCell className="stack-main">
                                <div className="max-w-[12rem]">
                                  {call.contact_name && (
                                    <p className="truncate pl-5 text-sm font-semibold text-foreground" title={call.contact_name}>
                                      {call.contact_name}
                                    </p>
                                  )}
                                  <div className={cn("flex items-center gap-1.5 font-mono text-sm text-foreground", !call.contact_name && "font-semibold")}>
                                    <Icon className={cn("h-3.5 w-3.5 shrink-0", iconTone)} />
                                    <span className={cn("min-w-0", !callerOpen && "truncate")} title={party}>{party}</span>
                                    {party.length > 20 && (
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          setOpenCallers((prev) => {
                                            const next = new Set(prev);
                                            next.has(call.id) ? next.delete(call.id) : next.add(call.id);
                                            return next;
                                          });
                                        }}
                                        className="shrink-0 font-sans text-xs font-normal text-primary hover:underline"
                                      >
                                        {callerOpen ? t("voice.calls.read_less") : t("voice.calls.read_more")}
                                      </button>
                                    )}
                                  </div>
                                  <p className="mt-0.5 truncate pl-5 text-xs text-muted-foreground" title={subtitle}>
                                    {subtitle}
                                  </p>
                                  {call.group && (
                                    <Badge
                                      variant="secondary"
                                      className="ml-5 mt-1"
                                      title={t("voice.calls.group_hint", { total: call.group.count, answered: call.group.answered })}
                                    >
                                      {call.group.answered > 0
                                        ? t("voice.calls.group_answered", { count: call.group.answered })
                                        : t("voice.calls.group_calls", { count: call.group.count })}
                                    </Badge>
                                  )}
                                </div>
                              </TableCell>
                              <TableCell data-label={t("voice.calls.col_agent")} className="whitespace-nowrap">
                                {!call.agent && call.missed_for ? (
                                  <div className="max-w-[14rem]" title={[...call.missed_for.agents, call.missed_for.team].filter(Boolean).join(", ")}>
                                    {call.group && call.group.answered > 0 ? (
                                      <p className="text-[11px] font-medium text-green-600">{t("cc.calls.answered_later")}</p>
                                    ) : (
                                      <p className="text-[11px] font-medium text-destructive">{t("cc.calls.missed_at")}</p>
                                    )}
                                    <p className="truncate text-sm text-foreground">{call.missed_for.agents.length ? call.missed_for.agents.join(", ") : call.missed_for.team}</p>
                                    {call.missed_for.agents.length > 0 && call.missed_for.team && !call.missed_for.agents.includes(call.missed_for.team) && (
                                      <p className="truncate text-xs text-muted-foreground">{call.missed_for.team}</p>
                                    )}
                                  </div>
                                ) : call.campaign && !(call.agent?.name || call.answered_by?.name || call.agent_name) ? (
                                  // Outbound campaign calls have no human agent — show the campaign instead of a blank "—".
                                  <div className="max-w-[14rem]" title={call.campaign.name}>
                                    <p className="text-[11px] font-medium text-blue-600">{t("voice.calls.campaign")}</p>
                                    <p className="truncate text-sm text-foreground">{call.campaign.name}</p>
                                  </div>
                                ) : (
                                  <AgentChip name={call.agent?.name || call.answered_by?.name || call.agent_name} department={call.agent?.department} />
                                )}
                              </TableCell>
                              <TableCell data-label={t("voice.calls.col_ai_summary")}>
                                {call.analysis?.summary ? (
                                  <div className="max-w-[440px]">
                                    <p
                                      className={cn("text-sm text-foreground/80", !openSummaries.has(call.id) && "line-clamp-2")}
                                      title={call.analysis.summary}
                                    >
                                      {call.analysis.summary}
                                    </p>
                                    {call.analysis.summary.length > 110 && (
                                      <button
                                        type="button"
                                        onClick={(event) => {
                                          event.stopPropagation();
                                          setOpenSummaries((prev) => {
                                            const next = new Set(prev);
                                            next.has(call.id) ? next.delete(call.id) : next.add(call.id);
                                            return next;
                                          });
                                        }}
                                        className="mt-0.5 text-xs font-medium text-primary hover:underline"
                                      >
                                        {openSummaries.has(call.id) ? t("voice.calls.read_less") : t("voice.calls.read_more")}
                                      </button>
                                    )}
                                  </div>
                                ) : call.analysis?.status === "pending" || call.analysis?.status === "processing" ? (
                                  <span className="text-xs text-muted-foreground">{t("voice.calls.outcome_in_progress")}</span>
                                ) : call.outcome_detail === "voicemail_left" || call.outcome_detail === "callback_requested" ? (
                                  <Badge variant="outline" className={cn("whitespace-normal text-left", call.followup_status === "resolved" ? "border-green-600/40 text-green-700" : "border-orange-500/50 text-orange-600")}>
                                    {call.followup_status === "resolved" ? t("cc.calls.voicemail_done") : t("cc.calls.voicemail_waiting")}
                                  </Badge>
                                ) : (
                                  // Never a bare dash: say why there is no summary, so it is clear what to do about it.
                                  <span className="text-xs text-muted-foreground">
                                    {!rec ? t("voice.calls.summary_no_recording")
                                      : !call.analysis ? t("voice.calls.summary_not_analysed")
                                      : call.analysis.status === "failed" ? t("voice.calls.summary_failed")
                                      : call.analysis.skip_reason === "too_short" ? t("voice.calls.summary_too_short")
                                      : call.analysis.skip_reason === "no_speech" ? t("voice.calls.summary_no_voice")
                                      : t("voice.calls.summary_unclear")}
                                  </span>
                                )}
                                {!call.analysis?.summary && rec && call.analysis?.status === "completed" && (call.outcome_detail === "voicemail_left" || call.outcome_detail === "callback_requested") && (
                                  <span className="mt-1 block text-[11px] text-muted-foreground">{t("voice.calls.summary_unclear")}</span>
                                )}
                              </TableCell>
                              <TableCell data-label={t("voice.calls.col_sentiment")}>
                                {call.analysis?.sentiment ? (
                                  <Badge variant={sentimentVariant(call.analysis.sentiment)} className="capitalize">
                                    {call.analysis.sentiment}
                                  </Badge>
                                ) : (
                                  <span className="text-sm text-muted-foreground">—</span>
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap font-mono text-sm tabular-nums text-foreground">{formatLength(call.duration_seconds)}</TableCell>
                              <TableCell className="whitespace-nowrap">
                                <p className="font-mono text-sm text-foreground">{started.toLocaleDateString(appLocale(), { month: "short", day: "2-digit" })}</p>
                                <p className="font-mono text-xs text-muted-foreground">{started.toLocaleTimeString(appLocale(), { hour: "2-digit", minute: "2-digit" })}</p>
                              </TableCell>
                              <TableCell className="text-right" onClick={(event) => event.stopPropagation()}>
                                <div className="flex items-center justify-end gap-1">
                                  {recordedIdsOf(call).length > 0 && (
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="h-8 px-2"
                                      title={t("voice.calls.analyze_call")}
                                      aria-label={t("voice.calls.analyze_call")}
                                      onClick={() => analyzeSelected(recordedIdsOf(call), Boolean(call.analysis))}
                                      disabled={analyzing}
                                    >

                                      <span className="text-xs">{t("voice.calls.analyze_short")}</span>
                                    </Button>
                                  )}
                                  {expanded ? <ChevronUp className="h-4 w-4 text-muted-foreground" /> : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
                                </div>
                              </TableCell>
                            </TableRow>

                            {expanded && (
                              <TableRow className="hover:bg-transparent">
                                <TableCell colSpan={9} className="bg-muted/30 p-4">
                                  {call.group && (
                                    <div className="mb-4 space-y-1.5">
                                      <p className="text-xs font-medium text-muted-foreground">
                                        {t("voice.calls.group_title", { total: call.group.count, answered: call.group.answered })}
                                      </p>
                                      {call.group.calls.map((sub) => {
                                        const subMissed = isMissed(sub);
                                        const subRec = sub.recording;
                                        return (
                                          <div key={sub.id} className="flex flex-wrap items-center gap-3 rounded-md border border-border bg-background px-3 py-2 text-sm">
                                            {subRec ? (
                                              <PlayButton active={player.isCurrent(subRec.id)} playing={player.isPlaying(subRec.id)} onClick={() => playCall(sub, subRec)} />
                                            ) : (
                                              <span className="h-8 w-8 shrink-0" />
                                            )}
                                            <span className="font-mono text-xs text-muted-foreground">
                                              {new Date(sub.started_at).toLocaleString(appLocale(), { dateStyle: "short", timeStyle: "short" })}
                                            </span>
                                            <span className="font-mono tabular-nums">{formatLength(sub.duration_seconds)}</span>
                                            <Badge variant={subMissed ? "destructive" : "default"}>{outcomeLabel(sub, t)}</Badge>
                                            {sub.analysis?.summary ? (
                                              <span className="line-clamp-1 min-w-0 flex-1 text-xs text-foreground/80" title={sub.analysis.summary}>{sub.analysis.summary}</span>
                                            ) : (
                                              <span className="min-w-0 flex-1 text-xs text-muted-foreground">
                                                {sub.analysis?.status === "pending" || sub.analysis?.status === "processing" ? t("voice.calls.outcome_in_progress")
                                                  : !subRec ? t("voice.calls.summary_no_recording")
                                                  : !sub.analysis ? t("voice.calls.summary_not_analysed")
                                                  : sub.analysis.status === "failed" ? t("voice.calls.summary_failed")
                                                  : t("voice.calls.summary_unclear")}
                                              </span>
                                            )}
                                            {subRec && (
                                              <Button
                                                variant="ghost"
                                                size="sm"
                                                className="h-7 shrink-0 px-2"
                                                title={t("voice.calls.analyze_call")}
                                                aria-label={t("voice.calls.analyze_call")}
                                                onClick={() => analyzeSelected([sub.id], Boolean(sub.analysis))}
                                                disabled={analyzing}
                                              >

                                                <span className="text-xs">{t("voice.calls.analyze_short")}</span>
                                              </Button>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  )}
                                  {detailLoading === call.id && <Skeleton className="h-20" />}
                                  {detail && (
                                    <div className="grid gap-4 lg:grid-cols-2">
                                      <div className="space-y-2">
                                        <p className="text-xs font-medium text-muted-foreground">{t("voice.calls.details")}</p>
                                        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                                          {(detail.contact_name || call.contact_name) && (
                                            <>
                                              <dt className="text-muted-foreground">{t("voice.calls.contact")}</dt>
                                              <dd className="font-semibold text-foreground">{detail.contact_name || call.contact_name}</dd>
                                            </>
                                          )}
                                          <dt className="text-muted-foreground">{t("voice.calls.from")}</dt>
                                          <dd className="font-mono text-foreground">{detail.from_number || "—"}</dd>
                                          <dt className="text-muted-foreground">{t("voice.calls.to")}</dt>
                                          <dd className="font-mono text-foreground">{detail.to_number || "—"}</dd>
                                          <dt className="text-muted-foreground">{t("voice.calls.outcome")}</dt>
                                          <dd>
                                            <Badge variant={missed ? "destructive" : "default"}>{outcomeLabel(call, t)}</Badge>
                                          </dd>
                                          {!detail.agent && call.missed_for && (
                                            <>
                                              <dt className="text-muted-foreground">{t("cc.calls.missed_at")}</dt>
                                              <dd className="text-foreground">
                                                {[...call.missed_for.agents, ...(call.missed_for.team && !call.missed_for.agents.includes(call.missed_for.team) ? [call.missed_for.team] : [])].join(" · ")}
                                              </dd>
                                            </>
                                          )}
                                          {(detail.agent || call.answered_by?.name || call.agent_name) && (
                                            <>
                                              <dt className="text-muted-foreground">{t("voice.calls.col_agent")}</dt>
                                              <dd className="text-foreground">
                                                {detail.agent
                                                  ? (detail.agent.department && detail.agent.department !== detail.agent.name
                                                      ? `${detail.agent.name} · ${detail.agent.department}`
                                                      : detail.agent.name)
                                                  : (call.answered_by?.name || call.agent_name)}
                                              </dd>
                                            </>
                                          )}
                                          {detail.recordings[0] && (
                                            <>
                                              <dt className="text-muted-foreground">{t("voice.calls.recording")}</dt>
                                              <dd className="text-foreground">
                                                {formatSize(detail.recordings[0].size_bytes)} · {t("voice.calls.stored")}{" "}
                                                {new Date(detail.recordings[0].created_at).toLocaleString(appLocale(), { dateStyle: "short", timeStyle: "short" })}
                                              </dd>
                                            </>
                                          )}
                                        </dl>

                                        <AiSessionPanel callId={call.id} />

                                        {detail.recordings.length === 0 && (
                                          <p className="pt-2 text-xs text-muted-foreground">{t("voice.calls.no_recording_for_call")}</p>
                                        )}

                                        {detail.recordings[0]?.analysis && (
                                          <div className="rounded-md border border-border bg-background p-3">
                                            <CallAnalysisPanel
                                              job={detail.recordings[0].analysis}
                                              canReview={isCallCenterSupervisor(user)}
                                              onChanged={() => void refreshDetail(call.id)}
                                              onSeek={(seconds) => seekCall(call, detail.recordings[0], seconds)}
                                            />
                                          </div>
                                        )}

                                        {/* The row's own play button already covers the first (usual) recording;
                                            list only additional ones here, for the rare multi-recording call. */}
                                        {detail.recordings.length > 1 && (
                                          <div className="space-y-1.5 pt-2">
                                            <p className="text-xs font-medium text-muted-foreground">
                                              {t("voice.calls.other_recordings")}
                                            </p>
                                            {detail.recordings.slice(1).map((r) => (
                                              <div key={r.id} className="flex items-center gap-3 rounded-md border border-border bg-background px-3 py-2">
                                                <PlayButton active={player.isCurrent(r.id)} playing={player.isPlaying(r.id)} onClick={() => playCall(call, r)} />
                                                <div className="min-w-0 flex-1 text-xs text-muted-foreground">
                                                  <span className="font-mono text-foreground">{formatLength(r.duration_seconds)}</span>
                                                  {" · "}
                                                  {formatSize(r.size_bytes)}
                                                  {" · "}
                                                  {new Date(r.created_at).toLocaleString(appLocale(), { dateStyle: "short", timeStyle: "short" })}
                                                </div>
                                                {r.analysis?.result?.sentiment && (
                                                  <Badge variant={sentimentVariant(r.analysis.result.sentiment)} className="capitalize">
                                                    {r.analysis.result.sentiment}
                                                  </Badge>
                                                )}
                                              </div>
                                            ))}
                                          </div>
                                        )}

                                        
                                      </div>

                                      <div className="space-y-1">
                                        <p className="text-xs font-medium text-muted-foreground">{t("voice.calls.journey")}</p>
                                        {detail.execution_log.length > 0 ? (
                                          <ol className="max-h-56 space-y-1 overflow-y-auto rounded-md bg-background p-2">
                                            {detail.execution_log.map((entry, i) => (
                                              <li key={i} className="text-xs text-muted-foreground">
                                                <span className="mr-1.5 inline-block w-4 text-right font-mono text-foreground/40">{i + 1}</span>
                                                {entry.message}
                                              </li>
                                            ))}
                                          </ol>
                                        ) : (
                                          <p className="text-xs text-muted-foreground">—</p>
                                        )}
                                      </div>
                                    </div>
                                  )}
                                </TableCell>
                              </TableRow>
                            )}
                          </Fragment>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </Card>
            )}

            {!error && !isLoading && calls.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <PageSizeSelect value={pageSize} onChange={setPageSize} disabled={isLoading || isLoadingMore} />
                <div className="flex items-center gap-3 text-xs text-muted-foreground">
                  <span className="tabular-nums">
                    {(page - 1) * pageSize + 1}–{(page - 1) * pageSize + calls.length}{count !== null && ` of ${count.toLocaleString()}`}
                  </span>
                  <div className="flex items-center gap-1">
                    <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Previous page" disabled={page <= 1 || isLoading || isLoadingMore} onClick={() => fetchCalls(page - 1, false)}>
                      <ChevronLeft className="h-4 w-4" />
                    </Button>
                    <Button variant="outline" size="icon" className="h-8 w-8" aria-label="Next page" disabled={!hasNext || isLoading || isLoadingMore} onClick={() => fetchCalls(page + 1, false)}>
                      <ChevronRight className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </main>
      </div>
      <RecordingPlayerBar track={player.track} playing={player.playing} onPlayingChange={player.setPlaying} onClose={player.close} />
      <Dialog open={!!deleteMode} onOpenChange={(o) => { if (!o && !deleting) { setDeleteMode(null); setDeleteText(""); } }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("voice.calls.delete_title")}</DialogTitle>
            <DialogDescription>
              {deleteMode === "selected"
                ? t("voice.calls.delete_body_selected", { count: selectedCallIds.size })
                : t("voice.calls.delete_body_matching", { count: count ?? 0 })}
            </DialogDescription>
          </DialogHeader>
          <Input value={deleteText} onChange={(e) => setDeleteText(e.target.value)} placeholder={t("voice.calls.delete_type")} aria-label={t("voice.calls.delete_type")} autoComplete="off" />
          <DialogFooter>
            <Button variant="outline" onClick={() => { setDeleteMode(null); setDeleteText(""); }} disabled={deleting}>{t("voice.calls.delete_cancel")}</Button>
            <Button variant="destructive" onClick={runDelete} disabled={deleteText.trim() !== "DELETE" || deleting}>{t("voice.calls.delete_confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
