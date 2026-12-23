import {
  clamp,
  type Figure,
} from "@/components/sandbox/artifacts/breakout-figure";
import {
  ELBOW_A,
  ELBOW_B,
  FOOT_A,
  FOOT_B,
  HAND_A,
  HAND_B,
  HEAD,
  HIP,
  JOINTS,
  KNEE_A,
  KNEE_B,
  NECK,
  WALL_HEIGHT,
} from "@/components/sandbox/artifacts/breakout-physics";
import {
  bakeSet,
  drawFront,
  drawSet,
  viewOf,
  type Lay,
  type StageSet,
} from "@/components/sandbox/artifacts/breakout-set";
import {
  bakeBlot,
  bakeSprites,
  BLOT,
  DIPS,
  drawHead,
  drawStick,
  HEAD_WIDE,
  type Sprites,
  type StickKind,
  type Work,
} from "@/components/sandbox/artifacts/breakout-texture";
import type { World } from "@/components/sandbox/artifacts/breakout-world";

/**
 * Draws the scene: people made of matches, in a real cardboard box on a paper sweep. Nobody has an
 * outline. They're told apart by the light on them and the shadows they drop on each other.
 */

export { viewOf };

type Ctx = CanvasRenderingContext2D;

const EYE = "#f6e9d3";
const SPLINTER = "#efd6a8";
const EMBER = "#ffb04a";

interface Kit {
  sprites: Sprites;
  set: StageSet;
  shadow: HTMLCanvasElement;
  dust: HTMLCanvasElement;
  smoke: HTMLCanvasElement;
  key: string;
}

// how long to spend painting a sharp set in each frame, in ms
const PAINTING = 8;
// a rough set stands in for it until then, at this share of the detail
const ROUGH = 0.3;

function bakeKit(
  work: Work,
  world: World,
  width: number,
  height: number,
  density: number,
  old: Kit | null
): Kit {
  const scale = viewOf(width, height).scale * density;
  return {
    key: "",
    // the figures first, since they're what's looked at
    sprites: old?.set.scale === scale ? old.sprites : bakeSprites(work, scale),
    set: bakeSet(work, width, height, density, world.half),
    shadow: old?.shadow ?? bakeBlot(work, [44, 20, 15]),
    dust: old?.dust ?? bakeBlot(work, [222, 190, 158]),
    smoke: old?.smoke ?? bakeBlot(work, [226, 214, 206]),
  };
}

/**
 * Returns a function that draws the world. It keeps what it has painted for as long as that fits, and
 * when the canvas changes size, stretches the old set over it while it paints a new one.
 */
export function createPainter() {
  let kit: Kit | null = null;
  let next: Kit | null = null;
  let work: Work = [];

  /**
   * `part` is how far the clock is into the next step, 0 to 1. Returns whether the picture is as sharp
   * as it's going to get; until it is, there's more to paint in the next frame.
   */
  return (
    ctx: Ctx,
    world: World,
    width: number,
    height: number,
    part: number
  ) => {
    const base = ctx.getTransform();
    const density = base.a;
    const key = `${width}x${height}@${density}`;
    if (!kit) {
      kit = bakeKit(work, world, width, height, density * ROUGH, null);
      work.forEach((step) => step());
      work = [];
    }
    if (kit.key !== key) {
      if (next?.key !== key) {
        work = [];
        next = bakeKit(work, world, width, height, density, kit);
        next.key = key;
        // the first thing done is the last in the list, so it can be taken off the end
        work.reverse();
      } else {
        const until = performance.now() + PAINTING;
        while (work.length && performance.now() < until) work.pop()?.();
        // the browser puts off sending what's painted to the graphics card until it's drawn, and then
        // sends it all. So draw the biggest as they go, under where the backdrop will cover them
        const { set, sprites } = next;
        for (const sheet of [sprites.canvas, set.backdrop, set.back.canvas]) {
          ctx.drawImage(sheet, 0, 0, 1, 1);
        }
      }
      if (!work.length) {
        kit = next;
        next = null;
      }
    }
    drawWorld(ctx, world, width, height, part, base, kit);
    return kit.key === key;
  };
}

