import { appLanguage } from "@/utils/appLocale";

export const tx = (en: string, sw: string) => (appLanguage() === "sw" ? sw : en);
export const num = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-US");
export const pct = (part: number, whole: number) => (whole ? `${Math.round((part / whole) * 100)}%` : "0%");

export interface ElementRow {
  route: string;
  key: string;
  label: string;
  type: string;
  interaction: string;
  clicks: number;
  visitors: number;
  rage: number;
  dead: number;
  historical: boolean;
  last: string;
}

const PLACE: Record<string, [string, string]> = {
  aside: ["side menu", "menyu ya pembeni"],
  nav: ["menu", "menyu"],
  header: ["top bar", "sehemu ya juu"],
  footer: ["footer", "chini ya ukurasa"],
  dialog: ["dialog", "dirisha"],
  menu: ["menu", "menyu"],
};
const KIND: Record<string, [string, string]> = {
  button: ["Button", "Kitufe"], a: ["Link", "Kiungo"], link: ["Link", "Kiungo"], tab: ["Tab", "Kichupo"],
  input: ["Field", "Sehemu ya kujaza"], textarea: ["Text field", "Sehemu ya maandishi"], select: ["List", "Orodha"],
  combobox: ["List", "Orodha"], switch: ["Switch", "Swichi"], checkbox: ["Tick box", "Kisanduku"],
  menuitem: ["Menu item", "Kipengele cha menyu"], option: ["Option", "Chaguo"],
};
export const kindName = (type: string) => (KIND[type] ? tx(...KIND[type]) : tx("Area", "Eneo"));

/** What to call an element: its words, or what it opens, or plainly that it has no name. */
export function elementName(e: Pick<ElementRow, "label" | "key" | "type">): string {
  const key = e.key.split("|")[0];
  const [, what = "", where = ""] = /^[a-z]+:([^@]*)(?:@(.*))?$/.exec(key) ?? [];
  const place = PLACE[where] ? ` (${tx(...PLACE[where])})` : "";
  if (e.label) return e.label;
  if (key.startsWith("link:")) return `${tx("Link to", "Kiungo cha")} ${what}${place}`;
  if (key.startsWith("field:")) return `${tx("Field", "Sehemu")} ${what.replace(/[_-]/g, " ")}${place}`;
  if (key.startsWith("id:") || key.startsWith("#")) return key.replace(/^(id:|#)/, "").replace(/[_-]/g, " ");
  return `${kindName(e.type)} ${tx("without a name", "bila jina")}`;
}

/** East Africa Time, whatever the computer is set to. */
export const eat = (iso: string, withDate = true) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Dar_es_Salaam", hour: "2-digit", minute: "2-digit", second: "2-digit",
    ...(withDate ? { day: "2-digit", month: "short", year: "numeric" } : {}),
  }).format(new Date(iso));
