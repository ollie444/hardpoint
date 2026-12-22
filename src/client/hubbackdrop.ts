// The career hub's backdrop: a hangar bay built HD-2D style. A lit 3D set in pixel-art textures (panelled walls
// with light seams, a hex docking bay, a gantry, ceiling light bars) with mechs standing in it as upright cut-outs
// of their own sprites: the pilot's current mech in its cradle, in focus, and others under repair further back,
// thrown out of focus by a depth-of-field lens. A welding rig throws sparks now and then. Three.js, loaded only
// when the career hub first opens.
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { BokehPass } from "three/addons/postprocessing/BokehPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { ShaderPass } from "three/addons/postprocessing/ShaderPass.js";
import { mechBuf, mechPalette, MECH_OX, MECH_OY } from "./gfx/sprites";
import { fitsOf, type Look } from "./gfx/mechart";
import { drawText } from "./gfx/font";
import { PREBUILTS, type Loadout } from "../engine";
import { PILOT_COLORS } from "../net/protocol";

interface Design { trim: string; trim2: string; seam: string; fog: number; fogD: number; sky: number; ground: number; hemi: number; key: number; keyI: number; rim: number; rimI: number; lamp: number; lampI: number; sign: string; shaft: number; shaftA: number; wall: string; wall2: string; floor: string; floor2: string; line: string; win: string; ember: number; gain: [number, number, number]; }
const NIGHT: Design = { trim: "#3a8ce0", trim2: "#9fe0ff", seam: "#46d8ff", fog: 0x0e1024, fogD: 0.011, sky: 0x4a4f9a, ground: 0x1a1222, hemi: 0.9, key: 0xe6eeff, keyI: 950, rim: 0x46d8ff, rimI: 900, lamp: 0xcfe6ff, lampI: 1100, sign: "#ff3fa8", shaft: 0x6f7cff, shaftA: 0.07, wall: "#221e3e", wall2: "#2c2750", floor: "#242138", floor2: "#2f2b4a", line: "#3fb6ff", win: "#4a56c8", ember: 0.15, gain: [1, 0.98, 1.07] };

export interface HubBackdrop {
  canvas: HTMLCanvasElement;
  /** The pilot's mech: its loadout and pilot colour index. Rebuilt only when either changes. */
  setMech(loadout: Loadout, color: number): void;
  /** CSS size and device pixel ratio. */
  resize(w: number, h: number, dpr: number): void;
  render(dt: number): void;
  /** For a story scene: `alone` hides the other mechs and the crew's work; `live` is how long the pilot's mech has
   *  been powered up (-1: it stands still), and it idles (the two idle frames in turn, down first). */
  setStage(o: { alone: boolean; live: number }): void;
}

/** Null where WebGL isn't available. */
export function createHubBackdrop(): HubBackdrop | null {
const canvas = document.createElement("canvas");
let renderer: THREE.WebGLRenderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" }); } catch { return null; }
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 400);
const FX: THREE.Object3D[] = [];
const SPRITES: THREE.Mesh[] = [];
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const R = (a: number, b: number) => a + (b - a) * rnd();

/** A pixel-art texture: drawn on a small canvas, sampled with hard pixels up close. */
function pixTex(w: number, h: number, draw: (c: CanvasRenderingContext2D, w: number, h: number) => void, rep?: [number, number]) {
  const c = document.createElement("canvas"); c.width = w; c.height = h;
  const x = c.getContext("2d")!; x.imageSmoothingEnabled = false; draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter;
  if (rep) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep[0], rep[1]); }
  return t;
}
const R2 = (c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, col: string) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
function mat(color: number | string, o: THREE.MeshStandardMaterialParameters = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.2, ...o }); }
function box(w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = scene) {
  const g = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); g.position.set(x, y, z); g.castShadow = g.receiveShadow = true; parent.add(g); return g;
}

