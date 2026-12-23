import {
  clamp,
  type Spot,
} from "@/components/sandbox/artifacts/breakout-figure";
import {
  WALL_HEIGHT,
  WALL_THICKNESS,
  type Strip,
  type Wall,
} from "@/components/sandbox/artifacts/breakout-physics";
import {
  litOnBack,
  litOnSide,
  onWall,
  tearAt,
  trace,
  view,
  type Ctx,
  type Lay,
  type StageSet,
} from "@/components/sandbox/artifacts/breakout-set";
import {
  blend,
  noise,
  paint,
  rise,
  type Color,
  type Work,
} from "@/components/sandbox/artifacts/breakout-texture";

/**
 * The tape a wall is mended with: how it's painted, and how a strip of it lies on the box, hangs in
 * the air while it's going on, and stretches and snaps when the wall goes again.
 */

// the size of a strip of tape, and of the piece of it that's painted
const TAPE_WIDE = 15;
const TAPE_LONG = 190;

/** Brown packing tape: smooth, drawn out in fine lines, with a few bubbles and wrinkles under it. */
export const bakeTape = (work: Work, scale: number) =>
  paint(work, TAPE_WIDE * scale, TAPE_LONG * scale, (px, py, out) => {
    const x = px / scale;
    const y = py / scale;
    const edge = Math.min(x, TAPE_WIDE - x);
    const lines = (noise(x * 2.4, y * 0.03) - 0.5) * 0.05;
    const wrinkle = noise(x * 0.12 + y * 0.05, y * 0.16 - x * 0.09 + 60);
    const bubble = rise(0.74, 0.86, noise(x * 0.34 + 20, y * 0.3)) * 0.07;
    const gloss =
      Math.exp(-(((x - 4.6 - wrinkle * 2.4) / 1.5) ** 2)) *
        (0.1 + wrinkle * 0.12) +
      rise(0.62, 0.9, wrinkle) * 0.05;
    const tone = 1 + lines + bubble - rise(0.8, 0, edge) * 0.14;
    const color: Color = [198, 140, 84];
    for (let i = 0; i < 3; i++) out[i] = blend(color[i] * tone, 255, gloss);
  });

// how deep a side wall is, for tape to run along, and what's left over to go round the edge
const DEEP = 74;
const TUCK = 6;

/** A cross-section of a strip: its two edges, and how far along the strip it is. */
interface Section {
  top: Spot;
  bottom: Spot;
  at: number;
}

