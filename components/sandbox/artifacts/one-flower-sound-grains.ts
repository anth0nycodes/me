/**
 * The scraps of sound One Flower is put together from, worked out from noise with no recordings: a
 * crumb of soil, a creak of the stem, a petal brushing past another. Each is over in a fraction of
 * a second. One-flower-sound.ts decides which to play, and when.
 */

// how finely they're drawn, in samples per second: enough for all but the very highest, which none
// of them have. Fixed, so a fancy sound card doesn't mean more to work out
const RATE = 32000;
// how long to spend making them before letting the page get on with other things, in milliseconds
const TURN = 1;

/** A sound as numbers, before it's handed to the browser. */
type Sound = Float32Array<ArrayBuffer>;

const chance = Math.random;
const from = (low: number, high: number) => low + (high - low) * chance();

/** Something small being knocked: a sine wave that dies away over `ring` seconds. */
function tap(
  out: Sound,
  at: number,
  frequency: number,
  ring: number,
  size: number
) {
  const start = Math.round(at * RATE);
  const end = Math.min(out.length, start + Math.round(ring * RATE));
  // each sample follows from the two before it, so there's no sine to work out every time
  const decay = Math.pow(0.001, 1 / (ring * RATE));
  const turn = (2 * Math.PI * frequency) / RATE;
  const feedback = 2 * decay * Math.cos(turn);
  let before = 0;
  let now = size * Math.sin(turn);
  for (let i = start; i < end; i++) {
    out[i] += now;
    const next = feedback * now - decay * decay * before;
    before = now;
    now = next;
  }
}

interface Rub {
  /** When it starts and how long it goes on, in seconds. */
  at?: number;
  lasts: number;
  /** The pitch it's centered on, at the start and at the end. */
  pitch: readonly [number, number];
  /** How much of the noise around that pitch is let through: 2 is all of it, 0.2 almost a whistle. */
  width: number;
  size: number;
  /** How far through it's at its loudest, from 0 to 1. Without it, it's as loud throughout. */
  swell?: number;
  /** How many times a second the surfaces catch on each other. Without it, they slide smoothly. */
  catches?: number;
  /** How long each catch is heard for, in seconds. */
  grip?: number;
}

/** Two surfaces moving over each other: noise around a pitch, coming in crackles. */
function rub(
  out: Sound,
  { at = 0, lasts, pitch, width, size, swell, catches = 0, grip = 0.004 }: Rub
) {
  const start = Math.round(at * RATE);
  const length = Math.min(out.length - start, Math.round(lasts * RATE));
  const odds = catches / RATE;
  const fade = Math.exp(-1 / (grip * RATE));
  let low = 0;
  let band = 0;
  let tune = 0;
  let caught = 0;
  let heard = 0;
  let shape = size;
  // noise, a number at a time. Each follows from the last, much quicker than asking for a new one
  let seed = (chance() * 2 ** 31) | 0;
  for (let i = 0; i < length; i++) {
    // these change slowly, so now and then is often enough
    if (i % 32 === 0) {
      const along = i / length;
      tune =
        2 *
        Math.sin((Math.PI * (pitch[0] + (pitch[1] - pitch[0]) * along)) / RATE);
      if (swell !== undefined) {
        const near = along < swell ? along / swell : (1 - along) / (1 - swell);
        shape = near * near * (3 - 2 * near) * size;
      }
    }
    low += tune * band;
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    band += tune * (seed / 2 ** 31 - low - width * band);
    if (catches) {
      caught *= fade;
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      if (Math.abs(seed / 2 ** 31) < odds)
        caught = Math.max(caught, chance() ** 3);
      // not quite at once, which would be a click
      heard += (caught - heard) * 0.12;
      out[start + i] += band * heard * shape;
    } else {
      out[start + i] += band * shape;
    }
  }
}

/** A petal moving through the air: soft, with a little crepe paper in it. */
function swish(
  out: Sound,
  at: number,
  lasts: number,
  pitch: number,
  size: number
) {
  rub(out, { at, lasts, pitch: [pitch, pitch * 0.7], width: 0.9, size: size * 0.5, swell: 0.4 }); // prettier-ignore
  rub(out, {
    at, lasts, pitch: [3300, 2500], width: 1, size, swell: 0.4, catches: 260, grip: 0.0035,
  }); // prettier-ignore
}

