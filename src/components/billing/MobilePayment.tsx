// The payment half of a purchase: who pays, the prompt on their phone, and waiting until the server has confirmed the money.
// The page never decides that something is paid; it only asks the server.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AlertCircle, CheckCircle2, Loader2, Smartphone, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/hooks/useLanguage";
import { ccKey } from "@/i18n/callCenter";
import type { ApiResponse } from "@/lib/api";
import type { PayerInput } from "@/services/billingApi";
import { describeError, PAYMENT_PROVIDERS } from "@/services/callCenterApi";

const POLL_MS = 4000;
const GIVE_UP_AFTER_POLLS = 45; // about 3 minutes; the server keeps checking after the page stops
export type PaymentOutcome = "waiting" | "paid" | "failed";

interface Props {
  /** What the button says is being paid, e.g. "TZS 50,000". */
  amount: string;
  ready: boolean;
  start: (payer: PayerInput) => Promise<ApiResponse<{ id: string }>>;
  check: (id: string) => Promise<PaymentOutcome>;
  onPaid: (id: string) => void;
  /** Shown once the payment is confirmed. */
  success: ReactNode;
  onClose: () => void;
  /** What is being bought; hidden once the prompt has been sent. */
  children: ReactNode;
}

export function MobilePayment({ amount, ready, start, check, onPaid, success, onClose, children }: Props) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [stage, setStage] = useState<"form" | "sending" | "waiting" | "paid" | "failed" | "timeout">("form");
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState(user?.phone_number || user?.phone || "");
  const [provider, setProvider] = useState<string>("vodacom");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  const poll = (id: string, attempt: number) => {
    timer.current = setTimeout(async () => {
      const outcome = await check(id);
      if (!alive.current) return;
      if (outcome === "paid") {
        setStage("paid");
        onPaid(id);
      } else if (outcome === "failed") setStage("failed");
      else if (attempt >= GIVE_UP_AFTER_POLLS) setStage("timeout");
      else poll(id, attempt + 1);
    }, POLL_MS);
  };

  const submit = async () => {
    setStage("sending");
    setError(null);
    const res = await start({
      buyer_phone: phone, mobile_money_provider: provider, buyer_name: [user?.first_name, user?.last_name].filter(Boolean).join(" "), buyer_email: user?.email || "",
    });
    if (!alive.current) return;
    if (!res.success || !res.data) {
      setError(describeError(res));
      setStage("form");
      return;
    }
    setStage("waiting");
    poll(res.data.id, 1);
  };

  if (stage === "form" || stage === "sending") {
    const validPhone = /^(\+?255|0)[67]\d{8}$/.test(phone.replace(/[\s-]/g, ""));
    return (
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); void submit(); }}>
        {children}
        {ready && (
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1">
              <Label htmlFor="mp-phone">{t("cc.pay.phone")}</Label>
              <Input id="mp-phone" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="0744 963 858" inputMode="tel" autoComplete="tel" />
            </div>
            <div className="space-y-1">
              <Label htmlFor="mp-provider">{t("cc.pay.provider")}</Label>
              <Select value={provider} onValueChange={setProvider}>
                <SelectTrigger id="mp-provider"><SelectValue /></SelectTrigger>
                <SelectContent>{PAYMENT_PROVIDERS.map((p) => <SelectItem key={p} value={p}>{t(ccKey(`cc.pay.provider_${p}`))}</SelectItem>)}</SelectContent>
              </Select>
            </div>
          </div>
        )}
        {error && <p role="alert" className="flex items-start gap-1.5 rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive"><AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />{error}</p>}
        <Button type="submit" className="w-full" disabled={!ready || !validPhone || stage === "sending"}>
          {stage === "sending" ? <><Loader2 className="mr-1.5 h-4 w-4 animate-spin" />{t("cc.pay.sending")}</> : t("cc.pay.submit", { amount })}
        </Button>
      </form>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 py-6 text-center" aria-live="polite">
      {stage === "waiting" && (
        <>
          <Smartphone className="h-9 w-9 text-primary" />
          <h3 className="text-base font-semibold">{t("cc.pay.waiting_title")}</h3>
          <p className="text-sm text-muted-foreground">{t("cc.pay.waiting_desc", { phone })}</p>
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </>
      )}
      {stage === "paid" && <><CheckCircle2 className="h-9 w-9 text-green-600" />{success}<Button onClick={onClose}>{t("cc.pay.close")}</Button></>}
      {stage === "failed" && (
        <>
          <XCircle className="h-9 w-9 text-destructive" />
          <h3 className="text-base font-semibold">{t("cc.pay.failed_title")}</h3>
          <p className="text-sm text-muted-foreground">{t("cc.pay.failed_desc")}</p>
          <Button onClick={() => setStage("form")}>{t("cc.pay.try_again")}</Button>
        </>
      )}
      {stage === "timeout" && (
        <>
          <AlertCircle className="h-9 w-9 text-amber-500" />
          <p className="text-sm text-muted-foreground">{t("bill.pay_timeout")}</p>
          <Button onClick={onClose}>{t("cc.pay.close")}</Button>
        </>
      )}
    </div>
  );
}
