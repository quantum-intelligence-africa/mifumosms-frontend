import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useToast } from "@/hooks/use-toast";
import { quizApi, rows, type RewardClaim, type RewardTier } from "@/services/quizApi";
import { REWARD_TYPE_LABELS, useTr } from "@/components/voice/quiz/tr";

const ANY = "__any__";
const CLAIM_VARIANT: Record<string, "default" | "secondary" | "destructive" | "outline"> = {
  pending: "secondary", approved: "default", paid: "default", rejected: "destructive", failed: "destructive",
};
const TYPES = ["airtime", "mobile_money", "cash", "merchandise", "educational", "other"];

export function QuizRewards({ configId }: { configId: string }) {
  const tr = useTr();
  const { toast } = useToast();
  const [claims, setClaims] = useState<RewardClaim[]>([]);
  const [tiers, setTiers] = useState<RewardTier[]>([]);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState("pending");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editTier, setEditTier] = useState<RewardTier | "new" | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const [c, t] = await Promise.all([
      quizApi.listRewards(status === ANY ? undefined : status),
      quizApi.listRewardTiers(configId),
    ]);
    setClaims(rows(c));
    setTiers(rows(t));
    setLoading(false);
  }, [status, configId]);

  useEffect(() => { load(); }, [load]);

  const act = async (claim: RewardClaim, action: "approve" | "reject" | "pay" | "notify") => {
    setBusyId(claim.id);
    const body: Record<string, unknown> = {};
    if (action === "pay") body.payment_ref = window.prompt(tr("Payment reference (optional)", "Kumbukumbu ya malipo (si lazima)")) ?? "";
    const res = await quizApi.rewardAction(claim.id, action, body);
    setBusyId(null);
    if (res.success) {
      if (action === "notify" && res.data && !res.data.notified) {
        toast({ title: tr("Winner notifications are off", "Arifa za washindi zimezimwa"), description: tr("No message was sent (notifications disabled for testing).", "Hakuna ujumbe uliotumwa (arifa zimezimwa kwa majaribio).") });
      } else {
        toast({ title: tr("Done", "Imekamilika") });
      }
      load();
    } else {
      toast({ title: tr("Could not update", "Imeshindikana"), description: res.error, variant: "destructive" });
    }
  };

  const deleteTier = async (t: RewardTier) => {
    if (!window.confirm(tr("Delete this reward tier?", "Futa kiwango hiki cha zawadi?"))) return;
    const res = await quizApi.deleteRewardTier(t.id);
    if (res.success) load();
    else toast({ title: tr("Could not delete", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{tr("Reward claims", "Madai ya zawadi")}</h3>
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="h-8 w-40"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value={ANY}>{tr("All", "Zote")}</SelectItem>
              {["pending", "approved", "paid", "rejected"].map((s) => <SelectItem key={s} value={s} className="capitalize">{s}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        {loading ? <Skeleton className="h-40 w-full" /> : claims.length === 0 ? (
          <p className="text-sm text-muted-foreground">{tr("No claims.", "Hakuna madai.")}</p>
        ) : (
          <div className="space-y-2">
            {claims.map((c) => (
              <Card key={c.id}>
                <CardContent className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs">{c.reference}</span>
                      <Badge variant={CLAIM_VARIANT[c.status] ?? "outline"} className="capitalize">{c.status}</Badge>
                      {c.fraud_flags.length > 0 && (
                        <Badge variant="outline" className="gap-1 text-amber-600"><AlertTriangle className="h-3 w-3" />{c.fraud_flags.length}</Badge>
                      )}
                    </div>
                    <div className="mt-1 text-sm font-medium">{c.participant_phone} · {Math.round(c.score_pct)}% · {c.tier_name}</div>
                    <div className="text-xs text-muted-foreground">
                      {REWARD_TYPE_LABELS[c.reward_type] ?? c.reward_type}{c.value_amount ? ` · ${c.value_amount} ${c.currency}` : ""}
                      {c.fraud_flags.length > 0 ? ` · ⚠ ${c.fraud_flags.join(", ")}` : ""}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {c.status === "pending" && <>
                      <Button size="sm" disabled={busyId === c.id} onClick={() => act(c, "approve")}>{tr("Approve", "Idhinisha")}</Button>
                      <Button size="sm" variant="ghost" disabled={busyId === c.id} onClick={() => act(c, "reject")}>{tr("Reject", "Kataa")}</Button>
                    </>}
                    {c.status === "approved" && <>
                      <Button size="sm" disabled={busyId === c.id} onClick={() => act(c, "pay")}>{tr("Mark paid", "Weka imelipwa")}</Button>
                      <Button size="sm" variant="outline" disabled={busyId === c.id} onClick={() => act(c, "notify")}>{tr("Notify winner", "Arifu mshindi")}</Button>
                    </>}
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold">{tr("Reward tiers", "Viwango vya zawadi")}</h3>
          <Button size="sm" variant="outline" onClick={() => setEditTier("new")}><Plus className="mr-1.5 h-4 w-4" />{tr("Add tier", "Ongeza kiwango")}</Button>
        </div>
        <Card>
          <CardHeader className="pb-1"><CardTitle className="text-xs text-muted-foreground">{tr("The highest band a score falls into wins. Rewards are always reviewed before payout.", "Kiwango cha juu zaidi alama inapoangukia hushinda. Zawadi hukaguliwa kabla ya malipo.")}</CardTitle></CardHeader>
          <CardContent className="pt-0">
            {tiers.length === 0 ? <p className="text-sm text-muted-foreground">{tr("No tiers.", "Hakuna viwango.")}</p> : (
              <Table>
                <TableHeader><TableRow>
                  <TableHead>{tr("Tier", "Kiwango")}</TableHead>
                  <TableHead>{tr("Score band", "Kipimo cha alama")}</TableHead>
                  <TableHead>{tr("Reward", "Zawadi")}</TableHead>
                  <TableHead className="text-right"></TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {tiers.map((t) => (
                    <TableRow key={t.id} className="cursor-pointer" onClick={() => setEditTier(t)}>
                      <TableCell className="font-medium">{t.name}{!t.enabled && <Badge variant="outline" className="ml-2">{tr("off", "imezimwa")}</Badge>}</TableCell>
                      <TableCell>{t.min_score_pct}–{t.max_score_pct}%</TableCell>
                      <TableCell className="capitalize">{REWARD_TYPE_LABELS[t.reward_type] ?? t.reward_type}{t.value_amount ? ` · ${t.value_amount} ${t.currency}` : ""}</TableCell>
                      <TableCell className="text-right">
                        <Button size="sm" variant="ghost" onClick={(e) => { e.stopPropagation(); deleteTier(t); }}><Trash2 className="h-3.5 w-3.5" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </CardContent>
        </Card>
      </section>

      {editTier && (
        <TierDialog tier={editTier === "new" ? null : editTier} configId={configId}
          onClose={() => setEditTier(null)} onSaved={() => { setEditTier(null); load(); }} />
      )}
    </div>
  );
}

function TierDialog({ tier, configId, onClose, onSaved }: { tier: RewardTier | null; configId: string; onClose: () => void; onSaved: () => void }) {
  const tr = useTr();
  const { toast } = useToast();
  const [name, setName] = useState(tier?.name ?? "");
  const [key, setKey] = useState(tier?.key ?? "");
  const [lo, setLo] = useState(tier?.min_score_pct ?? 60);
  const [hi, setHi] = useState(tier?.max_score_pct ?? 69);
  const [type, setType] = useState(tier?.reward_type ?? "airtime");
  const [amount, setAmount] = useState(tier?.value_amount ?? "");
  const [currency, setCurrency] = useState(tier?.currency ?? "TZS");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    const body = { name, key: key || name.toLowerCase().replace(/\s+/g, "-"), min_score_pct: lo, max_score_pct: hi,
                   reward_type: type, value_amount: amount || null, currency, config: configId };
    const res = tier ? await quizApi.updateRewardTier(tier.id, body) : await quizApi.createRewardTier(body);
    setSaving(false);
    if (res.success) { toast({ title: tr("Saved", "Imehifadhiwa") }); onSaved(); }
    else toast({ title: tr("Could not save", "Imeshindikana"), description: res.error, variant: "destructive" });
  };

  return (
    <Dialog open onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{tier ? tr("Edit tier", "Hariri kiwango") : tr("Add tier", "Ongeza kiwango")}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5"><Label>{tr("Name", "Jina")}</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>{tr("Min score %", "Alama ya chini %")}</Label><Input type="number" value={lo} onChange={(e) => setLo(Number(e.target.value))} /></div>
            <div className="space-y-1.5"><Label>{tr("Max score %", "Alama ya juu %")}</Label><Input type="number" value={hi} onChange={(e) => setHi(Number(e.target.value))} /></div>
          </div>
          <div className="space-y-1.5">
            <Label>{tr("Reward type", "Aina ya zawadi")}</Label>
            <Select value={type} onValueChange={setType}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{TYPES.map((t) => <SelectItem key={t} value={t}>{REWARD_TYPE_LABELS[t]}</SelectItem>)}</SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5"><Label>{tr("Value (optional)", "Thamani (si lazima)")}</Label><Input value={amount ?? ""} onChange={(e) => setAmount(e.target.value)} /></div>
            <div className="space-y-1.5"><Label>{tr("Currency", "Sarafu")}</Label><Input value={currency} onChange={(e) => setCurrency(e.target.value)} /></div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{tr("Cancel", "Ghairi")}</Button>
          <Button onClick={save} disabled={saving || !name}>{saving ? tr("Saving…", "Inahifadhi…") : tr("Save", "Hifadhi")}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
