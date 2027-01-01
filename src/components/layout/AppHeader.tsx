import { AccountNotice } from "@/components/auth/AccountNotice";
import { useEffect } from "react";
import { User, LogOut, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";
import { useTheme } from "next-themes";
import { useLanguage } from "@/hooks/useLanguage";
import { usePreferences } from "@/hooks/usePreferences";
import { MobileTabBar } from "@/components/layout/MobileTabBar";
import { SectionTabs } from "@/components/layout/SectionTabs";
import { MobileMoreButton } from "@/components/layout/MobileMoreButton";
import { useTabSwipeNavigation } from "@/hooks/useTabSwipeNavigation";
import { useOnline } from "@/hooks/useOnline";
import { AndroidAppBanner } from "@/components/pwa/AndroidAppBanner";
import { useUserAvatar } from "@/hooks/useUserAvatar";

interface AppHeaderProps {
  onMenuClick?: () => void;
}

export function AppHeader({ onMenuClick }: AppHeaderProps) {
  const { user, logout, isLoading } = useAuth();
  const navigate = useNavigate();
  const isMobile = useIsMobile();
  const { theme, setTheme } = useTheme();
  const { language, setLanguage, t } = useLanguage();
  const { updateTheme } = usePreferences();
  const { avatar } = useUserAvatar();
  const online = useOnline();

  // Wire up swipe-left/right tab navigation on mobile.
  useTabSwipeNavigation();

  // Tag the body so global CSS can pad <main> for the bottom tab bar.
  useEffect(() => {
    document.body.classList.add("app-shell");
    return () => {
      document.body.classList.remove("app-shell");
    };
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  const handleThemeToggle = async () => {
    const newTheme: "light" | "dark" = theme === "light" ? "dark" : "light";
    setTheme(newTheme);
    updateTheme(newTheme).catch((error) => {
      console.error("Failed to save theme preference:", error);
    });
  };

  const handleLanguageToggle = () => {
    const next = language === "sw" ? "en" : "sw";
    setLanguage(next);
  };

  const getInitials = (name: string) =>
    name
      .split(" ")
      .map((word) => word.charAt(0))
      .join("")
      .toUpperCase()
      .slice(0, 2);

  // On mobile, only the bottom tab bar is rendered globally. The Home page
  // renders its own colored hero inside <main> so it scrolls with content,
  // and non-home pages render no top bar at all (cleaner native-app feel).
  void onMenuClick;
  if (isMobile) {
    return (
      <>
        {!online && <p role="status" className="shrink-0 bg-destructive px-4 py-2 pr-14 text-xs font-medium text-destructive-foreground">{t("status.offline")}</p>}
        <AndroidAppBanner area="app" />
        <AccountNotice />
    <SectionTabs />
        <MobileMoreButton />
        <MobileTabBar />
      </>
    );
  }

  // Desktop layout (unchanged), plus the section tabs when on a Call Center & IVR page.
  return (
    <>
    <AndroidAppBanner area="app" />
    <header className="sticky top-0 h-12 sm:h-14 lg:h-16 glass border-b border-border-subtle flex items-center justify-between px-2 sm:px-3 lg:px-6 z-50 backdrop-blur-xl">
      {/* Shown only when it matters. The old "Online" pill was always on, even without a connection. */}
      <div className="min-w-0 flex-1" role="status">
        {!online && <span className="text-[13px] font-medium text-destructive">{t("status.offline")}</span>}
      </div>

      <div className="flex items-center gap-2 lg:gap-3">
        <Button
          variant="ghost"
          size="icon"
          onClick={handleThemeToggle}
          className="h-9 w-9 rounded-lg hover:bg-accent transition-smooth"
        >
          <Sun className="h-4 w-4 rotate-0 scale-100 transition-all dark:-rotate-90 dark:scale-0" />
          <Moon className="absolute h-4 w-4 rotate-90 scale-0 transition-all dark:rotate-0 dark:scale-100" />
          <span className="sr-only">{t("theme.toggle")}</span>
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleLanguageToggle}
          aria-label={language === "sw" ? "Badili lugha kuwa Kiingereza" : "Switch language to Swahili"}
          className="h-8 px-2 text-[10px] sm:text-xs rounded-lg border-border-subtle bg-background/80 hover:bg-accent"
        >
          <span className="font-semibold tracking-wide">
            {language === "sw" ? "SW" : "EN"}
          </span>
        </Button>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              variant="ghost"
              className="h-12 hover:bg-accent rounded-xl transition-fast pl-1.5 pr-3"
            >
              <Avatar className="h-10 w-10 ring-2 ring-border mr-2.5 shadow-sm">
                <AvatarImage src={avatar} alt={user?.full_name || user?.first_name} className="object-cover" />
                <AvatarFallback className="text-sm font-semibold bg-primary text-primary-foreground">
                  {user ? getInitials(user.full_name || `${user.first_name} ${user.last_name}`) : "U"}
                </AvatarFallback>
              </Avatar>
              <span className="text-[13px] font-medium">
                {isLoading ? t("user.loading") : (user?.first_name || t("user.user"))}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64 glass-subtle shadow-xl">
            <DropdownMenuLabel className="font-normal pb-3">
              <div className="flex items-center gap-3">
                <Avatar className="h-14 w-14 ring-2 ring-border shadow-sm">
                  <AvatarImage src={avatar} alt={user?.full_name || user?.first_name} className="object-cover" />
                  <AvatarFallback className="text-base font-bold bg-primary text-primary-foreground">
                    {user ? getInitials(user.full_name || `${user.first_name} ${user.last_name}`) : "U"}
                  </AvatarFallback>
                </Avatar>
                <div className="flex flex-col space-y-1 flex-1 min-w-0">
                  <p className="text-sm font-semibold leading-none truncate">
                    {isLoading ? t("user.loading") : (user?.full_name || `${user?.first_name} ${user?.last_name}` || t("user.user"))}
                  </p>
                  <p className="text-xs leading-none text-text-subtle truncate">
                    {isLoading ? "..." : (user?.email || t("user.no_email"))}
                  </p>
                </div>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator className="bg-border-subtle" />
            <DropdownMenuItem
              onClick={() => navigate("/settings")}
              className="cursor-pointer hover:bg-accent transition-fast py-2.5"
            >
              <User className="mr-3 h-4 w-4" />
              <span className="text-sm">{t("profile.profile")}</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator className="bg-border-subtle" />
            <DropdownMenuItem
              onClick={handleLogout}
              className="text-destructive cursor-pointer hover:bg-destructive/10 transition-fast py-2.5"
            >
              <LogOut className="mr-3 h-4 w-4" />
              <span className="text-sm font-medium">{t("profile.logout")}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
    <AccountNotice />
    <SectionTabs />
    </>
  );
}
