"use client";

import { useEffect, useRef } from "react";
import {
  animate,
  cubicBezier,
  motion,
  useInView,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  MagicHourGround,
  MagicHourLaptop,
  MagicHourScreenshot,
  screenOf,
  SCREENSHOTS,
} from "@/components/case-study/covers/magic-hour-scene";
import { useSvgIds } from "@/components/case-study/covers/shared";
import type { LiveArtProps } from "./index";
import { useFit, type Subject } from "./use-fit";

// one pass, in seconds. The old page holds; a command bar rises over it, the command is typed and
// run; the bar drops away as a divider sweeps in from the right with the redesign behind it; the
// redesign holds, then fades back to the old page for the next pass
const LOOP = 8.6;
const COMMAND = "/enable-v2-landing-page";
const BAR_IN: [number, number] = [1.0, 1.3];
const TYPING: [number, number] = [1.45, 2.65];
const ENTER = 2.85;
const BAR_OUT: [number, number] = [3.0, 3.25];
const REVEAL: [number, number] = [3.1, 4.7];
// a quick fade back, so the reset reads as a cut to the next take rather than an undo
const RESET: [number, number] = [7.8, 8.05];

const SWEEP = cubicBezier(0.65, 0, 0.35, 1);
const SETTLE = cubicBezier(0.23, 1, 0.32, 1);
const CARET_BLINK = 1.06;
// a typist's rhythm: the gaps between keystrokes vary, a little longer after each hyphen
const RHYTHM = [1, 0.7, 1.3, 0.9, 1.1, 0.8, 1.4, 0.9, 1.2, 0.75, 1.05];

const clamp01 = (p: number) => Math.max(0, Math.min(1, p));
const span = (time: number, [start, end]: [number, number]) =>
  clamp01((time - start) / (end - start));

// when each character of the command lands
const KEYSTROKES = (() => {
  const gaps = [...COMMAND].map(
    (char, i) => RHYTHM[i % RHYTHM.length] * (COMMAND[i - 1] === "-" ? 1.5 : 1)
  );
  const total = gaps.reduce((sum, gap) => sum + gap, 0);
  let time = TYPING[0];
  return gaps.map((gap) => {
    time += (gap / total) * (TYPING[1] - TYPING[0]);
    return time;
  });
})();
const typedAt = (time: number) => KEYSTROKES.filter((at) => time >= at).length;

/**
 * How much of the redesign shows at a moment in the pass, from 0 (all old page) to 1.
 *
 * @param time - The moment.
 * @returns The share of the screen, from the right, showing the redesign.
 */
function revealAt(time: number) {
  if (time >= RESET[1]) return 0;
  return SWEEP(span(time, REVEAL));
}

// how the scene sits in each place it's shown, from sm up: the hero's 5:2 band centers the laptop;
// the Work card's 16:9 shows a larger one, nearer the top to leave the caption room below.
// On phones the boxes are taller, so the same scene (the laptop and its base: `subject`) is fitted
// to the box instead
const FRAMINGS = {
  hero: {
    height: 560,
    laptop: { x: 350, y: 61, width: 700 },
    subject: { x: 317, y: 61, width: 766, height: 437 },
  },
  card: {
    height: 788,
    laptop: { x: 270, y: 100, width: 860 },
    subject: { x: 229, y: 100, width: 942, height: 531 },
  },
} satisfies Record<
  LiveArtProps["variant"],
  {
    height: number;
    laptop: { x: number; y: number; width: number };
    subject: Subject;
  }
>;
const MARGIN = { x: 0.03, y: 0.07 };

/**
 * Magic Hour's live art: a laptop on the cover's dark ground showing the old landing page. A
 * command bar rises over it and someone types `/enable-v2-landing-page`; on enter, a glowing
 * divider sweeps in from the right and leaves the redesign in the old page's place. The redesign
 * holds, fades back, and it plays again. Fills its box; on phones, where the box is taller, the scene is fitted to it. It plays only while at
 * least half of it is on screen, and with reduced motion it shows the redesign, still.
 *
 * @param variant - Where it's shown: the case study's hero, or its card on Work.
 * @param label - What the scene shows, for screen readers; without one it's decorative.
 */
