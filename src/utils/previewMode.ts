// True when the app is loaded inside the analytics heatmap replay iframe
// (…?preview=<path>). In that mode the behaviour tracker is disabled and the
// floating overlays (ringing call UI, payment reminder, PWA prompts) are
// suppressed so the captured page layout matches what the overlay draws on.
export function isPreviewMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).has("preview");
  } catch {
    return false;
  }
}
