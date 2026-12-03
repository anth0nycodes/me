import type { ComponentType } from "react";
import {
  ArrowDownToLine,
  Copy,
  Eraser,
  GripHorizontal,
  Hand,
  Highlighter,
  MousePointer2,
  Pencil,
  Slash,
  Square,
  Sun,
  Trash2,
  Type,
  X,
  type LucideProps,
} from "lucide-react";
import { TracemarkIconArt } from "@/components/home/svgs";
import { bricolage, caveatBrush, manrope, useSvgIds } from "./shared";

// the toolbar down the right edge of the mock browser: each tool's icon and where its center sits
// (in the art's coordinates), top to bottom. Dividers sit between the groups
const TOOLS: { icon: ComponentType<LucideProps>; y: number; color?: string }[] =
  [
    { icon: Hand, y: 250 },
    { icon: MousePointer2, y: 272 },
    { icon: Pencil, y: 294 },
    { icon: Highlighter, y: 317 },
    { icon: Eraser, y: 339 },
    { icon: Type, y: 362 },
    { icon: Square, y: 385 },
    { icon: Slash, y: 408 },
    { icon: Copy, y: 435 },
    { icon: ArrowDownToLine, y: 458 },
    { icon: Trash2, y: 481, color: "#dd514c" },
    { icon: Sun, y: 503 },
    { icon: X, y: 530 },
  ];
const TOOLBAR_DIVIDERS = [236, 421, 517];
const TOOLBAR_X = 1034.5;

/**
 * The Tracemark cover, redrawn as vector from the case study's hero: a mock portfolio in a browser
 * window, marked up with Tracemark (a highlight, two handwritten notes, an arrow, a box and a check)
 * with the toolbar on its right edge, under the tagline. Everything is drawn at the hero's own
 * 1400×560 coordinates, scaled up a touch and set on a 16:9 canvas with room below the window for
 * the card's caption. Only the two photos inside the mock are raster.
 */
