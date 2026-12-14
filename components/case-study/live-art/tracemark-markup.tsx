"use client";

import { useEffect, useRef, type RefObject } from "react";
import { ChevronsUpDown, Pipette } from "lucide-react";
import {
  animate,
  cubicBezier,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
  type MotionValue,
} from "motion/react";
import { manrope, useSvgIds } from "@/components/case-study/covers/shared";
import {
  MARKUP,
  SWATCH_Y,
  TOOL_TILE_SIZE,
  TOOL_Y,
  TOOLBAR_X,
  TracemarkPage,
} from "@/components/case-study/covers/tracemark-scene";
import { useFit, type Subject } from "./use-fit";

type Point = readonly [number, number];
type Ease = (p: number) => number;

// one pass of the animation, in seconds. Everything below is timed against a single clock that
// runs 0 → LOOP and wraps, so the whole scene stays in step and pauses as one
const LOOP = 24.9;
// the moment everything is drawn and the cursor has gone: what reduced motion shows
const FINISHED = 22.7;
// the finished markup fades out before the next pass, and the color goes back to yellow with it
const CLEAR: [number, number] = [23.7, 24.2];

// the curves. A hand moving a mouse gets going fast and spends most of the move settling in; a
// long reach overshoots a touch and comes back
const GLIDE = cubicBezier(0.4, 0, 0.15, 1);
const REACH = cubicBezier(0.35, 0, 0.1, 1.04);
// drawing: the highlighter sweeps on evenly with soft ends, the arrow eases out as it reaches the
// tip, the frame is dragged a hair past its size and pulled back, and the check is a quick flick
const EASE = {
  highlight: cubicBezier(0.65, 0, 0.35, 1),
  arrow: cubicBezier(0.45, 0, 0.25, 1),
  frame: cubicBezier(0.3, 1.25, 0.6, 1),
  check: cubicBezier(0.7, 0, 0.3, 1),
  hue: cubicBezier(0.5, 0, 0.2, 1),
} satisfies Record<string, Ease>;

// the native color picker the swatch opens: Chrome's, drawn to the left of the toolbar
const PICKER = { x: 900, y: 207, width: 112, height: 116, field: 62 };
const HUE_SLIDER = { x: 934, y: 276, width: 72, height: 6 };
const hueX = (hue: number) => HUE_SLIDER.x + (HUE_SLIDER.width * hue) / 360;
const HUE_Y = HUE_SLIDER.y + HUE_SLIDER.height / 2;

// the pen's colors, as hue, saturation and lightness so a drag on the hue slider can pass through
// the colors in between
type Hsl = readonly [number, number, number];
// the color to start: the highlighter's own yellow (MARKUP.highlight.fill)
const YELLOW: Hsl = [51, 100, 70];
const BLUE: Hsl = [210, 68, 56];
const RED: Hsl = [2, 68, 58];
const GREEN: Hsl = [113, 53, 49];

const CURSOR_REST: Point = [952, 506];
const AT = {
  highlighter: [TOOLBAR_X, TOOL_Y.highlighter],
  pencil: [TOOLBAR_X, TOOL_Y.pencil],
  text: [TOOLBAR_X, TOOL_Y.text],
  rectangle: [TOOLBAR_X, TOOL_Y.rectangle],
  swatch: [TOOLBAR_X, SWATCH_Y],
} satisfies Record<string, Point>;
// where a click places each note's text: just inside its first letter, at mid height
const NOTE_AT = {
  like: [MARKUP.like.x + 2, MARKUP.like.y - MARKUP.like.fontSize * 0.35],
  bigger: [
    MARKUP.bigger.x + 2,
    MARKUP.bigger.y - MARKUP.bigger.fontSize * 0.35,
  ],
} satisfies Record<string, Point>;

type Mark =
  "highlight" | "blueHue" | "arrow" | "redHue" | "frame" | "greenHue" | "check";

