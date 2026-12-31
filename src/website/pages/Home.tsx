import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  BarChart3,
  ChartNoAxesColumn,
  Check,
  MessageCircle,
  MessageSquare,
  Database,
  Headphones,
  Headset,
  LayoutDashboard,
  Mail,
  MessageSquareText,
  PhoneCall,
  PhoneForwarded,
  Play,
  Send,
  ShieldCheck,
  Sparkles,
  Target,
  Users,
  Workflow,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ButtonLink, H2, Section, SitePage, Tag, focusRing } from "../Layout";
import { SampleCallCard, useSamplePlayback } from "../SampleCallPlayer";
import { Partners } from "../Partners";
import { HeroArt, ServiceCards } from "../HeroVisual";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { DiscussMock, ReviewCallMock, TrendsMock } from "../Mockups";
import { SmsComposerMock, TeamInboxMock, WaBroadcastMock } from "../ChannelMockups";
import { ProductKey, SAMPLE_LINES, SUPPORT, useContent } from "../content";
import { useSiteLang } from "../i18n";
import { Reveal } from "../Reveal";
import { DemoInvitation, Faqs } from "../CommonSections";

function Hero() {
  const { tr } = useSiteLang();
  return (
    <section
      aria-labelledby="hero-title"
      className="relative overflow-hidden bg-[#F8FAFF]"
    >
      <div className="mx-auto grid max-w-[1320px] gap-6 px-5 pt-6 sm:gap-10 sm:px-8 sm:pt-14 lg:grid-cols-2 lg:items-end lg:gap-6 lg:pt-0">
        <div className="min-w-0 lg:self-center lg:py-8">
          <h1
            id="hero-title"
            className="text-balance text-center text-3xl font-bold tracking-tight text-[#08134B] sm:text-4xl lg:text-left"
          >
            <span className="xl:block xl:whitespace-nowrap">{tr("AI powered call center,", "Kituo cha simu cha AI,")} </span>
            <span className="xl:block xl:whitespace-nowrap">{tr("SMS, WhatsApp for your business", "SMS na WhatsApp kwa biashara yako")}</span>
          </h1>
          <div className="mt-5 flex flex-row gap-3 sm:mt-8 sm:justify-center sm:gap-5 lg:justify-start">
            <Link
              to="/signup"
              className={cn(
                "group inline-flex items-center justify-center gap-3 h-12 min-w-0 flex-1 whitespace-nowrap rounded-xl bg-[#7000FF] px-3 text-[15px] font-semibold min-[390px]:text-base sm:flex-none sm:px-6 text-white shadow-[0_12px_28px_rgba(112,0,255,0.32)] transition-colors hover:bg-[#5B00D6]",
                focusRing,
              )}
            >
              {tr("Get started", "Anza sasa")}
            </Link>
            <Link
              to="/book-demo?source=home-hero"
              className={cn(
                "inline-flex items-center justify-center gap-3 rounded-xl border-2 border-[#7000FF] h-12 min-w-0 flex-1 whitespace-nowrap bg-white px-3 text-[15px] font-semibold min-[390px]:text-base sm:flex-none sm:px-6 text-[#7000FF] transition-colors hover:bg-[#F5EEFF]",
                focusRing,
              )}
            >
              {tr("Book a demo", "Omba onyesho")}
            </Link>
          </div>
        </div>

        {/* Agent on the curved shape, with the three services over its left side. */}
        <div className="relative min-w-0 lg:ml-auto lg:w-full lg:min-w-[430px] lg:max-w-[calc((100vh-200px)*1.333)]">
          <HeroArt className="mx-auto block h-auto w-full max-w-[340px] sm:max-w-[460px] lg:ml-auto lg:mr-0 lg:max-w-none" />
          <ServiceCards className="relative z-10 mt-4 pb-8 sm:pb-10 lg:absolute lg:left-0 lg:top-[17%] lg:mt-0 lg:pb-0" />
        </div>
      </div>
    </section>
  );
}

