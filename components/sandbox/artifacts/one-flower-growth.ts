/**
 * How the poppy grows: everything about its shape at any moment of its life, worked out from that
 * moment alone, so time runs backward exactly as it runs forward.
 *
 * A moment runs from 0 (bare soil) to 1 (a dry seed head). Units are arbitrary: the grown plant is
 * about 2.6 tall. x points right, y away from us and z up. The shaders do the fine work, bending
 * sheets of points into petals and leaves; this hands them the curves and numbers to do it with.
 */

type Vec3 = [number, number, number];
/** Three columns, one after the other, as WebGL takes them. */
export type Mat3 = number[];

/** How far the hump reaches, and the finest of the soil with it. */
export const SOIL_RADIUS = 1.12;

// ---- numbers

export const clamp = (x: number, low = 0, high = 1) =>
  Math.max(low, Math.min(high, x));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const radians = (degrees: number) => (degrees * Math.PI) / 180;

/** 0 before a, 1 after b, easing in between. */
export function smooth(x: number, a: number, b: number) {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
}

/** A straight line through evenly or unevenly spaced points. */
function line(x: number, xs: readonly number[], ys: readonly number[]) {
  let i = 0;
  while (i < xs.length - 2 && x > xs[i + 1]) i++;
  return lerp(ys[i], ys[i + 1], clamp((x - xs[i]) / (xs[i + 1] - xs[i])));
}

/** A smooth curve through (time, value) points that never overshoots them (Fritsch-Carlson). */
export function keys(...points: [number, number][]) {
  const n = points.length;
  const x = points.map((point) => point[0]);
  const y = points.map((point) => point[1]);
  const slope = new Array<number>(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = x[i] - x[i - 1];
    const h1 = x[i + 1] - x[i];
    const d0 = (y[i] - y[i - 1]) / h0;
    const d1 = (y[i + 1] - y[i]) / h1;
    if (d0 * d1 <= 0) continue;
    const a = 2 * h1 + h0;
    const b = h1 + 2 * h0;
    slope[i] = (a + b) / (a / d0 + b / d1);
  }
  return (t: number) => {
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i];
    const s = (t - x[i]) / h;
    const r = 1 - s;
    return (
      (1 + 2 * s) * r * r * y[i] +
      s * r * r * h * slope[i] +
      s * s * (3 - 2 * s) * y[i + 1] +
      s * s * (s - 1) * h * slope[i + 1]
    );
  };
}

/** A repeatable run of random numbers from 0 to 1. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let x = Math.imul(state ^ (state >>> 15), state | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

/** Perlin noise, matching `noise` in the shaders bit for bit, so both agree on where the soil is. */
export function noise(x: number, y: number, z: number) {
  const cx = Math.floor(x);
  const cy = Math.floor(y);
  const cz = Math.floor(z);
  const fx = x - cx;
  const fy = y - cy;
  const fz = z - cz;
  const fade = (p: number) => p * p * p * (p * (p * 6 - 15) + 10);
  const ux = fade(fx);
  const uy = fade(fy);
  const uz = fade(fz);
  let total = 0;
  for (let corner = 0; corner < 8; corner++) {
    const i = corner & 1;
    const j = (corner >> 1) & 1;
    const k = corner >> 2;
    let a = (Math.imul(cx + i, 1664525) + 1013904223) | 0;
    let b = (Math.imul(cy + j, 1664525) + 1013904223) | 0;
    let c = (Math.imul(cz + k, 1664525) + 1013904223) | 0;
    a = (a + Math.imul(b, c)) | 0;
    b = (b + Math.imul(c, a)) | 0;
    c = (c + Math.imul(a, b)) | 0;
    a ^= a >>> 16;
    b ^= b >>> 16;
    c ^= c >>> 16;
    a = (a + Math.imul(b, c)) | 0;
    b = (b + Math.imul(c, a)) | 0;
    c = (c + Math.imul(a, b)) | 0;
    const g = (v: number) => (v & 0xffff) / 32767.5 - 1;
    total +=
      (g(a) * (fx - i) + g(b) * (fy - j) + g(c) * (fz - k)) *
      (i ? ux : 1 - ux) *
      (j ? uy : 1 - uy) *
      (k ? uz : 1 - uz);
  }
  return total;
}

