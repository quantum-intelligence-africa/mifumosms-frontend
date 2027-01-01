import { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";

/**
 * Holds the place of the call analytics section while its code and figures load. Each block has the height of the part it
 * stands for (measured on a phone and on a desktop), so nothing below it moves when the real section arrives.
 */
export default function CallSectionPlaceholder({ minuteCards }: { minuteCards?: ReactNode }) {
  return (
    <div className="space-y-2.5" aria-hidden="true">
      <Skeleton className="h-10 w-44 rounded-md sm:h-7" />
      <div className="grid grid-cols-3 gap-2.5">
        {[0, 1, 2].map((i) => <Skeleton key={i} className="h-[102px] rounded-xl lg:h-[88px]" />)}
      </div>
      {minuteCards}
      <Skeleton className="h-[512px] rounded-xl lg:h-[279px]" />
      <Skeleton className="h-[478px] rounded-xl lg:h-[237px]" />
    </div>
  );
}
