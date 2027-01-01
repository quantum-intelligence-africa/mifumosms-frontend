import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneCodeForm } from "@/components/auth/PhoneCodeForm";
import { useAuth } from "@/contexts/AuthContext";
import { accountApi, answerText, type AccountAnswer } from "@/lib/accountApi";
import { AuthField, AuthShell, authLinkClass, authPrimaryBtnClass } from "@/website/AuthShell";
import { useSiteLang } from "@/website/i18n";

/** Finish a sign-up that stopped before the phone code was entered. */
const Smsactivation = () => {
  const { tr } = useSiteLang();
  const { startSession } = useAuth();
  const navigate = useNavigate();
  const given = useLocation().state?.phoneNumber;
  const known = typeof given === "string" ? given : ""; // checked like a typed number when the code is asked for
  const [phone, setPhone] = useState(known);
  const [step, setStep] = useState<"phone" | "code">("phone");
  const [wait, setWait] = useState(60);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Older versions kept these in the browser; the number of a person has no reason to stay there.
  useEffect(() => {
    ["pending_email_activation", "pending_phone_activation", "pending_verification_method"].forEach((k) => localStorage.removeItem(k));
  }, []);

  const send = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { accountMobile } = await import("@/utils/phone");
    const number = accountMobile(phone);
    if (!number) return setError(tr("Enter a valid phone number.", "Weka namba sahihi ya simu."));
    setBusy(true);
    const answer = await accountApi.sendCode(number);
    setBusy(false);
    if (!answer.ok) return setError(answerText(answer, tr));
    setPhone(number);
    setWait(answer.wait || 60);
    setStep("code");
  };

  const verified = (answer: AccountAnswer) => {
    if (answer.tokens && answer.user) {
      startSession(answer.tokens, answer.user);
      navigate("/dashboard", { replace: true });
    } else navigate("/login", { replace: true });
  };

  return (
    <AuthShell
      title={tr("Verify your phone number", "Thibitisha namba yako ya simu")}
      subtitle={step === "code"
        ? tr(`If ${phone} is waiting for verification, we sent it a 6-digit code.`, `Kama ${phone} inasubiri uthibitisho, tumeitumia namba ya tarakimu 6.`)
        : tr("Verify your phone number to continue.", "Thibitisha namba yako ya simu ili kuendelea.")}
    >
      {step === "phone" ? (
        <form onSubmit={send} className="space-y-5" noValidate>
          <AuthField
            id="phone" name="phone" type="tel" inputMode="tel" icon={Phone} label={tr("Phone number", "Namba ya simu")} placeholder="0712 345 678" autoComplete="tel"
            value={phone} error={error || undefined} onChange={(e) => { setPhone(e.target.value); setError(""); }}
            hint={tr("We'll send a verification code to this number.", "Tutatuma namba ya uthibitisho kwa simu hii.")}
          />
          <Button type="submit" className={authPrimaryBtnClass} disabled={busy} aria-busy={busy}>
            {busy ? tr("Sending…", "Inatuma…") : tr("Send code", "Tuma namba")}
          </Button>
        </form>
      ) : (
        <PhoneCodeForm phone={phone} wait={wait} onVerified={verified} onBack={() => setStep("phone")} backLabel={tr("Change number", "Badilisha namba")} />
      )}
      <p className="mt-6 text-center text-sm text-[#475569]">
        <Link to="/login" className={authLinkClass}>{tr("Back to sign in", "Rudi kuingia")}</Link>
      </p>
    </AuthShell>
  );
};

export default Smsactivation;