function wallArt(c: CanvasRenderingContext2D, D: Design, glow: boolean) {
  // 16 m wall tiles: two tall bevelled panels, a vent grille, and seams of light between them
  if (glow) { R2(c, 0, 0, 64, 64, "#000"); R2(c, 31, 0, 2, 64, D.seam); R2(c, 0, 47, 64, 1, D.seam); for (let x = 6; x < 26; x += 4) R2(c, x, 52, 2, 1, "#2a6a90"); return; }
  R2(c, 0, 0, 64, 64, D.wall);
  for (const px of [1, 33]) { R2(c, px, 1, 30, 45, D.wall2); R2(c, px, 1, 30, 1, "#ffffff22"); R2(c, px, 1, 1, 45, "#ffffff14"); R2(c, px, 45, 30, 1, "#00000060"); R2(c, px + 29, 1, 1, 45, "#00000060"); R2(c, px + 4, 6, 22, 14, "#00000025"); R2(c, px + 4, 6, 22, 1, "#00000050"); }
  R2(c, 31, 0, 2, 64, D.seam); R2(c, 0, 46, 64, 2, "#0b0916"); R2(c, 0, 47, 64, 1, D.seam);
  R2(c, 2, 49, 60, 14, "#14122a"); for (let x = 4; x < 60; x += 4) R2(c, x, 50, 2, 12, "#0a0918");
  for (const [x, y] of [[3, 3], [28, 3], [35, 3], [60, 3], [3, 43], [60, 43]]) R2(c, x, y, 1, 1, "#7a76a8");
}
// pixel textures for the set, rebuilt per palette
let T: Record<string, THREE.Texture> = {};
function textures(D: Design) {
  T = {
    steel: pixTex(16, 16, (c) => { R2(c, 0, 0, 16, 16, "#3a3654"); R2(c, 0, 0, 16, 1, "#5a5680"); R2(c, 0, 15, 16, 1, "#1c1a2a"); R2(c, 3, 4, 1, 1, "#6a6690"); R2(c, 12, 11, 1, 1, "#6a6690"); }),
    yellow: pixTex(16, 16, (c) => { R2(c, 0, 0, 16, 16, D.trim); R2(c, 0, 0, 16, 1, D.trim2); R2(c, 0, 14, 16, 2, "#142640"); R2(c, 0, 11, 16, 1, "#d8f2ff"); R2(c, 2, 3, 1, 1, D.trim2); R2(c, 13, 3, 1, 1, D.trim2); }),
    crate: pixTex(16, 16, (c) => { R2(c, 0, 0, 16, 16, "#3a4260"); R2(c, 0, 0, 16, 2, "#5a6690"); R2(c, 0, 14, 16, 2, "#202638"); R2(c, 0, 0, 2, 16, "#202638"); R2(c, 14, 0, 2, 16, "#202638"); R2(c, 4, 6, 8, 4, "#262d44"); R2(c, 5, 7, 2, 1, D.seam); }),
    crate2: pixTex(16, 16, (c) => { R2(c, 0, 0, 16, 16, "#d8dce8"); R2(c, 0, 0, 16, 2, "#ffffff"); R2(c, 0, 14, 16, 2, "#8a90a8"); R2(c, 2, 6, 12, 1, "#8a90a8"); R2(c, 2, 9, 12, 1, "#8a90a8"); R2(c, 5, 3, 6, 2, D.trim); }),
    grate: pixTex(16, 16, (c) => { R2(c, 0, 0, 16, 16, "#1a1826"); for (let i = 0; i < 16; i += 4) { R2(c, i, 0, 2, 16, "#4a4664"); R2(c, 0, i, 16, 1, "#36334c"); } }),
    wall: pixTex(64, 64, (c) => wallArt(c, D, false), [25, 5]),
    wallGlow: pixTex(64, 64, (c) => wallArt(c, D, true), [25, 5]),
    screen: pixTex(64, 40, (c) => {
      R2(c, 0, 0, 64, 40, "#06101e"); R2(c, 0, 0, 64, 1, D.seam); R2(c, 0, 39, 64, 1, D.seam);
      drawText(c, "FRAME DIAG", 3, 3, D.trim2, { font: "mini" });
      for (let i = 0; i < 5; i++) { R2(c, 3, 13 + i * 5, 20, 3, "#10263e"); R2(c, 3, 13 + i * 5, Math.floor(R(6, 20)), 3, i === 3 ? "#ff3fa8" : D.seam); }
      for (let y = 10; y < 37; y += 2) for (let x = 30; x < 62; x += 2) if (rnd() < 0.18) R2(c, x, y, 1, 1, D.trim);
      R2(c, 30, 10, 31, 1, D.trim); R2(c, 30, 36, 31, 1, D.trim);
    }),
    hazard: pixTex(32, 8, (c) => { R2(c, 0, 0, 32, 8, "#18223a"); for (let x = -8; x < 32; x += 8) for (let y = 0; y < 8; y++) R2(c, x + y, y, 4, 1, D.trim); R2(c, 0, 0, 32, 1, D.trim2); }, [8, 1]),
    door: pixTex(64, 64, (c) => { R2(c, 0, 0, 64, 64, "#2e2a4a"); R2(c, 31, 0, 2, 64, "#0b0916"); for (let y = 4; y < 64; y += 10) { R2(c, 2, y, 28, 1, "#3e3a60"); R2(c, 34, y, 28, 1, "#3e3a60"); R2(c, 2, y + 1, 28, 1, "#1c1a2e"); R2(c, 34, y + 1, 28, 1, "#1c1a2e"); } R2(c, 8, 26, 14, 6, D.line); R2(c, 42, 26, 14, 6, D.line); }),
    floor: pixTex(1024, 1024, (c, w) => {
      // 2 m plates at 8 px a metre, with seams, rivets and wear
      R2(c, 0, 0, w, w, D.floor);
      for (let y = 0; y < w; y += 16) for (let x = 0; x < w; x += 16) {
        if (rnd() < 0.35) R2(c, x + 1, y + 1, 14, 14, D.floor2);
        R2(c, x, y, 16, 1, "#00000055"); R2(c, x, y, 1, 16, "#00000055");
        R2(c, x + 2, y + 2, 1, 1, "#ffffff18"); R2(c, x + 13, y + 13, 1, 1, "#ffffff18");
        if (rnd() < 0.08) R2(c, x + Math.floor(R(2, 10)), y + Math.floor(R(2, 10)), Math.floor(R(2, 5)), Math.floor(R(1, 3)), "#00000050");
      }
      const at = (wx: number, wz: number) => [512 + wx * 8, 512 + wz * 8];
      // player's bay: hex deck and hazard ring
      const [cx, cy] = at(6.5, 1);
      for (let q = -6; q <= 6; q++) for (let r = -6; r <= 6; r++) {
        const hx = cx + 13 * 1.5 * q, hy = cy + 13 * Math.sqrt(3) * (r + q / 2);
        if (Math.hypot(hx - cx, hy - cy) > 72) continue;
        c.beginPath(); for (let k = 0; k < 6; k++) { const a = (Math.PI / 3) * k; c.lineTo(Math.round(hx + Math.cos(a) * 12), Math.round(hy + Math.sin(a) * 12)); } c.closePath();
        c.fillStyle = (q + r) % 3 ? "#283a5e" : "#1f2e4c"; c.fill(); c.strokeStyle = "#110f1c"; c.lineWidth = 2; c.stroke();
      }
      for (let k = 0; k < 360; k++) { const a = (k / 360) * Math.PI * 2; R2(c, Math.round(cx + Math.cos(a) * 86) - 2, Math.round(cy + Math.sin(a) * 86) - 2, 5, 5, Math.floor(k / 9) % 2 ? D.trim : "#0e1424"); R2(c, Math.round(cx + Math.cos(a) * 80), Math.round(cy + Math.sin(a) * 80), 1, 1, D.seam); }
      drawText(c, "BAY 03", cx - 30, cy + 96, D.line, { font: "big", scale: 2 });
      // other bays' outlines
      ([[-14, -26], [10, -48], [-36, -52], [30, -30]] as const).forEach(([x, z], i) => { const [px, py] = at(x, z); c.strokeStyle = D.line; c.lineWidth = 3; c.strokeRect(px - 70, py - 50, 140, 100); drawText(c, "0" + (i + 4), px - 8, py + 58, D.line, { font: "big", scale: 2 }); });
      R2(c, 0, at(0, 16)[1], w, 3, D.line); R2(c, 0, at(0, 19)[1], w, 3, D.line);
    }),
  };
}

