import {
  at,
  clamp,
  ease,
  goLimp,
  mix,
  onGround,
  shoulder,
  STANDING_HIP,
  type Figure,
  type Mood,
  type Pose,
  type Script,
  type Spot,
} from "@/components/sandbox/artifacts/breakout-figure";
import {
  CHEST,
  HAND_A,
  HAND_B,
  HEAD,
  HIP,
  JOINTS,
  NECK,
  STEP,
  WALL_HEIGHT,
  WALL_THICKNESS,
} from "@/components/sandbox/artifacts/breakout-physics";
import {
  makeNoise,
  speak,
} from "@/components/sandbox/artifacts/breakout-sound-events";
import {
  crowdOf,
  heapAt,
  isInside,
  openSide,
  puff,
  rattle,
  type World,
} from "@/components/sandbox/artifacts/breakout-world";

/**
 * What the figures do. Each one follows a script: a generator that sets the pose it wants for one
 * step, then yields. When there are enough of them, a plan hands out scripts that fit together.
 */

// how many it takes before they start helping each other
export const LADDER_CREW = 6;
export const RAM_CREW = 12;

export interface Plan {
  kind: "ladder" | "ram" | "heap";
  side: -1 | 1;
  script: Script;
}

type Goal = Partial<Pose> & { mood?: Mood; look?: Spot | null };

/** Asks for a pose for this step, over the one it has at ease. */
function strike(figure: Figure, { mood, look, ...pose }: Goal) {
  Object.assign(figure.goal, pose);
  if (mood) figure.mood = mood;
  if (look !== undefined) figure.look = look;
}

/** Runs for some seconds, handing over how far through it is, 0 to 1, and the seconds so far. */
function* during(
  seconds: number,
  act?: (t: number, elapsed: number) => void
): Script {
  for (let elapsed = 0; elapsed < seconds; elapsed += STEP) {
    act?.(elapsed / seconds, elapsed);
    yield;
  }
}

const between = (world: World, low: number, high: number) =>
  low + world.random() * (high - low);

/** Whether it's time again for something that happens every so many seconds. */
const every = (elapsed: number, seconds: number) => elapsed % seconds < STEP;

/** Heads for a spot, and stops there. Gives up if it's taking too long. */
function* go(
  figure: Figure,
  x: number | (() => number),
  speed: number,
  act?: () => void
): Script {
  const goal = () => (typeof x === "number" ? x : x());
  const patience = Math.abs(goal() - figure.rootX) / speed + 2.5;
  for (let spent = 0; spent < patience; spent += STEP) {
    const left = goal() - figure.rootX;
    if (Math.abs(left) < 3 && Math.abs(figure.speed) < 30) return;
    if (Math.abs(left) > 8) figure.heading = Math.sign(left);
    figure.wish = clamp(left * 7, -speed, speed);
    figure.hurry = speed > 120 ? 2 : 1;
    act?.();
    yield;
  }
}

/** Moves at once to a spot that's moving itself, feet and all. */
function follow(figure: Figure, x: number) {
  figure.speed = clamp((x - figure.rootX) / STEP / 6, -330, 330);
  figure.wish = figure.speed;
}

/**
 * Jumps, reaching up on the way. `drift` is how fast it travels sideways.
 */
function* jump(
  figure: Figure,
  force: number,
  drift = 0,
  act?: () => void
): Script {
  yield* during(0.17, () =>
    strike(figure, {
      hip: 21,
      lean: 0.42,
      curl: 0.25,
      pace: 22,
      hands: [shoulder(-0.75, -0.55), shoulder(-0.6, -0.65)],
    })
  );
  figure.airborne = true;
  figure.climb = force;
  figure.speed = drift;
  while (figure.airborne) {
    strike(figure, {
      hip: 35,
      lean: 0.04,
      pace: 20,
      hands: [shoulder(0.2, 0.95), shoulder(0.38, 0.9)],
    });
    act?.();
    yield;
  }
  yield* land(figure);
}

/** Takes up the shock of landing in the knees. */
function* land(figure: Figure): Script {
  const deep = clamp(figure.landed / 420, 0.25, 1);
  yield* during(0.12 + deep * 0.1, () =>
    strike(figure, {
      hip: mix(30, 15, deep),
      lean: mix(0.2, 0.75, deep),
      curl: 0.25,
      pace: 26,
      hands: [shoulder(-0.5, -0.4), shoulder(0.6, -0.5)],
    })
  );
}

// getting up, and taking cover

/** Up from wherever it landed: hands under, onto all fours, one knee, and a wobble at the top. */
export function* getUpScript(world: World, figure: Figure): Script {
  const { random } = world;
  const slow = 1 / figure.tempo + figure.gloom * 0.35;
  const groggy = between(world, 0.15, 0.75);
  let stuck = 0;
  // the muscles come back a little at a time, from however it's lying
  const firm = (low: number, high: number, t: number) => {
    figure.strength = mix(low, high, t);
    // pinned under the others: it squirms, then finds a way out from between them
    const off = Math.hypot(
      figure.x[HIP] - figure.targetX[HIP],
      figure.y[HIP] - figure.targetY[HIP]
    );
    stuck = off > 9 ? stuck + STEP : 0;
    if (stuck > 0.5) figure.solid = false;
  };

  yield* during(0.5 * slow, (t) => {
    firm(0.12, 0.4, t);
    strike(figure, {
      hip: 7,
      ahead: 0,
      lean: 1.42,
      curl: 0.05,
      nod: -0.35,
      pace: 8,
      hands: [onGround(29, 3), onGround(34, 3)],
      feet: [
        { x: -31, y: 0 },
        { x: -27, y: 0 },
      ],
    });
  });
  const allFours = (t: number) => ({
    hip: 20,
    ahead: 0,
    lean: 1.12,
    curl: 0.12,
    pace: 7,
    hands: [onGround(24, 3), onGround(30, 3)] as Pose["hands"],
    feet: [
      { x: -18, y: 0 },
      { x: -13, y: 0 },
    ] as Pose["feet"],
    // shaking it off
    nod: 0.35 + Math.sin(t * 17) * 0.16,
  });
  makeNoise(world, "creak", figure, 0.5);
  yield* during(0.5 * slow, (t) => {
    firm(0.4, 0.62, t);
    strike(figure, { ...allFours(0), nod: 0.4 });
  });
  yield* during(groggy * slow, (t, elapsed) => {
    firm(0.62, 0.66, t);
    strike(figure, allFours(elapsed));
  });
  makeNoise(world, "creak", figure, 0.7);
  yield* during(0.42 * slow, (t) => {
    firm(0.65, 0.8, t);
    // anyone lying across its back has slid off by now
    if (t > 0.5) figure.solid = false;
    strike(figure, {
      hip: 22,
      ahead: -1,
      lean: 0.72,
      curl: 0.2,
      nod: -0.1,
      pace: 9,
      hands: [onGround(17, 4), onGround(17, 22)],
      feet: [
        { x: -19, y: 0 },
        { x: 13, y: 0 },
      ],
    });
  });
  makeNoise(world, "creak", figure, 0.4);
  yield* during(0.4 * slow, (t) => {
    firm(0.8, 0.95, t);
    strike(figure, {
      hip: 29,
      ahead: 3,
      lean: 0.6,
      curl: 0.25,
      nod: -0.2,
      pace: 8,
      hands: [shoulder(-0.2, -0.85), onGround(12, 25)],
      feet: [
        { x: -9, y: 0 },
        { x: 9, y: 0 },
      ],
    });
  });

  // the odd one overdoes it, and goes straight back down
  const topples = random() < 0.12 && figure.last !== "topple";
  figure.last = topples ? "topple" : "getup";
  const sway = random() < 0.5 ? -1 : 1;
  if (topples) speak(world, figure, "uhoh");
  else if (Math.random() < 0.3) makeNoise(world, "dizzy", figure, 0.2);
  yield* during((topples ? 0.75 : 0.95) * slow, (t, elapsed) => {
    firm(0.95, 1, t);
    const wobble = topples ? t * t * 1.5 : 1 - t;
    const tilt = Math.sin(elapsed * 8.5) * wobble * sway;
    strike(figure, {
      hip: STANDING_HIP - wobble * 2,
      ahead: tilt * 5,
      lean: 0.03 + tilt * 0.17,
      curl: tilt * -0.12,
      nod: tilt * -0.1,
      pace: 10,
      hands: [
        shoulder(-0.55 - tilt * 0.3, -0.45 + tilt * 0.5),
        shoulder(0.6 - tilt * 0.3, -0.45 - tilt * 0.5),
      ],
    });
  });
  if (topples) {
    goLimp(figure, 0.7 + random());
    for (let i = 0; i <= CHEST; i++) figure.vx[i] += sway * figure.turn * 90;
  }
}

