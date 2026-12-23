/**
 * The physics under Breakout: figures as twelve joints held together by bones, moved in small
 * fixed steps. Each step moves every joint freely, then repeatedly nudges them back to where the
 * bones, the joint limits, the box and the other figures allow (position-based dynamics). Speeds
 * are read back from how far things really moved, which is what keeps a deep heap from exploding.
 *
 * One unit is about a pixel on a desktop stage. y points down as on a canvas, and the floor is 0.
 * Nothing here touches the DOM, so it also runs headless.
 */

export const STEP = 1 / 120;
export const GRAVITY = 950;
export const WALL_HEIGHT = 185;
export const WALL_THICKNESS = 12;

// joints; A is the limb drawn behind the body, B the one in front
export const HEAD = 0;
export const NECK = 1;
export const CHEST = 2;
export const HIP = 3;
export const ELBOW_A = 4;
export const HAND_A = 5;
export const ELBOW_B = 6;
export const HAND_B = 7;
export const KNEE_A = 8;
export const FOOT_A = 9;
export const KNEE_B = 10;
export const FOOT_B = 11;
export const JOINTS = 12;

export const NECK_LENGTH = 14;
export const SPINE = 12.5;
export const ARM = 13;
export const LEG = 16;

const RADIUS = [10.5, 6, 6.5, 6, 4, 4.4, 4, 4.4, 4.2, 4.2, 4.2, 4.2];
const LIGHTNESS = [0.8, 0.6, 0.5, 0.45, 1.5, 1.9, 1.5, 1.9, 1.1, 1.4, 1.1, 1.4];

const BONES: readonly (readonly [number, number, number])[] = [
  [NECK, ELBOW_A, ARM],
  [ELBOW_A, HAND_A, ARM],
  [NECK, ELBOW_B, ARM],
  [ELBOW_B, HAND_B, ARM],
  [HIP, KNEE_A, LEG],
  [KNEE_A, FOOT_A, LEG],
  [HIP, KNEE_B, LEG],
  [KNEE_B, FOOT_B, LEG],
  [CHEST, HIP, SPINE],
  [NECK, CHEST, SPINE],
  [HEAD, NECK, NECK_LENGTH],
];

// the closest two joints can fold together: necks and spines barely bend, limbs almost shut
const FOLDS: readonly (readonly [number, number, number])[] = [
  [HEAD, CHEST, 22.5],
  [HEAD, HIP, 31],
  [NECK, HIP, 21.5],
  [NECK, HAND_A, 8],
  [NECK, HAND_B, 8],
  [HIP, FOOT_A, 11],
  [HIP, FOOT_B, 11],
  [CHEST, KNEE_A, 13],
  [CHEST, KNEE_B, 13],
];

interface Pairs {
  a: Uint8Array;
  b: Uint8Array;
  length: Float64Array;
  // how much of a correction each end takes: the lighter one moves more
  shareA: Float64Array;
  shareB: Float64Array;
}

function flatten(list: typeof BONES): Pairs {
  const total = ([a, b]: (typeof BONES)[number]) => LIGHTNESS[a] + LIGHTNESS[b];
  return {
    a: Uint8Array.from(list, ([a]) => a),
    b: Uint8Array.from(list, ([, b]) => b),
    length: Float64Array.from(list, ([, , length]) => length),
    shareA: Float64Array.from(list, (pair) => LIGHTNESS[pair[0]] / total(pair)),
    shareB: Float64Array.from(list, (pair) => LIGHTNESS[pair[1]] / total(pair)),
  };
}

const BONE_PAIRS = flatten(BONES);
const FOLD_PAIRS = flatten(FOLDS);

const ITERATIONS = 8;
const TOP_SPEED = 900;
// overlaps are eased apart by at most this much a step, so figures that end up inside each other
// swell apart rather than burst
const EASE_APART = 0.35;
const BODY_GRIP = 0.45;
const FLOOR_GRIP = 0.7;
const WALL_GRIP = 0.3;

