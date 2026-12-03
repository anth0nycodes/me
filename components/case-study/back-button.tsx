"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { useSound } from "use-sound";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { useHaptics } from "@/hooks/use-haptics";

/**
 * The way out of a case study: a pill pinned to the top left that stays put while you read, back to
 * Work. Frosted, so it stays legible over the hero and the text that scrolls under it.
 */
export function BackButton() {
  const { trigger } = useHaptics();
  const { audioEnabled } = useAudioEnabled();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });

  return (
    <Link
      href="/"
      onMouseEnter={() => playHoverSFX()}
      onClick={() => trigger("light")}
      className="group enter bg-background/80 ring-border hover:bg-muted fixed top-4 left-4 z-50 inline-flex items-center gap-1.5 rounded-full py-1.5 pr-3.5 pl-2.5 text-sm ring-1 backdrop-blur-md transition-colors duration-200 [--enter-index:3] [--enter-y:0.375rem] sm:top-6 sm:left-6"
    >
      <ArrowLeft
        aria-hidden="true"
        className="size-3.5 transition-transform duration-200 ease-out group-hover:-translate-x-0.5 motion-reduce:transition-none"
      />
      Work
    </Link>
  );
}
