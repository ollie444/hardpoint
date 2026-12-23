// GLSL for the elements: soft things drawn as small cards, ribbons, and columns of fire and wind. All of it is cut out
// with hard edges and a few flat tones, like the rest of the picture; nothing is ever half see-through.

import { DANGER, ZONES, HEAD, LIGHT, NOISE, OUT, PLACE } from "../pixel3d/shaders";

/** Tones for fire by how hot it is, 0 to 1 and a little over. */
const FIRE = /* glsl */ `
vec4 fire(float heat){
  return heat > 0.80 ? vec4(1.0, 0.98, 0.80, 1.0) : heat > 0.58 ? vec4(1.0, 0.86, 0.30, 1.0) : heat > 0.36 ? vec4(1.0, 0.55, 0.13, 1.0)
    : heat > 0.17 ? vec4(0.88, 0.24, 0.10, 1.0) : heat > 0.07 ? vec4(0.52, 0.14, 0.14, 0.0) : vec4(0.25, 0.18, 0.21, 0.0);
}
/** The same flames in another colour. */
vec3 tinged(vec3 f, vec3 t){ float h = dot(f, vec3(0.42, 0.42, 0.16)); return h > 0.80 ? mix(t, vec3(1.0), 0.82) : h > 0.62 ? mix(t, vec3(1.0), 0.38) : h > 0.30 ? t : h > 0.17 ? t * 0.62 : t * 0.34; }
vec3 water(float k){ return k > 0.74 ? vec3(0.95, 1.0, 1.0) : k > 0.52 ? vec3(0.62, 0.90, 0.98) : k > 0.30 ? vec3(0.28, 0.66, 0.92) : vec3(0.15, 0.45, 0.80); }`;

// Whatever is drawn here lets a hero behind it, or in the middle of it, show through: the nearer on the screen, the more.
const SEEN = /* glsl */ `uniform vec4 uSee[4]; out vec4 vNear; // each hero, and how wide a gap to leave about them
void seen(vec4 v){ for (int i = 0; i < 4; i++) vNear[i] = uSee[i].y < -5.0 ? 9.0 : length(v.xy - (viewMatrix * vec4(uSee[i].xyz, 1.0)).xy) / uSee[i].w; }
`, SEE = /* glsl */ `in vec4 vNear;
void see(){
  float d = min(min(vNear.x, vNear.y), min(vNear.z, vNear.w)); if (d > 2.6) return;
  vec2 q = mod(floor(gl_FragCoord.xy), 2.0);
  if (d < 1.5 ? q.x + q.y > 0.5 : mod(q.x + q.y, 2.0) < 0.5) discard;
}
`;

// ---- cards ----

export const FLAME = 0, SPLASH = 1, VAPOUR = 2, SPARK = 3, STREAK = 4, ORB = 5;

