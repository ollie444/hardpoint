// The stage: how the 3D pixel art is drawn. A real 3D world goes into a low-resolution target, gets its outlines and
// glow, and is enlarged with hard edges; its detail is fixed past the middle zoom (`lock`). The test scene and the
// game both draw through this, so they look the same.

import * as THREE from "three";
import { Sight } from "./army";
import { hex, type Instances, type RGB } from "./models";
import * as GL from "./shaders";
import { CUTS, type SoldierKit } from "./soldiers";

/** The camera's downward tilt. */
export const PITCH = (40 * Math.PI) / 180;
const REACH = 140; // camera distance; it is orthographic, so this only has to clear the giant
const RANGE = 300; // far plane
export const SUN = new THREE.Vector3(-0.62, 0.86, 0.36).normalize();
const SHADOW_SIZE = 2048;
export const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export interface Biome {
  ground: string[];
  dirt: string[];
  speck: string[];
  leaf: string[];
  tuft: string[];
  shade: RGB;
  rock: string;
}
export const BIOMES: Record<string, Biome> = {
  Grass: {
    ground: ["#2f6b32", "#4b8f36", "#6aac3b", "#93c344"],
    dirt: ["#6d3a24", "#94512a", "#b56a3a"],
    speck: ["#3d7a35", "#d3e27a"],
    leaf: ["#12313a", "#1f5a3a", "#3b8a3a", "#9ccc4e"],
    tuft: ["#2c6a34", "#7dbb42", "#3f8638"],
    shade: [0.5, 0.62, 0.8],
    rock: "#a5a3ad",
  },
  Snow: {
    ground: ["#b9c3dc", "#cfd6e6", "#e2e6ef", "#f4f5f8"],
    dirt: ["#5b4a58", "#7a6469", "#b9b6c9"],
    speck: ["#aab4d0", "#ffffff"],
    leaf: ["#152c3c", "#2a5350", "#9db4c6", "#f6f8fb"],
    tuft: ["#8a7a63", "#b39a6c", "#a3acc4"],
    shade: [0.6, 0.67, 0.93],
    rock: "#a9adc0",
  },
};

export const u = <T,>(value: T) => ({ value });
export type Uniforms = Record<string, { value: unknown }>;
export const raw = (vertexShader: string, fragmentShader: string, uniforms: Uniforms, extra: THREE.ShaderMaterialParameters = {}) =>
  new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader, fragmentShader, uniforms, blending: THREE.NoBlending, ...extra });

/** What a scene can ask of the picture, read afresh every frame. `pixels`: -1 fine, 0 medium, 1 chunky. */
export interface Picture { pixels: number; lock: number; outlines: boolean }
/** `y` is the height it looks at, and `pitch` how steeply: both are fixed in play. */
export interface Look { x: number; z: number; angle: number; zoom: number; y?: number; pitch?: number }
export type Stage = ReturnType<typeof createStage>;

