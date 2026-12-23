import {
  clamp,
  type Spot,
} from "@/components/sandbox/artifacts/breakout-figure";
import {
  WALL_HEIGHT,
  WALL_THICKNESS,
  type Wall,
} from "@/components/sandbox/artifacts/breakout-physics";
import { CRACKS } from "@/components/sandbox/artifacts/breakout-repair";
import {
  bakeTape,
  drawStrip,
} from "@/components/sandbox/artifacts/breakout-tape";
import {
  blend,
  BLOT,
  corrugation,
  kraft,
  noise,
  paint,
  rise,
  type Color,
  type Texel,
  type Work,
} from "@/components/sandbox/artifacts/breakout-texture";
import type { World } from "@/components/sandbox/artifacts/breakout-world";

/**
 * The set: a cardboard box with its front cut away, standing on a sweep of paper. Whatever never
 * moves is painted once, at the screen's density; the two side walls are draped over their shape
 * each frame, since they bend, lean, crack and fall.
 */

export type Ctx = CanvasRenderingContext2D;

export interface View {
  scale: number;
  // where the middle of the floor is on the canvas
  x: number;
  y: number;
}

// how much of the world is in view: this tall, and never narrower than this
const VIEW_HEIGHT = 440;
const VIEW_WIDTH = 440;
const BELOW_FLOOR = 66;

export function viewOf(width: number, height: number): View {
  const scale = Math.min(height / VIEW_HEIGHT, width / VIEW_WIDTH);
  return { scale, x: width / 2, y: height - BELOW_FLOOR * scale };
}

// we look from this high over the floor, and things shrink by this much on the way to the back
const EYE = 260;
const SHRINK = 0.06;

/** Places a point of the box in view. `z` runs from the cut front edge (-1) to the back (1). */
function project(x: number, y: number, z: number): Spot {
  const near = 1 - z * SHRINK;
  return { x: x * near, y: (y + EYE) * near - EYE };
}

const FRONT = 1 + SHRINK;
const BACK = 1 - SHRINK;
const BACK_RIM = project(0, -WALL_HEIGHT, 1).y;
const BACK_FLOOR = project(0, 0, 1).y;
const FRONT_FLOOR = project(0, 0, -1).y;
const BACK_FLAP = 27;
const SIDE_FLAP = 44;
const LIP = 9;
// how far the box reaches beyond its floor on the canvas, and how thick its bottom is
const BOTTOM = 11;

const PAPER_LIT: Color = [226, 184, 170];
const PAPER_SHADE: Color = [120, 80, 76];
const KRAFT_LIT: Color = [216, 160, 108];
const KRAFT_SHADE: Color = [60, 32, 22];
const PRINT = "#4a2b22";
// the inside of the paper, where it's torn
const TORN: Color = [216, 172, 124];
const TORN_SHADE: Color = [120, 80, 52];

interface Piece {
  canvas: HTMLCanvasElement;
  // its top left corner, in canvas pixels from the middle of the floor
  left: number;
  top: number;
}

export interface StageSet {
  // canvas pixels to a unit
  scale: number;
  half: number;
  backdrop: HTMLCanvasElement;
  // the dark it stands in, and the long shadow of its right wall
  shadow: Piece;
  cast: Piece;
  back: Piece;
  bottom: Piece;
  // left and right: the cut edge, the face inside, and the flap on top with its own cut edge
  edges: HTMLCanvasElement[];
  faces: HTMLCanvasElement[];
  flaps: HTMLCanvasElement[];
  lips: HTMLCanvasElement[];
  // packing tape, along its length from the top
  tape: HTMLCanvasElement;
}

function piece(
  work: Work,
  scale: number,
  left: number,
  top: number,
  right: number,
  bottom: number,
  color: (x: number, y: number, out: Texel) => void
): Piece {
  const x0 = Math.floor(left * scale);
  const y0 = Math.floor(top * scale);
  return {
    left: x0,
    top: y0,
    canvas: paint(work, right * scale - x0, bottom * scale - y0, (x, y, out) =>
      color((x + x0) / scale, (y + y0) / scale, out)
    ),
  };
}

const shaded = (out: Texel) => {
  out[0] = 74;
  out[1] = 38;
  out[2] = 36;
};

const board = (light: number, tone: number, out: Texel) => {
  for (let i = 0; i < 3; i++) {
    out[i] = blend(KRAFT_SHADE[i], KRAFT_LIT[i], light) * tone;
  }
};

