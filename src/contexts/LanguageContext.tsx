import { Suspense, createContext, useContext, useEffect, useMemo, useState } from "react";
import { useBranding } from "@/contexts/BrandingContext";
import type en from "@/i18n/en";

type EnglishKey = keyof typeof en;

// English text is its own file, fetched on demand. `englishText` is read at call time (not captured),
// so a `t` held by a long-lived callback starts returning real text the moment the file arrives.
let englishText: Record<string, string> | null = null;
let englishLoading: Promise<void> | null = null;

/** Start (or join) the download of the English text. Never rejects: a failed download is retried on the next call. */
export function loadEnglish(): Promise<void> {
  if (!englishLoading) {
    englishLoading = import("@/i18n/en")
      .then((m) => {
        englishText = m.default as Record<string, string>;
      })
      .catch(
        () =>
          new Promise<void>((resolve) => {
            setTimeout(() => {
              englishLoading = null;
              resolve();
            }, 2000);
          }),
      );
  }
  return englishLoading;
}

export const englishReady = () => englishText !== null;



type LanguageCode = "en" | "sw";

type LanguageContextValue = {
  language: LanguageCode;
  setLanguage: (language: LanguageCode) => void;
  t: (key: EnglishKey, params?: Record<string, string | number>) => string;
};

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export { LanguageContext };

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<LanguageCode>(() => {
    // Check both localStorage keys for backwards compatibility
    const storedPreference = typeof window !== "undefined" ? localStorage.getItem("language-preference") : null;
    const storedLegacy = typeof window !== "undefined" ? localStorage.getItem("language") : null;
    const stored = storedPreference || storedLegacy;

    if (stored === "sw" || stored === "en") {
      return stored;
    }
    // Default to English if no preference
    return "en";
  });

  const setLanguage = (nextLanguage: LanguageCode) => {
    setLanguageState(nextLanguage);
    if (typeof window !== "undefined") {
      // Store in preferred key
      localStorage.setItem("language-preference", nextLanguage);
      // Also update legacy key for backwards compatibility
      localStorage.setItem("language", nextLanguage);
    }
  };

  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = language;
    }
  }, [language]);

  // On an organization's white-label portal the product is that organization, not SENDA: every
  // "SENDA" / "SENDA Copilot" in a translated string becomes its name.
  const brand = useBranding();
  const brandName = brand.branded ? (brand.workspace_name || brand.display_name || "") : "";

  // Swahili is fetched only when it is the active language (English is bundled). Until it arrives
  // the English text is shown, so nothing is ever blank.
  const [swDictionary, setSwDictionary] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    if (language !== "sw" || swDictionary) return;
    let live = true;
    import("@/i18n/sw").then((m) => live && setSwDictionary(m.default));
    return () => {
      live = false;
    };
  }, [language, swDictionary]);

  // English arrives a moment after first paint on the public pages (which do not use it) and is
  // already on its way on app pages (index.html preloads it there). Components that need it wait
  // for it through useLanguage(); this state only refreshes `t` for the few that do not wait.
  const [englishIsReady, setEnglishIsReady] = useState(englishReady);
  useEffect(() => {
    if (englishIsReady) return;
    let live = true;
    const done = () => live && englishReady() && setEnglishIsReady(true);
    // A screen that needs the text has already started the download through useLanguage(); join it.
    // Otherwise (a marketing page) hold back briefly so it does not compete with the page's own files.
    const timer = window.setTimeout(() => void loadEnglish().then(done), 2500);
    const poll = window.setInterval(() => {
      if (englishReady()) done();
    }, 250);
    return () => {
      live = false;
      window.clearTimeout(timer);
      window.clearInterval(poll);
    };
  }, [englishIsReady]);

  const t = useMemo(() => {
    const withBrand = (text: string) => (brandName ? text.replace(/\bSENDA(?: Copilot)?\b/g, () => brandName) : text);
    return (key: EnglishKey, params?: Record<string, string | number>) => {
      const base = (language === "sw" ? swDictionary?.[key] : undefined) || englishText?.[key] || String(key);
      if (!params) {
        return withBrand(base);
      }
      return withBrand(Object.keys(params).reduce((result, paramKey) => {
        return result.replace(new RegExp(`{{${paramKey}}}`, "g"), String(params[paramKey]));
      }, base));
    };
  }, [language, brandName, swDictionary, englishIsReady]);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, t }}>
      {/* Safety net: a component that waits for the English text outside any other boundary shows
          nothing for that moment instead of raising an error. */}
      <Suspense fallback={null}>{children}</Suspense>
    </LanguageContext.Provider>
  );
}
