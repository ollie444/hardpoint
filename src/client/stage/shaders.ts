// GLSL for the cinematic stage. Colours are worked in linear light and written to a half-float target; the
// final pass tone-maps, grades and returns to display gamma.

const HEAD = `#version 300 es
precision highp float;
precision highp int;
`;

/** Shared lighting: the key floodlight, ambient, the furnace glow from below, the mechs' own lights, the
 *  searchlight pools, and light thrown by effects (sampled from a blurred copy of the effects layer). */
const LIGHT = `
uniform vec3 uKeyDir;      // direction the key light travels
uniform vec3 uKeyCol;
uniform vec3 uAmb;
uniform vec3 uUnder;       // furnace glow, from below
uniform vec4 uML[6];       // mech lights: xyz, strength
uniform vec3 uMLC[6];
uniform int uNML;
uniform vec4 uSpot[4];     // pool centre xz, radius, strength
uniform vec3 uSpotC[4];
uniform sampler2D uAir;
uniform vec4 uAirMap;      // world x,z -> air uv: (x + a) / b, (z * c + d) / e  packed as (ox, oy, 1/W, 1/H)
uniform float uFore;
uniform vec3 uEye;
uniform float uTime;

vec3 toLin(vec3 c) { return pow(c, vec3(2.2)); }

vec3 airLight(vec3 w, float lod) {
  vec2 uv = vec2((w.x + uAirMap.x) * uAirMap.z, (w.z * uFore + uAirMap.y - 14.0) * uAirMap.w);
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return vec3(0.0);
  vec4 a = textureLod(uAir, uv, lod);
  vec3 c = toLin(a.rgb) * a.a;
  return c * 7.0;
}

vec3 lightAt(vec3 w, vec3 n, float topness) {
  vec3 L = uAmb * (0.55 + 0.45 * max(n.y, 0.0));
  L += uKeyCol * max(dot(n, -uKeyDir), 0.0);
  // the furnace below lights undersides and the lower sides
  L += uUnder * (max(-n.y, 0.0) * 1.2 + (1.0 - abs(n.y)) * 0.35 * clamp(-w.y / 10.0 + 0.4, 0.0, 1.0));
  for (int i = 0; i < 6; i++) {
    if (i >= uNML) break;
    vec3 d = uML[i].xyz - w;
    float dd = dot(d, d);
    float att = uML[i].w * 900.0 / (dd + 260.0);
    L += uMLC[i] * att * (0.35 + 0.65 * max(dot(n, normalize(d)), 0.0));
  }
  for (int i = 0; i < 4; i++) {
    float r = uSpot[i].z;
    float d = length(w.xz - uSpot[i].xy);
    float pool = smoothstep(r, r * 0.35, d) * uSpot[i].w;
    L += uSpotC[i] * pool * (0.3 + 0.7 * topness);
  }
  L += airLight(w, 4.0) * (0.4 + 0.6 * topness);
  return L;
}

vec3 fogged(vec3 c, vec3 w) {
  float dist = length(w - uEye);
  float f = 1.0 - exp(-dist * 0.0009);
  vec3 fogc = vec3(0.003, 0.004, 0.011);
  // below the deck the air turns to furnace haze
  float below = smoothstep(-6.0, -500.0, w.y);
  fogc = mix(fogc, vec3(0.9, 0.26, 0.06), below);
  f = max(f, below * 0.92);
  return mix(c, fogc, f);
}
`;

// ------------------------------------------------------------------------------------------------ prisms

