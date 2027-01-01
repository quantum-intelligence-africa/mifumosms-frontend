import { InputHTMLAttributes, ReactNode, forwardRef, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Eye, EyeOff, Phone } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { BrandLogo, BrandName } from "@/components/layout/BrandLogo";
import { useBranding, useHostBranding } from "@/contexts/BrandingContext";
import { SiteHeader } from "./Header";
import { focusRing } from "./Layout";
import { useSiteLang } from "./i18n";

/* Shared layout and form parts for the auth pages (log in, sign up, forgot / reset password),
 * in the visual language of the public website: one centred form on a soft background.
 * On a white-label host it drops everything SENDA (site header, links) and shows only the
 * organization's brand + the form. */

const authFocus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7000FF] focus-visible:ring-offset-1";

export const authInputClass = cn(
  "h-12 w-full rounded-xl border border-[#E2E8F0] bg-white px-3.5 py-0 text-[15px] text-[#08134B] placeholder:text-[#8A94A6] shadow-none",
  authFocus,
);
export const authLabelClass = "text-sm font-semibold text-[#08134B]";
export const authPrimaryBtnClass = cn(
  "h-12 w-full rounded-xl bg-[#7000FF] py-0 text-base font-semibold text-white transition-colors hover:bg-[#5B00D6] disabled:opacity-60",
  authFocus,
);
export const authSecondaryBtnClass = cn(
  "h-12 w-full rounded-xl border border-[#E2E8F0] bg-white py-0 text-[15px] font-semibold text-[#08134B] transition-colors hover:bg-[#F8FAFF] hover:text-[#08134B]",
  authFocus,
);
export const authLinkClass = cn("font-semibold text-[#7000FF] hover:text-[#5B00D6] hover:underline rounded", authFocus);
/** Class for the "Continue with Google" button so it matches the form fields. */
export const authGoogleBtnClass = "h-12 rounded-xl !border-[#E2E8F0] !py-0 !text-[15px] !font-semibold !text-[#08134B] !shadow-none";

/** A labelled text field with an icon on the left. Extra props go to the input. */
export const AuthField = forwardRef<
  HTMLInputElement,
  InputHTMLAttributes<HTMLInputElement> & { id: string; label: ReactNode; icon: LucideIcon; error?: string; hint?: ReactNode }
>(function AuthField({ id, label, icon: Icon, error, hint, className, ...props }, ref) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cn("block", authLabelClass)}>{label}</label>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#475569]" aria-hidden="true" />
        <input
          id={id}
          ref={ref}
          aria-invalid={error ? true : undefined}
          aria-describedby={cn(error && `${id}-error`, hint && `${id}-hint`) || undefined}
          className={cn(authInputClass, "pl-11", error && "border-[#D92D20]", className)}
          {...props}
        />
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-[#B42318]">{error}</p>}
      {hint && <p id={`${id}-hint`} className="text-[13px] leading-snug text-[#475569]">{hint}</p>}
    </div>
  );
});

/** Password field with a show / hide button. */
export const AuthPasswordField = forwardRef<
  HTMLInputElement,
  Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { id: string; label: ReactNode; icon: LucideIcon; error?: string; hint?: ReactNode }
>(function AuthPasswordField({ id, label, icon: Icon, error, hint, className, ...props }, ref) {
  const { tr } = useSiteLang();
  const [show, setShow] = useState(false);
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className={cn("block", authLabelClass)}>{label}</label>
      <div className="relative">
        <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-[#475569]" aria-hidden="true" />
        <input
          id={id}
          ref={ref}
          type={show ? "text" : "password"}
          aria-invalid={error ? true : undefined}
          aria-describedby={cn(error && `${id}-error`, hint && `${id}-hint`) || undefined}
          className={cn(authInputClass, "pl-11 pr-12", error && "border-[#D92D20]", className)}
          {...props}
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? tr("Hide password", "Ficha nenosiri") : tr("Show password", "Onyesha nenosiri")}
          aria-pressed={show}
          className={cn("absolute right-1 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-lg text-[#475569] hover:text-[#08134B]", authFocus)}
        >
          {show ? <EyeOff className="h-5 w-5" aria-hidden="true" /> : <Eye className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>
      {error && <p id={`${id}-error`} role="alert" className="text-sm text-[#B42318]">{error}</p>}
      {hint && <p id={`${id}-hint`} className="text-[13px] leading-snug text-[#475569]">{hint}</p>}
    </div>
  );
});

/** Thin line, "or", thin line. */
export function AuthDivider() {
  const { tr } = useSiteLang();
  return (
    <div className="flex items-center gap-4 text-sm text-[#475569]" role="separator">
      <span className="h-px flex-1 bg-[#E2E8F0]" />
      {tr("or", "au")}
      <span className="h-px flex-1 bg-[#E2E8F0]" />
    </div>
  );
}

