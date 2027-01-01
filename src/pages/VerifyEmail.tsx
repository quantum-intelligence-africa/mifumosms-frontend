import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, MailX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { apiClient } from "@/lib/api";
import { accountApi, answerText, type AccountAnswer } from "@/lib/accountApi";
import { AuthShell, authPrimaryBtnClass } from "@/website/AuthShell";
import { useSiteLang } from "@/website/i18n";

/** Opened from the link in the verification email. It proves the address; it does not sign anyone in. */
const VerifyEmail = () => {
  const { tr } = useSiteLang();
  const { isAuthenticated, completeOAuthLogin } = useAuth();
  const [params, setParams] = useSearchParams();
  const token = useRef(params.get("token") || "");
  const started = useRef(false);
  const [answer, setAnswer] = useState<AccountAnswer | null>(null);
  const [again, setAgain] = useState<{ busy: boolean; text: string; ok: boolean }>({ busy: false, text: "", ok: false });

  const check = async () => {
    setAnswer(null);
    const result = await accountApi.verifyEmail(token.current);
    setAnswer(result);
    if (result.ok && isAuthenticated) {
      const profile = await apiClient.getProfile();
      if (profile.data) completeOAuthLogin(profile.data);
    }
  };

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // The link works once; keep it out of the address bar, the history and any analytics.
    setParams({}, { replace: true });
    void check();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const resend = async () => {
    setAgain({ busy: true, text: "", ok: false });
    const result = await accountApi.resendEmailLink();
    setAgain({
      busy: false, ok: result.ok,
      text: result.ok ? tr("We sent a new link. Check your email.", "Tumetuma kiungo kipya. Angalia barua pepe yako.") : answerText(result, tr),
    });
  };

  const home = isAuthenticated ? "/dashboard" : "/login";
  const title = !answer ? tr("Checking your link", "Tunakagua kiungo chako")
    : answer.ok ? tr("Email verified", "Barua pepe imethibitishwa")
      : tr("This link did not work", "Kiungo hiki hakikufanya kazi");

  return (
    <AuthShell title={title}>
      {!answer ? (
        <p role="status" className="text-[15px] text-[#475569]">{tr("One moment…", "Subiri kidogo…")}</p>
      ) : answer.ok ? (
        <div className="space-y-5">
          <p role="status" className="flex items-start gap-2.5 text-[15px] text-[#08134B]">
            <CheckCircle2 className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#027A48]" aria-hidden="true" />
            {tr("Your email address is verified.", "Barua pepe yako imethibitishwa.")}
          </p>
          <Button asChild className={authPrimaryBtnClass}>
            <Link to={home}>{isAuthenticated ? tr("Go to dashboard", "Nenda kwenye dashibodi") : tr("Sign in", "Ingia")}</Link>
          </Button>
        </div>
      ) : (
        <div className="space-y-5">
          <p role="alert" className="flex items-start gap-2.5 text-[15px] text-[#08134B]">
            <MailX className="mt-0.5 h-5 w-5 flex-shrink-0 text-[#B42318]" aria-hidden="true" />
            {answerText(answer, tr)}
          </p>
          {answer.status === 0 || answer.status >= 500 ? (
            <Button type="button" className={authPrimaryBtnClass} onClick={() => void check()}>{tr("Try again", "Jaribu tena")}</Button>
          ) : isAuthenticated ? (
            <Button type="button" className={authPrimaryBtnClass} onClick={() => void resend()} disabled={again.busy} aria-busy={again.busy}>
              {again.busy ? tr("Sending…", "Inatuma…") : tr("Send a new link", "Tuma kiungo kipya")}
            </Button>
          ) : (
            <>
              <p className="text-sm text-[#475569]">{tr("Sign in to ask for a new link.", "Ingia ili kuomba kiungo kipya.")}</p>
              <Button asChild className={authPrimaryBtnClass}><Link to="/login">{tr("Sign in", "Ingia")}</Link></Button>
            </>
          )}
          {again.text && <p role="status" className={again.ok ? "text-sm text-[#027A48]" : "text-sm text-[#B42318]"}>{again.text}</p>}
        </div>
      )}
    </AuthShell>
  );
};

export default VerifyEmail;
