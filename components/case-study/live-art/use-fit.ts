"use client";

import { useLayoutEffect, useState, type RefObject } from "react";

// the art is drawn 1400 units wide; its height follows the box it fills
export const VIEW_WIDTH = 1400;
const SM = "(min-width: 640px)";

export type Subject = { x: number; y: number; width: number; height: number };
// a set framing: the canvas's height and the transform that places the scene on it
export type Framing = { height: number; transform: string };

/**
 * Frames a live art for the box it fills. From sm up the box has a set shape, and the art uses the
 * set framing it was composed for. On phones the box is taller than that shape, so the art
 * measures it, sets the canvas to its proportions (1400 units wide) and scales the subject to sit
 * centered, with a margin all round. Before anything is measured (and on the server) it assumes
 * the set framing.
 *
 * @param ref - The art's svg, which fills its box.
 * @param subject - What has to stay in view on phones, in the art's own coordinates.
 * @param options.framing - The set framing, from sm up. A `--fit-top` (px) on the svg keeps that
 *   much room clear across the top, the art's ground filling it but the scene starting below.
 * @param options.margin - On phones, the share of the canvas's width and height kept clear on
 *   each side.
 * @returns The canvas's height, the transform for the scene, whether it's the set framing, and
 *   `className` for the svg: on phones it stays hidden until the box is measured, since the server
 *   can't know the screen and would paint the set framing, then jump to the fitted one.
 */
export function useFit(
  ref: RefObject<SVGSVGElement | null>,
  subject: Subject,
  { framing, margin }: { framing: Framing; margin: { x: number; y: number } }
) {
  const [box, setBox] = useState<{
    width: number;
    height: number;
    top: number;
  } | null>(null);
  const [wide, setWide] = useState(true);

  useLayoutEffect(() => {
    const svg = ref.current;
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      // room kept clear across the top of the box (--fit-top, in px), for what overlays it
      const top =
        parseFloat(getComputedStyle(svg).getPropertyValue("--fit-top")) || 0;
      if (width > 0 && height > 0) setBox({ width, height, top });
    });
    observer.observe(svg);
    const media = window.matchMedia(SM);
    const update = () => setWide(media.matches);
    update();
    media.addEventListener("change", update);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", update);
    };
  }, [ref]);

  // hidden below sm until measured, then faded in where it belongs
  const className = box
    ? "transition-opacity duration-300 ease-out"
    : "max-sm:opacity-0";

  if (!box) return { ...framing, width: VIEW_WIDTH, set: true, className };

  if (wide) {
    // from sm up the set framing fills the box below any room kept clear at the top, and the canvas
    // grows to the box's shape around it, the scene centered, so the art's own ground runs to the
    // box's edges (and up through that room) instead of being cropped
    const unitsPerPx = framing.height / Math.max(box.height - box.top, 1);
    const width = Math.max(VIEW_WIDTH, box.width * unitsPerPx);
    const shift = (width - VIEW_WIDTH) / 2;
    return {
      height: box.height * unitsPerPx,
      width,
      transform:
        `translate(${shift} ${box.top * unitsPerPx}) ${framing.transform}`.trim(),
      set: true,
      className,
    };
  }

  const unitsPerPx = VIEW_WIDTH / box.width;
  const height = box.height * unitsPerPx;
  // the room kept clear at the top, in the canvas's units; the subject centers in what's left
  const top = box.top * unitsPerPx;
  const roomX = VIEW_WIDTH * (1 - 2 * margin.x);
  const roomY = (height - top) * (1 - 2 * margin.y);
  const scale = Math.min(roomX / subject.width, roomY / subject.height);
  const centerX = subject.x + subject.width / 2;
  const centerY = subject.y + subject.height / 2;
  return {
    height,
    width: VIEW_WIDTH,
    transform: `translate(${VIEW_WIDTH / 2} ${top + (height - top) / 2}) scale(${scale}) translate(${-centerX} ${-centerY})`,
    set: false,
    className,
  };
}
