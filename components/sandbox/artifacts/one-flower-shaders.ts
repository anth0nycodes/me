import { CURVE_POINTS } from "@/components/sandbox/artifacts/one-flower-growth";

/*
 * The shaders behind One Flower. Every part of the plant is a flat sheet of points that the vertex
 * shader bends into shape with a function called `surface`, using the numbers `grow` worked out for
 * the moment. Veins, creases and grain are drawn per pixel, so they stay sharp at any size.
 */

const HEAD = /* glsl */ `#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
precision highp sampler2DShadow;
#define PI 3.14159265
`;

// matches noise and ground in one-flower-growth.ts
const NOISE = /* glsl */ `
float noise(vec3 p) {
  ivec3 cell = ivec3(floor(p));
  vec3 f = fract(p);
  vec3 u = f * f * f * (f * (f * 6. - 15.) + 10.);
  float total = 0.;
  for (int n = 0; n < 8; n++) {
    ivec3 corner = ivec3(n & 1, (n >> 1) & 1, n >> 2);
    uvec3 v = uvec3(cell + corner) * 1664525u + 1013904223u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    v ^= v >> 16u;
    v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
    vec3 way = vec3(v & 0xffffu) / 32767.5 - 1.;
    vec3 c = vec3(corner);
    vec3 weight = mix(1. - u, u, c);
    total += dot(way, f - c) * weight.x * weight.y * weight.z;
  }
  return total;
}
// noise folded at zero, so it peaks along sharp lines, as creased paper does
float crease(float v) { return .25 - abs(v); }
`;

// for grain that nothing else has to agree with: quicker, and it says how it slopes too, which saves
// working it out again and again to find out. x is the noise; yzw how it changes along p
const GRAIN = /* glsl */ `
vec3 chance(vec3 p) {
  p = fract(p * vec3(.1031, .1030, .0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx) * 2. - 1.;
}
vec4 grained(vec3 p) {
  vec3 i = floor(p), f = p - i;
  vec3 u = f * f * f * (f * (f * 6. - 15.) + 10.), du = 30. * f * f * (f * (f - 2.) + 1.);
  vec2 o = vec2(1., 0.);
  vec3 ga = chance(i), gb = chance(i + o.xyy), gc = chance(i + o.yxy), gd = chance(i + o.xxy);
  vec3 ge = chance(i + o.yyx), gf = chance(i + o.xyx), gg = chance(i + o.yxx), gh = chance(i + 1.);
  float a = dot(ga, f), b = dot(gb, f - o.xyy), c = dot(gc, f - o.yxy), d = dot(gd, f - o.xxy);
  float e = dot(ge, f - o.yyx), g = dot(gf, f - o.xyx), h = dot(gg, f - o.yxx), k = dot(gh, f - 1.);
  vec4 low = mix(vec4(a, ga), vec4(b, gb), u.x), lowFar = mix(vec4(c, gc), vec4(d, gd), u.x);
  vec4 high = mix(vec4(e, ge), vec4(g, gf), u.x), highFar = mix(vec4(h, gg), vec4(k, gh), u.x);
  vec4 near = mix(low, lowFar, u.y), far = mix(high, highFar, u.y);
  vec4 total = mix(near, far, u.z);
  total.y += du.x * mix(mix(b - a, d - c, u.y), mix(g - e, k - h, u.y), u.z);
  total.z += du.y * mix(lowFar.x - low.x, highFar.x - high.x, u.z);
  total.w += du.z * (far.x - near.x);
  return total;
}
float noise(vec3 p) { return grained(p).x; }
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
float crease(float v) { return .25 - abs(v); }
`;

const GROUND = /* glsl */ `
float ground(vec2 p) {
  return .19 * exp(-dot(p, p)) + .08 * noise(vec3(p * .9, 3.)) + .045 * noise(vec3(p * 4., 2.)) + .024 * noise(vec3(p * 10., 5.));
}
`;

const CURVE = /* glsl */ `
uniform sampler2D uCurves;
// a point along one of the plant's curves, smoothly between the ones it was worked out at
vec4 curve(int row, float s) {
  float x = clamp(s, 0., 1.) * ${(CURVE_POINTS - 1).toFixed(1)};
  int i = int(min(floor(x), ${(CURVE_POINTS - 2).toFixed(1)}));
  float f = x - float(i);
  vec4 b = texelFetch(uCurves, ivec2(i, row), 0);
  vec4 c = texelFetch(uCurves, ivec2(i + 1, row), 0);
  vec4 a = i > 0 ? texelFetch(uCurves, ivec2(i - 1, row), 0) : 2. * b - c;
  vec4 d = i < ${CURVE_POINTS - 2} ? texelFetch(uCurves, ivec2(i + 2, row), 0) : 2. * c - b;
  return b + .5 * f * (c - a + f * (2. * a - 5. * b + 4. * c - d + f * (3. * (b - c) + d - a)));
}
vec3 along(int row, float s) {
  return normalize(curve(row, min(s + .01, 1.)).xyz - curve(row, max(s - .01, 0.)).xyz + vec3(0., 0., 1e-7));
}
`;

// carries something thin from the flower to the ground
const FALL = /* glsl */ `
uniform float uFall, uSettle, uDry;
uniform vec3 uMiddle, uAt;
uniform mat3 uHere, uFrame;
vec3 fall(vec3 p, vec3 rest) {
  if (uFall <= 0.) return p;
  vec3 moved = uAt + uFrame * mix((p - uMiddle) * uHere, rest, uSettle);
  // what would sink into the ground spreads along it
  float level = ground(moved.xy);
  float gap = .014 + .012 * uSettle;
  float clear = moved.z - level;
  moved.z = level + (clear < gap ? gap * exp(clear / gap - 1.) : clear);
  return moved;
}
`;

// ---- the parts of the plant. Each defines surface(uv), with uv running 0 to 1 both ways

const PETAL = /* glsl */ `
uniform int uRow;
uniform float uIndex, uAzimuth, uLayer, uLength, uSpread, uUnfold, uWilt, uRoom;
uniform vec3 uTip;
uniform mat3 uFacing;
vec3 surface(vec2 uv) {
  float r = uv.x, a = uv.y * 2. - 1.;
  float seed = uIndex * 11.3, loose = 1. - uUnfold;
  // rounded corners and an uneven rim
  float rim = 1. - .2 * pow(abs(a), 3.) + .07 * noise(vec3(a * 3. + uIndex * 7., .5, 0.)) + .022 * noise(vec3(a * 13., uIndex, .5));
  vec4 c = curve(uRow, rim * r);
  float rho = c.x + .035, z = c.y, lean = c.z;

  // slow waves along the rim, pleats running out from the base, folds from the bud, fine creases
  float wave = .1 * pow(r, 2.2) * sin(a * PI * 1.9 + seed) + .09 * pow(r, 2.5) * noise(vec3(a * 3.6 + seed, r * 1.5, 3.));
  wave += .022 * pow(r, 7.) * sin(a * 21. + seed + 3. * noise(vec3(a * 4., seed, 1.)));
  float pleat = .06 * pow(r, 1.1) * crease(noise(vec3(a * 8. + seed + .6 * noise(vec3(a * 3., r * 4., seed)), r * 1.1, 1.)));
  float folds = .15 * pow(r, 1.3) * crease(noise(vec3(a * 2.7 + seed + .5 * noise(vec3(a * 2., r * 3., seed + 4.)), r * 1.9, 5.)))
    + .06 * r * noise(vec3(a * 5. + seed, r * 2.5, 6.));
  float web = .05 * crease(noise(vec3(a * 5. + seed, r * 5., 7.))) + .03 * crease(noise(vec3(a * 11., r * 10. + seed, 8.)));
  float offset = wave * (uUnfold + .8 * uWilt) * uLength
    + pleat * (1.2 + .5 * loose + 1.2 * uWilt) + folds * loose
    + web * min(1., r * 3.) * (.8 + .5 * loose + .8 * uWilt);
  offset *= uRoom;
  // one edge of each petal rides over the next, and the layers sit one inside the other
  offset -= .03 * a * min(1., r * 2.5) * (.3 + .7 * uUnfold);
  offset += .022 * uLayer + .003 * uIndex;

  rho = max(rho - cos(lean) * offset, .004);
  z += sin(lean) * offset;
  // narrow at the base, and its sides run into the rim in a curve
  float fan = mix(.8, 1., smoothstep(0., .45, r)) * (1. - .1 * pow(r, 5.)) + .03 * noise(vec3(r * 7., seed + sign(a), 9.));
  float theta = uAzimuth + a * uSpread * fan + .09 * noise(vec3(a * 4. + seed, r * 3., 12.)) * (1. + .6 * loose);
  vec3 p = uTip + uFacing * vec3(rho * cos(theta), rho * sin(theta), z);
  if (uFall <= 0.) return p;

  // the shape it lies in: a shallow dish, curling as it dries
  float reach = r * (.8 - .3 * pow(abs(a), 2.6)) * (.96 + .05 * noise(vec3(a * 5., seed, 0.))) * (1. - .3 * uDry);
  float corner = pow(abs(a), 6.);
  float dish = .2 * (reach - .4) * (reach - .4) * (1. + .6 * uDry) + .04 * a * a * r * (1. + .2 * uDry);
  dish += offset * (.4 + .15 * uDry) * (1. - .8 * corner);
  dish += .08 * noise(vec3(a * 2.2 + seed, r * 2.4, 20.)) * (1. - .2 * uDry) * (1. - .7 * corner);
  return fall(p, vec3(reach * cos(a * .855) - .38, reach * sin(a * .95 * fan) * (1. - .18 * uDry), dish - .03));
}
`;

