import {
  ARM,
  CHEST,
  createBody,
  ELBOW_A,
  ELBOW_B,
  FOOT_A,
  FOOT_B,
  GRAVITY,
  HAND_A,
  HAND_B,
  HEAD,
  HIP,
  JOINTS,
  KNEE_A,
  KNEE_B,
  LEG,
  NECK,
  NECK_LENGTH,
  SPINE,
  STEP,
  type Body,
} from "@/components/sandbox/artifacts/breakout-physics";

/**
 * A figure and how it holds itself up. Its muscles pull every joint toward a pose, at a strength
 * that runs from limp to firm, so the physics always has the last word: it can be shoved, and it
 * gets up from however it actually landed. What to do next is decided elsewhere, by its script.
 */

export interface Spot {
  x: number;
  y: number;
}

// one step of work for every `yield`
export type Script = Generator<void, void, void>;

export type Mood = "calm" | "scared" | "effort" | "happy" | "sad";

/**
 * Where a hand should go: from the shoulder (in arm lengths, forward and up), from the ground
 * under the figure (forward and up), or at a fixed point in the world.
 */
export interface Reach {
  from: "shoulder" | "ground" | "world";
  x: number;
  y: number;
}

export interface Pose {
  // hip height over the ground, and how far forward of the feet it is
  hip: number;
  ahead: number;
  // radians forward from upright: the body, then the bend added through the back and the neck
  lean: number;
  curl: number;
  nod: number;
  hands: [Reach, Reach];
  // forward of the figure and up from the ground, or null to let it walk
  feet: [Spot, Spot] | null;
  // fixed points for the feet in the world, for climbing
  footholds: [Spot | null, Spot | null];
  // how quickly it moves into the pose
  pace: number;
}

interface Foot extends Spot {
  // 0 to 1 through a step, or -1 while it's planted
  step: number;
  fromX: number;
  fromY: number;
}

export interface Figure extends Body {
  id: number;
  // limp: a ragdoll. rising: getting up. up: on its feet
  mode: "limp" | "rising" | "up";
  // temperament: how fast it does things, how bold it is, and how easily it gives up
  tempo: number;
  nerve: number;
  gloom: number;
  carriage: Carriage;
  // how near us it stands, -1 to 1. It's only drawn: everyone shares one plane in the physics
  depth: number;
  depthGoal: number;

  // where it stands (the ground under it, up being negative), and how it's moving
  rootX: number;
  ground: number;
  speed: number;
  wish: number;
  hurry: number;
  height: number;
  climb: number;
  airborne: boolean;
  landed: number;
  // which way it's headed, and how far round it has turned
  heading: number;
  turn: number;
  stride: number;
  feet: [Foot, Foot];
  pose: Pose;
  goal: Pose;
  hands: [Spot, Spot];
  targetX: Float64Array;
  targetY: Float64Array;
  strength: number;
  // standing on somebody or something other than the ground
  perch: (() => Spot) | null;
  perchOn: Figure | null;
  load: number;

  script: Script | null;
  role: string | null;
  tries: number;
  last: string;
  // the wall it's busy at, -1 or 1, or 0
  claim: number;

  // seconds left out cold, seconds since it went limp, and seconds it has lain still
  out: number;
  limpFor: number;
  stillFor: number;
  startled: number;

  mood: Mood;
  look: Spot | null;
  gazeX: number;
  gazeY: number;
  blink: number;
  // how much of it has popped in, 0 to 1
  popped: number;
  // it got out, or it was never in
  free: boolean;
  visitor: boolean;
  age: number;
}

const ARM_LENGTH = ARM * 2;
const LEG_LENGTH = LEG * 2;
export const STANDING_HIP = 35.2;
const PULL = 26;

export const shoulder = (x: number, y: number): Reach => ({
  from: "shoulder",
  x,
  y,
});
export const onGround = (x: number, y: number): Reach => ({
  from: "ground",
  x,
  y,
});
export const at = (x: number, y: number): Reach => ({ from: "world", x, y });

export const clamp = (value: number, low: number, high: number) =>
  Math.max(low, Math.min(high, value));
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
export const ease = (t: number) => t * t * (3 - 2 * t);

