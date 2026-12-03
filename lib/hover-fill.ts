/**
 * The sidebar's hover state: a muted fill that grows from the left edge to the full width, and
 * shrinks back toward the left when the pointer leaves. A single-color gradient is drawn as the
 * background so its size can animate (background-color can't grow), and the negative margin with
 * matching padding lets the fill overhang the text while the label stays on the column's edge.
 */
export const HOVER_FILL =
  "-mx-2 rounded-md bg-linear-to-r from-muted to-muted bg-size-[0%_100%] bg-left bg-no-repeat px-2 transition-[background-size,color] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-size-[100%_100%] focus-visible:bg-size-[100%_100%] motion-reduce:transition-none";
