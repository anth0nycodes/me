/**
 * Matchsticks and cardboard, worked out from scratch with no recordings. Nearly all of it is one
 * idea: something struck shakes in a few ways at once, each a sine wave that soon dies away. Tiny
 * wood is high and very short, cardboard low and hollow. Clatter, creaks and tears are the same
 * again, many times over.
 */

// samples a second. Nothing here needs more, and it keeps the buffers small
export const RATE = 32000;

/** One way something shakes: its pitch, how many seconds it takes to die, and how strongly. */
type Mode = readonly [frequency: number, ring: number, size: number];

// a match's stick, its thicker head, the floor of the box, one wall of it, and all of it at once
export const STICK: Mode[] = [
  [1180, 0.045, 0.4],
  [2350, 0.035, 1],
  [3900, 0.022, 0.65],
  [6100, 0.014, 0.35],
];
const TIP: Mode[] = [
  [860, 0.075, 1],
  [1490, 0.055, 0.8],
  [2680, 0.03, 0.4],
];
const FLOOR: Mode[] = [
  [178, 0.09, 0.45],
  [268, 0.075, 1],
  [402, 0.055, 0.8],
  [625, 0.035, 0.45],
  [940, 0.02, 0.25],
];
const WALL: Mode[] = [
  [142, 0.24, 0.6],
  [226, 0.2, 1],
  [334, 0.16, 0.85],
  [508, 0.11, 0.55],
  [780, 0.07, 0.35],
  [1240, 0.035, 0.2],
];
const BOX: Mode[] = [
  [84, 0.36, 0.6],
  [121, 0.32, 1],
  [188, 0.24, 0.95],
  [276, 0.18, 0.7],
  [410, 0.12, 0.45],
  [640, 0.06, 0.25],
];

const { random } = Math;
export const between = (low: number, high: number) =>
  low + random() * (high - low);
export const sheet = (seconds: number) =>
  new Float32Array(Math.ceil(seconds * RATE));

/** Strikes something at a moment, `at` seconds in. No two blows excite it quite the same. */
export function strike(
  out: Float32Array,
  at: number,
  modes: readonly Mode[],
  force: number,
  pitch = 1
) {
  const start = Math.floor(at * RATE);
  for (const [frequency, ring, size] of modes) {
    const turn = (2 * Math.PI * frequency * pitch * between(0.97, 1.03)) / RATE;
    if (turn > 3) continue;
    // each sample follows from the two before it, which draws a dying sine wave without working out
    // a sine every time
    const decay = Math.pow(0.001, 1 / (ring * RATE));
    const feedback = 2 * decay * Math.cos(turn);
    let before = 0;
    let now = force * size * between(0.7, 1.3) * Math.sin(turn);
    const end = Math.min(out.length, start + Math.ceil(ring * RATE));
    for (let i = start; i < end; i++) {
      out[i] += now;
      const next = feedback * now - decay * decay * before;
      before = now;
      now = next;
    }
  }
}

/** A burst of noise between two pitches, dying away over about `fade` seconds. */
export function hiss(
  out: Float32Array,
  at: number,
  fade: number,
  low: number,
  high: number,
  force: number,
  rise = 0
) {
  const start = Math.floor(at * RATE);
  const end = Math.min(out.length, start + Math.ceil((fade * 5 + rise) * RATE));
  const smoothHigh = Math.exp((-2 * Math.PI * high) / RATE);
  const smoothLow = Math.exp((-2 * Math.PI * low) / RATE);
  // the narrower the band the less gets through, so it's made up for
  const gain = force * Math.sqrt(RATE / 2 / Math.max(200, high - low));
  let upper = 0;
  let lower = 0;
  for (let i = start; i < end; i++) {
    const t = (i - start) / RATE;
    upper = upper * smoothHigh + (random() * 2 - 1) * (1 - smoothHigh);
    lower = lower * smoothLow + upper * (1 - smoothLow);
    const shape = t < rise ? t / rise : Math.exp(-(t - rise) / fade);
    out[i] += (upper - lower) * shape * gain;
  }
}

/** Something tiny snapping: a splinter, or one flute of the cardboard. */
function snap(out: Float32Array, at: number, pitch: number, force: number) {
  strike(
    out,
    at,
    [
      [pitch, 0.012, 1],
      [pitch * 1.73, 0.008, 0.7],
      [pitch * 2.9, 0.005, 0.4],
    ],
    force
  );
}

