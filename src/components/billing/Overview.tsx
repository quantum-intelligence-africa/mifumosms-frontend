// Billing overview: plan, annual setup fee, calling minutes (usable and locked kept apart), SMS and the latest transactions.
import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Loader2, Lock } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { billingApi, type AnnualFee, type BillingOverview, type MinuteWallet } from "@/services/billingApi";
import { describeError } from "@/services/callCenterApi";
import { day, money, num, Panel, useBillT, whole, type BillT } from "./common";
import type { ReceiptRef } from "./dialogs";
import { TransactionRows } from "./Transactions";

interface Props {
  data: BillingOverview;
  wallet: MinuteWallet | null;
  walletError: boolean;
  onReload: () => void;
  onBuyMinutes: () => void;
  onPayFee: () => void;
  onReceipt: (ref: ReceiptRef) => void;
  onSeeAll: () => void;
}

function planLine(plan: BillingOverview["plan"], b: BillT): string {
  const date = day(plan.next_renewal);
  if (plan.state === "none") return "";
  if (plan.state === "trial") return b("trial_until", { date });
  if (plan.state === "grace") return b("grace_until", { date, until: day(plan.grace_until) });
  if (plan.state === "expired") return b("expired_on", { date });
  return b(plan.cancel_at_period_end ? "ends_on" : "renews_on", { date });
}

function feeLine(fee: AnnualFee, b: BillT): string {
  const amount = money(fee.amount, fee.currency);
  if (fee.state === "paid") return b(fee.waived ? "fee_waived" : "fee_paid", { date: day(fee.period_end) });
  if (fee.state === "exempt") return b("fee_exempt");
  if (fee.state === "none") return b("fee_none", { amount });
  return `${b(fee.state === "overdue" ? "fee_overdue" : "fee_due", { amount, date: day(fee.due_since) })}. ${fee.locks_on && !fee.locked ? b("fee_locks", { date: day(fee.locks_on) }) : ""}`;
}