/** Someone's falling from right above: down with the head, or a hurried step out of the way. */
export function* coverScript(
  world: World,
  figure: Figure,
  falling: Figure
): Script {
  const away = figure.rootX < falling.x[CHEST] ? -1 : 1;
  const runs = world.random() < 0.35 + figure.nerve * 0.35;
  speak(world, figure, "alarm", 0.7);
  yield* during(0.16, () =>
    strike(figure, {
      mood: "scared",
      hip: 30,
      lean: -0.12,
      pace: 24,
      look: { x: falling.x[HEAD], y: falling.y[HEAD] },
      hands: [shoulder(0.5, 0.35), shoulder(0.75, 0.2)],
    })
  );
  yield* during(runs ? 0.55 : 0.8, () => {
    if (runs) {
      figure.wish = away * 190;
      figure.heading = away;
      figure.hurry = 2;
    }
    strike(figure, {
      mood: "scared",
      hip: runs ? 30 : 18,
      lean: runs ? 0.3 : 0.55,
      curl: 0.35,
      nod: 0.35,
      pace: 22,
      hands: [shoulder(0.05, 0.62), shoulder(0.36, 0.6)],
    });
  });
}

// on its own

/** What one does left to itself: one attempt after another, with a breather in between. */
export function* aloneScript(world: World, figure: Figure): Script {
  const { random } = world;
  if (figure.visitor) yield* visit(world, figure);
  if (figure.free) {
    yield* celebrate(world, figure);
    return;
  }
  const open = openSide(world);
  if (open) {
    yield* flee(world, figure, open);
    return;
  }

  yield* during(between(world, 0.15, 0.8) / figure.tempo);
  const others = world.figures.filter(
    (other) => other !== figure && other.mode === "up"
  );
  if (others.some((other) => Math.abs(other.rootX - figure.rootX) < 17)) {
    // two on one spot: this one finds another
    yield* go(figure, roomiest(world, figure, world.half - 34), 62);
  }
  // one at a time at each wall, and the nearer one first
  const side = figure.rootX < 0 ? -1 : 1;
  const taken = (wall: number) => others.some((other) => other.claim === wall);
  const wall = !taken(side) ? side : !taken(-side) ? -side : 0;
  const atWall = wall ? 1 : 0;
  // with enough others around to be worth waiting for, fewer of them knock themselves out
  const reckless = others.length + 1 >= LADDER_CREW ? 0.08 : 1;
  const { nerve, gloom, tries } = figure;

  const acts: [string, number, () => Script][] = [
    ["look", 1, () => lookAround(world, figure)],
    ["pace", 1.3, () => wander(world, figure)],
    ["push", 1.2 * atWall, () => shove(world, figure, wall)],
    ["pound", (0.7 + nerve) * atWall, () => pound(world, figure, wall)],
    [
      "charge",
      (0.2 + nerve * 1.6) * atWall * reckless,
      () => charge(world, figure, wall),
    ],
    [
      "jump",
      (0.8 + nerve * 0.6) * atWall,
      () => leapForRim(world, figure, wall),
    ],
    ["climb", (0.6 + nerve) * atWall, () => scramble(world, figure, wall)],
    ["poke", 0.9, () => poke(world, figure)],
    ["wave", world.pointer.over ? 0.9 : 0, () => waveAtPointer(world, figure)],
    [
      "slump",
      tries > 1 ? (tries - 1) * (0.4 + gloom * 1.8) * atWall : 0,
      () => slump(world, figure, wall),
    ],
  ];
  const choices = acts.filter(
    ([name, weight]) => name !== figure.last && weight > 0
  );
  let pick = random() * choices.reduce((sum, [, weight]) => sum + weight, 0);
  for (const [name, weight, act] of choices) {
    pick -= weight;
    if (pick > 0) continue;
    figure.last = name;
    if (!["look", "pace", "poke", "wave"].includes(name)) figure.claim = wall;
    yield* act();
    figure.claim = 0;
    return;
  }
}

function* lookAround(world: World, figure: Figure): Script {
  const { half, random } = world;
  const scratches = random() < 0.45;
  const looks = 2 + Math.floor(random() * 2);
  speak(world, figure, Math.random() < 0.6 ? "hum" : "ask", 0.3);
  for (let i = 0; i < looks; i++) {
    const side = random() < 0.5 ? -1 : 1;
    figure.heading = side;
    const spot = {
      x: side * half * between(world, 0.4, 1),
      y: -WALL_HEIGHT - random() * 90,
    };
    yield* during(between(world, 0.6, 1.2), (_, elapsed) => {
      if (scratches && every(elapsed, 0.29)) {
        makeNoise(world, "scratch", figure, 0);
      }
      strike(figure, {
        look: spot,
        nod: -0.42,
        lean: -0.05,
        hands: [
          shoulder(-0.12, -0.96),
          scratches
            ? shoulder(-0.02 + Math.sin(elapsed * 22) * 0.07, 0.92)
            : shoulder(0.24, 0.7),
        ],
      });
    });
  }
}

function* wander(world: World, figure: Figure): Script {
  const { half } = world;
  const turns = 1 + Math.floor(world.random() * 3);
  for (let i = 0; i < turns; i++) {
    const spot = roomiest(world, figure, half - 34);
    yield* go(figure, spot, between(world, 50, 70) * figure.carriage.speed);
    chat(world, figure);
    yield* during(between(world, 0.25, 0.8));
  }
}

/** A few words with whoever's standing nearest, if anyone is. It's only heard. */
function chat(world: World, figure: Figure) {
  const friend = world.figures.find(
    (other) =>
      other !== figure &&
      other.mode === "up" &&
      !other.role &&
      Math.abs(other.rootX - figure.rootX) < 95
  );
  if (!friend) {
    speak(world, figure, "hum", 0.2);
    return;
  }
  if (Math.random() < 0.4) return;
  speak(world, figure, Math.random() < 0.3 ? "greet" : "ask");
  speak(world, friend, Math.random() < 0.2 ? "grumble" : "reply", 0.9, figure);
  speak(world, figure, "agree", 0.4, friend);
}

/** The emptiest of a few spots, so they don't all stand in one place. */
function roomiest(world: World, figure: Figure, reach: number) {
  let best = 0;
  let most = -1;
  for (let i = 0; i < 4; i++) {
    const x = (world.random() * 2 - 1) * reach;
    const room = Math.min(
      70,
      ...world.figures
        .filter((other) => other !== figure && other.mode === "up")
        .map((other) => Math.abs(other.rootX - x))
    );
    if (room > most) {
      most = room;
      best = x;
    }
  }
  return best;
}

/** Leans on a wall with everything it has. The feet slip first. */
function* shove(world: World, figure: Figure, side: number): Script {
  const wall = side * world.half;
  yield* go(figure, wall - side * 34, 62);
  figure.heading = side;
  figure.tries++;
  const heaves = 2 + Math.floor(world.random() * 3);
  for (let i = 0; i < heaves; i++) {
    yield* during(0.4, () =>
      strike(figure, {
        ahead: 2,
        lean: 0.3,
        hands: [at(wall - side * 4, -53), at(wall - side * 4, -61)],
        feet: [
          { x: -11, y: 0 },
          { x: 4, y: 0 },
        ],
      })
    );
    rattle(world, side, 0.1);
    makeNoise(world, "shove", figure, 0.5);
    speak(world, figure, "strain", 0.6);
    yield* during(between(world, 0.7, 1.1), (t, elapsed) => {
      // the feet going out from under it
      if (elapsed > 0.2 && every(elapsed, 0.23)) {
        makeNoise(world, "scuff", figure, t * 0.6);
      }
      strike(figure, pushing(wall, side, t, elapsed));
    });
  }
  yield* sigh(world, figure);
}

const pushing = (
  wall: number,
  side: number,
  t: number,
  elapsed: number
): Goal => ({
  mood: "effort",
  hip: mix(31, 26, t),
  ahead: 5,
  lean: 0.62 + Math.sin(elapsed * 34) * 0.012,
  curl: 0.05,
  nod: 0.25,
  hands: [at(wall - side * 4, -44), at(wall - side * 4, -53)],
  feet: [
    { x: mix(-15, -25, t * t), y: 0 },
    { x: mix(-3, -13, t), y: 0 },
  ],
});

function* sigh(world: World, figure: Figure): Script {
  speak(world, figure, Math.random() < 0.7 ? "sigh" : "grumble", 0.7);
  yield* during(0.75, (t) =>
    strike(figure, {
      mood: "sad",
      hip: STANDING_HIP - Math.sin(t * Math.PI) * 2.4,
      curl: Math.sin(t * Math.PI) * 0.4,
      nod: 0.3,
      hands: [shoulder(0.16, -0.95), shoulder(0.22, -0.95)],
    })
  );
}

