/**
 * The materials Breakout is made of: wood, striking compound, cardboard and paper. Each is worked
 * out pixel by pixel at the screen's own density rather than loaded, so it's as sharp as the screen
 * is, and all of it is lit by the same lamp.
 */

export type Color = readonly [number, number, number];
/** Red, green, blue and opacity, 0 to 255. */
export type Texel = [number, number, number, number];

// toward the lamp: up and to the left, and a good way in front. y points down, and z at us
const LAMP = { x: -0.5, y: -0.66, z: 0.56 };

const LATTICE = 256;
const lattice = (() => {
  const values = new Float32Array(LATTICE * LATTICE);
  let state = 91;
  for (let i = 0; i < values.length; i++) {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    values[i] = state / 4294967296;
  }
  return values;
})();

/** Smooth noise, 0 to 1, with a new value about every unit. */
export function noise(x: number, y: number) {
  const left = Math.floor(x);
  const top = Math.floor(y);
  const u = x - left;
  const v = y - top;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  const column = left & (LATTICE - 1);
  const next = (column + 1) & (LATTICE - 1);
  const row = (top & (LATTICE - 1)) * LATTICE;
  const below = ((top + 1) & (LATTICE - 1)) * LATTICE;
  const upper =
    lattice[row + column] + (lattice[row + next] - lattice[row + column]) * a;
  const lower =
    lattice[below + column] +
    (lattice[below + next] - lattice[below + column]) * a;
  return upper + (lower - upper) * b;
}

export const rise = (low: number, high: number, value: number) => {
  const t = Math.max(0, Math.min(1, (value - low) / (high - low)));
  return t * t * (3 - 2 * t);
};
export const blend = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * Painting that's still to be done, in pieces of a few milliseconds at most. There's half a second or
 * more of it for a big screen, so it's spread over many frames rather than holding one up.
 */
export type Work = (() => void)[];

// how many pixels to paint in one go
const BAND = 12000;

/**
 * Makes a canvas and adds the painting of it, pixel by pixel, to `work`. `color` is given the middle
 * of each pixel, and writes its color to `out`.
 */
export function paint(
  work: Work,
  width: number,
  height: number,
  color: (x: number, y: number, out: Texel) => void
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.ceil(width));
  canvas.height = Math.max(1, Math.ceil(height));
  paintInto(work, canvas, 0, 0, canvas.width, canvas.height, color);
  return canvas;
}

/** As `paint`, for one part of a canvas that's shared. */
function paintInto(
  work: Work,
  canvas: HTMLCanvasElement,
  left: number,
  top: number,
  width: number,
  height: number,
  color: (x: number, y: number, out: Texel) => void
) {
  const rows = Math.max(1, Math.floor(BAND / width));
  for (let from = 0; from < height; from += rows) {
    const count = Math.min(rows, height - from);
    work.push(() => paintBand(canvas, left, top, width, from, count, color));
  }
}

/**
 * Every pixel is nudged by less than a level at random, which keeps slow gradients from showing as
 * bands.
 */
function paintBand(
  canvas: HTMLCanvasElement,
  left: number,
  top: number,
  width: number,
  from: number,
  count: number,
  color: (x: number, y: number, out: Texel) => void
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const image = ctx.createImageData(width, count);
  const { data } = image;
  const out: Texel = [0, 0, 0, 255];
  let state = 7 + from * 7919;
  for (let y = 0, i = 0; y < count; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      out[3] = 255;
      color(x + 0.5, from + y + 0.5, out);
      state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
      const nudge = state / 4294967296 - 0.5;
      data[i] = out[0] + nudge;
      data[i + 1] = out[1] + nudge;
      data[i + 2] = out[2] + nudge;
      data[i + 3] = out[3] < 255 ? out[3] + nudge : 255;
    }
  }
  ctx.putImageData(image, left, top + from);
}

// cardboard

const FLUTE = 17;

/**
 * How light brown paper is at a spot, around 1: cloudy, full of fibers, flecked with bark, and
 * with the ridges of the wave inside just showing through across `x`.
 */
