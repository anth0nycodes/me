import {
  between,
  finish,
  hiss,
  RATE,
  sheet,
  STICK,
  strike,
} from "@/components/sandbox/artifacts/breakout-sound-wood";

/**
 * The language of matchsticks: a dozen made-up syllables, each a hollow note bent through a couple
 * of vowels, with the tick of a stick to start it. What's said is all in the tune. Every figure has
 * a voice of its own, which it gets from its number and its size.
 */

// the note every syllable is made at, in Hz, before a voice moves it
const PITCH = 340;
const OVERTONES = 13;

/** The two pitches a mouth of some shape lets through best, and how open it is. */
type Vowel = readonly [first: number, second: number, open: number];

const VOWELS = {
  a: [980, 1650, 1],
  o: [610, 1080, 0.9],
  u: [400, 860, 0.7],
  e: [660, 2300, 0.85],
  i: [400, 2900, 0.7],
  // lips shut
  m: [330, 1000, 0.3],
} satisfies Record<string, Vowel>;

function syllable(
  from: Vowel,
  to: Vowel,
  seconds: number,
  { tick = 0.16, breath = 0, rasp = 0.1 } = {}
) {
  const out = sheet(seconds);
  // the mouth's shape is worked out a few hundred times a second, and eased between
  const BLOCK = 80;
  const loud = new Float64Array(OVERTONES + 1);
  const next = new Float64Array(OVERTONES + 1);
  const shape = (into: Float64Array, t: number) => {
    const moved = Math.min(1, t * 1.7);
    const k = moved * moved * (3 - 2 * moved);
    const [first, second, open] = from.map((v, i) => v + (to[i] - v) * k);
    for (let n = 1; n <= OVERTONES; n++) {
      const near = (peak: number, width: number) =>
        1 / (1 + ((n * PITCH - peak) / width) ** 2);
      into[n] =
        ((near(first, 190) + 0.55 * open * near(second, 260) + 0.03) * open) /
        n ** 0.35;
    }
  };
  shape(next, 0);
  let turn = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / out.length;
    if (i % BLOCK === 0) {
      loud.set(next);
      shape(next, Math.min(1, (i + BLOCK) / out.length));
    }
    // it scoops up into the note and sags off the end
    const bend = 1 - 0.07 * Math.exp(-t * 14) - 0.05 * t * t;
    turn += (2 * Math.PI * PITCH * bend) / RATE;
    // each overtone's sine follows from the two below it
    const twice = 2 * Math.cos(turn);
    let below = 0;
    let sine = Math.sin(turn);
    let sum = 0;
    const part = (i % BLOCK) / BLOCK;
    for (let n = 1; n <= OVERTONES; n++) {
      sum += sine * (loud[n] + (next[n] - loud[n]) * part);
      const above = twice * sine - below;
      below = sine;
      sine = above;
    }
    // struck, like a tongue of wood, then held a little
    const swell =
      Math.min(1, i / (RATE * 0.007)) *
      (0.45 + 0.55 * Math.exp(-t * 4)) *
      Math.min(1, (1 - t) * 3.2);
    out[i] = sum * swell * (1 - rasp + rasp * Math.sin(turn / 8));
  }
  finish(out);
  if (breath) hiss(out, 0, 0.03, 900, 4200, breath, 0.012);
  if (tick) strike(out, 0, STICK, tick);
  return finish(out);
}

const { a, e, i, m, o, u } = VOWELS;

