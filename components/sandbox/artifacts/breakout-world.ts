import {
  aloneScript,
  coverScript,
  getUpScript,
  planNext,
  stillScript,
  type Plan,
  type StillPose,
} from "@/components/sandbox/artifacts/breakout-behavior";
import {
  clamp,
  createFigure,
  drive,
  flail,
  goLimp,
  poseFigure,
  resetGoal,
  STANDING_HIP,
  takeHold,
  type Figure,
  type Spot,
} from "@/components/sandbox/artifacts/breakout-figure";
import {
  CHEST,
  HEAD,
  HIP,
  JOINTS,
  NECK,
  radiusOf,
  STEP,
  stepBodies,
  WALL_HEIGHT,
  WALL_THICKNESS,
  type Wall,
} from "@/components/sandbox/artifacts/breakout-physics";
import {
  createWall,
  skid,
  standsBy,
  startRepair,
  stepMarks,
  stepRepair,
  swingFlap,
} from "@/components/sandbox/artifacts/breakout-repair";
import {
  makeNoise,
  speak,
  type SoundEvent,
} from "@/components/sandbox/artifacts/breakout-sound-events";

/** Everything in the scene, and how it moves on by one step. It never touches the DOM. */

export interface Bit extends Spot {
  vx: number;
  vy: number;
  size: number;
  life: number;
  lasts: number;
  kind: "dust" | "scrap" | "spark" | "smoke";
}

export interface World {
  random: () => number;
  time: number;
  // half the width inside the box, half the width that's in view, and the top of the view
  half: number;
  edge: number;
  top: number;
  figures: Figure[];
  walls: [Wall, Wall];
  bits: Bit[];
  shake: number;
  pointer: Spot & { over: boolean };
  plan: Plan | null;
  // seconds since the last figure was added by hand, and until a plan may start
  quiet: number;
  rest: number;
  // seconds the box has been too empty, and seconds a wall has been open
  lonely: number;
  open: number;
  // figures waiting to be dropped in, and when
  due: number[];
  // the top of whoever's lying around, in columns, for others to step up onto
  heights: Float64Array;
  nextId: number;
  // what's made a noise since whoever's listening last emptied this
  heard: SoundEvent[];
}

// the box is never left with fewer than this many
const FEWEST = 4;
const COLUMN = 6;
const COLUMN_COUNT = 320;
// a step up any higher than this is walked past instead
const STEP_UP = 24;
// unless the heap is what they're climbing
const CLAMBER_UP = 95;
// clicks this close to the ground land on their feet
export const POP_HEIGHT = 96;

/** A repeatable random number generator (mulberry32), so a scene can be played again. */
export function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createWorld(seed: number): World {
  return {
    random: seeded(seed),
    time: 0,
    half: 270,
    edge: 460,
    top: -375,
    figures: [],
    walls: [createWall(-1), createWall(1)],
    bits: [],
    shake: 0,
    pointer: { x: 0, y: 0, over: false },
    plan: null,
    quiet: 99,
    rest: 1,
    lonely: 0,
    open: 0,
    due: [0.25, 0.7, 1.35, 2.3],
    heights: new Float64Array(COLUMN_COUNT),
    nextId: 0,
    heard: [],
  };
}

/** How many it takes before there's no room to stand, and the most there can ever be. */
export const crowdOf = (world: World) => Math.round(world.half * 0.115);
export const capOf = (world: World) => crowdOf(world) + 15;

export const isInside = (world: World, figure: Figure) =>
  Math.abs(figure.x[HIP]) < world.half + WALL_THICKNESS / 2;

/** The side of the box that's lying open, if one is. */
export const openSide = (world: World) =>
  world.walls.find((wall) => wall.state === "down" || wall.state === "falling")
    ?.side;

