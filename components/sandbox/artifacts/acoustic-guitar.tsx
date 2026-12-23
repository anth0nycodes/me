"use client";

import { useState } from "react";
import { ArtifactCanvas } from "@/components/sandbox/artifact-canvas";
import { useArtifactSound } from "@/components/sandbox/artifact-sound";
import { guitarAt } from "@/components/sandbox/artifacts/guitar-body";
import { GuitarSound } from "@/components/sandbox/artifacts/guitar-sound";
import type { CanvasFrame, CreateScene } from "@/components/sandbox/use-canvas";

/*
 * Everything is in inches from the center of the sound hole: x runs toward the neck, and y from
 * the bass side to the treble side. The numbers down to PIN_X match scripts/render-guitar.py,
 * which renders the body (all but the strings), so the strings land on its bridge and frets.
 */
const BODY_SRC = "/sandbox/guitar-body.webp";
const VIEW = { left: -21, top: -8.5, width: 40, height: 17 };
const SCALE_LENGTH = 25.4;
const SADDLE_X = -5.6;
const SADDLE_HALF = 1.3;
const NUT_HALF = 0.875;
const FRETBOARD_X = 2.2;
const FRETS = 20;
const PIN_X = -6.1;
const HOLE_RADIUS = 1.95;

const BACKDROP = "#1c4a3e";

// low to high: four wound in bronze, two plain steel. Thicker than life, to show at this size
const BRONZE = { edge: "#4b2f16", face: "#bd8b4c", shine: "#ffe6b3" };
const STEEL = { edge: "#45433f", face: "#bdbab2", shine: "#ffffff" };
const STRINGS = [
  { width: 0.088, metal: BRONZE, wound: true },
  { width: 0.072, metal: BRONZE, wound: true },
  { width: 0.058, metal: BRONZE, wound: true },
  { width: 0.047, metal: BRONZE, wound: true },
  { width: 0.036, metal: STEEL, wound: false },
  { width: 0.03, metal: STEEL, wound: false },
];

// how near a press has to land to pluck a string, rather than fall between two
const PRESS_REACH = 0.26;
// seconds between strings when a fast strum crosses several within one frame
const STRUM_GAP = 0.016;
// seconds between the silent strums it plays to itself while nobody's touching it
const IDLE_EVERY = 6;
const IDLE_GAP = 0.05;
// each string is drawn a few times across a frame's worth of its swing, so it blurs as it moves
const BLUR_STEPS = 5;
const BLUR_TIME = 1 / 60;

interface Swing {
  // how far the string swings, in inches, dying away after each pluck
  size: number;
  pluckedAt: number;
  // where it's held down, or the nut for an open string. It only swings between there and the
  // saddle
  end: number;
}

/** How far along a fret is. Fret 0 is the nut. */
function fretX(fret: number) {
  return SADDLE_X + SCALE_LENGTH * 2 ** (-fret / 12);
}

/** The fret a press at x holds a string down at: the next one toward the body, 0 off the board. */
function fretAt(x: number) {
  if (x < FRETBOARD_X) return 0;
  const along = (x - SADDLE_X) / SCALE_LENGTH;
  return Math.min(FRETS, Math.max(0, Math.ceil(-12 * Math.log2(along))));
}

/** Where a string sits at x while it's still. */
function restingY(index: number, x: number) {
  const along = Math.max(0, x - SADDLE_X) / SCALE_LENGTH;
  const half = SADDLE_HALF + (NUT_HALF - SADDLE_HALF) * along;
  return half * ((2 * index) / (STRINGS.length - 1) - 1);
}

/** How the stage frames the guitar: lying down on a wide one, standing up on a square one. */
function framing(width: number, height: number) {
  const upright = width < height * 1.4;
  const across = upright ? width : height;
  const along = upright ? height : width;
  // close enough to fill the stage, without running past the ends of the render
  const scale = Math.max(across / (upright ? 11.5 : 13), along / VIEW.width);
  const reach = along / scale / 2;
  const centerX = Math.min(
    VIEW.left + VIEW.width - reach,
    Math.max(VIEW.left + reach, -1.7)
  );
  return { upright, scale, centerX, reach };
}