/** The height of the soil: a low hump under the plant, and uneven earth all round. Also in the shaders. */
export function ground(x: number, y: number) {
  return (
    0.19 * Math.exp(-(x * x + y * y)) +
    0.08 * noise(x * 0.9, y * 0.9, 3) +
    0.045 * noise(x * 4, y * 4, 2) +
    0.024 * noise(x * 10, y * 10, 5)
  );
}

// ---- turning things

/** The rotation that leans "up" toward the direction (x, y), by its length in radians. */
function tilt(x: number, y: number): Mat3 {
  const angle = Math.hypot(x, y);
  if (angle < 1e-6) return [1, 0, 0, 0, 1, 0, 0, 0, 1];
  return turn([-y / angle, x / angle, 0], angle);
}

/** A rotation about an axis of length 1. */
function turn([x, y, z]: Vec3, angle: number): Mat3 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const d = 1 - c;
  return [
    c + x * x * d, y * x * d + z * s, z * x * d - y * s,
    x * y * d - z * s, c + y * y * d, z * y * d + x * s,
    x * z * d + y * s, y * z * d - x * s, c + z * z * d,
  ]; // prettier-ignore
}

function multiply(a: Mat3, b: Mat3): Mat3 {
  const out: Mat3 = [];
  for (let c = 0; c < 3; c++) {
    for (let r = 0; r < 3; r++) {
      out.push(
        a[r] * b[c * 3] + a[r + 3] * b[c * 3 + 1] + a[r + 6] * b[c * 3 + 2]
      );
    }
  }
  return out;
}

const transpose = (m: Mat3): Mat3 => [
  m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8],
]; // prettier-ignore

const apply = (m: Mat3, [x, y, z]: Vec3): Vec3 => [
  m[0] * x + m[3] * y + m[6] * z,
  m[1] * x + m[4] * y + m[7] * z,
  m[2] * x + m[5] * y + m[8] * z,
];

const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
function unit(v: Vec3): Vec3 {
  const size = Math.hypot(...v) || 1;
  return [v[0] / size, v[1] / size, v[2] / size];
}

/** Part of the way from one rotation to another, the short way round. */
function between(a: Mat3, b: Mat3, k: number): Mat3 {
  const r = multiply(b, transpose(a));
  const angle = Math.acos(clamp((r[0] + r[4] + r[8] - 1) / 2, -1, 1));
  if (angle < 1e-5) return a;
  const axis = unit([r[5] - r[7], r[6] - r[2], r[1] - r[3]]);
  return multiply(turn(axis, angle * k), a);
}

// ---- curves handed to the shaders, a row each, in one small texture

export const CURVE_POINTS = 64;
const ROW = {
  sprout: 0,
  stem: 1,
  leaves: 2,
  petals: 17,
};
export const CURVE_ROWS = 23;

export interface LeafPose {
  row: number;
  base: Vec3;
  length: number;
  width: number;
  // how far its halves close along the midrib, and its edges beyond that
  fold: number;
  curl: number;
  roll: number;
  // how many each side; 0 for a plain blade
  lobes: number;
  age: number;
  tone: number;
  seed: number;
}

/** Something thin that starts out attached to the flower and ends up on the ground. */
export interface FallPose {
  // 0 attached, 1 landed; and how far it has settled into the shape it lies in
  fall: number;
  settle: number;
  // where its middle was, and how it was turned, while still attached
  middle: Vec3;
  here: Mat3;
  // and where, and how, now
  at: Vec3;
  frame: Mat3;
  dry: number;
  age: number;
}

