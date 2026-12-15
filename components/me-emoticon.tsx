"use client";

import { useCallback, useId, useState } from "react";
import { cn } from "@/lib/utils";

const HAIR = "#2E2320";
const HAIR_LINE = "#170F0D";
const HAIR_SHINE = "#6E5A53";
const SKIN = "#F0C6A2";
const SKIN_SHADE = "#DDA581";
const SKIN_LINE = "#7A4A36";
const BLUSH = "#F59A90";
const BLUSH_LINE = "#D9665C";
const EYE = "#241815";
const EYE_GLOW = "#6B4234";
const FRAME = "#2A1C18";
const MOUTH = "#9C4A3C";

// how far each frame tips, in degrees, one each way
const TIP = 1.5;

// both wobbles are in drawing units (a unit is width / 40 px), so they're worked out from the
// rendered width: in units alone, at nav size they'd move things by a fraction of a pixel and the
// two frames would come out identical
const BASE_WOBBLE = 0.75;
type Wobble = { line: number; paper: number };
const BASE: Wobble = { line: BASE_WOBBLE, paper: 0.6 };
function wobbleFor(width: number): Wobble {
  if (width <= 0) return BASE;
  return {
    // the line boil: about 1.8px on screen, capped where the glasses would start to smear
    line: Math.min(1.8, Math.max(BASE_WOBBLE, 72 / width)),
    // the paper warp: broad, so the sticker's outline changes shape by about 1.5px each frame
    paper: Math.min(2.6, Math.max(BASE.paper, 62 / width)),
  };
}

// both halves of the curtain bangs as one shape, so there's no seam down the middle and its outer
// edge rides the head's, leaving no skin showing at the temples
const BANGS =
  "M5 23.6 C3.2 12.8 9 4.8 20 4.8 C31 4.8 36.8 12.8 35 23.6 Q34 24.6 33 23.6 Q32.4 20.8 31 19.2 Q30.4 20.4 29.2 21 Q28.2 17.6 25.8 15.6 Q25.4 17.8 24.2 19.8 Q22.2 14.8 20 11 Q17.8 14.8 15.8 19.8 Q14.6 17.8 14.2 15.6 Q11.8 17.6 10.8 21 Q9.6 20.4 9 19.2 Q7.6 20.8 7 23.6 Q6 24.6 5 23.6 Z";

/**
 * A little chibi drawing of me, made to look like a crumpled paper sticker, used as the current
 * page's marker and next to my name on the about page.
 *
 * It's a 2-frame loop with no in-betweens: the same drawing is pushed through two different noise
 * seeds, so each frame is its own slightly different trace of it, and the two swap every beat
 * (.me-frame in globals.css). On top of the line boil, each frame warps its paper (the white
 * border and all) with its own broad noise and creases, and tips a little the other way, so the
 * sticker itself reads as redrawn too. Under reduced motion only the first frame shows.
 */
