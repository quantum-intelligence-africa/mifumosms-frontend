import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Lock, Mail, Megaphone, Phone, User as UserIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/hooks/useLanguage";
import { accountApi, answerText, type AccountAnswer } from "@/lib/accountApi";
import { useSiteLang } from "@/website/i18n";
import {
  AuthDivider, AuthField, AuthPasswordField, AuthShell, authGoogleBtnClass, authLabelClass, authLinkClass, authPrimaryBtnClass,
} from "@/website/AuthShell";
import { getRecaptchaToken } from "@/lib/recaptcha";
import { API_CONFIG } from "@/config/api";
import GoogleButton from "@/components/auth/GoogleButton";
import { PhoneCodeForm } from "@/components/auth/PhoneCodeForm";

const GOOGLE_SIGNUP_URL = `${API_CONFIG.BASE_URL.replace(/\/api\/?$/, "")}/accounts/google/login/`;
// The numbering plan is 39 KB: fetched when someone starts on the form, not with the page.
const phoneRules = () => import("@/utils/phone");

type Field = "fullName" | "phone" | "email" | "password" | "confirmPassword" | "terms";
/** Where a refusal from the server is shown. */
const SERVER_FIELDS: Record<string, Field> = {
  full_name: "fullName", first_name: "fullName", last_name: "fullName", phone_number: "phone", email: "email",
  password: "password", password_confirm: "confirmPassword",
};
const ORDER: Field[] = ["fullName", "phone", "email", "password", "confirmPassword", "terms"];