/** Fits the box and everyone in it to a new stage, without squeezing anyone through a wall. */
export function resizeWorld(world: World, edge: number, top: number) {
  const half = clamp(edge * 0.61, 134, 300);
  world.top = top;
  world.edge = edge;
  const before = world.half;
  world.half = half;
  if (Math.abs(before - half) < 0.5) return;
  dropPlan(world);
  for (const figure of world.figures) {
    const center = figure.x[HIP];
    const outside = Math.abs(center) >= before + WALL_THICKNESS / 2;
    const reach = Math.max(0, before - 40);
    const next = outside
      ? center + Math.sign(center) * (half - before)
      : clamp(center * (half / before), -half + 40, half - 40);
    // anyone caught halfway over the rim comes back in, rather than being cut in two
    const shift = !outside && reach === 0 ? -center : next - center;
    for (let i = 0; i < JOINTS; i++) {
      figure.x[i] += shift;
      figure.targetX[i] += shift;
    }
    figure.rootX += shift;
    figure.feet.forEach((foot) => {
      foot.x += shift;
      foot.fromX += shift;
    });
    if (figure.perch || figure.overWall) goLimp(figure, 0.6);
    else if (figure.mode === "up") figure.script = null;
  }
}

function dropPlan(world: World) {
  world.plan?.script.return();
  world.plan = null;
}

/** Lays a figure's joints out around a middle, tilted by an angle. */
function arrange(
  world: World,
  figure: Figure,
  x: number,
  y: number,
  angle: number
) {
  const { size } = figure;
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const loose = () => (world.random() - 0.5) * 6;
  // sideways and down from the chest, before it's tilted
  const layout: [number, number][] = [
    [0, -26.5],
    [0, -12.5],
    [0, 0],
    [0, 12.5],
    [-9, -4],
    [-19 + loose(), -12 + loose()],
    [9, -4],
    [19 + loose(), -12 + loose()],
    [-5, 27],
    [-10 + loose(), 42],
    [6, 27],
    [9 + loose(), 42],
  ];
  layout.forEach(([side, down], i) => {
    figure.x[i] = x + (side * cos - down * sin) * size;
    figure.y[i] = y + (side * sin + down * cos) * size;
  });
}

/** Adds a figure: falling, from that height, or on its feet if that's close to the ground. */
export function addFigure(world: World, x: number, y: number, byHand = true) {
  const { half, random } = world;
  if (world.figures.length >= capOf(world)) makeRoom(world);
  const figure = createFigure(world.nextId++, random);

  // on a wall means just inside it, unless it's clearly the outer edge
  const away = Math.abs(x);
  let place = x;
  if (away > half - 22 && away <= half + WALL_THICKNESS * 0.75) {
    place = Math.sign(x) * (half - 22);
  } else if (away > half && away < half + WALL_THICKNESS + 22) {
    place = Math.sign(x) * (half + WALL_THICKNESS + 22);
  }
  place = clamp(place, -world.edge + 16, world.edge - 16);
  figure.visitor = Math.abs(place) > half;
  world.figures.push(figure);
  if (byHand) world.quiet = 0;

  if (y > -POP_HEIGHT) {
    const ground = groundAt(world, place, Math.min(0, y));
    arrange(world, figure, place, ground - STANDING_HIP - 12.5, 0);
    figure.heading = place > 0 ? -1 : 1;
    figure.depth = figure.depthGoal;
    standUp(world, figure);
    takeHold(figure, ground);
    figure.strength = 1;
    figure.feet.forEach((foot, i) => {
      foot.x = place + figure.turn * (i ? 6 : -6) * figure.size;
      foot.y = ground;
    });
    figure.popped = 0;
    puff(world, place, ground, 7, 70);
    makeNoise(world, "pop", figure, byHand ? 0.8 : 0.4);
    speak(world, figure, "greet", 0.4);
    return figure;
  }

  const spin = (random() - 0.5) * 9;
  // beside a wall it starts upright and clear of it, with no limb on the far side
  const gap = Math.abs(place) - half - (figure.visitor ? WALL_THICKNESS : 0);
  const beside = Math.abs(gap) < 48 && y > -WALL_HEIGHT - 48;
  if (beside) {
    place +=
      Math.sign(place) * Math.sign(gap) * Math.max(0, 27 - Math.abs(gap));
  }
  arrange(world, figure, place, y, (random() - 0.5) * (beside ? 0.2 : 2.4));
  for (let i = 0; i < JOINTS; i++) {
    figure.vx[i] = (figure.y[i] - y) * -spin + (random() - 0.5) * 40;
    figure.vy[i] = (figure.x[i] - place) * spin;
  }
  goLimp(figure, 1.2 + random() * 3);
  makeNoise(world, "drop", figure, byHand ? 0.8 : 0.3);
  if (y < -WALL_HEIGHT) speak(world, figure, "whee", 0.3);
  return figure;
}

