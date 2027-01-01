// How a clicked element is described when it is recorded, and how it is found again in the heatmap's
// preview. Both sides use this one file, so a click is drawn on the element it was made on or not at all.
//
//   id         names the element on its page: data-analytics-id, a hand-written DOM id, the page a link
//              opens, a field's name, or (when it has none of these) a hash of its position
//   selector   its position below the nearest landmark ("@main/div.2/button.1"), never a class name
//   signature  what it is, without words (tag, role, type, icons, link), so it holds in every language

/** Landmarks and layers a position is counted from. Something appearing above <main> does not move what is inside it. */
export const ANCHORS = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],main,aside,nav,header,footer';
const LAYERS = '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"]';
const CONTROL =
  'a[href],button,input,select,textarea,summary,label,option,[role="button"],[role="link"],[role="tab"],[role="menuitem"],' +
  '[role="menuitemcheckbox"],[role="menuitemradio"],[role="checkbox"],[role="switch"],[role="radio"],[role="option"],[role="combobox"],[data-analytics-id]';

export interface Target {
  id: string;
  selector: string;
  signature: string;
}

const attr = (el: Element, name: string) => el.getAttribute(name) || "";
export const kindOf = (el: Element) => attr(el, "role") || el.tagName.toLowerCase();

/** An id somebody wrote, not one a library made up for this visit (":r3:", "radix-12", "recharts1-clip"). */
const isStableId = (id: string) => /^[a-zA-Z][a-zA-Z_-]{1,60}$/.test(id) && !/radix|headlessui|recharts/i.test(id);

export function hash(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h >>> 0;
}

/** Addresses without what identifies a person or a record: /contacts/42?x=1 becomes /contacts/:id. */
export function cleanRoute(path: string): string {
  const p = path.split(/[?#]/)[0].replace(/(\/(?:invite|invitations\/accept|pay\/cc-topup|call))\/[^/]+/, "$1/:id");
  const out = p.split("/").map((s) => (/^\d+$/.test(s) || /^(?=.*\d)[\w.-]{12,}$/.test(s) || /^[0-9a-f]{16,}$/i.test(s) || s.length > 40 ? ":id" : s.toLowerCase())).join("/");
  return (out.length > 1 ? out.replace(/\/+$/, "") : out) || "/";
}

function linkOf(el: Element): string {
  const href = el.tagName === "A" ? attr(el, "href") : "";
  if (!href) return "";
  if (/^(tel|mailto|sms):/i.test(href)) return href.split(":")[0] + ":";
  if (/^https?:/i.test(href)) {
    const url = new URL(href);
    return url.origin === el.ownerDocument.location.origin ? cleanRoute(url.pathname) : url.hostname;
  }
  return href.startsWith("/") ? cleanRoute(href) : "#";
}

const region = (el: Element) => {
  const anchor = el.closest(ANCHORS);
  return anchor ? kindOf(anchor) : "body";
};

/** Runs a click handler itself although it is not a button or link (React keeps the handler on the node). */
function hasClickHandler(el: Element): boolean {
  if (el.hasAttribute("onclick")) return true;
  const key = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
  const props = key ? (el as unknown as Record<string, { onClick?: unknown }>)[key] : null;
  return typeof props?.onClick === "function";
}

/** The control a click belongs to, or the element itself when it is not part of one. */
export function controlOf(start: Element): { el: Element; interactive: boolean } {
  const control = start.closest(CONTROL);
  // Part of a clickable card inside a control's label etc. is fine; a control far above (a whole page) is not.
  if (control) return { el: control, interactive: true };
  let el: Element | null = start;
  for (let i = 0; el && i < 6; i++, el = el.parentElement) {
    if (/^(MAIN|BODY|HTML)$/.test(el.tagName) || el.matches(LAYERS)) break;
    if (attr(el, "tabindex") === "0" || hasClickHandler(el)) return { el, interactive: true };
  }
  return { el: start, interactive: false };
}

export const isControl = (el: Element) => el.matches(CONTROL);

/** Every control a person could click right now, for "never clicked". */
export function controlsIn(doc: Document): Element[] {
  return [...doc.querySelectorAll(CONTROL)].filter((el) => !/^(label|option)$/i.test(el.tagName) && el.parentElement?.closest('button,a[href]') == null);
}

function position(el: Element): string {
  const steps: string[] = [];
  let node: Element = el;
  for (let i = 0; i < 40; i++) {
    if (node !== el && node.matches(ANCHORS)) return `@${kindOf(node)}/${steps.reverse().join("/")}`;
    if (node !== el && isStableId(node.id)) return `#${node.id}/${steps.reverse().join("/")}`;
    const parent = node.parentElement;
    if (!parent) break;
    let n = 1;
    for (let s = node.previousElementSibling; s; s = s.previousElementSibling) if (s.tagName === node.tagName) n++;
    steps.push(`${node.tagName.toLowerCase()}.${n}`);
    node = parent;
  }
  return `/${steps.reverse().join("/")}`;
}

export function signatureOf(el: Element): string {
  const icons = [...el.querySelectorAll("svg")].slice(0, 2).map((s) => /lucide-([a-z0-9-]+)/.exec(attr(s, "class"))?.[1] || "svg");
  const parts = [el.tagName.toLowerCase(), attr(el, "role"), el.tagName === "INPUT" ? attr(el, "type") : "", linkOf(el), icons.join("+")];
  return parts.join("|").replace(/\|+$/, "").slice(0, 160);
}

export function describe(el: Element): Target {
  const selector = position(el).slice(0, 300);
  const link = linkOf(el);
  const name = /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) ? attr(el, "name") : "";
  const own = attr(el, "data-analytics-id");
  const id = own
    ? `id:${own}`
    : isStableId(el.id)
      ? `#${el.id}`
      : link.length > 1 && link !== "#"
        ? `link:${link}@${region(el)}`
        : /^[a-zA-Z_-]{2,40}$/.test(name)
          ? `field:${name}@${region(el)}`
          : `${kindOf(el)}~${hash(selector).toString(36)}`;
  return { id: id.slice(0, 120), selector, signature: signatureOf(el) };
}

export function isShown(el: Element): boolean {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && (el as HTMLElement).ownerDocument.defaultView!.getComputedStyle(el).visibility !== "hidden";
}

/** The dialog, menu or list an element is in. */
export const layerOf = (el: Element) => el.closest(LAYERS);