// iRot is the way it flies and how far that stretches it; iAnim is kind, age from 0 to 1, -, seed.
export const cardVert = HEAD + PLACE + SEEN + /* glsl */ `
in vec3 position; out vec2 vP; out vec3 vW; flat out vec4 vA; flat out vec4 vT;
void main(){
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]), eye = vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  vec2 d = vec2(dot(iRot.xyz, right), dot(iRot.xyz, up)); float l = length(d);
  vec2 y = l > 0.001 && iRot.w > 0.0 ? d / l : vec2(0.0, 1.0), x = vec2(y.y, -y.x), q = position.x * x + position.y * y * (1.0 + iRot.w * min(l, 1.0));
  vP = position.xy; vA = iAnim; vT = iTint;
  vW = iPos.xyz + (right * q.x + up * q.y + eye * 0.5) * iPos.w;
  vec4 at = viewMatrix * vec4(vW, 1.0); seen(at); gl_Position = projectionMatrix * at;
}`;
export const cardFrag = HEAD + NOISE + FIRE + OUT + SEE + /* glsl */ `
in vec2 vP; in vec3 vW; flat in vec4 vA; flat in vec4 vT; uniform float uTime;
void main(){
  see();
  float age = vA.y, seed = vA.w * 40.0, r = length(vP), glow = 0.0; vec3 c = vT.rgb;
  if (vA.x < 0.5) {
    float n = noise2(vP * 1.9 + vec2(seed, seed * 1.7 - uTime * 3.0)) * 0.72 + noise2(vP * 4.3 + vec2(seed * 2.0, -uTime * 5.0)) * 0.24, d = r + (n - 0.5) * 1.05;
    if (d > 0.92 - age * 0.25 || n < age * 1.15 - 0.42) discard;
    vec4 f = fire(1.02 - age * 1.0 - d * 0.20 + (n - 0.5) * 0.78 - vP.y * 0.12); c = vT.r + vT.g + vT.b > 2.95 ? f.rgb : tinged(f.rgb, vT.rgb); glow = f.a;
  } else if (vA.x < 1.5) {
    float n = noise2(vP * 2.4 + seed); if (r + (n - 0.5) * 0.8 > 0.9 - age * 0.45) discard;
    c = water(0.95 - r * 0.55 - age * 0.25 + (n - 0.5) * 0.9 + vP.y * 0.15);
  } else if (vA.x < 2.5) {
    // Every other pixel is left out, so what is behind still shows.
    float n = noise2(vP * 1.8 + vec2(seed, uTime * 0.4)); if (r + (n - 0.5) * 0.7 > 0.92 - age * 0.3) discard;
    if (vT.a > 0.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) < 0.5) discard;
    float lit = vP.y * 0.7 - vP.x * 0.35 + (n - 0.5) * 1.2; c *= lit > 0.42 ? 1.14 : lit > -0.1 ? 1.0 : lit > -0.5 ? 0.84 : 0.70;
  } else if (vA.x < 3.5) {
    if (abs(vP.x) + abs(vP.y) > 1.0 - age * 0.7) discard; glow = 1.0;
  } else if (vA.x < 4.5) {
    if (r > 1.0) discard;
  } else {
    float n = noise2(vP * 2.2 + vec2(uTime * 9.0, seed)), m = noise2(vP * 3.1 - vec2(seed, uTime * 11.0)); if (r + (n - 0.5) * 0.16 > 0.94) discard;
    c = r < 0.46 + 0.2 * n || abs(m - 0.5) < 0.05 ? vec3(1.0, 1.0, 0.92) : r < 0.74 ? vec3(1.0, 0.90, 0.38) : vT.rgb; glow = 1.0;
  }
  put(c, glow, vec3(0, 1, 0), 1.0, 0.0);
}`;

// ---- the great ones and the castle walls ----

// aCol.a is 0 for plain, 1 for what shines, 2 for the hot part of a blade's trail and 3 for the part that is cooling, of which every other pixel is left out.
export const forgedFrag = HEAD + NOISE + LIGHT + OUT + /* glsl */ `
in vec3 vN, vW, vL; in vec4 vC; in float vSeed;
uniform vec3 uTone; uniform float uHit, uCharge;
void main(){
  vec3 n = normalize(vN), c = vC.rgb;
  if (vC.a > 1.5) { if (vC.a > 2.5 && mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0) > 0.5) discard; put(c, 1.0, n, 1.0, 0.0); return; }
  if (vC.a > 0.5) { put(mix(c, min(c * 1.25 + vec3(0.08), vec3(1.0)), uCharge), 1.0, n, 1.0, 0.0); return; }
  vec3 q = vL + vSeed * 13.7;
  float blotch = noise3(q * 0.42);
  c *= blotch > 0.62 ? vec3(1.08, 1.06, 1.0) : blotch < 0.34 ? vec3(0.90, 0.90, 0.96) : vec3(1.0);
  if (noise3(q * 1.7 + 9.0) > 0.79) c *= 0.89;
  c = mix(c * uTone, vec3(1.0), uHit);
  float level; c = stepped(c, n, sunlit(vW, n), level);
  put(c, 0.0, n, level, 1.0);
}`;

// ---- the circles enemies stand on ----

