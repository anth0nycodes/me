import { clamp, ease } from "@/components/sandbox/artifacts/breakout-figure";
import {
  CHEST,
  HIP,
  STEP,
  WALL_HEIGHT,
  WALL_THICKNESS,
  type Strip,
  type Wall,
} from "@/components/sandbox/artifacts/breakout-physics";
import { makeNoise } from "@/components/sandbox/artifacts/breakout-sound-events";
import { noise } from "@/components/sandbox/artifacts/breakout-texture";
import {
  puff,
  type World,
} from "@/components/sandbox/artifacts/breakout-world";

/**
 * How a wall gives way, and how it's put back: heaved up still broken, pushed home, and taped. What's
 * drawn never looks at which of those is going on. It's all in values that ease on their own (how
 * far each crack has opened, how far the foot is from its place, how much of a strip is stuck), so
 * nothing changes from one frame to the next, and what a break leaves behind stays.
 */

/** How high up a wall each crack starts, in the order they open. */
export const CRACKS = [80, 110, 52, 142, 24];
// where strips of tape go, in order, none of them quite level or the same length. Past the last it's
// the first again, over the old one, so however often a box is broken it never has more than these
const TAPES: readonly Pick<Strip, "at" | "tilt" | "back" | "over">[] = [
  { at: 119, tilt: 0.07, back: 40, over: true },
  { at: 45, tilt: -0.12, back: 27, over: true },
  { at: 158, tilt: -0.05, back: 33, over: false },
  { at: 80, tilt: 0.17, back: 52, over: false },
];

// how far the foot of a wall skids when it falls
const SKID = 7;
// how far it leans for each bit of damage
const GIVE = 0.13;

// where the wall is being pulled to as it's raised, and when, with how hard for a heave. Between
// heaves it sinks back a little
const HEAVES: readonly { at: number; goal: number; force: number }[] = [
  { at: 0, goal: 1.52, force: 0 },
  { at: 0.12, goal: 1.02, force: 0.5 },
  { at: 0.56, goal: 1.2, force: 0 },
  { at: 0.84, goal: 0.5, force: 0.75 },
  { at: 1.26, goal: 0.66, force: 0 },
  { at: 1.52, goal: 0.02, force: 1 },
  { at: 1.95, goal: 0.085, force: 0 },
];
// what each heave needs to have managed before the next, and what it does with someone lying on it
const TRY_AGAIN = 0.54;
const MOST_TRIES = 3;
const HOME = 2.45;
const HOME_TAKES = 0.42;
const TAPING = 2.95;
const EACH_STRIP = 0.6;
const PULL = 0.36;
const PRESS = 0.44;

export function createWall(side: -1 | 1): Wall {
  return {
    side,
    angle: 0,
    spin: 0,
    damage: 0,
    state: "up",
    shiver: 0,
    shiverSpeed: 0,
    flap: 0,
    flapSpeed: 0,
    strain: 0,
    dent: 0,
    slip: 0,
    torn: 0,
    cracks: CRACKS.map(() => 0),
    scars: CRACKS.map(() => 0),
    strips: [],
    repairs: 0,
    clock: 0,
    tries: 0,
  };
}

/** Eases a value toward a goal, taking about this many seconds over it. */
const toward = (value: number, goal: number, seconds: number) =>
  value + (goal - value) * Math.min(1, STEP / seconds);

/** What shows of a wall's state: how it bends, and what's split, torn and stuck. */
export function stepMarks(wall: Wall) {
  const { damage, state } = wall;
  const broken = state === "up" ? damage : 1;
  // the tape of this repair, as far as it's been pressed down
  const holding = wall.strips.filter((strip) => strip.round === wall.repairs);
  const held =
    state === "raising"
      ? holding.reduce((sum, strip) => sum + strip.pressed, 0) / stripsFor(wall)
      : 0;

  wall.strain = toward(
    wall.strain,
    broken,
    broken > wall.strain ? 0.035 : 0.25
  );
  // board that has been bent never goes quite flat again
  const bent = wall.repairs || state === "raising" ? 0.16 : 0;
  const dent = Math.max(bent, broken * (1 - held));
  wall.dent = toward(wall.dent, dent, dent > wall.dent ? 0.035 : 0.12);
  if (broken) {
    wall.torn = toward(wall.torn, Math.min(1, 0.4 + broken * 1.2), 0.05);
  }
  CRACKS.forEach((height, i) => {
    let open = broken * CRACKS.length > i + 0.01 ? 0.45 + broken * 0.55 : 0;
    // a strip draws the cracks beside it most of the way shut, and the rest its share, so there's
    // nothing left open once the last is on
    if (state === "raising") {
      for (const strip of holding) {
        const near = Math.abs(strip.at - height) < 30;
        open -= strip.pressed * (near ? 0.62 : 1 / stripsFor(wall));
      }
    }
    open = Math.max(0, open);
    const { cracks, scars } = wall;
    cracks[i] = toward(cracks[i], open, open > cracks[i] ? 0.03 : 0.12);
    scars[i] = Math.max(scars[i], cracks[i]);
  });

  for (const strip of wall.strips) {
    // it stretches over the gap for a bit, and then it doesn't
    if (strip.pressed === 1 && strip.at * wall.angle > strip.limit) {
      strip.snapped = true;
    }
    if (strip.snapped) strip.snap = toward(strip.snap, 1, 0.05);
  }
}

/** Swings the flap on the rim about, when the wall it hangs from is thrown about. */
export function swingFlap(wall: Wall, spinBefore: number) {
  wall.flapSpeed += clamp((wall.spin - spinBefore) * 0.7, -1.2, 1.2);
}

