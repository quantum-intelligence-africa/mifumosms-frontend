// The price steps SENDA charges by, as the server works them out from the packages and tiers staff manage in the admin portal.
// No price is written on the website: when the server cannot be reached the page says so instead of showing an old one.
import { apiClient, type SMSPackage } from "@/lib/api";
import { appLanguage, appLocale } from "@/utils/appLocale";

export type Channel = "sms" | "whatsapp";
/** From `min` up to `max` messages bought at once, each costs `rate`. `max` is null for the last step. */
export interface PriceStep { name: string; min: number; max: number | null; rate: number; popular: boolean; features: string[] }

const OPEN_END = 9_999_999; // how the server writes "and above"

const TEXT = {
  en: { to: "to", above: "and above", sms: "SMS", whatsapp: "messages", failed: "Prices could not be loaded. Check your connection and try again.", none: "No packages are on sale right now. Please contact SENDA." },
  sw: { to: "hadi", above: "na zaidi", sms: "SMS", whatsapp: "ujumbe", failed: "Bei hazikupatikana. Angalia mtandao wako kisha jaribu tena.", none: "Hakuna vifurushi vinavyouzwa kwa sasa. Tafadhali wasiliana na SENDA." },
};
export const priceText = () => TEXT[appLanguage()];

/** 18 and "18.00" read as 18; 12.5 stays 12.5. */
export const money = (v: number | string) => Number(v).toLocaleString(appLocale(), { maximumFractionDigits: 2 });

export function rangeText(step: PriceStep, channel: Channel): string {
  const T = priceText();
  const n = (v: number) => v.toLocaleString(appLocale());
  return step.max === null ? `${n(step.min)} ${T[channel]} ${T.above}` : `${n(step.min)} ${T.to} ${n(step.max)} ${T[channel]}`;
}

export const stepFor = (steps: PriceStep[], credits: number) =>
  credits > 0 ? steps.find((s) => credits >= s.min && (s.max === null || credits <= s.max)) ?? null : null;

export async function loadPriceSteps(channel: Channel): Promise<PriceStep[]> {
  const response = await apiClient.calculateCustomSMSPrice({ credits: 1000, purchase_type: channel });
  if (!response.success || !response.data) throw new Error(response.error || "prices");
  const steps: PriceStep[] = [];
  for (const s of (response.data.pricing_tiers ?? []) as Array<{ name: string; min_credits: number; max_credits: number; unit_price: number; is_popular?: boolean; features?: string[] }>) {
    const max = s.max_credits >= OPEN_END ? null : s.max_credits;
    const before = steps[steps.length - 1];
    // The server adds a first step for small amounts when its lowest one starts higher; it is the same step to the customer.
    if (before && before.name === s.name && before.rate === s.unit_price) before.max = max;
    else steps.push({ name: s.name, min: s.min_credits, max, rate: s.unit_price, popular: !!s.is_popular, features: s.features ?? [] });
  }
  return steps;
}

// How many WhatsApp messages a click on a step fills in; only a starting amount, used when the server's step covers it.
const WA_START: Record<string, number> = { standard: 5000, growth: 75000, enterprise: 150000 };
/** WhatsApp is sold by price steps, not packages: a step shown as a card. */
export function whatsAppCard(step: PriceStep): SMSPackage {
  const start = WA_START[step.name.toLowerCase()];
  const credits = start >= step.min && (step.max === null || start <= step.max) ? start : Math.max(step.min, 1000);
  return { id: `wa-${step.name.toLowerCase()}-${step.min}`, name: step.name, package_type: step.name.toLowerCase(), credits, price: String(credits * step.rate), unit_price: String(step.rate), is_popular: step.popular, is_active: true, features: step.features, savings_percentage: 0 } as SMSPackage;
}