/** How someone carries themselves when nothing else is asked of them, standing or walking. */
interface Carriage {
  hip: number;
  lean: number;
  curl: number;
  nod: number;
  hands: [Reach, Reach];
  // how far the arms swing at a walk, or 0 to keep the hands where they are, and how bent they are
  swing: number;
  bend: number;
  // how long a stride is, and how quick, against everyone else's
  stride: number;
  speed: number;
}

const LOOSE: Carriage = {
  hip: 0,
  lean: 0.03,
  curl: 0.03,
  nod: 0,
  hands: [shoulder(-0.12, -0.96), shoulder(0.1, -0.96)],
  swing: 1,
  bend: 0,
  stride: 1,
  speed: 1,
};
const CARRIAGES = {
  // chest out, fists on its hips, and great swinging strides
  proud: {
    ...LOOSE,
    lean: -0.07,
    curl: -0.05,
    nod: -0.08,
    hands: [shoulder(-0.02, -0.66), shoulder(0.1, -0.66)],
    swing: 1.55,
    stride: 1.18,
    speed: 1.15,
  },
  // elbows up and on its toes
  brisk: {
    ...LOOSE,
    lean: 0.1,
    nod: -0.1,
    hands: [shoulder(-0.1, -0.7), shoulder(0.34, -0.5)],
    bend: 0.75,
    stride: 0.86,
    speed: 1.3,
  },
  folded: {
    ...LOOSE,
    lean: -0.03,
    hands: [shoulder(0.5, -0.36), shoulder(0.34, -0.46)],
    swing: 0,
    speed: 0.85,
  },
  // a hand to its chin, and the other holding up the elbow
  thinking: {
    ...LOOSE,
    lean: 0.05,
    nod: 0.14,
    hands: [shoulder(0.42, -0.42), shoulder(0.3, 0.1)],
    swing: 0,
    stride: 0.95,
    speed: 0.72,
  },
  // hands behind its back
  clasped: {
    ...LOOSE,
    lean: 0.08,
    nod: 0.1,
    hands: [shoulder(-0.42, -0.72), shoulder(-0.36, -0.76)],
    swing: 0,
    speed: 0.7,
  },
  // arms dangling out in front of it
  slouched: {
    ...LOOSE,
    hip: -1.6,
    lean: 0.17,
    curl: 0.24,
    nod: 0.26,
    hands: [shoulder(0.2, -0.96), shoulder(0.34, -0.93)],
    swing: 0.4,
    stride: 0.78,
    speed: 0.62,
  },
} satisfies Record<string, Carriage>;

/** Bearing follows from temperament, so it says something about what they'll do next. */
function carriageOf(nerve: number, gloom: number, tempo: number): Carriage {
  if (gloom > 0.7) {
    return nerve > 0.5 ? CARRIAGES.clasped : CARRIAGES.slouched;
  }
  if (nerve > 0.62) {
    return tempo > 1.05 ? CARRIAGES.brisk : CARRIAGES.proud;
  }
  if (gloom > 0.42) {
    return nerve > 0.3 ? CARRIAGES.folded : CARRIAGES.thinking;
  }
  return tempo > 1.15 ? CARRIAGES.brisk : LOOSE;
}

function standing(): Pose {
  return {
    hip: STANDING_HIP,
    ahead: 0,
    lean: 0.03,
    curl: 0.03,
    nod: 0,
    hands: [shoulder(-0.12, -0.96), shoulder(0.1, -0.96)],
    feet: null,
    footholds: [null, null],
    pace: 13,
  };
}

export function createFigure(id: number, random: () => number): Figure {
  const heading = random() < 0.5 ? -1 : 1;
  const size = 0.93 + random() * 0.14;
  const tempo = 0.85 + random() * 0.4;
  const nerve = random();
  const gloom = random();
  const foot = (): Foot => ({ x: 0, y: 0, step: -1, fromX: 0, fromY: 0 });
  return {
    ...createBody(size, heading),
    id,
    mode: "limp",
    tempo,
    nerve,
    gloom,
    carriage: carriageOf(nerve, gloom, tempo),
    depth: random() * 2 - 1,
    depthGoal: random() * 2 - 1,
    rootX: 0,
    ground: 0,
    speed: 0,
    wish: 0,
    hurry: 1,
    height: 0,
    climb: 0,
    airborne: false,
    landed: 0,
    heading,
    turn: heading,
    stride: 0,
    feet: [foot(), foot()],
    pose: standing(),
    goal: standing(),
    hands: [
      { x: 0, y: 0 },
      { x: 0, y: 0 },
    ],
    targetX: new Float64Array(JOINTS),
    targetY: new Float64Array(JOINTS),
    strength: 0,
    perch: null,
    perchOn: null,
    load: 0,
    script: null,
    role: null,
    tries: 0,
    last: "",
    claim: 0,
    out: 0,
    limpFor: 0,
    stillFor: 0,
    startled: 0,
    mood: "calm",
    look: null,
    gazeX: heading * 0.6,
    gazeY: 0,
    blink: random() * 4,
    popped: 1,
    free: false,
    visitor: false,
    age: 0,
  };
}

