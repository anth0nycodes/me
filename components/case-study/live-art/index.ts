import type { ComponentType } from "react";
import { MagicHourReveal } from "./magic-hour-reveal";
import { TracemarkMarkup } from "./tracemark-markup";

export type LiveArtProps = {
  variant: "hero" | "card";
  // what the art shows, for screen readers; without one it's decorative
  label?: string;
};

/**
 * Case studies whose art is animated, keyed by slug. The hero band and the Work card render it in
 * place of `hero.src` and `cover`, which stay the stills for sharing. `ground` says whether the
 * art is light or dark, so the card's caption over it can take the color that reads.
 */
export const CASE_STUDY_LIVE_ART: Record<
  string,
  { Art: ComponentType<LiveArtProps>; ground: "light" | "dark" }
> = {
  tracemark: { Art: TracemarkMarkup, ground: "light" },
  "magic-hour-landing-page": { Art: MagicHourReveal, ground: "dark" },
};
