"use client";

import Image from "next/image";
import Link from "next/link";
import { useSound } from "use-sound";
import { CASE_STUDY_LIVE_ART } from "@/components/case-study/live-art";
import { ScrollReveal } from "@/components/case-study/scroll-reveal";
import { useViewCursor } from "@/components/case-study/view-cursor";
import { useAudioEnabled } from "@/context/use-audio-enabled";
import type { BasePost } from "@/data/mdx";
import { useHaptics } from "@/hooks/use-haptics";
import { cn } from "@/lib/utils";

// the art spans the content column: the full width on phones, from lg up the viewport less the
// sidebar's rail (on Work the cards overhang the content's edges a little), never more than the sheet allows
const COVER_SIZES =
  "(max-width: 1023px) 100vw, min(calc(100vw - 20rem), 70rem)";

/**
 * The case studies as one column of wide, square-cornered cards, newest first. Each is its cover
 * art (exported from ./covers) with a short caption, live text over it: name and role, year
 * and tagline. Cards below the fold ease up into
 * place as they scroll in. Used on Work and on /case-studies.
 */
export function CaseStudyCards({ posts }: { posts: BasePost[] }) {
  const { trigger } = useHaptics();
  const { audioEnabled } = useAudioEnabled();
  const [playHoverSFX] = useSound("/audio/hover-tick.wav", {
    volume: 0.125,
    soundEnabled: audioEnabled,
  });

  // the tick first, so nothing in the haptics fallback can hold it up
  function handleMouseEnter() {
    playHoverSFX();
    trigger("light");
  }

  return (
    <>
      <ul data-case-study-list className="flex flex-col gap-10 lg:gap-14">
        {/* only the first card is above the fold, and usually the page's LCP */}
        {posts.map((post, index) => (
          <li key={post.slug}>
            <CaseStudyCard
              post={post}
              eager={index === 0}
              onMouseEnter={handleMouseEnter}
            />
          </li>
        ))}
      </ul>
      <ScrollReveal selector="[data-case-study-list] > li" />
    </>
  );
}

function CaseStudyCard({
  post,
  eager,
  onMouseEnter,
}: {
  post: BasePost;
  eager: boolean;
  onMouseEnter: () => void;
}) {
  const { slug, metadata } = post;
  const { hero } = metadata;
  const viewCursor = useViewCursor();
  // the card is 4:3 on phones and 16:9 from sm up. Live art fits itself to the taller phone box;
  // the 16:9 cover art covers it, trimmed at the sides on phones; without either, the hero image is
  // fitted whole on its own background
  const cover = metadata.cover;
  const art = cover ?? hero?.src ?? metadata.image;
  // animated art plays in place of the still; on a light ground the caption goes dark
  const live = CASE_STUDY_LIVE_ART[slug];
  const LiveArt = live?.Art;
  const lightGround = live?.ground === "light";
  // the year the work wrapped up: the last one in the timeline
  const year = metadata.timeline?.match(/\d{4}/g)?.at(-1);
  const name = metadata.name ?? metadata.title;

  return (
    <Link
      href={`/case-studies/${slug}`}
      onMouseEnter={onMouseEnter}
      className="group flex flex-col gap-3 outline-none focus-visible:ring-2 focus-visible:ring-(--focus-ring) focus-visible:ring-offset-4 focus-visible:ring-offset-(--background)"
    >
      <h2 className="sr-only">{metadata.title}</h2>
      {viewCursor.pill}
      {/* over the art, a "View case study" pill takes the mouse cursor's place */}
      <div
        {...viewCursor.handlers}
        className={cn(
          "ring-border relative aspect-[4/3] overflow-hidden ring-1 sm:aspect-video",
          viewCursor.active && "cursor-none"
        )}
        style={{ background: hero?.background }}
      >
        {LiveArt ? (
          // decorative here too
          <div className="absolute inset-0">
            <LiveArt variant="card" />
          </div>
        ) : (
          art && (
            // decorative here: the title and the caption name the case study
            <Image
              src={art}
              alt=""
              fill
              sizes={COVER_SIZES}
              loading={eager ? "eager" : "lazy"}
              className={cover ? "object-cover" : "object-contain"}
            />
          )
        )}
        {/* from sm up, the caption sits on the art along its bottom: name and role on the left,
            year and tagline on the right. The art leaves that strip quiet, and a faint shade keeps
            the text legible: white on a dark shade, or dark on a light one over light live art */}
        <div
          className={cn(
            "absolute inset-x-0 bottom-0 hidden items-end justify-between gap-6 bg-linear-to-t px-5 pt-10 pb-4 text-sm leading-snug sm:flex",
            lightGround
              ? "from-white/80 to-[rgb(255_255_255/0)] text-neutral-900"
              : "from-black/25 to-transparent text-white"
          )}
        >
          <div className="flex min-w-0 flex-col">
            <span className="truncate">{name}</span>
            {metadata.role && (
              <span
                className={cn(
                  "truncate",
                  lightGround ? "text-neutral-500" : "text-white/70"
                )}
              >
                {metadata.role}
              </span>
            )}
          </div>
          <div className="flex max-w-[60%] min-w-0 flex-col text-right">
            {year && <span className="tabular-nums">{year}</span>}
            {metadata.tagline && (
              <span
                className={cn(
                  "truncate",
                  lightGround ? "text-neutral-500" : "text-white/70"
                )}
              >
                {metadata.tagline}
              </span>
            )}
          </div>
        </div>
      </div>
      {/* phones: the same caption under the art, where it has room */}
      <div className="flex items-start justify-between gap-4 text-sm leading-snug sm:hidden">
        <div className="flex min-w-0 flex-col">
          <span>{name}</span>
          {metadata.tagline && (
            <span className="text-muted-foreground">{metadata.tagline}</span>
          )}
        </div>
        {year && (
          <span className="text-muted-foreground shrink-0 tabular-nums">
            {year}
          </span>
        )}
      </div>
    </Link>
  );
}