/** The joint of a bent limb, from its two ends. `way` picks which side it bends to. */
function bend(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  length: number,
  way: number
): Spot {
  const dx = bx - ax;
  const dy = by - ay;
  const distance = Math.hypot(dx, dy) || 0.001;
  const half = Math.min(distance / 2, length);
  const out = Math.sqrt(length * length - half * half) * way;
  return {
    x: ax + (dx / distance) * half + (dy / distance) * out,
    y: ay + (dy / distance) * half - (dx / distance) * out,
  };
}

/** Puts the pose back to standing at ease; a script then changes what it needs, every step. */
export function resetGoal(figure: Figure) {
  const breath = Math.sin(figure.age * 2.1 * figure.tempo + figure.id);
  figure.goal = standing();
  // whoever's still getting up has no airs yet
  if (figure.mode === "up") {
    const { hip, lean, curl, nod, hands } = figure.carriage;
    Object.assign(figure.goal, { lean, curl, nod, hands });
    figure.goal.hip += hip;
  }
  figure.goal.hip += breath * 0.35 - 0.4 - figure.gloom * 0.8;
  figure.goal.curl += figure.gloom * 0.12 + breath * 0.01;
  figure.wish = 0;
  figure.hurry = 1;
  figure.mood = "calm";
  figure.look = null;
}

/** Drops the figure's feet, hands and pose where its body is, before its muscles take hold. */
export function takeHold(figure: Figure, ground: number) {
  const { x, y } = figure;
  figure.rootX = x[HIP];
  figure.ground = ground;
  figure.speed = 0;
  figure.height = 0;
  figure.climb = 0;
  figure.airborne = false;
  figure.stride = 0;
  figure.turn = figure.heading;
  figure.facing = figure.heading;
  figure.perch = null;
  figure.perchOn = null;
  [FOOT_A, FOOT_B].forEach((joint, i) => {
    Object.assign(figure.feet[i], { x: x[joint], y: y[joint], step: -1 });
  });
  [HAND_A, HAND_B].forEach((joint, i) => {
    figure.hands[i].x = x[joint] - figure.rootX;
    figure.hands[i].y = y[joint] - ground;
  });
  figure.targetX.set(x);
  figure.targetY.set(y);
}

/** Lets every muscle go. */
export function goLimp(figure: Figure, out: number) {
  figure.mode = "limp";
  figure.strength = 0;
  figure.lift = 0;
  figure.limp = true;
  figure.solid = true;
  figure.overWall = false;
  figure.script = null;
  figure.role = null;
  figure.perch = null;
  figure.perchOn = null;
  figure.claim = 0;
  figure.out = out;
  figure.limpFor = 0;
  figure.stillFor = 0;
  figure.facing = figure.turn < 0 ? -1 : 1;
  figure.heading = figure.facing;
}

