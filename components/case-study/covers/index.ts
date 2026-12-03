import type { ComponentType } from "react";
import { MagicHourCover } from "./magic-hour-cover";
import { TracemarkCover } from "./tracemark-cover";

/**
 * Each case study's card art, drawn as SVG at 1400×788 (16:9) and keyed by the case study's
 * slug. Not shown on the site directly: `pnpm covers` renders each one at /covers/<slug> (dev
 * only) and saves it to public/case-studies/covers, which the case study's `cover` points at.
 * Edit a cover here, then re-run the script.
 */
export const CASE_STUDY_COVERS: Record<
  string,
  ComponentType<{ className?: string }>
> = {
  tracemark: TracemarkCover,
  "magic-hour-landing-page": MagicHourCover,
};