export function TracemarkCover({ className }: { className?: string }) {
  const id = useSvgIds("tracemark", [
    "bg",
    "shadow",
    "photo-1",
    "photo-2",
    "swatch",
  ]);

  return (
    <svg viewBox="0 0 1400 788" className={className} aria-hidden="true">
      <defs>
        <linearGradient id={id.bg} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4290da" />
          <stop offset="1" stopColor="#3a84ca" />
        </linearGradient>
        <filter id={id.shadow} x="-10%" y="-10%" width="120%" height="120%">
          <feDropShadow
            dx="0"
            dy="2"
            stdDeviation="3"
            floodColor="#0b2a4a"
            floodOpacity="0.18"
          />
        </filter>
        <clipPath id={id["photo-1"]}>
          <rect x="380" y="425" width="237" height="98" rx="10" />
        </clipPath>
        <clipPath id={id["photo-2"]}>
          <rect x="636" y="425" width="237" height="98" rx="10" />
        </clipPath>
        <linearGradient id={id.swatch} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="0.5" stopColor="#22c55e" />
          <stop offset="1" stopColor="#ef4444" />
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

        {/* the browser window */}
        <rect
          x="336"
          y="132"
          width="732"
          height="428"
          rx="16"
          fill="#ffffff"
          filter={`url(#${id.shadow})`}
        />
        <circle cx="366" cy="154" r="7" fill="#dd514c" />
        <circle cx="387" cy="154" r="7" fill="#ffbd2d" />
        <circle cx="409" cy="154" r="7" fill="#00cc88" />
        <rect x="438" y="142" width="462" height="24" rx="12" fill="#f4f4f5" />
        <text
          x="461"
          y="158"
          fill="#3f3f46"
          fontSize="11.5"
          fontWeight="500"
          style={{ fontFamily: manrope.style.fontFamily }}
        >
          miachen.design
        </text>
        <line x1="336" y1="176.5" x2="1068" y2="176.5" stroke="#e8e8e8" />

        {/* the page inside it */}
        <g fill="#1a1a1a" style={{ fontFamily: manrope.style.fontFamily }}>
          <circle cx="387" cy="197.5" r="6.5" />
          <text x="400" y="201" fontSize="10" fontWeight="600" textLength="42">
            Mia Chen
          </text>
          <text x="882" y="201" fontSize="9.5" fontWeight="500" fill="#27272a">
            Work
          </text>
          <text x="914" y="201" fontSize="9.5" fontWeight="500" fill="#27272a">
            About
          </text>
          <text x="951" y="201" fontSize="9.5" fontWeight="500" fill="#27272a">
            Contact
          </text>
          <rect x="467" y="267" width="171" height="27" rx="5" fill="#ffe764" />
          <g
            fontSize="24"
            fontWeight="700"
            letterSpacing="-0.04em"
            style={{ fontFamily: bricolage.style.fontFamily }}
          >
            <text x="381" y="259" textLength="107">
              Hi, I&apos;m Mia,
            </text>
            <text x="381" y="288" textLength="257">
              I design calm interfaces.
            </text>
          </g>
          <g
            fontSize="9.8"
            fontWeight="500"
            fill="#27272a"
            letterSpacing="-0.02em"
          >
            <text x="381" y="306" textLength="253">
              I&apos;m a product designer in Toronto, making tools that feel
            </text>
            <text x="381" y="322" textLength="270">
              quiet, fast and kind to the people who use them. Right now
            </text>
            <text x="381" y="338" textLength="137">
              I&apos;m designing at a small studio.
            </text>
          </g>
          <rect x="381" y="361" width="84" height="23" rx="11.5" />
          <text
            x="423"
            y="376"
            textAnchor="middle"
            fontSize="9.8"
            fontWeight="500"
            fill="#ffffff"
          >
            View work
          </text>
        </g>
        <image
          href="/case-studies/tracemark/cover/sketches.webp"
          x="380"
          y="425"
          width="237"
          height="98"
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${id["photo-1"]})`}
        />
        <image
          href="/case-studies/tracemark/cover/laptop.webp"
          x="636"
          y="425"
          width="237"
          height="98"
          preserveAspectRatio="xMidYMid slice"
          clipPath={`url(#${id["photo-2"]})`}
        />

        {/* the markup on top */}
        <g fill="none" strokeLinecap="round" strokeLinejoin="round">
          <rect
            x="373.5"
            y="354.5"
            width="97"
            height="35"
            rx="6"
            stroke="#dd514c"
            strokeWidth="3"
          />
          <path
            d="M764 244 L765 262 Q764 280 744 280.5 L653 284 M669 265.5 L651 284 L670 298"
            stroke="#4291db"
            strokeWidth="5.5"
          />
          <path
            d="M834 432 L856 447.5 L893 406.5"
            stroke="#4bbe3a"
            strokeWidth="5.5"
          />
        </g>
        <g
          style={{ fontFamily: caveatBrush.style.fontFamily }}
          textAnchor="middle"
        >
          <text
            x="769"
            y="232"
            fontSize="34"
            fill="#4291db"
            textLength="112"
            transform="rotate(-8 769 221)"
          >
            I like this!
          </text>
          <text
            x="556"
            y="380"
            fontSize="27"
            fill="#dd514c"
            textLength="146"
            transform="rotate(-4 556 370)"
          >
            make it bigger?
          </text>
        </g>

        {/* the Tracemark toolbar, pinned to the window's right edge */}
        <rect
          x="1022"
          y="193"
          width="25"
          height="352"
          rx="12.5"
          fill="#ffffff"
          stroke="#e7e7e7"
        />
        <GripHorizontal
          x={TOOLBAR_X - 4.5}
          y={199.5}
          width={9}
          height={9}
          color="#71717a"
          strokeWidth={2.4}
        />
        <circle cx={TOOLBAR_X} cy="221.5" r="6.5" fill={`url(#${id.swatch})`} />
        <circle cx={TOOLBAR_X + 0.6} cy="222.2" r="5" fill="#ff1a1a" />
        <rect
          x={TOOLBAR_X - 10}
          y="284"
          width="20"
          height="20"
          rx="5"
          fill="#f2f2f2"
        />
        {TOOLBAR_DIVIDERS.map((y) => (
          <line
            key={y}
            x1={TOOLBAR_X - 7}
            x2={TOOLBAR_X + 7}
            y1={y}
            y2={y}
            stroke="#e4e4e7"
          />
        ))}
        {TOOLS.map(({ icon: Icon, y, color }) => (
          <Icon
            key={y}
            x={TOOLBAR_X - 4.5}
            y={y - 4.5}
            width={9}
            height={9}
            color={color ?? "#1a1a1a"}
            strokeWidth={2.2}
          />
        ))}
      </g>
    </svg>
  );
}