export interface Body {
  x: Float64Array;
  y: Float64Array;
  // where each joint was at the start of the step
  ox: Float64Array;
  oy: Float64Array;
  vx: Float64Array;
  vy: Float64Array;
  size: number;
  // which way it faces, so knees and elbows only bend the right way
  facing: number;
  // a solid body piles up with other solid ones. One on its feet isn't: it walks past the rest, a
  // step nearer or further from us, and only feels bodies that come flying (hot)
  solid: boolean;
  hot: boolean;
  limp: boolean;
  // held up by its own legs: 0 falls freely, 1 doesn't fall at all
  lift: number;
  // on its way over the rim, so the walls let it through
  overWall: boolean;
  // the hardest knock it took this step, in units a second, and whether something is under it
  hit: number;
  hitFrom: number;
  propped: boolean;
  // the hardest it struck the floor this step
  thud: number;
}

export interface Wall {
  side: -1 | 1;
  // how far it leans out from upright, in radians: at a quarter turn it's flat on the ground
  angle: number;
  spin: number;
  damage: number;
  state: "up" | "falling" | "down" | "raising";
  // a wobble that dies away, for show
  shiver: number;
  shiverSpeed: number;
  // the flap on the rim, which gives under whoever's on it
  flap: number;
  flapSpeed: number;
  // what shows, each easing toward what's happened: how far it has given way and is bent, from 0 to 1,
  // and how far its foot has slid out of its place
  strain: number;
  dent: number;
  slip: number;
  // how far down from the rim it has torn away from the back. That never mends, it's only taped over
  torn: number;
  // how wide each crack stands open, and how plain a mark it has left
  cracks: number[];
  scars: number[];
  strips: Strip[];
  // how often it's been put back, how many seconds into doing so it is, and how many goes it's had at
  // lifting whoever's lying on it
  repairs: number;
  clock: number;
  tries: number;
}

/** A strip of tape, from the back of the box round the corner and along a side wall. */
export interface Strip {
  // how high up the wall, how much it rises on its way, and how far along the back it starts
  at: number;
  tilt: number;
  back: number;
  // whether it goes on round the front edge
  over: boolean;
  seed: number;
  // which repair it's from
  round: number;
  // how much of it has been pulled out, and how much of that rubbed flat, from 0 to 1
  pulled: number;
  pressed: number;
  // how far the gap can open before it breaks, whether it has, and how far the ends have drawn back
  limit: number;
  snapped: boolean;
  snap: number;
}

export function radiusOf(joint: number) {
  return RADIUS[joint];
}

export function createBody(size: number, facing: number): Body {
  const joints = () => new Float64Array(JOINTS);
  return {
    x: joints(),
    y: joints(),
    ox: joints(),
    oy: joints(),
    vx: joints(),
    vy: joints(),
    size,
    facing,
    solid: true,
    hot: true,
    limp: true,
    lift: 0,
    overWall: false,
    hit: 0,
    hitFrom: 0,
    propped: false,
    thud: 0,
  };
}

/** Moves every body one step on. `half` is half the width inside the box. */
export function stepBodies(
  bodies: readonly Body[],
  walls: readonly Wall[],
  half: number
) {
  for (const body of bodies) {
    const { x, y, ox, oy, vx, vy } = body;
    body.hit = 0;
    body.thud = 0;
    body.propped = false;
    const pull = GRAVITY * (1 - body.lift) * STEP;
    for (let i = 0; i < JOINTS; i++) {
      vy[i] += pull;
      const speed = Math.hypot(vx[i], vy[i]);
      if (speed > TOP_SPEED) {
        vx[i] *= TOP_SPEED / speed;
        vy[i] *= TOP_SPEED / speed;
      }
      ox[i] = x[i];
      oy[i] = y[i];
      x[i] += vx[i] * STEP;
      y[i] += vy[i] * STEP;
    }
  }

  const contacts = findContacts(bodies);
  for (let round = 0; round < ITERATIONS; round++) {
    for (let c = 0; c < contacts; c++) solveContact(bodies, c);
    for (const body of bodies) {
      solveJoints(body);
      solveBox(body, walls, half);
    }
  }

  for (const body of bodies) {
    const { x, y, ox, oy, vx, vy } = body;
    for (let i = 0; i < JOINTS; i++) {
      const falling = vy[i];
      vx[i] = (x[i] - ox[i]) / STEP;
      vy[i] = (y[i] - oy[i]) / STEP;
      const onFloor = y[i] > -RADIUS[i] * body.size - 0.05;
      if (onFloor && falling > body.thud) body.thud = falling;
      // a little bounce, for anything that lands hard and has no legs under it
      if (body.limp && onFloor && falling > 90 && vy[i] > -falling * 0.3) {
        vy[i] = -falling * 0.3;
      }
    }
  }
}

