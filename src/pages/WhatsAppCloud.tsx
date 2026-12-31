import { useState, useEffect, useMemo, useRef } from "react";
import { friendlyWhatsAppError } from "@/utils/whatsappErrors";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  Send,
  Users,
  Tag,
  Calendar,
  Hash,
  CheckCircle,
  XCircle,
  RefreshCw,
  AlertCircle,
  MessageSquare,
  Loader2,
  ChevronDown,
  ChevronUp,
  X,
  FileText,
  Plus,
  Image as ImageIcon,
  Upload,
  Trash2,
  Search,
  ClipboardCheck,
  Download,
} from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  useWhatsAppCloud,
  WAInsufficientCreditsError,
  WABulkJobNoticeError,
  type WABulkJobProgress,
  type WAUser,
  type WASendBulkResult,
  type WASendSingleResult,
  type WAMessageTemplate,
  type WAPollResultsResponse,
  type WAPollListItem,
  type WATemplateRepliesResponse,
} from "@/hooks/useWhatsAppCloud";
import { BarChart3 } from "lucide-react";
import { buildApiUrl, API_CONFIG } from "@/config/api";
import { apiClient, type Contact, type Template as LocalTemplate } from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { useSubTabSwipe } from "@/hooks/useSubTabSwipe";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { CreatePollDialog } from "@/components/whatsapp/CreatePollDialog";
import { MetaTemplateMessenger } from "@/components/whatsapp/MetaTemplateMessenger";
import { MetaTemplateStatus } from "@/components/whatsapp/MetaTemplateStatus";
import { WhatsAppMessagePreview } from "@/components/whatsapp/WhatsAppMessagePreview";
import { ImageMatchReview } from "@/components/whatsapp/ImageMatchReview";
import {
  buildFileMatchIndex,
  matchFileForContact,
  normalizeContactName,
  stripExtension,
} from "@/utils/contactImageMatch";
import {
  useWhatsAppBulkImageSend,
  type WABulkContact,
  type WABulkImageJob,
  type WABulkImageJobDetail,
  type WABulkJobStatus,
} from "@/hooks/useWhatsAppBulkImageSend";
import { useContacts } from "@/hooks/useContacts";
import { useLanguage } from "@/hooks/useLanguage";

import { appLocale } from "@/utils/appLocale";
// ─── Phone number normalization ───────────────────────────────────────────────

const normalizeToApi = (input: string): string | null => {
  const digitsOnly = input.replace(/\D/g, "");
  if (digitsOnly.startsWith("255") && digitsOnly.length === 12) return `+${digitsOnly}`;
  if (digitsOnly.startsWith("0") && digitsOnly.length === 10) return `+255${digitsOnly.slice(1)}`;
  if (!digitsOnly.startsWith("0") && digitsOnly.length === 9) return `+255${digitsOnly}`;
  if (input.startsWith("+") && digitsOnly.startsWith("255") && digitsOnly.length === 12) return `+${digitsOnly}`;
  return null;
};

// A template placeholder is "filled" only when its mapping yields a real value:
// a contact field (name/phone/email — always resolvable), a non-blank fixed text
// (static:…), or a non-blank attribute key (attr:…). A bare "static:"/"attr:" is an
// unfinished mapping and would send an empty parameter, which Meta rejects — block it.
const isTemplateTokenFilled = (source: string | undefined): boolean => {
  const s = (source ?? "name").trim();
  if (s.startsWith("static:")) return s.slice("static:".length).trim().length > 0;
  if (s.startsWith("attr:")) return s.slice("attr:".length).trim().length > 0;
  return s.length > 0;
};

// ─── Result Banner ────────────────────────────────────────────────────────────

function BulkResultBanner({ result }: { result: WASendBulkResult | null }) {
  const { t } = useLanguage();
  if (!result) return null;
  const success = result.failed === 0;
  return (
    <Alert className={`py-2.5 ${success ? "border-green-200 bg-green-50 dark:bg-green-950/30" : "border-amber-200 bg-amber-50 dark:bg-amber-950/30"}`}>
      {success ? <CheckCircle className="h-4 w-4 text-green-600" /> : <AlertCircle className="h-4 w-4 text-amber-600" />}
      <AlertDescription className={`text-xs ${success ? "text-green-800 dark:text-green-300" : "text-amber-800 dark:text-amber-300"}`}>
        <span className="font-semibold">{result.sent}</span> {t("whatsapp.cloud.bulk_result.sent")},{" "}
        <span className="font-semibold">{result.failed}</span> {t("whatsapp.cloud.bulk_result.failed_of")}{" "}
        <span className="font-semibold">{result.total}</span>.
        {result.failed > 0 && <FailedList results={result.results} />}
      </AlertDescription>
    </Alert>
  );
}