/** Makes a sound as loud as it can be, with nothing cut off at either end. */
function finish(out: Sound) {
  let peak = 0;
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  const edge = Math.min(out.length / 4, RATE * 0.002);
  for (let i = 0; i < out.length; i++) {
    const near = Math.min(1, i / edge, (out.length - 1 - i) / edge);
    out[i] *= near / (peak || 1);
  }
  return out;
}

const sound = (seconds: number): Sound =>
  new Float32Array(Math.round(seconds * RATE));

/** How each kind of scrap is made: how many different ones there are, how long, and out of what. */
const KINDS = {
  // a bit of damp soil rolling over: dull, and in two or three pieces
  crumb: {
    count: 7,
    lasts: 0.075,
    draw(out: Sound) {
      const pieces = 2 + Math.floor(chance() * 3);
      for (let i = 0; i < pieces; i++) {
        const at = i ? from(0.004, 0.045) : 0;
        const size = i ? from(0.2, 0.7) : 1;
        tap(out, at, from(230, 520), 0.024, size);
        rub(out, {
          at, lasts: 0.018, pitch: [from(500, 1100), 350], width: 1.2, size, swell: 0.08,
        }); // prettier-ignore
      }
    },
  },
  // the soil giving way: a soft thump underneath, and crumbs rolling off
  heave: {
    count: 1,
    lasts: 0.42,
    draw(out: Sound) {
      tap(out, 0.03, 92, 0.16, 0.7);
      rub(out, {
        lasts: 0.2, pitch: [220, 480], width: 1, size: 1.6, swell: 0.3, catches: 260, grip: 0.006,
      }); // prettier-ignore
      for (let i = 0; i < 16; i++) {
        const at = 0.04 + 0.33 * chance() ** 1.5;
        const size = from(0.15, 0.6) * (1 - at * 1.6);
        tap(out, at, from(200, 700), 0.02, size);
        rub(out, {
          at, lasts: 0.012, pitch: [from(700, 1700), 500], width: 1.2, size, swell: 0.1,
        }); // prettier-ignore
      }
    },
  },
  // something wet and young being stretched
  stretch: {
    count: 3,
    lasts: 0.2,
    draw(out: Sound) {
      const base = from(330, 460);
      rub(out, {
        lasts: 0.2, pitch: [base, base * 2.1], width: 0.35, size: 1, swell: 0.6, catches: 190, grip: 0.007,
      }); // prettier-ignore
      rub(out, {
        lasts: 0.2, pitch: [1400, 2300], width: 0.9, size: 0.35, swell: 0.7, catches: 120, grip: 0.003,
      }); // prettier-ignore
    },
  },
  // fibers slipping past each other: one tiny knock after another, quicker and quicker
  creak: {
    count: 5,
    lasts: 0.24,
    draw(out: Sound) {
      const slow = from(38, 60);
      const quick = slow * from(1.6, 2.4);
      const body = from(0.85, 1.2);
      let at = 0.004;
      while (at < 0.21) {
        const along = at / 0.22;
        const size = Math.sin(Math.PI * along) ** 0.7 * from(0.35, 1);
        tap(out, at, 470 * body * from(0.95, 1.05), 0.022, size);
        tap(out, at, 1130 * body * from(0.95, 1.05), 0.014, size * 0.7);
        tap(out, at, 2460 * body * from(0.93, 1.07), 0.008, size * 0.35);
        // never evenly, which would be a note rather than a creak
        at += from(0.6, 1.4) / (slow + (quick - slow) * along);
      }
    },
  },
  // a leaf coming unstuck from itself
  tick: {
    count: 7,
    lasts: 0.022,
    draw(out: Sound) {
      const pitch = from(1500, 3000);
      tap(out, 0.0005, pitch, 0.012, 0.6);
      tap(out, 0.0005, pitch * from(1.6, 1.9), 0.006, 0.5);
      rub(out, {
        lasts: 0.007, pitch: [pitch * 1.4, pitch], width: 1.4, size: 1, swell: 0.1,
      }); // prettier-ignore
    },
  },
  // a leaf unrolling: part flesh, part paper
  unfurl: {
    count: 5,
    lasts: 0.24,
    draw(out: Sound) {
      const pitch = from(900, 1400);
      rub(out, {
        lasts: 0.24, pitch: [pitch, pitch * 1.7], width: 0.8, size: 1, swell: 0.45, catches: 320, grip: 0.005,
      }); // prettier-ignore
      rub(out, {
        lasts: 0.24, pitch: [2600, 3400], width: 1, size: 0.4, swell: 0.6, catches: 140, grip: 0.002,
      }); // prettier-ignore
    },
  },
  // the bud's shell tearing along its seam
  crackle: {
    count: 4,
    lasts: 0.17,
    draw(out: Sound) {
      for (let i = 0; i < 9; i++) {
        const at = 0.15 * chance() ** 1.4;
        const pitch = from(2300, 6200);
        const size = from(0.2, 1);
        tap(out, at, pitch, 0.005, size);
        rub(out, {
          at, lasts: 0.004, pitch: [pitch * 1.3, pitch], width: 1.4, size, swell: 0.1,
        }); // prettier-ignore
      }
    },
  },
  // the two halves of the shell coming apart, and the first of the petals pushing out
  split: {
    count: 1,
    lasts: 0.46,
    draw(out: Sound) {
      tap(out, 0.006, 640, 0.03, 0.7);
      tap(out, 0.006, 1720, 0.018, 0.8);
      tap(out, 0.034, 980, 0.02, 0.4);
      for (let i = 0; i < 26; i++) {
        const at = 0.005 + 0.3 * chance() ** 1.8;
        const pitch = from(1900, 6500);
        const size = from(0.15, 0.9) * (1 - at * 2);
        tap(out, at, pitch, 0.006, size);
        rub(out, {
          at, lasts: 0.004, pitch: [pitch * 1.2, pitch], width: 1.4, size, swell: 0.1,
        }); // prettier-ignore
      }
      rub(out, {
        at: 0.06, lasts: 0.4, pitch: [2600, 5400], width: 0.9, size: 0.55, swell: 0.35, catches: 380, grip: 0.004,
      }); // prettier-ignore
    },
  },
  // crepe paper, or silk: a petal sliding out past the next
  silk: {
    count: 6,
    lasts: 0.34,
    draw(out: Sound) {
      const pitch = from(3000, 4600);
      rub(out, {
        lasts: 0.34, pitch: [pitch, pitch * 1.5], width: 0.9, size: 1, swell: from(0.35, 0.6), catches: 360, grip: 0.004,
      }); // prettier-ignore
      rub(out, {
        lasts: 0.34, pitch: [1700, 2500], width: 0.8, size: 0.35, swell: 0.5, catches: 260, grip: 0.006,
      }); // prettier-ignore
    },
  },
  // a petal letting go: the faintest pop, then the air catching it
  flutter: {
    count: 3,
    lasts: 0.24,
    draw(out: Sound) {
      tap(out, 0.001, 1300, 0.01, 0.4);
      tap(out, 0.001, 2900, 0.006, 0.3);
      swish(out, 0.01, 0.1, from(1100, 1400), 1);
      swish(out, 0.105, 0.13, from(850, 1050), 0.75);
    },
  },
  // rocking on its way down, once
  sway: {
    count: 4,
    lasts: 0.17,
    draw(out: Sound) {
      swish(out, 0, 0.17, from(850, 1350), 1);
    },
  },
  // and settling on the soil
  land: {
    count: 3,
    lasts: 0.13,
    draw(out: Sound) {
      tap(out, 0.002, from(180, 230), 0.045, 0.3);
      rub(out, {
        lasts: 0.05, pitch: [700, 330], width: 1.1, size: 1, swell: 0.12,
      }); // prettier-ignore
      rub(out, {
        at: 0.012, lasts: 0.11, pitch: [2300, 1700], width: 1, size: 0.4, swell: 0.2, catches: 300, grip: 0.003,
      }); // prettier-ignore
    },
  },
  // dead leaves: the crackle with nothing soft left under it
  rustle: {
    count: 5,
    lasts: 0.2,
    draw(out: Sound) {
      rub(out, {
        lasts: 0.2, pitch: [from(2200, 3400), 3000], width: 0.8, size: 1, swell: from(0.2, 0.6), catches: 210, grip: 0.0018,
      }); // prettier-ignore
      for (let i = 0; i < 4; i++) {
        tap(out, from(0, 0.17), from(1400, 3600), 0.005, from(0.05, 0.2));
      }
    },
  },
  // a dry stalk giving a little
  snap: {
    count: 4,
    lasts: 0.05,
    draw(out: Sound) {
      const pitch = from(1000, 1700);
      for (const at of [0.0005, from(0.008, 0.026)]) {
        const size = at < 0.001 ? 1 : 0.5;
        tap(out, at, pitch, 0.016, size);
        tap(out, at, pitch * 2.3, 0.009, size * 0.7);
        rub(out, {
          at, lasts: 0.004, pitch: [5200, 3600], width: 1.4, size, swell: 0.1,
        }); // prettier-ignore
      }
    },
  },
  // seeds as fine as pepper, loose in a dry pod
  rattle: {
    count: 4,
    lasts: 0.3,
    draw(out: Sound) {
      for (let i = 0; i < 24; i++) {
        const at = 0.28 * chance();
        const size = from(0.15, 1) * Math.sin(Math.PI * (0.12 + at * 2.7));
        // the pod is what's heard: small, hollow and hard
        tap(out, at, from(1750, 1950), 0.012, size * 0.6);
        tap(out, at, from(2950, 3300), 0.008, size * 0.6);
        rub(out, {
          at, lasts: 0.003, pitch: [6000, 5000], width: 1.4, size: size * 0.8, swell: 0.1,
        }); // prettier-ignore
      }
    },
  },
} satisfies Record<
  string,
  { count: number; lasts: number; draw: (out: Sound) => void }