// contacts found this step, kept in flat lists that are reused so nothing is allocated per step
const MOST = 6000;
const contactA = new Int32Array(MOST);
const contactB = new Int32Array(MOST);
const contactReach = new Float64Array(MOST);

const CELL = 24;
const COLUMNS = 80;
const ROWS = 34;
const cellFirst = new Int32Array(COLUMNS * ROWS);
let cellNext = new Int32Array(1024);

function cellOf(x: number, y: number) {
  const column = Math.max(
    0,
    Math.min(COLUMNS - 1, Math.floor(x / CELL) + COLUMNS / 2)
  );
  const row = Math.max(0, Math.min(ROWS - 1, Math.floor(-y / CELL) + 1));
  return row * COLUMNS + column;
}

/**
 * Lists the pairs of joints near enough to touch, by sorting them into a grid first. A joint is
 * numbered by its body and its place in it. Joints are close enough together on every limb that
 * two limbs can't slip through each other between them.
 */
function findContacts(bodies: readonly Body[]) {
  const anyHot = bodies.some((body) => body.hot);
  const total = bodies.length * JOINTS;
  if (cellNext.length < total) cellNext = new Int32Array(total * 2);
  cellFirst.fill(-1);
  let count = 0;

  for (let b = 0; b < bodies.length; b++) {
    const body = bodies[b];
    if (!body.solid && !anyHot) continue;
    for (let i = 0; i < JOINTS; i++) {
      const id = b * JOINTS + i;
      const cell = cellOf(body.x[i], body.y[i]);
      const row = Math.floor(cell / COLUMNS);
      const column = cell % COLUMNS;
      for (
        let r = Math.max(0, row - 1);
        r <= Math.min(ROWS - 1, row + 1);
        r++
      ) {
        for (
          let c = Math.max(0, column - 1);
          c <= Math.min(COLUMNS - 1, column + 1);
          c++
        ) {
          let other = cellFirst[r * COLUMNS + c];
          while (other !== -1) {
            const o = Math.floor(other / JOINTS);
            if (o !== b && count < MOST) {
              count = addContact(bodies, id, other, count);
            }
            other = cellNext[other];
          }
        }
      }
      cellNext[id] = cellFirst[cell];
      cellFirst[cell] = id;
    }
  }
  return count;
}

function addContact(
  bodies: readonly Body[],
  idA: number,
  idB: number,
  count: number
) {
  const a = bodies[Math.floor(idA / JOINTS)];
  const b = bodies[Math.floor(idB / JOINTS)];
  if (!(a.solid && b.solid) && !(a.hot && a.solid) && !(b.hot && b.solid)) {
    return count;
  }
  const i = idA % JOINTS;
  const j = idB % JOINTS;
  const reach = RADIUS[i] * a.size + RADIUS[j] * b.size;
  const dx = a.x[i] - b.x[j];
  const dy = a.y[i] - b.y[j];
  if (dx * dx + dy * dy > (reach + 2) * (reach + 2)) return count;
  const before = Math.hypot(a.ox[i] - b.ox[j], a.oy[i] - b.oy[j]);
  contactA[count] = idA;
  contactB[count] = idB;
  contactReach[count] = Math.min(reach, before + EASE_APART);

  // how hard they meet, for knocking over whoever's standing there. Only something flying counts:
  // being jostled by a neighbor who's getting up doesn't
  if (before > reach * 0.6) {
    const apart = Math.max(before, 0.01);
    const nx = (a.ox[i] - b.ox[j]) / apart;
    const ny = (a.oy[i] - b.oy[j]) / apart;
    const closing = (b.vx[j] - a.vx[i]) * nx + (b.vy[j] - a.vy[i]) * ny;
    if (b.hot && closing > a.hit) {
      a.hit = closing;
      a.hitFrom = -Math.sign(nx);
    }
    if (a.hot && closing > b.hit) {
      b.hit = closing;
      b.hitFrom = Math.sign(nx);
    }
  }
  return count + 1;
}