export interface PetalPose extends FallPose {
  row: number;
  index: number;
  azimuth: number;
  layer: number;
  length: number;
  spread: number;
  unfold: number;
  wilt: number;
  // how much of its thickness of folds it's allowed, while it's still packed in the bud
  room: number;
}

export interface SepalPose extends FallPose {
  side: number;
  size: number;
  split: number;
  swing: Mat3;
  hairs: number;
}

export interface Pose {
  curves: Float32Array;
  // how close in the view is: 1 shows the whole plant
  zoom: number;
  // the crumbs over the seed, pushed up and then aside
  heave: number;
  part: number;
  sprout: { row: number; length: number; thickness: number };
  stem: { row: number; length: number; thickness: number; age: number };
  leaves: LeafPose[];
  // where the flower sits, and which way it faces
  tip: Vec3;
  facing: Mat3;
  petals: PetalPose[];
  sepals: SepalPose[];
  pod: { size: number; age: number; flare: number };
  stamens: { length: number; opening: number; limp: number; shed: number };
}

// ---- when everything happens

const zoomAt = keys(
  [0, 2.7], [0.06, 2.7], [0.15, 2.55], [0.3, 1.95], [0.4, 1.5], [0.5, 1.14], [0.57, 1], [1, 1]
); // prettier-ignore
const heaveAt = keys([0.015, 0], [0.05, 1], [0.075, 0.85], [0.12, 0.5], [0.3, 0.35]); // prettier-ignore

const sproutLength = keys([0.03, 0], [0.055, 0.1], [0.09, 0.24], [0.15, 0.3], [0.3, 0.3]); // prettier-ignore
const sproutHook = keys([0.045, 2.75], [0.07, 2.2], [0.1, 0.3], [0.13, 0.08], [0.3, 0.05]); // prettier-ignore
const seedLeafLength = keys(
  [0.045, 0.06], [0.085, 0.2], [0.13, 0.33], [0.2, 0.36], [0.32, 0.3], [0.42, 0]
); // prettier-ignore

const stemLength = keys(
  [0.27, 0], [0.33, 0.1], [0.4, 0.55], [0.47, 1.15], [0.54, 1.62], [0.61, 1.86], [0.7, 1.96], [1, 2]
); // prettier-ignore
const stemThickness = keys([0.3, 0.02], [0.5, 0.033], [0.7, 0.036], [0.9, 0.034], [1, 0.029]); // prettier-ignore
const stemAge = keys([0.86, 0], [0.94, 0.55], [1, 1]);
// how the flower hangs: folded right over as a bud, up and facing us in bloom, upright as a pod
const nodX = keys(
  [0.3, 0.3], [0.38, 1.7], [0.44, 2.7], [0.51, 2.6], [0.56, 1], [0.605, 0.1], [0.68, -0.2],
  [0.78, -0.3], [0.88, -0.1], [1, 0.12]
); // prettier-ignore
const nodY = keys(
  [0.3, 0], [0.44, -0.45], [0.56, -0.5], [0.64, -0.85], [0.72, -0.98], [0.79, -0.92], [0.88, -0.22],
  [1, -0.18]
); // prettier-ignore
const hookLength = keys([0.3, 0.3], [0.5, 0.42], [0.6, 0.7], [0.72, 0.9], [0.9, 1.1]); // prettier-ignore

const leafFade = keys([0.8, 0], [0.88, 0.22], [0.95, 0.72], [1, 1]);

// when each leaf starts, which way it points, how long it gets, how steeply it leaves the plant and
// how far it arches over
const ROSETTE = [
  [0.135, 200, 0.62, 30, 60],
  [0.15, 20, 0.66, 32, 62],
  [0.175, 285, 0.74, 34, 66],
  [0.195, 118, 0.84, 44, 60],
  [0.215, 338, 0.98, 42, 74],
  [0.235, 172, 1.05, 46, 78],
  [0.262, 62, 0.95, 55, 62],
  [0.285, 236, 0.92, 52, 82],
  [0.31, 305, 0.84, 60, 88],
  [0.33, 140, 0.9, 64, 80],
];
// three more up the stem: how far up, when, which way, how long
const STEM_LEAVES = [
  [0.2, 0.39, 12, 0.85],
  [0.4, 0.425, 196, 0.74],
  [0.62, 0.46, 335, 0.5],
];

