"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AnimatePresence,
  motion,
  useReducedMotion,
  type Transition,
} from "motion/react";
import { useSound } from "use-sound";
import { AudioToggle } from "@/components/audio-toggle";
import { SOCIAL_LINKS } from "@/components/home/links-section";
import { ThemeToggler } from "@/components/theme-toggler";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import { useHaptics } from "@/hooks/use-haptics";
import { HoverNudge, NUDGE_LINK } from "@/components/ui/hover-nudge";
import { NAV_LINKS } from "@/lib/nav-links";
import { cn } from "@/lib/utils";

// the closed pill's height; its corners stay at half of it when open, so the morph only resizes
const PILL_HEIGHT = 40;
// the open menu's width, less the screen's side margins on narrow phones
const MENU_WIDTH = 352;
const SIDE_MARGIN = 16;
const MORPH: Transition = { type: "spring", duration: 0.4, bounce: 0.1 };

/**
 * The site's navigation below lg, where the sidebar doesn't fit: a pill floating at the top center
 * showing the menu icon and the name of the page you're on. Opening it grows the pill into a panel listing everything the
 * sidebar has (the pages, the contact links, the audio and theme toggles), over a faint scrim.
 * Escape, a click outside, or picking a link closes it.
 *
 * The pill grows by animating its width and height rather than a layout (scale) animation, so its
 * ring and the text inside never stretch. Both run between measured pixel sizes in each direction:
 * an "auto" end would be measured after the menu has mounted (or left), which is already the final
 * size, and the pill would snap. The menu is laid out at its final width from the start, so the
 * growing pill uncovers it rather than reflowing it.
 */
