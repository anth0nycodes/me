import type { ReactNode } from "react";
import { useSvgIds } from "./shared";

// the bezel's width around the screen, and the lid's top corner radius
const BEZEL = 17;
const RADIUS = 24;
// the landing page captures on the screens are 1360×798
const SCREENSHOT_ASPECT = 798 / 1360;

export const SCREENSHOTS = {
  before: "/case-studies/magic-hour/comparison/magic-hour-landing-before.webp",
  after: "/case-studies/magic-hour/comparison/magic-hour-landing-after.webp",
} as const;

/**
 * Where a laptop's screen sits, from the lid's outer frame.
 *
 * @param x - The lid's left edge.
 * @param y - The lid's top edge.
 * @param width - The lid's width.
 * @returns The screen's box.
 */
export function screenOf(x: number, y: number, width: number) {
  const screenWidth = width - 2 * BEZEL;
  return {
    x: x + BEZEL,
    y: y + BEZEL,
    width: screenWidth,
    height: screenWidth * SCREENSHOT_ASPECT,
  };
}

// a rectangle with RADIUS on its top corners and square bottom corners, as a lid meets its hinge
function lidPath(x: number, y: number, width: number, height: number) {
  const r = RADIUS;
  return [
    `M${x} ${y + height}`,
    `V${y + r}`,
    `A${r} ${r} 0 0 1 ${x + r} ${y}`,
    `H${x + width - r}`,
    `A${r} ${r} 0 0 1 ${x + width} ${y + r}`,
    `V${y + height}`,
    "Z",
  ].join(" ");
}

/**
 * The Magic Hour scene's ground: deep navy-purple with a purple glow low on the right, a darker
 * corner top left, and a fine dot grid that fades toward the glow.
 *
 * @param width - The canvas's width.
 * @param height - The canvas's height.
 */
export function MagicHourGround({
  width,
  height,
}: {
  width: number;
  height: number;
}) {
  const id = useSvgIds("magic-hour-ground", [
    "glow",
    "corner",
    "dots",
    "fade",
    "dots-mask",
  ]);
  return (
    <g>
      <defs>
        <radialGradient id={id.glow} cx="0.86" cy="1.05" r="0.75">
          <stop offset="0" stopColor="#3d3670" />
          <stop offset="0.45" stopColor="#2a2550" stopOpacity="0.7" />
          <stop offset="1" stopColor="#2a2550" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={id.corner} cx="0" cy="0" r="0.45">
          <stop offset="0" stopColor="#1c1733" />
          <stop offset="1" stopColor="#1c1733" stopOpacity="0" />
        </radialGradient>
        <pattern
          id={id.dots}
          width="4"
          height="4"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="2" cy="2" r="0.7" fill="#ffffff" />
        </pattern>
        <linearGradient id={id.fade} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ffffff" stopOpacity="0.09" />
          <stop offset="1" stopColor="#ffffff" stopOpacity="0.02" />
        </linearGradient>
        <mask id={id["dots-mask"]}>
          <rect width={width} height={height} fill={`url(#${id.fade})`} />
        </mask>
      </defs>
      <rect width={width} height={height} fill="#0c0b16" />
      <rect width={width} height={height} fill={`url(#${id.corner})`} />
      <rect width={width} height={height} fill={`url(#${id.glow})`} />
      <rect
        width={width}
        height={height}
        fill={`url(#${id.dots})`}
        mask={`url(#${id["dots-mask"]})`}
      />
    </g>
  );
}

/**
 * The Magic Hour logo, white: the mark, two slanted strokes, then the wordmark. Drawn at the
 * hero's 1400×560 coordinates, centered on x 700 with its top at y 35.
 */
export function MagicHourLogo() {
  return (
    <g fill="#ffffff">
      <path d="M605.5 35 L619.6 62.5 L614.5 73.8 L609.2 62.5 L605.5 56 L602.3 62.5 L592 62.5 Z" />
      <path d="M623.5 35 L636.8 62.5 L627 62.5 L618.6 45.6 Z" />
      <text
        x="650"
        y="69"
        fontSize="32"
        fontWeight="500"
        letterSpacing="-0.02em"
        textLength="156"
        lengthAdjust="spacingAndGlyphs"
        style={{ fontFamily: "var(--font-geist-sans)" }}
      >
        Magic Hour
      </text>
    </g>
  );
}

/**
 * A laptop: black glass lid with a thin metal edge, rounded only at the top, on a base slab a
 * little wider than the lid with a thumb notch. Whatever's on the screen comes in as children,
 * drawn over the glass; `screenOf` gives the box it fills.
 *
 * @param x - The lid's left edge.
 * @param y - The lid's top edge.
 * @param width - The lid's width.
 * @param children - The screen's content.
 */
export function MagicHourLaptop({
  x,
  y,
  width,
  children,
}: {
  x: number;
  y: number;
  width: number;
  children?: ReactNode;
}) {
  const id = useSvgIds("magic-hour-laptop", ["bezel", "base"]);
  const screen = screenOf(x, y, width);
  const height = screen.height + 2 * BEZEL;
  const bottom = y + height;
  return (
    <g>
      <defs>
        <linearGradient id={id.bezel} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#3a3a3a" />
          <stop offset="0.25" stopColor="#6c6c6c" />
          <stop offset="1" stopColor="#5a5a5a" />
        </linearGradient>
        <linearGradient id={id.base} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a4a50" />
          <stop offset="0.35" stopColor="#2c2c31" />
          <stop offset="1" stopColor="#151518" />
        </linearGradient>
      </defs>
      <rect
        x={x - 36}
        y={bottom - 2}
        width={width + 72}
        height="14"
        rx="5"
        fill={`url(#${id.base})`}
      />
      <rect
        x={x + width / 2 - 55}
        y={bottom - 2}
        width="110"
        height="4.5"
        rx="2.25"
        fill="#121215"
      />
      <path
        d={lidPath(x + 1.25, y + 1.25, width - 2.5, height - 2.5)}
        fill="#000000"
        stroke={`url(#${id.bezel})`}
        strokeWidth="2.5"
      />
      {children}
    </g>
  );
}

/**
 * A landing page capture, filling a laptop's screen with its corners softened.
 *
 * @param screen - The screen's box, from `screenOf`.
 * @param src - The capture.
 */
export function MagicHourScreenshot({
  screen,
  src,
}: {
  screen: ReturnType<typeof screenOf>;
  src: string;
}) {
  const id = useSvgIds("magic-hour-screen", ["clip"]);
  return (
    <g>
      <defs>
        <clipPath id={id.clip}>
          <rect {...screen} rx="4" />
        </clipPath>
      </defs>
      <image
        href={src}
        {...screen}
        preserveAspectRatio="none"
        clipPath={`url(#${id.clip})`}
      />
    </g>
  );
}
