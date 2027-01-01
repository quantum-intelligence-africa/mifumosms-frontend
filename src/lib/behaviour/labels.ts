// The name of a clicked element, without private text. Words are kept only when they are part of SENDA's
// own interface: the build lists every text written in the source (see uiTexts in vite.config.ts) and a
// text on screen must be in that list. A contact, a message or a phone number never is.
import { hash, isControl } from "./element";

let known: Set<number> | null = null;
let loading: Promise<void> | null = null;

export function loadInterfaceTexts(): Promise<void> {
  loading ??= import("virtual:ui-texts")
    .then((m) => {
      const steps = new Uint16Array(Uint8Array.from(atob(m.default), (c) => c.charCodeAt(0)).buffer);
      const found = new Set<number>();
      let at = 0;
      for (const step of steps) {
        at += step;
        if (step !== 0xffff) found.add(at);
      }
      known = found;
    })
    .catch(() => undefined); // labels stay empty; clicks are still recorded
  return loading;
}

const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
const isOurs = (s: string) => !!known && !!s && known.has(hash(s) >>> 4);

/** Everything that could name the element, in order. Plain strings, so they can wait for the list to load. */
export function nameParts(el: Element): string[] {
  const texts: string[] = [];
  const marked = el.getAttribute("data-analytics-label");
  if (marked) texts.push(marked);
  const doc = el.ownerDocument;
  const walker = doc.createTreeWalker(el, 4 /* text */);
  for (let n = walker.nextNode(), i = 0; n && i < 12; n = walker.nextNode(), i++) texts.push(tidy(n.nodeValue || ""));
  // A row or a card is made of other people's data and of states that change; only its place identifies it.
  if (!isControl(el) && texts.filter(Boolean).length > 1) return marked ? [marked] : [];
  for (const a of ["aria-label", "title", "placeholder"]) texts.push(tidy(el.getAttribute(a) || ""));
  if (el.id && /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName)) {
    const name = tidy(doc.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent || "").replace(/[\s*:]+$/, "");
    if (isOurs(name) || (!known && name)) return [name];
  }
  return texts;
}

export function labelFrom(parts: string[]): string {
  const ours = [...new Set(parts.filter(isOurs))];
  // Buttons often hold a long and a short text for different screens.
  return ours.filter((a) => !ours.some((b) => b !== a && b.includes(a))).slice(0, 2).join(" ").slice(0, 120);
}