export function Overview({ data, wallet, walletError, onReload, onBuyMinutes, onPayFee, onReceipt, onSeeAll }: Props) {
  const b = useBillT();
  const { toast } = useToast();
  const [stopping, setStopping] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const { plan, annual_fee: fee, sms } = data;
  const name = plan.subscription?.plan.name;
  const live = plan.state === "active" || plan.state === "grace";
  const feeOwed = fee.state === "due" || fee.state === "overdue";

  const change = async (cancel: boolean) => {
    setBusy(true);
    const res = await billingApi.stopPlan(cancel, reason);
    setBusy(false);
    if (!res.success) return toast({ title: b("action_failed"), description: describeError(res), variant: "destructive" });
    setStopping(false);
    toast({ title: b(cancel ? "cancelled" : "resumed") });
    onReload();
  };

  return (
    <div className="space-y-3.5">
      {wallet?.purchased.locked && (
        <p role="status" className="flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
          <Lock className="mt-0.5 h-4 w-4 shrink-0" />
          {b(wallet.purchased.lock_reason === "subscription" ? "locked_subscription" : wallet.purchased.lock_reason === "annual_fee" ? "locked_annual_fee" : "locked_other", { n: whole(wallet.purchased.locked_minutes) })}
        </p>
      )}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <Panel
          title={b("plan")}
          badge={<Badge variant={plan.state === "expired" ? "destructive" : "outline"}>{b(`state_${plan.state}`)}</Badge>}
          actions={<>
            {(plan.state === "expired" || live) && <Button size="sm" asChild><Link to="/call-center/plans">{b("renew")}</Link></Button>}
            <Button size="sm" variant={plan.state === "none" || plan.state === "trial" ? "default" : "outline"} asChild>
              <Link to="/call-center/plans">{b(plan.state === "none" || plan.state === "trial" ? "choose_plan" : "upgrade")}</Link>
            </Button>
          </>}
        >
          <p className="text-lg font-semibold">{name ?? b("no_plan")}</p>
          {planLine(plan, b) && <p className={`text-sm ${plan.state === "grace" || plan.state === "expired" ? "text-destructive" : "text-muted-foreground"}`}>{planLine(plan, b)}</p>}
          {plan.upcoming && <p className="text-sm text-muted-foreground">{b("upcoming", { plan: plan.upcoming.plan, date: day(plan.upcoming.starts) })}</p>}
          {live && (
            <Button variant="link" size="sm" className="mt-1 h-auto min-h-8 px-0 text-muted-foreground" disabled={busy} onClick={() => (plan.cancel_at_period_end ? void change(false) : setStopping(true))}>
              {b(plan.cancel_at_period_end ? "resume" : "cancel")}
            </Button>
          )}
          {fee.state !== "off" && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t pt-3">
              <div className="min-w-0">
                <p className="text-sm font-medium">{b("fee")}</p>
                <p className={`text-sm ${feeOwed ? "text-destructive" : "text-muted-foreground"}`}>{feeLine(fee, b)}</p>
              </div>
              {feeOwed && <Button size="sm" variant="outline" onClick={onPayFee}>{b("fee_pay")}</Button>}
            </div>
          )}
        </Panel>
        <Panel title={b("sms")} actions={<Button size="sm" variant="outline" asChild><Link to="/sms/purchase">{b("buy_sms")}</Link></Button>}>
          <p className="text-lg font-semibold tabular-nums">{num(sms.balance)}</p>
          <p className="text-sm text-muted-foreground">{b("sms_used_30", { n: num(sms.used_30_days) })}</p>
          <p className="text-sm text-muted-foreground">{sms.expiry_days ? b("sms_expiry", { n: sms.expiry_days }) : b("sms_no_expiry")}</p>
        </Panel>
      </div>

      <Panel title={b("minutes")} actions={<Button size="sm" onClick={onBuyMinutes}>{b("buy_minutes")}</Button>}>
        {walletError && <p className="flex items-start gap-1.5 text-sm text-destructive"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{b("minutes_failed")}</p>}
        {!wallet && !walletError && <Skeleton className="h-28" />}
        {wallet && <Minutes wallet={wallet} b={b} />}
      </Panel>

      <Panel title={b("recent")} actions={data.recent.length > 0 && <Button size="sm" variant="ghost" onClick={onSeeAll}>{b("see_all")}</Button>}>
        {data.recent.length ? <TransactionRows rows={data.recent.slice(0, 5)} onReceipt={onReceipt} /> : <p className="text-sm text-muted-foreground">{b("no_transactions")}</p>}
      </Panel>

      <AlertDialog open={stopping} onOpenChange={setStopping}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{b("cancel_title")}</AlertDialogTitle>
            <AlertDialogDescription>{b("cancel_desc", { date: day(plan.next_renewal) })}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-1">
            <Label htmlFor="stop-reason">{b("cancel_reason")}</Label>
            <Input id="stop-reason" value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel>{b("cancel_keep")}</AlertDialogCancel>
            <Button variant="destructive" disabled={busy} onClick={() => void change(true)}>{busy && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}{b("cancel_confirm", { date: day(plan.next_renewal) })}</Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

/** Included, purchased and locked minutes side by side per direction, with what can really be used at the bottom. */
function Minutes({ wallet, b }: { wallet: MinuteWallet; b: BillT }) {
  const { meters, purchased } = wallet;
  const anyLocked = meters.some((m) => m.purchased_locked > 0);
  const included = (m: MinuteWallet["meters"][number]) => (m.limit === null ? b("no_limit") : b("of", { left: whole(m.remaining ?? 0), total: whole(m.limit) }));
  const cell = "px-2 py-2 text-right tabular-nums first:pl-0 last:pr-0";
  return (
    <>
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-xs text-muted-foreground">
            <th className="py-1.5 text-left font-medium"><span className="sr-only">{b("minutes")}</span></th>
            {meters.map((m) => <th key={m.meter} scope="col" className="px-2 py-1.5 text-right font-medium last:pr-0">{b(`pool_${m.meter}`)}</th>)}
          </tr>
        </thead>
        <tbody>
          <tr className="border-b"><th scope="row" className="py-2 text-left font-normal">{b("row_included")}</th>{meters.map((m) => <td key={m.meter} className={cell}>{included(m)}</td>)}</tr>
          <tr className="border-b"><th scope="row" className="py-2 text-left font-normal">{b("row_purchased")}</th>{meters.map((m) => <td key={m.meter} className={cell}>{whole(m.purchased_usable)}</td>)}</tr>
          {anyLocked && (
            <tr className="border-b text-amber-800 dark:text-amber-200">
              <th scope="row" className="py-2 text-left font-normal"><Lock className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{b("row_locked")}</th>
              {meters.map((m) => <td key={m.meter} className={cell}>{whole(m.purchased_locked)}</td>)}
            </tr>
          )}
          <tr className="font-semibold">
            <th scope="row" className="py-2 text-left">{b("row_total")}</th>
            {meters.map((m) => <td key={m.meter} className={cell}>{m.limit === null ? b("no_limit") : whole((m.remaining ?? 0) + m.purchased_usable)}</td>)}
          </tr>
        </tbody>
      </table>
      <p className="mt-2 text-xs text-muted-foreground">
        {b("never_expire")}{meters.length > 1 && purchased.balances.shared > 0 ? ` ${b("shared_note", { n: whole(purchased.balances.shared) })}` : ""}
      </p>
    </>
  );
}