// Two discs each: a wide one of the rim's colour, and over it a narrower one. All the narrow ones lie above all the wide
// ones, so where many stand close their circles run together into one shape with one bright rim round it. The lines round
// danger are drawn over them, to be seen in a crowd too.
export const baseVert = HEAD + PLACE + /* glsl */ `
in vec3 position; uniform float uPx; out vec2 vP, vG; flat out float vRim;
void main(){
  vRim = position.y < 0.5 ? 1.0 : 0.0; vP = position.xz;
  float r = vRim > 0.5 ? iPos.w : iPos.w - max(0.12 * iPos.w, uPx * 1.3);
  vG = iPos.xz + vP * r; gl_Position = projectionMatrix * viewMatrix * vec4(vG.x, vRim > 0.5 ? 0.05 : 0.09, vG.y, 1.0);
}`;
export const baseFrag = HEAD + OUT + /* glsl */ `
in vec2 vP, vG; flat in float vRim; uniform vec3 uRim, uFill; uniform float uPx;
${ZONES}void main(){
  if (dot(vP, vP) > 1.0) discard;
  vec2 p = vG;
  ${DANGER}
  put(near < uPx * 0.95 ? vec3(1.0, 0.62, 0.24) : vRim > 0.5 ? uRim : uFill, 0.0, vec3(0, 1, 0), 1.0, 0.0);
}`;

// ---- ribbons ----

export const BOLT = 0, JET = 1, WIND = 2;

export const stripVert = HEAD + "uniform mat4 viewMatrix, projectionMatrix;\n" + SEEN + /* glsl */ `
in vec3 position; in vec4 aTint; in vec3 aFlow; out vec4 vT; out vec2 vF; flat out float vKind;
void main(){ vT = aTint; vF = aFlow.xy; vKind = aFlow.z; vec4 at = viewMatrix * vec4(position, 1.0); seen(at); gl_Position = projectionMatrix * at; }`;
export const stripFrag = HEAD + NOISE + FIRE + OUT + SEE + /* glsl */ `
in vec4 vT; in vec2 vF; flat in float vKind; uniform float uTime;
void main(){
  see();
  vec3 c = vT.rgb; float a = abs(vF.x);
  if (vKind < 0.5) { if (a < 0.52) c = vec3(1.0, 1.0, 0.93); }
  else if (vKind < 1.5) {
    float n = noise2(vec2(vF.y * 0.8, vF.x * 1.6 + 5.0)), m = noise2(vec2(vF.y * 0.35 + 30.0, vF.x * 3.0));
    if (a > 0.72 + 0.28 * n) discard;
    c = water(a > 0.62 ? 0.8 : 0.1 + n * 0.55 + m * 0.35 - vF.x * 0.22);
  }
  put(c, vT.a, vec3(0, 1, 0), 1.0, 0.0);
}`;

// ---- columns ----