function FailedList({ results }: { results: WASendBulkResult["results"] }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const failed = results.filter((r) => !r.ok);
  if (!failed.length) return null;
  return (
    <div className="mt-1.5">
      <button className="text-[11px] underline underline-offset-2 flex items-center gap-1 opacity-80 hover:opacity-100" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
        {open ? t("whatsapp.cloud.bulk_result.hide") : t("whatsapp.cloud.bulk_result.show")} {t("whatsapp.cloud.bulk_result.failed_count", { count: failed.length })}
      </button>
      {open && (
        <ul className="mt-1 text-[11px] space-y-0.5">
          {failed.map((r, i) => (
            <li key={i} className="flex items-center gap-1.5">
              <XCircle className="w-3 h-3 text-red-500 shrink-0" />
              <span className="font-mono">{r.to}</span>
              {r.error && <span className="opacity-60">— {r.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ─── Background bulk send: progress + notices ─────────────────────────────────
// A bulk send now runs on the server in the background; the page polls it and
// shows how far it is. Shown only while such a send is being watched.

function BulkJobProgressNote({ progress }: { progress: WABulkJobProgress | null }) {
  const { t } = useLanguage();
  if (!progress) return null;
  const total = Math.max(0, progress.total);
  const processed = Math.min(total, Math.max(0, progress.processed));
  const percent = total > 0 ? Math.round((processed / total) * 100) : 0;
  const waiting = progress.status === "queued" && processed === 0;
  return (
    <div role="status" aria-live="polite" className="rounded-lg border border-border bg-muted/40 px-3 py-2.5 space-y-1.5">
      <div className="flex items-center gap-2 text-xs text-foreground">
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
        <span className="font-medium tabular-nums">
          {waiting
            ? t("whatsapp.cloud.background.queued", { total })
            : t("whatsapp.cloud.background.progress", { processed, total })}
        </span>
      </div>
      <div
        className="h-1.5 rounded-full bg-muted overflow-hidden"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={total}
        aria-valuenow={processed}
      >
        <div className="h-full bg-[#25D366] transition-[width] duration-500" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.background.keep_working_hint")}</p>
    </div>
  );
}

// Recipients per request when the bulk tab sends one shared template to many
// contacts. Small enough that a server without background sending still answers
// well inside the request timeout.
const BULK_TEMPLATE_GROUP_SIZE = 100;

// Text for a background send that did not end as a normal result (we stopped
// waiting, lost track of it, or the server stopped early). null = not one of those.
function bulkJobNoticeText(
  e: unknown,
  t: ReturnType<typeof useLanguage>["t"],
): string | null {
  if (!(e instanceof WABulkJobNoticeError)) return null;
  const { processed, total, status } = e.progress;
  if (e.kind === "stopped") return t("whatsapp.cloud.background.stopped_early", { processed, total });
  if (e.kind === "lost") return t("whatsapp.cloud.background.lost_track");
  if (status === "queued" && processed === 0) return t("whatsapp.cloud.background.not_started_yet");
  return t("whatsapp.cloud.background.still_sending", { processed, total });
}

// ─── Shared table wrapper ─────────────────────────────────────────────────────

function TableWrap({ children }: { children: React.ReactNode }) {
  return (
    <div className="border border-border rounded-xl overflow-hidden bg-white dark:bg-gray-900">
      {children}
    </div>
  );
}

function TableHead({ children }: { children: React.ReactNode }) {
  return (
    <thead className="bg-gray-50 dark:bg-gray-800 border-b border-border">
      <tr>{children}</tr>
    </thead>
  );
}

function Th({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <th className={`px-3 py-2.5 text-left text-[11px] font-semibold text-muted-foreground whitespace-nowrap ${className}`}>
      {children}
    </th>
  );
}

function Td({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <td className={`px-3 py-2 text-xs text-foreground overflow-hidden ${className}`}>
      {children}
    </td>
  );
}

// ─── Shared pagination ────────────────────────────────────────────────────────

function Pagination({
  page, total, pageSize, hasNext, hasPrevious, loading, count,
  onPrev, onNext,
}: {
  page: number; total: number | null; pageSize: number; hasNext: boolean;
  hasPrevious: boolean; loading: boolean; count: number | null;
  onPrev: () => void; onNext: () => void;
}) {
  const { t } = useLanguage();
  if (!total) return null;
  return (
    <div className="flex items-center justify-between gap-2 pt-1">
      <div className="flex items-center gap-1.5">
        <Button size="sm" variant="outline" onClick={onPrev} disabled={loading || !hasPrevious} className="h-7 px-2.5 text-xs">{t("whatsapp.cloud.pagination.prev")}</Button>
        <span className="text-[11px] text-muted-foreground px-1">
          {total ? t("whatsapp.cloud.pagination.page_of", { page, pages: Math.ceil(total / pageSize) }) : t("whatsapp.cloud.pagination.page", { page })}
        </span>
        <Button size="sm" variant="outline" onClick={onNext} disabled={loading || !hasNext} className="h-7 px-2.5 text-xs">{t("whatsapp.cloud.pagination.next")}</Button>
      </div>
      {total !== null && count !== null && (
        <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.pagination.count_of", { count: Math.min(count, pageSize), total })}</span>
      )}
    </div>
  );
}

// ─── Media + Poll Fields (shared by Single and Bulk send) ─────────────────────

type MediaMode = "none" | "url" | "file";
type WAMediaType = "image" | "document" | "video";

interface MediaPollState {
  mediaMode: MediaMode;
  mediaUrl: string;
  mediaType: WAMediaType;
  filename: string;
  mediaFile: File | null;
  pollId: string;
}

const initialMediaPoll: MediaPollState = {
  mediaMode: "none",
  mediaUrl: "",
  mediaType: "image",
  filename: "",
  mediaFile: null,
  pollId: "",
};

function useMediaPoll() {
  const [state, setState] = useState<MediaPollState>(initialMediaPoll);
  const update = <K extends keyof MediaPollState>(key: K, value: MediaPollState[K]) =>
    setState(s => ({ ...s, [key]: value }));
  const reset = () => setState(initialMediaPoll);

  // Build the fields the API expects from this state
  const toApiFields = () => {
    const fields: Record<string, unknown> = {};
    if (state.pollId.trim()) fields.poll_id = state.pollId.trim();
    if (state.mediaMode === "url" && state.mediaUrl.trim()) {
      fields.media_url = state.mediaUrl.trim();
      fields.media_type = state.mediaType;
      if (state.mediaType === "document" && state.filename.trim()) fields.filename = state.filename.trim();
    } else if (state.mediaMode === "file" && state.mediaFile) {
      fields.media_file = state.mediaFile;
      if (state.filename.trim()) fields.filename = state.filename.trim();
    }
    return fields;
  };

  return { state, update, reset, toApiFields };
}

function MediaPollFields({
  state, update, requiredHeaderFormat = null,
  multiple = false, files = [], onFilesChange, matchHint = null,
}: {
  state: MediaPollState;
  update: <K extends keyof MediaPollState>(key: K, value: MediaPollState[K]) => void;
  // When the selected template has a media header, pass its format (IMAGE /
  // VIDEO / DOCUMENT). The section then makes the requirement obvious: it's
  // labelled "<FORMAT> HEADER MEDIA (REQUIRED)" and drops the "No media" option.
  requiredHeaderFormat?: string | null;
  // When `multiple`, the Upload-file picker accepts many images — one per
  // contact, matched by filename. `files`/`onFilesChange` own that list; the
  // first file doubles as the shared header for single sends / unmatched
  // contacts. `matchHint` shows match coverage under the picker. This is the
  // single place to add images (no separate personalized-images section).
  multiple?: boolean;
  files?: File[];
  onFilesChange?: (files: File[]) => void;
  matchHint?: React.ReactNode;
}) {
  const { t } = useLanguage();
  const mediaModes: MediaMode[] = requiredHeaderFormat ? ["url", "file"] : ["none", "url", "file"];
  const [pollDialogOpen, setPollDialogOpen] = useState(false);
  // Pulling polls inline so the user picks from a list instead of having to
  // remember/paste a name. The selected value is the poll title; the send
  // hooks resolve title → UUID transparently before posting.
  const { listPolls } = useWhatsAppCloud();
  const [polls, setPolls] = useState<WAPollListItem[]>([]);
  const [pollsLoading, setPollsLoading] = useState(false);
  const [pollsError, setPollsError] = useState<string | null>(null);

  const refreshPolls = async () => {
    setPollsLoading(true);
    setPollsError(null);
    try {
      const res = await listPolls({ page_size: 50 });
      setPolls(res.results ?? []);
    } catch (e) {
      setPollsError(e instanceof Error ? e.message : t("whatsapp.cloud.media.load_polls_failed"));
      setPolls([]);
    } finally {
      setPollsLoading(false);
    }
  };

  useEffect(() => {
    void refreshPolls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <Card className="bg-gray-50/60 dark:bg-gray-900/40 border-dashed">
      <CardContent className="p-3 space-y-3">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
            <FileText className="w-3.5 h-3.5" />
            {requiredHeaderFormat ? (
              <>
                {t("whatsapp.cloud.media.header_media", { format: requiredHeaderFormat })}{" "}
                <span className="text-destructive font-normal">{t("whatsapp.cloud.media.required")}</span>
              </>
            ) : (
              t("whatsapp.cloud.media.title")
            )}
          </Label>
        </div>

        {/* Media mode toggle */}
        <div className="flex items-center gap-1 p-0.5 rounded-md bg-white dark:bg-gray-800 border border-border w-fit">
          {mediaModes.map(m => (
            <button
              key={m}
              type="button"
              onClick={() => update("mediaMode", m)}
              className={`px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                state.mediaMode === m
                  ? "bg-[#25D366] text-white"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {m === "none" ? t("whatsapp.cloud.media.mode_none") : m === "url" ? t("whatsapp.cloud.media.mode_url") : t("whatsapp.cloud.media.mode_file")}
            </button>
          ))}
        </div>

        {state.mediaMode !== "none" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Media type select (URL mode) */}
            {state.mediaMode === "url" && (
              <div className="space-y-1.5">
                <Label className="text-[11px] font-medium text-muted-foreground">{t("whatsapp.cloud.media.type_label")}</Label>
                <Select value={state.mediaType} onValueChange={v => update("mediaType", v as WAMediaType)}>
                  <SelectTrigger className="h-8 text-xs border-border"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="image">{t("whatsapp.cloud.media.type_image")}</SelectItem>
                    <SelectItem value="document">{t("whatsapp.cloud.media.type_document")}</SelectItem>
                    <SelectItem value="video">{t("whatsapp.cloud.media.type_video")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}

            {/* URL input */}
            {state.mediaMode === "url" && (
              <div className="space-y-1.5">
                <Label className="text-[11px] font-medium text-muted-foreground">{t("whatsapp.cloud.media.url_label")}</Label>
                <Input
                  type="url"
                  placeholder="https://example.com/file.pdf"
                  value={state.mediaUrl}
                  onChange={e => update("mediaUrl", e.target.value)}
                  className="h-8 text-xs border-border"
                />
              </div>
            )}

            {/* File picker — single file, or many images (one per contact) when `multiple`. */}
            {state.mediaMode === "file" && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-[11px] font-medium text-muted-foreground">
                  {multiple
                    ? t("whatsapp.cloud.media.upload_multi_label")
                    : t("whatsapp.cloud.media.upload_single_label")}
                </Label>
                <Input
                  type="file"
                  accept={multiple ? "image/*" : "image/*,application/pdf,video/*"}
                  multiple={multiple}
                  onChange={e => {
                    const picked = Array.from(e.target.files ?? []);
                    if (multiple) {
                      const next = [...files, ...picked];
                      onFilesChange?.(next);
                      if (next[0]) {
                        update("mediaFile", next[0]);
                        if (!state.filename) update("filename", next[0].name);
                      }
                      e.target.value = "";
                    } else {
                      const f = picked[0] ?? null;
                      update("mediaFile", f);
                      if (f && !state.filename) update("filename", f.name);
                    }
                  }}
                  className="h-8 text-xs border-border file:text-[11px] file:font-medium file:mr-2 file:border-0 file:rounded file:px-2 file:py-1 file:bg-gray-100 file:text-gray-900 dark:file:bg-gray-700 dark:file:text-gray-100"
                />
                {multiple ? (
                  files.length > 0 && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-[10px] text-muted-foreground">
                          {t("whatsapp.cloud.media.images_selected", { count: files.length })}
                        </p>
                        <button
                          type="button"
                          onClick={() => onFilesChange?.([])}
                          className="text-[10px] font-semibold text-destructive hover:underline"
                        >
                          {t("whatsapp.cloud.media.clear")}
                        </button>
                      </div>
                      {matchHint}
                    </div>
                  )
                ) : (
                  state.mediaFile && (
                    <p className="text-[10px] text-muted-foreground">
                      {state.mediaFile.name} · {(state.mediaFile.size / 1024).toFixed(0)} {t("pg.WhatsAppCloud.0820")}
                    </p>
                  )
                )}
              </div>
            )}

            {/* Filename — only meaningful for single documents (hidden for image sets) */}
            {!multiple && (state.mediaMode === "file" || state.mediaType === "document") && (
              <div className="space-y-1.5 sm:col-span-2">
                <Label className="text-[11px] font-medium text-muted-foreground">
                  {t("whatsapp.cloud.media.filename_label")}
                </Label>
                <Input
                  placeholder={t("pg.WhatsAppCloud.0821")}
                  value={state.filename}
                  onChange={e => update("filename", e.target.value)}
                  className="h-8 text-xs border-border"
                  maxLength={240}
                />
              </div>
            )}
          </div>
        )}

        {/* Poll picker */}
        <div className="space-y-1.5 pt-1 border-t border-border/60">
          <div className="flex items-center justify-between gap-2">
            <Label className="text-[11px] font-medium text-muted-foreground">
              {t("whatsapp.cloud.media.poll_label")}
            </Label>
            <div className="flex items-center gap-2">
              {polls.length > 0 && (
                <button
                  type="button"
                  onClick={refreshPolls}
                  disabled={pollsLoading}
                  aria-label={t("pg.WhatsAppCloud.0822")}
                  className="text-muted-foreground hover:text-foreground disabled:opacity-50"
                >
                  {pollsLoading ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RefreshCw className="w-3 h-3" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPollDialogOpen(true)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary hover:underline"
              >
                <Plus className="w-3 h-3" strokeWidth={2.6} />
                {t("whatsapp.cloud.media.create_new")}
              </button>
            </div>
          </div>

          {pollsError ? (
            <Alert variant="destructive" className="py-2">
              <AlertCircle className="h-3.5 w-3.5" />
              <AlertDescription className="text-[11px]">{pollsError}</AlertDescription>
            </Alert>
          ) : pollsLoading && polls.length === 0 ? (
            <div className="h-8 inline-flex items-center gap-2 text-[11px] text-muted-foreground px-2">
              <Loader2 className="w-3 h-3 animate-spin" />
              {t("whatsapp.cloud.media.loading_polls")}
            </div>
          ) : polls.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-muted/20 px-3 py-2.5 text-center">
              <p className="text-[11px] text-muted-foreground">
                {t("whatsapp.cloud.media.no_polls_pre")} <span className="font-semibold text-primary">{t("whatsapp.cloud.media.create_new")}</span> {t("whatsapp.cloud.media.no_polls_post")}
              </p>
            </div>
          ) : (
            <>
              <Select
                value={state.pollId}
                onValueChange={(v) => update("pollId", v === "__none__" ? "" : v)}
              >
                <SelectTrigger className="h-8 text-xs border-border">
                  <SelectValue placeholder={t("whatsapp.cloud.media.choose_poll")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{t("whatsapp.cloud.media.no_poll")}</SelectItem>
                  {polls.map((p) => (
                    <SelectItem key={p.id} value={p.title} className="text-xs">
                      <span className="inline-flex items-center gap-2">
                        <span className="font-medium">{p.title}</span>
                        {!p.is_active && (
                          <span className="text-[9px] text-muted-foreground">
                            {t("whatsapp.cloud.media.poll_closed")}
                          </span>
                        )}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-[10px] text-muted-foreground">
                {t("whatsapp.cloud.media.poll_hint")}
              </p>
            </>
          )}
        </div>
      </CardContent>
      <CreatePollDialog
        open={pollDialogOpen}
        onOpenChange={setPollDialogOpen}
        onCreated={(poll) => {
          update("pollId", poll.title);
          void refreshPolls();
        }}
      />
    </Card>
  );
}

// Resolve the variable keys a local template needs. Prefers the backend's
// authoritative `variables` list (covers positional {{1}} AND named {{name}}),
// falling back to extracting any {{…}} token from the body when absent.
const getTemplateVariableKeys = (tpl?: LocalTemplate | null): string[] => {
  if (!tpl) return [];
  if (Array.isArray(tpl.variables) && tpl.variables.length > 0) {
    return tpl.variables.map((v) => String(v).trim()).filter(Boolean);
  }
  const found = new Set<string>();
  const re = /{{\s*([^}]+?)\s*}}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(tpl.body_text ?? "")) !== null) {
    const tok = m[1].trim();
    if (tok) found.add(tok);
  }
  return Array.from(found);
};

// ─── Single Send Tab ──────────────────────────────────────────────────────────

function SingleSendTab({
  waAccountId,
  prefillSearch = "",
  bulk = false,
  prefillRecipients = [],
}: {
  waAccountId: string;
  prefillSearch?: string;
  // When true, the contacts table becomes multi-select and a single "Send to N"
  // action sends to all selected recipients — identical layout to Single, the
  // only difference being one-to-many delivery.
  bulk?: boolean;
  prefillRecipients?: string[];
}) {
  const { t } = useLanguage();
  const { sendSingle, sendApprovedTemplateBulk, getMessageTemplates, getUsers, isLoading, bulkProgress: jobProgress } = useWhatsAppCloud();
  // Policy: WhatsApp proactive sends are template-only (WHATSAPP_REQUIRE_TEMPLATE).
  const [msgType] = useState<"text" | "template">("template");
  const [text, setText] = useState("");
  const mediaPoll = useMediaPoll();
  // Approved Meta templates (real type=template send, by name). Loaded live from
  // Meta so only genuinely-approved templates appear — never local custom drafts.
  const [metaTpls, setMetaTpls] = useState<WAMessageTemplate[]>([]);
  const [metaTplLoading, setMetaTplLoading] = useState(false);
  const [metaTplError, setMetaTplError] = useState<string | null>(null);
  const [metaTplName, setMetaTplName] = useState("");
  // token -> source ("name" | "phone" | "email" | "attr:<key>" | "static:<value>")
  const [paramSources, setParamSources] = useState<Record<string, string>>({});
  // Optional per-contact image set: filenames matched to each recipient (phone
  // digits or normalized name) so the IMAGE-header template carries that
  // contact's own image instead of one shared file. Falls back to the shared
  // Media image for contacts without a match.
  const [matchImages, setMatchImages] = useState<File[]>([]);
  const matchImageIndex = useMemo(() => buildFileMatchIndex(matchImages), [matchImages]);
  // Bulk mode: selected recipient phones + send-to-many progress/summary.
  const [selected, setSelected] = useState<Set<string>>(() => new Set(prefillRecipients));
  const [bulkSending, setBulkSending] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ done: 0, total: 0 });
  const [bulkSummary, setBulkSummary] = useState<{ sent: number; failed: number } | null>(null);
  const toggleSelect = (phone: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(phone)) next.delete(phone);
      else next.add(phone);
      return next;
    });
  // Full address book — loaded once in bulk mode so uploaded images can be
  // matched against EVERY contact (not just the current page), and the matched
  // contacts become the recipients automatically.
  const { contacts: addressBook, fetchContacts: fetchAddressBook } = useContacts();
  useEffect(() => {
    if (bulk) void fetchAddressBook({ page: 1, page_size: 5000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bulk]);
  const [result, setResult] = useState<WASendSingleResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Carries credit + attachment metadata from the most recent template send
  // so the success banner can display "1 credit used", "image attached", etc.
  const [lastSendMeta, setLastSendMeta] = useState<{
    credits_used?: number;
    credits_after?: number;
    poll_id?: string;
    media_id?: string;
    media_type?: string;
  } | null>(null);

  const [audience, setAudience] = useState<WAUser[]>([]);
  // How many contacts on the current page have a matching uploaded image — shown
  // as a hint so the user knows coverage before sending.
  const matchedAudienceCount = useMemo(
    () =>
      matchImages.length === 0
        ? 0
        : audience.filter((u) => matchFileForContact(u.name || "", u.phone_number, matchImageIndex)).length,
    [audience, matchImageIndex, matchImages.length],
  );
  // Bulk: contacts (from the full address book) that an uploaded image matched.
  // These become the recipients automatically — no manual ticking needed.
  const matchedContacts = useMemo(
    () =>
      matchImages.length === 0
        ? []
        : addressBook
            .filter((c) => matchFileForContact(c.name || "", c.phone_e164, matchImageIndex))
            .map((c) => ({ phone: c.phone_e164, name: c.name || "" })),
    [addressBook, matchImageIndex, matchImages.length],
  );
  const [audiencePage, setAudiencePage] = useState(1);
  const [audiencePageSize, setAudiencePageSize] = useState(25);
  const [audienceTotal, setAudienceTotal] = useState<number | null>(null);
  const [audienceHasNext, setAudienceHasNext] = useState(false);
  const [audienceHasPrevious, setAudienceHasPrevious] = useState(false);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const [audienceError, setAudienceError] = useState<string | null>(null);
  // Search box for the contact picker. Backend forwards this to the contacts
  // ?search=… filter so people with thousands of contacts can find someone fast.
  // Seeded from the URL when arriving via the /contacts → Send WhatsApp action.
  const [audienceSearch, setAudienceSearch] = useState(prefillSearch);
  const [audienceSearchDebounced, setAudienceSearchDebounced] = useState(prefillSearch);

  // Debounce typing so we don't fire a request on every keystroke.
  useEffect(() => {
    const id = setTimeout(() => setAudienceSearchDebounced(audienceSearch.trim()), 300);
    return () => clearTimeout(id);
  }, [audienceSearch]);

  const loadAudience = async (page = 1, search = audienceSearchDebounced) => {
    setAudienceLoading(true);
    setAudienceError(null);
    try {
      const res = await getUsers(
        { page, page_size: audiencePageSize, search: search || undefined },
        waAccountId || undefined,
      );
      setAudience(Array.isArray(res?.users) ? res.users : []);
      setAudiencePage(page);
      setAudienceTotal(res?.total ?? null);
      setAudienceHasNext(res?.has_next ?? false);
      setAudienceHasPrevious(res?.has_previous ?? false);
    } catch (e) {
      setAudienceError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_contacts_failed"));
    } finally {
      setAudienceLoading(false);
    }
  };

  // Reload on account change, page-size change, or search term change. Always
  // jumps back to page 1 when the search term shifts so results aren't empty.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadAudience(1); }, [waAccountId, audiencePageSize, audienceSearchDebounced]);

  // Load APPROVED Meta templates the first time the user enters template mode.
  // These come straight from Meta (WABA message_templates) so the picker only
  // ever shows real, approved templates — exactly the ones whose buttons render.
  useEffect(() => {
    if (msgType !== "template" || metaTpls.length > 0 || metaTplLoading) return;
    let cancelled = false;
    void (async () => {
      setMetaTplLoading(true);
      setMetaTplError(null);
      try {
        const res = await getMessageTemplates(waAccountId || undefined, {
          status: "APPROVED",
          limit: 100,
        });
        if (cancelled) return;
        const list = (res?.data?.graph?.data ?? []).filter((t) => t.status === "APPROVED");
        setMetaTpls(list);
      } catch (e) {
        if (!cancelled) setMetaTplError(friendlyWhatsAppError(e instanceof Error ? e.message : "", t("whatsapp.cloud.errors.load_templates_failed")));
      } finally {
        if (!cancelled) setMetaTplLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgType, waAccountId]);

  const selectedMetaTpl = metaTpls.find((t) => t.name === metaTplName) || null;
  const metaHeaderFormat = (selectedMetaTpl?.components ?? []).find((c) => c.type === "HEADER")?.format;
  const metaNeedsImage = metaHeaderFormat === "IMAGE" || metaHeaderFormat === "VIDEO" || metaHeaderFormat === "DOCUMENT";

  // Approved templates ship a sample header media handle in the HEADER example
  // (Meta's `header_handle`). Surface it so the user immediately SEES the
  // template's image and knows a header is required (they can replace it).
  const metaSampleHeaderUrl: string = (() => {
    const ex = (selectedMetaTpl?.components ?? []).find((c) => c.type === "HEADER")?.example as
      | { header_handle?: unknown }
      | undefined;
    const handle = ex?.header_handle;
    return Array.isArray(handle) && typeof handle[0] === "string" ? handle[0] : "";
  })();

  // When a media-header template is selected and no media has been supplied yet,
  // default to URL mode prefilled with the template's sample so the requirement
  // is visible at a glance (mirrors the Templates messenger).
  useEffect(() => {
    if (!metaNeedsImage || !metaSampleHeaderUrl) return;
    if (mediaPoll.state.mediaMode !== "none") return;
    mediaPoll.update("mediaMode", "url");
    mediaPoll.update("mediaUrl", metaSampleHeaderUrl);
    mediaPoll.update(
      "mediaType",
      metaHeaderFormat === "VIDEO" ? "video" : metaHeaderFormat === "DOCUMENT" ? "document" : "image",
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [metaTplName, metaNeedsImage, metaSampleHeaderUrl]);
  // Body placeholder tokens ({{1}}, {{name}}…) in order of first appearance.
  const metaBodyTokens: string[] = (() => {
    const body = (selectedMetaTpl?.components ?? []).find((c) => c.type === "BODY");
    const bodyText = body?.text ?? "";
    const re = /{{\s*([^}]+?)\s*}}/g;
    const seen = new Set<string>();
    const out: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(bodyText)) !== null) {
      const tok = m[1].trim();
      if (tok && !seen.has(tok)) { seen.add(tok); out.push(tok); }
    }
    return out;
  })();
  // Each {{token}} -> contact-field source for the real Meta send.
  const buildParamMap = () =>
    metaBodyTokens.map((tok) => ({ token: tok, source: paramSources[tok] || "name" }));

  // Reset the field mapping when the selected approved template changes.
  useEffect(() => { setParamSources({}); }, [metaTplName]);

  const sendTo = async (to: string) => {
    setError(null);
    setResult(null);
    try {
      if (msgType === "template") {
        if (!selectedMetaTpl) {
          setError(t("whatsapp.cloud.errors.pick_template_first"));
          return;
        }

        // Real Meta type=template send (by name) so the template's own buttons
        // render and inbound taps are captured. An optional shared header image
        // comes from the Media section (for IMAGE/VIDEO/DOCUMENT-header templates).
        const extras = mediaPoll.toApiFields() as Record<string, unknown>;

        // Per-contact image: if the user uploaded a matched image set, use this
        // recipient's own image as the header; otherwise fall back to the shared
        // Media image. The recipient's name (for name-based matching) comes from
        // the audience row we're sending to.
        const matched = matchImages.length
          ? matchFileForContact(
              audience.find((u) => u.phone_number === to)?.name ?? "",
              to,
              matchImageIndex,
            )
          : null;

        const data = await sendApprovedTemplateBulk(
          {
            template_name: selectedMetaTpl.name,
            language_code: (selectedMetaTpl.language as string) || "en",
            recipients: [to],
            param_map: buildParamMap(),
            ...(matched
              ? { media_file: matched.file, media_type: "image" as const }
              : {
                  ...(extras.media_url ? { media_url: String(extras.media_url) } : {}),
                  ...(extras.media_file instanceof File ? { media_file: extras.media_file } : {}),
                  ...(extras.media_type ? { media_type: extras.media_type as "image" | "document" | "video" } : {}),
                }),
          },
          waAccountId || undefined,
        );

        const first = data.results?.[0];
        setResult({
          whatsapp_account_id: data.whatsapp_account_id,
          to: first?.to ?? to,
          ok: !!first?.ok,
          http_status: first?.http_status ?? 0,
          message_id: first?.message_id,
          error: first?.error,
        });
        // Stash credit + media metadata so the success banner can show it.
        setLastSendMeta({
          credits_used: data.credits_used,
          credits_after: data.credits_after,
          poll_id: data.poll_id,
          media_id: data.media_id,
          media_type: data.media_type,
        });
      } else {
        const payload = { to, text, ...mediaPoll.toApiFields() };
        const data = await sendSingle(payload, waAccountId || undefined);
        setResult(data);
      }
    } catch (e) {
      if (e instanceof WAInsufficientCreditsError) {
        setError(
          t("whatsapp.cloud.errors.insufficient_credits", { required: e.credits_required, available: e.credits_available }),
        );
        return;
      }
      setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.send_failed"));
    }
  };

  // Bulk: send the approved template to every selected recipient. Reuses the
  // exact single-send call per contact (so each gets their own matched image +
  // param map), iterating with a progress counter. One-to-many is the only
  // thing that differs from single send.
  const sendSelected = async () => {
    if (!selectedMetaTpl) {
      setError(t("whatsapp.cloud.errors.pick_template_first"));
      return;
    }
    // Recipients: when per-contact images are uploaded, the matched contacts ARE
    // the recipients (no manual ticking). Otherwise use the checkbox selection.
    const targets: { phone: string; name: string }[] =
      matchImages.length > 0
        ? matchedContacts
        : audience
            .filter((u) => selected.has(u.phone_number))
            .map((u) => ({ phone: u.phone_number, name: u.name || "" }));
    if (targets.length === 0) return;
    setError(null);
    setResult(null);
    setBulkSummary(null);
    setBulkSending(true);
    setBulkProgress({ done: 0, total: targets.length });
    let sent = 0;
    let failed = 0;
    // No per-contact images: every recipient gets the same request, so send
    // them together (the server sends each group in the background and we show
    // its progress) instead of one request per contact.
    if (matchImages.length === 0 && targets.length > 1) {
      const extras = mediaPoll.toApiFields() as Record<string, unknown>;
      const sendGroup = (members: { phone: string; name: string }[]) =>
        sendApprovedTemplateBulk(
          {
            template_name: selectedMetaTpl.name,
            language_code: (selectedMetaTpl.language as string) || "en",
            recipients: members.map((u) => u.phone),
            param_map: buildParamMap(),
            ...(extras.media_url ? { media_url: String(extras.media_url) } : {}),
            ...(extras.media_file instanceof File ? { media_file: extras.media_file } : {}),
            ...(extras.media_type ? { media_type: extras.media_type as "image" | "document" | "video" } : {}),
          },
          waAccountId || undefined,
        );
      for (let i = 0; i < targets.length; i += BULK_TEMPLATE_GROUP_SIZE) {
        const group = targets.slice(i, i + BULK_TEMPLATE_GROUP_SIZE);
        try {
          const data = await sendGroup(group);
          const rows = data.results ?? [];
          const ok = rows.filter((r) => r.ok).length;
          sent += ok;
          failed += group.length - ok;
        } catch (e) {
          const notice = bulkJobNoticeText(e, t);
          if (notice) {
            // The send may still be running on the server: say so and do not
            // start another group (and never resend this one).
            if (e instanceof WABulkJobNoticeError) {
              sent += e.progress.sent;
              failed += e.progress.failed;
            }
            setError(notice);
            break;
          }
          if (e instanceof WAInsufficientCreditsError) {
            // Credits cover only part of this group: send to as many as they cover
            // (as the one-by-one loop used to), then stop. The server refused the
            // whole group, so nobody in it has been sent yet.
            let partOk = 0;
            const affordable = Math.floor(Number(e.credits_available) || 0);
            if (affordable > 0 && affordable < group.length) {
              try {
                const part = await sendGroup(group.slice(0, affordable));
                partOk = (part.results ?? []).filter((r) => r.ok).length;
              } catch {
                partOk = 0;
              }
            }
            sent += partOk;
            setError(
              t("whatsapp.cloud.errors.insufficient_credits", { required: e.credits_required, available: e.credits_available }),
            );
            failed += targets.length - i - partOk;
            break;
          }
          failed += group.length;
        }
        setBulkProgress((p) => ({ ...p, done: Math.min(p.total, p.done + group.length) }));
      }
      setBulkSending(false);
      setBulkSummary({ sent, failed });
      return;
    }
    for (const u of targets) {
      try {
        const extras = mediaPoll.toApiFields() as Record<string, unknown>;
        const matched = matchImages.length
          ? matchFileForContact(u.name, u.phone, matchImageIndex)
          : null;
        const data = await sendApprovedTemplateBulk(
          {
            template_name: selectedMetaTpl.name,
            language_code: (selectedMetaTpl.language as string) || "en",
            recipients: [u.phone],
            param_map: buildParamMap(),
            ...(matched
              ? { media_file: matched.file, media_type: "image" as const }
              : {
                  ...(extras.media_url ? { media_url: String(extras.media_url) } : {}),
                  ...(extras.media_file instanceof File ? { media_file: extras.media_file } : {}),
                  ...(extras.media_type ? { media_type: extras.media_type as "image" | "document" | "video" } : {}),
                }),
          },
          waAccountId || undefined,
        );
        if (data.results?.[0]?.ok) sent += 1;
        else failed += 1;
      } catch {
        failed += 1;
      }
      setBulkProgress((p) => ({ ...p, done: p.done + 1 }));
    }
    setBulkSending(false);
    setBulkSummary({ sent, failed });
  };

  // Single send (per-match button or per-row Send) wrapped with the same live
  // progress indicator as bulk — 0 → 100% for one message — while keeping the
  // rich per-send result (delivered / credits) that sendTo sets.
  const sendOne = async (phone: string) => {
    setBulkSummary(null);
    setBulkSending(true);
    setBulkProgress({ done: 0, total: 1 });
    try {
      await sendTo(phone);
    } finally {
      setBulkProgress({ done: 1, total: 1 });
      setBulkSending(false);
    }
  };

  // In text mode, sending is allowed if there's text OR media OR a poll
  const canSendText = !!(text.trim() || mediaPoll.state.pollId.trim() ||
    (mediaPoll.state.mediaMode === "url" && mediaPoll.state.mediaUrl.trim()) ||
    (mediaPoll.state.mediaMode === "file" && mediaPoll.state.mediaFile));

  // Approved template chosen, every body param mapped, and — if the template has
  // a media header — an image attached: either a shared image/document from the
  // Media section, or a per-contact matched image set.
  const sharedMediaProvided =
    (mediaPoll.state.mediaMode === "url" && !!mediaPoll.state.mediaUrl.trim()) ||
    (mediaPoll.state.mediaMode === "file" && !!mediaPoll.state.mediaFile);
  const metaMediaProvided = sharedMediaProvided || matchImages.length > 0;
  const canSendTemplate =
    !!selectedMetaTpl &&
    metaBodyTokens.every((t) => isTemplateTokenFilled(paramSources[t])) &&
    (!metaNeedsImage || metaMediaProvided);

  // Per-row guard: when the template needs an image, a row can only send if it
  // has its own matched image or a shared image is set. Prevents sending an
  // image-header template to a contact who has neither (Meta would reject it).
  const rowCanSend = (u: WAUser): boolean => {
    if (msgType === "text") return canSendText;
    if (!canSendTemplate) return false;
    if (!metaNeedsImage) return true;
    return sharedMediaProvided || !!matchFileForContact(u.name || "", u.phone_number, matchImageIndex);
  };

  // Bulk recipients: matched contacts when images are uploaded, else the manual
  // checkbox selection.
  const bulkRecipientCount = matchImages.length > 0 ? matchedContacts.length : selected.size;
  // Send progress as a percentage (0–100) for the live indicator.
  const bulkPct = bulkProgress.total ? Math.round((bulkProgress.done / bulkProgress.total) * 100) : 0;
  // Show checkboxes only when the user must pick recipients manually — i.e. bulk
  // with no uploaded images (a shared image/URL send to chosen contacts).
  const showSelectBoxes = bulk && matchImages.length === 0;

  return (
    // Two-column on desktop: compose form + contacts (left), live preview
    // (right, sticky). Single column on mobile (preview below the form).
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(300px,32%,360px)] lg:gap-5 lg:items-start p-1">
      {/* Left column: form + contacts */}
      <div className="space-y-4 min-w-0">
      {/* Message type */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.message_type")}</Label>
        <div className="h-9 flex items-center px-3 rounded-md border border-border bg-muted/40 text-sm text-foreground">
          {t("whatsapp.cloud.approved_template")}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t("whatsapp.cloud.templates_only_notice")}
        </p>
      </div>

      {/* Message content */}
      {msgType === "text" ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-foreground">
              {t("whatsapp.cloud.message_label")} {mediaPoll.state.mediaMode !== "none" && <span className="text-[10px] font-normal text-muted-foreground">({t("whatsapp.cloud.caption")})</span>}
            </Label>
            <span className="text-[11px] text-muted-foreground tabular-nums">{t("whatsapp.cloud.chars_count", { count: text.length })}</span>
          </div>
          <Textarea
            placeholder={mediaPoll.state.pollId ? t("whatsapp.cloud.poll_override_placeholder") : t("whatsapp.cloud.message_placeholder")}
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={4}
            className="text-sm resize-none border-border"
          />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.approved_template")}</Label>
              <button
                type="button"
                onClick={() => { setMetaTpls([]); setMetaTplName(""); }}
                disabled={metaTplLoading}
                className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1 disabled:opacity-50"
              >
                {metaTplLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                {t("whatsapp.cloud.reload")}
              </button>
            </div>
            {metaTplLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1"><Loader2 className="w-3 h-3 animate-spin" /> {t("whatsapp.cloud.loading_approved_templates")}</div>
            ) : metaTplError ? (
              <Alert variant="destructive" className="py-1.5"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{metaTplError}</AlertDescription></Alert>
            ) : metaTpls.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-3 text-[12px] text-muted-foreground">
                {t("whatsapp.cloud.no_approved_templates_found")}
              </div>
            ) : (
              <Select value={metaTplName} onValueChange={setMetaTplName}>
                <SelectTrigger className="h-9 text-sm border-border"><SelectValue placeholder={t("whatsapp.cloud.select_approved_template")} /></SelectTrigger>
                <SelectContent>
                  {metaTpls.map((tpl) => (
                    <SelectItem key={tpl.id} value={tpl.name}>
                      {tpl.name} <span className="opacity-60 text-[11px] ml-1">({(tpl.language as string) || "—"})</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {selectedMetaTpl && (
              <p className="text-[10.5px] text-muted-foreground/80 pt-0.5">
                {t("whatsapp.cloud.live_from_meta_notice")}
              </p>
            )}
          </div>

          {/* Per-recipient parameter mapping — each {{n}} resolves from a contact field. */}
          {selectedMetaTpl && metaBodyTokens.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.parameters")}</Label>
              <p className="text-[11px] text-muted-foreground">
                {t("whatsapp.cloud.parameters_hint")}
              </p>
              <div className="space-y-1.5">
                {metaBodyTokens.map((tok) => {
                  const src = paramSources[tok] || "name";
                  const isAttr = src.startsWith("attr:");
                  const isStatic = src.startsWith("static:");
                  const preset = isAttr ? "attr" : isStatic ? "static" : src;
                  return (
                    <div key={tok} className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono text-muted-foreground w-12 shrink-0">{`{{${tok}}}`}</span>
                      <Select
                        value={preset}
                        onValueChange={(v) =>
                          setParamSources((prev) => ({
                            ...prev,
                            [tok]: v === "attr" ? "attr:" : v === "static" ? "static:" : v,
                          }))
                        }
                      >
                        <SelectTrigger className="h-9 text-sm border-border w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="name">{t("whatsapp.cloud.param_source.name")}</SelectItem>
                          <SelectItem value="phone">{t("whatsapp.cloud.param_source.phone")}</SelectItem>
                          <SelectItem value="email">{t("whatsapp.cloud.param_source.email")}</SelectItem>
                          <SelectItem value="attr">{t("whatsapp.cloud.param_source.attribute")}</SelectItem>
                          <SelectItem value="static">{t("whatsapp.cloud.param_source.fixed_text")}</SelectItem>
                        </SelectContent>
                      </Select>
                      {isAttr && (
                        <Input
                          value={src.slice("attr:".length)}
                          onChange={(e) => setParamSources((prev) => ({ ...prev, [tok]: `attr:${e.target.value}` }))}
                          placeholder={t("whatsapp.cloud.param_source.attribute_placeholder")}
                          className="h-9 text-sm border-border flex-1 min-w-[140px]"
                        />
                      )}
                      {isStatic && (
                        <Input
                          value={src.slice("static:".length)}
                          onChange={(e) => setParamSources((prev) => ({ ...prev, [tok]: `static:${e.target.value}` }))}
                          placeholder={t("whatsapp.cloud.param_source.fixed_text_placeholder")}
                          className="h-9 text-sm border-border flex-1 min-w-[140px]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {selectedMetaTpl && metaNeedsImage && (
            <p className="text-[11px] text-amber-600 dark:text-amber-400">
              {t("whatsapp.cloud.media_header_required_notice", { format: String(metaHeaderFormat).toLowerCase() })}
            </p>
          )}
        </div>
      )}

      {/* Media & Poll — only meaningful when the selected template carries a
          media header. The template itself defines the message: its media header
          decides whether an image/video/document is needed, and its buttons act
          as the poll (rendered in the preview). So we surface these controls only
          for media-header templates and hide them otherwise. */}
      {msgType === "template" && metaNeedsImage && (
        <MediaPollFields
          state={mediaPoll.state}
          update={mediaPoll.update}
          requiredHeaderFormat={metaHeaderFormat}
          multiple
          files={matchImages}
          onFilesChange={setMatchImages}
          matchHint={
            matchImages.length > 0 ? (
              <p className="text-[10px] text-muted-foreground leading-snug">
                {t("whatsapp.cloud.match_hint_filename", { phoneExample: "255712345678.png", nameExample: "john_magesa.jpg" })}{" "}
                <span className="font-semibold text-[#1ebe5d]">{matchedAudienceCount}</span> {t("whatsapp.cloud.match_hint_of", { total: audience.length })}
              </p>
            ) : null
          }
        />
      )}

      {/* Visual image → contact review: thumbnails of each uploaded image next
          to the contact it resolves to, so the user can confirm matching before
          sending. */}
      {msgType === "template" && metaNeedsImage && matchImages.length > 0 && (
        <ImageMatchReview
          files={matchImages}
          contacts={
            bulk
              ? addressBook.map((c) => ({ name: c.name, phone_number: c.phone_e164 }))
              : audience
          }
          onSend={(c) => sendOne(c.phone_number)}
          sending={isLoading || bulkSending}
        />
      )}

      {/* Status */}
      {/* Live send progress (% + bar) — shown for single/per-match sends here;
          bulk shows the same indicator next to its "Send to N" button. */}
      {!bulk && bulkSending && (
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[12px]">
            <span className="text-muted-foreground">{t("whatsapp.cloud.sending")}</span>
            <span className="tabular-nums">
              <span className="font-bold text-foreground">{bulkPct}%</span>
              <span className="text-muted-foreground"> · {bulkProgress.done}/{bulkProgress.total}</span>
            </span>
          </div>
          <div className="h-2 rounded-full bg-muted overflow-hidden">
            <div className="h-full bg-[#25D366] transition-all duration-200" style={{ width: `${bulkPct}%` }} />
          </div>
        </div>
      )}
      {error && (
        <Alert variant="destructive" className="py-2">
          <AlertCircle className="h-3.5 w-3.5" />
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}
      {result && (
        <Alert className="py-2 border-green-200 bg-green-50 dark:bg-green-950/30">
          <CheckCircle className="h-3.5 w-3.5 text-green-600" />
          <AlertDescription className="text-xs text-green-800 dark:text-green-300">
            {t("whatsapp.cloud.delivered_to")} <span className="font-mono font-semibold">{result.to}</span>
            {result.message_id && <span className="ml-2 opacity-60">{t("whatsapp.cloud.message_id_label")}: {result.message_id}</span>}
            {lastSendMeta && (lastSendMeta.credits_used !== undefined || lastSendMeta.media_type || lastSendMeta.poll_id) && (
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] opacity-80">
                {lastSendMeta.credits_used !== undefined && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-200/40 dark:bg-emerald-900/40">
                    {t("whatsapp.cloud.credits_used", { count: lastSendMeta.credits_used })}
                    {lastSendMeta.credits_after !== undefined && ` · ${t("whatsapp.cloud.credits_left", { count: lastSendMeta.credits_after })}`}
                  </span>
                )}
                {lastSendMeta.media_type && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-200/40 dark:bg-emerald-900/40">
                    {lastSendMeta.media_type} {t("whatsapp.cloud.attached")}
                  </span>
                )}
                {lastSendMeta.poll_id && (
                  <span className="px-1.5 py-0.5 rounded bg-emerald-200/40 dark:bg-emerald-900/40">{t("whatsapp.cloud.poll_attached")}</span>
                )}
              </div>
            )}
          </AlertDescription>
        </Alert>
      )}

      {/* Contact table */}
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.contacts_label")}</Label>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.per_page")}</span>
            <Select value={String(audiencePageSize)} onValueChange={v => { setAudiencePageSize(Number(v)); setAudiencePage(1); }}>
              <SelectTrigger className="h-6 w-14 text-[11px] border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
                <SelectItem value="200">200</SelectItem>
                <SelectItem value="500">500</SelectItem>
                <SelectItem value="1000">1000</SelectItem>
              </SelectContent>
            </Select>
            {audienceTotal !== null && <span className="text-[11px] text-muted-foreground ml-1">{t("whatsapp.cloud.total_count", { count: audienceTotal })}</span>}
          </div>
        </div>

        {/* Search — forwarded to /messaging/contacts/?search=… so large books stay
            workable. Debounced 300ms to avoid hammering the API while typing. */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={audienceSearch}
            onChange={(e) => setAudienceSearch(e.target.value)}
            placeholder={t("whatsapp.cloud.search_contacts_placeholder")}
            className="h-9 pl-8 pr-8 text-sm border-border"
          />
          {audienceSearch && (
            <button
              type="button"
              aria-label={t("pg.WhatsAppCloud.0823")}
              onClick={() => setAudienceSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {audienceLoading && audienceSearch && (
            <Loader2 className="absolute right-8 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-muted-foreground" />
          )}
        </div>

        {audienceError && (
          <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{audienceError}</AlertDescription></Alert>
        )}

        <TableWrap>
          <table className="w-full table-fixed">
            <TableHead>
              <Th>{t("whatsapp.cloud.table.name")}</Th>
              <Th>{t("whatsapp.cloud.table.phone")}</Th>
              <Th className="hidden md:table-cell">{t("whatsapp.cloud.table.email")}</Th>
              <Th>
                {showSelectBoxes ? (
                  <input
                    type="checkbox"
                    aria-label={t("pg.WhatsAppCloud.0824")}
                    checked={audience.length > 0 && audience.every((u) => selected.has(u.phone_number))}
                    onChange={(e) =>
                      setSelected((prev) => {
                        const next = new Set(prev);
                        if (e.target.checked) audience.forEach((u) => next.add(u.phone_number));
                        else audience.forEach((u) => next.delete(u.phone_number));
                        return next;
                      })
                    }
                    className="h-4 w-4 accent-primary"
                  />
                ) : bulk ? (
                  t("whatsapp.cloud.table.image")
                ) : (
                  t("whatsapp.cloud.table.action")
                )}
              </Th>
            </TableHead>
            <tbody className="divide-y divide-border">
              {audienceLoading ? (
                <tr><td colSpan={4} className="text-center py-6"><Loader2 className="w-4 h-4 animate-spin mx-auto text-muted-foreground" /></td></tr>
              ) : audience.length === 0 ? (
                <tr><td colSpan={4} className="text-center py-6 text-xs text-muted-foreground">{t("whatsapp.cloud.no_contacts_found")}</td></tr>
              ) : (
                audience.map((user) => {
                  const imgMatch =
                    matchImages.length > 0
                      ? matchFileForContact(user.name || "", user.phone_number, matchImageIndex)
                      : null;
                  return (
                  <tr key={user.user_id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    <Td>
                      <span className="inline-flex items-center gap-1.5">
                        {user.name || "—"}
                        {matchImages.length > 0 && (
                          <ImageIcon
                            className={`w-3 h-3 flex-shrink-0 ${imgMatch ? "text-[#25D366]" : "text-muted-foreground/40"}`}
                            aria-label={imgMatch ? t("pg.WhatsAppCloud.0825") : t("pg.WhatsAppCloud.0826")}
                          />
                        )}
                      </span>
                    </Td>
                    <Td className="font-mono text-[10px] sm:text-[11px] max-w-[110px] truncate">{user.phone_number}</Td>
                    <Td className="hidden md:table-cell text-muted-foreground">{user.email || "—"}</Td>
                    <Td>
                      {showSelectBoxes ? (
                        <input
                          type="checkbox"
                          aria-label={t("pg.WhatsAppCloud.0827", { phone_number: user.phone_number })}
                          checked={selected.has(user.phone_number)}
                          onChange={() => toggleSelect(user.phone_number)}
                          className="h-4 w-4 accent-primary"
                        />
                      ) : bulk ? (
                        imgMatch ? (
                          <span className="text-[11px] font-semibold text-[#1ebe5d]">{t("whatsapp.cloud.matched")}</span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">—</span>
                        )
                      ) : (
                        <Button
                          size="sm"
                          className="h-7 px-3 text-[11px] bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-lg"
                          onClick={() => sendOne(user.phone_number)}
                          disabled={isLoading || bulkSending || !rowCanSend(user)}
                        >
                          {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : t("whatsapp.cloud.send")}
                        </Button>
                      )}
                    </Td>
                  </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableWrap>

        <Pagination
          page={audiencePage} total={audienceTotal} pageSize={audiencePageSize}
          hasNext={audienceHasNext} hasPrevious={audienceHasPrevious}
          loading={audienceLoading} count={audience.length}
          onPrev={() => loadAudience(audiencePage - 1)} onNext={() => loadAudience(audiencePage + 1)}
        />

        {/* Bulk send footer — one action sends the template to every selected
            recipient (each with their own matched image + filled variables). */}
        {bulk && (
          <div className="space-y-2 pt-2 border-t border-border/60">
            <BulkJobProgressNote progress={jobProgress} />
            {bulkSending && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-muted-foreground">{t("whatsapp.cloud.sending")}</span>
                  <span className="tabular-nums">
                    <span className="font-bold text-foreground">{bulkPct}%</span>
                    <span className="text-muted-foreground"> · {bulkProgress.done}/{bulkProgress.total}</span>
                  </span>
                </div>
                <div className="h-2 rounded-full bg-muted overflow-hidden">
                  <div
                    className="h-full bg-[#25D366] transition-all duration-200"
                    style={{ width: `${bulkPct}%` }}
                  />
                </div>
              </div>
            )}
            {bulkSummary && !bulkSending && (
              <Alert className="py-2 border-green-200 bg-green-50 dark:bg-green-950/30">
                <CheckCircle className="h-3.5 w-3.5 text-green-600" />
                <AlertDescription className="text-xs text-green-800 dark:text-green-300">
                  {t("whatsapp.cloud.sent_to_contacts", { count: bulkSummary.sent })}
                  {bulkSummary.failed > 0 && ` · ${t("whatsapp.cloud.failed_count_suffix", { count: bulkSummary.failed })}`}.
                </AlertDescription>
              </Alert>
            )}
            {matchImages.length > 0 && (
              <p className="text-[11px] text-muted-foreground leading-snug">
                {t("whatsapp.cloud.matched_recipients_notice_pre")}{" "}
                <span className="font-semibold text-foreground/80">{matchedContacts.length}</span>{" "}
                {t("whatsapp.cloud.matched_recipients_notice_post", { count: matchedContacts.length })}
              </p>
            )}
            <Button
              onClick={sendSelected}
              disabled={bulkSending || bulkRecipientCount === 0 || !canSendTemplate}
              className="w-full h-10 gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white rounded-xl"
            >
              {bulkSending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              {t("whatsapp.cloud.send_to_n", { count: bulkRecipientCount })} {matchImages.length > 0 ? t("whatsapp.cloud.matched") : t("whatsapp.cloud.selected")}
            </Button>
          </div>
        )}
      </div>
      </div>

      {/* Right column: live template preview — sticky beside the form on
          desktop, stacks below the form on mobile. */}
      <div className="mt-4 lg:mt-0 lg:sticky lg:top-4">
        <WhatsAppMessagePreview
          template={msgType === "template" ? selectedMetaTpl : null}
          paramSources={paramSources}
          mediaUrl={mediaPoll.state.mediaMode === "url" ? mediaPoll.state.mediaUrl : ""}
          mediaFile={mediaPoll.state.mediaMode === "file" ? mediaPoll.state.mediaFile : null}
        />
      </div>
    </div>
  );
}

// ─── Bulk Send Tab ────────────────────────────────────────────────────────────

function BulkSendTab({
  waAccountId,
  prefillRecipients = [],
  onUseImageBulkForTemplate,
}: {
  waAccountId: string;
  prefillRecipients?: string[];
  onUseImageBulkForTemplate?: (templateName: string) => void;
}) {
  const { t } = useLanguage();
  const { sendBulk, sendFromTemplate, sendTemplateRich, getMessageTemplates, sendApprovedTemplateBulk, getUsers, isLoading, bulkProgress } = useWhatsAppCloud();
  // Policy: WhatsApp proactive sends are template-only (WHATSAPP_REQUIRE_TEMPLATE).
  const [msgType] = useState<"text" | "template">("template");
  const [text, setText] = useState("");
  const [delayMs, setDelayMs] = useState(80);
  const [result, setResult] = useState<WASendBulkResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Carries credit + attachment metadata from the most recent bulk template
  // send so the result banner can show "N credits used", "image attached", etc.
  const [lastBulkMeta, setLastBulkMeta] = useState<{
    credits_used?: number;
    credits_after?: number;
    poll_id?: string;
    media_id?: string;
    media_type?: string;
  } | null>(null);
  const [sendMode, setSendMode] = useState<"selected" | "page" | "all" | "group">(
    prefillRecipients.length > 0 ? "selected" : "page",
  );
  const mediaPoll = useMediaPoll();

  // ── Group / tag-based send (mirrors Send SMS) ─────────────────────────────
  // Cache all contacts once, derive group tags from `Contact.tags`. User picks
  // either "All Contacts" or a specific tag and we use that list as recipients.
  const [allContacts, setAllContacts] = useState<Contact[]>([]);
  const [allContactsLoaded, setAllContactsLoaded] = useState(false);
  const [isLoadingAllContacts, setIsLoadingAllContacts] = useState(false);
  const [groupChoice, setGroupChoice] = useState<"" | "all" | "choose-group">("");
  const [selectedTag, setSelectedTag] = useState<string>("");

  // One-shot loader — fetch every contact page so we can build the tag list.
  const loadAllContacts = async (): Promise<Contact[]> => {
    if (allContactsLoaded && allContacts.length > 0) return allContacts;
    if (isLoadingAllContacts) return allContacts;
    setIsLoadingAllContacts(true);
    const all: Contact[] = [];
    try {
      let page = 1;
      let hasNext = true;
      while (hasNext) {
        const res = await apiClient.getContacts({ page, page_size: 100 });
        if (!res.success || !res.data) break;
        all.push(...(res.data.results || []));
        hasNext = Boolean(res.data.next);
        page += 1;
      }
      setAllContacts(all);
      setAllContactsLoaded(true);
      return all;
    } catch {
      return all;
    } finally {
      setIsLoadingAllContacts(false);
    }
  };

  // First time the user switches into group mode, kick off the contacts load.
  useEffect(() => {
    if (sendMode !== "group" || allContactsLoaded || isLoadingAllContacts) return;
    void loadAllContacts();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendMode]);

  // Unique tags + counts derived from the cached contact list.
  const groupTags = useMemo(() => {
    const m = new Map<string, { label: string; count: number }>();
    for (const c of allContacts) {
      for (const raw of c.tags || []) {
        const t = raw.trim();
        if (!t) continue;
        const key = t.toLowerCase();
        const existing = m.get(key);
        if (existing) existing.count += 1;
        else m.set(key, { label: t, count: 1 });
      }
    }
    return Array.from(m.values()).sort((a, b) => a.label.localeCompare(b.label));
  }, [allContacts]);

  // Contacts that match the current group selection.
  const groupContacts = useMemo<Contact[]>(() => {
    if (sendMode !== "group") return [];
    if (groupChoice === "all") return allContacts;
    if (groupChoice === "choose-group" && selectedTag) {
      const needle = selectedTag.trim().toLowerCase();
      return allContacts.filter((c) =>
        (c.tags || []).some((t) => t.trim().toLowerCase() === needle),
      );
    }
    return [];
  }, [sendMode, groupChoice, selectedTag, allContacts]);

  // Phone numbers ready for sendBulk / sendFromTemplate.
  const groupPhones = useMemo(
    () => groupContacts.map((c) => c.phone_e164).filter(Boolean),
    [groupContacts],
  );

  // Template-mode state — uses local templates (messaging.Template, channel=whatsapp).
  const [templateId, setTemplateId] = useState("");
  const [templates, setTemplates] = useState<LocalTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  const [templatesError, setTemplatesError] = useState<string | null>(null);
  const [variables, setVariables] = useState<Record<string, string>>({});
  const templatesLoadedForRef = useRef(false);
  const templatesRequestInFlightRef = useRef(false);

  // Reusable loader so a newly-created or imported template appears immediately.
  // Pass selectId to auto-select after reload.
  const refreshTemplates = async (selectId?: string) => {
    setTemplatesLoading(true);
    setTemplatesError(null);
    try {
      const res = await apiClient.getTemplates({
        channel: "whatsapp",
        page_size: 100,
      });
      if (!res.success || !res.data) {
        setTemplatesError(res.error || res.message || t("whatsapp.cloud.errors.load_templates_failed"));
        return;
      }
      const list = res.data.results?.templates ?? [];
      setTemplates(list);
      if (selectId && list.some((t) => t.id === selectId)) setTemplateId(selectId);
    } catch (e) {
      setTemplatesError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_templates_failed"));
    } finally {
      setTemplatesLoading(false);
      templatesLoadedForRef.current = true;
    }
  };

  useEffect(() => {
    if (msgType !== "template") return;
    if (templatesLoadedForRef.current || templatesRequestInFlightRef.current) return;
    templatesRequestInFlightRef.current = true;
    void refreshTemplates().finally(() => {
      templatesRequestInFlightRef.current = false;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgType]);

  const selectedTemplate = templates.find((t) => t.id === templateId);
  const templateKeys = getTemplateVariableKeys(selectedTemplate);
  const AUTOFILL = new Set(["name", "phone", "email"]);
  const requiredKeys = templateKeys.filter((k) => !AUTOFILL.has(k));

  // Reset variable values when the selected template changes.
  useEffect(() => { setVariables({}); }, [templateId]);

  // ── Approved Meta templates (real type=template) + per-param field mapping ──
  const [metaTpls, setMetaTpls] = useState<WAMessageTemplate[]>([]);
  const [metaTplLoading, setMetaTplLoading] = useState(false);
  const [metaTplError, setMetaTplError] = useState<string | null>(null);
  const [metaTplName, setMetaTplName] = useState("");
  // token -> source ("name" | "phone" | "email" | "attr:<key>" | "static:<value>")
  const [paramSources, setParamSources] = useState<Record<string, string>>({});

  // Load APPROVED Meta templates the first time the user enters template mode.
  useEffect(() => {
    if (msgType !== "template" || metaTpls.length > 0 || metaTplLoading) return;
    let cancelled = false;
    void (async () => {
      setMetaTplLoading(true);
      setMetaTplError(null);
      try {
        const res = await getMessageTemplates(waAccountId || undefined, {
          status: "APPROVED",
          limit: 100,
        });
        if (cancelled) return;
        const list = (res?.data?.graph?.data ?? []).filter((t) => t.status === "APPROVED");
        setMetaTpls(list);
      } catch (e) {
        if (!cancelled) setMetaTplError(friendlyWhatsAppError(e instanceof Error ? e.message : "", t("whatsapp.cloud.errors.load_templates_failed")));
      } finally {
        if (!cancelled) setMetaTplLoading(false);
      }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgType]);

  const selectedMetaTpl = metaTpls.find((t) => t.name === metaTplName) || null;
  // Header format (IMAGE/VIDEO/DOCUMENT/TEXT) and body placeholder tokens, in order.
  const metaHeaderFormat = (selectedMetaTpl?.components ?? []).find((c) => c.type === "HEADER")?.format;
  const metaNeedsImage = metaHeaderFormat === "IMAGE" || metaHeaderFormat === "VIDEO" || metaHeaderFormat === "DOCUMENT";
  const metaBodyTokens: string[] = (() => {
    const body = (selectedMetaTpl?.components ?? []).find((c) => c.type === "BODY");
    const text = body?.text ?? "";
    const re = /{{\s*([^}]+?)\s*}}/g;
    const seen = new Set<string>();
    const out: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const tok = m[1].trim();
      if (tok && !seen.has(tok)) { seen.add(tok); out.push(tok); }
    }
    return out;
  })();
  // Reset the field mapping when the selected approved template changes.
  useEffect(() => { setParamSources({}); }, [metaTplName]);

  // Build the param_map sent to the backend (each token -> contact-field source).
  const buildParamMap = () =>
    metaBodyTokens.map((tok, i) => ({
      token: tok,
      source: paramSources[tok] || (i === 0 ? "name" : "name"),
    }));

  // Local create-template dialog — author a new one without leaving Send.
  const [createTemplateOpen, setCreateTemplateOpen] = useState(false);

  // Checkbox selection — seeded from `prefillRecipients` so /contacts → Send
  // WhatsApp lands here with those numbers already ticked.
  const [checked, setChecked] = useState<Set<string>>(() => new Set(prefillRecipients));

  const [audience, setAudience] = useState<WAUser[]>([]);
  const [audiencePage, setAudiencePage] = useState(1);
  const [audiencePageSize, setAudiencePageSize] = useState(25);
  const [audienceTotal, setAudienceTotal] = useState<number | null>(null);
  const [audienceHasNext, setAudienceHasNext] = useState(false);
  const [audienceHasPrevious, setAudienceHasPrevious] = useState(false);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const [audienceError, setAudienceError] = useState<string | null>(null);
  // Server-side contact search — backend-filtered so large books stay workable.
  const [audienceSearch, setAudienceSearch] = useState("");
  const [audienceSearchDebounced, setAudienceSearchDebounced] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setAudienceSearchDebounced(audienceSearch.trim()), 300);
    return () => clearTimeout(id);
  }, [audienceSearch]);

  const loadAudience = async (page = 1, search = audienceSearchDebounced) => {
    setAudienceLoading(true);
    setAudienceError(null);
    try {
      const res = await getUsers(
        { page, page_size: audiencePageSize, search: search || undefined },
        waAccountId || undefined,
      );
      setAudience(Array.isArray(res?.users) ? res.users : []);
      setAudiencePage(page);
      setAudienceTotal(res?.total ?? null);
      setAudienceHasNext(res?.has_next ?? false);
      setAudienceHasPrevious(res?.has_previous ?? false);
    } catch (e) {
      setAudienceError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_contacts_failed"));
    } finally {
      setAudienceLoading(false);
    }
  };

  // Reload on account / page-size / search change. Always jumps back to page 1
  // when the search term shifts so results aren't empty on stale pages.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { loadAudience(1); }, [waAccountId, audiencePageSize, audienceSearchDebounced]);

  // Auto-switch to "selected" mode when user starts checking boxes
  const toggleOne = (phone: string) => {
    setChecked(prev => {
      const next = new Set(prev);
      next.has(phone) ? next.delete(phone) : next.add(phone);
      return next;
    });
    if (sendMode !== "selected") setSendMode("selected");
  };

  const pagePhones = audience.map(u => u.phone_number);
  const allPageChecked = pagePhones.length > 0 && pagePhones.every(p => checked.has(p));
  const somePageChecked = pagePhones.some(p => checked.has(p));

  const togglePage = () => {
    setChecked(prev => {
      const next = new Set(prev);
      if (allPageChecked) { pagePhones.forEach(p => next.delete(p)); }
      else { pagePhones.forEach(p => next.add(p)); }
      return next;
    });
    if (sendMode !== "selected") setSendMode("selected");
  };

  const clearChecked = () => { setChecked(new Set()); setSendMode("page"); };

  const handle = async (list: string[]) => {
    setError(null);
    setResult(null);
    if (list.length === 0) { setError(t("whatsapp.cloud.errors.no_recipients_selected")); return; }
    if (list.length > 500) { setError(t("whatsapp.cloud.errors.max_500_recipients")); return; }
    try {
      if (msgType === "template") {
        if (!selectedMetaTpl) { setError(t("whatsapp.cloud.errors.pick_template_first")); return; }

        // Real Meta type=template send. Each {{n}} resolves per recipient from
        // the mapped contact field. An optional shared header image comes from
        // the Media section (for IMAGE-header templates).
        const extras = mediaPoll.toApiFields() as Record<string, unknown>;

        const data = await sendApprovedTemplateBulk(
          {
            template_name: selectedMetaTpl.name,
            language_code: (selectedMetaTpl.language as string) || "en",
            recipients: list,
            param_map: buildParamMap(),
            ...(extras.media_url ? { media_url: String(extras.media_url) } : {}),
            ...(extras.media_file instanceof File ? { media_file: extras.media_file } : {}),
            ...(extras.media_type ? { media_type: extras.media_type as "image" | "document" | "video" } : {}),
          },
          waAccountId || undefined,
        );

        // sendApprovedTemplateBulk returns the same shape as sendFromTemplate.
        setResult({
          whatsapp_account_id: data.whatsapp_account_id,
          total: data.total,
          sent: data.sent,
          failed: data.failed,
          results: data.results,
        });
        setLastBulkMeta({
          credits_used: data.credits_used,
          credits_after: data.credits_after,
          poll_id: data.poll_id,
          media_id: data.media_id,
          media_type: data.media_type,
        });
      } else {
        const data = await sendBulk(
          { recipients: list, text, delay_ms: delayMs, ...mediaPoll.toApiFields() },
          waAccountId || undefined,
        );
        setResult(data);
      }
    } catch (e) {
      if (e instanceof WAInsufficientCreditsError) {
        setError(
          t("whatsapp.cloud.errors.insufficient_credits", { required: e.credits_required, available: e.credits_available }),
        );
        return;
      }
      setError(bulkJobNoticeText(e, t) ?? (e instanceof Error ? e.message : t("whatsapp.cloud.errors.bulk_send_failed")));
    }
  };

  const handleSend = async () => {
    setError(null); setResult(null);
    if (sendMode === "selected") {
      await handle([...checked]);
    } else if (sendMode === "page") {
      await handle(pagePhones);
    } else if (sendMode === "group") {
      if (groupPhones.length > 500) { setError(t("whatsapp.cloud.errors.max_500_recipients")); return; }
      await handle(groupPhones);
    } else {
      try {
        setAudienceLoading(true);
        let allContacts: string[] = [];
        let page = 1;
        let hasNext = true;
        while (hasNext) {
          const res = await getUsers({ page, page_size: 100 }, waAccountId || undefined);
          allContacts = allContacts.concat(res.users.map(u => u.phone_number));
          hasNext = res.has_next;
          page++;
        }
        setAudienceLoading(false);
        if (allContacts.length > 500) { setError(t("whatsapp.cloud.errors.max_500_recipients")); return; }
        await handle(allContacts);
      } catch (e) {
        setAudienceLoading(false);
        setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_contacts_failed"));
      }
    }
  };

  const sendCount =
    sendMode === "selected" ? checked.size :
    sendMode === "page" ? audience.length :
    sendMode === "group" ? groupPhones.length :
    (audienceTotal ?? 0);
  const hasTextContent = !!(text.trim() || mediaPoll.state.pollId.trim() ||
    (mediaPoll.state.mediaMode === "url" && mediaPoll.state.mediaUrl.trim()) ||
    (mediaPoll.state.mediaMode === "file" && mediaPoll.state.mediaFile));
  // Approved template chosen, and every body param has a source. If the template
  // needs media (image header), require a shared image from the Media section.
  const metaMediaProvided =
    (mediaPoll.state.mediaMode === "url" && !!mediaPoll.state.mediaUrl.trim()) ||
    (mediaPoll.state.mediaMode === "file" && !!mediaPoll.state.mediaFile);
  const hasTemplateContent =
    !!selectedMetaTpl &&
    metaBodyTokens.every((t) => isTemplateTokenFilled(paramSources[t])) &&
    (!metaNeedsImage || metaMediaProvided);
  const hasContent = msgType === "text" ? hasTextContent : hasTemplateContent;
  const sendDisabled =
    isLoading ||
    !hasContent ||
    sendCount === 0 ||
    (sendMode === "all" && (audienceTotal ?? 0) > 500) ||
    (sendMode === "group" && groupPhones.length > 500);

  return (
    <div className="space-y-4 p-1">
      {/* Message type — Text vs Approved template */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.message_type")}</Label>
        <div className="h-9 flex items-center px-3 rounded-md border border-border bg-muted/40 text-sm text-foreground">
          {t("whatsapp.cloud.approved_template")}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {t("whatsapp.cloud.templates_only_notice")}
        </p>
      </div>

      {msgType === "text" ? (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-foreground">
              {t("whatsapp.cloud.message_label")} {mediaPoll.state.mediaMode !== "none" && <span className="text-[10px] font-normal text-muted-foreground">({t("whatsapp.cloud.caption")})</span>}
            </Label>
            <span className="text-[11px] text-muted-foreground tabular-nums">{t("whatsapp.cloud.chars_count", { count: text.length })}</span>
          </div>
          <Textarea placeholder={mediaPoll.state.pollId ? t("whatsapp.cloud.poll_override_placeholder") : t("whatsapp.cloud.your_message_placeholder")} value={text} onChange={(e) => setText(e.target.value)} rows={3} className="text-sm resize-none border-border" />
        </div>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.approved_template")}</Label>
              <button
                type="button"
                onClick={() => { setMetaTpls([]); setMetaTplName(""); }}
                disabled={metaTplLoading}
                className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1 disabled:opacity-50"
              >
                {metaTplLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
                {t("whatsapp.cloud.reload")}
              </button>
            </div>
            {metaTplLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-1"><Loader2 className="w-3 h-3 animate-spin" /> {t("whatsapp.cloud.loading_approved_templates")}</div>
            ) : metaTplError ? (
              <Alert variant="destructive" className="py-1.5"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{metaTplError}</AlertDescription></Alert>
            ) : metaTpls.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-3 text-[12px] text-muted-foreground">
                {t("whatsapp.cloud.no_approved_templates_found")}
              </div>
            ) : (
              <Select value={metaTplName} onValueChange={setMetaTplName}>
                <SelectTrigger className="h-9 text-sm border-border"><SelectValue placeholder={t("whatsapp.cloud.select_approved_template")} /></SelectTrigger>
                <SelectContent>
                  {metaTpls.map((tpl) => (
                    <SelectItem key={tpl.id} value={tpl.name}>
                      {tpl.name} <span className="opacity-60 text-[11px] ml-1">({(tpl.language as string) || "—"})</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {selectedMetaTpl && (
              <p className="text-[10.5px] text-muted-foreground/80 pt-0.5">
                {t("whatsapp.cloud.live_from_meta_notice")}
              </p>
            )}
          </div>

          {/* Per-receiver parameter mapping — each {{n}} resolves from a contact field. */}
          {selectedMetaTpl && metaBodyTokens.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.parameters_per_receiver")}</Label>
              <p className="text-[11px] text-muted-foreground">
                {t("whatsapp.cloud.parameters_per_receiver_hint")}
              </p>
              <div className="space-y-1.5">
                {metaBodyTokens.map((tok) => {
                  const src = paramSources[tok] || "name";
                  const isAttr = src.startsWith("attr:");
                  const isStatic = src.startsWith("static:");
                  const preset = isAttr ? "attr" : isStatic ? "static" : src;
                  return (
                    <div key={tok} className="flex items-center gap-2 flex-wrap">
                      <span className="text-[11px] font-mono text-muted-foreground w-12 shrink-0">{`{{${tok}}}`}</span>
                      <Select
                        value={preset}
                        onValueChange={(v) =>
                          setParamSources((prev) => ({
                            ...prev,
                            [tok]: v === "attr" ? "attr:" : v === "static" ? "static:" : v,
                          }))
                        }
                      >
                        <SelectTrigger className="h-9 text-sm border-border w-40"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="name">{t("whatsapp.cloud.param_source.name")}</SelectItem>
                          <SelectItem value="phone">{t("whatsapp.cloud.param_source.phone")}</SelectItem>
                          <SelectItem value="email">{t("whatsapp.cloud.param_source.email")}</SelectItem>
                          <SelectItem value="attr">{t("whatsapp.cloud.param_source.attribute")}</SelectItem>
                          <SelectItem value="static">{t("whatsapp.cloud.param_source.fixed_text")}</SelectItem>
                        </SelectContent>
                      </Select>
                      {isAttr && (
                        <Input
                          value={src.slice("attr:".length)}
                          onChange={(e) => setParamSources((prev) => ({ ...prev, [tok]: `attr:${e.target.value}` }))}
                          placeholder={t("whatsapp.cloud.param_source.attribute_placeholder")}
                          className="h-9 text-sm border-border flex-1 min-w-[140px]"
                        />
                      )}
                      {isStatic && (
                        <Input
                          value={src.slice("static:".length)}
                          onChange={(e) => setParamSources((prev) => ({ ...prev, [tok]: `static:${e.target.value}` }))}
                          placeholder={t("whatsapp.cloud.param_source.fixed_text_placeholder")}
                          className="h-9 text-sm border-border flex-1 min-w-[140px]"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {selectedMetaTpl && metaNeedsImage && (
            metaHeaderFormat === "IMAGE" && onUseImageBulkForTemplate ? (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2.5 space-y-2">
                <p className="text-[11px] text-amber-700 dark:text-amber-300 leading-snug">
                  {t("whatsapp.cloud.image_header_notice_pre")} <span className="font-semibold">{t("whatsapp.cloud.one_shared_image")}</span> {t("whatsapp.cloud.image_header_notice_mid")}
                  {" "}<span className="font-semibold">{t("whatsapp.cloud.different_image_per_receiver")}</span> {t("whatsapp.cloud.image_header_notice_post")}
                  {" "}(e.g. <code className="font-mono">255712345678.jpg</code> {t("whatsapp.cloud.or")} <code className="font-mono">Mary_Smith.png</code>).
                </p>
                <button
                  type="button"
                  onClick={() => onUseImageBulkForTemplate(selectedMetaTpl.name)}
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-amber-500 text-white text-[12px] font-semibold hover:bg-amber-600 transition active:scale-[0.98]"
                >
                  <ImageIcon className="w-3.5 h-3.5" strokeWidth={2.4} />
                  {t("whatsapp.cloud.upload_image_per_receiver")}
                </button>
              </div>
            ) : (
              <p className="text-[11px] text-amber-600 dark:text-amber-400">
                {t("whatsapp.cloud.media_header_required_notice", { format: String(metaHeaderFormat).toLowerCase() })}
              </p>
            )
          )}
        </div>
      )}

      <MediaPollFields state={mediaPoll.state} update={mediaPoll.update} />

      {/* Live WhatsApp-style preview of the selected approved template. */}
      {selectedMetaTpl && (
        <WhatsAppMessagePreview
          template={selectedMetaTpl}
          paramSources={paramSources}
          mediaUrl={mediaPoll.state.mediaMode === "url" ? mediaPoll.state.mediaUrl : ""}
          mediaFile={mediaPoll.state.mediaMode === "file" ? mediaPoll.state.mediaFile : null}
        />
      )}

      {/* Delay + Send mode (Selected/Page/All) + Group pill in one row.
          Group is split out as a separately-styled pill on the right so it
          reads as a distinct mode rather than just another radio option. */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.delay_ms")}</Label>
          <div className="flex items-center gap-2">
            <Input type="number" min={0} max={2000} value={delayMs} onChange={(e) => setDelayMs(Number(e.target.value))} className="w-20 h-9 text-sm border-border" />
            <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.default_80")}</span>
          </div>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.send_to")}</Label>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="radio" name="bulkSendMode" value="selected" checked={sendMode === "selected"} onChange={() => setSendMode("selected")} className="w-3.5 h-3.5 accent-[#25D366]" />
              <span>{t("whatsapp.cloud.selected")}</span>
              {checked.size > 0 && (
                <span className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-bold leading-none">
                  {checked.size}
                </span>
              )}
            </label>
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="radio" name="bulkSendMode" value="page" checked={sendMode === "page"} onChange={() => setSendMode("page")} className="w-3.5 h-3.5 accent-[#25D366]" />
              {t("whatsapp.cloud.page_count", { count: audience.length })}
            </label>
            <label className="flex items-center gap-1.5 text-xs cursor-pointer">
              <input type="radio" name="bulkSendMode" value="all" checked={sendMode === "all"} onChange={() => setSendMode("all")} className="w-3.5 h-3.5 accent-[#25D366]" />
              {t("whatsapp.cloud.all_count", { count: audienceTotal ?? 0 })}
            </label>
          </div>
        </div>

        {/* Group pill — separate from the radio group, pushed to the right */}
        <div className="ml-auto">
          <button
            type="button"
            role="radio"
            aria-checked={sendMode === "group"}
            onClick={() => setSendMode(sendMode === "group" ? "page" : "group")}
            className={[
              "inline-flex items-center gap-1.5 h-9 px-3 rounded-full text-[12px] font-semibold",
              "transition-all active:scale-[0.98] border",
              sendMode === "group"
                ? "bg-[#25D366] text-white border-transparent shadow-[0_2px_8px_rgba(37,211,102,0.35)]"
                : "bg-card text-foreground border-border hover:border-[#25D366]/50 hover:bg-[#25D366]/5",
            ].join(" ")}
          >
            <Users className="w-3.5 h-3.5" strokeWidth={2.4} />
            <span>{t("whatsapp.cloud.group")}</span>
            {sendMode === "group" && groupPhones.length > 0 && (
              <span className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded-full bg-white/25 text-white text-[10px] font-bold leading-none">
                {groupPhones.length}
              </span>
            )}
          </button>
        </div>
      </div>

      {/* Group / tag picker — visible only when Send To = Group */}
      {sendMode === "group" && (
        <div className="rounded-2xl border border-border/60 bg-card shadow-sm overflow-hidden">
          {/* Header */}
          <div className="px-4 py-3 border-b border-border/60 bg-muted/30 dark:bg-muted/20 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Users className="w-4 h-4 text-[#25D366]" strokeWidth={2.4} />
              <div className="min-w-0">
                <h3 className="text-[13px] font-bold text-foreground leading-tight">{t("whatsapp.cloud.contact_group")}</h3>
                <p className="text-[11px] text-muted-foreground leading-tight">
                  {t("whatsapp.cloud.contact_group_hint")}
                </p>
              </div>
            </div>
            {groupContacts.length > 0 && (
              <Badge
                variant="secondary"
                className={`text-[11px] font-semibold ${groupPhones.length > 500 ? "bg-destructive/15 text-destructive" : "bg-[#25D366]/15 text-[#1ebe5d]"}`}
              >
                {t("whatsapp.cloud.recipients_count", { count: groupContacts.length })}
              </Badge>
            )}
          </div>

          {/* Body */}
          <div className="p-4 space-y-3">
            <Select
              value={groupChoice}
              onValueChange={(v) => {
                setGroupChoice(v as "all" | "choose-group");
                setSelectedTag("");
              }}
            >
              <SelectTrigger className="h-10 text-sm border-border">
                <SelectValue placeholder={isLoadingAllContacts ? t("whatsapp.cloud.loading_contacts") : t("whatsapp.cloud.choose_contact_group")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  <span className="font-medium">{t("whatsapp.cloud.all_contacts")}</span>
                  <span className="ml-1.5 text-[11px] text-muted-foreground">({allContacts.length})</span>
                </SelectItem>
                <SelectItem value="choose-group">
                  <span className="font-medium">{t("whatsapp.cloud.choose_group_name")}</span>
                  <span className="ml-1.5 text-[11px] text-muted-foreground">({t("whatsapp.cloud.tag_count", { count: groupTags.length })})</span>
                </SelectItem>
              </SelectContent>
            </Select>

            {groupChoice === "choose-group" && (
              <div>
                {isLoadingAllContacts && groupTags.length === 0 ? (
                  <div className="flex items-center gap-2 text-[12px] text-muted-foreground py-3 justify-center">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" /> {t("whatsapp.cloud.loading_groups")}
                  </div>
                ) : groupTags.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-border bg-muted/30 px-3 py-4 text-center">
                    <p className="text-[12px] text-muted-foreground">
                      {t("whatsapp.cloud.no_tags_found")}
                    </p>
                    <p className="text-[11px] text-muted-foreground/80 mt-0.5">
                      {t("whatsapp.cloud.add_tags_hint")}
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {groupTags.map(({ label, count }) => {
                      const isSelected = selectedTag === label;
                      return (
                        <button
                          key={label}
                          type="button"
                          onClick={() => setSelectedTag(label)}
                          className={[
                            "px-3 py-2.5 rounded-xl text-left text-[12.5px] font-medium transition-all active:scale-[0.98]",
                            isSelected
                              ? "bg-[#25D366] text-white shadow-[0_2px_8px_rgba(37,211,102,0.25)]"
                              : "bg-muted/40 border border-border/60 text-foreground hover:border-[#25D366]/40 hover:bg-[#25D366]/5",
                          ].join(" ")}
                        >
                          <span className="block truncate">{label.replace(/_/g, " ")}</span>
                          <span className={`block text-[10.5px] mt-0.5 ${isSelected ? "text-white/85" : "text-muted-foreground"}`}>
                            {t("whatsapp.cloud.contacts_count", { count })}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {groupContacts.length > 0 && (
              <div className="pt-2 border-t border-border/40">
                <div className="flex items-center justify-between mb-2">
                  <Label className="text-[11px] font-bold text-foreground/55">
                    {t("whatsapp.cloud.preview")}
                  </Label>
                  {groupPhones.length > 500 && (
                    <span className="text-[11px] text-destructive font-semibold">{t("whatsapp.cloud.over_500_limit")}</span>
                  )}
                </div>
                <div className="max-h-32 overflow-y-auto rounded-lg bg-muted/30 p-2 flex flex-wrap gap-1.5">
                  {groupContacts.slice(0, 20).map((c) => (
                    <span key={c.id} className="text-[11px] px-2 py-0.5 rounded-full bg-[#25D366]/10 text-[#1ebe5d] font-medium">
                      {c.name || c.phone_e164}
                    </span>
                  ))}
                  {groupContacts.length > 20 && (
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-muted text-muted-foreground font-medium">
                      {t("whatsapp.cloud.n_more", { count: groupContacts.length - 20 })}
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      <Button onClick={handleSend} disabled={sendDisabled} className="gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white">
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {t("whatsapp.cloud.send_to_contacts", { count: sendCount })}
      </Button>

      {error && <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{error}</AlertDescription></Alert>}
      <BulkJobProgressNote progress={bulkProgress} />
      <BulkResultBanner result={result} />
      {result && lastBulkMeta && (lastBulkMeta.credits_used !== undefined || lastBulkMeta.media_type || lastBulkMeta.poll_id) && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground -mt-1">
          {lastBulkMeta.credits_used !== undefined && (
            <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 font-semibold">
              {t("whatsapp.cloud.credits_used", { count: lastBulkMeta.credits_used })}
              {lastBulkMeta.credits_after !== undefined && ` · ${t("whatsapp.cloud.credits_left", { count: lastBulkMeta.credits_after })}`}
            </span>
          )}
          {lastBulkMeta.media_type && (
            <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-400 font-semibold">
              {lastBulkMeta.media_type} {t("whatsapp.cloud.attached")}
            </span>
          )}
          {lastBulkMeta.poll_id && (
            <span className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-700 dark:text-blue-400 font-semibold">
              {t("whatsapp.cloud.poll_attached")}
            </span>
          )}
        </div>
      )}

      {/* Contact table with checkboxes — hidden in Group mode (group preview already shows recipients) */}
      <div className={`space-y-2 ${sendMode === "group" ? "hidden" : ""}`}>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.contacts_label")}</Label>
            {checked.size > 0 && (
              <div className="flex items-center gap-1.5">
                <button onClick={clearChecked} className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors">
                  {t("whatsapp.cloud.media.clear")}
                </button>
              </div>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.per_page")}</span>
            <Select value={String(audiencePageSize)} onValueChange={v => { setAudiencePageSize(Number(v)); setAudiencePage(1); }}>
              <SelectTrigger className="h-6 w-14 text-[11px] border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="25">25</SelectItem>
                <SelectItem value="50">50</SelectItem>
                <SelectItem value="100">100</SelectItem>
                <SelectItem value="200">200</SelectItem>
                <SelectItem value="500">500</SelectItem>
                <SelectItem value="1000">1000</SelectItem>
              </SelectContent>
            </Select>
            {audienceTotal !== null && <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.total_count", { count: audienceTotal })}</span>}
          </div>
        </div>

        {/* Search — forwarded to /messaging/contacts/?search=… so large books stay
            workable. Debounced 300ms to avoid hammering the API while typing. */}
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none" />
          <Input
            value={audienceSearch}
            onChange={(e) => setAudienceSearch(e.target.value)}
            placeholder={t("whatsapp.cloud.search_contacts_placeholder")}
            className="h-9 pl-8 pr-8 text-sm border-border"
          />
          {audienceSearch && (
            <button
              type="button"
              aria-label={t("pg.WhatsAppCloud.0823")}
              onClick={() => setAudienceSearch("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded hover:bg-muted text-muted-foreground"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
          {audienceLoading && audienceSearch && (
            <Loader2 className="absolute right-8 top-1/2 -translate-y-1/2 w-3.5 h-3.5 animate-spin text-muted-foreground" />
          )}
        </div>

        {audienceError && <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{audienceError}</AlertDescription></Alert>}

        <TableWrap>
          <table className="w-full table-fixed">
            <thead className="bg-gray-50 dark:bg-gray-800 border-b border-border">
              <tr>
                {/* Select-all checkbox */}
                <th className="w-9 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allPageChecked}
                    ref={el => { if (el) el.indeterminate = somePageChecked && !allPageChecked; }}
                    onChange={togglePage}
                    disabled={audienceLoading || audience.length === 0}
                    className="w-3.5 h-3.5 rounded accent-[#25D366] cursor-pointer"
                    title={t("pg.WhatsAppCloud.0828")}
                  />
                </th>
                <Th>{t("whatsapp.cloud.table.name")}</Th>
                <Th>{t("whatsapp.cloud.table.phone")}</Th>
                <Th className="hidden md:table-cell">{t("whatsapp.cloud.table.email")}</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {audienceLoading ? (
                <tr><td colSpan={4} className="text-center py-6"><Loader2 className="w-4 h-4 animate-spin mx-auto text-muted-foreground" /></td></tr>
              ) : audience.length === 0 ? (
                <tr><td colSpan={4} className="text-center py-6 text-xs text-muted-foreground">{t("whatsapp.cloud.no_contacts_found")}</td></tr>
              ) : (
                audience.map((user) => {
                  const isChecked = checked.has(user.phone_number);
                  return (
                    <tr
                      key={user.user_id}
                      onClick={() => toggleOne(user.phone_number)}
                      className={`cursor-pointer transition-colors ${isChecked ? "bg-green-50 dark:bg-green-950/20 hover:bg-green-100 dark:hover:bg-green-950/30" : "hover:bg-gray-50 dark:hover:bg-gray-800/50"}`}
                    >
                      <td className="w-9 px-3 py-2 overflow-hidden">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(user.phone_number)}
                          onClick={e => e.stopPropagation()}
                          className="w-3.5 h-3.5 rounded accent-[#25D366] cursor-pointer"
                        />
                      </td>
                      <Td className={isChecked ? "font-medium" : ""}>{user.name || "—"}</Td>
                      <Td className="font-mono text-[10px] sm:text-[11px] max-w-[110px] truncate">{user.phone_number}</Td>
                      <Td className="hidden md:table-cell text-muted-foreground">{user.email || "—"}</Td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </TableWrap>

        <Pagination
          page={audiencePage} total={audienceTotal} pageSize={audiencePageSize}
          hasNext={audienceHasNext} hasPrevious={audienceHasPrevious}
          loading={audienceLoading} count={audience.length}
          onPrev={() => loadAudience(audiencePage - 1)} onNext={() => loadAudience(audiencePage + 1)}
        />
      </div>
    </div>
  );
}

// ─── By Category Tab ──────────────────────────────────────────────────────────

type Category = "active subscribers" | "expiring soon" | "inactive paid users";

function ByCategoryTab({ waAccountId }: { waAccountId: string }) {
  const { t } = useLanguage();
  const { getUsers, sendByCategory, isLoading, bulkProgress } = useWhatsAppCloud();
  const [category, setCategory] = useState<Category>("active subscribers");
  const [days, setDays] = useState(15);
  const [tenantId, setTenantId] = useState("");
  const [text, setText] = useState("");
  const [delayMs, setDelayMs] = useState(80);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [users, setUsers] = useState<WAUser[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WASendBulkResult | null>(null);

  const load = async (pageNum: number = 1) => {
    setError(null);
    try {
      const params = { type: "by_category" as const, category, days: category === "inactive paid users" ? days : undefined, page: pageNum, page_size: pageSize, tenant_id: tenantId || undefined };
      const res = await getUsers(params as Parameters<typeof getUsers>[0], waAccountId || undefined);
      setUsers(res.users); setCount(res.count); setPage(pageNum);
      if (res.total !== undefined) { setTotalCount(res.total); setHasNext(res.has_next || false); setHasPrevious(res.has_previous || false); }
    } catch (e) { setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_failed")); }
  };

  const send = async () => {
    setError(null); setResult(null);
    try { const data = await sendByCategory({ category, text, days, delay_ms: delayMs }, waAccountId || undefined); setResult(data); }
    catch (e) { setError(bulkJobNoticeText(e, t) ?? (e instanceof Error ? e.message : t("whatsapp.cloud.errors.send_failed"))); }
  };

  useEffect(() => { setPage(1); setTotalCount(null); setUsers([]); }, [category, days, tenantId]);

  return (
    <div className="space-y-4 p-1">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.segment")}</Label>
          <Select value={category} onValueChange={(v) => setCategory(v as Category)}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="active subscribers">{t("whatsapp.cloud.segment_active")}</SelectItem>
              <SelectItem value="expiring soon">{t("whatsapp.cloud.segment_expiring")}</SelectItem>
              <SelectItem value="inactive paid users">{t("whatsapp.cloud.segment_inactive")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {category === "inactive paid users" && (
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.inactivity_days")}</Label>
            <Input type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-24 h-9 text-sm border-border" />
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.tenant_id")}</Label>
          <Input type="text" placeholder={t("whatsapp.cloud.uuid_optional")} value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="h-9 text-sm border-border" />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.per_page_label")}</Label>
          <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
              <SelectItem value="200">200</SelectItem>
              <SelectItem value="500">500</SelectItem>
              <SelectItem value="1000">1000</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{error}</AlertDescription></Alert>}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => load(1)} disabled={isLoading} variant="outline" className="gap-2 h-9">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {t("whatsapp.cloud.load_segment")}
        </Button>
        {totalCount !== null && <span className="text-xs text-muted-foreground">{t("whatsapp.cloud.contacts_count", { count: totalCount })}</span>}
      </div>

      {users.length > 0 && (
        <>
          <TableWrap>
            <table className="w-full table-fixed">
              <TableHead>
                <Th>{t("whatsapp.cloud.table.name")}</Th>
                <Th>{t("whatsapp.cloud.table.phone")}</Th>
                <Th>{t("status")}</Th>
                <Th className="hidden lg:table-cell">{t("tags")}</Th>
              </TableHead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    <Td className="max-w-[120px] truncate">{u.name || "—"}</Td>
                    <Td className="font-mono text-[10px] sm:text-[11px] max-w-[110px] truncate">{u.phone_number}</Td>
                    <Td>
                      <Badge variant="secondary" className={`text-[11px] px-1.5 py-0 ${u.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                        {u.is_active ? t("status.active") : t("whatsapp.cloud.inactive")}
                      </Badge>
                    </Td>
                    <Td className="hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1">{u.tags?.map((tag, i) => <Badge key={i} variant="outline" className="text-[11px] px-1.5 py-0">{tag}</Badge>)}</div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <Pagination page={page} total={totalCount} pageSize={pageSize} hasNext={hasNext} hasPrevious={hasPrevious} loading={isLoading} count={count} onPrev={() => load(page - 1)} onNext={() => load(page + 1)} />
        </>
      )}

      <div className="border-t border-border pt-4 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.message_label")}</Label>
            <span className="text-[11px] text-muted-foreground tabular-nums">{t("whatsapp.cloud.chars_count", { count: text.length })}</span>
          </div>
          <Textarea placeholder={t("whatsapp.cloud.segment_message_placeholder")} value={text} onChange={(e) => setText(e.target.value)} rows={3} className="text-sm resize-none border-border" />
        </div>
        <div className="flex items-center gap-2">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.delay_ms")}</Label>
          <Input type="number" min={0} max={2000} value={delayMs} onChange={(e) => setDelayMs(Number(e.target.value))} className="w-20 h-9 text-sm border-border" />
          <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.default_80_max_2000")}</span>
        </div>
        <BulkJobProgressNote progress={bulkProgress} />
        <BulkResultBanner result={result} />
        <Button onClick={send} disabled={isLoading || users.length === 0 || !text.trim()} className="gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Tag className="w-4 h-4" />}
          {t("whatsapp.cloud.send_to_recipients", { count: users.length })}
        </Button>
      </div>
    </div>
  );
}

// ─── By User IDs Tab ──────────────────────────────────────────────────────────

function ByUserIdsTab({ waAccountId }: { waAccountId: string }) {
  const { t } = useLanguage();
  const { getUsers, sendByUserIds, isLoading, bulkProgress } = useWhatsAppCloud();
  const [mode, setMode] = useState<"user_ids" | "phone_numbers">("phone_numbers");
  const [ids, setIds] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [text, setText] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [users, setUsers] = useState<WAUser[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WASendBulkResult | null>(null);

  const load = async (pageNum: number = 1) => {
    setError(null);
    try {
      const params: Record<string, string | number | undefined> = { type: "by_user_ids" as const, page: pageNum, page_size: pageSize };
      if (ids.trim()) params.user_ids = ids;
      if (tenantId.trim()) params.tenant_id = tenantId;
      const res = await getUsers(params as Parameters<typeof getUsers>[0], waAccountId || undefined);
      setUsers(res.users); setCount(res.count); setPage(pageNum);
      if (res.total !== undefined) { setTotalCount(res.total); setHasNext(res.has_next || false); setHasPrevious(res.has_previous || false); }
    } catch (e) { setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_failed")); }
  };

  const send = async () => {
    setError(null); setResult(null);
    try {
      const list = ids.split(/[\n,]+/).map((s) => s.trim()).filter(Boolean);
      const payload = mode === "user_ids" ? { text, user_ids: list } : { text, phone_numbers: list };
      const data = await sendByUserIds(payload, waAccountId || undefined);
      setResult(data);
    } catch (e) { setError(bulkJobNoticeText(e, t) ?? (e instanceof Error ? e.message : t("whatsapp.cloud.errors.send_failed"))); }
  };

  useEffect(() => { setPage(1); setTotalCount(null); setUsers([]); }, [ids, mode, tenantId]);

  return (
    <div className="space-y-4 p-1">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.input_mode")}</Label>
          <Select value={mode} onValueChange={(v) => setMode(v as "user_ids" | "phone_numbers")}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="phone_numbers">{t("whatsapp.cloud.phone_numbers")}</SelectItem>
              <SelectItem value="user_ids">{t("whatsapp.cloud.contact_uuids")}</SelectItem>
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.tenant_id")}</Label>
          <Input type="text" placeholder={t("whatsapp.cloud.uuid_optional")} value={tenantId} onChange={(e) => setTenantId(e.target.value)} className="h-9 text-sm border-border" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.per_page_label")}</Label>
          <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
              <SelectItem value="200">200</SelectItem>
              <SelectItem value="500">500</SelectItem>
              <SelectItem value="1000">1000</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground">
            {mode === "phone_numbers" ? t("whatsapp.cloud.phone_numbers") : t("whatsapp.cloud.contact_uuids")}
          </Label>
          {ids.split(/[\n,]+/).filter(s => s.trim()).length > 0 && (
            <Badge variant="secondary" className="text-[11px] px-2 py-0.5 bg-blue-50 text-blue-700 border border-blue-200 dark:bg-blue-950/30 dark:text-blue-300">
              {t("whatsapp.cloud.items_count", { count: ids.split(/[\n,]+/).filter(s => s.trim()).length })}
            </Badge>
          )}
        </div>
        <Textarea
          placeholder={mode === "phone_numbers" ? "+255712345678\n+255799000111" : t("pg.WhatsAppCloud.0829")}
          value={ids} onChange={(e) => setIds(e.target.value)} rows={4}
          className="font-mono text-xs resize-none border-border bg-gray-50 dark:bg-gray-900"
        />
        <p className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.one_per_line_or_comma")}</p>
      </div>

      {error && <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{error}</AlertDescription></Alert>}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => load(1)} disabled={isLoading} variant="outline" className="gap-2 h-9">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {t("whatsapp.cloud.load_contacts")}
        </Button>
        {totalCount !== null && <span className="text-xs text-muted-foreground">{t("whatsapp.cloud.contacts_found", { count: totalCount })}</span>}
      </div>

      {users.length > 0 && (
        <>
          <TableWrap>
            <table className="w-full table-fixed">
              <TableHead>
                {mode === "phone_numbers" ? <><Th>{t("whatsapp.cloud.table.phone")}</Th><Th className="hidden sm:table-cell">{t("whatsapp.cloud.table.name")}</Th></> : <><Th>{t("whatsapp.cloud.table.name")}</Th><Th className="hidden sm:table-cell">{t("whatsapp.cloud.table.phone")}</Th></>}
                <Th>{t("status")}</Th>
                <Th className="hidden lg:table-cell">{t("tags")}</Th>
              </TableHead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    {mode === "phone_numbers" ? (
                      <><Td className="font-mono text-[10px] sm:text-[11px] max-w-[110px] truncate">{u.phone_number}</Td><Td className="hidden sm:table-cell truncate max-w-[120px]">{u.name || "—"}</Td></>
                    ) : (
                      <><Td className="truncate max-w-[120px]">{u.name || "—"}</Td><Td className="font-mono text-[11px] hidden sm:table-cell">{u.phone_number}</Td></>
                    )}
                    <Td>
                      <Badge variant="secondary" className={`text-[11px] px-1.5 py-0 ${u.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                        {u.is_active ? t("status.active") : t("whatsapp.cloud.inactive")}
                      </Badge>
                    </Td>
                    <Td className="hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1">{u.tags?.map((tag, i) => <Badge key={i} variant="outline" className="text-[11px] px-1.5 py-0">{tag}</Badge>)}</div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <Pagination page={page} total={totalCount} pageSize={pageSize} hasNext={hasNext} hasPrevious={hasPrevious} loading={isLoading} count={count} onPrev={() => load(page - 1)} onNext={() => load(page + 1)} />
        </>
      )}

      <div className="border-t border-border pt-4 space-y-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.message_label")}</Label>
            <span className="text-[11px] text-muted-foreground tabular-nums">{t("whatsapp.cloud.chars_count", { count: text.length })}</span>
          </div>
          <Textarea placeholder={t("whatsapp.cloud.your_message_placeholder")} value={text} onChange={(e) => setText(e.target.value)} rows={3} className="text-sm resize-none border-border" />
        </div>
        <BulkJobProgressNote progress={bulkProgress} />
        <BulkResultBanner result={result} />
        <Button onClick={send} disabled={isLoading || !ids.trim() || !text.trim()} className="gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Hash className="w-4 h-4" />}
          {t("whatsapp.cloud.send_to_recipients", { count: ids.split(/[\n,]+/).filter(s => s.trim()).length || 0 })}
        </Button>
      </div>
    </div>
  );
}

// ─── By Date Range Tab ────────────────────────────────────────────────────────

function ByDateRangeTab({ waAccountId }: { waAccountId: string }) {
  const { t } = useLanguage();
  const { getUsers, sendByDateRange, isLoading, bulkProgress } = useWhatsAppCloud();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [tenantId, setTenantId] = useState("");
  const [text, setText] = useState("");
  const [delayMs, setDelayMs] = useState(80);
  const [sendMode, setSendMode] = useState<"selected" | "page" | "all">("page");
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [users, setUsers] = useState<WAUser[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<WASendBulkResult | null>(null);

  const load = async (pageNum: number = 1) => {
    setError(null);
    if (!startDate && !endDate) { setError(t("whatsapp.cloud.errors.provide_a_date")); return; }
    try {
      const params: Record<string, string | number | undefined> = { type: "by_date_range", page: pageNum, page_size: pageSize };
      if (startDate) params.start_date = startDate;
      if (endDate) params.end_date = endDate;
      if (tenantId) params.tenant_id = tenantId;
      const res = await getUsers(params as Parameters<typeof getUsers>[0], waAccountId || undefined);
      setUsers(res.users); setCount(res.count); setPage(pageNum);
      if (res.total !== undefined) { setTotalCount(res.total); setHasNext(res.has_next || false); setHasPrevious(res.has_previous || false); }
    } catch (e) { setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_failed")); }
  };

  useEffect(() => { setPage(1); setTotalCount(null); setUsers([]); setChecked(new Set()); }, [startDate, endDate, tenantId]);

  const pagePhones = users.map(u => u.phone_number);
  const allPageChecked = pagePhones.length > 0 && pagePhones.every(p => checked.has(p));
  const somePageChecked = pagePhones.some(p => checked.has(p));

  const toggleOne = (phone: string) => {
    setChecked(prev => {
      const next = new Set(prev);
      next.has(phone) ? next.delete(phone) : next.add(phone);
      return next;
    });
    if (sendMode !== "selected") setSendMode("selected");
  };

  const togglePage = () => {
    setChecked(prev => {
      const next = new Set(prev);
      if (allPageChecked) { pagePhones.forEach(p => next.delete(p)); }
      else { pagePhones.forEach(p => next.add(p)); }
      return next;
    });
    if (sendMode !== "selected") setSendMode("selected");
  };

  const clearChecked = () => { setChecked(new Set()); setSendMode("page"); };

  const sendCount = sendMode === "selected" ? checked.size : sendMode === "page" ? users.length : (totalCount ?? 0);

  return (
    <div className="space-y-4 p-1">
      <div>
        <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.registration_date_range")}</Label>
        <p className="text-[11px] text-muted-foreground mt-0.5">{t("whatsapp.cloud.registration_date_range_hint")}</p>
      </div>

      {/* Filters + Load Contacts in one row */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 items-end">
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">{t("whatsapp.cloud.from")}</Label>
          <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-sm border-border" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground">{t("whatsapp.cloud.to")}</Label>
          <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-sm border-border" />
        </div>
        <div className="space-y-1.5">
          <Label className="text-[11px] font-medium text-muted-foreground opacity-0 select-none">{t("whatsapp.cloud.table.action")}</Label>
          <div className="flex items-center gap-2">
            <Button onClick={() => load(1)} disabled={isLoading || (!startDate && !endDate)} variant="outline" className="gap-2 h-9 w-full sm:w-auto">
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
              {t("whatsapp.cloud.load")}
            </Button>
            {totalCount !== null && <span className="text-[11px] text-muted-foreground whitespace-nowrap">{t("whatsapp.cloud.n_found", { count: totalCount })}</span>}
          </div>
        </div>
        <div className="space-y-1.5 hidden lg:block">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.per_page_label")}</Label>
          <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
              <SelectItem value="200">200</SelectItem>
              <SelectItem value="500">500</SelectItem>
              <SelectItem value="1000">1000</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {error && <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{error}</AlertDescription></Alert>}

      {/* Contact table with checkboxes */}
      {users.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.contacts_label")}</Label>
              {checked.size > 0 && (
                <div className="flex items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#25D366] bg-green-50 dark:bg-green-950/30 border border-green-200 rounded-full px-2 py-0.5">
                    {t("whatsapp.cloud.n_selected", { count: checked.size })}
                  </span>
                  <button onClick={clearChecked} className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground transition-colors">
                    {t("whatsapp.cloud.media.clear")}
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center gap-1.5 lg:hidden">
              <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.per_page")}</span>
              <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
                <SelectTrigger className="h-6 w-14 text-[11px] border-border"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="25">25</SelectItem>
                  <SelectItem value="50">50</SelectItem>
                  <SelectItem value="100">100</SelectItem>
                  <SelectItem value="200">200</SelectItem>
                  <SelectItem value="500">500</SelectItem>
                  <SelectItem value="1000">1000</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <TableWrap>
            <table className="w-full table-fixed">
              <thead className="bg-gray-50 dark:bg-gray-800 border-b border-border">
                <tr>
                  <th className="w-9 px-3 py-2.5">
                    <input
                      type="checkbox"
                      checked={allPageChecked}
                      ref={el => { if (el) el.indeterminate = somePageChecked && !allPageChecked; }}
                      onChange={togglePage}
                      className="w-3.5 h-3.5 rounded accent-[#25D366] cursor-pointer"
                      title={t("pg.WhatsAppCloud.0828")}
                    />
                  </th>
                  <Th>{t("whatsapp.cloud.table.name")}</Th>
                  <Th>{t("whatsapp.cloud.table.phone")}</Th>
                  <Th>{t("status")}</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {users.map((u) => {
                  const isChecked = checked.has(u.phone_number);
                  return (
                    <tr
                      key={u.user_id}
                      onClick={() => toggleOne(u.phone_number)}
                      className={`cursor-pointer transition-colors ${isChecked ? "bg-green-50 dark:bg-green-950/20 hover:bg-green-100 dark:hover:bg-green-950/30" : "hover:bg-gray-50 dark:hover:bg-gray-800/50"}`}
                    >
                      <td className="w-9 px-3 py-2 overflow-hidden">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleOne(u.phone_number)}
                          onClick={e => e.stopPropagation()}
                          className="w-3.5 h-3.5 rounded accent-[#25D366] cursor-pointer"
                        />
                      </td>
                      <Td className={`truncate max-w-[90px] sm:max-w-[150px] ${isChecked ? "font-medium" : ""}`}>{u.name || "—"}</Td>
                      <Td className="font-mono text-[10px] sm:text-[11px] max-w-[110px] truncate">{u.phone_number}</Td>
                      <Td>
                        <Badge variant="secondary" className={`text-[10px] px-1.5 py-0 ${u.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                          {u.is_active ? t("status.active") : t("whatsapp.cloud.inactive")}
                        </Badge>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TableWrap>

          <Pagination page={page} total={totalCount} pageSize={pageSize} hasNext={hasNext} hasPrevious={hasPrevious} loading={isLoading} count={count} onPrev={() => load(page - 1)} onNext={() => load(page + 1)} />
        </div>
      )}

      {/* Message */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.message_label")}</Label>
          <span className="text-[11px] text-muted-foreground tabular-nums">{t("whatsapp.cloud.chars_count", { count: text.length })}</span>
        </div>
        <Textarea placeholder={t("whatsapp.cloud.date_range_message_placeholder")} value={text} onChange={(e) => setText(e.target.value)} rows={3} className="text-sm resize-none border-border" />
      </div>

      {/* Delay + Send mode */}
      <div className="flex flex-wrap items-end gap-4">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.delay_ms")}</Label>
          <div className="flex items-center gap-2">
            <Input type="number" min={0} max={2000} value={delayMs} onChange={(e) => setDelayMs(Number(e.target.value))} className="w-20 h-9 text-sm border-border" />
            <span className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.default_80")}</span>
          </div>
        </div>
        {users.length > 0 && (
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.send_to")}</Label>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="radio" name="sendModeDate" value="selected" checked={sendMode === "selected"} onChange={() => setSendMode("selected")} className="w-3.5 h-3.5 accent-[#25D366]" />
                <span>{t("whatsapp.cloud.selected")}</span>
                {checked.size > 0 && (
                  <span className="inline-flex items-center justify-center h-4 min-w-[16px] px-1 rounded-full bg-[#25D366] text-white text-[10px] font-bold leading-none">
                    {checked.size}
                  </span>
                )}
              </label>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="radio" name="sendModeDate" value="page" checked={sendMode === "page"} onChange={() => setSendMode("page")} className="w-3.5 h-3.5 accent-[#25D366]" />
                {t("whatsapp.cloud.page_count", { count: users.length })}
              </label>
              <label className="flex items-center gap-1.5 text-xs cursor-pointer">
                <input type="radio" name="sendModeDate" value="all" checked={sendMode === "all"} onChange={() => setSendMode("all")} className="w-3.5 h-3.5 accent-[#25D366]" />
                {t("whatsapp.cloud.all_count", { count: totalCount ?? 0 })}
              </label>
            </div>
          </div>
        )}
      </div>

      <BulkJobProgressNote progress={bulkProgress} />
      <BulkResultBanner result={result} />

      <Button
        onClick={async () => {
          setError(null); setResult(null);
          if (!startDate && !endDate) { setError(t("whatsapp.cloud.errors.provide_a_date")); return; }
          if (sendMode === "selected" && checked.size === 0) { setError(t("whatsapp.cloud.errors.no_contacts_selected")); return; }
          try {
            const data = await sendByDateRange({
              start_date: startDate || undefined,
              end_date: endDate || undefined,
              text,
              delay_ms: delayMs,
              ...(sendMode === "selected" ? { phone_numbers: [...checked] } : {}),
            }, waAccountId || undefined);
            setResult(data);
          } catch (e) { setError(bulkJobNoticeText(e, t) ?? (e instanceof Error ? e.message : t("whatsapp.cloud.errors.send_failed"))); }
        }}
        disabled={isLoading || sendCount === 0 || !text.trim() || (!startDate && !endDate)}
        className="gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white"
      >
        {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        {t("whatsapp.cloud.send_to_contacts", { count: sendCount })}
      </Button>
    </div>
  );
}

// ─── Audience Inspector ───────────────────────────────────────────────────────

function AudienceTab({ waAccountId }: { waAccountId: string }) {
  const { t } = useLanguage();
  const { getUsers, isLoading } = useWhatsAppCloud();
  const [queryType, setQueryType] = useState<"all" | "by_category" | "by_user_ids" | "by_date_range">("all");
  const [category, setCategory] = useState("active subscribers");
  const [userIds, setUserIds] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [days, setDays] = useState(15);
  const [tenantId, setTenantId] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [users, setUsers] = useState<WAUser[]>([]);
  const [totalCount, setTotalCount] = useState<number | null>(null);
  const [hasNext, setHasNext] = useState(false);
  const [hasPrevious, setHasPrevious] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (pageNum: number = 1) => {
    setError(null);
    try {
      const params: Record<string, string | number | undefined> = { type: queryType, page: pageNum, page_size: pageSize };
      if (queryType === "by_category") { params.category = category; if (category === "inactive paid users") params.days = days; }
      if (queryType === "by_user_ids") params.user_ids = userIds;
      if (queryType === "by_date_range") { params.start_date = startDate; params.end_date = endDate; }
      if (tenantId.trim()) params.tenant_id = tenantId;
      const res = await getUsers(params as Parameters<typeof getUsers>[0], waAccountId || undefined);
      setUsers(res.users); setCount(res.count); setPage(pageNum);
      if (res.total !== undefined) { setTotalCount(res.total); setHasNext(res.has_next || false); setHasPrevious(res.has_previous || false); }
    } catch (e) { setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_failed")); }
  };

  useEffect(() => { setPage(1); setTotalCount(null); setUsers([]); }, [queryType, category, userIds, startDate, endDate, days, tenantId]);

  return (
    <div className="space-y-4 p-1">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.filter")}</Label>
          <Select value={queryType} onValueChange={(v) => setQueryType(v as typeof queryType)}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("whatsapp.cloud.all_contacts")}</SelectItem>
              <SelectItem value="by_category">{t("whatsapp.cloud.by_segment")}</SelectItem>
              <SelectItem value="by_user_ids">{t("whatsapp.cloud.by_contact_uuids")}</SelectItem>
              <SelectItem value="by_date_range">{t("whatsapp.cloud.by_date_range")}</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {queryType === "by_category" && (
          <div className="space-y-1.5">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.segment")}</Label>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="active subscribers">{t("whatsapp.cloud.segment_active")}</SelectItem>
                <SelectItem value="expiring soon">{t("whatsapp.cloud.segment_expiring")}</SelectItem>
                <SelectItem value="inactive paid users">{t("whatsapp.cloud.segment_inactive")}</SelectItem>
              </SelectContent>
            </Select>
          </div>
        )}

        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.per_page_label")}</Label>
          <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
            <SelectTrigger className="h-9 text-sm border-border"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="25">25</SelectItem>
              <SelectItem value="50">50</SelectItem>
              <SelectItem value="100">100</SelectItem>
              <SelectItem value="200">200</SelectItem>
              <SelectItem value="500">500</SelectItem>
              <SelectItem value="1000">1000</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {queryType === "by_category" && category === "inactive paid users" && (
        <div className="flex items-center gap-2">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.inactivity_days")}</Label>
          <Input type="number" min={1} value={days} onChange={(e) => setDays(Number(e.target.value))} className="w-20 h-9 text-sm border-border" />
        </div>
      )}

      {queryType === "by_user_ids" && (
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.contact_uuids")}</Label>
          <Input placeholder={t("pg.WhatsAppCloud.0830")} value={userIds} onChange={(e) => setUserIds(e.target.value)} className="h-9 text-sm border-border" />
          <p className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.comma_separated")}</p>
        </div>
      )}

      {queryType === "by_date_range" && (
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium text-muted-foreground">{t("whatsapp.cloud.from")}</Label>
            <Input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className="h-9 text-sm border-border" />
          </div>
          <div className="space-y-1.5">
            <Label className="text-[11px] font-medium text-muted-foreground">{t("whatsapp.cloud.to")}</Label>
            <Input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className="h-9 text-sm border-border" />
          </div>
        </div>
      )}

      {error && <Alert variant="destructive" className="py-2"><AlertCircle className="h-3.5 w-3.5" /><AlertDescription className="text-xs">{error}</AlertDescription></Alert>}

      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={() => load(1)} disabled={isLoading} variant="outline" className="gap-2 h-9">
          {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          {t("whatsapp.cloud.load_audience")}
        </Button>
        {totalCount !== null && <span className="text-xs text-muted-foreground">{t("whatsapp.cloud.contacts_count", { count: totalCount })}</span>}
      </div>

      {users.length > 0 && (
        <>
          <TableWrap>
            <table className="w-full table-fixed">
              <TableHead>
                <Th>{t("whatsapp.cloud.table.name")}</Th>
                <Th>{t("whatsapp.cloud.table.phone")}</Th>
                <Th>{t("status")}</Th>
                <Th className="hidden lg:table-cell">{t("tags")}</Th>
              </TableHead>
              <tbody className="divide-y divide-border">
                {users.map((u) => (
                  <tr key={u.user_id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                    <Td className="truncate max-w-[120px]">{u.name || "—"}</Td>
                    <Td className="font-mono text-[10px] sm:text-[11px] max-w-[110px] truncate">{u.phone_number}</Td>
                    <Td>
                      <Badge variant="secondary" className={`text-[11px] px-1.5 py-0 ${u.is_active ? "bg-green-100 text-green-700" : "bg-gray-100 text-gray-500"}`}>
                        {u.is_active ? t("status.active") : t("whatsapp.cloud.inactive")}
                      </Badge>
                    </Td>
                    <Td className="hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1">{u.tags.map((tag, i) => <Badge key={i} variant="outline" className="text-[11px] px-1.5 py-0">{tag}</Badge>)}</div>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <Pagination page={page} total={totalCount} pageSize={pageSize} hasNext={hasNext} hasPrevious={hasPrevious} loading={isLoading} count={count} onPrev={() => load(page - 1)} onNext={() => load(page + 1)} />
        </>
      )}
    </div>
  );
}

// ─── Templates Tab ────────────────────────────────────────────────────────────

function TemplatesTab({ waAccountId }: { waAccountId: string }) {
  // Two Meta-backed views live under this tab:
  //   • "approved" — Meta-APPROVED templates synced live from the WhatsApp
  //     Business API, sent via the Cloud API with resolved {{1}},{{2}} params.
  //   • "submitted" — every template submitted to Meta, with its approval
  //     status (PENDING / APPROVED / REJECTED) — the "wait for approval" view.
  type TemplateMode = "approved" | "submitted";
  // `?tmode=submitted` deep-links here (e.g. right after a Submit to Meta).
  const [tmplParams] = useSearchParams();
  const initialMode: TemplateMode =
    tmplParams.get("tmode") === "submitted" ? "submitted" : "approved";
  const [templateMode, setTemplateMode] = useState<TemplateMode>(initialMode);
  const { t } = useLanguage();

  const navigate = useNavigate();

  return (
    <div className="space-y-4 p-1">
      {/* Always-visible primary action: build a template and submit it to Meta.
          Lives above the sub-tabs so it's reachable from every mode. */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.templates_title")}
          </Label>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            {t("whatsapp.cloud.templates_subtitle")}
          </p>
        </div>
        <Button
          onClick={() => navigate("/whatsapp/templates/new")}
          className="h-9 gap-1.5 bg-[#25D366] hover:bg-[#1ebe5d] text-white shadow-sm"
          title={t("pg.WhatsAppCloud.0831")}
        >
          <Plus className="w-4 h-4" strokeWidth={2.4} />
          {t("whatsapp.cloud.create_template")}
        </Button>
      </div>

      {/* Sub-mode toggle: Meta-approved sender vs local template manager */}
      <div
        role="tablist"
        aria-label={t("pg.WhatsAppCloud.0832")}
        className="grid grid-cols-2 gap-1 p-1 bg-foreground/[0.06] dark:bg-foreground/[0.08] rounded-xl"
      >
        {[
          { key: "approved" as const, label: t("whatsapp.cloud.approved_meta") },
          { key: "submitted" as const, label: t("whatsapp.cloud.submitted") },
        ].map(({ key, label }) => {
          const active = templateMode === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTemplateMode(key)}
              className={[
                "h-9 rounded-lg text-[12.5px] font-bold tracking-tight transition-all duration-200",
                active
                  ? "bg-amber-500 text-white shadow-[0_2px_8px_rgba(245,158,11,0.35)]"
                  : "text-foreground/70 active:bg-foreground/[0.04]",
              ].join(" ")}
            >
              {label}
            </button>
          );
        })}
      </div>

      {templateMode === "submitted" ? (
        <MetaTemplateStatus waAccountId={waAccountId} />
      ) : (
        <MetaTemplateMessenger waAccountId={waAccountId} />
      )}
    </div>
  );
}

// ─── Meta-side template browser (collapsed by default) ────────────────────────
// Lets advanced users see what's pre-approved on their WABA so they can copy
// body text into a local template.

// Meta uses positional {{1}}, {{2}} placeholders; the local template API only
// accepts named ones. Convert positional → {{var1}}, {{var2}} so an imported
// body validates server-side.
const convertMetaBodyToLocal = (body: string): string =>
  body.replace(/{{\s*(\d+)\s*}}/g, "{{var$1}}");

interface MetaTemplateBrowserProps {
  waAccountId: string;
  /** Custom header label — defaults to the advanced collapsed view */
  headerLabel?: string;
  /** Open by default (e.g. when used in send mode) */
  defaultOpen?: boolean;
  /** If provided, each row shows a "Use" button that calls this after import. */
  onUse?: (localTemplate: LocalTemplate) => void;
}

function MetaTemplateBrowser({
  waAccountId,
  headerLabel,
  defaultOpen = false,
  onUse,
}: MetaTemplateBrowserProps) {
  const { t } = useLanguage();
  const { getMessageTemplates, isLoading } = useWhatsAppCloud();
  const { toast } = useToast();
  const resolvedHeaderLabel = headerLabel ?? t("whatsapp.cloud.browse_meta_templates");
  const [open, setOpen] = useState(defaultOpen);
  const [items, setItems] = useState<WAMessageTemplate[]>([]);
  const [statusFilter, setStatusFilter] = useState<string>("APPROVED");
  const [error, setError] = useState<string | null>(null);
  const [usingId, setUsingId] = useState<string | null>(null);
  const loadedRef = useRef(false);

  const load = async () => {
    setError(null);
    try {
      const res = await getMessageTemplates(waAccountId || undefined, {
        status: statusFilter !== "all" ? statusFilter : undefined,
        limit: 25,
      });
      setItems(res.data?.graph?.data ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_meta_templates_failed"));
    }
  };

  useEffect(() => {
    if (!open || loadedRef.current) return;
    loadedRef.current = true;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const importAndUse = async (tpl: WAMessageTemplate) => {
    if (!onUse) return;
    const body =
      (tpl.components?.find((c) => c.type === "BODY") as { text?: string } | undefined)?.text ?? "";
    if (!body) {
      toast({ title: t("whatsapp.cloud.no_body_text"), description: t("whatsapp.cloud.no_body_text_desc"), variant: "destructive" });
      return;
    }
    setUsingId(tpl.id);
    try {
      const res = await apiClient.createTemplate({
        name: tpl.name,
        channel: "whatsapp",
        language: (tpl.language as "en" | "sw") || "en",
        category: (tpl.category as string)?.toLowerCase() || "general",
        body_text: convertMetaBodyToLocal(body),
        description: `Imported from Meta template "${tpl.name}" (${tpl.language || "—"})`,
      });
      if (!res.success || !res.data) {
        throw new Error(res.error || res.message || t("whatsapp.cloud.errors.import_template_failed"));
      }
      toast({ title: t("whatsapp.cloud.template_imported"), description: res.data.name });
      onUse(res.data);
    } catch (e) {
      // Server may reject duplicate names — surface the message so the user can rename
      toast({
        title: t("whatsapp.cloud.import_failed_title"),
        description: e instanceof Error ? e.message : t("whatsapp.cloud.errors.import_failed"),
        variant: "destructive",
      });
    } finally {
      setUsingId(null);
    }
  };

  return (
    <div className="rounded-xl border border-border/60 bg-muted/20 dark:bg-muted/10">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-center justify-between px-3 py-2.5 text-[12px] font-semibold"
      >
        <span className="flex items-center gap-1.5 text-foreground/80">
          <FileText className="w-3.5 h-3.5" />
          {resolvedHeaderLabel}
        </span>
        {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
      </button>

      {open && (
        <div className="px-3 pb-3 pt-1 space-y-3 border-t border-border/40">
          <div className="flex flex-wrap items-end gap-2">
            <div className="space-y-1">
              <Label className="text-[10.5px] font-bold text-foreground/55">{t("status")}</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger className="h-8 text-[12px] w-36 border-border"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("whatsapp.cloud.all")}</SelectItem>
                  <SelectItem value="APPROVED">{t("approved")}</SelectItem>
                  <SelectItem value="PENDING">{t("pending")}</SelectItem>
                  <SelectItem value="REJECTED">{t("rejected")}</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={load} disabled={isLoading} variant="outline" size="sm" className="h-8 text-[12px]">
              {isLoading ? <Loader2 className="w-3 h-3 animate-spin mr-1" /> : <RefreshCw className="w-3 h-3 mr-1" />}
              {t("whatsapp.cloud.reload")}
            </Button>
          </div>

          {error && (
            <Alert variant="destructive" className="py-2">
              <AlertCircle className="h-3.5 w-3.5" />
              <AlertDescription className="text-xs">{error}</AlertDescription>
            </Alert>
          )}

          {items.length > 0 ? (
            <div className="space-y-1.5">
              {items.map((tpl) => (
                <div
                  key={`${tpl.id}-${tpl.language}`}
                  className="rounded-lg border border-border/60 bg-card p-2.5 text-[12px] flex items-center justify-between gap-2 flex-wrap"
                >
                  <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                    <span className="font-mono font-semibold truncate">{tpl.name}</span>
                    <Badge variant="secondary" className="text-[10px]">{tpl.language || "—"}</Badge>
                    <Badge variant="secondary" className="text-[10px]">{tpl.status}</Badge>
                    <Badge variant="secondary" className="text-[10px]">{tpl.category || "—"}</Badge>
                  </div>
                  {onUse && tpl.status === "APPROVED" && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-[11px]"
                      disabled={usingId === tpl.id}
                      onClick={() => importAndUse(tpl)}
                    >
                      {usingId === tpl.id ? (
                        <>
                          <Loader2 className="w-3 h-3 mr-1 animate-spin" />
                          {t("whatsapp.cloud.importing")}
                        </>
                      ) : (
                        <>
                          <Plus className="w-3 h-3 mr-1" />
                          {t("whatsapp.cloud.use_template")}
                        </>
                      )}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          ) : (
            !isLoading && (
              <p className="text-[11px] text-muted-foreground text-center py-4">
                {t("whatsapp.cloud.no_meta_templates_for_status")}
              </p>
            )
          )}
        </div>
      )}
    </div>
  );
}

// ─── Poll Results Tab ────────────────────────────────────────────────────────

function PollResultsTab() {
  const { t } = useLanguage();
  const { getPollResults, getPollResultsByName, listPolls, deletePoll, isLoading } =
    useWhatsAppCloud();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  // Show-all mode by default — most RSVP lists fit in one page (cap 50k).
  // Toggle off to fall back to paginated mode with `pageSize` rows per page.
  const [showAll, setShowAll] = useState(true);
  const [pageSize] = useState(10000);
  const [optionFilter, setOptionFilter] = useState("");
  const [data, setData] = useState<WAPollResultsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [createOpen, setCreateOpen] = useState(false);

  // ── Your polls list ────────────────────────────────────────────────────────
  const [polls, setPolls] = useState<WAPollListItem[]>([]);
  const [pollsLoading, setPollsLoading] = useState(false);
  const [pollsError, setPollsError] = useState<string | null>(null);
  // The poll the user has selected (drives the row-level highlight + spinner).
  const [activePollId, setActivePollId] = useState<string | null>(null);
  // True only while the *currently selected* poll's results are in flight — keeps
  // the row spinner independent of the shared `isLoading` (which also reacts to
  // list refresh, deletes, etc.).
  const [selectedLoading, setSelectedLoading] = useState(false);
  // Race guard: a fast double-click can fire two requests; only the most recent
  // one wins, so stale responses (older `reqId`) are dropped.
  const reqIdRef = useRef(0);

  const refreshPolls = async () => {
    setPollsLoading(true);
    setPollsError(null);
    try {
      const res = await listPolls({ page_size: 50 });
      setPolls(res.results ?? []);
    } catch (e) {
      setPollsError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_polls_failed"));
      setPolls([]);
    } finally {
      setPollsLoading(false);
    }
  };

  useEffect(() => {
    void refreshPolls();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  const isUuid = (s: string) => UUID_RE.test(s.trim());

  const load = async (
    targetPage = 1,
    opts?: { forcePaged?: boolean; queryOverride?: string },
  ) => {
    // queryOverride lets selectPoll skip the React state-commit lag so we don't
    // need a setTimeout(0) trick to read the new title back from state.
    const q = (opts?.queryOverride ?? query).trim();
    if (!q) {
      setError(t("whatsapp.cloud.errors.enter_poll_name_first"));
      return;
    }
    setError(null);
    const reqId = ++reqIdRef.current;
    setSelectedLoading(true);
    try {
      // forcePaged is set by the truncation banner's "Load page N" action so
      // we don't ask for ?all=1 again when we already know it would truncate.
      const useAll = showAll && !opts?.forcePaged;
      const params = useAll
        ? { all: true, option: optionFilter || undefined }
        : { page: targetPage, page_size: pageSize, option: optionFilter || undefined };
      const res = isUuid(q)
        ? await getPollResults(q, params)
        : await getPollResultsByName(q, params);
      // Drop stale responses — a newer poll click already superseded this one.
      if (reqId !== reqIdRef.current) return;
      setData(res);
      setPage(useAll ? 1 : targetPage);
    } catch (e) {
      if (reqId !== reqIdRef.current) return;
      setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_results_failed"));
      setData(null);
    } finally {
      if (reqId === reqIdRef.current) setSelectedLoading(false);
    }
  };

  // Click handler used by the "Your polls" rows. Renders the selected poll's
  // metadata instantly from the list item (so the user sees the title/question
  // flip with no perceived lag) while the results request runs in the background.
  const selectPoll = (p: WAPollListItem) => {
    setActivePollId(p.id);
    setQuery(p.title);
    setError(null);
    setPage(1);
    setData({
      success: true,
      poll: {
        id: p.id,
        title: p.title,
        question: p.question,
        options: p.options,
        is_active: p.is_active,
        created_at: p.created_at,
      },
      summary: { total: 0, counts: {} },
      responses: { page: 1, page_size: 0, total: 0, has_next: false, items: [] },
    });
    void load(1, { queryOverride: p.title });
  };

  const responses = data?.responses;
  const isAllMode = responses?.all_mode ?? false;
  const isTruncated = responses?.truncated ?? false;
  const hasNext = responses?.has_next ?? false;
  const hasPrev = !isAllMode && page > 1;

  return (
    <div className="space-y-4 p-1">
      {/* Create poll banner */}
      <div className="rounded-2xl border border-primary/20 dark:border-primary/30 bg-primary/[0.04] dark:bg-primary/10 px-3.5 py-2.5 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[12.5px] font-semibold text-foreground leading-tight">{t("whatsapp.cloud.need_new_poll")}</p>
          <p className="text-[11px] text-foreground/60 leading-snug mt-0.5">{t("whatsapp.cloud.need_new_poll_hint")}</p>
        </div>
        <Button
          onClick={() => setCreateOpen(true)}
          size="sm"
          className="h-9 px-3 rounded-lg text-[12px] font-semibold gap-1.5 flex-shrink-0"
        >
          <Plus className="w-3.5 h-3.5" strokeWidth={2.4} />
          {t("whatsapp.cloud.create_poll")}
        </Button>
      </div>

      <CreatePollDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        onCreated={(poll) => {
          setQuery(poll.title);
          void refreshPolls();
        }}
      />

      {/* Your polls — click to load results without typing the name. */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.your_polls")}
          </Label>
          <button
            type="button"
            onClick={refreshPolls}
            disabled={pollsLoading}
            className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1 disabled:opacity-50"
          >
            {pollsLoading ? (
              <Loader2 className="w-3 h-3 animate-spin" />
            ) : (
              <RefreshCw className="w-3 h-3" />
            )}
            {t("whatsapp.cloud.refresh")}
          </button>
        </div>

        {pollsError ? (
          <Alert variant="destructive" className="py-2">
            <AlertCircle className="h-3.5 w-3.5" />
            <AlertDescription className="text-xs">{pollsError}</AlertDescription>
          </Alert>
        ) : pollsLoading && polls.length === 0 ? (
          <div className="rounded-xl border border-border bg-card/50 px-3 py-4 text-center text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 mx-auto animate-spin mb-1" />
            {t("whatsapp.cloud.loading_your_polls")}
          </div>
        ) : polls.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
            {t("whatsapp.cloud.no_polls_pre")} <span className="font-semibold text-primary">{t("whatsapp.cloud.create_poll")}</span> {t("whatsapp.cloud.no_polls_above_post")}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card divide-y divide-border max-h-72 overflow-y-auto">
            {polls.map((p) => {
              const selected = activePollId === p.id;
              const loadingHere = selected && selectedLoading;
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 px-3 py-2 transition-colors ${
                    selected ? "bg-primary/[0.06] dark:bg-primary/15" : "hover:bg-muted/40"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectPoll(p)}
                    className="flex-1 min-w-0 text-left"
                  >
                    <div className="flex items-center gap-2">
                      <span className="text-[13px] font-semibold text-foreground truncate">
                        {p.title}
                      </span>
                      <Badge
                        variant={p.is_active ? "default" : "secondary"}
                        className="text-[9.5px] py-0 flex-shrink-0"
                      >
                        {p.is_active ? t("status.active") : t("whatsapp.cloud.closed")}
                      </Badge>
                      {loadingHere && (
                        <Loader2
                          className="w-3 h-3 animate-spin text-primary flex-shrink-0 ml-auto"
                          aria-label={t("pg.WhatsAppCloud.0833")}
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-muted-foreground truncate mt-0.5">
                      {p.question}
                    </p>
                    <div className="flex items-center gap-2 mt-0.5">
                      {p.options.slice(0, 3).map((o) => (
                        <span
                          key={o}
                          className="text-[10px] px-1.5 py-0.5 rounded-full bg-muted text-foreground/70"
                        >
                          {o}
                        </span>
                      ))}
                      {typeof p.response_count === "number" && (
                        <span className="text-[10px] text-muted-foreground tabular-nums ml-auto">
                          {t("whatsapp.cloud.n_responses", { count: p.response_count })}
                        </span>
                      )}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!window.confirm(t("whatsapp.cloud.archive_confirm", { title: p.title }))) return;
                      try {
                        await deletePoll(p.id);
                        await refreshPolls();
                      } catch {
                        // toast handled in hook
                      }
                    }}
                    aria-label={t("pg.WhatsAppCloud.0834", { title: p.title })}
                    className="text-muted-foreground hover:text-destructive flex-shrink-0 p-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Lookup row */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.poll_name_or_id")}</Label>
        <div className="flex flex-wrap gap-2">
          <Input
            placeholder={t("whatsapp.cloud.poll_name_or_id_placeholder")}
            value={query}
            onChange={e => {
              setQuery(e.target.value);
              // Typing diverges from the selected poll row — drop the highlight.
              if (activePollId) setActivePollId(null);
            }}
            onKeyDown={e => e.key === "Enter" && load(1)}
            className="flex-1 min-w-[260px] h-9 text-sm border-border"
          />
          <Input
            placeholder={t("whatsapp.cloud.filter_by_option_placeholder")}
            value={optionFilter}
            onChange={e => setOptionFilter(e.target.value)}
            className="w-52 h-9 text-sm border-border"
          />
          <Button onClick={() => load(1)} disabled={isLoading || !query.trim()} className="gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white">
            {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {t("whatsapp.cloud.load_results")}
          </Button>
        </div>
        <label className="flex items-center gap-2 text-[11px] text-foreground/80 cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={showAll}
            onChange={(e) => setShowAll(e.target.checked)}
            className="h-3.5 w-3.5 accent-primary"
          />
          {t("whatsapp.cloud.show_all_responses")}
        </label>
      </div>

      {error && (
        <Alert variant="destructive" className="py-2">
          <AlertCircle className="h-3.5 w-3.5" />
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      {data && (
        <>
          {/* Poll metadata + counts */}
          <Card>
            <CardContent className="p-4 space-y-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-foreground">{data.poll.title}</h3>
                  <Badge variant={data.poll.is_active ? "default" : "secondary"} className="text-[10px]">
                    {data.poll.is_active ? t("status.active") : t("whatsapp.cloud.closed")}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">{data.poll.question}</p>
              </div>

              {/* Vote bars */}
              <div className="space-y-2 pt-1">
                {data.poll.options.map(option => {
                  const count = data.summary.counts[option] ?? 0;
                  const pct = data.summary.total > 0 ? Math.round((count / data.summary.total) * 100) : 0;
                  return (
                    <div key={option} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">{option}</span>
                        <span className="text-muted-foreground tabular-nums">
                          {count} · {pct}%
                        </span>
                      </div>
                      <div className="h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#25D366] rounded-full transition-all duration-300"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <p className="text-[11px] text-muted-foreground pt-1 border-t border-border">
                {t("whatsapp.cloud.total_responses")} <span className="font-semibold text-foreground">{data.summary.total}</span>
              </p>
            </CardContent>
          </Card>

          {/* Truncation banner — surfaces when ?all=1 hit the server cap. */}
          {isTruncated && (
            <Alert className="py-2 border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
              <AlertCircle className="h-3.5 w-3.5" />
              <AlertDescription className="text-xs flex flex-wrap items-center gap-2">
                <span>
                  {t("whatsapp.cloud.showing_first")}{" "}
                  <span className="font-semibold tabular-nums">
                    {(responses?.max_items ?? responses?.items.length ?? 0).toLocaleString(appLocale())}
                  </span>{" "}
                  {t("whatsapp.cloud.of")}{" "}
                  <span className="font-semibold tabular-nums">
                    {responses?.total.toLocaleString(appLocale())}
                  </span>{" "}
                  {t("whatsapp.cloud.responses_switch_to_paged")}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setShowAll(false);
                    void load(2, { forcePaged: true });
                  }}
                  className="h-7 px-2.5 text-[11px] font-semibold gap-1"
                >
                  {t("whatsapp.cloud.load_page_2")}
                </Button>
              </AlertDescription>
            </Alert>
          )}

          {/* Response list */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.individual_responses")}</Label>
            <TableWrap>
              <table className="w-full table-fixed">
                <TableHead>
                  <Th>{t("whatsapp.cloud.table.name")}</Th>
                  <Th>{t("whatsapp.cloud.table.phone")}</Th>
                  <Th className="hidden sm:table-cell">{t("tags")}</Th>
                  <Th>{t("whatsapp.cloud.table.option")}</Th>
                  <Th className="hidden md:table-cell">{t("whatsapp.cloud.table.when")}</Th>
                </TableHead>
                <tbody className="divide-y divide-border">
                  {data.responses.items.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-center py-6 text-xs text-muted-foreground">
                        {t("whatsapp.cloud.no_responses_yet")}
                      </td>
                    </tr>
                  ) : (
                    data.responses.items.map((r, i) => (
                      <tr key={`${r.phone}-${i}`} className="hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                        <Td className="text-[11px]">
                          {r.name ? (
                            <span className="font-medium text-foreground">{r.name}</span>
                          ) : (
                            <span className="text-muted-foreground/50 italic">—</span>
                          )}
                        </Td>
                        <Td className="font-mono text-[11px]">{r.phone}</Td>
                        <Td className="hidden sm:table-cell">
                          {r.tags && r.tags.length > 0 ? (
                            <div className="flex flex-wrap gap-1">
                              {r.tags.map(tag => (
                                <Badge key={tag} variant="secondary" className="text-[9px] px-1 py-0">{tag}</Badge>
                              ))}
                            </div>
                          ) : (
                            <span className="text-muted-foreground/50 text-[11px]">—</span>
                          )}
                        </Td>
                        <Td><Badge variant="outline" className="text-[10px]">{r.option}</Badge></Td>
                        <Td className="hidden md:table-cell text-muted-foreground text-[11px]">
                          {new Date(r.at).toLocaleString(appLocale())}
                        </Td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </TableWrap>

            {/* In all-mode the table already shows every row (or up to the cap, in which
                case the truncation banner above handles the "load page 2" hand-off), so
                the pager only renders when the request was paginated. */}
            {!isAllMode && (
              <Pagination
                page={page}
                total={data.responses.total}
                pageSize={pageSize}
                hasNext={hasNext}
                hasPrevious={hasPrev}
                loading={isLoading}
                count={data.responses.items.length}
                onPrev={() => load(page - 1, { forcePaged: true })}
                onNext={() => load(page + 1, { forcePaged: true })}
              />
            )}
          </div>
        </>
      )}
    </div>
  );
}

// ─── Bulk Image Send Tab ──────────────────────────────────────────────────────
// Upload N invitation images, match each by phone (preferred) or normalized name,
// then send via WhatsApp Cloud API.

interface BulkImageRow {
  id: string;
  phone: string;
  name: string;
}

function BulkImageSendTab({
  waAccountId,
  prefill = null,
  onPrefillConsumed,
}: {
  waAccountId: string;
  prefill?: { templateName: string } | null;
  onPrefillConsumed?: () => void;
}) {
  const { t } = useLanguage();
  const { createJob, getJob, listJobs, isLoading } = useWhatsAppBulkImageSend();
  // Load the user's address book on mount so we can auto-resolve each uploaded
  // image's filename to a contact (phone first, normalized name fallback —
  // mirroring the backend's matching rules).
  const { contacts: addressBook, isLoading: contactsLoading, fetchContacts } = useContacts();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [files, setFiles] = useState<File[]>([]);
  // Contacts the user explicitly unchecked from the auto-match set — we keep
  // them suppressed so a stray double-tick doesn't override the user's intent
  // when files re-render. (User can re-add manually via the row inputs.)
  const [suppressedIds, setSuppressedIds] = useState<Set<string>>(new Set());
  const [rows, setRows] = useState<BulkImageRow[]>([
    { id: crypto.randomUUID(), phone: "", name: "" },
  ]);
  const [bulkText, setBulkText] = useState("");
  const [caption, setCaption] = useState("Karibu {name}!");
  const [wait, setWait] = useState(true);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [job, setJob] = useState<WABulkImageJobDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<number | null>(null);

  // ── Send mode: plain image + caption, or an approved template (image header) ──
  const { getMessageTemplates } = useWhatsAppCloud();
  // Policy: WhatsApp proactive sends are template-only — plain image+caption is
  // disabled (WHATSAPP_REQUIRE_TEMPLATE), so default to (and stay on) template.
  const [sendMode, setSendMode] = useState<"image" | "template">("template");
  const [tplList, setTplList] = useState<WAMessageTemplate[]>([]);
  const [tplLoading, setTplLoading] = useState(false);
  const [tplError, setTplError] = useState<string | null>(null);
  const [tplName, setTplName] = useState<string>("");
  // Body-variable values for the chosen template, keyed by placeholder token.
  // Defaults to the {name} token so each recipient is personalized server-side.
  const [tplVars, setTplVars] = useState<Record<string, string>>({});

  // Arriving from the Text tab's "Upload one image per receiver" → start in
  // template mode with that template pre-selected, then clear the hand-off so a
  // later manual visit isn't forced back into template mode.
  useEffect(() => {
    if (!prefill?.templateName) return;
    setSendMode("template");
    setTplName(prefill.templateName);
    onPrefillConsumed?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  // Lazy-load approved templates the first time the user switches to template mode.
  useEffect(() => {
    if (sendMode !== "template" || tplList.length > 0 || tplLoading) return;
    let cancelled = false;
    void (async () => {
      setTplLoading(true);
      setTplError(null);
      try {
        const res = await getMessageTemplates(waAccountId || undefined, { limit: 100 });
        if (cancelled) return;
        // Only APPROVED templates with an IMAGE header work for personalized
        // image bulk send — the matched image is injected as that header.
        const imgTpls = (res?.data?.graph?.data ?? []).filter(
          (t) =>
            t.status === "APPROVED" &&
            (t.components ?? []).some((c) => c.type === "HEADER" && c.format === "IMAGE"),
        );
        setTplList(imgTpls);
      } catch (e) {
        if (!cancelled) setTplError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_templates_failed"));
      } finally {
        if (!cancelled) setTplLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sendMode]);

  // Placeholder tokens ({{1}}, {{name}}, …) of the selected template's BODY, in order.
  const selectedTpl = tplList.find((t) => t.name === tplName) || null;
  const bodyTokens: string[] = (() => {
    const body = (selectedTpl?.components ?? []).find((c) => c.type === "BODY");
    const text = body?.text ?? "";
    const re = /{{\s*([^}]+?)\s*}}/g;
    const seen = new Set<string>();
    const out: string[] = [];
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      const tok = m[1].trim();
      if (tok && !seen.has(tok)) {
        seen.add(tok);
        out.push(tok);
      }
    }
    return out;
  })();

  // Map each body token to a preview source so the review shows "Name"/"Phone"
  // chips (filled per recipient) or fixed text — mirroring how the values
  // resolve at send time. Used only for the WhatsApp-style review below.
  const previewParamSources: Record<string, string> = Object.fromEntries(
    bodyTokens.map((tok, i) => {
      const v = tplVars[tok] ?? (i === 0 ? "{name}" : "");
      if (/\{name\}/i.test(v)) return [tok, "name"];
      if (/\{phone\}/i.test(v)) return [tok, "phone"];
      return [tok, v ? `static:${v}` : "name"];
    }),
  );

  // Build the base `components` (BODY only — the image header is injected by the
  // server per contact). Empty when the template has no body variables.
  const buildTemplateComponents = (): unknown[] => {
    if (bodyTokens.length === 0) return [];
    const parameters = bodyTokens.map((tok, i) => {
      const val = tplVars[tok] ?? (i === 0 ? "{name}" : "");
      const p: Record<string, string> = { type: "text", text: val };
      if (!/^\d+$/.test(tok)) p.parameter_name = tok;
      return p;
    });
    return [{ type: "body", parameters }];
  };

  useEffect(() => {
    // Big page so 5 000-name matching is fully client-side.
    void fetchContacts({ page: 1, page_size: 5000 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Your jobs history ──────────────────────────────────────────────────────
  const [jobs, setJobs] = useState<WABulkImageJob[]>([]);
  const [jobsLoading, setJobsLoading] = useState(false);
  const [jobsError, setJobsError] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<WABulkJobStatus | "all">("all");
  // Job currently open in the detail card (drives row highlight + spinner).
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [activeJobLoading, setActiveJobLoading] = useState(false);
  // Race guard for fast row clicks.
  const jobReqRef = useRef(0);

  const refreshJobs = async () => {
    setJobsLoading(true);
    setJobsError(null);
    try {
      const res = await listJobs({
        page_size: 50,
        job_status: statusFilter === "all" ? undefined : statusFilter,
      });
      setJobs(res.items ?? []);
    } catch (e) {
      setJobsError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_jobs_failed"));
      setJobs([]);
    } finally {
      setJobsLoading(false);
    }
  };

  // Reload the history whenever the filter changes (or on mount).
  useEffect(() => {
    void refreshJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const selectJob = async (j: WABulkImageJob) => {
    if (pollRef.current) {
      window.clearInterval(pollRef.current);
      pollRef.current = null;
    }
    setActiveJobId(j.job_id);
    setError(null);
    // Optimistic stub so the detail card flips instantly.
    setJob(j as WABulkImageJobDetail);
    setActiveJobLoading(true);
    const reqId = ++jobReqRef.current;
    try {
      const detail = await getJob(j.job_id, { include_errors: true });
      if (reqId !== jobReqRef.current) return;
      setJob(detail);
      // Re-arm polling if the historical job is still in flight.
      if (detail.job_status !== "completed" && detail.job_status !== "failed") {
        pollJob(detail.job_id);
      }
    } catch {
      // toast handled
    } finally {
      if (reqId === jobReqRef.current) setActiveJobLoading(false);
    }
  };

  // ── Filename → contact auto-matching ───────────────────────────────────────
  // Mirrors the backend's matching rules so the user can see WHO will receive
  // each uploaded image before sending. Shares the exact normalization with the
  // Single send flow via contactImageMatch so the two can never drift apart.
  const normalizeName = normalizeContactName;
  const baseName = stripExtension;

  // O(1) lookups: phone digits → contact id; normalized name → contact id.
  const contactIndex = (() => {
    const byPhone = new Map<string, string>();
    const byName = new Map<string, string>();
    for (const c of addressBook) {
      const digits = c.phone_e164.replace(/\D/g, "");
      if (digits) byPhone.set(digits, c.id);
      const norm = normalizeName(c.name);
      if (norm && !byName.has(norm)) byName.set(norm, c.id);
    }
    return { byPhone, byName };
  })();

  const resolveFile = (
    f: File,
  ): { contactId: string | null; via: "phone" | "name" | null } => {
    const key = baseName(f.name);
    const digits = key.replace(/\D/g, "");
    const looksLikePhone =
      digits.length >= 9 && /^[+\d\s-]+$/.test(key);
    if (looksLikePhone) {
      const id = contactIndex.byPhone.get(digits);
      if (id) return { contactId: id, via: "phone" };
    }
    const id = contactIndex.byName.get(normalizeName(key));
    if (id) return { contactId: id, via: "name" };
    return { contactId: null, via: null };
  };

  // Walk the upload list once: collect matched contact ids (deduped, suppressed
  // ones dropped) plus the list of filenames that couldn't be paired.
  const fileMatches = (() => {
    const matchedIds = new Set<string>();
    const unmatched: string[] = [];
    const byContactFile = new Map<string, File>();
    let viaPhoneCount = 0;
    let viaNameCount = 0;
    for (const f of files) {
      const { contactId, via } = resolveFile(f);
      if (contactId && !suppressedIds.has(contactId)) {
        matchedIds.add(contactId);
        byContactFile.set(contactId, f);
        if (via === "phone") viaPhoneCount += 1;
        else if (via === "name") viaNameCount += 1;
      } else if (!contactId) {
        unmatched.push(f.name);
      }
    }
    return { matchedIds, unmatched, byContactFile, viaPhoneCount, viaNameCount };
  })();

  // Final recipient list = auto-matched contacts (uses backend `name+phone`)
  // ∪ manual rows ∪ paste-bulk lines. Deduped by digits-only phone.
  const contacts: WABulkContact[] = (() => {
    const digits = (p: string) => p.replace(/\D/g, "");
    const seen = new Set<string>();
    const out: WABulkContact[] = [];
    const push = (c: WABulkContact) => {
      const key = digits(c.phone);
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(c);
    };
    for (const c of addressBook) {
      if (fileMatches.matchedIds.has(c.id) && c.phone_e164) {
        push({ phone: c.phone_e164, name: c.name });
      }
    }
    for (const r of rows) {
      const phone = r.phone.trim();
      if (phone) push({ phone, name: r.name.trim() });
    }
    for (const line of bulkText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const m = trimmed.match(/^([+\d][\d\s-]+)\s*[,;\t]?\s*(.*)$/);
      if (!m) continue;
      push({ phone: m[1].replace(/[\s-]/g, ""), name: (m[2] || "").trim() });
    }
    return out;
  })();

  const toggleSuppressContact = (id: string) =>
    setSuppressedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const onPickFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const accepted = Array.from(incoming).filter((f) =>
      /\.(png|jpe?g)$/i.test(f.name),
    );
    setFiles((prev) => [...prev, ...accepted]);
  };

  const updateRow = (id: string, patch: Partial<BulkImageRow>) =>
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const removeRow = (id: string) =>
    setRows((prev) => (prev.length > 1 ? prev.filter((r) => r.id !== id) : prev));

  const addRow = () =>
    setRows((prev) => [
      ...prev,
      { id: crypto.randomUUID(), phone: "", name: "" },
    ]);

  const removeFile = (idx: number) =>
    setFiles((prev) => prev.filter((_, i) => i !== idx));

  const canSubmit =
    files.length > 0 &&
    contacts.length > 0 &&
    !!waAccountId &&
    !isLoading &&
    (sendMode === "image" || !!selectedTpl);

  const reset = () => {
    setFiles([]);
    setRows([{ id: crypto.randomUUID(), phone: "", name: "" }]);
    setBulkText("");
    setJob(null);
    setError(null);
  };

  // Poll job status until terminal.
  const pollJob = (jobId: string) => {
    if (pollRef.current) window.clearInterval(pollRef.current);
    pollRef.current = window.setInterval(async () => {
      try {
        const detail = await getJob(jobId, { include_errors: true });
        setJob(detail);
        if (
          detail.job_status === "completed" ||
          detail.job_status === "failed"
        ) {
          if (pollRef.current) {
            window.clearInterval(pollRef.current);
            pollRef.current = null;
          }
        }
      } catch {
        // toast already shown
      }
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (pollRef.current) window.clearInterval(pollRef.current);
    };
  }, []);

  const submit = async () => {
    setError(null);
    setJob(null);
    setActiveJobId(null);
    try {
      const isTemplate = sendMode === "template";
      const res = await createJob({
        images: files,
        contacts,
        // Caption only applies to plain-image mode.
        caption: isTemplate ? undefined : caption.trim() || undefined,
        whatsapp_account_id: waAccountId || undefined,
        wait,
        idempotency_key: idempotencyKey.trim() || undefined,
        ...(isTemplate && selectedTpl
          ? {
              send_mode: "template" as const,
              template_name: selectedTpl.name,
              language_code: (selectedTpl.language as string) || "en",
              components: buildTemplateComponents(),
            }
          : {}),
      });
      setJob(res);
      setActiveJobId(res.job_id);
      // Surface the new job at the top of the history list.
      void refreshJobs();
      if (res.job_status !== "completed" && res.job_status !== "failed") {
        pollJob(res.job_id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.start_bulk_send_failed"));
    }
  };

  const statusColor: Record<string, string> = {
    pending: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/30",
    running: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30",
    completed: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    failed: "bg-destructive/10 text-destructive border-destructive/30",
  };

  const jobStatusLabel: Record<string, string> = {
    all: t("whatsapp.cloud.job_status.all"),
    pending: t("status.pending"),
    running: t("whatsapp.cloud.job_status.running"),
    completed: t("whatsapp.cloud.job_status.completed"),
    failed: t("status.failed"),
  };

  return (
    // Two-column on desktop: form (left) + live preview (right, sticky) —
    // matching the Single tab. Single column on mobile (preview below).
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_clamp(300px,32%,360px)] lg:gap-5 lg:items-start p-1">
      {/* Left column: the bulk form */}
      <div className="space-y-4 min-w-0">
      {/* Intro */}
      <div className="rounded-2xl border border-primary/20 bg-primary/[0.04] px-3.5 py-2.5">
        <p className="text-[12.5px] font-semibold text-foreground leading-tight">
          {t("whatsapp.cloud.personalized_image_send")}
        </p>
        <p className="text-[11px] text-foreground/65 leading-snug mt-0.5">
          {t("whatsapp.cloud.personalized_image_send_hint")}{" "}
          <span className="font-mono">{t("pg.WhatsAppCloud.0835")}</span>.
        </p>
      </div>

      {/* Your jobs — past bulk-image sends, click any row to load its detail. */}
      <div className="space-y-2">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.your_jobs")}
          </Label>
          <button
            type="button"
            onClick={refreshJobs}
            disabled={jobsLoading}
            className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1 disabled:opacity-50"
          >
            {jobsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            {t("whatsapp.cloud.refresh")}
          </button>
        </div>

        {/* Status filter chips */}
        <div className="flex flex-wrap gap-1.5">
          {(["all", "pending", "running", "completed", "failed"] as const).map((s) => {
            const active = statusFilter === s;
            return (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-semibold uppercase tracking-wide border transition-colors ${
                  active
                    ? "bg-primary text-primary-foreground border-primary"
                    : "bg-card text-foreground/70 border-border hover:bg-muted/50"
                }`}
              >
                {jobStatusLabel[s]}
              </button>
            );
          })}
        </div>

        {jobsError ? (
          <Alert variant="destructive" className="py-2">
            <AlertCircle className="h-3.5 w-3.5" />
            <AlertDescription className="text-xs">{jobsError}</AlertDescription>
          </Alert>
        ) : jobsLoading && jobs.length === 0 ? (
          <div className="rounded-xl border border-border bg-card/50 px-3 py-4 text-center text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 mx-auto animate-spin mb-1" />
            {t("whatsapp.cloud.loading_jobs")}
          </div>
        ) : jobs.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-4 text-center text-xs text-muted-foreground">
            {t("whatsapp.cloud.no_jobs_in_filter")}
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card divide-y divide-border max-h-72 overflow-y-auto">
            {jobs.map((j) => {
              const selected = activeJobId === j.job_id;
              const loadingHere = selected && activeJobLoading;
              return (
                <button
                  key={j.job_id}
                  type="button"
                  onClick={() => void selectJob(j)}
                  className={`w-full text-left flex flex-col gap-1 px-3 py-2 transition-colors ${
                    selected ? "bg-primary/[0.06] dark:bg-primary/15" : "hover:bg-muted/40"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Badge
                      variant="outline"
                      className={`text-[9.5px] font-semibold py-0 ${statusColor[j.job_status] ?? ""}`}
                    >
                      {jobStatusLabel[j.job_status] ?? j.job_status}
                    </Badge>
                    <span className="text-[11px] text-foreground/80 tabular-nums">
                      {t("whatsapp.cloud.n_of_m_sent", { sent: j.sent, total: j.total_contacts })}
                    </span>
                    {j.failed > 0 && (
                      <span className="text-[11px] text-destructive tabular-nums">
                        · {t("whatsapp.cloud.n_failed", { count: j.failed })}
                      </span>
                    )}
                    {(j.error_row_count ?? 0) > 0 && (
                      <span className="text-[11px] text-amber-600 dark:text-amber-400 tabular-nums">
                        · {t("whatsapp.cloud.n_issues", { count: j.error_row_count })}
                      </span>
                    )}
                    {loadingHere && (
                      <Loader2 className="w-3 h-3 animate-spin text-primary ml-auto" />
                    )}
                  </div>
                  {j.caption_preview && (
                    <p className="text-[11px] text-muted-foreground truncate">
                      {j.caption_preview}
                    </p>
                  )}
                  <div className="flex items-center gap-2 text-[10px] text-muted-foreground tabular-nums">
                    <span>{new Date(j.created_at).toLocaleString(appLocale())}</span>
                    {typeof j.image_count === "number" && (
                      <span>· {t("whatsapp.cloud.n_img", { count: j.image_count })}</span>
                    )}
                    {j.idempotency_key && (
                      <span className="font-mono truncate" title={j.idempotency_key}>
                        · {t("whatsapp.cloud.key_label")}: {j.idempotency_key.slice(0, 8)}…
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Image upload */}
      <div className="space-y-2">
        <Label className="text-xs font-semibold text-foreground">
          {t("whatsapp.cloud.images")}
        </Label>
        <div
          className="rounded-xl border-2 border-dashed border-border bg-muted/30 p-4 text-center cursor-pointer hover:bg-muted/50 transition-colors"
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            onPickFiles(e.dataTransfer.files);
          }}
        >
          <Upload className="w-6 h-6 mx-auto text-muted-foreground" strokeWidth={1.8} />
          <p className="text-xs text-foreground mt-1.5 font-medium">
            {t("whatsapp.cloud.drop_files_hint")}
          </p>
          <p className="text-[10.5px] text-muted-foreground mt-0.5">
            {t("whatsapp.cloud.max_files_hint")}
          </p>
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(e) => onPickFiles(e.target.files)}
          />
        </div>

        {files.length > 0 && (
          <div className="rounded-lg border border-border bg-card p-2 space-y-1 max-h-40 overflow-y-auto">
            {files.map((f, i) => (
              <div key={`${f.name}-${i}`} className="flex items-center gap-2 text-xs">
                <ImageIcon className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                <span className="flex-1 truncate font-mono">{f.name}</span>
                <span className="text-muted-foreground tabular-nums flex-shrink-0">
                  {(f.size / 1024).toFixed(0)} {t("pg.WhatsAppCloud.0820")}
                </span>
                <button
                  type="button"
                  onClick={() => removeFile(i)}
                  aria-label={t("pg.SenderNames.0606", { name: f.name })}
                  className="text-muted-foreground hover:text-destructive flex-shrink-0"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
            <p className="text-[10.5px] text-muted-foreground pt-1 border-t border-border/60 flex flex-wrap gap-x-2">
              <span>
                {t("whatsapp.cloud.n_files_selected", { count: files.length })}
              </span>
              <span className="tabular-nums">
                · {t("whatsapp.cloud.total_mb", { size: (files.reduce((s, f) => s + f.size, 0) / (1024 * 1024)).toFixed(1) })}
              </span>
            </p>
          </div>
        )}

        {/* Pre-flight 413 warning — nginx defaults are typically 1 MB or 10 MB.
            Surface at 50 MB so the user can split the batch before they hit it. */}
        {files.length > 0 &&
          files.reduce((s, f) => s + f.size, 0) > 50 * 1024 * 1024 && (
            <Alert className="py-2 border-amber-500/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
              <AlertCircle className="h-3.5 w-3.5" />
              <AlertDescription className="text-xs leading-snug">
                {t("whatsapp.cloud.large_upload_warning_pre")}{" "}
                <span className="font-semibold tabular-nums">
                  {(files.reduce((s, f) => s + f.size, 0) / (1024 * 1024)).toFixed(0)} {t("pg.WhatsAppCloud.0836")}
                </span>
                . {t("whatsapp.cloud.large_upload_warning_post")}
              </AlertDescription>
            </Alert>
          )}
      </div>

      {/* Auto-match summary — only rendered once at least one image is selected. */}
      {files.length > 0 && (
        <div className="space-y-2">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.matched_contacts")}
          </Label>
          {contactsLoading && addressBook.length === 0 ? (
            <div className="rounded-xl border border-border bg-card/50 px-3 py-3 text-center text-xs text-muted-foreground">
              <Loader2 className="w-4 h-4 mx-auto animate-spin mb-1" />
              {t("whatsapp.cloud.loading_contacts_to_match")}
            </div>
          ) : addressBook.length === 0 ? (
            <Alert className="py-2">
              <AlertCircle className="h-3.5 w-3.5" />
              <AlertDescription className="text-xs">
                {t("whatsapp.cloud.no_saved_contacts_pre")}{" "}
                <Link to="/messaging/contacts" className="font-semibold text-primary hover:underline">
                  {t("contacts")}
                </Link>{" "}
                {t("whatsapp.cloud.no_saved_contacts_post")}
              </AlertDescription>
            </Alert>
          ) : (
            <>
              {/* Match counters */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                <Stat label={t("whatsapp.cloud.images")} value={files.length} />
                <Stat
                  label={t("whatsapp.cloud.matched")}
                  value={fileMatches.matchedIds.size}
                  tone={fileMatches.matchedIds.size > 0 ? "success" : undefined}
                />
                <Stat
                  label={t("whatsapp.cloud.unmatched")}
                  value={fileMatches.unmatched.length}
                  tone={fileMatches.unmatched.length > 0 ? "danger" : undefined}
                />
                <Stat label={t("whatsapp.cloud.by_phone")} value={fileMatches.viaPhoneCount} />
              </div>

              {/* Matched contacts list — shows the file that maps to each. */}
              {fileMatches.matchedIds.size > 0 && (
                <div className="rounded-xl border border-border bg-card divide-y divide-border max-h-72 overflow-y-auto">
                  {Array.from(fileMatches.matchedIds).map((id) => {
                    const c = addressBook.find((x) => x.id === id);
                    if (!c) return null;
                    const f = fileMatches.byContactFile.get(id);
                    return (
                      <div
                        key={id}
                        className="flex items-center gap-2 px-3 py-1.5 text-xs"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-muted-foreground flex-shrink-0" />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-foreground truncate">
                            {c.name}
                            <span className="font-mono text-muted-foreground ml-1.5">
                              ({c.phone_e164})
                            </span>
                          </p>
                          {f && (
                            <p className="font-mono text-[10.5px] text-muted-foreground truncate">
                              {f.name}
                            </p>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => toggleSuppressContact(id)}
                          aria-label={t("pg.WhatsAppCloud.0837", { name: c.name })}
                          className="text-muted-foreground hover:text-destructive flex-shrink-0 p-1"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Restore any suppressed-by-the-user contacts so they're not lost. */}
              {suppressedIds.size > 0 && (
                <button
                  type="button"
                  onClick={() => setSuppressedIds(new Set())}
                  className="text-[11px] font-semibold text-primary hover:underline"
                >
                  {t("whatsapp.cloud.restore_removed_matches", { count: suppressedIds.size })}
                </button>
              )}

              {/* Unmatched filenames — collapsible so 5 000 misses don't bury the rest. */}
              {fileMatches.unmatched.length > 0 && (
                <details className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2">
                  <summary className="cursor-pointer text-[11.5px] font-semibold text-amber-900 dark:text-amber-200">
                    {t("whatsapp.cloud.n_files_no_match", { count: fileMatches.unmatched.length })}
                  </summary>
                  <p className="text-[10.5px] text-foreground/70 mt-1 leading-snug">
                    {t("whatsapp.cloud.rename_hint_pre")}{" "}
                    <Link to="/messaging/contacts" className="font-semibold text-primary hover:underline">
                      {t("contacts")}
                    </Link>{" "}
                    {t("whatsapp.cloud.rename_hint_post")}
                  </p>
                  <div className="mt-2 max-h-40 overflow-y-auto space-y-0.5">
                    {fileMatches.unmatched.slice(0, 100).map((n, i) => (
                      <p key={`${n}-${i}`} className="text-[10.5px] font-mono text-foreground/70 truncate">
                        {n}
                      </p>
                    ))}
                    {fileMatches.unmatched.length > 100 && (
                      <p className="text-[10.5px] text-muted-foreground italic">
                        {t("whatsapp.cloud.n_more", { count: fileMatches.unmatched.length - 100 })}
                      </p>
                    )}
                  </div>
                </details>
              )}
            </>
          )}
        </div>
      )}

      {/* Contact rows */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.contacts_count", { count: contacts.length })}
          </Label>
          <button
            type="button"
            onClick={addRow}
            className="text-[11px] font-semibold text-primary hover:underline inline-flex items-center gap-1"
          >
            <Plus className="w-3 h-3" strokeWidth={2.6} /> {t("whatsapp.cloud.add_row")}
          </button>
        </div>

        <div className="space-y-1.5">
          {rows.map((r) => (
            <div key={r.id} className="flex items-center gap-2">
              <Input
                placeholder="+255712345678"
                value={r.phone}
                onChange={(e) => updateRow(r.id, { phone: e.target.value })}
                className="h-8 text-xs font-mono flex-1 min-w-0 border-border"
              />
              <Input
                placeholder={t("whatsapp.cloud.name_optional")}
                value={r.name}
                onChange={(e) => updateRow(r.id, { name: e.target.value })}
                className="h-8 text-xs flex-1 min-w-0 border-border"
              />
              <button
                type="button"
                onClick={() => removeRow(r.id)}
                aria-label={t("pg.WhatsAppCloud.0838")}
                disabled={rows.length <= 1}
                className="text-muted-foreground hover:text-destructive disabled:opacity-30 flex-shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>

        <details className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
          <summary className="cursor-pointer text-foreground/80 font-medium">
            {t("whatsapp.cloud.paste_many_at_once")}
          </summary>
          <p className="text-[11px] text-muted-foreground mt-1.5 leading-snug">
            {t("whatsapp.cloud.one_per_line_example")} <span className="font-mono">{t("pg.WhatsAppCloud.0839")}</span>
          </p>
          <Textarea
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            rows={3}
            className="mt-2 text-xs font-mono resize-none border-border"
            placeholder={t("pg.WhatsAppCloud.0840")}
          />
        </details>
      </div>

      {/* Send mode — template only (plain image + caption is disabled by policy). */}
      <div className="space-y-1.5">
        <Label className="text-xs font-semibold text-foreground">
          {t("whatsapp.cloud.send_as")}
        </Label>
        <div className="inline-flex rounded-xl border bg-muted/40 p-0.5 text-[12px]">
          <span className="px-3 py-1 rounded-lg bg-background shadow-sm font-semibold">
            {t("whatsapp.cloud.approved_template")}
          </span>
        </div>
        <p className="text-[10.5px] text-muted-foreground leading-snug">
          {t("whatsapp.cloud.send_as_hint")}
        </p>
      </div>

      {sendMode === "image" ? (
        /* Caption (image mode only) */
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.caption_optional")}
          </Label>
          <Textarea
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            rows={2}
            maxLength={1024}
            className="text-xs resize-none border-border"
            placeholder={t("pg.WhatsAppCloud.0841")}
          />
          <p className="text-[10.5px] text-muted-foreground">
            {t("whatsapp.cloud.supports_name_token", { count: caption.length })}
          </p>
        </div>
      ) : (
        /* Template picker (template mode) */
        <div className="space-y-1.5">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.template_image_header")}
          </Label>
          {tplLoading ? (
            <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin" /> {t("whatsapp.cloud.loading_approved_templates")}
            </p>
          ) : tplError ? (
            <p className="text-[11px] text-destructive">{tplError}</p>
          ) : tplList.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">
              {t("whatsapp.cloud.no_image_header_templates")}
            </p>
          ) : (
            <>
              <select
                value={tplName}
                onChange={(e) => {
                  setTplName(e.target.value);
                  setTplVars({});
                }}
                className="w-full h-9 rounded-lg border border-border bg-background text-xs px-2"
              >
                <option value="">{t("whatsapp.cloud.select_a_template")}</option>
                {tplList.map((tpl) => (
                  <option key={tpl.id} value={tpl.name}>
                    {tpl.name} ({(tpl.language as string) || t("pg.WhatsAppCloud.0842")})
                  </option>
                ))}
              </select>

              {/* Body-variable inputs — tokens {name}/{phone} personalize per contact. */}
              {selectedTpl && bodyTokens.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <p className="text-[10.5px] text-muted-foreground">
                    {t("whatsapp.cloud.body_variables_hint_pre")} <span className="font-mono">{t("pg.WhatsAppCloud.0835")}</span> {t("whatsapp.cloud.or")}{" "}
                    <span className="font-mono">{t("pg.WhatsAppCloud.0843")}</span> {t("whatsapp.cloud.body_variables_hint_post")}
                  </p>
                  {bodyTokens.map((tok, i) => (
                    <div key={tok} className="flex items-center gap-2">
                      <span className="text-[11px] font-mono text-muted-foreground w-16 flex-shrink-0">
                        {`{{${tok}}}`}
                      </span>
                      <Input
                        value={tplVars[tok] ?? (i === 0 ? "{name}" : "")}
                        onChange={(e) =>
                          setTplVars((prev) => ({ ...prev, [tok]: e.target.value }))
                        }
                        placeholder={i === 0 ? t("pg.WhatsAppCloud.0835") : t("whatsapp.cloud.value_or_name_phone")}
                        className="h-8 text-xs border-border"
                      />
                    </div>
                  ))}
                </div>
              )}
              <p className="text-[10.5px] text-muted-foreground leading-snug">
                {t("whatsapp.cloud.matched_image_becomes_header")}
              </p>
            </>
          )}
        </div>
      )}

      {/* Advanced — idempotency key (collapsed by default). */}
      <details className="rounded-lg border border-border bg-muted/20 px-3 py-2 text-xs">
        <summary className="cursor-pointer text-foreground/80 font-medium">
          {t("whatsapp.cloud.advanced")}
        </summary>
        <div className="mt-2 space-y-1.5">
          <Label className="text-[11px] text-foreground/70">{t("whatsapp.cloud.idempotency_key")}</Label>
          <Input
            value={idempotencyKey}
            onChange={(e) => setIdempotencyKey(e.target.value)}
            placeholder={t("pg.WhatsAppCloud.0844")}
            className="h-8 text-xs font-mono border-border"
            maxLength={120}
          />
          <p className="text-[10.5px] text-muted-foreground leading-snug">
            {t("whatsapp.cloud.idempotency_key_hint")}
          </p>
        </div>
      </details>

      {/* Wait toggle + submit */}
      <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/60">
        <label className="flex items-center gap-2 text-xs text-foreground cursor-pointer select-none">
          <input
            type="checkbox"
            checked={wait}
            onChange={(e) => setWait(e.target.checked)}
            className="h-4 w-4 accent-primary"
          />
          {t("whatsapp.cloud.wait_for_completion")}
        </label>
        <Button
          onClick={submit}
          disabled={!canSubmit}
          className="gap-2 bg-[#25D366] hover:bg-[#1ebe5d] text-white"
        >
          {isLoading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Send className="w-4 h-4" />
          )}
          {t("whatsapp.cloud.send")} {contacts.length > 0 ? `(${contacts.length})` : ""}
        </Button>
      </div>

      {error && (
        <Alert variant="destructive" className="py-2">
          <AlertCircle className="h-3.5 w-3.5" />
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      {/* Job status */}
      {job && (
        <Card>
          <CardContent className="p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.job")}</p>
                <p className="text-xs font-mono text-foreground truncate">{job.job_id}</p>
              </div>
              <Badge
                variant="outline"
                className={`text-[10.5px] font-semibold ${statusColor[job.job_status] ?? ""}`}
              >
                {jobStatusLabel[job.job_status] ?? job.job_status}
              </Badge>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
              <Stat label={t("whatsapp.cloud.contacts_label")} value={job.total_contacts} />
              <Stat label={t("whatsapp.cloud.matched")} value={job.matched} />
              <Stat label={t("whatsapp.cloud.missing_img")} value={job.missing_images} />
              <Stat label={t("whatsapp.cloud.sent")} value={job.sent} tone="success" />
              <Stat label={t("whatsapp.cloud.failed")} value={job.failed} tone={job.failed > 0 ? "danger" : undefined} />
            </div>

            {/* Extended metadata — only render fields the backend actually returned. */}
            {(job.caption_preview ||
              typeof job.image_count === "number" ||
              job.completed_at ||
              job.idempotency_key ||
              job.whatsapp_account_id) && (
              <div className="rounded-lg border border-border bg-muted/20 px-3 py-2 space-y-1 text-[11px]">
                {job.caption_preview && (
                  <div className="flex gap-2">
                    <span className="text-muted-foreground flex-shrink-0">{t("whatsapp.cloud.caption_label")}:</span>
                    <span className="text-foreground truncate">{job.caption_preview}</span>
                  </div>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-muted-foreground tabular-nums">
                  {typeof job.image_count === "number" && (
                    <span>
                      <span className="text-foreground/70">{job.image_count}</span> {t("whatsapp.cloud.images_lower")}
                    </span>
                  )}
                  <span>
                    {t("whatsapp.cloud.created_label")} <span className="text-foreground/70">{new Date(job.created_at).toLocaleString(appLocale())}</span>
                  </span>
                  {job.completed_at && (
                    <span>
                      {t("whatsapp.cloud.finished_label")} <span className="text-foreground/70">{new Date(job.completed_at).toLocaleString(appLocale())}</span>
                    </span>
                  )}
                  {job.whatsapp_account_id && (
                    <span className="font-mono truncate" title={job.whatsapp_account_id}>
                      {t("whatsapp.cloud.acct_label")}: {job.whatsapp_account_id}
                    </span>
                  )}
                  {job.idempotency_key && (
                    <span className="font-mono truncate" title={job.idempotency_key}>
                      {t("whatsapp.cloud.key_label")}: {job.idempotency_key}
                    </span>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  try {
                    const detail = await getJob(job.job_id, { include_errors: true });
                    setJob(detail);
                  } catch {
                    // toast handled
                  }
                }}
                className="h-8 text-xs gap-1.5"
              >
                <RefreshCw className="w-3 h-3" />
                {t("whatsapp.cloud.refresh")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={reset}
                className="h-8 text-xs text-muted-foreground"
              >
                {t("whatsapp.cloud.new_job")}
              </Button>
            </div>

            {job.fatal_error && (
              <Alert variant="destructive" className="py-2">
                <AlertCircle className="h-3.5 w-3.5" />
                <AlertDescription className="text-xs">{job.fatal_error}</AlertDescription>
              </Alert>
            )}

            {job.errors && job.errors.length > 0 && (
              <details className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                <summary className="cursor-pointer text-xs font-semibold text-foreground">
                  {t("whatsapp.cloud.row_errors", { count: job.errors.length })}
                </summary>
                <div className="mt-2 max-h-48 overflow-y-auto space-y-1">
                  {job.errors.map((e, i) => (
                    <div key={i} className="text-[11px] flex flex-wrap gap-1.5">
                      <span className="font-mono text-foreground/70">{e.phone || "—"}</span>
                      {e.name && <span className="text-muted-foreground">({e.name})</span>}
                      <Badge variant="outline" className="text-[10px] py-0">
                        {e.stage}
                      </Badge>
                      {e.detail && <span className="text-muted-foreground">{e.detail}</span>}
                    </div>
                  ))}
                </div>
              </details>
            )}
          </CardContent>
        </Card>
      )}
      </div>

      {/* Right column: live template preview — sticky beside the form on
          desktop, stacks below on mobile (matches Single). */}
      <div className="mt-4 lg:mt-0 lg:sticky lg:top-4">
        <WhatsAppMessagePreview
          template={selectedTpl}
          paramSources={previewParamSources}
          mediaFile={files[0] ?? null}
        />
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "success" | "danger";
}) {
  const color =
    tone === "success"
      ? "text-emerald-700 dark:text-emerald-400"
      : tone === "danger"
      ? "text-destructive"
      : "text-foreground";
  return (
    <div className="rounded-lg border border-border bg-card/50 px-2 py-1.5">
      <p className="text-[10px] text-muted-foreground">
        {label}
      </p>
      <p className={`text-sm font-bold tabular-nums ${color}`}>{value}</p>
    </div>
  );
}

// ─── Bulk Send Combined (Text / Image toggle) ────────────────────────────────
// Hosts both bulk modes under the single "Bulk Send" segmented tab. The two
// underlying tab components are unchanged; this wrapper just picks which one to
// render based on the local Text/Image toggle.

function BulkSendCombined({
  waAccountId,
  prefillRecipients = [],
}: {
  waAccountId: string;
  prefillRecipients?: string[];
}) {
  // Bulk reuses the Single send UI (template select, parameters, image header,
  // live preview) so the two are identical in arrangement. The only difference
  // is the contacts table is multi-select and one "Send to N" action delivers
  // the template to every selected recipient — each with their own matched
  // image and filled-in variables.
  return <SingleSendTab waAccountId={waAccountId} bulk prefillRecipients={prefillRecipients} />;
}

// ─── Template Replies (RSVP) Tab ─────────────────────────────────────────────
// Reads back quick-reply button taps on APPROVED Meta templates — e.g. who tapped
// "Asante Nitashiriki" / "Sitoweza Kushiriki" on an event-invitation template.
// Capture happens server-side in the inbound webhook; this tab just visualises it.

// A tap can only be attributed to a template send that we logged, so we surface
// every reply and let the user narrow by template + button.
function TemplateRepliesTab({ waAccountId }: { waAccountId: string }) {
  const { t } = useLanguage();
  const { getMessageTemplates, getTemplateReplies, isLoading } = useWhatsAppCloud();

  // Approved templates that carry quick-reply buttons — the picker source.
  const [templates, setTemplates] = useState<WAMessageTemplate[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);
  // "" = all templates; otherwise a specific template name.
  const [selectedTemplate, setSelectedTemplate] = useState("");
  // "" = all buttons; otherwise narrow the responder list to one caption.
  const [buttonFilter, setButtonFilter] = useState("");

  const [data, setData] = useState<WATemplateRepliesResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Only APPROVED templates with at least one QUICK_REPLY button can gather RSVPs.
  const hasQuickReply = (t: WAMessageTemplate) =>
    (t.components ?? []).some(
      (c) => c.type === "BUTTONS" && (c.buttons ?? []).some((b) => b.type === "QUICK_REPLY"),
    );

  const loadTemplates = async () => {
    setTemplatesLoading(true);
    try {
      const res = await getMessageTemplates(waAccountId || undefined, {
        status: "APPROVED",
        limit: 200,
      });
      const all = res.data?.graph?.data ?? [];
      // De-dupe by name (a template can exist in several languages) and keep only
      // those with quick-reply buttons.
      const seen = new Set<string>();
      const rsvp = all.filter((t) => {
        if (t.status !== "APPROVED" || !hasQuickReply(t) || seen.has(t.name)) return false;
        seen.add(t.name);
        return true;
      });
      setTemplates(rsvp);
    } catch {
      // Non-fatal: the picker just won't have named shortcuts. Replies still load.
      setTemplates([]);
    } finally {
      setTemplatesLoading(false);
    }
  };

  const load = async () => {
    setError(null);
    try {
      const res = await getTemplateReplies({
        all: true,
        template_name: selectedTemplate || undefined,
        button: buttonFilter || undefined,
      });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("whatsapp.cloud.errors.load_replies_failed"));
      setData(null);
    }
  };

  // Initial load: templates (for the picker) + replies (all templates).
  useEffect(() => {
    void loadTemplates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Reload replies whenever the template or button filter changes.
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedTemplate, buttonFilter]);

  const counts = data?.counts ?? {};
  const buttons = Object.keys(counts).sort((a, b) => (counts[b] ?? 0) - (counts[a] ?? 0));
  const items = data?.responses.items ?? [];
  const truncated = data?.responses.truncated ?? false;

  // Export the currently-shown responders as CSV (Excel-friendly).
  const exportCsv = () => {
    if (!items.length) return;
    const header = [
      t("whatsapp.cloud.table.name"),
      t("whatsapp.cloud.table.phone"),
      t("whatsapp.cloud.table.email"),
      t("whatsapp.cloud.button_label"),
      t("whatsapp.cloud.template_label"),
      t("whatsapp.cloud.responded_at"),
    ];
    const esc = (v: string) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = items.map((it) => [
      it.name ?? "",
      it.phone ?? "",
      it.email ?? "",
      it.button ?? "",
      it.template_name ?? "",
      it.at ?? "",
    ]);
    const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `template-replies-${selectedTemplate || "all"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const fmtTime = (iso: string | null) => {
    if (!iso) return "—";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(appLocale());
  };

  return (
    <div className="space-y-4 p-1">
      {/* Intro banner */}
      <div className="rounded-2xl border border-teal-500/20 dark:border-teal-500/30 bg-teal-500/[0.04] dark:bg-teal-500/10 px-3.5 py-2.5">
        <p className="text-[12.5px] font-semibold text-foreground leading-tight">{t("whatsapp.cloud.invitation_replies_title")}</p>
        <p className="text-[11px] text-foreground/60 leading-snug mt-0.5">
          {t("whatsapp.cloud.invitation_replies_hint")}
        </p>
      </div>

      {/* Template picker + actions */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.template_label")}
          </Label>
          <button
            type="button"
            onClick={() => void load()}
            disabled={isLoading}
            className="text-[11px] font-semibold text-teal-600 dark:text-teal-400 hover:underline inline-flex items-center gap-1 disabled:opacity-50"
          >
            {isLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <RefreshCw className="w-3 h-3" />}
            {t("whatsapp.cloud.refresh")}
          </button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => { setSelectedTemplate(""); setButtonFilter(""); }}
            className={[
              "px-2.5 py-1 rounded-lg text-[12px] font-semibold transition-colors border",
              selectedTemplate === ""
                ? "bg-teal-500 text-white border-teal-500"
                : "bg-card text-foreground/70 border-border hover:bg-muted/50",
            ].join(" ")}
          >
            {t("whatsapp.cloud.all_templates")}
          </button>
          {templates.map((tpl) => (
            <button
              key={tpl.name}
              type="button"
              onClick={() => { setSelectedTemplate(tpl.name); setButtonFilter(""); }}
              className={[
                "px-2.5 py-1 rounded-lg text-[12px] font-mono font-medium transition-colors border truncate max-w-[220px]",
                selectedTemplate === tpl.name
                  ? "bg-teal-500 text-white border-teal-500"
                  : "bg-card text-foreground/70 border-border hover:bg-muted/50",
              ].join(" ")}
              title={tpl.name}
            >
              {tpl.name}
            </button>
          ))}
          {templatesLoading && (
            <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground px-1">
              <Loader2 className="w-3 h-3 animate-spin" /> {t("whatsapp.cloud.loading_ellipsis")}
            </span>
          )}
        </div>
        {!templatesLoading && templates.length === 0 && (
          <p className="text-[11px] text-muted-foreground">
            {t("whatsapp.cloud.no_quick_reply_templates")}
          </p>
        )}
      </div>

      {error && (
        <Alert variant="destructive" className="py-2">
          <AlertCircle className="h-3.5 w-3.5" />
          <AlertDescription className="text-xs">{error}</AlertDescription>
        </Alert>
      )}

      {/* Per-button count summary — click a card to filter the responder list. */}
      {buttons.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {buttons.map((b) => {
            const active = buttonFilter === b;
            return (
              <button
                key={b}
                type="button"
                onClick={() => setButtonFilter(active ? "" : b)}
                className={[
                  "rounded-xl border p-2.5 text-left transition-colors",
                  active
                    ? "border-teal-500 bg-teal-500/10 dark:bg-teal-500/15"
                    : "border-border bg-card hover:bg-muted/40",
                ].join(" ")}
              >
                <div className="text-[20px] font-bold text-foreground leading-none">{counts[b]}</div>
                <div className="text-[11px] text-foreground/60 truncate mt-1" title={b}>{b}</div>
              </button>
            );
          })}
        </div>
      )}

      {/* Responder list */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <Label className="text-xs font-semibold text-foreground">
            {t("whatsapp.cloud.responders")}{" "}
            <span className="text-foreground/40 font-normal normal-case">
              ({data?.responses.total ?? 0}{buttonFilter ? ` · ${buttonFilter}` : ""})
            </span>
          </Label>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportCsv}
            disabled={items.length === 0}
            className="h-8 px-2.5 rounded-lg text-[12px] gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            {t("whatsapp.cloud.export_csv")}
          </Button>
        </div>

        {truncated && (
          <Alert className="py-2 border-amber-300 bg-amber-50 dark:bg-amber-950/30">
            <AlertCircle className="h-3.5 w-3.5" />
            <AlertDescription className="text-xs">
              {t("whatsapp.cloud.showing_first_replies", { count: data?.responses.max_items })}
            </AlertDescription>
          </Alert>
        )}

        {isLoading && items.length === 0 ? (
          <div className="rounded-xl border border-border bg-card/50 px-3 py-6 text-center text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 mx-auto animate-spin mb-1" />
            {t("whatsapp.cloud.loading_replies")}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center">
            <ClipboardCheck className="w-7 h-7 mx-auto text-muted-foreground/40 mb-2" />
            <p className="text-[13px] font-semibold text-foreground">{t("whatsapp.cloud.no_replies_yet")}</p>
            <p className="text-[11px] text-muted-foreground mt-0.5 max-w-xs mx-auto">
              {t("whatsapp.cloud.no_replies_yet_hint")}
            </p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card divide-y divide-border max-h-[460px] overflow-y-auto">
            {items.map((it, i) => (
              <div key={`${it.phone}-${it.at}-${i}`} className="flex items-center gap-3 px-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold text-foreground truncate">
                      {it.name || it.phone}
                    </span>
                    {it.name && (
                      <span className="text-[11px] font-mono text-muted-foreground truncate">{it.phone}</span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                    <span className="text-[10.5px] text-muted-foreground font-mono truncate max-w-[180px]" title={it.template_name}>
                      {it.template_name || "—"}
                    </span>
                    <span className="text-[10.5px] text-muted-foreground/70">·</span>
                    <span className="text-[10.5px] text-muted-foreground">{fmtTime(it.at)}</span>
                  </div>
                </div>
                <Badge className="bg-teal-500/15 text-teal-700 dark:text-teal-300 hover:bg-teal-500/15 text-[10.5px] py-0.5 flex-shrink-0 max-w-[140px] truncate">
                  {it.button}
                </Badge>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

type TabId = "single" | "bulk" | "category" | "userids" | "daterange" | "audience" | "templates" | "pollresults" | "replies";

interface Tab {
  id: TabId;
  label: string;
  description: string;
  icon: typeof Send;
  color: string;
}

const TABS: Tab[] = [
  { id: "single",      label: "Single Send",    description: "Send a message to one recipient",        icon: Send,       color: "bg-[#25D366]" },
  { id: "bulk",        label: "Bulk Send",       description: "Broadcast personalized image templates",  icon: Users,      color: "bg-blue-500" },
  { id: "pollresults", label: "Poll Results",    description: "View RSVP & poll responses by name",     icon: BarChart3,  color: "bg-blue-500" },
  { id: "replies",     label: "Replies",         description: "Template quick-reply RSVPs (who's coming)", icon: ClipboardCheck, color: "bg-teal-500" },
];

// Order of sub-tabs surfaced in the segmented control. Drives swipe navigation
// (swipe left = next tab, swipe right = previous; edges spill into the adjacent
// page in the sidebar).
const VISIBLE_TABS = ["single", "bulk", "templates", "pollresults", "replies"] as const satisfies readonly TabId[];

export default function WhatsAppCloud() {
  const { t } = useLanguage();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId | null>(null);
  const [waAccountId, setWaAccountId] = useState("");
  const [loadingAccount, setLoadingAccount] = useState(true);
  const [accountError, setAccountError] = useState<string | null>(null);
  const tabBodyRef = useRef<HTMLDivElement>(null);
  const [searchParams] = useSearchParams();

  // Hand-off from /contacts: `?contact=<phone>` → land on Single Send, prefilled
  // search filters down to that contact. `?contacts=<p1>,<p2>,…` → land on Bulk
  // Send with those phones pre-selected.
  const prefillSingleContact = searchParams.get("contact") || "";
  const prefillBulkContactsRaw = searchParams.get("contacts") || "";
  const prefillBulkContacts = prefillBulkContactsRaw
    ? prefillBulkContactsRaw.split(",").map((p) => p.trim()).filter(Boolean)
    : [];

  // Default tab: an explicit `?tab=` (e.g. after Submit to Meta) wins, then Bulk
  // if a contacts list came in from /contacts, otherwise Single.
  useEffect(() => {
    if (activeTab !== null) return;
    const requested = searchParams.get("tab") as TabId | null;
    if (requested && VISIBLE_TABS.includes(requested as (typeof VISIBLE_TABS)[number])) {
      setActiveTab(requested);
    } else if (prefillBulkContacts.length > 0) setActiveTab("bulk");
    else setActiveTab("single");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Swipe sub-tabs (Single ↔ Bulk ↔ Templates ↔ Polls). At the edges, spill
  // over to the previous/next page in the sidebar nav order:
  //   /messaging/send  ←  /whatsapp  →  /messaging/campaigns
  useSubTabSwipe({
    containerRef: tabBodyRef,
    tabs: VISIBLE_TABS,
    currentTab: (activeTab ?? "single") as (typeof VISIBLE_TABS)[number],
    setTab: (next) => setActiveTab(next),
    edgePrevHref: "/messaging/send",
    edgeNextHref: "/messaging/campaigns",
  });

  const loadAccount = async () => {
    setLoadingAccount(true);
    setAccountError(null);
    setWaAccountId("");
    try {
      const url = buildApiUrl(API_CONFIG.ENDPOINTS.EARLY_ACCESS.AI_AGENTS.WHATSAPP_CREDENTIALS_AUTO);
      const accessToken = localStorage.getItem("access_token");
      const res = await fetch(url, { headers: { Accept: "application/json", ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) } });
      const json = await res.json().catch(() => null);
      const data = json?.data;
      const id: string = data?.chatbot_id ?? data?.whatsapp_account_id ?? "";
      const channel = data?.whatsapp_channel;
      if (!id) {
        setAccountError(t("whatsapp.cloud.errors.no_account_linked"));
      } else if (!channel || !channel.access_token_configured || !channel.phone_number_id) {
        setAccountError(t("whatsapp.cloud.errors.credentials_incomplete", { id }));
      } else {
        setWaAccountId(id);
      }
    } catch {
      setAccountError(t("whatsapp.cloud.errors.load_account_failed"));
    } finally {
      setLoadingAccount(false);
    }
  };

  useEffect(() => { void loadAccount(); }, []);

  const renderTab = () => {
    switch (activeTab) {
      case "single":    return <SingleSendTab waAccountId={waAccountId} prefillSearch={prefillSingleContact} />;
      case "bulk":      return <BulkSendCombined waAccountId={waAccountId} prefillRecipients={prefillBulkContacts} />;
      case "category":  return <ByCategoryTab waAccountId={waAccountId} />;
      case "userids":   return <ByUserIdsTab waAccountId={waAccountId} />;
      case "daterange": return <ByDateRangeTab waAccountId={waAccountId} />;
      case "templates": return <TemplatesTab waAccountId={waAccountId} />;
      case "audience":  return <AudienceTab waAccountId={waAccountId} />;
      case "pollresults": return <PollResultsTab />;
      case "replies":   return <TemplateRepliesTab waAccountId={waAccountId} />;
      default:          return null;
    }
  };

  // Resolve current mode (default to "single" until activeTab is set by the effect).
  const mode: TabId = activeTab ?? "single";

  // Page background tints to match the active mode (matches Send SMS pattern).
  const modeBgClass = {
    single: " bg-background",
    bulk: " bg-background",
    pollresults: " bg-background",
    replies: " bg-background",
    templates: " bg-background",
    // Fallbacks for inactive TABS (audience/category/etc.) — keep emerald.
    category: " bg-background",
    userids: " bg-background",
    daterange: " bg-background",
    audience: " bg-background",
  }[mode];

  return (
    <div className={`flex h-screen overflow-hidden transition-colors duration-300 ${modeBgClass}`}>
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className={`flex-1 overflow-y-auto overflow-x-hidden transition-colors duration-300 ${modeBgClass}`}>
          <div className="max-w-3xl mx-auto w-full max-w-full px-3 sm:px-5 pt-3 sm:pt-4 pb-6 space-y-3.5">

            {/* iOS large-title header */}
            <header className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <WhatsAppIcon className="w-6 h-6 text-white" />
                <div className="min-w-0 flex-1">
                  <h1 className="text-[20px] sm:text-2xl font-bold text-foreground leading-tight tracking-tight">{t("whatsapp.cloud.page_title")}</h1>
                  <p className="text-[12px] sm:text-sm text-foreground/60 mt-0.5">{t("whatsapp.cloud.page_subtitle")}</p>
                </div>
              </div>

              {/* Account chip */}
              {loadingAccount ? (
                <div className="flex items-center gap-1.5 rounded-full bg-muted/60 dark:bg-muted/30 border border-border/60 px-2.5 py-1.5 flex-shrink-0 mr-11 md:mr-0">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-foreground/60" />
                  <span className="text-[11px] font-semibold text-foreground/65 hidden sm:inline">{t("whatsapp.cloud.connecting")}</span>
                </div>
              ) : waAccountId ? (
                <div className="flex items-center gap-1.5 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 border border-emerald-500/30 dark:border-emerald-500/40 px-2.5 py-1.5 flex-shrink-0 mr-11 md:mr-0">
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" strokeWidth={2.4} />
                  <span className="hidden sm:inline font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 max-w-[140px] truncate">{waAccountId}</span>
                  <button
                    type="button"
                    className="text-emerald-600 dark:text-emerald-400 hover:opacity-70 transition-opacity flex-shrink-0"
                    title={t("pg.WhatsAppCloud.0845")}
                    onClick={() => void loadAccount()}
                  >
                    <RefreshCw className="w-3 h-3" />
                  </button>
                </div>
              ) : null}
            </header>

            {/* ── Error banner ── */}
            {!loadingAccount && accountError && (
              <Alert variant="destructive" className="py-2.5 border-red-200 bg-red-50 dark:bg-red-950/30">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription className="text-xs font-medium">
                  {accountError}{" "}
                  <Link to="/settings?tab=whatsapp" className="underline underline-offset-2 font-semibold text-red-700 dark:text-red-300">{t("whatsapp.cloud.configure")}</Link>
                  <button className="ml-3 underline underline-offset-2 font-semibold text-red-700 dark:text-red-300" onClick={() => void loadAccount()}>{t("common.try_again")}</button>
                </AlertDescription>
              </Alert>
            )}

            {/* ── Manual ID input ── */}
            {!loadingAccount && !waAccountId && (
              <Card className="border border-border shadow-sm">
                <CardContent className="p-3 space-y-2">
                  <Label className="text-xs font-semibold text-foreground">{t("whatsapp.cloud.account_id_label")}</Label>
                  <p className="text-[11px] text-muted-foreground">{t("whatsapp.cloud.account_id_hint")}</p>
                  <Input
                    placeholder={t("pg.WhatsAppCloud.0846")}
                    value={waAccountId}
                    onChange={(e) => setWaAccountId(e.target.value)}
                    className="font-mono text-sm h-9 border-border"
                  />
                </CardContent>
              </Card>
            )}

            {/* Segmented control — filled colored pill for active */}
            <div
              role="tablist"
              aria-label={t("pg.WhatsAppCloud.0847")}
              className="grid grid-cols-5 gap-1 p-1 bg-foreground/[0.06] dark:bg-foreground/[0.08] rounded-2xl"
            >
              {[
                {
                  key: "single" as const,
                  icon: Send,
                  label: t("whatsapp.cloud.tab_single"),
                  activeClass: "bg-[#25D366] text-white shadow-[0_2px_8px_rgba(37,211,102,0.35)]",
                },
                {
                  key: "bulk" as const,
                  icon: Users,
                  label: t("whatsapp.cloud.tab_bulk"),
                  activeClass: "bg-blue-500 text-white shadow-[0_2px_8px_rgba(59,130,246,0.35)]",
                },
                {
                  key: "templates" as const,
                  icon: FileText,
                  label: t("whatsapp.cloud.tab_templates"),
                  activeClass: "bg-amber-500 text-white shadow-[0_2px_8px_rgba(245,158,11,0.35)]",
                },
                {
                  key: "pollresults" as const,
                  icon: BarChart3,
                  label: t("whatsapp.cloud.tab_polls"),
                  activeClass: "bg-blue-500 text-white shadow-[0_2px_8px_rgba(168,85,247,0.35)]",
                },
                {
                  key: "replies" as const,
                  icon: ClipboardCheck,
                  label: t("whatsapp.cloud.tab_replies"),
                  activeClass: "bg-teal-500 text-white shadow-[0_2px_8px_rgba(20,184,166,0.35)]",
                },
              ].map(({ key, icon: Icon, label, activeClass }) => {
                const isActive = mode === key;
                return (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setActiveTab(key)}
                    className={[
                      "h-11 rounded-xl inline-flex items-center justify-center gap-1.5",
                      "text-[13px] font-bold tracking-tight transition-all duration-200",
                      isActive
                        ? activeClass
                        : "text-foreground/70 dark:text-foreground/65 active:bg-foreground/[0.04] dark:active:bg-foreground/[0.06]",
                    ].join(" ")}
                  >
                    <Icon className="w-[15px] h-[15px]" strokeWidth={isActive ? 2.6 : 2} />
                    {label}
                  </button>
                );
              })}
            </div>

            {/* Active tab body — always visible (defaults to Single). Touch swipes
                cycle through tabs; at the edges they spill into the adjacent
                sidebar page (Send SMS ↔ Campaigns). */}
            <div
              ref={tabBodyRef}
              className="rounded-2xl border border-border dark:border-border/60 bg-card dark:bg-card shadow-[0_2px_8px_rgba(0,0,0,0.05)] dark:shadow-[0_2px_8px_rgba(0,0,0,0.35)] p-3 sm:p-4"
            >
              {loadingAccount ? (
                <div className="flex items-center justify-center py-12 gap-2 text-foreground/60">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span className="text-[13px]">{t("whatsapp.cloud.loading_account")}</span>
                </div>
              ) : !waAccountId ? (
                <div className="flex flex-col items-center justify-center py-12 text-center gap-3 px-4">
                  <MessageSquare className="w-7 h-7 text-emerald-600 dark:text-emerald-400" strokeWidth={1.8} />
                  <div className="space-y-0.5">
                    <p className="text-[14px] font-semibold text-foreground">{t("whatsapp.cloud.no_account_connected")}</p>
                    <p className="text-[12px] text-foreground/60 max-w-xs">
                      {t("whatsapp.cloud.no_account_connected_hint")}
                    </p>
                  </div>
                </div>
              ) : (
                renderTab()
              )}
            </div>

            {/* ── Footer ── */}
            <p className="text-[11px] text-muted-foreground text-center leading-relaxed pb-2">
              <strong>{t("whatsapp.cloud.meta_policy_label")}</strong> {t("whatsapp.cloud.meta_policy_text")}
            </p>

          </div>
        </main>
      </div>
    </div>
  );
}
