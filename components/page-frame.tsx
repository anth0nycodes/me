import { cn } from "@/lib/utils";

// where each rule sits on the sheet, from the rails in globals.css
const RULES = [
  "left-0", // the sheet's left edge
  "left-(--rail-l)", // the nav's text
  "left-[calc(var(--rail-w)-var(--rail-gap))]", // the nav's right edge
  "left-(--rail-w)", // the content's left edge
  "right-(--rail-r)", // the content's right edge
  "right-0", // the sheet's right edge
];

/**
 * The page's backdrop from lg up: a centered sheet in the page color on a slightly darker field,
 * with hairline rules running the full height of its edges and the columns' edges. Fixed behind
 * everything, so the rules stay put while the content scrolls over them. Soft fades at the top and
 * bottom of the sheet (`edge-fade` in globals.css) let the rules and the content slip under its
 * edges rather than being cut off.
 * Decorative only, so it's hidden from assistive tech. Below lg there's no frame.
 */
export function PageFrame() {
  return (
    <div aria-hidden="true" className="pointer-events-none hidden lg:block">
      <div className="fixed inset-0 -z-10 bg-(--field)">
        <div className="bg-background relative mx-auto h-full max-w-(--sheet-max)">
          {RULES.map((position) => (
            <div
              key={position}
              className={cn("absolute inset-y-0 w-px bg-(--rule)", position)}
            />
          ))}
        </div>
      </div>
      <div className="fixed inset-x-0 top-0 z-30">
        <div className="edge-fade mx-auto h-20 max-w-(--sheet-max) [--fade-to:bottom]" />
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="edge-fade mx-auto h-20 max-w-(--sheet-max) [--fade-to:top]" />
      </div>
    </div>
  );
}
