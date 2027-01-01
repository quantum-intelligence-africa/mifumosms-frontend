// Everything the organization paid for, was refunded or had corrected: searchable, filterable, downloadable.
import { useCallback, useEffect, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { billingApi, type TxPage, type TxRow } from "@/services/billingApi";
import { describeError } from "@/services/callCenterApi";
import { day, money, num, StatusBadge, useBillT } from "./common";
import type { ReceiptRef } from "./dialogs";

/** Asks the provider again about a payment that is still waiting, and adds what was paid for when it went through. */
function CheckPayment({ id, onDone }: { id: string; onDone: () => void }) {
  const b = useBillT();
  const { toast } = useToast();
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    const res = await billingApi.topUp(id);
    setBusy(false);
    if (!res.success || !res.data) return toast({ title: b("action_failed"), description: describeError(res), variant: "destructive" });
    if (res.data.status === "completed") toast({ title: b("check_paid") });
    else if (["failed", "cancelled", "expired"].includes(res.data.status)) toast({ title: b("check_failed") });
    else return toast({ title: b("check_waiting") });
    onDone();
  };
  return <Button size="sm" variant="outline" disabled={busy} onClick={() => void check()}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{b("check_payment")}</Button>;
}

/** `minutes` shows the columns of a minute purchase (what kind, how many, whether they are on the account) instead of the type. */
export function TransactionRows({ rows, onReceipt, minutes, onChanged }: { rows: TxRow[]; onReceipt: (ref: ReceiptRef) => void; minutes?: boolean; onChanged?: () => void }) {
  const b = useBillT();
  const added = (r: TxRow) => (r.status === "paid" ? b(r.credited ? "added_yes" : "added_soon") : r.status === "refunded" ? b("st_refunded") : b("added_no"));
  return (
    <Table className="stack-table">
      <TableHeader>
        <TableRow>
          <TableHead>{b("col_description")}</TableHead>
          <TableHead>{b("col_date")}</TableHead>
          {!minutes && <TableHead>{b("col_type")}</TableHead>}
          <TableHead>{b("col_reference")}</TableHead>
          <TableHead>{b("col_status")}</TableHead>
          {minutes && <TableHead>{b("col_added")}</TableHead>}
          <TableHead className="text-right">{b("col_amount")}</TableHead>
          <TableHead><span className="sr-only">{b("receipt")}</span></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((r) => (
          <TableRow key={`${r.kind}-${r.id}`}>
            <TableCell className="stack-main text-sm font-medium">
              {minutes && r.meter ? <>{b("pkg_minutes", { n: num(r.units ?? 0) })}<span className="block text-xs font-normal text-muted-foreground">{b(`pool_${r.meter}`)}</span></> : r.description}
            </TableCell>
            <TableCell className="whitespace-nowrap text-sm text-muted-foreground">{day(r.date)}</TableCell>
            {!minutes && <TableCell className="whitespace-nowrap text-sm">{b(`kind_${r.kind}`)}</TableCell>}
            <TableCell className="max-w-[14rem] break-all text-xs text-muted-foreground">{r.reference || r.number}</TableCell>
            <TableCell><StatusBadge status={r.status} /></TableCell>
            {minutes && <TableCell className="whitespace-nowrap text-sm" data-label={b("col_added")}>{added(r)}</TableCell>}
            <TableCell className="whitespace-nowrap text-sm font-medium tabular-nums lg:text-right">{Number(r.amount) ? money(r.amount, r.currency) : ""}</TableCell>
            <TableCell className="text-right">
              {r.receipt && <Button size="sm" variant="outline" onClick={() => onReceipt({ kind: r.kind, id: r.id })}>{b("receipt")}</Button>}
              {minutes && r.status === "pending" && onChanged && <CheckPayment id={r.id} onDone={onChanged} />}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

const KINDS = ["plan", "annual_fee", "minutes", "sms", "refund", "adjustment"] as const;
const STATUSES = ["paid", "pending", "failed", "refunded", "waived"] as const;
const EMPTY = { q: "", kind: "", status: "", from: "", to: "" };

/** All transactions, or with `minutes` only the purchases of calling minutes. */
export function Transactions({ onReceipt, reloadKey, minutes, onChanged }: { onReceipt: (ref: ReceiptRef) => void; reloadKey: number; minutes?: boolean; onChanged?: () => void }) {
  const b = useBillT();
  const { toast } = useToast();
  const empty = minutes ? { ...EMPTY, kind: "minutes" } : EMPTY;
  const [filters, setFilters] = useState(empty);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<TxPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<"pdf" | "csv" | null>(null);

  // The search box waits for a pause in typing.
  useEffect(() => {
    if (search === filters.q) return;
    const timer = setTimeout(() => { setPage(1); setFilters((f) => ({ ...f, q: search })); }, 350);
    return () => clearTimeout(timer);
  }, [search, filters.q]);

  const load = useCallback(() => {
    let cancelled = false;
    setLoading(true);
    void billingApi.transactions({ ...filters, page }).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (res.success && res.data) { setData(res.data); setError(null); } else setError(describeError(res));
    });
    return () => { cancelled = true; };
  }, [filters, page]);
  useEffect(load, [load, reloadKey]);

  const set = (patch: Partial<typeof EMPTY>) => { setPage(1); setFilters((f) => ({ ...f, ...patch })); };
  const save = async (format: "pdf" | "csv") => {
    setSaving(format);
    const ok = await billingApi.statement(filters, format);
    setSaving(null);
    if (!ok) toast({ title: b("download_failed"), variant: "destructive" });
  };
  const filtered = Object.entries(filters).some(([k, v]) => v && !(minutes && k === "kind"));
  const select = "h-10 w-full rounded-md border border-input bg-card px-3 text-sm";
  const first = data ? (data.page - 1) * data.page_size + 1 : 0;

  return (
    <div className="space-y-3.5">
      <div className="grid grid-cols-2 items-end gap-2 lg:flex">
        <Input type="search" className="col-span-2 lg:max-w-xs" value={search} onChange={(e) => setSearch(e.target.value)} placeholder={b("search")} aria-label={b("search")} />
        {!minutes && <select className={`${select} lg:w-40`} value={filters.kind} onChange={(e) => set({ kind: e.target.value })} aria-label={b("col_type")}>
          <option value="">{b("kind_all")}</option>{KINDS.map((k) => <option key={k} value={k}>{b(`kind_${k}`)}</option>)}
        </select>}
        <select className={`${select} lg:w-36`} value={filters.status} onChange={(e) => set({ status: e.target.value })} aria-label={b("col_status")}>
          <option value="">{b("st_all")}</option>{STATUSES.filter((k) => !minutes || k !== "waived").map((k) => <option key={k} value={k}>{b(`st_${k}`)}</option>)}
        </select>
        <label className="text-xs text-muted-foreground">{b("from")}<Input type="date" className="mt-0.5 min-w-0" value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} /></label>
        <label className="text-xs text-muted-foreground">{b("to")}<Input type="date" className="mt-0.5 min-w-0" value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} /></label>
        {filtered && <Button variant="ghost" onClick={() => { setSearch(""); setPage(1); setFilters(empty); }}>{b("clear")}</Button>}
      </div>
      {error && <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{error}<Button size="sm" variant="outline" onClick={() => load()}>{b("retry")}</Button></div>}
      {!data && !error && <Skeleton className="h-60" />}
      {data && !error && (
        <section className={`rounded-lg border border-border bg-card p-4 transition-opacity ${loading ? "opacity-60" : ""}`} aria-busy={loading}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-muted-foreground">
              {Object.entries(data.totals).map(([c, v]) => `${b("totals", { paid: money(v.paid, c) })}${Number(v.refunded) ? `, ${b("totals_refunded", { n: money(v.refunded, c) })}` : ""}`).join(" · ")}
            </p>
            {data.count > 0 && (
              <div className="flex gap-2">
                {(["pdf", "csv"] as const).map((f) => (
                  <Button key={f} size="sm" variant="outline" disabled={saving !== null} onClick={() => void save(f)}>
                    {saving === f ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : <Download className="mr-1.5 h-4 w-4" />}{b(`statement_${f}`)}
                  </Button>
                ))}
              </div>
            )}
          </div>
          {data.results.length ? <TransactionRows rows={data.results} onReceipt={onReceipt} minutes={minutes} onChanged={() => { load(); onChanged?.(); }} /> : <p className="py-6 text-center text-sm text-muted-foreground">{b(filtered ? "no_match" : minutes ? "no_purchases" : "no_transactions")}</p>}
          {data.count > data.page_size && (
            <div className="mt-3 flex items-center justify-between gap-2 text-sm text-muted-foreground">
              <span>{b("page_of", { from: first, to: Math.min(data.count, first + data.page_size - 1), count: data.count })}</span>
              <span className="flex gap-2">
                <Button size="sm" variant="outline" disabled={page <= 1 || loading} onClick={() => setPage(page - 1)}>{b("prev")}</Button>
                <Button size="sm" variant="outline" disabled={page * data.page_size >= data.count || loading} onClick={() => setPage(page + 1)}>{b("next")}</Button>
              </span>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
