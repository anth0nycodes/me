import type { ComponentType, ReactNode } from "react";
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
import { bricolage, manrope, useSvgIds } from "./shared";

// the toolbar down the right edge of the mock browser: each tool's icon, where its center sits (in
// the art's coordinates) and its shortcut, top to bottom. Dividers sit between the groups
const TOOLS: {
  icon: ComponentType<LucideProps>;
  y: number;
  shortcut?: string;
  color?: string;
}[] = [
  { icon: Hand, y: 250, shortcut: "I" },
  { icon: MousePointer2, y: 272, shortcut: "V" },
  { icon: Pencil, y: 294, shortcut: "P" },
  { icon: Highlighter, y: 317, shortcut: "H" },
  { icon: Eraser, y: 339, shortcut: "E" },
  { icon: Type, y: 362, shortcut: "T" },
  { icon: Square, y: 385, shortcut: "F" },
  { icon: Slash, y: 408, shortcut: "L" },
  { icon: Copy, y: 435, shortcut: "⌘C" },
  { icon: ArrowDownToLine, y: 458 },
  { icon: Trash2, y: 481, color: "#dd514c" },
  { icon: Sun, y: 503 },
  { icon: X, y: 530 },
];
const TOOLBAR_DIVIDERS = [236, 421, 517];

// where things sit in the scene, for art that draws on top of it or points at it
export const TOOLBAR_X = 1034.5;
export const SWATCH_Y = 221.5;
export const TOOL_Y = {
  pencil: 294,
  highlighter: 317,
  text: 362,
  rectangle: 385,
} as const;
// the gray tile behind the active tool is 20 units square, centered on the tool
export const TOOL_TILE_SIZE = 20;

/**
 * The Tracemark scene's mock portfolio: a browser window at miachen.design with Mia's page inside
 * it and the Tracemark toolbar on its right edge. Drawn at the case study hero's 1400×560
 * coordinates, the window running off the bottom. The cover and the hero's animation both draw
 * their markup on top of it, and each brings its own active-tool tile and color swatch dot so the
 * animation can move them.
 *
 * @param highlight - Markup that goes under the page's text, like a highlighter stroke.
 * @param children - The markup, drawn over the page and under the toolbar.
 * @param activeTile - The gray tile behind the active tool.
 * @param swatchDot - The current color, drawn inside the swatch ring.
 */
export function TracemarkPage({
  highlight,
  children,
  activeTile,
  swatchDot,
}: {
  highlight?: ReactNode;
  children?: ReactNode;
  activeTile: ReactNode;
  swatchDot: ReactNode;
}) {
  const id = useSvgIds("tracemark-page", [
    "shadow",
    "photo-1",
    "photo-2",
    "swatch",
  ]);

  return (
    <g>
      <defs>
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
        {highlight}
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

      {children}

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
      <circle
        cx={TOOLBAR_X}
        cy={SWATCH_Y}
        r="6.5"
        fill={`url(#${id.swatch})`}
      />
      {swatchDot}
      {activeTile}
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
      {/* each tool's shortcut, small at its lower right; the two-key one sits under the icon */}
      <g
        fill="#71717a"
        fontSize="3.4"
        fontWeight="500"
        style={{ fontFamily: manrope.style.fontFamily }}
      >
        {TOOLS.map(({ y, shortcut }) =>
          shortcut ? (
            <text
              key={y}
              x={TOOLBAR_X + (shortcut.length > 1 ? 4.5 : 6)}
              y={y + (shortcut.length > 1 ? 8.5 : 6)}
              textAnchor={shortcut.length > 1 ? "middle" : "start"}
            >
              {shortcut}
            </text>
          ) : null
        )}
      </g>
    </g>
  );
}

// the markup's shapes, shared so the cover and the animation draw the same marks
export const MARKUP = {
  highlight: { x: 467, y: 267, width: 171, height: 27, fill: "#ffe764" },
  // one stroke: the shaft down and across to the tip, then up one barb, back, and down the other
  arrow:
    "M764 244 L765 262 Q764 280 744 280.5 L651 284 L669 265.5 L651 284 L670 298",
  check: "M834 432 L856 447.5 L893 406.5",
  box: { x: 373.5, y: 354.5, width: 97, height: 35 },
  blue: "#4291db",
  red: "#dd514c",
  green: "#4bbe3a",
  // the two notes, typed with the text tool in Arial: where each line starts (its left end, on
  // the baseline), its size and its words
  like: { x: 712, y: 236, fontSize: 22, text: "I like this!" },
  bigger: { x: 484, y: 378, fontSize: 17, text: "make it bigger?" },
  font: "Arial, Helvetica, sans-serif",
} as const;
