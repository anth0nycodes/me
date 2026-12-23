import {
  clamp,
  momentAt,
} from "@/components/sandbox/artifacts/one-flower-growth";
import {
  createFlowerScene,
  type FlowerScene,
} from "@/components/sandbox/artifacts/one-flower-scene";

/** How many places the slider has. */
export const LAST = 1000;

/** The first place on the slider that shows a moment, or a later one. */
export function placeOf(moment: number) {
  let place = 0;
  while (place < LAST && momentAt(place / LAST) < moment) place++;
  return place;
}

// what the plant is up to from each moment on, and the day by then. A moment is how far along its
// life it is, from 0 to 1, as one-flower-growth.ts counts it. The bud opening and the petals
// falling are over in days, but take up much of the slider, since they're what there is to see
export const STAGES = [
  { from: 0, day: 1, name: "Seed" },
  { from: 0.055, day: 9, name: "Sprout" },
  { from: 0.17, day: 21, name: "First leaves" },
  { from: 0.375, day: 48, name: "Bud" },
  { from: 0.562, day: 70, name: "Opening" },
  { from: 0.695, day: 73, name: "Full bloom" },
  { from: 0.79, day: 76, name: "Petals falling" },
  { from: 0.915, day: 84, name: "Seed pod" },
  { from: 0.975, day: 104, name: "Gone to seed" },
];
export const LAST_DAY = 112;

/** The stage and day at a place on the slider. */
export function readout(place: number) {
  const moment = momentAt(place / LAST);
  const index = STAGES.findLastIndex(({ from }) => from <= moment);
  const stage = STAGES[index];
  const next = STAGES[index + 1] ?? { from: 1, day: LAST_DAY };
  const along = (moment - stage.from) / (next.from - stage.from);
  return {
    name: stage.name,
    day: Math.round(stage.day + (next.day - stage.day) * along),
  };
}

// where it opens: a bud about to break, so there's something to see, and a reason to go either way
const START = 400;
// how fast the shown time closes in on the slider's
const GLIDE = 13;
// how long the breeze blows after the last touch, in seconds, before the air falls still. Once it
// has, and nothing else moves, drawing stops
const BREEZE_LASTS = 7;
// how far the view turns with the pointer, in radians
const TURN = 0.11;
const NOD = 0.035;
// what share of full density to draw at while things move, if a device can't keep up
const DENSITIES = [1, 0.8, 0.62];

/**
 * What time it is in the flower's life, and the loop that draws it. Time only moves when the slider
 * does, and glides to where it was put. Kept outside React, which hears only when the slider moves.
 */
export class FlowerLife {
  // the slider's place, and the one shown, gliding after it
  private target = START;
  private shown = START;
  private listeners = new Set<() => void>();
  private wake = () => {};
  // where the pointer is over the flower, from -1 to 1 each way
  private pointer = { x: 0, y: 0 };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getPlace = () => Math.round(this.target);

  /** Goes to a place on the slider. */
  show = (place: number) => {
    const before = this.getPlace();
    this.target = clamp(place, 0, LAST);
    if (this.getPlace() !== before) {
      this.listeners.forEach((listener) => listener());
    }
    this.wake();
  };

  /** Turns the view a little toward the pointer. */
  look = (x: number, y: number) => {
    this.pointer = { x, y };
    this.wake();
  };