function drawWorld(
  ctx: Ctx,
  world: World,
  width: number,
  height: number,
  part: number,
  base: DOMMatrix,
  kit: Kit
) {
  const view = viewOf(width, height);
  const scale = view.scale * base.a;
  const { shake, time, half } = world;
  // whole pixels, so what's been painted lands on them exactly
  const left =
    Math.round(base.e + view.x * base.a) +
    Math.round(Math.sin(time * 71) * shake * 0.6 * scale);
  const top =
    Math.round(base.f + view.y * base.a) +
    Math.round(Math.cos(time * 83) * shake * 0.5 * scale);
  const lay: Lay = (target, a = 1, b = 0, c = 0, d = 1, x = 0, y = 0) =>
    target.setTransform(
      a * scale,
      b * scale,
      c * scale,
      d * scale,
      left + x * scale,
      top + y * scale
    );

  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(kit.set.backdrop, 0, 0, width, height);
  drawSet(ctx, lay, kit.set, kit.shadow, world);

  const bodies = world.figures.map((figure) => settle(figure, part));
  bodies.sort((a, b) => a.figure.depth - b.figure.depth);

  // what they cast on the back of the box
  ctx.save();
  lay(ctx);
  ctx.beginPath();
  ctx.rect(-half * 0.94, -WALL_HEIGHT - 4, half * 1.88, WALL_HEIGHT - 11);
  ctx.clip();
  for (const body of bodies) shadowOnWall(ctx, lay, kit, body);
  ctx.restore();
  for (const body of bodies) shadowOnFloor(ctx, lay, kit, body);

  drawBits(ctx, lay, kit, world, true);
  for (const body of bodies) drawFigure(ctx, lay, kit, body, half);
  drawFront(ctx, lay, kit.set, world);
  drawBits(ctx, lay, kit, world, false);
  for (const body of bodies) drawDaze(ctx, lay, body);
  ctx.restore();
}

// the figures

/** A figure as it's drawn this frame: between two steps, and part way through popping in. */
interface Posed {
  figure: Figure;
  x: Float64Array;
  y: Float64Array;
  wide: number;
  tall: number;
}

const DEPTH = 5;
// sticks are slimmer than the bodies the physics gives them, so they sit a little lower
const SETTLED = 2;

function settle(figure: Figure, part: number): Posed {
  const x = new Float64Array(JOINTS);
  const y = new Float64Array(JOINTS);
  // out of nothing, past its size, and back; and out of its feet, thin and tall first
  const t = figure.popped;
  const pop = t >= 1 ? 1 : 1 + 2.4 * (t - 1) ** 3 + 1.4 * (t - 1) ** 2;
  const wide = Math.max(0, pop * (2 - pop));
  const tall = Math.max(0, pop);
  const middle = figure.ox[HIP] + (figure.x[HIP] - figure.ox[HIP]) * part;
  for (let i = 0; i < JOINTS; i++) {
    const at = figure.ox[i] + (figure.x[i] - figure.ox[i]) * part;
    const up = figure.oy[i] + (figure.y[i] - figure.oy[i]) * part;
    x[i] = middle + (at - middle) * wide;
    y[i] =
      figure.ground +
      (up - figure.ground) * tall +
      figure.depth * DEPTH +
      SETTLED;
  }
  return { figure, x, y, wide, tall };
}

/** Which kind of match someone is. Most are red; the gloomiest has been struck already. */
function dipOf({ gloom, nerve }: Figure) {
  const pick = (nerve * 97) % 1;
  const dip =
    gloom > 0.92
      ? "burnt"
      : pick < 0.07
        ? "slate"
        : pick < 0.17
          ? "tipped"
          : pick < 0.45
            ? "brick"
            : "red";
  return DIPS.indexOf(dip);
}

type Part = readonly [kind: StickKind, from: number, to: number];
const FAR: readonly Part[] = [
  ["farArm", NECK, ELBOW_A],
  ["farArm", ELBOW_A, HAND_A],
  ["farLeg", HIP, KNEE_A],
  ["farLeg", KNEE_A, FOOT_A],
];
const NEAR: readonly Part[] = [
  ["leg", HIP, KNEE_B],
  ["leg", KNEE_B, FOOT_B],
  ["arm", NECK, ELBOW_B],
  ["arm", ELBOW_B, HAND_B],
];
const BODY: Part = ["body", HIP, NECK];
const ALL = [...FAR, BODY, ...NEAR];