// the cursor's path through one pass. Each step starts where the last one ended and is one of:
// a move (an arc, eased like a hand), a drag that draws a mark (`mark` names it, and the mark's
// progress follows the cursor), or a trace along one of the drawn paths
type Step = {
  start: number;
  end: number;
  to: Point;
  ease?: Ease;
  mark?: Mark;
  trace?: "arrow" | "check";
};

const STEPS: Step[] = [
  // the highlighter, then a stroke across "calm interfaces"
  { start: 0.3, end: 1.0, to: AT.highlighter },
  { start: 1.25, end: 1.9, to: [467, 282] },
  {
    start: 2.0,
    end: 2.75,
    to: [638, 280],
    mark: "highlight",
    ease: EASE.highlight,
  },
  // blue, from the swatch's color picker: drag the hue from the highlighter's yellow to blue
  { start: 2.95, end: 3.45, to: AT.swatch },
  { start: 3.7, end: 4.05, to: [hueX(YELLOW[0]), HUE_Y] },
  {
    start: 4.15,
    end: 4.75,
    to: [hueX(BLUE[0]), HUE_Y],
    mark: "blueHue",
    ease: EASE.hue,
  },
  // the pen (the click closes the picker), in blue: the arrow
  { start: 4.85, end: 5.45, to: AT.pencil },
  { start: 5.7, end: 6.3, to: [764, 244] },
  {
    start: 6.4,
    end: 7.25,
    to: [670, 298],
    mark: "arrow",
    trace: "arrow",
    ease: EASE.arrow,
  },
  // the text tool: click above the arrow, step aside, type "I like this!"
  { start: 7.45, end: 8, to: AT.text },
  { start: 8.25, end: 8.75, to: NOTE_AT.like },
  { start: 8.9, end: 9.25, to: [NOTE_AT.like[0] + 16, NOTE_AT.like[1] + 26] },
  // red, from the swatch's color picker: drag the hue down to red
  { start: 10.2, end: 10.75, to: AT.swatch },
  { start: 11, end: 11.35, to: [hueX(BLUE[0]), HUE_Y] },
  {
    start: 11.45,
    end: 12.05,
    to: [hueX(RED[0]), HUE_Y],
    mark: "redHue",
    ease: EASE.hue,
  },
  // the frame tool (the click closes the picker), then a frame around View work
  { start: 12.25, end: 12.75, to: AT.rectangle },
  { start: 13, end: 13.55, to: [MARKUP.box.x, MARKUP.box.y] },
  {
    start: 13.65,
    end: 14.25,
    to: [MARKUP.box.x + MARKUP.box.width, MARKUP.box.y + MARKUP.box.height],
    mark: "frame",
    ease: EASE.frame,
  },
  // the text tool again, now red: "make it bigger?"
  { start: 14.45, end: 15, to: AT.text },
  { start: 15.25, end: 15.75, to: NOTE_AT.bigger },
  {
    start: 15.9,
    end: 16.25,
    to: [NOTE_AT.bigger[0] + 16, NOTE_AT.bigger[1] + 24],
  },
  // green, the same way
  { start: 17.35, end: 17.85, to: AT.swatch },
  { start: 18.1, end: 18.45, to: [hueX(RED[0]), HUE_Y] },
  {
    start: 18.55,
    end: 19.05,
    to: [hueX(GREEN[0]), HUE_Y],
    mark: "greenHue",
    ease: EASE.hue,
  },
  // the pen (the click closes the picker), the check, then away
  { start: 19.25, end: 19.75, to: AT.pencil },
  { start: 20, end: 20.5, to: [834, 432] },
  {
    start: 20.55,
    end: 21,
    to: [893, 406.5],
    mark: "check",
    trace: "check",
    ease: EASE.check,
  },
  { start: 21.3, end: 22, to: CURSOR_REST },
];
const CURSOR_FADE = [0, 0.25, 22, 22.4];

