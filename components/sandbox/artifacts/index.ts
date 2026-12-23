import type { ComponentType } from "react";
import dynamic from "next/dynamic";
import type { ArtifactSlug } from "@/data/sandbox";

/**
 * Each artifact's component, keyed by its slug in data/sandbox.ts. Loaded only when its turn
 * comes, so a heavy one costs nothing until it's opened.
 */
export const ARTIFACT_COMPONENTS: Record<ArtifactSlug, ComponentType> = {
  "pixel-pond": dynamic(() =>
    import("./pixel-pond").then((module) => module.PixelPond)
  ),
  "heavy-breathing": dynamic(() =>
    import("./heavy-breathing").then((module) => module.HeavyBreathing)
  ),
  "acoustic-guitar": dynamic(() =>
    import("./acoustic-guitar").then((module) => module.AcousticGuitar)
  ),
  "one-flower": dynamic(() =>
    import("./one-flower").then((module) => module.OneFlower)
  ),
  breakout: dynamic(() =>
    import("./breakout").then((module) => module.Breakout)
  ),
};
