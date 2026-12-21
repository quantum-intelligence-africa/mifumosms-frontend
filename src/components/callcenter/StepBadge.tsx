// A numbered circle for step-by-step screens: filled with a tick when the step is done.
import { Check } from "lucide-react";

export function StepBadge({ n, done }: { n: number; done?: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${done ? "bg-green-600 text-white" : "bg-primary text-primary-foreground"}`}
    >
      {done ? <Check className="h-4 w-4" /> : n}
    </span>
  );
}
