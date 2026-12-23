import { ArtifactSound } from "@/components/sandbox/artifact-sound";
import { MOMENTS } from "@/components/sandbox/artifacts/one-flower-growth";
import {
  FlowerGrains,
  type Bed,
  type Kind,
} from "@/components/sandbox/artifacts/one-flower-sound-grains";

// ---- how it feels

// how fast time moves for the sound to be half as loud as it gets, in lifetimes a second. Lower
// makes slow drags louder
const EASE = 0.15;
// the scraps and the beds under them, against each other
const SCRAPS = 1;
const BED = 1;
// how many scraps to start in a second at most, however fast time goes
const BUSIEST = 42;
// how long to wait between one-off moments, in seconds, so dragging past several thins them out
const APART = 0.075;
// how long after the last movement it starts to die away, and how quickly, in seconds. The first
// has to outlast a slow frame
const HOLD = 0.09;
const SETTLE = 0.085;
// nothing gets louder than this
const LOUDEST = 0.32;

// how many scraps can sound at once, and how many one-off moments
const VOICES = 14;
const SOLOS = 6;

// ---- what sounds when

/** A line through (moment, value) points, level before the first and after the last. */
type Line = readonly (readonly [moment: number, value: number])[];

/** How many of each scrap there are in a lifetime at each moment, if that lasted all its life. */
const DENSITY: Partial<Record<Kind, Line>> = {
  crumb: [[0, 1500], [0.05, 1300], [0.09, 600], [0.16, 180], [0.3, 0]],
  stretch: [[0.03, 0], [0.05, 90], [0.13, 80], [0.22, 0]],
  creak: [
    [0.04, 0], [0.06, 40], [0.2, 15], [0.32, 25], [0.4, 75], [0.54, 85], [0.6, 20], [0.68, 0],
    [0.88, 0], [0.94, 50], [1, 70],
  ],
  tick: [[0.07, 0], [0.13, 330], [0.34, 340], [0.4, 70], [0.55, 50], [0.6, 0]],
  unfurl: [[0.08, 0], [0.13, 170], [0.34, 190], [0.4, 40], [0.48, 0]],
  crackle: [[0.53, 0], [0.555, 170], [0.585, 260], [0.62, 60], [0.66, 0]],
  silk: [[0.558, 0], [0.585, 160], [0.66, 200], [0.7, 110], [0.76, 50], [0.81, 40], [0.88, 0]],
  rustle: [[0.79, 0], [0.86, 110], [0.93, 260], [1, 330]],
  snap: [[0.88, 0], [0.94, 90], [1, 150]],
  rattle: [[0.93, 0], [0.96, 130], [1, 170]],
}; // prettier-ignore

/** How loud each is, beside the others. */
const LEVEL: Record<Kind, number> = {
  crumb: 0.15,
  heave: 0.22,
  stretch: 0.17,
  creak: 0.24,
  tick: 0.19,
  unfurl: 0.21,
  crackle: 0.24,
  split: 0.3,
  silk: 0.33,
  flutter: 0.22,
  sway: 0.14,
  land: 0.2,
  rustle: 0.2,
  snap: 0.2,
  rattle: 0.24,
};

/** How fast each is played, which is its pitch too, where that changes with the plant. */
const PITCH: Partial<Record<Kind, Line>> = {
  // the taller the stem the tighter it's strung, and dry it's higher still
  creak: [[0.05, 1.15], [0.28, 0.72], [0.56, 1.45], [0.9, 1.5], [1, 1.75]],
  tick: [[0.1, 1.1], [0.35, 0.9], [0.5, 1.1]],
  silk: [[0.57, 0.85], [0.65, 1.1], [0.71, 0.8], [0.8, 0.7]],
  crumb: [[0, 0.85], [0.06, 1.05], [0.3, 1.2]],
}; // prettier-ignore