/** Walks, jumps and turns the figure's root, then works out where each joint should be. */
export function poseFigure(
  figure: Figure,
  groundAt: (x: number, from: number) => number
) {
  const { goal, pose, size, tempo } = figure;

  // sideways: it speeds up and slows down with some weight to it
  const push = (figure.hurry > 1 ? 620 : 380) * tempo * STEP;
  if (!figure.airborne) {
    figure.speed += clamp(figure.wish - figure.speed, -push, push);
  }
  figure.turn += clamp(figure.heading - figure.turn, -9 * STEP, 9 * STEP);
  figure.facing = figure.turn < 0 ? -1 : 1;

  if (figure.perch) {
    const spot = figure.perch();
    figure.rootX = spot.x;
    figure.ground = spot.y;
  } else {
    figure.rootX += figure.speed * STEP;
    const under = groundAt(figure.rootX, figure.ground);
    figure.ground += clamp((under - figure.ground) * 14, -260, 380) * STEP;
  }
  figure.landed = 0;
  if (figure.airborne) {
    figure.height += figure.climb * STEP;
    figure.climb -= GRAVITY * STEP;
    if (figure.height <= 0) {
      figure.landed = -figure.climb;
      figure.height = 0;
      figure.climb = 0;
      figure.airborne = false;
      figure.speed *= 0.4;
      figure.feet.forEach((foot, i) => {
        foot.x = figure.rootX + figure.turn * (i ? 7 : -7);
        foot.y = figure.ground;
        foot.step = -1;
      });
    }
  }

  // ease the pose along
  const rate = 1 - Math.exp(-goal.pace * tempo * STEP);
  pose.hip = mix(pose.hip, goal.hip, rate);
  pose.ahead = mix(pose.ahead, goal.ahead, rate);
  pose.lean = mix(pose.lean, goal.lean, rate);
  pose.curl = mix(pose.curl, goal.curl, rate);
  pose.nod = mix(pose.nod, goal.nod, rate);

  const base = figure.ground - figure.height;
  walk(figure, groundAt);

  const hipX = figure.rootX + figure.turn * pose.ahead * size;
  let hipHeight = pose.hip * size;
  // legs don't stretch: over a long stride the hips dip, which is where a walk gets its weight
  if (!figure.airborne && !goal.feet) {
    figure.feet.forEach((foot, i) => {
      if (goal.footholds[i]) return;
      const reach = (foot.step < 0 ? 0.995 : 1.05) * LEG_LENGTH * size;
      const away = Math.min(Math.abs(foot.x - hipX), reach * 0.8);
      const most = Math.sqrt(reach * reach - away * away) + 4 + (base - foot.y);
      hipHeight = Math.min(hipHeight, Math.max(most, 12));
    });
  }
  const hipY = base - hipHeight;

  const { targetX: tx, targetY: ty } = figure;
  const set = (joint: number, x: number, y: number) => {
    tx[joint] = x;
    ty[joint] = y;
  };
  const upper = pose.lean + pose.curl;
  const neckAngle = upper + pose.nod;
  set(HIP, hipX, hipY);
  set(
    CHEST,
    hipX + Math.sin(pose.lean) * figure.turn * SPINE * size,
    hipY - Math.cos(pose.lean) * SPINE * size
  );
  set(
    NECK,
    tx[CHEST] + Math.sin(upper) * figure.turn * SPINE * size,
    ty[CHEST] - Math.cos(upper) * SPINE * size
  );
  set(
    HEAD,
    tx[NECK] + Math.sin(neckAngle) * figure.turn * NECK_LENGTH * size,
    ty[NECK] - Math.cos(neckAngle) * NECK_LENGTH * size
  );

  // hands are eased along relative to the figure, whatever they're reaching for
  const handRate = 1 - Math.exp(-(goal.pace + 5) * tempo * STEP);
  const swing = figure.facing;
  goal.hands.forEach((reach, i) => {
    let x = reach.x;
    let y = reach.y;
    if (reach.from === "shoulder") {
      x = tx[NECK] + figure.turn * reach.x * ARM_LENGTH * size;
      y = ty[NECK] - reach.y * ARM_LENGTH * size;
    } else if (reach.from === "ground") {
      x = figure.rootX + figure.turn * reach.x * size;
      y = base - reach.y * size;
    }
    const hand = figure.hands[i];
    hand.x += (x - figure.rootX - hand.x) * handRate;
    hand.y += (y - base - hand.y) * handRate;
    const dx = figure.rootX + hand.x - tx[NECK];
    const dy = base + hand.y - ty[NECK];
    const far = Math.hypot(dx, dy) || 1;
    const fit = Math.min(1, (ARM_LENGTH * size * 0.995) / far);
    set(i ? HAND_B : HAND_A, tx[NECK] + dx * fit, ty[NECK] + dy * fit);
    const elbow = bend(
      tx[NECK],
      ty[NECK],
      tx[i ? HAND_B : HAND_A],
      ty[i ? HAND_B : HAND_A],
      ARM * size,
      -swing
    );
    set(i ? ELBOW_B : ELBOW_A, elbow.x, elbow.y);
  });

  figure.feet.forEach((foot, i) => {
    let x = foot.x;
    let y = foot.y - 4.2 * size;
    const hold = goal.footholds[i];
    if (hold) {
      foot.x += (hold.x - foot.x) * handRate;
      foot.y += (hold.y - foot.y) * handRate;
      foot.step = -1;
      x = foot.x;
      y = foot.y;
    } else if (goal.feet) {
      const place = goal.feet[i];
      foot.x += (figure.rootX + figure.turn * place.x * size - foot.x) * rate;
      foot.y += (base - place.y * size - foot.y) * rate;
      foot.step = -1;
      x = foot.x;
      y = foot.y - 4.2 * size;
    } else if (figure.airborne) {
      // legs trail on the way up and reach for the ground on the way down
      const rising = clamp(figure.climb / 250, -1, 1);
      const back = i ? 5 : -7 - rising * 5;
      foot.x += (hipX + figure.turn * back * size - foot.x) * handRate * 1.6;
      foot.y +=
        (hipY + (28 - Math.abs(rising) * 3) * size - foot.y) * handRate * 1.6;
      x = foot.x;
      y = foot.y;
    }
    const dx = x - hipX;
    const dy = y - hipY;
    const far = Math.hypot(dx, dy) || 1;
    const fit = Math.min(1, (LEG_LENGTH * size * 0.998) / far);
    set(i ? FOOT_B : FOOT_A, hipX + dx * fit, hipY + dy * fit);
    const knee = bend(
      hipX,
      hipY,
      tx[i ? FOOT_B : FOOT_A],
      ty[i ? FOOT_B : FOOT_A],
      LEG * size,
      swing
    );
    set(i ? KNEE_B : KNEE_A, knee.x, knee.y);
  });
}

