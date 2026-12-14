/**
 * The page's frame from lg up: soft fades at the top and bottom of the centered sheet (`edge-fade`
 * in globals.css), fixed so they stay put while the content scrolls, letting it slip under the
 * edges rather than being cut off. The sheet itself is the page color edge to edge.
 * Decorative only, so it's hidden from assistive tech. Below lg there's no frame.
 */
export function PageFrame() {
  return (
    <div aria-hidden="true" className="pointer-events-none hidden lg:block">
      <div className="fixed inset-x-0 top-0 z-30">
        <div className="edge-fade mx-auto h-20 max-w-(--sheet-max) [--fade-to:bottom]" />
      </div>
      <div className="fixed inset-x-0 bottom-0 z-30">
        <div className="edge-fade mx-auto h-20 max-w-(--sheet-max) [--fade-to:top]" />
      </div>
    </div>
  );
}