export function kraft(x: number, y: number) {
  const cloud =
    noise(x * 0.03 + 9, y * 0.026) + noise(x * 0.11, y * 0.09 + 31) - 1;
  // fibers settle every which way, so the grain is bent by slower noise until it has no weave
  const bentX = x + noise(x * 0.09 + 7, y * 0.09) * 9;
  const bentY = y + noise(x * 0.08, y * 0.08 + 50) * 9;
  const fiber =
    noise(bentX * 0.55 + bentY * 0.35, bentY * 1.7 - bentX * 1.05) +
    noise(bentX * 0.4 - bentY * 0.5 + 90, bentY * 1.2 + bentX * 1.35) -
    1;
  const tooth = noise(x * 2.3 + 70, y * 2.3) - 0.5;
  const ridge = Math.sin((x / FLUTE) * Math.PI * 2);
  const fleck = noise(
    bentX * 0.5 + bentY * 0.3 + 130,
    bentY * 1.3 - bentX * 0.8 + 17
  );
  let tone = 1 + cloud * 0.055 + fiber * 0.045 + tooth * 0.04 + ridge * 0.014;
  if (fleck > 0.91) tone -= (fleck - 0.91) * 2.6;
  else if (fleck < 0.07) tone += (0.07 - fleck) * 1.5;
  return tone;
}

const LINER: Color = [214, 172, 122];
const WAVE: Color = [196, 150, 101];
const HOLLOW: Color = [62, 38, 25];

/**
 * The cut edge of corrugated board: two flat sheets with a wave of paper glued between them, and
 * the dark of the tunnels behind. `along` runs down the cut and `across` through the thickness.
 */
export function corrugation(
  along: number,
  across: number,
  thickness: number,
  light: number,
  out: Texel
) {
  const far = across > thickness / 2;
  const sheet = 1.45 + (noise(along * 0.8, far ? 3 : 8) - 0.5) * 0.45;
  const edge = Math.min(across, thickness - across);
  const swell = thickness / 2 - sheet - 0.35;
  const turn =
    (along / FLUTE) * Math.PI * 2 + (noise(along * 0.16, 21) - 0.5) * 1.1;
  const within = across - thickness / 2 - Math.sin(turn) * swell;
  const slope = ((swell * Math.PI * 2) / FLUTE) * Math.cos(turn);
  const away = Math.abs(within) / Math.sqrt(1 + slope * slope);
  const paper = 0.62 + (noise(along * 1.1, across * 1.1 + 60) - 0.5) * 0.3;
  const isPaper = Math.max(
    1 - rise(sheet - 0.22, sheet + 0.22, edge),
    1 - rise(paper - 0.25, paper + 0.25, away)
  );
  // the tunnels catch some light a little way in, more on the side away from the lamp
  const glow = rise(3.4, 0, away) * (within > 0 ? 0.42 : 0.2);
  const tooth = 0.9 + noise(along * 3.1, across * 3.1) * 0.2;
  for (let i = 0; i < 3; i++) {
    const hollow = blend(HOLLOW[i], WAVE[i] * 0.72, glow);
    const cut = (edge < sheet ? LINER[i] : WAVE[i]) * tooth;
    out[i] = blend(hollow, cut, isPaper) * light;
  }
}

// the matchstick people, as sprites

// sprites are finer than the screen, since they're always drawn at a slant
const FINE = 1.5;
const TURNS = 20;
const GRAINS = 4;

interface Stick {
  // joint to joint, how far it runs on past each, and the width of one of its sides
  length: number;
  over: number;
  side: number;
  light: number;
}
const STICKS = {
  arm: { length: 13, over: 1.4, side: 3.1, light: 1 },
  leg: { length: 16, over: 1.8, side: 3.5, light: 1 },
  body: { length: 25, over: 1.8, side: 4, light: 1 },
  farArm: { length: 13, over: 1.4, side: 3.1, light: 0.74 },
  farLeg: { length: 16, over: 1.8, side: 3.5, light: 0.74 },
} satisfies Record<string, Stick>;
export type StickKind = keyof typeof STICKS;

const ASPEN: readonly Color[] = [
  [243, 217, 172],
  [236, 204, 153],
  [247, 226, 188],
  [230, 199, 155],
];
const WOOD_SHADE: Color = [126, 80, 52];
// how far each is rolled about its length, which sets how wide its two faces look
const ROLLS = [0.62, 0.95, 0.5, 0.8];

