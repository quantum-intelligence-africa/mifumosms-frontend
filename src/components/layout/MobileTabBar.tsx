import { useState } from "react";
import { Home, Menu, MessageSquareText, Phone, Send as SendIcon, Tag, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { prefetchRoute } from "@/lib/routeChunks";
import { useLocation, useNavigate } from "react-router-dom";
import { usePageMeta } from "@/hooks/usePageMeta";
import { useServices } from "@/hooks/useServices";
import { useLanguage } from "@/hooks/useLanguage";
import { useAuth } from "@/contexts/AuthContext";
import { MobileOverflowMenu } from "@/components/layout/MobileOverflowMenu";
import { getCallCenterRole, hasIvrAccess } from "@/utils/roleUtils";

interface Tab {
  key: "home" | "inbox" | "sender" | "send" | "calls" | "contacts" | "more";
  label: string;
  icon: LucideIcon;
  /** Absent for "More", which opens the full menu instead of a page. */
  href?: string;
  /** Center compose tab — icon stays primary-coloured regardless of route. */
  accent?: boolean;
}

export function MobileTabBar() {
  const { t, language } = useLanguage();
  const navigate = useNavigate();
  const { tab, showTabBar, isPublicRoute } = usePageMeta();
  const { pathname } = useLocation();
  const { user } = useAuth();
  const { inboxOnly, inbox, sms, callCenter } = useServices();
  const [menuOpen, setMenuOpen] = useState(false);
  const sw = language === "sw";

  // The tabs follow what this account may use, most used first, and the last one ("More") opens the full menu:
  // Home, Inbox (when the shared inbox is on), Send (with SMS), Calls (with calling), Contacts while there is room.
  // A call-center-only account therefore never sees an SMS tab, and agents have no Contacts entry, the same as their sidebar.
  const calls = callCenter || hasIvrAccess(user);
  const callsHref = hasIvrAccess(user) ? "/voice/calls" : "/call-center/history";
  const TABS: Tab[] = [{ key: "home", label: t("layout.mobile_tab_bar.home"), icon: Home, href: "/dashboard" }];
  if (inbox) TABS.push({ key: "inbox", label: sw ? "Sanduku" : "Inbox", icon: MessageSquareText, href: "/conversations" });
  if (sms && !inbox && !calls) TABS.push({ key: "sender", label: t("layout.mobile_tab_bar.sender"), icon: Tag, href: "/messaging/sender-names" });
  if (sms) TABS.push({ key: "send", label: t("layout.mobile_tab_bar.send"), icon: SendIcon, href: "/send", accent: true });
  if (calls) TABS.push({ key: "calls", label: t("nav.calls"), icon: Phone, href: callsHref });
  if (TABS.length < 4 && getCallCenterRole(user) !== "agent") TABS.push({ key: "contacts", label: t("nav.contacts"), icon: Users, href: sms ? "/messaging/contacts" : "/contacts" });
  TABS.push({ key: "more", label: sw ? "Zaidi" : "More", icon: Menu });

  // Someone with only the inbox has none of these SMS tabs; the menu button reaches the inbox and settings.
  if (isPublicRoute || !showTabBar || inboxOnly) return null;

  return (
    <>
    <nav
      data-mobile-tabbar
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
          const active = t.key === "more" ? menuOpen || tab === "settings"
            : t.key === "calls" || t.key === "inbox" ? pathname.startsWith(t.href!) : tab === t.key;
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
                onClick={() => (t.href ? navigate(t.href) : setMenuOpen(true))}
                onPointerDown={() => { if (t.href) prefetchRoute(t.href); }}
                aria-current={active && t.href ? "page" : undefined}
                aria-haspopup={t.href ? undefined : "dialog"}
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
    <MobileOverflowMenu open={menuOpen} onClose={() => setMenuOpen(false)} />
    </>
  );
}