const SEPAL = /* glsl */ `
uniform float uSide, uSize, uSplit;
uniform vec3 uTip;
uniform mat3 uFacing, uSwing;
vec3 surface(vec2 uv) {
  float r = uv.x, a = uv.y * 2. - 1.;
  // egg shaped: fattest below the middle, pinched to a blunt tip
  float girth = pow(max(sin(PI * pow(r, .86)), 0.), .62);
  float rho = .165 * girth * (1.02 + .04 * noise(vec3(a * 4., r * 6., uSide)));
  // the edges draw in as it opens, so a gap runs up each side
  float middle = (uSide > .5 ? 0. : PI) + .9;
  float theta = a * (PI / 2. + .05) * (1. - .28 * uSplit * pow(r, .7)) + middle;
  rho *= 1. + .03 * uSide * (1. - uSplit) + .1 * uSplit * abs(a);
  vec3 local = vec3(rho * cos(theta), rho * sin(theta), .46 * r + .004) * uSize;
  // hinged at the base
  vec3 pivot = vec3(cos(middle), sin(middle), 0.) * .03;
  local = uSwing * (local - pivot) + pivot;
  float wide = girth * .17 * (1. - .3 * uDry);
  return fall(
    uTip + uFacing * local,
    (1. - .55 * uDry) * vec3(r * .46 - .23, sin(a * 1.35) * wide, (1. - cos(a * 1.35)) * wide * .95 + .05 * (r - .5) * (r - .5) - .05)
  );
}
`;

const LEAF = /* glsl */ `
uniform int uRow;
uniform float uLength, uWidth, uFold, uCurl, uRoll, uLobes, uAge, uTone, uSeed;
uniform vec3 uBase;
float halfWidth(float u, float v) {
  if (uLobes < .5) {
    return pow(max(sin(PI * min(u * .93 + .05, 1.)), 0.), .8) * uWidth * uLength;
  }
  float stalk = smoothstep(0., .3, u);
  float envelope = .05 + .95 * stalk * pow(max(sin(PI * pow(u, .95) * .93 + .12), 0.), .7);
  float phase = u * uLobes + .15 + (v < 0. ? 0. : .38);
  float size = .72 + .28 * sin(floor(phase) * 2.4 + uSeed + sign(v));
  float bump = pow(sin(PI * fract(phase)), .8);
  float teeth = .1 * sin(phase * 2. * PI * 3. + 1.) * bump;
  float lobe = mix(.2 + .8 * bump * size + teeth, 1. + .08 * sin(u * 90.), smoothstep(.82, .88, u));
  return min(envelope * lobe * uWidth * uLength, (1. - u) * 1.1 * uLength + .001);
}
vec3 surface(vec2 uv) {
  float u = uv.x, v = uv.y * 2. - 1.;
  float wide = halfWidth(u, v), reach = abs(v);
  // lobes sweep forward: a point off the midrib belongs to a spot further along it
  float s = clamp(u + reach * wide / uLength * .55 * (uLobes > .5 ? 1. : .1), 0., 1.);
  vec4 c = curve(uRow, s);
  vec3 ahead = along(uRow, s);
  vec3 side = vec3(-sin(c.w), cos(c.w), 0.);
  float roll = uRoll * u;
  vec3 up = cross(ahead, side);
  vec3 across = side * cos(roll) + up * sin(roll);
  up = up * cos(roll) - side * sin(roll);
  float lift = uFold + uCurl * reach * 1.6;
  float ripple = (.06 * noise(vec3(u * 9. + uSeed, v * 2.5, uTone * 9.)) + .025 * noise(vec3(u * 24., v * 6., uSeed)))
    * uLength * (.3 + reach) * (1. + 1.5 * uAge) * smoothstep(.0, .02, wide);
  vec3 p = uBase + c.xyz + across * v * wide * cos(lift) + up * (reach * wide * sin(lift) + ripple);
  // it rests on the soil rather than passing through it
  float level = ground(p.xy) + .028 + .02 * noise(vec3(u * 8., v * 3., uSeed));
  float gap = p.z - level;
  p.z = mix(p.z, level + .5 * (gap + sqrt(gap * gap + .0006)), smoothstep(.02, .1, u));
  return p;
}
`;

const STALK = /* glsl */ `
uniform int uRow;
uniform float uLength, uThickness, uSprout, uAge;
vec3 surface(vec2 uv) {
  float s = uv.x, b = uv.y * 2. * PI;
  vec3 ahead = along(uRow, s);
  vec3 side = normalize(cross(ahead, vec3(.03, 1., .02)));
  float radius = uThickness * (uSprout > .5
    ? sqrt(clamp((1. - s) / .04, 0., 1.))
    // flaring where the flower sits
    : 1.25 - .5 * s + .35 * exp(-(1. - s) * uLength / .05));
  radius *= 1. + .035 * cos(b * 7.) + .05 * noise(vec3(cos(b) * 1.5, sin(b) * 1.5, s * uLength * 9.));
  return curve(uRow, s).xyz + (side * cos(b) + cross(ahead, side) * sin(b)) * radius;
}
`;

const POD = /* glsl */ `
uniform float uSize, uAge, uFlare, uCrown;
uniform vec3 uTip;
uniform mat3 uFacing;
vec3 surface(vec2 uv) {
  float b = uv.y * 2. * PI;
  vec3 local;
  if (uCrown < .5) {
    float s = uv.x;
    float rho = mix(.03, .143, pow(smoothstep(-.12, .55, s), 1.3)) - .043 * smoothstep(.5, 1., s);
    rho *= 1. + (.014 + .03 * uAge) * cos(b * 10.) * sin(PI * s) + .05 * uAge * noise(vec3(cos(b) * 3., sin(b) * 3., s * 5.));
    local = vec3(rho * cos(b), rho * sin(b), s * .3);
  } else {
    // a scalloped lid with ten velvety rays, then back under its own rim
    float k = min(uv.x / .82, 1.), under = max(uv.x - .82, 0.) / .18;
    float ray = cos(b * 5.) * cos(b * 5.);
    float lobes = 1. + .1 * (ray - .5) * k * k;
    float rho = .148 * k * lobes * uFlare * (1. + .02 * sin(under * PI)) * (1. - .3 * under * under);
    float z = .3 + (.034 - .03 * k * k) * lobes + .013 * ray * sin(PI * pow(k, 1.4)) + .03 * (uFlare - .9) * k * k;
    local = vec3(rho * cos(b), rho * sin(b), z - .022 * smoothstep(0., .5, under));
  }
  return uTip + uFacing * local * uSize;
}
`;

