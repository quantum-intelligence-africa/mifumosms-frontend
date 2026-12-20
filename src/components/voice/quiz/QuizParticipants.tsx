import { useCallback, useEffect, useState } from "react";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { quizApi, rows, type QuizParticipant } from "@/services/quizApi";
import { useTr } from "@/components/voice/quiz/tr";

export function QuizParticipants() {
  const tr = useTr();
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [list, setList] = useState<QuizParticipant[]>([]);
  const [q, setQ] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await quizApi.listParticipants({ q: q || undefined });
    setList(rows(res));
    setLoading(false);
  }, [q]);

  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const toggleBlock = async (p: QuizParticipant) => {
    setBusyId(p.id);
    const res = await quizApi.updateParticipant(p.id, { blocked: !p.blocked });
    setBusyId(null);
    if (res.success) { toast({ title: p.blocked ? tr("Unblocked", "Imeruhusiwa") : tr("Blocked", "Imezuiwa") }); load(); }
    else toast({ title: tr("Could not update", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); load(); }}>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={tr("Search phone or name", "Tafuta namba au jina")} className="max-w-xs" />
        <Button type="submit" size="sm" variant="outline"><Search className="h-4 w-4" /></Button>
      </form>

      {loading ? <Skeleton className="h-48 w-full" /> : list.length === 0 ? (
        <p className="text-sm text-muted-foreground">{tr("No participants yet.", "Hakuna washiriki bado.")}</p>
      ) : (
        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{tr("Phone", "Namba")}</TableHead>
                <TableHead className="text-right">{tr("Calls", "Simu")}</TableHead>
                <TableHead className="text-right">{tr("Accuracy", "Usahihi")}</TableHead>
                <TableHead className="text-right">{tr("Best", "Bora")}</TableHead>
                <TableHead>{tr("Last played", "Mara ya mwisho")}</TableHead>
                <TableHead className="text-right">{tr("Action", "Kitendo")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {list.map((p) => (
                <TableRow key={p.id}>
                  <TableCell className="font-medium">
                    {p.phone_number}
                    {p.blocked && <Badge variant="destructive" className="ml-2">{tr("Blocked", "Imezuiwa")}</Badge>}
                    {p.name && <div className="text-xs text-muted-foreground">{p.name}</div>}
                  </TableCell>
                  <TableCell className="text-right">{p.total_calls}</TableCell>
                  <TableCell className="text-right">{p.accuracy !== null ? `${p.accuracy}%` : "—"}</TableCell>
                  <TableCell className="text-right">{p.best_score_pct}%</TableCell>
                  <TableCell className="text-xs">{p.last_played_at ? new Date(p.last_played_at).toLocaleDateString() : "—"}</TableCell>
                  <TableCell className="text-right">
                    <Button size="sm" variant={p.blocked ? "outline" : "ghost"} disabled={busyId === p.id} onClick={() => toggleBlock(p)}>
                      {p.blocked ? tr("Unblock", "Ruhusu") : tr("Block", "Zuia")}
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </div>
  );
}
