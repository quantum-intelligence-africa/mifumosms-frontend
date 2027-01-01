// Team Inbox notifications: which customer messages this person is told about, and how. One set of choices per person, used by the browser and the
// phone app alike. Renders nothing for someone whose organization has no Team Inbox. Each change is saved at once.
import { useEffect, useState } from "react";
import { MessageSquare } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/hooks/use-toast";
import { apiClient } from "@/lib/api";
import { appLanguage } from "@/utils/appLocale";

interface Preferences {
  inbox_push: boolean; inbox_push_assigned: boolean; inbox_push_unassigned: boolean; inbox_push_reassigned: boolean; inbox_push_sound: boolean;
  inbox_push_preview: "message" | "name" | "hidden";
  inbox_quiet_enabled: boolean; inbox_quiet_start: string | null; inbox_quiet_end: string | null; inbox_quiet_timezone: string;
}
type Switches = { [K in keyof Preferences]: Preferences[K] extends boolean ? K : never }[keyof Preferences];

const URL = "/notifications/push/inbox-preferences/";
const TEXT = {
  en: {
    title: "Team Inbox notifications", on: "New customer messages", assigned: "Conversations assigned to me", unassigned: "Conversations nobody has taken", reassigned: "When a conversation is given to me",
    sound: "Sound", preview: "What the notification shows", message: "Name and message", name: "Name only", hidden: "No customer details", quiet: "Quiet hours", from: "From", to: "To", failed: "The change was not saved. Try again.",
  },
  sw: {
    title: "Arifa za Team Inbox", on: "Ujumbe mpya wa wateja", assigned: "Mazungumzo niliyopewa", unassigned: "Mazungumzo ambayo hayajachukuliwa", reassigned: "Ninapopewa mazungumzo",
    sound: "Sauti", preview: "Kinachoonekana kwenye arifa", message: "Jina na ujumbe", name: "Jina pekee", hidden: "Bila taarifa za mteja", quiet: "Saa za utulivu", from: "Kuanzia", to: "Hadi", failed: "Mabadiliko hayakuhifadhiwa. Jaribu tena.",
  },
};

export function InboxPushSettings() {
  const T = TEXT[appLanguage()];
  const [prefs, setPrefs] = useState<Preferences | null>(null);

  useEffect(() => {
    let stopped = false;
    void apiClient.call<{ available: boolean; preferences: Preferences }>(URL).then((res) => {
      if (!stopped && res.success && res.data?.available) setPrefs(res.data.preferences);
    });
    return () => { stopped = true; };
  }, []);
  if (!prefs) return null;

  const save = async (change: Partial<Preferences>) => {
    const before = prefs;
    setPrefs({ ...prefs, ...change });
    const res = await apiClient.call<{ preferences: Preferences }>(URL, { method: "PATCH", body: JSON.stringify(change) });
    if (res.success && res.data) { setPrefs(res.data.preferences); return; }
    setPrefs(before);
    toast({ title: T.failed, variant: "destructive" });
  };
  const row = (key: Switches, label: string, change: (on: boolean) => Partial<Preferences> = (on) => ({ [key]: on })) => (
    <label className="flex min-h-10 items-center justify-between gap-3 text-sm">
      <span>{label}</span>
      <Switch checked={prefs[key]} onCheckedChange={(on) => void save(change(on))} aria-label={label} />
    </label>
  );
  const quiet = (on: boolean): Partial<Preferences> => on
    ? { inbox_quiet_enabled: true, inbox_quiet_start: prefs.inbox_quiet_start ?? "22:00", inbox_quiet_end: prefs.inbox_quiet_end ?? "07:00", inbox_quiet_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "" }
    : { inbox_quiet_enabled: false };
  const hour = (key: "inbox_quiet_start" | "inbox_quiet_end", label: string) => (
    <label className="flex items-center gap-2 text-sm"><span className="text-muted-foreground">{label}</span>
      <Input type="time" className="h-9 w-32" value={(prefs[key] ?? "").slice(0, 5)} onChange={(e) => { if (e.target.value) void save({ [key]: e.target.value }); }} />
    </label>
  );

  return (
    <Card>
      <CardHeader className="p-4 pb-2"><CardTitle className="flex items-center gap-2 text-sm"><MessageSquare className="h-4 w-4" />{T.title}</CardTitle></CardHeader>
      <CardContent className="space-y-1 p-4 pt-0">
        {row("inbox_push", T.on)}
        {prefs.inbox_push && (
          <>
            <div className="ml-1 border-l pl-3">
              {row("inbox_push_assigned", T.assigned)}
              {row("inbox_push_unassigned", T.unassigned)}
              {row("inbox_push_reassigned", T.reassigned)}
            </div>
            {row("inbox_push_sound", T.sound)}
            <div className="flex min-h-10 flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
              <span>{T.preview}</span>
              <Select value={prefs.inbox_push_preview} onValueChange={(v) => void save({ inbox_push_preview: v as Preferences["inbox_push_preview"] })}>
                <SelectTrigger className="h-9 w-48" aria-label={T.preview}><SelectValue /></SelectTrigger>
                <SelectContent>{(["message", "name", "hidden"] as const).map((k) => <SelectItem key={k} value={k}>{T[k]}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            {row("inbox_quiet_enabled", T.quiet, quiet)}
            {prefs.inbox_quiet_enabled && <div className="flex flex-wrap gap-4 pb-1">{hour("inbox_quiet_start", T.from)}{hour("inbox_quiet_end", T.to)}</div>}
          </>
        )}
      </CardContent>
    </Card>
  );
}