/** How much a surface facing this way is lit, from about 0.4 to 1.1. */
const litBy = (x: number, y: number, z: number) =>
  0.42 + 0.7 * Math.max(0, x * LAMP.x + y * LAMP.y + z * LAMP.z);

/**
 * A square stick seen a little edge-on, so two of its faces show. `along` and `across` are from
 * its start and its middle line, and `soft` is about half a pixel.
 */
function wood(
  along: number,
  across: number,
  { length, side, light }: Omit<Stick, "over">,
  grain: number,
  angle: number,
  soft: number,
  out: Texel
) {
  const roll = ROLLS[grain];
  const near = side * Math.cos(roll);
  const width = near + side * Math.sin(roll);
  const seed = grain * 37 + length;
  const rough = (noise(along * 0.7 + seed, across > 0 ? 5 : 11) - 0.5) * 0.3;
  const edge = width / 2 + rough - Math.abs(across);
  // the ends are snapped off rather than sawn
  const chew = (row: number) => (noise(across * 1.7 + seed, row) - 0.5) * 0.8;
  const slant = across * (grain % 2 ? 0.16 : -0.12);
  const end = Math.min(
    along + chew(31) + slant,
    length - along + chew(47) + slant
  );
  const cover = rise(-soft, soft, edge) * rise(-soft, soft, end);
  out[3] = 255 * cover;
  if (cover <= 0) return;

  const ridge = -width / 2 + near;
  const upper = across < ridge;
  // both faces lean toward us, one to either side of the stick
  const tilt = upper ? -Math.sin(roll) : Math.cos(roll);
  const facing = upper ? Math.cos(roll) : Math.sin(roll);
  const lit =
    litBy(-Math.sin(angle) * tilt, Math.cos(angle) * tilt, facing) * light;

  const streak = noise(along * 0.13 + seed, across * 2.6 + (upper ? 0 : 90));
  const fine = noise(along * 0.5 + seed, across * 6.5 + 33);
  const ring = rise(0.74, 0.86, streak) * 0.13;
  // worn pale along the corner, and darker where the end grain drinks the light
  const corner = Math.max(0, 1 - Math.abs(across - ridge) / 0.45) * 0.09;
  const cut = rise(1.4, 0.1, end) * 0.22;
  const tone =
    1 + (streak - 0.5) * 0.13 + (fine - 0.5) * 0.12 - ring + corner - cut;
  const shine = Math.max(0, Math.min(1, (lit - 0.34) / 0.62));
  for (let i = 0; i < 3; i++) {
    out[i] = blend(WOOD_SHADE[i], ASPEN[grain][i], shine) * tone;
  }
}

export const DIPS = ["red", "brick", "tipped", "slate", "burnt"] as const;
type Dip = (typeof DIPS)[number];

const COMPOUND: Record<Dip, { lit: Color; shade: Color }> = {
  red: { lit: [221, 62, 40], shade: [104, 19, 20] },
  brick: { lit: [203, 47, 38], shade: [92, 16, 20] },
  tipped: { lit: [221, 62, 40], shade: [104, 19, 20] },
  slate: { lit: [92, 138, 134], shade: [25, 48, 52] },
  burnt: { lit: [84, 78, 76], shade: [19, 16, 17] },
};
const TIP = { lit: [240, 222, 196], shade: [140, 104, 84] } as const;

// half the head's width, and how far it reaches above and below its middle
export const HEAD_WIDE = 7.7;
const HEAD_UP = 11;
const HEAD_DOWN = 11.6;
const HEAD_BOX = { left: 12, up: 14, width: 24, height: 32 };

/** How wide the bulb is at a height: fullest above the middle, drawn in where it was dipped. */
function bulb(y: number) {
  const t = (y + HEAD_UP) / (HEAD_UP + HEAD_DOWN);
  if (t <= 0 || t >= 1) return 0;
  return HEAD_WIDE * Math.sin(Math.PI * t ** 0.86) ** 0.52;
}

const NECK_STICK = { length: 11.5, side: 3.7, light: 1 };