// one of the ring of stamens: which way it leans and how long it is come with each copy
const STAMEN = /* glsl */ `
layout(location = 2) in vec4 aStamen;
layout(location = 3) in vec4 aStamenLook;
uniform float uLength, uOpening, uLimp, uShed;
uniform vec3 uTip;
uniform mat3 uFacing;
float staying() { return clamp((aStamenLook.x * .75 + .25 - uShed) * 8., 0., 1.); }
vec3 stamen(float s) {
  float spread = aStamen.y;
  float rho = .072, z = .01;
  // seven short steps, each leaning out a little further than the last
  float steps = s * 7.;
  for (int i = 0; i < 7; i++) {
    float part = clamp(steps - float(i), 0., 1.);
    float j = (float(i) + .5) / 7.;
    float lean = mix(.12, .1 + .55 * spread, uOpening) + .25 * spread * uOpening * j + 1.5 * uLimp * spread * pow(j, 1.5);
    rho += sin(lean) * part * aStamen.z * uLength * staying() / 7.;
    z += cos(lean) * part * aStamen.z * uLength * staying() / 7.;
  }
  float theta = aStamen.x + aStamen.w * s;
  return uTip + uFacing * vec3(rho * cos(theta), rho * sin(theta), z);
}
`;

const FILAMENT = /* glsl */ `
vec3 surface(vec2 uv) {
  float b = uv.y * 2. * PI;
  vec3 ahead = normalize(stamen(min(uv.x + .02, 1.)) - stamen(max(uv.x - .02, 0.)) + 1e-6);
  vec3 side = normalize(cross(ahead, vec3(.3, .2, .9)));
  return stamen(uv.x) + (side * cos(b) + cross(ahead, side) * sin(b)) * .0042 * (1. - .35 * uv.x) * staying();
}
`;

const ANTHER = /* glsl */ `
vec3 surface(vec2 uv) {
  float a = uv.x * PI, b = uv.y * 2. * PI;
  vec3 end = stamen(1.);
  vec3 ahead = normalize(end - stamen(.9) + 1e-6 + (aStamenLook.yzw - .5) * .012);
  vec3 side = normalize(cross(ahead, vec3(aStamenLook.y - .5, .8, aStamenLook.z)));
  float size = mix(.02, .029, aStamenLook.w) * mix(.75, 1., uOpening) * (1. - .3 * uLimp) * staying();
  // two plump halves with a groove between
  float girth = size * .52 * (1. - .28 * exp(-pow(sin(b) * 3.2, 2.)));
  return end + (side * cos(b) + cross(ahead, side) * sin(b)) * sin(a) * girth - ahead * cos(a) * size;
}
`;

const EARTH_SHEET = /* glsl */ `
vec3 surface(vec2 uv) {
  // close together near the plant, and far apart in the distance
  vec2 s = uv * 2. - 1., far = pow(abs(s), vec2(5.)) * sign(s);
  vec2 p = s * vec2(2.4, 2.2) + far * vec2(60., s.y > 0. ? 78. : 3.6);
  float near = exp(-dot(p, p) * .08);
  return vec3(p, ground(p) + near * (.02 * crease(noise(vec3(p * 16., 3.))) + .012 * noise(vec3(p * 40., 1.))) - .012);
}
`;

const SKY = /* glsl */ `
vec3 surface(vec2 uv) { return vec3((uv.x * 2. - 1.) * 160., 88., uv.y * 120. - 30.); }
`;

/** Turns a sheet of points into a surface, with the directions the fragment shader works along. */
const SHEET_MAIN = /* glsl */ `
layout(location = 0) in vec2 aUV;
uniform mat4 uView;
#ifndef DEPTH
#ifdef PETALS
uniform vec3 uEye;
#endif
out vec2 vUV;
out vec3 vAt, vNormal, vAlongU, vAlongV;
out float vTone;
#endif
void main() {
  vec3 p = surface(aUV);
  gl_Position = uView * vec4(p, 1.);
#ifndef DEPTH
  vec2 e = vec2(EPS) * vec2(aUV.x > .5 ? -1. : 1., aUV.y > .5 ? -1. : 1.);
  vec3 alongU = (surface(aUV + vec2(e.x, 0.)) - p) / e.x;
  vec3 alongV = (surface(aUV + vec2(0., e.y)) - p) / e.y;
  vUV = aUV;
  vAt = p;
  vAlongU = alongU;
  vAlongV = alongV;
  vNormal = normalize(cross(alongU, alongV) + 1e-12);
#ifdef PETALS
  // petals lie so close that their creases would poke through one another. Counting the inner ones as
  // a little nearer than they are, seen from inside, and a little further seen from outside, keeps
  // them in order without moving them
  vec3 toEye = normalize(uEye - p);
  float order = (uLayer * .05 + uIndex * .008) * smoothstep(.25, .6, aUV.x) * clamp(dot(vNormal, toEye) * 5., -1., 1.) * (1. - uFall);
  vec4 nearer = uView * vec4(p + toEye * order, 1.);
  gl_Position.z = nearer.z / nearer.w * gl_Position.w;
#endif
#ifdef STAMENS
  vTone = aStamenLook.w;
#else
  vTone = 0.;
#endif
#endif
}
`;

/** Lumps of soil and grit: one of a few ready-made shapes, copied, turned and sized. */
const CRUMB_VERTEX = /* glsl */ `
layout(location = 0) in vec3 aPoint;
layout(location = 1) in vec3 aNormal;
// where it sits, its size and tone; how it's turned; and how it's stretched
layout(location = 2) in vec4 aCrumb;
layout(location = 3) in vec4 aTurn;
layout(location = 4) in vec3 aStretch;
// the height of the soil there, and how high its middle is above that
layout(location = 7) in vec2 aLevel;
uniform mat4 uView;
uniform float uHeave, uPart;
#ifndef DEPTH
out vec3 vAt, vNormal, vGrain;
out float vTone, vOpen;
// 0 soil, 1 grit, 2 straw
flat out float vKind;
#endif
vec3 spin(vec3 v) { return v + 2. * cross(aTurn.xyz, cross(aTurn.xyz, v) + aTurn.w * v); }
void main() {
  vec2 at = aCrumb.xy;
  float r = length(at), size = aCrumb.z;
  // the ones over the seed are pushed up, then aside, as the sprout comes through
  float near = exp(-r * r / .01);
  at *= 1. + uPart * .045 / max(r, .03) * near;
  float z = aLevel.x + aLevel.y + uHeave * near * .055;
  vec3 p = vec3(at, z) + spin(aPoint * aStretch) * size;
  gl_Position = uView * vec4(p, 1.);
#ifndef DEPTH
  vAt = p;
  vNormal = normalize(spin(aNormal / aStretch));
  // the grain belongs to the crumb, so it goes where the crumb goes
  vGrain = aPoint * size + aTurn.xyz * 7.;
  vKind = floor(aCrumb.w * .5);
  vTone = aCrumb.w - vKind * 2.;
  // the gaps between crumbs are dark
  vOpen = smoothstep(-.012, .03, p.z - aLevel.x);
#endif
}
`;

