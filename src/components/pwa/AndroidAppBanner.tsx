// Recommends the Android app at the top of the page on Android browsers: one line of page content, never a layer over it.
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { X } from "lucide-react";
import { useHostBranding } from "@/contexts/BrandingContext";
import { useOnCall } from "@/hooks/useOnCall";
import { useLanguage } from "@/hooks/useLanguage";
import { type BannerArea, bannerAllowed, canSuggestAndroidApp, PLAY_STORE_URL, rememberChoice, rememberShown } from "@/utils/androidApp";

const TEXT = {
  en: {
    label: "SENDA Android app",
    line: "Use SENDA on your phone.",
    general: "Access Team Inbox, calls, and business communication tools.",
    inbox: "Reply to customer messages faster with the SENDA Android app.",
    get: "Get the Android App",
    stay: "Continue on Web",
    close: "Close",
  },
  sw: {
    label: "Programu ya SENDA ya Android",
    line: "Tumia SENDA kwenye simu yako.",
    general: "Pata Team Inbox, simu na zana za mawasiliano ya biashara.",
    inbox: "Jibu ujumbe wa wateja haraka zaidi kwa programu ya SENDA ya Android.",
    get: "Pata programu ya Android",
    stay: "Endelea kwenye wavuti",
    close: "Funga",
  },
};

export function AndroidAppBanner({ area }: { area: BannerArea }) {
  // The public pages are also drawn once at build time, where there is no browser, no phone and no call to look at.
  return typeof window === "undefined" ? null : <Banner area={area} />;
}

function Banner({ area }: { area: BannerArea }) {
  const { pathname } = useLocation();
  const { branded } = useHostBranding(); // a customer's own domain shows none of SENDA
  const onCall = useOnCall();
  const { language } = useLanguage();
  const [show, setShow] = useState(false);

  // After the first paint: the public pages are also rendered at build time, where there is no browser to ask.
  useEffect(() => setShow(canSuggestAndroidApp() && bannerAllowed(area, pathname)), [area, pathname]);

  const visible = show && !branded && !onCall;
  useEffect(() => {
    if (!visible) return;
    // A page that only redirects is left within this time and does not count as the visit's one showing.
    const timer = window.setTimeout(() => rememberShown(area, pathname), 1500);
    return () => window.clearTimeout(timer);
  }, [visible, area, pathname]);

  if (!visible) return null;
  const T = TEXT[language === "sw" ? "sw" : "en"];
  const stay = () => { rememberChoice(); setShow(false); };
  return (
    <section aria-label={T.label} className="relative shrink-0 border-b border-border bg-card px-3 py-2.5 text-card-foreground">
      <div className="flex items-start gap-2.5 pr-9">
        <img src="/favicon/favicon-96x96.png" alt="" width={36} height={36} className="h-9 w-9 shrink-0 rounded-lg border border-border bg-white object-contain p-0.5" />
        <div className="min-w-0 text-[13px] leading-snug">
          <p className="font-semibold">SENDA Copilot</p>
          <p className="text-muted-foreground">{pathname.startsWith("/conversations") ? T.inbox : `${T.line} ${T.general}`}</p>
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {/* A plain link the person taps: nothing opens Google Play by itself. */}
        <a href={PLAY_STORE_URL} target="_blank" rel="noopener noreferrer" onClick={stay} data-analytics-id="android-app-get"
          className="inline-flex h-10 items-center rounded-lg bg-primary px-4 text-[13px] font-semibold text-primary-foreground">{T.get}</a>
        <button type="button" onClick={stay} data-analytics-id="android-app-stay" className="h-10 rounded-lg px-3 text-[13px] font-medium text-primary">{T.stay}</button>
      </div>
      <button type="button" onClick={stay} aria-label={T.close} className="absolute right-1 top-1 flex h-10 w-10 items-center justify-center text-muted-foreground">
        <X className="h-4 w-4" aria-hidden />
      </button>
    </section>
  );
}
