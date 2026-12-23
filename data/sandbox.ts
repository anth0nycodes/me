export interface Artifact {
  slug: string;
  title: string;
  // one line: what it is, and what to do with it
  description: string;
  // what it's made of or made with
  medium: string;
  year: number;
}

/**
 * The sandbox's artifacts, in the order the strip shows them; the first one opens at
 * /sandbox, and each has its own link at /sandbox/<slug>.
 *
 * These are placeholders. To add one:
 * 1. add its entry here
 * 2. add its component to components/sandbox/artifacts and list it in the index there
 *    (TypeScript points it out if it's missing). It fills the stage and brings its own background
 * 3. save a square still, 256px or larger, to public/sandbox/<slug>.webp for the strip
 */
export const ARTIFACTS = [
  {
    slug: "pixel-pond",
    title: "Pixel Pond",
    description:
      "Still water, made of squares. Sweep across it, or press to drop a stone.",
    medium: "Canvas",
    year: 2026,
  },
  {
    slug: "heavy-breathing",
    title: "Heavy Breathing",
    description: "Breathe in, breathe out. Press and hold to hold your breath.",
    medium: "Variable type",
    year: 2026,
  },
  {
    slug: "acoustic-guitar",
    title: "Acoustic Guitar",
    description:
      "An acoustic in standard tuning. Pick a string, drag to strum, or knock on the wood.",
    medium: "Blender, Canvas",
    year: 2026,
  },
  {
    slug: "one-flower",
    title: "One Flower",
    description: "A whole life on one slider. Drag through time, or back.",
    medium: "WebGL",
    year: 2026,
  },
  {
    slug: "breakout",
    title: "Breakout",
    description: "They'd like to leave. Click to drop in some more.",
    medium: "Canvas",
    year: 2026,
  },
] as const satisfies readonly Artifact[];

export type ArtifactSlug = (typeof ARTIFACTS)[number]["slug"];
