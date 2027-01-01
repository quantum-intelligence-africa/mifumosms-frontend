import { useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, Mail, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PhoneCodeForm } from "@/components/auth/PhoneCodeForm";
import { NewPasswordFields, newPasswordErrors, type NewPassword } from "@/components/auth/NewPasswordFields";
import { accountApi, answerText } from "@/lib/accountApi";
import { AuthField, AuthShell, authLinkClass, authPrimaryBtnClass } from "@/website/AuthShell";
import { useSiteLang } from "@/website/i18n";

type Step = "phone" | "code" | "password" | "email" | "emailSent" | "done";

/** A new password, with a code sent to the phone or a link sent to the email. The answers never say whether an account exists. */
const ForgotPassword = () => {
  const { tr } = useSiteLang();
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [next, setNext] = useState<NewPassword>({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Partial<NewPassword>>({});
  const [error, setError] = useState("");
  const [wait, setWait] = useState(60);
  const [busy, setBusy] = useState(false);

  const go = (to: Step) => { setError(""); setErrors({}); setStep(to); };

  const sendCode = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const { accountMobile } = await import("@/utils/phone");
    const number = accountMobile(phone);
    if (!number) return setError(tr("Enter a valid phone number.", "Weka namba sahihi ya simu."));
    setBusy(true);
    const answer = await accountApi.forgotBySms(number);
    setBusy(false);
    if (!answer.ok) return setError(answerText(answer, tr));
    setPhone(number);
    setWait(answer.wait || 60);
    go("code");
  };

  const sendLink = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email.trim())) return setError(tr("Enter a valid email address.", "Weka barua pepe sahihi."));
    setBusy(true);
    const answer = await accountApi.forgotByEmail(email.trim());
    setBusy(false);
    if (!answer.ok) return setError(answerText(answer, tr));
    go("emailSent");
  };

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found = newPasswordErrors(next, tr);
    setErrors(found);
    if (found.password || found.confirm) return;
    setBusy(true);
    setError("");
    const answer = await accountApi.resetBySms(phone, code, next.password, next.confirm);
    setBusy(false);
    if (answer.ok) return go("done");
    if (answer.errors.new_password) setErrors({ password: answer.errors.new_password });
    else setError(answerText(answer, tr));
  };

  const title = step === "code" ? tr("Enter the code", "Weka namba")
    : step === "password" ? tr("Choose a new password", "Chagua nenosiri jipya")
      : step === "emailSent" ? tr("Check your email", "Angalia barua pepe yako")
        : step === "done" ? tr("Password changed", "Nenosiri limebadilishwa")
          : tr("Forgot your password?", "Umesahau nenosiri?");
  const subtitle = step === "phone" ? tr("Enter the phone number of your account.", "Weka namba ya simu ya akaunti yako.")
    : step === "email" ? tr("Enter the email address of your account.", "Weka barua pepe ya akaunti yako.")
      : step === "code" ? tr(`If ${phone} has an account, we sent it a 6-digit code.`, `Kama ${phone} ina akaunti, tumeitumia namba ya tarakimu 6.`)
        : undefined;

  return (
    <AuthShell title={title} subtitle={subtitle}>
      {step === "phone" && (
        <form onSubmit={sendCode} className="space-y-5" noValidate>
          <AuthField
            id="phone" name="phone" type="tel" inputMode="tel" icon={Phone} label={tr("Phone number", "Namba ya simu")} placeholder="0712 345 678" autoComplete="tel"
            value={phone} error={error || undefined} onChange={(e) => { setPhone(e.target.value); setError(""); }}
            hint={tr("We'll send a verification code to this number.", "Tutatuma namba ya uthibitisho kwa simu hii.")}
          />
          <Button type="submit" className={authPrimaryBtnClass} disabled={busy} aria-busy={busy}>
            {busy ? tr("Sending…", "Inatuma…") : tr("Send code", "Tuma namba")}
          </Button>
          <button type="button" onClick={() => go("email")} className={`min-h-[32px] text-sm ${authLinkClass}`}>{tr("Use my email instead", "Tumia barua pepe yangu")}</button>
        </form>
      )}

      {step === "email" && (
        <form onSubmit={sendLink} className="space-y-5" noValidate>
          <AuthField
            id="email" name="email" type="email" inputMode="email" icon={Mail} label={tr("Email address", "Barua pepe")} autoComplete="email"
            value={email} error={error || undefined} onChange={(e) => { setEmail(e.target.value); setError(""); }}
          />
          <Button type="submit" className={authPrimaryBtnClass} disabled={busy} aria-busy={busy}>
            {busy ? tr("Sending…", "Inatuma…") : tr("Send link", "Tuma kiungo")}
          </Button>
          <button type="button" onClick={() => go("phone")} className={`min-h-[32px] text-sm ${authLinkClass}`}>{tr("Use my phone instead", "Tumia simu yangu")}</button>
        </form>
      )}

      {step === "code" && (
        <PhoneCodeForm
          phone={phone} wait={wait} send={() => accountApi.forgotBySms(phone)}
          onVerified={(_, value) => { setCode(value); go("password"); }} onBack={() => go("phone")} backLabel={tr("Change number", "Badilisha namba")}
        />
      )}

      {step === "password" && (
        <form onSubmit={save} className="space-y-5" noValidate>
          <NewPasswordFields value={next} errors={errors} onChange={(v) => { setNext(v); setErrors({}); }} />
          {error && (
            <p role="alert" className="text-sm text-[#B42318]">
              {error} <button type="button" onClick={() => go("phone")} className={authLinkClass}>{tr("Start again", "Anza upya")}</button>
            </p>
          )}
          <Button type="submit" className={authPrimaryBtnClass} disabled={busy} aria-busy={busy}>
            {busy ? tr("Saving…", "Inahifadhi…") : tr("Save password", "Hifadhi nenosiri")}
          </Button>
        </form>
      )}

      {step === "emailSent" && (
        <p role="status" className="text-[15px] leading-relaxed text-[#08134B]">
          {tr(`If ${email.trim()} has an account, we sent it a link for choosing a new password.`, `Kama ${email.trim()} ina akaunti, tumeitumia kiungo cha kuchagua nenosiri jipya.`)}
        </p>
      )}

      {step === "done" && (
        <div className="space-y-5">
          <p role="status" className="flex items-start gap-2.5 text-[15px] text-[#08134B]">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#027A48]" aria-hidden="true" />
            {tr("Sign in with your new password. Other devices were signed out.", "Ingia kwa nenosiri jipya. Vifaa vingine vimetolewa.")}
          </p>
          <Button asChild className={authPrimaryBtnClass}><Link to="/login">{tr("Sign in", "Ingia")}</Link></Button>
        </div>
      )}

      {step !== "done" && (
        <p className="mt-6 border-t border-[#E2E8F0] pt-5 text-center text-sm text-[#475569]">
          {tr("Remember your password?", "Unakumbuka nenosiri?")} <Link to="/login" className={authLinkClass}>{tr("Sign in", "Ingia")}</Link>
        </p>
      )}
    </AuthShell>
  );
};

export default ForgotPassword;
