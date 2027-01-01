// Billing overview: plan, annual setup fee, calling minutes (usable and locked kept apart), SMS and the latest transactions.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/hooks/use-toast";
import { billingApi, type AnnualFee, type BillingOverview, type MinutePool, type MinuteWallet } from "@/services/billingApi";
import { describeError } from "@/services/callCenterApi";
import { day, money, num, Panel, useBillT, type BillT } from "./common";
import type { ReceiptRef } from "./dialogs";
import { TransactionRows } from "./Transactions";
import { VoiceMinutes } from "./VoiceMinutes";

interface Props {
  data: BillingOverview;
  wallet: MinuteWallet | null;
  walletError: boolean;
  onReload: () => void;
  onBuyMinutes: (pool?: MinutePool) => void;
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

      <VoiceMinutes wallet={wallet} failed={walletError} onRetry={onReload} onBuy={onBuyMinutes} />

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
