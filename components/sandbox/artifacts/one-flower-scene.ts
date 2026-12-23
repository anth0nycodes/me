import {
  clamp,
  CURVE_POINTS,
  CURVE_ROWS,
  ground,
  grow,
  lerp,
  noise,
  random,
  SOIL_RADIUS,
} from "@/components/sandbox/artifacts/one-flower-growth";
import {
  bladeShader,
  crumbShader,
  hairShader,
  sheetShader,
  type Shader,
  type SheetName,
} from "@/components/sandbox/artifacts/one-flower-shaders";

/*
 * Draws the poppy with WebGL. All of it is real geometry, worked out afresh for each picture at
 * whatever size and density the canvas has, so there's nothing in it to blur.
 */

type Vec3 = [number, number, number];
type Value = number | readonly number[];
type Values = Record<string, unknown>;

/** Where the scene is looked at from, in radians off its usual spot. */
export interface View {
  yaw: number;
  pitch: number;
}

// the camera: how much of the scene its view is tall, how far down that the front edge of the soil
// sits, how far above level it looks from, and how far off it is
const VIEW_HEIGHT = 4.25;
const SOIL_LINE = 0.82;
const ELEVATION = (5 * Math.PI) / 180;
const DISTANCE = 17;
const AIM =
  (-SOIL_RADIUS * Math.sin(ELEVATION) + (SOIL_LINE - 0.5) * VIEW_HEIGHT) /
  Math.cos(ELEVATION);
// matches KEY_WAY in the shaders
const KEY_WAY: Vec3 = [-0.6377, 0.4251, 0.6424];

const STAMENS = 260;
const STEM_HAIRS = 1300;
const SEPAL_HAIRS = 760;
const LEAF_HAIRS = 150;

// ---- matrices, column by column

function multiply(a: number[], b: number[]) {
  const out = new Array<number>(16).fill(0);
  for (let c = 0; c < 4; c++) {
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 4; k++) out[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
    }
  }
  return out;
}

/** The camera, and where it stands. Zooming in keeps the front edge of the soil where it is. */
function camera(aspect: number, zoom: number, view: View) {
  const pitch = ELEVATION + view.pitch;
  const [sinYaw, cosYaw] = [Math.sin(view.yaw), Math.cos(view.yaw)];
  const [sin, cos] = [Math.sin(pitch), Math.cos(pitch)];
  const right: Vec3 = [cosYaw, sinYaw, 0];
  const back: Vec3 = [sinYaw * cos, -cosYaw * cos, sin];
  const up: Vec3 = [-sinYaw * sin, cosYaw * sin, cos];
  const eye: Vec3 = [
    back[0] * DISTANCE,
    back[1] * DISTANCE,
    back[2] * DISTANCE + AIM,
  ];
  const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const place = [
    right[0], up[0], back[0], 0,
    right[1], up[1], back[1], 0,
    right[2], up[2], back[2], 0,
    -dot(right, eye), -dot(up, eye), -dot(back, eye), 1,
  ]; // prettier-ignore
  const near = 9;
  const far = 150;
  const focal = (2 * DISTANCE) / VIEW_HEIGHT;
  const line = 1 - 2 * SOIL_LINE;
  const lens = [
    (focal * zoom) / aspect, 0, 0, 0,
    0, focal * zoom, 0, 0,
    0, -line * (1 - zoom), (near + far) / (near - far), -1,
    0, 0, (2 * near * far) / (near - far), 0,
  ]; // prettier-ignore
  return { matrix: multiply(lens, place), eye, focal: focal * zoom };
}

// what the lights have to take in, as balls: the soil around the plant, and the flower at its height
const STAGE: [x: number, y: number, z: number, r: number][] = [
  [0, 0, 0.05, 2],
  [0, -0.35, 2, 1.35],
];

/** A light's view, just big enough for these balls to fit in. */
function lightView(way: Vec3, balls: typeof STAGE) {
  // prettier-ignore
  const flat = Math.hypot(way[0], way[1]);
  const right: Vec3 = flat > 0.01 ? [-way[1] / flat, way[0] / flat, 0] : [1, 0, 0]; // prettier-ignore
  const up: Vec3 = [
    way[1] * right[2] - way[2] * right[1],
    way[2] * right[0] - way[0] * right[2],
    way[0] * right[1] - way[1] * right[0],
  ];
  const axes = [right, up, [-way[0], -way[1], -way[2]] as Vec3];
  const middle: number[] = [];
  const half: number[] = [];
  axes.forEach((axis) => {
    let low = Infinity;
    let high = -Infinity;
    balls.forEach(([x, y, z, r]) => {
      const at = axis[0] * x + axis[1] * y + axis[2] * z;
      low = Math.min(low, at - r);
      high = Math.max(high, at + r);
    });
    middle.push((low + high) / 2);
    half.push((high - low) / 2);
  });
  half[0] = half[1] = Math.max(half[0], half[1]) * 1.03;
  // deep enough to take in what's behind them too
  half[2] = half[2] * 2 + 0.5;
  const matrix = [
    ...[0, 1, 2].flatMap((c) => [...axes.map((a, i) => a[c] / half[i]), 0]),
    ...middle.map((m, i) => -m / half[i]), 1,
  ]; // prettier-ignore
  return { matrix, span: [half[0] * 2, half[2] * 2] };
}