/** Where a stick starts and how it lies. Arms hang from just below the neck. */
function span({ x, y }: Posed, [, from, to]: Part) {
  let startX = x[from];
  let startY = y[from];
  if (from === NECK) {
    startX += (x[HIP] - x[NECK]) * 0.13;
    startY += (y[HIP] - y[NECK]) * 0.13;
  }
  const dx = x[to] - startX;
  const dy = y[to] - startY;
  return {
    x: startX,
    y: startY,
    length: Math.hypot(dx, dy),
    angle: Math.atan2(dy, dx),
  };
}

/** Stretches a soft shadow along a stick. */
function smudge(
  ctx: Ctx,
  lay: Lay,
  blot: HTMLCanvasElement,
  { x, y, length, angle }: ReturnType<typeof span>,
  offsetX: number,
  offsetY: number,
  thick: number
) {
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const long = (length + thick * 0.9) / BLOT;
  const wide = thick / BLOT;
  lay(
    ctx,
    cos * long,
    sin * long,
    -sin * wide,
    cos * wide,
    x + (cos * length) / 2 + offsetX,
    y + (sin * length) / 2 + offsetY
  );
  ctx.drawImage(blot, -BLOT / 2, -BLOT / 2);
}

function shadowOnWall(ctx: Ctx, lay: Lay, { shadow }: Kit, body: Posed) {
  if (body.y[HEAD] < -WALL_HEIGHT - 40) return;
  ctx.globalAlpha = 0.34 * body.tall;
  for (const part of [BODY, ...NEAR]) {
    smudge(ctx, lay, shadow, span(body, part), 15, 2, 15);
  }
  lay(ctx, 26 / BLOT, 0, 0, 30 / BLOT, body.x[HEAD] + 15, body.y[HEAD] + 2);
  ctx.globalAlpha = 0.5 * body.tall;
  ctx.drawImage(shadow, -BLOT / 2, -BLOT / 2);
  ctx.globalAlpha = 1;
}

/** On whatever they stand on or lie over, thrown a little away from the lamp. */
function shadowOnFloor(ctx: Ctx, lay: Lay, { shadow }: Kit, body: Posed) {
  const { figure, x, y } = body;
  const floor = figure.depth * DEPTH + 0.4;
  const spot = (
    atX: number,
    high: number,
    width: number,
    height: number,
    strength: number
  ) => {
    const near = clamp(1 - high / 300, 0, 1);
    if (near <= 0) return;
    const spread = 1 + high / 90;
    ctx.globalAlpha = strength * near ** 2 * body.tall;
    lay(
      ctx,
      (width * spread) / BLOT,
      0,
      0,
      (height * spread) / BLOT,
      atX + 5 + high * 0.3,
      floor
    );
    ctx.drawImage(shadow, -BLOT / 2, -BLOT / 2);
  };
  spot(x[HIP], Math.max(0, -y[HIP] - 8), 62, 15, 0.42);
  for (const foot of [FOOT_A, FOOT_B]) {
    const high = floor - y[foot] - 4;
    if (high < 40) spot(x[foot] - 2, Math.max(0, high), 21, 7, 0.75);
  }
  // lying down, everything that touches the floor darkens it
  for (const joint of [HEAD, NECK, HIP, HAND_A, HAND_B, KNEE_A, KNEE_B]) {
    const high = floor - y[joint] - 4;
    if (high < 14) spot(x[joint] - 2, Math.max(0, high), 27, 8, 0.6);
  }
  ctx.globalAlpha = 1;
}

