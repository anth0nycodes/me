"use client";

import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLenis } from "lenis/react";

// the longest a page change waits for the new route to render before the transition lets go anyway
const SETTLE_TIMEOUT = 3000;

type Direction = "forwards" | "backwards";

// the slice of the Navigation API used here; TypeScript's DOM types don't include it yet
type WithNavigation = Window & {
  navigation?: { currentEntry?: { index: number } | null };
};

/** Where the browser is in its session history, where the Navigation API reports it. */
function historyIndex() {
  return (window as WithNavigation).navigation?.currentEntry?.index;
}

/** The case study pages, which have their own layout: no sidebar, so nothing holds still. */
const isCaseStudy = (pathname: string) =>
  /^\/case-studies\/[^/]+/.test(pathname);

/**
 * Plays page changes as view transitions of the whole page. Into a case study, the old page zooms
 * up into a blur and fades while the case study comes into focus, and the reverse on the way back
 * out (`zoom-blur-out` and `zoom-blur-in` in globals.css). Between two pages that share the
 * sidebar, the old page lifts away fast over the new one rising in with its own entrance, the
 * sidebar holding still (`page-exit`).
 *
 * It runs the transition itself rather than through React's `<ViewTransition>`, which only
 * snapshots the page as a whole when nothing else claims the change: it catches clicks on links to
 * other pages on this site and back/forward through history, starts the transition, and pushes
 * the route inside it, letting the browser take the new snapshot once the new pathname has
 * rendered. Where view transitions aren't supported, navigation is left alone.
 */
export function RouteTransitions() {
  const router = useRouter();
  const pathname = usePathname();
  // the smooth scroll, held still while a clicked-to page comes in (see `run`)
  const lenis = useLenis();
  const lenisRef = useRef(lenis);
  useEffect(() => {
    lenisRef.current = lenis;
  }, [lenis]);
  // resolves the transition waiting on the route currently rendering
  const settle = useRef<(() => void) | null>(null);
  const current = useRef(pathname);
  const index = useRef(0);

  useEffect(() => {
    settle.current?.();
    settle.current = null;
    current.current = pathname;
    index.current = historyIndex() ?? 0;
  }, [pathname]);

  useEffect(() => {
    if (!document.startViewTransition) return;

    const routeRendered = () =>
      new Promise<void>((resolve) => {
        settle.current = resolve;
        setTimeout(resolve, SETTLE_TIMEOUT);
      });

    /**
     * @param fromTop - Whether the new page opens at its top (a clicked link). Scrolling is held
     *   still for the length of the transition, so a glide or a trackpad's momentum still running
     *   from the old page can't carry the new one down from its top.
     */
    const run = (
      to: string,
      direction: Direction,
      update: () => void,
      fromTop: boolean
    ) => {
      // the zoom is for going into a case study and back out. Between two pages with the sidebar
      // the old page just lifts away, the sidebar holding still (data-route-still)
      const types =
        isCaseStudy(current.current) || isCaseStudy(to)
          ? [direction]
          : ["route-within"];
      const smooth = lenisRef.current;
      if (fromTop) smooth?.stop();
      const updateCallback = async () => {
        const rendered = routeRendered();
        update();
        await rendered;
        if (fromTop) {
          smooth?.scrollTo(0, { immediate: true, force: true });
          window.scrollTo(0, 0);
        }
      };
      const transition =
        "ViewTransitionTypeSet" in window
          ? document.startViewTransition({ update: updateCallback, types })
          : document.startViewTransition(updateCallback);
      if (fromTop) {
        transition.finished.finally(() => smooth?.start());
      }
    };

    const onClick = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link = (event.target as Element | null)?.closest?.("a");
      if (
        !link ||
        (link.target && link.target !== "_self") ||
        link.hasAttribute("download")
      ) {
        return;
      }
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin || url.pathname === location.pathname)
        return;
      event.preventDefault();
      // a link back up the site (the case study's Back) plays the reverse
      const direction: Direction =
        link.dataset.routeDirection === "backwards" ? "backwards" : "forwards";
      run(
        url.pathname,
        direction,
        () => router.push(url.pathname + url.search + url.hash),
        !url.hash
      );
    };

    // back and forward through history: hold the browser's popstate back from Next until the
    // transition has its old snapshot, then hand it on inside the transition
    let replaying = false;
    const onPopState = (event: PopStateEvent) => {
      if (replaying || location.pathname === current.current) return;
      event.stopImmediatePropagation();
      const at = historyIndex();
      const direction: Direction =
        at !== undefined && at < index.current ? "backwards" : "forwards";
      run(
        location.pathname,
        direction,
        () => {
          replaying = true;
          window.dispatchEvent(
            new PopStateEvent("popstate", { state: event.state })
          );
          replaying = false;
        },
        false
      );
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState, true);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState, true);
    };
  }, [router]);

  return null;
}