/** The end of a match: a stub of the stick, with the compound dried on it in a lump. */
function matchHead(
  x: number,
  y: number,
  dip: Dip,
  angle: number,
  soft: number,
  out: Texel
) {
  const seed = DIPS.indexOf(dip) * 29;
  const burnt = dip === "burnt";
  const quarter = angle + Math.PI / 2;
  wood(y - 5, -x, NECK_STICK, burnt ? 3 : 0, quarter, soft, out);
  // singed down the neck, or stained where the compound soaked in
  const [from, to, stain] = burnt
    ? [17, 8, [44, 31, 27]]
    : [13.5, 10.5, COMPOUND[dip].shade.map((value) => value * 1.4)];
  const soaked =
    rise(from, to, y + (noise(x * 1.1, 77) - 0.5) * (burnt ? 5 : 2)) *
    (burnt ? 1 : 0.55);
  for (let i = 0; i < 3; i++) out[i] = blend(out[i], stain[i], soaked);

  const lump = (noise(x * 0.24 + seed, y * 0.24 + 7) - 0.5) * 1.5;
  const foot = y > 6 ? (noise(x * 0.8 + seed, 3) - 0.5) * 2 : 0;
  const wide = bulb(y + foot);
  if (wide <= 0) return;
  const reach = wide + lump * Math.min(1, wide / 5);
  const cover = rise(-soft, soft, reach - Math.abs(x));
  if (cover <= 0) return;

  // which way the surface faces there, turned with the head
  const slope = (bulb(y + 0.4) - bulb(y - 0.4)) / 0.8;
  const round = Math.max(-1, Math.min(1, x / reach));
  const bump =
    (noise(x * 2.9 + seed, y * 2.9) -
      noise(x * 2.9 + seed + 0.7, y * 2.9 + 0.7)) *
      0.2 +
    (noise(x * 0.5 + seed, y * 0.5 + 60) - 0.5) * 0.22;
  const nx = round + bump;
  const ny = Math.max(-3, Math.min(3, -slope)) + bump;
  const nz = Math.sqrt(Math.max(0, 1 - round * round)) + 0.12;
  const size = Math.hypot(nx, ny, nz);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const faceX = (nx * cos - ny * sin) / size;
  const faceY = (nx * sin + ny * cos) / size;
  const faceZ = nz / size;
  const direct = Math.max(0, faceX * LAMP.x + faceY * LAMP.y + faceZ * LAMP.z);
  // a dry sheen, and a little light coming back up off the cardboard
  const sheen = Math.max(0, faceX * -0.29 + faceY * -0.38 + faceZ * 0.88);
  const gloss = sheen ** 18 * 0.17;
  const bounce = Math.max(0, faceX * 0.5 + faceY * 0.7) * 0.16;
  const grit = noise(x * 3.4 + seed, y * 3.4) - 0.5;
  const powder = noise(x * 5.5 + 13, y * 5.5 + seed) - 0.5;

  const { lit, shade } =
    dip === "tipped" && y + lump * 1.6 < -5.2 ? TIP : COMPOUND[dip];
  const light = Math.min(1.15, 0.14 + direct * 1.02 + bounce);
  let tone = 1 + grit * 0.15 + powder * 0.2;
  if (burnt) {
    // crazed, with ash caught in it
    const craze = Math.abs(noise(x * 0.55 + 3, y * 0.55 + 90) - 0.5);
    if (craze < 0.035) tone -= 0.45;
    tone += rise(0.7, 0.85, noise(x * 0.9 + 51, y * 0.9)) * 0.5;
  }
  const rest = (out[3] / 255) * (1 - cover);
  const all = cover + rest;
  for (let i = 0; i < 3; i++) {
    const color =
      blend(shade[i], lit[i], light) * tone + gloss * 255 * (0.8 + grit);
    out[i] = (color * cover + out[i] * rest) / all;
  }
  out[3] = 255 * all;
}

export interface Sprites {
  canvas: HTMLCanvasElement;
  // sprite pixels to a unit
  scale: number;
}

const PAD = 2;
const STICK_TALL = 10;
const KINDS = Object.keys(STICKS) as StickKind[];
// where each kind's sprites start across the sheet, and how wide each is
const ROOMS = {} as Record<StickKind, { left: number; wide: number }>;
let sheetWidth = 0;
for (const kind of KINDS) {
  const { length, over } = STICKS[kind];
  const wide = length + over * 2 + PAD * 2;
  ROOMS[kind] = { left: sheetWidth, wide };
  sheetWidth += wide * GRAINS;
}