/** Bristles: thin ribbons that always face us, rooted on one of the plant's surfaces. */
const HAIR_MAIN = /* glsl */ `
layout(location = 0) in vec2 aUV;
layout(location = 5) in vec4 aRoot;
layout(location = 6) in vec4 aBend;
uniform mat4 uView;
uniform vec2 uPixels;
uniform vec3 uEye;
uniform float uScale, uHairLength, uHairWidth, uHairAge, uEdges;
out vec4 vHair;
void main() {
  vec2 root = aRoot.xy;
  vec3 p = surface(root);
  vec2 way = vec2(root.x > .5 ? -.01 : .01, root.y > .5 ? -.01 : .01);
  vec3 alongU = (surface(root + vec2(way.x, 0.)) - p) / way.x;
  vec3 alongV = (surface(root + vec2(0., way.y)) - p) / way.y;
  vec3 outward = normalize(cross(alongU, alongV) + 1e-12) * SIDE;
  // those on a leaf stand on either face, or off its edge
  if (uEdges > .5) {
    outward *= aRoot.w > .5 ? 1. : -1.;
    if (abs(root.y - .5) > .485) outward = normalize(normalize(alongV) * sign(root.y - .5) + outward * .45);
  }
  vec3 dir = normalize(outward + (aBend.xyz - .5) * .7);
  float len = uHairLength * mix(.35, 1., aRoot.z);
  float s = aUV.x;
  vec3 bend = (aBend.zxy - .5) * .9;
  vec3 at = p + (dir * s + bend * s * s * .5) * len;
  vec3 next = at + (dir + bend * s) * len * .1;
  vec4 clip = uView * vec4(at, 1.);
  vec4 ahead = uView * vec4(next, 1.);
  vec2 run = (ahead.xy / ahead.w - clip.xy / clip.w) * uPixels;
  vec2 side = length(run) > 1e-5 ? normalize(vec2(-run.y, run.x)) : vec2(1., 0.);
  // never thinner than a pixel: it fades instead, which stays smooth where thinning would shimmer
  float width = uHairWidth * uScale * (1. - .8 * s);
  float drawn = max(width, .55);
  clip.xy += side * (aUV.y * 2. - 1.) * drawn / uPixels * 2. * clip.w;
  clip.z -= .00004 * clip.w;
  gl_Position = clip;

  vec3 view = normalize(uEye - at);
  float key = keyLight(p + outward * .02);
  float cosine = dot(dir, KEY_WAY);
  // hairs glow when the light is behind them
  float glow = pow(max(dot(-view, KEY_WAY), 0.), 3.);
  vec3 skin = mix(vec3(.62, .68, .47), vec3(.62, .48, .28), uHairAge);
  vec3 color = skin * (AMBIENT * 1.1 + KEY * key * (sqrt(1. - cosine * cosine) * .32 + glow * .9));
  vHair = vec4(color, min(1., width / drawn) * .95);
}
`;

// ---- light

/** Shadows from the key light, and how much of the sky each point can see. */
const LIGHT = /* glsl */ `
const vec3 KEY_WAY = vec3(-.6377, .4251, .6424);
const vec3 KEY = vec3(1., .88, .71) * 3.1;
const vec3 AMBIENT = vec3(.86, .89, .93) * .6;
uniform mat4 uKeyView, uSkyView;
uniform sampler2DShadow uKeyShadow;
uniform sampler2D uKeyDepth, uSkyDepth;
// how wide and how deep each light's view is, in the scene's units
uniform vec2 uKeySpan, uSkySpan;
vec2 disk(int i, int n, float turn) {
  float r = sqrt((float(i) + .5) / float(n)), a = float(i) * 2.39996 + turn;
  return r * vec2(cos(a), sin(a));
}
#ifdef VERTEX
float keyLight(vec3 p) {
  vec3 q = (uKeyView * vec4(p, 1.)).xyz * .5 + .5;
  float total = 0.;
  for (int i = 0; i < 4; i++) total += textureLod(uKeyShadow, vec3(q.xy + disk(i, 4, 0.) * .02 / uKeySpan.x, q.z), 0.);
  return total / 4.;
}
#else
// a different turn for every pixel, in a pattern the eye reads as smooth (Jimenez)
float grain() { return fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))); }
float keyLight(vec3 p, float softest) {
  vec3 q = (uKeyView * vec4(p, 1.)).xyz * .5 + .5;
  if (any(greaterThan(abs(q.xy - .5), vec2(.5)))) return 1.;
  float turn = grain() * 2. * PI;
  // what's in the way, on average: the further off it is, the softer its shadow
  float gap = 0., found = 0.;
  for (int i = 0; i < SEARCH; i++) {
    float d = textureLod(uKeyDepth, q.xy + disk(i, SEARCH, turn) * softest / uKeySpan.x, 0.).r;
    // not counting what's just beside it on the same surface
    float over = (q.z - d) * uKeySpan.y, counts = smoothstep(.02, .06, over);
    gap += over * counts;
    found += counts;
  }
  if (found < .01) return 1.;
  float radius = clamp(gap / found * .13, .006, softest);
  // the wider it looks, the further a sloping surface would get in its own way
  q.z -= radius * .5 / uKeySpan.y;
  float total = 0.;
  for (int i = 0; i < TAPS; i++) total += textureLod(uKeyShadow, vec3(q.xy + disk(i, TAPS, turn) * radius / uKeySpan.x, q.z), 0.);
  return total / float(TAPS);
}
// the same with one softness throughout, for petals: they lie so close together that working out how
// soft each spot should be comes out speckled
float keyLightEven(vec3 p, float radius) {
  vec3 q = (uKeyView * vec4(p, 1.)).xyz * .5 + .5;
  q.z -= radius * .5 / uKeySpan.y;
  float turn = grain() * 2. * PI, total = 0.;
  for (int i = 0; i < TAPS; i++) total += textureLod(uKeyShadow, vec3(q.xy + disk(i, TAPS, turn) * radius / uKeySpan.x, q.z), 0.);
  return total / float(TAPS);
}
// looks straight up from a point and around it, for what covers the sky
float skyLight(vec3 p, float reach) {
  vec3 q = (uSkyView * vec4(p, 1.)).xyz * .5 + .5;
  // beyond what it can see, an even guess, eased into
  float beyond = smoothstep(.42, .5, max(abs(q.x - .5), abs(q.y - .5)));
  if (beyond >= 1.) return .8;
  float turn = grain() * 2. * PI, covered = 0.;
  for (int i = 0; i < TAPS; i++) {
    float d = textureLod(uSkyDepth, q.xy + disk(i, TAPS, turn) * reach / uSkySpan.x, 0.).r;
    float height = (q.z - d) * uSkySpan.y;
    covered += smoothstep(.004, .03, height) / (1. + height * 1.7);
  }
  return mix(1. - covered / float(TAPS), .8, beyond);
}
#endif
`;