/** Takes one away when there are too many: someone who's got out, or else whoever's buried deepest. */
function makeRoom(world: World) {
  let worst = 0;
  let most = -Infinity;
  world.figures.forEach((figure, i) => {
    const outside = !isInside(world, figure);
    const score = outside
      ? 10000 + Math.abs(figure.x[HIP])
      : figure.role
        ? -1000
        : figure.y[HIP] + (figure.mode === "limp" ? 200 : 0);
    if (score > most) {
      most = score;
      worst = i;
    }
  });
  const [gone] = world.figures.splice(worst, 1);
  if (gone.role && world.plan) dropPlan(world);
  puff(world, gone.x[CHEST], gone.y[CHEST], 6, 60);
  makeNoise(world, "poof", gone);
}

export function puff(
  world: World,
  x: number,
  y: number,
  count: number,
  force: number,
  kind: Bit["kind"] = "dust"
) {
  const { random } = world;
  if (world.bits.length > 160) return;
  for (let i = 0; i < count; i++) {
    const way = i % 2 ? 1 : -1;
    const up = kind === "dust" ? 0.5 : kind === "smoke" ? 1 : 2.4;
    world.bits.push({
      x: x + way * random() * 8,
      y: y - 2 - random() * 4,
      vx: way * (0.4 + random() * 0.9) * force,
      vy: -random() * force * up,
      size: kind === "dust" ? 4 + random() * 5 : 3 + random() * 4,
      life: 0,
      lasts:
        kind === "smoke"
          ? 0.9 + random() * 0.8
          : 0.35 + random() * (kind === "dust" ? 0.4 : 0.6),
      kind,
    });
  }
}

/** Shakes a wall, as a blow to it would. */
export function rattle(world: World, side: number, force: number) {
  const wall = world.walls[side < 0 ? 0 : 1];
  if (wall.state === "up") wall.shiverSpeed += force;
}

/**
 * The ground at a spot, for someone standing at `from`: the floor, a wall that's lying on it, or
 * whoever's lying there, if that's low enough to step up onto.
 */
export function groundAt(
  world: World,
  x: number,
  from: number,
  stepUp = STEP_UP
) {
  let floor = 0;
  for (const wall of world.walls) {
    if (wall.angle < 1.2) continue;
    const along = x * wall.side - world.half - WALL_THICKNESS;
    if (along > -4 && along < WALL_HEIGHT) floor = -WALL_THICKNESS;
  }
  const pile = heapAt(world, x);
  return pile > 0 && pile <= -from + stepUp ? Math.min(-pile, floor) : floor;
}

/** How high they're lying at a spot, or 0. */
export function heapAt(world: World, x: number) {
  const column = Math.floor(x / COLUMN) + COLUMN_COUNT / 2;
  return world.heights[clamp(column, 0, COLUMN_COUNT - 1)];
}

function measureHeights(world: World) {
  const { heights } = world;
  heights.fill(0);
  for (const figure of world.figures) {
    if (figure.mode !== "limp" || figure.stillFor < 0.2) continue;
    for (let i = HEAD; i < JOINTS; i++) {
      const r = radiusOf(i) * figure.size;
      const top = r - figure.y[i];
      const first = Math.floor((figure.x[i] - r) / COLUMN) + COLUMN_COUNT / 2;
      const last = Math.floor((figure.x[i] + r) / COLUMN) + COLUMN_COUNT / 2;
      for (let c = Math.max(0, first); c <= last && c < COLUMN_COUNT; c++) {
        if (heights[c] < top) heights[c] = top;
      }
    }
  }
}

function standUp(world: World, figure: Figure) {
  figure.mode = "up";
  figure.limp = false;
  figure.solid = false;
  figure.hot = false;
  figure.strength = 1;
  figure.depthGoal = world.random() * 2 - 1;
}

