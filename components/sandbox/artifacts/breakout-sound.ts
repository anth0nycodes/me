import { ArtifactSound } from "@/components/sandbox/artifact-sound";
import type {
  Noise,
  SoundEvent,
} from "@/components/sandbox/artifacts/breakout-sound-events";
import {
  SAYINGS,
  SYLLABLES,
  voiceOf,
  type SyllableName,
} from "@/components/sandbox/artifacts/breakout-sound-talk";
import {
  RATE,
  WOOD,
  type WoodName,
} from "@/components/sandbox/artifacts/breakout-sound-wood";

// how loud all of it is, against the other artifacts
const LOUDNESS = 1;
// the most that may sound at once. The rest is only for ones being cut short to make way
const MOST_VOICES = 22;
const VERY_MOST = 26;
// the most that may start in one frame
const MOST_STARTS = 4;
// footsteps heard in a second. More of them than this turn into a softer patter
const MOST_STEPS = 9;
// how many may talk at once, and how many may blurt something out over them
const MOST_TALKING = 2;
const MOST_BLURTING = 4;
// the quiet left after somebody has finished talking, in seconds: at least this, and up to twice it
const HUSH = 2.2;
// left alone for this many seconds, they settle down to this share of their loudness
const SETTLES_AFTER = 25;
const SETTLED = 0.55;
// stops across the stage a sound can come from
const LANES = 7;
// how far to each side they reach, from 0 to 1
const WIDTH = 0.75;

/** One recording and how it's played. Pairs run from the lightest blow to the hardest. */
interface Layer {
  name: WoodName;
  level: readonly [number, number];
  // how fast it's played, which is also how high
  rate?: readonly [number, number];
  // the pitch above which it's muffled
  bright?: readonly [number, number];
  wait?: number;
  // only heard when it's at least this hard
  above?: number;
}

interface Part {
  // what gives way when there isn't room: the lowest goes first
  rank: number;
  // the least time between two of them, in seconds
  every: number;
  layers: readonly Layer[];
}

