import type {
  GuitarPart,
  GuitarSpot,
} from "@/components/sandbox/artifacts/guitar-body";

/** One way a piece of wood shakes: its pitch, how many seconds it lasts, and how strongly. */
type Mode = [frequency: number, ring: number, size: number];

// how long a knock lasts, in seconds
const LENGTH = 0.6;

/**
 * What a fingertip meets on each part. `click` is how much of the contact itself is heard,
 * `bright` the pitch above which the part stops answering, and `top` how much of the knock gets
 * through to the soundboard underneath.
 */
const PARTS: Record<
  GuitarPart,
  { modes: Mode[]; click: number; bright: number; top: number; level: number }
> = {
  // spruce, thin and wide
  top: { modes: [], click: 0.1, bright: 1300, top: 1, level: 0.9 },
  // plastic binding over the sides, with no give in it
  edge: {
    modes: [
      [880, 0.09, 0.9],
      [1620, 0.06, 0.8],
      [2740, 0.04, 0.5],
    ],
    click: 0.3,
    bright: 3800,
    top: 0.3,
    level: 0.6,
  },
  // a solid block of rosewood
  bridge: {
    modes: [
      [430, 0.16, 0.9],
      [760, 0.12, 1],
      [1290, 0.08, 0.6],
      [2050, 0.04, 0.3],
    ],
    click: 0.2,
    bright: 2600,
    top: 0.5,
    level: 0.75,
  },
  // a thin sheet of plastic, stuck to the top
  pickguard: {
    modes: [
      [1480, 0.05, 0.5],
      [2650, 0.035, 0.6],
      [3900, 0.025, 0.45],
    ],
    click: 0.5,
    bright: 5500,
    top: 0.55,
    level: 0.6,
  },
  // ebony on mahogany, long and dense
  neck: {
    modes: [
      [560, 0.1, 0.8],
      [1130, 0.08, 1],
      [2080, 0.05, 0.6],
      [3300, 0.03, 0.3],
    ],
    click: 0.3,
    bright: 3600,
    top: 0.12,
    level: 0.6,
  },
  // nothing there to hit but the air in the body
  hole: {
    modes: [
      [98, 0.5, 1],
      [196, 0.24, 0.8],
      [310, 0.12, 0.4],
    ],
    click: 0.06,
    bright: 900,
    top: 0,
    level: 0.8,
  },
};

/**
 * How the soundboard answers a knock at a spot. Each of its modes moves some places more than
 * others, so the sound changes all the way across it: deep behind the bridge, where it's widest
 * and loosest, and higher and shorter toward the neck, the waist and the rim.
 */
function soundboard({ x, y, inset }: GuitarSpot): Mode[] {
  const bump = (cx: number, reach: number) =>
    Math.exp(-(((x - cx) / reach) ** 2));
  const lower = bump(-8, 4.6) * Math.exp(-((y / 5) ** 2));
  const upper = bump(3.4, 3.2);
  const waist = bump(-1.8, 2.4);
  const patches = (across: number, along: number) =>
    0.15 + 0.5 * Math.abs(Math.cos(x * along + 0.6) * Math.cos(y * across));

  const modes: Mode[] = [
    [104, 0.42, 1.1 * lower],
    [198, 0.32, 1.2 * lower],
    [286, 0.24, 0.3 * Math.abs(y) * bump(-8, 5)],
    [372, 0.2, 0.22 * Math.abs(x + 8) * bump(-8, 5)],
    [468, 0.17, 0.9 * upper],
    [596, 0.15, 0.9 * waist],
    [735, 0.12, 0.6 * upper + patches(0.5, 0.45) * 0.5],
    [960, 0.09, patches(0.8, 0.6) * 0.55],
    [1310, 0.06, patches(1.1, 0.8) * 0.45],
  ];
  // the rim holds the wood tight, and the braces under the treble side are stiffer
  const tight = (1 + 0.45 * Math.exp(-inset / 0.9)) * (1 + 0.012 * y);
  const free = 1 - 0.6 * Math.exp(-inset / 0.9);
  return modes.map(([frequency, ring, size]) => [
    frequency * tight,
    ring * free,
    size,
  ]);
}

/** A little higher where a part is narrow or thin, and lower where there's more of it. */
function partPitch({ part, x, y }: GuitarSpot) {
  switch (part) {
    case "edge":
      return Math.min(1.4, Math.max(0.75, 1.6 - Math.abs(y) / 9));
    case "bridge":
      return 1 + 0.09 * Math.abs(y);
    case "pickguard":
      return 1 - 0.05 * (x + 2);
    case "neck":
      return 1 + 0.02 * (x - 6);
    default:
      return 1;
  }
}

/** The sound of a knock on part of the guitar, worked out for that exact spot. */
export function knockedWood(context: BaseAudioContext, spot: GuitarSpot) {
  const { modes, click, bright, top, level } = PARTS[spot.part];
  const pitch = partPitch(spot);
  const all: Mode[] = [
    ...modes.map(([f, ring, size]): Mode => [f * pitch, ring, size]),
    ...soundboard(spot).map(([f, ring, size]): Mode => [f, ring, size * top]),
  ];

  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.floor(rate * LENGTH), rate);
  const out = buffer.getChannelData(0);
  for (const [frequency, ring, size] of all) {
    // no two knocks land quite the same
    const turn =
      (2 * Math.PI * frequency * (0.988 + Math.random() * 0.024)) / rate;
    const strength =
      size *
      (0.85 + Math.random() * 0.3) *
      Math.exp(-((frequency / bright) ** 2));
    // `ring` is how long it takes to fall by 60dB. Each sample follows from the two before it,
    // which draws a dying sine wave without working out a sine every time
    const decay = Math.pow(0.001, 1 / (ring * rate));
    const feedback = 2 * decay * Math.cos(turn);
    let before = 0;
    let now = strength * Math.sin(turn);
    for (let i = 1; i < out.length; i++) {
      out[i] += now;
      const next = feedback * now - decay * decay * before;
      before = now;
      now = next;
    }
  }

  // the fingertip landing: a few milliseconds of noise, duller on softer parts
  const smooth = Math.exp((-2 * Math.PI * bright) / rate);
  let dull = 0;
  for (let i = 0; i < rate * 0.02; i++) {
    dull = dull * smooth + (Math.random() * 2 - 1) * (1 - smooth);
    out[i] += dull * click * 4 * Math.exp(-i / (rate * 0.0025));
  }

  let peak = 0;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  const fade = rate * 0.05;
  for (let i = 0; i < out.length; i++) {
    out[i] *= (level / peak) * Math.min(1, (out.length - i) / fade);
  }
  return buffer;
}
