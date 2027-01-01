// Finds the element a recorded click was made on in the heatmap's preview. Never a guess: when several
// elements fit, or the one in that place is now something else, the click is reported and not drawn.
import { ANCHORS, describe, isShown, kindOf, signatureOf } from "./element";
import { labelFrom, nameParts } from "./labels";

/** An element as the heatmap API describes it. */
export interface HeatTarget {
  id: string;
  selector: string;
  signature: string;
  label: string;
  type: string;
  version: number;
  lang: string;
  layer: string;
  layer_key: string;
  opener: string;
  opener_sel: string;
  tab: string;
  device: string;
}

/** The same key the server uses for an element (behaviour._keyed). */
export const targetKey = (t: HeatTarget) => (t.version >= 2 ? t.id : `${t.id}|${t.selector}`);

/** Follow a position ("div.2/button.1") down from one starting element. */
function follow(from: Element, steps: string[]): Element | null {
  let node: Element | null = from;
  for (const step of steps) {
    if (!step) continue;
    const [tag, n] = step.split(".");
    let left = Number(n);
    let child: Element | null = node.firstElementChild;
    while (child && (child.tagName.toLowerCase() !== tag || --left > 0)) child = child.nextElementSibling;
    if (!child) return null;
    node = child;
  }
  return node;
}

/** One pass over the page as it is now; make a new one after it changed. */
export function finder(doc: Document, lang: string) {
  const once = <T,>(make: () => T) => {
    let value: T | undefined;
    return () => (value ??= make());
  };
  const group = (selector: string, key: (el: Element) => string) =>
    once(() => {
      const found = new Map<string, Element[]>();
      for (const el of doc.querySelectorAll(selector)) {
        const k = key(el);
        const list = found.get(k);
        if (list) list.push(el);
        else found.set(k, [el]);
      }
      return found;
    });
  const marked = group("[data-analytics-id]", (e) => `id:${e.getAttribute("data-analytics-id")}`);
  const links = group("a[href]", (e) => describe(e).id);
  const fields = group("input,select,textarea", (e) => describe(e).id);
  const anchors = group(ANCHORS, kindOf);
  const labels = new WeakMap<Element, string>();
  const labelOf = (el: Element) => {
    let text = labels.get(el);
    if (text === undefined) labels.set(el, (text = labelFrom(nameParts(el))));
    return text;
  };

  function placed(selector: string): Element[] {
    const [anchor, ...steps] = selector.split("/");
    const from = anchor.startsWith("#")
      ? [doc.getElementById(anchor.slice(1))]
      : anchor.startsWith("@")
        ? (anchors().get(anchor.slice(1)) ?? [])
        : [doc.documentElement];
    return from.map((r) => r && follow(r, steps)).filter((e): e is Element => !!e && isShown(e));
  }

  /** Recorded by the earlier tracker: only its CSS path and words are known, so both must agree. */
  function historical(t: HeatTarget): Element | null {
    if (!t.selector || !t.label) return null;
    try {
      const found = [...doc.querySelectorAll(t.selector)].filter(isShown);
      return found.length === 1 && kindOf(found[0]) === t.type && labelOf(found[0]) === t.label ? found[0] : null;
    } catch {
      return null;
    }
  }

  return function find(t: HeatTarget): Element | null {
    if (t.version < 2) return historical(t);
    const same = (els: Element[] = []) => els.filter((e) => isShown(e) && signatureOf(e) === t.signature);
    const named = same(
      t.id.startsWith("id:")
        ? marked().get(t.id)
        : t.id.startsWith("link:")
          ? links().get(t.id)
          : t.id.startsWith("field:")
            ? fields().get(t.id)
            : t.id.startsWith("#")
              ? [doc.getElementById(t.id.slice(1))].filter((e): e is HTMLElement => !!e)
              : [],
    );
    if (named.length === 1) return named[0];
    // A name given in the code stays true when the look changes.
    const given = t.id.startsWith("id:") ? (marked().get(t.id) ?? []).filter(isShown) : [];
    if (given.length === 1) return given[0];
    // By place. A name that points to several elements still has to agree; one that points to none is gone.
    if (!named.length && !t.id.includes("~")) return null;
    const here = same(placed(t.selector)).filter((e) => !named.length || named.includes(e));
    if (here.length !== 1) return null;
    // Two plain buttons can look alike and have swapped places: the words have to be the same too.
    // Words can only be compared in the language they were recorded in.
    const text = labelOf(here[0]);
    return text === t.label || (t.lang !== lang && !text && !t.label) ? here[0] : null;
  };
}