// the clicks: when, and the tool each one picks, if any
const CLICKS: { at: number; tool?: number }[] = [
  { at: 1.1, tool: TOOL_Y.highlighter },
  { at: 3.55 },
  { at: 5.55, tool: TOOL_Y.pencil },
  { at: 8.1, tool: TOOL_Y.text },
  { at: 8.85 },
  { at: 10.85 },
  { at: 12.85, tool: TOOL_Y.rectangle },
  { at: 15.1, tool: TOOL_Y.text },
  { at: 15.85 },
  { at: 17.95 },
  { at: 19.85, tool: TOOL_Y.pencil },
];
// when the picker is open
const PICKER_OPEN: [number, number][] = [
  [3.55, 5.55],
  [10.85, 12.85],
  [17.95, 19.85],
];

// the typing: when each note's text box opens (its caret appears), when the typing starts and
// ends, and when the box closes (the next click elsewhere)
type Typing = { open: number; start: number; end: number; close: number };
const TYPING: Record<"like" | "bigger", Typing> = {
  like: { open: 8.85, start: 9.15, end: 9.95, close: 10.85 },
  bigger: { open: 15.85, start: 16.15, end: 17.15, close: 17.95 },
};
// a typist's rhythm: the gaps between keystrokes vary, longer at word breaks
const RHYTHM = [1, 0.7, 1.3, 0.9, 1.1, 0.8, 1.5, 0.9, 1.2, 0.75, 1.05, 1.35];
const CARET_BLINK = 1.06;

/**
 * When each character of a note lands, spread over its typing with an uneven rhythm.
 *
 * @param text - The note.
 * @param typing - Its timing.
 * @returns The moment each character appears.
 */
function keystrokes(text: string, typing: Typing) {
  const gaps = [...text].map(
    (char, i) => RHYTHM[i % RHYTHM.length] * (char === " " ? 1.6 : 1)
  );
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  let time = typing.start;
  return gaps.map((gap) => {
    time += (gap / total) * (typing.end - typing.start);
    return time;
  });
}
const KEYSTROKES = {
  like: keystrokes(MARKUP.like.text, TYPING.like),
  bigger: keystrokes(MARKUP.bigger.text, TYPING.bigger),
};

const stepFor = (mark: Mark) => STEPS.find((step) => step.mark === mark)!;

/**
 * How far along a step is at a moment, eased: 0 before it starts, 1 once it ends.
 *
 * @param step - The step.
 * @param time - The moment in the pass.
 * @returns Its eased progress.
 */
function progress(step: Step, time: number) {
  if (time <= step.start) return 0;
  if (time >= step.end) return 1;
  const p = (time - step.start) / (step.end - step.start);
  return step.ease ? step.ease(p) : p;
}

/**
 * A point on a move between two points: an arc that bows out to one side, as a wrist pivoting
 * does, by a fraction of the distance.
 *
 * @param from - Where the move starts.
 * @param to - Where it ends.
 * @param p - How far along it is; past 1 carries on along the curve, for an overshoot.
 * @returns The point.
 */
function arc(from: Point, to: Point, p: number): Point {
  const dx = to[0] - from[0];
  const dy = to[1] - from[1];
  const bow = 0.12;
  // the normal, turned the same way for every move so the arcs all bow alike
  const nx = -dy * bow;
  const ny = dx * bow;
  const c1 = [from[0] + dx * 0.3 + nx, from[1] + dy * 0.3 + ny];
  const c2 = [from[0] + dx * 0.75 + nx * 0.6, from[1] + dy * 0.75 + ny * 0.6];
  const q = 1 - p;
  const bezier = (a: number, b: number, c: number, d: number) =>
    q * q * q * a + 3 * q * q * p * b + 3 * q * p * p * c + p * p * p * d;
  return [
    bezier(from[0], c1[0], c2[0], to[0]),
    bezier(from[1], c1[1], c2[1], to[1]),
  ];
}