// ---- shapes

interface Shape {
  points: Float32Array;
  indices: Uint32Array;
  // numbers per point
  size: number;
}

/** A sheet of points, from 0 to 1 both ways. */
function sheet(columns: number, rows: number): Shape {
  const points = new Float32Array((columns + 1) * (rows + 1) * 2);
  const indices = new Uint32Array(columns * rows * 6);
  let p = 0;
  let n = 0;
  for (let i = 0; i <= columns; i++) {
    for (let j = 0; j <= rows; j++) {
      points[p++] = i / columns;
      points[p++] = j / rows;
      if (i === columns || j === rows) continue;
      const a = i * (rows + 1) + j;
      const b = a + rows + 1;
      indices.set([a, b, b + 1, a, b + 1, a + 1], n);
      n += 6;
    }
  }
  return { points, indices, size: 2 };
}

/** A ball knocked out of shape, with a few broken faces: a crumb of soil, or less rough, a stone. */
function crumb(detail: number, seed: number, rough = 1): Shape {
  // an icosahedron, each face split in four as many times as asked
  const g = (1 + Math.sqrt(5)) / 2;
  const corners: Vec3[] = [
    [-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g],
    [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1],
  ]; // prettier-ignore
  const unit = (v: Vec3): Vec3 => {
    const size = Math.hypot(...v);
    return [v[0] / size, v[1] / size, v[2] / size];
  };
  const points = corners.map(unit);
  let faces = [
    [0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4],
    [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8],
    [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1],
  ]; // prettier-ignore
  for (let i = 0; i < detail; i++) {
    const halves = new Map<string, number>();
    const half = (a: number, b: number) => {
      const key = a < b ? `${a} ${b}` : `${b} ${a}`;
      let at = halves.get(key);
      if (at === undefined) {
        const [p, q] = [points[a], points[b]];
        at = points.push(unit([p[0] + q[0], p[1] + q[1], p[2] + q[2]])) - 1;
        halves.set(key, at);
      }
      return at;
    };
    faces = faces.flatMap(([a, b, c]) => {
      const [ab, bc, ca] = [half(a, b), half(b, c), half(c, a)];
      return [[a, ab, ca], [b, bc, ab], [c, ca, bc], [ab, bc, ca]]; // prettier-ignore
    });
  }

  const rng = random(seed);
  const k = rng() * 50;
  const cuts = Array.from({ length: 5 }, () => ({
    way: unit([rng() - 0.5, rng() - 0.5, rng() - 0.5]),
    depth: 0.35 + rng() * 0.4,
  }));
  points.forEach((point, i) => {
    let [x, y, z] = point;
    const bulge =
      1 +
      0.8 * rough * noise(x * 1.6 + k, y * 1.6, z * 1.6) +
      0.4 * rough * rough * noise(x * 3.7, y * 3.7 + k, z * 3.7);
    [x, y, z] = [x * bulge, y * bulge, z * bulge];
    cuts.forEach(({ way, depth }) => {
      const over = Math.max(0, x * way[0] + y * way[1] + z * way[2] - depth);
      x -= over * way[0] * 0.92 * rough;
      y -= over * way[1] * 0.92 * rough;
      z -= over * way[2] * 0.92 * rough;
    });
    points[i] = [x, y, z];
  });

  const normals = points.map((): Vec3 => [0, 0, 0]);
  faces.forEach(([a, b, c]) => {
    const [p, q, r] = [points[a], points[b], points[c]];
    const u = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
    const v = [r[0] - p[0], r[1] - p[1], r[2] - p[2]];
    const n = [
      u[1] * v[2] - u[2] * v[1],
      u[2] * v[0] - u[0] * v[2],
      u[0] * v[1] - u[1] * v[0],
    ];
    [a, b, c].forEach((corner) => {
      for (let i = 0; i < 3; i++) normals[corner][i] += n[i];
    });
  });
  return {
    points: new Float32Array(
      points.flatMap((point, i) => [...point, ...unit(normals[i])])
    ),
    indices: new Uint32Array(faces.flat()),
    size: 6,
  };
}

// ---- where the many small things go, the same every time

// where the stones are, and how big
const STONES = [
  [1.5, 0.75, 0.075], [-1.75, 0.95, 0.09], [2.7, -0.5, 0.08], [2.9, -0.35, 0.062], [-2.9, -0.2, 0.07],
  [3.6, 1.7, 0.11], [-3.9, 1.8, 0.1],
]; // prettier-ignore

