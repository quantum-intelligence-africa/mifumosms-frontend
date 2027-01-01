// Small shared pieces of the Billing & usage pages.
import { useCallback, type ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/hooks/useLanguage";
import type { BillingText } from "@/i18n/billing";
import type { TxRow } from "@/services/billingApi";
import { appLocale } from "@/utils/appLocale";

export type BillT = (key: BillingText, params?: Record<string, string | number>) => string;

export function useBillT(): BillT {
  const { t } = useLanguage();
  return useCallback((key, params) => t(`bill.${key}`, params), [t]);
}

export const money = (amount: string | number, currency = "TZS") => `${currency} ${Number(amount).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
export const num = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 1 });
/** Balances are rounded down, so the page never promises a minute that isn't there. */
export const whole = (n: number) => Math.floor(n).toLocaleString("en-US");
export const day = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString(appLocale(), { day: "numeric", month: "short", year: "numeric" }) : "");
export const dayTime = (iso: string) => new Date(iso).toLocaleString(appLocale(), { dateStyle: "medium", timeStyle: "short" });

const TONE: Record<TxRow["status"], string> = {
  paid: "border-green-300 bg-green-50 text-green-800 dark:border-green-800 dark:bg-green-950 dark:text-green-200",
  pending: "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950 dark:text-amber-100",
  failed: "border-red-300 bg-red-50 text-red-800 dark:border-red-800 dark:bg-red-950 dark:text-red-200",
  refunded: "", waived: "", recorded: "",
};
export function StatusBadge({ status }: { status: TxRow["status"] }) {
  const b = useBillT();
  return <Badge variant="outline" className={`whitespace-nowrap font-medium ${TONE[status] ?? ""}`}>{b(`st_${status}`)}</Badge>;
}

/** A bordered block with a title and, on the right, its actions. */
export function Panel({ title, badge, actions, children }: { title: ReactNode; badge?: ReactNode; actions?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-lg border border-border bg-card p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex flex-wrap items-center gap-2 text-base font-semibold">{title}{badge}</h2>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {children}
    </section>
  );
}

/** One thin bar per day. The numbers are also in the caption and in each bar's label, so colour and height are not the only way to read it. */
export function DayBars({ rows, unit, empty }: { rows: Array<{ day: string; value: number }>; unit: string; empty: string }) {
  const b = useBillT();
  const total = rows.reduce((n, r) => n + r.value, 0);
  if (!total) return <p className="text-sm text-muted-foreground">{empty}</p>;
  const most = Math.max(...rows.map((r) => r.value));
  return (
    <figure>
      <div className="flex h-24 items-end gap-px sm:gap-0.5" role="img" aria-label={`${unit}: ${b("daily_total", { n: num(total) })}, ${b("daily_most", { n: num(most) })}`}>
        {rows.map((r) => (
          <div key={r.day} title={`${day(r.day)}: ${num(r.value)}`} className="flex h-full min-w-0 flex-1 items-end rounded-t-sm hover:bg-muted">
            <div className="w-full rounded-t-sm bg-primary" style={{ height: r.value ? `${Math.max(3, (r.value / most) * 100)}%` : 0 }} />
          </div>
        ))}
      </div>
      <figcaption className="mt-1 flex justify-between gap-2 border-t pt-1 text-xs text-muted-foreground">
        <span>{day(rows[0].day)}</span>
        <span className="text-center">{b("daily_total", { n: num(total) })}, {b("daily_most", { n: num(most) })}</span>
        <span>{day(rows[rows.length - 1].day)}</span>
      </figcaption>
    </figure>
  );
}

/** Every day of the period in order, with a zero where nothing was used. */
export function fillDays(days: number, values: Map<string, number>): Array<{ day: string; value: number }> {
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(Date.now() - (days - 1 - i) * 86_400_000);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { day: key, value: values.get(key) ?? 0 };
  });
}
