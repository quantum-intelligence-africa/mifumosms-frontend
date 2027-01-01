// The SENDA app on Google Play, and whether to recommend it in this browser.
//
// A web page cannot tell whether an Android app is installed, so nothing here claims to know. The Google Play page itself shows "Open"
// instead of "Install" when the phone already has the app.

export const ANDROID_APP_ID = "com.sendacopilot.app";
/** The official listing. The app is never offered from anywhere else. */
export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_APP_ID}`;

type Hints = Navigator & { userAgentData?: { platform?: string } };

/** An Android phone or tablet. The browser's own platform answer comes first; the text of the user agent counts only on a touch screen. */
export function isAndroid(): boolean {
  if (typeof navigator === "undefined") return false;
  const told = (navigator as Hints).userAgentData?.platform;
  if (told) return told === "Android";
  const ua = navigator.userAgent || "";
  return /Android/i.test(ua) && !/Windows|Tizen|CrOS/i.test(ua) && navigator.maxTouchPoints > 0;
}

/** Already inside SENDA's own app, or opened from the home screen: recommending the app there makes no sense. */
export function insideApp(): boolean {
  if (typeof window === "undefined") return false;
  if ("ReactNativeWebView" in window) return true;
  if (document.referrer.startsWith(`android-app://${ANDROID_APP_ID}`)) return true;
  return ["standalone", "fullscreen", "minimal-ui"].some((m) => window.matchMedia?.(`(display-mode: ${m})`).matches);
}

export const canSuggestAndroidApp = () => isAndroid() && !insideApp();

// What is remembered, in this browser only: that the person chose to stay on the web (kept), and where the banner was shown in this visit.
const CHOICE = "senda_android_app_choice";
const SHOWN = "senda_android_app_shown";
export type BannerArea = "site" | "app";

function shownAt(): Partial<Record<BannerArea, string>> {
  try { return JSON.parse(sessionStorage.getItem(SHOWN) || "{}") || {}; } catch { return {}; }
}

/** Once per visit in each part (public website, signed-in pages), on the page where it first appeared, and never after "Continue on Web". */
export function bannerAllowed(area: BannerArea, path: string): boolean {
  try { if (localStorage.getItem(CHOICE)) return false; } catch { return false; } // no storage: a choice could not be remembered, so do not ask
  const at = shownAt()[area];
  return !at || at === path;
}

export function rememberShown(area: BannerArea, path: string): void {
  const all = shownAt();
  if (all[area]) return;
  try { sessionStorage.setItem(SHOWN, JSON.stringify({ ...all, [area]: path })); } catch { /* private mode */ }
}

export function rememberChoice(): void {
  try { localStorage.setItem(CHOICE, "web"); } catch { /* private mode */ }
}
