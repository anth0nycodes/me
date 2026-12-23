"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useSound } from "use-sound";
import { MediaControlButton } from "@/components/ui/media-control-button";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { ARTIFACTS } from "@/data/sandbox";
import { useHaptics } from "@/hooks/use-haptics";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";
import { cn } from "@/lib/utils";

interface ArtifactStripProps {
  index: number;
  onSelect: (index: number) => void;
  // the element the picked artifact shows in
  panelId: string;
}

/**
 * The sandbox's carousel: a tile per artifact, with a blue pixel (the site's cursor, parked)
 * under the one on stage. A tile's name shows above it on hover. When there are more tiles than
 * fit, the strip scrolls, keeps the current one centered, and fades out at whichever end has more.
 */
export function ArtifactStrip({
  index,
  onSelect,
  panelId,
}: ArtifactStripProps) {
  const { trigger } = useHaptics();
  const { audioEnabled } = useAudioEnabled();
  const reduceMotion = usePrefersReducedMotion();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });
  const stripRef = useRef<HTMLDivElement>(null);
  // both true until measured, so a strip that fits never flashes a fade
  const [edges, setEdges] = useState({ atStart: true, atEnd: true });

  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    function update() {
      if (!strip) return;
      setEdges({
        atStart: strip.scrollLeft <= 1,
        atEnd: strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 1,
      });
    }
    update();
    strip.addEventListener("scroll", update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(strip);
    return () => {
      strip.removeEventListener("scroll", update);
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const strip = stripRef.current;
    const tile = strip?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!strip || !tile) return;
    // arrowing along the strip takes the focus with it
    if (strip.contains(document.activeElement)) {
      tile.focus({ preventScroll: true });
    }
    strip.scrollTo({
      left: tile.offsetLeft - (strip.clientWidth - tile.offsetWidth) / 2,
      behavior: reduceMotion ? "auto" : "smooth",
    });
  }, [index, reduceMotion]);

  function pick(next: number) {
    trigger("light");
    onSelect(next);
  }

  return (
    // above the page frame's bottom fade (components/page-frame.tsx), which would dim it
    <div className="enter relative z-40 flex items-start justify-between gap-6 [--enter-index:4] lg:-mx-3">
      {/* on phones the strip runs off the screen's edges. The padding all round leaves room for
          the focus ring, which the scroller would clip */}
      <div className="relative -mx-4 -my-1 min-w-0 sm:-mx-1">
        <div
          ref={stripRef}
          role="tablist"
          aria-label="Artifacts"
          style={{ "--index": index } as CSSProperties}
          className="relative flex gap-(--gap) overflow-x-auto overscroll-x-contain px-4 pt-1 pb-4 [--gap:0.5rem] [--tile:3.5rem] [scrollbar-width:none] sm:px-1 lg:[--tile:4rem] [&::-webkit-scrollbar]:hidden"
        >
          {ARTIFACTS.map(({ slug, title }, tileIndex) => {
            const current = tileIndex === index;
            return (
              <Tooltip key={slug}>
                <TooltipTrigger
                  type="button"
                  role="tab"
                  aria-label={title}
                  aria-selected={current}
                  aria-controls={panelId}
                  tabIndex={current ? 0 : -1}
                  onMouseEnter={() => playHoverSFX()}
                  onClick={() => pick(tileIndex)}
                  className={cn(
                    "ring-border relative size-(--tile) shrink-0 overflow-hidden ring-1 transition-opacity duration-200",
                    !current && "opacity-45 hover:opacity-100"
                  )}
                >
                  <Image
                    src={`/sandbox/${slug}.webp`}
                    // already tile sized. The optimizer would keep showing the old picture for
                    // hours after one is redone under the same name
                    unoptimized
                    alt=""
                    fill
                    sizes="4rem"
                    loading="eager"
                    draggable={false}
                    className="object-cover"
                  />
                </TooltipTrigger>
                <TooltipContent sideOffset={8}>{title}</TooltipContent>
              </Tooltip>
            );
          })}
          {/* steps along by whole tiles. Inside the scroller, so it travels with them */}
          <span
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-4 size-1.5 translate-x-[calc(var(--index)*(var(--tile)+var(--gap))+var(--tile)/2-50%)] bg-blue-500 transition-transform duration-500 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none sm:left-1"
          />
        </div>
        {/* edge fades, as on the food carousel (components/about/food-carousel.tsx): each shows only
            while there are more tiles past its end */}
        <div
          aria-hidden="true"
          className={cn(
            "from-background pointer-events-none absolute inset-y-0 left-0 w-12 bg-linear-to-r to-transparent [mask-image:linear-gradient(to_right,black,transparent)] backdrop-blur-[2px] transition-opacity duration-200 ease-out motion-reduce:transition-none sm:w-16",
            edges.atStart ? "opacity-0" : "opacity-100"
          )}
        />
        <div
          aria-hidden="true"
          className={cn(
            "from-background pointer-events-none absolute inset-y-0 right-0 w-12 bg-linear-to-l to-transparent [mask-image:linear-gradient(to_left,black,transparent)] backdrop-blur-[2px] transition-opacity duration-200 ease-out motion-reduce:transition-none sm:w-16",
            edges.atEnd ? "opacity-0" : "opacity-100"
          )}
        />
      </div>
      <div className="hidden h-14 shrink-0 items-center gap-1.5 sm:flex lg:h-16">
        <MediaControlButton
          label="Previous artifact"
          onClick={() => pick(index - 1)}
          disabled={index === 0}
        >
          <ChevronLeft aria-hidden />
        </MediaControlButton>
        <MediaControlButton
          label="Next artifact"
          onClick={() => pick(index + 1)}
          disabled={index === ARTIFACTS.length - 1}
        >
          <ChevronRight aria-hidden />
        </MediaControlButton>
      </div>
    </div>
  );
}
