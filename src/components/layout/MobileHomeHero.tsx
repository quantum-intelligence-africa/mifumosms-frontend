import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { Bell } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import { useUserAvatar } from "@/hooks/useUserAvatar";
import { useLanguage } from "@/hooks/useLanguage";

interface HeroMetricData {
  title: string;
  value: string;
  description: string;
  icon: LucideIcon;
}

interface MobileHomeHeroProps {
  metricCards: HeroMetricData[];
}

export function MobileHomeHero({ metricCards }: MobileHomeHeroProps) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { user, isLoading } = useAuth();
  const { avatar } = useUserAvatar();
  // Tell global CSS to drop the safe-area-top padding on Home so this header
  // can extend behind the notch with its own padding-top.
  useEffect(() => {
    document.body.classList.add("home-page");
    return () => {
      document.body.classList.remove("home-page");
    };
  }, []);

  const fullName =
    user?.full_name ||
    `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim() ||
    t("user.user");

  const getInitials = (name: string) =>
    name
      .split(" ")
      .map((w) => w.charAt(0))
      .join("")
      .toUpperCase()
      .slice(0, 2);

  return (
    <div className="md:hidden border-b border-border bg-card" style={{ paddingTop: "env(safe-area-inset-top)" }}>
      {/* Header row: who is signed in, and the notifications. The full menu is the "More" tab of the bottom bar. */}
      <div className="flex items-center gap-3 px-4 py-2.5">
        <button type="button" onClick={() => navigate("/settings")} aria-label={t("profile.profile")} className="flex-shrink-0">
          <Avatar className="h-9 w-9">
            <AvatarImage src={avatar} alt={fullName} className="object-cover" />
            <AvatarFallback className="bg-primary/10 text-xs font-semibold text-primary">{getInitials(fullName)}</AvatarFallback>
          </Avatar>
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[17px] font-semibold leading-tight tracking-tight text-foreground">{t("nav.dashboard")}</h1>
          <p className="truncate text-xs leading-tight text-muted-foreground">{isLoading ? "…" : fullName}</p>
        </div>
        <button type="button" onClick={() => navigate("/notifications")} aria-label={t("layout.mobile_hero.notifications")}
          className="-mr-2 inline-flex h-10 w-10 items-center justify-center rounded-full text-foreground/70 active:bg-muted">
          <Bell className="h-5 w-5" strokeWidth={2} />
        </button>
      </div>
      {metricCards.length > 0 && (
        <div className="grid grid-cols-2 gap-2 px-3 pb-3">
          {metricCards.map((card) => <HeroMetric key={card.title} {...card} />)}
        </div>
      )}
    </div>
  );
}

function HeroMetric({ title, value, description, icon: Icon }: HeroMetricData) {
  return (
    <div className="rounded-lg border border-border bg-card p-3">
      <div className="mb-1 flex items-center gap-1.5">
        <Icon className="h-3.5 w-3.5 text-muted-foreground" strokeWidth={2} />
        <span className="line-clamp-1 text-[11px] font-medium leading-tight text-muted-foreground">{title}</span>
      </div>
      <p className="text-xl font-semibold leading-none tabular-nums tracking-tight text-foreground">{value}</p>
      <p className="mt-1 line-clamp-1 text-[10px] leading-snug text-muted-foreground">{description}</p>
    </div>
  );
}
