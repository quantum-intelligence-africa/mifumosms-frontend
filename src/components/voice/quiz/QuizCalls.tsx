import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { quizApi, rows, type QuizSession, type QuizSessionDetail } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";

const ANY = "__any__";
const EVAL_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  correct: "default", partial: "secondary", incorrect: "destructive", unclear: "outline", skipped: "outline",
};

export function QuizCalls() {
  const tr = useTr();
  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState<QuizSession[]>([]);
  const [status, setStatus] = useState(ANY);
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await quizApi.listSessions({ status: status === ANY ? undefined : status });
    setSessions(rows(res));
    setLoading(false);
  }, [status]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-3">
      <Select value={status} onValueChange={setStatus}>
        <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value={ANY}>{tr("All calls", "Simu zote")}</SelectItem>
          {["completed", "in_progress", "disconnected", "abandoned", "failed"].map((s) => (
            <SelectItem key={s} value={s} className="capitalize">{s.replace("_", " ")}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {loading ? <Skeleton className="h-48 w-full" /> : sessions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr("No calls yet.", "Hakuna simu bado.")}</p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr("Caller", "Mpigaji")}</TableHead>
                <TableHead>{tr("When", "Lini")}</TableHead>
                <TableHead className="text-right">{tr("Score", "Alama")}</TableHead>
                <TableHead>{tr("Status", "Hali")}</TableHead>
                <TableHead>{tr("Reward", "Zawadi")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sessions.map((s) => (
                <TableRow key={s.id} className="cursor-pointer" onClick={() => setOpenId(s.id)}>
                  <TableCell className="font-medium">{s.participant_phone || "—"}</TableCell>
                  <TableCell className="text-xs">{new Date(s.created_at).toLocaleString()}</TableCell>
                  <TableCell className="text-right">{Math.round(s.score_pct)}% <span className="text-xs text-muted-foreground">({s.correct_count}/{s.questions_asked})</span></TableCell>
                  <TableCell><Badge variant={s.passed ? "default" : "secondary"} className="capitalize">{s.status.replace("_", " ")}</Badge></TableCell>
                  <TableCell>{s.reward_status !== "none" ? <Badge variant="outline" className="capitalize">{s.reward_status}</Badge> : "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {openId && <CallDetail id={openId} onClose={() => setOpenId(null)} />}
    </div>
  );
}

function CallDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const tr = useTr();
  const { toast } = useToast();
  const [detail, setDetail] = useState<QuizSessionDetail | null>(null);
  const [transcript, setTranscript] = useState<Array<{ role: string; text: string; at?: string }> | null>(null);

  useEffect(() => { quizApi.getSession(id).then((r) => setDetail(r.data ?? null)); }, [id]);

  const loadTranscript = async () => {
    const res = await quizApi.recordingAccess(id, "transcript");
    if (res.success && res.data) setTranscript(res.data.transcript as unknown as Array<{ role: string; text: string }>);
    else toast({ title: tr("Could not load transcript", "Imeshindikana kupata manukuu"), variant: "destructive" });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader><DialogTitle>{tr("Call detail", "Maelezo ya simu")}</DialogTitle></DialogHeader>
        {!detail ? <Skeleton className="h-48 w-full" /> : (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
              <Info label={tr("Caller", "Mpigaji")} value={detail.participant_phone || "—"} />
              <Info label={tr("Score", "Alama")} value={`${Math.round(detail.score_pct)}%`} />
              <Info label={tr("Correct", "Sahihi")} value={`${detail.correct_count}/${detail.questions_asked}`} />
              <Info label={tr("Language", "Lugha")} value={detail.language || "—"} />
              <Info label={tr("Level", "Kiwango")} value={detail.performance_level || "—"} />
              <Info label={tr("Duration", "Muda")} value={`${detail.duration_seconds}s`} />
              <Info label={tr("Reward", "Zawadi")} value={detail.reward_status} />
              <Info label={tr("Recording", "Rekodi")} value={detail.has_recording ? tr("Yes", "Ndiyo") : tr("No", "Hapana")} />
            </div>

            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <h4 className="text-sm font-semibold">{tr("Questions & answers", "Maswali na majibu")}</h4>
                {detail.has_recording && <Button size="sm" variant="outline" onClick={loadTranscript}>{tr("Load transcript", "Pakia manukuu")}</Button>}
              </div>
              <div className="space-y-2">
                {detail.responses.map((r) => (
                  <div key={r.id} className="rounded-md border p-2.5 text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">{tr("Q", "Sw")}{r.order}. {r.question_text}</span>
                      <Badge variant={EVAL_VARIANT[r.evaluation] ?? "outline"} className="capitalize">{r.evaluation}</Badge>
                    </div>
                    <p className="mt-1 text-xs"><span className="text-muted-foreground">{tr("Said:", "Alisema:")} </span>{r.spoken_answer || "—"}</p>
                    <p className="text-xs"><span className="text-muted-foreground">{tr("Expected:", "Lililotarajiwa:")} </span>{r.correct_answer}</p>
                    <div className="mt-0.5 text-xs text-muted-foreground">{r.marks_awarded}/{r.marks_possible} {tr("marks", "alama")}{r.evaluation_explanation ? ` · ${r.evaluation_explanation}` : ""}</div>
                  </div>
                ))}
                {detail.responses.length === 0 && <p className="text-sm text-muted-foreground">{tr("No answers recorded.", "Hakuna majibu yaliyorekodiwa.")}</p>}
              </div>
            </div>

            {transcript && (
              <div>
                <h4 className="mb-1.5 text-sm font-semibold">{tr("Transcript", "Manukuu")}</h4>
                <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-2 text-xs">
                  {transcript.map((l, i) => (
                    <div key={i}><span className="font-medium capitalize">{l.role}: </span>{l.text}</div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Info({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-md border px-2.5 py-1.5">
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className="font-medium capitalize">{value}</div>
    </div>
  );
}