function* pound(world: World, figure: Figure, side: number): Script {
  const wall = side * world.half;
  yield* go(figure, wall - side * 21, 78);
  figure.heading = side;
  figure.tries++;
  let struck = 0;
  const speed = between(world, 13, 18);
  yield* during(between(world, 1.2, 2.2), (_, elapsed) => {
    const beat = elapsed * speed;
    const blow = Math.floor(beat / Math.PI);
    if (blow > struck) {
      struck = blow;
      rattle(world, side, 0.06);
      makeNoise(world, "knock", figure, 0.45 + Math.random() * 0.3);
      if (blow % 2) puff(world, wall - side * 2, -70, 1, 40);
    }
    const fist = (phase: number) => {
      const back = Math.max(0, Math.sin(beat + phase));
      return at(wall - side * (4 + back * 17), -64 - back * 14);
    };
    strike(figure, {
      mood: "effort",
      lean: 0.12 + Math.sin(beat * 2) * 0.05,
      nod: -0.25,
      pace: 24,
      hands: [fist(0), fist(Math.PI)],
      look: { x: wall, y: -120 },
    });
  });
  // did anybody hear?
  speak(world, figure, "ask", 0.6);
  yield* during(0.8, () =>
    strike(figure, {
      lean: 0.32,
      nod: 0.1,
      hands: [shoulder(-0.1, -0.95), at(wall - side * 4, -66)],
    })
  );
}

/** Backs up, paws the ground, and runs at the wall. The wall wins. */
function* charge(world: World, figure: Figure, side: number): Script {
  const wall = side * world.half;
  const run = Math.min(world.half * 1.5, between(world, 150, 260));
  yield* go(figure, wall - side * run, 82);
  figure.heading = side;
  figure.tries++;
  speak(world, figure, "grumble", 0.5);
  yield* during(0.75, (_, elapsed) => {
    // as the foot comes back down
    if (every(elapsed + 0.19, 0.37)) makeNoise(world, "scuff", figure, 0.8);
    strike(figure, {
      mood: "effort",
      hip: 27,
      ahead: -2,
      lean: 0.42,
      nod: -0.3,
      hands: [shoulder(0.3, -0.5), shoulder(-0.4, -0.5)],
      feet: [
        {
          x: -15 + Math.max(0, Math.sin(elapsed * 17)) * 11,
          y: Math.max(0, Math.cos(elapsed * 17)) * 4,
        },
        { x: 7, y: 0 },
      ],
      look: { x: wall, y: -60 },
    });
  });
  const patience = run / 150 + 1;
  for (let spent = 0; spent < patience; spent += STEP) {
    if ((wall - figure.rootX) * side < 24) break;
    figure.wish = side * 275;
    figure.hurry = 2;
    strike(figure, { mood: "effort" });
    yield;
  }
  if (Math.abs(figure.speed) < 120) return;
  rattle(world, side, 0.75);
  makeNoise(world, "bang", figure, Math.abs(figure.speed) / 300);
  speak(world, figure, "ouch", 0.6);
  world.shake = Math.max(world.shake, 2);
  puff(world, wall - side * 6, -55, 5, 90, "spark");
  puff(world, wall - side * 4, -50, 5, 60);
  goLimp(figure, between(world, 0.8, 2));
  figure.hot = true;
  for (let i = 0; i < JOINTS; i++) {
    // flat against it, then off backward, head last
    figure.vx[i] = -side * between(world, 70, 125);
    figure.vy[i] = -between(world, 90, 170) - (i > HIP ? 60 : 0);
  }
}

function* leapForRim(world: World, figure: Figure, side: number): Script {
  const wall = side * world.half;
  yield* go(figure, wall - side * 25, 70);
  figure.heading = side;
  figure.tries++;
  const rim = { x: wall, y: -WALL_HEIGHT };
  yield* during(0.55, () =>
    strike(figure, { look: rim, nod: -0.45, lean: -0.06 })
  );
  const hops = 2 + Math.floor(world.random() * 3);
  for (let i = 0; i < hops; i++) {
    speak(world, figure, "strain", 0.35);
    yield* jump(figure, between(world, 270, 340), 0, () =>
      strike(figure, {
        look: rim,
        nod: -0.35,
        mood: "effort",
        hands: [
          at(wall - side * 5, figure.ground - figure.height - 92),
          at(wall - side * 5, figure.ground - figure.height - 86),
        ],
      })
    );
    yield* during(between(world, 0.12, 0.45), () =>
      strike(figure, { look: rim, nod: -0.4 })
    );
  }
  yield* sigh(world, figure);
}

/** Jumps at the wall and climbs on nothing at all, for as long as that works. */
function* scramble(world: World, figure: Figure, side: number): Script {
  const wall = side * world.half;
  const face = wall - side * 5;
  yield* go(figure, wall - side * 52, 80);
  figure.heading = side;
  figure.tries++;
  yield* during(0.17, () =>
    strike(figure, { hip: 21, lean: 0.4, pace: 22, mood: "effort" })
  );
  // up onto the wall, by its own perch, so nothing pulls it down until it slips
  const from = figure.rootX;
  let up = 0;
  let across = 0;
  figure.perch = () => ({
    x: mix(from, wall - side * 21, across),
    y: -up,
  });
  const holds = (reach: number, spread: number) => ({
    hands: [
      at(face, -up - 74 - spread * reach),
      at(face, -up - 74 + spread * reach),
    ] as Pose["hands"],
    footholds: [
      { x: face, y: -up - 14 + spread * 8 },
      { x: face, y: -up - 14 - spread * 8 },
    ] as Pose["footholds"],
  });
  yield* during(0.24, (t) => {
    up = Math.sin((t * Math.PI) / 2) * 34;
    across = t;
    strike(figure, { ...holds(0, 0), hip: 32, pace: 24, mood: "effort" });
  });
  puff(world, face, -80, 2, 40);
  makeNoise(world, "grip", figure, 0.6);
  speak(world, figure, "strain", 0.4);
  const top = between(world, 52, 80);
  const speed = between(world, 20, 25);
  yield* during(between(world, 0.8, 1.2), (t, elapsed) => {
    up = mix(34, top, Math.sin((t * Math.PI) / 2));
    if (every(elapsed, Math.PI / speed)) {
      makeNoise(world, "scratch", figure, 0.5 + Math.random() * 0.4);
    }
    strike(figure, {
      ...holds(15, Math.sin(elapsed * speed)),
      hip: 31,
      lean: 0.1,
      nod: -0.3,
      pace: 26,
      mood: "effort",
      look: { x: wall, y: -WALL_HEIGHT },
    });
  });
  // the moment it notices
  speak(world, figure, "uhoh", 0.8);
  yield* during(0.4, () =>
    strike(figure, {
      ...holds(4, 1),
      hip: 31,
      pace: 20,
      mood: "scared",
      look: { x: wall - side * 60, y: 0 },
      nod: 0.35,
    })
  );
  const start = up;
  let slip = 0;
  while (up > 0) {
    slip += 190 * STEP;
    up = Math.max(0, up - slip * STEP);
    makeNoise(world, "slide", figure, slip / 170);
    strike(figure, {
      hip: 31,
      lean: -0.06,
      nod: -0.2,
      pace: 22,
      mood: "sad",
      hands: [
        at(face, -Math.min(start + 78, up + 90)),
        at(face, -Math.min(start + 70, up + 84)),
      ],
      footholds: [
        { x: face - side * 2, y: -up - 6 },
        { x: face - side * 6, y: -up - 3 },
      ],
    });
    yield;
  }
  figure.perch = null;
  makeNoise(world, "land", figure, 0.4);
  yield* during(0.3, () =>
    strike(figure, { hip: 20, lean: 0.3, curl: 0.3, pace: 18, mood: "sad" })
  );
  yield* sigh(world, figure);
}

const sitting = (): Goal => ({
  mood: "sad",
  hip: 7,
  ahead: 0,
  lean: -0.1,
  curl: 0.32,
  nod: 0.42,
  pace: 6,
  hands: [onGround(17, 20), onGround(20, 17)],
  feet: [
    { x: 17, y: 0 },
    { x: 21, y: 0 },
  ],
});

/** Slides down the wall and sits there, done with it all for now. */
function* slump(world: World, figure: Figure, side: number): Script {
  yield* go(figure, side * (world.half - 15), 40, () =>
    strike(figure, { nod: 0.4, curl: 0.2, mood: "sad" })
  );
  figure.heading = -side;
  yield* during(0.3, () => strike(figure, { mood: "sad", nod: 0.35 }));
  figure.tries = 0;
  speak(world, figure, Math.random() < 0.5 ? "sigh" : "grumble", 0.8);
  yield* during(between(world, 2.4, 5), (t, elapsed) => {
    if (elapsed < 0.4) makeNoise(world, "slide", figure, 0.1);
    const breath = Math.sin(elapsed * 2) * 0.03;
    strike(figure, sitting());
    figure.goal.curl += breath;
    // up at the rim, once, in the middle of it
    if (t > 0.45 && t < 0.65) {
      strike(figure, {
        nod: -0.35,
        look: { x: -side * world.half * 0.3, y: -WALL_HEIGHT - 60 },
      });
    }
  });
  makeNoise(world, "creak", figure, 0.5);
  yield* during(0.5, () =>
    strike(figure, {
      hip: 20,
      ahead: 6,
      lean: 0.7,
      pace: 9,
      hands: [onGround(18, 15), onGround(22, 15)],
      feet: [
        { x: 2, y: 0 },
        { x: 14, y: 0 },
      ],
    })
  );
}