/** Lays tape through a run of cross-sections. Its ends are torn on the teeth of a dispenser. */
function drawRibbon(
  ctx: Ctx,
  lay: Lay,
  set: StageSet,
  sections: readonly Section[],
  // how ragged each end is. Below 0, it's the other half of an end with the same seed
  ends: { first: number; last: number; seed: number },
  shade: (at: number) => number,
  shine: (at: number) => number
) {
  const first = sections[0];
  const last = sections[sections.length - 1];
  const length = last.at - first.at;
  if (length < 0.05) return;
  // sections almost on top of each other say nothing of which way it runs
  const apart = [first];
  for (const section of sections) {
    if (section.at - apart[apart.length - 1].at > 0.4) apart.push(section);
  }
  if (apart.length < 2) return;
  // hardly any teeth on a strip that's hardly there
  const bite = Math.min(1, length / 9);
  // the edge of an end, sticking out by up to so much, and by nothing where the strip runs on
  const end = (
    section: Section,
    next: Section,
    rough: number,
    seed: number
  ) => {
    if (!rough) return [section.top, section.bottom];
    const depth = rough * bite;
    const span = Math.abs(section.at - next.at) || 1;
    const x = (section.top.x - next.top.x) / span;
    const y = (section.top.y - next.top.y) / span;
    return Array.from({ length: 13 }, (_, k) => {
      const v = k / 12;
      const out =
        ((k % 2) * 0.55 + noise(k * 0.8, seed) * 0.45 - 0.5) * depth +
        (v - 0.5) * (noise(seed, 3) - 0.5) * depth * 2.4;
      return {
        x: blend(section.top.x, section.bottom.x, v) + x * out,
        y: blend(section.top.y, section.bottom.y, v) + y * out,
      };
    });
  };
  const outline = [
    ...sections.slice(1, -1).map(({ top }) => top),
    ...end(
      last,
      sections[Math.max(0, sections.length - 3)],
      ends.last,
      ends.seed
    ),
    ...sections
      .slice(1, -1)
      .map(({ bottom }) => bottom)
      .reverse(),
    ...end(
      first,
      sections[Math.min(2, sections.length - 1)],
      ends.first,
      ends.seed + (ends.first > 0 ? 9 : 0)
    ).reverse(),
  ];

  ctx.save();
  lay(ctx);
  trace(ctx, outline);
  ctx.clip();
  const { tape, scale } = set;
  const { width, height } = tape;
  for (let i = 0; i + 1 < apart.length; i++) {
    const a = apart[i];
    const b = apart[i + 1];
    // it's painted a little past each end, for the teeth
    const from = i ? a.at : a.at - 3;
    const to = i + 2 < apart.length ? b.at + 0.6 : b.at + 3;
    const long = b.at - a.at;
    const top = Math.floor(clamp((from + 4) * scale, 0, height - 1));
    const take = Math.min(height - top, Math.ceil((to - from) * scale) + 1);
    lay(
      ctx,
      (a.bottom.x - a.top.x + b.bottom.x - b.top.x) / 2 / width,
      (a.bottom.y - a.top.y + b.bottom.y - b.top.y) / 2 / width,
      (b.top.x - a.top.x) / long / scale,
      (b.top.y - a.top.y) / long / scale,
      a.top.x,
      a.top.y
    );
    ctx.drawImage(
      tape,
      0,
      top,
      width,
      take,
      -1,
      top - (a.at + 4) * scale,
      width + 2,
      take
    );
  }

  // the light on it changes along its length
  lay(ctx);
  const middle = ({ top, bottom }: Section) => ({
    x: (top.x + bottom.x) / 2,
    y: (top.y + bottom.y) / 2,
  });
  const start = middle(first);
  const stop = middle(last);
  const paintLight = (
    tint: string,
    strength: (at: number) => number,
    band: boolean
  ) => {
    if (Math.hypot(stop.x - start.x, stop.y - start.y) < 0.1) return;
    const light = ctx.createLinearGradient(start.x, start.y, stop.x, stop.y);
    for (let k = 0; k <= 8; k++) {
      const alpha = clamp(strength(blend(first.at, last.at, k / 8)), 0, 1);
      light.addColorStop(k / 8, `rgba(${tint}, ${alpha})`);
    }
    ctx.fillStyle = light;
    if (!band) {
      trace(ctx, outline);
      ctx.fill();
      return;
    }
    // soft across the strip, brightest a third of the way down
    for (const wide of [0.44, 0.28, 0.13]) {
      trace(ctx, [
        ...sections.map(({ top, bottom }) => mid(top, bottom, 0.3 - wide / 2)),
        ...sections
          .map(({ top, bottom }) => mid(top, bottom, 0.3 + wide / 2))
          .reverse(),
      ]);
      ctx.fill();
    }
  };
  paintLight("58, 26, 12", shade, false);
  paintLight("255, 240, 214", (at) => shine(at) / 2.2, true);
  ctx.restore();
}

const mid = (a: Spot, b: Spot, t: number): Spot => ({
  x: blend(a.x, b.x, t),
  y: blend(a.y, b.y, t),
});

/**
 * One strip of tape, in the box (or, with `front`, the part that's nearer than anyone in it). It
 * starts on the back panel, crosses the tear, follows the fold in the corner and runs along the side
 * wall, round the front edge if it's long enough. While it's going on, what's been rubbed flat
 * follows the board, and the rest hangs in the air between there and wherever its end is held.
 */
