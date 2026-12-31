import { useState, type ComponentType, type SVGAttributes } from "react";
import { useNavigate } from "react-router-dom";
import { BarChart3, MessageSquare } from "lucide-react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { WhatsAppIcon } from "@/components/icons/WhatsAppIcon";
import { useLanguage } from "@/hooks/useLanguage";

interface ChannelCardProps {
  title: string;
  description: string;
  cta: string;
  iconBg: string;
  iconColor: string;
  // Accepts Lucide icons AND our WhatsAppIcon (any SVG component with className).
  Icon: ComponentType<SVGAttributes<SVGSVGElement> & { strokeWidth?: number | string }>;
  onClick: () => void;
}

function ChannelCard({
  title,
  description,
  cta,
  iconBg,
  iconColor,
  Icon,
  onClick,
}: ChannelCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        "w-full text-left",
        "rounded-2xl border border-border/70 dark:border-border/50",
        "bg-card dark:bg-card/95 active:scale-[0.99] transition-transform",
        "p-3 flex items-center gap-3",
      ].join(" ")}
    >
      <div className={`w-11 h-11 rounded-xl ${iconBg} flex items-center justify-center flex-shrink-0`}>
        <Icon className={`w-5 h-5 ${iconColor}`} strokeWidth={2.2} />
      </div>

      <div className="flex-1 min-w-0">
        <h3 className="text-[14px] font-bold text-foreground dark:text-foreground leading-tight">
          {title}
        </h3>
        <p className="text-[12px] text-foreground/60 dark:text-foreground/55 leading-snug mt-0.5 line-clamp-2">
          {description}
        </p>
        <span className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
          {cta}
        </span>
      </div>
    </button>
  );
}

const SendHub = () => {
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { t } = useLanguage();

  return (
    <div className="flex h-screen bg-background overflow-hidden">
      <div className="flex-shrink-0 h-full bg-card dark:bg-background border-r border-border dark:border-border/60">
        <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      </div>

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />

        <main className="flex-1 overflow-y-auto overflow-x-hidden">
          <div className="app-gutter">
            <div className="app-page-narrow">
            <div className="mb-4">
              <h1 className="text-xl font-bold tracking-tight text-foreground">
                {t("send_hub.heading")}
              </h1>
              <p className="mt-0.5 text-sm text-foreground/60">
                {t("send_hub.subtitle")}
              </p>
            </div>

            <div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <ChannelCard
                  title={t("send_hub.sms_title")}
                  description={t("send_hub.sms_desc")}
                  cta={t("send_hub.sms_cta")}
                  iconBg="bg-primary/10 dark:bg-primary/15"
                  iconColor="text-primary"
                  Icon={MessageSquare}
                  onClick={() => navigate("/messaging/send")}
                />

                <ChannelCard
                  title={t("send_hub.whatsapp_title")}
                  description={t("send_hub.whatsapp_desc")}
                  cta={t("send_hub.whatsapp_cta")}
                  iconBg="bg-emerald-500/10 dark:bg-emerald-500/15"
                  iconColor="text-emerald-600 dark:text-emerald-400"
                  Icon={WhatsAppIcon}
                  onClick={() => navigate("/whatsapp")}
                />
              </div>

              <button
                type="button"
                onClick={() => navigate("/messaging/campaigns")}
                className="mt-3 w-full flex items-center gap-3 rounded-2xl border border-border/70 dark:border-border/50 bg-card dark:bg-card/95 p-3 text-left active:scale-[0.99] transition-transform"
              >
                <BarChart3 className="w-[18px] h-[18px]" strokeWidth={2.2} />
                <div className="flex-1 min-w-0">
                  <p className="text-[13px] font-semibold text-foreground dark:text-foreground leading-tight">
                    {t("send_hub.bulk_title")}
                  </p>
                  <p className="text-[11px] text-foreground/60 dark:text-foreground/55 leading-snug mt-0.5">
                    {t("send_hub.bulk_desc")}
                  </p>
                </div>
              </button>
            </div>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
};

export default SendHub;
