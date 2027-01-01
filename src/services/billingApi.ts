// The organization's own billing: plan state, minute packages, the annual setup fee, SMS use, transactions, receipts, alert choices.
// Money and SMS come from the main backend; purchased minutes and call usage come from the voice service.
import { apiClient } from "@/lib/api";
import { API_CONFIG } from "@/config/api";
import { voiceApi } from "@/services/voiceApi";
import type { PlanRequest } from "@/services/callCenterApi";

export type PlanState = "active" | "trial" | "grace" | "expired" | "none";
export interface PlanSummary {
  state: PlanState;
  subscription: PlanRequest | null;
  next_renewal: string | null;
  grace_until: string | null;
  cancel_at_period_end: boolean;
  upcoming: { plan: string; starts: string; ends: string | null } | null;
}
export interface AnnualFee {
  enabled: boolean; amount: string; currency: string; months: number; period_start: string | null; period_end: string | null; waived: boolean;
  due_since: string | null; locks_on: string | null; locked: boolean; state: "off" | "exempt" | "none" | "paid" | "due" | "overdue";
}
export interface FeePayment { id: string; status: string; amount: string; currency: string; period_start: string | null; period_end: string | null; number: string; created_at: string }
export interface SmsState { balance: number; total_purchased: number; total_used: number; used_30_days: number; expiry_days: number | null }
export type TxKind = "plan" | "annual_fee" | "minutes" | "sms" | "sms_custom" | "refund" | "adjustment";
export interface TxRow {
  id: string; kind: TxKind; type: string; date: string; description: string; amount: string; currency: string;
  status: "paid" | "pending" | "failed" | "refunded" | "waived" | "recorded"; reference: string; method: string; number: string; receipt: boolean;
  /** Minutes (or SMS) bought; on minute purchases also which calls they are for and whether they are on the account yet. */
  units?: number; meter?: MinutePool; credited?: boolean;
}
export interface BillingOverview { organization: string; organization_id: string; plan: PlanSummary; annual_fee: AnnualFee; sms: SmsState; recent: TxRow[] }
export interface MinutePackage { id: string; name: string; description: string; meter: MinutePool; minutes: number; price: string; currency: string; per_minute: string | null; is_popular: boolean }
export interface MinuteShop {
  organization_id: string;
  packages: MinutePackage[];
  custom: { available: boolean; tzs_per_minute: number; min_amount: number; max_amount: number; meter: MinutePool };
}
export interface TopUp { id: string; meter: MinutePool; reference: string; amount: string; currency: string; minutes: number; status: string; credited: boolean; message?: string }
export interface TxPage { count: number; page: number; page_size: number; results: TxRow[]; totals: Record<string, { paid: string; refunded: string }> }
export interface Receipt extends TxRow { brand: string; organization: string; bill_to: { name: string; email: string }; refunded_amount: string | null; credit_applied: string }
export interface SmsUsage extends SmsState {
  days: number; daily: Array<{ day: string; sms: number }>;
  campaigns: Array<{ id: string; name: string; date: string; status: string; sent: number; failed: number; sms_per_message: number; sms_used: number }>;
}
export const ALERT_FIELDS = ["balance_email", "balance_sms", "balance_push", "renewal_email", "renewal_sms", "renewal_push"] as const;
export type AlertField = (typeof ALERT_FIELDS)[number];
export type AlertPreferences = Record<AlertField, boolean> & {
  language: "en" | "sw"; available: { email: boolean; sms: boolean; push: boolean }; active: { sms_balance: boolean; minutes: boolean }; sms_levels: number[];
};

export type MinutePool = "inbound" | "outbound" | "shared";
export interface MinuteMeter {
  meter: MinutePool; limit: number | null; configured: boolean; used: number; reserved: number; remaining: number | null; exhausted: boolean;
  purchased_balance: number; purchased_used: number; uncovered: number; total_percent: number | null;
  purchased_usable: number; purchased_locked: number; usable_total: number | null; period_start: string; period_end: string;
}
export interface MinuteWallet {
  tenant_id: string;
  purchased: { balances: Record<MinutePool, number>; total: number; locked: boolean; lock_reason: string; usable: number; locked_minutes: number; purchased: number; used: number };
  meters: MinuteMeter[];
}
export interface LedgerRow { id: string; at: string; kind: "purchase" | "usage" | "usage_return" | "refund" | "adjustment"; pool: MinutePool; minutes: number; balance_after: number; reason: string }