const beforeX = new Float64Array(JOINTS);
const beforeY = new Float64Array(JOINTS);

/** Moves the world on by one step. */
export function stepWorld(world: World) {
  world.time += STEP;
  world.quiet += STEP;
  world.shake *= 0.93;
  if (world.shake < 0.05) world.shake = 0;
  world.due = world.due.map((wait) => wait - STEP);
  if (world.due.some((wait) => wait <= 0)) {
    world.due = world.due.filter((wait) => wait > 0);
    const spread = world.half * 0.72;
    addFigure(
      world,
      (world.random() * 2 - 1) * spread,
      world.top - 60 - world.random() * 50,
      false
    );
  }

  measureHeights(world);
  stepWalls(world);
  planNext(world);

  for (const figure of world.figures) figure.load = 0;
  for (const figure of world.figures) {
    let under = figure.perchOn;
    for (let depth = 0; under && depth < 4; depth++) {
      under.load++;
      under = under.perchOn;
    }
  }
  for (const figure of world.figures) stepFigure(world, figure);

  stepBodies(world.figures, world.walls, world.half);

  for (const figure of world.figures) afterStep(world, figure);
  world.figures = world.figures.filter((figure) => {
    const gone = Math.abs(figure.x[HIP]) > world.edge + 70;
    if (gone && figure.role && world.plan) dropPlan(world);
    return !gone;
  });
  stepBits(world);
  keepCompany(world);
}

function stepFigure(world: World, figure: Figure) {
  figure.age += STEP;
  figure.startled -= STEP;
  figure.popped = Math.min(1, figure.popped + STEP / 0.32);
  figure.depth += (figure.depthGoal - figure.depth) * 4 * STEP;
  figure.blink -= STEP;
  if (figure.blink < -0.12) figure.blink = 1 + world.random() * 4;

  // whoever's up on somebody stands as near to us as they do, so feet meet shoulders
  if (figure.perchOn) figure.depthGoal = figure.perchOn.depth + 0.05;
  else if (figure.overWall) figure.depthGoal = 0;

  if (figure.mode === "limp") {
    if (figure.hot && !figure.propped) flail(figure, 0.07);
    // a hand or a knee twitches as it comes round
    else if (figure.out < 0.7 && figure.stillFor > 0.2) {
      flail(figure, 0.006);
      if (Math.random() < 0.025) makeNoise(world, "stir", figure);
    }
    const falling = figure.vy[CHEST] - 140;
    if (falling > 0 && figure.hot && !figure.propped && every(figure, 0.03)) {
      makeNoise(world, "air", figure, falling / 700);
    }
    return;
  }

  // whoever this one stands on has gone: so has it
  if (figure.perchOn && figure.perchOn.mode !== "up") {
    makeNoise(world, "wobble", figure, 1);
    speak(world, figure, "uhoh", 0.7);
    goLimp(figure, 0.8 + world.random());
    return;
  }

  resetGoal(figure);
  if (!figure.script) {
    figure.script =
      figure.mode === "rising"
        ? getUpScript(world, figure)
        : aloneScript(world, figure);
  }
  if (figure.mode === "up" && !figure.role) dodge(world, figure);
  const { airborne, overWall, perchOn } = figure;
  const result = figure.script?.next();
  // a script may have let the figure drop, and with it the script itself. TypeScript only knows
  // what the mode was before it ran
  const mode = figure.mode as Figure["mode"];
  if (mode === "limp") return;
  if (figure.airborne && !airborne) {
    makeNoise(world, "jump", figure, figure.climb / 340);
  }
  // onto somebody's shoulders, or the rim
  if (figure.perchOn && figure.perchOn !== perchOn) {
    makeNoise(world, "climb", figure, 0.6);
    speak(world, figure.perchOn, "strain", 0.35);
  } else if (figure.overWall && !overWall) {
    makeNoise(world, "grip", figure, 0.7);
  }
  if (result?.done) {
    figure.script = null;
    if (mode === "rising") standUp(world, figure);
  }

  keepInside(world, figure);
  beforeX.set(figure.targetX);
  beforeY.set(figure.targetY);
  const stepUp = figure.role === "heap" ? CLAMBER_UP : STEP_UP;
  const [a, b] = figure.feet;
  const lifted = [a.step >= 0, b.step >= 0];
  poseFigure(figure, (x, from) => groundAt(world, x, from, stepUp));
  const onWood = figure.ground < -WALL_THICKNESS - 2 && !figure.perch;
  if (figure.landed > 60) {
    puff(world, figure.rootX, figure.ground, 4, 24 + figure.landed * 0.07);
    makeNoise(world, "land", figure, figure.landed / 420);
  } else if (
    !figure.airborne &&
    ((lifted[0] && a.step < 0) || (lifted[1] && b.step < 0))
  ) {
    const pace = (Math.abs(figure.speed) - 30) / 210;
    makeNoise(world, "step", figure, pace, { onWood });
  }
  drive(figure, beforeX, beforeY);
  turnEyes(world, figure);
}

