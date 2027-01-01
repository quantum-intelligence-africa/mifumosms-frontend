import { useCallback, useEffect, useState } from "react";
import { Loader2, MonitorSmartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { apiClient } from "@/lib/api";
import { useSiteLang } from "@/website/i18n";

interface Session { id: string; ip_address: string; device_name: string; location: string; last_activity: string; is_current: boolean }

/** "Chrome on Windows" from a browser's long description of itself. */
function device(agent: string, unknown: string): string {
  const app = /senda|expo|okhttp|cfnetwork/i.test(agent) ? "SENDA app" : /Edg\//.test(agent) ? "Edge" : /OPR\//.test(agent) ? "Opera" : /SamsungBrowser/.test(agent) ? "Samsung Internet"
    : /Firefox|FxiOS/.test(agent) ? "Firefox" : /Chrome|CriOS/.test(agent) ? "Chrome" : /Safari/.test(agent) ? "Safari" : "";
  const system = /Android/.test(agent) ? "Android" : /iPhone|iPad|iOS/.test(agent) ? "iPhone / iPad" : /Windows/.test(agent) ? "Windows" : /Mac OS/.test(agent) ? "Mac" : /Linux/.test(agent) ? "Linux" : "";
  return [app, system].filter(Boolean).join(" · ") || unknown;
}

/** Where the account is signed in, and signing out everywhere else. */
export function SessionsCard() {
  const { tr } = useSiteLang();
  const { startSession } = useAuth();
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [total, setTotal] = useState(0);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    const open = await apiClient.openSessions();
    if (open) {
      setSessions(open.sessions);
      setTotal(open.total);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const signOutOthers = async () => {
    setBusy(true);
    setNote(null);
    const tokens = await apiClient.endOtherSessions();
    setBusy(false);
    if (tokens) {
      startSession(tokens);
      setNote({ ok: true, text: tr("All other devices were signed out.", "Vifaa vingine vyote vimetolewa.") });
      void load();
    } else setNote({ ok: false, text: tr("This did not work. Please try again.", "Haikufanikiwa. Tafadhali jaribu tena.") });
  };

  if (!sessions) return null;
  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle className="flex items-center gap-2 text-sm"><MonitorSmartphone className="h-4 w-4" />{tr("Where you are signed in", "Ulipoingia")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-3 pt-0">
        <ul className="divide-y divide-border-subtle">
          {sessions.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 py-2 text-sm first:pt-0">
              <span className="font-medium text-foreground">{device(s.device_name, tr("Unknown device", "Kifaa kisichojulikana"))}</span>
              <span className="text-xs text-text-subtle">
                {s.is_current ? tr("This device", "Kifaa hiki") : new Date(s.last_activity).toLocaleString()}
                {s.ip_address ? ` · ${s.ip_address}` : ""}
              </span>
            </li>
          ))}
        </ul>
        {note && <p role="status" className={note.ok ? "text-sm text-green-700" : "text-sm text-red-700"}>{note.text}</p>}
        {total > 1 && (
          <Button size="sm" variant="outline" onClick={() => void signOutOthers()} disabled={busy}>
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : tr("Sign out all other devices", "Toa vifaa vingine vyote")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
