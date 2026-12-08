"use client";

import Image from "next/image";
import Link from "next/link";
import { useSound } from "use-sound";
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
  // the 16:9 cover art fills the card; without one, the hero image is fitted whole on its own
  // background
  const cover = metadata.cover;
  const art = cover ?? hero?.src ?? metadata.image;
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
          "ring-border relative aspect-video overflow-hidden ring-1",
          viewCursor.active && "cursor-none"
        )}
        style={{ background: hero?.background }}
      >
        {art && (
          // decorative here: the title and the caption name the case study
          <Image
            src={art}
            alt=""
            fill
            sizes={COVER_SIZES}
            loading={eager ? "eager" : "lazy"}
            className={cn(
              "transition-transform duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] group-hover:scale-[1.015] motion-reduce:transition-none",
              cover ? "object-cover" : "object-contain"
            )}
          />
        )}
        {/* from sm up, the caption sits on the art along its bottom: name and role on the left,
            year and tagline on the right. The art leaves that strip quiet, and a faint shade keeps
            the white text legible on any art */}
        <div className="absolute inset-x-0 bottom-0 hidden items-end justify-between gap-6 bg-linear-to-t from-black/25 to-transparent px-5 pt-10 pb-4 text-sm leading-snug text-white sm:flex">
          <div className="flex min-w-0 flex-col">
            <span className="truncate">{name}</span>
            {metadata.role && (
              <span className="truncate text-white/70">{metadata.role}</span>
            )}
          </div>
          <div className="flex max-w-[60%] min-w-0 flex-col text-right">
            {year && <span className="tabular-nums">{year}</span>}
            {metadata.tagline && (
              <span className="truncate text-white/70">{metadata.tagline}</span>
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
