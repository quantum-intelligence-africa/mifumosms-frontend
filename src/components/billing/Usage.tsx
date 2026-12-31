// Calling usage (per day, the purchased-minutes ledger, recent calls and requests), SMS usage, and who is told about what.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { VoiceUsageCard } from "@/components/callcenter/VoiceUsageCard";
import { billingApi, type AlertField, type AlertPreferences, type LedgerRow, type SmsUsage } from "@/services/billingApi";
import { describeError } from "@/services/callCenterApi";
import { day, DayBars, dayTime, fillDays, num, Panel, useBillT } from "./common";

function DaysSelect({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const b = useBillT();
  return (
    <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={b("days", { n: value })}>
      {[7, 30, 90].map((n) => <option key={n} value={n}>{b("days", { n })}</option>)}
    </select>
  );
}

function Failed({ message, onRetry }: { message: string; onRetry: () => void }) {
  const b = useBillT();
  return <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{message}<Button size="sm" variant="outline" onClick={onRetry}>{b("retry")}</Button></div>;
}

export function CallingUsage({ reloadKey }: { reloadKey: number }) {
  const b = useBillT();
  const { toast } = useToast();
  const [days, setDays] = useState(30);
  const [daily, setDaily] = useState<Awaited<ReturnType<typeof billingApi.daily>>["data"] | null>(null);
  const [dailyError, setDailyError] = useState(false);
  const [ledger, setLedger] = useState<{ count: number; rows: LedgerRow[]; page: number } | null>(null);
  const [ledgerError, setLedgerError] = useState(false);

  const loadDaily = useCallback(async () => {
    setDailyError(false);
    const res = await billingApi.daily(days);
    if (res.success && res.data) setDaily(res.data);
    else setDailyError(true);
  }, [days]);
  const loadLedger = useCallback(async (page: number) => {
    setLedgerError(false);
    const res = await billingApi.ledger(page);
    const got = res.data;
    if (res.success && got) setLedger((prev) => ({ count: got.count, page, rows: page === 1 ? got.results : [...(prev?.rows ?? []), ...got.results] }));
    else setLedgerError(true);
  }, []);
  useEffect(() => { void loadDaily(); }, [loadDaily, reloadKey]);
  useEffect(() => { void loadLedger(1); }, [loadLedger, reloadKey]);
  const bars = useMemo(() => fillDays(days, new Map((daily ?? []).map((d) => [d.day, d.inbound + d.outbound]))), [daily, days]);

  return (
    <div className="space-y-3.5">
      <Panel title={b("daily")} actions={<DaysSelect value={days} onChange={setDays} />}>
        {dailyError ? <Failed message={b("minutes_failed")} onRetry={() => void loadDaily()} /> : daily ? <DayBars rows={bars} unit={b("daily")} empty={b("daily_none")} /> : <Skeleton className="h-28" />}
      </Panel>
      <VoiceUsageCard />
      <Panel
        title={b("ledger")}
        actions={!!ledger?.count && (
          <Button size="sm" variant="outline" onClick={async () => { if (!(await billingApi.ledgerCsv())) toast({ title: b("download_failed"), variant: "destructive" }); }}>
            <Download className="mr-1.5 h-4 w-4" />{b("statement_csv")}
          </Button>
        )}
      >
        {ledgerError && <Failed message={b("minutes_failed")} onRetry={() => void loadLedger(1)} />}
        {!ledger && !ledgerError && <Skeleton className="h-24" />}
        {ledger && !ledger.count && <p className="text-sm text-muted-foreground">{b("ledger_none")}</p>}
        {ledger && ledger.count > 0 && (
          <>
            <Table className="stack-table">
              <TableHeader>
                <TableRow>
                  <TableHead>{b("col_description")}</TableHead><TableHead>{b("col_date")}</TableHead><TableHead>{b("pool_label")}</TableHead>
                  <TableHead className="text-right">{b("ledger_change")}</TableHead><TableHead className="text-right">{b("ledger_balance")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {ledger.rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="stack-main text-sm font-medium">{b(`ledger_${r.kind}`)}{r.reason && r.kind === "adjustment" ? <span className="block text-xs font-normal text-muted-foreground">{r.reason}</span> : null}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{dayTime(r.at)}</TableCell>
                    <TableCell className="text-sm">{b(`pool_${r.pool}`)}</TableCell>
                    <TableCell className="text-sm font-medium tabular-nums lg:text-right" data-label={b("ledger_change")}>{r.minutes > 0 ? "+" : ""}{num(r.minutes)}</TableCell>
                    <TableCell className="text-sm tabular-nums lg:text-right" data-label={b("ledger_balance")}>{num(r.balance_after)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {ledger.rows.length < ledger.count && <Button className="mt-3" size="sm" variant="outline" onClick={() => void loadLedger(ledger.page + 1)}>{b("next")}</Button>}
          </>
        )}
      </Panel>
    </div>
  );
}

export function SmsUsagePanel() {
  const b = useBillT();
  const [days, setDays] = useState(30);
  const [data, setData] = useState<SmsUsage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    const res = await billingApi.smsUsage(days);
    if (res.success && res.data) setData(res.data);
    else setError(describeError(res));
  }, [days]);
  useEffect(() => { void load(); }, [load]);
  const bars = useMemo(() => fillDays(data?.days ?? days, new Map((data?.daily ?? []).map((d) => [d.day, d.sms]))), [data, days]);
  if (error) return <Failed message={error} onRetry={() => void load()} />;
  if (!data) return <Skeleton className="h-60" />;
  return (
    <div className="space-y-3.5">
      <dl className="grid grid-cols-3 divide-x rounded-lg border border-border bg-card py-3 text-center">
        {([["sms", data.balance], ["purchased_total", data.total_purchased], ["used_total", data.total_used]] as const).map(([k, v]) => (
          <div key={k} className="px-2"><dt className="text-xs text-muted-foreground">{b(k)}</dt><dd className="text-base font-semibold tabular-nums">{num(v)}</dd></div>
        ))}
      </dl>
      <Panel title={b("daily_sms")} actions={<DaysSelect value={days} onChange={setDays} />}><DayBars rows={bars} unit={b("daily_sms")} empty={b("daily_none")} /></Panel>
      <Panel title={b("campaigns")}>
        {!data.campaigns.length ? <p className="text-sm text-muted-foreground">{b("campaigns_none")}</p> : (
          <Table className="stack-table">
            <TableHeader>
              <TableRow>
                <TableHead>{b("campaigns")}</TableHead><TableHead>{b("col_date")}</TableHead><TableHead className="text-right">{b("camp_sent")}</TableHead>
                <TableHead className="text-right">{b("camp_failed")}</TableHead><TableHead className="text-right">{b("camp_per")}</TableHead><TableHead className="text-right">{b("camp_used")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.campaigns.map((c) => (
                <TableRow key={c.id}>
                  <TableCell className="stack-main text-sm font-medium">{c.name}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{day(c.date)}</TableCell>
                  {([["camp_sent", c.sent], ["camp_failed", c.failed], ["camp_per", c.sms_per_message], ["camp_used", c.sms_used]] as const).map(([k, v]) => (
                    <TableCell key={k} data-label={b(k)} className="text-sm tabular-nums lg:text-right">{num(v)}</TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </Panel>
    </div>
  );
}

const CHANNELS = ["email", "sms", "push"] as const;

export function AlertChoices() {
  const b = useBillT();
  const { toast } = useToast();
  const [prefs, setPrefs] = useState<AlertPreferences | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    setError(null);
    const res = await billingApi.alerts();
    if (res.success && res.data) setPrefs(res.data);
    else setError(describeError(res));
  }, []);
  useEffect(() => { void load(); }, [load]);

  const save = async (patch: Partial<Record<AlertField, boolean>> & { language?: "en" | "sw" }) => {
    if (!prefs) return;
    const before = prefs;
    setPrefs({ ...prefs, ...patch });
    const res = await billingApi.saveAlerts(patch);
    if (res.success && res.data) {
      setPrefs(res.data);
      toast({ title: b("saved") });
    } else {
      setPrefs(before);
      toast({ title: b("action_failed"), description: describeError(res), variant: "destructive" });
    }
  };
  if (error) return <Failed message={error} onRetry={() => void load()} />;
  if (!prefs) return <Skeleton className="h-60" />;
  const on = prefs.active.sms_balance || prefs.active.minutes;
  const group = (kind: "balance" | "renewal", title: string, help: ReactNode) => (
    <fieldset className="border-t py-3 first:border-0 first:pt-0">
      <legend className="float-left w-full text-sm font-medium">{title}</legend>
      <p className="clear-both text-sm text-muted-foreground">{help}</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {CHANNELS.map((c) => {
          const field = `${kind}_${c}` as AlertField;
          const available = prefs.available[c];
          return (
            <label key={c} className="flex min-h-10 items-center justify-between gap-2 rounded-md border px-3 text-sm">
              <span>{b(`ch_${c}`)}{!available && <span className="block text-xs text-muted-foreground">{b("ch_off")}</span>}</span>
              <Switch checked={available && prefs[field]} disabled={!available} onCheckedChange={(v) => void save({ [field]: v })} aria-label={`${title}: ${b(`ch_${c}`)}`} />
            </label>
          );
        })}
      </div>
    </fieldset>
  );
  return (
    <Panel title={b("alerts_title")}>
      <p className="mb-3 text-sm text-muted-foreground">{b("alerts_desc")}</p>
      {group("balance", b("alerts_balance"), on ? b("alerts_balance_desc", { levels: prefs.sms_levels.join(", ") }) : b("alerts_balance_off"))}
      {group("renewal", b("alerts_renewal"), b("alerts_renewal_desc"))}
      <label className="flex flex-wrap items-center gap-2 border-t pt-3 text-sm">
        {b("alerts_language")}
        <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={prefs.language} onChange={(e) => void save({ language: e.target.value as "en" | "sw" })}>
          <option value="en">English</option><option value="sw">Kiswahili</option>
        </select>
      </label>
    </Panel>
  );
}
