"use client";

import { useState } from "react";
import { ArtifactCanvas } from "@/components/sandbox/artifact-canvas";
import { useArtifactSound } from "@/components/sandbox/artifact-sound";
import { Breath } from "@/components/sandbox/artifacts/heavy-breathing-breath";
import { BreathSound } from "@/components/sandbox/artifacts/heavy-breathing-sound";
import {
  LIGHTEST,
  WordWidths,
} from "@/components/sandbox/artifacts/heavy-breathing-type";
import type { CreateScene } from "@/components/sandbox/use-canvas";

const TYPE = "#ffe8d4";
// the ground breathing in, an ember with air on it, and breathing out, the same ember going dark.
// As lightness, color and hue in OKLCH: hue goes the short way round, through crimson, so the
// middle stays as rich as the ends
const EMBER = { lightness: 0.6347, chroma: 0.2043, hue: 33.82 };
const DUSK = { lightness: 0.31, chroma: 0.112, hue: -41 };
// how finely the change between them is mixed, ahead of time
const SHADES = 256;

interface Letter {
  letter: string;
  // its place in each word, or -1 if it isn't in it
  breathe: number;
  exhale: number;
  // when it leaves, travels or arrives, as part of the turn from "breathe" to "exhale". Timed so
  // that each is out of the next one's way
  turns: [start: number, end: number];
}

// every letter that appears. The ones in both words travel, and are drawn over the others
const LETTERS: Letter[] = [
  { letter: "b", breathe: 0, exhale: -1, turns: [0, 0.42] },
  { letter: "r", breathe: 1, exhale: -1, turns: [0, 0.36] },
  { letter: "t", breathe: 4, exhale: -1, turns: [0, 0.4] },
  { letter: "x", breathe: -1, exhale: 1, turns: [0.64, 1] },
  { letter: "l", breathe: -1, exhale: 4, turns: [0.56, 0.96] },
  { letter: "e", breathe: 2, exhale: 0, turns: [0.2, 0.84] },
  { letter: "a", breathe: 3, exhale: 3, turns: [0.08, 0.8] },
  { letter: "e", breathe: 6, exhale: 5, turns: [0.1, 0.82] },
  { letter: "h", breathe: 5, exhale: 2, turns: [0.08, 0.8] },
];
// how heavy the type is when it's full
const FULL = 800;
// and when it's empty, at two sizes in pixels. Small type needs heavier strokes to stay readable,
// which this font has no axis of its own for
const EMPTY = { small: 200, large: 100, smallSize: 70, largeSize: 170 };
// how much smaller the type is empty
const SHRINK = 0.1;
// how much bigger a letter gets under the pointer, and how far to either side of the pointer that
// reaches, in ems: about a letter, so it can be seen to roll from one to the next
const GROW = 0.11;
const REACH = 0.4;
// ems the letters beside it step aside to make room, so it doesn't run into them
const ROOM = 0.034;
// the band the letters stand in, in ems up from the baseline. The pointer has to be about there
const BAND = { top: 0.76, bottom: -0.04, fade: 0.16 };
// ems between letters, added when it's empty and thin, and taken away when it's full
const LOOSE = 0.018;
const TIGHT = -0.006;
// seconds the breath takes to pass along the word
const PASSING = 0.55;
// h and a trade places, so h goes over and a goes under, in ems
const OVER = 0.46;
const UNDER = 0.2;

