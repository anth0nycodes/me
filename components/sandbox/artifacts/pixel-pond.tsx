"use client";

import { useState } from "react";
import { ArtifactCanvas } from "@/components/sandbox/artifact-canvas";
import { useArtifactSound } from "@/components/sandbox/artifact-sound";
import { PondSound } from "@/components/sandbox/artifacts/pixel-pond-sound";
import type {
  CanvasPointer,
  CreateScene,
  Scene,
} from "@/components/sandbox/use-canvas";

const WATER = "#1a3fe0";
const LIGHT = "#dfe8ff";
// the same size as the site's cursor
const CELL = 14;
const DOT = 2.5;
// the water moves in fixed steps, so it spreads at the same speed on any screen
const STEP = 1 / 60;
const DAMPING = 0.975;
// seconds between the drops that fall while nobody's touching it
const DROP_EVERY = 1.8;
// how much of the swish is heard when the pointer passes over without pressing, from 0 to 1. Any
// more than none and it sounds on the way to every other button on the page
const HOVER = 0;

function createPond(sound: PondSound): CreateScene {
  return () => pond(sound);
}

/** Ripples on a height field: each cell is pulled toward its neighbors, and overshoots. */
function pond(sound: PondSound): Scene {
  let columns = 0;
  let rows = 0;
  let level = new Float32Array();
  let previous = new Float32Array();
  let owed = 0;
  let nextDrop = 0.2;
  let presses = 0;
  // where the pointer was last frame, and when
  let wasOver = false;
  let lastX = 0;
  let lastY = 0;
  let lastTime = 0;

  function push(x: number, y: number, force: number, radius: number) {
    for (let row = y - radius; row <= y + radius; row++) {
      for (let column = x - radius; column <= x + radius; column++) {
        // the outermost cells are the bank, and never move
        if (row < 1 || column < 1) continue;
        if (row > rows - 2 || column > columns - 2) continue;
        if (Math.hypot(row - y, column - x) > radius) continue;
        level[row * columns + column] += force;
      }
    }
  }

  function step() {
    for (let row = 1; row < rows - 1; row++) {
      for (let column = 1; column < columns - 1; column++) {
        const cell = row * columns + column;
        const around =
          level[cell - 1] +
          level[cell + 1] +
          level[cell - columns] +
          level[cell + columns];
        previous[cell] = (around / 2 - previous[cell]) * DAMPING;
      }
    }
    [level, previous] = [previous, level];
  }

  /** Works out how fast the pointer is going, and passes it on to the sound. */
  function stir(
    pointer: CanvasPointer,
    width: number,
    height: number,
    time: number
  ) {
    const elapsed = time - lastTime;
    if (elapsed > 0) {
      // arriving somewhere else isn't a drag from where it left
      const distance =
        pointer.over && wasOver
          ? Math.hypot(pointer.x - lastX, pointer.y - lastY)
          : 0;
      // from CSS pixels a second to stage sizes a second
      const speed = distance / elapsed / Math.sqrt(width * height);
      const touch = pointer.pressed ? 1 : HOVER;
      sound.stir(speed * touch, pointer.x / width, elapsed);
    }
    wasOver = pointer.over;
    lastX = pointer.x;
    lastY = pointer.y;
    lastTime = time;
  }

  return ({ ctx, width, height, time, delta, pointer, still }) => {
    // one cell over on every side, so the bank sits out of sight
    const nextColumns = Math.ceil(width / CELL) + 2;
    const nextRows = Math.ceil(height / CELL) + 2;
    if (nextColumns !== columns || nextRows !== rows) {
      columns = nextColumns;
      rows = nextRows;
      level = new Float32Array(columns * rows);
      previous = new Float32Array(columns * rows);
    }

    const column = Math.floor(pointer.x / CELL) + 1;
    const row = Math.floor(pointer.y / CELL) + 1;
    if (pointer.presses !== presses) {
      presses = pointer.presses;
      sound.drop(pointer.pressX / width);
      if (!still) {
        push(
          Math.floor(pointer.pressX / CELL) + 1,
          Math.floor(pointer.pressY / CELL) + 1,
          3,
          3
        );
      }
    }
    if (!still) {
      stir(pointer, width, height, time);
      if (pointer.over) {
        push(column, row, 0.35, 1);
        nextDrop = time + DROP_EVERY;
      } else if (time > nextDrop) {
        push(
          Math.floor(Math.random() * columns),
          Math.floor(Math.random() * rows),
          2.4,
          2
        );
        nextDrop = time + DROP_EVERY;
      }
      for (owed += delta; owed >= STEP; owed -= STEP) step();
    }

    ctx.fillStyle = WATER;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = LIGHT;
    for (let y = 1; y < rows - 1; y++) {
      for (let x = 1; x < columns - 1; x++) {
        // standing still, rings around the pointer (or the middle) take the ripples' place
        const swell = still
          ? stillRing(
              Math.hypot(
                x - (pointer.over ? column : columns / 2),
                y - (pointer.over ? row : rows / 2)
              )
            )
          : level[y * columns + x];
        const size = Math.min(CELL, Math.max(1, DOT + swell * 9));
        ctx.fillRect(
          (x - 0.5) * CELL - size / 2,
          (y - 0.5) * CELL - size / 2,
          size,
          size
        );
      }
    }
  };
}

function stillRing(distance: number) {
  return Math.max(0, Math.cos(distance * 0.9)) * Math.exp(-distance / 7);
}

export function PixelPond() {
  const sound = useArtifactSound(() => new PondSound());
  // made once: a new scene would start the water over
  const [scene] = useState(() => createPond(sound));
  return (
    <ArtifactCanvas
      scene={scene}
      label="Blue water drawn as a grid of small squares, which swell as ripples pass through them"
    />
  );
}
