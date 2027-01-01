// Buying minutes, paying the annual setup fee, and reading a receipt.
import { useEffect, useState } from "react";
import { AlertCircle, Download, Lock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { describeError } from "@/services/callCenterApi";
import { billingApi, type AnnualFee, type MinutePool, type MinuteShop, type Receipt, type TopUp } from "@/services/billingApi";
import { cn } from "@/lib/utils";
import { dayTime, money, num, StatusBadge, useBillT } from "./common";
import { MobilePayment } from "./MobilePayment";

const POOLS: MinutePool[] = ["inbound", "outbound", "shared"];

export interface ReceiptRef { kind: string; id: string }

const CREDIT_POLL_MS = 10_000;
const CREDIT_POLLS = 18; // about 3 minutes; the call service adds paid minutes once a minute

export function BuyMinutesDialog({ open, pool, planActive, onClose, onPaid, onReceipt }: {
  open: boolean; /** The kind of minutes to start with. */ pool?: MinutePool; planActive: boolean; onClose: () => void; onPaid: () => void; onReceipt: (ref: ReceiptRef) => void;
}) {
  const b = useBillT();
  const [shop, setShop] = useState<MinuteShop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [type, setType] = useState<MinutePool>("inbound");
  const [choice, setChoice] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [bought, setBought] = useState<TopUp | null>(null);

  const typesOf = (s: MinuteShop) => POOLS.filter((k) => s.packages.some((p) => p.meter === k) || (s.custom.available && s.custom.meter === k));
  const pick = (s: MinuteShop, k: MinutePool) => {
    const mine = s.packages.filter((p) => p.meter === k);
    setType(k);
    setChoice((mine.find((p) => p.is_popular) ?? mine[0])?.id ?? "custom");
  };

  useEffect(() => {
    if (!open) return;
    setShop(null);
    setError(null);
    setBought(null);
    setAmount("");
    let cancelled = false;
    void billingApi.shop().then((res) => {
      if (cancelled) return;
      if (!res.success || !res.data) return setError(describeError(res));
      const types = typesOf(res.data);
      setShop(res.data);
      pick(res.data, pool && types.includes(pool) ? pool : types[0] ?? "inbound");
    });
    return () => {
      cancelled = true;
    };
  }, [open, pool]);

  // Paid, but the minutes arrive a moment later: keep asking until the server says they are on the account.
  const waitingFor = open && bought?.status === "completed" && !bought.credited ? bought.id : null;
  useEffect(() => {
    if (!waitingFor) return;
    let tries = 0;
    const timer = setInterval(async () => {
      if (++tries > CREDIT_POLLS) return clearInterval(timer);
      const res = await billingApi.topUp(waitingFor);
      if (res.data?.credited) { clearInterval(timer); setBought(res.data); onPaid(); }
    }, CREDIT_POLL_MS);
    return () => clearInterval(timer);
  }, [waitingFor, onPaid]);

  const types = shop ? typesOf(shop) : [];
  const packages = shop?.packages.filter((p) => p.meter === type) ?? [];
  const custom = shop?.custom.available && shop.custom.meter === type ? shop.custom : null;
  const pack = packages.find((p) => p.id === choice);
  const paying = pack ? Number(pack.price) : Number(amount);
  // Only a preview: the server works out the minutes and the price again from its own catalogue.
  const minutes = pack ? pack.minutes : custom && paying > 0 ? Math.floor(paying / custom.tzs_per_minute) : 0;
  const ready = pack ? true : !!custom && paying >= custom.min_amount && paying <= custom.max_amount;
  const currency = pack?.currency ?? "TZS";
  const rate = pack ? pack.per_minute : custom?.tzs_per_minute;
  const option = (on: boolean) => cn("flex cursor-pointer items-center gap-3 rounded-md border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", on ? "border-primary bg-primary/5" : "border-border");

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{b("buy_title")}</DialogTitle>
          <DialogDescription>{b("buy_desc")}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!shop && !error && <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
        {shop && !types.length && <p className="text-sm text-muted-foreground">{b("buy_none")}</p>}
        {shop && types.length > 0 && (
          <MobilePayment
            amount={ready ? money(paying, currency) : ""}
            ready={ready}
            start={(payer) => billingApi.buyMinutes(pack ? { package_id: pack.id } : { amount: paying }, payer)}
            check={async (id) => {
              const res = await billingApi.topUp(id);
              if (res.data) setBought(res.data);
              return res.data?.status === "completed" ? "paid" : ["failed", "cancelled", "expired"].includes(res.data?.status ?? "") ? "failed" : "waiting";
            }}
            onPaid={onPaid}
            onClose={onClose}
            success={bought && (
              <>
                <h3 className="text-base font-semibold">{b(bought.credited ? "paid_minutes" : "paid_confirmed", { n: num(bought.minutes) })}</h3>
                <p className="text-sm text-muted-foreground">{b(bought.credited ? "paid_minutes_desc" : "paid_minutes_wait")}</p>
                <Button variant="outline" onClick={() => onReceipt({ kind: "minutes", id: bought.id })}>{b("see_receipt")}</Button>
              </>
            )}
          >
            {!planActive && (
              <p className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
                <Lock className="mt-0.5 h-4 w-4 shrink-0" />{b("buy_locked")}
              </p>
            )}
            {types.length > 1 && (
              <fieldset>
                <legend className="mb-1 text-sm font-medium">{b("buy_type")}</legend>
                <div className="flex flex-wrap gap-2">
                  {types.map((k) => (
                    <label key={k} className={cn("flex min-h-10 flex-1 cursor-pointer items-center justify-center whitespace-nowrap rounded-md border px-3 text-sm font-medium has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", type === k ? "border-primary bg-primary/5 font-semibold text-primary" : "border-border")}>
                      <input type="radio" name="minute-type" className="sr-only" checked={type === k} onChange={() => pick(shop, k)} />{b(`pool_${k}`)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">{types.length > 1 ? b("buy_package") : `${b("buy_package")}: ${b(`pool_${type}`)}`}</legend>
              {packages.map((p) => (
                <label key={p.id} className={option(choice === p.id)}>
                  <input type="radio" name="minute-package" className="h-4 w-4 shrink-0 accent-primary" checked={choice === p.id} onChange={() => setChoice(p.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">{b("pkg_minutes", { n: num(p.minutes) })}{p.is_popular && <Badge variant="secondary">{b("pkg_popular")}</Badge>}</span>
                    <span className="block text-xs text-muted-foreground">{p.name}{p.description ? ` · ${p.description}` : ""}</span>
                  </span>
                  <span className="shrink-0 text-sm font-semibold">{money(p.price, p.currency)}</span>
                </label>
              ))}
              {custom && (
                <label className={option(choice === "custom")}>
                  <input type="radio" name="minute-package" className="h-4 w-4 shrink-0 accent-primary" checked={choice === "custom"} onChange={() => setChoice("custom")} />
                  <span className="flex-1 text-sm font-medium">{b("custom")}</span>
                </label>
              )}
            </fieldset>
            {choice === "custom" && custom && (
              <div className="space-y-1">
                <Label htmlFor="bm-amount">{b("custom_amount", { currency: "TZS" })}</Label>
                <Input id="bm-amount" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} inputMode="numeric" aria-describedby="bm-help" />
                <p id="bm-help" className="text-xs text-muted-foreground">
                  {ready ? b("custom_gives", { n: num(minutes) }) : b("custom_range", { min: money(custom.min_amount), max: money(custom.max_amount) })}
                </p>
              </div>
            )}
            {ready && (
              <dl className="divide-y rounded-md bg-muted px-3 text-sm" aria-label={b("sum_title")}>
                {([
                  [b("sum_minutes"), `${num(minutes)} (${b(`pool_${type}`).toLowerCase()})`],
                  ...(rate ? [[b("sum_unit"), money(rate, currency)]] : []),
                  [b("sum_subtotal"), money(paying, currency)],
                  [b("sum_tax"), b("sum_tax_none")],
                ] as Array<[string, string]>).map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1.5"><dt className="text-muted-foreground">{k}</dt><dd className="text-right">{v}</dd></div>)}
                <div className="flex justify-between gap-3 py-1.5 font-semibold"><dt>{b("sum_total")}</dt><dd>{money(paying, currency)}</dd></div>
              </dl>
            )}
          </MobilePayment>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function AnnualFeeDialog({ fee, onClose, onPaid, onReceipt }: { fee: AnnualFee | null; onClose: () => void; onPaid: () => void; onReceipt: (ref: ReceiptRef) => void }) {
  const b = useBillT();
  const [paidId, setPaidId] = useState("");
  return (
    <Dialog open={!!fee} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{b("pay_title_fee")}</DialogTitle>
          <DialogDescription>{fee ? b("fee_every", { n: fee.months }) : ""}</DialogDescription>
        </DialogHeader>
        {fee && (
          <MobilePayment
            amount={money(fee.amount, fee.currency)}
            ready
            start={(payer) => billingApi.payAnnualFee(payer)}
            check={async (id) => (await billingApi.annualFeePayment(id)).data?.outcome ?? "waiting"}
            onPaid={(id) => { setPaidId(id); onPaid(); }}
            onClose={onClose}
            success={<>
              <h3 className="text-base font-semibold">{b("paid_fee")}</h3>
              <Button variant="outline" onClick={() => onReceipt({ kind: "annual_fee", id: paidId })}>{b("see_receipt")}</Button>
            </>}
          >
            <p className="flex justify-between rounded-md border p-3 text-sm font-semibold"><span>{b("fee")}</span><span>{money(fee.amount, fee.currency)}</span></p>
          </MobilePayment>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function ReceiptDialog({ target, onClose }: { target: ReceiptRef | null; onClose: () => void }) {
  const b = useBillT();
  const { toast } = useToast();
  const [data, setData] = useState<Receipt | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    setData(null);
    setError(null);
    if (!target) return;
    let cancelled = false;
    void billingApi.receipt(target.kind, target.id).then((res) => {
      if (cancelled) return;
      if (res.success && res.data) setData(res.data);
      else setError(describeError(res));
    });
    return () => {
      cancelled = true;
    };
  }, [target]);
  const save = async () => {
    if (!data) return;
    setSaving(true);
    const ok = await billingApi.receiptPdf(data.kind, data.id, data.number);
    setSaving(false);
    if (!ok) toast({ title: b("download_failed"), variant: "destructive" });
  };
  return (
    <Dialog open={!!target} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{data ? b("receipt_title", { number: data.number }) : b("receipt")}</DialogTitle>
          <DialogDescription>{data ? `${data.brand} · ${dayTime(data.date)}` : ""}</DialogDescription>
        </DialogHeader>
        {!data && !error && <Skeleton className="h-40" />}
        {error && <p role="alert" className="flex items-start gap-1.5 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
        {data && (
          <>
            <dl className="divide-y text-sm">
              {([
                [b("col_description"), data.description],
                [b("col_amount"), <strong key="a">{money(data.amount, data.currency)}</strong>],
                [b("col_status"), <StatusBadge key="s" status={data.status} />],
                [b("receipt_for"), `${data.bill_to.name}${data.organization !== data.bill_to.name ? ` (${data.organization})` : ""}`],
                [b("receipt_method"), data.method],
                [b("col_reference"), data.reference],
              ] as const).filter(([, v]) => v).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4 py-2"><dt className="text-muted-foreground">{k}</dt><dd className="min-w-0 break-words text-right">{v}</dd></div>
              ))}
            </dl>
            {Number(data.credit_applied) > 0 && <p className="text-xs text-muted-foreground">{b("receipt_credit", { amount: money(data.credit_applied, data.currency) })}</p>}
            {data.refunded_amount && <p className="text-xs text-muted-foreground">{b("receipt_refunded", { amount: money(data.refunded_amount, data.currency) })}</p>}
            <DialogFooter><Button variant="outline" onClick={save} disabled={saving}><Download className="mr-1.5 h-4 w-4" />{b("receipt_download")}</Button></DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
