import { ArtifactSound } from "@/components/sandbox/artifact-sound";
import type { GuitarSpot } from "@/components/sandbox/artifacts/guitar-body";
import { knockedWood } from "@/components/sandbox/artifacts/guitar-knock";

// standard tuning, low to high: E2 A2 D3 G3 B3 E4
const NOTES = [82.41, 110, 146.83, 196, 246.94, 329.63];
// how long each string rings, in seconds
const RING = 3.5;
// where the pick meets the string, as a fraction of its length: near the sound hole
const PICK = 0.22;
// how much of a knock on each part reaches the strings
const HUM: Record<GuitarSpot["part"], number> = {
  top: 0.012,
  bridge: 0.02,
  pickguard: 0.008,
  edge: 0.005,
  neck: 0.012,
  hole: 0.004,
};

/**
 * Six plucked strings, worked out from scratch with no recordings: a burst of noise goes round a
 * loop as long as the note's wavelength, losing a little of its brightness each time
 * (Karplus-Strong), then through a few resonances that stand in for the guitar's body.
 *
 * Knocks on the wood are worked out too, in guitar-knock.ts.
 */
export class GuitarSound extends ArtifactSound {
  private body: AudioNode | null = null;
  // straight to the speakers, for sounds that already have the body in them
  private mix: AudioNode | null = null;
  private notes: AudioBuffer[] = [];
  private ringing: (GainNode | null)[] = NOTES.map(() => null);
  private knocking: GainNode | null = null;

  /**
   * Plucks a string.
   *
   * @param index - Which string, from 0 (the lowest) to 5.
   * @param fret - Which fret it's held at, or 0 for the open string.
   * @param force - How hard, from 0 to 1.
   * @param delay - Seconds to wait, so strings crossed at once still sound one after another.
   */
  pluck(index: number, fret: number, force: number, delay = 0) {
    this.play((context) => {
      const { body } = this;
      if (!body) return;

      // the hand has moved on from the wood to the strings
      this.knocking?.gain.setTargetAtTime(0, context.currentTime, 0.02);
      this.knocking = null;

      const at = context.currentTime + delay;
      // a string can only ring one note, so the last one is cut off
      this.ringing[index]?.gain.setTargetAtTime(0, at, 0.012);
      const gain = context.createGain();
      gain.gain.value = 0.12 + 0.38 * force;
      // a harder pluck is a brighter one
      const tone = context.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = 1400 + 5200 * force;
      const source = context.createBufferSource();
      source.buffer = this.notes[index];
      // each fret is a semitone. Playing the string faster also makes it ring shorter, as it should
      source.playbackRate.value = 2 ** (fret / 12);
      source.connect(tone).connect(gain).connect(body);
      source.start(at);
      source.onended = () => gain.disconnect();
      this.ringing[index] = gain;
    });
  }

  /** Knocks on the guitar's body, which also sets its open strings humming, very faintly. */
  knock(spot: GuitarSpot) {
    this.play((context) => {
      const { mix, body } = this;
      if (!mix || !body) return;

      const gain = context.createGain();
      gain.gain.value = 0.8;
      const source = context.createBufferSource();
      source.buffer = knockedWood(context, spot);
      source.connect(gain).connect(mix);
      source.start();
      source.onended = () => gain.disconnect();
      this.knocking = gain;

      const hum = context.createGain();
      hum.gain.value = HUM[spot.part];
      hum.connect(body);
      this.notes.forEach((note, index) => {
        const string = context.createBufferSource();
        string.buffer = note;
        string.connect(hum);
        string.start();
        if (index === 0) string.onended = () => hum.disconnect();
      });
    });
  }

  protected release() {
    this.body = null;
    this.mix = null;
    this.ringing.fill(null);
    this.knocking = null;
  }

  protected build(context: AudioContext, output: GainNode) {
    // the same strings for as long as it's open, rather than new ones each time it's unmuted
    if (this.notes.length === 0) {
      this.notes = NOTES.map((frequency) => pluckedString(context, frequency));
    }

    // the air in the body, then its top, then a little less boxiness
    const shape: [BiquadFilterType, number, number, number][] = [
      ["highpass", 70, 0.7, 0],
      ["peaking", 108, 1.6, 5],
      ["peaking", 205, 1.8, 4],
      ["peaking", 480, 1, -3],
      ["highshelf", 4200, 0.7, -5],
    ];
    const filters = shape.map(([type, frequency, q, gain]) => {
      const filter = context.createBiquadFilter();
      filter.type = type;
      filter.frequency.value = frequency;
      filter.Q.value = q;
      filter.gain.value = gain;
      return filter;
    });
    filters.forEach((filter, index) => {
      if (index > 0) filters[index - 1].connect(filter);
    });
    // keeps six strings at once from clipping
    const limiter = context.createDynamicsCompressor();
    const volume = context.createGain();
    volume.gain.value = 0.5;
    filters[filters.length - 1]
      .connect(limiter)
      .connect(volume)
      .connect(output);
    this.body = filters[0];
    this.mix = limiter;
  }
}

function pluckedString(context: AudioContext, frequency: number) {
  const rate = context.sampleRate;
  const buffer = context.createBuffer(1, Math.floor(rate * RING), rate);
  const out = buffer.getChannelData(0);

  // the pluck: one wavelength of noise, softened, then with the overtones that have no movement
  // where the pick lands taken out
  const burst = new Float32Array(Math.ceil(rate / frequency));
  for (let i = 0; i < burst.length; i++) burst[i] = Math.random() * 2 - 1;
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < burst.length; i++) {
      burst[i] = (burst[i] + burst.at(i - 1)!) / 2;
    }
  }
  const mean = burst.reduce((sum, value) => sum + value, 0) / burst.length;
  const offset = Math.round(burst.length * PICK);
  burst.forEach((value, i) => {
    out[i] = value - mean - 0.8 * (burst[(i + offset) % burst.length] - mean);
  });

  // how much is left after each trip round the loop. High strings die away sooner
  const loss = Math.pow(0.001, 1 / (frequency * (5 - frequency / 180)));
  // averaging two neighbors dulls the sound a little each trip, and adds half a sample to the
  // loop. Its length is rarely a whole number, so samples are read from between two
  const loop = rate / frequency - 0.5;
  const whole = Math.floor(loop);
  const part = loop - whole;
  for (let i = whole + 2; i < out.length; i++) {
    const near = out[i - whole] * (1 - part) + out[i - whole - 1] * part;
    const far = out[i - whole - 1] * (1 - part) + out[i - whole - 2] * part;
    out[i] = ((near + far) / 2) * loss;
  }

  let peak = 0;
  for (const value of out) peak = Math.max(peak, Math.abs(value));
  const fade = rate * 0.4;
  for (let i = 0; i < out.length; i++) {
    out[i] = (out[i] / peak) * Math.min(1, (out.length - i) / fade);
  }
  return buffer;
}