>;

export type Kind = keyof typeof KINDS;

/**
 * What goes on under the scraps for as long as time is moving, going round and round. They're of
 * different lengths, so they never line up the same way twice.
 */
const BEDS = {
  // earth shifting
  earth: {
    lasts: 1.5,
    rub: { pitch: [210, 210], width: 1.3, catches: 70, grip: 0.02 },
  },
  // leaves, stem and petals: something thin being handled
  fiber: {
    lasts: 1.3,
    rub: { pitch: [2600, 2600], width: 1.9, catches: 150, grip: 0.0035 },
  },
  // open air, with no crackle to it
  air: {
    lasts: 1.7,
    rub: { pitch: [1300, 1300], width: 1.7, catches: 9, grip: 0.1 },
  },
} satisfies Record<
  string,
  { lasts: number; rub: Omit<Rub, "lasts" | "size" | "swell"> }
>;

export type Bed = keyof typeof BEDS;

/** Noise that ends the way it begins, so it can go round without a seam. */
function goRound({ lasts, rub: how }: (typeof BEDS)[Bed]) {
  const out = sound(lasts);
  const overlap = Math.round(RATE * 0.12);
  const long = sound(lasts + 0.12);
  rub(long, { ...how, lasts: lasts + 0.12, size: 1 });
  out.set(long.subarray(0, out.length));
  let power = 0;
  for (let i = 0; i < out.length; i++) {
    if (i < overlap) {
      // the two ends have nothing to do with each other, so their power is shared, not their size
      const k = i / overlap;
      out[i] = long[i] * Math.sqrt(k) + long[out.length + i] * Math.sqrt(1 - k);
    }
    power += out[i] * out[i];
  }
  // all as loud as each other, whatever they're made of
  const level = 0.1 / Math.sqrt(power / out.length);
  for (let i = 0; i < out.length; i++) out[i] *= level;
  return out;
}