/** What's under it all: how loud, and what pitch it's let through at. */
const UNDER: Record<Bed, { filter: BiquadFilterType; level: Line; tone: Line }> = {
  earth: {
    filter: "lowpass",
    level: [[0, 1], [0.05, 0.9], [0.1, 0.45], [0.2, 0.16], [0.5, 0.1], [0.6, 0]],
    tone: [[0, 260], [0.055, 420], [0.15, 320], [0.5, 240]],
  },
  fiber: {
    filter: "bandpass",
    level: [
      [0.03, 0], [0.1, 0.24], [0.3, 0.34], [0.4, 0.3], [0.54, 0.3], [0.58, 0.5], [0.66, 0.62],
      [0.71, 0.4], [0.76, 0.12], [0.82, 0.14], [0.92, 0.34], [1, 0.4],
    ],
    tone: [
      [0.05, 700], [0.18, 2100], [0.33, 2100], [0.4, 700], [0.54, 1200], [0.585, 4200], [0.66, 5000], [0.72, 2400],
      [0.85, 2400], [1, 3800],
    ],
  },
  air: {
    filter: "bandpass",
    level: [[0.55, 0], [0.62, 0.14], [0.7, 0.42], [0.78, 0.4], [0.88, 0.14], [1, 0.06]],
    tone: [[0.55, 1100], [0.64, 2600], [0.72, 1500], [0.8, 1000], [1, 800]],
  },
}; // prettier-ignore

/** The one-off moments of its life, from 0 to 1 as one-flower-growth.ts counts it. */
export interface FlowerMoments {
  breaksSoil: number;
  /** When the seed leaves part. */
  seedLeaves: number;
  budSplits: number;
  /** When each half of the bud's shell drops, and how long it takes to reach the ground. */
  shellFalls: readonly number[];
  shellFallLasts: number;
  /** When each petal lets go, and how long it takes to reach the ground. */
  petalsFall: readonly number[];
  petalFallLasts: number;
  /** When the seeds first come loose in the pod. */
  podDries: number;
}

/** A sound at its own place in the flower's life. */
interface Mark {
  at: number;
  kind: Kind;
  solo: boolean;
  level: number;
  rate: number;
  /** Which of its kind, from 0 to 1. */
  pick: number;
  /** How likely it is to be left out when time goes too fast to play them all, from 0 to 1. */
  spare: number;
  /** How closely they come around here, in marks per lifetime. */
  density: number;
}

interface Voice {
  gain: GainNode;
  /** When it's free again. */
  until: number;
}

interface Under {
  name: Bed;
  gain: GainNode;
  filter: BiquadFilterNode;
  source: AudioBufferSourceNode | null;
}

/**
 * The sound of a flower's life, as fast as it goes by: soil, then leaves, a creaking stem, the bud
 * tearing open into silk, petals dropping, and seeds in a dry pod. It's silent while time is still.
 *
 * It works like a music box. Several hundred tiny sounds each have a place in the flower's life,
 * the same every visit, and play as time passes over them, backward if it's going backward. Slowly,
 * each is heard on its own; quickly, they run together, and past a point some are left out. Three
 * quiet loops underneath fill the gaps. None of it needs a clock of its own: every call says how
 * things should be now, and that they should die away soon after. If no more calls come, they do.
 *
 * Tell it the moment being shown, whenever that's drawn or changes:
 *
 *   const sound = useArtifactSound(() => new OneFlowerSound());
 *   // then, each time a frame is drawn
 *   sound.moveTo(momentAt(shown / LAST), now);
 */
export class OneFlowerSound extends ArtifactSound {
  private marks: Mark[];
  private grains = new FlowerGrains();
  private context: BaseAudioContext | null = null;
  // everything but the one-off moments goes through here, which closes when time stops
  private gate: GainNode | null = null;
  private voices: Voice[] = [];
  private solos: Voice[] = [];
  private under: Under[] = [];
  // when the loops will stop by themselves
  private underUntil = 0;
  // when they were last changed
  private stirred = 0;
  private lastSolo = 0;

  // the moment last heard about, and when that was; and how many marks are behind it
  private moment = -1;
  private time = 0;
  private passed = 0;
  // lifetimes a second, evened out
  private speed = 0;

  constructor(moments: FlowerMoments = MOMENTS) {
    super();
    this.marks = score(moments);
  }