/** Four reasons, side by side with dividers. */
function WhySenda() {
  const { tr } = useSiteLang();
  const items = [
    { icon: Headset, label: tr("Handle customer calls", "Hudumia simu za wateja"), tone: "text-[#7000FF]" },
    { icon: Mail, label: tr("Send bulk SMS", "Tuma SMS kwa wingi"), tone: "text-[#7000FF]" },
    { icon: WhatsAppIcon, label: tr("Chat on WhatsApp", "Ongea kwa WhatsApp"), tone: "text-[#22C55E]" },
    { icon: ChartNoAxesColumn, label: tr("Track performance", "Fuatilia utendaji"), tone: "text-[#7000FF]" },
  ];
  return (
    <section aria-labelledby="why-title" className="bg-[#F8FAFF] py-10 sm:py-12">
      <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
        <Reveal>
          <h2 id="why-title" className="text-center text-3xl font-bold tracking-tight text-[#08134B] sm:text-4xl">
            {tr("Why SENDA", "Kwa nini SENDA")}
          </h2>
        </Reveal>
        <Reveal delay={80}>
          <ul className="mt-6 grid grid-cols-2 gap-y-6 sm:mt-8 sm:gap-y-8 lg:grid-cols-4">
            {items.map(({ icon: Icon, label, tone }, i) => (
              <li
                key={label}
                className={cn(
                  "flex flex-col items-center gap-2 px-2 text-center sm:gap-4 sm:px-3",
                  i % 2 === 1 && "border-l border-[#E2E8F0]",
                  i === 2 && "lg:border-l lg:border-[#E2E8F0]",
                )}
              >
                <Icon className={cn("h-8 w-8 sm:h-12 sm:w-12", tone)} strokeWidth={1.9} aria-hidden />
                <span className="text-[15px] font-semibold leading-snug tracking-tight text-[#08134B] sm:text-2xl">{label}</span>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

/** Live product preview: the sample call player and the SMS and WhatsApp screens. */
function ProductDemo() {
  const { tr } = useSiteLang();
  const playback = useSamplePlayback();
  const { hash, key } = useLocation();
  const [tab, setTab] = useState<ProductKey>("calls");
  const [expanded, setExpanded] = useState(false);
  // "Hear a sample call" links from other sections and pages land here expanded.
  useEffect(() => {
    if (hash === "#sample-call") {
      setTab("calls");
      setExpanded(true);
    }
  }, [hash, key]);

  const heroTabs: { key: ProductKey; label: string; icon: typeof PhoneCall }[] = [
    { key: "calls", label: tr("Call Center", "Kituo cha Simu"), icon: PhoneCall },
    { key: "sms", label: "Bulk SMS", icon: MessageSquare },
    { key: "whatsapp", label: "WhatsApp", icon: MessageCircle },
  ];
  const showWide = tab === "calls" && expanded;

  return (
    <section className="bg-[#EEF3FB] sm:bg-white sm:px-5 sm:py-10" aria-labelledby="demo-title">
      <div className="mx-auto max-w-[1320px] bg-[#EEF3FB] px-4 py-10 sm:rounded-2xl sm:px-6 sm:py-10 lg:py-12">
        <Reveal>
          <h2 id="demo-title" className="text-center text-3xl font-bold tracking-tight text-[#08134B] sm:text-4xl">
            {tr("See SENDA at work", "Ona SENDA ikifanya kazi")}
          </h2>
        </Reveal>
        <div id="hero-demo" className={cn("mx-auto mt-8 w-full min-w-0 scroll-mt-24 text-left", showWide ? "max-w-5xl" : "max-w-3xl")}>
          <div
            role="tablist"
            aria-label={tr("Product preview", "Onyesho la huduma")}
            className="mx-auto mb-4 flex w-fit rounded-full border border-[#E2E8F0] bg-white p-1 shadow-sm"
          >
            {heroTabs.map(({ key: k, label, icon: Icon }) => (
              <button
                key={k}
                role="tab"
                type="button"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-2 text-xs font-semibold transition-colors min-[360px]:px-3.5 min-[360px]:text-sm sm:px-4",
                  focusRing,
                  tab === k ? "bg-[#08134B] text-white" : "text-[#475569] hover:bg-[#F1F4F9]",
                )}
              >
                <Icon className="hidden h-4 w-4 min-[400px]:block" aria-hidden /> {label}
              </button>
            ))}
          </div>
          <div role="tabpanel">
            {tab === "sms" && <SmsComposerMock />}
            {tab === "whatsapp" && <WaBroadcastMock />}
            {tab === "calls" && (
              <SampleCallCard expanded={expanded} onExpand={() => setExpanded(true)} onCollapse={() => setExpanded(false)} playback={playback} />
            )}
          </div>
        </div>
      </div>
    </section>
  );
}

function ProductsOverview() {
  const { tr } = useSiteLang();
  const { PRODUCTS } = useContent();
  return (
    <Section grey labelledBy="products-title">
      <Reveal>
        <H2 id="products-title">{tr("Everything your customers use to reach you", "Kila njia wateja wanayotumia kukufikia")}</H2>
      </Reveal>
      <div className="mt-8 grid gap-x-10 gap-y-10 md:grid-cols-3">
        {PRODUCTS.map((p, i) => (
          <Reveal key={p.key} delay={i * 80} className="flex">
            <Link to={p.to} className={cn("group flex w-full flex-col border-t-2 border-[#08134B] pt-5", focusRing)}>
              <h3 className="text-2xl font-semibold tracking-tight text-[#08134B] group-hover:text-[#7000FF]">{p.name}</h3>
              <p className="mt-2 leading-relaxed text-[#475569]">{p.tagline}</p>
              <ul className="mt-5 flex-1 divide-y divide-[#E2E8F0] border-y border-[#E2E8F0] text-sm text-[#475569]">
                {p.points.map((pt) => (
                  <li key={pt} className="py-2.5">{pt}</li>
                ))}
              </ul>
              <div className="mt-5 flex flex-col items-start gap-3">
                <span className="whitespace-nowrap text-xl font-bold tracking-tight text-[#08134B]">{p.from}</span>
                <span className="inline-flex items-center whitespace-nowrap rounded-lg border border-[#7000FF] bg-white px-4 py-2 text-sm font-semibold text-[#7000FF] transition-colors group-hover:bg-[#7000FF] group-hover:text-white">
                  {tr("Learn more", "Soma zaidi")}
                </span>
              </div>
            </Link>
          </Reveal>
        ))}
      </div>
    </Section>
  );
}

function SharedInbox() {
  const { tr } = useSiteLang();
  const points = [
    tr("Assign and transfer conversations", "Kabidhi na hamisha mazungumzo"),
    tr("Saved replies", "Majibu yaliyohifadhiwa"),
    tr("Customer history in every thread", "Historia ya mteja kwenye kila mazungumzo"),
    tr("Role-based access", "Ufikiaji kulingana na wadhifa"),
  ];
  return (
    <Section labelledBy="inbox-title">
      <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:items-center">
        <Reveal>
          <H2 id="inbox-title">{tr("Every conversation in one place", "Mazungumzo yote mahali pamoja")}</H2>
          <ul className="mt-6 grid gap-2 text-[#475569] sm:grid-cols-2">
            {points.map((x) => (
              <li key={x} className="flex gap-2">
                <Check className="mt-1 h-4 w-4 flex-shrink-0 text-[#7000FF]" aria-hidden /> {x}
              </li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={120} className="min-w-0">
          <TeamInboxMock />
        </Reveal>
      </div>
    </Section>
  );
}

/** Light, rounded call-center highlight panel. */
function CallCenterPanel() {
  const { tr } = useSiteLang();
  return (
    <section className="bg-white" aria-labelledby="cc-panel-title">
      <div className="mx-auto max-w-6xl sm:px-6 sm:py-10">
        <Reveal>
          <div className="bg-[#EEF3FB] px-5 py-12 text-center sm:rounded-2xl sm:px-12 sm:py-14">
            <h2 id="cc-panel-title" className="mx-auto max-w-3xl text-3xl font-bold tracking-tight text-[#08134B] sm:text-4xl lg:text-5xl">
              {tr("Give every customer call a clear next step.", "Kila simu ya mteja ipate hatua inayofuata iliyo wazi.")}
            </h2>
            <p className="mx-auto mt-5 max-w-2xl text-lg leading-relaxed text-[#475569]">
              {tr(
                "Review calls, read transcripts and help your team follow up.",
                "Kagua simu, soma maandishi ya mazungumzo na saidia timu yako kufuatilia.",
              )}
            </p>
            <div className="mt-8 flex flex-col items-center justify-center gap-3 sm:flex-row">
              <Link
                to="/products/call-center"
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg bg-[#08134B] px-6 py-3 font-semibold text-white transition-colors hover:bg-[#101E43]",
                  focusRing,
                )}
              >
                {tr("Explore the Call Center", "Gundua Kituo cha Simu")}
              </Link>
              <Link
                to="/#sample-call"
                className={cn(
                  "inline-flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-white px-6 py-3 font-semibold text-[#08134B] transition-colors hover:bg-[#F8FAFF]",
                  focusRing,
                )}
              >
                <Play className="h-4 w-4" fill="currentColor" aria-hidden /> {tr("Hear a sample call", "Sikiliza simu ya mfano")}
              </Link>
            </div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function DevelopersStrip() {
  const { tr } = useSiteLang();
  return (
    <Section grey labelledBy="dev-title">
      <Reveal>
        <div className="grid gap-6 lg:grid-cols-[1fr_1fr] lg:items-center lg:gap-8 lg:rounded-3xl lg:border lg:border-[#E2E8F0] lg:bg-white lg:p-10">
          <div className="min-w-0">
            <H2 id="dev-title">{tr("Connect SENDA to the systems you already run", "Unganisha SENDA na mifumo unayotumia tayari")}</H2>
            <div className="mt-5 flex sm:mt-6">
              <ButtonLink to="/developer" variant="secondary" className="whitespace-nowrap">
                {tr("Open the API reference", "Fungua mwongozo wa API")}
              </ButtonLink>
            </div>
          </div>
          <pre className="min-w-0 whitespace-pre-wrap rounded-2xl bg-[#08134B] p-4 text-xs leading-relaxed text-[#C9D3E3] [overflow-wrap:anywhere] sm:p-5 sm:text-[13px]">
            <code>{`POST /api/integration/v1/sms/send/
Authorization: Bearer mif_your_api_key_here
Content-Type: application/json

{
  "recipients": ["+255712345678"],
  "message": "Tiketi yako imethibitishwa.",
  "sender_id": "SENDA"
}`}</code>
          </pre>
        </div>
      </Reveal>
    </Section>
  );
}

export function CustomerStory() {
  const { tr } = useSiteLang();
  const rows = [
    {
      icon: Target,
      title: tr("Challenge", "Changamoto"),
      body: tr(
        "Booking lines are busiest before the morning departures. Passengers ask about routes, times and fares, and some enquiries end without a booking or a callback.",
        "Simu za uhifadhi zinakuwa nyingi zaidi kabla ya safari za asubuhi. Abiria huuliza kuhusu njia, saa na nauli, na baadhi ya maombi huishia bila tiketi wala kupigiwa tena.",
      ),
    },
    {
      icon: Workflow,
      title: tr("Team workflow", "Utaratibu wa timu"),
      body: tr(
        "Each call is recorded and transcribed. Agents see the route, travel date and seats the passenger asked about, and the supervisor checks that every open enquiry has an owner.",
        "Kila simu hurekodiwa na kuandikwa. Wahudumu wanaona njia, tarehe ya safari na viti alivyoulizia abiria, na msimamizi anahakikisha kila ombi lililo wazi lina mhusika.",
      ),
    },
    {
      icon: BarChart3,
      title: tr("Outcome to measure", "Matokeo ya kupima"),
      body: tr(
        "Share of booking enquiries that receive a follow-up the same day. A verified result will be published here once a customer approves it.",
        "Asilimia ya maombi ya uhifadhi yanayofuatiliwa siku hiyo hiyo. Matokeo yaliyothibitishwa yatachapishwa hapa mteja atakapoyaidhinisha.",
      ),
    },
  ];
  return (
    <Section grey labelledBy="story-title">
      <div className="grid gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:items-center">
        <Reveal>
          <img
            src="/website/coach-depot.webp"
            alt={tr("Coaches parked at an operator's depot", "Mabasi yameegeshwa kwenye karakana ya kampuni")}
            className="aspect-[4/3] w-full rounded-3xl object-cover lg:aspect-[3/4]"
            loading="lazy"
          />
        </Reveal>
        <div>
          <Reveal>
            <Tag>{tr("Example use case", "Mfano wa matumizi")}</Tag>
            <H2 id="story-title" className="mt-4">
              {tr("Following up on coach booking enquiries", "Kufuatilia maombi ya kuhifadhi tiketi za basi")}
            </H2>
          </Reveal>
          <ul className="mt-8 space-y-4">
            {rows.map(({ icon: Icon, title, body }, i) => (
              <li key={title}>
                <Reveal delay={i * 80} className="flex gap-4 rounded-2xl border border-[#E2E8F0] bg-white p-5">
                  <Icon className="mt-0.5 h-6 w-6 flex-shrink-0 text-[#7000FF]" aria-hidden />
                  <div>
                    <h3 className="font-semibold text-[#08134B]">{title}</h3>
                    <p className="mt-1 leading-relaxed text-[#475569]">{body}</p>
                  </div>
                </Reveal>
              </li>
            ))}
          </ul>
          <Link to="/use-cases/transport" className={cn("mt-6 inline-flex items-center gap-1.5 font-semibold text-[#7000FF] hover:underline", focusRing)}>
            {tr("See the transport use case", "Ona mfano wa usafirishaji")}
          </Link>
        </div>
      </div>
    </Section>
  );
}

export function CallToFollowUp() {
  const { tr } = useSiteLang();
  const { SAMPLE_CALL } = useContent();
  const question = SAMPLE_LINES[5];
  const card = "flex h-full flex-col rounded-2xl border border-[#E2E8F0] p-5";
  return (
    <Section labelledBy="flow-title">
      <Reveal>
        <H2 id="flow-title">{tr("One passenger question, carried through to a reply", "Swali moja la abiria, hadi kupata jibu")}</H2>
      </Reveal>
      <ol className="mt-8 grid gap-5 md:grid-cols-3">
        <li>
          <Reveal className={card}>
            <StepHead n={1} icon={PhoneCall} title={tr("Incoming enquiry", "Ombi linaloingia")} />
            <p className="mt-1 text-sm text-[#475569]">
              {SAMPLE_CALL.time} · {SAMPLE_CALL.callerNumber}
            </p>
            <blockquote className="mt-4 rounded-xl bg-[#F8FAFF] p-4">
              <p className="text-[15px] text-[#08134B]">“{question.sw}”</p>
              <p className="mt-2 text-sm text-[#475569]">“{question.en}”</p>
            </blockquote>
          </Reveal>
        </li>
        <li>
          <Reveal delay={80} className={card}>
            <StepHead n={2} icon={MessageSquareText} title={tr("Review the call", "Kagua simu")} />
            <p className="mt-1 text-sm text-[#475569]">{tr("Recording, transcript and key details", "Rekodi, maandishi na mambo muhimu")}</p>
            <dl className="mt-4 space-y-1.5 text-sm">
              {[
                [tr("Route", "Njia"), SAMPLE_CALL.route],
                [tr("Coach", "Basi"), tr(`Tomorrow, ${SAMPLE_CALL.departure}`, `Kesho, ${SAMPLE_CALL.departure}`)],
                [tr("Seats", "Viti"), String(SAMPLE_CALL.seats)],
                [tr("Asked", "Aliuliza"), tr("Pay by phone", "Kulipa kwa simu")],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between gap-3 rounded-lg bg-[#F8FAFF] px-3 py-2">
                  <dt className="text-[#475569]">{k}</dt>
                  <dd className="text-right font-medium text-[#08134B]">{v}</dd>
                </div>
              ))}
            </dl>
          </Reveal>
        </li>
        <li>
          <Reveal delay={160} className={card}>
            <StepHead n={3} icon={Send} title={tr("Team follows up", "Timu inafuatilia")} />
            <p className="mt-1 text-sm text-[#475569]">
              {tr("Owner", "Mhusika")}: {SAMPLE_CALL.agent} · {tr("Bookings team", "Timu ya uhifadhi")}
            </p>
            <div className="mt-4 rounded-xl border border-[#D6E2FB] bg-[#F4F8FF] p-4">
              <p className="text-xs font-semibold text-[#5B00D6]">{tr("Staff response (SMS)", "Jibu la mhudumu (SMS)")}</p>
              <p className="mt-1.5 text-[15px] text-[#08134B]">
                “Habari! Hiki ni kiungo cha kuhifadhi viti 3 kwenye basi la saa tatu asubuhi kwenda Arusha. Asante — Safari Bora Coaches.”
              </p>
              <p className="mt-2 text-sm text-[#475569]">
                “Hello! Here is the link to reserve 3 seats on the 9:00 AM coach to Arusha. Thank you — Safari Bora Coaches.”
              </p>
            </div>
            <span className="mt-3">
              <Tag tone="green">{tr("Followed up", "Imefuatiliwa")}</Tag>
            </span>
          </Reveal>
        </li>
      </ol>
    </Section>
  );
}

function StepHead({ n, icon: Icon, title }: { n: number; icon: typeof PhoneCall; title: string }) {
  return (
    <div className="flex items-center gap-3">
      <span className="font-heading text-2xl font-semibold leading-none tabular-nums text-[#7000FF]">{n}</span>
      <h3 className="text-lg font-semibold text-[#08134B]">{title}</h3>
    </div>
  );
}

export function HowItWorks() {
  const { tr } = useSiteLang();
  const stages = [
    {
      icon: PhoneForwarded,
      title: tr("Business phone line", "Namba ya simu ya biashara"),
      body: tr(
        "Keep the number customers already call and forward it to SENDA.",
        "Endelea kutumia namba ambayo wateja tayari wanaipiga na uielekeze kwa SENDA.",
      ),
    },
    {
      icon: Sparkles,
      title: "SENDA",
      body: tr(
        "Each call is recorded, transcribed and summarised with the key details and a suggested next step.",
        "Kila simu hurekodiwa, huandikwa na kufupishwa pamoja na mambo muhimu na hatua inayopendekezwa.",
      ),
    },
    {
      icon: LayoutDashboard,
      title: tr("Team dashboard", "Dashibodi ya timu"),
      body: tr(
        "Agents and supervisors review the call, agree the next step and track follow-ups.",
        "Wahudumu na wasimamizi wanakagua simu, wanakubaliana hatua inayofuata na kufuatilia utekelezaji.",
      ),
    },
  ];
  return (
    <Section grey labelledBy="how-title">
      <Reveal>
        <H2 id="how-title">{tr("From your phone line to your team in three steps", "Kutoka namba yako ya simu hadi kwa timu yako kwa hatua tatu")}</H2>
      </Reveal>
      <ol className="mt-8 grid gap-x-10 gap-y-6 border-t sm:mt-10 sm:gap-y-8 border-[#C9D3E3] md:grid-cols-3">
        {stages.map(({ title, body }, i) => (
          <li key={title}>
            <Reveal delay={i * 80} className="pt-5">
              <h3 className="flex items-baseline gap-3 text-xl font-semibold text-[#08134B]">
                <span className="flex-shrink-0 text-3xl font-semibold leading-none tabular-nums text-[#7000FF]" aria-hidden>{i + 1}</span>
                <span><span className="sr-only">{tr("Step", "Hatua")} {i + 1}: </span>{title}</span>
              </h3>
              <p className="mt-2 leading-relaxed text-[#475569]">{body}</p>
            </Reveal>
          </li>
        ))}
      </ol>
      <Link to="/products/call-center" className={cn("mt-8 inline-flex items-center gap-1.5 font-semibold text-[#7000FF] hover:underline", focusRing)}>
        {tr("Explore the Call Center", "Gundua Kituo cha Simu")}
      </Link>
    </Section>
  );
}

export function TeamReview() {
  const { tr } = useSiteLang();
  const tabs = [
    { key: "review", label: tr("Review a call", "Kagua simu"), view: <ReviewCallMock /> },
    { key: "discuss", label: tr("Discuss the next step", "Jadilini hatua inayofuata"), view: <DiscussMock /> },
    { key: "trends", label: tr("Check call trends", "Angalia mwenendo wa simu"), view: <TrendsMock /> },
  ];
  const [active, setActive] = useState("review");
  return (
    <Section labelledBy="review-title">
      <Reveal className="text-center">
        <H2 id="review-title">{tr("Review calls with your team", "Kagueni simu pamoja na timu yako")}</H2>
      </Reveal>
      <Reveal delay={80}>
        <div role="tablist" aria-label={tr("Team review views", "Mionekano ya ukaguzi wa timu")} className="mx-auto mt-8 grid max-w-3xl gap-2 sm:grid-cols-3">
          {tabs.map((t) => (
            <button
              key={t.key}
              role="tab"
              id={`tab-${t.key}`}
              aria-selected={active === t.key}
              aria-controls={`panel-${t.key}`}
              type="button"
              onClick={() => setActive(t.key)}
              className={cn(
                "rounded-xl px-4 py-3 text-[15px] font-semibold transition-colors",
                focusRing,
                active === t.key ? "bg-[#7000FF] text-white" : "border border-[#E2E8F0] bg-white text-[#08134B] hover:bg-[#F8FAFF]",
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div className="mx-auto mt-6 max-w-4xl">
          {tabs.map((t) => (
            <div key={t.key} role="tabpanel" id={`panel-${t.key}`} aria-labelledby={`tab-${t.key}`} hidden={active !== t.key}>
              {t.view}
            </div>
          ))}
        </div>
      </Reveal>
    </Section>
  );
}

export function TrustAndSupport() {
  const { tr } = useSiteLang();
  const cards = [
    {
      icon: Users,
      title: tr("Who can access calls", "Nani anaweza kufikia simu"),
      body: tr(
        "Access is role-based. Your administrators invite agents and supervisors and decide who can open recordings, transcripts and reports.",
        "Ufikiaji unategemea wadhifa. Wasimamizi wa mfumo wako huwaalika wahudumu na wasimamizi, na huamua nani anaweza kufungua rekodi, maandishi na ripoti.",
      ),
      link: { label: tr("How access works", "Jinsi ufikiaji unavyofanya kazi"), to: "/products/call-center#walkthrough", external: false },
    },
    {
      icon: Database,
      title: tr("How call data is handled", "Jinsi data za simu zinavyoshughulikiwa"),
      body: tr(
        "Recordings and transcripts are stored for your organisation only and are used to provide the service. Our privacy notice explains what we keep and why.",
        "Rekodi na maandishi huhifadhiwa kwa ajili ya shirika lako pekee na hutumika kutoa huduma. Taarifa yetu ya faragha inaeleza tunachohifadhi na kwa nini.",
      ),
      link: { label: tr("Read the privacy notice", "Soma taarifa ya faragha"), to: "/privacy", external: false },
    },
    {
      icon: Headphones,
      title: tr("Who to contact for support", "Wasiliana na nani kwa msaada"),
      body: tr(
        `Call or WhatsApp ${SUPPORT.phoneDisplay}, or email ${SUPPORT.email}. During setup you have a named SENDA contact.`,
        `Piga simu au tuma WhatsApp kwa ${SUPPORT.phoneDisplay}, au barua pepe kwa ${SUPPORT.email}. Wakati wa kuanza utakuwa na mtu maalum wa SENDA wa kuwasiliana naye.`,
      ),
      link: { label: tr("Message support on WhatsApp", "Tuma ujumbe kwa msaada kupitia WhatsApp"), to: SUPPORT.whatsappHref, external: true },
    },
  ];
  return (
    <Section grey labelledBy="trust-title">
      <Reveal>
        <H2 id="trust-title">{tr("Know what to expect before you go live", "Jua cha kutarajia kabla ya kuanza kutumia")}</H2>
      </Reveal>
      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {cards.map(({ icon: Icon, title, body, link }, i) => (
          <Reveal key={title} delay={i * 80} className="flex min-w-0 flex-col rounded-2xl border border-[#E2E8F0] bg-white p-6">
            <Icon className="h-8 w-8 text-[#7000FF]" aria-hidden />
            <h3 className="mt-5 text-xl font-semibold text-[#08134B]">{title}</h3>
            <p className="mt-2 flex-1 leading-relaxed [overflow-wrap:anywhere] text-[#475569]">{body}</p>
            {link.external ? (
              <a href={link.to} target="_blank" rel="noreferrer" className={cn("mt-5 inline-flex items-center gap-1.5 font-semibold text-[#7000FF] hover:underline", focusRing)}>
                {link.label}
              </a>
            ) : (
              <Link to={link.to} className={cn("mt-5 inline-flex items-center gap-1.5 font-semibold text-[#7000FF] hover:underline", focusRing)}>
                {link.label}
              </Link>
            )}
          </Reveal>
        ))}
      </div>
      <p className="mt-6 flex items-center gap-2 text-sm text-[#475569]">
        <ShieldCheck className="h-4 w-4 text-[#7000FF]" aria-hidden />{" "}
        {tr(
          "SENDA is built and supported in Tanzania.",
          "SENDA imejengwa na inahudumiwa nchini Tanzania.",
        )}
      </p>
    </Section>
  );
}

export default function Home() {
  const { tr } = useSiteLang();
  const { FAQS, SMS_FAQS, WA_FAQS } = useContent();
  return (
    <SitePage
      title={tr(
        "SENDA — Call Center, Bulk SMS and WhatsApp for Tanzanian businesses",
        "SENDA — Kituo cha Simu, SMS na WhatsApp kwa biashara za Tanzania",
      )}
    >
      <Hero />
      <Partners />
      <WhySenda />
      <ProductDemo />
      <ProductsOverview />
      <CallCenterPanel />
      <CallToFollowUp />
      <HowItWorks />
      <TeamReview />
      <SharedInbox />
      <DevelopersStrip />
      <TrustAndSupport />
      <DemoInvitation />
      <Faqs items={[...FAQS.slice(0, 3), SMS_FAQS[0], WA_FAQS[0], SMS_FAQS[1], FAQS[5]]} />
    </SitePage>
  );
}