/** One scrap, and the same one undone. */
export interface Grain {
  onward: AudioBuffer;
  back: AudioBuffer;
}

function toBuffer(numbers: Sound) {
  const buffer = new AudioBuffer({ length: numbers.length, sampleRate: RATE });
  buffer.copyToChannel(numbers, 0);
  return buffer;
}

/** Every sound the flower makes. They fill up a few at a time, so not all are there at first. */
export class FlowerGrains {
  readonly beds: Partial<Record<Bed, AudioBuffer>> = {};
  readonly kinds: Partial<Record<Kind, Grain[]>> = {};
  private work = this.make();
  private timer = 0;
  private done = false;

  /** Makes what's still missing, in turns short enough that no frame is late for it. */
  fill = () => {
    clearTimeout(this.timer);
    if (this.done) return;
    const start = performance.now();
    while (performance.now() - start < TURN) {
      if (this.work.next().done) {
        this.done = true;
        return;
      }
    }
    this.timer = window.setTimeout(this.fill, 8);
  };

  /** Leaves the rest for another time. */
  pause() {
    clearTimeout(this.timer);
  }

  private *make() {
    for (const name of Object.keys(KINDS) as Kind[]) {
      const { count, lasts, draw } = KINDS[name];
      const grains: Grain[] = (this.kinds[name] = []);
      for (let i = 0; i < count; i++) {
        const numbers = sound(lasts);
        draw(numbers);
        const onward = toBuffer(finish(numbers));
        grains.push({ onward, back: toBuffer(numbers.reverse()) });
        yield;
      }
    }
    // the longest last: by now the browser has seen enough of this code to run it fast
    for (const name of Object.keys(BEDS) as Bed[]) {
      this.beds[name] = toBuffer(goRound(BEDS[name]));
      yield;
    }
  }
}