/**
 * Makes every sprite the people are put together from: each stick and each head, once for each
 * way it can be turned to the lamp, so the light stays where it is as they tumble.
 */
export function bakeSprites(work: Work, density: number): Sprites {
  const scale = density * FINE;
  const canvas = document.createElement("canvas");
  const headTop = STICK_TALL * TURNS;
  canvas.width = Math.ceil(
    Math.max(sheetWidth, HEAD_BOX.width * TURNS) * scale
  );
  canvas.height = Math.ceil((headTop + HEAD_BOX.height * DIPS.length) * scale);
  const soft = 0.6 / scale;

  for (let turn = 0; turn < TURNS; turn++) {
    const angle = (turn / TURNS) * Math.PI * 2;
    for (const kind of KINDS) {
      const { length, over, side, light } = STICKS[kind];
      const { left, wide } = ROOMS[kind];
      const stick = { length: length + over * 2, side, light };
      for (let grain = 0; grain < GRAINS; grain++) {
        paintInto(
          work,
          canvas,
          Math.round((left + grain * wide) * scale),
          Math.round(turn * STICK_TALL * scale),
          Math.floor(wide * scale),
          Math.floor(STICK_TALL * scale),
          (x, y, out) => {
            const along = x / scale - PAD;
            const across = y / scale - STICK_TALL / 2;
            wood(along, across, stick, grain, angle, soft, out);
          }
        );
      }
    }
    DIPS.forEach((dip, i) => {
      paintInto(
        work,
        canvas,
        Math.round(turn * HEAD_BOX.width * scale),
        Math.round((headTop + i * HEAD_BOX.height) * scale),
        Math.floor(HEAD_BOX.width * scale),
        Math.floor(HEAD_BOX.height * scale),
        (x, y, out) => {
          const across = x / scale - HEAD_BOX.left;
          const down = y / scale - HEAD_BOX.up;
          matchHead(across, down, dip, angle, soft, out);
        }
      );
    });
  }
  return { canvas, scale };
}

const turnOf = (angle: number) =>
  ((Math.round((angle / (Math.PI * 2)) * TURNS) % TURNS) + TURNS) % TURNS;

/** Draws a stick from the origin along x, on a context that's already turned to `angle`. */
export function drawStick(
  ctx: CanvasRenderingContext2D,
  { canvas, scale }: Sprites,
  kind: StickKind,
  grain: number,
  angle: number,
  length: number
) {
  const { left, wide } = ROOMS[kind];
  const stick = STICKS[kind];
  const stretch = (length + stick.over * 2) / (stick.length + stick.over * 2);
  const width = Math.floor(wide * scale);
  const height = Math.floor(STICK_TALL * scale);
  ctx.drawImage(
    canvas,
    Math.round((left + grain * wide) * scale),
    Math.round(turnOf(angle) * STICK_TALL * scale),
    width,
    height,
    -stick.over - PAD * stretch,
    -STICK_TALL / 2,
    (width / scale) * stretch,
    height / scale
  );
}

/** Draws a head around the origin, on a context that's already turned to `angle`. */
export function drawHead(
  ctx: CanvasRenderingContext2D,
  { canvas, scale }: Sprites,
  dip: number,
  angle: number
) {
  const width = Math.floor(HEAD_BOX.width * scale);
  const height = Math.floor(HEAD_BOX.height * scale);
  ctx.drawImage(
    canvas,
    Math.round(turnOf(angle) * HEAD_BOX.width * scale),
    Math.round((STICK_TALL * TURNS + dip * HEAD_BOX.height) * scale),
    width,
    height,
    -HEAD_BOX.left,
    -HEAD_BOX.up,
    width / scale,
    height / scale
  );
}

export const BLOT = 64;

/** A round, soft spot of one color, to be stretched into shadows, dust and smoke. */
export const bakeBlot = (work: Work, [red, green, blue]: Color) =>
  paint(work, BLOT, BLOT, (x, y, out) => {
    const away = Math.hypot(x - BLOT / 2, y - BLOT / 2) / (BLOT / 2);
    out[0] = red;
    out[1] = green;
    out[2] = blue;
    out[3] = away < 1 ? 255 * (1 - rise(0, 1, away)) : 0;
  });
