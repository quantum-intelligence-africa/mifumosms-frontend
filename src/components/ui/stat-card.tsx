import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  label: ReactNode;
  value: ReactNode;
  /** One short line under the value: what the number means, or what it is compared with. */
  hint?: ReactNode;
  hintClassName?: string;
  /** Shown beside the value, for example a change since last week. */
  delta?: ReactNode;
  icon?: ElementType;
  /** Colour class for the icon only, for example "text-success". */
  iconClassName?: string;
  valueClassName?: string;
  className?: string;
  onClick?: () => void;
}

/** One number with its label. The single stat tile for the whole app: label first, then the value, then an optional hint. */
export function StatCard({ label, value, hint, hintClassName, delta, icon: Icon, iconClassName, valueClassName, className, onClick }: StatCardProps) {
  const Tag = onClick ? "button" : "div";
  return (
    <Tag
      {...(onClick ? { type: "button" as const, onClick } : {})}
      className={cn(
        "block w-full rounded-lg border border-border bg-card p-3.5 text-left",
        onClick && "cursor-pointer transition-colors hover:border-border-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {Icon && <Icon className={cn("h-4 w-4 shrink-0 text-muted-foreground", iconClassName)} strokeWidth={1.8} aria-hidden="true" />}
      </div>
      <div className="mt-1.5 flex items-baseline gap-1.5">
        <span className={cn("text-2xl font-semibold leading-none tabular-nums text-foreground", valueClassName)}>{value}</span>
        {delta}
      </div>
      {hint && <p className={cn("mt-1.5 text-xs text-muted-foreground", hintClassName)}>{hint}</p>}
    </Tag>
  );
}