// ------------------------------------------------------------------ sprites standing in the set
const lookFor = (l: Loadout): Look => ({ frame: l.frame, fits: fitsOf(l.frame, l.slots.filter((e): e is NonNullable<typeof e> => !!e).map((e) => ({ id: e.module, mk: e.mk })), l.extra), scorch: 0 });
const nearestTex = (c: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; return t; };

const blobMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: 0x000000, opacity: 0.55, alphaMap: (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!; const g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "#fff"); g.addColorStop(1, "#000"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })() });
interface Cutout { group: THREE.Group; mesh: THREE.Mesh; frames: THREE.Texture[]; depth: THREE.MeshDepthMaterial[]; }
/** An upright sprite: feet on the group's origin, always turned to face the camera, casting its own silhouette. */
function cutout(frames: HTMLCanvasElement[], unit: number, ax: number, ay: number, glow = 0.22): Cutout {
  const tex = frames.map(nearestTex), w = frames[0].width, h = frames[0].height;
  const geo = new THREE.PlaneGeometry(w * unit, h * unit);
  geo.translate((w / 2 - ax) * unit, (ay - h / 2) * unit, 0);
  const m = new THREE.MeshStandardMaterial({ map: tex[0], emissiveMap: tex[0], emissive: 0xffffff, emissiveIntensity: glow, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 1, metalness: 0 });
  const mesh = new THREE.Mesh(geo, m); mesh.castShadow = true; mesh.receiveShadow = false;
  const depth = tex.map((t) => new THREE.MeshDepthMaterial({ map: t, alphaTest: 0.5, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }));
  mesh.customDepthMaterial = depth[0];
  const group = new THREE.Group(); group.add(mesh); scene.add(group); SPRITES.push(mesh);
  // a soft contact shadow under the feet, the way HD-2D grounds its sprites
  const blob = new THREE.Mesh(new THREE.CircleGeometry(1, 24), blobMat); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.03; blob.scale.set(w * unit * 0.32, h * unit * 0.07, 1); group.add(blob);
  return { group, mesh, frames: tex, depth };
}
function mechFrame(l: Loadout, color: number, flip: boolean, pose: "idle0" | "idle1" = "idle0") {
  let b = mechBuf(mechPalette(PILOT_COLORS[color % PILOT_COLORS.length]), pose, lookFor(l));
  if (flip) b = b.flipX();
  return b.toCanvas();
}
function mechCutout(l: Loadout, color: number, flip: boolean, height: number, idle = false) {
  const f = idle ? [mechFrame(l, color, flip), mechFrame(l, color, flip, "idle1")] : [mechFrame(l, color, flip)], d = f[0].getContext("2d")!.getImageData(0, 0, f[0].width, f[0].height).data;
  let top = 0; while (top < f[0].height && ![...Array(f[0].width).keys()].some((x) => d[(top * f[0].width + x) * 4 + 3])) top++;
  const unit = height / (MECH_OY + 1 - top);
  const ax = flip ? f[0].width - 1 - MECH_OX + 0.5 : MECH_OX + 0.5;
  const c = cutout(f, unit, ax, MECH_OY + 1);
  // where the sprite's right edge sits, for the welding rig
  c.group.userData = { unit, top, rightAt: (row: number) => { for (let x = f[0].width - 1; x >= 0; x--) if (d[(row * f[0].width + x) * 4 + 3]) return (x + 1 - ax) * unit; return 0; } };
  return c;
}
// ------------------------------------------------------------------ the set
const set = new THREE.Group(); scene.add(set);
const PLAYER_POS = new THREE.Vector3(6.5, 0, 1);
const LEFT_POS = new THREE.Vector3(-14, 0, -26);
function buildSet(D: Design) {
  set.clear(); seed = 7; textures(D);
  const floorGlow = pixTex(1024, 1024, (c, w) => { R2(c, 0, 0, w, w, "#000"); R2(c, 0, 512 + 16 * 8, w, 2, D.seam); R2(c, 0, 512 + 19 * 8, w, 2, D.seam); for (let x = 0; x < w; x += 128) R2(c, x, 0, 2, w, "#163a5a"); const cx = 512 + 6.5 * 8, cy = 520; for (let k = 0; k < 720; k++) { const a = (k / 720) * Math.PI * 2; R2(c, Math.round(cx + Math.cos(a) * 80), Math.round(cy + Math.sin(a) * 80), 1, 1, D.seam); } });
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(128, 128), mat(0xffffff, { map: T.floor, emissiveMap: floorGlow, emissive: 0xffffff, emissiveIntensity: 1.2, roughness: 0.5, metalness: 0.25 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; set.add(floor);
  const outer = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), mat(D.floor)); outer.rotation.x = -Math.PI / 2; outer.position.y = -0.02; set.add(outer);
  const wallM = mat(0xffffff, { map: T.wall, emissiveMap: T.wallGlow, emissive: 0xffffff, emissiveIntensity: 0.9, roughness: 0.6, metalness: 0.5 });
  const back = new THREE.Mesh(new THREE.PlaneGeometry(200, 40), wallM); back.position.set(0, 20, -72); back.receiveShadow = true; set.add(back);
  const side = new THREE.Mesh(new THREE.PlaneGeometry(200, 40), wallM); side.position.set(-60, 20, -10); side.rotation.y = Math.PI / 2; set.add(side);
  const side2 = side.clone(); side2.position.x = 60; side2.rotation.y = -Math.PI / 2; set.add(side2);
  const ceil = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), mat(0x0c0a14)); ceil.rotation.x = Math.PI / 2; ceil.position.y = 34; set.add(ceil);
  const steel = mat(0xffffff, { map: T.steel, metalness: 0.5, roughness: 0.6 });
  const haz = mat(0xffffff, { map: T.hazard });
  for (const x of [-24, 18]) {
    box(26, 26, 0.6, mat(0xffffff, { map: T.door, metalness: 0.4 }), x, 13, -71.5, set);
    box(28, 1.6, 0.8, haz, x, 26.8, -71.2, set); box(1.4, 27, 0.8, steel, x - 13.7, 13.5, -71.2, set); box(1.4, 27, 0.8, steel, x + 13.7, 13.5, -71.2, set);
  }
  const winM = new THREE.MeshBasicMaterial({ color: new THREE.Color(D.win).multiplyScalar(0.8) });
  for (let i = -5; i <= 5; i++) { box(6.5, 3.2, 0.2, winM, i * 9, 30.5, -71.6, set).castShadow = false; box(0.3, 3.2, 0.3, steel, i * 9, 30.5, -71.4, set); }
  for (let z = -66; z <= 20; z += 12) { box(130, 1.2, 0.6, steel, 0, 31, z, set); box(130, 0.5, 0.5, steel, 0, 28.2, z, set); for (let x = -60; x <= 60; x += 4) { const b = box(0.3, 3.2, 0.3, steel, x, 29.6, z, set); b.rotation.z = (x / 4) % 2 ? 0.6 : -0.6; b.castShadow = false; } }
  const yel = mat(0xffffff, { map: T.yellow, metalness: 0.4, roughness: 0.5 });
  box(120, 1.8, 1.6, yel, 0, 25.5, -38, set);
  // wall screens showing diagnostics
  const scr = new THREE.MeshBasicMaterial({ map: T.screen, toneMapped: false, color: new THREE.Color(1.6, 1.6, 1.6) });
  ([[-42, 12, -71.3, 0], [2, 9, -71.3, 0], [40, 12, -71.3, 0], [-59.6, 10, -30, Math.PI / 2]] as const).forEach(([x, y, z, ry]) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 6), scr); m.position.set(x, y, z); m.rotation.y = ry; set.add(m); box(10.2, 6.6, 0.3, steel, x, y, z - 0.2, set).rotation.y = ry; });
  // ceiling light bars, cool and clean
  const bar = new THREE.MeshBasicMaterial({ color: new THREE.Color(D.lamp).multiplyScalar(2.2), toneMapped: false });
  for (let z = -60; z <= 12; z += 12) for (const x of [-30, -6, 18, 42]) box(10, 0.25, 0.6, bar, x, 27.6, z + 6, set).castShadow = false;
  // structural pillars with light strips
  const seamM = new THREE.MeshBasicMaterial({ color: new THREE.Color(D.seam).multiplyScalar(1.6), toneMapped: false });
  for (const x of [-46, -16, 26, 50]) { box(3, 34, 3, steel, x, 17, -69, set); box(0.3, 30, 0.2, seamM, x, 17, -67.4, set).castShadow = false; box(4, 2, 4, steel, x, 1, -69, set); }
  // the docking cradle round the player's bay: two pylons and an overhead clamp
  for (const dx of [-6.5, 10.5]) {
    box(1.8, 16, 2.4, steel, PLAYER_POS.x + dx, 8, PLAYER_POS.z - 5, set);
    box(0.25, 14, 0.2, seamM, PLAYER_POS.x + dx + (dx < 0 ? 0.95 : -0.95), 8, PLAYER_POS.z - 3.9, set).castShadow = false;
    box(3, 1, 3, steel, PLAYER_POS.x + dx, 0.5, PLAYER_POS.z - 5, set);
    const arm = box(2.6, 0.6, 0.6, mat(0xffffff, { map: T.yellow }), PLAYER_POS.x + dx * 0.8, 11, PLAYER_POS.z - 5, set);
    arm.rotation.z = dx < 0 ? -0.15 : 0.15;
  }
  box(19, 1.2, 2.6, steel, PLAYER_POS.x + 2, 16.4, PLAYER_POS.z - 5, set);
  box(17, 0.2, 0.2, seamM, PLAYER_POS.x + 2, 15.7, PLAYER_POS.z - 3.7, set).castShadow = false;
  // crates and barrels, textured
  const cr = [mat(0xffffff, { map: T.crate }), mat(0xffffff, { map: T.crate2 })];
  ([[-28, -14], [-24, -40], [-6, -50], [24, -20], [28, -44], [-40, -30], [-20, -60], [16, -62], [-4, -14], [-10, 8], [-13, 10]] as const).forEach(([x, z], j) => {
    const n = 1 + Math.floor(R(1, 4));
    for (let i = 0; i < n; i++) { const s = Math.round(R(1, 2.2) * 2) / 2; const b = box(s, s, s, cr[(i + j) % 2], x + R(-2, 2), s / 2 + (i === 2 ? s : 0), z + R(-2, 2), set); b.rotation.y = Math.round(R(0, 3)) * 0.2; }
  });
  // scaffold tower beside the left mech
  for (let lvl = 0; lvl < 4; lvl++) { for (const [dx, dz] of [[0, 0], [2.5, 0], [0, 2.5], [2.5, 2.5]]) box(0.16, 3, 0.16, steel, -27 + dx, 1.5 + lvl * 3, -30 + dz, set); box(2.8, 0.2, 2.8, mat(0xffffff, { map: T.grate }), -25.75, 3 + lvl * 3, -28.75, set); }
  // the floor vents of the furnace look
  if (D.ember > 0.5) { const v = new THREE.MeshBasicMaterial({ color: new THREE.Color(0xff5a1a).multiplyScalar(2.5), toneMapped: false }); for (let i = 0; i < 6; i++) box(4, 0.05, 0.4, v, 24 + (i % 3) * 5, 0.03, -58 + Math.floor(i / 3) * 2, set).castShadow = false; }
}

