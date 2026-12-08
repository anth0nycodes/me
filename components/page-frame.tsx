/**
 * The page's backdrop from lg up: a centered sheet in the page color on a slightly darker field.
 * Fixed behind everything, so it stays put while the content scrolls over it. Soft fades at the top
 * and bottom of the sheet (`edge-fade` in globals.css) let the content slip under its edges rather
 * than being cut off.
 * Decorative only, so it's hidden from assistive tech. Below lg there's no frame.
 */
export function PageFrame() {
  return (
    <div aria-hidden="true" className="pointer-events-none hidden lg:block">
      <div className="fixed inset-0 -z-10 bg-(--field)">
        <div className="bg-background mx-auto h-full max-w-(--sheet-max)" />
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
