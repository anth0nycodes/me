"use client";

import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import Image from "next/image";
import { useArtifactSound } from "@/components/sandbox/artifact-sound";
import {
  FlowerLife,
  LAST,
  placeOf,
  readout,
  STAGES,
} from "@/components/sandbox/artifacts/one-flower-life";
import { OneFlowerSound } from "@/components/sandbox/artifacts/one-flower-sound";
import { usePrefersReducedMotion } from "@/hooks/use-prefers-reduced-motion";

// where each stage starts along the slider, from 0 to 1
const MARKS = STAGES.map(({ from }) => placeOf(from) / LAST);
// how far an arrow key goes: the slider's own steps are too fine to walk along
const KEY_STEP = 5;

// how far a press has to move sideways to count as a drag, so swiping down the page past the flower
// leaves it be
const DRAG_START = 6;

interface Drag {
  x: number;
  place: number;
  moving: boolean;
}

/**
 * A poppy's whole life, from bare soil to a dry seed head, on one slider. It opens on a bud about to
 * break, and time only moves when someone moves it. Dragging sideways on the flower works too. It's
 * drawn live, at the screen's own density: see one-flower-scene.ts.
 */
export function OneFlower() {
  const [flower] = useState(() => new FlowerLife());
  const [failed, setFailed] = useState(false);
  const place = useSyncExternalStore(
    flower.subscribe,
    flower.getPlace,
    flower.getPlace
  );
  const { name, day } = readout(place);
  const still = usePrefersReducedMotion();
  const sound = useArtifactSound(() => new OneFlowerSound());
  const box = useRef<HTMLDivElement>(null);
  // where a drag on the flower started, on the stage and in time
  const drag = useRef<Drag | null>(null);

  useEffect(() => {
    if (!box.current) return;
    return flower.start(
      box.current,
      still,
      () => setFailed(true),
      (moment, now) => sound.moveTo(moment, now)
    );
  }, [flower, still, sound]);

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (!event.isPrimary || event.button !== 0) return;
    drag.current = {
      x: event.clientX,
      place: flower.getPlace(),
      moving: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const { clientWidth, clientHeight } = event.currentTarget;
    if (event.pointerType === "mouse") {
      const { left, top } = event.currentTarget.getBoundingClientRect();
      flower.look(
        ((event.clientX - left) / clientWidth) * 2 - 1,
        ((event.clientY - top) / clientHeight) * 2 - 1
      );
    }
    if (!drag.current) return;
    const moved = event.clientX - drag.current.x;
    if (Math.abs(moved) > DRAG_START) drag.current.moving = true;
    if (!drag.current.moving) return;
    // the stage's width is a whole life, as it is on the slider
    const share = moved / clientWidth;
    flower.show(drag.current.place + share * LAST);
  }
  function onPointerEnd() {
    drag.current = null;
  }

  if (failed) {
    return (
      <div className="flex size-full flex-col items-center justify-center gap-4 bg-[#dcdfd0] p-6 text-neutral-900">
        <Image
          src="/sandbox/one-flower.webp"
          alt="A red poppy in full bloom"
          width={128}
          height={128}
        />
        <p className="max-w-xs text-center text-sm text-balance">
          This flower is drawn with WebGL 2, which isn&apos;t available in this
          browser.
        </p>
      </div>
    );
  }

  return (
    // the backdrop's own color, until the flower is ready: the same in both themes
    <div className="relative size-full bg-[#dcdfd0] text-white select-none">
      <div
        ref={box}
        role="img"
        aria-label="A red poppy growing in a garden bed in soft morning light"
        className="relative size-full touch-pan-y [&>canvas]:transition-opacity [&>canvas]:duration-500 motion-reduce:[&>canvas]:transition-none"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
        onPointerLeave={() => flower.look(0, 0)}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-4 bottom-12 flex items-baseline justify-between text-shadow-2xs sm:inset-x-6 sm:bottom-14"
      >
        <p className="font-heading text-base leading-none sm:text-lg sm:leading-none">
          {name}
        </p>
        <p className="text-xs leading-none tabular-nums">Day {day}</p>
      </div>
      <Timeline
        place={place}
        text={`Day ${day}, ${name.toLowerCase()}`}
        onChange={flower.show}
      />
    </div>
  );
}

/**
 * The slider: a thin line with a pixel where each stage starts, and a blue pixel to drag. The real
 * range input lies over the drawing, unseen and 44px tall, so it works as any slider does.
 */
function Timeline({
  place,
  text,
  onChange,
}: {
  place: number;
  text: string;
  onChange: (place: number) => void;
}) {
  function onKeyDown(event: KeyboardEvent) {
    const step = {
      ArrowRight: KEY_STEP,
      ArrowUp: KEY_STEP,
      ArrowLeft: -KEY_STEP,
      ArrowDown: -KEY_STEP,
    }[event.key];
    if (!step) return;
    event.preventDefault();
    onChange(place + step);
  }

  return (
    <div
      className="absolute inset-x-3 bottom-1 h-11 sm:inset-x-5 sm:bottom-2"
      style={{ "--along": place / LAST } as CSSProperties}
    >
      {/* the real thumb is 16px wide, so its middle stops 8px short of either end, and the line with it */}
      <input
        type="range"
        aria-label="Time"
        aria-valuetext={text}
        min={0}
        max={LAST}
        step={1}
        value={place}
        onKeyDown={onKeyDown}
        onChange={(event) => onChange(event.target.valueAsNumber)}
        className="peer absolute inset-0 z-1 m-0 size-full cursor-ew-resize touch-pan-y appearance-none opacity-0 [&::-moz-range-thumb]:size-4 [&::-moz-range-thumb]:rounded-none [&::-moz-range-thumb]:border-0 [&::-webkit-slider-thumb]:h-11 [&::-webkit-slider-thumb]:w-4 [&::-webkit-slider-thumb]:appearance-none"
      />
      <div className="absolute inset-x-2 top-1/2 h-px bg-white/45">
        <div className="absolute inset-0 origin-left scale-x-(--along) bg-white transition-transform duration-75 ease-linear motion-reduce:transition-none" />
        {MARKS.map((mark) => (
          <span
            key={mark}
            className="absolute top-1/2 size-[3px] -translate-1/2 bg-white"
            style={{ left: `${mark * 100}%` }}
          />
        ))}
      </div>
      <div className="pointer-events-none absolute inset-x-2 top-1/2 peer-focus-visible:[&>span]:outline-2 peer-active:[&>span]:transition-none">
        <span className="absolute left-[calc(var(--along)*100%)] size-3.5 -translate-1/2 bg-blue-500 outline-offset-3 outline-white transition-[left] duration-75 ease-linear motion-reduce:transition-none" />
      </div>
    </div>
  );
}
