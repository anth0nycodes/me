"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { motion, useMotionValue, useReducedMotion } from "motion/react";

// what can be clicked, so the pixel can narrow in on it in place of the pointing hand
const INTERACTIVE = [
  "a[href]",
  "button",
  '[role="button"]',
  "summary",
  "label[for]",
  "select",
  'input[type="submit"]',
  'input[type="button"]',
  'input[type="reset"]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  "[data-cursor-label]",
].join(", ");

// fields typed into, where the cursor is always the text bar
const EDITABLE =
  'textarea, [contenteditable="true"], input:not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="color"]):not([type="range"])';

// the pixel at rest, over anything clickable, and as the text bar over text
const PIXEL = 14;
const PIXEL_TARGETING = 8;
const BAR = { width: 3, height: 20 };
// the box the pixel grows into around a label: its height, and the space either side of the text
const BOX_HEIGHT = 32;
const BOX_PADDING = 12;

// how close to a letter still counts as over the text, so the bar holds across the gaps between
// words and lines
const TEXT_SLOP = 6;
// how long the bar holds after the pointer leaves text, so passing from one word or line to the
// next doesn't flicker back to the pixel in between
const TEXT_EXIT_DELAY = 90;

/** The text node and offset at a point on the screen, in whichever API the browser has. */
function caretAt(x: number, y: number) {
  const doc = document as Document & {
    caretRangeFromPoint?: (x: number, y: number) => Range | null;
  };
  if (doc.caretPositionFromPoint) {
    const position = doc.caretPositionFromPoint(x, y);
    if (position) return position.offsetNode;
  }
  return doc.caretRangeFromPoint?.(x, y)?.startContainer ?? null;
}

/**
 * Whether the pointer is over text that can be read and selected: within a few pixels of its
 * letters, not anywhere in the box of a block that holds it. Fields that take typing always count;
 * anything clickable or unselectable doesn't.
 */
function overText(target: Element, x: number, y: number) {
  if (target.closest(INTERACTIVE)) return false;
  if (target.closest(EDITABLE)) return true;
  if (getComputedStyle(target).userSelect === "none") return false;
  const node = caretAt(x, y);
  if (!node || node.nodeType !== Node.TEXT_NODE || !node.textContent?.trim()) {
    return false;
  }
  const range = document.createRange();
  range.selectNodeContents(node);
  const lines = Array.from(range.getClientRects()).filter(
    (box) => box.width > 0
  );
  return (
    lines.length === 0 ||
    lines.some(
      (box) =>
        x >= box.left - TEXT_SLOP &&
        x <= box.right + TEXT_SLOP &&
        y >= box.top - TEXT_SLOP &&
        y <= box.bottom + TEXT_SLOP
    )
  );
}

/**
 * The site's mouse cursor: a blue square that sits right on the pointer, with no trailing. Over
 * anything clickable it narrows to a smaller square, and over the letters of selectable text it
 * becomes a thin text bar. Over an element marked `data-cursor-label`, the pixel itself grows into
 * a blue box with that label in white inside, and shrinks back to a pixel on the way out. A press
 * shrinks whichever shape it is in.
 *
 * Mouse only: on touch screens and pens this renders nothing and the native cursor stays. The
 * native cursor is only hidden (html.pixel-cursor in globals.css) once the pixel is up and has a
 * position, and comes back whenever the pointer leaves the window, as the pixel fades out.
 */