  /**
   * Moves time to a moment, and sounds like everything on the way there. The first call only says
   * where it starts.
   *
   * @param moment - How far through its life the flower is, from 0 to 1.
   * @param now - The time in milliseconds, as requestAnimationFrame gives it.
   */
  moveTo(moment: number, now = performance.now()) {
    const from = this.moment;
    // after a rest there's no telling when it set off, so it's taken to have been just now
    const gap = Math.min(0.1, Math.max(0.004, (now - this.time) / 1000));
    this.moment = moment;
    this.time = now;
    if (from < 0) {
      this.passed = this.marks.findIndex(({ at }) => at > moment);
      if (this.passed < 0) this.passed = this.marks.length;
      return;
    }
    if (moment === from && this.speed === 0) return;

    const distance = Math.abs(moment - from);
    this.speed += (distance / gap - this.speed) * (1 - Math.exp(-gap / 0.05));
    if (moment === from) {
      if (this.speed < 0.001) this.speed = 0;
      return;
    }
    // a jump, such as a click on the slider, is spread out a little rather than heard all at once
    const spread = Math.min(0.24, gap + distance * 0.4);
    const effort = this.speed / (this.speed + EASE);
    const { context } = this;
    if (context) this.stir(context, moment, moment > from, effort, spread);

    const { marks } = this;
    while (this.passed < marks.length && marks[this.passed].at <= moment) {
      this.pass(marks[this.passed++], from, spread, effort, true);
    }
    while (this.passed > 0 && marks[this.passed - 1].at > moment) {
      this.pass(marks[--this.passed], from, spread, effort, false);
    }
  }

  protected build(context: BaseAudioContext, output: GainNode) {
    this.context = context;
    this.underUntil = 0;
    this.lastSolo = 0;
    this.grains.fill();

    // leaves quiet sounds alone and rounds off loud ones, so no pile-up can clip
    const limit = context.createWaveShaper();
    limit.curve = CURVE;
    limit.connect(output);
    this.gate = context.createGain();
    this.gate.gain.value = 0;
    this.gate.connect(limit);

    // a little to either side, as if it were close by
    const sides = [-0.45, 0.4, 0].map((pan) => {
      const side = context.createStereoPanner();
      side.pan.value = pan;
      side.connect(this.gate!);
      return side;
    });
    const voice = (to: AudioNode): Voice => {
      const gain = context.createGain();
      gain.connect(to);
      return { gain, until: 0 };
    };
    this.voices = Array.from({ length: VOICES }, (_, i) => voice(sides[i % 3]));
    this.solos = Array.from({ length: SOLOS }, () => voice(limit));

    this.under = (Object.keys(UNDER) as Bed[]).map((name) => {
      const filter = context.createBiquadFilter();
      filter.type = UNDER[name].filter;
      filter.Q.value = 0.6;
      const gain = context.createGain();
      gain.gain.value = 0;
      filter.connect(gain).connect(this.gate!);
      return { name, gain, filter, source: null };
    });
  }

  protected release() {
    this.grains.pause();
    const soon = (this.context?.currentTime ?? 0) + 0.2;
    this.under.forEach(({ source }) => source?.stop(soon));
    this.context = null;
    this.gate = null;
    this.voices = [];
    this.solos = [];
    this.under = [];
  }

  /** Sets what's underneath for the moment and speed, and for it to die away if this is the last. */
  private stir(
    context: BaseAudioContext,
    moment: number,
    onward: boolean,
    effort: number,
    spread: number
  ) {
    const now = context.currentTime;
    const gate = this.gate!.gain;
    const close = now + Math.max(HOLD, spread);
    gate.cancelScheduledValues(now);
    gate.setTargetAtTime(1, now, 0.012);
    gate.setTargetAtTime(0, close, SETTLE);

    // the loops only run while there's something to hear, so they're started afresh after a rest
    const resting = now > this.underUntil - 0.05;
    // they change slowly, so a few times over is often enough
    if (!resting && now - this.stirred < 0.03) return;
    this.stirred = now;
    this.underUntil = close + SETTLE * 9;
    for (const under of this.under) {
      const { name, gain, filter } = under;
      if (resting) under.source = null;
      if (!under.source) {
        const buffer = this.grains.beds[name];
        // still being made
        if (!buffer) continue;
        under.source = context.createBufferSource();
        under.source.buffer = buffer;
        under.source.loop = true;
        under.source.connect(filter);
        under.source.start(now, Math.random() * buffer.duration);
      }
      under.source.stop(this.underUntil);
      // undone, it's all a little duller and slower
      const way = onward ? 1 : 0.84;
      const level = valueAt(UNDER[name].level, moment) * effort * BED;
      const tone = valueAt(UNDER[name].tone, moment);
      gain.gain.setTargetAtTime(level, now, 0.03);
      filter.frequency.setTargetAtTime(tone * (0.8 + 0.4 * effort) * way, now, 0.03); // prettier-ignore
      under.source.playbackRate.setTargetAtTime((0.75 + 0.5 * effort) * way, now, 0.05); // prettier-ignore
    }
  }

