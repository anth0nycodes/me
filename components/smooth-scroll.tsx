"use client";

import { ReactLenis } from "lenis/react";
import "lenis/dist/lenis.css";

/**
 * A light glide on wheel and trackpad scrolling, site wide: the page eases toward where the wheel
 * sends it instead of jumping there. Barely there: a lerp of 0.275 (Lenis's default is 0.1)
 * smooths out the wheel's steps without any noticeable glide after you stop, and the distance per
 * notch is unchanged. Touch scrolling stays native.
 *
 * - Reduced motion: Lenis follows the input 1:1 (its `respectReducedMotion`, on by default).
 * - Nested scrollers (the food carousel) keep their own scrolling for the gestures they can take.
 * - Clicking an internal link stops any glide, so it never fights Next's scroll to the top of the
 *   new page.
 */
export function SmoothScroll() {
  return (
    <ReactLenis
      root
      options={{
        lerp: 0.275,
        autoRaf: true,
        allowNestedScroll: true,
        stopInertiaOnNavigate: true,
      }}
    />
  );
}
