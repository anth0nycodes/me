"use client";

import { useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  useSpring,
} from "motion/react";
import { Eye } from "lucide-react";
import { useIsMounted } from "@/hooks/use-is-mounted";

// how loosely the pill trails the pointer: a slight lag and a short glide to a stop, with enough
// damping that it never overshoots
const FOLLOW = { stiffness: 420, damping: 34, mass: 0.5 };
// the pill's size as it appears and leaves, a little smaller than it settles at
const SMALL = 0.85;

/**
 * A "View case study" pill that stands in for the mouse cursor over a case study's cover art. It
 * grows in under the pointer as it enters, trails it on a soft spring, and shrinks away on leaving.
 * Mouse only: touch and pens keep the plain card.
 *
 * @returns Pointer handlers for the area the pill covers, whether it's showing (to hide the native
 * cursor there), and the pill itself, portaled to the body so no transformed ancestor (the entry
 * animations, the scroll reveal) can offset its fixed position.
 */
export function useViewCursor() {
  const [active, setActive] = useState(false);
  const reduceMotion = useReducedMotion();
  // under reduced motion the pill sits right on the pointer
  const follow = reduceMotion ? { stiffness: 10000, damping: 500 } : FOLLOW;
  const x = useSpring(0, follow);
  const y = useSpring(0, follow);

  function onPointerEnter(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    // starts where the pointer is, rather than gliding in from wherever it last left
    x.jump(event.clientX);
    y.jump(event.clientY);
    setActive(true);
  }

  function onPointerMove(event: PointerEvent) {
    if (event.pointerType !== "mouse") return;
    if (active) {
      x.set(event.clientX);
      y.set(event.clientY);
      return;
    }
    // no enter came first (the pointer was already over the cover when the page loaded or
    // hydrated, or the cover slid in under it), so the pill starts where the pointer is instead
    // of gliding in from the top left
    x.jump(event.clientX);
    y.jump(event.clientY);
    setActive(true);
  }

  function onPointerLeave() {
    setActive(false);
  }

  const handlers = { onPointerEnter, onPointerMove, onPointerLeave };
  const pill = <ViewPill active={active} x={x} y={y} />;
  return { handlers, active, pill };
}

function ViewPill({
  active,
  x,
  y,
}: {
  active: boolean;
  x: ReturnType<typeof useSpring>;
  y: ReturnType<typeof useSpring>;
}) {
  const mounted = useIsMounted();
  const reduceMotion = useReducedMotion();
  if (!mounted) return null;

  return createPortal(
    <motion.div
      aria-hidden="true"
      style={{ x, y }}
      className="pointer-events-none fixed top-0 left-0 z-50"
    >
      <AnimatePresence>
        {active && (
          <motion.div
            key="pill"
            initial={
              reduceMotion
                ? { opacity: 0 }
                : { opacity: 0, scale: SMALL, filter: "blur(4px)" }
            }
            animate={{
              opacity: 1,
              scale: 1,
              filter: "blur(0px)",
              transition: { type: "spring", duration: 0.35, bounce: 0.2 },
            }}
            exit={{
              opacity: 0,
              scale: reduceMotion ? 1 : SMALL,
              filter: reduceMotion ? "blur(0px)" : "blur(4px)",
              transition: { duration: 0.15, ease: [0.25, 0.46, 0.45, 0.94] },
            }}
            className="flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 rounded-full bg-white/90 py-2 pr-3.5 pl-3 text-xs font-medium tracking-[-0.01em] whitespace-nowrap text-black shadow-[0_8px_24px_-8px_rgb(0_0_0/0.35)] backdrop-blur-md"
          >
            <Eye aria-hidden="true" className="size-3.5" />
            View case study
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>,
    document.body
  );
}
