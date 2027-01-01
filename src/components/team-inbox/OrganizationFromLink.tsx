// A notification about a conversation names the organization it belongs to (?org=<id>). When the person is working in another one of theirs, this
// switches first and then opens the conversation. The server decides: switching is refused for an organization they do not belong to, and the
// conversation itself is checked again when it is read.
import { useEffect, useState, type ReactNode } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useOnCall } from "@/hooks/useOnCall";
import { useServices } from "@/hooks/useServices";
import { apiClient } from "@/lib/api";
import { appLanguage } from "@/utils/appLocale";

const TEXT = {
  en: {
    opening: "Opening the conversation...", noAccess: "You no longer have access to the organization this message belongs to.", failed: "Could not switch organization. Check your connection and try again.",
    onCall: (n: string) => `This message belongs to ${n}. Finish your call first: switching organization would end it.`, retry: "Try again", now: "Open it now", inbox: "Go to Team Inbox",
  },
  sw: {
    opening: "Inafungua mazungumzo...", noAccess: "Huna tena ruhusa ya shirika lenye ujumbe huu.", failed: "Imeshindikana kubadili shirika. Angalia mtandao kisha ujaribu tena.",
    onCall: (n: string) => `Ujumbe huu ni wa ${n}. Maliza simu yako kwanza: kubadili shirika kutaikata.`, retry: "Jaribu tena", now: "Fungua sasa", inbox: "Nenda Team Inbox",
  },
};

export function OrganizationFromLink({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const { currentOrganization, organizations } = useServices();
  const onCall = useOnCall();
  const location = useLocation();
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const T = TEXT[appLanguage()];

  const params = new URLSearchParams(location.search);
  const wanted = params.get("org");
  const idOf = (m: typeof currentOrganization) => String(m?.tenant_id ?? m?.tenant ?? "");
  const target = wanted ? organizations.find((m) => idOf(m) === wanted) : undefined;
  const elsewhere = isAuthenticated && !!user && !!wanted && idOf(currentOrganization) !== wanted;
  const go = elsewhere && !!target && !onCall;

  useEffect(() => {
    if (!go || !wanted) return;
    let stopped = false;
    setFailed(false);
    void apiClient.switchTenant(wanted).then((res) => {
      if (stopped) return;
      if (!res.success) { setFailed(true); return; }
      const rest = new URLSearchParams(location.search);
      rest.delete("org");
      window.location.replace(`${location.pathname}?${rest}`); // every page starts again inside the other organization, as the switcher does
    });
    return () => { stopped = true; };
  }, [go, wanted, attempt, location.pathname, location.search]);

  if (!elsewhere) return <>{children}</>;
  const problem = !target ? T.noAccess : onCall ? T.onCall(target.tenant_name || "") : failed ? T.failed : "";
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-6 text-center text-sm text-muted-foreground" role="status">
      {problem ? <p className="max-w-sm">{problem}</p> : <><Loader2 className="h-5 w-5 animate-spin" /><p>{T.opening}</p></>}
      {problem && (
        <div className="flex gap-2">
          {failed && !!target && <Button size="sm" onClick={() => setAttempt((n) => n + 1)}>{T.retry}</Button>}
          <Button size="sm" variant="outline" onClick={() => navigate(location.pathname, { replace: true })}>{T.inbox}</Button>
        </div>
      )}
    </div>
  );
}