const BUD_LENGTH = 0.46;
const budSize = keys([0.31, 0.1], [0.38, 0.42], [0.46, 0.8], [0.53, 1], [0.58, 1.06]); // prettier-ignore
const budHairs = keys([0.31, 0.1], [0.38, 0.5], [0.5, 1]);
// where the two halves of the bud's shell land, and which way round
const SEPAL_SPOTS = [
  [0.27, -0.36, 2.2],
  [-0.36, -0.27, 0.6],
];
const SEPAL_DROPS = [0.6, 0.614];
const SEPAL_FALL = 0.045;
// when the shell starts to split
const SPLIT = 0.562;

const petalLength = keys(
  [0.4, 0.2], [0.53, 0.4], [0.575, 0.47], [0.625, 0.72], [0.69, 0.95], [0.77, 1], [0.86, 0.94]
); // prettier-ignore
// each petal: which way it points, its layer, when it lets go, and where it lands and which way round
const PETALS = [
  [-92, 0, 0.838, -0.62, -1.02, 250],
  [28, 0, 0.815, 1.32, -0.42, 20],
  [150, 0, 0.862, -1.42, -0.1, 160],
  [-30, 1, 0.876, 0.58, -0.95, 300],
  [92, 1, 0.85, 1.12, 0.5, 40],
  [212, 1, 0.888, -0.98, -0.62, 215],
];
const PETAL_FALL = 0.05;
export const PETAL_COUNT = PETALS.length;

/** When things happen that are over in a moment, for the sound to keep to. */
export const MOMENTS = {
  /** When the sprout comes up through the soil. */
  breaksSoil: 0.048,
  /** When the seed leaves part. */
  seedLeaves: 0.095,
  /** When the split in the bud's shell first shows. */
  budSplits: SPLIT + 0.004,
  /** When each half of the shell drops, and how long it takes to reach the ground. */
  shellFalls: SEPAL_DROPS,
  shellFallLasts: SEPAL_FALL,
  /** When each petal lets go, first to last, and how long it takes to reach the ground. */
  petalsFall: PETALS.map(([, , drop]) => drop).sort((a, b) => a - b),
  petalFallLasts: PETAL_FALL,
  /** When the seeds first come loose in the pod. */
  podDries: 0.955,
};

const podSize = keys(
  [0.5, 0.3], [0.6, 0.55], [0.7, 0.72], [0.8, 0.86], [0.9, 1.3], [0.95, 1.36], [1, 1.27]
); // prettier-ignore
const podAge = keys([0.89, 0], [0.96, 0.75], [1, 1]);
const podFlare = keys([0.6, 0.85], [0.9, 1], [1, 1.12]);
const stamenLength = keys([0.5, 0.45], [0.6, 0.65], [0.68, 1], [0.85, 1], [0.92, 0.8]); // prettier-ignore

/**
 * The moment shown at a place along the slider, both from 0 to 1. The bud opening and the petals
 * falling are quick, so they get more than their share of it.
 */
export const momentAt = keys(
  [0, 0], [0.015, 0.027], [0.1, 0.13], [0.16, 0.21], [0.3, 0.36], [0.44, 0.54], [0.5, 0.583],
  [0.57, 0.62], [0.69, 0.692], [0.75, 0.77], [0.935, 0.93], [1, 1]
); // prettier-ignore

const BASE: Vec3 = [0, 0, ground(0, 0) - 0.015];

