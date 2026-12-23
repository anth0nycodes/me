import type { Mood } from "@/components/sandbox/artifacts/breakout-sound-talk";

/**
 * What the scene tells the sound about. The simulation only ever adds to a list, so it knows nothing
 * of audio and runs the same with nobody listening.
 */

/** Something that makes a noise. breakout-sound.ts says what each one sounds like. */
export type Noise =
  // coming in: dropped from above, stood straight on the ground, or swept away for a new start
  | "drop"
  | "pop"
  | "poof"
  | "sweep"
  // coming down. `air` and `slide` go on for as long as they keep being raised
  | "air"
  | "thud"
  | "clack"
  | "bonk"
  | "fizz"
  | "roll"
  | "settle"
  // coming round
  | "stir"
  | "creak"
  | "dizzy"
  // getting about
  | "step"
  | "scuff"
  | "jump"
  | "land"
  // at the walls, and at each other
  | "shove"
  | "knock"
  | "bang"
  | "scratch"
  | "slide"
  | "grip"
  | "poke"
  | "climb"
  | "wobble"
  // the box itself
  | "flap"
  | "ram"
  | "crack"
  | "burst"
  | "topple"
  | "slam"
  // mending it: a pull on the fallen wall, pushing it home, a strip of tape, and rubbing that flat
  | "raise"
  | "mend"
  | "tape"
  | "press";

export interface SoundEvent {
  kind: Noise | "talk";
  // across the stage, 0 at the left to 1 at the right, and into it, 0 at the front to 1 at the back
  x: number;
  depth: number;
  // how hard, from 0 to 1
  force: number;
  // who made it, or -1 for the box
  id: number;
  size: number;
  // out on the table rather than in the box
  outside: boolean;
  // standing on somebody rather than on the floor
  onWood?: boolean;
  // for talk: what it means, and who it's to. An answer waits for them to finish
  mood?: Mood;
  to?: number;
}

/** The parts of the scene that place a sound. */
interface Scene {
  heard: SoundEvent[];
  edge: number;
  half: number;
}

interface Speaker {
  id: number;
  size: number;
  depth: number;
  x: ArrayLike<number>;
}

// with nobody listening, in a test say, the list stops growing here
const MOST_HEARD = 160;
// the joint a figure is heard from
const CHEST = 2;

/**
 * Adds a noise to what's been heard since the last frame.
 *
 * @param from - Who made it, or how far across the scene it was, in the scene's own units.
 * @param force - How hard, from 0 to 1. Anything outside that is brought back into it.
 */
export function makeNoise(
  scene: Scene,
  kind: SoundEvent["kind"],
  from: Speaker | number,
  force = 0.5,
  more?: Pick<SoundEvent, "onWood" | "mood" | "to">
) {
  if (scene.heard.length >= MOST_HEARD) return;
  const who = typeof from === "number" ? null : from;
  const x = typeof from === "number" ? from : from.x[CHEST];
  scene.heard.push({
    kind,
    x: Math.min(1, Math.max(0, (x / scene.edge + 1) / 2)),
    // figures count the other way, from -1 at the back to 1 at the front
    depth: who ? Math.min(1, Math.max(0, (1 - who.depth) / 2)) : 0.4,
    force: Math.min(1, Math.max(0, force)),
    id: who ? who.id : -1,
    size: who ? who.size : 1,
    outside: Math.abs(x) > scene.half + 6,
    ...more,
  });
}

/**
 * Has a figure say something, or not: `odds` is how likely it is to bother. With `to`, it's an answer,
 * and waits for them to finish.
 *
 * The luck isn't the scene's own, or listening would change what happens next.
 */
export function speak(
  scene: Scene,
  who: Speaker,
  mood: Mood,
  odds = 1,
  to?: { id: number }
) {
  if (Math.random() < odds) {
    makeNoise(scene, "talk", who, 0.5, { mood, to: to?.id });
  }
}
