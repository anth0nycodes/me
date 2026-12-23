"use client";

import { useState, type PointerEvent } from "react";
import { RotateCcw } from "lucide-react";
import { ArtifactCanvas } from "@/components/sandbox/artifact-canvas";
import { useArtifactSound } from "@/components/sandbox/artifact-sound";
import {
  createPainter,
  viewOf,
} from "@/components/sandbox/artifacts/breakout-draw";
import { STEP } from "@/components/sandbox/artifacts/breakout-physics";
import { BreakoutSound } from "@/components/sandbox/artifacts/breakout-sound";
import { makeNoise } from "@/components/sandbox/artifacts/breakout-sound-events";
import {
  addFigure,
  addStill,
  createStill,
  createWorld,
  resizeWorld,
  stepWorld,
  type World,
} from "@/components/sandbox/artifacts/breakout-world";
import type { CreateScene } from "@/components/sandbox/use-canvas";
import { MediaControlButton } from "@/components/ui/media-control-button";
import { useHaptics } from "@/hooks/use-haptics";

// a press held this long starts to pour them in, one every so often
const HOLD_AFTER = 0.45;
const POUR_EVERY = 0.16;
// a finger that travels further than this is swiping, not tapping
const TAP_SLOP = 10;
// the most steps one frame may catch up on: a slow device runs in slow motion rather than seizing up
const MOST_STEPS = 6;
// how long the old scene takes to clear on a reset
const CLEARING = 0.35;

/**
 * Gives the canvas every pixel of a screen denser than the shared hook goes for, since the grain and
 * the flutes are fine enough to show it.
 */
function sharpen(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const density = Math.min(window.devicePixelRatio || 1, 3);
  const { canvas } = ctx;
  if (canvas.width === Math.round(width * density)) return;
  canvas.width = Math.round(width * density);
  canvas.height = Math.round(height * density);
  ctx.setTransform(density, 0, 0, density, 0, 0);
}

const HEARD_STILL = new Set(["drop", "pop", "sweep"]);

/** The running scene, and the ways into it from outside the canvas. */
function createBreakout(sound: BreakoutSound) {
  let redraw = () => {};
  // drops wait here for the next frame, so a tap that starts and ends between two isn't missed. In
  // canvas pixels, or null for a spot above the box
  let drops: ({ x: number; y: number } | null)[] = [];
  let held: { x: number; y: number; since: number } | null = null;
  let resetting = false;

  const scene: CreateScene = (draw) => {
    redraw = draw;
    const paint = createPainter();
    let world: World | null = null;
    let shown = { width: 0, height: 0 };
    let owed = 0;
    // drops in the still scene, as shares of the box, to put back when it's laid out again
    let kept: { x: number; y: number }[] = [];
    // the last frame before a reset, and how much of it still shows
    let old: HTMLCanvasElement | null = null;
    let fading = 0;
    // swept clean since the last frame, which is heard in the new box
    let swept = false;

    return ({ ctx, width, height, delta, pointer, still }) => {
      sharpen(ctx, width, height);
      if (resetting) {
        resetting = false;
        world = null;
        kept = [];
        drops = [];
        owed = 0;
        // whatever the old box was in the middle of goes with it
        sound.clear();
        swept = true;
        if (!still) {
          old = document.createElement("canvas");
          old.width = ctx.canvas.width;
          old.height = ctx.canvas.height;
          old.getContext("2d")?.drawImage(ctx.canvas, 0, 0);
          fading = 1;
        }
      }
      const view = viewOf(width, height);
      const edge = width / 2 / view.scale;
      const top = -view.y / view.scale;
      if (!world || shown.width !== width || shown.height !== height) {
        shown = { width, height };
        if (still) {
          const laid = createStill(edge, top);
          kept.forEach(({ x, y }) => addStill(laid, x * laid.half, y));
          world = laid;
        } else {
          world ??= createWorld(Math.random() * 2 ** 32);
          resizeWorld(world, edge, top);
        }
      }

      // setting it out isn't heard, and in the still scene that takes some doing
      if (still) world.heard = [];
      if (swept) makeNoise(world, "sweep", 0);
      swept = false;

      world.pointer.over = pointer.over;
      world.pointer.x = (pointer.x - view.x) / view.scale;
      world.pointer.y = (pointer.y - view.y) / view.scale;

      if (held && !still) {
        held.since += delta;
        if (held.since > HOLD_AFTER) {
          held.since -= POUR_EVERY;
          // scattered a little, or they'd stack up in a column
          const scatter = (Math.random() - 0.5) * 40;
          drops.push({ x: held.x + scatter, y: held.y });
        }
      }
      for (const drop of drops) {
        const x = drop
          ? (drop.x - view.x) / view.scale
          : (world.random() * 1.6 - 0.8) * world.half;
        const y = drop ? (drop.y - view.y) / view.scale : top + 30;
        if (still) {
          kept = [...kept.slice(-20), { x: x / world.half, y }];
          addStill(world, x, y);
        } else addFigure(world, x, y);
      }
      drops = [];

      owed = Math.min(owed + delta, MOST_STEPS * STEP);
      for (; owed >= STEP; owed -= STEP) stepWorld(world);
      // standing still, only what was asked for makes a sound, and not how it came to rest
      sound.hear(
        still
          ? world.heard.filter(({ kind }) => HEARD_STILL.has(kind))
          : world.heard
      );
      world.heard = [];
      const part = still ? 1 : owed / STEP;
      const done = paint(ctx, world, width, height, part);
      // nothing else would come back to finish the picture
      if (still && !done) requestAnimationFrame(draw);
      if (!old) return;
      fading -= delta / CLEARING;
      if (fading <= 0) {
        old = null;
        return;
      }
      ctx.globalAlpha = fading;
      ctx.drawImage(old, 0, 0, width, height);
      ctx.globalAlpha = 1;
    };
  };

  return {
    scene,
    drop(spot: { x: number; y: number } | null) {
      drops.push(spot);
      // standing still, there's no next frame to wait for
      redraw();
    },
    /** Back to how it opened: the box whole, nobody in it, and the first few on their way down. */
    reset() {
      resetting = true;
      held = null;
      redraw();
    },
    hold(spot: { x: number; y: number } | null) {
      held = spot && { ...spot, since: held?.since ?? 0 };
    },
  };
}

