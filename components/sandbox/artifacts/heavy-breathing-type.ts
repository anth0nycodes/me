export const LIGHTEST = 100;
export const HEAVIEST = 900;
// widths are measured at every so many units of weight, and read off in between
const STEP = 100;
const STEPS = (HEAVIEST - LIGHTEST) / STEP + 1;

/**
 * How wide each letter of a word is at any weight, and how much closer each pair sits (kerning),
 * in ems. Measured once, since measuring text is the slow part of setting it.
 */
export class WordWidths {
  private widths: Float64Array[];
  private kerns: Float64Array[];

  constructor(
    ctx: CanvasRenderingContext2D,
    family: string,
    readonly letters: readonly string[]
  ) {
    this.widths = letters.map(() => new Float64Array(STEPS));
    this.kerns = letters.map(() => new Float64Array(STEPS));
    for (let step = 0; step < STEPS; step++) {
      ctx.font = `${LIGHTEST + step * STEP} 100px ${family}`;
      letters.forEach((letter, index) => {
        this.widths[index][step] = ctx.measureText(letter).width / 100;
      });
      letters.forEach((letter, index) => {
        if (index === 0) return;
        const pair = ctx.measureText(letters[index - 1] + letter).width / 100;
        this.kerns[index][step] =
          pair - this.widths[index - 1][step] - this.widths[index][step];
      });
    }
  }

  widthOf(index: number, weight: number) {
    return readAt(this.widths[index], weight);
  }

  /** The gap between a letter and the one before it, usually a little under 0. */
  kernBefore(index: number, weight: number) {
    return readAt(this.kerns[index], weight);
  }
}

function readAt(table: Float64Array, weight: number) {
  const at = (weight - LIGHTEST) / STEP;
  const step = Math.min(Math.floor(at), STEPS - 2);
  return table[step] + (table[step + 1] - table[step]) * (at - step);
}
