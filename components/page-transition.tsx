import { ViewTransition, type ReactNode } from "react";

/**
 * Wraps a page so that on navigation it leaves with the `page-exit` view transition in
 * globals.css: a quick lift and fade. Arriving takes no view transition of its own, since each
 * page's parts already rise in with `.enter`.
 *
 * Goes in each page.tsx, since a layout stays mounted across the pages under it. The route group
 * layouts wrap their whole content in one too, for navigating from one group to the other: React
 * only plays an exit for a ViewTransition with no removed DOM element above it, so one nested
 * inside the layout's markup wouldn't fire.
 */
export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition exit="page-exit" default="none">
      {children}
    </ViewTransition>
  );
}
