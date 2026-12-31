import { PageHeader } from "@/components/ui/page-header";
import { useState, type ReactNode } from "react";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { AppHeader } from "@/components/layout/AppHeader";
import { cn } from "@/lib/utils";

interface PageFrameProps {
  title: string;
  subtitle?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  /** Tailwind max-width class for the content column. */
  width?: string;
}

/** The standard SENDA page chrome (sidebar + header + title row) used by every call-center page. */
export function PageFrame({ title, subtitle, actions, children, width = "max-w-[1600px]" }: PageFrameProps) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <AppSidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        <AppHeader onMenuClick={() => setSidebarOpen(true)} />
        <main className="flex-1 overflow-y-auto overflow-x-hidden app-gutter">
          <div className={cn("app-page space-y-3.5", width)}>
            <PageHeader title={title} subtitle={subtitle} actions={actions} />
            {children}
          </div>
        </main>
      </div>
    </div>
  );
}
