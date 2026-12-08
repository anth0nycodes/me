import type { ReactNode } from "react";
import { ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Goes on the link that wraps a HoverNudge: it's the group the nudge listens to and the box the arrow sits in. */
export const NUDGE_LINK = "group/nudge relative";

// ease-out with a long tail, so the move starts quick and settles softly
const EASE = "duration-250 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none";

/**
 * The sidebar's hover state: the link's content slides right and a small arrow fades in where it
 * stood, pointing at it. Both happen on keyboard focus too. Under reduced motion the change is
 * instant rather than removed, since it carries no meaning beyond "this is the one you're on".
 */
export function HoverNudge({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <>
      <ArrowRight
        aria-hidden="true"
        className={cn(
          "absolute top-1/2 left-0 size-3 -translate-x-1 -translate-y-1/2 opacity-0 transition-[opacity,translate]",
          "group-hover/nudge:translate-x-0 group-hover/nudge:opacity-100 group-focus-visible/nudge:translate-x-0 group-focus-visible/nudge:opacity-100",
          EASE
        )}
      />
      <span
        className={cn(
          // inline-block because a translate doesn't move an inline box; a className can set flex
          "inline-block transition-[translate] group-hover/nudge:translate-x-4 group-focus-visible/nudge:translate-x-4",
          EASE,
          className
        )}
      >
        {children}
      </span>
    </>
  );
}