  /** Plays a mark as time goes over it, if there's room. */
  private pass(
    mark: Mark,
    from: number,
    spread: number,
    effort: number,
    onward: boolean
  ) {
    const { context } = this;
    if (!context) return;
    if (!mark.solo && mark.spare * mark.density * this.speed > BUSIEST) return;
    const grains = this.grains.kinds[mark.kind];
    if (!grains?.length) return;

    const along = Math.abs((mark.at - from) / (this.moment - from));
    const at = context.currentTime + along * spread;
    if (mark.solo && Math.abs(at - this.lastSolo) < APART) return;
    const voices = mark.solo ? this.solos : this.voices;
    let free: Voice | null = null;
    for (const voice of voices) {
      // the one that has been quiet longest, so they take turns on either side
      if (voice.until <= at && (!free || voice.until < free.until)) free = voice; // prettier-ignore
    }
    if (!free) return;
    if (mark.solo) this.lastSolo = at;

    const grain = grains[Math.floor(mark.pick * grains.length)];
    const buffer = onward ? grain.onward : grain.back;
    const rate = mark.rate * (0.94 + 0.16 * effort);
    free.until = at + buffer.duration / rate + 0.005;
    // even a slow drag should sound like something
    const loudness = mark.solo ? 0.55 + 0.45 * effort : (0.35 + 0.65 * effort) * SCRAPS; // prettier-ignore
    free.gain.gain.setValueAtTime(mark.level * loudness, at);
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    source.connect(free.gain);
    source.start(at);
  }
}

// ---- working out what sounds when

/** Reads a line at a moment. */
function valueAt(line: Line, moment: number) {
  let i = 0;
  while (i < line.length && line[i][0] < moment) i++;
  if (i === 0) return line[0][1];
  if (i === line.length) return line[i - 1][1];
  const [a, low] = line[i - 1];
  const [b, high] = line[i];
  return low + ((high - low) * (moment - a)) / (b - a);
}

/** A run of random numbers from 0 to 1, the same every time, so each moment keeps its sound. */
function dice(seed: number) {
  let state = seed;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) | 0;
    // the low digits of these repeat, so they're left off
    return (state >>> 8) / 16777216;
  };
}

/** Lays out every sound along the flower's life. */
function score(moments: FlowerMoments) {
  const roll = dice(7);
  const marks: Mark[] = [];
  const put = (at: number, kind: Kind, solo: boolean, level = 1, rate = 1) => {
    if (at < 0 || at > 1) return;
    marks.push({
      at,
      kind,
      solo,
      level: LEVEL[kind] * level,
      rate: rate * (0.9 + 0.2 * roll()),
      pick: roll(),
      spare: roll(),
      density: 0,
    });
  };

  const step = 0.001;
  for (const kind of Object.keys(DENSITY) as Kind[]) {
    // goes up as they become due, and each is put down as it passes the next whole number
    let due = roll();
    for (let at = 0; at < 1; at += step) {
      due += valueAt(DENSITY[kind]!, at) * step;
      while (due >= 1) {
        // unevenly spaced, by up to one gap
        due -= 0.4 + 1.2 * roll();
        const pitch = PITCH[kind];
        put(at + step * roll(), kind, false, 0.45 + 0.55 * roll(), pitch ? valueAt(pitch, at) : 1); // prettier-ignore
      }
    }
  }

  put(moments.breaksSoil, "heave", true);
  put(moments.seedLeaves, "unfurl", true, 1, 1.15);
  put(moments.budSplits, "split", true);
  moments.shellFalls.forEach((at) => {
    // heavier than a petal, so it drops faster and lands harder
    put(at, "crackle", true, 1, 0.8);
    put(at + moments.shellFallLasts, "land", true, 0.8, 1.35);
  });
  moments.petalsFall.forEach((at) => {
    put(at, "flutter", true);
    for (const along of [0.3, 0.52, 0.75]) {
      put(at + moments.petalFallLasts * along, "sway", false, 1.1 - along * 0.6, 1.1 - along * 0.35); // prettier-ignore
    }
    put(at + moments.petalFallLasts, "land", true);
  });
  put(moments.podDries, "rattle", true, 1.5);

  marks.sort((a, b) => a.at - b.at);
  marks.forEach((mark, i) => {
    const first = marks[Math.max(0, i - 8)];
    const last = marks[Math.min(marks.length - 1, i + 8)];
    mark.density = 16 / Math.max(0.001, last.at - first.at);
  });
  return marks;
}

const CURVE = Float32Array.from({ length: 2049 }, (_, i) => {
  const loud = i / 1024 - 1;
  return LOUDEST * Math.tanh(loud / LOUDEST);
});