/** Support contact under the form. */
function SupportContact() {
  const { tr } = useSiteLang();
  const linkClass = cn("font-semibold text-[#7000FF] hover:underline rounded", authFocus);
  return (
    <p className="mt-6 flex flex-wrap items-center justify-center gap-x-1.5 text-center text-sm text-[#475569]">
      <Phone className="h-4 w-4 text-[#7000FF]" aria-hidden="true" />
      {tr("Need help?", "Unahitaji msaada?")}{" "}
      <span className="whitespace-nowrap">
        <a href="tel:+255615229007" className={linkClass}>+255 615 229 007</a>
        {" · "}
        <a href="https://wa.me/255615229007" target="_blank" rel="noreferrer" className={linkClass}>WhatsApp</a>
      </span>
    </p>
  );
}

function FormHead({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <>
      <h1 className="text-[1.75rem] font-bold leading-tight tracking-tight text-[#08134B] sm:text-3xl">{title}</h1>
      {subtitle && <p className="mt-1.5 text-[15px] leading-relaxed text-[#475569]">{subtitle}</p>}
    </>
  );
}

/** Soft purple and blue curves behind the form. Decorative only. */
function AuthBackdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <svg viewBox="0 0 400 120" preserveAspectRatio="none" className="absolute right-0 top-0 h-20 w-[46%] max-w-[520px] sm:h-28">
        <defs>
          <linearGradient id="auth-top" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#B58CFF" stopOpacity="0.55" />
            <stop offset="1" stopColor="#7000FF" stopOpacity="0.5" />
          </linearGradient>
        </defs>
        <path d="M400 0V96C330 122 250 96 190 56C140 22 90 6 0 0Z" fill="url(#auth-top)" />
      </svg>
      <svg viewBox="0 0 1440 160" preserveAspectRatio="none" className="absolute bottom-0 left-0 h-20 w-full sm:h-32">
        <defs>
          <linearGradient id="auth-bottom" x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#B58CFF" stopOpacity="0.6" />
            <stop offset="0.55" stopColor="#8FB4FF" stopOpacity="0.55" />
            <stop offset="1" stopColor="#00C8F8" stopOpacity="0.6" />
          </linearGradient>
        </defs>
        <path d="M0 80C200 20 420 20 640 70C860 120 1100 150 1440 40V160H0Z" fill="url(#auth-bottom)" />
        <path d="M0 120C260 70 520 90 760 120C1000 150 1240 130 1440 90V160H0Z" fill="#FFFFFF" fillOpacity="0.45" />
      </svg>
    </div>
  );
}

export function AuthShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  /** No longer shown; kept so existing callers still compile. */
  aside?: ReactNode;
  /** No longer used: every auth form is one column. */
  wide?: boolean;
}): JSX.Element {
  const { tr, lang, setLang } = useSiteLang();
  // Shareable language links (?lang=sw / ?lang=en), as on the website pages.
  useEffect(() => {
    const wanted = new URLSearchParams(window.location.search).get("lang");
    if ((wanted === "sw" || wanted === "en") && wanted !== lang) setLang(wanted);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Same switch the auth pages already use: a customer's white-label domain shows none of SENDA.
  const { branded } = useHostBranding();
  const brand = useBranding();
  const brandName = brand.branded ? brand.workspace_name || brand.display_name : undefined;

  useEffect(() => {
    document.title = branded ? (brandName ? `${title} — ${brandName}` : title) : `${title} — SENDA`;
  }, [title, branded, brandName]);

  // Phones: the form sits straight on the page. Larger screens: a centred white panel.
  const panel = "w-full max-w-[460px] sm:rounded-3xl sm:border sm:border-[#E2E8F0] sm:bg-white sm:p-8 sm:shadow-[0_12px_40px_rgba(8,19,75,0.06)]";

  if (branded) {
    return (
      <div className="flex min-h-screen flex-col items-center bg-[#F8FAFF] px-5 py-10 sm:py-16">
        <div className="mb-6 flex flex-col items-center gap-3 text-center">
          <BrandLogo large />
          <p className="text-xl font-bold text-[#08134B]">
            <BrandName />
          </p>
        </div>
        <div className={panel}>
          <FormHead title={title} subtitle={subtitle} />
          <div className="mt-6">{children}</div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col bg-[#F8FAFF]">
      <SiteHeader />
      <div className="relative flex flex-1 flex-col">
        <AuthBackdrop />
        <main className="relative mx-auto flex w-full flex-1 flex-col items-center px-5 pb-28 pt-8 sm:justify-center sm:pb-36 sm:pt-10">
          <div className={panel}>
            <FormHead title={title} subtitle={subtitle} />
            <div className="mt-6">{children}</div>
          </div>
          <SupportContact />
          <p className="mt-3 text-center text-xs text-[#475569]">
            <Link to="/privacy" className={cn("rounded hover:text-[#08134B] hover:underline", focusRing)}>
              {tr("Privacy", "Faragha")}
            </Link>
            <span className="mx-2" aria-hidden="true">·</span>
            <Link to="/terms" className={cn("rounded hover:text-[#08134B] hover:underline", focusRing)}>
              {tr("Terms", "Masharti")}
            </Link>
          </p>
        </main>
      </div>
    </div>
  );
}