/** Whether it's time for something a figure does over and over, so many seconds apart. */
const every = (figure: Figure, seconds: number) => figure.age % seconds < STEP;

/** Stops anyone from walking through a wall that's standing. */
function keepInside(world: World, figure: Figure) {
  if (figure.overWall || figure.perch) return;
  for (const wall of world.walls) {
    if (wall.angle > 0.5) continue;
    const inner = wall.side * (world.half - 11);
    const outer = wall.side * (world.half + WALL_THICKNESS + 11);
    const middle = wall.side * (world.half + WALL_THICKNESS / 2);
    const next = figure.rootX + figure.speed * STEP;
    if ((figure.rootX - middle) * wall.side < 0) {
      if ((next - inner) * wall.side > 0) {
        figure.rootX = inner;
        figure.speed = 0;
      }
    } else if ((next - outer) * wall.side < 0) {
      figure.rootX = outer;
      figure.speed = 0;
    }
  }
}

/** Ducks, if somebody's coming down on this one's head. */
function dodge(world: World, figure: Figure) {
  if (figure.startled > 0 || figure.airborne || figure.perch) return;
  const falling = world.figures.find(
    (other) =>
      other.hot &&
      other.vy[CHEST] > 120 &&
      Math.abs(other.x[CHEST] - figure.rootX) < 44 &&
      other.y[CHEST] < figure.y[HEAD] - 20 &&
      other.y[CHEST] > figure.y[HEAD] - 330
  );
  if (!falling) return;
  figure.startled = 2.5;
  figure.claim = 0;
  figure.script = coverScript(world, figure, falling);
}

/** Brings back any limb that has ended up on the wrong side of a wall from the rest of it. */
function untangle(world: World, figure: Figure) {
  if (figure.overWall) return;
  const { x, y, vx, vy, size } = figure;
  for (const wall of world.walls) {
    if (wall.angle > 0.4) continue;
    const middle = (joint: number) =>
      (x[joint] -
        wall.side *
          (world.half +
            WALL_THICKNESS / 2 +
            Math.sin(wall.angle) * -y[joint])) *
      wall.side;
    if (Math.abs(middle(HIP)) > 80) continue;
    // the side most of the body's on, out of its trunk
    const outside = middle(CHEST) + middle(HIP) + middle(NECK) > 0 ? 1 : -1;
    for (let i = 0; i < JOINTS; i++) {
      const off = middle(i) * outside;
      if (off > 0 || y[i] < -WALL_HEIGHT + 14) continue;
      x[i] +=
        wall.side * outside * (WALL_THICKNESS / 2 + radiusOf(i) * size - off);
      vx[i] = 0;
      vy[i] *= 0.5;
    }
  }
}

const TOUGHNESS = 185;