export function MagicHourReveal({ variant, label }: LiveArtProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const commandRef = useRef<SVGTextElement>(null);
  const reduceMotion = useReducedMotion();
  // plays only while at least half of it is on screen
  const inView = useInView(svgRef, { amount: 0.5 });
  const id = useSvgIds("magic-hour-reveal", [
    "after",
    "screen",
    "edge",
    "blur",
    "typed",
    "bar-shadow",
  ]);
  const framing = FRAMINGS[variant];
  const fit = useFit(svgRef, framing.subject, {
    framing: { height: framing.height, transform: "" },
    margin: MARGIN,
  });
  const { x, y, width } = framing.laptop;
  const screen = screenOf(x, y, width);

  // the command bar: centered on the screen, in its lower third, clear of the old headline
  const bar = {
    width: 312,
    height: 40,
    x: screen.x + screen.width / 2 - 156,
    y: screen.y + screen.height * 0.7,
  };
  const textX = bar.x + 34;
  const textY = bar.y + bar.height / 2 + 4.5;

  const t = useMotionValue(0);

  useEffect(() => {
    if (reduceMotion) {
      t.set(REVEAL[1]);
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

  // the redesign: a sweep in from the right, then a fade back to the old page
  const reveal = useTransform(t, revealAt);
  const revealWidth = useTransform(reveal, (p) => p * screen.width);
  const edgeX = useTransform(reveal, (p) => screen.x + (1 - p) * screen.width);
  const afterOpacity = useTransform(t, (time) => 1 - span(time, RESET));
  // the divider shows only while it moves, fading in and out at the screen's edges
  const edgeOpacity = useTransform(reveal, (p) =>
    clamp01(Math.min(p * 14, (1 - p) * 14))
  );
  const glowX = useTransform(edgeX, (edge) => edge - 24);
  const lineX = useTransform(edgeX, (edge) => edge - 1);

  // the command bar rises in and settles, then drops back as the command runs
  const barOpacity = useTransform(t, (time) =>
    reduceMotion ? 0 : span(time, BAR_IN) * (1 - span(time, BAR_OUT))
  );
  const barShift = useTransform(
    t,
    (time) => (1 - SETTLE(span(time, BAR_IN))) * 10 + span(time, BAR_OUT) * 6
  );
  const barScale = useTransform(
    t,
    (time) =>
      0.96 + 0.04 * SETTLE(span(time, BAR_IN)) - 0.03 * span(time, BAR_OUT)
  );
  // the width of what's typed so far, as the font sets it
  const typedWidth = (time: number) => {
    const typed = typedAt(time);
    if (typed === 0 || !commandRef.current) return 0;
    return commandRef.current.getSubStringLength(0, typed);
  };
  const typedMask = useTransform(t, (time) => {
    const typed = typedWidth(time);
    return typed > 0 ? typed + 2 : 0;
  });
  const caretX = useTransform(t, (time) => textX + typedWidth(time) + 1);
  // solid while keys land, blinking while it waits for enter
  const caretOpacity = useTransform(t, (time): number => {
    if (time < TYPING[0] || time >= ENTER) return time < TYPING[0] ? 1 : 0;
    if (time <= TYPING[1] + 0.05) return 1;
    return (time - TYPING[1]) % CARET_BLINK < CARET_BLINK / 2 ? 1 : 0;
  });
  // the enter key lights up as it's pressed, and the bar's edge flashes with it
  const pressed = useTransform(t, (time) =>
    time >= ENTER && time < ENTER + 0.18 ? 1 : 0
  );
  const keyFill = useTransform(pressed, (p) =>
    p ? "rgb(139 92 246 / 0.9)" : "rgb(255 255 255 / 0.08)"
  );
  const keyScale = useTransform(pressed, (p) => (p ? 0.9 : 1));
  const barStroke = useTransform(pressed, (p) =>
    p ? "rgb(167 139 250 / 0.9)" : "rgb(255 255 255 / 0.14)"
  );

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
        {/* the redesign shows right of the divider */}
        <clipPath id={id.after}>
          <motion.rect
            x={edgeX}
            y={screen.y}
            height={screen.height}
            width={revealWidth}
          />
        </clipPath>
        <clipPath id={id.screen}>
          <rect {...screen} rx="4" />
        </clipPath>
        <linearGradient id={id.edge} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#8b5cf6" stopOpacity="0" />
          <stop offset="0.5" stopColor="#a78bfa" stopOpacity="0.85" />
          <stop offset="1" stopColor="#8b5cf6" stopOpacity="0" />
        </linearGradient>
        <filter id={id.blur} x="-50%" y="-10%" width="200%" height="120%">
          <feGaussianBlur stdDeviation="6" />
        </filter>
        <filter
          id={id["bar-shadow"]}
          x="-20%"
          y="-60%"
          width="140%"
          height="260%"
        >
          <feDropShadow
            dx="0"
            dy="8"
            stdDeviation="12"
            floodColor="#000000"
            floodOpacity="0.5"
          />
        </filter>
        {/* the command shows only as far as it's typed */}
        <mask id={id.typed}>
          <motion.rect
            x={textX - 1}
            y={bar.y}
            height={bar.height}
            width={typedMask}
            fill="#ffffff"
          />
        </mask>
      </defs>

      <MagicHourGround width={fit.width} height={fit.height} />

      <g transform={fit.transform}>
        <MagicHourLaptop x={x} y={y} width={width}>
          <MagicHourScreenshot screen={screen} src={SCREENSHOTS.before} />
          <motion.g
            clipPath={`url(#${id.after})`}
            style={{ opacity: afterOpacity }}
          >
            <MagicHourScreenshot screen={screen} src={SCREENSHOTS.after} />
          </motion.g>
          {/* the divider: a purple glow around a bright hairline, kept on the screen */}
          <motion.g
            style={{ opacity: edgeOpacity }}
            clipPath={`url(#${id.screen})`}
          >
            <motion.rect
              x={glowX}
              y={screen.y}
              width="48"
              height={screen.height}
              fill={`url(#${id.edge})`}
              filter={`url(#${id.blur})`}
            />
            <motion.rect
              x={lineX}
              y={screen.y}
              width="2"
              height={screen.height}
              fill="#f5f3ff"
            />
          </motion.g>

          {/* the command bar: dark glass with a slash prompt, the typed command and an enter key */}
          <motion.g
            style={{
              opacity: barOpacity,
              y: barShift,
              scale: barScale,
              originX: 0.5,
              originY: 0.5,
            }}
          >
            <motion.rect
              x={bar.x}
              y={bar.y}
              width={bar.width}
              height={bar.height}
              rx="12"
              fill="rgb(17 15 28 / 0.94)"
              strokeWidth="1"
              style={{ stroke: barStroke }}
              filter={`url(#${id["bar-shadow"]})`}
            />
            <rect
              x={bar.x + 12}
              y={bar.y + 11}
              width="16"
              height="18"
              rx="4"
              fill="rgb(139 92 246 / 0.22)"
            />
            <path
              d={`M${bar.x + 22.5} ${bar.y + 14.5} L${bar.x + 17.5} ${bar.y + 25.5}`}
              stroke="#c4b5fd"
              strokeWidth="1.8"
              strokeLinecap="round"
            />
            <g style={{ fontFamily: "var(--font-geist-mono)" }} fontSize="12.5">
              <text
                ref={commandRef}
                x={textX}
                y={textY}
                fill="#f5f3ff"
                mask={`url(#${id.typed})`}
              >
                {COMMAND}
              </text>
            </g>
            <motion.line
              x1={caretX}
              x2={caretX}
              y1={bar.y + 12}
              y2={bar.y + bar.height - 12}
              stroke="#c4b5fd"
              strokeWidth="1.4"
              style={{ opacity: caretOpacity }}
            />
            <motion.g style={{ scale: keyScale, originX: 0.5, originY: 0.5 }}>
              <motion.rect
                x={bar.x + bar.width - 34}
                y={bar.y + 10}
                width="22"
                height="20"
                rx="5"
                style={{ fill: keyFill }}
              />
              <path
                d={`M${bar.x + bar.width - 18} ${bar.y + 15} V${bar.y + 22} H${bar.x + bar.width - 28} M${bar.x + bar.width - 25} ${bar.y + 19} L${bar.x + bar.width - 28} ${bar.y + 22} L${bar.x + bar.width - 25} ${bar.y + 25}`}
                fill="none"
                stroke="#e9e5ff"
                strokeWidth="1.4"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </motion.g>
          </motion.g>
        </MagicHourLaptop>
      </g>
    </svg>
  );
}
