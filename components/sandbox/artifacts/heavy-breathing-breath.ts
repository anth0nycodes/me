// seconds for each part of a breath: in, held full, out, and resting empty
const IN = 4.2;
const HOLD = 0.8;
const OUT = 5.6;
const REST = 1.2;
const CYCLE = IN + HOLD + OUT + REST;
// air moves fastest early on and eases off for the rest: the higher this is, the earlier. A breath
// out lets go quickly and then trails away
const IN_EASE = 1.2;
const OUT_EASE = 1.9;
// seconds one word takes to turn into the other. Into "exhale", it starts as soon as the breath is
// full; back into "breathe", in the last of the air
const TURN = 2.2;
const TURN_OUT = IN;
const TURN_IN = CYCLE - 1.6;
// how much faster a breath goes at the moment it's let go after being held
const RELIEF = 1.7;

/**
 * One breath position, going round and round. The picture and the sound both read it, so they can't
 * drift apart.
 */
export class Breath {
  // seconds into the cycle. It opens just as "breathe" has settled
  private at = TURN_IN + TURN - CYCLE;
  private speed = 1;
  private isHeld = false;

  /** Seconds breathed in all, for things that wander slowly and never repeat. */
  elapsed = 0;
  /** Which way the air goes, or is about to go next. */
  isInhaling = true;
  /** How far through this breath in or out, from 0 to 1. */
  progress = 0;
  /** How fast air is moving, from 0 when held to 1 at its fastest, or more when let go. */
  flow = 0;
  /** From 0, the word "breathe", to 1, the word "exhale". */
  turn = 0;

  /**
   * Moves on by a frame.
   *
   * @param holding - Whether the breath is being held. One on its way in fills up first, and one on
   *   its way out catches where it is.
   */
  advance(delta: number, holding: boolean) {
    const isFull = this.at === IN;
    if (this.isHeld && !holding && isFull) this.speed = RELIEF;
    this.isHeld = holding;

    // it can't catch halfway through turning into the other word
    const canCatch = this.at > TURN_OUT + TURN && this.at < TURN_IN - 0.4;
    const target = holding && canCatch ? 0 : 1;
    const settling = this.speed > 1 ? 1.2 : 6;
    this.speed += (target - this.speed) * (1 - Math.exp(-delta * settling));

    const step = delta * this.speed;
    this.elapsed += step;
    const next = this.at + step;
    this.at = holding && this.at <= IN && next >= IN ? IN : next % CYCLE;
    this.read();
  }

  /** Stops at the fullest moment of "breathe", or partway through "exhale". */
  pose(word: "breathe" | "exhale") {
    this.at = word === "breathe" ? IN : IN + HOLD + OUT * 0.42;
    this.read();
  }

  /** How full it is, from 0 to 1, or was a moment ago. */
  airAt(ago: number) {
    const at = (this.at - ago + CYCLE) % CYCLE;
    if (at < IN) return moved(at / IN, IN_EASE);
    if (at < IN + HOLD) return 1;
    if (at < IN + HOLD + OUT)
      return 1 - moved((at - IN - HOLD) / OUT, OUT_EASE);
    return 0;
  }

  private read() {
    const { at } = this;
    this.isInhaling = at < IN || at >= IN + HOLD + OUT;
    const seconds = this.isInhaling ? at : at - IN - HOLD;
    this.progress = at < IN + HOLD + OUT ? Math.max(seconds, 0) : 0;
    this.progress = Math.min(this.progress / (this.isInhaling ? IN : OUT), 1);
    this.flow =
      this.speed * flowAt(this.progress, this.isInhaling ? IN_EASE : OUT_EASE);

    if (at >= TURN_IN) this.turn = 1 - (at - TURN_IN) / TURN;
    else if (at >= TURN_OUT) this.turn = Math.min((at - TURN_OUT) / TURN, 1);
    else this.turn = Math.max(1 - (at + CYCLE - TURN_IN) / TURN, 0);
  }
}

/** How much of a breath has moved, from 0 to 1, this far through it. */
function moved(progress: number, ease: number) {
  return 1 - (1 - progress) ** (ease + 1) * (1 + (ease + 1) * progress);
}

/** How fast it's moving there: the slope of `moved`, with its steepest point as 1. */
export function flowAt(progress: number, ease: number) {
  const fastest = 1 / (ease + 1);
  return (
    (progress * (1 - progress) ** ease) / (fastest * (1 - fastest) ** ease)
  );
}

/** The flow of a whole breath in or out, for playing one on its own. */
export function flowOf(isInhaling: boolean, progress: number) {
  return flowAt(progress, isInhaling ? IN_EASE : OUT_EASE);
}

/** How long a breath in or out takes, in seconds. */
export function lengthOf(isInhaling: boolean) {
  return isInhaling ? IN : OUT;
}
