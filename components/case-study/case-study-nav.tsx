"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useSound } from "use-sound";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { useHaptics } from "@/hooks/use-haptics";

// how far up you scroll in one go to bring it in, so a few pixels of jitter don't
const UP_THRESHOLD = 8;

/**
 * Whether to show the navigation as the reader scrolls: shown to start, hidden while they scroll
 * down to read, and back once they scroll up a little (or reach the top).
 *
 * @returns Whether to show the navigation.
 */
function useScrollingUp() {
  const [up, setUp] = useState(true);

  useEffect(() => {
    let last = window.scrollY;
    // where the current upward run began
    let upFrom = last;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      if (y <= 0) setUp(true);
      else if (y > last) {
        setUp(false);
        upFrom = y;
      } else if (upFrom - y >= UP_THRESHOLD) setUp(true);
      last = y;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  return up;
}

/**
 * The top-level case study navigation: a way back to Work on the left and the case study's name in
 * the center, over a soft blur of the page below lg and nothing at all from lg up. They're white, blended by difference with the
 * blurred page under them, so each pixel shows the opposite of the color behind it: black over
 * white, white over black, the complementary hue over color, always in contrast.
 * From lg up it's always there. Below lg it shows to start, slides away while you scroll down to
 * read, and comes back whenever you scroll up (keyboard focus brings it in too).
 *
 * @param title - The case study's name, shown in the center.
 * @param shortTitle - A shorter name for phones, where a long one won't fit ("Magic Hour").
 */
export function CaseStudyNav({
  title,
  shortTitle = title,
}: {
  title: string;
  shortTitle?: string;
}) {
  const { trigger } = useHaptics();
  const { audioEnabled } = useAudioEnabled();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });
  const shown = useScrollingUp();
  // keyboard focus brings it in too, so the link is never focused out of sight
  const [hasFocus, setHasFocus] = useState(false);
  const visible = shown || hasFocus;

  return (
    // two layers sliding together, with no fade (fading a blur makes it stutter): below lg, a soft
    // blur that fades out downward past the bar (from lg up the contents sit on the page with
    // nothing behind them), and over it the contents. The contents sit straight on the page
    // rather than in a box with the blur, which would leave them nothing to blend with
    <>
      <div
        aria-hidden="true"
        data-shown={visible}
        className="pointer-events-none fixed inset-x-0 top-0 z-40 h-24 -translate-y-full mask-[linear-gradient(black_55%,transparent)] backdrop-blur-[6px] transition-transform duration-300 ease-out data-[shown=true]:translate-y-0 motion-reduce:transition-none lg:hidden"
      />
      <nav
        aria-label="Case study"
        data-shown={visible}
        onFocus={() => setHasFocus(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setHasFocus(false);
        }}
        className="pointer-events-none fixed inset-x-0 top-0 z-50 grid h-16 -translate-y-full grid-cols-[1fr_auto_1fr] items-center gap-4 px-4 text-white mix-blend-difference transition-transform duration-300 ease-out data-[shown=true]:translate-y-0 motion-reduce:transition-none lg:translate-y-0"
      >
        <Link
          href="/"
          // plays the page change in reverse (components/route-transitions.tsx)
          data-route-direction="backwards"
          onMouseEnter={() => playHoverSFX()}
          onClick={() => trigger("light")}
          className="group pointer-events-auto inline-flex items-center gap-1.5 justify-self-start text-sm text-white/70 transition-colors duration-200 hover:text-white"
        >
          <ArrowLeft
            aria-hidden="true"
            className="size-3.5 transition-transform duration-200 ease-out group-hover:-translate-x-0.5 motion-reduce:transition-none"
          />
          Back
        </Link>
        <p className="font-heading truncate text-[clamp(28px,8.5vw,40px)] leading-tight font-medium">
          <span className="sm:hidden">{shortTitle}</span>
          <span className="max-sm:hidden">{title}</span>
        </p>
      </nav>
    </>
  );
}