export const PRISM_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec3 aNormal;
layout(location=2) in float aFace;
layout(location=3) in vec4 iPos;     // xyz (top centre), spin angle
layout(location=4) in vec4 iShape;   // rx, height, spin axis angle, rz
layout(location=5) in vec4 iCell;    // atlas x, y, kind (0 plate, 1 block), seam spacing
layout(location=6) in vec4 iSide;    // side rgb (display), emissive
layout(location=7) in vec4 iTint;    // rgb, amount
uniform mat4 uVP;
out vec3 vWorld;
out vec3 vN;
out vec2 vLocal;
out float vH;
out float vFace;
flat out vec4 vCell;
flat out vec4 vSide;
flat out vec4 vTint;
flat out vec2 vCentre;
vec3 rotA(vec3 p, vec3 ax, float a) {
  float c = cos(a), s = sin(a);
  return p * c + cross(ax, p) * s + ax * dot(ax, p) * (1.0 - c);
}
void main() {
  vec3 p = vec3(aPos.x * iShape.x, aPos.y * iShape.y, aPos.z * iShape.w);
  vLocal = p.xz;
  vH = p.y;
  vec3 ax = vec3(cos(iShape.z), 0.0, sin(iShape.z));
  // tumble about a point half-way down the slab
  vec3 c = vec3(0.0, -iShape.y * 0.5, 0.0);
  p = rotA(p - c, ax, iPos.w) + c;
  vec3 n = rotA(normalize(vec3(aNormal.x / iShape.x, aNormal.y, aNormal.z / iShape.w)), ax, iPos.w);
  vec3 w = iPos.xyz + p;
  vWorld = w;
  vN = n;
  vFace = aFace;
  vCell = iCell;
  vSide = iSide;
  vTint = iTint;
  vCentre = iPos.xz;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const PRISM_FS = HEAD + LIGHT + `
uniform sampler2D uAtlas;
uniform sampler2D uDecal;
uniform float uDecalOn;
in vec3 vWorld;
in vec3 vN;
in vec2 vLocal;
in float vH;
in float vFace;
flat in vec4 vCell;
flat in vec4 vSide;
flat in vec4 vTint;
flat in vec2 vCentre;
out vec4 o;
void main() {
  vec3 n = normalize(vN);
  vec3 base;
  float top = 0.0;
  vec4 decal = vec4(0.0);
  if (vFace < 0.5) {
    top = 1.0;
    // the plate's own pixel art, mapped back from the flat view
    vec2 sp = vec2(16.0 + vLocal.x, 9.0 + vLocal.y * uFore) + (vCell.z > 0.5 && vCell.z < 1.5 ? vec2(1.0) : vec2(0.0));
    vec4 t = texelFetch(uAtlas, ivec2(vCell.xy + floor(sp)), 0);
    base = t.a > 0.5 ? t.rgb : vSide.rgb * 1.25;
    // marks, paths and reticles: the flat view's own pixels, painted on the plate they were drawn on
    if (uDecalOn > 0.5 && vCell.z < 0.5) {
      ivec2 c = ivec2(round(vec2(vCentre.x + uAirMap.x, vCentre.y * uFore + uAirMap.y)));
      ivec2 dp = c + ivec2(floor(sp)) - ivec2(16, 9);
      ivec2 sz = textureSize(uDecal, 0);
      if (dp.x >= 0 && dp.y >= 0 && dp.x < sz.x && dp.y < sz.y) decal = texelFetch(uDecal, dp, 0);
    }
  } else if (vFace < 1.5) {
    base = vSide.rgb;
    float d = -vH;
    if (vCell.w > 0.0 && mod(d, vCell.w) < 1.0) base *= 0.55;
    if (d < 1.2) base = base * 1.6 + 0.06;
    base *= mix(1.0, 0.6, clamp(d / 30.0, 0.0, 1.0));
  } else {
    // the underside: darker toward its rim, each slab a little different
    float rr = length(vLocal) / 16.0;
    base = vSide.rgb * mix(0.9, 0.35, smoothstep(0.55, 1.0, rr)) * (0.8 + 0.4 * fract(vCell.x * 0.0137 + vCell.w));
  }
  base = mix(base, vTint.rgb, vTint.a);
  vec3 c = toLin(base);
  vec3 L = lightAt(vWorld, n, top);
  vec3 col = c * L;
  // a cool metal sheen from the key light on the deck
  vec3 v = normalize(uEye - vWorld);
  vec3 h = normalize(v - uKeyDir);
  col += uKeyCol * pow(max(dot(n, h), 0.0), 60.0) * 0.35 * top;
  // hazard plates and hot effects glow on their own
  col += toLin(vSide.rgb) * vSide.a;
  col += toLin(vTint.rgb) * vTint.a * 0.6;
  vec3 fc = fogged(col, vWorld);
  // the marks are the interface: unlit, and bright enough to read
  if (decal.a > 0.0) fc = mix(fc, toLin(decal.rgb) * 1.15, decal.a);
  // undersides smoulder in the furnace's heat
  if (vFace > 1.5) fc += vec3(0.3, 0.065, 0.011) * (1.0 - 0.6 * smoothstep(0.6, 1.0, length(vLocal) / 16.0));
  o = vec4(fc, 1.0);
}`;

// ------------------------------------------------------------------------------------------------ sprites

export const SPRITE_VS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iFoot;    // world xyz, alpha
layout(location=2) in vec4 iRect;    // atlas x, y, w, h
layout(location=3) in vec4 iAnchor; // anchor x, y in the cell, glow, shadow strength
uniform mat4 uVP;
uniform vec3 uR;
uniform vec3 uU;
uniform int uMode;        // 0 sprite, 1 cast shadow, 2 contact blob
uniform vec3 uShadow;     // ground offset per unit of height (x, z) and length scale
uniform vec3 uRh;         // the camera's right, flat on the ground
out vec2 vPx;
out vec2 vCell;
out float vA;
out vec3 vWorld;
flat out vec4 vRect;
flat out float vGlow;
void main() {
  vec2 px = aCorner * iRect.zw;
  float dx = px.x - iAnchor.x;
  float hy = (iAnchor.y - px.y) * ${(1).toFixed(1)};
  vec3 w;
  vA = iFoot.w;
  if (uMode == 1) {
    // the sprite laid on the deck, away from the key light
    float lift = max(iFoot.y, 0.0);
    w = vec3(iFoot.x, 0.08, iFoot.z) + dx * uRh + (hy + lift) * vec3(uShadow.x, 0.0, uShadow.y);
    vA *= iAnchor.w * (iFoot.y < -1.0 ? 0.0 : 1.0 / (1.0 + lift * 0.04));
  } else if (uMode == 2) {
    vec2 q = aCorner * 2.0 - 1.0;
    float s = iRect.z * 0.32;
    w = vec3(iFoot.x, 0.06, iFoot.z) + vec3(q.x * s, 0.0, q.y * s * 0.8);
    vA *= iAnchor.w * (iFoot.y < -1.0 ? 0.0 : 1.0 / (1.0 + max(iFoot.y, 0.0) * 0.05));
  } else {
    w = iFoot.xyz + dx * uR + hy * uU;
  }
  vPx = iRect.xy + px;
  vCell = aCorner;
  vRect = iRect;
  vGlow = iAnchor.z;
  vWorld = w;
  gl_Position = uVP * vec4(w, 1.0);
}`;

export const SPRITE_FS = HEAD + LIGHT + `
uniform sampler2D uAtlas;
uniform int uMode;
uniform vec3 uRimTop;
uniform vec3 uRimSide;
in vec2 vPx;
in vec2 vCell;
in float vA;
in vec3 vWorld;
flat in vec4 vRect;
flat in float vGlow;
out vec4 o;
float al(ivec2 p) {
  ivec2 lo = ivec2(vRect.xy), hi = ivec2(vRect.xy + vRect.zw) - 1;
  if (p.x < lo.x || p.y < lo.y || p.x > hi.x || p.y > hi.y) return 0.0;
  return texelFetch(uAtlas, p, 0).a;
}
void main() {
  if (uMode == 2) {
    vec2 q = vCell * 2.0 - 1.0;
    float d = dot(q, q);
    o = vec4(0.0, 0.0, 0.0, smoothstep(1.0, 0.1, d) * 0.55 * vA);
    return;
  }
  ivec2 ip = ivec2(floor(vPx));
  vec4 t = texelFetch(uAtlas, ip, 0);
  if (uMode == 1) {
    if (t.a < 0.5) discard;
    o = vec4(0.004, 0.003, 0.012, 0.62 * vA);
    return;
  }
  if (t.a < 0.04) discard;
  vec3 c = toLin(t.rgb);
  // the pixel art is lit already: lift it a little under the lights, then rim it
  vec3 L = vec3(0.62) + lightAt(vWorld, vec3(0.0, 0.35, 0.94), 0.0) * 0.32;
  vec3 col = c * L;
  float up = 1.0 - al(ip + ivec2(0, -1));
  float dn = 1.0 - al(ip + ivec2(0, 1));
  float side = max(1.0 - al(ip + ivec2(1, 0)), 1.0 - al(ip + ivec2(-1, 0)));
  col += uRimTop * up * 0.55;
  col += uUnder * dn * 0.5;
  col += uRimSide * side * 0.12;
  col *= 1.0 + vGlow;
  // bright pixels (lamps, muzzles, the hazard of a hot reload) push past white for the bloom
  float lum = dot(t.rgb, vec3(0.3, 0.55, 0.15));
  col += c * smoothstep(0.9, 1.0, lum) * 2.5;
  col = fogged(col, vWorld);
  o = vec4(col, t.a * vA);
}`;

// ------------------------------------------------------------------------------------------------ effects layer

export const AIR_VS = HEAD + `
layout(location=0) in vec3 aPos;
layout(location=1) in vec2 aUV;
uniform mat4 uVP;
out vec2 vUV;
out vec3 vWorld;
void main() {
  vUV = aUV;
  vWorld = aPos;
  gl_Position = uVP * vec4(aPos, 1.0);
}`;

export const AIR_FS = HEAD + `
uniform sampler2D uAir;
in vec2 vUV;
in vec3 vWorld;
out vec4 o;
void main() {
  vec4 t = texture(uAir, vUV);
  if (t.a < 0.02) discard;
  vec3 c = pow(t.rgb, vec3(2.2));
  float lum = dot(t.rgb, vec3(0.3, 0.55, 0.15));
  // sparks, flames and explosions are light: let them burn past white
  c *= 1.0 + 1.8 * smoothstep(0.45, 1.0, lum);
  o = vec4(c, t.a);
}`;

// ------------------------------------------------------------------------------------------------ backdrop

export const FULL_VS = HEAD + `
out vec2 vUV;
out vec2 vNdc;
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  vUV = p;
  vNdc = p * 2.0 - 1.0;
  gl_Position = vec4(vNdc, 0.0, 1.0);
}`;

const NOISE = `
float hash1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float hash3(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash1(i), hash1(i + vec2(1, 0)), u.x), mix(hash1(i + vec2(0, 1)), hash1(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return s;
}
`;

export const SKY_FS = HEAD + NOISE + `
uniform vec3 uEye;
uniform vec3 uF;
uniform vec3 uRr;
uniform vec3 uUr;
uniform float uTanH;
uniform float uAspect;
uniform float uTime;
uniform vec2 uShift;
uniform vec4 uFlood[8];
in vec2 vNdc;
out vec4 o;

const float R = 760.0;
const float RIM = 430.0;
const float FLOOR = -1500.0;

vec3 lava(vec3 p, float t) {
  vec2 q = p.xz * 0.0032;
  float n = fbm(q + vec2(uTime * 0.018, uTime * 0.011));
  float m = fbm(q * 2.7 - vec2(uTime * 0.03, -uTime * 0.02));
  // dark crust, cracked with molten veins
  vec3 c = mix(vec3(0.08, 0.008, 0.003), vec3(0.9, 0.22, 0.04), smoothstep(0.42, 0.78, n));
  float veins = pow(smoothstep(0.6, 0.8, m), 2.0);
  c += vec3(2.6, 1.1, 0.3) * veins;
  float haze = 1.0 - exp(-t * 0.00055);
  return mix(c, vec3(0.75, 0.2, 0.04), haze * 0.55);
}

vec3 wall(vec3 p, float t) {
  float ang = atan(p.z, p.x);
  float u = ang * R;
  float v = p.y;
  vec3 c = vec3(0.0035, 0.004, 0.007);
  vec2 cell = vec2(u / 92.0, v / 58.0);
  vec2 f = fract(cell);
  c *= 0.75 + 0.5 * hash1(floor(cell));
  c *= 1.0 - 0.55 * max(step(f.x, 0.025), step(f.y, 0.04));
  float su = fract(u / 276.0);
  c = mix(c, vec3(0.009, 0.009, 0.013), smoothstep(0.0, 0.01, su) * smoothstep(0.075, 0.065, su));
  float gv = fract((v + 60.0) / 230.0);
  c = mix(c, vec3(0.008, 0.007, 0.009), step(gv, 0.07));
  // windows and lamps, some flickering
  vec2 wc = vec2(u / 27.0, v / 19.0);
  vec2 wi = floor(wc), wf = fract(wc);
  float h = hash1(wi + 3.7);
  float lit = step(0.972, h) * step(0.25, wf.x) * step(wf.x, 0.75) * step(0.3, wf.y) * step(wf.y, 0.7);
  vec3 lamp = h > 0.992 ? vec3(1.0, 0.3, 0.12) : h > 0.983 ? vec3(1.0, 0.75, 0.35) : vec3(0.4, 0.7, 1.0);
  c += lit * lamp * (0.7 + 0.35 * sin(uTime * (2.0 + h * 9.0) + h * 40.0));
  // a hazard band just below the deck
  if (v < -36.0 && v > -78.0) {
    float s = step(0.5, fract((u + v) / 34.0));
    c = mix(c, s > 0.5 ? vec3(0.16, 0.09, 0.006) : vec3(0.002), 0.85);
  }
  // neon rings
  c += vec3(0.1, 0.85, 1.0) * 3.0 * smoothstep(2.5, 0.0, abs(v - 170.0));
  c += vec3(1.0, 0.12, 0.3) * 2.5 * smoothstep(2.5, 0.0, abs(v + 330.0));
  c += vec3(1.0, 0.45, 0.05) * 2.0 * smoothstep(2.5, 0.0, abs(v + 720.0));
  // furnace light climbing the walls, cool light from the rim
  float heat = clamp(-v / -FLOOR, 0.0, 1.0);
  c += vec3(1.0, 0.3, 0.05) * (0.004 + 1.2 * heat * heat * heat);
  c += vec3(0.25, 0.35, 0.7) * 0.012 * smoothstep(0.0, RIM, v);
  float fog = 1.0 - exp(-t * 0.0012);
  vec3 fogc = mix(vec3(0.003, 0.004, 0.011), vec3(0.65, 0.18, 0.04), heat * heat);
  return mix(c, fogc, fog * 0.7);
}

vec3 above(vec3 rd) {
  vec3 c = mix(vec3(0.005, 0.005, 0.013), vec3(0.0006, 0.0006, 0.002), clamp(rd.y * 1.5, 0.0, 1.0));
  vec3 sd = floor(rd * 420.0);
  float s = hash3(sd);
  c += step(0.9975, s) * vec3(0.9, 0.95, 1.0) * (0.5 + 0.5 * sin(uTime * 3.0 + s * 90.0));
  return c;
}

void main() {
  vec2 nd = vNdc - uShift;
  vec3 rd = normalize(uF + nd.x * uTanH * uAspect * uRr + nd.y * uTanH * uUr);
  vec3 ro = uEye;
  float a = dot(rd.xz, rd.xz);
  float b = dot(ro.xz, rd.xz);
  float c = dot(ro.xz, ro.xz) - R * R;
  float disc = b * b - a * c;
  float t = (a > 1e-6 && disc > 0.0) ? (-b + sqrt(disc)) / a : 1e9;
  vec3 hp = ro + rd * t;
  vec3 col;
  if (hp.y > RIM) col = above(rd);
  else if (hp.y < FLOOR) {
    float tf = (FLOOR - ro.y) / rd.y;
    col = lava(ro + rd * tf, tf);
  } else col = wall(hp, t);
  // floodlights round the rim
  for (int i = 0; i < 8; i++) {
    vec3 L = uFlood[i].xyz - ro;
    float g = max(dot(rd, normalize(L)), 0.0);
    col += vec3(0.85, 0.9, 1.0) * uFlood[i].w * (pow(g, 9000.0) * 40.0 + pow(g, 900.0) * 1.2 + pow(g, 60.0) * 0.06);
  }
  o = vec4(col, 1.0);
}`;

// ------------------------------------------------------------------------------------------------ light shafts

export const SHAFT_VS = HEAD + `
layout(location=0) in vec2 aCorner;   // across -1..1, along 0..1
layout(location=1) in vec4 iA;        // apex xyz, width
layout(location=2) in vec4 iB;        // target xyz, width
layout(location=3) in vec4 iC;        // colour, strength
uniform mat4 uVP;
uniform vec3 uEye;
out vec2 vC;
out vec4 vCol;
out float vLen;
void main() {
  vec3 p = mix(iA.xyz, iB.xyz, aCorner.y);
  vec3 d = normalize(iB.xyz - iA.xyz);
  vec3 side = normalize(cross(d, normalize(uEye - p)));
  float w = mix(iA.w, iB.w, aCorner.y);
  vec3 wp = p + side * w * aCorner.x;
  vC = aCorner;
  vCol = iC;
  vLen = length(iB.xyz - iA.xyz);
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const SHAFT_FS = HEAD + `
uniform float uTime;
in vec2 vC;
in vec4 vCol;
in float vLen;
out vec4 o;
void main() {
  float a = 1.0 - vC.x * vC.x;
  a *= a;
  float along = vC.y;
  float dust = 0.75 + 0.25 * sin(along * vLen * 0.08 - uTime * 2.0 + vC.x * 5.0) * sin(along * vLen * 0.031 + uTime * 0.7);
  float k = a * dust * (0.25 + 0.75 * along) * smoothstep(0.0, 0.08, along);
  o = vec4(vCol.rgb * vCol.a * k, 1.0);
}`;

// ------------------------------------------------------------------------------------------------ embers

export const EMBER_VS = HEAD + `
layout(location=0) in vec2 aCorner;
layout(location=1) in vec4 iSeed;
uniform mat4 uVP;
uniform vec3 uR;
uniform vec3 uU;
uniform vec3 uEye;
uniform vec3 uF;
uniform float uTime;
uniform float uFocus;
uniform float uAperture;
uniform float uPx;
out vec2 vC;
out vec3 vCol;
void main() {
  float r = 640.0 * sqrt(iSeed.x);
  float a = iSeed.y * 6.2831853;
  float speed = 14.0 + iSeed.z * 34.0;
  float y = mod(iSeed.w * 1700.0 + uTime * speed, 1700.0) - 1200.0;
  vec3 p = vec3(cos(a) * r + sin(uTime * 0.3 + iSeed.z * 20.0) * 18.0, y, sin(a) * r + cos(uTime * 0.27 + iSeed.x * 17.0) * 18.0);
  float size = 0.7 + iSeed.z * 1.4;
  float z = max(dot(p - uEye, uF), 1.0);
  float px = size * uPx / z;
  float coc = uAperture * abs(z - uFocus) / z;
  float s = max(max(px, coc), 1.5);
  float k = clamp((px * px) / (s * s), 0.015, 1.0);
  float fade = smoothstep(500.0, 300.0, y) * smoothstep(-1200.0, -1000.0, y);
  float flick = 0.6 + 0.4 * sin(uTime * (4.0 + iSeed.y * 6.0) + iSeed.x * 40.0);
  vCol = mix(vec3(1.0, 0.35, 0.06), vec3(1.0, 0.75, 0.3), iSeed.z) * 6.0 * k * fade * flick;
  vec3 wp = p + (aCorner.x * uR + aCorner.y * uU) * (s * z / uPx) * 0.5;
  vC = aCorner;
  gl_Position = uVP * vec4(wp, 1.0);
}`;

export const EMBER_FS = HEAD + `
in vec2 vC;
in vec3 vCol;
out vec4 o;
void main() {
  float d = length(vC);
  if (d > 1.0) discard;
  float disc = smoothstep(1.0, 0.8, d) * (0.8 + 0.2 * smoothstep(0.55, 0.9, d));
  o = vec4(vCol * disc, 1.0);
}`;

// ------------------------------------------------------------------------------------------------ post

const LINZ = `
uniform float uNear;
uniform float uFar;
float linz(float d) { float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
`;

/** Half-res colour with the circle of confusion in alpha (negative in front of focus). */
export const COC_FS = HEAD + LINZ + `
uniform sampler2D uColor;
uniform sampler2D uDepth;
uniform float uFocus;
uniform float uAperture;
uniform float uMaxCoc;
in vec2 vUV;
out vec4 o;
void main() {
  vec3 c = texture(uColor, vUV).rgb;
  float z = linz(texture(uDepth, vUV).r);
  float coc = clamp(uAperture * (z - uFocus) / max(z, 1e-3), -uMaxCoc, uMaxCoc);
  o = vec4(c, coc);
}`;

export const BOKEH_FS = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uMaxCoc;
in vec2 vUV;
out vec4 o;
void main() {
  vec4 ctr = texture(uSrc, vUV);
  float cr = abs(ctr.a);
  vec3 col = ctr.rgb;
  float tot = 1.0;
  float rot = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
  for (int i = 0; i < 48; i++) {
    float r = uMaxCoc * sqrt((float(i) + 0.5) / 48.0);
    float th = float(i) * 2.39996 + rot;
    vec4 s = texture(uSrc, vUV + vec2(cos(th), sin(th)) * r * uTexel);
    float ss = abs(s.a);
    if (s.a > ctr.a) ss = clamp(ss, 0.0, cr * 2.0);
    float m = smoothstep(r - 0.5, r + 0.5, ss);
    col += mix(col / tot, s.rgb, m);
    tot += 1.0;
  }
  o = vec4(col / tot, ctr.a);
}`;

export const DOF_FS = HEAD + LINZ + `
uniform sampler2D uColor;
uniform sampler2D uBlur;
uniform sampler2D uDepth;
uniform float uFocus;
uniform float uAperture;
in vec2 vUV;
out vec4 o;
void main() {
  vec3 sharp = texture(uColor, vUV).rgb;
  vec3 blur = texture(uBlur, vUV).rgb;
  float z = linz(texture(uDepth, vUV).r);
  float coc = abs(uAperture * (z - uFocus) / max(z, 1e-3));
  o = vec4(mix(sharp, blur, smoothstep(0.4, 1.6, coc)), 1.0);
}`;

export const BRIGHT_FS = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
uniform float uThresh;
in vec2 vUV;
out vec4 o;
void main() {
  vec3 c = (texture(uSrc, vUV + uTexel * vec2(-0.5, -0.5)).rgb + texture(uSrc, vUV + uTexel * vec2(0.5, -0.5)).rgb
          + texture(uSrc, vUV + uTexel * vec2(-0.5, 0.5)).rgb + texture(uSrc, vUV + uTexel * vec2(0.5, 0.5)).rgb) * 0.25;
  float br = max(c.r, max(c.g, c.b));
  float knee = uThresh * 0.5;
  float soft = clamp(br - uThresh + knee, 0.0, 2.0 * knee);
  soft = soft * soft / (4.0 * knee + 1e-4);
  float k = max(soft, br - uThresh) / max(br, 1e-4);
  o = vec4(min(c * k, vec3(60.0)), 1.0);
}`;

export const DOWN_FS = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
in vec2 vUV;
out vec4 o;
void main() {
  vec2 h = uTexel;
  vec3 s = texture(uSrc, vUV).rgb * 4.0;
  s += texture(uSrc, vUV - h).rgb + texture(uSrc, vUV + h).rgb;
  s += texture(uSrc, vUV + vec2(h.x, -h.y)).rgb + texture(uSrc, vUV - vec2(h.x, -h.y)).rgb;
  o = vec4(s / 8.0, 1.0);
}`;

export const UP_FS = HEAD + `
uniform sampler2D uSrc;
uniform vec2 uTexel;
in vec2 vUV;
out vec4 o;
void main() {
  vec2 h = uTexel;
  vec3 s = texture(uSrc, vUV + vec2(-h.x * 2.0, 0.0)).rgb + texture(uSrc, vUV + vec2(h.x * 2.0, 0.0)).rgb;
  s += texture(uSrc, vUV + vec2(0.0, h.y * 2.0)).rgb + texture(uSrc, vUV + vec2(0.0, -h.y * 2.0)).rgb;
  s += (texture(uSrc, vUV + vec2(-h.x, h.y)).rgb + texture(uSrc, vUV + vec2(h.x, h.y)).rgb
      + texture(uSrc, vUV + vec2(h.x, -h.y)).rgb + texture(uSrc, vUV + vec2(-h.x, -h.y)).rgb) * 2.0;
  o = vec4(s / 12.0, 1.0);
}`;

export const FINAL_FS = HEAD + NOISE + `
uniform sampler2D uImg;
uniform sampler2D uBloom;
uniform sampler2D uFlare;
uniform float uAspect;
uniform float uTime;
uniform float uImpact;
uniform vec3 uImpactCol;
uniform float uBloomStr;
uniform vec2 uRes;
uniform float uCalm;       // 1 in the play view: a cleaner lens to read the board through
in vec2 vUV;
out vec4 o;
vec3 aces(vec3 x) {
  const float a = 2.51, b = 0.03, c = 2.43, d = 0.59, e = 0.14;
  return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
}
void main() {
  vec2 d = vUV - 0.5;
  float r2 = dot(d * vec2(uAspect, 1.0), d * vec2(uAspect, 1.0));
  // lens fringing toward the corners
  vec2 ca = d * 0.006 * (0.4 + r2 * 2.5) * (1.0 - 0.85 * uCalm);
  vec3 col = vec3(texture(uImg, vUV - ca).r, texture(uImg, vUV).g, texture(uImg, vUV + ca).b);
  vec3 bloom = texture(uBloom, vUV).rgb;
  col += bloom * uBloomStr;
  // ghosts: the brightest lights reflected through the lens centre
  vec2 g = 0.5 - vUV;
  vec3 fl = vec3(0.0);
  for (int i = 1; i <= 4; i++) {
    vec2 s = vUV + g * (0.42 * float(i));
    float w = pow(max(0.0, 1.0 - length(s - 0.5) / 0.7), 3.0);
    // off the edge of the frame there's nothing to reflect
    w *= step(0.0, s.x) * step(s.x, 1.0) * step(0.0, s.y) * step(s.y, 1.0);
    vec3 tint = i == 1 ? vec3(0.4, 0.7, 1.0) : i == 2 ? vec3(1.0, 0.5, 0.3) : i == 3 ? vec3(0.6, 1.0, 0.7) : vec3(0.9, 0.5, 1.0);
    fl += texture(uFlare, s).rgb * w * tint;
  }
  // a horizontal anamorphic streak
  vec3 streak = vec3(0.0);
  for (int i = -6; i <= 6; i++) {
    float sx = vUV.x + float(i) * 0.03;
    streak += texture(uFlare, vec2(sx, vUV.y)).rgb * (1.0 - abs(float(i)) / 7.0) * step(0.0, sx) * step(sx, 1.0);
  }
  col += (fl * 0.06 + streak * vec3(0.35, 0.5, 1.0) * 0.025) * (1.0 - 0.7 * uCalm);
  col = aces(col * 1.15);
  col = pow(col, vec3(1.0 / 2.2));
  float l = dot(col, vec3(0.299, 0.587, 0.114));
  col = mix(vec3(l), col, 1.18);
  // cool shadows, warm highlights
  col += vec3(-0.015, 0.0, 0.035) * (1.0 - smoothstep(0.0, 0.45, l)) + vec3(0.035, 0.012, -0.02) * smoothstep(0.45, 1.0, l);
  col *= 1.0 - 0.55 * smoothstep(0.15, 0.95, r2);
  col += (hash1(vUV * uRes + fract(uTime) * 91.7) - 0.5) * 0.035;
  if (uImpact > 0.0) {
    float on = step(0.3, l);
    col = uImpact > 0.5 ? mix(vec3(0.0), uImpactCol, on) : mix(vec3(1.0), vec3(0.0), on);
  }
  o = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

export const COPY_FS = HEAD + `
uniform sampler2D uSrc;
in vec2 vUV;
out vec4 o;
void main() { o = texture(uSrc, vUV); }`;