/** Pokes someone who's still out cold, to see if that helps. */
function* poke(world: World, figure: Figure): Script {
  const friend = world.figures.find(
    (other) =>
      other.mode === "limp" &&
      other.out > 1.2 &&
      other.stillFor > 0.4 &&
      other.y[HIP] > -22 &&
      isInside(world, other)
  );
  if (!friend) {
    yield* lookAround(world, figure);
    return;
  }
  const side = figure.rootX < friend.x[HEAD] ? 1 : -1;
  yield* go(figure, () => friend.x[HEAD] - side * 25, 75);
  figure.heading = side;
  const head = () => ({ x: friend.x[HEAD], y: friend.y[HEAD] });
  speak(world, figure, "ask", 0.7);
  yield* during(1.5, (_, elapsed) => {
    const jab = Math.max(0, Math.sin(elapsed * 15)) ** 2;
    if (every(elapsed + 0.314, 0.419)) makeNoise(world, "poke", figure);
    if (friend.mode === "limp" && jab > 0.97) friend.vx[HEAD] += side * 5;
    strike(figure, {
      hip: 19,
      ahead: 1,
      lean: 0.62,
      nod: 0.1,
      look: head(),
      hands: [
        onGround(9, 20),
        at(head().x - side * (19 - jab * 8), head().y - 3),
      ],
      feet: [
        { x: -9, y: 0 },
        { x: 9, y: 0 },
      ],
    });
  });
  if (friend.mode === "limp") friend.out = Math.min(friend.out, 0.5);
  yield* during(0.5, () => strike(figure, { look: head() }));
}

function* waveAtPointer(world: World, figure: Figure): Script {
  speak(world, figure, "greet", 0.8);
  yield* during(1.7, (_, elapsed) => {
    if (world.pointer.over && !figure.airborne) {
      const away = world.pointer.x - figure.rootX;
      if (Math.abs(away) > 12) figure.heading = Math.sign(away);
    }
    const swing = Math.sin(elapsed * 14) * 0.32;
    strike(figure, {
      look: world.pointer,
      nod: -0.3,
      lean: -0.05,
      hip: STANDING_HIP - Math.abs(swing) * 3,
      mood: "happy",
      hands: [shoulder(-0.2 - swing, 0.88), shoulder(0.3 + swing, 0.88)],
    });
  });
}

// out of the box

export type StillPose = "push" | "wonder" | "call" | "sulk";

/** Holds one pose for good, for a scene that doesn't move. */
export function* stillScript(
  world: World,
  figure: Figure,
  pose: StillPose
): Script {
  const side = figure.rootX < 0 ? -1 : 1;
  const wall = side * world.half;
  const rim = { x: wall, y: -WALL_HEIGHT - 40 };
  figure.heading = pose === "sulk" ? -side : side;
  yield* waiting(() => {
    if (pose === "push") strike(figure, pushing(wall, side, 0.7, 0));
    else if (pose === "sulk") strike(figure, sitting());
    else if (pose === "call") {
      strike(figure, {
        look: rim,
        mood: "happy",
        nod: -0.3,
        lean: -0.06,
        hands: [shoulder(-0.45, 0.85), shoulder(0.5, 0.85)],
      });
    } else {
      strike(figure, {
        look: { x: figure.rootX + side * 40, y: -WALL_HEIGHT - 80 },
        nod: -0.42,
        hands: [shoulder(-0.12, -0.96), shoulder(0.05, 0.92)],
      });
    }
  });
}

/** A hole in the wall: a moment to believe it, then out. */
function* flee(world: World, figure: Figure, side: number): Script {
  figure.heading = side;
  speak(world, figure, Math.random() < 0.5 ? "idea" : "cheer", 0.6);
  yield* during(between(world, 0.1, 0.5), () =>
    strike(figure, {
      look: { x: side * world.half, y: -60 },
      mood: "happy",
      hands: [shoulder(0.3, 0.6), shoulder(0.5, 0.6)],
    })
  );
  const speed = between(world, 185, 250);
  const beyond = side * (world.half + WALL_HEIGHT * 0.5);
  while ((beyond - figure.rootX) * side > 0) {
    if (openSide(world) !== side && isInside(world, figure)) return;
    figure.heading = side;
    figure.wish = side * speed;
    figure.hurry = 2;
    figure.mood = "happy";
    yield;
  }
  figure.free = true;
}

/** Out! A few hops, arms in the air, and off it runs. */
function* celebrate(world: World, figure: Figure): Script {
  const side = figure.rootX < 0 ? -1 : 1;
  const { random } = world;
  figure.heading = random() < 0.5 ? -side : side;
  const fists = (elapsed: number): Pose["hands"] => [
    shoulder(-0.35, 0.85 + Math.sin(elapsed * 20) * 0.1),
    shoulder(0.4, 0.85 - Math.sin(elapsed * 20) * 0.1),
  ];
  const hops = 1 + Math.floor(random() * 3);
  for (let i = 0; i < hops; i++) {
    speak(world, figure, "cheer", 0.6);
    yield* jump(figure, between(world, 170, 260), 0, () =>
      strike(figure, { mood: "happy", hands: fists(figure.age) })
    );
    if (random() < 0.5) figure.heading *= -1;
  }
  // one last look back
  if (random() < 0.35) {
    figure.heading = -side;
    yield* during(0.9, (_, elapsed) =>
      strike(figure, {
        mood: "happy",
        look: { x: 0, y: -60 },
        hands: [
          shoulder(-0.12, -0.96),
          shoulder(0.35 + Math.sin(elapsed * 15) * 0.3, 0.88),
        ],
      })
    );
  }
  figure.heading = side;
  const speed = between(world, 170, 240);
  const cheers = random() < 0.6;
  while (true) {
    figure.wish = side * speed;
    figure.hurry = 2;
    strike(figure, { mood: "happy" });
    if (cheers) strike(figure, { hands: fists(figure.age), nod: -0.2 });
    yield;
  }
}

/** Dropped outside the box to begin with: a look at it, a knock, a shrug, and home. */
function* visit(world: World, figure: Figure): Script {
  const side = figure.rootX < 0 ? -1 : 1;
  figure.visitor = false;
  figure.free = true;
  const wall = side * (world.half + WALL_THICKNESS);
  if (openSide(world) !== side) {
    yield* go(figure, wall + side * 24, 66);
    figure.heading = -side;
    for (let i = 0; i < 3; i++) {
      rattle(world, side, -0.05);
      makeNoise(world, "knock", figure, 0.35);
      yield* during(0.2, (t) =>
        strike(figure, {
          pace: 24,
          lean: 0.1,
          hands: [
            shoulder(-0.12, -0.96),
            at(wall + side * (5 + Math.sin(t * Math.PI) * 9), -64),
          ],
        })
      );
    }
    speak(world, figure, "ask");
    yield* during(0.8, () =>
      strike(figure, {
        look: { x: wall, y: -WALL_HEIGHT },
        nod: -0.4,
        lean: -0.08,
      })
    );
    speak(world, figure, "grumble", 0.5);
    yield* during(0.7, (t) => {
      const lift = Math.sin(t * Math.PI);
      strike(figure, {
        hands: [
          shoulder(-0.5 * lift, -0.8 + lift * 0.4),
          shoulder(0.7 * lift, -0.8 + lift * 0.4),
        ],
        nod: lift * 0.15,
      });
    });
  }
  figure.heading = side;
  while (true) {
    figure.wish = side * 74;
    yield;
  }
}

// together

const awake = (world: World) =>
  world.figures.filter(
    (figure) =>
      figure.mode === "up" &&
      !figure.free &&
      !figure.airborne &&
      !figure.perch &&
      isInside(world, figure)
  );

