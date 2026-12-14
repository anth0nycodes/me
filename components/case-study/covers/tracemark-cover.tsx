import { TracemarkIconArt } from "@/components/home/svgs";
import { bricolage, manrope, useSvgIds } from "./shared";
import {
  MARKUP,
  SWATCH_Y,
  TOOL_TILE_SIZE,
  TOOL_Y,
  TOOLBAR_X,
  TracemarkPage,
} from "./tracemark-scene";

/**
 * The Tracemark cover, redrawn as vector from the case study's hero: a mock portfolio in a browser
 * window, marked up with Tracemark (a highlight, two typed notes, an arrow, a box and a check)
 * with the toolbar on its right edge, under the tagline. Everything is drawn at the hero's own
 * 1400×560 coordinates, scaled up a touch and set on a 16:9 canvas with room below the window for
 * the card's caption. Only the two photos inside the mock are raster.
 */
export function TracemarkCover({ className }: { className?: string }) {
  const id = useSvgIds("tracemark", ["bg"]);

  return (
    <svg viewBox="0 0 1400 788" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id.bg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4290da" />
          <stop offset="1" stopColor="#3a84ca" />
        </linearGradient>
      </defs>

      <rect width="1400" height="788" fill={`url(#${id.bg})`} />

      {/* the wordmark, top left */}
      <svg x="28" y="26" width="36" height="36" viewBox="1.25 1.1 37.5 37.5">
        <TracemarkIconArt />
      </svg>
      <text
        x="74"
        y="54"
        fill="#ffffff"
        fontSize="29"
        fontWeight="700"
        letterSpacing="-0.04em"
        style={{ fontFamily: bricolage.style.fontFamily }}
      >
        tracemark.fun
      </text>

      {/* the hero's own coordinates, scaled about the center line and dropped so the window ends
          120 units above the bottom */}
      <g transform="translate(700 41) scale(1.12) translate(-700 0)">
        <text
          x="700"
          y="85"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="42"
          fontWeight="500"
          letterSpacing="-0.025em"
          textLength="573"
          lengthAdjust="spacingAndGlyphs"
          style={{ fontFamily: manrope.style.fontFamily }}
        >
          The only markup tool you need.
        </text>

        <TracemarkPage
          highlight={<rect {...MARKUP.highlight} rx="5" />}
          swatchDot={
            <circle
              cx={TOOLBAR_X + 0.6}
              cy={SWATCH_Y + 0.7}
              r="5"
              fill="#ff1a1a"
            />
          }
          activeTile={
            <rect
              x={TOOLBAR_X - TOOL_TILE_SIZE / 2}
              y={TOOL_Y.pencil - TOOL_TILE_SIZE / 2}
              width={TOOL_TILE_SIZE}
              height={TOOL_TILE_SIZE}
              rx="5"
              fill="#f2f2f2"
            />
          }
        >
          {/* the markup on top */}
          <g fill="none" strokeLinecap="round" strokeLinejoin="round">
            <rect {...MARKUP.box} rx="6" stroke={MARKUP.red} strokeWidth="3" />
            <path d={MARKUP.arrow} stroke={MARKUP.blue} strokeWidth="5.5" />
            <path d={MARKUP.check} stroke={MARKUP.green} strokeWidth="5.5" />
          </g>
          {/* the notes, typed with the text tool */}
          <g style={{ fontFamily: MARKUP.font }}>
            <text
              x={MARKUP.like.x}
              y={MARKUP.like.y}
              fontSize={MARKUP.like.fontSize}
              fill={MARKUP.blue}
            >
              {MARKUP.like.text}
            </text>
            <text
              x={MARKUP.bigger.x}
              y={MARKUP.bigger.y}
              fontSize={MARKUP.bigger.fontSize}
              fill={MARKUP.red}
            >
              {MARKUP.bigger.text}
            </text>
          </g>
        </TracemarkPage>
      </g>
    </svg>
  );
}
