/*
 * Where the guitar's parts are, in the same inches as acoustic-guitar.tsx, with the outlines from
 * scripts/render-guitar.py that the picture was rendered from.
 */
type Point = readonly [x: number, y: number];

export type GuitarPart =
  "top" | "edge" | "bridge" | "pickguard" | "neck" | "hole";

/** Somewhere on the guitar that can be knocked on. */
export interface GuitarSpot {
  part: GuitarPart;
  x: number;
  y: number;
  // how far in from the rim it is
  inset: number;
}

const HOLE_RADIUS = 1.95;
const BOARD_X = 2.2;
const BOARD_HALF = 1.38;
// how wide the hard rim is: the binding, and the top where it's glued down to the sides
const RIM = 0.45;

// half the outline: it's mirrored across the strings
const BODY = mirrored([
  [5.75, 0],
  [5.65, 1.8],
  [5.2, 3.6],
  [4.2, 4.95],
  [2.7, 5.6],
  [1, 5.42],
  [-0.5, 4.98],
  [-1.8, 4.8],
  [-3.2, 5.03],
  [-5, 5.88],
  [-7, 6.92],
  [-9, 7.45],
  [-10.8, 7.2],
  [-12.4, 6.1],
  [-13.5, 4.4],
  [-14.1, 2.3],
  [-14.25, 0],
]);
const BRIDGE = mirrored([
  [-5.18, 0],
  [-5.18, 1.7],
  [-5.22, 2.6],
  [-5.4, 3.25],
  [-5.8, 3.42],
  [-6.25, 3.3],
  [-6.5, 2.7],
  [-6.72, 1.7],
  [-6.9, 0.8],
  [-6.95, 0],
]);
const PICKGUARD: Point[] = [
  [1.32, 2.12],
  [0.51, 2.45],
  [-0.36, 2.47],
  [-1.17, 2.21],
  [-1.67, 1.86],
  [-3.1, 1.75],
  [-4.3, 1.95],
  [-4.95, 2.7],
  [-4.7, 3.65],
  [-3.6, 4.1],
  [-2.2, 3.95],
  [-0.8, 3.6],
  [0.5, 3.05],
  [1.25, 2.5],
];

function mirrored(half: Point[]): Point[] {
  const back = half.slice(1, -1).reverse();
  return [...half, ...back.map(([x, y]): Point => [x, -y])];
}

function isInside(outline: Point[], x: number, y: number) {
  let inside = false;
  outline.forEach(([ax, ay], index) => {
    const [bx, by] = outline.at(index - 1)!;
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) {
      inside = !inside;
    }
  });
  return inside;
}

function distanceTo(outline: Point[], x: number, y: number) {
  return Math.min(
    ...outline.map(([ax, ay], index) => {
      const [bx, by] = outline.at(index - 1)!;
      const [dx, dy] = [bx - ax, by - ay];
      const along = ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy);
      const t = Math.min(1, Math.max(0, along));
      return Math.hypot(x - ax - dx * t, y - ay - dy * t);
    })
  );
}

/** What's under a point, or null off the guitar. */
export function guitarAt(x: number, y: number): GuitarSpot | null {
  const inset = distanceTo(BODY, x, y);
  const spot = (part: GuitarPart) => ({ part, x, y, inset });

  if (x > BOARD_X && Math.abs(y) < BOARD_HALF) return spot("neck");
  if (!isInside(BODY, x, y)) return null;
  if (Math.hypot(x, y) < HOLE_RADIUS) return spot("hole");
  if (isInside(BRIDGE, x, y)) return spot("bridge");
  if (isInside(PICKGUARD, x, y)) return spot("pickguard");
  return spot(inset < RIM ? "edge" : "top");
}
