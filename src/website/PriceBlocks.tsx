// Price cards and the SMS calculator, shared by the pricing, bulk SMS and WhatsApp pages.
import { useState } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";
import { ButtonLink, Tag } from "./Layout";
import { SMS_MIN_CREDITS, Tier, fmtTZS, smsRateFor } from "./content";
import { useSiteLang } from "./i18n";
import { Reveal } from "./Reveal";

export function TierCards({ tiers, unit, ctaTo, ctaLabel }: { tiers: Tier[]; unit: string; ctaTo: string; ctaLabel: string }) {
  const { tr } = useSiteLang();
  return (
    <ul className="grid gap-5 md:grid-cols-3">
      {tiers.map((t, i) => (
        <li key={t.name} className="flex">
          <Reveal delay={i * 80} className="flex w-full">
            <div
              className={cn(
                "relative flex w-full flex-col rounded-2xl border bg-white p-6",
                t.popular ? "border-2 border-[#7000FF] shadow-lg shadow-[#7000FF]/10" : "border-[#E2E8F0]",
              )}
            >
              {t.popular && (
                <span className="absolute -top-3 left-6">
                  <Tag>{tr("Most popular", "Maarufu zaidi")}</Tag>
                </span>
              )}
              <h3 className="text-xl font-bold text-[#08134B]">{t.name}</h3>
              <p className="mt-1 text-sm text-[#475569]">{t.summary}</p>
              <p className="mt-5 text-3xl font-bold tabular-nums text-[#08134B]">
                TZS {t.rate}
                <span className="text-base font-semibold text-[#475569]"> / {unit}</span>
              </p>
              <p className="text-sm text-[#475569]">{t.range}</p>
              <ul className="mt-5 flex-1 space-y-2 text-sm text-[#475569]">
                {t.features.map((f) => (
                  <li key={f} className="flex gap-2">
                    <Check className="mt-0.5 h-4 w-4 flex-shrink-0 text-[#7000FF]" aria-hidden /> {f}
                  </li>
                ))}
              </ul>
              <ButtonLink to={ctaTo} variant={t.popular ? "primary" : "secondary"} className="mt-6 w-full">
                {ctaLabel}
              </ButtonLink>
            </div>
          </Reveal>
        </li>
      ))}
    </ul>
  );
}

export function SmsCalculator() {
  const { tr } = useSiteLang();
  const [credits, setCredits] = useState("50000");
  const n = Number(credits.replace(/\D/g, "")) || 0;
  const below = n > 0 && n < SMS_MIN_CREDITS;
  const rate = smsRateFor(n);
  const nFmt = n.toLocaleString("en-US");
  return (
    <div className="grid gap-6 rounded-2xl border border-[#E2E8F0] bg-white p-6 md:grid-cols-[1fr_1fr] md:items-center">
      <div>
        <label htmlFor="sms-credits" className="text-lg font-semibold text-[#08134B]">
          {tr("Estimate your cost", "Kadiria gharama yako")}
        </label>
        <p className="mt-1 text-sm text-[#475569]">
          {tr(
            "Enter how many SMS you want to buy. The rate drops automatically as volume grows.",
            "Weka idadi ya SMS unazotaka kununua. Bei hushuka kiotomatiki kadiri idadi inavyoongezeka.",
          )}
        </p>
        <input
          id="sms-credits"
          inputMode="numeric"
          value={n ? nFmt : ""}
          onChange={(e) => setCredits(e.target.value.replace(/\D/g, "").slice(0, 8))}
          placeholder={tr("e.g. 50,000", "mfano 50,000")}
          aria-describedby="sms-credits-hint"
          className="mt-4 w-full rounded-xl border border-[#E2E8F0] px-4 py-3 text-lg tabular-nums text-[#08134B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7000FF]"
        />
        <p id="sms-credits-hint" className={cn("mt-2 text-sm", below ? "text-[#B42318]" : "text-[#475569]")}>
          {tr("Minimum purchase:", "Kiwango cha chini cha ununuzi:")} {tr(`${SMS_MIN_CREDITS.toLocaleString("en-US")} SMS`, `SMS ${SMS_MIN_CREDITS.toLocaleString("en-US")}`)}.
        </p>
      </div>
      <div className="rounded-2xl bg-[#F8FAFF] p-5" aria-live="polite">
        <p className="text-sm text-[#475569]">{tr("Total cost", "Gharama jumla")}</p>
        <p className="text-4xl font-bold tabular-nums text-[#08134B]">{n && !below ? fmtTZS(n * rate) : "—"}</p>
        <p className="mt-1 text-sm text-[#475569]">
          {n && !below
            ? tr(`${nFmt} SMS at TZS ${rate} each`, `SMS ${nFmt} kwa TZS ${rate} kila moja`)
            : tr("Enter at least 1,000 SMS", "Weka angalau SMS 1,000")}
        </p>
        <ButtonLink to="/signup" className="mt-5 w-full">
          {tr("Create an account to buy", "Fungua akaunti ili ununue")}
        </ButtonLink>
      </div>
    </div>
  );
}
