import { useEffect, useState } from "react";
import { useAudioEnabled } from "@/context/use-audio-enabled";

// a sound asked for while audio is still starting up plays once it has, unless that took longer
// than this many milliseconds
const PATIENCE = 400;
// seconds to fade out over when it's muted or left, so nothing ends in a click
const FADE = 0.12;

// one for the whole sandbox. Browsers only let sound start from a click, tap or key press, and
// sharing it means that's needed once rather than again at every artifact
let context: AudioContext | null = null;
const mounted = new Set<ArtifactSound>();

function isWanted() {
  return !document.hidden && [...mounted].some((sound) => sound.isEnabled);
}

/**
 * Starts or stops audio to match what's on the page. It runs only while something could be heard,
 * so a muted or hidden page costs nothing.
 */
function settle() {
  if (!isWanted()) {
    // once whatever was playing has faded out
    setTimeout(() => {
      if (!isWanted()) void context?.suspend();
    }, FADE * 1000);
    return;
  }
  // before the first click or tap it would only be refused
  if (!context && !navigator.userActivation?.hasBeenActive) return;
  context ??= new AudioContext();
  const begin = () => mounted.forEach((sound) => sound.begin());
  if (context.state === "running") begin();
  else context.resume().then(begin, () => {});
}

/** Safari only lets sound start inside a click, tap or key press, so each one tries. */
function unlock() {
  if (!isWanted()) return;
  context ??= new AudioContext();
  settle();
}

/**
 * The sound of one artifact, following the site's audio toggle. Use it with useArtifactSound.
 *
 * To make one, extend this: set up anything that lasts in `build`, connected to `output`, and play
 * one-off sounds through `play`. Keep it under about 0.4 at its loudest, to sit level with the
 * others.
 */
export abstract class ArtifactSound {
  isEnabled = false;
  private output: GainNode | null = null;
  private waiting: { run: () => void; since: number }[] = [];

  /** Sets up what lasts: buffers, filters, loops. Called each time sound starts, so also after
   * unmuting. */
  protected abstract build(context: AudioContext, output: GainNode): void;

  /** Lets go of whatever `build` made. Its nodes are already fading out. */
  protected abstract release(): void;

  /** Plays something now. If audio is only just starting, it waits, and is dropped if muted. */
  protected play(run: (context: AudioContext, output: GainNode) => void) {
    if (context?.state === "running" && this.output) {
      run(context, this.output);
      return;
    }
    if (!this.isEnabled) return;
    this.waiting.push({
      run: () => this.play(run),
      since: performance.now(),
    });
    // nothing piles up while the browser still has sound blocked
    this.waiting = this.waiting.slice(-12);
  }

  setEnabled(enabled: boolean) {
    this.isEnabled = enabled;
    if (!enabled) this.end();
    settle();
  }

  mount() {
    mounted.add(this);
    settle();
  }

  unmount() {
    mounted.delete(this);
    this.end();
    settle();
  }

  begin() {
    if (context?.state !== "running") return;
    if (!this.isEnabled || this.output) return;
    this.output = context.createGain();
    this.output.connect(context.destination);
    this.build(context, this.output);
    const now = performance.now();
    const waiting = this.waiting.filter(({ since }) => now - since < PATIENCE);
    this.waiting = [];
    waiting.forEach(({ run }) => run());
  }

  private end() {
    this.waiting = [];
    const { output } = this;
    if (!output) return;
    this.output = null;
    this.release();
    output.gain.setTargetAtTime(0, output.context.currentTime, FADE / 4);
    setTimeout(() => output.disconnect(), FADE * 1000);
  }
}

/** Keeps an artifact's sound going while it's on the stage, and in step with the audio toggle. */
export function useArtifactSound<Sound extends ArtifactSound>(
  create: () => Sound
) {
  const { audioEnabled } = useAudioEnabled();
  const [sound] = useState(create);

  useEffect(() => {
    sound.setEnabled(audioEnabled);
  }, [sound, audioEnabled]);

  useEffect(() => {
    sound.mount();
    // touchend as well as pointerdown, since a finger landing doesn't count as a tap yet
    const events = ["pointerdown", "touchend", "keydown"] as const;
    events.forEach((name) => window.addEventListener(name, unlock));
    document.addEventListener("visibilitychange", settle);
    return () => {
      events.forEach((name) => window.removeEventListener(name, unlock));
      document.removeEventListener("visibilitychange", settle);
      sound.unmount();
    };
  }, [sound]);

  return sound;
}