/** What the physics did to each figure: who was knocked over, who's come to rest, who's awake. */
function afterStep(world: World, figure: Figure) {
  untangle(world, figure);
  const { x, y, vx, vy } = figure;
  let speed = 0;
  for (let i = 0; i < 4; i++) {
    speed += Math.hypot(vx[i], vy[i]) / 4;
  }

  if (figure.mode === "limp") {
    figure.limpFor += STEP;
    // limbs lose their swing, and more of it once the body has come to rest
    const calm = speed < 26 && figure.propped;
    const keep = calm ? 0.955 : 0.996;
    const midX = (vx[CHEST] + vx[HIP]) / 2;
    const midY = (vy[CHEST] + vy[HIP]) / 2;
    for (let i = 0; i < JOINTS; i++) {
      vx[i] = midX + (vx[i] - midX) * keep;
      vy[i] = midY + (vy[i] - midY) * keep;
      if (calm) {
        vx[i] *= 0.97;
        vy[i] *= 0.97;
      }
    }
    if (figure.thud > 150) {
      puff(world, x[CHEST], 0, 5, 30 + figure.thud * 0.12);
      if (figure.thud > 480) world.shake = Math.max(world.shake, 1.4);
      makeNoise(world, "thud", figure, (figure.thud - 150) / 650);
    } else if (figure.hit > 90) {
      makeNoise(world, "clack", figure, (figure.hit - 90) / 600);
    } else if (figure.propped && speed > 70 && every(figure, 0.09)) {
      makeNoise(world, "roll", figure, (speed - 70) / 300);
    }
    const { stillFor } = figure;
    figure.stillFor =
      speed < 22 ? figure.stillFor + STEP : figure.stillFor * 0.9;
    if (stillFor < 0.25 && figure.stillFor >= 0.25) {
      makeNoise(world, "settle", figure);
      // the splinters start going round its head
      if (figure.out > 0.5) makeNoise(world, "dizzy", figure);
    }
    if (stillFor < 1.1 && figure.stillFor >= 1.1 && figure.out > 1) {
      speak(world, figure, "snore", 0.5);
    }
    // it's dangerous to others until it has come to rest, and again if it's thrown really hard.
    // Being rolled off somebody who's getting up doesn't count
    if (speed < 60 && figure.propped) figure.hot = false;
    else if (speed > 330) figure.hot = true;

    const outside = !isInside(world, figure);
    if (outside && !figure.visitor) figure.free = true;
    if (figure.stillFor > 0.3 || figure.limpFor > 6) figure.out -= STEP;
    if (figure.out <= 0) wake(world, figure);
    return;
  }

  // on its feet: a hard enough knock lays it out, a lighter one only throws it off balance
  const blow = figure.hit;
  if (blow > TOUGHNESS && !figure.overWall) {
    const from = figure.hitFrom || 1;
    goLimp(figure, 0.5 + world.random() * 1.4 + blow / 900);
    for (let i = 0; i < JOINTS; i++) vx[i] -= from * blow * 0.15;
    puff(world, x[HEAD], y[HEAD], 3, 80, "spark");
    makeNoise(world, "bonk", figure, (blow - TOUGHNESS) / 500);
    speak(world, figure, "ouch", 0.6);
    // match heads: now and then a knock very nearly lights one
    if (world.random() < 0.3) {
      puff(world, x[HEAD], y[HEAD] - 8, 3, 9, "smoke");
      makeNoise(world, "fizz", figure);
    }
    return;
  }
  if (blow > 60) {
    figure.strength = Math.min(figure.strength, 0.5);
    makeNoise(world, "clack", figure, blow / 500);
  }

  // let the body lead when it's been pushed away from where its feet think it is
  const offX = x[HIP] - figure.targetX[HIP];
  const offY = y[HIP] - figure.targetY[HIP];
  const off = Math.hypot(offX, offY);
  if (!figure.perch && !figure.airborne && off > 3) {
    figure.rootX += offX * 0.05;
  }
  if (figure.mode === "up") {
    figure.strength = Math.min(1, figure.strength + STEP * 2.2);
    if (off > 34) goLimp(figure, 0.7 + world.random());
  }
  const outside = !isInside(world, figure);
  if (outside && !figure.visitor && !figure.overWall) figure.free = true;
}

