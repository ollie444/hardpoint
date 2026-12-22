// GLSL for the 3D pixel art test scene. Everything is drawn by three small programs (instanced models, single
// meshes, ground) into a low-resolution target that holds colour, view normal and depth, then outlined, given its
// glow and enlarged by a whole number. Colours are plain sRGB values all the way through, so a hex here is the hex
// on screen.

export const MAX_DECALS = 24;

export const NOISE = /* glsl */ `
float hash1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash3(vec3 p){ p = fract(p * vec3(127.1, 311.7, 74.7)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
vec2 hash2(vec2 p){ return vec2(hash1(p), hash1(p + 17.17)); }
float noise2(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1, 0)), f.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), f.x), f.y);
}
float noise3(vec3 p){
  vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = mix(mix(hash3(i), hash3(i + vec3(1,0,0)), f.x), mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x), f.y);
  float b = mix(mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x), mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x), f.y);
  return mix(a, b, f.z);
}`;

// Hard sun shadow, then light in flat steps. Shade is a tint towards the sky's colour, never plain black.
export const LIGHT = /* glsl */ `
uniform vec3 uSun;
uniform vec3 uShadeTint;
uniform sampler2D uShadowMap;
uniform mat4 uShadowMat;
float sunlit(vec3 wp, vec3 n){
  vec3 s = (uShadowMat * vec4(wp + n * 0.2, 1.0)).xyz * 0.5 + 0.5;
  if (any(lessThan(s.xy, vec2(0.0))) || any(greaterThan(s.xy, vec2(1.0)))) return 1.0;
  return s.z - 0.0012 > texture(uShadowMap, s.xy).r ? 0.0 : 1.0;
}
vec3 stepped(vec3 base, vec3 n, float sun, out float level){
  float l = dot(n, uSun) * sun;
  if (l > 0.74) { level = 1.0; return min(base * vec3(1.16, 1.13, 1.05), 1.0); }
  if (l > 0.40) { level = 0.75; return base; }
  if (l > 0.06) { level = 0.45; return base * mix(vec3(1.0), uShadeTint, 0.45); }
  level = 0.0;
  return base * uShadeTint * (n.y > 0.6 ? 1.12 : 0.92);
}`;

export const OUT = /* glsl */ `
layout(location = 0) out vec4 oColor;  // rgb, a = glow
layout(location = 1) out vec4 oNormal; // view normal xy, light level, a = takes outlines
uniform mat4 viewMatrix;
void put(vec3 c, float glow, vec3 worldN, float level, float outlined){
  vec3 v = normalize(mat3(viewMatrix) * worldN);
  oColor = vec4(c, glow);
  oNormal = vec4(v.xy * 0.5 + 0.5, level, outlined);
}`;

export const HEAD = "precision highp float;\nprecision highp int;\n";

// ---- instanced models: trees, rocks, tufts, debris ----

export const PLACE = /* glsl */ `
in vec4 iPos; in vec4 iRot; in vec4 iTint; in vec4 iAnim; // iPos.w scale, iTint.a glow, iAnim: frame, charge, -, seed
uniform mat4 viewMatrix, projectionMatrix;
vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }`;

const RIG = PLACE + /* glsl */ `
in vec3 position; in vec3 normal; in vec3 aCol; in vec2 aMat; // aMat: tint, leaf
void rig(out vec3 p, out vec3 n){ p = qrot(iRot, position * iPos.w) + iPos.xyz; n = qrot(iRot, normal); }`;