export function PixelCursor() {
  const [enabled, setEnabled] = useState(false);
  // placed: the pointer has moved since load, so the pixel has somewhere to be
  const [placed, setPlaced] = useState(false);
  const [visible, setVisible] = useState(false);
  const [hovering, setHovering] = useState(false);
  const [reading, setReading] = useState(false);
  const [pressed, setPressed] = useState(false);
  const [label, setLabel] = useState("");
  // the last label shown, kept in place while the box closes over it
  const [boxLabel, setBoxLabel] = useState("");
  if (label && label !== boxLabel) setBoxLabel(label);
  const [labelWidth, setLabelWidth] = useState(0);
  const labelRef = useRef<HTMLSpanElement>(null);
  const reduceMotion = useReducedMotion();
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const visibleRef = useRef(false);
  const cursorRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  // what was under the pointer is gone after a page change, though the pointer hasn't moved:
  // back to the plain pixel until the next move says what's there now
  const [shownPath, setShownPath] = useState(pathname);
  if (shownPath !== pathname) {
    setShownPath(pathname);
    setLabel("");
    setHovering(false);
    setReading(false);
  }

  useEffect(() => {
    const fine = window.matchMedia("(hover: hover) and (pointer: fine)");
    const update = () => setEnabled(fine.matches);
    update();
    fine.addEventListener("change", update);
    return () => fine.removeEventListener("change", update);
  }, []);

  // the box is sized in pixels, so its width can transition from the pixel's
  useLayoutEffect(() => {
    setLabelWidth(labelRef.current?.offsetWidth ?? 0);
  }, [boxLabel]);

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement;
    let readingNow = false;
    let exitTimer: number | null = null;

    function show(next: boolean) {
      if (visibleRef.current === next) return;
      visibleRef.current = next;
      setVisible(next);
      root.classList.toggle("pixel-cursor", next);
    }

    function setText(next: boolean) {
      if (next) {
        if (exitTimer !== null) {
          window.clearTimeout(exitTimer);
          exitTimer = null;
        }
        if (!readingNow) {
          readingNow = true;
          setReading(true);
        }
      } else if (readingNow && exitTimer === null) {
        exitTimer = window.setTimeout(() => {
          exitTimer = null;
          readingNow = false;
          setReading(false);
        }, TEXT_EXIT_DELAY);
      }
    }

    function onPointerMove(event: PointerEvent) {
      if (event.pointerType !== "mouse") {
        show(false);
        return;
      }
      x.set(Math.round(event.clientX));
      y.set(Math.round(event.clientY));
      setPlaced(true);
      show(true);
      // letting go isn't always heard: not after dragging a link, nor outside the window
      if (!event.buttons) setPressed(false);
      const target = event.target instanceof Element ? event.target : null;
      if (!target) return;
      const clickable = Boolean(target.closest(INTERACTIVE));
      setHovering(clickable);
      // onto something clickable, the bar gives way at once rather than after the delay
      if (clickable && readingNow) {
        if (exitTimer !== null) window.clearTimeout(exitTimer);
        exitTimer = null;
        readingNow = false;
        setReading(false);
      } else {
        setText(overText(target, event.clientX, event.clientY));
      }
      setLabel(
        target
          .closest("[data-cursor-label]")
          ?.getAttribute("data-cursor-label") ?? ""
      );
    }

    function onPointerDown(event: PointerEvent) {
      if (event.pointerType === "mouse") setPressed(true);
    }
    function onPointerUp() {
      setPressed(false);
    }
    // relatedTarget is null when the pointer leaves the window, but also, in some browsers, when a
    // page change swaps out the element under a pointer that hasn't moved. Only a position outside
    // the window counts as leaving, so the cursor doesn't vanish on every page change
    function onPointerOut(event: PointerEvent) {
      if (event.relatedTarget) return;
      const { clientX, clientY } = event;
      const outside =
        clientX <= 0 ||
        clientY <= 0 ||
        clientX >= window.innerWidth ||
        clientY >= window.innerHeight;
      if (outside) show(false);
    }

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", onPointerDown, { passive: true });
    window.addEventListener("pointerup", onPointerUp, { passive: true });
    document.addEventListener("pointerout", onPointerOut);
    return () => {
      if (exitTimer !== null) window.clearTimeout(exitTimer);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("pointerup", onPointerUp);
      document.removeEventListener("pointerout", onPointerOut);
      root.classList.remove("pixel-cursor");
      visibleRef.current = false;
    };
  }, [enabled, x, y]);

  // the cursor lives in the top layer as a manual popover, so it shows above modal dialogs (the
  // photo lightbox), which no z-index can reach. The top layer stacks in the order things entered
  // it, so whenever a dialog opens the cursor leaves and re-enters to land back on top of it
  useEffect(() => {
    const cursor = cursorRef.current;
    if (!enabled || !cursor?.showPopover) return;
    const raise = () => {
      if (cursor.matches(":popover-open")) cursor.hidePopover();
      cursor.showPopover();
    };
    raise();
    const observer = new MutationObserver((mutations) => {
      const opened = mutations.some(
        (mutation) =>
          mutation.target instanceof HTMLDialogElement && mutation.target.open
      );
      if (opened) raise();
    });
    observer.observe(document.body, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => {
      observer.disconnect();
      if (cursor.matches(":popover-open")) cursor.hidePopover();
    };
  }, [enabled]);

  if (!enabled) return null;

  const side = hovering ? PIXEL_TARGETING : PIXEL;
  const shape = label
    ? { width: labelWidth + 2 * BOX_PADDING, height: BOX_HEIGHT }
    : reading
      ? BAR
      : { width: side, height: side };
  // the box opens with a longer settle than the small pixel changes
  const morph = label
    ? "260ms cubic-bezier(0.23, 1, 0.32, 1)"
    : "160ms cubic-bezier(0.23, 1, 0.32, 1)";

  return (
    // its own view-transition name keeps it out of the page's zoom (globals.css)
    <motion.div
      ref={cursorRef}
      popover="manual"
      aria-hidden="true"
      style={{
        x,
        y,
        opacity: visible ? 1 : 0,
        visibility: placed ? "visible" : "hidden",
        transition: "opacity 200ms ease-out",
      }}
      // undoes the popover's own box: centered, bordered, padded, filled and clipping
      className="pointer-events-none fixed inset-auto top-0 left-0 z-[100] overflow-visible border-0 bg-transparent p-0 [view-transition-name:pixel-cursor]"
    >
      {/* centered on the pointer by its own current size, so it stays put while it morphs. Into the
          text bar is a snap; everything else eases */}
      <div
        style={{
          ...shape,
          translate: "-50% -50%",
          // the box is far bigger than the pixel, so it needs less of a squeeze to read as a press
          scale: pressed ? (label ? 0.94 : 0.75) : 1,
          transition: reduceMotion
            ? "none"
            : reading && !label
              ? "scale 100ms ease-out"
              : `width ${morph}, height ${morph}, scale 100ms ease-out`,
        }}
        className="absolute top-0 left-0 overflow-hidden bg-blue-500"
      >
        {/* held at the box's center at full size, so the growing box uncovers it */}
        <span
          ref={labelRef}
          style={{
            opacity: label ? 1 : 0,
            transition: reduceMotion ? "none" : "opacity 120ms ease-out",
          }}
          className="absolute top-1/2 left-1/2 -translate-1/2 text-sm leading-none font-medium whitespace-nowrap text-white"
        >
          {boxLabel}
        </span>
      </div>
    </motion.div>
  );
}