/** Decides whether there are enough of them for a plan, and carries on with the one there is. */
export function planNext(world: World) {
  const inside = world.figures.filter((figure) => isInside(world, figure));
  const { plan } = world;
  const whole = world.walls.every((wall) => wall.state === "up");

  if (
    whole &&
    inside.length >= crowdOf(world) &&
    plan?.kind !== "heap" &&
    (plan || world.rest < 0)
  ) {
    // whatever they were up to, there's no room for it now. The deeper end has a head start
    plan?.script.return();
    const lean =
      heapAt(world, world.half - 30) - heapAt(world, 30 - world.half);
    const side = lean > 0 ? 1 : -1;
    world.plan = { kind: "heap", side, script: heapPlan(world, side) };
    return;
  }
  if (plan) {
    if (plan.script.next().done) {
      world.plan = null;
      world.rest = 2.5;
    }
    return;
  }

  world.rest -= STEP;
  // they wait for the sky to clear before they try anything
  if (!whole || world.rest > 0 || world.quiet < 1.8) return;
  const crew = awake(world);
  const many = inside.length >= RAM_CREW;
  if (inside.length < LADDER_CREW || crew.length < LADDER_CREW - 1) return;
  // most of the others get a while to come round, though not forever
  const wanted = many ? Math.min(inside.length - 1, 14) : inside.length - 1;
  const patient = world.quiet < 11 || world.rest > -8;
  if (crew.length < wanted && patient) return;
  const leader = crew.reduce((a, b) => (b.nerve > a.nerve ? b : a));
  const lean = world.walls[0].damage - world.walls[1].damage;
  const side = lean !== 0 ? (lean > 0 ? -1 : 1) : world.random() < 0.5 ? -1 : 1;
  const kind = many && crew.length >= RAM_CREW - 3 ? "ram" : "ladder";
  const script =
    kind === "ram"
      ? ramPlan(world, crew, leader, side)
      : ladderPlan(world, crew, leader, side);
  world.plan = { kind, side, script };
}

/** Hands a figure its part in a plan. */
function cast(figure: Figure, role: string, script: Script) {
  figure.role = role;
  figure.script = script;
}

function dismiss(world: World, crew: Iterable<Figure>) {
  for (const figure of crew) {
    if (!figure.role) continue;
    figure.role = null;
    figure.script = null;
    // anyone left up in the air comes down the quick way
    if (figure.perch && figure.mode === "up") {
      if (figure.overWall) {
        figure.script = leapOut(world, figure, Math.sign(figure.rootX));
      } else goLimp(figure, 0.6 + world.random());
    }
  }
}

/** Waits its turn: does the same thing over and over until it's given something else to do. */
function* waiting(act: (elapsed: number) => void): Script {
  for (let elapsed = 0; ; elapsed += STEP) {
    act(elapsed);
    yield;
  }
}

/** One of them has an idea, waves the others over, and shows them where. */
function* rally(
  world: World,
  crew: Figure[],
  leader: Figure,
  side: number,
  height: number
): Script {
  const spot = { x: side * world.half, y: -height };
  const middle = clamp(leader.rootX, -world.half + 90, world.half - 90);
  function* lead(): Script {
    figureFaces(leader, -side);
    speak(world, leader, "idea");
    yield* jump(leader, 230, (middle - leader.rootX) * 1.2, () =>
      strike(leader, { mood: "happy" })
    );
    yield* during(0.95, (_, elapsed) => {
      const swing = Math.sin(elapsed * 15);
      strike(leader, {
        mood: "happy",
        hip: STANDING_HIP - Math.abs(swing) * 2,
        nod: -0.1,
        hands: [
          shoulder(-0.45 + swing * 0.35, 0.85),
          shoulder(0.45 + swing * 0.35, 0.85),
        ],
      });
    });
    leader.heading = side;
    yield* waiting((elapsed) => {
      const jab = Math.max(0, Math.sin(elapsed * 9)) * 0.12;
      const dx = spot.x - leader.x[NECK];
      const dy = leader.y[NECK] - spot.y;
      const far = Math.hypot(dx, dy) || 1;
      strike(leader, {
        look: spot,
        lean: 0.1,
        nod: -0.2,
        hands: [
          shoulder(-0.35, -0.5),
          shoulder((dx / far) * side * (0.85 + jab), (dy / far) * (0.85 + jab)),
        ],
      });
    });
  }
  function* attend(figure: Figure, place: number): Script {
    const notice = between(world, 0.1, 0.5);
    yield* during(notice);
    speak(world, figure, "ask", 0.25);
    figure.heading = Math.sign(leader.rootX - figure.rootX) || 1;
    yield* during(0.25, () =>
      strike(figure, { look: headOf(leader), hip: 36, nod: -0.1 })
    );
    yield* go(figure, place, 110, () => (figure.look = headOf(leader)));
    figure.heading = Math.sign(leader.rootX - figure.rootX) || 1;
    let agreed = false;
    yield* waiting((elapsed) => {
      const pointed = leader.heading === side && leader.role === "leader";
      if (pointed && !agreed) {
        agreed = true;
        speak(world, figure, "agree", 0.6);
      }
      if (pointed) figure.heading = side;
      // yes. yes. good.
      const nods = pointed && elapsed > 0.2 ? Math.sin(elapsed * 13) : 0;
      strike(figure, {
        look: pointed && nods < 0.5 ? spot : headOf(leader),
        nod: -0.15 + Math.max(0, nods) * 0.4,
      });
    });
  }
  cast(leader, "leader", lead());
  crew
    .filter((figure) => figure !== leader)
    .forEach((figure, i) => {
      const way = i % 2 ? 1 : -1;
      const place = middle + way * (30 + Math.floor(i / 2) * 17);
      const reach = world.half - 16;
      cast(figure, "listener", attend(figure, clamp(place, -reach, reach)));
    });
  yield* during(2.9);
}

const headOf = (figure: Figure) => ({ x: figure.x[HEAD], y: figure.y[HEAD] });
const figureFaces = (figure: Figure, side: number) => {
  figure.heading = side;
};

/**
 * Climbs from wherever it stands onto a higher spot: hands first, then a knee, then the rest. The
 * spot can move, since it's often somebody's shoulders.
 */
function* mount(
  figure: Figure,
  spot: () => Spot,
  on: Figure | null,
  seconds: number,
  grip?: () => Spot
): Script {
  const from = { x: figure.rootX, y: figure.ground - figure.height };
  const starts = figure.feet.map((foot) => ({ x: foot.x, y: foot.y }));
  let t = 0;
  figure.height = 0;
  figure.airborne = false;
  figure.speed = 0;
  figure.perch = () => {
    const to = spot();
    return {
      x: mix(from.x, to.x, ease(clamp((t - 0.25) / 0.7, 0, 1))),
      y: mix(from.y, to.y, ease(clamp((t - 0.1) / 0.78, 0, 1))),
    };
  };
  const foothold = (i: number, start: number): Spot => {
    const to = spot();
    const k = ease(clamp((t - start) / 0.4, 0, 1));
    return {
      x: mix(starts[i].x, to.x + figure.turn * (i ? 5 : -5), k),
      y: mix(starts[i].y, to.y, k) - 4 - Math.sin(k * Math.PI) * 8,
    };
  };
  yield* during(seconds / figure.tempo, (now) => {
    t = now;
    const to = spot();
    const hold = grip?.();
    const settled = t > 0.72;
    strike(figure, {
      mood: "effort",
      hip: mix(31, 27, Math.sin(t * Math.PI)),
      ahead: Math.sin(t * Math.PI) * 3,
      lean: 0.18 + Math.sin(t * Math.PI) * 0.4,
      nod: -0.3,
      pace: 20,
      look: { x: to.x, y: to.y - 60 },
      hands: hold
        ? [at(hold.x, hold.y), at(hold.x, hold.y + 3)]
        : settled
          ? [shoulder(-0.7, 0.1), shoulder(0.75, 0.15)]
          : [
              at(to.x - figure.turn * 3, to.y),
              at(to.x + figure.turn * 8, to.y),
            ],
      footholds: [foothold(0, 0.5), foothold(1, 0.18)],
    });
  });
  figure.perch = spot;
  figure.perchOn = on;
  figure.feet.forEach((foot, i) => {
    foot.x = spot().x + figure.turn * (i ? 5 : -5);
    foot.y = spot().y;
    foot.step = -1;
  });
}

const rimOf = (world: World, side: number): Spot => ({
  x: side * (world.half + WALL_THICKNESS / 2),
  y: -WALL_HEIGHT,
});

/**
 * Jumps for something to hold on to, and if it gets there, hangs for a moment and pulls itself up
 * onto the rim. Says whether it made it.
 */