export const columnVert = HEAD + "uniform mat4 viewMatrix, projectionMatrix;\n" + SEEN + /* glsl */ `
in vec3 position; in float aShell;
uniform vec4 uAt;   // x, z, radius, age
uniform vec3 uForm; // height, strength from 0 to 1, 0 fire or 1 wind
out vec3 vL; out float vShell;
void main(){
  float v = position.y, t = uAt.w, a = atan(position.x, position.z);
  float wide = uForm.z < 0.5 ? (1.0 - 0.30 * v) * (1.0 + 0.10 * sin(v * 9.0 - t * 15.0 + a * 2.0)) : 0.20 + 0.80 * pow(v, 1.35) + 0.05 * sin(a * 3.0 + t * 10.0 + v * 8.0);
  vec2 sway = uForm.z < 0.5 ? vec2(0.0) : vec2(sin(v * 3.2 + t * 3.4), cos(v * 2.7 + t * 2.9)) * v * uAt.z * 0.28;
  vec3 w = vec3(uAt.x + position.x * wide * uAt.z * aShell + sway.x, v * uForm.x * mix(uForm.y, 1.0, 0.4), uAt.y + position.z * wide * uAt.z * aShell + sway.y);
  vL = vec3(position.x, v, position.z); vShell = aShell;
  vec4 at = viewMatrix * vec4(w, 1.0); seen(at); gl_Position = projectionMatrix * at;
}`;
export const columnFrag = HEAD + NOISE + FIRE + OUT + SEE + /* glsl */ `
in vec3 vL; in float vShell; uniform vec4 uAt; uniform vec3 uForm; uniform float uMix, uCalm; // what a funnel has picked up: 1 rock, 2 fire, 3 water, 4 lightning, 5 wind, 6 steel, 7 light, 8 shadow; for fire: 1 sunlight, 2 shadow, 3 cold
void main(){
  see();
  float v = vL.y, t = uAt.w, a = atan(vL.x, vL.z), k = max(uAt.z * vShell, 0.5);
  if (uForm.z < 0.5) {
    vec3 q = vec3(sin(a), cos(a), 0.0) * k * 0.42 + vec3(0.0, 0.0, v * uForm.x * 0.20 - t * 3.6 + vShell * 7.0);
    float n = noise3(q) * 0.62 + noise3(q * 2.4) * 0.38, left = n - v * 0.50 - (1.0 - uForm.y) * 0.75 + 0.02;
    if (left < 0.0) discard;
    vec4 f = fire(left * 1.9 + (1.0 - v) * 0.10 + (1.0 - vShell) * 0.35 + 0.08);
    if (uMix > 0.5) f.rgb = tinged(f.rgb, uMix < 1.5 ? vec3(1.0, 0.83, 0.30) : uMix < 2.5 ? vec3(0.62, 0.28, 0.98) : vec3(0.30, 0.92, 0.80));
    put(f.rgb, f.a, vec3(0, 1, 0), 1.0, 0.0); return;
  }
  float turn = a + t * 8.0 + v * 4.5;
  vec3 q = vec3(sin(turn), cos(turn), 0.0) * 1.5 + vec3(0.0, 0.0, v * 8.5 + vShell * 5.0 - a * 0.0);
  float n = noise3(q) * 0.7 + noise3(q * vec3(1.6, 1.6, 2.6)) * 0.3;
  // A few bands of wind with gaps between them, most of their pixels left out: the fight goes on behind it.
  if (uCalm > 0.5 && vShell < 0.9 && vShell > 0.5) discard;
  if (n < 0.46 + 0.05 * uCalm + (1.0 - uForm.y) * 0.5 + (v > 0.94 ? 0.12 : 0.0) + (uCalm > 0.5 ? 0.10 * smoothstep(0.25, 0.8, v) : 0.0)) discard;
  if (uCalm > 0.5) { vec2 q = mod(floor(gl_FragCoord.xy), 2.0); if (n < 0.66 || uCalm > 1.5 ? q.x + q.y > 0.5 : mod(q.x + q.y, 2.0) < 0.5) discard; }
  vec3 c = n > 0.68 ? vec3(1.0) : n > 0.58 ? vec3(0.86, 0.94, 1.0) : v < 0.22 ? vec3(0.74, 0.62, 0.48) : vec3(0.66, 0.78, 0.92);
  float glow = 0.0;
  if (uMix > 3.5 && uMix < 4.5) { c = n > 0.66 ? vec3(1.0, 1.0, 0.93) : n > 0.58 ? vec3(0.74, 0.66, 1.0) : vec3(0.36, 0.30, 0.72); glow = n > 0.58 ? 1.0 : 0.0; }
  else if (uMix > 2.5 && uMix < 3.5) c = water(n > 0.68 ? 0.9 : n > 0.60 ? 0.6 : n > 0.53 ? 0.4 : 0.1);
  else if (uMix > 1.5 && uMix < 2.5) { vec4 f = fire((n - 0.40) * 2.5 + (1.0 - v) * 0.12); c = f.rgb; glow = f.a; }
  else if (uMix > 0.5 && uMix < 1.5) c = n > 0.68 ? vec3(0.86, 0.72, 0.54) : n > 0.58 ? vec3(0.66, 0.50, 0.36) : vec3(0.45, 0.32, 0.24);
  else if (uMix > 5.5 && uMix < 6.5) c = n > 0.68 ? vec3(1.0) : n > 0.60 ? vec3(0.80, 0.87, 0.95) : n > 0.54 ? vec3(0.55, 0.62, 0.74) : vec3(0.33, 0.38, 0.50);
  else if (uMix > 6.5 && uMix < 7.5) { c = n > 0.66 ? vec3(1.0, 1.0, 0.90) : n > 0.57 ? vec3(1.0, 0.90, 0.45) : vec3(0.95, 0.66, 0.22); glow = n > 0.57 ? 1.0 : 0.0; }
  else if (uMix > 7.5) { c = n > 0.68 ? vec3(0.86, 0.66, 1.0) : n > 0.58 ? vec3(0.54, 0.28, 0.82) : vec3(0.17, 0.09, 0.28); glow = n > 0.68 ? 1.0 : 0.0; }
  if (vL.x < -0.3 && glow < 0.5) c *= vec3(0.86, 0.88, 0.94);
  put(c, glow, vec3(0, 1, 0), 1.0, 0.0);
}`;
