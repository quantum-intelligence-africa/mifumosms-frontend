import { useRef, useState, type FormEvent } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NewPasswordFields, newPasswordErrors, type NewPassword } from "@/components/auth/NewPasswordFields";
import { accountApi, answerText } from "@/lib/accountApi";
import { AuthShell, authLinkClass, authPrimaryBtnClass } from "@/website/AuthShell";
import { useSiteLang } from "@/website/i18n";

/** Opened from the link in the "reset your password" email. */
const ResetPassword = () => {
  const { tr } = useSiteLang();
  const [params] = useSearchParams();
  const token = useRef(params.get("token") || "");
  const [next, setNext] = useState<NewPassword>({ password: "", confirm: "" });
  const [errors, setErrors] = useState<Partial<NewPassword>>({});
  const [error, setError] = useState(token.current ? "" : tr("This link is not complete. Request a new one.", "Kiungo hiki hakijakamilika. Omba kipya."));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const found = newPasswordErrors(next, tr);
    setErrors(found);
    if (found.password || found.confirm) return;
    setBusy(true);
    setError("");
    const answer = await accountApi.resetByEmail(token.current, next.password);
    setBusy(false);
    if (answer.ok) setDone(true);
    else if (answer.errors.new_password) setErrors({ password: answer.errors.new_password });
    else setError(answerText(answer, tr));
  };

  if (done) {
    return (
      <AuthShell title={tr("Password changed", "Nenosiri limebadilishwa")}>
        <div className="space-y-5">
          <p role="status" className="flex items-start gap-2.5 text-[15px] text-[#08134B]">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#027A48]" aria-hidden="true" />
            {tr("Sign in with your new password. Other devices were signed out.", "Ingia kwa nenosiri jipya. Vifaa vingine vimetolewa.")}
          </p>
          <Button asChild className={authPrimaryBtnClass}><Link to="/login">{tr("Sign in", "Ingia")}</Link></Button>
        </div>
      </AuthShell>
    );
  }

  return (
    <AuthShell title={tr("Choose a new password", "Chagua nenosiri jipya")}>
      <form onSubmit={save} className="space-y-5" noValidate>
        {token.current && <NewPasswordFields value={next} errors={errors} onChange={(v) => { setNext(v); setErrors({}); }} />}
        {error && (
          <p role="alert" className="text-sm text-[#B42318]">
            {error} <Link to="/forgot-password" className={authLinkClass}>{tr("Request a new link", "Omba kiungo kipya")}</Link>
          </p>
        )}
        {token.current && (
          <Button type="submit" className={authPrimaryBtnClass} disabled={busy} aria-busy={busy}>
            {busy ? tr("Saving…", "Inahifadhi…") : tr("Save password", "Hifadhi nenosiri")}
          </Button>
        )}
      </form>
      <p className="mt-6 border-t border-[#E2E8F0] pt-5 text-center text-sm text-[#475569]">
        {tr("Remember your password?", "Unakumbuka nenosiri?")} <Link to="/login" className={authLinkClass}>{tr("Sign in", "Ingia")}</Link>
      </p>
    </AuthShell>
  );
};

export default ResetPassword;
