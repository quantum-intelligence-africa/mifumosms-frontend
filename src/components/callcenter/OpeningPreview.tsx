import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useLanguage } from "@/hooks/useLanguage";
import { useToast } from "@/hooks/use-toast";
import { aiKey } from "@/i18n/aiAgent";
import { useTr } from "@/components/voice/quiz/tr";
import { aiAgentApi, type OpeningPreview as Opening, type Policy } from "@/services/aiAgentApi";

interface Props {
  agentId: string;
  refreshKey?: string | number;
  /** The recording-notice settings (shared by the whole organization). When given, the recording notice can be edited here. */
  policy?: Policy | null;
  onPolicyChange?: (p: Policy) => void;
  /** The assistant's own "I am an AI" sentence ("" = the standard one). When `onAiNoticeChange` is given, it can be edited here. */
  aiNotice?: string;
  onAiNoticeChange?: (text: string) => void;
}

/** What a caller hears first, in order: the recording notice, the sentence saying it is an AI, then the greeting. Each part can be edited here. */
export function OpeningPreview({ agentId, refreshKey, policy, onPolicyChange, aiNotice, onAiNoticeChange }: Props) {
  const { t } = useLanguage();
  const tr = useTr();
  const { toast } = useToast();
  const [opening, setOpening] = useState<Opening | null>(null);
  const [editing, setEditing] = useState<"notice" | "ai" | null>(null);
  const [noticeText, setNoticeText] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let alive = true;
    aiAgentApi.agents.opening(agentId).then((r) => alive && setOpening(r.success && r.data ? r.data : null)).catch(() => alive && setOpening(null));
    return () => { alive = false; };
  }, [agentId, refreshKey]);

  if (!opening) return null;

  const canEditNotice = Boolean(policy && onPolicyChange);
  const canEditAi = Boolean(onAiNoticeChange);

  const saveNotice = async () => {
    if (!policy || !onPolicyChange) return;
    setSaving(true);
    const res = await aiAgentApi.policy.save({ ...policy, recording_notice_enabled: true, recording_notice_text: noticeText.trim() });
    setSaving(false);
    if (res.success && res.data) {
      onPolicyChange(res.data);
      setOpening({ ...opening, notice: res.data.recording_notice_text.trim() || opening.standard_notice || opening.notice });
      setEditing(null);
      toast({ title: t("ai.policy.saved") });
    } else {
      toast({ title: t("ai.save_failed"), variant: "destructive" });
    }
  };

  const shownAi = onAiNoticeChange && aiNotice?.trim() ? aiNotice.replace("{company}", opening.company) : opening.disclosure;

  return (
    <Card>
      <CardContent className="space-y-2 p-4">
        <p className="text-sm font-medium">{t(aiKey("ai.opening.title"))}</p>
        <ol className="space-y-2">
          {opening.notice && (
            <li className="rounded-md border border-border bg-muted/40 p-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">1. {t(aiKey("ai.opening.notice"))}</p>
                {canEditNotice && editing !== "notice" && (
                  <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => { setNoticeText(policy?.recording_notice_text || opening.notice); setEditing("notice"); }}>
                    <Pencil className="h-3 w-3" /> {tr("Edit", "Badilisha")}
                  </Button>
                )}
              </div>
              {editing === "notice" ? (
                <div className="mt-1 space-y-2">
                  <Textarea rows={2} maxLength={400} value={noticeText} onChange={(e) => setNoticeText(e.target.value)} />
                  <p className="text-xs text-muted-foreground">{tr("Used by every assistant in your organization. Leave it empty to use the standard sentence.", "Inatumiwa na kila msaidizi wa shirika lako. Iache wazi kutumia sentensi ya kawaida.")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" disabled={saving} onClick={() => void saveNotice()}>{saving ? t("ai.saving") : tr("Save notice", "Hifadhi tangazo")}</Button>
                    <Button type="button" size="sm" variant="outline" disabled={saving} onClick={() => setNoticeText("")}>{tr("Use standard sentence", "Tumia sentensi ya kawaida")}</Button>
                    <Button type="button" size="sm" variant="ghost" disabled={saving} onClick={() => setEditing(null)}>{tr("Cancel", "Ghairi")}</Button>
                  </div>
                </div>
              ) : (
                <p>“{opening.notice}”</p>
              )}
              {!canEditNotice && <p className="text-xs text-muted-foreground">{t(aiKey("ai.opening.notice_hint"))}</p>}
            </li>
          )}
          {(opening.disclosure || canEditAi) && (
            <li className="rounded-md border border-border bg-muted/40 p-2 text-sm">
              <div className="flex items-start justify-between gap-2">
                <p className="text-xs font-medium text-muted-foreground">{opening.notice ? 2 : 1}. {t(aiKey("ai.opening.disclosure"))}</p>
                {canEditAi && opening.disclosure && editing !== "ai" && (
                  <Button type="button" size="sm" variant="ghost" className="h-6 gap-1 px-2 text-xs" onClick={() => setEditing("ai")}>
                    <Pencil className="h-3 w-3" /> {tr("Edit", "Badilisha")}
                  </Button>
                )}
              </div>
              {editing === "ai" && canEditAi ? (
                <div className="mt-1 space-y-2">
                  <Textarea rows={2} maxLength={300} value={aiNotice ?? ""} placeholder={opening.standard_disclosure} onChange={(e) => onAiNoticeChange?.(e.target.value)} />
                  <p className="text-xs text-muted-foreground">{tr("Spoken before your greeting. Use {company} for your business name. Leave it empty to use the standard sentence. Press Save changes (top) afterwards.", "Inasemwa kabla ya salamu yako. Tumia {company} kwa jina la biashara yako. Iache wazi kutumia sentensi ya kawaida. Kisha bonyeza Hifadhi mabadiliko (juu).")}</p>
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" size="sm" variant="outline" onClick={() => onAiNoticeChange?.("")}>{tr("Use standard sentence", "Tumia sentensi ya kawaida")}</Button>
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{tr("Done", "Imeisha")}</Button>
                  </div>
                </div>
              ) : opening.disclosure ? (
                <p>“{shownAi}”</p>
              ) : null}
              {!opening.disclosure && (
                <p className="text-xs text-muted-foreground">{tr("Not added: your greeting already says it is an AI, or “Say I am an AI” is switched off.", "Haijaongezwa: salamu yako tayari inasema ni AI, au “Sema mimi ni AI” imezimwa.")}</p>
              )}
              {!canEditAi && opening.disclosure && <p className="text-xs text-muted-foreground">{tr("Change it on the Conversation tab.", "Ibadilishe kwenye kichupo cha Mazungumzo.")}</p>}
            </li>
          )}
          <li className="rounded-md border border-border bg-muted/40 p-2 text-sm">
            <p className="text-xs font-medium text-muted-foreground">{(opening.notice ? 1 : 0) + (opening.disclosure ? 1 : 0) + 1}. {t(aiKey("ai.opening.greeting"))} <span className="font-normal">— {t(aiKey("ai.opening.greeting_hint"))}</span></p>
            <p>“{opening.greeting}”</p>
          </li>
        </ol>
        <p className="text-xs text-muted-foreground">{t(aiKey("ai.opening.saved_note"))}</p>
      </CardContent>
    </Card>
  );
}