export function PillNav() {
  const pathname = usePathname();
  const reduceMotion = useReducedMotion();
  const { audioEnabled } = useAudioEnabled();
  const { trigger } = useHaptics();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });
  const [open, setOpen] = useState(false);
  // measured when opening, so the menu fits the screen it opens on
  const [menuWidth, setMenuWidth] = useState(MENU_WIDTH);
  const navRef = useRef<HTMLElement>(null);
  const menuId = useId();
  // the page you're on, by the same rules that mark it in the menu
  const currentLabel =
    NAV_LINKS.find(({ isCurrent }) => isCurrent(pathname))?.label ?? "Menu";
  const [buttonBoxRef, buttonSize, buttonRef] =
    useBorderBox<HTMLButtonElement>();
  const [menuRef, menuSize] = useBorderBox<HTMLDivElement>();
  const transition = reduceMotion ? { duration: 0 } : MORPH;
  // until measured (the first render, and the menu's first opening), "auto" stands in
  const closedWidth = buttonSize ? buttonSize.width : "auto";
  const openHeight = menuSize ? PILL_HEIGHT + menuSize.height : "auto";

  function toggle() {
    trigger("light");
    if (!open) {
      setMenuWidth(Math.min(MENU_WIDTH, window.innerWidth - 2 * SIDE_MARGIN));
    }
    setOpen(!open);
  }

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      buttonRef.current?.focus();
    }
    function onPointerDown(event: PointerEvent) {
      if (!navRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open, buttonRef]);

  return (
    <div className="lg:hidden">
      <AnimatePresence>
        {open && (
          <motion.div
            key="scrim"
            aria-hidden="true"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className="fixed inset-0 z-40 bg-black/10 dark:bg-black/40"
          />
        )}
      </AnimatePresence>
      {/* drops in from just above on load, with the page's own entrance */}
      <div className="enter pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center [--enter-y:-0.5rem]">
        <motion.nav
          ref={navRef}
          aria-label="Main"
          initial={false}
          animate={{
            width: open ? menuWidth : closedWidth,
            height: open ? openHeight : PILL_HEIGHT,
          }}
          transition={transition}
          style={{ borderRadius: PILL_HEIGHT / 2 }}
          className="bg-background/90 ring-border pointer-events-auto relative overflow-hidden shadow-[0_10px_30px_-12px_rgb(0_0_0/0.3)] ring-1 backdrop-blur-xl"
        >
          {/* the closed pill is this one button: the menu icon, then the page you're on */}
          <div className="flex h-10 items-center">
            <button
              ref={buttonBoxRef}
              type="button"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls={menuId}
              onClick={toggle}
              className="group text-foreground flex h-10 shrink-0 items-center gap-1.5 pr-4 pl-1.5 text-sm font-medium tracking-[-0.02em] whitespace-nowrap"
            >
              <span className="text-muted-foreground group-hover:text-foreground group-hover:bg-muted relative grid size-7 place-items-center rounded-full transition-colors duration-200">
                {/* two lines that cross into an X while the menu is open. CSS transitions, so a
                    quick second tap turns them back from wherever they are */}
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute h-[1.5px] w-3.5 rounded-full bg-current transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                    open ? "rotate-45" : "-translate-y-[3px]"
                  )}
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute h-[1.5px] w-3.5 rounded-full bg-current transition-transform duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none",
                    open ? "-rotate-45" : "translate-y-[3px]"
                  )}
                />
              </span>
              <span aria-hidden="true">{currentLabel}</span>
            </button>
          </div>
          {/* popLayout takes the closing menu out of the flow at once, so the pill shrinks back
              to the header's own size while the menu fades out inside it */}
          <AnimatePresence initial={false} mode="popLayout">
            {open && (
              <motion.div
                key="menu"
                ref={menuRef}
                id={menuId}
                initial={{ opacity: 0, filter: "blur(4px)" }}
                animate={{
                  opacity: 1,
                  filter: "blur(0px)",
                  transition: {
                    duration: 0.25,
                    delay: reduceMotion ? 0 : 0.06,
                  },
                }}
                exit={{
                  opacity: 0,
                  filter: "blur(4px)",
                  transition: { duration: 0.12 },
                }}
                style={{ width: menuWidth }}
                className="flex flex-col gap-6 px-5 pt-4 pb-4"
              >
                <ul className="flex flex-col gap-1">
                  {NAV_LINKS.map(({ href, label, isCurrent }) => {
                    const current = isCurrent(pathname);
                    return (
                      <li key={href} className="flex">
                        <Link
                          href={href}
                          aria-current={current ? "page" : undefined}
                          onMouseEnter={() => playHoverSFX()}
                          onClick={() => {
                            trigger("light");
                            setOpen(false);
                          }}
                          className={cn(
                            "flex items-center gap-2.5 text-[1.625rem] leading-tight font-medium tracking-[-0.025em] transition-colors",
                            current
                              ? "text-foreground"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {label}
                          {current && (
                            <span
                              aria-hidden="true"
                              className="size-1.5 rounded-full bg-blue-500"
                            />
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
                <ul className="border-separator flex flex-col gap-0.5 border-t pt-4 text-sm">
                  {SOCIAL_LINKS.map(({ label, href, icon: Icon }) => (
                    <li key={href} className="flex">
                      <a
                        href={href}
                        target={
                          href.startsWith("mailto:") ? undefined : "_blank"
                        }
                        rel="noopener noreferrer"
                        onMouseEnter={() => playHoverSFX()}
                        onClick={() => trigger("light")}
                        className={cn(NUDGE_LINK, "flex min-w-0 py-1")}
                      >
                        <HoverNudge className="flex min-w-0 items-center gap-2">
                          <Icon
                            aria-hidden="true"
                            className="size-3.5 shrink-0"
                          />
                          <span className="truncate">{label}</span>
                        </HoverNudge>
                      </a>
                    </li>
                  ))}
                </ul>
                <div className="flex items-center justify-between">
                  <p className="text-muted-foreground text-xs">
                    where you can find me
                  </p>
                  {/* the toggles' padding is pulled into the margin so their icons line up with
                      the text's edge */}
                  <div className="-mr-2 flex items-center gap-1">
                    <AudioToggle />
                    <ThemeToggler wipe={false} />
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.nav>
      </div>
    </div>
  );
}

/**
 * Tracks an element's border-box size as it renders and resizes.
 *
 * @returns A callback ref for the element, its size once measured, and a ref object holding the
 * element itself (for focusing it).
 */
function useBorderBox<T extends HTMLElement>() {
  const [size, setSize] = useState<{ width: number; height: number }>();
  const elementRef = useRef<T | null>(null);
  const ref = useCallback((element: T | null) => {
    elementRef.current = element;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const [box] = entry.borderBoxSize;
      setSize({ width: box.inlineSize, height: box.blockSize });
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      elementRef.current = null;
    };
  }, []);
  return [ref, size, elementRef] as const;
}