/** What each noise is made of. Levels are what comes out of the speakers, where 1 is the most. */
const PARTS: Record<Exclude<Noise, "air" | "slide">, Part> = {
  drop: {
    rank: 6,
    every: 0.07,
    layers: [
      { name: "tin", level: [0.03, 0.11], rate: [0.95, 1.1] },
      { name: "pop", level: [0.02, 0.07], rate: [0.8, 0.9] },
    ],
  },
  pop: {
    rank: 7,
    every: 0.05,
    layers: [
      { name: "pop", level: [0.1, 0.17] },
      { name: "tap", level: [0.05, 0.08], wait: 0.06 },
    ],
  },
  poof: {
    rank: 4,
    every: 0.1,
    layers: [
      { name: "puff", level: [0.04, 0.07] },
      { name: "pop", level: [0.03, 0.05], rate: [0.55, 0.6] },
    ],
  },
  sweep: {
    rank: 9,
    every: 0.3,
    layers: [{ name: "sweep", level: [0.15, 0.2] }],
  },
  thud: {
    rank: 6,
    every: 0.05,
    layers: [
      {
        name: "clatter",
        level: [0.035, 0.12],
        rate: [0.95, 1.05],
        bright: [3000, 9000],
      },
      {
        name: "thud",
        level: [0.05, 0.21],
        rate: [1.25, 0.95],
        bright: [700, 2600],
      },
    ],
  },
  clack: {
    rank: 5,
    every: 0.06,
    layers: [
      { name: "clack", level: [0.03, 0.18], bright: [2600, 9000] },
      { name: "clatter", level: [0.02, 0.07], rate: [1.1, 1.1], above: 0.45 },
    ],
  },
  bonk: {
    rank: 7,
    every: 0.12,
    layers: [
      { name: "bonk", level: [0.09, 0.17], rate: [1.1, 0.92] },
      { name: "clack", level: [0.03, 0.08] },
    ],
  },
  fizz: {
    rank: 5,
    every: 0.6,
    layers: [{ name: "fizz", level: [0.045, 0.045] }],
  },
  roll: {
    rank: 2,
    every: 0.07,
    layers: [
      { name: "tick", level: [0.012, 0.04], rate: [0.7, 0.85] },
      { name: "tap", level: [0.015, 0.05], rate: [0.85, 0.95] },
    ],
  },
  settle: {
    rank: 2,
    every: 0.12,
    layers: [
      { name: "tick", level: [0.022, 0.03], rate: [0.6, 0.7] },
      { name: "tick", level: [0.012, 0.018], rate: [0.75, 0.9], wait: 0.085 },
    ],
  },
  stir: {
    rank: 1,
    every: 0.25,
    layers: [{ name: "tick", level: [0.01, 0.02], rate: [0.55, 0.7] }],
  },
  creak: {
    rank: 3,
    every: 0.16,
    layers: [
      { name: "creak", level: [0.02, 0.06], rate: [1.15, 0.8] },
      { name: "tap", level: [0.015, 0.03], rate: [0.8, 0.8], wait: 0.05 },
    ],
  },
  dizzy: {
    rank: 4,
    every: 0.5,
    layers: [{ name: "dizzy", level: [0.035, 0.06], bright: [2200, 3600] }],
  },
  // its layers are chosen as it's played, by how many others are walking
  step: { rank: 1, every: 0.02, layers: [] },
  scuff: {
    rank: 2,
    every: 0.08,
    layers: [{ name: "scuff", level: [0.018, 0.05], rate: [0.9, 1.1] }],
  },
  jump: {
    rank: 4,
    every: 0.06,
    layers: [{ name: "flick", level: [0.035, 0.08], rate: [0.9, 1.25] }],
  },
  land: {
    rank: 3,
    every: 0.05,
    layers: [
      { name: "tap", level: [0.04, 0.1], rate: [0.95, 0.75] },
      { name: "tap", level: [0.03, 0.07], rate: [1.05, 0.85], wait: 0.028 },
      {
        name: "thud",
        level: [0.01, 0.07],
        rate: [1.4, 1.2],
        bright: [600, 1300],
        above: 0.35,
      },
    ],
  },
  shove: {
    rank: 4,
    every: 0.3,
    layers: [{ name: "groan", level: [0.04, 0.08], rate: [1.1, 0.9] }],
  },
  knock: {
    rank: 5,
    every: 0.05,
    layers: [
      {
        name: "knock",
        level: [0.05, 0.19],
        rate: [1.12, 0.92],
        bright: [1500, 5200],
      },
    ],
  },
  bang: {
    rank: 7,
    every: 0.1,
    layers: [
      { name: "bang", level: [0.09, 0.21], bright: [1400, 4200] },
      { name: "clatter", level: [0.03, 0.07], wait: 0.02 },
    ],
  },
  scratch: {
    rank: 2,
    every: 0.09,
    layers: [{ name: "scratch", level: [0.014, 0.06], rate: [0.95, 1.15] }],
  },
  grip: {
    rank: 5,
    every: 0.08,
    layers: [
      { name: "knock", level: [0.04, 0.09], rate: [1.5, 1.35] },
      { name: "scratch", level: [0.015, 0.03], wait: 0.03 },
    ],
  },
  poke: {
    rank: 3,
    every: 0.1,
    layers: [{ name: "bonk", level: [0.025, 0.05], rate: [1.5, 1.35] }],
  },
  climb: {
    rank: 4,
    every: 0.12,
    layers: [
      { name: "clack", level: [0.03, 0.06], rate: [0.85, 0.75] },
      { name: "creak", level: [0.03, 0.055], rate: [1, 0.85], wait: 0.12 },
      { name: "scuff", level: [0.015, 0.03], wait: 0.28 },
    ],
  },
  wobble: {
    rank: 3,
    every: 0.35,
    layers: [{ name: "creak", level: [0.025, 0.07], rate: [0.95, 0.66] }],
  },
  flap: {
    rank: 4,
    every: 0.2,
    layers: [{ name: "flap", level: [0.07, 0.11] }],
  },
  ram: {
    rank: 9,
    every: 0.2,
    layers: [
      { name: "bang", level: [0.08, 0.29], rate: [0.92, 0.8] },
      { name: "thud", level: [0.05, 0.17], rate: [0.8, 0.72] },
      { name: "clatter", level: [0.05, 0.1], wait: 0.03 },
    ],
  },
  crack: {
    rank: 8,
    every: 0.2,
    layers: [{ name: "crack", level: [0.06, 0.18], rate: [1.15, 0.85] }],
  },
  burst: {
    rank: 10,
    every: 1,
    layers: [
      { name: "tear", level: [0.42, 0.42] },
      { name: "crack", level: [0.2, 0.2], rate: [0.8, 0.8], wait: 0.04 },
      { name: "crack", level: [0.13, 0.13], rate: [0.95, 0.95], wait: 0.36 },
    ],
  },
  topple: {
    rank: 8,
    every: 0.4,
    layers: [{ name: "whoosh", level: [0.1, 0.2], rate: [1, 1.05] }],
  },
  slam: {
    rank: 9,
    every: 0.12,
    layers: [
      { name: "slam", level: [0.08, 0.46], bright: [700, 5000] },
      { name: "puff", level: [0.02, 0.1], rate: [0.6, 0.6], wait: 0.05 },
    ],
  },
  raise: {
    rank: 6,
    every: 0.25,
    layers: [
      { name: "groan", level: [0.05, 0.12], rate: [1.3, 0.95] },
      { name: "whoosh", level: [0.02, 0.06], rate: [1.2, 1], above: 0.4 },
    ],
  },
  // the edge of the board knocked back into its corner
  mend: {
    rank: 7,
    every: 0.3,
    layers: [
      { name: "knock", level: [0.09, 0.17], rate: [0.85, 0.75] },
      { name: "thud", level: [0.05, 0.1], rate: [1.05, 0.95], wait: 0.006 },
      { name: "knock", level: [0.03, 0.06], rate: [1, 0.95], wait: 0.09 },
    ],
  },
  tape: {
    rank: 6,
    every: 0.2,
    layers: [{ name: "tape", level: [0.06, 0.1], rate: [1.05, 0.95] }],
  },
  press: {
    rank: 5,
    every: 0.1,
    layers: [{ name: "press", level: [0.05, 0.1], bright: [3200, 5200] }],
  },
};