// ------------------------------------------------------------------ gantry
const gantry = new THREE.Group(); scene.add(gantry);
const GF = new THREE.Vector3(-30, 7, 14), GT = new THREE.Vector3(30, 7, -46);
const gAt = (t: number) => GF.clone().lerp(GT, t);
function buildGantry() {
  gantry.clear();
  const dir = GT.clone().sub(GF), len = dir.length(); dir.normalize();
  const g = new THREE.Group(); gantry.add(g); g.position.copy(GF); g.rotation.y = Math.atan2(-dir.z, dir.x);
  const grate = T.grate.clone(); grate.repeat.set(len / 1.5, 2); grate.wrapS = grate.wrapT = THREE.RepeatWrapping; grate.needsUpdate = true;
  const steel = mat(0xffffff, { map: T.steel, metalness: 0.5 }), rail = mat(0xffffff, { map: T.yellow, metalness: 0.4 });
  box(len, 0.2, 2.4, mat(0xffffff, { map: grate, metalness: 0.5 }), len / 2, 0, 0, g);
  box(len, 0.7, 0.3, steel, len / 2, -0.45, 1.15, g); box(len, 0.7, 0.3, steel, len / 2, -0.45, -1.15, g);
  for (const s of [1.15, -1.15]) { box(len, 0.14, 0.14, rail, len / 2, 1.1, s, g); box(len, 0.1, 0.1, rail, len / 2, 0.55, s, g); for (let x = 0; x <= len; x += 2.2) box(0.12, 1.1, 0.12, rail, x, 0.55, s, g); }
  const hang = mat(0x15141c, { roughness: 0.95, metalness: 0 });
  for (let x = 4; x < len; x += 10) for (const s of [1.1, -1.1]) box(0.14, 20, 0.14, hang, x, 10.3, s, g);
  const strip = new THREE.MeshBasicMaterial({ color: 0x9fe8ff, toneMapped: false });
  for (let x = 2; x < len; x += 6) box(1.6, 0.06, 0.12, strip, x, -0.82, 0, g).castShadow = false;
  for (let x = 14; x < len; x += 12) { const l = new THREE.PointLight(0xcfe6ff, 70, 10, 1.4); l.position.set(x, 3.3, 0); g.add(l); }
}