/** `own` swaps in another ground shader, with any uniforms it needs. */
export function createStage(canvas: HTMLCanvasElement, boss: THREE.Vector2, settings: Picture, look: Look, own: { groundVert?: string; groundFrag?: string; ground?: Uniforms } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1);
  renderer.autoClear = false;
  renderer.setClearColor(0x000000, 0);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, RANGE);
  const sunCamera = new THREE.OrthographicCamera(-80, 80, 80, -80, 1, 320);

  const target = (w: number, h: number, options: THREE.RenderTargetOptions = {}) =>
    new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, generateMipmaps: false, ...options });
  const withDepth = (w: number, h: number, count: number) => target(w, h, { count, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
  const shadowRT = withDepth(SHADOW_SIZE, SHADOW_SIZE, 1);
  const sceneRT = withDepth(4, 4, 2);
  const composedRT = target(4, 4);
  const glowA = target(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  const glowB = target(4, 4, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });

  const vecs = (n: number) => Array.from({ length: n }, () => new THREE.Vector3());
  const light = { uSun: u(SUN), uShadeTint: u(new THREE.Vector3()), uShadowMap: u(shadowRT.depthTexture), uShadowMat: u(new THREE.Matrix4()) };
  const ground = {
    ...light,
    uGround: u(vecs(4)),
    uDirt: u(vecs(3)),
    uSpeck: u(vecs(2)),
    uPx: u(0.1),
    uBoss: u(boss),
    uDecal: u(Array.from({ length: GL.MAX_DECALS }, () => new THREE.Vector4())),
    uTele: u(new THREE.Vector4()),
    uArc: u(new THREE.Vector4()),
    uRing: u(new THREE.Vector4()),
    ...own.ground,
  };
  const leaf = u(vecs(4));

  const scene = new THREE.Scene();
  const casters: { mesh: THREE.Mesh; lit: THREE.Material; depth: THREE.Material }[] = [];
  const uncast: THREE.Object3D[] = [];

  function addModel(inst: Instances, o: { outline?: number; flat?: boolean; shadow?: boolean } = {}): Instances {
    const lit = raw(GL.modelVert, GL.modelFrag, { ...light, uLeaf: leaf, uOutline: u(o.outline ?? 0), uFlat: u(o.flat ? 1 : 0) });
    const mesh = new THREE.Mesh(inst.geometry, lit);
    mesh.frustumCulled = false;
    scene.add(mesh);
    if (o.shadow === false) uncast.push(mesh);
    else casters.push({ mesh, lit, depth: raw(GL.modelDepthVert, GL.depthFrag, {}, { side: THREE.DoubleSide }) });
    return inst;
  }

  const groundMesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), raw(own.groundVert ?? GL.groundVert, own.groundFrag ?? GL.groundFrag, ground));
  scene.add(groundMesh);
  uncast.push(groundMesh);

  const troops: { mesh: THREE.Mesh; inst: Instances }[] = [];
  function addSoldiers(inst: Instances, kit: SoldierKit, shadow = true): Instances {
    const bones = { uBones: u(kit.bones), uPx: ground.uPx };
    const lit = raw(GL.soldierVert, GL.soldierFrag, { ...light, ...bones }), mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(inst.geometry, lit);
    mesh.frustumCulled = false;
    scene.add(mesh);
    troops.push({ mesh, inst });
    if (shadow) casters.push({ mesh, lit, depth: raw(GL.soldierDepthVert, GL.depthFrag, bones, { side: THREE.DoubleSide }) });
    else uncast.push(mesh);
    return inst;
  }

  /** Paint the land. Returns the biome, for the scene's own scenery. */
  function paint(land: string | Biome): Biome {
    const b = typeof land === "string" ? BIOMES[land] ?? BIOMES.Grass : land;
    b.ground.forEach((h, i) => ground.uGround.value[i].set(...hex(h)));
    b.dirt.forEach((h, i) => ground.uDirt.value[i].set(...hex(h)));
    b.speck.forEach((h, i) => ground.uSpeck.value[i].set(...hex(h)));
    b.leaf.forEach((h, i) => leaf.value[i].set(...hex(h)));
    light.uShadeTint.value.set(...b.shade);
    return b;
  }

  // ---- camera ----

  /** Seconds passed, and how hard the picture is shaking, 0 to 1. */
  const motion = { clock: 0, shake: 0 };
  /**
   * The art's own pixels: how much of the world each covers, how many are drawn, how many screen pixels one takes at the
   * usual zooms (`scale`) and right now (`shown`). Zooming in past `settings.lock` only grows `shown`: the picture is drawn
   * exactly as it is at the lock and enlarged, so coming closer never brings out more detail.
   */
  const eye = { px: 0.1, w: 0, h: 0, scale: 2, shown: 2 };

  function resize(): void {
    const dpr = window.devicePixelRatio || 1, w = Math.max(2, Math.round(canvas.clientWidth * dpr)), h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    const normal = Math.max(2, Math.round(h / 540)), scale = settings.pixels < 0 ? normal - 1 : normal + settings.pixels * Math.max(1, Math.round(normal / 2)), W = Math.ceil(w / scale) + 3, H = Math.ceil(h / scale) + 3;
    if (canvas.width !== w || canvas.height !== h) renderer.setSize(w, h, false);
    eye.shown = scale * Math.max(1, look.zoom / settings.lock);
    if (eye.w === W && eye.h === H && eye.scale === scale) return;
    Object.assign(eye, { w: W, h: H, scale });
    sceneRT.setSize(W, H);
    composedRT.setSize(W, H);
    glowA.setSize(W >> 1, H >> 1);
    glowB.setSize(W >> 1, H >> 1);
  }

  /** World units from top to bottom of the screen: 60, or more on a tall one so that the giant still fits across. */
  const span = () => Math.max(60, (52 * canvas.height) / canvas.width) / look.zoom;

  const shift = new THREE.Vector2();
  function aimCamera(): void {
    eye.px = span() / (canvas.height / eye.shown);
    const px = eye.px, pitch = look.pitch ?? PITCH, dir = new THREE.Vector3(Math.sin(look.angle) * Math.cos(pitch), Math.sin(pitch), Math.cos(look.angle) * Math.cos(pitch));
    camera.position.copy(dir).multiplyScalar(REACH);
    camera.up.set(0, 1, 0);
    camera.lookAt(0, 0, 0);
    const right = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld.compose(camera.position, camera.quaternion, camera.scale), 0);
    const up = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
    const at = new THREE.Vector3(look.x, look.y ?? 4, look.z);
    // Snap to whole art pixels on the screen's own axes; the blit slides by what was rounded off.
    const jolt = calm ? 0 : motion.shake * motion.shake * 5, sx = at.dot(right) / px + Math.sin(motion.clock * 71) * jolt, sy = at.dot(up) / px + Math.sin(motion.clock * 83) * jolt;
    const gx = Math.floor(sx), gy = Math.floor(sy);
    shift.set(Math.floor((sx - gx) * eye.shown), Math.floor((sy - gy) * eye.shown));
    camera.position.addScaledVector(right, (gx + 0.5 * (eye.w % 2)) * px).addScaledVector(up, (gy + 0.5 * (eye.h % 2)) * px);
    camera.position.addScaledVector(dir, at.dot(dir));
    camera.left = (-eye.w / 2) * px;
    camera.right = (eye.w / 2) * px;
    camera.top = (eye.h / 2) * px;
    camera.bottom = (-eye.h / 2) * px;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    ground.uPx.value = px;

    // The sun's view covers what the camera sees, moved in whole shadow texels so that edges don't swim.
    const half = Math.min(150, Math.hypot((eye.w * px) / 2, (eye.h * px) / 2 / Math.sin(pitch)) + 14), texel = (half * 2) / SHADOW_SIZE;
    sunCamera.position.copy(SUN).multiplyScalar(160);
    sunCamera.lookAt(0, 0, 0);
    sunCamera.updateMatrixWorld();
    const sr = new THREE.Vector3().setFromMatrixColumn(sunCamera.matrixWorld, 0), su = new THREE.Vector3().setFromMatrixColumn(sunCamera.matrixWorld, 1);
    sunCamera.position.addScaledVector(sr, Math.round(at.dot(sr) / texel) * texel).addScaledVector(su, Math.round(at.dot(su) / texel) * texel);
    sunCamera.left = sunCamera.bottom = -half;
    sunCamera.right = sunCamera.top = half;
    sunCamera.updateProjectionMatrix();
    sunCamera.updateMatrixWorld(true);
    light.uShadowMat.value.multiplyMatrices(sunCamera.projectionMatrix, sunCamera.matrixWorldInverse);
    post.uSunView.value.copy(SUN).transformDirection(camera.matrixWorldInverse);
  }

  /** Tells which soldiers matter to what is on the screen now, which past the lock is less than what is drawn. */
  function sight(): (p: THREE.Vector3) => Sight {
    const e = camera.matrixWorld.elements, x = ((canvas.width / eye.shown) * eye.px) / 2, y = ((canvas.height / eye.shown) * eye.px) / 2;
    const across = (px: number, py: number, pz: number) => (px - e[12]) * e[0] + (py - e[13]) * e[1] + (pz - e[14]) * e[2];
    const up = (px: number, py: number, pz: number) => (px - e[12]) * e[4] + (py - e[13]) * e[5] + (pz - e[14]) * e[6];
    // A pike reaches this far from its owner, and its shadow nearly as far again.
    const REACH = 4.5, CAST = 8.5;
    return (p) => {
      const ax = across(p.x, p.y, p.z), ay = up(p.x, p.y, p.z);
      if (Math.abs(ax) < x + REACH && Math.abs(ay) < y + REACH) return Sight.Seen;
      // The shadow lies somewhere between the soldier and the ground, away from the sun.
      const k = Math.max(0, p.y) / SUN.y, gx = p.x - SUN.x * k, gz = p.z - SUN.z * k, bx = across(gx, 0, gz), by = up(gx, 0, gz);
      return Math.min(ax, bx) < x + CAST && Math.max(ax, bx) > -x - CAST && Math.min(ay, by) < y + CAST && Math.max(ay, by) > -y - CAST ? Sight.Shadow : Sight.None;
    };
  }

  // ---- passes ----

  const post = {
    uColor: u(sceneRT.textures[0]), uNormal: u(sceneRT.textures[1]), uDepth: u(sceneRT.depthTexture), uGlow: u(glowA.texture),
    uPx: u(0.1), uRange: u(RANGE), uOutlines: u(1), uSize: u(new THREE.Vector2()), uSunView: u(new THREE.Vector3()),
  };
  const blur = { uTex: u<THREE.Texture>(sceneRT.textures[0]), uDir: u(new THREE.Vector2()), uSize: u(new THREE.Vector2()), uFirst: u(1) };
  const blit = { uTex: u(composedRT.texture), uScale: u(2), uShift: u(shift), uMiddle: u(new THREE.Vector4()) };
  const flat = { depthTest: false, depthWrite: false };
  const composeMat = raw(GL.quadVert, GL.composeFrag, post, flat), blurMat = raw(GL.quadVert, GL.glowFrag, blur, flat), blitMat = raw(GL.quadVert, GL.blitFrag, blit, flat);
  const quad = new THREE.Mesh<THREE.PlaneGeometry, THREE.Material>(new THREE.PlaneGeometry(2, 2), composeMat);
  quad.frustumCulled = false;
  const quadScene = new THREE.Scene().add(quad);

  function pass(material: THREE.Material, to: THREE.WebGLRenderTarget | null): void {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(quadScene, camera);
  }

  /** Draw a frame. `place` puts everything that moves, once the camera is set and `sight` can tell what is in view. */
  function render(place: () => void): void {
    resize();
    aimCamera();
    place();
    for (const { mesh, inst } of troops) {
      // Shadows have a cut of their own, the last.
      const cut = inst.cuts[inst.cuts.length - 1];
      cut.instanceCount = inst.count;
      mesh.geometry = cut;
    }
    const seen = uncast.map((o) => o.visible);
    uncast.forEach((o) => (o.visible = false));
    for (const c of casters) c.mesh.material = c.depth;
    renderer.setRenderTarget(shadowRT);
    renderer.clear();
    renderer.render(scene, sunCamera);
    for (const c of casters) c.mesh.material = c.lit;
    for (const { mesh, inst } of troops) {
      const cut = inst.cuts[Math.max(0, Math.min(inst.cuts.length, CUTS.filter((finest) => finest <= eye.px).length) - 1)];
      cut.instanceCount = inst.seen;
      mesh.geometry = cut;
    }
    uncast.forEach((o, i) => (o.visible = seen[i]));

    renderer.setRenderTarget(sceneRT);
    renderer.clear();
    renderer.render(scene, camera);

    blur.uSize.value.set(glowA.width, glowA.height);
    blur.uTex.value = sceneRT.textures[0];
    blur.uFirst.value = 1;
    blur.uDir.value.set(1 / glowA.width, 0);
    pass(blurMat, glowB);
    blur.uTex.value = glowB.texture;
    blur.uFirst.value = 0;
    blur.uDir.value.set(0, 1 / glowA.height);
    pass(blurMat, glowA);

    post.uPx.value = eye.px;
    post.uSize.value.set(eye.w, eye.h);
    post.uOutlines.value = settings.outlines ? 1 : 0;
    pass(composeMat, composedRT);
    blit.uScale.value = eye.shown;
    blit.uMiddle.value.set(canvas.width >> 1, canvas.height >> 1, eye.w >> 1, eye.h >> 1);
    pass(blitMat, null);
  }

  return { renderer, camera, scene, light, ground, eye, motion, look, casters, uncast, troops, addModel, addSoldiers, paint, span, sight, render };
}