function* swingUp(
  figure: Figure,
  side: number,
  grip: () => Spot | null,
  rim: () => Spot,
  onCatch?: () => void
): Generator<void, boolean, void> {
  let reached = false;
  const leap = jump(figure, 325, 0, () => {
    const hand = grip();
    if (!hand) return;
    strike(figure, {
      mood: "effort",
      nod: -0.35,
      hands: [at(hand.x - side * 3, hand.y + 4), at(hand.x, hand.y + 6)],
    });
    const away = Math.hypot(
      figure.x[HAND_B] - hand.x,
      figure.y[HAND_B] - hand.y
    );
    if (away < 34 && figure.climb < 90) reached = true;
  });
  while (!leap.next().done) {
    if (reached) break;
    yield;
  }
  if (!reached) return false;
  onCatch?.();
  const hang = { x: figure.rootX, y: figure.ground - figure.height };
  figure.perch = () => hang;
  figure.height = 0;
  figure.airborne = false;
  yield* during(0.35, (_, elapsed) => {
    const hand = grip() ?? hang;
    const sway = Math.sin(elapsed * 13) * 6;
    strike(figure, {
      mood: "effort",
      pace: 22,
      hands: [at(hand.x, hand.y + 3), at(hand.x, hand.y + 3)],
      footholds: [
        { x: hang.x - side * (4 + sway), y: hang.y - 4 },
        { x: hang.x + side * (2 - sway), y: hang.y - 3 },
      ],
    });
  });
  figure.overWall = true;
  yield* mount(figure, rim, null, 0.8, () => grip() ?? rim());
  return true;
}

/** From the rim down to the ground outside. Not everyone sticks the landing. */
function* leapOut(world: World, figure: Figure, side: number): Script {
  figure.overWall = true;
  figure.heading = side;
  yield* during(0.2, () =>
    strike(figure, {
      hip: 19,
      lean: 0.5,
      mood: "scared",
      hands: [shoulder(-0.7, -0.2), shoulder(-0.6, -0.4)],
    })
  );
  // out, and on its own from here
  speak(world, figure, "whee", 0.5);
  figure.free = true;
  figure.role = null;
  figure.perch = null;
  figure.perchOn = null;
  figure.height = -figure.ground;
  figure.ground = 0;
  figure.airborne = true;
  figure.climb = between(world, 60, 190);
  figure.speed = side * between(world, 90, 215);
  const tumbles = world.random() < 0.35;
  while (figure.airborne) {
    const wheel = figure.age * 19;
    strike(figure, {
      mood: figure.climb > -200 ? "happy" : "scared",
      hip: 34,
      lean: 0.12,
      pace: 16,
      hands: [
        shoulder(Math.cos(wheel) * 0.8, 0.3 + Math.sin(wheel) * 0.6),
        shoulder(-Math.cos(wheel) * 0.8, 0.3 - Math.sin(wheel) * 0.6),
      ],
    });
    if (tumbles && figure.height < 22 && figure.climb < 0) {
      const { climb } = figure;
      goLimp(figure, between(world, 0.3, 0.9));
      for (let i = 0; i < JOINTS; i++) {
        figure.vx[i] = side * (i < HIP ? 190 : 90);
        figure.vy[i] = -climb * 0.4;
      }
      return;
    }
    yield;
  }
  figure.overWall = false;
  yield* land(figure);
}

/**
 * The ladder: one kneels as the first step, one braces against the wall, one stands on that one's
 * shoulders, and the rest go up over all three. The first one up lies across the rim and reaches
 * back, until nobody's left.
 */
function* ladderPlan(
  world: World,
  crew: Figure[],
  leader: Figure,
  side: -1 | 1
): Script {
  const wall = side * world.half;
  try {
    yield* rally(world, crew, leader, side, WALL_HEIGHT);
    const others = crew
      .filter((figure) => figure !== leader && figure.role === "listener")
      .sort((a, b) => Math.abs(a.rootX - wall) - Math.abs(b.rootX - wall));
    if (leader.role !== "leader" || others.length < 3) return;

    const [base, middle, ...climbers] = others;
    // the leader gets down on all fours, for the others to step up from
    const step = leader;
    let ready = 0;
    let helper: Figure | null = null;
    // who's on each rung: the leader's back, the first shoulders, the second, and the rim
    const rungs: (Figure | null)[] = [null, null, null, null];

    const back = (): Spot => ({
      x: (step.x[CHEST] * 2 + step.x[HIP]) / 3,
      y: Math.min(step.y[CHEST], step.y[HIP]) - 6 * step.size,
    });
    const shoulders =
      (figure: Figure, behind = 0) =>
      (): Spot => ({
        x: figure.x[NECK] - side * behind,
        y: figure.y[NECK] - 6 * figure.size,
      });
    const rim = () => rimOf(world, side);
    const grip = (): Spot | null =>
      helper && {
        x: (helper.x[HAND_A] + helper.x[HAND_B]) / 2,
        y: (helper.y[HAND_A] + helper.y[HAND_B]) / 2,
      };

    const kneel = () =>
      strike(step, {
        mood: step.load ? "effort" : "calm",
        hip: 20 - step.load * 1.2,
        lean: 1.3,
        curl: 0.05,
        nod: -0.5,
        pace: 10,
        hands: [onGround(20, 3), onGround(26, 3)],
        feet: [
          { x: -18, y: 0 },
          { x: -14, y: 0 },
        ],
      });
    const brace = (figure: Figure, high: number) => {
      const shake = figure.load ? Math.sin(figure.age * 31) * 0.4 : 0;
      if (figure.load && every(figure.age, 0.8)) {
        makeNoise(world, "wobble", figure, figure.load / 4);
      }
      strike(figure, {
        mood: figure.load ? "effort" : "calm",
        hip: STANDING_HIP - 1 - Math.min(3, figure.load) * 1.1 + shake,
        lean: 0.16,
        nod: 0.05,
        pace: 16,
        hands: [
          at(wall - side * 4, -high - 58),
          at(wall - side * 4, -high - 72),
        ],
      });
      if (!figure.perch) {
        figure.goal.feet = [
          { x: -11, y: 0 },
          { x: 4, y: 0 },
        ];
      }
    };

    cast(
      step,
      "step",
      (function* () {
        yield* go(step, wall - side * 68, 100);
        step.heading = side;
        yield* during(0.55, kneel);
        ready++;
        yield* waiting(kneel);
      })()
    );
    cast(
      base,
      "base",
      (function* () {
        yield* go(base, wall - side * 22, 110);
        base.heading = side;
        yield* during(0.3, () => brace(base, 0));
        ready++;
        yield* waiting(() => brace(base, 0));
      })()
    );
    cast(
      middle,
      "middle",
      (function* () {
        yield* go(middle, wall - side * 100, 110);
        middle.heading = side;
        while (ready < 2) {
          strike(middle, { look: headOf(base) });
          yield;
        }
        yield* mount(middle, back, step, 0.6);
        yield* mount(middle, shoulders(base), base, 0.75);
        middle.depthGoal = base.depth;
        yield* during(0.25, () => brace(middle, 66));
        ready++;
        yield* waiting(() => brace(middle, 66));
      })()
    );

    // over the rim, or across it if nobody's there yet to help the rest
    function* top(figure: Figure): Script {
      figure.overWall = true;
      yield* mount(figure, rim, null, 0.55, () => grip() ?? rim());
      if (!helper) {
        helper = figure;
        figure.role = "helper";
        figure.heading = -side;
        rungs[3] = null;
        yield* waiting((elapsed) => {
          const pulling = rungs[3] !== null;
          strike(figure, {
            mood: pulling ? "effort" : "calm",
            hip: 6,
            ahead: pulling ? -6 : 0,
            lean: pulling ? 1.15 : 1.85,
            curl: pulling ? 0 : 0.2,
            nod: -0.5,
            pace: 9,
            look: { x: wall - side * 40, y: -60 },
            hands: [
              shoulder(0.3 + Math.sin(elapsed * 9) * 0.1, -0.92),
              shoulder(0.5 - Math.sin(elapsed * 9) * 0.1, -0.82),
            ],
            footholds: [
              {
                x: side * (world.half + WALL_THICKNESS + 7),
                y: -WALL_HEIGHT + 22,
              },
              {
                x: side * (world.half + WALL_THICKNESS + 6),
                y: -WALL_HEIGHT + 13,
              },
            ],
          });
        });
      }
      rungs[3] = null;
      yield* leapOut(world, figure, side);
    }

    function* climb(figure: Figure, place: number): Script {
      const queue = () =>
        side * Math.max(-world.half + 16, world.half - 104 - place * 21);
      yield* go(figure, queue(), 110);
      figure.heading = side;
      const steps: [() => Spot, Figure][] = [
        [back, step],
        [shoulders(base, 7), base],
        [shoulders(middle, 2), middle],
      ];
      for (let i = 0; i < steps.length; i++) {
        while (rungs[i] || (i === 0 && ready < 3)) {
          strike(figure, {
            look: headOf(middle),
            nod: -0.25,
            hip: STANDING_HIP - 0.8 + Math.sin(figure.age * 7) * 0.6,
          });
          yield;
        }
        rungs[i] = figure;
        const [spot, on] = steps[i];
        const before = i;
        yield* mount(figure, spot, on, 0.55);
        if (before > 0) rungs[before - 1] = null;
      }
      while (rungs[3]) {
        strike(figure, { hands: [shoulder(0.3, 0.6), shoulder(0.5, 0.6)] });
        yield;
      }
      rungs[3] = figure;
      const up = top(figure);
      up.next();
      rungs[2] = null;
      yield* up;
    }
    climbers.forEach((figure, i) => cast(figure, "climber", climb(figure, i)));

    /** The last ones have nobody to climb: they jump, and get caught. */
    function* caught(figure: Figure): Script {
      yield* go(figure, wall - side * 22, 90);
      figure.heading = side;
      for (let attempt = 0; attempt < 4; attempt++) {
        yield* during(0.3, () => {
          strike(figure, { nod: -0.4 });
          figure.look = grip();
        });
        // the helper pulls for as long as somebody's on the last rung
        const up = yield* swingUp(figure, side, grip, rim, () => {
          rungs[3] = figure;
        });
        if (!up) continue;
        rungs[3] = null;
        yield* leapOut(world, figure, side);
        return;
      }
    }

    const upright = [step, base, middle];
    const roles = ["step", "base", "middle"];
    const holds = () => upright.every((f, i) => f.role === roles[i]);
    const climbing = () =>
      climbers.some((f) => f.role === "climber" && f.mode === "up");

    let spent = 0;
    while (climbing() || (!helper && spent < 14)) {
      if (!holds() || spent > 45) return;
      // anyone who comes round in the meantime is welcome to join the queue
      for (const late of awake(world)) {
        if (late.role) continue;
        climbers.push(late);
        crew.push(late);
        cast(late, "climber", climb(late, climbers.length % 6));
      }
      spent += STEP;
      yield;
    }

    const lifeline = () => (helper as Figure | null)?.role === "helper";
    if (!lifeline()) return;
    const last = (figure: Figure, script: Script, role: string) =>
      cast(figure, role, script);
    last(
      middle,
      (function* () {
        rungs[3] = middle;
        middle.overWall = true;
        yield* mount(middle, rim, null, 0.85, () => grip() ?? rim());
        rungs[3] = null;
        yield* leapOut(world, middle, side);
      })(),
      "last"
    );
    for (const figure of [middle, base, step]) {
      if (figure !== middle) last(figure, caught(figure), "last");
      // the leader's still down on hands and knees, and gets up to go
      while (figure.role === "last" && !figure.free) {
        if (!lifeline()) return;
        yield;
      }
    }
    if (lifeline()) {
      const final = helper as unknown as Figure;
      cast(final, "last", leapOut(world, final, side));
      while (final.role) yield;
    }
  } finally {
    dismiss(world, crew);
  }
}

