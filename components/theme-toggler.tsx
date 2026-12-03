"use client";

import { useTheme } from "next-themes";
import { Moon, Sun } from "lucide-react";
import { useSound } from "use-sound";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { useHaptics } from "@/hooks/use-haptics";
import { useIsMounted } from "@/hooks/use-is-mounted";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/**
 * Switches between light and dark. By default the new theme wipes down over the old one with a
 * view transition.
 *
 * @param wipe - `false` switches instantly. For a toggle inside the mobile pill menu: the
 * transition snapshots the page as flat images, which drops the menu's backdrop blur (so it turns
 * see-through mid-wipe), and iOS Safari can offset the page's snapshot so the content behind jumps.
 */
export function ThemeToggler({ wipe = true }: { wipe?: boolean }) {
  const { theme, setTheme } = useTheme();
  const mounted = useIsMounted();
  const { trigger } = useHaptics();
  const { audioEnabled } = useAudioEnabled();
  const [playWarpLightSFX] = useSound("/audio/theme-warp-light.wav", {
    volume: 0.4,
    soundEnabled: audioEnabled,
  });
  const [playWarpDarkSFX] = useSound("/audio/theme-warp-dark.wav", {
    volume: 0.4,
    soundEnabled: audioEnabled,
  });
  // when there's no wipe (turned off, reduced motion, or no view transitions), a short tap fits
  // instead of a sweep
  const [playTapLightSFX] = useSound("/audio/theme-tap-light.wav", {
    volume: 0.4,
    soundEnabled: audioEnabled,
  });
  const [playTapDarkSFX] = useSound("/audio/theme-tap-dark.wav", {
    volume: 0.4,
    soundEnabled: audioEnabled,
  });
  const prefersReducedMotion = usePrefersReducedMotion();

  if (!mounted) return null;

  function cycleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    const isLight = nextTheme === "light";
    trigger("selection");

    if (!wipe || prefersReducedMotion || !document.startViewTransition) {
      if (isLight) playTapLightSFX();
      else playTapDarkSFX();
      setTheme(nextTheme);
      return;
    }

    if (isLight) playWarpLightSFX();
    else playWarpDarkSFX();

    // marks this transition as the theme's, so globals.css wipes it in; page changes are view
    // transitions too and must not get the wipe
    const root = document.documentElement;
    root.dataset.themeTransition = "";
    const transition = document.startViewTransition(() => {
      setTheme(nextTheme);
    });
    transition.finished.finally(() => {
      delete root.dataset.themeTransition;
    });
  }

  return (
    <button
      onClick={cycleTheme}
      aria-label={`Change theme (current: ${theme})`}
      className="hover:bg-accent text-muted-foreground flex cursor-pointer items-center justify-center rounded-md p-2"
    >
      {theme === "dark" ? (
        <Moon className="size-4" aria-hidden="true" />
      ) : (
        <Sun className="size-4" aria-hidden="true" />
      )}
    </button>
  );
}
