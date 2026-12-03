import { useId } from "react";
import { Bricolage_Grotesque, Caveat_Brush, Manrope } from "next/font/google";

// the faces the covers' art was made in. Tracemark's brand pairs Bricolage Grotesque (headings and
// the wordmark) with Manrope (body); its markup notes are handwritten in Caveat Brush. Only the
// covers use them, so they load with the cards rather than on every page
export const manrope = Manrope({ subsets: ["latin"], weight: ["500", "600"] });
export const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  weight: ["700"],
});
export const caveatBrush = Caveat_Brush({ subsets: ["latin"], weight: "400" });

/**
 * Ids for a cover's gradients, clip paths and filters, unique per render so two copies of a cover
 * on one page don't point at each other's definitions.
 *
 * @param prefix - Names the cover, for readable ids.
 * @param names - The definitions the cover needs.
 * @returns Each name mapped to its id.
 */
export function useSvgIds<Name extends string>(
  prefix: string,
  names: readonly Name[]
) {
  // useId's output can hold characters that need escaping inside url(#…), so keep it to safe ones
  const base = `${prefix}-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  return Object.fromEntries(
    names.map((name) => [name, `${base}-${name}`])
  ) as Record<Name, string>;
}