export function MeEmoticon({ className }: { className?: string }) {
  // filter and shape ids are per instance, so several faces on a page don't collide; useId's
  // punctuation isn't safe inside url(#…)
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const face = `me-${id}`;
  const bangs = `me-bangs-${id}`;
  const [wobble, setWobble] = useState(BASE);
  const measure = useCallback((svg: SVGSVGElement | null) => {
    if (!svg) return;
    const observer = new ResizeObserver(([entry]) => {
      setWobble(wobbleFor(entry.contentRect.width));
    });
    observer.observe(svg);
    return () => observer.disconnect();
  }, []);

  return (
    <svg
      ref={measure}
      viewBox="0 0 40 40"
      aria-hidden="true"
      className={cn("overflow-visible", className)}
    >
      <defs>
        <PaperFilter id={`me-a-${id}`} seeds={[3, 21, 5]} wobble={wobble} />
        <PaperFilter id={`me-b-${id}`} seeds={[8, 34, 9]} wobble={wobble} />
        <path id={bangs} d={BANGS} />
        <g id={face}>
          {/* the head, hair and ears, stretched wide and squat like the sketch; the features
              below stay unstretched */}
          <g transform="translate(20 21) scale(1.14 1.03) translate(-20 -21)">
            <path
              d="M5 23.6 C3.2 12.8 9 4.8 20 4.8 C31 4.8 36.8 12.8 35 23.6 Q34.2 25.2 33 24 L7 24 Q5.8 25.2 5 23.6 Z"
              fill={HAIR}
              stroke={HAIR_LINE}
              strokeWidth="0.75"
              strokeLinejoin="round"
            />
            <ellipse
              cx="5.9"
              cy="25"
              rx="1.7"
              ry="2.3"
              fill={SKIN}
              stroke={SKIN_LINE}
              strokeWidth="0.75"
            />
            <ellipse
              cx="34.1"
              cy="25"
              rx="1.7"
              ry="2.3"
              fill={SKIN}
              stroke={SKIN_LINE}
              strokeWidth="0.75"
            />
            <path
              d="M5.8 19.5 C5.5 28.6 11.6 34.8 20 34.8 C28.4 34.8 34.5 28.6 34.2 19.5 C34.2 11.8 28 8.6 20 8.6 C12 8.6 5.8 11.8 5.8 19.5 Z"
              fill={SKIN}
              stroke={SKIN_LINE}
              strokeWidth="0.75"
            />
            {/* the shadow the bangs cast on the forehead */}
            <use
              href={`#${bangs}`}
              fill={SKIN_SHADE}
              transform="translate(0 1.3)"
            />
            <use
              href={`#${bangs}`}
              fill={HAIR}
              stroke={HAIR_LINE}
              strokeWidth="0.75"
              strokeLinejoin="round"
            />
            {/* the part, rising from where the bangs split, and a shine arc on each side */}
            <path
              d="M20 10.6 Q19.7 8.8 20.3 7.2"
              fill="none"
              stroke={HAIR_LINE}
              strokeWidth="0.6"
              strokeLinecap="round"
            />
            <path
              d="M8.4 14.6 Q10.4 10.8 15.2 9.2 M24.8 9.2 Q29.6 10.8 31.6 14.6"
              fill="none"
              stroke={HAIR_SHINE}
              strokeWidth="1.3"
              strokeLinecap="round"
            />
          </g>
          {/* blush, a hatch mark on each */}
          <ellipse
            cx="9"
            cy="30.4"
            rx="2.3"
            ry="1.2"
            fill={BLUSH}
            opacity="0.38"
          />
          <ellipse
            cx="31"
            cy="30.4"
            rx="2.3"
            ry="1.2"
            fill={BLUSH}
            opacity="0.38"
          />
          <path
            d="M8.6 31 L9.3 29.8 M30.7 31 L31.4 29.8"
            stroke={BLUSH_LINE}
            strokeWidth="0.45"
            strokeLinecap="round"
          />
          {/* big glossy eyes: a warm glow at the bottom and a catchlight */}
          <ellipse cx="14.4" cy="25.3" rx="2.35" ry="2.75" fill={EYE} />
          <ellipse cx="25.6" cy="25.3" rx="2.35" ry="2.75" fill={EYE} />
          <ellipse cx="14.4" cy="26.6" rx="1.6" ry="1" fill={EYE_GLOW} />
          <ellipse cx="25.6" cy="26.6" rx="1.6" ry="1" fill={EYE_GLOW} />
          <circle cx="13.55" cy="24.2" r="0.95" fill="#fff" />
          <circle cx="24.75" cy="24.2" r="0.95" fill="#fff" />
          {/* wide glasses with a glint, their arms running back to the ears */}
          <g
            fill="none"
            stroke={FRAME}
            strokeWidth="0.85"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <rect
              x="8.6"
              y="21.2"
              width="10.6"
              height="8"
              rx="3.2"
              fill="#fff"
              fillOpacity="0.16"
            />
            <rect
              x="20.8"
              y="21.2"
              width="10.6"
              height="8"
              rx="3.2"
              fill="#fff"
              fillOpacity="0.16"
            />
            <path d="M19.2 23.6 Q20 23 20.8 23.6" />
            <path d="M8.6 23.8 L5.4 23 M31.4 23.8 L34.6 23" />
            <path
              d="M17.2 22.4 L18.2 23.4 M28.4 22.4 L29.4 23.4"
              stroke="#fff"
              strokeOpacity="0.85"
              strokeWidth="0.6"
            />
          </g>
          {/* a grin */}
          <path
            d="M17.2 30.6 Q20 33.8 22.8 30.6 Q20 31.1 17.2 30.6 Z"
            fill={MOUTH}
            stroke={SKIN_LINE}
            strokeWidth="0.75"
            strokeLinejoin="round"
          />
        </g>
      </defs>
      {/* each frame also tips a little the other way, so the whole sticker rocks between them */}
      <g
        className="me-frame"
        transform={`rotate(-${TIP} 20 21)`}
        filter={`url(#me-a-${id})`}
      >
        <use href={`#${face}`} />
      </g>
      <g
        className="me-frame me-frame-b"
        transform={`rotate(${TIP} 20 21)`}
        filter={`url(#me-b-${id})`}
      >
        <use href={`#${face}`} />
      </g>
    </svg>
  );
}