// ------------------------------------------------------------------ boom lift
function boomLift(base: THREE.Vector3, basket: THREE.Vector3) {
  const g = new THREE.Group(); set.add(g); rig = g;
  const yel = mat(0xffffff, { map: T.yellow, metalness: 0.4, roughness: 0.5 }), dark = mat(0x1c1b24);
  const yaw = Math.atan2(basket.x - base.x, basket.z - base.z);
  const ch = new THREE.Group(); ch.position.copy(base); ch.rotation.y = yaw; g.add(ch);
  box(2.2, 0.9, 3.6, yel, 0, 0.75, 0, ch); box(1.6, 0.8, 1.6, yel, 0, 1.55, -0.6, ch);
  for (const [x, z] of [[-1.15, 1.2], [1.15, 1.2], [-1.15, -1.2], [1.15, -1.2]]) box(0.4, 1, 1, dark, x, 0.5, z, ch);
  const pivot = new THREE.Vector3(0, 2, -0.6).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(base);
  const tip = basket.clone().add(new THREE.Vector3(0, -0.6, 0)), len = pivot.distanceTo(tip);
  const boom = box(0.45, 0.55, len, yel, 0, 0, 0, g); boom.position.copy(pivot).lerp(tip, 0.5); boom.lookAt(tip);
  const bk = new THREE.Group(); bk.position.copy(basket); bk.rotation.y = yaw; g.add(bk);
  box(1.8, 0.1, 1.2, dark, 0, -0.55, 0, bk);
  for (const [x, z] of [[-0.9, -0.6], [0.9, -0.6], [-0.9, 0.6], [0.9, 0.6]]) box(0.08, 1.1, 0.08, yel, x, 0, z, bk);
  box(1.8, 0.08, 0.08, yel, 0, 0.5, -0.6, bk); box(1.8, 0.08, 0.08, yel, 0, 0.5, 0.6, bk); box(0.08, 0.08, 1.2, yel, -0.9, 0.5, 0, bk); box(0.08, 0.08, 1.2, yel, 0.9, 0.5, 0, bk);
  box(1.8, 0.4, 0.05, yel, 0, -0.3, 0.6, bk);
}