const FRAGMENT_HEAD = /* glsl */ `
uniform vec3 uEye;
out vec4 outColor;

float dither() { return (grain() - .5) / 255.; }

// the film the scene is shot on: AgX, which keeps strong reds from burning out (after Wrensch)
vec3 develop(vec3 color) {
  color = mat3(.842479, .0423282, .0423757, .0784336, .878469, .0784336, .0792237, .0791661, .879143) * max(color, 0.);
  vec3 x = clamp((log2(max(color, 1e-9)) + 12.47393) / 16.5, 0., 1.);
  vec3 x2 = x * x, x4 = x2 * x2;
  color = 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + .4298 * x2 + .1191 * x - .00232;
  color = pow(max(color, 0.), vec3(1.22));
  color = mix(vec3(dot(color, vec3(.2126, .7152, .0722))), color, 1.32);
  color = mat3(1.196879, -.0528969, -.0529716, -.0980209, 1.151903, -.0980435, -.0990297, -.0989612, 1.151074) * color;
  return clamp(color, 0., 1.) + dither();
}

vec3 hex(int value) {
  vec3 c = vec3((value >> 16) & 255, (value >> 8) & 255, value & 255) / 255.;
  return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
}

float shine(vec3 n, vec3 l, vec3 v, float rough) {
  vec3 h = normalize(l + v);
  float a = rough * rough, a2 = a * a, nh = max(dot(n, h), 0.), nl = max(dot(n, l), 0.), nv = max(dot(n, v), .05);
  float d = nh * nh * (a2 - 1.) + 1., k = a * .5;
  float fresnel = .04 + .96 * pow(1. - max(dot(h, v), 0.), 5.);
  return a2 / (PI * d * d) * fresnel * nl / (4. * (nl * (1. - k) + k) * (nv * (1. - k) + k));
}

// the morning sky, and the haze that everything far off fades into: brightest toward the sun
vec3 air(vec3 way) {
  vec3 color = mix(vec3(.905, .895, .805), vec3(.775, .855, .870), smoothstep(-.035, .05, way.z));
  float glow = exp(-pow((way.x + .3) / .22, 2.));
  return mix(color, vec3(.985, .945, .835), glow * .75);
}
float haze(vec3 p) { return 1. - exp(-max(p.y - 1.2, 0.) / 11.); }
vec3 settle(vec3 color, vec3 p) { return mix(develop(color), air(normalize(p - uEye)) + dither(), haze(p)); }

struct Skin {
  vec3 color;
  // what the light turns into on its way through, and how much of it gets through
  vec3 through;
  float thin;
  float rough;
  float gloss;
  // how open it is to the light, from its own hollows
  float open;
};

const vec3 FILL_WAY = vec3(.4176, -.7657, .4887);
const vec3 FILL = vec3(.95, .97, 1.) * .62;
const vec3 BOUNCE = vec3(.56, .53, .42) * .42;

vec3 lit(vec3 p, vec3 n, Skin skin, float key, float sky) {
  vec3 v = normalize(uEye - p);
  float facing = dot(n, KEY_WAY);
  // light that has come through another petal is dim and red, rather than gone
  vec3 sun = KEY * mix(skin.through * skin.thin * .3, vec3(1.), key);
  vec3 above = mix(BOUNCE, AMBIENT, n.z * .5 + .5), below = mix(AMBIENT, BOUNCE, n.z * .5 + .5);
  float open = skin.open * sky;
  vec3 soft = above * open + FILL * max(dot(n, FILL_WAY) * .75 + .25, 0.) * skin.open * mix(.55, 1., sky);
  vec3 color = skin.color * (sun * max(facing, 0.) * mix(1., skin.open, .5) + soft) * mix(1., .75, skin.thin);
  color += skin.through * skin.thin * (sun * max(-facing, 0.) * .85 + below * open * .6);
  color += skin.gloss * (sun * shine(n, KEY_WAY, v, skin.rough) + FILL * 2.5 * open * shine(n, FILL_WAY, v, max(skin.rough, .4)));
  color += skin.gloss * AMBIENT * open * .35 * pow(1. - max(dot(n, v), 0.), 4.);
  // the low sun catches the edges turned toward it
  color += sqrt(skin.color) * KEY * key * .16 * pow(1. - max(dot(n, v), 0.), 3.) * smoothstep(-.1, .7, facing);
  return color;
}
`;

const SHEET_FRAGMENT = /* glsl */ `
in vec2 vUV;
in vec3 vAt, vNormal, vAlongU, vAlongV;
in float vTone;
// tilts the surface to follow a height drawn on it, given how that changes with u and v
vec3 relief(vec3 n, float du, float dv) {
  vec3 a = cross(vAlongV, n), b = cross(n, vAlongU);
  float area = dot(vAlongU, a);
  area = abs(area) < 1e-6 ? 1e-6 : area;
  vec3 slope = (a * du + b * dv) / area;
  float steep = length(slope);
  return normalize(n - slope * min(1., 1.6 / max(steep, 1e-5)));
}
// 1 while a pattern that repeats this many times per unit is coarse enough to draw, else 0
float drawable(float x, float times) { return 1. - smoothstep(.3, .75, fwidth(x) * times); }
`;

const SKY_FRAGMENT = /* glsl */ `
void main() {
  outColor = vec4(air(normalize(vAt - uEye)) + dither(), 1.);
}
`;

const PETAL_FRAGMENT = /* glsl */ `
uniform float uIndex, uUnfold, uWilt, uAge, uDry;
// lines that run out from the base, wandering a little, each of its own strength. Where they get too
// fine to draw they settle into their average
float strands(float x, float seed) {
  float w = length(vec2(dFdx(x), dFdy(x)));
  float strand = 1. - smoothstep(.02, .15 + w, .5 - abs(fract(x) - .5));
  strand *= mix(.3, 1., hash(floor(x + .5) + seed));
  return mix(strand, .16, smoothstep(.35, .7, w));
}
// creases, big and small, as a height and how it changes with u and v
vec3 creases(float a, float r, float seed) {
  float crumple = 1. + 1.2 * (1. - uUnfold) + 1.2 * uWilt + 2. * uDry;
  vec4 broad = grained(vec3(a * 15. + seed, r * 6., 2.)), small = grained(vec3(a * 34. + seed, r * 11. + a * 3., 4.));
  vec3 h = .0055 * crumple * vec3(crease(broad.x), -sign(broad.x) * vec2(broad.z * 6., broad.y * 30.));
  h += .0030 * crumple * drawable(vUV.y, 68.) * vec3(crease(small.x), -sign(small.x) * vec2(small.z * 11., small.y * 68. + small.z * 6.));
  float seen = drawable(vUV.y, 180.);
  if (seen > .01) {
    vec4 fine = grained(vec3(a * 90. + seed, r * 9., 6.));
    h += .0022 * seen * vec3(fine.x, fine.z * 9., fine.y * 180.);
  }
  return h * smoothstep(0., .25, r);
}
void main() {
  float r = vUV.x, a = vUV.y * 2. - 1., seed = uIndex * 11.3;
  vec3 v = normalize(uEye - vAt);
  vec3 fold = creases(a, r, seed);
  float h = fold.x;
  vec3 n = relief(normalize(vNormal), fold.y, fold.z);
  if (dot(vNormal, v) < 0.) n = -n;
  float wander = 1.6 * noise(vec3(a * 4. + seed, r * 2., 3.)) + .3 * noise(vec3(a * 15., r * 7., seed));

  float broad = noise(vec3(a * 6. + seed, r * 1.6, 9.));
  float mottle = noise(vec3(a * 19. + seed, r * 13., 5.));
  // twice as many veins past halfway, as they fork on the way out
  float veins = strands(a * 13. + wander, seed) * (1. - .4 * smoothstep(.35, .9, r)) + strands(a * 31. - wander * 1.3, seed + 5.) * smoothstep(.15, .5, r) * .75 + strands(a * 64. + wander * 2., seed + 9.) * smoothstep(.4, .8, r) * .5;

  float outward = r + broad * .16;
  vec3 color = mix(hex(0xa00808), hex(0xcf170b), smoothstep(.2, .55, outward));
  color = mix(color, hex(0xe52a12), smoothstep(.5, 1., outward));
  color = mix(color, hex(0xf4502c), smoothstep(.93, 1., r) * .5);
  color *= 1. + .16 * mottle;
  color = mix(color * 1.06, hex(0x6b0205), min(veins * .42, .7)) * (1. - .22 * min(veins, 1.));
  // deeper toward the center
  color *= mix(vec3(.5, .34, .4), vec3(1.), smoothstep(.3, .72, r));
  // the dark blotch at the base, feathered along the veins
  float edge = mix(.16, .37, uUnfold) + .05 * noise(vec3(a * 8. + seed, 1., 1.)) + .035 * (strands(a * 24. + wander, seed) - .4);
  float blotch = 1. - smoothstep(edge - .035, edge + .02, r);
  color = mix(color, hex(0x1d0710), blotch * .96);

  // age starts at the edge and works in, darkening first and then drying brown
  color = mix(color, color * vec3(.58, .28, .5), smoothstep(0., .5, uAge) * .75);
  color *= mix(vec3(1.), vec3(.3, .22, .24), smoothstep(.4, .95, uAge));
  float dried = smoothstep(.35, 1.05, uAge * 1.7 + .7 * (r - 1.) + broad * .4 + mottle * .25);
  vec3 brown = mix(hex(0x33191a), hex(0x6b4238), clamp(.5 + mottle * 1.4 - veins * .5, 0., 1.));
  color = mix(color, brown, dried * .9);

  vec3 through = mix(color * vec3(1.25, .8, .6), vec3(.95, .10, .02), .45 * (1. - uAge) * (1. - blotch) * (1. - dried));
  through *= 1. - .38 * min(veins, 1.);
  float hollow = clamp(.72 + h * 26., .5, 1.);
  // it's deep and shaded down where the petals meet
  float deep = uDry > 0. ? 1. : mix(.45, 1., smoothstep(.0, .42, r));
  Skin skin = Skin(color, through, mix(.62, .25, max(blotch, dried)), .5, .22, hollow * deep);
  float key = keyLightEven(vAt + n * .012 + KEY_WAY * .012, .035), sky = skyLight(vAt + vec3(0., 0., .012), .16);
  outColor = vec4(develop(lit(vAt, n, skin, key, mix(.45, 1., sky))), 1.);
}
`;

