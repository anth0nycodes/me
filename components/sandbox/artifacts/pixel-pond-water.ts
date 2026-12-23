/** One air bubble closing under water, which is what nearly every sound water makes comes from. */
interface Bubble {
  // seconds into the recording
  at: number;
  // where its note starts. A small bubble is higher
  pitch: number;
  // how much higher the note is by the time it dies away: 0.5 is half as high again
  rise: number;
  // seconds until it can't be heard
  ring: number;
  size: number;
}

// samples a second in the loops. Half the usual, since they're muffled anyway, and it's half the
// work to make them
const LOOP_RATE = 24000;
// how loud the loops are on average
const LOOP_LEVEL = 0.15;
// where the single bubbles' notes start. They're played faster or slower for other sizes
const BUBBLE_PITCH = 900;

function between(low: number, high: number) {
  return low + Math.random() * (high - low);
}

/** Like `between`, but even across octaves, the way pitch is heard. */
function pitchBetween(low: number, high: number) {
  return low * (high / low) ** Math.random();
}

/** How much a one-pole filter keeps of its last value, to soften everything above `frequency`. */
function keep(frequency: number, rate: number) {
  return Math.exp((-2 * Math.PI * frequency) / rate);
}

/** Adds a bubble. Anything past the end carries on from the start, so loops have no seam. */
function addBubble(out: Float32Array, rate: number, bubble: Bubble) {
  const { at, pitch, rise, ring, size } = bubble;
  const start = Math.floor(at * rate);
  const length = Math.floor(ring * rate);
  // it swells over its first wave, since starting at full size would click
  const swell = rate / pitch;
  const decay = Math.pow(0.001, 1 / length);
  let strength = size;
  let turn = 0;
  for (let i = 0; i < length; i++) {
    out[(start + i) % out.length] +=
      Math.sin(turn) * strength * Math.min(1, i / swell);
    turn += (2 * Math.PI * pitch * (1 + (rise * i) / length)) / rate;
    strength *= decay;
  }
}

function scale(out: Float32Array, amount: number) {
  for (let i = 0; i < out.length; i++) out[i] *= amount;
}

/** Sets how loud the loudest moment is. */
function setPeak(out: Float32Array, peak: number) {
  let loudest = 0;
  for (const value of out) loudest = Math.max(loudest, Math.abs(value));
  scale(out, peak / loudest);
}

/** Two channels made separately, so the water is all around rather than at a point. */
function stereoLoop(
  context: BaseAudioContext,
  seconds: number,
  fill: (out: Float32Array) => void
) {
  const buffer = context.createBuffer(2, seconds * LOOP_RATE, LOOP_RATE);
  for (let channel = 0; channel < 2; channel++) {
    const out = buffer.getChannelData(channel);
    fill(out);
    // evened out by average loudness, not the peak: one big bubble would turn the rest down, and
    // it'd be louder or quieter on every visit
    let power = 0;
    for (const value of out) power += value * value;
    scale(out, LOOP_LEVEL / Math.sqrt(power / out.length));
  }
  return buffer;
}

/** A few seconds of a brook: small bubbles, close enough together to run into each other. */
export function trickle(context: BaseAudioContext) {
  const seconds = 2.9;
  return stereoLoop(context, seconds, (out) => {
    for (let i = 0; i < seconds * 70; i++) {
      const pitch = pitchBetween(420, 2600);
      addBubble(out, LOOP_RATE, {
        at: Math.random() * seconds,
        pitch,
        rise: between(0.05, 0.5),
        ring: between(24, 60) / pitch,
        // most are faint, and a few stand out
        size: Math.random() ** 3 + 0.08,
      });
    }
  });
}

/**
 * A few seconds of water being pushed about: big bubbles, and the rush of the water itself. The
 * rush comes and goes unevenly, because steady noise sounds like a radio.
 */