/** Sets out everything for a canvas this many pixels in size. It's blank until `work` is done. */
export function bakeSet(
  work: Work,
  width: number,
  height: number,
  density: number,
  half: number
): StageSet {
  const view = viewOf(width, height);
  const scale = view.scale * density;
  const outer = (half + WALL_THICKNESS) * FRONT;
  const soft = 0.6 / scale;
  return {
    scale,
    half,
    backdrop: bakeBackdrop(work, width, height, density, half),
    shadow: piece(
      work,
      scale,
      -outer - 110,
      -60,
      outer + 110,
      66,
      (x, y, out) => {
        shaded(out);
        const beside = Math.max(0, Math.abs(x) - outer);
        const below = y - (FRONT_FLOOR + BOTTOM);
        const under =
          Math.exp(-Math.max(0, below) / 5.5 - beside / 5) *
          0.62 *
          rise(-BOTTOM, -2, below);
        const wide =
          Math.exp(-Math.max(0, below) / 17 - beside / 24) *
          0.2 *
          rise(100, 60, beside) *
          rise(66, 44, y) *
          rise(-40, 0, y);
        out[3] = 255 * (1 - (1 - under) * (1 - wide));
      }
    ),
    cast: piece(work, scale, outer - 10, -100, outer + 165, 66, (x, y, out) => {
      shaded(out);
      // softer and fainter the further it's thrown
      const away = Math.max(0, x - outer);
      const blur = 6 + away * 0.22;
      const far = away * 0.24;
      out[3] =
        255 *
        0.5 *
        rise(-blur, blur, y - (BACK_FLOOR - 4 - far)) *
        rise(blur, -blur, y - (FRONT_FLOOR + BOTTOM - 1 - far * 0.55)) *
        rise(150, 0, away) *
        rise(-8, 0, x - outer);
    }),
    back: bakeBack(work, scale, half, soft),
    bottom: piece(
      work,
      scale,
      -outer,
      FRONT_FLOOR,
      outer,
      FRONT_FLOOR + BOTTOM,
      (x, y, out) => {
        corrugation(
          x / FRONT + 400,
          y - FRONT_FLOOR,
          BOTTOM,
          blend(0.98, 0.82, (x + outer) / (outer * 2)),
          out
        );
        const corner = Math.min(outer - Math.abs(x), 3);
        const drop = FRONT_FLOOR + BOTTOM - y;
        out[3] = 255 * rise(-soft, soft, drop - (3 - corner) ** 2 * 0.12);
      }
    ),
    edges: [-1, 1].map((side) =>
      paint(
        work,
        WALL_THICKNESS * FRONT * scale,
        WALL_HEIGHT * FRONT * scale,
        (x, y, out) =>
          corrugation(
            y / scale / FRONT + (side > 0 ? 90 : 0),
            x / scale / FRONT,
            WALL_THICKNESS,
            side > 0 ? 0.88 : 1,
            out
          )
      )
    ),
    faces: [-1, 1].map((side) => bakeFace(work, scale, half, side)),
    lips: [-1, 1].map((side) =>
      paint(work, LIP * scale, SIDE_FLAP * scale, (x, y, out) =>
        corrugation(
          y / scale + side * 130,
          x / scale,
          LIP,
          side > 0 ? 0.8 : 0.9,
          out
        )
      )
    ),
    tape: bakeTape(work, scale),
    flaps: [-1, 1].map((side) =>
      paint(work, 32 * scale, SIDE_FLAP * scale, (x, y, out) => {
        const u = x / scale;
        const v = y / scale;
        // the fold it hangs from is creased and worn, and the far edge has gone soft
        const fold =
          1 - Math.exp(-v / 1.3) * 0.4 + Math.exp(-((v - 3) ** 2)) * 0.1;
        const worn = rise(4, 0, SIDE_FLAP - v) * 0.1;
        board(
          (side > 0 ? 0.86 : 0.96) - v * 0.002,
          (kraft(v + 300, u + side * 50) + worn) * fold,
          out
        );
      })
    ),
  };
}