/** A word in a variable font that fills as it breathes in, then turns into another and empties. */
function createBreathing(sound: BreathSound): CreateScene {
  return (redraw) => {
    const breath = new Breath();
    const shades = Array.from({ length: SHADES }, (_, index) =>
      shadeAt(index / (SHADES - 1))
    );
    const count = LETTERS.length;
    const weights = new Float64Array(count);
    const scales = new Float64Array(count);
    // each letter's center in either word, and as last drawn, to tell how near the pointer is
    const inBreathe = new Float64Array(count);
    const inExhale = new Float64Array(count);
    const centers = new Float64Array(count);
    // how far each is through its part of the turn
    const moves = new Float64Array(count);
    // how much each has grown under the pointer. Its weight never changes for that, so the breath goes
    // on the same underneath
    const nears = new Float64Array(count);

    let family = "";
    let breathe: WordWidths | null = null;
    let exhale: WordWidths | null = null;
    // the type's size, and a font for each weight at that size, made as they're needed
    let size = 0;
    let empty = EMPTY.large;
    let sizedFor = "";
    let fonts: string[] = [];
    let seenPresses = 0;
    let isPosed = false;
    let posed: "breathe" | "exhale" = "breathe";

    /** Lines a word's letters up around 0 and returns how wide it is, in ems. */
    function lineUp(word: "breathe" | "exhale", widths: WordWidths) {
      const places = word === "breathe" ? inBreathe : inExhale;
      const order = ORDER[word];
      let x = 0;
      for (let place = 0; place < order.length; place++) {
        const index = order[place];
        const weight = weights[index];
        if (place > 0) {
          const both = (weight + weights[order[place - 1]]) / 2;
          const fullness = (both - empty) / (FULL - empty);
          x += widths.kernBefore(place, both);
          x += LOOSE + (TIGHT - LOOSE) * fullness;
        }
        const width = widths.widthOf(place, weight) * scales[index];
        places[index] = x + width / 2;
        x += width;
      }
      for (const index of order) places[index] -= x / 2;
      return x;
    }

    function measure(ctx: CanvasRenderingContext2D) {
      breathe = new WordWidths(ctx, family, [..."breathe"]);
      exhale = new WordWidths(ctx, family, [..."exhale"]);
      sizedFor = "";
    }

    /** Sizes the type so either word fits with every letter at its fullest. */
    function fit(width: number, height: number) {
      const box = `${width} ${height}`;
      if (sizedFor === box || !breathe || !exhale) return;
      sizedFor = box;
      weights.fill(FULL);
      scales.fill(1);
      const widest = Math.max(
        lineUp("breathe", breathe),
        lineUp("exhale", exhale)
      );
      size = Math.min((width * 0.86) / widest, height * 0.6);
      empty = mix(
        EMPTY.small,
        EMPTY.large,
        span(size, EMPTY.smallSize, EMPTY.largeSize)
      );
      fonts = [];
    }

    return ({ ctx, width, height, delta, pointer, still }) => {
      if (!family) {
        family = getComputedStyle(ctx.canvas).fontFamily;
        const ready = () => {
          measure(ctx);
          redraw();
        };
        // widths measured before the font arrives would be some other font's
        document.fonts
          .load(`400 100px ${family}`, "breathxl")
          .then(ready, ready);
      }

      if (still) {
        // nothing moves by itself, so a press turns to the other word
        const isPressed = pointer.presses !== seenPresses;
        if (isPressed) posed = posed === "breathe" ? "exhale" : "breathe";
        if (isPressed || !isPosed) breath.pose(posed);
        if (isPressed) sound.breatheOnce(posed === "breathe");
        isPosed = true;
      } else {
        breath.advance(delta, pointer.over && pointer.pressed);
      }
      seenPresses = pointer.presses;

      const turn = breath.turn;
      ctx.fillStyle = shades[Math.round(smooth(turn) * (SHADES - 1))];
      ctx.fillRect(0, 0, width, height);
      if (!breathe || !exhale) return;
      fit(width, height);

      // h and a lift clear of each other before they cross, and only settle once they have
      const lift = smooth(span(turn, 0.04, 0.4)) - smooth(span(turn, 0.7, 1));
      const isOver = pointer.over && !still;
      const ease = 1 - Math.exp(-delta * 7);
      const reach = size * REACH;
      const baseline = height / 2 + size * 0.26;
      const up = (baseline - pointer.y) / size;
      const outside = Math.max(up - BAND.top, BAND.bottom - up, 0) / BAND.fade;
      const onWord = isOver ? Math.exp(-outside * outside) : 0;
      for (let index = 0; index < count; index++) {
        const [start, end] = LETTERS[index].turns;
        moves[index] = span(turn, start, end);
        const place = mix(START[index], END[index], moves[index]);
        const air = breath.airAt(place * PASSING);
        const distance = (pointer.x - centers[index]) / reach;
        const near = onWord * Math.exp(-distance * distance);
        nears[index] += (near - nears[index]) * ease;
        weights[index] = mix(empty, FULL, air);
        scales[index] = 1 - SHRINK * (1 - air);
      }
      if (!still) sound.follow(breath);
      lineUp("breathe", breathe);
      lineUp("exhale", exhale);

      ctx.fillStyle = TYPE;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      for (let index = 0; index < count; index++) {
        const { letter, breathe: from, exhale: to } = LETTERS[index];
        // letters leaving thin away before the arriving ones fill in
        let presence = 1;
        if (from < 0) presence = moves[index];
        else if (to < 0) presence = 1 - moves[index];
        if (presence === 0) continue;

        let x = from < 0 ? inExhale[index] : inBreathe[index];
        if (from >= 0 && to >= 0) {
          x = mix(x, inExhale[index], glide(moves[index]));
        }
        x = width / 2 + x * size;
        centers[index] = x;
        for (let other = 0; other < count; other++) {
          // all the way aside from half an em off, and gradually up to there, as some pass each other
          const apart = (centers[index] - centers[other]) / (size * 0.5);
          x += ROOM * size * nears[other] * Math.min(Math.max(apart, -1), 1);
        }
        let y = baseline;
        if (letter === "h") y -= OVER * size * lift;
        if (letter === "a") y += UNDER * size * lift;

        // it loses weight first, and only fades once it's as thin as the font goes
        const kept = smooth(span(presence, 0.35, 1));
        const weight = Math.round(mix(LIGHTEST, weights[index], kept));
        const scale = scales[index] * (1 + GROW * nears[index]);
        ctx.font = fonts[weight] ??= `${weight} ${size}px ${family}`;
        ctx.globalAlpha = smooth(span(presence, 0, 0.6));
        ctx.save();
        ctx.translate(x, y);
        ctx.scale(scale, scale);
        ctx.fillText(letter, 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    };
  };
}

// for each word, which of LETTERS stands in each place
const ORDER = {
  breathe: orderOf("breathe"),
  exhale: orderOf("exhale"),
};
// how far along each word a letter is, from 0 to 1. One that's in only one word stays put
const START = LETTERS.map(({ breathe, exhale }) =>
  breathe < 0 ? exhale / 5 : breathe / 6
);
const END = LETTERS.map(({ breathe, exhale }) =>
  exhale < 0 ? breathe / 6 : exhale / 5
);

function orderOf(word: "breathe" | "exhale") {
  return [...word].map((_, place) =>
    LETTERS.findIndex((entry) => entry[word] === place)
  );
}

function shadeAt(amount: number) {
  const lightness = mix(EMBER.lightness, DUSK.lightness, amount);
  const chroma = mix(EMBER.chroma, DUSK.chroma, amount);
  const hue = (mix(EMBER.hue, DUSK.hue, amount) + 360) % 360;
  return `oklch(${lightness.toFixed(4)} ${chroma.toFixed(4)} ${hue.toFixed(2)})`;
}

function mix(from: number, to: number, amount: number) {
  return from + (to - from) * amount;
}

/** How far a value is between two others, from 0 to 1. */
function span(value: number, start: number, end: number) {
  return Math.min(Math.max((value - start) / (end - start), 0), 1);
}

/** Eases both ends of 0 to 1. */
function smooth(amount: number) {
  return amount * amount * (3 - 2 * amount);
}

/** Eases both ends more gently still, for things that travel. */
function glide(amount: number) {
  return amount ** 3 * (amount * (amount * 6 - 15) + 10);
}

/** A word that breathes in and out. Letters grow a little under the pointer, and holding
 * holds the breath. */
export function HeavyBreathing() {
  const sound = useArtifactSound(() => new BreathSound());
  const [scene] = useState(() => createBreathing(sound));

  return (
    // a long press on a phone holds the breath, so it shouldn't also try to select something
    <div className="size-full select-none [-webkit-touch-callout:none]">
      <ArtifactCanvas
        scene={scene}
        label="The word breathe in cream on orange red, its letters filling out as if with air, then rearranging into the word exhale and thinning as the color cools to deep plum, over and over"
      />
    </div>
  );
}