const hsl = ([h, s, l]: Hsl) => `hsl(${h} ${s}% ${l}%)`;
const mixHsl = (a: Hsl, b: Hsl, p: number): Hsl => [
  a[0] + (b[0] - a[0]) * p,
  a[1] + (b[1] - a[1]) * p,
  a[2] + (b[2] - a[2]) * p,
];

/**
 * A color as the picker's hex field shows it.
 *
 * @param color - The color, as hue, saturation and lightness.
 * @returns Its hex code, in capitals.
 */
function hex([h, s, l]: Hsl) {
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l / 100 - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`.toUpperCase();
}

// the color in hand at a moment, as the swatch shows it: the highlighter's yellow to start,
// dragged to blue for the pen, then to red, then to green, and back to yellow as the pass clears
function penColor(time: number): Hsl {
  if (time >= CLEAR[1]) return YELLOW;
  const green = progress(stepFor("greenHue"), time);
  if (green > 0) return mixHsl(RED, GREEN, green);
  const red = progress(stepFor("redHue"), time);
  if (red > 0) return mixHsl(BLUE, RED, red);
  return mixHsl(YELLOW, BLUE, progress(stepFor("blueHue"), time));
}

// how the scene sits in each place it's shown, from sm up: the hero's 5:2 band, the window scaled
// up a touch and centered; the Work card's 16:9, the window larger and raised to leave the caption
// room. On phones the boxes are taller, so the window (which holds everything else: the toolbar,
// the picker, the cursor's path) is fitted to the box instead
const WINDOW_CENTER: Point = [702, 346];
const frame = (height: number, scale: number, centerY: number) => ({
  height,
  transform: `translate(700 ${centerY}) scale(${scale}) translate(${-WINDOW_CENTER[0]} ${-WINDOW_CENTER[1]})`,
});
const FRAMINGS = { hero: frame(560, 1.12, 280), card: frame(788, 1.35, 362) };
const WINDOW: Subject = { x: 336, y: 132, width: 732, height: 428 };
const MARGIN = { x: 0.03, y: 0.07 };

/**
 * Tracemark's live art: the mock portfolio on a plain white ground, marked up as you watch. A
 * cursor picks tools and colors from the toolbar (the colors through the browser's own color
 * picker) and makes each mark in turn: the highlight, the arrow, a typed note, the frame, another
 * note, the check. The finished page holds, then clears and plays again. Fills its box; on
 * phones, where the box is taller, the window is fitted to it. It plays only while at least half of it is on screen, and with reduced motion
 * it shows the finished page, still.
 *
 * @param variant - Where it's shown: the case study's hero, or its card on Work.
 * @param label - What the scene shows, for screen readers; without one it's decorative.
 */
export function TracemarkMarkup({
  variant,
  label,
}: {
  variant: "hero" | "card";
  label?: string;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const arrowRef = useRef<SVGPathElement>(null);
  const checkRef = useRef<SVGPathElement>(null);
  const likeRef = useRef<SVGTextElement>(null);
  const biggerRef = useRef<SVGTextElement>(null);
  const reduceMotion = useReducedMotion();
  // plays only while at least half of it is on screen
  const inView = useInView(svgRef, { amount: 0.5 });
  const id = useSvgIds("tracemark-markup", [
    "like",
    "bigger",
    "window-shadow",
    "picker-shadow",
    "picker-clip",
    "field-white",
    "field-black",
    "hues",
  ]);
  const fit = useFit(svgRef, WINDOW, {
    framing: FRAMINGS[variant],
    margin: MARGIN,
  });

  const t = useMotionValue(0);

  useEffect(() => {
    if (reduceMotion) {
      t.set(FINISHED);
      return;
    }
    if (!inView) return;
    // resume from wherever the clock was left, then loop whole passes
    const from = t.get() % LOOP;
    let loop: ReturnType<typeof animate> | undefined;
    const first = animate(t, LOOP, {
      duration: LOOP - from,
      ease: "linear",
      onComplete: () => {
        loop = animate(t, [0, LOOP], {
          duration: LOOP,
          ease: "linear",
          repeat: Infinity,
        });
      },
    });
    return () => {
      first.stop();
      loop?.stop();
    };
  }, [reduceMotion, inView, t]);

  // where the cursor is at a moment in the pass
  const cursorAt = (time: number): Point => {
    let from = CURSOR_REST;
    for (const step of STEPS) {
      if (time < step.start) return from;
      if (time < step.end) {
        const p = progress(step, time);
        if (step.trace) {
          const path = (step.trace === "arrow" ? arrowRef : checkRef).current;
          if (!path) return from;
          const point = path.getPointAtLength(
            Math.min(1, p) * path.getTotalLength()
          );
          return [point.x, point.y];
        }
        if (step.mark) {
          return [
            from[0] + (step.to[0] - from[0]) * p,
            from[1] + (step.to[1] - from[1]) * p,
          ];
        }
        // a move: long reaches overshoot a little
        const distance = Math.hypot(step.to[0] - from[0], step.to[1] - from[1]);
        const raw = (time - step.start) / (step.end - step.start);
        return arc(from, step.to, (distance > 250 ? REACH : GLIDE)(raw));
      }
      from = step.to;
    }
    return from;
  };
  const cursorX = useTransform(t, (time) => cursorAt(time)[0]);
  const cursorY = useTransform(t, (time) => cursorAt(time)[1]);
  // a quick press at each click
  const cursorScale = useTransform(t, (time) =>
    CLICKS.some(({ at }) => time >= at - 0.06 && time <= at + 0.12) ? 0.86 : 1
  );
  const cursorOpacity = useTransform(t, CURSOR_FADE, [0, 1, 1, 0]);

  // the active tool switches the moment it's clicked
  const tileTop = useTransform(t, (time) => {
    let tool: number = TOOL_Y.pencil;
    for (const click of CLICKS) {
      if (time >= click.at && click.tool) tool = click.tool;
    }
    if (time >= CLEAR[1]) tool = TOOL_Y.pencil;
    return tool - TOOL_TILE_SIZE / 2;
  });
  const color = useTransform(t, (time) => hsl(penColor(time)));
  const colorHex = useTransform(t, (time) => hex(penColor(time)));
  const hue = useTransform(t, (time) => penColor(time)[0]);
  const fieldColor = useTransform(hue, (h) => `hsl(${h} 100% 50%)`);
  const hueThumbX = useTransform(hue, hueX);
  const pickerShown = useTransform(t, (time) =>
    PICKER_OPEN.some(([open, close]) => time >= open && time < close)
      ? "visible"
      : "hidden"
  );

  const markupOpacity = useTransform(t, CLEAR, [1, 0]);
  const highlightWidth = useMark(
    t,
    "highlight",
    (p) => p * MARKUP.highlight.width
  );
  const arrowLength = useMark(t, "arrow", (p) => p);
  const checkLength = useMark(t, "check", (p) => p);
  // a stroke of length 0 still leaves its round cap as a dot, so each stays hidden until it starts
  const arrowShown = useStarted(t, "arrow");
  const checkShown = useStarted(t, "check");
  const frameShown = useStarted(t, "frame");
  const frameWidth = useMark(t, "frame", (p) => p * MARKUP.box.width);
  const frameHeight = useMark(t, "frame", (p) => p * MARKUP.box.height);
  const frameRadius = useTransform(frameHeight, (h) =>
    Math.max(0, Math.min(6, h / 2))
  );
  const like = useTyping(t, likeRef, "like");
  const bigger = useTyping(t, biggerRef, "bigger");

  return (
    <svg
      ref={svgRef}
      viewBox={`0 0 ${fit.width} ${fit.height}`}
      preserveAspectRatio="xMidYMid slice"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`absolute inset-0 size-full ${fit.className}`}
    >
      <defs>
        <filter
          id={id["window-shadow"]}
          x="-10%"
          y="-10%"
          width="120%"
          height="125%"
        >
          <feDropShadow
            dx="0"
            dy="6"
            stdDeviation="10"
            floodColor="#0f172a"
            floodOpacity="0.08"
          />
        </filter>
        <filter
          id={id["picker-shadow"]}
          x="-20%"
          y="-20%"
          width="140%"
          height="150%"
        >
          <feDropShadow
            dx="0"
            dy="2"
            stdDeviation="4"
            floodColor="#000000"
            floodOpacity="0.18"
          />
        </filter>
        <clipPath id={id["picker-clip"]}>
          <rect
            x={PICKER.x}
            y={PICKER.y}
            width={PICKER.width}
            height={PICKER.height}
            rx="6"
          />
        </clipPath>
        <linearGradient id={id["field-white"]} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={id["field-black"]} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#000000" stopOpacity="0" />
          <stop offset="1" stopColor="#000000" />
        </linearGradient>
        <linearGradient id={id.hues} x1="0" y1="0" x2="1" y2="0">
          {[0, 60, 120, 180, 240, 300, 360].map((h) => (
            <stop key={h} offset={h / 360} stopColor={`hsl(${h} 100% 50%)`} />
          ))}
        </linearGradient>
        {/* each note shows only the characters typed so far */}
        <mask id={id.like}>
          <motion.rect
            x={MARKUP.like.x - 2}
            y={MARKUP.like.y - MARKUP.like.fontSize}
            height={MARKUP.like.fontSize * 1.4}
            width={like.typedWidth}
            fill="#ffffff"
          />
        </mask>
        <mask id={id.bigger}>
          <motion.rect
            x={MARKUP.bigger.x - 2}
            y={MARKUP.bigger.y - MARKUP.bigger.fontSize}
            height={MARKUP.bigger.fontSize * 1.4}
            width={bigger.typedWidth}
            fill="#ffffff"
          />
        </mask>
      </defs>

      <rect width={fit.width} height={fit.height} fill="#ffffff" />

      <g transform={fit.transform}>
        {/* a hairline and a soft shadow, so the white window reads on the white ground */}
        <rect
          x="336"
          y="132"
          width="732"
          height="428"
          rx="16"
          fill="#ffffff"
          stroke="#e4e4e7"
          filter={`url(#${id["window-shadow"]})`}
        />
        <TracemarkPage
          highlight={
            <motion.rect
              x={MARKUP.highlight.x}
              y={MARKUP.highlight.y}
              height={MARKUP.highlight.height}
              width={highlightWidth}
              rx="5"
              fill={MARKUP.highlight.fill}
              style={{ opacity: markupOpacity }}
            />
          }
          swatchDot={
            <motion.circle
              cx={TOOLBAR_X + 0.6}
              cy={SWATCH_Y + 0.7}
              r="5"
              style={{ fill: color }}
            />
          }
          activeTile={
            <motion.rect
              x={TOOLBAR_X - TOOL_TILE_SIZE / 2}
              y={tileTop}
              width={TOOL_TILE_SIZE}
              height={TOOL_TILE_SIZE}
              rx="5"
              fill="#f2f2f2"
            />
          }
        >
          <motion.g style={{ opacity: markupOpacity }}>
            <g fill="none" strokeLinecap="round" strokeLinejoin="round">
              <motion.rect
                x={MARKUP.box.x}
                y={MARKUP.box.y}
                width={frameWidth}
                height={frameHeight}
                rx={frameRadius}
                stroke={MARKUP.red}
                strokeWidth="3"
                style={{ opacity: frameShown }}
              />
              <motion.path
                ref={arrowRef}
                d={MARKUP.arrow}
                stroke={MARKUP.blue}
                strokeWidth="5.5"
                style={{ pathLength: arrowLength, opacity: arrowShown }}
              />
              <motion.path
                ref={checkRef}
                d={MARKUP.check}
                stroke={MARKUP.green}
                strokeWidth="5.5"
                style={{ pathLength: checkLength, opacity: checkShown }}
              />
            </g>
            {/* the notes, typed with the text tool, each with its caret while its box is open */}
            <g style={{ fontFamily: MARKUP.font }}>
              <text
                ref={likeRef}
                x={MARKUP.like.x}
                y={MARKUP.like.y}
                fontSize={MARKUP.like.fontSize}
                fill={MARKUP.blue}
                mask={`url(#${id.like})`}
              >
                {MARKUP.like.text}
              </text>
              <text
                ref={biggerRef}
                x={MARKUP.bigger.x}
                y={MARKUP.bigger.y}
                fontSize={MARKUP.bigger.fontSize}
                fill={MARKUP.red}
                mask={`url(#${id.bigger})`}
              >
                {MARKUP.bigger.text}
              </text>
            </g>
            <Caret
              note={MARKUP.like}
              x={like.caretX}
              shown={like.caretShown}
              color={MARKUP.blue}
            />
            <Caret
              note={MARKUP.bigger}
              x={bigger.caretX}
              shown={bigger.caretShown}
              color={MARKUP.red}
            />
          </motion.g>
        </TracemarkPage>

        {/* the browser's color picker, opened from the swatch: a saturation and brightness field
            in the current hue, then the eyedropper, the color, the hue slider and the hex value */}
        <motion.g style={{ visibility: pickerShown }}>
          <rect
            x={PICKER.x}
            y={PICKER.y}
            width={PICKER.width}
            height={PICKER.height}
            rx="6"
            fill="#ffffff"
            filter={`url(#${id["picker-shadow"]})`}
          />
          <g clipPath={`url(#${id["picker-clip"]})`}>
            <motion.rect
              x={PICKER.x}
              y={PICKER.y}
              width={PICKER.width}
              height={PICKER.field}
              style={{ fill: fieldColor }}
            />
            <rect
              x={PICKER.x}
              y={PICKER.y}
              width={PICKER.width}
              height={PICKER.field}
              fill={`url(#${id["field-white"]})`}
            />
            <rect
              x={PICKER.x}
              y={PICKER.y}
              width={PICKER.width}
              height={PICKER.field}
              fill={`url(#${id["field-black"]})`}
            />
          </g>
          {/* the picked point, toward the field's bright, saturated corner */}
          <circle
            cx={PICKER.x + PICKER.width * 0.66}
            cy={PICKER.y + PICKER.field * 0.3}
            r="3.2"
            fill="none"
            stroke="#ffffff"
            strokeWidth="1.2"
          />
          <Pipette
            x={PICKER.x + 6}
            y={HUE_Y - 4}
            width={8}
            height={8}
            color="#3f3f46"
            strokeWidth={2}
          />
          <motion.circle
            cx={PICKER.x + 23}
            cy={HUE_Y}
            r="5"
            style={{ fill: color }}
          />
          <rect
            x={HUE_SLIDER.x}
            y={HUE_SLIDER.y}
            width={HUE_SLIDER.width}
            height={HUE_SLIDER.height}
            rx={HUE_SLIDER.height / 2}
            fill={`url(#${id.hues})`}
          />
          <motion.circle
            cx={hueThumbX}
            cy={HUE_Y}
            r="4"
            fill="#ffffff"
            style={{ filter: "drop-shadow(0 0.5px 1px rgb(0 0 0 / 0.4))" }}
          />
          <rect
            x={PICKER.x + 6}
            y={PICKER.y + 87}
            width={86}
            height={13}
            rx="2"
            fill="#ffffff"
            stroke="#d4d4d8"
            strokeWidth="0.6"
          />
          <g
            style={{ fontFamily: manrope.style.fontFamily }}
            fontWeight="500"
            textAnchor="middle"
          >
            <motion.text
              x={PICKER.x + 49}
              y={PICKER.y + 95.6}
              fontSize="5.4"
              fill="#18181b"
            >
              {colorHex}
            </motion.text>
            <text
              x={PICKER.x + 49}
              y={PICKER.y + 108}
              fontSize="4.2"
              fill="#71717a"
            >
              HEX
            </text>
          </g>
          <ChevronsUpDown
            x={PICKER.x + 97}
            y={PICKER.y + 89.5}
            width={8}
            height={8}
            color="#52525b"
            strokeWidth={2}
          />
        </motion.g>

        {/* the cursor, its tip at the point it acts on */}
        <motion.g style={{ x: cursorX, y: cursorY, opacity: cursorOpacity }}>
          <motion.path
            d="M0 0 L0 15 L3.8 11.4 L6.4 17 L8.6 16 L6.1 10.6 L10.8 10.6 Z"
            fill="#1a1a1a"
            stroke="#ffffff"
            strokeWidth="1.2"
            strokeLinejoin="round"
            style={{ scale: cursorScale, originX: 0, originY: 0 }}
          />
        </motion.g>
      </g>
    </svg>
  );
}