const LEAF_FRAGMENT = /* glsl */ `
uniform float uAge, uTone, uSeed, uLobes, uLength;
float ribs(vec2 uv, out float fine) {
  float u = uv.x, v = uv.y * 2. - 1., across = abs(v);
  float phase = u * max(uLobes, 7.) + .15 + (v < 0. ? 0. : .38);
  float mid = 1. - smoothstep(.0, mix(.07, .03, u) + fwidth(v), across);
  // a rib down the middle of each lobe, and small ones slanting off it
  float side = abs(fract(phase) - .5) * 2.;
  float rib = (1. - smoothstep(.0, mix(.09, .03, across) + fwidth(uv.x) * 12., side)) * (1. - smoothstep(.6, 1., across));
  float x = across * 6. - side * 1.6;
  float w = fwidth(x) * 1.5;
  fine = (1. - smoothstep(.02, .12 + w, abs(fract(x) - .5))) * (1. - smoothstep(.3, .8, w));
  return max(mid, rib * .7);
}
float height(vec2 uv) {
  float fine;
  float rib = ribs(uv, fine);
  return -.0045 * rib - .0010 * fine;
}
void main() {
  float u = vUV.x, v = vUV.y * 2. - 1.;
  vec3 view = normalize(uEye - vAt);
  // it dips along its veins and puffs up between them
  float e = .0015, h = height(vUV);
  vec4 puff = grained(vec3(vUV.x * 38., vUV.y * 16., uSeed)), pore = grained(vec3(vUV.x * 110., vUV.y * 48., uSeed)) * drawable(vUV.x, 110.);
  vec2 slope = vec2(height(vUV + vec2(e, 0.)) - h, height(vUV + vec2(0., e)) - h) / e;
  slope += .0011 * puff.yz * vec2(38., 16.) + .0009 * pore.yz * vec2(110., 48.);
  h += .0011 * puff.x;
  vec3 n = relief(normalize(vNormal), slope.x * uLength, slope.y * uLength);
  bool under = dot(vNormal, view) < 0.;
  if (under) n = -n;
  float fine, rib = ribs(vUV, fine);
  float spot = noise(vec3(v * 3., u * 9., uTone * 20.)), cells = noise(vec3(v * 13., u * 44., uSeed));

  // one green that lightens gradually toward the midrib and the base, with paler veins
  vec3 green = mix(hex(0x57773a), hex(0x37562a), smoothstep(0., .9, abs(v)) * .7 + .3 * u + spot * .16);
  green = mix(green, hex(0x7c9a4e), uTone * .22);
  green = mix(green, hex(0xa9bd80), rib * .6 + fine * .1);
  if (under) green = mix(green, hex(0x8fa684), .45);
  // yellow first, then brown from the edge in
  float late = uAge * 1.25 - .3 * (1. - u) * (1. - uAge) * step(.001, uAge) + (spot * .5 + cells * .25 + .12 * abs(v)) * smoothstep(0., .15, uAge);
  vec3 yellow = mix(hex(0x8f8145), hex(0xb0a064), clamp(.5 + spot, 0., 1.));
  vec3 brown = mix(hex(0x5e4630), hex(0xa0845c), clamp(.5 + cells * 1.4 + fine * .3, 0., 1.));
  vec3 color = mix(green * .92, yellow, smoothstep(.15, .6, late));
  color = mix(color, brown, smoothstep(.5, .95, late));
  color *= 1. + .05 * cells;

  vec3 through = color * mix(vec3(1.3, 1.4, .5), vec3(1.1, 1., .75), uAge) * (1. - .35 * rib);
  Skin skin = Skin(color, through, .42, mix(.5, .62, uAge), .32, clamp(.86 + h * 30., .55, 1.));
  float key = keyLight(vAt + n * .008 + KEY_WAY * .012, .1), sky = skyLight(vAt + vec3(0., 0., .01), .16);
  outColor = vec4(develop(lit(vAt, n, skin, key, sky)), 1.);
}
`;

const STALK_FRAGMENT = /* glsl */ `
uniform float uAge, uSprout, uLength;
void main() {
  float s = vUV.x * uLength, b = vUV.y * 2. * PI;
  vec3 n = normalize(vNormal), view = normalize(uEye - vAt);
  if (dot(n, view) < 0.) n = -n;
  float streak = noise(vec3(cos(b) * 5., sin(b) * 5., s * 3.)), fine = noise(vec3(cos(b) * 15., sin(b) * 15., s * 7.));
  n = normalize(n + .16 * (fine + streak) * normalize(vAlongV));
  vec3 green = mix(hex(0x4c6c2a), hex(0x87a352), clamp(.5 + streak + fine * .5, 0., 1.));
  // reddish near the soil, as young poppy stems are
  green = mix(green, hex(0x9a5f4a), uSprout > .5 ? mix(.7, .1, vUV.x) : .6 * exp(-s / .22));
  vec3 straw = mix(hex(0x7a6648), hex(0xbda784), clamp(.5 + streak + fine * .6, 0., 1.));
  vec3 color = mix(green, straw, uAge);
  Skin skin = Skin(color, color * mix(vec3(1.2, 1.3, .6), vec3(1.), uAge), .26, .42, .9, 1.);
  float key = keyLight(vAt + n * .008 + KEY_WAY * .014, .06), sky = skyLight(vAt + n * .03, .12);
  outColor = vec4(develop(lit(vAt, n, skin, key, sky)), 1.);
}
`;