/** A sheet of paper that curves up from the table into the wall, so there's no line between them. */
function bakeBackdrop(
  work: Work,
  width: number,
  height: number,
  density: number,
  half: number
) {
  const view = viewOf(width, height);
  const scale = view.scale * density;
  const left = view.x * density;
  const top = view.y * density;
  const edge = width / 2 / view.scale;
  const middle = Math.min(edge * 0.42, half * 0.62);
  return paint(work, width * density, height * density, (px, py, out) => {
    const x = (px - left) / scale;
    const y = (py - top) / scale;
    // the box always stands in front of this much of it
    if (Math.abs(x) < half * BACK - 40 && y > BACK_RIM && y < FRONT_FLOOR)
      return;
    const reach = Math.hypot(
      (x + edge * 0.62) / (edge * 1.55),
      (y + 350) / 520
    );
    let light = 1.02 - 0.5 * rise(0.05, 1.35, reach);
    // the table faces the lamp more than the wall does, and the curve between turns from one to
    // the other
    light +=
      0.13 * rise(-125, 5, y) - 0.05 * rise(-20, -130, y) * rise(-300, -130, y);
    light -= 0.1 * rise(12, 90, y);

    // the shape of a window, faint, on the wall away from the lamp
    const along = x - middle + (y + 285) * 0.36;
    const down = y + 285 + (x - middle) * 0.1;
    const blur = 7;
    const pane = (at: number, size: number, count: number) => {
      let sum = 0;
      for (let i = 0; i < count; i++) {
        const from =
          Math.abs(at - (i - (count - 1) / 2) * (size + 7)) - size / 2;
        sum += rise(blur, -blur, from);
      }
      return sum;
    };
    light += 0.055 * pane(along, 50, 2) * pane(down, 40, 3);

    const tooth = noise(px * 0.62, py * 0.62) - 0.5;
    const pulp =
      noise(x * 0.7 + 50, y * 0.7) + noise(x * 0.16, y * 0.16 + 9) - 1;
    const tone = 1 + tooth * 0.03 + pulp * 0.012;
    const t = Math.max(0, light);
    for (let i = 0; i < 3; i++) {
      out[i] = blend(PAPER_SHADE[i], PAPER_LIT[i], t) * tone;
    }
  });
}

/** Light falls in over the left wall, so that wall's shadow runs down across the back. */
export function litOnBack(half: number, x: number, down: number) {
  const from = x + half;
  const blur = 9 + from * 0.13;
  return rise(blur, -blur, down - from * 0.6);
}

/** The right wall looks at the lamp, over the shadow of the left one. */
export const litOnSide = (
  half: number,
  side: number,
  down: number,
  depth: number
) => (side > 0 ? rise(34, -34, down - half * 1.2 - depth * 14) * 0.5 : 0);

/** The back panel with its flap, and the floor of the box: everything behind the figures. */
function bakeBack(
  work: Work,
  scale: number,
  half: number,
  soft: number
): Piece {
  const back = piece(
    work,
    scale,
    -half * FRONT - 1,
    BACK_RIM - BACK_FLAP - 1,
    half * FRONT + 1,
    FRONT_FLOOR + 1,
    (u, v, out) => {
      const tapeAt = -half * 0.36;
      if (v < BACK_RIM) {
        // the flap, folded up and away from us
        const t = (BACK_RIM - v) / BACK_FLAP;
        const wide = half * BACK - t * 7;
        const x = u * (1 + t * 0.03);
        const fromCorner = Math.max(0, 6 - (wide - Math.abs(u)));
        const top = BACK_FLAP - 1.2 - fromCorner ** 2 * 0.09;
        const chew = (noise(u * 0.5, 12) - 0.5) * 0.7;
        out[3] =
          255 *
          rise(-soft, soft, wide - Math.abs(u)) *
          rise(-soft, soft, top + chew - t * BACK_FLAP);
        const lip = rise(2.2, 0.4, top - t * BACK_FLAP) * 0.14;
        const crease = Math.exp(-t * 14) * 0.32;
        board(
          0.93 - t * 0.12 - 0.1 * ((u + half) / (half * 2)),
          kraft(x + 500, t * 40) + lip - crease,
          out
        );
        tape(x - tapeAt, -t * 34, 0.95, out);
        return;
      }
      if (v < BACK_FLOOR) {
        const x = u / BACK;
        const y = (v + EYE) / BACK - EYE;
        const inFrom = half - Math.abs(x);
        // on under the side walls, so nothing shows between them
        out[3] = 255 * rise(-soft, soft, inFrom + 1);
        const depth = y + WALL_HEIGHT;
        const lit = litOnBack(half, x, depth);
        const shut =
          1 -
          0.42 * Math.exp(-inFrom / 24) -
          0.38 * Math.exp(y / 24) -
          0.2 * rise(0, WALL_HEIGHT, depth);
        // the fold at the rim, rubbed pale
        const rim = Math.exp(-((depth - 1.2) ** 2) / 1.6) * 0.16;
        board((0.31 + lit * 0.36) * shut, kraft(x + 200, y) + rim, out);
        tape(x - tapeAt, y + WALL_HEIGHT, 0.45 + lit * 0.4, out);
        return;
      }
      const near = (v + EYE) / EYE;
      const x = u / near;
      const z = (1 - near) / SHRINK;
      const inFrom = half - Math.abs(x);
      out[3] = 255 * rise(-soft, soft, inFrom + 1);
      const lit = rise(-40, 60, (x + half) * 0.6 - WALL_HEIGHT - z * 14);
      const shut =
        1 -
        0.4 * Math.exp(-inFrom / 22) -
        0.42 * Math.exp((z - 1) * 3.2) +
        0.12 * rise(0.2, -1, z);
      board((0.42 + lit * 0.32) * shut, kraft(x + 40, z * 34), out);
    }
  );
  stamp(work, back, scale, half);
  return back;
}