// ------------------------------------------------------------------ light cones, sparks, dust
function coneMat(color: number, a: number) {
  return new THREE.ShaderMaterial({
    uniforms: { c: { value: new THREE.Color(color) }, a: { value: a } },
    vertexShader: `varying float vY; varying vec3 vN; varying vec3 vV; void main(){ vY=uv.y; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 c; uniform float a; varying float vY; varying vec3 vN; varying vec3 vV; void main(){ float f=pow(abs(dot(vN,vV)),1.6); float h=pow(vY,1.4); gl_FragColor=vec4(c*a*f*h,1.); }`,
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
}
function lampCone(pos: THREE.Vector3, len: number, radius: number, color: number, a: number) {
  const geo = new THREE.CylinderGeometry(0.4, radius, len, 24, 1, true); geo.translate(0, -len / 2, 0);
  const m = new THREE.Mesh(geo, coneMat(color, a)); m.position.copy(pos); scene.add(m); FX.push(m); return m;
}
const MAXS = 900;
const sp = { p: new Float32Array(MAXS * 3), v: new Float32Array(MAXS * 3), life: new Float32Array(MAXS), max: new Float32Array(MAXS) };
const sGeo = new THREE.BufferGeometry(), sPos = new Float32Array(MAXS * 3), sCol = new Float32Array(MAXS * 3);
sGeo.setAttribute("position", new THREE.BufferAttribute(sPos, 3)); sGeo.setAttribute("color", new THREE.BufferAttribute(sCol, 3));
const sMat = new THREE.PointsMaterial({ size: 3, sizeAttenuation: false, vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
const sparks = new THREE.Points(sGeo, sMat); sparks.frustumCulled = false; scene.add(sparks);
function emit(at: THREE.Vector3, n: THREE.Vector3, count: number, speed: number) {
  for (let i = 0; i < count; i++) {
    let k = -1; for (let j = 0; j < MAXS; j++) if (sp.life[j] <= 0) { k = j; break; } if (k < 0) return;
    const d = new THREE.Vector3(n.x + R(-0.8, 0.8), n.y + R(-0.3, 1), n.z + R(-0.8, 0.8)).normalize().multiplyScalar(speed * R(0.4, 1.2));
    sp.p.set([at.x, at.y, at.z], k * 3); sp.v.set([d.x, d.y, d.z], k * 3); sp.max[k] = sp.life[k] = R(0.5, 1.5);
  }
}
function stepSparks(dt: number) {
  for (let i = 0; i < MAXS; i++) {
    const o = i * 3;
    if (sp.life[i] <= 0) { sCol[o] = sCol[o + 1] = sCol[o + 2] = 0; sPos[o + 1] = -10; continue; }
    sp.life[i] -= dt; sp.v[o + 1] -= 9.8 * dt;
    sp.p[o] += sp.v[o] * dt; sp.p[o + 1] += sp.v[o + 1] * dt; sp.p[o + 2] += sp.v[o + 2] * dt;
    if (sp.p[o + 1] < 0.05) { sp.p[o + 1] = 0.05; sp.v[o + 1] *= -0.35; sp.v[o] *= 0.6; sp.v[o + 2] *= 0.6; }
    sPos.set([sp.p[o], sp.p[o + 1], sp.p[o + 2]], o);
    // stepped colour, white to red, like the game's palette ramps
    const t = sp.life[i] / sp.max[i], c = t > 0.75 ? [4, 4, 3.6] : t > 0.5 ? [4, 3, 1] : t > 0.25 ? [3.4, 1.4, 0.3] : [1.6, 0.4, 0.1];
    sCol.set(c, o);
  }
  sGeo.attributes.position.needsUpdate = true; sGeo.attributes.color.needsUpdate = true;
}
const DUST = 900, dGeo = new THREE.BufferGeometry(), dPos = new Float32Array(DUST * 3);
for (let i = 0; i < DUST; i++) dPos.set([R(-40, 40), R(0, 28), R(-60, 16)], i * 3);
dGeo.setAttribute("position", new THREE.BufferAttribute(dPos, 3));
const dMat = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, color: 0xffe2b8, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
const dust = new THREE.Points(dGeo, dMat); scene.add(dust);
const flareTex = pixTex(16, 16, (c) => { const r = [[8, "#5aa0ff40"], [5, "#bfe4ffa0"], [2, "#ffffff"]] as const; for (const [rad, col] of r) for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) if (Math.hypot(x - 7.5, y - 7.5) < rad) R2(c, x, y, 1, 1, col); });
const flare = new THREE.Sprite(new THREE.SpriteMaterial({ map: flareTex, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, color: new THREE.Color(3, 3, 3) }));
scene.add(flare);

// ------------------------------------------------------------------ lights
const lights = new THREE.Group(); scene.add(lights);
const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0.8); scene.add(hemi);
let weldLight: THREE.PointLight;
function buildLights(D: Design) {
  for (const m of FX.splice(0)) scene.remove(m);
  lights.clear();
  hemi.color.set(D.sky); hemi.groundColor.set(D.ground); hemi.intensity = D.hemi;
  scene.fog = new THREE.FogExp2(D.fog, D.fogD); scene.background = new THREE.Color(D.fog);
  const key = new THREE.SpotLight(D.key, D.keyI, 70, 0.32, 0.7, 1.6); key.position.set(-4, 24, 18); key.target.position.copy(PLAYER_POS).add(new THREE.Vector3(0, 5, 0));
  key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0005; lights.add(key, key.target);
  const rim = new THREE.SpotLight(D.rim, D.rimI, 60, 0.38, 0.7, 1.6); rim.position.set(22, 14, -16); rim.target.position.copy(PLAYER_POS).add(new THREE.Vector3(0, 6, 0)); lights.add(rim, rim.target);
  const lampM = new THREE.MeshBasicMaterial({ color: new THREE.Color(D.lamp).multiplyScalar(2.4), toneMapped: false });
  ([[LEFT_POS.x, -26, 1], [-36, -52, 0.6], [10, -48, 0.75], [30, -30, 0.55], [6.5, 1, 0.5]] as const).forEach(([x, z, a], i) => {
    const top = new THREE.Vector3(x, 27, z);
    box(2.6, 0.5, 2.6, mat(0x15131c), x, top.y + 0.3, z, lights); box(2.2, 0.08, 2.2, lampM, x, top.y, z, lights).castShadow = false;
    const s = new THREE.SpotLight(D.lamp, D.lampI * a, 45, 0.5, 0.8, 1.4); s.position.copy(top); s.target.position.set(x, 0, z); lights.add(s, s.target);
    if (i === 0) { s.castShadow = true; s.shadow.mapSize.set(1024, 1024); }
    lampCone(top, 26, 9, D.lamp, D.shaftA * a * 1.8);
  });
  for (let i = -3; i <= 3; i++) { const m = lampCone(new THREE.Vector3(i * 9 + 4, 31, -71), 70, 7, D.shaft, D.shaftA * 0.55); m.rotation.x = -0.95; m.rotation.z = 0.15; }
  const flood = new THREE.SpotLight(D.lamp, 120, 40, 0.5, 0.6, 1.4); flood.position.set(-4, 4.2, -12); flood.target.position.set(LEFT_POS.x, 6, LEFT_POS.z); lights.add(flood, flood.target);
  const far = new THREE.PointLight(0x46d8ff, 220, 50, 1.3); far.position.set(18, 4, -50); lights.add(far);
  weldLight = new THREE.PointLight(0xbfe4ff, 0, 30, 1.5); lights.add(weldLight);
}

// ------------------------------------------------------------------ the cast
let player: Cutout | null = null, leftMech: Cutout | null = null, playerKey = "", rig: THREE.Object3D | null = null;
// a story scene's staging: the pilot's mech alone in the workshop, and whether it's powered up (idling)
let alone = false, live = -1, frame = 0;
const farMechs: Cutout[] = [];
const arc = new THREE.Vector3(), arcN = new THREE.Vector3(1, 0.1, 0.4).normalize();
const removeCutout = (c: Cutout) => { scene.remove(c.group); SPRITES.splice(SPRITES.indexOf(c.mesh), 1); (c.mesh.material as THREE.Material).dispose(); c.frames.forEach((t) => t.dispose()); c.mesh.geometry.dispose(); };
function setPlayer(l: Loadout, color: number) {
  const key = JSON.stringify([l.frame, l.slots, color]);
  if (key === playerKey) return;
  playerKey = key;
  if (player) removeCutout(player);
  frame = 0;
  player = mechCutout(l, color, true, 12.5, true); player.group.position.copy(PLAYER_POS);
}
const stock = (frame: string) => (PREBUILTS.find((p) => p.loadout.frame === frame) ?? PREBUILTS[0]).loadout;
function buildCast() {
  // other pilots' mechs in for repair, in the far bays
  leftMech = mechCutout(stock("bullhorn"), 4, false, 11); leftMech.group.position.copy(LEFT_POS);
  ([["rampart", 1, 10, -48, true], ["spotter", 3, -36, -52, false], ["weaver", 5, 30, -30, true]] as const).forEach(([f, col, x, z, flip]) => { const m = mechCutout(stock(f), col, flip, 10); m.group.position.set(x, 0, z); farMechs.push(m); });
  // the welding rig works on the left mech's flank, facing the bay
  const u = leftMech.group.userData, row = Math.round(u.top + (MECH_OY - u.top) * 0.35);
  arc.set(LEFT_POS.x + u.rightAt(row) - 0.2, (MECH_OY + 1 - row) * u.unit, LEFT_POS.z + 0.4);
  const basket = arc.clone().add(new THREE.Vector3(1.7, -1.2, 1.4));
  boomLift(new THREE.Vector3(basket.x + 5, 0, basket.z + 3), basket);
}

// ------------------------------------------------------------------ post: lens and grade
const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bokeh = new BokehPass(scene, camera, { focus: 22, aperture: 0.00028, maxblur: 0.011 });
// The depth pass must see sprites by their silhouettes, not their quads, and must not see the light and sparks.
// BokehPass sets scene.overrideMaterial for it; catch that and give each mesh its own depth material instead.
{
  const plain = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); plain.blending = THREE.NoBlending;
  const saved = new Map<THREE.Object3D, THREE.Material | THREE.Material[]>();
  const hidden: THREE.Object3D[] = [];
  Object.defineProperty(scene, "overrideMaterial", {
    get: () => null,
    set: (v) => {
      if (v) {
        scene.traverse((o: any) => {
          if (FX.includes(o) || o === sparks || o === dust || o === flare || (o.material && (o.material.blending === THREE.AdditiveBlending || o.material.transparent))) { if (o.visible) { hidden.push(o); o.visible = false; } return; }
          if (o.isMesh) { saved.set(o, o.material); o.material = SPRITES.includes(o) ? o.customDepthMaterial : plain; }
        });
      } else {
        saved.forEach((m, o: any) => (o.material = m)); saved.clear();
        hidden.forEach((o) => (o.visible = true)); hidden.length = 0;
      }
    },
  });
}
composer.addPass(bokeh);
const bloom = new UnrealBloomPass(new THREE.Vector2(512, 512), 0.55, 0.4, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, gain: { value: new THREE.Vector3(1, 1, 1) } },
  vertexShader: `varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`,
  fragmentShader: `uniform sampler2D tDiffuse; uniform float time; uniform vec3 gain; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
    void main(){ vec2 c=vUv-.5; float r=dot(c,c); vec3 col=texture2D(tDiffuse,vUv).rgb*gain; col*=1.-r*1.15; col+=(h(gl_FragCoord.xy+fract(time*7.)*91.)-.5)*.03; gl_FragColor=vec4(col,1.); }`,
});
composer.addPass(grade);