/**
 * Steps the feet. Moving, each foot is planted at one spot while the body passes over it, then
 * swings to where the next one will be, so feet never skate. Standing, a foot only shuffles back
 * under the body once it has been left behind.
 */
function walk(figure: Figure, groundAt: (x: number, from: number) => number) {
  const { feet, goal, size, speed } = figure;
  if (figure.airborne || goal.feet) return;
  const pace = Math.abs(speed);
  const land = (x: number) =>
    figure.perch ? figure.ground : groundAt(x, figure.ground);

  if (pace > 14 && !figure.perch) {
    const running = clamp((pace - 95) / 90, 0, 1);
    const { carriage } = figure;
    const cycle =
      mix((44 + pace * 0.14) * carriage.stride, 104, running) * size;
    const planted = mix(0.6, 0.4, running);
    const way = Math.sign(speed);
    figure.stride = (figure.stride + (pace / cycle) * STEP) % 1;
    feet.forEach((foot, i) => {
      const phase = (figure.stride + i * 0.5) % 1;
      if (phase < planted) {
        if (foot.step >= 0) {
          foot.step = -1;
          foot.y = land(foot.x);
        }
        return;
      }
      if (foot.step < 0) {
        foot.fromX = foot.x;
        foot.fromY = foot.y;
      }
      foot.step = (phase - planted) / (1 - planted);
      const left = (1 - foot.step) * (1 - planted) * cycle;
      const next = figure.rootX + way * (left + (cycle * planted) / 2);
      const swing = ease(foot.step);
      const ground = land(next);
      foot.x = mix(foot.fromX, next, swing);
      foot.y =
        mix(foot.fromY, ground, swing) -
        Math.sin(foot.step * Math.PI) * mix(7, 15, running) * size;
    });

    // arms swing against the legs, straight at a walk and bent at a run. A script's hands win
    const swing = Math.sin(figure.stride * Math.PI * 2) * figure.facing * way;
    const own = goal.hands === carriage.hands;
    const free =
      (own && (carriage.swing > 0 || running > 0.4)) ||
      (goal.hands[0].from === "shoulder" && goal.hands[0].y === -0.96);
    if (free) {
      const wide =
        mix(0.42 * (own ? carriage.swing || 1 : 1), 0.62, running) * swing;
      const bent = own ? Math.max(running, carriage.bend) : running;
      const sag = own ? (carriage.lean + carriage.curl) * 0.5 : 0;
      goal.hands = [
        shoulder(
          mix(-0.05, 0.18, bent) + sag + wide,
          mix(-0.9, -0.42, bent) + Math.max(0, swing) * bent * 0.35
        ),
        shoulder(
          mix(0, 0.18, bent) + sag - wide,
          mix(-0.9, -0.42, bent) + Math.max(0, -swing) * bent * 0.35
        ),
      ];
    }
    goal.lean += way * figure.facing * mix(0.07, 0.3, running);
    goal.nod -= mix(0, 0.2, running);
    // up over each planted foot, and down into the next
    goal.hip +=
      Math.cos(figure.stride * Math.PI * 4) * mix(-0.6, 2.6, running) -
      running * 1.6;
    return;
  }

  figure.stride = 0.05;
  feet.forEach((foot, i) => {
    const home = figure.rootX + figure.turn * (i ? 6 : -6) * size;
    if (foot.step >= 0) {
      foot.step = Math.min(1, foot.step + STEP / 0.2);
      foot.x = mix(foot.fromX, home, ease(foot.step));
      foot.y =
        mix(foot.fromY, land(home), foot.step) -
        Math.sin(foot.step * Math.PI) * 5 * size;
      if (foot.step >= 1) foot.step = -1;
    } else if (
      feet[1 - i].step < 0 &&
      Math.abs(foot.x - home) > (figure.perch ? 5 : 8) * size
    ) {
      foot.step = 0;
      foot.fromX = foot.x;
      foot.fromY = foot.y;
    } else {
      foot.y += (land(foot.x) - foot.y) * Math.min(1, 14 * STEP);
    }
  });
}