/** Lays clear brown packing tape over the board, if this is under it. `x` is from its middle. */
function tape(x: number, y: number, light: number, out: Texel) {
  const edge = 12.5 + (noise(y * 0.2, 71) - 0.5) * 0.5 - Math.abs(x);
  if (edge < 0) return;
  const cover = rise(0, 0.5, edge);
  // it catches the lamp in a broad band, broken up where it hasn't stuck flat
  const wrinkle = noise(x * 0.05 + 4, y * 0.13 + 12);
  const band = Math.exp(-(((y - 46 + x * 0.7 + wrinkle * 16) / 17) ** 2));
  const second =
    Math.exp(-(((y - 104 + x * 0.7 - wrinkle * 12) / 7) ** 2)) * 0.5;
  const streak = rise(0.6, 0.95, noise(x * 0.09, y * 0.3 + 40)) * 0.05;
  const gloss = (band + second) * 0.3 * light + streak * light;
  const lip = rise(0.9, 0.2, edge) * 0.16;
  const color: Color = [186, 128, 74];
  for (let i = 0; i < 3; i++) {
    const under = blend(out[i], color[i] * light * 1.05, 0.42) * (1 - lip);
    out[i] = blend(out[i], blend(under, 255, gloss), cover);
  }
}

/** Prints this way up, and handle with care, in one ink that hasn't taken evenly. */
function stamp(
  work: Work,
  { canvas, left, top }: Piece,
  scale: number,
  half: number
) {
  const sheet = document.createElement("canvas");
  sheet.width = canvas.width;
  sheet.height = canvas.height;
  const ink = sheet.getContext("2d");
  const onto = canvas.getContext("2d");
  if (!ink || !onto) return;
  ink.setTransform(scale * BACK, 0, 0, scale * BACK, -left, -top);
  const corner = project(half - 84, -WALL_HEIGHT + 24, 1);
  ink.translate(corner.x / BACK, corner.y / BACK);
  ink.fillStyle = PRINT;
  for (const x of [0, 19]) {
    ink.beginPath();
    ink.moveTo(x, 0);
    ink.lineTo(x + 7.5, 10.5);
    ink.lineTo(x + 2.7, 10.5);
    ink.lineTo(x + 2.7, 28);
    ink.lineTo(x - 2.7, 28);
    ink.lineTo(x - 2.7, 10.5);
    ink.lineTo(x - 7.5, 10.5);
    ink.fill();
  }
  ink.fillRect(-8, 32, 35, 2.8);
  // a glass
  ink.translate(49, 0);
  ink.beginPath();
  ink.moveTo(-8, 0);
  ink.lineTo(8, 0);
  ink.bezierCurveTo(8, 11, 6, 17, 1.5, 19);
  ink.lineTo(1.5, 30.5);
  ink.quadraticCurveTo(7, 31.5, 7, 34.8);
  ink.lineTo(-7, 34.8);
  ink.quadraticCurveTo(-7, 31.5, -1.5, 30.5);
  ink.lineTo(-1.5, 19);
  ink.bezierCurveTo(-6, 17, -8, 11, -8, 0);
  ink.fill();

  // the plate skips where the board dips between flutes, and in specks all over
  const x0 = Math.floor((corner.x - 14) * scale - left);
  const y0 = Math.floor((corner.y - 4) * scale - top);
  const bare = paint(work, 90 * scale, 44 * scale, (x, y, out) => {
    const u = x / scale;
    const v = y / scale;
    const speck = noise(u * 1.5, v * 1.5 + 200);
    const patch = noise(u * 0.16 + 30, v * 0.16);
    const line = 0.5 + 0.5 * Math.sin((u / 8.5) * Math.PI * 2);
    out[3] =
      255 *
      clamp(
        rise(0.8, 1, speck + patch * 0.28) * 0.8 + line * 0.14 + patch * 0.22,
        0,
        1
      );
  });
  // once the board and the skips are painted
  work.push(() => {
    ink.setTransform(1, 0, 0, 1, 0, 0);
    ink.globalCompositeOperation = "destination-out";
    ink.drawImage(bare, x0, y0);
    onto.globalAlpha = 0.72;
    onto.drawImage(sheet, 0, 0);
    onto.globalAlpha = 1;
  });
}

/** The inside of a side wall, from its cut front edge to the back and from the rim down. */
function bakeFace(work: Work, scale: number, half: number, side: number) {
  const wide = half * SHRINK * 2;
  return paint(work, wide * scale, WALL_HEIGHT * scale, (x, y, out) => {
    const depth = x / scale / wide;
    const down = y / scale;
    const lit = litOnSide(half, side, down, depth);
    const shut =
      1 -
      0.34 * Math.exp((depth - 1) * 5) -
      0.36 * Math.exp((down - WALL_HEIGHT) / 24) -
      0.12 * rise(0, WALL_HEIGHT, down);
    const rim = Math.exp(-((down - 1.4) ** 2) / 2) * 0.14;
    board(
      (0.32 + lit) * shut,
      kraft(down + side * 60, depth * 44 + 80) + rim,
      out
    );
  });
}