export function drawStrip(
  ctx: Ctx,
  lay: Lay,
  set: StageSet,
  wall: Wall,
  strip: Strip,
  front: boolean
) {
  const { half } = set;
  const { side } = wall;
  const { back, seed, snap } = strip;
  const corner = back;
  const edge = corner + DEEP;
  const long = strip.over
    ? edge + WALL_THICKNESS + TUCK
    : corner + DEEP * (0.55 + noise(seed, 21) * 0.25);
  const flat = long * strip.pressed;
  // where it crosses the tear
  const tear = corner - tearAt(side, strip.at);
  const lean = clamp(wall.angle / (Math.PI / 2), 0, 1);
  const alongAt = (at: number, across: number) =>
    strip.at + strip.tilt * (at - corner) + (0.5 - across) * TAPE_WIDE;

  /** Where on the board a spot on the strip goes, `lift` off it. `held` is the wall's side of the tear. */
  const stuck = (at: number, across: number, held: boolean, lift = 0) => {
    const along = alongAt(at, across);
    // off the panel that's toward the viewer, and off the wall it's into the box
    const inward =
      lift *
      rise(corner - 12, corner + 12, at) *
      rise(edge + WALL_THICKNESS, edge - 30, at);
    const nearer = (lift / 40) * rise(corner + 12, corner - 12, at);
    if (at < corner) {
      return held
        ? onWall(
            half,
            wall,
            -WALL_THICKNESS - (corner - at) - inward,
            along,
            1 - nearer
          )
        : { x: side * (half - (corner - at)), y: -along, z: 1 - nearer };
    }
    if (at < edge) {
      const z = 1 - ((at - corner) / DEEP) * 2;
      return onWall(half, wall, -WALL_THICKNESS - inward, along, z - nearer);
    }
    const out = Math.min(at - edge, WALL_THICKNESS + 0.8);
    return onWall(half, wall, out - WALL_THICKNESS - inward, along, -1);
  };
  const section = (at: number, held: boolean, lift = 0): Section => ({
    top: view(stuck(at, 0, held, lift)),
    bottom: view(stuck(at, 1, held, lift)),
    at,
  });
  /** How dark the board is there, as cover for the tape on it. */
  const shade = (at: number) => {
    if (at > edge) return side > 0 ? 0.16 : 0.08;
    const down = WALL_HEIGHT - strip.at;
    const light =
      at < corner
        ? 0.31 + litOnBack(half, side * (half - corner + at), down) * 0.36
        : 0.34 + litOnSide(half, side, down, 1 - (at - corner) / DEEP);
    const shut = 1 - 0.3 * Math.exp(-Math.abs(at - corner) / 15);
    const low = 1 - 0.3 * Math.exp((down - WALL_HEIGHT) / 24);
    return (
      0.84 - blend(light * shut * low, 0.55, at < corner ? 0 : lean) * 1.12
    );
  };
  // it only shines where there's light to catch
  const gloss = (at: number) =>
    (0.3 * Math.exp(-(((at - corner * 0.45) / 9) ** 2)) +
      0.36 *
        Math.exp(-(((at - corner - DEEP * 0.5) / 15) ** 2)) *
        (1 - lean * 0.5)) *
    (1.05 - shade(at));
  const tidy = { first: 2.6, last: 2.6, seed };

  if (front) {
    // round the cut edge
    if (flat > edge) {
      drawRibbon(
        ctx,
        lay,
        set,
        [edge - 0.4, edge + 4, edge + 8, edge + WALL_THICKNESS + 0.8]
          .filter((at) => at < flat)
          .concat(Math.min(flat, edge + WALL_THICKNESS + 0.9))
          .map((at) => section(at, true)),
        { ...tidy, first: 0, last: 0 },
        shade,
        () => 0.3
      );
    }
    const loose = 1 - strip.pressed;
    if (loose > 0 && strip.pulled > 0) {
      const reach = long * strip.pulled;
      const from = Math.min(flat, reach);
      // from just under the end of what's stuck, so no line shows between them
      const start = Math.max(0, from - 0.6);
      const off = 11 * loose * Math.min(1, reach / 20);
      const free: Section[] = [];
      const under: Spot[] = [];
      for (let k = 0; k <= 12; k++) {
        const t = k / 12;
        const at = blend(start, reach, t);
        // slack between where it's stuck and where it's held, and never quite still
        const slack = Math.sin(t * Math.PI) * loose;
        const drop =
          slack * (3 * Math.min(1, reach / 25) + (reach - from) * 0.05);
        const spot = (across: number): Spot => {
          const a = view(stuck(start, across, start > tear));
          const b = view(stuck(reach, across, true, off));
          const narrow = (across - 0.5) * slack * -5 * Math.min(1, reach / 25);
          const curl =
            Math.sin(t * 9 + reach * 0.09 + across) *
            slack *
            1.6 *
            Math.min(1, reach / 25);
          return {
            x: blend(a.x, b.x, t) - side * slack * off * 0.5,
            y: blend(a.y, b.y, t) + drop + narrow + curl,
          };
        };
        const bottom = spot(1);
        free.push({ top: spot(0), bottom, at });
        // its shadow falls on the box, and on nothing past the edge of it
        if (at < edge) {
          under.push({
            x: bottom.x + off * 0.12,
            y: bottom.y + drop * 0.6 + off * 0.45,
          });
        }
      }
      lay(ctx);
      ctx.fillStyle = `rgba(40, 20, 12, ${0.13 * Math.min(1, off / 6)})`;
      for (const share of [0.55, 1]) {
        const over = free.slice(0, under.length);
        trace(ctx, [
          ...over.map(({ top }) => top),
          ...under.map((spot, k) => mid(over[k].bottom, spot, share)).reverse(),
        ]);
        ctx.fill();
      }
      const flash = 0.25 + 0.5 * Math.min(1, (reach - from) / 30);
      drawRibbon(
        ctx,
        lay,
        set,
        free,
        { ...tidy, first: from > 0 ? 0 : 2.6 },
        (at) =>
          blend(
            shade(at),
            0.08,
            loose * rise(0, 0.55, (at - from) / (reach - from || 1))
          ),
        (at) => {
          const t = (at - from) / (reach - from || 1);
          return blend(
            gloss(at),
            flash *
              rise(0, 0.3, t) *
              (0.35 + 0.65 * Math.exp(-(((t - 0.45) / 0.2) ** 2))),
            loose
          );
        }
      );
    }
    return;
  }

  if (flat <= 0) return;
  // on the back, as far as the tear: across it if the strip has held, and drawn back from it if not
  const run = (from: number, to: number, held: boolean, steps: number) =>
    Array.from({ length: steps + 1 }, (_, k) =>
      section(blend(from, to, k / steps), held)
    );
  const ragged = snap * 5;
  const whole = strip.snapped ? snap : 0;
  const left = run(0, Math.min(flat, tear), false, 3);
  const right = flat > tear ? run(tear, Math.min(flat, corner), true, 2) : [];
  const middle = (t: number): Section | null => {
    if (!right.length) return null;
    const a = left[left.length - 1];
    const b = right[0];
    return {
      top: mid(a.top, b.top, t),
      bottom: mid(a.bottom, b.bottom, t),
      at: tear + t * wide,
    };
  };
  const wide = right.length
    ? Math.hypot(
        left[left.length - 1].top.x - right[0].top.x,
        left[left.length - 1].top.y - right[0].top.y
      )
    : 0;
  const meets = middle(0.5 * (1 - whole));
  const parts = middle(1 - 0.5 * (1 - whole));
  const done = strip.pressed === 1 ? 2.6 : 0;
  if (meets) left.push(meets);
  drawRibbon(
    ctx,
    lay,
    set,
    left,
    { ...tidy, last: flat <= tear ? done : ragged },
    shade,
    gloss
  );
  if (parts && right.length) {
    // and here just over it, while they're one piece
    const over = (spot: Spot) => ({
      x: spot.x - side * 0.7 * (1 - whole),
      y: spot.y,
    });
    const sections = [
      {
        top: over(parts.top),
        bottom: over(parts.bottom),
        at: tear - (wide * 0.5 + 0.7) * (1 - whole),
      },
      ...right,
    ];
    const past = Math.min(flat, edge);
    if (past > corner) sections.push(...run(corner, past, true, 6).slice(1));
    drawRibbon(
      ctx,
      lay,
      set,
      sections,
      {
        first: -ragged,
        last: strip.over ? 0 : done,
        seed,
      },
      shade,
      gloss
    );
    // it sinks a little into the seam under it, and into the fold
    const crease = (at: number, held: boolean, dark: number) => {
      const { top, bottom } = section(at, held);
      ctx.strokeStyle = `rgba(52, 27, 15, ${dark})`;
      ctx.lineWidth = 0.8;
      trace(ctx, [top, mid(top, bottom, 0.5), bottom]);
      ctx.stroke();
    };
    lay(ctx);
    crease(tear, true, 0.22 * (1 - whole));
    if (flat > corner) crease(corner, true, 0.34);
  }
}