/** Every syllable, as how many versions of it to make, and how to make one. */
export const SYLLABLES = {
  wa: [1, () => syllable(u, a, 0.17)],
  yo: [1, () => syllable(i, o, 0.18)],
  he: [1, () => syllable(e, e, 0.14, { breath: 0.3 })],
  oi: [1, () => syllable(o, i, 0.2)],
  ba: [1, () => syllable(m, a, 0.14, { tick: 0.3 })],
  no: [1, () => syllable(m, o, 0.16)],
  mm: [1, () => syllable(m, m, 0.19, { tick: 0.05 })],
  ee: [1, () => syllable(e, i, 0.3)],
  // all the way down
  wee: [1, () => syllable(u, i, 1.05, { rasp: 0.05 })],
  ah: [1, () => syllable(a, a, 0.26, { breath: 0.12 })],
  oh: [1, () => syllable(o, u, 0.2)],
  // through clenched teeth
  nn: [1, () => syllable(u, m, 0.32, { rasp: 0.42 })],
  hup: [1, () => syllable(a, m, 0.13, { breath: 0.45, tick: 0.35 })],
  // all breath, sinking
  sigh: [
    1,
    () => {
      const out = syllable(a, u, 0.62, { tick: 0 });
      for (let n = 0; n < out.length; n++) out[n] *= 0.42;
      hiss(out, 0, 0.12, 700, 2900, 0.4, 0.13);
      return finish(out);
    },
  ],
  // in through the nose, with a rattle, and out again
  snore: [
    2,
    () => {
      const out = sheet(1.5);
      hiss(out, 0, 0.05, 260, 1500, 0.8, 0.5);
      const rattle = between(21, 26);
      for (let n = 0; n < out.length * 0.52; n++) {
        const beat = Math.max(0, Math.sin((2 * Math.PI * rattle * n) / RATE));
        out[n] *= 0.12 + beat * beat;
      }
      hiss(out, 0.78, 0.12, 380, 1050, 0.3, 0.22);
      return finish(out);
    },
  ],
} satisfies Record<string, [versions: number, make: () => Float32Array]>;

export type SyllableName = keyof typeof SYLLABLES;

export type Mood =
  | "greet"
  | "ask"
  | "reply"
  | "agree"
  | "grumble"
  | "strain"
  | "alarm"
  | "uhoh"
  | "idea"
  | "cheer"
  | "whee"
  | "ouch"
  | "groggy"
  | "sigh"
  | "hum"
  | "snore"
  | "count"
  | "heave";

/**
 * One syllable of a saying: which, how many semitones from the voice's own note, how far it slides
 * from there, how drawn out it is, and the seconds of quiet after it.
 */
export type Note = [
  name: SyllableName,
  note: number,
  slide?: number,
  slow?: number,
  rest?: number,
];

interface Saying {
  notes: () => Note[];
  level: number;
  // the pitch above which it's muffled
  bright: number;
  // against other sounds, when there isn't room for them all
  rank: number;
  // how many say it together
  choir?: number;
  // said whatever else is being said
  blurted?: boolean;
}

const pick = <T>(...options: T[]) =>
  options[Math.floor(Math.random() * options.length)];