// drawing it

/** Moves a context so one unit is one unit of the world, with the middle of the floor at 0. */
export type Lay = (
  ctx: Ctx,
  a?: number,
  b?: number,
  c?: number,
  d?: number,
  x?: number,
  y?: number
) => void;

const put = (ctx: Ctx, lay: Lay, { scale }: StageSet, part: Piece) => {
  lay(ctx, 1 / scale, 0, 0, 1 / scale);
  ctx.drawImage(part.canvas, part.left, part.top);
};

const tint = (dark: Color, lit: Color, light: number) =>
  `rgb(${dark.map((part, i) => Math.round(blend(part, lit[i], light))).join(" ")})`;

export function trace(ctx: Ctx, points: readonly Spot[]) {
  ctx.beginPath();
  points.forEach(({ x, y }, i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
}

/**
 * Drapes a texture over a strip of board that may be bent: each row is a point on its near side
 * and one on its far side, from where the texture's top row goes to where its last does.
 */
function drape(
  ctx: Ctx,
  lay: Lay,
  texture: HTMLCanvasElement,
  rows: readonly (readonly [Spot, Spot])[]
) {
  ctx.save();
  lay(ctx);
  trace(ctx, [
    ...rows.map(([near]) => near),
    ...rows.map(([, far]) => far).reverse(),
  ]);
  ctx.clip();
  const { width, height } = texture;
  const tall = height / (rows.length - 1);
  for (let i = 0; i + 1 < rows.length; i++) {
    const [near, far] = rows[i];
    const [nextNear, nextFar] = rows[i + 1];
    lay(
      ctx,
      (far.x - near.x + nextFar.x - nextNear.x) / 2 / width,
      (far.y - near.y + nextFar.y - nextNear.y) / 2 / width,
      (nextNear.x - near.x) / tall,
      (nextNear.y - near.y) / tall,
      near.x,
      near.y
    );
    // each runs on under the next, so no gap shows where they meet
    const more = i + 2 < rows.length ? 1.5 : 0;
    const top = Math.floor(i * tall);
    const take = Math.min(height - top, Math.ceil(tall + more));
    ctx.drawImage(
      texture,
      0,
      top,
      width,
      take,
      -1,
      top - i * tall,
      width + 2,
      take
    );
  }
  ctx.restore();
}

const ROWS = 9;
const HEIGHTS = Array.from(
  { length: ROWS },
  (_, i) => (1 - i / (ROWS - 1)) * WALL_HEIGHT
);

/** A spot in the box itself, before it's placed in view. */
interface Place extends Spot {
  z: number;
}

export const view = ({ x, y, z }: Place) => project(x, y, z);

/** How far a wall has slid from its place. The back of it has further to go than the front. */
const slid = (wall: Wall, z: number) => wall.slip * (1 + 0.4 * z);

/** A point on a wall: `out` through its thickness, `along` up it, bent where it's been hit. */
export function onWall(
  half: number,
  wall: Wall,
  out: number,
  along: number,
  z: number
): Place {
  // the corner at the back holds it straight there
  const dent =
    (wall.dent * 9 + wall.shiver * 60) *
    Math.exp(-(((along - 80) / 50) ** 2)) *
    Math.max(0, 1 - wall.angle / 1.5) *
    ((1 - z) / 2);
  const o = out + dent;
  const sin = Math.sin(wall.angle);
  const cos = Math.cos(wall.angle);
  return {
    x:
      wall.side *
      (half + WALL_THICKNESS + slid(wall, z) + o * cos + along * sin),
    y: o * sin - along * cos,
    z,
  };
}

const LEFT = 0;
const RIGHT = 1;

/** Noise with corners in it, 0 to 1, as torn paper has. */
function ragged(at: number, seed: number) {
  const from = Math.floor(at);
  return blend(noise(from, seed), noise(from + 1, seed), at - from);
}

/**
 * How far in from the corner the back panel tears, at a height. The box tears along this line and no
 * other: what's inside it stays with the back, and the ragged strip outside it stays on the wall. So
 * the two always fit each other again.
 */
export function tearAt(side: number, along: number) {
  const i = (1 - along / WALL_HEIGHT) * 74;
  const seed = side * 30 + 40;
  // big bites with small ones out of them, and a fringe of fibers
  return Math.max(
    1.4,
    ragged(i * 0.16, seed) * 16 +
      ragged(i * 0.55, seed + 3) * 8 +
      ragged(i * 1.9, seed + 6) * 2.4 -
      5
  );
}

const TEAR = Array.from({ length: 75 }, (_, i) => (1 - i / 74) * WALL_HEIGHT);

/** The two sides of the tear at a height: where the back panel has it, and where the wall does. */
function sidesOfTear(half: number, wall: Wall, along: number, more = 0) {
  const from = tearAt(wall.side, along);
  return {
    back: { x: wall.side * (half - from - more), y: -along, z: 1 },
    wall: onWall(half, wall, -WALL_THICKNESS - from + more, along, 1),
  };
}

/** The backdrop, the box's shadow, and the inside of the box as far as its front edge. */
export function drawSet(
  ctx: Ctx,
  lay: Lay,
  set: StageSet,
  blot: HTMLCanvasElement,
  world: World
) {
  const { half } = set;
  const [left, right] = world.walls;
  put(ctx, lay, set, set.shadow);
  // the long shadow shortens as the wall that throws it goes down
  ctx.globalAlpha = Math.max(0, Math.cos(right.angle));
  put(ctx, lay, set, set.cast);
  for (const wall of world.walls) {
    if (!wall.torn) continue;
    const { side } = wall;
    const angle = Math.max(0, wall.angle);
    // under a wall that's falling, and then lying, on the table
    const reach = Math.sin(angle) * WALL_HEIGHT + 20;
    lay(
      ctx,
      (reach * 1.5) / BLOT,
      0,
      0,
      (52 + angle * 6) / BLOT,
      side * (half + WALL_THICKNESS + wall.slip + reach / 2),
      5
    );
    ctx.globalAlpha = Math.min(1, angle * 1.4) * 0.6;
    ctx.drawImage(blot, -BLOT / 2, -BLOT / 2);
    // and the floor runs on as far as the fold it tore from
    ctx.globalAlpha = 1;
    lay(ctx);
    ctx.fillStyle = "#7d5335";
    trace(ctx, [
      project(side * (half - 1), 0, 1),
      project(side * (half + WALL_THICKNESS), 0, 1),
      project(side * (half + WALL_THICKNESS), 0, -1),
      project(side * (half - 1), 0, -1),
    ]);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (!left.torn && !right.torn) put(ctx, lay, set, set.back);
  else {
    ctx.save();
    lay(ctx);
    // the flap along the top stays with the back, however far the corner under it has gone
    trace(ctx, [
      ...edgeOfBack(half, left),
      { x: -half * FRONT - 1, y: BACK_FLOOR },
      { x: -half * FRONT - 1, y: FRONT_FLOOR + 1 },
      { x: half * FRONT + 1, y: FRONT_FLOOR + 1 },
      { x: half * FRONT + 1, y: BACK_FLOOR },
      ...edgeOfBack(half, right).reverse(),
    ]);
    ctx.clip();
    put(ctx, lay, set, set.back);
    ctx.restore();
    for (const wall of world.walls) {
      if (wall.torn) drawFringe(ctx, lay, set, wall);
    }
  }
  for (const wall of world.walls) {
    drawWallInside(ctx, lay, set, wall);
    for (const strip of wall.strips)
      drawStrip(ctx, lay, set, wall, strip, false);
  }
}

/** Where the back panel ends on one side, from the top down. */
function edgeOfBack(half: number, wall: Wall): Spot[] {
  const above = [-WALL_HEIGHT - 40, -WALL_HEIGHT].map((y) =>
    project(wall.side * (half + 1), y, 1)
  );
  if (!wall.torn) return [...above, project(wall.side * (half + 1), 0, 1)];
  return [
    ...above,
    ...TEAR.map((along) => view(sidesOfTear(half, wall, along).back)),
  ];
}

/** The ragged strip of the back panel that a wall takes with it, and the torn edges either side. */
function drawFringe(ctx: Ctx, lay: Lay, set: StageSet, wall: Wall) {
  const { half, scale, back } = set;
  const { side } = wall;
  const pairs = TEAR.map((along) => sidesOfTear(half, wall, along));
  ctx.save();
  lay(ctx);
  trace(ctx, [
    ...pairs.map((pair) => view(pair.wall)),
    view(onWall(half, wall, -WALL_THICKNESS + 1, 0, 1)),
    view(onWall(half, wall, -WALL_THICKNESS + 1, WALL_HEIGHT, 1)),
  ]);
  ctx.clip();
  // the same picture as the rest of the panel, turned about the foot of the wall
  const cos = Math.cos(wall.angle);
  const sin = Math.sin(wall.angle) * side;
  const foot = project(side * (half + WALL_THICKNESS), 0, 1);
  lay(
    ctx,
    cos / scale,
    sin / scale,
    -sin / scale,
    cos / scale,
    foot.x - foot.x * cos + foot.y * sin + side * slid(wall, 1) * BACK,
    foot.y - foot.x * sin - foot.y * cos
  );
  ctx.drawImage(back.canvas, back.left, back.top);
  lay(ctx);
  const lean = clamp(wall.angle / (Math.PI / 2), 0, 1);
  ctx.fillStyle = `rgba(222, 172, 120, ${lean * 0.3})`;
  ctx.fill();
  ctx.restore();

  // the pale insides of the paper show along both edges, less so once they're back together
  lay(ctx);
  const seen = Math.max(1, Math.round(wall.torn * (TEAR.length - 1)));
  const run = TEAR.slice(0, seen + 1);
  const opening = pairs.map(({ back: a, wall: b }) =>
    clamp(Math.hypot(a.x - b.x, a.y - b.y) / 5, 0, 1)
  );
  const band = (at: "back" | "wall", wide: number) => {
    const rough = run.map((along) => view(sidesOfTear(half, wall, along)[at]));
    const inner = run.map((along, i) =>
      view(
        sidesOfTear(
          half,
          wall,
          along,
          (0.3 + opening[i] * wide) * (0.5 + noise(i * 1.3, side + 77))
        )[at]
      )
    );
    ctx.fillStyle = tint(TORN_SHADE, TORN, side < 0 ? 0.45 + lean * 0.4 : 0.85);
    trace(ctx, [...rough, ...inner.reverse()]);
    ctx.fill();
    ctx.strokeStyle = "rgba(60, 34, 22, 0.42)";
    ctx.lineWidth = 0.6;
    trace(ctx, inner);
    ctx.stroke();
  };
  band("wall", 1.7);
  band("back", 2.9);
}

/** The flap that hangs off the rim, the inside face of the wall, and the top of it. */
function drawWallInside(ctx: Ctx, lay: Lay, set: StageSet, wall: Wall) {
  const which = wall.side < 0 ? LEFT : RIGHT;
  const point = (out: number, along: number, z: number) =>
    view(onWall(set.half, wall, out, along, z));

  // the flap folds back flat as the wall goes down
  const lean = wall.angle / (Math.PI / 2);
  const bend = (1.12 + wall.flap * 0.9) * (1 - lean) + 0.06;
  const ahead = Math.sin(bend);
  const up = Math.cos(bend);
  const along = (far: number, thick: number, z: number) =>
    point(
      -2 + ahead * far + up * thick,
      WALL_HEIGHT + up * far - ahead * thick,
      z
    );
  const shade = clamp(0.1 + wall.flap * 0.3, 0, 0.5);
  drape(ctx, lay, set.flaps[which], [
    [along(0, 0, -1), along(0, 0, 1)],
    [along(SIDE_FLAP, 0, -0.97), along(SIDE_FLAP, 0, 0.97)],
  ]);
  if (shade > 0.12) {
    lay(ctx);
    ctx.fillStyle = `rgba(58, 34, 23, ${shade})`;
    trace(ctx, [
      along(0, 0, -1),
      along(0, 0, 1),
      along(SIDE_FLAP, 0, 0.97),
      along(SIDE_FLAP, 0, -0.97),
    ]);
    ctx.fill();
  }

  drape(ctx, lay, set.lips[which], [
    [along(0, 0, -1), along(0, LIP, -1)],
    [along(SIDE_FLAP, 0, -0.97), along(SIDE_FLAP, LIP, -0.97)],
  ]);

  drape(
    ctx,
    lay,
    set.faces[which],
    HEIGHTS.map((h) => [
      point(-WALL_THICKNESS, h, -1),
      point(-WALL_THICKNESS, h, 1),
    ])
  );
  lay(ctx);
  // a wall on its back faces the lamp
  if (wall.angle > 0) {
    ctx.fillStyle = `rgba(222, 172, 120, ${(which === LEFT ? 0.5 : 0.24) * lean})`;
    trace(ctx, [
      point(-WALL_THICKNESS, 0, -1),
      point(-WALL_THICKNESS, WALL_HEIGHT, -1),
      point(-WALL_THICKNESS, WALL_HEIGHT, 1),
      point(-WALL_THICKNESS, 0, 1),
    ]);
    ctx.fill();
  }
  // creases where it has buckled, open where the paper has split. Closed again they're a pale line
  CRACKS.forEach((height, i) => {
    const open = wall.cracks[i];
    const scar = wall.scars[i];
    if (scar < 0.02) return;
    const seed = i * 5 + (which ? 60 : 0);
    const end = blend(-1, [0.95, 0.3, 0.7, -0.1, 0.5][i], scar);
    const drift = (noise(seed, 90) - 0.5) * 34;
    const line = (down: number) =>
      Array.from({ length: 12 }, (_, k) => {
        const t = k / 11;
        const zig = (ragged(k * 0.75, seed) - 0.5) * 15;
        return point(
          -WALL_THICKNESS,
          height + zig + drift * t + down * (1 - t),
          blend(-1, end, t)
        );
      });
    ctx.fillStyle = `rgba(226, 186, 138, ${0.42 + open * 0.4})`;
    trace(ctx, [...line(0.7 + open * 2.6), ...line(-open * 0.6).reverse()]);
    ctx.fill();
    ctx.fillStyle = `rgba(38, 20, 13, ${0.3 + open * 0.55})`;
    trace(ctx, [...line(open * 1.4), ...line(-0.35 - open * 0.9).reverse()]);
    ctx.fill();
    // a tongue of the paper hangs off the worst of it, and lies flat again as it shuts
    if (i % 2 === 0 || open < 0.02) return;
    const t = 0.2 + noise(seed, 12) * 0.14;
    const zig = (ragged(t * 11 * 0.75, seed) - 0.5) * 15;
    const from = height + zig + drift * t;
    const hang = (6 + noise(3, seed) * 5) * open;
    const middle = blend(-1, end, t);
    const tongue = (long: number, out: number) =>
      Array.from({ length: 9 }, (_, k) => {
        const u = k / 8;
        const low =
          Math.sin(u * Math.PI) ** 0.6 * (0.7 + noise(k * 1.7, seed) * 0.5);
        return point(
          -WALL_THICKNESS - out * low,
          from - hang * long * low,
          middle + (u - 0.5) * 0.42 + low * 0.07
        );
      });
    const light = blend(which === LEFT ? 0.3 : 0.9, 1, lean);
    ctx.fillStyle = "rgba(38, 20, 13, 0.3)";
    trace(ctx, tongue(1.35, 0));
    ctx.fill();
    ctx.fillStyle = tint(TORN_SHADE, TORN, light);
    trace(ctx, tongue(1, 3 * open));
    ctx.fill();
    ctx.fillStyle = tint(KRAFT_SHADE, KRAFT_LIT, light * 0.84);
    trace(ctx, tongue(0.8, 3 * open));
    ctx.fill();
  });

  // the rim, folded over: rounded, and worn pale
  const [a, b, c, d] = [
    point(-WALL_THICKNESS, WALL_HEIGHT, -1),
    point(-WALL_THICKNESS, WALL_HEIGHT, 1),
    point(-1, WALL_HEIGHT, 1),
    point(-1, WALL_HEIGHT, -1),
  ];
  ctx.fillStyle = which === LEFT ? "#d9ab74" : "#cd9c67";
  trace(ctx, [a, b, c, d]);
  ctx.fill();
}

/** The cut edges, which are nearer to us than anyone in the box. */
export function drawFront(ctx: Ctx, lay: Lay, set: StageSet, world: World) {
  for (const wall of world.walls) {
    const which = wall.side < 0 ? LEFT : RIGHT;
    const point = (out: number, along: number) =>
      view(onWall(set.half, wall, out, along, -1));
    drape(
      ctx,
      lay,
      set.edges[which],
      HEIGHTS.map((h) => [point(-WALL_THICKNESS, h), point(0, h)])
    );
    lay(ctx);
    drawCracks(ctx, wall, point);
    for (const strip of wall.strips)
      drawStrip(ctx, lay, set, wall, strip, true);
  }
  put(ctx, lay, set, set.bottom);
}

/** Splits through the cut edge, one more with every blow, the paper furred along them. */
function drawCracks(
  ctx: Ctx,
  wall: Wall,
  point: (out: number, along: number) => Spot
) {
  CRACKS.forEach((height, i) => {
    const open = wall.cracks[i];
    const scar = wall.scars[i];
    if (scar < 0.02) return;
    const wide = 0.25 + open * (1.1 + wall.strain * 2.2);
    const across = WALL_THICKNESS * scar + 0.8;
    const upper: Spot[] = [];
    const lower: Spot[] = [];
    for (let k = 0; k <= 9; k++) {
      const out = -WALL_THICKNESS - 0.4 + (k / 9) * across;
      const drift = (ragged(k * 0.6, i * 9 + 41) - 0.5) * 10;
      const gap = wide * (0.45 + noise(k * 1.4, i + 60)) * (1 - k / 14);
      upper.push(point(out, height + drift + gap));
      lower.push(point(out, height + drift - gap));
    }
    trace(ctx, [...upper, ...lower.reverse()]);
    ctx.fillStyle = "#2b1710";
    ctx.fill();
    ctx.strokeStyle = "#e0ba8a";
    ctx.lineWidth = 0.5 + open * 0.3;
    trace(ctx, upper);
    ctx.stroke();
  });
}