function drawFigure(ctx: Ctx, lay: Lay, kit: Kit, body: Posed, half: number) {
  const { figure, x, y, wide, tall } = body;
  const { shadow, sprites } = kit;
  const spans = new Map(ALL.map((part) => [part, span(body, part)]));

  // the shadow it drops on whoever's behind it, if there's anything there but air
  const enclosed =
    clamp((y[HIP] + WALL_HEIGHT + 10) / 40, 0, 1) *
    clamp((half + 24 - Math.abs(x[HIP])) / 20, 0.25, 1);
  ctx.globalAlpha = 0.5 * enclosed;
  for (const part of ALL)
    smudge(ctx, lay, shadow, spans.get(part)!, 2, 2.6, 12);
  lay(ctx, 27 / BLOT, 0, 0, 30 / BLOT, x[HEAD] + 2.4, y[HEAD] + 3);
  ctx.globalAlpha = 0.6 * enclosed;
  ctx.drawImage(shadow, -BLOT / 2, -BLOT / 2);
  ctx.globalAlpha = 1;

  const size = figure.size * tall;
  const thick = figure.size * wide;
  const stick = (part: Part, i: number) => {
    const { x: atX, y: atY, length, angle } = spans.get(part)!;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    lay(ctx, cos * size, sin * size, -sin * thick, cos * thick, atX, atY);
    const grain = (figure.id * 5 + i * 3) % 4;
    drawStick(ctx, sprites, part[0], grain, angle, length / (size || 1));
  };
  FAR.forEach(stick);
  stick(BODY, 5);
  // its near limbs shade its own body
  ctx.globalAlpha = 0.42;
  for (const part of NEAR) {
    smudge(ctx, lay, shadow, spans.get(part)!, 1.2, 1.7, 8);
  }
  ctx.globalAlpha = 1;
  NEAR.forEach((part, i) => stick(part, i + 6));

  const tilt = Math.atan2(x[HEAD] - x[NECK], y[NECK] - y[HEAD]);
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  lay(ctx, cos * thick, sin * thick, -sin * size, cos * size, x[HEAD], y[HEAD]);
  drawHead(ctx, sprites, dipOf(figure), tilt);
  drawFace(ctx, lay, body, tilt);
}

/**
 * Two small windows of pale paint, pressed into the head. They sit on its curve, so looking to one
 * side carries them round it: the far one narrows as it goes.
 */
function drawFace(ctx: Ctx, lay: Lay, body: Posed, tilt: number) {
  const { figure } = body;
  const limp = figure.mode === "limp";
  const out = limp && !figure.hot;
  const scared = figure.hot || figure.mood === "scared";
  // the gaze is kept in the world's terms. On their feet, faces stay a little more level than heads
  const level = limp ? tilt : tilt * 0.72;
  const gx = limp ? figure.turn * 0.55 : figure.gazeX;
  const gy = limp ? 0 : figure.gazeY;
  const lookX = clamp(gx * Math.cos(level) + gy * Math.sin(level), -1, 1);
  const lookY = clamp(gy * Math.cos(level) - gx * Math.sin(level), -1, 1);

  const size = figure.size;
  const cos = Math.cos(level) * size;
  const sin = Math.sin(level) * size;
  lay(
    ctx,
    cos * body.wide,
    sin * body.wide,
    -sin * body.tall,
    cos * body.tall,
    body.x[HEAD],
    body.y[HEAD]
  );

  const blinking = figure.blink < 0 && !scared;
  const tired = figure.mode === "rising" && figure.strength < 0.62;
  let wide = 2.7;
  let tall = 5.6;
  if (out || blinking) tall = 1.1;
  else if (scared) {
    wide = 3.3;
    tall = 6.6;
  } else if (figure.mood === "effort" || tired) tall = 2.3;
  else if (figure.mood === "sad") tall = 3.6;
  if (out) wide = 3.6;

  const yaw = lookX * 0.62;
  const middle = -1.2 + lookY * 3;
  const mark = (turn: number, y: number, w: number, h: number, lean = 0) => {
    const x = Math.sin(yaw + turn) * HEAD_WIDE;
    const seen = w * Math.max(0.35, Math.cos(yaw + turn));
    const corner = (dx: number, dy: number, down: number) =>
      [x + (dx * seen) / 2, y + (dy * h) / 2 + dx * lean + down] as const;
    for (const [color, down] of [
      ["rgba(40, 8, 8, 0.55)", -0.5],
      [EYE, 0],
    ] as const) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(...corner(-1, -1, down));
      ctx.lineTo(...corner(1, -1, down));
      ctx.lineTo(...corner(1, 1, down));
      ctx.lineTo(...corner(-1, 1, down));
      ctx.fill();
    }
  };
  // brows are all in the slant: down to the middle for effort, and up to it for sorrow
  const slant =
    out || blinking
      ? 0
      : figure.mood === "effort"
        ? 0.45
        : figure.mood === "sad"
          ? -0.5
          : 0;
  for (const side of [-1, 1]) {
    mark(side * 0.4, middle, wide, tall, -side * slant);
  }
  // a mouth only when there's something to say
  if (scared) mark(0, middle + 6.6, 2.4, 2.6);
  else if (figure.mood === "happy" && !limp) mark(0, middle + 5.6, 4.2, 1.7);
}