export const SAYINGS: Record<Mood, Saying> = {
  // up, and settling: hel-lo
  greet: {
    notes: () => [
      [pick("he", "ba"), 1, 2, 1, 0.01],
      [pick("yo", "oh"), pick(6, 7), -3, 1.25],
    ],
    level: 0.046,
    bright: 4600,
    rank: 5,
  },
  // chatter, with the end of it lifted
  ask: {
    notes: () => [
      ...pick<Note[]>(
        [["no", 0]],
        [
          ["ba", 1],
          ["no", -1],
        ],
        [["mm", -2]]
      ),
      ["wa", 0, 0, 0.9],
      [pick("ee", "wa"), 3, 6, 1.05],
    ],
    level: 0.04,
    bright: 4200,
    rank: 5,
  },
  // chatter that comes down to rest
  reply: {
    notes: () => [
      ["oh", 3, 0, 0.9, 0.03],
      ...pick<Note[]>(
        [["ba", 1]],
        [
          ["wa", 2],
          ["ba", 0],
        ]
      ),
      [pick("no", "oh"), -3, -3, 1.2],
    ],
    level: 0.037,
    bright: 3400,
    rank: 5,
  },
  // mm-hm
  agree: {
    notes: () => [
      ["mm", -1, 0, 0.8, 0.03],
      ["mm", 4, -1, 1],
    ],
    level: 0.031,
    bright: 2600,
    rank: 4,
  },
  grumble: {
    notes: () => [
      ["nn", -8, -1, 0.8],
      ["no", pick(-6, -9), 0, 1.2],
      ...pick<Note[]>([], [["mm", -8]]),
      ["nn", -10, -2, 1.1],
    ],
    level: 0.034,
    bright: 1500,
    rank: 4,
  },
  // pushing with everything it has
  strain: {
    notes: () => [["nn", -5, pick(4, 5, 6), 1.5]],
    level: 0.034,
    bright: 2100,
    rank: 5,
  },
  alarm: {
    notes: () => [
      ["ah", 9, 3, 0.45, 0.02],
      ["ah", 12, -1, 0.6],
    ],
    level: 0.053,
    bright: 6000,
    rank: 7,
    blurted: true,
  },
  uhoh: {
    notes: () => [
      ["hup", 4, 0, 1, 0.07],
      ["oh", -1, -3, 1.4],
    ],
    level: 0.046,
    bright: 3800,
    rank: 6,
    blurted: true,
  },
  // oh... OH!
  idea: {
    notes: () => [
      ["oh", -2, 1, 1.1, 0.09],
      ["ah", 7, 5, 0.95],
    ],
    level: 0.056,
    bright: 5600,
    rank: 7,
    blurted: true,
  },
  cheer: {
    notes: () => [
      [pick("yo", "wa", "he"), pick(3, 5), 2, 0.8, 0.01],
      [pick("ah", "ee"), pick(8, 10), pick(-2, 2), 1.3],
    ],
    level: 0.046,
    bright: 5800,
    rank: 6,
    blurted: true,
  },
  whee: {
    notes: () => [["wee", 12, -10]],
    level: 0.04,
    bright: 5200,
    rank: 6,
    blurted: true,
  },
  ouch: {
    notes: () => [["oi", 8, -10, 1.05]],
    level: 0.05,
    bright: 4400,
    rank: 6,
    blurted: true,
  },
  groggy: {
    notes: () => [
      ["mm", -6, -2, 1.5, 0.05],
      ["oh", -7, 2, 1.3],
      ["nn", -9, -3, 0.9],
    ],
    level: 0.031,
    bright: 1500,
    rank: 4,
  },
  sigh: {
    notes: () => [["sigh", -3, -5, 1]],
    level: 0.034,
    bright: 3000,
    rank: 4,
  },
  // a few notes of nothing in particular
  hum: {
    notes: () => {
      const tune = pick([0, 4, 7, 4], [7, 4, 2, 4, 0], [0, 2, 4, 9, 7]);
      return tune.map((note): Note => ["mm", note, 0, pick(0.8, 1.2), 0.04]);
    },
    level: 0.022,
    bright: 2000,
    rank: 2,
  },
  snore: {
    notes: () => [["snore", -2, 0, 1]],
    level: 0.02,
    bright: 1700,
    rank: 2,
  },
  // one... two...
  count: {
    notes: () => [["hup", pick(-1, 0), -1, 1]],
    level: 0.043,
    bright: 3200,
    rank: 7,
    choir: 3,
    blurted: true,
  },
  // and all together
  heave: {
    notes: () => [["ah", 2, 5, 1.35]],
    level: 0.059,
    bright: 4600,
    rank: 8,
    choir: 4,
    blurted: true,
  },
};

export interface Voice {
  // against the note the syllables are made at
  pitch: number;
  // how long it takes over things
  slow: number;
  // the pitch its own hollow little body rings at
  body: number;
  // against how bright the mood is
  bright: number;
}

/** Turns numbers that are next to each other into ones that aren't, from 0 to 1. */
function scramble(id: number, salt: number) {
  let t = Math.imul(id + 1, 0x9e3779b1) ^ Math.imul(salt, 0x85ebca6b);
  t = Math.imul(t ^ (t >>> 15), 0xc2b2ae35);
  return ((t ^ (t >>> 13)) >>> 0) / 4294967296;
}

/** How one of them sounds. Always the same for the same one, and lower for the bigger ones. */
export function voiceOf(id: number, size: number): Voice {
  return {
    pitch: 2 ** ((scramble(id, 1) * 13 - 6) / 12) / size ** 2.5,
    slow: 0.85 + scramble(id, 2) * 0.4,
    body: 750 * 3.2 ** scramble(id, 3),
    bright: 0.75 + scramble(id, 4) * 0.5,
  };
}
