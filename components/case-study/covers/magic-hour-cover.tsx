import { useSvgIds } from "./shared";

interface Laptop {
  // the screen's outer frame
  x: number;
  y: number;
  width: number;
  // the page shown on it, a 1360×798 capture
  screenshot: string;
}

// the bezel's width around the screen, and its corner radius
const BEZEL = 17;
const RADIUS = 24;
const SCREENSHOT_ASPECT = 798 / 1360;

// the old landing page behind on the left, the new one in front on the right
const LAPTOPS: Laptop[] = [
  {
    x: 180,
    y: 169,
    width: 631,
    screenshot:
      "/case-studies/magic-hour/comparison/magic-hour-landing-before.webp",
  },
  {
    x: 496,
    y: 115,
    width: 723,
    screenshot:
      "/case-studies/magic-hour/comparison/magic-hour-landing-after.webp",
  },
];

/**
 * The Magic Hour cover, redrawn as vector from the case study's hero: the Magic Hour logo over two
 * laptops, the old landing page on one and the redesign on the other in front of it, on a dark
 * dotted ground with a purple glow low on the right. Drawn at the hero's own 1400×560 coordinates,
 * scaled up a touch and set on a 16:9 canvas with room below for the card's caption; the hero
 * crops the laptops at its bottom edge, so here they get their bases. The pages on the screens are
 * the before and after captures the case study shows.
 */
export function MagicHourCover({ className }: { className?: string }) {
  const id = useSvgIds("magic-hour", [
    "glow",
    "corner",
    "dots",
    "fade",
    "dots-mask",
    "bezel",
    "base",
    "screen-0",
    "screen-1",
  ]);

  return (
    <svg viewBox="0 0 1400 788" className={className} aria-hidden="true">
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
        {/* a fine dot grid over the ground, strongest top left and fading toward the glow */}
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
          <rect width="1400" height="788" fill={`url(#${id.fade})`} />
        </mask>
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
        {LAPTOPS.map((laptop, index) => (
          <clipPath
            key={laptop.screenshot}
            id={id[index === 0 ? "screen-0" : "screen-1"]}
          >
            <rect
              x={laptop.x + BEZEL}
              y={laptop.y + BEZEL}
              width={laptop.width - 2 * BEZEL}
              height={(laptop.width - 2 * BEZEL) * SCREENSHOT_ASPECT}
              rx="4"
            />
          </clipPath>
        ))}
      </defs>

      <rect width="1400" height="788" fill="#0c0b16" />
      <rect width="1400" height="788" fill={`url(#${id.corner})`} />
      <rect width="1400" height="788" fill={`url(#${id.glow})`} />
      <rect
        width="1400"
        height="788"
        fill={`url(#${id.dots})`}
        mask={`url(#${id["dots-mask"]})`}
      />

      {/* the hero's own coordinates, scaled about the center line and dropped so the bases end
          116 units above the bottom */}
      <g transform="translate(700 36) scale(1.12) translate(-700 0)">
        {/* the logo: the mark, two slanted strokes, then the wordmark */}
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

        {LAPTOPS.map((laptop, index) => {
          const screenWidth = laptop.width - 2 * BEZEL;
          const screenHeight = screenWidth * SCREENSHOT_ASPECT;
          const height = screenHeight + 2 * BEZEL;
          const bottom = laptop.y + height;
          return (
            <g key={laptop.screenshot}>
              {/* the base: a slab a little wider than the screen, with the thumb notch */}
              <rect
                x={laptop.x - 36}
                y={bottom - 2}
                width={laptop.width + 72}
                height="14"
                rx="5"
                fill={`url(#${id.base})`}
              />
              <rect
                x={laptop.x + laptop.width / 2 - 55}
                y={bottom - 2}
                width="110"
                height="4.5"
                rx="2.25"
                fill="#121215"
              />
              {/* the lid: black glass with a thin metal edge */}
              <rect
                x={laptop.x + 1.25}
                y={laptop.y + 1.25}
                width={laptop.width - 2.5}
                height={height - 2.5}
                rx={RADIUS}
                fill="#000000"
                stroke={`url(#${id.bezel})`}
                strokeWidth="2.5"
              />
              <image
                href={laptop.screenshot}
                x={laptop.x + BEZEL}
                y={laptop.y + BEZEL}
                width={screenWidth}
                height={screenHeight}
                preserveAspectRatio="none"
                clipPath={`url(#${id[index === 0 ? "screen-0" : "screen-1"]})`}
              />
            </g>
          );
        })}
      </g>
    </svg>
  );
}
