import { BarChart3, BadgeCheck, CalendarClock, Code2, FileText, Languages, Users } from "lucide-react";
import { ButtonLink, H2, Section, SitePage } from "../Layout";
import { SmsComposerMock, SmsReportMock, TeamInboxMock } from "../ChannelMockups";
import { useContent } from "../content";
import { useSiteLang } from "../i18n";
import { Reveal } from "../Reveal";
import { DemoInvitation, Faqs } from "../CommonSections";
import { SmsCalculator, TierCards } from "../PriceBlocks";

export default function BulkSms() {
  const { tr } = useSiteLang();
  const { SMS_TIERS, SMS_FAQS } = useContent();
  const features = [
    {
      icon: CalendarClock,
      title: tr("Campaigns and scheduling", "Kampeni na ratiba"),
      body: tr(
        "Create a campaign once and send it now or at the time your customers are most likely to read it.",
        "Tengeneza kampeni mara moja na uitume sasa au wakati ambao wateja wako wana uwezekano mkubwa wa kuisoma.",
      ),
    },
    {
      icon: BarChart3,
      title: tr("Real-time delivery reports", "Ripoti za uwasilishaji papo hapo"),
      body: tr(
        "See delivered, pending and failed messages for every campaign and every number.",
        "Ona ujumbe uliowasilishwa, unaosubiri na ulioshindwa kwa kila kampeni na kila namba.",
      ),
    },
    {
      icon: BadgeCheck,
      title: tr("Your own sender name", "Jina lako la mtumaji"),
      body: tr(
        "Send from your business name instead of a number. We handle the approval with the networks.",
        "Tuma kwa jina la biashara yako badala ya namba. Sisi tunashughulikia idhini kutoka kwa mitandao.",
      ),
    },
    {
      icon: Users,
      title: tr("Contact management", "Usimamizi wa mawasiliano"),
      body: tr(
        "Import contacts from CSV, organise them into groups and send to the right segment.",
        "Leta mawasiliano kutoka CSV, yapange kwenye makundi na utume kwa kundi sahihi.",
      ),
    },
    {
      icon: FileText,
      title: tr("Templates", "Violezo"),
      body: tr(
        "Save the messages you send often, such as reminders and receipts, and reuse them in one click.",
        "Hifadhi ujumbe unaotuma mara kwa mara, kama vikumbusho na risiti, na uutumie tena kwa kubofya mara moja.",
      ),
    },
    {
      icon: Languages,
      title: tr("Kiswahili and English", "Kiswahili na Kiingereza"),
      body: tr(
        "Write in the language your customers speak. Messages also support French and Arabic.",
        "Andika kwa lugha wanayozungumza wateja wako. Ujumbe pia unaweza kuwa kwa Kifaransa na Kiarabu.",
      ),
    },
  ];

  return (
    <SitePage title={tr("Bulk SMS — SENDA", "SMS — SENDA")}>
      <section className="bg-white" aria-labelledby="sms-title">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-10 px-4 pb-16 pt-12 sm:px-6 lg:grid-cols-[0.9fr_1.1fr] lg:items-center lg:pt-16">
          <div className="min-w-0">
            <h1 id="sms-title" className="text-4xl font-extrabold leading-[1.08] tracking-tight text-[#08134B] sm:text-5xl">
              {tr("Reach every customer by SMS, on every network", "Wafikie wateja wako wote kwa SMS, kwenye kila mtandao")}
            </h1>
            <div className="mt-8 flex flex-col gap-3 sm:flex-row">
              <ButtonLink to="/signup">{tr("Get started", "Anza sasa")}</ButtonLink>
              <ButtonLink to="/pricing#sms" variant="secondary">
                {tr("See SMS prices", "Tazama bei za SMS")}
              </ButtonLink>
            </div>
            <p className="mt-4 text-sm text-[#475569]">
              {tr("No contract and no setup fee. From TZS 12 per SMS.", "Hakuna mkataba wala ada ya kuanzisha. Kuanzia TZS 12 kwa SMS.")}
            </p>
          </div>
          <div className="min-w-0">
            <SmsComposerMock />
          </div>
        </div>
      </section>

      <Section grey labelledBy="sms-features-title">
        <Reveal>
          <H2 id="sms-features-title">{tr("Everything you need to send SMS at scale", "Kila unachohitaji kutuma SMS")}</H2>
        </Reveal>
        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {features.map(({ icon: Icon, title, body }, i) => (
            <Reveal key={title} delay={(i % 3) * 80}>
              <div className="h-full rounded-2xl border border-[#E2E8F0] bg-white p-6">
                <Icon className="h-7 w-7 text-[#7000FF]" aria-hidden />
                <h3 className="mt-4 text-lg font-semibold text-[#08134B]">{title}</h3>
                <p className="mt-2 leading-relaxed text-[#475569]">{body}</p>
              </div>
            </Reveal>
          ))}
        </div>
      </Section>

      <Section labelledBy="sms-report-title">
        <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
          <Reveal>
            <H2 id="sms-report-title">{tr("Know what reached your customers", "Jua kilichowafikia wateja wako")}</H2>
          </Reveal>
          <Reveal delay={120}>
            <SmsReportMock />
          </Reveal>
        </div>
      </Section>

      <Section grey id="replies" labelledBy="sms-replies-title">
        <div className="grid gap-10 lg:grid-cols-[1.2fr_0.8fr] lg:items-center">
          <Reveal>
            <TeamInboxMock />
          </Reveal>
          <Reveal delay={120}>
            <H2 id="sms-replies-title">{tr("Answer replies with your team", "Jibuni majibu ya wateja kama timu")}</H2>
          </Reveal>
        </div>
      </Section>

      <Section labelledBy="sms-api-title">
        <Reveal>
          <div className="flex flex-col gap-6 rounded-3xl border border-[#E2E8F0] p-6 sm:p-10 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 id="sms-api-title" className="flex items-center gap-3 text-2xl font-bold text-[#08134B]">
                <Code2 className="h-6 w-6 text-[#7000FF]" aria-hidden /> {tr("Send from your own system", "Tuma kutoka kwenye mfumo wako")}
              </h2>
              <p className="mt-2 max-w-xl text-[#475569]">
                {tr(
                  "Use the REST API and delivery webhooks for OTPs, alerts and notifications.",
                  "Tumia REST API na webhooks za uwasilishaji kwa OTP, tahadhari na taarifa.",
                )}
              </p>
            </div>
            <ButtonLink to="/developer" variant="secondary">
              {tr("Open the API reference", "Fungua maelezo ya API")}
            </ButtonLink>
          </div>
        </Reveal>
      </Section>

      <Section grey id="sms-pricing" labelledBy="sms-pricing-title">
        <Reveal>
          <H2 id="sms-pricing-title">{tr("Pay only for what you send", "Lipia tu unachotuma")}</H2>
        </Reveal>
        <div className="mt-10">
          <TierCards tiers={SMS_TIERS} unit="SMS" ctaTo="/signup" ctaLabel={tr("Get started", "Anza sasa")} />
        </div>
        <Reveal className="mt-6">
          <SmsCalculator />
        </Reveal>
      </Section>

      <DemoInvitation source="bulk-sms" />
      <Faqs items={SMS_FAQS} title={tr("Bulk SMS questions", "Maswali kuhusu SMS")} />
    </SitePage>
  );
}
