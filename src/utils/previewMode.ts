// The click heatmap shows the real interface in a frame, with sample data and no connection to the
// account or the API. public/preview/guard.js does the cutting off and leaves this state behind.
// In that mode the click tracker is off and the floating overlays (ringing call, payment reminder,
// install prompts) are not shown.
export interface PreviewState {
  view: "owner" | "callcenter" | "guest";
  lang: "en" | "sw";
  user: Record<string, unknown>;
  /** How many changes (send, save, pay, delete) were refused. */
  refused: number;
  ready: (answer: (path: string, query: URLSearchParams) => unknown) => void;
}

export const previewState = (): PreviewState | undefined =>
  typeof window === "undefined" ? undefined : (window as { __SENDA_PREVIEW?: PreviewState }).__SENDA_PREVIEW;

/** This window was opened as a preview, whether or not the guard could be installed. */
export const wantsPreview = (): boolean => window !== window.parent && window.name.startsWith("senda-preview:");

export const isPreviewMode = (): boolean => !!previewState();