const SEPAL_FRAGMENT = /* glsl */ `
uniform float uAge;
void main() {
  float r = vUV.x, a = vUV.y * 2. - 1.;
  vec3 n = -normalize(vNormal), view = normalize(uEye - vAt);
  bool inside = dot(n, view) < 0.;
  if (inside) n = -n;
  float ribs = noise(vec3(a * 9., r * 2., 3.)), spot = noise(vec3(a * 5., r * 8., 7.)), fine = noise(vec3(a * 34., r * 26., 1.));
  n = normalize(n + (.22 * ribs + .2 * fine) * normalize(vAlongV));
  vec3 green = mix(hex(0x46652a), hex(0x8ba65a), clamp(.5 + spot + ribs * .5 + fine * .4, 0., 1.));
  // smooth and pale within
  if (inside) green = mix(hex(0x71863c), hex(0x9aab58), clamp(.5 + ribs, 0., 1.));
  // a paler, papery margin
  green = mix(green, hex(0xb3b981), smoothstep(.9, 1., abs(a)) * .6);
  vec3 color = mix(green, mix(hex(0x3d2c1c), hex(0x7d6343), clamp(.5 + fine + ribs, 0., 1.)), uAge);
  Skin skin = Skin(color, color * vec3(1.3, 1.4, .6), .3, inside ? .35 : .5, .8, inside ? .8 : 1.);
  float key = keyLight(vAt + n * .008 + KEY_WAY * .012, .07), sky = skyLight(vAt + n * .03, .12);
  outColor = vec4(develop(lit(vAt, n, skin, key, sky)), 1.);
}
`;

const POD_FRAGMENT = /* glsl */ `
uniform float uAge, uCrown, uSize;
void main() {
  float s = vUV.x, b = vUV.y * 2. * PI;
  vec3 n = normalize(vNormal), view = normalize(uEye - vAt);
  if (dot(n, view) < 0.) n = -n;
  vec3 round_ = vec3(cos(b), sin(b), s * 2.);
  float mottle = noise(round_ * 4.), streak = noise(vec3(round_.xy * 14., s * 5.)), fine = noise(round_ * 30.);
  vec3 green = mix(hex(0x566b48), hex(0x9caa82), clamp(.5 + mottle + streak * .5, 0., 1.));
  vec3 straw = mix(hex(0x6f573a), hex(0xc4ad86), clamp(.5 + mottle * .6 + streak * .9, 0., 1.));
  vec3 color = mix(green, straw, uAge);
  float open = 1.;
  if (uCrown > .5) {
    float k = min(s / .82, 1.);
    float ray = cos(b * 5.) * cos(b * 5.);
    // each ray is a velvety ridge
    float velvet = smoothstep(.6, .85, ray) * smoothstep(.02, .14, k) * (1. - smoothstep(.9, .98, k)) * step(s, .82);
    color = mix(color, mix(hex(0x33202f), hex(0x4a3220), uAge) * (1. + fine * .8), velvet * .92);
    open = s > .82 ? .55 : mix(.6, 1., ray);
  } else {
    // shaded under the crown
    open = 1. - .5 * smoothstep(.78, 1., s);
  }
  n = normalize(n + .16 * (streak + fine) * normalize(vAlongV) + .1 * fine * normalize(vAlongU));
  Skin skin = Skin(color, color, .08, .45, .8, open);
  float key = keyLight(vAt + n * .01 + KEY_WAY * .014, .07), sky = skyLight(vAt + n * .04, .1);
  outColor = vec4(develop(lit(vAt, n, skin, key, mix(.5, 1., sky))), 1.);
}
`;

const STAMEN_FRAGMENT = /* glsl */ `
uniform float uLimp, uAnther;
void main() {
  vec3 n = normalize(vNormal), view = normalize(uEye - vAt);
  if (dot(n, view) < 0.) n = -n;
  vec3 color;
  if (uAnther > .5) {
    float dust = noise(vec3(vUV * vec2(16., 22.), vTone * 40.));
    color = mix(hex(0x120c14), hex(0x3d2f3f), clamp(vTone * .7 + dust * .9, 0., 1.));
    color = mix(color, hex(0x3a281c), uLimp);
    n = normalize(n + dust * .35);
  } else {
    color = mix(hex(0x3a2436), hex(0x6b4c33), uLimp);
  }
  Skin skin = Skin(color, color, .1, .5, .8, 1.);
  float key = keyLight(vAt + KEY_WAY * .02, .05), sky = skyLight(vAt + vec3(0., 0., .02), .1);
  outColor = vec4(develop(lit(vAt, n, skin, key, mix(.6, 1., sky))), 1.);
}
`;

const EARTH = /* glsl */ `
// lumpy and gritty all the way down, as far as the pixels can show it
vec3 earth(vec3 p, inout vec3 n, float tone, float footprint) {
  float coarse = 1. - smoothstep(.3, .9, footprint * 70.), fine = 1. - smoothstep(.3, .9, footprint * 190.);
  vec4 lumps = grained(p * 70.), grit = fine > .01 ? grained(p * 190.) : vec4(0.);
  vec3 slope = lumps.yzw * .6 * coarse + grit.yzw * .76 * fine;
  n = normalize(n - (slope - dot(slope, n) * n));
  vec3 color = mix(hex(0x17100b), hex(0x3f2f22), clamp(.45 + (lumps.x + .5 * grit.x) * .8, 0., 1.));
  return mix(color, hex(0x6b5643), tone * .55);
}
`;

const EARTH_FRAGMENT = /* glsl */ `
void main() {
  vec3 n = normalize(vNormal);
  float footprint = length(fwidth(vAt)), r = length(vAt.xy);
  // clods, further out than the crumbs go
  float clods = 1. - smoothstep(.3, .9, footprint * 20.);
  if (clods > .01) {
    vec4 clod = grained(vec3(vAt.xy, 0.) * 20.);
    n = normalize(n + vec3(sign(clod.x) * clod.yz * .22 * clods, 0.));
  }
  float planted = smoothstep(2.4, 4.6, vAt.y + 1.4 * noise(vec3(vAt.xy * .7, 1.)));
  // its grain is stretched away from us: we see it so nearly edge on that it would look combed
  vec3 color = earth(vAt * vec3(1., .3, 1.), n, .15 + .5 * noise(vec3(vAt.xy * 2.3, 8.)), footprint) * .8;
  // moss in the damper hollows, away from the plant
  if (r > 1.4 && planted < .9) {
    float moss = noise(vec3(vAt.xy * .8, 4.)) + .45 * noise(vec3(vAt.xy * 3.1, 6.)) + .3 * noise(vec3(vAt.xy * 13., 7.)) + .5 * noise(vec3(vAt.xy * 34., 2.));
    moss = smoothstep(.2, .42, moss) * smoothstep(1.4, 2.4, r);
    color = mix(color, mix(hex(0x23291a), hex(0x4a5030), clamp(.5 + noise(vAt * 55.), 0., 1.)), moss * .75);
  }
  // shaded under the planting
  n = normalize(mix(n, vec3(0., 0., 1.), planted * .85));
  color = mix(color, mix(hex(0x39432a), hex(0x5d6840), clamp(.5 + .3 * noise(vec3(vAt.xy * vec2(40., 9.), 1.)) + .6 * noise(vec3(vAt.xy * .5, 9.)), 0., 1.)), planted * .9);
  Skin skin = Skin(color, color, 0., .9, .12, mix(.5, .8, smoothstep(1., 3., r)));
  float key = keyLight(vAt + n * .012, .16), sky = skyLight(vAt + vec3(0., 0., .01), .16);
  outColor = vec4(settle(lit(vAt, n, skin, key, sky), vAt), 1.);
}
`;

const CRUMB_FRAGMENT = /* glsl */ `
in vec3 vAt, vNormal, vGrain;
in float vTone, vOpen;
flat in float vKind;
void main() {
  vec3 n = normalize(vNormal);
  vec3 color = earth(vGrain, n, vTone * vTone, length(fwidth(vGrain)));
  if (vKind > .5) {
    color = vKind < 1.5 ? mix(hex(0x5a5147), hex(0x94897a), vTone) : mix(hex(0x5e4427), hex(0xa58352), vTone);
    color *= 1. + .4 * noise(vGrain * 90.);
  }
  Skin skin = Skin(color, color, 0., .85, mix(.2, .6, min(vKind, 1.)), mix(.3, 1., vOpen));
  float key = keyLight(vAt + n * .01 + KEY_WAY * .008, .07), sky = skyLight(vAt + vec3(0., 0., .008), .13);
  outColor = vec4(settle(lit(vAt, n, skin, key * mix(.4, 1., vOpen), sky), vAt), 1.);
}
`;

