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
import { billingApi, type AnnualFee, type MinuteShop, type Receipt, type TopUp } from "@/services/billingApi";
import { cn } from "@/lib/utils";
import { dayTime, money, num, StatusBadge, useBillT } from "./common";
import { MobilePayment } from "./MobilePayment";

export interface ReceiptRef { kind: string; id: string }

export function BuyMinutesDialog({ open, planActive, onClose, onPaid, onReceipt }: {
  open: boolean; planActive: boolean; onClose: () => void; onPaid: () => void; onReceipt: (ref: ReceiptRef) => void;
}) {
  const b = useBillT();
  const [shop, setShop] = useState<MinuteShop | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [choice, setChoice] = useState<string>("");
  const [amount, setAmount] = useState("");
  const [bought, setBought] = useState<TopUp | null>(null);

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
      setShop(res.data);
      setChoice((res.data.packages.find((p) => p.is_popular) ?? res.data.packages[0])?.id ?? "custom");
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  const custom = shop?.custom;
  const pack = shop?.packages.find((p) => p.id === choice);
  const paying = pack ? Number(pack.price) : Number(amount);
  // Only a preview: the server works out the minutes again from its own price.
  const minutes = pack ? pack.minutes : custom && paying > 0 ? Math.floor(paying / custom.tzs_per_minute) : 0;
  const ready = pack ? true : !!custom?.available && paying >= custom.min_amount && paying <= custom.max_amount;
  const nothing = shop && !shop.packages.length && !custom?.available;
  const currency = pack?.currency ?? "TZS";

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{b("buy_title")}</DialogTitle>
          <DialogDescription>{b("buy_desc")}</DialogDescription>
        </DialogHeader>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {!shop && !error && <div className="space-y-2"><Skeleton className="h-14" /><Skeleton className="h-14" /><Skeleton className="h-14" /></div>}
        {nothing && <p className="text-sm text-muted-foreground">{b("buy_none")}</p>}
        {shop && !nothing && (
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
                <h3 className="text-base font-semibold">{b("paid_minutes", { n: num(bought.minutes) })}</h3>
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
            <fieldset className="space-y-2">
              <legend className="sr-only">{b("buy_title")}</legend>
              {shop.packages.map((p) => (
                <label key={p.id} className={cn("flex cursor-pointer items-center gap-3 rounded-md border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", choice === p.id ? "border-primary bg-primary/5" : "border-border")}>
                  <input type="radio" name="minute-package" className="h-4 w-4 shrink-0 accent-primary" checked={choice === p.id} onChange={() => setChoice(p.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium">{b("pkg_minutes", { n: num(p.minutes) })}{p.is_popular && <Badge variant="secondary">{b("pkg_popular")}</Badge>}</span>
                    <span className="block text-xs text-muted-foreground">{p.name} · {b(`pool_${p.meter}`)}{p.description ? ` · ${p.description}` : ""}</span>
                  </span>
                  <span className="text-right">
                    <span className="block text-sm font-semibold">{money(p.price, p.currency)}</span>
                    {p.per_minute && <span className="block text-xs text-muted-foreground">{b("pkg_rate", { amount: money(p.per_minute, p.currency) })}</span>}
                  </span>
                </label>
              ))}
              {custom?.available && (
                <label className={cn("flex cursor-pointer items-center gap-3 rounded-md border p-3", choice === "custom" ? "border-primary bg-primary/5" : "border-border")}>
                  <input type="radio" name="minute-package" className="h-4 w-4 shrink-0 accent-primary" checked={choice === "custom"} onChange={() => setChoice("custom")} />
                  <span className="flex-1 text-sm font-medium">{b("custom")}<span className="block text-xs font-normal text-muted-foreground">{b(`pool_${custom.meter}`)}</span></span>
                  <span className="text-xs text-muted-foreground">{b("pkg_rate", { amount: money(custom.tzs_per_minute) })}</span>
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
            {ready && <p className="rounded-md bg-muted px-3 py-2 text-sm font-medium">{b("review", { amount: money(paying, currency), n: num(minutes) })}</p>}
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