/** The soil's crumbs in four sizes, smallest last, so the big ones can have more detail; then the stones. */
function scatterCrumbs(count: number): Float32Array[] {
  const rng = random(3);
  const sizes: number[][] = [[], [], [], [], []];
  const add = (
    x: number,
    y: number,
    size: number,
    tone: number,
    lift: number,
    stretch: Vec3
  ) => {
    // prettier-ignore
    // any way up at all, evenly (Shoemake)
    const [a, b, c] = [rng(), rng() * 2 * Math.PI, rng() * 2 * Math.PI];
    const turn = [
      Math.sqrt(1 - a) * Math.sin(b), Math.sqrt(1 - a) * Math.cos(b),
      Math.sqrt(a) * Math.sin(c), Math.sqrt(a) * Math.cos(c),
    ]; // prettier-ignore
    const pile =
      size > 0.06
        ? 4
        : size > 0.036
          ? 0
          : size > 0.022
            ? 1
            : size > 0.013
              ? 2
              : 3;
    sizes[pile].push(x, y, size, tone, ...turn, ...stretch, ground(x, y), lift); // prettier-ignore
  };
  const some = () => 0.65 + 0.6 * rng();

  // fine and thick around the plant
  for (let i = 0; i < count * 0.5; i++) {
    const a = rng() * 2 * Math.PI;
    const r = 1.55 * Math.sqrt(rng());
    // many more small than big
    const size = 0.0055 * Math.pow(9.4, Math.pow(rng(), 2.8));
    add(r * Math.cos(a), r * Math.sin(a), size, rng() ** 2, size * 0.25, [some(), some(), some()]); // prettier-ignore
  }
  // coarser and sparser over the rest of the bed
  for (let i = 0; i < count * 0.5; i++) {
    const x = (rng() * 2 - 1) * 5.4;
    const y = -4.4 + 10 * Math.pow(rng(), 1.35);
    const size = 0.011 * Math.pow(5.5, Math.pow(rng(), 2.4));
    if (Math.hypot(x, y) < 1.1 || rng() * 0.9 < y - 2.3) continue;
    add(x, y, size, rng() ** 2, size * 0.25, [some(), some(), some()]);
  }
  // thick again just behind the plant, where young stages are seen from close by, and stopping
  // raggedly at the grass
  for (let i = 0; i < count * 0.24; i++) {
    const x = (rng() * 2 - 1) * 3.6;
    const y = lerp(1, 3, rng());
    const size = 0.017 * Math.pow(3.4, Math.pow(rng(), 1.8));
    if (rng() * 0.7 < y - 2.2 - 0.6 * noise(x * 1.3, y, 5)) continue;
    add(x, y, size, rng() ** 2, size * 0.1, [some(), some(), some()]);
  }
  // bits of straw and grit, and a few small stones
  for (let i = 0; i < 260; i++) {
    const a = rng() * 2 * Math.PI;
    const r = lerp(0.22, 3.2, rng() ** 1.4);
    const [x, y] = [r * Math.cos(a), r * Math.sin(a)];
    if (i < 130) {
      const size = lerp(0.006, 0.018, rng() ** 2);
      add(x, y, size, 2 + rng() * 0.8, size * 0.5, [some(), some(), some()]);
    } else {
      const long = lerp(4, 10, rng());
      add(x, y, 0.0062, 4 + rng(), 0.026, [long, 0.42, 0.42]);
    }
  }
  STONES.forEach(([x, y, size]) =>
    add(x, y, size, 2 + rng() * 0.45, size * 0.1, [1.25, 1.05, 0.95])
  );
  return sizes.map((numbers) => new Float32Array(numbers));
}

// kinds of blade, as the shader tells them apart
const [GRASS, LEAF, STEM] = [0, 1, 2];
// numbers per blade: aRoot, aShape and aLook in the shader
const BLADE_LAYOUT: [number, number][] = [
  [2, 4],
  [3, 4],
  [4, 4],
];

/**
 * What grows behind: tufts of grass and leafy stems in rows, taller and sparser the further back they
 * are, with seedlings in the bed. All of it keeps lower in the middle, to leave the flower the sky.
 */
