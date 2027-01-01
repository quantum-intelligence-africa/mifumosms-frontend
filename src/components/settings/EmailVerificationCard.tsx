import { useEffect, useState, type FormEvent } from "react";
import { BadgeCheck, Loader2, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/hooks/useLanguage";
import { accountApi, answerText } from "@/lib/accountApi";
import { apiClient } from "@/lib/api";
import { useSiteLang } from "@/website/i18n";

/** The account's email address: whether it is verified, a new link, and moving the account to another address. */
export function EmailVerificationCard() {
  const { t } = useLanguage();
  const { tr } = useSiteLang();
  const { user, completeOAuthLogin } = useAuth();
  const [verified, setVerified] = useState<boolean | null>(user?.email_verified ?? null);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [info, setInfo] = useState("");

  const refresh = async () => {
    const profile = await apiClient.getProfile();
    if (profile.data) {
      completeOAuthLogin(profile.data);
      setVerified(profile.data.email_verified ?? null);
    }
  };

  useEffect(() => {
    void refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!user?.email || verified === null) return null;
  const pending = user.pending_email || "";

  const resend = async () => {
    setBusy(true);
    setErrors({});
    setInfo("");
    const answer = await accountApi.resendEmailLink();
    setBusy(false);
    if (!answer.ok) return setErrors({ form: answerText(answer, tr) });
    if (answer.data.already_verified) return void refresh();
    setInfo(tr("We sent a verification link to this email.", "Tumetuma kiungo cha uthibitisho kwa barua pepe hii."));
  };

  const cancel = async () => {
    setBusy(true);
    const answer = await accountApi.cancelEmailChange();
    setBusy(false);
    setInfo("");
    if (!answer.ok) return setErrors({ form: answerText(answer, tr) });
    await refresh();
  };

  const change = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(email.trim())) {
      return setErrors({ email: tr("Enter a valid email address.", "Weka barua pepe sahihi.") });
    }
    setBusy(true);
    setErrors({});
    setInfo("");
    const answer = await accountApi.changeEmail(email.trim(), password);
    setBusy(false);
    if (!answer.ok) {
      const shown = Object.fromEntries(Object.entries(answer.errors).map(([k, v]) => [k, answerText({ status: 400, message: v }, tr)]));
      return setErrors(Object.keys(shown).length ? shown : { form: answerText(answer, tr) });
    }
    setEditing(false);
    setEmail("");
    setPassword("");
    setInfo(tr("We sent a link to the new address. Your email changes when you open it.", "Tumetuma kiungo kwa anwani mpya. Barua pepe yako itabadilika ukikifungua."));
    await refresh();
  };

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2"><Mail className="h-4 w-4" />{t("tf.ev_title")}</span>
          <span className={`flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${verified ? "bg-green-100 text-green-800" : "bg-orange-100 text-orange-800"}`}>
            {verified && <BadgeCheck className="h-3.5 w-3.5" />}
            {verified ? t("tf.ev_verified") : t("tf.ev_unverified")}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-3 pt-0">
        <p className="break-words text-sm text-foreground">{user.email}</p>
        {pending && (
          <p className="break-words rounded-md bg-amber-50 p-2.5 text-sm text-amber-900">
            {tr(`Waiting for you to open the link sent to ${pending}.`, `Tunasubiri ufungue kiungo kilichotumwa kwa ${pending}.`)}
          </p>
        )}
        {info && <p role="status" className="text-sm text-green-700">{info}</p>}
        {errors.form && <p role="alert" className="text-sm text-red-700">{errors.form}</p>}
        {!editing ? (
          <div className="flex flex-wrap gap-2">
            {(!verified || pending) && (
              <Button size="sm" onClick={() => void resend()} disabled={busy}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : tr("Send the link", "Tuma kiungo")}
              </Button>
            )}
            {pending && <Button size="sm" variant="outline" onClick={() => void cancel()} disabled={busy}>{tr("Keep my current email", "Baki na barua pepe ya sasa")}</Button>}
            {!pending && <Button size="sm" variant="outline" onClick={() => { setEditing(true); setInfo(""); setErrors({}); }}>{tr("Change email", "Badilisha barua pepe")}</Button>}
          </div>
        ) : (
          <form className="max-w-md space-y-3" onSubmit={change} noValidate>
            <div className="space-y-1.5">
              <Label htmlFor="new-email" className="text-sm">{tr("New email address", "Barua pepe mpya")}</Label>
              <Input id="new-email" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => { setEmail(e.target.value); setErrors({}); }}
                aria-invalid={!!errors.email} aria-describedby="new-email-note" className="text-sm" />
              {errors.email && <p role="alert" className="text-sm text-red-700">{errors.email}</p>}
              <p id="new-email-note" className="text-xs text-text-subtle">{tr("We'll send a verification link to this email.", "Tutatuma kiungo cha uthibitisho kwa barua pepe hii.")}</p>
            </div>
            {user.has_password !== false && (
              <div className="space-y-1.5">
                <Label htmlFor="email-password" className="text-sm">{tr("Current password", "Nenosiri la sasa")}</Label>
                <Input id="email-password" type="password" autoComplete="current-password" value={password} onChange={(e) => { setPassword(e.target.value); setErrors({}); }}
                  aria-invalid={!!errors.password} className="text-sm" />
                {errors.password && <p role="alert" className="text-sm text-red-700">{errors.password}</p>}
              </div>
            )}
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : tr("Send the link", "Tuma kiungo")}</Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={busy}>{tr("Cancel", "Ghairi")}</Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
