import { useState, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { logger } from "@/utils/logger";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { apiClient, type SMSMessageItem } from "@/lib/api";
import { MessagesSubNav } from "@/components/layout/MessagesSubNav";
import { ListPager, usePageSize } from "@/components/ui/ListPager";
import { Checkbox } from "@/components/ui/checkbox";
import { useLanguage } from "@/hooks/useLanguage";
import { Search, RefreshCw, AlertCircle, Send, Pencil, Inbox, Copy, Check, CalendarDays } from "lucide-react";

const Outbox = () => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [messages, setMessages] = useState<SMSMessageItem[]>([]);
  const [total, setTotal] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState("");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = usePageSize("outbox");
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [viewMessage, setViewMessage] = useState<SMSMessageItem | null>(null);
  const [copied, setCopied] = useState(false);
  // Resend by day/time: narrow the failed list to a chosen day (or range) and clock window…
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [timeFrom, setTimeFrom] = useState("");
  const [timeTo, setTimeTo] = useState("");
  // …then tick rows (or select everything matching) and resend them in one action.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkSending, setBulkSending] = useState(false);
  const { toast } = useToast();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast({ title: t("common.copied"), description: t("sms.common.message_copied_desc") });
    } catch {
      toast({
        title: t("sms.common.copy_failed_title"),
        description: t("sms.common.copy_failed_desc"),
        variant: "destructive",
      });
    }
  };

  const loadMessages = useCallback(async () => {
    setIsLoading(true);
    try {
      const response = await apiClient.getSMSMessages({
        status: "failed",
        page: currentPage,
        page_size: pageSize,
        search: search || undefined,
        date_from: dateFrom || undefined,
        date_to: dateTo || undefined,
        time_from: timeFrom || undefined,
        time_to: timeTo || undefined,
      });
      if (response.success && response.data) {
        setMessages(response.data.results || []);
        setTotal(response.data.count || 0);
      } else {
        setMessages([]);
        setTotal(0);
      }
    } catch (error) {
      logger.warn("Failed to load outbox");
      toast({
        title: t("sms.outbox.load_error_title"),
        description: t("sms.outbox.load_error_desc"),
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  }, [currentPage, pageSize, search, dateFrom, dateTo, timeFrom, timeTo, toast, t]);

  useEffect(() => {
    loadMessages();
  }, [currentPage, pageSize, dateFrom, dateTo, timeFrom, timeTo]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSearch = () => {
    setCurrentPage(1);
    loadMessages();
  };

  // A changed day/time window describes a different set: "all matching" must be re-chosen for it.
  const setFilter = (apply: (value: string) => void) => (value: string) => {
    apply(value);
    setAllMatching(false);
    setCurrentPage(1);
  };
  const hasDayFilter = !!(dateFrom || dateTo || timeFrom || timeTo);
  const clearDayFilter = () => {
    setDateFrom("");
    setDateTo("");
    setTimeFrom("");
    setTimeTo("");
    setAllMatching(false);
    setCurrentPage(1);
  };

  // ── selection (per row, per page, or every row matching the filters) ──
  const pageIds = messages.map((m) => m.id);
  const allOnPageSelected = messages.length > 0 && pageIds.every((id) => selected.has(id));
  const selectedCount = allMatching ? total : selected.size;

  const toggleOne = (id: string, on: boolean) => {
    setAllMatching(false);
    setSelected((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };

  const togglePage = (on: boolean) => {
    setAllMatching(false);
    setSelected((prev) => {
      const next = new Set(prev);
      pageIds.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  };

  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
  };

  const doBulkResend = async () => {
    setBulkSending(true);
    try {
      const body = allMatching
        ? {
            all_matching: true,
            filters: {
              search: search || undefined,
              date_from: dateFrom || undefined,
              date_to: dateTo || undefined,
              time_from: timeFrom || undefined,
              time_to: timeTo || undefined,
            },
          }
        : { ids: Array.from(selected) };
      const response = await apiClient.retrySMSBulk(body);
      if (response.success) {
        const queued = response.data?.queued ?? selectedCount;
        const dups = response.data?.duplicates_skipped ?? 0;
        toast({
          title: t("sms.outbox.bulk_queued_title"),
          description:
            dups > 0
              ? t("sms.outbox.bulk_queued_desc_dups", { count: String(queued), dups: String(dups) })
              : t("sms.outbox.bulk_queued_desc", { count: String(queued) }),
        });
        setBulkOpen(false);
        clearSelection();
        loadMessages();
        // The resend runs in the background: one delayed refresh shows the list draining.
        setTimeout(() => loadMessages(), 6000);
      } else {
        toast({
          title: t("sms.outbox.bulk_error_title"),
          description: response.error || t("common.try_again_desc"),
          variant: "destructive",
        });
      }
    } catch {
      logger.warn("Bulk resend failed");
      toast({
        title: t("sms.outbox.bulk_error_title"),
        description: t("common.try_again_desc"),
        variant: "destructive",
      });
    } finally {
      setBulkSending(false);
    }
  };

  const recipientOf = (m: SMSMessageItem) =>
    m.recipient_number || m.contact_phone || m.contact_name || "—";

  // Bulk sends carry every recipient on one row; show "+N more" so a big blast
  // isn't mistaken for a single failed message.
  const extraRecipients = (m: SMSMessageItem) =>
    m.recipient_count && m.recipient_count > 1 ? m.recipient_count - 1 : 0;

  const handleRetry = async (m: SMSMessageItem) => {
    setRetryingId(m.id);
    try {
      const response = await apiClient.retrySMSMessage(m.id);
      if (response.success) {
        toast({
          title: t("sms.outbox.retry_success_title"),
          description: t("sms.outbox.retry_success_desc", { recipient: recipientOf(m) }),
        });
        // It's no longer "failed" — drop it and refresh counts.
        loadMessages();
      } else {
        toast({
          title: t("sms.outbox.retry_error_title"),
          description: response.error || t("common.try_again_desc"),
          variant: "destructive",
        });
      }
    } catch (error) {
      logger.warn("Retry failed");
      toast({
        title: t("sms.outbox.retry_error_title"),
        description: t("common.try_again_desc"),
        variant: "destructive",
      });
    } finally {
      setRetryingId(null);
    }
  };

  const handleEditResend = (m: SMSMessageItem) => {
    const phone = m.recipient_number || m.contact_phone || "";
    const params = new URLSearchParams();
    params.set("mode", "single");
    if (phone) params.set("contact", phone);
    if (m.message) params.set("message", m.message);
    navigate(`/messaging/send?${params.toString()}`);
  };

  const formatDate = (dateString: string) => {
    if (!dateString) return "—";
    const date = new Date(dateString);
    return date.toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="flex h-screen bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <div className="flex-1 flex flex-col h-screen">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />

        <div className="flex-1 overflow-y-auto">
          <div className="p-2 sm:p-3 lg:p-4 xl:p-6">
            <div className="max-w-[1600px] mx-auto">
              <MessagesSubNav />
              {/* Header */}
              <div className="mb-3 sm:mb-4 lg:mb-5 xl:mb-6">
                <h1 className="font-heading text-lg sm:text-xl lg:text-2xl xl:text-3xl font-bold text-foreground">
                  {t("sms.outbox.title")}
                </h1>
                <p className="text-xs sm:text-sm lg:text-base text-text-subtle">
                  {t("sms.outbox.subtitle")}
                </p>
              </div>

              {/* Toolbar */}
              <Card className="glass border-0 mb-4 sm:mb-6">
                <CardContent className="p-4">
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                    <div className="relative flex-1">
                      <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-text-subtle" />
                      <Input
                        placeholder={t("sms.common.search_placeholder")}
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => e.key === "Enter" && handleSearch()}
                        className="glass-subtle border-0 text-sm pl-8"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center">
                      <Button onClick={handleSearch} disabled={isLoading} className="h-10 text-xs sm:h-9">
                        <Search className="w-3 h-3 mr-2" />
                        {t("sms.common.search")}
                      </Button>
                      <Button
                        variant="outline"
                        onClick={() => loadMessages()}
                        disabled={isLoading}
                        className="h-10 text-xs sm:h-9"
                      >
                        <RefreshCw className={`w-3 h-3 mr-2 ${isLoading ? "animate-spin" : ""}`} />
                        {t("sms.common.refresh")}
                      </Button>
                    </div>
                  </div>

                  {/* Narrow the failed list to one day (or a range) and clock window, then resend exactly those. */}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <span className="flex items-center gap-1.5 text-xs text-text-subtle">
                      <CalendarDays className="w-3.5 h-3.5" />
                      {t("sms.outbox.filter_label")}
                    </span>
                    <Input
                      type="date"
                      value={dateFrom}
                      onChange={(e) => setFilter(setDateFrom)(e.target.value)}
                      className="glass-subtle border-0 h-9 w-auto text-xs"
                      aria-label={t("sms.outbox.filter_label")}
                    />
                    <Input
                      type="time"
                      value={timeFrom}
                      onChange={(e) => setFilter(setTimeFrom)(e.target.value)}
                      className="glass-subtle border-0 h-9 w-auto text-xs"
                    />
                    <span className="text-xs text-text-subtle">–</span>
                    <Input
                      type="date"
                      value={dateTo}
                      onChange={(e) => setFilter(setDateTo)(e.target.value)}
                      className="glass-subtle border-0 h-9 w-auto text-xs"
                    />
                    <Input
                      type="time"
                      value={timeTo}
                      onChange={(e) => setFilter(setTimeTo)(e.target.value)}
                      className="glass-subtle border-0 h-9 w-auto text-xs"
                    />
                    {hasDayFilter && (
                      <Button variant="ghost" onClick={clearDayFilter} className="h-9 text-xs">
                        {t("sms.outbox.filter_clear")}
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Selection bar: appears once anything is ticked; offers the whole filtered set in one go. */}
              {selectedCount > 0 && (
                <Card className="glass border-0 mb-4 sm:mb-6">
                  <CardContent className="p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="text-xs">
                        {allMatching
                          ? t("sms.outbox.all_matching_selected", { count: String(total) })
                          : t("sms.outbox.selected_n", { count: String(selected.size) })}
                      </Badge>
                      {!allMatching && allOnPageSelected && total > messages.length && (
                        <Button
                          variant="outline"
                          onClick={() => setAllMatching(true)}
                          className="h-8 text-xs"
                        >
                          {t("sms.outbox.select_all_matching", { count: String(total) })}
                        </Button>
                      )}
                      <div className="ml-auto flex items-center gap-2">
                        <Button variant="ghost" onClick={clearSelection} className="h-8 text-xs">
                          {t("sms.outbox.clear_selection")}
                        </Button>
                        <Button onClick={() => setBulkOpen(true)} disabled={bulkSending} className="h-8 text-xs">
                          <Send className="w-3 h-3 mr-1.5" />
                          {t("sms.outbox.resend_selected")} ({selectedCount})
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Table */}
              <Card className="glass border-0">
                <CardHeader className="p-4">
                  <CardTitle className="flex items-center gap-2 text-sm">
                    <AlertCircle className="w-4 h-4 text-destructive" />
                    {t("sms.outbox.list_title")}
                    <Badge variant="secondary" className="text-xs ml-1">
                      {total}
                    </Badge>
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 pt-0">
                  {isLoading ? (
                    <div className="text-center py-8">
                      <div className="animate-spin w-8 h-8 border-2 border-primary border-t-transparent rounded-full mx-auto mb-3" />
                      <p className="text-xs text-text-subtle">{t("sms.outbox.loading")}</p>
                    </div>
                  ) : messages.length === 0 ? (
                    <div className="text-center py-10">
                      <Inbox className="w-12 h-12 mx-auto text-text-subtle mb-3" />
                      <p className="text-sm text-text-subtle">{t("sms.outbox.empty")}</p>
                    </div>
                  ) : (
                    <>
                      {/* Desktop / tablet table */}
                      <div className="hidden md:block overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="w-8">
                                <Checkbox
                                  checked={allOnPageSelected}
                                  onCheckedChange={(v) => togglePage(v === true)}
                                  aria-label={t("sms.outbox.select_page")}
                                />
                              </TableHead>
                              <TableHead className="text-xs">{t("sms.common.col_recipient")}</TableHead>
                              <TableHead className="text-xs">{t("sms.common.col_message")}</TableHead>
                              <TableHead className="text-xs">{t("sms.common.col_sender")}</TableHead>
                              <TableHead className="text-xs">{t("sms.outbox.col_failed_at")}</TableHead>
                              <TableHead className="text-xs text-right">{t("sms.common.col_actions")}</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {messages.map((m) => (
                              <TableRow
                                key={m.id}
                                onClick={() => m.message && setViewMessage(m)}
                                title={m.message ? t("sms.common.row_click_hint") : undefined}
                                className={m.message ? "cursor-pointer" : undefined}
                              >
                                <TableCell className="w-8" onClick={(e) => e.stopPropagation()}>
                                  <Checkbox
                                    checked={allMatching || selected.has(m.id)}
                                    onCheckedChange={(v) => toggleOne(m.id, v === true)}
                                    aria-label={recipientOf(m)}
                                  />
                                </TableCell>
                                <TableCell className="text-xs font-medium whitespace-nowrap">
                                  {recipientOf(m)}
                                  {extraRecipients(m) > 0 && (
                                    <span className="ml-1.5 text-[11px] font-normal text-text-subtle">
                                      {t("sms.common.more_recipients", { count: extraRecipients(m) })}
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="text-xs max-w-[220px]">
                                  <span className="block max-w-full truncate">
                                    {m.message || "—"}
                                  </span>
                                </TableCell>
                                <TableCell className="text-xs whitespace-nowrap">
                                  {m.sender_name || "—"}
                                </TableCell>
                                <TableCell className="text-xs whitespace-nowrap">
                                  {formatDate(m.failed_at || m.created_at)}
                                </TableCell>
                                <TableCell className="text-right whitespace-nowrap">
                                  <div className="flex items-center justify-end gap-1.5">
                                    <Button
                                      size="sm"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleRetry(m);
                                      }}
                                      disabled={retryingId === m.id}
                                      className="text-xs h-7"
                                    >
                                      <Send
                                        className={`w-3 h-3 mr-1.5 ${retryingId === m.id ? "animate-pulse" : ""}`}
                                      />
                                      {retryingId === m.id ? t("sms.outbox.sending") : t("sms.outbox.retry")}
                                    </Button>
                                    <Button
                                      size="sm"
                                      variant="outline"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleEditResend(m);
                                      }}
                                      className="text-xs h-7"
                                    >
                                      <Pencil className="w-3 h-3 mr-1.5" />
                                      {t("sms.outbox.edit_resend")}
                                    </Button>
                                  </div>
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>

                      {/* Mobile card list */}
                      <div className="md:hidden divide-y divide-border/60 rounded-lg border border-border/60 bg-background/40">
                        {messages.map((m) => (
                          <div
                            key={m.id}
                            onClick={() => m.message && setViewMessage(m)}
                            className={`space-y-2 p-3 ${m.message ? "cursor-pointer active:bg-muted/50" : ""}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="flex min-w-0 items-center gap-2">
                                <span onClick={(e) => e.stopPropagation()} className="flex-shrink-0">
                                  <Checkbox
                                    checked={allMatching || selected.has(m.id)}
                                    onCheckedChange={(v) => toggleOne(m.id, v === true)}
                                    aria-label={recipientOf(m)}
                                  />
                                </span>
                                <span className="text-[15px] font-semibold tabular-nums break-all">
                                  {recipientOf(m)}
                                  {extraRecipients(m) > 0 && (
                                    <span className="ml-1.5 text-[11px] font-normal text-text-subtle">
                                      {t("sms.common.more_recipients", { count: extraRecipients(m) })}
                                    </span>
                                  )}
                                </span>
                              </span>
                              <Badge variant="destructive" className="flex-shrink-0 px-2 py-0.5 text-[11px]">
                                {t("status.failed")}
                              </Badge>
                            </div>
                            <p className="line-clamp-3 break-words text-[13px] leading-snug text-foreground/80">
                              {m.message || "—"}
                            </p>
                            <div className="flex items-center justify-between gap-2 text-[11px] text-text-subtle">
                              <span className="truncate font-medium">{m.sender_name || "—"}</span>
                              <span className="flex-shrink-0">{formatDate(m.failed_at || m.created_at)}</span>
                            </div>
                            <div className="grid grid-cols-2 gap-2 pt-1">
                              <Button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleRetry(m);
                                }}
                                disabled={retryingId === m.id}
                                className="h-10 text-sm"
                              >
                                <Send className={`mr-1.5 h-4 w-4 ${retryingId === m.id ? "animate-pulse" : ""}`} />
                                {retryingId === m.id ? t("sms.outbox.sending") : t("sms.outbox.retry")}
                              </Button>
                              <Button
                                variant="outline"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleEditResend(m);
                                }}
                                className="h-10 text-sm"
                              >
                                <Pencil className="mr-1.5 h-4 w-4" />
                                {t("sms.outbox.edit_short")}
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>

                      <ListPager
                        page={currentPage}
                        pageSize={pageSize}
                        total={total}
                        isLoading={isLoading}
                        onPageChange={setCurrentPage}
                        onPageSizeChange={(size) => {
                          setPageSize(size);
                          setCurrentPage(1);
                        }}
                      />
                    </>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </div>

      {/* Confirm a bulk resend before anything is queued */}
      <Dialog open={bulkOpen} onOpenChange={(open) => !bulkSending && setBulkOpen(open)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{t("sms.outbox.bulk_title")}</DialogTitle>
            <DialogDescription>
              {t("sms.outbox.bulk_desc", { count: String(selectedCount) })}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setBulkOpen(false)} disabled={bulkSending} className="text-xs">
              {t("sms.outbox.bulk_cancel")}
            </Button>
            <Button onClick={doBulkResend} disabled={bulkSending} className="text-xs">
              <Send className={`w-3 h-3 mr-2 ${bulkSending ? "animate-pulse" : ""}`} />
              {bulkSending ? t("sms.outbox.sending") : t("sms.outbox.bulk_confirm", { count: String(selectedCount) })}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* View & copy message */}
      <Dialog open={!!viewMessage} onOpenChange={(open) => !open && setViewMessage(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{t("sms.common.message_dialog_title")}</DialogTitle>
            <DialogDescription>
              {t("sms.common.to_prefix")} {viewMessage ? recipientOf(viewMessage) : ""}
              {viewMessage?.sender_name ? ` · ${t("sms.common.from_label")} ${viewMessage.sender_name}` : ""}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] overflow-y-auto whitespace-pre-wrap break-words rounded-md bg-muted/50 p-3 text-sm">
            {viewMessage?.message}
          </div>
          <div className="flex justify-end">
            <Button
              onClick={() => viewMessage?.message && handleCopy(viewMessage.message)}
              className="text-xs"
            >
              {copied ? (
                <Check className="w-3 h-3 mr-2" />
              ) : (
                <Copy className="w-3 h-3 mr-2" />
              )}
              {copied ? t("common.copied") : t("sms.common.copy_message")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default Outbox;