function scatterPlanting(share: number) {
  const rng = random(41);
  const out: number[] = [];
  const spread = () => rng() + rng() - 1;
  const blade = (
    [x, y, z]: Vec3,
    length: number,
    width: number,
    heading: number,
    lean: number,
    bend: number,
    kind: number,
    tone: number
  ) => {
    // prettier-ignore
    const curve = Math.abs(bend) < 0.02 ? 0.02 : bend;
    out.push(x, y, z, length, width, heading, lean, curve, kind, clamp(tone), rng(), spread() * 1.1); // prettier-ignore
    // where it ends, and any point along it
    return (s: number): Vec3 => {
      const angle = lean + curve * s;
      const far = ((Math.cos(lean) - Math.cos(angle)) / curve) * length;
      const up = ((Math.sin(angle) - Math.sin(lean)) / curve) * length;
      return [x + Math.cos(heading) * far, y + Math.sin(heading) * far, z + up];
    };
  };
  const tuft = (x: number, y: number, height: number, count: number) => {
    const tone = rng();
    for (let i = 0; i < count * share; i++) {
      const heading = rng() * 2 * Math.PI;
      const root: Vec3 = [x + spread() * height * 0.22, y + spread() * height * 0.22, ground(x, y) - 0.03]; // prettier-ignore
      blade(root, height * lerp(0.5, 1.05, rng()), height * lerp(0.007, 0.014, rng()), heading, lerp(0.02, 0.3, rng()), lerp(0.1, 1.3, rng() ** 1.6), GRASS, tone * 0.6 + rng() * 0.4); // prettier-ignore
    }
  };
  const leafy = (x: number, y: number, height: number, broad: number) => {
    const tone = rng() * 0.8;
    for (let k = 0; k < 3; k++) {
      const at = blade([x + spread() * height * 0.12, y, ground(x, y) - 0.03], height * lerp(0.7, 1, rng()), height * 0.0065, rng() * 2 * Math.PI, 0.12 * rng(), 0.35 * spread(), STEM, tone); // prettier-ignore
      const leaves = Math.round(lerp(9, 14, rng()));
      const turn = rng() * 6;
      for (let i = 0; i < leaves; i++) {
        const s = lerp(0.12, 1, i / (leaves - 1));
        const size = height * 0.27 * (1 - 0.55 * s) * lerp(0.8, 1.15, rng());
        blade(at(s), size, size * broad, turn + i * 2.4, lerp(0.95, 0.3, s) + 0.2 * spread(), lerp(0.3, 1, rng()), LEAF, tone + 0.25 * rng()); // prettier-ignore
      }
    }
  };
  // how much of its height something keeps this far from the middle
  const clear = (x: number, width: number) =>
    lerp(0.62, 1, clamp(Math.abs(x) / width));

  // low cover, all the way back
  for (let i = 0; i < 2000; i++) {
    const y = lerp(1.9, 30, rng() ** 2);
    const x = (rng() * 2 - 1) * (5 + y * 0.42);
    // shorter where it runs out into the bare soil, and patchier
    const near = clamp((y - 1.9) / 2.2);
    if (rng() > 0.3 + near) continue;
    tuft(x, y, lerp(0.16, 0.44, rng()) * lerp(0.4, 1, near) * (1 + y * 0.05), 10); // prettier-ignore
  }
  // close-set where it meets the soil, behind the plant
  for (let i = 0; i < 1300; i++) {
    const y = lerp(2.2, 7.5, rng() ** 1.4);
    const x = (rng() * 2 - 1) * (2.6 + y * 0.35);
    const near = clamp((y - 2.2) / 1.2 + 0.5 * noise(x * 1.3, y, 5));
    if (rng() > 0.15 + near) continue;
    tuft(x, y, lerp(0.12, 0.3, rng()) * lerp(0.5, 1, near), 9);
  }
  for (let i = 0; i < 34; i++) {
    const x = ((i + rng()) / 34) * 13 - 6.5;
    tuft(x, lerp(3.4, 6, rng()), lerp(0.4, 0.85, rng()) * clear(x, 3), 24);
  }
  for (let i = 0; i < 46; i++) {
    const x = ((i + rng()) / 46) * 17 - 8.5;
    const y = lerp(6.5, 11, rng());
    if (rng() < 0.55) tuft(x, y, lerp(1.1, 2.1, rng()) * clear(x, 4), 26);
    else leafy(x, y, lerp(0.9, 1.8, rng()) * clear(x, 4), lerp(0.14, 0.26, rng())); // prettier-ignore
  }
  for (let i = 0; i < 50; i++) {
    const x = ((i + rng()) / 50) * 24 - 12;
    const y = lerp(12, 20, rng());
    if (rng() < 0.4) tuft(x, y, lerp(1.7, 3, rng()) * clear(x, 6), 26);
    else leafy(x, y, lerp(1.6, 2.9, rng()) * clear(x, 6), lerp(0.18, 0.3, rng())); // prettier-ignore
  }
  for (let i = 0; i < 60; i++) {
    const x = ((i + rng()) / 60) * 44 - 22;
    const y = lerp(24, 46, rng());
    leafy(x, y, lerp(2.4, 4.6, rng()) * clear(x, 10), lerp(0.22, 0.34, rng()));
  }
  // seedlings: a few leaves each, close to the ground
  for (let i = 0; i < 46; i++) {
    const a = rng() * 2 * Math.PI;
    const r = lerp(1.5, 5, rng());
    const [x, y] = [r * Math.cos(a), r * Math.sin(a) * 0.8];
    const size = lerp(0.05, 0.13, rng());
    const leaves = 3 + Math.floor(rng() * 4);
    for (let k = 0; k < leaves; k++) {
      blade([x, y, ground(x, y) - 0.005], size * lerp(0.7, 1, rng()), size * 0.17, a + (k / leaves) * 6.3, lerp(0.3, 0.9, rng()), 0.6, LEAF, 0.25 + 0.4 * rng()); // prettier-ignore
    }
  }
  return new Float32Array(out);
}

