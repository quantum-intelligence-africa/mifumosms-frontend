import { useState } from "react";
import { Loader2, Phone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { PhoneCodeForm } from "@/components/auth/PhoneCodeForm";
import { useAuth } from "@/contexts/AuthContext";
import { accountApi, answerText } from "@/lib/accountApi";
import { apiClient } from "@/lib/api";
import { formatPhoneNumber } from "@/utils/phoneUtils";
import { useSiteLang } from "@/website/i18n";

/** Shown while the signed-in person's number is not verified: send a code to it and enter the code. */
export function PhoneVerificationCard() {
  const { tr } = useSiteLang();
  const { user, completeOAuthLogin } = useAuth();
  const [wait, setWait] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (!user?.phone_number || user.phone_verified) return null;

  const send = async () => {
    setBusy(true);
    setError("");
    const answer = await accountApi.sendOwnCode();
    setBusy(false);
    if (answer.ok) setWait(answer.wait || 60);
    else setError(answerText(answer, tr));
  };

  const verified = async () => {
    const profile = await apiClient.getProfile();
    completeOAuthLogin(profile.data ?? { ...user, phone_verified: true });
  };

  return (
    <Card>
      <CardHeader className="p-3">
        <CardTitle className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2"><Phone className="h-4 w-4" />{tr("Phone number", "Namba ya simu")}</span>
          <span className="rounded-full bg-orange-100 px-2.5 py-0.5 text-xs font-semibold text-orange-800">{tr("Not verified", "Haijathibitishwa")}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 p-3 pt-0">
        <p className="text-sm text-foreground">{formatPhoneNumber(user.phone_number)}</p>
        {wait === null ? (
          <>
            <p className="text-xs text-text-subtle">{tr("We'll send a verification code to this number.", "Tutatuma namba ya uthibitisho kwa simu hii.")}</p>
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <Button size="sm" onClick={() => void send()} disabled={busy}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : tr("Send code", "Tuma namba")}</Button>
          </>
        ) : (
          <div className="max-w-sm">
            <PhoneCodeForm wait={wait} send={accountApi.sendOwnCode} verify={accountApi.verifyOwnCode} onVerified={() => void verified()} onBack={() => setWait(null)} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
