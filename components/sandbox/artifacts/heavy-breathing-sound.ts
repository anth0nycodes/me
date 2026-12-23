import { ArtifactSound } from "@/components/sandbox/artifact-sound";
import {
  flowOf,
  lengthOf,
  type Breath,
} from "@/components/sandbox/artifacts/heavy-breathing-breath";

// how loud each way is at its fastest
const INHALE_LEVEL = 0.1;
const EXHALE_LEVEL = 0.092;
// how much of the extra rush when a held breath is let go is heard
const RUSH = 0.4;
// seconds of noise before it loops
const NOISE = 7;
// seconds between changes, and how long each takes to settle. The ear can't tell it's in steps
const UPDATE = 0.03;
const SMOOTHING = 0.04;

/**
 * A breath of air: one loop of soft noise through filters that move the way a throat does. In is
 * brighter and rises, narrowed as if through the nose. Out is lower and longer, and falls away.
 */
export class BreathSound extends ArtifactSound {
  private noise: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private level: GainNode | null = null;
  // from the lungs out: what's below the breath, two hollows of the throat, and what's above it
  private floor: BiquadFilterNode | null = null;
  private throat: BiquadFilterNode | null = null;
  private mouth: BiquadFilterNode | null = null;
  private ceiling: BiquadFilterNode | null = null;
  private updated = 0;

  /** Moves the sound to where the breath is. Call it every frame. */
  follow(breath: Breath) {
    const now = this.level?.context.currentTime ?? 0;
    if (!this.level || now - this.updated < UPDATE) return;
    this.updated = now;
    const { isInhaling, progress, flow, elapsed } = breath;
    const air = Math.min(flow, 1) + RUSH * Math.max(flow - 1, 0);
    this.shape(isInhaling, progress, air, elapsed, now);
  }

  /** Breathes once, in or out, for when nothing is moving. */
  breatheOnce(isInhaling: boolean) {
    this.play((context) => {
      const start = context.currentTime;
      // whatever was left of the last one
      for (const param of this.params()) param.cancelScheduledValues(start);
      const length = lengthOf(isInhaling);
      for (let at = 0; at <= length; at += UPDATE * 2) {
        const progress = at / length;
        const flow = flowOf(isInhaling, progress);
        this.shape(isInhaling, progress, flow, at, start + at);
      }
      this.level?.gain.setTargetAtTime(0, start + length, SMOOTHING);
    });
  }

  private shape(
    isInhaling: boolean,
    progress: number,
    flow: number,
    elapsed: number,
    when: number
  ) {
    const { level, floor, throat, mouth, ceiling } = this;
    if (!level || !floor || !throat || !mouth || !ceiling) return;
    // two slow wanders that don't line up, so no two breaths are quite the same
    const drift =
      0.6 * Math.sin(elapsed * 1.3) + 0.4 * Math.sin(elapsed * 2.9 + 1);
    const waver =
      0.6 * Math.sin(elapsed * 2.1 + 2) + 0.4 * Math.sin(elapsed * 4.7);
    const bend = 1 + 0.07 * drift;
    // more air is brighter as well as louder
    const push = 0.7 + 0.3 * flow;

    const set = (param: AudioParam, value: number) =>
      param.setTargetAtTime(value, when, SMOOTHING);
    if (isInhaling) {
      set(level.gain, INHALE_LEVEL * flow * (1 + 0.1 * waver));
      set(floor.frequency, 420);
      set(throat.frequency, (900 + 550 * progress) * bend);
      set(mouth.frequency, (2300 + 1100 * progress) * bend);
      set(ceiling.frequency, (3400 + 2400 * progress) * push);
    } else {
      set(level.gain, EXHALE_LEVEL * flow * (1 + 0.1 * waver));
      set(floor.frequency, 130);
      set(throat.frequency, (680 - 300 * progress) * bend);
      set(mouth.frequency, (1650 - 700 * progress) * bend);
      set(ceiling.frequency, (2500 - 1700 * progress) * push);
    }
  }

  private params() {
    const { level, floor, throat, mouth, ceiling } = this;
    if (!level || !floor || !throat || !mouth || !ceiling) return [];
    return [
      level.gain,
      floor.frequency,
      throat.frequency,
      mouth.frequency,
      ceiling.frequency,
    ];
  }

  protected release() {
    this.source?.stop(this.source.context.currentTime + 0.5);
    this.source = null;
    this.level = null;
    this.floor = null;
    this.throat = null;
    this.mouth = null;
    this.ceiling = null;
  }

  protected build(context: AudioContext, output: GainNode) {
    const filter = (type: BiquadFilterType, q: number, gain = 0) => {
      const node = context.createBiquadFilter();
      node.type = type;
      node.Q.value = q;
      node.gain.value = gain;
      return node;
    };
    this.floor = filter("highpass", 0.6);
    this.throat = filter("peaking", 1.4, 8);
    this.mouth = filter("peaking", 1.8, 7);
    this.ceiling = filter("lowpass", 0.5);
    this.level = context.createGain();
    this.level.gain.value = 0;
    this.updated = 0;
    // it may start in the middle of a breath, so it comes in gently
    const opening = context.createGain();
    opening.gain.setValueAtTime(0, context.currentTime);
    opening.gain.linearRampToValueAtTime(1, context.currentTime + 0.5);

    // kept for as long as it's open, rather than made again each time it's unmuted
    this.noise ??= softNoise(context);
    this.source = context.createBufferSource();
    this.source.buffer = this.noise;
    this.source.loop = true;
    this.source
      .connect(this.floor)
      .connect(this.throat)
      .connect(this.mouth)
      .connect(this.ceiling)
      .connect(this.level)
      .connect(opening)
      .connect(output);
    this.source.start();
  }
}

/**
 * Pink noise, which has the balance of moving air where plain white noise hisses like a television.
 * Each side is part shared and part its own, so it's a little wider than the middle.
 */
function softNoise(context: AudioContext) {
  const rate = context.sampleRate;
  const length = Math.floor(rate * NOISE);
  const fade = Math.floor(rate * 0.5);
  const shared = pinkNoise(length + fade);
  const buffer = context.createBuffer(2, length, rate);
  for (let side = 0; side < 2; side++) {
    const own = pinkNoise(length + fade);
    const out = buffer.getChannelData(side);
    for (let i = 0; i < length; i++) out[i] = 0.8 * shared[i] + 0.6 * own[i];
    // the start fades in over what would have come after the end, so there's no seam to hear
    for (let i = 0; i < fade; i++) {
      const after = 0.8 * shared[length + i] + 0.6 * own[length + i];
      const turn = ((i / fade) * Math.PI) / 2;
      out[i] = out[i] * Math.sin(turn) + after * Math.cos(turn);
    }
  }
  return buffer;
}

/** White noise through a few leaky averages, each slower than the last (Paul Kellet's method). */
function pinkNoise(length: number) {
  const out = new Float32Array(length);
  let slow = 0;
  let middle = 0;
  let quick = 0;
  for (let i = 0; i < length; i++) {
    const white = Math.random() * 2 - 1;
    slow = 0.99765 * slow + white * 0.099046;
    middle = 0.963 * middle + white * 0.2965164;
    quick = 0.57 * quick + white * 1.0526913;
    out[i] = (slow + middle + quick + white * 0.1848) * 0.2;
  }
  return out;
}