function createGuitar(sound: GuitarSound): CreateScene {
  return (redraw) => {
    const body = new Image();
    let ready = false;
    body.src = BODY_SRC;
    body.decode().then(
      () => {
        ready = true;
        redraw();
      },
      () => {}
    );

    const swings: Swing[] = STRINGS.map(() => ({
      size: 0,
      pluckedAt: 0,
      end: fretX(0),
    }));
    // where the drag across the strings had got to, while there is one
    let last: { y: number; at: number } | null = null;
    let seenPresses = 0;
    // the string picked by the press itself, which has to be left before a drag can sound it again
    let held = -1;
    // the string a click would pick
    let aimed = -1;
    let idleAt = 0.9;
    let idleNext = STRINGS.length;

    function pluck(
      index: number,
      fret: number,
      force: number,
      time: number,
      still: boolean
    ) {
      if (still) return;
      const end = fretX(fret);
      // a shorter string can't swing as wide
      const reach = (end - SADDLE_X) / SCALE_LENGTH;
      swings[index] = {
        size: (0.05 + 0.11 * force) * (0.35 + 0.65 * reach),
        pluckedAt: time,
        end,
      };
    }

    /** A knock on the wood sets any string that's at rest trembling. */
    function shiver(time: number, still: boolean) {
      if (still) return;
      swings.forEach((swing, index) => {
        if (swing.size > 0.02) return;
        swings[index] = { size: 0.02, pluckedAt: time, end: fretX(0) };
      });
    }

    /** The nearest string within reach of a point, or -1. */
    function stringAt(x: number, y: number) {
      if (x < SADDLE_X) return -1;
      const distances = STRINGS.map((_, index) =>
        Math.abs(restingY(index, x) - y)
      );
      const nearest = Math.min(...distances);
      return nearest < PRESS_REACH ? distances.indexOf(nearest) : -1;
    }

    /**
     * A press picks the string under it or knocks on the wood, and holding on to drag strums.
     * Hovering plays nothing.
     * Over the body the strings are open; over the fretboard they're held at the fret there, so
     * a click plays that note and a drag plays the barre.
     */
    function play({ width, height, time, pointer, still }: CanvasFrame) {
      const { upright, scale, centerX } = framing(width, height);
      const toInches = (canvasX: number, canvasY: number) => {
        const right = (canvasX - width / 2) / scale;
        const down = (canvasY - height / 2) / scale;
        return upright
          ? { x: centerX - down, y: right }
          : { x: centerX + right, y: down };
      };
      const { x, y } = toInches(pointer.x, pointer.y);
      const now = performance.now() / 1000;
      const pressed = pointer.over && pointer.pressed;
      const newPress = pointer.presses !== seenPresses;
      seenPresses = pointer.presses;
      aimed = pointer.over && !pressed ? stringAt(x, y) : -1;

      if (newPress) {
        const press = toInches(pointer.pressX, pointer.pressY);
        held = stringAt(press.x, press.y);
        if (held !== -1) {
          pluck(held, fretAt(press.x), 0.5, time, still);
          sound.pluck(held, fretAt(press.x), 0.5);
        } else {
          const spot = guitarAt(press.x, press.y);
          if (spot) {
            sound.knock(spot);
            shiver(time, still);
          }
        }
        last = { y: press.y, at: now - 1 / 60 };
      }

      if (last && (pressed || newPress) && x > SADDLE_X) {
        const from = last.y;
        const speed = Math.abs(y - from) / Math.max(now - last.at, 0.004);
        const force = Math.min(1, 0.15 + speed / 45);
        const crossed = STRINGS.map((_, index) => index).filter((index) => {
          const at = restingY(index, x);
          return y > from ? at > from && at <= y : at < from && at >= y;
        });
        if (y < from) crossed.reverse();
        crossed
          .filter((index) => index !== held)
          .forEach((index, order) => {
            pluck(index, fretAt(x), force, time, still);
            sound.pluck(index, fretAt(x), force, order * STRUM_GAP);
          });
      }
      if (held !== -1 && Math.abs(restingY(held, x) - y) > PRESS_REACH) {
        held = -1;
      }
      last = pressed ? { y, at: now } : null;

      if (pointer.over) {
        idleAt = time + IDLE_EVERY;
        idleNext = STRINGS.length;
        return;
      }
      if (time > idleAt) {
        idleAt = time + IDLE_EVERY;
        idleNext = 0;
      }
      const since = time - (idleAt - IDLE_EVERY);
      while (idleNext < STRINGS.length && since >= idleNext * IDLE_GAP) {
        pluck(idleNext, 0, 0.25, time, still);
        idleNext++;
      }
    }

    return (frame) => {
      const { ctx, width, height, time, delta } = frame;
      play(frame);

      const { upright, scale, centerX, reach } = framing(width, height);
      // a finger strums across the strings, so the page only scrolls along them
      ctx.canvas.style.touchAction = upright ? "pan-y" : "pan-x";
      ctx.fillStyle = BACKDROP;
      ctx.fillRect(0, 0, width, height);
      if (!ready) return;

      ctx.save();
      ctx.translate(width / 2, height / 2);
      if (upright) ctx.rotate(-Math.PI / 2);
      ctx.scale(scale, scale);
      ctx.translate(-centerX, 0);
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(body, VIEW.left, VIEW.top, VIEW.width, VIEW.height);

      const end = centerX + reach + 0.5;
      const shapes = STRINGS.map((_, index) => {
        const swing = swings[index];
        // the thin strings swing faster and settle sooner
        swing.size *= Math.exp(-delta * (1.3 + index * 0.25));
        const moving = swing.size > 0.004;
        const speed = 95 + index * 14;
        return Array.from({ length: moving ? BLUR_STEPS : 1 }, (_, step) => {
          const at = time - swing.pluckedAt - (step / BLUR_STEPS) * BLUR_TIME;
          return stringPath(
            index,
            end,
            swing.end,
            moving ? swing.size * Math.cos(at * speed) : 0,
            moving ? swing.size * 0.3 * Math.cos(at * speed * 2) : 0
          );
        });
      });

      drawShadows(ctx, shapes, end);
      shapes.forEach((paths, index) => {
        const { width: gauge, metal, wound } = STRINGS[index];
        ctx.globalAlpha = paths.length > 1 ? 0.42 : 1;
        for (const path of paths) {
          ctx.strokeStyle = metal.edge;
          ctx.lineWidth = gauge;
          ctx.stroke(path);
          ctx.strokeStyle = index === aimed ? metal.shine : metal.face;
          ctx.lineWidth = gauge * 0.68;
          ctx.stroke(path);
          if (wound) {
            // the turns of the winding
            ctx.strokeStyle = metal.edge;
            ctx.setLineDash([0.018, 0.026]);
            ctx.lineWidth = gauge * 0.8;
            ctx.globalAlpha *= 0.4;
            ctx.stroke(path);
            ctx.globalAlpha /= 0.4;
            ctx.setLineDash([]);
          }
          ctx.strokeStyle = metal.shine;
          ctx.lineWidth = gauge * 0.22;
          ctx.stroke(path);
        }
      });
      ctx.restore();
    };
  };
}