function wake(world: World, figure: Figure) {
  // it gets up headfirst, whichever way it's lying
  const lying = figure.x[HEAD] - figure.x[HIP];
  if (Math.abs(lying) > 8) figure.heading = lying < 0 ? -1 : 1;
  const inner = world.half - 14;
  figure.mode = "rising";
  figure.limp = false;
  figure.hot = false;
  figure.stillFor = 0;
  // the figure itself is still in the heights from when it lay there, so it's measured again
  measureHeights(world);
  takeHold(figure, groundAt(world, figure.x[HIP], figure.y[HIP]));
  if (isInside(world, figure) && !openSide(world)) {
    figure.rootX = clamp(figure.rootX, -inner, inner);
  }
  figure.strength = 0;
  makeNoise(world, "creak", figure, 0.3);
  speak(world, figure, "groggy", 0.5);
}

function turnEyes(world: World, figure: Figure) {
  const { pointer } = world;
  const headX = figure.x[HEAD];
  const headY = figure.y[HEAD];
  let look = figure.look;
  if (!look && pointer.over) {
    const near = Math.hypot(pointer.x - headX, pointer.y - headY) < 190;
    if (near) look = pointer;
  }
  let goX = figure.turn * 0.75 + Math.sin(figure.age * 0.7 + figure.id) * 0.25;
  let goY = 0;
  if (look) {
    const dx = look.x - headX;
    const dy = look.y - headY;
    const far = Math.max(30, Math.hypot(dx, dy));
    goX = dx / far;
    goY = dy / far;
  }
  figure.gazeX += (goX - figure.gazeX) * 9 * STEP;
  figure.gazeY += (goY - figure.gazeY) * 9 * STEP;
}

function stepWalls(world: World) {
  for (const wall of world.walls) {
    const middle = wall.side * (world.half + WALL_HEIGHT / 2);
    // whoever's on the flap bends it down
    let weight = 0;
    if (wall.state === "up") {
      const flapX = wall.side * (world.half + WALL_THICKNESS + 16);
      for (const figure of world.figures) {
        for (const joint of [CHEST, HIP, NECK]) {
          if (
            Math.abs(figure.x[joint] - flapX) < 24 &&
            Math.abs(figure.y[joint] + WALL_HEIGHT) < 26
          ) {
            weight = 1;
          }
        }
      }
    }
    if (weight && wall.flap < 0.05 && wall.flapSpeed < 1) {
      makeNoise(world, "flap", wall.side * world.half);
    }
    wall.flapSpeed +=
      ((weight * 0.9 - wall.flap) * 160 - wall.flapSpeed * 9) * STEP;
    wall.flap += wall.flapSpeed * STEP;

    wall.shiverSpeed += (-wall.shiver * 700 - wall.shiverSpeed * 9) * STEP;
    wall.shiver += wall.shiverSpeed * STEP;
    if (wall.state === "up") {
      wall.angle = standsBy(wall);
    } else if (wall.state === "falling") {
      const { spin } = wall;
      wall.spin += (0.5 + Math.sin(wall.angle) * 9) * STEP;
      wall.angle += wall.spin * STEP;
      if (wall.angle >= Math.PI / 2) {
        wall.angle = Math.PI / 2;
        if (wall.spin > 0.3) {
          makeNoise(world, "slam", middle, wall.spin > 1 ? 1 : 0.15);
        }
        if (wall.spin > 1) {
          world.shake = Math.max(world.shake, 7);
          const start = world.half + WALL_THICKNESS;
          for (let i = 0; i <= 6; i++) {
            puff(world, wall.side * (start + (WALL_HEIGHT / 6) * i), 0, 3, 130);
          }
        }
        wall.spin *= -0.22;
        if (Math.abs(wall.spin) < 0.12) {
          wall.spin = 0;
          wall.state = "down";
        }
      }
      swingFlap(wall, spin);
    } else if (wall.state === "raising") {
      stepRepair(world, wall);
    }
    skid(wall);
    stepMarks(wall);
  }
}

function stepBits(world: World) {
  for (const bit of world.bits) {
    bit.life += STEP / bit.lasts;
    bit.x += bit.vx * STEP;
    bit.y += bit.vy * STEP;
    bit.vx *= 0.965;
    if (bit.kind === "dust") bit.vy = bit.vy * 0.95 - 0.3;
    else if (bit.kind === "smoke") {
      // it drifts up and wavers
      bit.vx = bit.vx * 0.97 + Math.sin(bit.life * 9 + bit.size) * 0.9;
      bit.vy = bit.vy * 0.97 - 1.1;
    } else bit.vy += 620 * STEP;
    if (bit.y > 0) {
      bit.y = 0;
      bit.vy *= -0.3;
    }
  }
  world.bits = world.bits.filter((bit) => bit.life < 1);
}