/** Pulls each joint toward its target. The physics that follows may well disagree. */
export function drive(
  figure: Figure,
  beforeX: Float64Array,
  beforeY: Float64Array
) {
  const { x, y, vx, vy, targetX, targetY, strength } = figure;
  const grip = strength * strength * 0.55;
  figure.lift = strength;
  for (let i = 0; i < JOINTS; i++) {
    const goX =
      clamp((targetX[i] - beforeX[i]) / STEP, -700, 700) +
      clamp((targetX[i] - x[i]) * PULL, -520, 520);
    const goY =
      clamp((targetY[i] - beforeY[i]) / STEP, -700, 700) +
      clamp((targetY[i] - y[i]) * PULL, -520, 520);
    vx[i] += (goX - vx[i]) * grip;
    vy[i] += (goY - vy[i]) * grip;
  }
}

/**
 * Swings a falling figure's limbs about without changing where it's headed: whatever the hands and
 * feet gain, the trunk gives back.
 */
export function flail(figure: Figure, force: number) {
  const { x, y, vx, vy, age, id, size } = figure;
  const spinX = x[NECK] - x[HIP];
  const spinY = y[NECK] - y[HIP];
  const length = Math.hypot(spinX, spinY) || 1;
  const ux = spinX / length;
  const uy = spinY / length;
  let givenX = 0;
  let givenY = 0;
  const swing = (joint: number, from: number, side: number, up: number) => {
    const goX = x[from] + (ux * up - uy * side) * size;
    const goY = y[from] + (uy * up + ux * side) * size;
    const pullX = ((goX - x[joint]) * 14 - (vx[joint] - vx[from])) * force;
    const pullY = ((goY - y[joint]) * 14 - (vy[joint] - vy[from])) * force;
    vx[joint] += pullX;
    vy[joint] += pullY;
    givenX += pullX;
    givenY += pullY;
  };
  const beat = age * 15 * figure.tempo + id * 1.7;
  swing(HAND_A, NECK, Math.cos(beat) * 21, Math.sin(beat) * 21);
  swing(HAND_B, NECK, -Math.cos(beat + 1) * 21, -Math.sin(beat + 1) * 21);
  swing(FOOT_A, HIP, 10 + Math.sin(beat * 0.8) * 17, -22);
  swing(FOOT_B, HIP, -4 - Math.sin(beat * 0.8) * 17, -22);
  for (const joint of [HEAD, NECK, CHEST, HIP]) {
    vx[joint] -= givenX * 0.12;
    vy[joint] -= givenY * 0.12;
  }
}