/**
 * A text box's caret: a thin bar in the note's color after the last typed character. Solid while
 * keys are landing, blinking while the box waits.
 */
function Caret({
  note,
  x,
  shown,
  color,
}: {
  note: { y: number; fontSize: number };
  x: MotionValue<number>;
  shown: MotionValue<number>;
  color: string;
}) {
  return (
    <motion.line
      x1={x}
      x2={x}
      y1={note.y - note.fontSize * 0.82}
      y2={note.y + note.fontSize * 0.18}
      stroke={color}
      strokeWidth="1.4"
      style={{ opacity: shown }}
    />
  );
}

/**
 * A note's typing, measured off its text: how wide the typed part is (for the mask that shows
 * it), where its caret sits and whether the caret shows.
 *
 * @param t - The pass's clock.
 * @param ref - The note's full text, drawn under the mask.
 * @param note - Which note.
 * @returns The typed width, the caret's x and its opacity.
 */
function useTyping(
  t: MotionValue<number>,
  ref: RefObject<SVGTextElement | null>,
  note: "like" | "bigger"
) {
  const { x, text } = MARKUP[note];
  const typing = TYPING[note];
  const strokes = KEYSTROKES[note];
  const typedWidth = (time: number) => {
    const typed = strokes.filter((at) => time >= at).length;
    if (typed === 0 || !ref.current) return 0;
    // the width of the characters typed so far, as the font sets them
    return ref.current.getSubStringLength(0, Math.min(typed, text.length));
  };
  return {
    typedWidth: useTransform(t, (time) => {
      const width = typedWidth(time);
      return width > 0 ? width + 3 : 0;
    }),
    caretX: useTransform(t, (time) => x + typedWidth(time) + 1),
    caretShown: useTransform(t, (time): number => {
      if (time < typing.open || time >= typing.close) return 0;
      // solid while typing, then blinking
      if (time <= typing.end + 0.1) return 1;
      return (time - typing.end) % CARET_BLINK < CARET_BLINK / 2 ? 1 : 0;
    }),
  };
}

/**
 * A value that follows a mark's drawing: its step's eased progress, mapped to the value.
 *
 * @param t - The pass's clock.
 * @param mark - The mark.
 * @param map - From progress to the value.
 * @returns The value.
 */
function useMark(
  t: MotionValue<number>,
  mark: Mark,
  map: (p: number) => number
) {
  const step = stepFor(mark);
  return useTransform(t, (time) => map(progress(step, time)));
}

/**
 * An opacity that switches from 0 to 1 the moment a mark starts drawing.
 *
 * @param t - The pass's clock.
 * @param mark - The mark.
 * @returns The opacity.
 */
function useStarted(t: MotionValue<number>, mark: Mark) {
  const { start } = stepFor(mark);
  return useTransform(t, (time) => (time > start ? 1 : 0));
}
