import { LucideIcon } from "lucide-react";
import { StatCard } from "@/components/ui/stat-card";
import { useLanguage } from "@/hooks/useLanguage";
import { appLocale } from "@/utils/appLocale";

interface MetricCardProps {
  title: string;
  value: string | number;
  icon: LucideIcon;
  description?: string;
  trend?: number;
  isEmpty?: boolean;
  emptyMessage?: string;
}

/** A dashboard number. Uses the app's one stat tile, so the dashboard matches every other page. */
export function MetricCard({ title, value, icon, description, trend, isEmpty = false, emptyMessage }: MetricCardProps) {
  const { t } = useLanguage();
  if (isEmpty) {
    return <StatCard label={title} value="–" valueClassName="text-muted-foreground" hint={emptyMessage ?? t("dashboard.empty.no_data")} icon={icon} />;
  }
  const shown = typeof value === "number" ? value.toLocaleString(appLocale()) : value;
  const delta = trend === undefined ? undefined : (
    <span className={`text-xs font-medium ${trend >= 0 ? "text-success" : "text-destructive"}`}>
      {trend >= 0 ? "↑" : "↓"} {Math.abs(trend)}%
    </span>
  );
  return <StatCard label={title} value={shown} hint={description} delta={delta} icon={icon} />;
}
