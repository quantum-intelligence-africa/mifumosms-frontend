// Calling minutes per direction: what the plan gives, what was bought, what was used and what is left, with the button that buys more.
// Shown on Plans & usage and on Billing. Every number comes from the call service; nothing is worked out from a guess here.
import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { apiClient } from "@/lib/api";
import { billingApi, type MinuteMeter, type MinutePool, type MinuteWallet } from "@/services/billingApi";
import { day, Panel, useBillT, whole } from "./common";

/** From this share of everything usable on, the balance is called low (the server's own alerts have their own levels). */
const LOW_PERCENT = 80;

/** The balances, kept to the organization the page shows. `ready` is false until the first answer, good or bad. */
export function useMinuteWallet(organizationId?: string) {
  const [wallet, setWallet] = useState<MinuteWallet | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async () => {
    setFailed(false);
    const [first, shop] = await Promise.all([billingApi.wallet(), organizationId ? null : billingApi.shop()]);
    // Two services answer this page. Someone in several organizations who never chose one can be read as working in a different
    // organization by each, so the one the app shows is chosen for both before any minutes appear.
    const org = organizationId ?? shop?.data?.organization_id;
    let res = first;
    if (org && res.data && res.data.tenant_id !== org && (await apiClient.switchTenant(org)).success) res = await billingApi.wallet();
    if (res.success && res.data && (!org || res.data.tenant_id === org)) setWallet(res.data);
    else setFailed(true);
  }, [organizationId]);
  useEffect(() => { void load(); }, [load]);
  return { wallet, failed, reload: load };
}

function Meter({ m, onBuy }: { m: MinuteMeter; onBuy: () => void }) {
  const b = useBillT();
  const unlimited = m.limit === null;
  const left = unlimited ? null : m.usable_total ?? (m.remaining ?? 0) + m.purchased_usable;
  const bought = m.purchased_balance + m.purchased_used;
  const state = unlimited ? "" : m.exhausted ? "out" : (m.total_percent ?? 0) >= LOW_PERCENT ? "low" : "";
  const rows: Array<[string, string]> = [
    [b("vm_allowance"), unlimited ? b("no_limit") : whole(m.limit ?? 0)],
    [b("vm_purchased"), whole(bought)],
    [b("vm_used"), Math.ceil(m.used).toLocaleString("en-US")],
    ...(m.purchased_locked > 0 ? [[b("row_locked"), whole(m.purchased_locked)] as [string, string]] : []),
    ...(m.uncovered > 0 ? [[b("vm_uncovered"), whole(m.uncovered)] as [string, string]] : []),
  ];
  return (
    <div className="min-w-0 rounded-md border border-border p-3">
      <h4 className="text-sm font-medium">{b(`vm_${m.meter}`)}</h4>
      <p className="mt-0.5 flex items-baseline gap-1.5">
        <strong className={`text-xl font-semibold tabular-nums ${state === "out" ? "text-destructive" : ""}`}>{left === null ? b("no_limit") : whole(left)}</strong>
        {left !== null && <span className="text-sm text-muted-foreground">{b("vm_remaining")}</span>}
      </p>
      <dl className="mt-2 divide-y text-sm">
        {rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-1"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{v}</dd></div>)}
      </dl>
      {state && (
        <p role="status" className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-amber-800 dark:text-amber-200">
          <AlertTriangle className="h-4 w-4 shrink-0" />{b(state === "out" ? "vm_out" : "vm_low")}
          <Button variant="link" className="h-auto min-h-0 p-0 text-sm" onClick={onBuy}>{b("vm_more")}</Button>
        </p>
      )}
      {!unlimited && <p className="mt-2 text-xs text-muted-foreground">{b("vm_resets", { date: day(m.period_end) })}</p>}
    </div>
  );
}

export function VoiceMinutes({ wallet, failed, onRetry, onBuy }: { wallet: MinuteWallet | null; failed: boolean; onRetry: () => void; onBuy: (pool?: MinutePool) => void }) {
  const b = useBillT();
  const bought = wallet?.purchased;
  return (
    <Panel title={b("minutes")} actions={<Button size="sm" onClick={() => onBuy()}>{b("buy_minutes")}</Button>}>
      {failed && !wallet && (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-destructive">{b("minutes_failed")}<Button size="sm" variant="outline" onClick={onRetry}>{b("retry")}</Button></div>
      )}
      {!wallet && !failed && <div className="grid gap-3 sm:grid-cols-2"><Skeleton className="h-48" /><Skeleton className="h-48" /></div>}
      {wallet && bought && (
        <>
          {bought.locked && (
            <p role="status" className="mb-3 flex items-start gap-2 rounded-md border border-amber-300 bg-amber-50 p-2.5 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              {b(bought.lock_reason === "subscription" ? "locked_subscription" : bought.lock_reason === "annual_fee" ? "locked_annual_fee" : "locked_other", { n: whole(bought.locked_minutes) })}
            </p>
          )}
          <div className={`grid gap-3 ${wallet.meters.length > 1 ? "sm:grid-cols-2" : ""}`}>
            {wallet.meters.map((m) => <Meter key={m.meter} m={m} onBuy={() => onBuy(m.meter)} />)}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            {b("never_expire")}{wallet.meters.length > 1 && bought.balances.shared > 0 ? ` ${b("shared_note", { n: whole(bought.balances.shared) })}` : ""}
          </p>
        </>
      )}
    </Panel>
  );
}
