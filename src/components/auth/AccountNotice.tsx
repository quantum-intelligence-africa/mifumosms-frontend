import { useState } from "react";
import { Link } from "react-router-dom";
import { MailWarning } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { accountApi, answerText } from "@/lib/accountApi";
import { useSiteLang } from "@/website/i18n";

/** Under the header while the email is not verified yet: until then the server refuses to send messages. */
export function AccountNotice() {
  const { tr } = useSiteLang();
  const { user } = useAuth();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  if (user?.account_state !== "PENDING_EMAIL_VERIFICATION") return null;

  const resend = async () => {
    setBusy(true);
    const answer = await accountApi.resendEmailLink();
    setBusy(false);
    setNote(answer.ok ? tr("We sent a new link.", "Tumetuma kiungo kipya.") : answerText(answer, tr));
  };

  return (
    <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-950">
      <MailWarning className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
      <span className="min-w-0 flex-1 basis-56 break-words">
        {note || tr(
          `Verify your email address to continue. Open the link we sent to ${user.email}.`,
          `Thibitisha barua pepe yako ili kuendelea. Fungua kiungo tulichotuma kwa ${user.email}.`,
        )}
      </span>
      <button type="button" onClick={() => void resend()} disabled={busy} className="min-h-[32px] font-semibold underline underline-offset-2 disabled:opacity-60">
        {busy ? tr("Sending…", "Inatuma…") : tr("Send a new link", "Tuma kiungo kipya")}
      </button>
      <Link to="/settings?tab=security" className="inline-flex min-h-[32px] items-center font-semibold underline underline-offset-2">{tr("Change email", "Badilisha barua pepe")}</Link>
    </div>
  );
}