/** Brings the loudest moment to 1, and fades the very end so it can't click. */
export function finish(out: Float32Array) {
  let peak = 0;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  const fade = Math.min(out.length / 3, RATE * 0.02);
  for (let i = 0; i < out.length; i++) {
    out[i] *= Math.min(1, (out.length - i) / fade) / (peak || 1);
  }
  return out;
}

/** Joins the end to the start, for something that goes round and round. */
function loop(out: Float32Array, overlap: number) {
  const blend = Math.floor(overlap * RATE);
  const length = out.length - blend;
  const joined = out.slice(0, length);
  for (let i = 0; i < blend; i++) {
    const t = i / blend;
    joined[i] = out[i] * Math.sqrt(t) + out[length + i] * Math.sqrt(1 - t);
  }
  let peak = 0;
  for (const value of joined) peak = Math.max(peak, Math.abs(value));
  return joined.map((value) => value / (peak || 1));
}

/**
 * Something that sticks and slips: a stream of tiny jerks, each one ringing whatever it's made of.
 * Quick ones run together into a squeak, slow ones into a groan.
 */
function stickSlip(
  out: Float32Array,
  seconds: number,
  rate: (t: number) => number,
  modes: readonly Mode[],
  rough: number
) {
  for (let at = 0.004; at < seconds;) {
    const t = at / seconds;
    strike(out, at, modes, Math.sin(Math.PI * t ** 0.7) * between(0.5, 1));
    at += between(1 - rough, 1 + rough) / rate(t);
  }
}

/** Sticks landing one after another, closer together and quieter as they come to rest. */
function scatter(
  out: Float32Array,
  at: number,
  count: number,
  spread: number,
  force: number
) {
  for (let i = 0; i < count; i++) {
    const t = (i / count) ** 0.75;
    const when = at + t * spread + random() * 0.012;
    const modes = random() < 0.3 ? TIP : STICK;
    strike(
      out,
      when,
      modes,
      force * (1 - t * 0.8) * between(0.4, 1),
      between(0.8, 1.3)
    );
  }
}

