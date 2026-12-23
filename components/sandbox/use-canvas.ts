import { useEffect, useRef } from "react";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

/** Where the pointer is, in CSS pixels from the canvas's top left. */
export interface CanvasPointer {
  x: number;
  y: number;
  // false until it arrives and once it leaves
  over: boolean;
  pressed: boolean;
  // how many presses there have been, and where the last one landed. A quick tap can be over
  // before the next frame, so watch for a new one here rather than in `pressed`
  presses: number;
  pressX: number;
  pressY: number;
}

export interface CanvasFrame {
  ctx: CanvasRenderingContext2D;
  // the canvas in CSS pixels
  width: number;
  height: number;
  // seconds since the scene started, and since the last frame
  time: number;
  delta: number;
  pointer: CanvasPointer;
  // true when the person asked for less motion: time stands still, and delta is always 0
  still: boolean;
}

export type Scene = (frame: CanvasFrame) => void;

/** Sets a scene up. `redraw` draws it again, for anything that arrives late, like an image. */
export type CreateScene = (redraw: () => void) => Scene;

// where time stands still under reduced motion: a moment in, so nothing is caught at its start
const STILL_TIME = 2;

/**
 * Runs a scene on a canvas that fills its box: sized to its element, sharp on dense screens, and
 * drawn every frame. Under reduced motion it's only redrawn when the pointer moves.
 *
 * @param createScene - Sets the scene's state up and returns its draw function. Keep it outside the
 *   component, since a new one restarts the scene.
 * @returns A ref for the canvas.
 */
export function useCanvas(createScene: CreateScene) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const still = usePrefersReducedMotion();

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;

    const scene = createScene(draw);
    const pointer: CanvasPointer = {
      x: 0,
      y: 0,
      over: false,
      pressed: false,
      presses: 0,
      pressX: 0,
      pressY: 0,
    };
    const start = performance.now();
    let last = start;
    let width = 0;
    let height = 0;
    let frame = 0;

    function draw() {
      if (!ctx || !width || !height) return;
      const now = performance.now();
      scene({
        ctx,
        width,
        height,
        time: still ? STILL_TIME : (now - start) / 1000,
        // capped, so coming back to a tab that was hidden doesn't leap ahead
        delta: still ? 0 : Math.min((now - last) / 1000, 0.05),
        pointer,
        still,
      });
      last = now;
    }

    const observer = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      const density = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * density);
      canvas.height = Math.round(height * density);
      ctx.setTransform(density, 0, 0, density, 0, 0);
      // resizing clears the canvas, so it's redrawn before the browser paints
      draw();
    });
    observer.observe(canvas);

    function onPointer(event: PointerEvent) {
      if (!canvas) return;
      const box = canvas.getBoundingClientRect();
      pointer.x = event.clientX - box.left;
      pointer.y = event.clientY - box.top;
      pointer.pressed = event.buttons > 0;
      if (event.type === "pointerdown") {
        pointer.presses++;
        pointer.pressX = pointer.x;
        pointer.pressY = pointer.y;
      }
      // a lifted finger is gone, where a released mouse is still there
      pointer.over = !(
        event.type === "pointerleave" ||
        event.type === "pointercancel" ||
        (event.type === "pointerup" && event.pointerType !== "mouse")
      );
      if (still) draw();
    }
    const events = [
      "pointermove",
      "pointerdown",
      "pointerup",
      "pointerleave",
      "pointercancel",
    ] as const;
    events.forEach((name) => canvas.addEventListener(name, onPointer));

    if (!still) {
      const loop = () => {
        draw();
        frame = requestAnimationFrame(loop);
      };
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      events.forEach((name) => canvas.removeEventListener(name, onPointer));
    };
  }, [createScene, still]);

  return canvasRef;
}
