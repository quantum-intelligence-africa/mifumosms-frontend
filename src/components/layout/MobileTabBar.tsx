import { Home, Phone, Send as SendIcon, Tag, Users, Settings } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { prefetchRoute } from "@/lib/routeChunks";
import { useLocation, useNavigate } from "react-router-dom";
import { usePageMeta, TabKey } from "@/hooks/usePageMeta";
import { useServices } from "@/hooks/useServices";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/contexts/AuthContext";
import { getCallCenterRole, hasIvrAccess } from "@/utils/roleUtils";

interface Tab {
  key: TabKey | "calls";
  label: string;
  icon: LucideIcon;
  href: string;
  /** Center compose tab — icon stays primary-coloured regardless of route. */
  accent?: boolean;
}

const getTabs = (t: (key: any, params?: any) => string): Tab[] => [
  { key: "home", label: t("layout.mobile_tab_bar.home"), icon: Home, href: "/dashboard" },
  { key: "sender", label: t("layout.mobile_tab_bar.sender"), icon: Tag, href: "/messaging/sender-names" },
  { key: "send", label: t("layout.mobile_tab_bar.send"), icon: SendIcon, href: "/send", accent: true },
  { key: "contacts", label: t("nav.contacts"), icon: Users, href: "/messaging/contacts" },
  { key: "settings", label: t("nav.settings"), icon: Settings, href: "/settings" },
];

export function MobileTabBar() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const { tab, showTabBar, isPublicRoute } = usePageMeta();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { inboxOnly, sms, callCenter } = useServices();
  // Without SMS there is nothing to send: a call-center-only account gets Calls in place of Sender and Send.
  // Agents have no Contacts entry, the same as their sidebar.
  const callsHref = hasIvrAccess(user) ? "/voice/calls" : "/call-center/history";
  const TABS: Tab[] = sms
    ? getTabs(t)
    : getTabs(t).flatMap((x): Tab[] => {
        if (x.key === "send") return [];
        if (x.key === "sender") return callCenter || hasIvrAccess(user) ? [{ key: "calls", label: t("nav.calls"), icon: Phone, href: callsHref }] : [];
        if (x.key === "contacts") return getCallCenterRole(user) === "agent" ? [] : [{ ...x, href: "/contacts" }];
        return [x];
      });

  // Someone with only the inbox has none of these SMS tabs; the menu button reaches the inbox and settings.
  if (isPublicRoute || !showTabBar || inboxOnly) return null;

  return (
    <nav
      aria-label={t("layout.mobile_tab_bar.primary_nav")}
      className={[
        "md:hidden fixed left-0 right-0 bottom-0 z-[80]",
        "bg-card dark:bg-background",
        "border-t border-border dark:border-border/60",
      ].join(" ")}
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="grid h-[64px]" style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {TABS.map((t) => {
          const Icon = t.icon;
          const active = t.key === "calls" ? pathname.startsWith(t.href) : tab === t.key;
          // Send icon is always primary blue; other tabs colour-cycle on active.
          const iconClass = t.accent
            ? "text-primary"
            : active
              ? "text-primary"
              : "text-foreground/60 dark:text-foreground/55";
          const labelClass = active
            ? "text-primary font-semibold"
            : "text-foreground/60 dark:text-foreground/55 font-medium";
          return (
            <li key={t.key} className="flex">
              <button
                type="button"
                data-analytics-id={`tab-${t.key}`}
                onClick={() => navigate(t.href)}
                onPointerDown={() => prefetchRoute(t.href)}
                aria-current={active ? "page" : undefined}
                aria-label={t.label}
                className="flex-1 h-full flex flex-col items-center justify-center gap-1 relative transition-colors duration-150"
              >
                {/* Active indicator pill at the top edge */}
                <span
                  className={[
                    "absolute top-0 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full",
                    "transition-opacity duration-200",
                    active ? "bg-primary opacity-100" : "bg-transparent opacity-0",
                  ].join(" ")}
                />
                <Icon
                  className={`w-[22px] h-[22px] ${iconClass}`}
                  strokeWidth={active ? 2.4 : 1.9}
                />
                <span className={`text-[10px] leading-none tracking-tight ${labelClass}`}>
                  {t.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
