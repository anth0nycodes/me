"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { motion, useReducedMotion } from "motion/react";
import { useSound } from "use-sound";
import { AudioToggle } from "@/components/audio-toggle";
import { LinksSection } from "@/components/home/links-section";
import { MeEmoticon } from "@/components/me-emoticon";
import { ThemeToggler } from "@/components/theme-toggler";
import { HoverNudge, NUDGE_LINK } from "@/components/ui/hover-nudge";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { useHaptics } from "@/hooks/use-haptics";
import { NAV_LINKS } from "@/lib/nav-links";
import { cn } from "@/lib/utils";

// one nav row: a link's line (text-sm, 1.25rem) and its py-1, plus the list's gap-0.5. The marker
// starts at the middle of the first row (top-3.5) and moves by this much per row
const ROW_PITCH = 1.25 + 0.5 + 0.125;

/**
 * The site's navigation from lg up: a column pinned beside the content, a full viewport tall, with
 * the page links at the top, level with the page's label, and the contact links and toggles at the
 * foot. Below lg the pill (components/pill-nav.tsx) takes its place.
 */
export function Sidebar() {
  const pathname = usePathname();
  const { audioEnabled } = useAudioEnabled();
  const { trigger } = useHaptics();
  const reduceMotion = useReducedMotion();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });

  const currentIndex = NAV_LINKS.findIndex(({ isCurrent }) =>
    isCurrent(pathname)
  );

  return (
    <aside
      data-route-still
      className="sticky top-0 z-40 hidden h-dvh flex-col justify-between pt-40 pr-(--rail-gap) pb-10 pl-(--rail-l) [--enter-y:0.375rem] lg:flex"
    >
      <div className="flex flex-col items-start">
        <nav aria-label="Main" className="enter">
          <ul className="relative flex flex-col gap-0.5 text-sm">
            {/* the current page's marker (a little paper me) hangs in the gutter left of the column, centered on the
                first row, and springs down by whole rows to the current link. Moved by its row
                rather than a shared layout animation, which measures against the page: the column
                is sticky, so after scrolling the marker would slide in from far down the page */}
            {currentIndex !== -1 && (
              <motion.span
                aria-hidden="true"
                initial={false}
                animate={{ y: `${currentIndex * ROW_PITCH}rem` }}
                transition={
                  reduceMotion
                    ? { duration: 0 }
                    : { type: "spring", duration: 0.35, bounce: 0.15 }
                }
                className="absolute top-3.5 -left-8 size-6 -translate-y-1/2"
              >
                <MeEmoticon className="size-full" />
              </motion.span>
            )}
            {NAV_LINKS.map(({ href, label }, index) => {
              const current = index === currentIndex;
              return (
                <li key={href} className="flex">
                  <Link
                    href={href}
                    aria-current={current ? "page" : undefined}
                    onMouseEnter={() => playHoverSFX()}
                    onClick={() => trigger("light")}
                    className={cn(
                      NUDGE_LINK,
                      "py-1 transition-colors duration-250",
                      current
                        ? "text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <HoverNudge>{label}</HoverNudge>
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      </div>
      <div className="enter flex flex-col gap-6 [--enter-index:2]">
        <LinksSection />
        {/* the toggles' 0.5rem padding is pulled into the gutter so their icons line up with the
            links above */}
        <div className="-ml-2 flex items-center gap-1">
          <AudioToggle />
          <ThemeToggler />
        </div>
      </div>
    </aside>
  );
}