  /**
   * Draws the flower into an element until the function it returns is called.
   *
   * @param still - Whether to do without all movement but the slider's own.
   * @param onFail - Called if the browser can't draw it.
   * @param onMoment - Told the moment shown, from 0 to 1, as each frame is drawn, and the time that
   *   frame started, in milliseconds.
   */
  start(
    box: HTMLElement,
    still: boolean,
    onFail: () => void,
    onMoment: (moment: number, now: number) => void
  ) {
    // a canvas of its own each time, since one that has been let go of can't be used again
    let canvas = document.createElement("canvas");
    let scene: FlowerScene | null = null;
    let frame = 0;
    let last = 0;
    let onScreen = true;
    let width = 0;
    let height = 0;
    let time = 0;
    let quiet = 0;
    let gust = 0;
    let ended = false;
    let slowness = 0;
    // how long frames have been taking lately, in milliseconds
    let pace = 12;
    let drawnDensity = 0;
    const view = { yaw: 0, pitch: 0 };
    // a phone's screen is small and dense, so it gets less detail but every one of its pixels
    const phone = window.matchMedia("(pointer: coarse)").matches;

    const setUp = () => {
      canvas.className = "absolute inset-0 size-full opacity-0";
      canvas.addEventListener("webglcontextlost", onLost);
      box.append(canvas);
      try {
        scene = createFlowerScene(canvas, phone);
      } catch {
        scene = null;
      }
      if (!scene) onFail();
      drawnDensity = 0;
    };
    // the browser may take the graphics card back at any time: start over on a new canvas
    const onLost = () => {
      if (ended) return;
      canvas.remove();
      canvas = document.createElement("canvas");
      setUp();
      wake();
    };

    const paint = (share: number) => {
      if (!scene || !width || !height) return;
      const density = Math.min(window.devicePixelRatio || 1, phone ? 3 : 2) * share; // prettier-ignore
      const w = Math.round(width * density);
      const h = Math.round(height * density);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      drawnDensity = share;
      const sway = gust * 0.026;
      scene.draw(
        momentAt(this.shown / LAST),
        [
          sway * (0.5 + Math.sin(time * 1.1) + 0.45 * Math.sin(time * 2.7 + 1)),
          sway * 0.6 * Math.sin(time * 0.9 + 2),
        ],
        view
      );
      canvas.classList.remove("opacity-0");
    };

    const tick = (now: number) => {
      frame = 0;
      if (!scene) return;
      try {
        if (!scene.ready()) return wake();
      } catch (error) {
        console.error(error);
        scene = null;
        return onFail();
      }
      const gap = last ? now - last : 16;
      last = now;
      // capped, so coming back to a tab that was hidden doesn't leap ahead
      const delta = Math.min(gap / 1000, 0.05);
      const before = this.shown;
      this.advance(delta, still);
      onMoment(momentAt(this.shown / LAST), now);

      quiet = this.shown !== before ? 0 : quiet + delta;
      time += delta;
      // a device that can't keep up goes without the breeze, which would otherwise hold the picture
      // at a lower density long after the slider is let go
      const slow = slowness > 0;
      const air = !still && !slow && quiet < BREEZE_LASTS ? 1 : 0;
      gust += (air - gust) * (1 - Math.exp(-delta * (slow ? 6 : 1.1)));
      if (!air && gust < 0.004) gust = 0;

      const yaw = still ? 0 : this.pointer.x * TURN;
      const pitch = still ? 0 : this.pointer.y * NOD;
      const ease = 1 - Math.exp(-delta * 5);
      view.yaw += (yaw - view.yaw) * ease;
      view.pitch += (pitch - view.pitch) * ease;
      const turning = Math.abs(yaw - view.yaw) + Math.abs(pitch - view.pitch) > 0.0004; // prettier-ignore

      // slower than sixty a second for a while: a hitch doesn't count
      if (gap < 60) pace += (gap - pace) * 0.08;
      if (pace > 17.8 && slowness < DENSITIES.length - 1) {
        slowness++;
        pace = 12;
      }

      const moving = this.shown !== this.target || gust > 0 || turning; // prettier-ignore
      // whatever moving costs, it comes to rest at full sharpness
      const share = moving ? DENSITIES[slowness] : 1;
      paint(share);
      if (moving || drawnDensity !== 1) wake();
      else last = 0;
    };

    const wake = () => {
      if (!frame && onScreen && !ended) frame = requestAnimationFrame(tick);
    };
    this.wake = () => {
      quiet = 0;
      wake();
    };

    setUp();
    const sizes = new ResizeObserver(([entry]) => {
      ({ width, height } = entry.contentRect);
      // resizing clears the canvas, so it's redrawn before the browser paints
      if (scene?.ready() && drawnDensity) paint(drawnDensity);
      wake();
    });
    sizes.observe(box);
    const sight = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting;
      last = 0;
      wake();
    });
    sight.observe(box);

    return () => {
      ended = true;
      this.wake = () => {};
      cancelAnimationFrame(frame);
      sizes.disconnect();
      sight.disconnect();
      canvas.removeEventListener("webglcontextlost", onLost);
      scene?.dispose();
      canvas.remove();
    };
  }

  /** Brings the shown time closer to the slider's. */
  private advance(delta: number, still: boolean) {
    const gap = this.target - this.shown;
    this.shown =
      still || Math.abs(gap) < 0.1
        ? this.target
        : this.shown + gap * (1 - Math.exp(-delta * GLIDE));
  }
}
