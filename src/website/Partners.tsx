import { cn } from "@/lib/utils";
import { focusRing } from "./Layout";
import { useSiteLang } from "./i18n";

/**
 * "Trusted by growing businesses": one row of the businesses SENDA really
 * serves. Only add a business here once it has agreed to be shown.
 *
 * To change the row, edit PARTNERS below: name, logo file (in
 * public/website/partners/), website, optional alt text and display order.
 */
export type Partner = {
  name: string;
  logo: string;
  url: string;
  /** Text read by screen readers; defaults to the name. */
  alt?: string;
  /** Lower numbers show first. */
  order: number;
  /** App-icon style logo: shown as a rounded tile. */
  icon?: boolean;
};

export const PARTNERS: Partner[] = [
  { order: 1, name: "Swahilies", logo: "/website/partners/swahilies.png", url: "https://www.swahilies.com/" },
  { order: 2, name: "Ijuka Luxury Coach", logo: "/website/partners/ijuka.png", url: "https://ijukaluxury.co.tz/" },
  { order: 3, name: "Harvest Point", logo: "/website/partners/harvestpoint.png", url: "https://harvestpoint.co.tz/" },
  { order: 4, name: "Magige Lens", logo: "/website/partners/magigelens.png", url: "https://magigelens.co.tz/" },
  { order: 5, name: "TangaYetu", logo: "/website/partners/tangayetu.png", url: "https://tz.linkedin.com/company/tangayetu/" },
  { order: 6, name: "Swahilies Pepea", logo: "/website/partners/swahilies-pepea.png", url: "https://play.google.com/store/apps/details?id=com.swahiliespepea.app", icon: true },
  { order: 7, name: "Kuza", logo: "/website/partners/kuza.png", url: "https://play.google.com/store/apps/details?id=com.kuza.com", icon: true },
  { order: 8, name: "Kinara Copilot", logo: "/website/partners/kinara.svg", url: "http://kinaracopilot.com/", icon: true },
  { order: 9, name: "Ankara MFI", logo: "/website/partners/ankara.png", url: "https://play.google.com/store/apps/details?id=com.ankaraapp.com", icon: true },
];

function PartnerLogo({ p, hidden }: { p: Partner; hidden?: boolean }) {
  return (
    <li className="flex flex-shrink-0 items-center px-7 sm:px-10" aria-hidden={hidden || undefined}>
      <a
        href={p.url}
        target="_blank"
        rel="noreferrer"
        tabIndex={hidden ? -1 : undefined}
        className={cn("group flex h-16 items-center justify-center rounded-lg", focusRing)}
      >
        <img
          src={p.logo}
          alt={hidden ? "" : (p.alt ?? p.name)}
          decoding="async"
          draggable={false}
          className={cn(
            "w-auto object-contain transition duration-300 group-hover:scale-105 motion-reduce:transition-none",
            p.icon ? "h-14 rounded-2xl shadow-sm ring-1 ring-black/5" : "h-14 max-w-[170px] mix-blend-multiply",
          )}
        />
      </a>
    </li>
  );
}

export function Partners({ partners = PARTNERS }: { partners?: Partner[] }) {
  const { tr } = useSiteLang();
  const list = [...partners].sort((a, b) => a.order - b.order);
  if (list.length === 0) return null;
  // The row is laid out twice and slides left by exactly one copy, so it loops with no jump.
  return (
    <section aria-labelledby="partners-title" className="bg-[#F8FAFF]">
      <style>{`
        @keyframes senda-partners-slide { from { transform: translateX(0); } to { transform: translateX(-50%); } }
        .senda-partners-track { animation: senda-partners-slide 38s linear infinite; }
        .senda-partners:hover .senda-partners-track, .senda-partners:focus-within .senda-partners-track { animation-play-state: paused; }
        @media (prefers-reduced-motion: reduce) { .senda-partners-track { animation: none; } .senda-partners { overflow-x: auto; } }
      `}</style>
      <div className="mx-auto flex max-w-[1320px] flex-col gap-4 px-5 py-6 sm:px-8 lg:flex-row lg:items-center lg:gap-8">
        <h2 id="partners-title" className="flex-shrink-0 text-center text-base font-medium text-[#08134B] lg:text-left">
          {tr("Trusted by growing businesses", "Inaaminiwa na biashara zinazokua")}
        </h2>
        {/* Phones: a tidy grid of equal tiles. Wider screens: the sliding row. */}
        <ul className="grid grid-cols-3 gap-2 sm:hidden">
          {list.map((p) => (
            <li key={p.name}>
              <a
                href={p.url}
                target="_blank"
                rel="noreferrer"
                className={cn("flex h-16 items-center justify-center rounded-xl border border-[#E2E8F0] bg-white px-3", focusRing)}
              >
                <img
                  src={p.logo}
                  alt={p.alt ?? p.name}
                  decoding="async"
                  draggable={false}
                  className={cn("max-w-full object-contain", p.icon ? "h-10 w-10 rounded-xl" : "max-h-10")}
                />
              </a>
            </li>
          ))}
        </ul>
        <div
          className="senda-partners hidden min-w-0 flex-1 overflow-hidden sm:block"
          style={{
            maskImage: "linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent)",
            WebkitMaskImage: "linear-gradient(90deg, transparent, #000 6%, #000 94%, transparent)",
          }}
        >
          <ul className="senda-partners-track flex w-max items-center">
            {list.map((p) => (
              <PartnerLogo key={p.name} p={p} />
            ))}
            {list.map((p) => (
              <PartnerLogo key={p.name + "-copy"} p={p} hidden />
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