/** The two that go on for as long as they're raised: how loud, how high and how narrow a band. */
const STREAMS = {
  air: {
    rank: 3,
    most: 3,
    level: [0.012, 0.15],
    pitch: [420, 1900],
    narrow: 3.2,
  },
  slide: {
    rank: 4,
    most: 2,
    level: [0.02, 0.06],
    pitch: [800, 1500],
    narrow: 0.6,
  },
} as const;
// a stream is brought up to date this often, and dies away if it isn't, in seconds
const REFRESH = 0.045;
const LAPSE = 0.13;

interface Sounding {
  rank: number;
  until: number;
  level: number;
  gain: GainNode;
  sources: AudioBufferSourceNode[];
}

interface Stream extends Sounding {
  id: number;
  kind: "air" | "slide";
  since: number;
  filter: BiquadFilterNode;
  source: AudioBufferSourceNode;
}

const RECIPES = { ...WOOD, ...SYLLABLES };
type RecordingName = WoodName | SyllableName;
// the ones a first tap needs come first, then the commonest
const FIRST: RecordingName[] = ["tin", "pop", "tap", "air", "thud", "clatter"];
const ORDER = [
  ...new Set([...FIRST, ...(Object.keys(RECIPES) as RecordingName[])]),
];

const between = (low: number, high: number) =>
  low + Math.random() * (high - low);
const along = ([low, high]: readonly [number, number], t: number) =>
  low + (high - low) * t;

/**
 * Everything that can be heard in Breakout. The scene lists what happened since the last frame, and
 * `hear` picks what's worth playing out of it: the most important first, never too many at once, and
 * a crowd's footsteps as a patter rather than one by one.
 *
 * Nothing is recorded. Each sound is worked out a few times over when audio first starts, a little in
 * each frame, and after that only played back at different speeds and brightnesses.
 */
export class BreakoutSound extends ArtifactSound {
  private lanes: AudioNode[][] | null = null;
  private recordings = new Map<RecordingName, AudioBuffer[]>();
  private sounding: Sounding[] = [];
  private streams: Stream[] = [];
  private making: ReturnType<typeof setTimeout> | undefined;