/** Splinters going round the head of anyone out cold. */
function drawDaze(ctx: Ctx, lay: Lay, { figure, x, y }: Posed) {
  if (figure.mode !== "limp" || figure.stillFor < 0.25) return;
  const show =
    clamp((figure.stillFor - 0.25) * 4, 0, 1) * clamp(figure.out * 2.5, 0, 1);
  if (show <= 0) return;
  for (let i = 0; i < 3; i++) {
    const angle = figure.age * 3.4 + (i * Math.PI * 2) / 3;
    const near = Math.sin(angle);
    const lean = figure.age * 2 + i * 2.1;
    const size = (1 + near * 0.22) * show;
    const cos = Math.cos(lean) * size;
    const sin = Math.sin(lean) * size;
    const atX = x[HEAD] + Math.cos(angle) * 15;
    const atY = y[HEAD] - 16 * figure.size + near * 4;
    for (const [color, down] of [
      ["rgba(40, 18, 12, 0.4)", 1.4],
      [near > -0.3 ? SPLINTER : "#c79d68", 0],
    ] as const) {
      lay(ctx, cos, sin, -sin, cos, atX + down * 0.6, atY + down);
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(-3.4, 0.3);
      ctx.lineTo(-1, -0.8);
      ctx.lineTo(3.2, -0.5);
      ctx.lineTo(2, 0.8);
      ctx.fill();
    }
  }
}

/** Dust and smoke go behind the figures, and anything knocked loose in front of them. */
function drawBits(
  ctx: Ctx,
  lay: Lay,
  { dust, smoke }: Kit,
  { bits }: World,
  behind: boolean
) {
  for (const bit of bits) {
    const { kind, life, size } = bit;
    if ((kind === "dust") !== behind) continue;
    if (kind === "dust" || kind === "smoke") {
      const grown = kind === "dust" ? 1.5 + life * 2.4 : 1 + life * 2.6;
      ctx.globalAlpha =
        kind === "dust"
          ? 0.62 * (1 - life) ** 1.4
          : 0.4 * Math.min(1, life * 6) * (1 - life);
      lay(
        ctx,
        (size * grown * 1.3) / BLOT,
        0,
        0,
        (size * grown) / BLOT,
        bit.x,
        bit.y
      );
      ctx.drawImage(kind === "dust" ? dust : smoke, -BLOT / 2, -BLOT / 2);
      ctx.globalAlpha = 1;
      continue;
    }
    if (kind === "spark") {
      // a streak along the way it's going, cooling as it does
      const speed = Math.hypot(bit.vx, bit.vy) || 1;
      const long = Math.min(9, 2 + speed * 0.03) * (1 - life);
      lay(ctx);
      ctx.globalAlpha = 1 - life ** 3;
      ctx.strokeStyle = life < 0.45 ? "#ffe9b8" : EMBER;
      ctx.lineWidth = 0.5 + size * 0.16;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bit.x, bit.y);
      ctx.lineTo(
        bit.x - (bit.vx / speed) * long,
        bit.y - (bit.vy / speed) * long
      );
      ctx.stroke();
      ctx.globalAlpha = 1;
      continue;
    }
    // a scrap of the board, turning over as it falls: brown on one side, torn pale on the other
    const lean = size * 40 + life * (size > 5 ? 9 : -12);
    const flip = Math.cos(size * 17 + life * 14);
    const cos = Math.cos(lean) * size * 0.24;
    const sin = Math.sin(lean) * size * 0.24;
    const thin = Math.max(0.18, Math.abs(flip));
    ctx.globalAlpha = clamp((1 - life) * 5, 0, 1);
    lay(ctx, cos, sin, -sin * thin, cos * thin, bit.x, bit.y);
    ctx.fillStyle = flip > 0 ? "#b98654" : "#e6c599";
    ctx.beginPath();
    ctx.moveTo(-2.6, -1);
    ctx.lineTo(-0.6, -2);
    ctx.lineTo(2.4, -1.2);
    ctx.lineTo(1.8, 0.9);
    ctx.lineTo(0.3, 0.7);
    ctx.lineTo(-1.2, 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}