/** Roots for bristles: where on the surface, how long, which face; and which way each leans. */
function scatterHairs(count: number, seed: number, edges: boolean) {
  const rng = random(seed);
  const out = new Float32Array(count * 8);
  for (let i = 0; i < count; i++) {
    const u = edges ? 0.06 + 0.9 * rng() : 0.015 + 0.97 * rng();
    let v = rng();
    // on a leaf they're along the edges most of all
    if (edges && rng() < 0.65) v = Math.round(v);
    out.set([u, v, rng(), rng(), rng(), rng(), rng(), rng()], i * 8);
  }
  return out;
}

/** Which way each stamen points, how far it leans and how long it is; and some chance for looks. */
function scatterStamens() {
  const rng = random(80);
  const out = new Float32Array(STAMENS * 8);
  for (let i = 0; i < STAMENS; i++) {
    out.set(
      [
        rng() * 2 * Math.PI, Math.pow(rng(), 0.7), lerp(0.25, 0.37, rng()),
        (rng() + rng() - 1) * 0.3, rng(), rng(), rng(), rng(),
      ],
      i * 8
    ); // prettier-ignore
  }
  return out;
}

// ---- WebGL

/** A linked program, and where to put its numbers. */
class Program {
  private readonly uniforms = new Map<
    string,
    { at: WebGLUniformLocation; type: number }
  >();
  readonly handle: WebGLProgram;
  private readonly shaders: WebGLShader[];

  constructor(
    private readonly gl: WebGL2RenderingContext,
    { vertex, fragment }: Shader
  ) {
    this.handle = gl.createProgram();
    this.shaders = (
      [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment],
      ] as const
    ).map(([type, source]) => {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(this.handle, shader);
      return shader;
    });
    gl.linkProgram(this.handle);
  }

  /** Call once it's built. Throws what went wrong if it wasn't. */
  finish() {
    const { gl, handle } = this;
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) {
      const logs = this.shaders.map((shader) => gl.getShaderInfoLog(shader));
      throw new Error([gl.getProgramInfoLog(handle), ...logs].join("\n"));
    }
    this.shaders.forEach((shader) => gl.deleteShader(shader));
    const count = gl.getProgramParameter(handle, gl.ACTIVE_UNIFORMS) as number;
    for (let i = 0; i < count; i++) {
      const { name, type } = gl.getActiveUniform(handle, i)!;
      const at = gl.getUniformLocation(handle, name);
      if (at) this.uniforms.set(name, { at, type });
    }
  }

  /** Sets the uniforms these go by: `length` sets uLength. Those it doesn't have are passed over. */
  set(values: Values) {
    const { gl } = this;
    for (const key in values) {
      const uniform = this.uniforms.get(`u${key[0].toUpperCase()}${key.slice(1)}`); // prettier-ignore
      if (!uniform) continue;
      const value = values[key] as Value;
      const { at, type } = uniform;
      if (typeof value === "number") {
        if (type === gl.FLOAT) gl.uniform1f(at, value);
        else gl.uniform1i(at, value);
      } else if (type === gl.FLOAT_VEC2) gl.uniform2fv(at, value);
      else if (type === gl.FLOAT_VEC3) gl.uniform3fv(at, value);
      else if (type === gl.FLOAT_MAT3) gl.uniformMatrix3fv(at, false, value);
      else gl.uniformMatrix4fv(at, false, value);
    }
  }
}

interface Drawn {
  array: WebGLVertexArrayObject;
  count: number;
  // how many copies there are data for; 0 for a single one
  copies: number;
}

// which texture is bound where
const UNITS = { curves: 0, keyShadow: 1, keyDepth: 2, skyDepth: 3 };

export interface FlowerScene {
  /** False until the shaders are built, which the browser does in the background. */
  ready(): boolean;
  /** Draws the plant at a moment of its life, filling the canvas. */
  draw(moment: number, breeze: readonly [number, number], view: View): void;
  dispose(): void;
}

/**
 * Sets the scene up on a canvas. Null if the browser can't do it.
 *
 * @param light - Whether to go easy on the details, for phones.
 */
