// GLSL for the 3D pixel art test scene. Everything is drawn by three small programs (instanced models, single
// meshes, ground) into a low-resolution target that holds colour, view normal and depth, then outlined, given its
// glow and enlarged by a whole number. Colours are plain sRGB values all the way through, so a hex here is the hex
// on screen.

export const MAX_DECALS = 24;

const NOISE = /* glsl */ `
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
const LIGHT = /* glsl */ `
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

const OUT = /* glsl */ `
layout(location = 0) out vec4 oColor;  // rgb, a = glow
layout(location = 1) out vec4 oNormal; // view normal xy, light level, a = takes outlines
uniform mat4 viewMatrix;
void put(vec3 c, float glow, vec3 worldN, float level, float outlined){
  vec3 v = normalize(mat3(viewMatrix) * worldN);
  oColor = vec4(c, glow);
  oNormal = vec4(v.xy * 0.5 + 0.5, level, outlined);
}`;

const HEAD = "precision highp float;\nprecision highp int;\n";

// ---- instanced models: soldiers, trees, rocks, tufts, arrows, debris ----

/** Limbs swing about their own pivot, so a whole army is one draw call per unit type. */
const RIG = /* glsl */ `
in vec3 position; in vec3 normal; in vec3 aCol; in vec4 aRig; in vec2 aMat; // aRig: pivot, part. aMat: tint, leaf
in vec4 iPos; in vec4 iRot; in vec4 iTint; in vec4 iAnim; // iPos.w scale, iTint.a glow, iAnim: phase, walk, attack, seed
uniform mat4 viewMatrix, projectionMatrix;
uniform int uStyle;
vec3 qrot(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 rx(vec3 v, float a){ float s = sin(a), c = cos(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
void rig(out vec3 p, out vec3 n){
  p = position; n = normal;
  float part = aRig.w, ph = floor(iAnim.x / 0.7854) * 0.7854; // eight held poses a stride, like a sprite
  float sw = sin(ph) * iAnim.y, atk = iAnim.z, a = 0.0; vec3 push = vec3(0.0);
  if (part == 1.0) a = sw * 0.85;
  else if (part == 2.0) a = -sw * 0.85;
  else if (part == 3.0) {
    a = -sw * 0.35;
    if (atk > 0.0) {
      if (uStyle == 0) a = atk < 0.4 ? -2.5 : atk < 0.7 ? 0.5 : -0.4;
      else if (uStyle == 1) { a = 1.15; push.z = atk < 0.4 ? -0.6 : atk < 0.7 ? 1.0 : 0.2; }
      else if (uStyle == 3) a = atk < 0.45 ? -0.45 : 0.6;
    }
  }
  else if (part == 4.0) { a = sw * 0.35; if (uStyle == 2 && atk > 0.0) push.z = atk < 0.5 ? 0.12 : 0.28; }
  p = rx(p - aRig.xyz, a) + aRig.xyz + push; n = rx(n, a);
  p.y += abs(sin(ph)) * 0.12 * iAnim.y;
  p = qrot(iRot, p * iPos.w) + iPos.xyz; n = qrot(iRot, n);
}`;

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
  float level; c = stepped(c, n, sunlit(vW, n), level);
  put(c, 0.0, n, level, 1.0);
}`;

// ---- ground ----

export const groundVert = HEAD + /* glsl */ `
in vec3 position; uniform mat4 modelMatrix, viewMatrix, projectionMatrix; out vec3 vW;
void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`;

export const groundFrag = HEAD + NOISE + LIGHT + OUT + /* glsl */ `
in vec3 vW;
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
  vec2 p = vW.xz;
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
  put(c, 0.0, vec3(0, 1, 0), s, 0.0);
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
uniform float uPx, uRange, uOutlines; uniform vec2 uSize; uniform vec3 uSunView; out vec4 o;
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
  c += texture(uGlow, gl_FragCoord.xy / uSize).rgb * (1.0 - src.a) * 0.95;
  o = vec4(c, 1.0);
}`;

/** Whole-number enlargement. uShift slides the picture by the part of a pixel the camera snap took away. */
export const blitFrag = HEAD + /* glsl */ `
uniform sampler2D uTex; uniform float uScale; uniform vec2 uShift; out vec4 o;
void main(){ o = vec4(texelFetch(uTex, ivec2(floor((gl_FragCoord.xy + uShift) / uScale)) + 1, 0).rgb, 1.0); }`;