/** The battering ram: four carry the fifth, headfirst. One, two, heave. */
function* ramPlan(
  world: World,
  crew: Figure[],
  leader: Figure,
  side: -1 | 1
): Script {
  const wall = world.walls[side < 0 ? 0 : 1];
  const face = side * world.half;
  // from the wall to the front of the ram, and how high they've got it
  const REST = 44;
  let gap = REST;
  let raised = 0;
  // -1 to 1: how hard the leader's arm is coming down on the beat
  let beat = 0;
  let heaving = false;
  try {
    yield* rally(world, crew, leader, side, 85);
    const others = crew
      .filter((figure) => figure !== leader && figure.role === "listener")
      .sort((a, b) => Math.abs(a.rootX - face) - Math.abs(b.rootX - face));
    if (leader.role !== "leader" || others.length < 7) return;
    const carriers = others.slice(0, 4);
    const ram = others[4];
    const pushers = others.slice(5, 8);
    const rest = others.slice(8);
    const spot = (behind: number) =>
      side * Math.max(-world.half + 14, world.half - gap - behind);
    const HIGH = 84;

    carriers.forEach((figure, i) => {
      const behind = 26 + i * 19;
      // two on the far side of it, two on the near side
      figure.depthGoal = i % 2 ? 1 : -1;
      cast(
        figure,
        "carrier",
        (function* () {
          yield* go(figure, () => spot(behind), 115);
          figure.heading = side;
          while (raised === 0) {
            strike(figure, { look: headOf(ram) });
            yield;
          }
          yield* waiting(() => {
            follow(figure, spot(behind));
            figure.heading = side;
            const hold = -raised * HIGH;
            strike(figure, {
              mood: heaving ? "effort" : "calm",
              hip: mix(22, 32.5, raised) - Math.max(0, beat) * 5,
              lean: mix(0.4, 0.08, raised) + (heaving ? 0.16 : 0),
              pace: 18,
              look: { x: face, y: -60 },
              hands: [
                at(figure.rootX - side * 3, hold + 6),
                at(figure.rootX + side * 9, hold + 6),
              ],
            });
          });
        })()
      );
    });
    pushers.forEach((figure, i) =>
      cast(
        figure,
        "pusher",
        (function* () {
          yield* go(figure, () => spot(110 + i * 20), 115);
          figure.heading = side;
          while (raised < 1) {
            strike(figure, { look: headOf(ram) });
            yield;
          }
          yield* waiting(() => {
            follow(figure, spot(110 + i * 20));
            strike(figure, {
              mood: heaving ? "effort" : "calm",
              hip: 31 - Math.max(0, beat) * 5,
              lean: 0.3 + (heaving ? 0.15 : 0),
              nod: -0.1,
              pace: 18,
              hands: [shoulder(0.72, 0.02), shoulder(0.74, -0.2)],
            });
          });
        })()
      )
    );
    const cheer = (figure: Figure, place: number) =>
      (function* (): Script {
        yield* go(figure, place, 100);
        while (true) {
          figure.heading = side;
          if (heaving && !figure.airborne) {
            yield* jump(figure, between(world, 170, 250), 0, () =>
              strike(figure, { mood: "happy" })
            );
          }
          const up = Math.max(0, beat);
          strike(figure, {
            mood: up ? "happy" : "calm",
            hip: STANDING_HIP - up * 4,
            look: { x: face, y: -60 },
            hands: [shoulder(0.2, -0.4 + up * 1.2), shoulder(0.4, -0.4 + up)],
          });
          yield;
        }
      })();
    rest.forEach((figure, i) =>
      cast(figure, "cheerer", cheer(figure, spot(178 + (i % 7) * 23)))
    );
    // the leader stands clear of the line and beats time
    cast(
      leader,
      "leader",
      (function* () {
        leader.depthGoal = 1;
        yield* go(leader, () => spot(172), 115);
        yield* waiting(() => {
          leader.heading = side;
          const up = Math.max(0, beat);
          strike(leader, {
            mood: heaving ? "effort" : "happy",
            hip: STANDING_HIP - up * 6,
            lean: 0.08 + up * 0.22 + (heaving ? 0.2 : 0),
            pace: 22,
            look: { x: face, y: -50 },
            hands: [
              shoulder(-0.35, -0.5),
              heaving
                ? shoulder(0.98, 0.05)
                : shoulder(0.3 + up * 0.3, 0.92 - up),
            ],
          });
        });
      })()
    );
    // the volunteer stands behind them, stiffens up, and tips over into their arms
    let tip = 0;
    cast(
      ram,
      "ram",
      (function* () {
        ram.depthGoal = 0;
        yield* go(ram, () => spot(83), 115);
        ram.heading = side;
        yield* during(0.55, (t) =>
          strike(ram, {
            nod: Math.sin(t * Math.PI * 2) * 0.25,
            look: { x: face, y: -50 },
          })
        );
        ram.speed = 0;
        ram.perch = () => ({ x: spot(84), y: -raised * HIGH });
        yield* waiting(() => {
          const angle = (tip * Math.PI) / 2;
          strike(ram, {
            mood: heaving ? "scared" : "calm",
            hip: Math.cos(angle) * 35 + Math.sin(angle) * 3,
            ahead: Math.sin(angle) * 35,
            lean: angle,
            curl: 0,
            nod: 0,
            pace: 26,
            hands: [
              shoulder(-Math.sin(angle) * 0.97, -Math.cos(angle) * 0.97),
              shoulder(-Math.sin(angle) * 0.97, -Math.cos(angle) * 0.97 - 0.06),
            ],
            feet: [
              { x: -2 * (1 - tip), y: 0 },
              { x: 3 * (1 - tip), y: 0 },
            ],
          });
        });
      })()
    );

    const team = [...carriers, ram];
    const together = () =>
      team.filter((f) => f.role && f.mode === "up").length >= 4 && !!ram.role;
    const placed = () =>
      !!ram.perch &&
      carriers.every((f) => !f.role || Math.abs(f.speed) < 12) &&
      carriers.every((f) => !f.role || f.heading === side);
    for (let spent = 0; !placed() || spent < 0.8; spent += STEP) {
      if (!together() || spent > 9) return;
      yield;
    }
    makeNoise(world, "wobble", ram, 0.4);
    speak(world, leader, "count");
    yield* during(0.45, (t) => {
      raised = 0.02 + t * 0.1;
      tip = t * t;
    });
    tip = 1;
    makeNoise(world, "climb", ram, 1);
    yield* during(0.45, (t) => (raised = 0.12 + ease(t) * 0.88));
    raised = 1;
    yield* during(0.45);

    while (wall.damage < 0.99) {
      // one, two: rocking on their feet
      for (let count = 0; count < 2; count++) {
        speak(world, leader, "count");
        for (let t = 0; t < 1; t += STEP / 0.42) {
          if (!together()) return;
          beat = Math.sin(t * Math.PI);
          gap = REST - Math.sin(t * Math.PI * 2) * 6;
          yield;
        }
      }
      // and back a few steps
      for (let t = 0; t < 1; t += STEP / 0.42) {
        if (!together()) return;
        beat = -t;
        gap = mix(REST, 88, ease(t));
        yield;
      }
      heaving = true;
      speak(world, leader, "heave");
      for (let t = 0; t < 1; t += STEP / 0.34) {
        if (!together()) return;
        beat = -1 + t;
        gap = mix(88, 1, t * t * (1.6 - 0.6 * t));
        yield;
      }
      wall.damage = Math.min(1, wall.damage + 0.2);
      rattle(world, side, 1.5 + wall.damage * 1.2);
      makeNoise(world, "ram", face, 0.4 + wall.damage * 0.6);
      makeNoise(world, "crack", face, wall.damage);
      world.shake = Math.max(world.shake, 4 + wall.damage * 4);
      puff(world, face - side * 2, -HIGH, 8, 130, "scrap");
      puff(world, face - side * 4, -HIGH, 5, 110, "spark");
      puff(world, face, 0, 5, 80);
      if (wall.damage >= 0.99) break;
      for (let t = 0; t < 1; t += STEP / 0.5) {
        if (!together()) return;
        if (t > 0.3) heaving = false;
        beat = 0;
        gap = mix(1, REST, 1 - (1 - t) ** 3);
        yield;
      }
    }

    // through! The ones at the front go down with it
    wall.state = "falling";
    wall.spin = 1.1;
    world.open = 0;
    makeNoise(world, "burst", face, 1);
    makeNoise(world, "topple", side * (world.half + WALL_HEIGHT / 2), 0.8);
    for (const figure of [ram, ...carriers.slice(0, 2)]) {
      if (figure.mode !== "up") continue;
      goLimp(figure, between(world, 0.5, 1.3));
      for (let i = 0; i < JOINTS; i++) {
        figure.vx[i] = side * between(world, 170, 230);
        figure.vy[i] = -between(world, 20, 70);
      }
    }
    dismiss(world, crew);
    for (const figure of crew) {
      if (figure.mode !== "up") continue;
      figure.speed *= 0.5;
      figure.script = (function* (): Script {
        // it takes some of them longer than others to believe it
        const kind = figure.id % 3;
        yield* during(between(world, 0, 0.4), () =>
          strike(figure, { mood: "happy", look: { x: face, y: -60 } })
        );
        speak(world, figure, "cheer", 0.6);
        yield* jump(figure, between(world, 150, 280), 0, () =>
          strike(figure, {
            mood: "happy",
            hands: [
              kind ? shoulder(-0.5, 0.8) : shoulder(-0.5, -0.5),
              kind === 1 ? shoulder(0.6, 0.72) : shoulder(0.15, 0.96),
            ],
          })
        );
      })();
    }
  } finally {
    dismiss(world, crew);
  }
}

