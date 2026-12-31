// Blocks shown on several public pages. They live here, not in pages/Home.tsx, so a page that only
// needs the FAQ or the demo invitation does not download the whole home page with it.
import { useState } from "react";
import { ChevronDown, Play } from "lucide-react";
import { cn } from "@/lib/utils";
import { ButtonLink, H2, Section, focusRing } from "./Layout";
import { useContent } from "./content";
import { useSiteLang } from "./i18n";
import { Reveal } from "./Reveal";

export function DemoInvitation({ source = "home" }: { source?: string }) {
  const { tr } = useSiteLang();
  return (
    <Section labelledBy="invite-title">
      <Reveal>
        <div className="rounded-3xl border border-[#E2E8F0] bg-[#F8FAFF] px-6 py-12 text-center sm:px-12">
          <H2 id="invite-title">
            {tr("See how SENDA fits your team.", "Ona jinsi SENDA inavyoifaa timu yako.")}
          </H2>
          <div className="mt-8 flex flex-col justify-center gap-3 sm:flex-row">
            <ButtonLink to={`/book-demo?source=${source}-invite`}>{tr("Book a demo", "Omba onyesho")}</ButtonLink>
            <ButtonLink to="/#sample-call" variant="secondary">
              <Play className="h-4 w-4" fill="currentColor" aria-hidden /> {tr("Hear a sample call", "Sikiliza simu ya mfano")}
            </ButtonLink>
          </div>
        </div>
      </Reveal>
    </Section>
  );
}

export function Faqs({ items, title }: { items?: { q: string; a: string }[]; title?: string }) {
  const { tr } = useSiteLang();
  const { FAQS } = useContent();
  const list = items ?? FAQS;
  const heading = title ?? tr("Frequently asked questions", "Maswali yanayoulizwa mara kwa mara");
  const [open, setOpen] = useState(0);
  return (
    <Section grey labelledBy="faq-title">
      <Reveal className="text-center">
        <H2 id="faq-title">{heading}</H2>
      </Reveal>
      <Reveal delay={80}>
        <div className="mx-auto mt-8 max-w-3xl space-y-3">
          {list.map((f, i) => {
            const isOpen = open === i;
            return (
              <div key={f.q} className={cn("rounded-2xl border bg-white", isOpen ? "border-[#7000FF]" : "border-[#E2E8F0]")}>
                <h3>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls={`faq-${i}`}
                    onClick={() => setOpen(isOpen ? -1 : i)}
                    className={cn("flex w-full items-center justify-between gap-4 rounded-2xl px-5 py-4 text-left text-[17px] font-semibold text-[#08134B]", focusRing)}
                  >
                    {f.q}
                    <ChevronDown className={cn("h-5 w-5 flex-shrink-0 text-[#7000FF] transition-transform", isOpen && "rotate-180")} aria-hidden />
                  </button>
                </h3>
                <div id={`faq-${i}`} hidden={!isOpen} className="px-5 pb-5 leading-relaxed text-[#475569]">
                  {f.a}
                </div>
              </div>
            );
          })}
        </div>
      </Reveal>
    </Section>
  );
}
