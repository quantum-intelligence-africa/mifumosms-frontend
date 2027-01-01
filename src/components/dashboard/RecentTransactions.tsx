// The newest SMS purchases of the organization, on the home dashboard of accounts that can buy SMS. Read from the purchase history
// (first five rows). The status shown is the one recorded on the purchase by the server; nothing is verified or changed from here.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/hooks/useLanguage";
import { apiClient, type Purchase } from "@/lib/api";

const ROWS = 5;
const text = {
  en: { title: "Recent transactions", open: "Purchase history", empty: "No purchases yet.", failed: "Could not load the transactions.", retry: "Try again", credits: "SMS" },
  sw: { title: "Miamala ya karibuni", open: "Historia ya manunuzi", empty: "Hakuna manunuzi bado.", failed: "Imeshindikana kupakia miamala.", retry: "Jaribu tena", credits: "SMS" },
};
const TONE: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
  pending: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
  processing: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
  failed: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
  cancelled: "bg-muted text-muted-foreground", expired: "bg-muted text-muted-foreground", refunded: "bg-muted text-muted-foreground",
};

export function RecentTransactions() {
  const { language } = useLanguage();
  const T = text[language === "sw" ? "sw" : "en"];
  const navigate = useNavigate();
  const [rows, setRows] = useState<Purchase[] | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error" | "hidden">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState("loading");
    void apiClient.getPurchaseHistory({ page: 1, page_size: ROWS }).then((res) => {
      if (!alive) return;
      if (res.status === 403) { setState("hidden"); return; }
      // The server answers {success, data: {purchases, pagination}}; older answers carried the rows under "results".
      const body = res.data as { results?: Purchase[]; purchases?: Purchase[]; data?: { purchases?: Purchase[]; results?: Purchase[] } } | undefined;
      const list = body?.data?.purchases ?? body?.data?.results ?? body?.purchases ?? body?.results;
      if (!res.success || !Array.isArray(list)) { setState("error"); return; }
      setRows(list.slice(0, ROWS));
      setState("ok");
    });
    return () => { alive = false; };
  }, [attempt]);

  if (state === "hidden") return null;
  const money = (amount: string) => { const n = Number(amount); return Number.isFinite(n) ? `TZS ${n.toLocaleString("en-GB", { maximumFractionDigits: 0 })}` : amount; };
  const day = (iso: string) => new Date(iso).toLocaleDateString(language === "sw" ? "sw-TZ" : "en-GB", { day: "numeric", month: "short", year: "numeric" });
  return (
    <Card>
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="text-sm font-semibold text-foreground">{T.title}</h2>
        <button type="button" onClick={() => navigate("/sms/purchase-history")} className="text-xs font-medium text-primary hover:underline">{T.open}</button>
      </div>
      <div className="px-2 pb-2 pt-1">
        {state === "loading" && <div className="space-y-2 p-2" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 rounded-md" />)}</div>}
        {state === "error" && (
          <p className="flex items-center gap-3 p-2 text-sm text-destructive">{T.failed}
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="text-xs font-medium text-primary underline">{T.retry}</button>
          </p>
        )}
        {state === "ok" && rows?.length === 0 && <p className="p-2 text-sm text-muted-foreground">{T.empty}</p>}
        {state === "ok" && rows?.map((p) => (
          <div key={p.id} className="flex items-center gap-3 px-2 py-1.5">
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium text-foreground">{p.package_name || `${Number(p.credits).toLocaleString("en-GB")} ${T.credits}`}</span>
              <span className="block truncate text-xs text-muted-foreground">{day(p.created_at)} · {Number(p.credits).toLocaleString("en-GB")} {T.credits}{p.payment_method_display ? ` · ${p.payment_method_display}` : ""}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="text-sm font-medium tabular-nums text-foreground">{money(p.amount)}</span>
              <span className={`rounded px-1.5 py-0.5 text-[11px] font-medium ${TONE[p.status] ?? "bg-muted text-muted-foreground"}`}>{p.status_display || p.status}</span>
            </span>
          </div>
        ))}
      </div>
    </Card>
  );
}