/** Every noise there is, as how many versions of it to make, and how to make one. */
export const WOOD = {
  // one foot on the floor of the box: the end of a stick, and the cardboard under it
  tap: [
    6,
    () => {
      const out = sheet(0.1);
      strike(out, 0, FLOOR, 0.75, between(0.92, 1.12));
      strike(out, 0, STICK, 0.3, between(0.85, 1.15));
      hiss(out, 0, 0.003, 300, 2600, 0.35);
      return finish(out);
    },
  ],
  // many feet at once, for when there are too many to hear apart
  patter: [
    4,
    () => {
      const out = sheet(0.3);
      const feet = 4 + Math.floor(random() * 3);
      for (let i = 0; i < feet; i++) {
        const at = (i / feet) * 0.2 + random() * 0.03;
        const force = between(0.35, 1);
        strike(out, at, FLOOR, 0.75 * force, between(0.85, 1.2));
        strike(out, at, STICK, 0.18 * force, between(0.85, 1.15));
      }
      return finish(out);
    },
  ],
  tick: [
    5,
    () => {
      const out = sheet(0.06);
      strike(out, 0, STICK, 1, between(0.85, 1.2));
      return finish(out);
    },
  ],
  // two of them meeting: a sharp clack, and nearly always a second one
  clack: [
    5,
    () => {
      const out = sheet(0.14);
      strike(out, 0, TIP, 1, between(0.9, 1.2));
      strike(out, 0, STICK, 0.6, between(0.8, 1.1));
      const again = between(0.018, 0.05);
      strike(out, again, TIP, between(0.25, 0.6), between(1, 1.35));
      hiss(out, 0, 0.0015, 900, 7000, 0.3);
      return finish(out);
    },
  ],
  // a hollow little head taking a knock
  bonk: [
    3,
    () => {
      const out = sheet(0.24);
      strike(
        out,
        0,
        [
          [610, 0.2, 1],
          [1040, 0.12, 0.55],
          [1790, 0.06, 0.3],
        ],
        1,
        between(0.92, 1.1)
      );
      strike(out, 0, STICK, 0.35);
      return finish(out);
    },
  ],
  clatter: [
    5,
    () => {
      const out = sheet(0.34);
      scatter(out, 0, 7 + Math.floor(random() * 4), 0.24, 1);
      return finish(out);
    },
  ],
  thud: [
    4,
    () => {
      const out = sheet(0.42);
      strike(out, 0, BOX, 1, between(0.92, 1.1));
      strike(out, 0.002, FLOOR, 0.5, between(0.9, 1.1));
      hiss(out, 0, 0.007, 90, 900, 0.5);
      return finish(out);
    },
  ],
  // a match tin, shaken once
  tin: [
    3,
    () => {
      const out = sheet(0.36);
      for (let i = 0; i < 16; i++) {
        const t = i / 16;
        const swell = Math.sin(Math.PI * Math.min(1, t * 1.25 + 0.12));
        const at = t * 0.26 + random() * 0.014;
        strike(out, at, STICK, swell * between(0.3, 1), between(0.9, 1.5));
        // the tray around them
        strike(out, at, [[720, 0.05, 1]], swell * 0.25, between(0.9, 1.1));
      }
      return finish(out);
    },
  ],
  // a finger out of a bottle, but wooden
  pop: [
    3,
    () => {
      const out = sheet(0.13);
      const from = between(330, 400);
      let turn = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        turn +=
          (2 * Math.PI * from * (1 + 2.1 * (1 - Math.exp(-t / 0.018)))) / RATE;
        out[i] = Math.sin(turn) * Math.min(1, t / 0.002) * Math.exp(-t / 0.021);
      }
      strike(out, 0.012, STICK, 0.35);
      return finish(out);
    },
  ],
  // a stick bent back and let go
  flick: [
    4,
    () => {
      const out = sheet(0.16);
      const from = between(210, 260);
      let turn = 0;
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        turn += (2 * Math.PI * from * (1 + t * 9)) / RATE;
        const body = Math.sin(turn) + 0.5 * Math.sin(turn * 2.76);
        out[i] = body * Math.min(1, t / 0.003) * Math.exp(-t / 0.034);
      }
      strike(out, 0, FLOOR, 0.8);
      hiss(out, 0.01, 0.025, 700, 2800, 0.12, 0.02);
      return finish(out);
    },
  ],
  // a stiff wooden joint
  creak: [
    5,
    () => {
      const seconds = between(0.2, 0.34);
      const out = sheet(seconds + 0.06);
      const low = between(85, 125);
      const high = low * between(1.5, 2.1);
      const falls = random() < 0.35;
      const modes: Mode[] = [
        [between(640, 820), 0.03, 0.8],
        [between(1250, 1600), 0.022, 1],
        [between(2300, 2900), 0.012, 0.5],
      ];
      stickSlip(
        out,
        seconds,
        (t) => low + (high - low) * (falls ? 1 - t : t * t),
        modes,
        0.12
      );
      return finish(out);
    },
  ],
  // cardboard giving under somebody's weight
  groan: [
    4,
    () => {
      const seconds = between(0.45, 0.7);
      const out = sheet(seconds + 0.12);
      const base = between(24, 34);
      const modes: Mode[] = [
        [between(205, 250), 0.09, 1],
        [between(370, 450), 0.06, 0.85],
        [between(820, 1000), 0.025, 0.5],
        [between(1700, 2200), 0.01, 0.3],
      ];
      stickSlip(out, seconds, (t) => base * (1 + t * 1.6), modes, 0.55);
      return finish(out);
    },
  ],
  // a foot dragged over cardboard
  scuff: [
    4,
    () => {
      const out = sheet(0.24);
      const length = between(0.06, 0.11);
      hiss(out, 0, 0.026, 480, 2300, 0.7, length);
      for (let at = 0; at < length + 0.03; at += between(0.004, 0.011)) {
        snap(out, at, between(900, 1900), between(0.05, 0.22));
      }
      return finish(out);
    },
  ],
  // nails on cardboard: a few quick strokes
  scratch: [
    5,
    () => {
      const out = sheet(0.26);
      const strokes = 2 + Math.floor(random() * 2);
      for (let i = 0; i < strokes; i++) {
        const at = i * between(0.055, 0.075);
        hiss(out, at, 0.011, 1700, 5200, between(0.5, 1), 0.022);
        strike(
          out,
          at,
          [
            [430, 0.03, 0.25],
            [690, 0.02, 0.2],
          ],
          1
        );
      }
      return finish(out);
    },
  ],
  // a fist on the wall of the box
  knock: [
    5,
    () => {
      const out = sheet(0.32);
      strike(out, 0, WALL, 1, between(0.94, 1.08));
      strike(out, 0, TIP, 0.35, between(0.85, 1.05));
      hiss(out, 0, 0.003, 200, 2400, 0.4);
      return finish(out);
    },
  ],
  // a whole body against it, and the flaps still shaking after
  bang: [
    4,
    () => {
      const out = sheet(0.62);
      strike(out, 0, BOX, 1, between(0.95, 1.08));
      strike(out, 0.001, WALL, 0.75, between(0.88, 1.02));
      hiss(out, 0, 0.012, 120, 1500, 0.6);
      for (let i = 0; i < 6; i++) {
        const force = 0.24 * 0.68 ** i;
        strike(out, 0.07 + i * between(0.044, 0.05), WALL, force, 1.25);
      }
      return finish(out);
    },
  ],
  // the wall starting to go
  crack: [
    4,
    () => {
      const out = sheet(0.4);
      const snaps = 9 + Math.floor(random() * 6);
      for (let i = 0; i < snaps; i++) {
        const at = (i / snaps) ** 1.6 * 0.27 + random() * 0.01;
        snap(
          out,
          at,
          between(700, 2600),
          between(0.35, 1) * (1 - i / snaps / 1.5)
        );
      }
      hiss(out, 0, 0.018, 500, 5000, 0.5);
      strike(out, 0, WALL, 0.45, 1.3);
      return finish(out);
    },
  ],
  // a long rip, one flute after another, faster and higher as it runs
  tear: [
    2,
    () => {
      const seconds = 1.15;
      const out = sheet(seconds + 0.15);
      let pull = 1;
      for (let at = 0; at < seconds;) {
        const t = at / seconds;
        // it goes in fits and starts
        if (random() < 0.06) pull = between(0.35, 1);
        const force =
          pull * Math.min(1, t * 14) * (1 - t ** 3) * between(0.5, 1);
        snap(out, at, (700 + 1500 * t) * between(0.75, 1.5), force * 0.75);
        hiss(out, at, 0.0035, 500 + 700 * t, 3600 + 2600 * t, force * 0.55);
        strike(out, at, [[290 + 120 * t, 0.03, 0.4]], force * 0.6);
        at += between(0.6, 1.4) / (95 + 130 * t);
      }
      return finish(out);
    },
  ],
  // a wall landing flat, and the air going out from under it
  slam: [
    2,
    () => {
      const out = sheet(0.95);
      strike(out, 0, BOX, 1, 0.82);
      strike(out, 0.001, WALL, 0.7, 0.75);
      hiss(out, 0, 0.02, 100, 2600, 0.8);
      hiss(out, 0.02, 0.13, 180, 1100, 0.32, 0.03);
      for (let i = 0; i < 4; i++) {
        strike(out, 0.13 + i * 0.075 + random() * 0.02, FLOOR, 0.22 * 0.6 ** i);
      }
      return finish(out);
    },
  ],
  // air pushed aside by something big and flat
  whoosh: [
    2,
    () => {
      const out = sheet(0.7);
      hiss(out, 0, 0.055, 170, 780, 1, 0.38);
      hiss(out, 0.06, 0.05, 600, 1900, 0.25, 0.33);
      return finish(out);
    },
  ],
  puff: [
    3,
    () => {
      const out = sheet(0.3);
      hiss(out, 0, 0.045, 260, 1500, 1, 0.014);
      return finish(out);
    },
  ],
  // a match head very nearly catching
  fizz: [
    2,
    () => {
      const out = sheet(0.7);
      hiss(out, 0, 0.02, 1800, 9000, 0.55, 0.012);
      hiss(out, 0.05, 0.13, 2600, 8200, 0.42, 0.07);
      for (let i = 0; i < 24; i++) {
        snap(
          out,
          random() ** 1.5 * 0.5,
          between(2500, 5500),
          between(0.05, 0.28)
        );
      }
      return finish(out);
    },
  ],
  // the flap on the rim, folding
  flap: [
    3,
    () => {
      const out = sheet(0.3);
      hiss(out, 0, 0.02, 260, 1700, 0.55, 0.03);
      strike(out, 0.045, WALL, 0.6, between(1.25, 1.5));
      strike(out, 0.13, WALL, 0.22, between(1.3, 1.6));
      return finish(out);
    },
  ],
  // something loose going round inside a hollow head, slowing down
  dizzy: [
    3,
    () => {
      const out = sheet(0.95);
      let at = 0;
      for (let i = 0; i < 13; i++) {
        const around = Math.sin(i * 1.15);
        strike(
          out,
          at,
          [
            [900, 0.07, 1],
            [1530, 0.04, 0.4],
          ],
          (0.65 + around * 0.35) * (1 - i / 17),
          1 + around * 0.2
        );
        at += 0.043 + i * 0.0047;
      }
      return finish(out);
    },
  ],
  // a strip of sticky tape coming off the roll in tiny jerks, then torn off
  tape: [
    3,
    () => {
      const seconds = between(0.4, 0.58);
      const out = sheet(seconds + 0.08);
      let grip = 1;
      for (let at = 0; at < seconds;) {
        const t = at / seconds;
        // it catches now and then, and comes away again with a jump
        if (random() < 0.07) grip = between(0.45, 1);
        const force = Math.min(1, t * 9) * grip * between(0.5, 1);
        hiss(out, at, 0.0018, 1300 + 900 * t, 6200, force * 0.6);
        snap(out, at, between(1100, 1500) * (1 + t * 0.5), force * 0.35);
        strike(out, at, [[310, 0.02, 0.2]], force);
        at += between(0.75, 1.25) / ((115 + 70 * t) * (0.6 + 0.4 * grip));
      }
      hiss(out, seconds, 0.005, 1500, 7000, 0.8);
      return finish(out);
    },
  ],
  // a thumb rubbing it flat: a papery squeak there and back, and the board giving behind it
  press: [
    4,
    () => {
      const out = sheet(0.4);
      strike(out, 0, WALL, 0.8, between(0.72, 0.85));
      for (const [at, force] of [
        [0.03, 1],
        [0.17, 0.65],
      ]) {
        const rub = sheet(0.12);
        const low = between(260, 330);
        stickSlip(
          rub,
          0.11,
          (t) => low * (1 + t * 0.6),
          [
            [between(1300, 1600), 0.012, 0.5],
            [between(2300, 2900), 0.008, 0.35],
          ],
          0.2
        );
        const start = Math.floor(at * RATE);
        for (let i = 0; i < rub.length; i++) {
          out[start + i] += rub[i] * force * 0.16;
        }
        hiss(out, at, 0.02, 900, 3600, force * 0.13, 0.05);
      }
      strike(out, 0.16, WALL, 0.3, between(0.8, 0.95));
      return finish(out);
    },
  ],
  // every match in the box swept out at once
  sweep: [
    2,
    () => {
      const out = sheet(0.62);
      hiss(out, 0, 0.09, 420, 2300, 0.32, 0.16);
      for (let i = 0; i < 34; i++) {
        const t = i / 34;
        const swell = Math.sin(Math.PI * t ** 0.8);
        strike(
          out,
          t * 0.48 + random() * 0.02,
          STICK,
          swell * between(0.15, 0.6),
          between(0.7, 1.4)
        );
      }
      return finish(out);
    },
  ],
  // air going past somebody on the way down, broken up by their arms and legs. It goes round
  air: [
    1,
    () => {
      const out = sheet(1.7);
      hiss(out, 0, 99, 60, 7000, 1);
      for (let i = 0; i < out.length; i++) {
        const t = i / RATE;
        const beat =
          Math.sin(t * 2 * Math.PI * 11) * Math.sin(t * 2 * Math.PI * 3.1);
        out[i] *= 0.62 + 0.38 * beat;
      }
      return loop(out, 0.2);
    },
  ],
  // sliding down cardboard, fingers and toes. It goes round
  slide: [
    1,
    () => {
      const out = sheet(1.3);
      hiss(out, 0, 99, 500, 2400, 0.12);
      for (let at = 0; at < 1.3; at += between(0.003, 0.012)) {
        snap(out, at, between(650, 1500), between(0.05, 0.3));
      }
      return loop(out, 0.15);
    },
  ],
} satisfies Record<string, [versions: number, make: () => Float32Array]>;

export type WoodName = keyof typeof WOOD;
