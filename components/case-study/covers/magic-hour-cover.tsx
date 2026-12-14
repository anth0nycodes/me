import {
  MagicHourGround,
  MagicHourLaptop,
  MagicHourLogo,
  MagicHourScreenshot,
  screenOf,
  SCREENSHOTS,
} from "./magic-hour-scene";

// the old landing page behind on the left, the new one in front on the right: each lid's outer
// frame and the page on it
const LAPTOPS = [
  { x: 180, y: 169, width: 631, screenshot: SCREENSHOTS.before },
  { x: 496, y: 115, width: 723, screenshot: SCREENSHOTS.after },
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
  return (
    <svg viewBox="0 0 1400 788" className={className} aria-hidden="true">
      <MagicHourGround width={1400} height={788} />

      {/* the hero's own coordinates, scaled about the center line and dropped so the bases end
          116 units above the bottom */}
      <g transform="translate(700 36) scale(1.12) translate(-700 0)">
        <MagicHourLogo />
        {LAPTOPS.map(({ x, y, width, screenshot }) => (
          <MagicHourLaptop key={screenshot} x={x} y={y} width={width}>
            <MagicHourScreenshot
              screen={screenOf(x, y, width)}
              src={screenshot}
            />
          </MagicHourLaptop>
        ))}
      </g>
    </svg>
  );
}