  // when each kind was last heard, when each figure last hit something, and when each one that's
  // talking will have finished
  private last = new Map<SoundEvent["kind"], number>();
  private struck = new Map<number, number>();
  private talking = new Map<number, number>();
  private quietUntil = 0;
  // footsteps in the last second or so
  private bustle = 0;
  private steppedAt = 0;
  // when a visitor last did something, and until when everything makes way for something big
  private stirredAt = 0;
  private hushedUntil = 0;

  /** Plays what's worth hearing out of what happened since the last frame. */
  hear(events: readonly SoundEvent[]) {
    if (!events.length || !this.isEnabled) return;
    if (!this.lanes) {
      // audio is still starting: only what a visitor did is worth waiting for, once it has
      const own = events.filter(
        ({ kind, force }) =>
          (kind === "drop" && force > 0.5) || kind === "pop" || kind === "sweep"
      );
      if (own.length) this.play((context) => this.sort(context, own));
      return;
    }
    this.play((context) => this.sort(context, events));
  }

  /** Cuts everything short, for when the scene starts again. */
  clear() {
    for (const one of this.sounding) this.stop(one, 0.03);
    this.sounding = [];
    this.streams = [];
    this.forget();
  }

  protected build(context: AudioContext, output: GainNode) {
    this.buildOn(context, output);
    const make = () => {
      const missing = ORDER.find(
        (name) => (this.recordings.get(name)?.length ?? 0) < RECIPES[name][0]
      );
      if (!missing) return;
      this.record(missing);
      this.making = setTimeout(make, 16);
    };
    make();
  }

  protected release() {
    clearTimeout(this.making);
    this.clear();
    this.lanes = null;
  }