// ------------------------------------------------------------------ run
const D = NIGHT;
buildSet(D); buildGantry(); buildLights(D); buildCast();
grade.uniforms.gain.value.set(...D.gain);

const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let weldOn = false, weldT = 0.5, grindT = 2, t = 0;
const look = new THREE.Vector3();
const face = (g: THREE.Object3D) => (g.rotation.y = Math.atan2(camera.position.x - g.position.x, camera.position.z - g.position.z));
return {
  canvas,
  setMech: setPlayer,
  setStage(o) {
    alone = o.alone;
    live = o.live;
    for (const c of [leftMech, ...farMechs]) if (c) c.group.visible = !alone;
    if (rig) rig.visible = !alone;
  },
  resize(w, h, dpr) {
    const pr = Math.min(dpr, 1.5);
    renderer.setPixelRatio(pr); composer.setPixelRatio(pr); renderer.setSize(w, h, false); composer.setSize(w, h);
    canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
    const asp = w / h; camera.aspect = asp; camera.fov = asp < 1.5 ? 36 + (1.5 - asp) * 26 : 36;
    camera.userData.shift = asp < 1.5 ? Math.min((1.5 - asp) * 5, 5) : 0; camera.updateProjectionMatrix();
    (bokeh.uniforms as Record<string, THREE.IUniform>).aspect.value = asp;
  },
  render(dt) {
    dt = Math.min(dt, 0.05); t += dt;
    // the lens drifts a little; the mechs hold still
    const sw = reduce ? 0 : 1, sh = camera.userData.shift || 0;
    camera.position.set(-1.5 + sh + Math.sin(t * 0.11) * 0.6 * sw, 10 + Math.sin(t * 0.17) * 0.15 * sw, 27 + Math.sin(t * 0.07) * 0.4 * sw);
    look.set(-0.5 + sh, 5.6, -5); camera.lookAt(look);
    (bokeh.uniforms as Record<string, THREE.IUniform>).focus.value = camera.position.distanceTo(PLAYER_POS);
    for (const c of [player, leftMech, ...farMechs]) if (c) face(c.group);
    // powered up: the idle bob, as in a match
    const f = live >= 0 && player && player.frames.length > 1 ? (Math.floor(live * 2.2) + 1) % 2 : 0;
    if (player && f !== frame) {
      frame = f;
      const m = player.mesh.material as THREE.MeshStandardMaterial;
      m.map = m.emissiveMap = player.frames[f];
      player.mesh.customDepthMaterial = player.depth[f];
    }
    weldT -= dt;
    if (alone) {
      weldOn = false;
      weldT = Math.max(weldT, 0.1);
    }
    if (weldT <= 0) { weldOn = !weldOn; weldT = weldOn ? R(1.2, 3.2) : R(0.6, 2.2); }
    if (weldOn && !reduce) { emit(arc, arcN, Math.floor(R(3, 10)), R(3, 7)); weldLight.position.copy(arc).addScaledVector(arcN, 0.6); weldLight.intensity = R(120, 380); flare.visible = true; flare.position.copy(arc); flare.scale.setScalar(R(0.8, 1.6)); }
    else { weldLight.intensity *= 0.6; flare.visible = false; }
    grindT -= dt;
    if (grindT < 0) { if (grindT < -1.4) grindT = R(2, 5); if (!reduce && !alone) emit(new THREE.Vector3(28.5, 6, -29), new THREE.Vector3(-0.6, 0.6, 0.6), 4, 6); }
    stepSparks(dt);
    for (let i = 0; i < DUST; i++) { dPos[i * 3 + 1] += dt * 0.12; if (dPos[i * 3 + 1] > 28) dPos[i * 3 + 1] = 0; }
    dGeo.attributes.position.needsUpdate = true;
    grade.uniforms.time.value = t;
    composer.render(dt);
  },
};
}