export function slosh(context: BaseAudioContext) {
  const seconds = 3.7;
  return stereoLoop(context, seconds, (out) => {
    const high = keep(4200, LOOP_RATE);
    const low = keep(650, LOOP_RATE);
    const slow = keep(7, LOOP_RATE);
    let soft = 0;
    let rumble = 0;
    let surge = 0;
    // round twice, keeping the second: by then the filters have settled, so the end meets the start
    const noise = Float32Array.from(out, () => Math.random() * 2 - 1);
    for (let i = 0; i < out.length * 2; i++) {
      const value = noise[i % out.length];
      soft = soft * high + value * (1 - high);
      rumble = rumble * low + soft * (1 - low);
      // the same noise slowed right down, read from elsewhere so the two aren't linked
      const other = noise[(i + 31000) % out.length];
      surge = surge * slow + other * (1 - slow);
      if (i < out.length) continue;
      out[i - out.length] = (soft - rumble) * (0.25 + Math.abs(surge) * 60);
    }
    for (let i = 0; i < seconds * 170; i++) {
      const pitch = pitchBetween(260, 2800);
      addBubble(out, LOOP_RATE, {
        at: Math.random() * seconds,
        pitch,
        rise: between(0.1, 0.8),
        ring: between(14, 32) / pitch,
        size: 0.45 * Math.random() ** 2,
      });
    }
  });
}

/** Single bubbles, to be scattered on top. Each rises differently. */
export function bubbles(context: BaseAudioContext) {
  return [0.15, 0.35, 0.6, 0.9, 1.3].map((rise) => {
    const rate = context.sampleRate;
    const ring = between(0.05, 0.075);
    const buffer = context.createBuffer(1, Math.ceil(ring * rate) + 1, rate);
    const out = buffer.getChannelData(0);
    const pitch = BUBBLE_PITCH;
    addBubble(out, rate, { at: 0, pitch, rise, ring, size: 1 });
    setPeak(out, 1);
    return buffer;
  });
}

/**
 * A stone dropped in, different every time. The slap of it landing comes first, then the hole it
 * leaves fills in and shuts on a pocket of air, which is the "bloop", and then the last bubbles
 * come up.
 *
 * @param weight - How big a stone, from 0 to 1. A bigger one is deeper, louder and slower.
 */
export function plunk(context: BaseAudioContext, weight: number) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.floor(rate * 0.8), rate);
  const out = buffer.getChannelData(0);

  // the splash. It dulls as it dies away
  const low = keep(300, rate);
  const fall = (0.028 + 0.035 * weight) * rate;
  let soft = 0;
  let rumble = 0;
  for (let i = 0; i < fall * 7; i++) {
    const high = keep(900 + 3400 * Math.exp(-i / fall), rate);
    soft = soft * high + (Math.random() * 2 - 1) * (1 - high);
    rumble = rumble * low + soft * (1 - low);
    const swell = Math.min(1, i / (rate * 0.002));
    out[i] = (soft - rumble) * 0.9 * swell * Math.exp(-i / fall);
  }

  // the stone pushing the water down
  addBubble(out, rate, {
    at: 0,
    pitch: between(150, 185) - 60 * weight,
    rise: -0.25,
    ring: 0.12 + 0.08 * weight,
    size: 0.35 + 0.4 * weight,
  });

  // the pocket of air. Two that shut together, since a single one is too pure a note
  const shuts = between(0.035, 0.06) + 0.04 * weight;
  const pitch = between(0.82, 1.22) * (640 - 350 * weight);
  const rise = between(0.7, 1.7);
  const ring = 0.13 + 0.11 * weight;
  addBubble(out, rate, { at: shuts, pitch, rise, ring, size: 0.9 });
  addBubble(out, rate, {
    at: shuts + between(0.004, 0.016),
    pitch: pitch * between(1.35, 1.75),
    rise: rise * 0.8,
    ring: ring * 0.6,
    size: between(0.1, 0.45),
  });

  const last = 2 + Math.floor(Math.random() * 4 + weight * 2);
  for (let i = 0; i < last; i++) {
    const small = pitchBetween(700, 2300);
    addBubble(out, rate, {
      at: shuts + between(0.05, 0.36),
      pitch: small,
      rise: between(0.2, 0.9),
      ring: between(34, 60) / small,
      size: between(0.06, 0.24),
    });
  }

  setPeak(out, 0.65 + 0.35 * weight);
  return buffer;
}
