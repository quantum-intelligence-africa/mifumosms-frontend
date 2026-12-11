// Public Call Center minute top-up payment page.
// An admin creates a payment link in the portal and sends it to a customer; the customer opens THIS page
// (no login), confirms the amount, enters their mobile-money phone and pays. The STK push + minute crediting
// run on the same proven backend path as a self-service top-up. Purely public — keyed by the unguessable token.
import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { API_CONFIG } from "@/config/api";

const BASE = API_CONFIG.BASE_URL;

interface LinkInfo {
  organization: string;
  amount: string;
  currency: string;
  minutes: number;
  rate_tzs_per_minute: number;
  status: string;
  paid: boolean;
  payment_started: boolean;
  payment_status: string;
  message?: string;
  error?: string;
}

const PROVIDERS = [
  { value: "vodacom", label: "M-Pesa (Vodacom)" },
  { value: "airtel", label: "Airtel Money" },
  { value: "tigo", label: "Mixx by Yas" },
  { value: "halotel", label: "Halotel" },
];

const money = (amount: string | number, currency = "TZS") =>
  `${currency} ${Number(amount || 0).toLocaleString("en-US")}`;

type Stage = "loading" | "form" | "waiting" | "paid" | "failed" | "invalid";

export default function PayCallCenterTopUp() {
  const { token } = useParams<{ token: string }>();
  const [info, setInfo] = useState<LinkInfo | null>(null);
  const [stage, setStage] = useState<Stage>("loading");
  const [phone, setPhone] = useState("");
  const [provider, setProvider] = useState("vodacom");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [err, setErr] = useState("");
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const polls = useRef(0);

  const stageFrom = (d: LinkInfo): Stage => {
    if (d.paid || d.status === "completed") return "paid";
    if (d.status === "failed" || d.status === "expired" || d.status === "cancelled") return "failed";
    if (d.payment_started) return "waiting";
    return "form";
  };

  const load = useCallback(async () => {
    try {
      const r = await fetch(`${BASE}/billing/call-center/topup/link/${token}/`);
      if (r.status === 404) { setStage("invalid"); return null; }
      const d: LinkInfo = await r.json();
      setInfo(d);
      setStage(stageFrom(d));
      return d;
    } catch {
      setStage("invalid");
      return null;
    }
  }, [token]);

  useEffect(() => { void load(); }, [load]);

  // While a prompt is out, poll the status every 5s (up to ~6 min) so the page flips to paid/failed on its own.
  useEffect(() => {
    if (stage !== "waiting") { if (pollRef.current) clearInterval(pollRef.current); return; }
    polls.current = 0;
    pollRef.current = setInterval(async () => {
      polls.current += 1;
      try {
        const r = await fetch(`${BASE}/billing/call-center/topup/link/${token}/status/`);
        if (r.ok) {
          const d: LinkInfo = await r.json();
          setInfo(d);
          const s = stageFrom(d);
          if (s !== "waiting") { setStage(s); if (pollRef.current) clearInterval(pollRef.current); }
        }
      } catch { /* keep trying */ }
      if (polls.current >= 72 && pollRef.current) clearInterval(pollRef.current); // ~6 min
    }, 5000);
    return () => { if (pollRef.current) clearInterval(pollRef.current); };
  }, [stage, token]);

  const pay = async () => {
    setErr("");
    if (!/^\+?[0-9]{9,15}$/.test(phone.replace(/\s/g, ""))) { setErr("Enter a valid mobile-money phone number."); return; }
    setSubmitting(true);
    try {
      const r = await fetch(`${BASE}/billing/call-center/topup/link/${token}/pay/`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone_number: phone.trim(), mobile_money_provider: provider, customer_name: name.trim() }),
      });
      const d: LinkInfo = await r.json();
      if (!r.ok) { setErr(d.error || "Couldn't start the payment. Please try again."); setSubmitting(false); return; }
      setInfo(d);
      setStage(stageFrom(d));
    } catch {
      setErr("Network problem. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const card: React.CSSProperties = { maxWidth: 440, margin: "0 auto", background: "#fff", borderRadius: 16, boxShadow: "0 10px 40px rgba(2,6,23,0.08)", border: "1px solid #e2e8f0", overflow: "hidden" };
  const input: React.CSSProperties = { padding: "11px 12px", border: "1px solid #cbd5e1", borderRadius: 10, fontSize: 15, width: "100%", boxSizing: "border-box", outline: "none" };
  const label: React.CSSProperties = { fontSize: 13, fontWeight: 600, color: "#334155", marginBottom: 6, display: "block" };

  return (
    <div style={{ minHeight: "100vh", background: "#f1f5f9", padding: "32px 16px", display: "flex", alignItems: "center", fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif" }}>
      <div style={{ width: "100%" }}>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <div style={{ fontSize: 24, fontWeight: 800, letterSpacing: 1, color: "#0B1E45" }}>SENDA</div>
          <div style={{ fontSize: 13, color: "#64748b", marginTop: 2 }}>Call Center minutes top-up</div>
        </div>

        <div style={card}>
          <div style={{ background: "#16a34a", color: "#fff", padding: "18px 20px" }}>
            {stage === "loading" || stage === "invalid" ? (
              <div style={{ fontWeight: 700, fontSize: 16 }}>{stage === "invalid" ? "Payment link unavailable" : "Loading…"}</div>
            ) : (
              <>
                <div style={{ fontSize: 13, opacity: 0.9 }}>{info?.organization}</div>
                <div style={{ fontWeight: 800, fontSize: 28, marginTop: 2 }}>{money(info?.amount || 0, info?.currency)}</div>
                <div style={{ fontSize: 13, opacity: 0.95, marginTop: 2 }}>
                  = {Number(info?.minutes || 0).toLocaleString()} call minutes
                </div>
              </>
            )}
          </div>

          <div style={{ padding: 20 }}>
            {stage === "loading" && <p style={{ color: "#64748b", textAlign: "center", margin: "24px 0" }}>Loading the payment details…</p>}

            {stage === "invalid" && (
              <p style={{ color: "#64748b", textAlign: "center", margin: "16px 0" }}>
                This payment link is invalid, already used, or has expired. Please ask for a new link.
              </p>
            )}

            {stage === "form" && (
              <div style={{ display: "grid", gap: 14 }}>
                <p style={{ color: "#64748b", fontSize: 14, margin: 0 }}>
                  Enter your mobile-money number. You’ll get a prompt on your phone to approve the payment with your PIN.
                </p>
                <div>
                  <label style={label}>Mobile-money phone</label>
                  <input style={input} value={phone} onChange={e => setPhone(e.target.value)} placeholder="0744 123 456" inputMode="tel" />
                </div>
                <div>
                  <label style={label}>Network</label>
                  <select style={input} value={provider} onChange={e => setProvider(e.target.value)}>
                    {PROVIDERS.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                  </select>
                </div>
                <div>
                  <label style={label}>Your name <span style={{ color: "#94a3b8", fontWeight: 400 }}>(optional)</span></label>
                  <input style={input} value={name} onChange={e => setName(e.target.value)} placeholder="Full name" />
                </div>
                {err ? <div style={{ color: "#dc2626", fontSize: 13 }}>{err}</div> : null}
                <button
                  onClick={pay}
                  disabled={submitting || !phone}
                  style={{ padding: "13px 16px", background: submitting || !phone ? "#86efac" : "#16a34a", color: "#fff", border: "none", borderRadius: 10, fontWeight: 700, fontSize: 15, cursor: submitting || !phone ? "default" : "pointer" }}>
                  {submitting ? "Sending prompt…" : `Pay ${money(info?.amount || 0, info?.currency)}`}
                </button>
              </div>
            )}

            {stage === "waiting" && (
              <div style={{ textAlign: "center", padding: "12px 0" }}>
                <div style={{ width: 44, height: 44, border: "4px solid #dcfce7", borderTopColor: "#16a34a", borderRadius: "50%", margin: "0 auto 16px", animation: "senda-spin 1s linear infinite" }} />
                <div style={{ fontWeight: 700, color: "#0f172a" }}>Waiting for your approval</div>
                <p style={{ color: "#64748b", fontSize: 14, marginTop: 6 }}>
                  Check your phone and approve the payment with your mobile-money PIN. This page updates automatically.
                </p>
                <style>{`@keyframes senda-spin { to { transform: rotate(360deg); } }`}</style>
              </div>
            )}

            {stage === "paid" && (
              <div style={{ textAlign: "center", padding: "12px 0" }}>
                <div style={{ width: 56, height: 56, background: "#dcfce7", borderRadius: "50%", margin: "0 auto 14px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 30, color: "#16a34a" }}>✓</div>
                <div style={{ fontWeight: 800, fontSize: 18, color: "#0f172a" }}>Payment received</div>
                <p style={{ color: "#64748b", fontSize: 14, marginTop: 6 }}>
                  {Number(info?.minutes || 0).toLocaleString()} minutes have been added to {info?.organization}. You can close this page.
                </p>
              </div>
            )}

            {stage === "failed" && (
              <div style={{ textAlign: "center", padding: "12px 0" }}>
                <div style={{ width: 56, height: 56, background: "#fee2e2", borderRadius: "50%", margin: "0 auto 14px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 28, color: "#dc2626" }}>!</div>
                <div style={{ fontWeight: 800, fontSize: 18, color: "#0f172a" }}>Payment not completed</div>
                <p style={{ color: "#64748b", fontSize: 14, marginTop: 6 }}>
                  The payment wasn’t completed. Please ask for a new payment link to try again.
                </p>
              </div>
            )}
          </div>
        </div>

        <p style={{ textAlign: "center", color: "#94a3b8", fontSize: 12, marginTop: 16 }}>Secured by SENDA · sendacopilot.com</p>
      </div>
    </div>
  );
}