const HAIR_FRAGMENT = /* glsl */ `
in vec4 vHair;
void main() {
  outColor = vec4(develop(vHair.rgb), vHair.a);
}
`;

/** The planting: thin curved blades and leaves, each a copy of one strip. */
const BLADE_VERTEX = /* glsl */ `
layout(location = 0) in vec2 aUV;
// where it's rooted and how long it is; its width, and which way and how far it leans and bends;
// whether it's grass, a leaf or a stem, its tone, some chance, and how far it's turned
layout(location = 2) in vec4 aRoot;
layout(location = 3) in vec4 aShape;
layout(location = 4) in vec4 aLook;
uniform mat4 uView;
uniform float uFocal;
uniform vec2 uBreeze;
out vec3 vAt, vNormal;
out vec2 vUV;
flat out vec4 vLook;
void main() {
  float s = aUV.x, bend = aShape.w, lean = aShape.z;
  vec2 way = vec2(cos(aShape.y), sin(aShape.y));
  float angle = lean + bend * s;
  vec2 along = vec2(cos(lean) - cos(angle), sin(angle) - sin(lean)) / bend * aRoot.w;
  vec3 p = aRoot.xyz + vec3(way * along.x, along.y);
  // the air moves the tops, each a little differently
  p.xy += uBreeze * (p.z * p.z) * (.5 + .5 * aLook.z) * .5;
  vec3 ahead = vec3(way * sin(angle), cos(angle));
  vec3 side = vec3(-way.y, way.x, 0.);
  vec3 face = cross(ahead, side);
  side = side * cos(aLook.w) + face * sin(aLook.w);
  float kind = aLook.x;
  float width = kind < .5 ? pow(1. - s, .75) * (.6 + .4 * smoothstep(0., .3, s))
    : kind < 1.5 ? pow(max(sin(PI * pow(s, .8)), 0.), .85) + .04
    : 1. - .6 * s;
  vec4 clip = uView * vec4(p, 1.);
  // never much thinner than a pixel, so it doesn't break up
  p += side * (aUV.y * 2. - 1.) * max(aShape.x * width, .42 * clip.w / uFocal * step(s, .98));
  gl_Position = uView * vec4(p, 1.);
  vAt = p;
  vNormal = cross(ahead, side);
  vUV = aUV;
  vLook = aLook;
}
`;

const BLADE_FRAGMENT = /* glsl */ `
in vec3 vAt, vNormal;
in vec2 vUV;
flat in vec4 vLook;
void main() {
  vec3 n = normalize(vNormal), view = normalize(uEye - vAt);
  if (dot(n, view) < 0.) n = -n;
  float facing = dot(n, KEY_WAY), tone = vLook.y;
  vec3 color = mix(vec3(.40, .46, .29), vec3(.62, .66, .44), tone);
  // the sun is behind them, so those turned from us to it glow
  color = mix(color, vec3(.80, .79, .52), smoothstep(.0, -.9, facing) * .5);
  color *= .92 + .12 * max(facing, 0.);
  // a pale line down the middle of each leaf, and darker down among the stems
  float across = abs(vUV.y - .5) * 2.;
  if (vLook.x > .5 && vLook.x < 1.5) color *= 1. + .1 * (1. - smoothstep(.04, .1 + fwidth(across), across)) - .05 * across;
  float up = smoothstep(-.05, .75, vAt.z + .2 * vUV.x);
  if (vLook.x > .5) up = max(up, .25 + .6 * vUV.x);
  color = mix(vec3(.25, .30, .17), color, up);
  outColor = vec4(mix(color, air(-view), .04 + .96 * haze(vAt)) + dither(), 1.);
}
`;

// ---- putting them together

export interface Shader {
  vertex: string;
  fragment: string;
}

interface Sheet {
  surface: string;
  fragment: string;
  // how far apart to look when working out which way the surface faces
  eps?: string;
  stamens?: boolean;
}

const SHEETS = {
  sky: { surface: SKY, fragment: SKY_FRAGMENT },
  earth: {
    surface: GROUND + EARTH_SHEET,
    fragment: EARTH + EARTH_FRAGMENT,
    eps: ".004, .004",
  },
  petal: {
    surface: CURVE + GROUND + FALL + PETAL,
    fragment: PETAL_FRAGMENT,
    eps: ".006, .006",
  },
  sepal: { surface: GROUND + FALL + SEPAL, fragment: SEPAL_FRAGMENT },
  leaf: {
    surface: CURVE + GROUND + LEAF,
    fragment: LEAF_FRAGMENT,
    eps: ".004, .02",
  },
  stalk: { surface: CURVE + STALK, fragment: STALK_FRAGMENT },
  pod: { surface: POD, fragment: POD_FRAGMENT, eps: ".006, .003" },
  filament: {
    surface: STAMEN + FILAMENT,
    fragment: STAMEN_FRAGMENT,
    eps: ".05, .05",
    stamens: true,
  },
  anther: {
    surface: STAMEN + ANTHER,
    fragment: STAMEN_FRAGMENT,
    eps: ".05, .05",
    stamens: true,
  },
} satisfies Record<string, Sheet>;

export type SheetName = keyof typeof SHEETS;

const SHADOW_FRAGMENT = HEAD + "void main() {}\n";

function fragment(body: string, taps: number) {
  return (
    HEAD +
    `#define TAPS ${taps}\n#define SEARCH ${Math.ceil(taps * 0.6)}\n` +
    GRAIN +
    LIGHT +
    FRAGMENT_HEAD +
    body
  );
}

/** A sheet's shaders: to be seen, or only to cast a shadow. */
export function sheetShader(
  name: SheetName,
  taps: number,
  shadow: boolean
): Shader {
  const sheet: Sheet = SHEETS[name];
  const vertex =
    HEAD +
    (shadow ? "#define DEPTH\n" : "") +
    (sheet.stamens ? "#define STAMENS\n" : "") +
    (name === "petal" ? "#define PETALS\n" : "") +
    `#define EPS ${sheet.eps ?? ".01, .01"}\n` +
    NOISE +
    sheet.surface +
    SHEET_MAIN;
  return {
    vertex,
    fragment: shadow
      ? SHADOW_FRAGMENT
      : fragment(SHEET_FRAGMENT + sheet.fragment, taps),
  };
}

export function crumbShader(taps: number, shadow: boolean): Shader {
  return {
    vertex: HEAD + (shadow ? "#define DEPTH\n" : "") + CRUMB_VERTEX,
    fragment: shadow ? SHADOW_FRAGMENT : fragment(EARTH + CRUMB_FRAGMENT, taps),
  };
}

/** The shaders for the planting behind. */
export function bladeShader(): Shader {
  return {
    vertex: HEAD + BLADE_VERTEX,
    fragment: fragment(BLADE_FRAGMENT, 1),
  };
}

const HOSTS = {
  stalk: CURVE + STALK,
  sepal: GROUND + FALL + SEPAL,
  leaf: CURVE + GROUND + LEAF,
};

export type HairHost = keyof typeof HOSTS;

/** The bristles on a part of the plant. */
export function hairShader(host: HairHost): Shader {
  return {
    vertex:
      HEAD +
      "#define VERTEX\n" +
      // which way is out: the bud's shell is wound the opposite way to the stem
      `#define SIDE ${host === "sepal" ? "-1." : "1."}\n` +
      NOISE +
      HOSTS[host] +
      LIGHT +
      HAIR_MAIN,
    fragment: fragment(HAIR_FRAGMENT, 1),
  };
}