function solveContact(bodies: readonly Body[], c: number) {
  const a = bodies[Math.floor(contactA[c] / JOINTS)];
  const b = bodies[Math.floor(contactB[c] / JOINTS)];
  const i = contactA[c] % JOINTS;
  const j = contactB[c] % JOINTS;
  let nx = a.x[i] - b.x[j];
  let ny = a.y[i] - b.y[j];
  let apart = Math.hypot(nx, ny);
  const short = contactReach[c] - apart;
  if (short <= 0) return;
  if (apart < 0.001) {
    // exactly on top of each other: any direction will do, as long as it's always the same
    nx = 0;
    ny = contactA[c] > contactB[c] ? -1 : 1;
    apart = 1;
  }
  nx /= apart;
  ny /= apart;
  if (ny < -0.4) a.propped = true;
  if (ny > 0.4) b.propped = true;
  const wa = LIGHTNESS[i];
  const wb = LIGHTNESS[j];
  const push = short / (wa + wb);
  a.x[i] += nx * push * wa;
  a.y[i] += ny * push * wa;
  b.x[j] -= nx * push * wb;
  b.y[j] -= ny * push * wb;

  // friction: undo what slid sideways, up to a share of how hard they press
  const slide =
    (a.x[i] - a.ox[i] - b.x[j] + b.ox[j]) * -ny +
    (a.y[i] - a.oy[i] - b.y[j] + b.oy[j]) * nx;
  const grip = BODY_GRIP * short;
  const hold = Math.max(-grip, Math.min(grip, slide)) / (wa + wb);
  a.x[i] -= -ny * hold * wa;
  a.y[i] -= nx * hold * wa;
  b.x[j] += -ny * hold * wb;
  b.y[j] += nx * hold * wb;
}

/**
 * Pulls or pushes pairs of joints to their distance. This is most of the work there is, so it reads
 * from flat lists rather than pairs. Folds only ever push apart.
 */
function solvePairs(body: Body, pairs: Pairs, onlyApart: boolean) {
  const { x, y, size } = body;
  const { a, b, length, shareA, shareB } = pairs;
  for (let i = 0; i < a.length; i++) {
    const from = a[i];
    const to = b[i];
    const dx = x[to] - x[from];
    const dy = y[to] - y[from];
    const goal = length[i] * size;
    const squared = dx * dx + dy * dy;
    if (onlyApart && squared >= goal * goal) continue;
    const distance = Math.sqrt(squared) || 0.001;
    const off = (distance - goal) / distance;
    const moveA = off * shareA[i];
    const moveB = off * shareB[i];
    x[from] += dx * moveA;
    y[from] += dy * moveA;
    x[to] -= dx * moveB;
    y[to] -= dy * moveB;
  }
}

function solveJoints(body: Body) {
  solvePairs(body, FOLD_PAIRS, true);
  if (body.limp) {
    bendOneWay(body, HIP, KNEE_A, FOOT_A, 1);
    bendOneWay(body, HIP, KNEE_B, FOOT_B, 1);
    bendOneWay(body, NECK, ELBOW_A, HAND_A, -1);
    bendOneWay(body, NECK, ELBOW_B, HAND_B, -1);
  }
  solvePairs(body, BONE_PAIRS, false);
}

/** Eases a knee or elbow that's bent backward toward straight. */
function bendOneWay(
  body: Body,
  top: number,
  joint: number,
  end: number,
  way: number
) {
  const { x, y } = body;
  const ex = x[end] - x[top];
  const ey = y[end] - y[top];
  const length = Math.hypot(ex, ey) || 0.001;
  const side =
    ((ey * (x[joint] - x[top]) - ex * (y[joint] - y[top])) / length) *
    body.facing *
    way;
  if (side >= 0) return;
  const fix = side * 0.15 * body.facing * way;
  x[joint] -= (ey / length) * fix;
  y[joint] += (ex / length) * fix;
  x[top] += (ey / length) * fix * 0.3;
  y[top] -= (ex / length) * fix * 0.3;
  x[end] += (ey / length) * fix * 0.7;
  y[end] -= (ex / length) * fix * 0.7;
}

function solveBox(body: Body, walls: readonly Wall[], half: number) {
  const { x, y, ox } = body;
  if (!body.overWall) {
    for (const wall of walls) {
      const hinge = wall.side * (half + WALL_THICKNESS + wall.slip);
      const near = (x[HIP] - hinge) * wall.side;
      // an upright wall is only in reach of whoever's beside it
      const reach = wall.angle < 0.3 ? 110 : WALL_HEIGHT + 90;
      if (near < -90 || near > reach) continue;
      solveWall(body, wall, hinge);
    }
  }
  for (let i = 0; i < JOINTS; i++) {
    const deep = y[i] + RADIUS[i] * body.size;
    if (deep <= 0) continue;
    y[i] -= deep;
    body.propped = true;
    const slide = x[i] - ox[i];
    const grip = FLOOR_GRIP * Math.max(deep, 0.01);
    x[i] -= Math.max(-grip, Math.min(grip, slide));
  }
}

