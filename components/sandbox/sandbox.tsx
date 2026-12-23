"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import {
  AnimatePresence,
  motion,
  type Transition,
  type Variants,
} from "motion/react";
import { ArtifactStrip } from "@/components/sandbox/artifact-strip";
import { ARTIFACT_COMPONENTS } from "@/components/sandbox/artifacts";
import { ARTIFACTS, type Artifact } from "@/data/sandbox";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

const PANEL_ID = "sandbox-artifact";
const SLIDE: Transition = { duration: 0.5, ease: [0.32, 0.72, 0, 1] };

// the next artifact slides in over the current one, which gives way at a quarter of the speed
const slideVariants: Variants = {
  enter: (direction: number) => ({ x: `${direction * 100}%`, zIndex: 1 }),
  center: { x: "0%", zIndex: 1 },
  exit: (direction: number) => ({ x: `${direction * -25}%`, zIndex: 0 }),
};

const fadeVariants: Variants = {
  enter: { opacity: 0 },
  center: { opacity: 1 },
  exit: { opacity: 0 },
};

/** The artifact a path points at: the first one for /sandbox itself. */
function indexOf(pathname: string) {
  const slug = pathname.split("/")[2];
  return Math.max(
    0,
    ARTIFACTS.findIndex((artifact) => artifact.slug === slug)
  );
}

/**
 * The sandbox: one artifact at a time, read top to bottom as what it is, then the artifact
 * itself on a wide stage, and a strip of the others under it. The stage keeps its shape at any
 * window size or zoom: 16:9 from lg up, like the cards on Work. All three line up with the
 * sidebar's links at the top, and in a short window they narrow together so the strip stays in
 * view.
 *
 * The URL says which artifact is showing. Picking one swaps the URL in place, with no page load
 * and nothing added to the history, so Back still leaves the sandbox. The left and right arrow
 * keys step through from anywhere on the page, except inside an artifact, which may use them.
 */
export function Sandbox() {
  const index = indexOf(usePathname());
  const reduceMotion = usePrefersReducedMotion();
  // which way the last move went, so the stage slides the same way along the strip
  const [shown, setShown] = useState({ index, direction: 1 });
  if (shown.index !== index) {
    setShown({ index, direction: index > shown.index ? 1 : -1 });
  }
  const { direction } = shown;
  const artifact = ARTIFACTS[index];
  const ArtifactComponent = ARTIFACT_COMPONENTS[artifact.slug];

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) {
        return;
      }
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest("[data-stage], input, textarea, select")) return;
      event.preventDefault();
      // from the URL rather than the last render, so quick presses in a row all count
      select(
        indexOf(window.location.pathname) + (event.key === "ArrowLeft" ? -1 : 1)
      );
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    // the negative margin takes back the page's bottom padding: the strip is the end of the page.
    // The width cap is the stage's height, once everything around it (26.25rem) has its room, as
    // 16:9, less the 12px it overhangs the text by on either side
    <section className="flex flex-col gap-6 pt-10 lg:-mb-32 lg:max-w-[calc(max(24rem,100dvh-26.25rem)*16/9-1.5rem)] lg:pt-40 lg:pb-10">
      <header className="flex flex-col gap-4">
        <p className="text-muted-foreground enter w-max text-xs [--enter-index:1]">
          Sandbox
        </p>
        {/* everything shares one grid cell, so the outgoing text never pushes the stage down */}
        <div className="enter grid [--enter-index:2]">
          {/* every artifact's text, unseen, keeps room for the tallest at any width */}
          {ARTIFACTS.map((item) => (
            <div
              key={item.slug}
              aria-hidden="true"
              className="invisible [grid-area:1/1]"
            >
              <ArtifactInfo artifact={item} heading="p" />
            </div>
          ))}
          <AnimatePresence initial={false}>
            <motion.div
              key={artifact.slug}
              initial={{ opacity: 0, y: reduceMotion ? 0 : 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1] }}
              className="[grid-area:1/1]"
            >
              <ArtifactInfo artifact={artifact} heading="h1" />
            </motion.div>
          </AnimatePresence>
        </div>
      </header>
      {/* from lg up the stage and strip overhang the text by 12px, as the cards on Work do */}
      <div
        id={PANEL_ID}
        role="tabpanel"
        aria-label={artifact.title}
        data-stage
        className="bg-muted ring-border enter relative isolate aspect-square overflow-hidden ring-1 [--enter-index:3] sm:aspect-[4/3] lg:-mx-3 lg:aspect-video"
      >
        <AnimatePresence initial={false} custom={direction}>
          <motion.div
            key={artifact.slug}
            custom={direction}
            variants={reduceMotion ? fadeVariants : slideVariants}
            initial="enter"
            animate="center"
            exit="exit"
            transition={reduceMotion ? { duration: 0.2 } : SLIDE}
            className="absolute inset-0"
          >
            <ArtifactComponent />
          </motion.div>
        </AnimatePresence>
      </div>
      <ArtifactStrip index={index} onSelect={select} panelId={PANEL_ID} />
    </section>
  );
}

/** An artifact's title, what it's made of, and its one-line description. */
function ArtifactInfo({
  artifact,
  heading: Heading,
}: {
  artifact: Artifact;
  heading: "h1" | "p";
}) {
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-6">
        <Heading className="font-heading text-[1.625rem] leading-[1.2] font-medium sm:text-[1.875rem]">
          {artifact.title}
        </Heading>
        <p className="text-muted-foreground shrink-0 text-xs tabular-nums">
          {artifact.medium}, {artifact.year}
        </p>
      </div>
      <p className="max-w-[34rem] text-sm text-pretty">
        {artifact.description}
      </p>
    </div>
  );
}

/** Shows the artifact at an index, by way of the URL. Past either end, nothing happens. */
function select(index: number) {
  const artifact = ARTIFACTS[index];
  if (!artifact || index === indexOf(window.location.pathname)) return;
  window.history.replaceState(null, "", `/sandbox/${artifact.slug}`);
}
