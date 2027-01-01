import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { accountApi, answerText, type AccountAnswer } from "@/lib/accountApi";
import { authInputClass, authLabelClass, authLinkClass, authPrimaryBtnClass } from "@/website/AuthShell";
import { useSiteLang } from "@/website/i18n";

interface Props {
  /** Seconds before a new code may be asked for. */
  wait?: number;
  /** Shown at the start, for example when the first code could not be sent. */
  notice?: string;
  send?: () => Promise<AccountAnswer>;
  verify?: (code: string) => Promise<AccountAnswer>;
  /** The number the code goes to; used when ``send`` and ``verify`` are not given. */
  phone?: string;
  onVerified: (answer: AccountAnswer, code: string) => void;
  onBack?: () => void;
  backLabel?: string;
}

/** The 6-digit code sent to a phone: enter it, or ask for a new one. */
export function PhoneCodeForm({ phone = "", wait = 60, notice = "", send, verify, onVerified, onBack, backLabel }: Props) {
  const { tr } = useSiteLang();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState<"" | "send" | "verify">("");
  const [error, setError] = useState(notice);
  const [info, setInfo] = useState("");
  const [left, setLeft] = useState(wait);

  useEffect(() => {
    if (left <= 0) return;
    const timer = window.setTimeout(() => setLeft((v) => v - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [left]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (code.length !== 6) {
      setError(tr("Enter the 6-digit code.", "Weka namba ya tarakimu 6."));
      return;
    }
    setBusy("verify");
    setError("");
    setInfo("");
    const answer = await (verify ? verify(code) : accountApi.verifyCode(phone, code));
    setBusy("");
    if (answer.ok) onVerified(answer, code);
    else {
      setError(answerText(answer, tr));
      // A lost connection is not a wrong code: keep what was typed.
      if (answer.status) setCode("");
    }
  };

  const again = async () => {
    if (busy || left > 0) return;
    setBusy("send");
    setError("");
    setInfo("");
    const answer = await (send ? send() : accountApi.sendCode(phone));
    setBusy("");
    if (answer.ok) {
      setCode("");
      setLeft(answer.wait || 60);
      setInfo(tr("We sent a new code.", "Tumetuma namba mpya."));
    } else {
      setLeft(answer.wait);
      setError(answerText(answer, tr));
    }
  };

  return (
    <form onSubmit={submit} className="space-y-4" noValidate>
      <div className="space-y-1.5">
        <label htmlFor="phone-code" className={cn("block", authLabelClass)}>{tr("Verification code", "Namba ya uthibitisho")}</label>
        <input
          id="phone-code"
          name="one-time-code"
          value={code}
          onChange={(e) => { setCode(e.target.value.replace(/\D/g, "").slice(0, 6)); setError(""); }}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          placeholder="••••••"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? "phone-code-error" : undefined}
          data-analytics-private
          className={cn(authInputClass, "text-center font-mono text-xl tracking-[0.4em]", error && "border-[#D92D20]")}
        />
        {error && <p id="phone-code-error" role="alert" className="text-sm text-[#B42318]">{error}</p>}
        {info && <p role="status" className="text-sm text-[#027A48]">{info}</p>}
      </div>
      <Button type="submit" className={authPrimaryBtnClass} disabled={!!busy} aria-busy={busy === "verify"}>
        {busy === "verify" ? tr("Checking…", "Inakagua…") : tr("Verify", "Thibitisha")}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
        {onBack ? <button type="button" onClick={onBack} className={cn("min-h-[32px]", authLinkClass)}>{backLabel ?? tr("Back", "Rudi")}</button> : <span />}
        <button type="button" onClick={() => void again()} disabled={!!busy || left > 0} className={cn("min-h-[32px] disabled:cursor-default disabled:text-[#475569] disabled:no-underline", authLinkClass)}>
          {busy === "send" ? tr("Sending…", "Inatuma…") : left > 0 ? tr(`New code in ${left} s`, `Namba mpya baada ya sek ${left}`) : tr("Send a new code", "Tuma namba mpya")}
        </button>
      </div>
    </form>
  );
}
