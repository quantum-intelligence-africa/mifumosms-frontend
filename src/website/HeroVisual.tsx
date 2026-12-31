import { Link } from "react-router-dom";
import { MessageSquareText, Phone } from "lucide-react";
import type { ComponentType, SVGAttributes } from "react";
import { cn } from "@/lib/utils";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { focusRing } from "./Layout";
import { useSiteLang } from "./i18n";

/**
 * Right side of the home hero, drawn entirely in code (SVG + HTML): the purple
 * and blue curved shape, a call-centre agent with a headset and laptop, and the
 * three service cards. No picture files are used, so it stays sharp at any size
 * and adds nothing to the page weight.
 */

type Service = {
  key: string;
  label: string;
  to: string;
  icon: ComponentType<SVGAttributes<SVGSVGElement>>;
  /** icon circle colours */
  tone: string;
  /** how far the card sits from the left edge on desktop */
  shift: string;
};

export function useHeroServices(): Service[] {
  const { tr } = useSiteLang();
  return [
    {
      key: "calls",
      label: tr("Call Center", "Kituo cha Simu"),
      to: "/products/call-center",
      icon: Phone,
      tone: "bg-[#7000FF] text-white",
      shift: "lg:ml-9",
    },
    {
      key: "sms",
      label: "Bulk SMS",
      to: "/products/bulk-sms",
      icon: MessageSquareText,
      tone: "bg-[#087BFF] text-white",
      shift: "lg:ml-4",
    },
    {
      key: "whatsapp",
      label: "WhatsApp",
      to: "/products/whatsapp",
      icon: WhatsAppIcon,
      tone: "bg-[#22C55E] text-white",
      shift: "lg:ml-0",
    },
  ];
}

