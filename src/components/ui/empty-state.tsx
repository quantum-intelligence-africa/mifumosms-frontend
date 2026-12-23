import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  icon?: ElementType;
  title: ReactNode;
  /** What the person can do next, in one or two plain sentences. */
  description?: ReactNode;
  /** Usually one button that starts the first item. */
  action?: ReactNode;
  className?: string;
}

/** What a list, table or panel shows when it has nothing yet. */
export function EmptyState({ icon: Icon, title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn("flex flex-col items-center justify-center rounded-lg border border-dashed border-border px-4 py-10 text-center", className)}>
      {Icon && <Icon className="mb-3 h-6 w-6 text-muted-foreground" strokeWidth={1.6} aria-hidden="true" />}
      <p className="text-sm font-semibold text-foreground">{title}</p>
      {description && <p className="mt-1 max-w-md text-sm text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