/** Works out the whole plant at a moment. The breeze is a small lean, in radians, right and away. */
export function grow(t: number, breeze: readonly [number, number]): Pose {
  const curves = new Float32Array(CURVE_POINTS * CURVE_ROWS * 4);
  const put = (row: number, i: number, x: number, y: number, z: number, w = 0) =>
    curves.set([x, y, z, w], (row * CURVE_POINTS + i) * 4); // prettier-ignore
  const last = CURVE_POINTS - 1;

  // ---- the sprout comes up bent double, then straightens

  const sprout = {
    row: ROW.sprout,
    length: sproutLength(t),
    thickness: 0.017 * (1 - smooth(t, 0.36, 0.44)),
  };
  const hook = sproutHook(t);
  let at: Vec3 = [BASE[0], BASE[1] - 0.01, BASE[2] - 0.01];
  let lean = 0;
  for (let i = 0; i <= last; i++) {
    const s = i / last;
    lean = 0.12 * s + hook * smooth(s, 0.45, 1) + breeze[0] * s * 0.6;
    const step = (i ? sprout.length : 0) / last;
    at = add(at, [Math.sin(lean) * step, 0, Math.cos(lean) * step]);
    put(ROW.sprout, i, ...at);
  }
  const sproutTip = at;
  const sproutFrame = tilt(lean, 0);

  // ---- the flower's stem

  const length = stemLength(t);
  const bendX = nodX(t);
  const bendY = nodY(t);
  const bendFrom = Math.max(0.05, 1 - hookLength(t) / Math.max(length, 0.01));
  let tip: Vec3 = BASE;
  let facing: Mat3 = tilt(0, 0);
  const path: Vec3[] = [];
  for (let i = 0; i <= last; i++) {
    const s = i / last;
    const bent = smooth(s, bendFrom, 1);
    // it never grows quite straight
    const x =
      0.16 * Math.sin(s * 3.4 + 0.4) - 0.05 + 0.05 * Math.sin(s * 9) + bendX * bent; // prettier-ignore
    const y = 0.07 * Math.sin(s * 4.2 + 1) + bendY * bent;
    const sway = s * s * Math.min(1, length);
    facing = tilt(x + breeze[0] * sway, y + breeze[1] * sway);
    const step = (i ? length : 0) / last;
    tip = add(tip, [facing[6] * step, facing[7] * step, facing[8] * step]);
    path.push(tip);
    put(ROW.stem, i, ...tip);
  }
  const stem = {
    row: ROW.stem,
    length,
    thickness: stemThickness(t),
    age: stemAge(t),
  };

  // ---- leaves

  const leaves: LeafPose[] = [];
  const addLeaf = (
    pose: Omit<LeafPose, "row" | "roll">,
    azimuth: number,
    pitch: number,
    bend: number
  ) => {
    if (pose.length < 0.004) return;
    const rng = random(pose.seed * 7919);
    const row = ROW.leaves + leaves.length;
    const swerve = 0.45 * (rng() * 2 - 1);
    const roll = 0.35 * (rng() * 2 - 1);
    // the breeze stirs each a little differently
    const stir = (breeze[0] * Math.cos(azimuth) + breeze[1] * Math.sin(azimuth)) * -0.8; // prettier-ignore
    let point: Vec3 = [0, 0, 0];
    for (let i = 0; i <= last; i++) {
      const u = i / last;
      const angle = pitch + stir * u - bend * Math.pow(u, 1.35) + 0.12 * Math.sin(u * 5 + pose.seed); // prettier-ignore
      const heading = azimuth + swerve * Math.pow(u, 1.5);
      const step = (i ? pose.length : 0) / last;
      point = add(point, [
        Math.cos(angle) * Math.cos(heading) * step,
        Math.cos(angle) * Math.sin(heading) * step,
        Math.sin(angle) * step,
      ]);
      put(row, i, ...point, heading);
    }
    leaves.push({ ...pose, row, roll });
  };

  // the two seed leaves: plain, narrow, first up and first gone
  const seedLeaf = seedLeafLength(t);
  if (t > 0.04 && seedLeaf > 0.004) {
    const out = smooth(t, 0.075, 0.13);
    [8, 188].forEach((azimuth, i) => {
      const a = radians(azimuth);
      // folded together over the hook at first, then spread
      const way = unit(
        apply(sproutFrame, [Math.cos(a) * 0.12, Math.sin(a) * 0.12, 1])
      );
      const hooked = Math.atan2(way[1], way[0]);
      const round =
        ((((a - hooked + Math.PI) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI)) - Math.PI; // prettier-ignore
      addLeaf(
        {
          base: sproutTip,
          length: seedLeaf,
          width: lerp(0.09, 0.14, out),
          fold: 0.25,
          curl: 0,
          lobes: 0,
          age: smooth(t, 0.3, 0.42) * 0.9,
          tone: 0.85,
          seed: 50 + i,
        },
        hooked + round * out,
        lerp(Math.asin(clamp(way[2], -1, 1)), radians(24), out),
        0.7 * out
      );
    });
  }

  const fade = leafFade(t);
  ROSETTE.forEach(([start, azimuth, full, pitch, bend], i) => {
    const grown = leafGrowth(t - start);
    if (grown <= 0) return;
    const spread = smooth(t, start + 0.01, start + 0.2);
    const droop = smooth(t, 0.82 + 0.01 * (i % 4), 1);
    // the oldest go first
    const age = clamp(fade * (1.35 - 0.07 * i)) + (i < 3 ? 0.12 * smooth(t, 0.6, 0.85) : 0); // prettier-ignore
    const a = radians(azimuth);
    addLeaf(
      {
        base: add(BASE, [Math.cos(a) * 0.035 * grown, Math.sin(a) * 0.035 * grown, 0]), // prettier-ignore
        length: full * grown * (1 - 0.14 * droop),
        width: lerp(0.12, 0.3, spread) * (1 - 0.35 * droop),
        fold: lerp(1.25, 0.3, spread) + 0.45 * droop,
        curl: 0.55 * droop,
        lobes: 5 + (i % 2),
        age: Math.min(1, age),
        tone: (i * 0.37) % 1,
        seed: 100 + i,
      },
      a,
      radians(lerp(80, pitch, spread) - 22 * droop),
      radians(lerp(6, bend, spread) + 34 * droop)
    );
  });

  STEM_LEAVES.forEach(([up, start, azimuth, full], i) => {
    const grown = stemLeafGrowth(t - start);
    if (grown <= 0) return;
    const spread = smooth(t, start, start + 0.16);
    const droop = smooth(t, 0.86, 1);
    const along = up * last;
    const from = path[Math.floor(along)];
    const to = path[Math.floor(along) + 1];
    const k = along % 1;
    addLeaf(
      {
        base: [lerp(from[0], to[0], k), lerp(from[1], to[1], k), lerp(from[2], to[2], k)], // prettier-ignore
        length: full * grown * (1 - 0.16 * droop),
        width: lerp(0.12, 0.34, spread) * (1 - 0.4 * droop),
        fold: lerp(1.2, 0.35, spread) + 0.4 * droop,
        curl: 0.6 * droop,
        lobes: 4,
        age: clamp(fade * (0.95 - 0.12 * i)),
        tone: 0.3 + 0.2 * i,
        seed: 200 + i,
      },
      radians(azimuth),
      radians(lerp(82, 48, spread) - 40 * droop),
      radians(lerp(5, 72, spread) + 30 * droop)
    );
  });

  // ---- the bud's shell, in two halves

  const sepals: SepalPose[] = [];
  if (t > 0.31) {
    const split = smooth(t, SPLIT, SPLIT + 0.05);
    const size = budSize(t);
    for (const side of [0, 1]) {
      const middle = (side ? 0 : Math.PI) + 0.9;
      const swing = turn(
        [-Math.sin(middle), Math.cos(middle), 0],
        split * 1.5 * (0.92 + 0.12 * side)
      );
      const drop = SEPAL_DROPS[side];
      const fall = clamp((t - drop) / SEPAL_FALL);
      const dry = smooth(t, drop + 0.01, drop + 0.1);
      const [x, y, heading] = SEPAL_SPOTS[side];
      const out: Vec3 = [Math.cos(middle), Math.sin(middle), 0];
      const center = apply(swing, [
        out[0] * 0.08 * size,
        out[1] * 0.08 * size,
        BUD_LENGTH * 0.5 * size,
      ]);
      sepals.push({
        side,
        size,
        split,
        swing,
        hairs: budHairs(t),
        ...drift(
          fall,
          add(tip, apply(facing, center)),
          frameOf(
            apply(facing, apply(swing, [0, 0, 1])),
            apply(facing, [-out[1], out[0], 0])
          ),
          [x, y, ground(x, y) + 0.06],
          multiply(tilt(0.05, 0.1), turn([0, 0, 1], heading)),
          60 + side
        ),
        dry,
        age: dry,
      });
    }
  }

  // ---- petals

  const petals: PetalPose[] = [];
  // hidden until the shell splits
  if (t > SPLIT) {
    PETALS.forEach(([degrees, layer, drop, x, y, heading], index) => {
      const rng = random(300 + index);
      const late = rng() * 0.012 + 0.008 * layer;
      const own = lerp(0.95, 1.06, rng()) * (1 - 0.06 * layer);
      const tipped = rng() * 12 - 6;
      const size = petalLength(t) * own;
      const unfold = smooth(t, 0.575 + late, 0.7 + late);
      const wilt = smooth(t, 0.765 + late, drop + 0.02);
      const row = ROW.petals + index;

      // its profile, from base to tip: how far out and up it has got, and the angle it leans out at
      let outward = 0;
      let height = 0;
      const spots: Vec3[] = [];
      for (let i = 0; i <= last; i++) {
        const r = i / last;
        // the tip is the last to open
        const lag = clamp(unfold * 1.3 - 0.3 * r);
        const shut = radians(67 * (1 - 2 * Math.min(1, r * 1.02)) - 6 * layer * (1 - r)); // prettier-ignore
        // it opens by way of a cup, rather than uncurling straight from the bud
        const cup = radians(tipped * 0.6 + line(r, PROFILE_AT, CUP) - 7 * layer); // prettier-ignore
        const open =
          radians(tipped + line(r, PROFILE_AT, OPEN) - 13 * layer) +
          // and it goes on relaxing for as long as it's out
          radians(13) * smooth(t, 0.69, 0.79) * r;
        const limp = radians(line(r, LIMP_AT, LIMP) + tipped * 1.5 - 14 * layer); // prettier-ignore
        const alive = lerp(
          lerp(shut, cup, smooth(lag, 0, 0.42)),
          open,
          smooth(lag, 0.22, 1)
        );
        const angle = lerp(alive, limp, wilt * (0.35 + 0.65 * r));
        const step = (i ? size : 0) / last;
        outward += Math.sin(angle) * step;
        height += Math.cos(angle) * step;
        put(row, i, outward, height, angle);
        spots.push([outward + 0.035, 0, height]);
      }

      const azimuth = radians(degrees);
      const place = ([rho, , z]: Vec3): Vec3 =>
        apply(facing, [rho * Math.cos(azimuth), rho * Math.sin(azimuth), z]);
      const root = place(spots[0]);
      const end = place(spots[Math.round(last * 0.95)]);
      const fall = clamp((t - drop) / PETAL_FALL);
      const dry = smooth(t, drop + 0.02, Math.min(1, drop + 0.14));
      const slopeX = (ground(x + 0.2, y) - ground(x - 0.2, y)) / 0.4;
      const slopeY = (ground(x, y + 0.2) - ground(x, y - 0.2)) / 0.4;
      petals.push({
        row,
        index,
        azimuth,
        layer,
        length: size,
        spread: lerp(1.35, 1.2, unfold) * (1 - 0.3 * wilt),
        unfold,
        wilt,
        room: lerp(0.45, 1, smooth(t, 0.565, 0.62)),
        ...drift(
          fall,
          add(tip, place(spots[Math.round(last * 0.55)])),
          frameOf(
            [end[0] - root[0], end[1] - root[1], end[2] - root[2]],
            apply(facing, [-Math.sin(azimuth), Math.cos(azimuth), 0])
          ),
          [x, y, ground(x, y) + 0.075],
          multiply(tilt(-slopeX, -slopeY), turn([0, 0, 1], radians(heading))),
          40 + index
        ),
        dry,
        age: lerp(0.3 * wilt, 0.4, fall) + (fall > 0 ? 0.55 * dry : 0),
      });
    });
  }

  return {
    curves,
    zoom: zoomAt(t),
    heave: heaveAt(t),
    part: smooth(t, 0.035, 0.09),
    sprout,
    stem,
    leaves,
    tip,
    facing,
    petals,
    sepals,
    pod: { size: t > 0.5 ? podSize(t) : 0, age: podAge(t), flare: podFlare(t) },
    stamens: {
      length: t > 0.56 ? stamenLength(t) : 0,
      opening: smooth(t, 0.59, 0.69),
      limp: smooth(t, 0.79, 0.9),
      shed: smooth(t, 0.84, 0.93),
    },
  };
}

const leafGrowth = keys([0, 0], [0.04, 0.27], [0.1, 0.74], [0.2, 1]);
const stemLeafGrowth = keys([0, 0], [0.06, 0.4], [0.17, 1]);

// the angles, in degrees from straight up, a petal leans out at along its length: as a cup, open,
// and limp
const PROFILE_AT = [0, 0.12, 0.4, 0.75, 1];
const CUP = [82, 52, 14, -4, 6];
const OPEN = [70, 48, 50, 63, 82];
const LIMP_AT = [0, 0.2, 0.5, 1];
const LIMP = [80, 82, 108, 142];

/** The frame of something thin: along it, across it, and out of its face. */
function frameOf(along: Vec3, across: Vec3): Mat3 {
  const x = unit(along);
  const slant = across[0] * x[0] + across[1] * x[1] + across[2] * x[2];
  const y = unit([
    across[0] - x[0] * slant,
    across[1] - x[1] * slant,
    across[2] - x[2] * slant,
  ]);
  return [...x, ...y, ...cross(x, y)];
}

/** Where something is on its way down, rocking from side to side as thin things do. */
function drift(
  fall: number,
  middle: Vec3,
  here: Mat3,
  spot: Vec3,
  there: Mat3,
  seed: number
): Omit<FallPose, "dry" | "age"> {
  if (fall <= 0) {
    return { fall: 0, settle: 0, middle, here, at: middle, frame: here };
  }
  const rng = random(seed);
  const eased = smooth(fall, 0, 1);
  const aloft = Math.sin(Math.PI * fall);
  const rock = Math.sin(fall * Math.PI * 2.6 + seed) * 0.55 * aloft;
  const axis = unit([rng() - 0.5, rng() - 0.5, rng() - 0.5]);
  return {
    fall,
    settle: smooth(fall, 0.05, 0.75),
    middle,
    here,
    at: [
      lerp(middle[0], spot[0], eased) + ((rng() - 0.5) * 0.5 + rock * 0.5) * aloft, // prettier-ignore
      lerp(middle[1], spot[1], eased) + (rng() - 0.5) * 0.5 * aloft,
      lerp(middle[2], spot[2], Math.pow(fall, 1.5)),
    ],
    frame: multiply(turn(axis, rock * 1.5), between(here, there, eased)),
  };
}