export const modelVert = HEAD + RIG + /* glsl */ `
out vec3 vN, vW, vL, vC; out float vLeaf, vGlow, vSeed;
void main(){
  vec3 p, n; rig(p, n);
  vN = n; vW = p; vL = position; vLeaf = aMat.y; vGlow = iTint.a; vSeed = iAnim.w;
  vC = mix(aCol, aCol * iTint.rgb, aMat.x) * (0.94 + 0.12 * fract(iAnim.w * 7.3));
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const modelDepthVert = HEAD + RIG + /* glsl */ `
void main(){ vec3 p, n; rig(p, n); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;

export const modelFrag = HEAD + NOISE + LIGHT + OUT + /* glsl */ `
in vec3 vN, vW, vL, vC; in float vLeaf, vGlow, vSeed;
uniform vec3 uLeaf[4];
uniform float uOutline, uFlat;
void main(){
  vec3 n = normalize(vN);
  if (vGlow > 0.5) { put(vC, 1.0, n, 1.0, 0.0); return; }
  float level;
  if (vLeaf > 0.0) {
    // Foliage: clumps of leaves a couple of pixels wide, each picking one of four greens.
    vec3 cell = floor(vL * 3.6 + vSeed * 31.0);
    float h = hash3(cell);
    float rim = abs((mat3(viewMatrix) * n).z);
    if (rim < 0.34 && h > 0.45) discard;
    float l = dot(n, uSun) * sunlit(vW, n) * 0.9 + n.y * 0.18 + (h - 0.5) * 0.62;
    int i = l > 0.72 ? 3 : l > 0.40 ? 2 : l > 0.10 ? 1 : 0;
    vec3 c = uLeaf[i] * (vLeaf > 1.5 ? vec3(0.80, 0.90, 1.06) : vec3(1.0));
    put(i == 3 && vLeaf > 1.5 ? c * 0.92 : c, 0.0, n, float(i) / 3.0, 0.0);
    return;
  }
  float s = sunlit(vW, uFlat > 0.5 ? vec3(0, 1, 0) : n);
  vec3 c;
  if (uFlat > 0.5) { level = s; c = s > 0.5 ? vC : vC * uShadeTint; }
  else c = stepped(vC, n, s, level);
  put(c, 0.0, n, level, uOutline);
}`;

// ---- soldiers ----

const BONES = PLACE + /* glsl */ `
in vec3 position; in vec3 normal; in vec4 aCol; in vec4 aThin; // aCol.a material; aThin: offset from a centre line, bone
uniform sampler2D uBones; uniform float uPx;
void rig(out vec3 p, out vec3 n){
  int tag = int(aThin.w + 0.5), need = tag / 32, b = (tag - need * 32) * 3, r = int(iAnim.x + 0.5);
  vec4 x = texelFetch(uBones, ivec2(b, r), 0), y = texelFetch(uBones, ivec2(b + 1, r), 0), z = texelFetch(uBones, ivec2(b + 2, r), 0);
  mat3 turn = transpose(mat3(x.xyz, y.xyz, z.xyz));
  p = turn * position + vec3(x.w, y.w, z.w); n = turn * normal;
  float thin = length(aThin.xyz);
  if (thin > 0.0) p += turn * aThin.xyz * max(1.0, uPx * 0.62 / (thin * iPos.w)); // never under a pixel across
  if (need > 0 && uPx * 1000.0 > float(need)) p = vec3(0.0); // trim too fine for this view: folded away
  p = qrot(iRot, p * iPos.w) + iPos.xyz; n = qrot(iRot, n);
}`;

export const soldierVert = HEAD + BONES + /* glsl */ `
out vec3 vN, vW; out vec3 vC; flat out vec4 vKind; flat out float vFlash, vFoe; // vKind: material, slim, charge, seed
void main(){
  vec3 p, n; rig(p, n); vFoe = iAnim.z; vN = n; vW = p; vC = iTint.a < 0.0 ? iTint.rgb * (0.72 + 0.5 * dot(aCol.rgb, vec3(0.3, 0.5, 0.2))) : aCol.rgb * iTint.rgb; vFlash = max(iTint.a, 0.0); // a glow below 0 turns the whole figure to one stuff
  vKind = vec4(iTint.a < 0.0 && aCol.a < 1.5 ? 0.0 : aCol.a, dot(aThin.xyz, aThin.xyz) > 0.0 ? 1.0 : 0.0, iAnim.y, iAnim.w);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;
export const soldierDepthVert = HEAD + BONES + /* glsl */ `
void main(){ vec3 p, n; rig(p, n); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0); }`;

export const soldierFrag = HEAD + LIGHT + OUT + /* glsl */ `
in vec3 vN, vW; in vec3 vC; flat in vec4 vKind; flat in float vFlash, vFoe; uniform float uPx;
void main(){
  vec3 n = normalize(vN), c = vC;
  if (vKind.x > 2.5) { put(mix(c, vec3(1.0, 0.92, 1.0), vKind.z * 0.6), vKind.z > 0.05 ? 1.0 : 0.0, n, 1.0, 0.1); return; }
  // Shade cast by other things only, looked up a little way towards the sun. A figure this small shading itself
  // from a shadow map is just speckle: its own form comes from the light on its surfaces.
  float s = sunlit(vW + uSun * 0.8, n), l = dot(n, uSun);
  if (vKind.x > 1.5) { float t = fract(vKind.w * 5.7); c *= t < 0.45 ? vec3(1.0) : t < 0.7 ? vec3(0.84, 0.76, 0.72) : t < 0.88 ? vec3(0.62, 0.52, 0.50) : vec3(0.46, 0.37, 0.38); }
  else if (vKind.x < 0.5) c *= 0.95 + 0.1 * fract(vKind.w * 7.3);
  float level = l > 0.4 ? 1.0 : l > 0.05 ? 0.5 : 0.0;
  if (vKind.y > 0.5) {
    // Shafts, blades and bows are a pixel or two across: one flat tone each, or a rank of pikes turns to barcode.
    bool blade = vKind.x > 0.5;
    c *= s < 0.5 ? (blade ? vec3(0.62, 0.64, 0.76) : uShadeTint) : uPx > 0.03 || l > -0.1 ? vec3(1.0) : blade ? vec3(0.74, 0.76, 0.84) : vec3(0.76, 0.70, 0.78);
  } else if (vKind.x > 0.5 && vKind.x < 1.5) {
    // Polished metal: more contrast than cloth, and one hard glint where the sun bounces to the eye.
    vec3 eye = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
    float glint = dot(n, normalize(uSun + eye));
    c = s < 0.5 ? c * mix(uShadeTint, vec3(0.7), 0.3) * (glint > 0.9 ? 1.25 : l > 0.2 ? 1.0 : 0.8)
      : glint > 0.965 && uPx < 0.085 ? mix(c, vec3(1.0), 0.85) : l > 0.62 ? c * 1.08 : l > 0.28 ? c * vec3(0.84, 0.85, 0.88) : l > -0.05 ? c * vec3(0.62, 0.64, 0.72) : c * vec3(0.45, 0.46, 0.58);
  } else {
    c = s < 0.5 ? c * uShadeTint * (l > 0.35 ? 1.08 : 0.86)
      : l > 0.80 ? mix(c, vec3(1.0, 0.96, 0.80), 0.20) : l > 0.36 ? c : l > 0.02 ? c * vec3(0.78, 0.73, 0.84) : c * vec3(0.57, 0.52, 0.70);
  }
  c = mix(c, vec3(1.0, 0.97, 0.9), vFlash); // just hit
  put(min(c, 1.0), 0.0, n, level * s, vKind.y > 0.5 ? 0.1 : vFoe > 0.5 ? 0.42 : 0.3); // 0.3 asks for a contour, 0.42 for a red one, 0.1 is too slim for one
}`;

// ---- single meshes: the giant's slabs and the beam ----

export const meshVert = HEAD + /* glsl */ `
in vec3 position; in vec3 normal; in vec4 aCol; in float aSeed; // aCol.a = glow
uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
out vec3 vN, vW, vL; out vec4 vC; out float vSeed;
void main(){
  vec4 w = modelMatrix * vec4(position, 1.0);
  vN = mat3(modelMatrix) * normal; vW = w.xyz; vL = position; vC = aCol; vSeed = aSeed;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
export const meshDepthVert = HEAD + /* glsl */ `
in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
void main(){ gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0); }`;

export const meshFrag = HEAD + NOISE + LIGHT + OUT + /* glsl */ `
in vec3 vN, vW, vL; in vec4 vC; in float vSeed;
uniform float uCharge;
uniform vec4 uStain; // what covers it, and how much of it
void main(){
  vec3 n = normalize(vN);
  if (vC.a > 0.5) {
    // Energy: white where it faces the camera, its colour at the edges.
    float f = (mat3(viewMatrix) * n).z;
    put(f > 0.82 - uCharge * 0.35 ? vec3(0.94, 1.0, 1.0) : f > 0.4 ? mix(vC.rgb, vec3(1.0), 0.35) : vC.rgb, 1.0, n, 1.0, 0.0);
    return;
  }
  vec3 c = vC.rgb, q = vL + vSeed * 13.7;
  float blotch = noise3(q * 0.32);
  c *= blotch > 0.60 ? vec3(1.09, 1.06, 1.0) : blotch < 0.36 ? vec3(0.90, 0.91, 0.96) : vec3(1.0);
  if (noise3(q * 1.5 + 9.0) > 0.77) c *= 0.88;
  float crack = abs(noise3(q * 0.42 + 40.0) - 0.5);
  if (crack < 0.012 && noise3(q * 0.2 + 5.0) > 0.42) c *= vec3(0.62, 0.60, 0.70);
  if (uStain.a > 0.0 && noise3(q * 0.34 + 70.0) < uStain.a) c = mix(c, uStain.rgb, 0.74);
  float level; c = stepped(c, n, sunlit(vW, n), level);
  put(c, 0.0, n, level, 1.0);
}`;

// ---- ground ----

export const groundVert = HEAD + /* glsl */ `
in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

/** The ground, with places for a scene to add to it: `sides` for faces that aren't the top, `wet` before the shade, `marks` over it. */
const groundWith = (at: string, declare = "", sides = "", wet = "", marks = "", outlined = "0.0") => HEAD + NOISE + LIGHT + OUT + /* glsl */ `
in vec3 vW;
${declare}
uniform vec3 uGround[4];
uniform vec3 uDirt[3];
uniform vec3 uSpeck[2];
uniform float uPx;
uniform vec2 uBoss;
uniform vec4 uDecal[${MAX_DECALS}]; // x, z, radius, on
uniform vec4 uTele;                 // circle: x, z, radius, progress
uniform vec4 uArc;                  // band round the giant: radius, from, to, progress
uniform vec4 uRing;                 // shock ring: x, z, radius, strength
void main(){
  vec2 p = ${at};
  ${sides}
  float wob = noise2(p * 0.55) - 0.5, fine = noise2(p * 1.7) - 0.5;
  float f = noise2(p * 0.045) * 0.62 + noise2(p * 0.11 + 7.0) * 0.38 + wob * 0.07;
  vec3 c = f > 0.62 ? uGround[3] : f > 0.485 ? uGround[2] : f > 0.36 ? uGround[1] : uGround[0];

  // Bare earth: a path up to the giant and the ground it has trampled.
  float path = abs(p.x - 5.0 * sin(p.y * 0.07 + 0.6)) - 1.5 - wob * 2.2 + (p.y < uBoss.y ? 9.0 : 0.0);
  float yard = (length(p - uBoss) - 10.0 - (noise2(p * 0.23 + 3.0) - 0.5) * 11.0) * 0.6;
  float bare = min(path, yard);
  if (bare < 0.0) c = bare > -0.45 ? uDirt[2] : noise2(p * 0.4 + 20.0) > 0.60 ? uDirt[0] : uDirt[1];
  // Craters: the nearest one wins, so overlapping scars join up and share one rim.
  float scar = 9.0;
  for (int i = 0; i < ${MAX_DECALS}; i++) if (uDecal[i].w > 0.5) scar = min(scar, (length(p - uDecal[i].xy) - uDecal[i].z) / min(uDecal[i].z, 2.6) );
  scar += wob * 0.34 + fine * 0.14;
  if (scar < -0.55) c = uDirt[0] * vec3(0.72, 0.70, 0.80); else if (scar < -0.16) c = uDirt[0]; else if (scar < 0.0) c = uDirt[2];

  // Single-pixel specks, pinned to the world so they hold still while the camera pans.
  vec2 id = floor(p / 1.25), h = hash2(id), at = (id + 0.1 + 0.8 * h) * 1.25;
  if (length(p - at) < uPx * 0.72 && h.x > 0.30) c = bare < 0.0 ? uDirt[h.y > 0.5 ? 2 : 0] : uSpeck[h.y > 0.45 ? 1 : 0];

  ${wet}
  float s = sunlit(vW, vec3(0, 1, 0));
  if (s < 0.5) c *= uShadeTint;

  // Danger marks sit on top of the shade so they always read.
  vec3 red = vec3(0.84, 0.15, 0.15), orange = vec3(1.0, 0.62, 0.24);
  if (uTele.w > 0.0) {
    float d = length(p - uTele.xy);
    if (d < uTele.z) c = mix(c, red, d < uTele.z * uTele.w ? 0.80 : 0.46);
    if (abs(d - uTele.z) < uPx * 0.95 || abs(d - uTele.z * uTele.w) < uPx * 0.6) c = orange;
  }
  if (uArc.w > 0.0) {
    vec2 v = p - uBoss; float a = atan(v.x, v.y), d = abs(length(v) - uArc.x) - 1.7;
    if (a > uArc.y && a < uArc.z) {
      if (d < 0.0) c = mix(c, red, a < mix(uArc.y, uArc.z, uArc.w) ? 0.80 : 0.46);
      if (abs(d) < uPx * 0.95) c = orange;
    }
  }
  if (uRing.w > 0.0 && abs(length(p - uRing.xy) - uRing.z) < 0.16 + 0.5 * uRing.w) c = mix(c, vec3(1.0, 0.97, 0.86), 0.45 + 0.45 * uRing.w);
  ${marks}
  put(c, 0.0, vec3(0, 1, 0), s, ${outlined});
}`;
export const groundFrag = groundWith("vW.xz");

// ---- the elementalists' ground: it rises, is left muddy, wet or burnt, and shows where a blow will land ----

export const MAX_POOLS = 16, MAX_ZONES = 36, MAX_HEROES = 4, MAX_STORMS = 5;

/** The ground for the game. `vG` is where a point lies when the ground is at rest, so grass keeps its pattern as it rises. */
export const earthFrag = groundWith("vG", /* glsl */ `
in vec3 vN; in vec2 vG; in float vDeep; // how far under the turf
uniform vec4 uPoolLine[${MAX_POOLS}];   // from x, z, to x, z
uniform vec4 uPoolLook[${MAX_POOLS}];   // half width; how fresh; 0 mud, 1 water, 2 burnt, 3 ice; 1 if its ends are round
uniform vec4 uStorm[${MAX_STORMS}];  // rain clouds and other shade: x, z, radius, how dark
uniform vec4 uAim;    // x, z, radius, how clear
uniform vec3 uInk;    // colour of the hero's own marks
uniform vec3 uHero[${MAX_HEROES}];  // x, z, radius
uniform vec3 uInks[${MAX_HEROES}];  // each hero's own colour
uniform vec4 uZone[${MAX_ZONES}];   // danger: x, z, reach, how soon it lands from 0 to 1
uniform vec4 uZoneLook[${MAX_ZONES}]; // 0 disc, 1 lane, 2 fan, 3 ring; which way; half its width
uniform vec4 uGlobe;  // a beacon's circle: x, z, radius, how full
uniform vec2 uSweepAt; uniform vec4 uSweep; // the titan's beam: centre; radius, middle angle, half the arc, progress to the right or, below 0, left`, /* glsl */ `
  if (vDeep > 0.02) {
    // A cut through the earth: a lip of turf, then soil with stones in it.
    vec3 n = normalize(vN); float lip = 0.34 + 0.22 * noise2(p * 2.3 + 4.0), level, seam = noise2(vec2(p.x + p.y, vDeep * 1.9) * 1.3);
    vec3 soil = vDeep < lip ? uGround[1] * 0.86 : seam > 0.70 ? uDirt[2] : seam > 0.34 ? uDirt[1] : uDirt[0];
    if (noise2(vec2(p.x - p.y, vDeep) * 2.6 + 30.0) > 0.80 && vDeep > lip) soil = vec3(0.56, 0.55, 0.60);
    soil = stepped(soil, n, sunlit(vW, n), level);
    put(soil, 0.0, n, level, 1.0); return;
  }`, /* glsl */ `
  float pool = 9.0, kind = 0.0, fresh = 0.0;
  for (int i = 0; i < ${MAX_POOLS}; i++) if (uPoolLook[i].y > 0.0) {
    vec4 k = uPoolLook[i]; vec2 a = uPoolLine[i].xy, b = uPoolLine[i].zw - a; float l = max(length(b), 0.01); b /= l;
    vec2 q = p - a; float f = dot(q, b), d = k.w > 0.5 ? length(q - b * clamp(f, 0.0, l)) - k.x : max(abs(dot(q, vec2(-b.y, b.x))) - k.x, max(-f, f - l));
    d += (1.0 - k.y) * 5.0;
    if (d < pool) { pool = d; kind = k.z; fresh = k.y; }
  }
  pool += wob * 1.9 + fine * 0.9;
  if (pool < 0.0) {
    float run = noise2(p * 0.9 + 60.0), fleck = noise2(p * 1.9 + 11.0);
    if (kind > 2.5) {
      c = pool > -0.22 ? vec3(0.95, 1.0, 1.0) : run > 0.60 ? vec3(0.86, 0.96, 1.0) : run > 0.36 ? vec3(0.72, 0.88, 0.97) : vec3(0.60, 0.79, 0.93);
      if (abs(fleck - 0.5) < 0.03) c = vec3(0.98, 1.0, 1.0); // cracks
    } else if (kind > 1.5) {
      c = pool > -0.3 ? vec3(0.34, 0.25, 0.18) : run > 0.55 ? vec3(0.21, 0.17, 0.18) : vec3(0.14, 0.12, 0.14);
      if (fleck > 0.84 && pool < -0.5) c = vec3(0.93, 0.36, 0.12); // embers
    } else if (kind > 0.5) {
      c = pool > -0.22 ? vec3(0.76, 0.93, 0.97) : run > 0.64 ? vec3(0.42, 0.74, 0.92) : run > 0.38 ? vec3(0.27, 0.59, 0.86) : vec3(0.19, 0.46, 0.76);
      if (fleck > 0.82 && pool < -0.6) c = vec3(0.88, 0.98, 1.0);
    } else {
      c = pool > -0.22 ? vec3(0.23, 0.14, 0.11) : run > 0.66 ? vec3(0.52, 0.35, 0.22) : run > 0.40 ? vec3(0.40, 0.26, 0.17) : vec3(0.31, 0.19, 0.14);
      if (fleck > 0.80 && pool < -0.6) c = vec3(0.72, 0.60, 0.46); // where it catches the light
    }
  }
  for (int i = 0; i < ${MAX_STORMS}; i++) if (uStorm[i].w > 0.0 && length(p - uStorm[i].xy) + wob * 2.4 < uStorm[i].z) { c *= mix(vec3(1.0), vec3(0.56, 0.64, 0.80), uStorm[i].w); break; }`, /* glsl */ `
  float ring = abs(length(p - uAim.xy) - uAim.z);
  if (uAim.w > 0.0 && ring < uPx * 0.62) c = mix(c, uInk, uAim.w);
  if (uGlobe.z > 0.0) {
    vec2 q = p - uGlobe.xy; float d = length(q) - uGlobe.z, turn = atan(q.x, q.y) / 6.28319 + 0.5;
    if (abs(d) < uPx * 1.6) c = turn < uGlobe.w ? vec3(1.0, 0.95, 0.62) : mix(c, vec3(1.0, 0.95, 0.62), 0.35);
    else if (d < 0.0) c = mix(c, vec3(1.0, 0.92, 0.55), turn < uGlobe.w ? 0.2 : 0.07);
  }
  for (int i = 0; i < ${MAX_HEROES}; i++) {
    float mine = length(p - uHero[i].xy) - uHero[i].z;
    if (abs(mine) < uPx * 0.62) c = uInks[i]; else if (mine < 0.0) c = mix(c, uInks[i] * vec3(1.0, 0.98, 0.9), 0.24);
  }
  float near = 9.0, full = 0.0;
  for (int i = 0; i < ${MAX_ZONES}; i++) if (uZone[i].w > 0.0) {
    vec4 z = uZone[i], k = uZoneLook[i]; vec2 q = p - z.xy; float l = length(q), d, f;
    float ahead = q.x * sin(k.y) + q.y * cos(k.y), side = abs(q.x * cos(k.y) - q.y * sin(k.y));
    if (k.x < 0.5) { d = l - z.z; f = l - z.z * z.w; }
    else if (k.x < 1.5) { d = max(side - k.z, max(-ahead, ahead - z.z)); f = ahead - z.z * z.w; }
    else if (k.x < 2.5) { d = max(l - z.z, (abs(atan(side, ahead)) - k.z) * max(l, 0.5)); f = l - z.z * z.w; }
    else { d = abs(l - z.z) - k.z; f = abs(l - z.z) - k.z * z.w; }
    if (d < 0.0) full = max(full, f < 0.0 ? 0.80 : 0.46);
    near = min(near, min(abs(d), d < 0.0 ? abs(f) * 1.6 : 9.0));
  }
  if (full > 0.0) c = mix(c, red, full);
  if (near < uPx * 0.95) c = orange;
  if (uSweep.w != 0.0) {
    vec2 v = p - uSweepAt; float a = mod(atan(v.x, v.y) - uSweep.y + 9.42478, 6.28319) - 3.14159, d = abs(length(v) - uSweep.x) - 2.0;
    if (abs(a) < uSweep.z) {
      if (d < 0.0) c = mix(c, red, (uSweep.w > 0.0 ? a : -a) < mix(-uSweep.z, uSweep.z, abs(uSweep.w)) ? 0.80 : 0.46);
      if (abs(d) < uPx * 0.95) c = orange;
    }
  }`, "vN.y < 0.9999 ? 1.0 : 0.0");

const EARTH_OUT = "out vec3 vW, vN; out vec2 vG; out float vDeep;\n";
export const earthVert = HEAD + EARTH_OUT + /* glsl */ `
in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vG = w.xz; vN = vec3(0, 1, 0); vDeep = 0.0; gl_Position = projectionMatrix * viewMatrix * w; }`;

// A lifted section of ground: one mesh of cracked pieces. Each finds its own height from how far out it is and how long
// ago the stomp came; those outside the circle fold away.
const LIFT = HEAD + /* glsl */ `
in vec3 position; in vec3 normal; in vec3 aCell; // its middle, and a number of its own
uniform mat4 viewMatrix, projectionMatrix;
uniform vec4 uLift; // x, z, radius, age
uniform float uTall;
bool lift(out vec3 w, out vec3 n, out vec2 g){
  float out_ = length(aCell.xy) / uLift.z, t = uLift.w - out_ * 0.09 - aCell.z * 0.03;
  float up = t <= 0.0 ? 0.0 : t < 0.12 ? 1.0 - pow(1.0 - t / 0.12, 3.0) : t < 0.55 ? 1.0 + 0.06 * sin((t - 0.12) * 14.0) * (0.55 - t) : 1.0 - smoothstep(0.55, 1.05, t);
  up *= uTall * (1.0 - 0.5 * out_ * out_) * (0.72 + 0.5 * aCell.z);
  bool gone = out_ > 0.86 + 0.2 * aCell.z || up < 0.03;
  vec3 mid = vec3(aCell.x, 0.0, aCell.y), v = position - mid;
  // Each piece leans outwards a little, as if the middle were pushing through.
  vec2 lean = aCell.xy / max(length(aCell.xy), 0.01) * out_ * 0.22 * min(up, 1.0);
  v.xz += lean * v.y * 0.6; v.y -= dot(v.xz, lean);
  n = normalize(vec3(normal.x + lean.x * normal.y, normal.y - dot(normal.xz, lean), normal.z + lean.y * normal.y));
  g = position.xz + uLift.xy; w = gone ? vec3(0.0, -9.0, 0.0) : mid + v + vec3(uLift.x, up, uLift.y);
  return gone;
}
`;
export const liftVert = LIFT + EARTH_OUT + /* glsl */ `
void main(){ lift(vW, vN, vG); vDeep = max(0.0, -position.y) + (normal.y < 0.5 ? 0.021 : 0.0); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0); }`;
export const liftDepthVert = LIFT + /* glsl */ `
void main(){ vec3 w, n; vec2 g; lift(w, n, g); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0); }`;

/** A rolling wave of mud or water: its shape is worked out as it rolls, and this only paints it. */
export const waveVert = HEAD + /* glsl */ `
in vec3 position; in vec3 normal; in vec2 aFlow; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vN, vW; out vec2 vF;
void main(){ vN = normal; vW = position; vF = aFlow; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`;
export const waveFrag = HEAD + NOISE + LIGHT + OUT + /* glsl */ `
in vec3 vN, vW; in vec2 vF; uniform float uTime, uWater;
void main(){
  vec3 n = normalize(gl_FrontFacing ? vN : -vN); float level;
  float s = noise2(vec2(vF.x * 1.1, vF.y * 9.0 + uTime * 6.0)), t = noise2(vec2(vF.x * 0.6 + 9.0, vF.y * 4.0 + uTime * 3.5));
  vec3 c = uWater > 0.5 ? (s > 0.66 ? vec3(0.55, 0.86, 0.96) : t > 0.5 ? vec3(0.22, 0.60, 0.88) : vec3(0.14, 0.43, 0.76)) : s > 0.66 ? vec3(0.62, 0.43, 0.27) : t > 0.5 ? vec3(0.47, 0.31, 0.20) : vec3(0.36, 0.23, 0.16);
  c = stepped(c, n, sunlit(vW, n), level);
  if (vF.y > 0.40 - 0.12 * s && vF.y < 0.58 + 0.12 * t) c = uWater > 0.5 ? (s > 0.40 ? vec3(0.97, 1.0, 1.0) : vec3(0.74, 0.93, 0.98)) : s > 0.45 ? vec3(0.90, 0.80, 0.64) : vec3(0.74, 0.58, 0.41); // the breaking lip
  put(c, 0.0, n, level, 1.0);
}`;

export const depthFrag = HEAD + "out vec4 o; void main(){ o = vec4(1.0); }";

// ---- full-screen passes ----

export const quadVert = HEAD + "in vec3 position; void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }";

export const glowFrag = HEAD + /* glsl */ `
uniform sampler2D uTex; uniform vec2 uDir; uniform vec2 uSize; uniform float uFirst; out vec4 o;
void main(){
  vec2 uv = gl_FragCoord.xy / uSize; vec3 sum = vec3(0.0); float w = 0.0;
  for (int i = -7; i <= 7; i++) {
    float k = exp(-float(i * i) / 18.0); vec4 t = texture(uTex, uv + uDir * float(i));
    sum += (uFirst > 0.5 ? t.rgb * step(0.5, t.a) : t.rgb) * k; w += k;
  }
  o = vec4(sum / w, 1.0);
}`;

export const composeFrag = HEAD + /* glsl */ `
uniform sampler2D uColor, uNormal, uDepth, uGlow;
uniform float uPx, uRange, uOutlines; uniform vec2 uSize; uniform vec3 uSunView, uFoe; out vec4 o;
vec3 nrm(vec2 e){ e = e * 2.0 - 1.0; return vec3(e, sqrt(max(0.0, 1.0 - dot(e, e)))); }
void main(){
  ivec2 at = ivec2(gl_FragCoord.xy), hi = ivec2(uSize) - 1;
  vec4 src = texelFetch(uColor, at, 0), g = texelFetch(uNormal, at, 0);
  vec3 c = src.rgb, n = nrm(g.xy);
  if (uOutlines > 0.5 && g.a > 0.5 && src.a < 0.5) {
    float z = texelFetch(uDepth, at, 0).r * uRange, pale = 0.0, dark = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 d = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1);
      ivec2 q = clamp(at + d, ivec2(0), hi);
      vec4 gq = texelFetch(uNormal, q, 0);
      float dz = texelFetch(uDepth, q, 0).r * uRange - z;                   // positive: that pixel is further away
      float flatDz = dot(n.xy, vec2(d)) * uPx / max(n.z, 0.12);             // what this face's own slope explains
      if (dz - flatDz > 0.9) { if (g.b > 0.6) pale = 1.0; else dark = 1.0; } // the object's own rim
      else if (gq.a > 0.5 && abs(dz) < 1.4) {
        vec3 nq = nrm(gq.xy);
        if (dot(n, nq) < 0.86) {
          float bend = dot(nq - n, vec3(vec2(d) * uPx, -dz));
          bool lighter = dot(n, uSunView) > dot(nq, uSunView);              // one side only: the line stays 1px
          if (bend > 0.0 && lighter) pale = 1.0; else if (bend <= 0.0 && !lighter) dark = 1.0;
        }
      }
    }
    if (pale > 0.5) c = mix(c, vec3(0.93, 0.90, 0.80), g.b > 0.3 ? 0.55 : 0.22);
    else if (dark > 0.5) c *= vec3(0.36, 0.33, 0.46);
  }
  // Soldiers get a thin dark contour on whatever is behind them, which keeps them apart in a crowd. It is drawn
  // outside the figure, so none of its few pixels are spent on it, and it fades out where the feet meet the ground.
  if (uOutlines > 0.5 && src.a < 0.5) {
    float z = texelFetch(uDepth, at, 0).r * uRange, gap = max(0.09, uPx * 2.4), edge = 0.0, foe = 0.0;
    for (int i = 0; i < 4; i++) {
      ivec2 q = clamp(at + (i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1)), ivec2(0), hi);
      float m = texelFetch(uNormal, q, 0).a;
      if (m > 0.2 && m < 0.5 && z - texelFetch(uDepth, q, 0).r * uRange > gap) { edge = 1.0; if (m > 0.36) foe += 1.0; }
    }
    // Bright round the outside of a crowd, dark in the chinks between those standing in it.
    if (foe > 0.5 && !(g.a > 0.2 && g.a < 0.5)) c = foe > 1.5 ? uFoe * vec3(0.42, 0.34, 0.40) : uFoe;
    else if (edge > 0.5) c *= g.a > 0.2 && g.a < 0.5 ? vec3(0.50, 0.45, 0.56) : vec3(0.46, 0.44, 0.52);
  }
  c += texture(uGlow, gl_FragCoord.xy / uSize).rgb * (1.0 - src.a) * 0.95;
  o = vec4(c, 1.0);
}`;

/** Whole-number enlargement. uShift slides the picture by the part of a pixel the camera snap took away. */
// Enlarge from the middle of the screen (uMiddle.xy) and of the picture (uMiddle.zw). Each screen pixel takes the art
// pixels it covers by area: at whole multiples that is one, so edges are hard, and in between no pixel comes out wider
// than its neighbours.
export const blitFrag = HEAD + /* glsl */ `
uniform sampler2D uTex; uniform float uScale; uniform vec2 uShift; uniform vec4 uMiddle; out vec4 o;
vec3 art(ivec2 at){ return texelFetch(uTex, at, 0).rgb; }
void main(){
  vec2 end = (gl_FragCoord.xy + 0.5 - uMiddle.xy + uShift) / uScale + uMiddle.zw, w = min(fract(end) * uScale, 1.0);
  ivec2 b = ivec2(floor(end)), a = b - 1;
  o = vec4(mix(mix(art(a), art(ivec2(b.x, a.y)), w.x), mix(art(ivec2(a.x, b.y)), art(b), w.x), w.y), 1.0);
}`;