/** Where on the canvas a pointer is, in CSS pixels. */
function spotOf(event: PointerEvent) {
  const box = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - box.left, y: event.clientY - box.top };
}

/**
 * Matchstick people in a cardboard box who'd rather not be. They fall in, come round, and try the walls;
 * a press drops in another from that height, or stands it on the ground if it's close enough.
 *
 * A mouse drops on the way down. A finger drops on the way up, and only if it hasn't moved, since a
 * swipe may be the page scrolling. From the keyboard, Enter or Space drops one in from above.
 */
export function Breakout() {
  const { trigger } = useHaptics();
  const sound = useArtifactSound(() => new BreakoutSound());
  const [breakout] = useState(() => createBreakout(sound));
  const [touch, setTouch] = useState<{ x: number; y: number } | null>(null);

  function onPointerDown(event: PointerEvent) {
    if (event.button !== 0 || !event.isPrimary) return;
    const spot = spotOf(event);
    if (event.pointerType === "mouse") breakout.drop(spot);
    else setTouch(spot);
    breakout.hold(spot);
  }

  function onPointerMove(event: PointerEvent) {
    if (event.buttons === 0) return;
    const spot = spotOf(event);
    if (event.pointerType === "mouse") {
      breakout.hold(spot);
    } else if (
      touch &&
      Math.hypot(spot.x - touch.x, spot.y - touch.y) > TAP_SLOP
    ) {
      letGo();
    }
  }

  function onPointerUp() {
    if (touch) breakout.drop(touch);
    letGo();
  }

  function letGo() {
    setTouch(null);
    breakout.hold(null);
  }

  return (
    <div className="relative size-full">
      <button
        type="button"
        aria-label="A cardboard box of matchstick people, some lying dazed, others up and trying the walls. Press to drop in another"
        className="relative block size-full touch-pan-y outline-none select-none after:pointer-events-none after:absolute after:inset-0 focus-visible:after:border-4 focus-visible:after:border-[#3a1d17]"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={letGo}
        onPointerLeave={letGo}
        onContextMenu={(event) => touch && event.preventDefault()}
        onClick={(event) => {
          // only the keyboard's clicks come without a pointer
          if (event.detail === 0) breakout.drop(null);
        }}
      >
        <ArtifactCanvas
          scene={breakout.scene}
          label="Matchstick people in a cardboard box with its front cut away"
        />
      </button>
      {/* beside the scene's button rather than in it, so a press here never reaches it. On touch the
          area that takes a tap runs past the button's edges */}
      <div className="absolute top-3 right-3 [&>button]:relative [&>button]:after:absolute [&>button]:after:-inset-2.5">
        <MediaControlButton
          label="Reset"
          variant="overlay"
          onClick={() => {
            trigger("light");
            breakout.reset();
          }}
        >
          <RotateCcw aria-hidden />
        </MediaControlButton>
      </div>
    </div>
  );
}