/** A string from its pin, over the saddle and off the end of the stage, bent by its swing as far as where it's held. */
function stringPath(
  index: number,
  end: number,
  held: number,
  swing: number,
  second: number
) {
  const path = new Path2D();
  path.moveTo(PIN_X, restingY(index, SADDLE_X));
  path.lineTo(SADDLE_X, restingY(index, SADDLE_X));
  const steps = 36;
  for (let step = 1; step <= steps; step++) {
    const x = SADDLE_X + ((end - SADDLE_X) * step) / steps;
    // from the saddle to where it's held, and still past there
    const along = Math.min(1, (x - SADDLE_X) / (held - SADDLE_X)) * Math.PI;
    path.lineTo(
      x,
      restingY(index, x) +
        swing * Math.sin(along) +
        second * Math.sin(along * 2)
    );
  }
  return path;
}

/**
 * The strings' shadows, falling away from the light like the ones in the render: close under them
 * where they run low over the bridge and fretboard, further off over the top, and none over the
 * hole, where there's nothing near to catch them.
 */
function drawShadows(
  ctx: CanvasRenderingContext2D,
  shapes: Path2D[][],
  end: number
) {
  const board = new Path2D();
  board.rect(FRETBOARD_X, -2, end - FRETBOARD_X, 4);
  const top = new Path2D();
  top.rect(-5.2, -4, FRETBOARD_X + 5.2, 8);
  top.arc(0, 0, HOLE_RADIUS, 0, Math.PI * 2);
  const bridge = new Path2D();
  bridge.rect(PIN_X, -4, -5.2 - PIN_X, 8);

  const surfaces = [
    { area: board, offset: 0.08, blur: 0.05, strength: 0.4 },
    { area: top, offset: 0.27, blur: 0.12, strength: 0.2 },
    { area: bridge, offset: 0.08, blur: 0.05, strength: 0.35 },
  ];
  ctx.strokeStyle = "#1a0d05";
  for (const { area, offset, blur, strength } of surfaces) {
    ctx.save();
    ctx.clip(area, "evenodd");
    ctx.translate(offset, offset);
    shapes.forEach((paths, index) => {
      // two passes, the wider one fainter, make a soft edge
      for (const [spread, share] of [
        [blur, 0.5],
        [blur * 0.35, 0.7],
      ]) {
        ctx.lineWidth = STRINGS[index].width + spread;
        ctx.globalAlpha = (strength * share) / Math.sqrt(paths.length);
        for (const path of paths) ctx.stroke(path);
      }
    });
    ctx.restore();
  }
}

/** An acoustic guitar, close up. Click a string to pick it, hold and drag to strum, or knock on the wood. */
export function AcousticGuitar() {
  const sound = useArtifactSound(() => new GuitarSound());
  const [scene] = useState(() => createGuitar(sound));

  return (
    <ArtifactCanvas
      scene={scene}
      label="An acoustic guitar seen from above, its spruce body and rosewood bridge close up, with six strings to strum and wood to knock on"
    />
  );
}