/**
 * One frame's paper: the drawing traced through its own noise (the line boil), a white border
 * around it like a cut-out sticker, the whole sticker warped by broad noise (the paper boil),
 * crumples lit from the top left over the sticker only, and a dark rim and soft shadow around
 * it. `seeds` are this frame's line, paper and crease noise.
 */
function PaperFilter({
  id,
  seeds: [lineSeed, paperSeed, creaseSeed],
  wobble,
}: {
  id: string;
  seeds: [number, number, number];
  wobble: Wobble;
}) {
  return (
    <filter
      id={id}
      x="-25%"
      y="-25%"
      width="150%"
      height="150%"
      colorInterpolationFilters="sRGB"
    >
      <feTurbulence
        type="fractalNoise"
        baseFrequency={0.3 - 0.065 * (wobble.line - BASE_WOBBLE)}
        numOctaves="2"
        seed={lineSeed}
        result="wobble"
      />
      <feDisplacementMap
        in="SourceGraphic"
        in2="wobble"
        scale={wobble.line}
        xChannelSelector="R"
        yChannelSelector="G"
        result="drawn"
      />
      <feMorphology in="drawn" operator="dilate" radius="1.05" result="fat" />
      <feFlood floodColor="#fff" />
      <feComposite in2="fat" operator="in" result="border" />
      <feMerge result="flat">
        <feMergeNode in="border" />
        <feMergeNode in="drawn" />
      </feMerge>
      <feTurbulence
        type="fractalNoise"
        baseFrequency="0.07"
        numOctaves="1"
        seed={paperSeed}
        result="warp"
      />
      <feDisplacementMap
        in="flat"
        in2="warp"
        scale={wobble.paper}
        xChannelSelector="R"
        yChannelSelector="G"
        result="sticker"
      />
      <feTurbulence
        type="turbulence"
        baseFrequency="0.032"
        numOctaves="4"
        seed={creaseSeed}
        result="creases"
      />
      <feDiffuseLighting
        in="creases"
        surfaceScale="3.4"
        lightingColor="#fff"
        result="lit"
      >
        <feDistantLight azimuth="225" elevation="48" />
      </feDiffuseLighting>
      <feComponentTransfer in="lit" result="shade">
        <feFuncR type="linear" slope="0.5" intercept="0.6" />
        <feFuncG type="linear" slope="0.5" intercept="0.6" />
        <feFuncB type="linear" slope="0.5" intercept="0.6" />
      </feComponentTransfer>
      <feBlend in="sticker" in2="shade" mode="multiply" result="crumpled" />
      <feComposite in="crumpled" in2="sticker" operator="in" result="paper" />
      {/* a hairline dark rim just outside the white border and a soft drop shadow, so the
          border still reads as a sticker's edge on a white page */}
      <feMorphology
        in="sticker"
        operator="dilate"
        radius="0.6"
        result="rimShape"
      />
      <feFlood floodColor="#000" floodOpacity="0.16" />
      <feComposite in2="rimShape" operator="in" result="rim" />
      <feGaussianBlur in="sticker" stdDeviation="1.2" />
      <feOffset dy="0.9" result="blurred" />
      <feFlood floodColor="#000" floodOpacity="0.32" />
      <feComposite in2="blurred" operator="in" result="shadow" />
      <feMerge>
        <feMergeNode in="shadow" />
        <feMergeNode in="rim" />
        <feMergeNode in="paper" />
      </feMerge>
    </filter>
  );
}