/**
 * Too many to stand: some throw themselves on a heap against the wall, steeper and steeper, and the
 * rest run up it, jump for the rim and pull themselves over.
 */
function* heapPlan(world: World, side: -1 | 1): Script {
  const heap = new Set<Figure>();
  // where the ones still on their way will land, as distances from the wall
  const landing = new Map<Figure, number>();
  const most = Math.round(crowdOf(world) * 0.45);
  const spotAt = (distance: number) => side * (world.half - distance);

  /** Where the heap falls furthest short of a slope, if it's worth another body. */
  function hollow() {
    let worst = 16;
    let place = -1;
    for (let distance = 14; distance < 165; distance += 12) {
      let have = heapAt(world, spotAt(distance));
      for (const other of landing.values()) {
        if (Math.abs(other - distance) < 30) have += 17;
      }
      const short = 92 - distance * 0.5 - have;
      if (short > worst) {
        worst = short;
        place = distance;
      }
    }
    return place;
  }

  function* dive(figure: Figure, distance: number): Script {
    landing.set(figure, distance);
    const spot = spotAt(distance);
    const start = spot - side * 58;
    const speed = between(world, 190, 240);
    for (let spent = 0; spent < 3; spent += STEP) {
      if ((start - figure.rootX) * side < 6) break;
      figure.heading = side;
      figure.wish = side * speed;
      figure.hurry = 2;
      strike(figure, { mood: "happy" });
      yield;
    }
    figure.heading = Math.sign(spot - figure.rootX) || side;
    speak(world, figure, "cheer", 0.35);
    const leap = jump(figure, 330, (spot - figure.rootX) / 0.5, () =>
      strike(figure, {
        mood: "happy",
        lean: 0.75,
        hands: [shoulder(0.8, 0.45), shoulder(0.9, 0.3)],
      })
    );
    while (!leap.next().done) {
      if (figure.airborne && figure.climb < 40) break;
      yield;
    }
    const { speed: drift, climb, heading } = figure;
    heap.add(figure);
    goLimp(figure, 60);
    // it's aiming for the heap, not for anyone's head
    figure.hot = false;
    // headlong: the top half carries on over
    for (let i = 0; i < JOINTS; i++) {
      figure.vx[i] = drift + (i < HIP ? heading * 50 : 0);
      figure.vy[i] = -climb + (i < HIP ? 60 : -40);
    }
  }

  function* over(figure: Figure): Script {
    yield* during(between(world, 0, 0.7), () =>
      strike(figure, { look: { x: side * world.half, y: -WALL_HEIGHT } })
    );
    const wall = side * world.half;
    let was = figure.ground;
    yield* go(figure, wall - side * 19, between(world, 135, 195), () => {
      // up over the others on hands and feet
      const steep = was - figure.ground > 0.5;
      was = figure.ground;
      if (!steep) return;
      const paw = Math.sin(figure.age * 21) * 9;
      strike(figure, {
        mood: "effort",
        hip: 25,
        lean: 0.7,
        nod: -0.4,
        pace: 18,
        hands: [onGround(25 + paw, 16), onGround(25 - paw, 22)],
      });
    });
    figure.heading = side;
    if (figure.ground > -48) {
      // not high enough yet: a hop at it anyway, then back for another run
      yield* jump(figure, between(world, 230, 320));
      yield* go(figure, wall - side * between(world, 90, 190), 120);
      return;
    }
    const rim = () => ({ x: side * (world.half + 3), y: -WALL_HEIGHT - 2 });
    if (yield* swingUp(figure, side, rim, () => rimOf(world, side))) {
      yield* leapOut(world, figure, side);
    }
  }

  try {
    // a moment of looking up at the rim, then round at each other
    const ready = between(world, 0.8, 1.1);
    for (let spent = 0; spent < 32; spent += STEP) {
      let busy = false;
      for (const figure of world.figures) {
        if (figure.free || !isInside(world, figure) || heap.has(figure)) {
          landing.delete(figure);
          if (figure.role && !figure.free) busy = true;
          continue;
        }
        if (figure.mode !== "up") {
          landing.delete(figure);
          continue;
        }
        busy = true;
        if (figure.role && figure.script) continue;
        landing.delete(figure);
        if (spent < ready) {
          cast(figure, "heap", stareAtRim(world, figure, side, ready - spent));
          continue;
        }
        if (figure.airborne || figure.perch) continue;
        const place = hollow();
        if (place >= 0 && heap.size + landing.size < most) {
          cast(figure, "heap", dive(figure, place));
        } else cast(figure, "heap", over(figure));
      }
      if (!busy && spent > 6) return;
      yield;
    }
  } finally {
    for (const figure of heap) {
      if (figure.mode === "limp") figure.out = between(world, 0.2, 2.6);
    }
    dismiss(
      world,
      world.figures.filter((figure) => figure.role === "heap")
    );
  }
}

function* stareAtRim(
  world: World,
  figure: Figure,
  side: number,
  seconds: number
): Script {
  figure.heading = side;
  speak(world, figure, Math.random() < 0.3 ? "idea" : "ask", 0.15);
  yield* during(seconds, () =>
    strike(figure, {
      nod: -0.4,
      look: { x: side * world.half, y: -WALL_HEIGHT },
      hands: [shoulder(-0.12, -0.96), shoulder(0.62, 0.6)],
    })
  );
}
