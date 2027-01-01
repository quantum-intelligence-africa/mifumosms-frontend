// The newest Team Inbox conversations, on the home dashboard of accounts that have the shared inbox. Read from the inbox's own list
// (first page), so the server decides what this person may see; when it answers "no access" nothing is rendered.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { useLanguage } from "@/hooks/useLanguage";
import { teamInboxApi, type InboxThread } from "@/services/teamInboxApi";

const ROWS = 5;
const text = {
  en: { title: "Recent conversations", open: "Open inbox", empty: "No conversations yet.", failed: "Could not load the conversations.", retry: "Try again", you: "You", unread: "unread" },
  sw: { title: "Mazungumzo ya karibuni", open: "Fungua sanduku", empty: "Hakuna mazungumzo bado.", failed: "Imeshindikana kupakia mazungumzo.", retry: "Jaribu tena", you: "Wewe", unread: "hayajasomwa" },
};

const when = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return d.toDateString() === new Date().toDateString() ? d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : d.toLocaleDateString([], { day: "numeric", month: "short" });
};

export function RecentConversations() {
  const { language } = useLanguage();
  const T = text[language === "sw" ? "sw" : "en"];
  const navigate = useNavigate();
  const [rows, setRows] = useState<InboxThread[] | null>(null);
  const [state, setState] = useState<"loading" | "ok" | "error" | "hidden">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setState("loading");
    void teamInboxApi.threads({ view: "all", page: 1 }).then((res) => {
      if (!alive) return;
      if (res.status === 403) { setState("hidden"); return; }
      if (!res.success || !res.data) { setState("error"); return; }
      setRows(res.data.results.slice(0, ROWS));
      setState("ok");
    });
    return () => { alive = false; };
  }, [attempt]);

  if (state === "hidden") return null;
  return (
    <Card>
      <div className="flex items-center justify-between px-4 pt-3">
        <h2 className="text-sm font-semibold text-foreground">{T.title}</h2>
        <button type="button" onClick={() => navigate("/conversations")} className="text-xs font-medium text-primary hover:underline">{T.open}</button>
      </div>
      <div className="px-2 pb-2 pt-1">
        {state === "loading" && <div className="space-y-2 p-2" aria-busy="true">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-9 rounded-md" />)}</div>}
        {state === "error" && (
          <p className="flex items-center gap-3 p-2 text-sm text-destructive">{T.failed}
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="text-xs font-medium text-primary underline">{T.retry}</button>
          </p>
        )}
        {state === "ok" && rows?.length === 0 && <p className="p-2 text-sm text-muted-foreground">{T.empty}</p>}
        {state === "ok" && rows?.map((t) => (
          <button key={t.id} type="button" onClick={() => navigate(`/conversations?thread=${t.id}`)}
            className="flex w-full items-center gap-3 rounded-md px-2 py-1.5 text-left hover:bg-muted/60">
            <span className="min-w-0 flex-1">
              <span className={`block truncate text-sm ${t.unread ? "font-semibold" : "font-medium"}`}>{t.customer_name || `+${t.customer_phone}`}</span>
              <span className="block truncate text-xs text-muted-foreground">{t.last_direction === "out" ? `${T.you}: ` : ""}{t.last_preview}</span>
            </span>
            <span className="flex shrink-0 flex-col items-end gap-0.5">
              <span className="text-[11px] text-muted-foreground">{when(t.last_message_at)}</span>
              {t.unread > 0 && <span className="flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground" aria-label={`${t.unread} ${T.unread}`}>{t.unread > 99 ? "99+" : t.unread}</span>}
            </span>
          </button>
        ))}
      </div>
    </Card>
  );
}