export function ServiceCards({ className }: { className?: string }) {
  const services = useHeroServices();
  const { tr } = useSiteLang();
  return (
    <ul aria-label={tr("SENDA services", "Huduma za SENDA")} className={cn("grid grid-cols-3 gap-2 sm:gap-3 lg:flex lg:flex-col lg:gap-[18px]", className)}>
      {services.map(({ key, label, to, icon: Icon, tone, shift }) => (
        <li key={key} className={cn("min-w-0", shift)}>
          <Link
            to={to}
            className={cn(
              "group flex h-full w-full flex-col items-center gap-2 rounded-2xl bg-white px-2 py-3 text-center shadow-[0_6px_18px_rgba(8,19,75,0.08)] ring-1 ring-[#08134B]/[0.06] lg:h-auto lg:flex-row lg:gap-4 lg:rounded-[20px] lg:py-3 lg:pl-4 lg:pr-6 lg:text-left lg:shadow-[0_10px_30px_rgba(8,19,75,0.10)] lg:ring-[#08134B]/[0.04] transition duration-300 hover:-translate-y-0.5 hover:shadow-[0_16px_40px_rgba(8,19,75,0.16)] motion-reduce:transition-none motion-reduce:hover:translate-y-0 lg:w-[250px] xl:w-[272px] xl:py-3.5",
              focusRing,
            )}
          >
            <span className={cn("flex h-10 w-10 flex-shrink-0 lg:h-11 lg:w-11 items-center justify-center rounded-full xl:h-12 xl:w-12", tone)}>
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="text-[13px] font-semibold leading-tight tracking-tight text-[#08134B] min-[390px]:text-sm lg:text-base xl:text-lg">{label}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The curved shape and the agent. Decorative: the cards carry the meaning. */
export function HeroArt({ className }: { className?: string }) {
  return (
    <svg viewBox="0 40 640 480" className={className} aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="hv-purple" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#7000FF" />
          <stop offset="0.55" stopColor="#8F4DFF" />
          <stop offset="1" stopColor="#B58CFF" />
        </linearGradient>
        <linearGradient id="hv-blue" x1="0" y1="1" x2="1" y2="0">
          <stop offset="0" stopColor="#0A5CF5" />
          <stop offset="0.6" stopColor="#087BFF" />
          <stop offset="1" stopColor="#00C8F8" />
        </linearGradient>
        <linearGradient id="hv-cyan" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7FDFFF" stopOpacity="0.85" />
          <stop offset="1" stopColor="#D9F4FF" stopOpacity="0.5" />
        </linearGradient>
        <linearGradient id="hv-polo" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1C2C63" />
          <stop offset="1" stopColor="#101E43" />
        </linearGradient>
        <linearGradient id="hv-skin" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#A0623F" />
          <stop offset="1" stopColor="#7E4A2E" />
        </linearGradient>
        <linearGradient id="hv-laptop" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8C95A8" />
          <stop offset="1" stopColor="#5A6377" />
        </linearGradient>
      </defs>

      {/* Curved background: purple sweep, blue wave, light cyan edge. */}
      <path d="M612 150C640 260 628 410 596 520H470C520 400 560 250 612 150Z" fill="url(#hv-cyan)" />
      <path d="M40 520C110 410 250 280 380 170C470 92 578 22 618 52C652 80 610 150 560 215C500 292 470 400 440 520Z" fill="url(#hv-purple)" />
      <path d="M300 520C350 430 450 310 520 250C560 216 604 190 618 200C632 290 600 420 572 520Z" fill="url(#hv-blue)" />

      {/* Hair bun, behind the head. */}
      <g>
        <circle cx="470" cy="118" r="62" fill="#2B1A1C" />
        <g fill="none" stroke="#3D2526" strokeWidth="4" strokeLinecap="round" opacity="0.7">
          <path d="M424 96c18-22 50-30 76-20" />
          <path d="M414 124c26-24 70-30 106-12" />
          <path d="M420 152c30-18 68-20 100-6" />
          <path d="M452 62c-10 30-8 78 6 112" />
          <path d="M492 62c10 30 8 78-6 112" />
        </g>
      </g>

      {/* Shoulders and polo shirt. */}
      <path d="M250 520C252 446 292 398 366 382L410 370C424 396 452 396 466 370L510 382C584 398 624 446 626 520Z" fill="url(#hv-polo)" />
      {/* Neck. */}
      <path d="M410 318V372C424 398 452 398 466 372V318Z" fill="#7A472C" />
      {/* Collar and placket. */}
      <path d="M408 366L438 412L388 404Z" fill="#26397A" />
      <path d="M468 366L438 412L488 404Z" fill="#26397A" />
      <path d="M438 412V486" stroke="#0A1535" strokeWidth="3" strokeLinecap="round" />
      <circle cx="438" cy="436" r="3.2" fill="#C8D2EA" />
      <circle cx="438" cy="462" r="3.2" fill="#C8D2EA" />
      {/* Sleeve seams. */}
      <path d="M318 520C318 470 326 440 344 418" stroke="#0A1535" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.6" />
      <path d="M566 520C566 474 556 442 538 420" stroke="#0A1535" strokeWidth="3" strokeLinecap="round" fill="none" opacity="0.6" />

      {/* Head. */}
      <ellipse cx="438" cy="252" rx="64" ry="78" fill="url(#hv-skin)" />
      {/* Hairline. */}
      <path d="M374 250C364 176 404 152 440 152C480 152 514 180 502 252C494 212 470 190 438 190C406 190 384 210 374 250Z" fill="#2B1A1C" />
      {/* Face: brows, smiling eyes, nose, smile. */}
      <g fill="none" strokeLinecap="round">
        <path d="M398 232c8-7 20-8 28-2" stroke="#2B1A1C" strokeWidth="4" />
        <path d="M452 230c8-6 20-5 28 2" stroke="#2B1A1C" strokeWidth="4" />
        <path d="M402 256c7-8 17-8 24 0" stroke="#22130F" strokeWidth="4.5" />
        <path d="M454 256c7-8 17-8 24 0" stroke="#22130F" strokeWidth="4.5" />
        <path d="M438 262c-5 12-6 18 2 22" stroke="#6A3B24" strokeWidth="3" />
      </g>
      <path d="M412 296C426 316 452 316 466 296C450 302 428 302 412 296Z" fill="#FFFFFF" stroke="#5A2A1C" strokeWidth="3" strokeLinejoin="round" />

      {/* Headset: band, ear cups, microphone. */}
      <path d="M374 256C362 160 514 160 502 256" fill="none" stroke="#1B2340" strokeWidth="9" strokeLinecap="round" />
      <rect x="358" y="236" width="26" height="56" rx="12" fill="#1B2340" />
      <rect x="492" y="236" width="26" height="56" rx="12" fill="#1B2340" />
      <rect x="363" y="250" width="6" height="28" rx="3" fill="#00C8F8" />
      <path d="M370 290C370 322 396 334 422 324" fill="none" stroke="#1B2340" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="426" cy="322" rx="10" ry="7" fill="#1B2340" />

      {/* Laptop, seen from behind. */}
      <path d="M236 424a14 14 0 0 1 14-14h206a14 14 0 0 1 14 12l14 98H230Z" fill="url(#hv-laptop)" stroke="#D5DBE8" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="356" cy="470" r="11" fill="#FFFFFF" opacity="0.22" />
    </svg>
  );
}