/** Puts the box back together once they've gone, and sends in some more. */
function keepCompany(world: World) {
  const down = world.walls.find((wall) => wall.state === "down");
  const inside = world.figures.filter((figure) => isInside(world, figure));
  if (down) {
    world.open += STEP;
    const start = world.half - 10;
    const blocked = world.figures.some(
      (figure) =>
        figure.x[HIP] * down.side > start &&
        figure.x[HIP] * down.side < start + WALL_HEIGHT + 70
    );
    const empty = inside.length === 0 && !blocked;
    if (
      (empty && world.open > 2.5) ||
      (!blocked && world.open > 13) ||
      world.open > 24
    ) {
      startRepair(down);
      world.open = 0;
    }
    return;
  }
  const whole = world.walls.every((wall) => wall.state === "up");
  if (!whole || world.plan) return;
  world.lonely =
    inside.length + world.due.length < FEWEST ? world.lonely + STEP : 0;
  // right away once it's empty, but someone left behind is given a moment alone
  if (world.lonely > (inside.length ? 4.5 : 1.3)) {
    world.lonely = 0;
    const missing = FEWEST - inside.length;
    for (let i = 0; i < missing; i++) {
      world.due.push(0.1 + i * 0.5 + world.random() * 0.5);
    }
  }
}

/**
 * The scene for anyone who'd rather nothing moved: five of them, each caught at what they do in
 * there. It's played forward from the start, so the physics still settles them into place.
 */
export function createStill(edge: number, top: number): World {
  const world = createWorld(4);
  resizeWorld(world, edge, top);
  world.due = [];
  const { half } = world;
  addFigure(world, -half * 0.2, -150);
  const cast: [number, StillPose][] = [
    [-half + 34, "push"],
    [half * 0.2, "wonder"],
    [half * 0.5, "call"],
    [half - 15, "sulk"],
  ];
  for (const [x, pose] of cast) {
    const figure = addFigure(world, x, -10);
    figure.role = "still";
    figure.script = stillScript(world, figure, pose);
  }
  for (let i = 0; i < 2.4 / STEP; i++) stepFigures(world);
  tidy(world);
  return world;
}

/** Adds one to a still scene, where it would have come to rest, without disturbing the others. */
export function addStill(world: World, x: number, y: number) {
  const figure = addFigure(world, x, y);
  const others = world.figures.filter((other) => other !== figure);
  const held = others.map((other) => ({
    x: other.x.slice(),
    y: other.y.slice(),
  }));
  if (figure.mode === "up") {
    figure.role = "still";
    figure.script = stillScript(world, figure, "wonder");
  }
  figure.out = 99;
  for (let i = 0; i < 3 / STEP; i++) {
    measureHeights(world);
    stepFigure(world, figure);
    stepBodies(world.figures, world.walls, world.half);
    others.forEach((other, o) => {
      other.x.set(held[o].x);
      other.y.set(held[o].y);
      other.ox.set(held[o].x);
      other.oy.set(held[o].y);
      other.vx.fill(0);
      other.vy.fill(0);
    });
    if (figure.mode === "limp") afterStep(world, figure);
  }
  tidy(world);
}

function stepFigures(world: World) {
  measureHeights(world);
  for (const figure of world.figures) {
    stepFigure(world, figure);
    figure.out = Math.max(figure.out, 2);
  }
  stepBodies(world.figures, world.walls, world.half);
  for (const figure of world.figures) {
    if (figure.mode === "limp") afterStep(world, figure);
  }
}

/** Leaves nothing in a still scene that only makes sense in motion. */
function tidy(world: World) {
  world.bits = [];
  world.shake = 0;
  for (const figure of world.figures) {
    figure.popped = 1;
    figure.blink = 1;
    figure.hot = false;
    figure.stillFor = Math.max(figure.stillFor, 1);
    figure.out = Math.max(figure.out, 2);
  }
}