/** Moves a joint to a point given in a wall's own terms. */
function place(
  body: Body,
  i: number,
  hinge: number,
  wall: Wall,
  out: number,
  along: number
) {
  const sin = Math.sin(wall.angle);
  const cos = Math.cos(wall.angle);
  body.x[i] = hinge + wall.side * (out * cos + along * sin);
  body.y[i] = out * sin - along * cos;
}

/**
 * Keeps a body out of a wall, upright or leaning. It's worked out in the wall's own terms: `out`
 * runs through its thickness from the inside (-12) to the outside (0), `along` runs up it.
 */
function solveWall(body: Body, wall: Wall, hinge: number) {
  const { x, y, ox, oy, size } = body;
  const sin = Math.sin(wall.angle);
  const cos = Math.cos(wall.angle);
  const { side } = wall;

  for (let i = 0; i < JOINTS; i++) {
    const r = RADIUS[i] * size;
    const q = (x[i] - hinge) * side;
    const out = q * cos + y[i] * sin;
    const along = q * sin - y[i] * cos;
    if (out < -WALL_THICKNESS - r || out > r) continue;
    if (along < -r || along > WALL_HEIGHT + r) continue;
    if (wall.angle > 1 && along > 0 && along < WALL_HEIGHT) {
      // nearly flat, there's only floor under it, so everyone goes on top
      place(body, i, hinge, wall, -WALL_THICKNESS - r, along);
      body.propped = true;
      continue;
    }
    const nearOut = Math.max(-WALL_THICKNESS, Math.min(0, out));
    const nearAlong = Math.max(0, Math.min(WALL_HEIGHT, along));
    const dOut = out - nearOut;
    const dAlong = along - nearAlong;
    const distance = Math.hypot(dOut, dAlong);
    if (distance >= r) continue;
    const was = (ox[i] - hinge) * side * cos + oy[i] * sin;
    if (distance > 0.001) {
      const push = r - distance;
      // friction, sliding along the face
      const slide = along - ((ox[i] - hinge) * side * sin - oy[i] * cos);
      const grip = WALL_GRIP * push;
      place(
        body,
        i,
        hinge,
        wall,
        out + (dOut / distance) * push,
        along +
          (dAlong / distance) * push -
          Math.max(-grip, Math.min(grip, slide))
      );
    } else if (along > WALL_HEIGHT - 4) {
      place(body, i, hinge, wall, out, WALL_HEIGHT + r);
    } else {
      // right inside it: back out the side it came in by
      place(
        body,
        i,
        hinge,
        wall,
        was < -WALL_THICKNESS / 2 ? -WALL_THICKNESS - r : r,
        along
      );
    }
    if (dAlong > 0 || wall.angle > 1) body.propped = true;
  }

  // a limb lying across the rim rests on it, where its joints alone would let it sink through
  const top = -WALL_HEIGHT * cos;
  if (y[HIP] > top + 75 && y[HEAD] > top + 45) return;
  for (const [a, b] of BONES) {
    const outA = (x[a] - hinge) * side * cos + y[a] * sin;
    const outB = (x[b] - hinge) * side * cos + y[b] * sin;
    if (
      (outA < -WALL_THICKNESS / 2 && outB < -WALL_THICKNESS / 2) ||
      (outA > -WALL_THICKNESS / 2 && outB > -WALL_THICKNESS / 2)
    ) {
      continue;
    }
    const t = (-WALL_THICKNESS / 2 - outA) / (outB - outA);
    const alongA = (x[a] - hinge) * side * sin - y[a] * cos;
    const alongB = (x[b] - hinge) * side * sin - y[b] * cos;
    const short = WALL_HEIGHT + 4 * size - (alongA + (alongB - alongA) * t);
    if (short <= 0) continue;
    body.propped = true;
    const wa = LIGHTNESS[a] * (1 - t);
    const wb = LIGHTNESS[b] * t;
    const push = Math.min(short, 2) / (wa * (1 - t) + wb * t + 0.001);
    place(body, a, hinge, wall, outA, alongA + push * wa);
    place(body, b, hinge, wall, outB, alongB + push * wb);
  }
}
