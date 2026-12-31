// Billing & usage: what the organization has, what it used, what it paid, and where it buys more.
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { AlertCircle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageFrame } from "@/components/callcenter/PageFrame";
import { useBillT } from "@/components/billing/common";
import { AnnualFeeDialog, BuyMinutesDialog, ReceiptDialog, type ReceiptRef } from "@/components/billing/dialogs";
import { Overview } from "@/components/billing/Overview";
import { Transactions } from "@/components/billing/Transactions";
import { AlertChoices, CallingUsage, SmsUsagePanel } from "@/components/billing/Usage";
import { billingApi, type BillingOverview, type MinuteWallet } from "@/services/billingApi";
import { apiClient } from "@/lib/api";
import { describeError } from "@/services/callCenterApi";

const TABS = ["overview", "calling", "sms", "transactions", "alerts"] as const;
type Tab = (typeof TABS)[number];

export default function CallCenterBilling() {
  const b = useBillT();
  const [params, setParams] = useSearchParams();
  const wanted = params.get("tab") as Tab;
  const tab: Tab = TABS.includes(wanted) ? wanted : "overview";
  const [data, setData] = useState<BillingOverview | null>(null);
  const [wallet, setWallet] = useState<MinuteWallet | null>(null);
  const [walletError, setWalletError] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const [buying, setBuying] = useState(params.get("buy") === "minutes");
  const [payingFee, setPayingFee] = useState(false);
  const [receipt, setReceipt] = useState<ReceiptRef | null>(null);

  const load = useCallback(async () => {
    setError(null);
    setWalletError(false);
    const walletRequest = billingApi.wallet();
    const res = await billingApi.overview();
    if (res.success && res.data) setData(res.data);
    else setError(res.status === 403 ? b("only_admins") : describeError(res));
    // Two services answer this page. Someone in several organizations who never chose one can be read as working in a different
    // organization by each, so the one the app shows is chosen for both before any minutes appear.
    let minutes = await walletRequest;
    const org = res.data?.organization_id;
    if (org && minutes.data && minutes.data.tenant_id !== org && (await apiClient.switchTenant(org)).success) minutes = await billingApi.wallet();
    if (minutes.success && minutes.data && (!org || minutes.data.tenant_id === org)) setWallet(minutes.data);
    else setWalletError(true);
  }, [b]);
  useEffect(() => { void load(); }, [load, version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  const go = (next: string) => setParams(next === "overview" ? {} : { tab: next }, { replace: true });

  return (
    <PageFrame title={b("nav")} subtitle={b("subtitle")}>
      {error && !data ? (
        <div role="alert" className="flex flex-col items-center gap-3 rounded-lg border bg-card p-10 text-center">
          <AlertCircle className="h-9 w-9 text-destructive" />
          <p className="text-sm text-muted-foreground">{error}</p>
          <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="mr-1.5 h-3.5 w-3.5" />{b("retry")}</Button>
        </div>
      ) : (
        <Tabs value={tab} onValueChange={go}>
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            {TABS.map((k) => <TabsTrigger key={k} value={k} className="min-h-8">{b(`tab_${k}`)}</TabsTrigger>)}
          </TabsList>
          <TabsContent value="overview" className="mt-3.5">
            {data ? (
              <Overview
                data={data} wallet={wallet} walletError={walletError} onReload={reload} onBuyMinutes={() => setBuying(true)}
                onPayFee={() => setPayingFee(true)} onReceipt={setReceipt} onSeeAll={() => go("transactions")}
              />
            ) : <div className="space-y-3.5"><Skeleton className="h-36" /><Skeleton className="h-44" /><Skeleton className="h-44" /></div>}
          </TabsContent>
          <TabsContent value="calling" className="mt-3.5">{wallet || walletError ? <CallingUsage reloadKey={version} /> : <Skeleton className="h-60" />}</TabsContent>
          <TabsContent value="sms" className="mt-3.5"><SmsUsagePanel /></TabsContent>
          <TabsContent value="transactions" className="mt-3.5"><Transactions onReceipt={setReceipt} reloadKey={version} /></TabsContent>
          <TabsContent value="alerts" className="mt-3.5"><AlertChoices /></TabsContent>
        </Tabs>
      )}
      <BuyMinutesDialog
        open={buying} planActive={!data || ["active", "trial", "grace"].includes(data.plan.state)} onClose={() => setBuying(false)} onPaid={reload}
        onReceipt={(r) => { setBuying(false); setReceipt(r); }}
      />
      <AnnualFeeDialog fee={payingFee && data ? data.annual_fee : null} onClose={() => setPayingFee(false)} onPaid={reload} onReceipt={(r) => { setPayingFee(false); setReceipt(r); }} />
      <ReceiptDialog target={receipt} onClose={() => setReceipt(null)} />
    </PageFrame>
  );
}