const Signup = () => {
  const { t } = useLanguage();
  const { tr } = useSiteLang();
  const { startSession, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [form, setForm] = useState({ fullName: "", phone: "", email: "", password: "", confirmPassword: "", referralSource: "" });
  const [terms, setTerms] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState("");
  const [accountExists, setAccountExists] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [sent, setSent] = useState<{ phone: string; answer: AccountAnswer } | null>(null);

  // Came from the call center sign-up link (/call-center/signup): the server grants call center access; the dashboard then shows the call center view.
  const fromCallCenterLink = new URLSearchParams(location.search).get("service") === "call-center";
  // "Continue with Google" carries the same request, so a new Google account gets call center access too.
  const googleUrl = fromCallCenterLink ? `${GOOGLE_SIGNUP_URL}?service=call-center` : GOOGLE_SIGNUP_URL;

  useEffect(() => {
    document.documentElement.classList.remove("dark");
    document.body.classList.remove("dark");
    document.documentElement.setAttribute("data-theme", "light");
  }, []);

  useEffect(() => {
    if (isAuthenticated) navigate(location.state?.from?.pathname || "/dashboard", { replace: true });
  }, [isAuthenticated, navigate, location]);

  const referralSources = (["tiktok", "instagram", "friends_referral", "other"] as const).map((value) => ({
    value, label: t(`auth.signup.referral_source_${value}`),
  }));

  const check = async (field: Field, values = form): Promise<string> => {
    switch (field) {
      case "fullName":
        return values.fullName.trim().split(/\s+/).filter(Boolean).length >= 2 ? ""
          : tr("Enter your first and last name, for example Amina Mwakyusa.", "Weka jina la kwanza na la mwisho, kwa mfano Amina Mwakyusa.");
      case "phone":
        return (await phoneRules()).accountMobile(values.phone) ? "" : tr("Enter a valid phone number.", "Weka namba sahihi ya simu.");
      case "email":
        return /^[^\s@]+@[^\s@]+\.[^\s@.]{2,}$/.test(values.email.trim()) ? "" : tr("Enter a valid email address.", "Weka barua pepe sahihi.");
      case "password":
        return values.password.length >= 8 ? "" : tr("Use at least 8 characters.", "Tumia herufi 8 au zaidi.");
      case "confirmPassword":
        return values.confirmPassword && values.confirmPassword === values.password ? "" : tr("Passwords do not match.", "Nenosiri hazifanani.");
      default:
        return terms ? "" : tr("Please accept the terms to continue.", "Tafadhali kubali masharti ili kuendelea.");
    }
  };

  const change = (field: keyof typeof form, value: string) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => ({ ...prev, [field]: "" }));
  };

  // Checked when someone leaves a field they filled in, so nobody is corrected while still typing.
  const leave = async (field: Exclude<Field, "terms">) => {
    const value = form[field];
    if (!value.trim()) return;
    const problem = await check(field);
    setErrors((prev) => ({ ...prev, [field]: problem }));
  };

  const show = (found: Partial<Record<Field, string>>) => {
    setErrors(found);
    const firstField = ORDER.find((f) => found[f]);
    if (firstField) document.getElementById(firstField)?.focus();
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    setFormError("");
    setAccountExists(false);
    try {
      const found: Partial<Record<Field, string>> = {};
      for (const field of ORDER) {
        const problem = await check(field);
        if (problem) found[field] = problem;
      }
      if (Object.keys(found).length) {
        show(found);
        return;
      }
      const phone = (await phoneRules()).accountMobile(form.phone) as string;
      const names = form.fullName.trim().split(/\s+/);
      const answer = await accountApi.register({
        // One "Full name" field on screen; the API takes first and last name separately.
        first_name: names[0],
        last_name: names.slice(1).join(" "),
        phone_number: phone,
        email: form.email.trim(),
        password: form.password,
        password_confirm: form.confirmPassword,
        country: "tz",
        ...(form.referralSource ? { referral_source: form.referralSource } : {}),
        ...(fromCallCenterLink ? { service: "call_center" } : {}),
        recaptcha_token: await getRecaptchaToken("signup"),
      });
      if (answer.ok) {
        setSent({ phone, answer });
        window.scrollTo(0, 0);
        return;
      }
      const refused: Partial<Record<Field, string>> = {};
      let rest = "";
      for (const [name, text] of Object.entries(answer.errors)) {
        const shown = answerText({ status: 400, message: text }, tr);
        const field = SERVER_FIELDS[name];
        if (field) refused[field] = refused[field] || shown;
        else rest = rest || shown;
      }
      show(refused);
      setAccountExists("account" in answer.errors);
      if (rest || !Object.keys(refused).length) setFormError(rest || answerText(answer, tr));
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const verified = (answer: AccountAnswer) => {
    if (answer.tokens && answer.user) {
      startSession(answer.tokens, answer.user);
      navigate("/dashboard", { replace: true });
    } else navigate("/login", { replace: true });
  };

  const field = (id: Exclude<Field, "terms">) => ({
    id,
    name: id,
    value: form[id],
    error: errors[id] || undefined,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => change(id, e.target.value),
    onBlur: () => void leave(id),
    required: true,
  });

  if (sent) {
    const codeSent = sent.answer.data.sms_verification_sent !== false;
    return (
      <AuthShell
        title={tr("Verify your phone number", "Thibitisha namba yako ya simu")}
        subtitle={codeSent
          ? tr(`Enter the 6-digit code we sent to ${sent.phone}.`, `Weka namba ya tarakimu 6 tuliyotuma kwa ${sent.phone}.`)
          : tr(`Your account was created for ${sent.phone}.`, `Akaunti yako imefunguliwa kwa ${sent.phone}.`)}
      >
        <PhoneCodeForm
          phone={sent.phone}
          wait={codeSent ? sent.answer.wait || 60 : 0}
          notice={codeSent ? "" : tr("The code could not be sent. Ask for a new one.", "Namba haikuweza kutumwa. Omba mpya.")}
          onVerified={verified}
          onBack={() => setSent(null)}
          backLabel={tr("Change my details", "Badilisha taarifa zangu")}
        />
        {Boolean(sent.answer.data.email_verification_sent) && (
          <p className="mt-5 rounded-xl bg-[#F5EEFF] p-3 text-sm leading-relaxed text-[#08134B]">
            {tr("We also sent a verification link to ", "Pia tumetuma kiungo cha uthibitisho kwa ")}
            <span className="break-all font-semibold">{form.email.trim()}</span>
            {tr(". Open it before you send your first message.", ". Kifungue kabla ya kutuma ujumbe wako wa kwanza.")}
          </p>
        )}
      </AuthShell>
    );
  }

  return (
    <AuthShell title={tr("Create an account", "Fungua akaunti")} subtitle={tr("Get started with SENDA", "Anza kutumia SENDA")}>
      <form onSubmit={submit} className="space-y-5" noValidate>
        <GoogleButton href={googleUrl} roundedClassName={authGoogleBtnClass}>
          {t("pg.InviteAccept.0945")}
        </GoogleButton>

        <AuthDivider />

        {formError && (
          <div role="alert" className="rounded-xl border border-[#FDA29B] bg-[#FEF3F2] p-3 text-sm text-[#B42318]">
            {formError}
            {accountExists && (
              <span className="mt-1.5 flex gap-4">
                <Link to="/login" className={authLinkClass}>{t("auth.common.sign_in")}</Link>
                <Link to="/forgot-password" className={authLinkClass}>{tr("Reset password", "Nenosiri jipya")}</Link>
              </span>
            )}
          </div>
        )}

        <div className="space-y-4">
          <AuthField {...field("fullName")} icon={UserIcon} label={tr("Full name", "Jina kamili")} placeholder={tr("e.g. Amina Mwakyusa", "mf. Amina Mwakyusa")} autoComplete="name" />
          <AuthField
            {...field("phone")} type="tel" inputMode="tel" icon={Phone} label={tr("Phone number", "Namba ya simu")} placeholder="0712 345 678" autoComplete="tel"
            onFocus={() => void phoneRules()}
            hint={tr("We'll send a verification code to this number.", "Tutatuma namba ya uthibitisho kwa simu hii.")}
          />
          <AuthField
            {...field("email")} type="email" inputMode="email" icon={Mail} label={tr("Email address", "Barua pepe")} placeholder={tr("you@example.com", "wewe@example.com")} autoComplete="email"
            hint={tr("We'll send a verification link to this email.", "Tutatuma kiungo cha uthibitisho kwa barua pepe hii.")}
          />
          <AuthPasswordField
            {...field("password")} icon={Lock} label={t("auth.common.password_label")} placeholder={tr("Create a password", "Tengeneza nenosiri")} autoComplete="new-password"
            hint={errors.password ? undefined : tr("At least 8 characters.", "Angalau herufi 8.")}
          />
          <AuthPasswordField {...field("confirmPassword")} icon={Lock} label={t("auth.signup.confirm_password_label")} placeholder={tr("Repeat the password", "Rudia nenosiri")} autoComplete="new-password" />
          <div className="space-y-1.5">
            <Label htmlFor="referralSource" className={authLabelClass}>{t("auth.signup.referral_source_label")}</Label>
            <Select value={form.referralSource || undefined} onValueChange={(value) => change("referralSource", value)}>
              <SelectTrigger
                id="referralSource"
                className="h-12 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-0 text-[15px] text-[#08134B] focus:ring-2 focus:ring-[#7000FF] focus:ring-offset-1 data-[placeholder]:text-[#8A94A6]"
              >
                <div className="flex min-w-0 items-center gap-3 text-left">
                  <Megaphone className="h-[18px] w-[18px] flex-shrink-0 text-[#475569]" aria-hidden="true" />
                  <SelectValue placeholder={tr("Select an option", "Chagua moja")} />
                </div>
              </SelectTrigger>
              <SelectContent className="rounded-xl border border-[#E2E8F0] bg-white shadow-lg">
                {referralSources.map((source) => (
                  <SelectItem key={source.value} value={source.value}>
                    {source.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div>
          <div className="flex items-start gap-2.5">
            <Checkbox
              id="terms"
              checked={terms}
              onCheckedChange={(v) => { setTerms(v === true); setErrors((prev) => ({ ...prev, terms: "" })); }}
              aria-invalid={errors.terms ? true : undefined}
              aria-describedby={errors.terms ? "terms-error" : undefined}
              className="mt-0.5 h-[18px] w-[18px] rounded border-[#B8C2D4] data-[state=checked]:border-[#7000FF] data-[state=checked]:bg-[#7000FF]"
            />
            <label htmlFor="terms" className="text-sm leading-snug text-[#475569]">
              {t("auth.signup.agree_prefix")}{" "}
              <Link to="/terms" className={authLinkClass}>{t("auth.signup.terms_full")}</Link>{" "}
              {t("auth.signup.and")}{" "}
              <Link to="/privacy" className={authLinkClass}>{t("auth.signup.privacy_policy")}</Link>
            </label>
          </div>
          {errors.terms && <p id="terms-error" role="alert" className="mt-1.5 text-sm text-[#B42318]">{errors.terms}</p>}
        </div>

        <Button type="submit" className={authPrimaryBtnClass} disabled={busy} aria-busy={busy}>
          {busy ? t("auth.common.creating_account") : tr("Create account", "Fungua akaunti")}
        </Button>
      </form>

      <p className="mt-6 text-center text-[15px] text-[#08134B]">
        {t("auth.common.already_have_account")}{" "}
        <Link to="/login" className={authLinkClass}>{t("auth.common.sign_in")}</Link>
      </p>
    </AuthShell>
  );
};

export default Signup;