export interface PayerInput { buyer_phone: string; mobile_money_provider: string; buyer_name?: string; buyer_email?: string }

const query = (params: Record<string, string | number | undefined>) => {
  const q = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => v !== undefined && v !== "" && q.set(k, String(v)));
  const s = q.toString();
  return s ? `?${s}` : "";
};

export const billingApi = {
  overview: () => apiClient.callCenterBilling<BillingOverview>("overview/"),
  shop: () => apiClient.callCenterBilling<MinuteShop>("minute-packages/"),
  buyMinutes: (what: { package_id: string } | { amount: number }, payer: PayerInput) => apiClient.callCenterBilling<TopUp>("topup/", "POST", { ...what, ...payer }),
  topUp: (id: string) => apiClient.callCenterBilling<TopUp>(`topup/${id}/`),
  annualFee: () => apiClient.callCenterBilling<AnnualFee & { history: FeePayment[] }>("annual-fee/"),
  payAnnualFee: (payer: PayerInput) => apiClient.callCenterBilling<{ id: string }>("annual-fee/", "POST", payer),
  annualFeePayment: (id: string) => apiClient.callCenterBilling<{ outcome: "waiting" | "paid" | "failed" }>(`annual-fee/${id}/`),
  stopPlan: (cancel: boolean, reason = "") => apiClient.callCenterBilling<PlanSummary>("subscription/cancel/", "POST", { cancel, reason }),
  transactions: (params: Record<string, string | number | undefined>) => apiClient.callCenterBilling<TxPage>(`transactions/${query(params)}`),
  receipt: (kind: string, id: string) => apiClient.callCenterBilling<Receipt>(`receipts/${kind}/${id}/`),
  smsUsage: (days: number) => apiClient.callCenterBilling<SmsUsage>(`sms-usage/?days=${days}`),
  alerts: () => apiClient.callCenterBilling<AlertPreferences>("alert-preferences/"),
  saveAlerts: (body: Partial<Record<AlertField, boolean>> & { language?: string }) => apiClient.callCenterBilling<AlertPreferences>("alert-preferences/", "PUT", body),
  wallet: () => voiceApi.get<MinuteWallet>("/voice/usage/wallet/"),
  ledger: (page: number) => voiceApi.get<{ count: number; page_size: number; results: LedgerRow[] }>(`/voice/usage/wallet/entries/?page=${page}`),
  daily: (days: number) => voiceApi.get<Array<{ day: string; inbound: number; outbound: number; purchased: number }>>(`/voice/usage/daily/?days=${days}`),
  statement: (params: Record<string, string | number | undefined>, format: "pdf" | "csv") =>
    download(`${API_CONFIG.BASE_URL}/billing/call-center/transactions/${query({ ...params, page: undefined, export: format })}`, `senda-statement.${format}`),
  receiptPdf: (kind: string, id: string, number: string) =>
    download(`${API_CONFIG.BASE_URL}/billing/call-center/receipts/${kind}/${id}/?download=pdf`, `receipt-${number || id.slice(0, 8)}.pdf`),
  ledgerCsv: () => download(`${voiceApi.baseUrl}/voice/usage/wallet/entries/?export=csv`, "minute-balance.csv"),
};

/** Fetch a file with the signed-in person's token and save it. False when it could not be fetched. */
async function download(url: string, filename: string): Promise<boolean> {
  const get = () => fetch(url, { headers: { Authorization: `Bearer ${localStorage.getItem("access_token") ?? ""}` } });
  try {
    let res = await get();
    if (res.status === 401 && (await apiClient.refreshTokenFromStorage()).success) res = await get();
    if (!res.ok) return false;
    const link = document.createElement("a");
    link.href = URL.createObjectURL(await res.blob());
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
    return true;
  } catch {
    return false;
  }
}