export function createFlowerScene(
  canvas: HTMLCanvasElement,
  light: boolean
): FlowerScene | null {
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "high-performance",
  });
  if (!context) return null;
  const gl = context;
  const parallel = gl.getExtension("KHR_parallel_shader_compile");

  // ---- shaders

  const taps = light ? 10 : 16;
  // on soil, grain hides grain
  const soilTaps = light ? 6 : 8;
  const names: SheetName[] = [
    "sky", "earth", "petal", "sepal", "leaf", "stalk", "pod", "filament", "anther",
  ]; // prettier-ignore
  const build = (shader: Shader) => new Program(gl, shader);
  const seen = {
    ...(Object.fromEntries(
      names.map((name) => [
        name,
        build(sheetShader(name, name === "earth" ? soilTaps : taps, false)),
      ])
    ) as Record<SheetName, Program>),
    crumb: build(crumbShader(soilTaps, false)),
  };
  // the same shapes, only for the shadows they cast
  const cast = {
    ...(Object.fromEntries(
      names.map((name) => [name, build(sheetShader(name, taps, true))])
    ) as Record<SheetName, Program>),
    crumb: build(crumbShader(taps, true)),
  };
  const hairs = {
    stalk: build(hairShader("stalk")),
    sepal: build(hairShader("sepal")),
    leaf: build(hairShader("leaf")),
  };
  const blades = build(bladeShader());
  const programs = [seen, cast, hairs, { blades }].flatMap((set) => Object.values(set)); // prettier-ignore
  let built = false;

  // ---- shapes

  const buffers: WebGLBuffer[] = [];
  const arrays: WebGLVertexArrayObject[] = [];
  const buffer = (target: number, data: AllowSharedBufferSource) => {
    const handle = gl.createBuffer();
    buffers.push(handle);
    gl.bindBuffer(target, handle);
    gl.bufferData(target, data, gl.STATIC_DRAW);
    return handle;
  };
  /** A shape, and if there are copies of it, what's different about each, as [location, size] runs. */
  const shape = (
    { points, indices, size }: Shape,
    copies?: { data: Float32Array; layout: [number, number][] }
  ): Drawn => {
    const array = gl.createVertexArray();
    arrays.push(array);
    gl.bindVertexArray(array);
    buffer(gl.ARRAY_BUFFER, points);
    const step = Math.min(size, 3);
    for (let i = 0; i * step < size; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, step, gl.FLOAT, false, size * 4, i * step * 4);
    }
    buffer(gl.ELEMENT_ARRAY_BUFFER, indices);
    let count = 0;
    if (copies) {
      const stride = copies.layout.reduce((sum, [, n]) => sum + n, 0);
      buffer(gl.ARRAY_BUFFER, copies.data);
      let offset = 0;
      copies.layout.forEach(([location, n]) => {
        gl.enableVertexAttribArray(location);
        gl.vertexAttribPointer(location, n, gl.FLOAT, false, stride * 4, offset * 4); // prettier-ignore
        gl.vertexAttribDivisor(location, 1);
        offset += n;
      });
      count = copies.data.length / stride;
    }
    gl.bindVertexArray(null);
    return { array, count: indices.length, copies: count };
  };

  const fine = light ? 0.7 : 1;
  const grid = (columns: number, rows: number) =>
    sheet(Math.round(columns * fine), Math.round(rows * fine));
  const stamens = { data: scatterStamens(), layout: [[2, 4], [3, 4]] as [number, number][] }; // prettier-ignore
  const shapes = {
    sky: shape(sheet(1, 1)),
    earth: shape(grid(170, 190)),
    blades: shape(sheet(9, 1), {
      data: scatterPlanting(light ? 0.7 : 1),
      layout: BLADE_LAYOUT,
    }),
    petal: shape(grid(60, 96)),
    // shadows don't need the frill
    petalShadow: shape(grid(36, 52)),
    sepal: shape(grid(40, 32)),
    leaf: shape(grid(110, 10)),
    stalk: shape(grid(90, 18)),
    pod: shape(grid(44, 100)),
    filament: shape(sheet(8, 5), stamens),
    anther: shape(sheet(8, 12), stamens),
  };
  const strand = sheet(5, 1);
  const bristles = (count: number, seed: number, edges: boolean) =>
    shape(strand, {
      data: scatterHairs(count, seed, edges),
      layout: [[5, 4], [6, 4]], // prettier-ignore
    });
  const roots = {
    stalk: bristles(STEM_HAIRS, 5, false),
    sepal: bristles(SEPAL_HAIRS, 70, false),
    leaf: bristles(LEAF_HAIRS, 9, true),
  };
  const piles = scatterCrumbs(light ? 16000 : 36000).map((data, pile) => {
    const copies = { data, layout: [[2, 4], [3, 4], [4, 3], [7, 2]] as [number, number][] }; // prettier-ignore
    const detail = (light ? [1, 1, 0, 0, 2] : [2, 1, 1, 0, 3])[pile];
    return {
      seen: shape(crumb(detail, 11 + pile, pile === 4 ? 0.45 : 1), copies),
      cast: shape(
        crumb(detail > 1 ? 1 : 0, 11 + pile, pile === 4 ? 0.45 : 1),
        copies
      ),
    };
  });

  // ---- textures

  const curves = gl.createTexture();
  gl.activeTexture(gl.TEXTURE0 + UNITS.curves);
  gl.bindTexture(gl.TEXTURE_2D, curves);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, CURVE_POINTS, CURVE_ROWS);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);

  /** Somewhere to keep how far everything is from a light. */
  const depthMap = (size: number) => {
    const texture = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + UNITS.skyDepth);
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, size, size);
    const target = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, texture, 0); // prettier-ignore
    gl.drawBuffers([gl.NONE]);
    gl.readBuffer(gl.NONE);
    return { texture, target, size };
  };
  const keyMap = depthMap(light ? 1536 : 2048);
  const skyMap = depthMap(light ? 768 : 1280);
  const key = lightView(KEY_WAY, STAGE);
  const sky = lightView([0, 0, 1], STAGE);
  const lights = [
    { map: keyMap, soilMap: depthMap(keyMap.size), matrix: key.matrix },
    { map: skyMap, soilMap: depthMap(skyMap.size), matrix: sky.matrix },
  ];
  // how the soil lay when its shadows were last drawn
  let soilKept = "";
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const sampler = (filter: number, compare: boolean) => {
    const handle = gl.createSampler();
    gl.samplerParameteri(handle, gl.TEXTURE_MIN_FILTER, filter);
    gl.samplerParameteri(handle, gl.TEXTURE_MAG_FILTER, filter);
    gl.samplerParameteri(handle, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.samplerParameteri(handle, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (compare) {
      gl.samplerParameteri(handle, gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE); // prettier-ignore
      gl.samplerParameteri(handle, gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL);
    }
    return handle;
  };
  const plain = sampler(gl.NEAREST, false);
  const compared = sampler(gl.LINEAR, true);

  // ---- drawing

  let shared: Values = {};
  /** Draws a shape once for each set of values. */
  function paint(
    program: Program,
    drawn: Drawn,
    each: Values[],
    copies = drawn.copies
  ) {
    // prettier-ignore
    if (!each.length) return;
    gl.useProgram(program.handle);
    program.set(shared);
    gl.bindVertexArray(drawn.array);
    each.forEach((values) => {
      program.set(values);
      if (drawn.copies) {
        gl.drawElementsInstanced(gl.TRIANGLES, drawn.count, gl.UNSIGNED_INT, 0, copies); // prettier-ignore
      } else {
        gl.drawElements(gl.TRIANGLES, drawn.count, gl.UNSIGNED_INT, 0);
      }
    });
  }

  function draw(moment: number, breeze: readonly [number, number], view: View) {
    const { width, height } = canvas;
    const pose = grow(moment, breeze);
    const { tip, facing, petals, sepals, leaves, stem, sprout } = pose;

    gl.activeTexture(gl.TEXTURE0 + UNITS.curves);
    gl.bindTexture(gl.TEXTURE_2D, curves);
    gl.bindSampler(UNITS.curves, null);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, CURVE_POINTS, CURVE_ROWS, gl.RGBA, gl.FLOAT, pose.curves); // prettier-ignore

    const flower = { tip, facing };
    const stalks: Values[] = [];
    if (sprout.length > 0.004 && sprout.thickness > 0.0005) {
      stalks.push({ ...sprout, sprout: 1, age: 0 });
    }
    if (stem.length > 0.004) stalks.push({ ...stem, sprout: 0 });
    const petalValues = petals.map((petal) => ({ ...flower, ...petal }));
    const sepalValues = sepals.map((sepal) => ({ ...flower, ...sepal }));
    const podValues = pose.pod.size
      ? [0, 1].map((crown) => ({ ...flower, ...pose.pod, crown }))
      : [];
    const stamenValues = pose.stamens.length && pose.stamens.shed < 1
      ? [{ ...flower, ...pose.stamens }]
      : []; // prettier-ignore

    // ---- what each light sees

    gl.bindSampler(UNITS.keyShadow, null);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.disable(gl.CULL_FACE);
    const base = { ...UNITS, heave: pose.heave, part: pose.part };
    // the soil only moves as the sprout comes through, so for the rest its shadows are kept
    const soil = `${pose.heave.toFixed(3)} ${pose.part.toFixed(3)}`;
    lights.forEach(({ map, soilMap, matrix }) => {
      gl.viewport(0, 0, map.size, map.size);
      shared = { ...base, view: matrix };
      if (soil !== soilKept) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, soilMap.target);
        gl.clear(gl.DEPTH_BUFFER_BIT);
        paint(cast.earth, shapes.earth, [{}]);
        piles.forEach((pile) => paint(cast.crumb, pile.cast, [{}]));
      }
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, soilMap.target);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, map.target);
      gl.blitFramebuffer(0, 0, map.size, map.size, 0, 0, map.size, map.size, gl.DEPTH_BUFFER_BIT, gl.NEAREST); // prettier-ignore
      gl.bindFramebuffer(gl.FRAMEBUFFER, map.target);
      paint(cast.petal, shapes.petalShadow, petalValues);
      paint(cast.sepal, shapes.sepal, sepalValues);
      paint(cast.pod, shapes.pod, podValues);
      paint(cast.leaf, shapes.leaf, leaves as unknown as Values[]);
      paint(cast.stalk, shapes.stalk, stalks);
      paint(cast.anther, shapes.anther, stamenValues);
    });
    soilKept = soil;

    const bindMap = (unit: number, texture: WebGLTexture, how: WebGLSampler) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.bindSampler(unit, how);
    }; // prettier-ignore
    bindMap(UNITS.keyShadow, keyMap.texture, compared);
    bindMap(UNITS.keyDepth, keyMap.texture, plain);
    bindMap(UNITS.skyDepth, skyMap.texture, plain);

    // ---- what we see

    const { matrix, eye, focal } = camera(width / height, pose.zoom, view);
    shared = {
      ...base,
      view: matrix,
      eye,
      pixels: [width, height],
      focal: (focal * height) / 2,
      breeze,
      // pixels to a unit, at the plant
      scale: (height * pose.zoom) / VIEW_HEIGHT,
      keyView: key.matrix,
      skyView: sky.matrix,
      keySpan: key.span,
      skySpan: sky.span,
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, width, height);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    // nearest first, as far as possible, so what's hidden is never worked out
    paint(seen.petal, shapes.petal, petalValues);
    paint(seen.sepal, shapes.sepal, sepalValues);
    paint(seen.pod, shapes.pod, podValues);
    paint(seen.filament, shapes.filament, stamenValues.map((v) => ({ ...v, anther: 0 }))); // prettier-ignore
    paint(seen.anther, shapes.anther, stamenValues.map((v) => ({ ...v, anther: 1 }))); // prettier-ignore
    paint(seen.stalk, shapes.stalk, stalks);
    paint(seen.leaf, shapes.leaf, leaves as unknown as Values[]);
    gl.enable(gl.CULL_FACE);
    piles.forEach((pile) => paint(seen.crumb, pile.seen, [{}]));
    gl.disable(gl.CULL_FACE);
    paint(blades, shapes.blades, [{}]);
    paint(seen.earth, shapes.earth, [{}]);
    paint(seen.sky, shapes.sky, [{}]);

    // hairs last: the thinnest are see-through
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    if (stem.length > 0.004) {
      const grown = Math.min(1, stem.length / 0.8);
      paint(
        hairs.stalk,
        roots.stalk,
        [
          {
            ...stem,
            sprout: 0,
            edges: 0,
            hairLength: 0.085 * grown,
            hairWidth: 0.0021 * Math.min(1, 0.35 + stem.length / 1.2),
            hairAge: stem.age,
          },
        ],
        Math.ceil(STEM_HAIRS * Math.min(1, 0.12 + stem.length / 1.9))
      );
    }
    paint(
      hairs.sepal,
      roots.sepal,
      sepalValues.map((sepal) => ({
        ...sepal,
        edges: 0,
        hairLength: 0.09 * sepal.hairs * (1 - 0.95 * sepal.dry),
        hairWidth:
          0.0021 * Math.min(1, 0.3 + sepal.hairs) * (1 - 0.8 * sepal.dry),
        hairAge: sepal.age,
      }))
    );
    paint(
      hairs.leaf,
      roots.leaf,
      leaves
        .filter(({ lobes }) => lobes)
        .map((leaf) => ({
          ...leaf,
          edges: 1,
          hairLength: 0.038 * Math.min(1, leaf.length / 0.6),
          hairWidth: 0.0013 * Math.min(1, 0.4 + leaf.length),
          hairAge: leaf.age,
        }))
    );
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  return {
    ready() {
      if (built) return true;
      if (
        parallel &&
        programs.some(
          ({ handle }) =>
            !gl.getProgramParameter(handle, parallel.COMPLETION_STATUS_KHR)
        )
      ) {
        return false;
      }
      programs.forEach((program) => program.finish());
      built = true;
      return true;
    },
    draw,
    dispose() {
      programs.forEach(({ handle }) => gl.deleteProgram(handle));
      buffers.forEach((handle) => gl.deleteBuffer(handle));
      arrays.forEach((handle) => gl.deleteVertexArray(handle));
      lights
        .flatMap(({ map, soilMap }) => [map, soilMap])
        .forEach(({ target, texture }) => {
          // prettier-ignore
          gl.deleteFramebuffer(target);
          gl.deleteTexture(texture);
        });
      gl.deleteTexture(curves);
      [plain, compared].forEach((handle) => gl.deleteSampler(handle));
      // hands the memory back now, rather than whenever the canvas is cleaned up
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    },
  };
}