  /** Sets up what every sound passes through. Apart from `build` so it can be rendered offline. */
  protected buildOn(context: BaseAudioContext, output: AudioNode) {
    // holds a pile of sounds down before it can clip. It also makes everything louder by a fixed
    // amount, which the gain in front of it takes back
    const squeeze = context.createDynamicsCompressor();
    squeeze.threshold.value = -19;
    squeeze.knee.value = 4;
    squeeze.ratio.value = 8;
    squeeze.attack.value = 0.002;
    squeeze.release.value = 0.14;
    const before = context.createGain();
    before.gain.value = LOUDNESS * 0.46;
    // and whatever gets past it is rounded off, so there's a level nothing can go over
    const round = context.createWaveShaper();
    round.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 1024 - 1;
      const over = Math.max(0, Math.abs(x) - 0.26);
      return Math.sign(x) * (Math.abs(x) - over + 0.1 * Math.tanh(over / 0.1));
    });
    before.connect(squeeze).connect(round).connect(output);

    // inside the box, everything rings with the air in it
    const inside = [
      [185, 1.1, 3.5],
      [420, 1.2, 2.5],
    ].map(([frequency, q, gain]) => {
      const filter = context.createBiquadFilter();
      filter.type = "peaking";
      filter.frequency.value = frequency;
      filter.Q.value = q;
      filter.gain.value = gain;
      return filter;
    });
    inside[0].connect(inside[1]).connect(before);
    this.lanes = [inside[0], before].map((room) =>
      Array.from({ length: LANES }, (_, i) => {
        const pan = context.createStereoPanner();
        pan.pan.value = ((i / (LANES - 1)) * 2 - 1) * WIDTH;
        pan.connect(room);
        return pan;
      })
    );
    this.forget();
    this.stirredAt = context.currentTime;
  }

  private forget() {
    this.last.clear();
    this.struck.clear();
    this.talking.clear();
    this.quietUntil = 0;
    this.bustle = 0;
    this.hushedUntil = 0;
  }

  /** Works out one more version of a sound. */
  private record(name: RecordingName) {
    const samples = RECIPES[name][1]() as Float32Array<ArrayBuffer>;
    const buffer = new AudioBuffer({
      length: samples.length,
      sampleRate: RATE,
    });
    buffer.copyToChannel(samples, 0);
    const versions = this.recordings.get(name) ?? [];
    versions.push(buffer);
    this.recordings.set(name, versions);
  }

  private version(name: RecordingName) {
    if (!this.recordings.has(name)) this.record(name);
    const versions = this.recordings.get(name)!;
    return versions[Math.floor(Math.random() * versions.length)];
  }

  private sort(context: BaseAudioContext, events: readonly SoundEvent[]) {
    const now = context.currentTime;
    this.sounding = this.sounding.filter(({ until }) => until > now);
    this.streams = this.streams.filter(({ until }) => until > now);

    const chosen: { event: SoundEvent; rank: number }[] = [];
    for (const event of events) {
      const { kind } = event;
      if (kind === "air" || kind === "slide") {
        this.stream(context, kind, event);
        continue;
      }
      if (event.force > 0.5 && (kind === "drop" || kind === "pop")) {
        this.stirredAt = now;
      }
      if (kind === "step") {
        // each one counts for a little less as time goes by
        this.bustle *= Math.exp(this.steppedAt - now);
        this.bustle++;
        this.steppedAt = now;
      }
      const rank =
        kind === "talk" ? SAYINGS[event.mood ?? "ask"].rank : PARTS[kind].rank;
      chosen.push({ event, rank });
    }
    if (chosen.length > 1) {
      chosen.sort((a, b) => b.rank + b.event.force - (a.rank + a.event.force));
    }

    let starts = 0;
    for (const { event, rank } of chosen) {
      // the biggest moments are several at once, and are heard whole
      if (starts >= MOST_STARTS && rank < 8) break;
      starts +=
        event.kind === "talk"
          ? this.talk(context, event)
          : this.knock(context, event);
    }
  }

  /** Plays a noise, unless there have been enough like it. Returns how many recordings it took. */
  private knock(context: BaseAudioContext, event: SoundEvent) {
    let kind = event.kind as keyof typeof PARTS;
    const { force, id } = event;
    const now = context.currentTime;
    if (kind === "thud" || kind === "clack") {
      this.hush(id);
      // the rest of a body coming down just after its first part is only a rattle
      const again = now - (this.struck.get(id) ?? -1) < 0.17;
      if (this.struck.size > 60) this.struck.clear();
      this.struck.set(id, now);
      if (again) kind = "roll";
    }

    const part = PARTS[kind];
    if (now - (this.last.get(kind) ?? -1) < part.every) return 0;
    let { layers } = part;
    let level = 1;
    if (kind === "step") {
      const share = Math.min(1, MOST_STEPS / this.bustle);
      if (Math.random() > share) return 0;
      level = share ** 0.45;
      layers = event.onWood ? ON_WOOD : ON_FLOOR;
      if (Math.random() < 1 - share * 1.6) layers = MANY;
    }
    this.last.set(kind, now);

    // all but the biggest things quiet down once nobody has touched anything for a while
    if (part.rank < 8) level *= this.calm(now);
    if (part.rank >= 8 && force > 0.3) this.makeWay(now);
    // everyone has a slightly different build
    const build = id < 0 ? 1 : 1 + ((id * 0.618) % 1) * 0.16 - 0.08;
    let count = 0;
    for (const layer of layers) {
      if (layer.above && force < layer.above) continue;
      const loud = along(layer.level, force ** 1.3) * level;
      const played = this.start(context, event, part.rank, loud, {
        bright: along(layer.bright ?? [5200, 11000], force),
        // spread within the frame, so a crowd isn't in step with the screen
        at: now + (layer.wait ?? 0) + Math.random() * 0.012,
        notes: [
          {
            buffer: this.version(layer.name),
            rate:
              (along(layer.rate ?? [1, 1], force) *
                build *
                between(0.94, 1.06)) /
              event.size,
          },
        ],
      });
      if (played) count++;
    }
    return count;
  }

  /** Says something, unless there's enough being said. */
  private talk(context: BaseAudioContext, event: SoundEvent) {
    const { id, to, mood = "ask" } = event;
    const saying = SAYINGS[mood];
    const now = context.currentTime;
    if (this.talking.size > 40) this.talking.clear();
    let busy = 0;
    this.talking.forEach((until) => {
      if (until > now) busy++;
    });
    let start = now;
    if (to !== undefined) {
      // an answer waits for the question, and there isn't one if nobody heard that
      const asked = this.talking.get(to) ?? -Infinity;
      if (asked < now - 0.8 || asked > now + 2.5) return 0;
      start = Math.max(now, asked + between(0.1, 0.24));
    } else {
      if ((this.talking.get(id) ?? 0) > now && !saying.choir) return 0;
      if (busy >= (saying.blurted ? MOST_BLURTING : MOST_TALKING)) return 0;
      if (!saying.blurted && now < this.quietUntil) return 0;
    }
    const calm = this.calm(now);
    let ends = start;
    let count = 0;
    for (let i = 0; i < (saying.choir ?? 1); i++) {
      // in a choir, the others are whoever has the numbers around this one's
      const voice = voiceOf(id + i * 7, i ? between(0.93, 1.07) : event.size);
      let at = start + (i ? between(0, 0.045) : 0);
      const notes = saying.notes().map(([name, note, slide, slow, rest]) => {
        const buffer = this.version(name);
        const rate = voice.pitch * 2 ** ((note + between(-0.4, 0.4)) / 12);
        const from = at;
        // a high voice says each one quicker, since it's the same recording played faster. The next
        // one follows less quickly than that, or high voices would gabble and low ones drawl
        at +=
          ((0.85 * buffer.duration) / Math.sqrt(rate)) *
            voice.slow *
            (slow ?? 1) +
          (rest ?? 0);
        return { buffer, rate, slide, at: from };
      });
      const level = saying.level * calm * (saying.choir ? 0.62 : 1);
      const played = this.start(context, event, saying.rank, level, {
        bright: saying.bright * voice.bright,
        body: voice.body,
        at: start,
        notes,
      });
      if (!played) break;
      ends = Math.max(ends, at);
      count++;
    }
    if (!count) return 0;
    this.talking.set(id, ends);
    if (!saying.blurted) this.quietUntil = ends + HUSH * between(1, 2);
    return count;
  }

  /** How loud the everyday things are: less so the longer it is since a visitor did something. */
  private calm(now: number) {
    const alone = (now - this.stirredAt - SETTLES_AFTER) / SETTLES_AFTER;
    return along([1, SETTLED], Math.min(1, Math.max(0, alone)));
  }

  /** Starts one or more recordings, one after another, as one voice. Returns whether it could. */
  private start(
    context: BaseAudioContext,
    { x, depth, outside }: SoundEvent,
    rank: number,
    level: number,
    {
      bright,
      body,
      at,
      notes,
    }: {
      bright: number;
      body?: number;
      at: number;
      notes: {
        buffer: AudioBuffer;
        rate: number;
        slide?: number;
        at?: number;
      }[];
    }
  ) {
    const now = context.currentTime;
    if (!this.lanes || !this.findRoom(rank)) return false;
    const hushed = now < this.hushedUntil && rank < 8;
    const loud =
      level * (1 - 0.3 * depth) * (hushed ? 0.4 : 1) * between(0.85, 1.12);

    // further back is duller as well as quieter
    const tone = context.createBiquadFilter();
    tone.type = "lowpass";
    tone.Q.value = 0.5;
    tone.frequency.value = bright * (1 - 0.4 * depth);
    const gain = context.createGain();
    gain.gain.value = loud;
    const lane = Math.round(x * (LANES - 1));
    tone.connect(gain).connect(this.lanes[outside ? 1 : 0][lane]);
    let entry: AudioNode = tone;
    if (body) {
      const hollow = context.createBiquadFilter();
      hollow.type = "peaking";
      hollow.frequency.value = body;
      hollow.Q.value = 2.2;
      hollow.gain.value = 7;
      hollow.connect(tone);
      entry = hollow;
    }

    let until = at;
    const sources = notes.map((note) => {
      const source = context.createBufferSource();
      source.buffer = note.buffer;
      source.playbackRate.value = note.rate;
      const from = note.at ?? at;
      let lasts = note.buffer.duration / note.rate;
      if (note.slide) {
        // sliding down takes longer to get through, and sliding up less
        const end = 2 ** (note.slide / 12);
        lasts *= Math.log(end) / (end - 1);
        source.playbackRate.setValueAtTime(note.rate, from);
        source.playbackRate.exponentialRampToValueAtTime(
          note.rate * end,
          from + lasts
        );
      }
      source.connect(entry);
      source.start(from);
      until = Math.max(until, from + lasts);
      return source;
    });
    sources[sources.length - 1].onended = () => gain.disconnect();
    this.sounding.push({ rank, until, level: loud, gain, sources });
    return true;
  }

  /** Keeps something that goes on, going: starts it, or brings it up to date. */
  private stream(
    context: BaseAudioContext,
    kind: "air" | "slide",
    event: SoundEvent
  ) {
    const { rank, most, level, pitch, narrow } = STREAMS[kind];
    const { id, force, x, depth, outside } = event;
    const now = context.currentTime;
    let stream = this.streams.find((one) => one.id === id && one.kind === kind);
    if (stream && now - stream.since < REFRESH) return;
    if (!stream) {
      if (this.streams.filter((one) => one.kind === kind).length >= most) {
        return;
      }
      if (!this.lanes || !this.findRoom(rank)) return;
      const source = context.createBufferSource();
      source.buffer = this.version(kind);
      source.loop = true;
      source.playbackRate.value = between(0.85, 1.2) / event.size;
      const filter = context.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = narrow;
      filter.frequency.value = along(pitch, force);
      const gain = context.createGain();
      gain.gain.value = 0;
      const lane = Math.round(x * (LANES - 1));
      source
        .connect(filter)
        .connect(gain)
        .connect(this.lanes[outside ? 1 : 0][lane]);
      source.start(now, Math.random() * source.buffer.duration);
      source.onended = () => gain.disconnect();
      stream = {
        id,
        kind,
        rank,
        since: now,
        until: now,
        level: 0,
        gain,
        filter,
        source,
        sources: [source],
      };
      this.streams.push(stream);
      this.sounding.push(stream);
    }

    stream.since = now;
    stream.level = along(level, force ** 1.5) * (1 - 0.3 * depth);
    stream.until = now + LAPSE + 0.25;
    stream.filter.frequency.setTargetAtTime(along(pitch, force), now, 0.05);
    // it's always on its way out, and only being asked for again keeps it up. So it can't be left
    // running, whatever happens to whoever was making it
    const { gain } = stream.gain;
    gain.cancelScheduledValues(now);
    gain.setTargetAtTime(stream.level, now, 0.04);
    gain.setTargetAtTime(0, now + LAPSE, 0.04);
    stream.source.stop(stream.until);
  }

  /** Ends whatever one of them was in the middle of, now that it has hit something. */
  private hush(id: number) {
    for (const stream of this.streams) {
      if (stream.id === id) this.stop(stream, 0.015);
    }
    this.streams = this.streams.filter((stream) => stream.id !== id);
  }

  /** Makes sure there's room for one more, by cutting off something that matters less. */
  private findRoom(rank: number) {
    if (this.sounding.length < MOST_VOICES) return true;
    if (this.sounding.length >= VERY_MOST) return false;
    let least: Sounding | null = null;
    for (const one of this.sounding) {
      if (one.rank >= rank) continue;
      if (!least || one.rank < least.rank) least = one;
    }
    if (!least) return false;
    this.stop(least, 0.008);
    return true;
  }

  private stop(one: Sounding, fade: number) {
    const now = one.gain.context.currentTime;
    // already over, and only not cleared away yet
    if (one.until <= now) return;
    one.gain.gain.cancelScheduledValues(now);
    one.gain.gain.setTargetAtTime(0, now, fade);
    // counted until it's really gone, but nothing can cut it off twice
    one.until = Math.min(one.until, now + fade * 5);
    one.rank = Infinity;
    for (const source of one.sources) source.stop(now + fade * 5);
  }

  /** Turns the small things down while something big happens. */
  private makeWay(now: number) {
    this.hushedUntil = now + 0.7;
    for (const { rank, level, gain } of this.sounding) {
      if (rank < 6) gain.gain.setTargetAtTime(level * 0.35, now, 0.02);
    }
  }
}

const ON_FLOOR: Layer[] = [
  {
    name: "tap",
    level: [0.03, 0.075],
    rate: [0.92, 1.2],
    bright: [1500, 4600],
  },
];
const ON_WOOD: Layer[] = [
  {
    name: "clack",
    level: [0.018, 0.04],
    rate: [0.8, 0.95],
    bright: [1800, 4200],
  },
];
const MANY: Layer[] = [
  {
    name: "patter",
    level: [0.05, 0.08],
    rate: [0.95, 1.2],
    bright: [1300, 3000],
  },
];
