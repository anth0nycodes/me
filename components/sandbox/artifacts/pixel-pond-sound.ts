import { ArtifactSound } from "@/components/sandbox/artifact-sound";
import {
  bubbles,
  plunk,
  slosh,
  trickle,
} from "@/components/sandbox/artifacts/pixel-pond-water";

// how loud a dropped stone is, and a drag at full tilt
const PLUNK = 0.7;
const SWISH = 1.15;
// the speed that counts as half of full tilt, in stage sizes a second. Lower it and gentler drags
// get louder
const BRISK = 1.3;
// seconds for the water to get going, and to settle again
const SWELL = 0.07;
const SETTLE = 0.12;
// the pitch above which the water is muffled, in Hz, from barely moving to full tilt
const DULL = 650;
const BRIGHT = 9000;
// bubbles a second at full tilt, and the most there can be at once
const FIZZ = 34;
const MOST_BUBBLES = 10;
// how far to the sides it's heard, where 1 is all the way
const SPREAD = 0.55;
// below this the water is still, and there's nothing left to turn down
const SILENT = 0.004;

/** What lasts for as long as there's sound: two loops of water, and the way out for all of it. */
interface Water {
  brook: AudioBufferSourceNode;
  brookGain: GainNode;
  rush: AudioBufferSourceNode;
  rushGain: GainNode;
  tone: BiquadFilterNode;
  pan: StereoPannerNode;
  mix: AudioNode;
}

/**
 * Water, worked out from scratch with no recordings. Moving through it turns up two loops that are
 * always running, and scatters single bubbles over them. The loops, bubbles and dropped stones
 * themselves are made in pixel-pond-water.ts.
 */
export class PondSound extends ArtifactSound {
  private water: Water | null = null;
  private loops: AudioBuffer[] = [];
  private bubbles: AudioBuffer[] = [];
  private bubbling = 0;
  // how hard the water is moving, from 0 to 1. It trails behind the drag
  private stirred = 0;

  /**
   * Drops a stone in.
   *
   * @param across - Where it lands, from 0 (the left) to 1.
   */
  drop(across: number) {
    this.play((context) => {
      if (!this.water) return;
      const weight = Math.random();
      const pan = context.createStereoPanner();
      pan.pan.value = (across * 2 - 1) * SPREAD;
      const gain = context.createGain();
      gain.gain.value = PLUNK;
      const source = context.createBufferSource();
      source.buffer = plunk(context, weight);
      source.connect(gain).connect(pan).connect(this.water.mix);
      source.start();
      source.onended = () => pan.disconnect();
    });
  }

  /**
   * Keeps the swish in step with a drag. Call it every frame, including when nothing's moving, so
   * the water can settle.
   *
   * @param speed - In stage sizes a second, so it's the same drag on a phone as on a desktop.
   * @param across - Where the pointer is, from 0 (the left) to 1.
   * @param elapsed - Seconds since the last call.
   */
  stir(speed: number, across: number, elapsed: number) {
    // climbs steeply at first, then less and less, so no drag is too fast to follow
    const target = speed / (speed + BRISK);
    if (!this.water || (target === 0 && this.stirred === 0)) return;

    const lag = target > this.stirred ? SWELL : SETTLE;
    this.stirred += (target - this.stirred) * (1 - Math.exp(-elapsed / lag));
    if (target === 0 && this.stirred < SILENT) this.stirred = 0;

    const { stirred, water } = this;
    const now = water.pan.context.currentTime;
    // the brook is there as soon as the water moves, and the rush takes over with speed
    const brook = SWISH * 0.9 * stirred * (1.2 - stirred);
    const rush = SWISH * 1.5 * stirred ** 2;
    water.brookGain.gain.setTargetAtTime(brook, now, 0.02);
    water.rushGain.gain.setTargetAtTime(rush, now, 0.02);
    if (stirred === 0) return;

    const tone = DULL * (BRIGHT / DULL) ** stirred;
    water.tone.frequency.setTargetAtTime(tone, now, 0.03);
    // played faster, the bubbles in the loops are both higher and closer together
    water.brook.playbackRate.setTargetAtTime(0.7 + 0.8 * stirred, now, 0.05);
    water.rush.playbackRate.setTargetAtTime(0.6 + stirred, now, 0.05);
    water.pan.pan.setTargetAtTime((across * 2 - 1) * SPREAD, now, 0.05);
    if (Math.random() < FIZZ * stirred ** 1.5 * elapsed) this.bubble(water);
  }

  /** One bubble, somewhere within the next frame or two so they don't fall in step with the screen. */
  private bubble({ tone, pan: { context } }: Water) {
    if (this.bubbling >= MOST_BUBBLES) return;
    this.bubbling++;
    const { stirred } = this;
    const gain = context.createGain();
    gain.gain.value = SWISH * (0.08 + 0.28 * stirred) * Math.random();
    const source = context.createBufferSource();
    source.buffer =
      this.bubbles[Math.floor(Math.random() * this.bubbles.length)];
    // two octaves of sizes. Slowed down, a bubble rings for longer, as a bigger one does
    source.playbackRate.value = 0.55 * 4 ** Math.random();
    source.connect(gain).connect(tone);
    source.start(context.currentTime + Math.random() * 0.03);
    source.onended = () => {
      gain.disconnect();
      this.bubbling--;
    };
  }

  protected release() {
    this.water?.brook.stop(this.water.brook.context.currentTime + 1);
    this.water?.rush.stop(this.water.rush.context.currentTime + 1);
    this.water = null;
    this.stirred = 0;
  }

  protected build(context: AudioContext, output: GainNode) {
    // made once for as long as it's open, rather than again each time it's unmuted
    if (this.loops.length === 0) {
      this.loops = [trickle(context), slosh(context)];
      this.bubbles = bubbles(context);
    }

    // keeps a flurry of stones from clipping
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -20;
    limiter.ratio.value = 12;
    limiter.attack.value = 0.002;
    // it turns everything up as well, so this brings it back down
    const volume = context.createGain();
    volume.gain.value = 0.5;
    limiter.connect(volume).connect(output);
    const pan = context.createStereoPanner();
    pan.connect(limiter);
    const tone = context.createBiquadFilter();
    tone.frequency.value = DULL;
    tone.Q.value = 0.5;
    tone.connect(pan);

    const [brook, rush] = this.loops.map((buffer) => {
      const gain = context.createGain();
      gain.gain.value = 0;
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.connect(gain).connect(tone);
      source.start();
      return { source, gain };
    });
    this.water = {
      brook: brook.source,
      brookGain: brook.gain,
      rush: rush.source,
      rushGain: rush.gain,
      tone,
      pan,
      mix: limiter,
    };
  }
}