/** The foot of a wall skids out as it lands. */
export function skid(wall: Wall) {
  const out = clamp((wall.angle - 0.8) / 0.7, 0, 1);
  wall.slip = Math.max(wall.slip, toward(wall.slip, SKID * out, 0.12));
}

export function standsBy(wall: Wall) {
  return wall.strain * GIVE + wall.shiver;
}

// more to begin with, when there's nothing there to help
const stripsFor = (wall: Wall) => (wall.repairs ? 2 : 3);

export function startRepair(wall: Wall) {
  wall.state = "raising";
  wall.spin = 0;
  wall.clock = 0;
  wall.tries = 0;
}

/** Whether somebody's lying on a wall that's down, or standing on it. */
function isLoaded(world: World, wall: Wall) {
  const hinge = world.half + WALL_THICKNESS;
  return world.figures.some((figure) =>
    [CHEST, HIP].some((joint) => {
      const out = figure.x[joint] * wall.side - hinge;
      return out > 12 && out < WALL_HEIGHT && figure.y[joint] > -90;
    })
  );
}

/** Puts a wall back up, one step at a time. */
export function stepRepair(world: World, wall: Wall) {
  const { side } = wall;
  const foot = side * (world.half + WALL_THICKNESS);
  const before = wall.clock;
  wall.clock += STEP;
  const passed = (at: number) => before < at && wall.clock >= at;

  // with someone on it the first heave comes to nothing, so it's let down for them to get off. If they
  // won't, up it goes and off they slide
  if (passed(TRY_AGAIN) && wall.tries < MOST_TRIES && isLoaded(world, wall)) {
    wall.tries++;
    wall.clock = -0.75;
    return;
  }

  let goal = 1.57;
  for (const heave of HEAVES) {
    if (wall.clock >= heave.at) ({ goal } = heave);
    if (!heave.force || !passed(heave.at)) continue;
    makeNoise(
      world,
      "raise",
      foot + side * WALL_HEIGHT * 0.4 * Math.sin(wall.angle),
      heave.force
    );
    puff(world, foot + side * 6, 0, 3, 40 + heave.force * 40);
    puff(
      world,
      foot + side * Math.sin(wall.angle) * WALL_HEIGHT,
      -Math.cos(wall.angle) * WALL_HEIGHT,
      3,
      50
    );
  }

  // pushed home: the foot goes back over the fold it tore from
  const home = clamp((wall.clock - HOME) / HOME_TAKES, 0, 1);
  if (home > 0) {
    wall.slip = SKID * (1 - ease(home));
    goal = 0.085 - ease(home) * 0.062;
  }
  if (passed(HOME + HOME_TAKES)) {
    makeNoise(world, "mend", side * world.half);
    puff(world, side * (world.half + 6), 0, 6, 70);
    world.shake = Math.max(world.shake, 1.2);
    wall.shiverSpeed += 0.35;
  }

  const strips = stripsFor(wall);
  for (let i = 0; i < strips; i++) {
    const start = TAPING + i * EACH_STRIP;
    if (passed(start)) {
      wall.strips.push(cutStrip(wall, i));
      makeNoise(world, "tape", side * (world.half - 20), 0.6);
    }
  }
  const fresh = wall.strips.filter((strip) => strip.round === wall.repairs);
  fresh.forEach((strip, i) => {
    const start = TAPING + i * EACH_STRIP;
    const press = start + PULL * 0.86;
    strip.pulled = ease(clamp((wall.clock - start) / PULL, 0, 1));
    strip.pressed = ease(clamp((wall.clock - press) / PRESS, 0, 1));
    if (passed(press)) {
      makeNoise(world, "press", side * (world.half - 8), 0.5);
    }
    // it takes hold, and draws the wall in
    if (passed(press + PRESS * 0.6)) wall.spin -= 0.1;
    goal -= (0.023 / strips) * strip.pressed;
  });

  const spin = wall.spin;
  wall.spin += ((goal - wall.angle) * 95 - wall.spin * 9.5) * STEP;
  wall.angle += wall.spin * STEP;
  if (wall.angle > Math.PI / 2) {
    wall.angle = Math.PI / 2;
    wall.spin *= -0.2;
  }
  swingFlap(wall, spin);

  const last = TAPING + (strips - 1) * EACH_STRIP + PULL + PRESS + 0.12;
  if (wall.clock < last) return;
  // whatever it still leans, it goes on easing out of
  wall.strain = (wall.angle - wall.shiver) / GIVE;
  wall.state = "up";
  wall.damage = 0;
  wall.spin = 0;
  wall.repairs++;
  // old tape with new tape right over it is out of sight
  wall.strips = wall.strips.filter(
    (strip) =>
      !wall.strips.some(
        (other) => other.at === strip.at && other.round > strip.round
      )
  );
}

/** Cuts a strip of tape. One that goes over an old one is long enough to cover it. */
function cutStrip(wall: Wall, index: number): Strip {
  const count = (wall.repairs ? 3 + (wall.repairs - 1) * 2 : 0) + index;
  const place = count % TAPES.length;
  const tape = TAPES[place];
  const layer = Math.min(3, Math.floor(count / TAPES.length));
  return {
    ...tape,
    back: tape.back + layer * 4,
    seed: place * 7 + (wall.side > 0 ? 100 : 0),
    round: wall.repairs,
    limit: 5 + noise(count * 3.7, wall.side + 40) * 6,
    pulled: 0,
    pressed: 0,
    snapped: false,
    snap: 0,
  };
}
