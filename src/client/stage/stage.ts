// The cinematic stage: the arena rebuilt in WebGL2 at full screen resolution, for the broadcast cameras.
//
// The deck is real geometry: each plate a hex slab with its own pixel art on top, so falling plates tumble away
// into the furnace below. Mechs, mines and barriers are the 2D sprites standing upright on it, always facing the
// lens, casting shadows on the deck. Effects (sparks, missiles, beams, damage numbers, explosions) are drawn by
// the 2D code into a layer that is hung in the world like a curtain through the mechs, so they stay upright and
// sit where their mech is. Around it all: the shaft walls, the floodlit rim, searchlights, rising embers. Then
// the lens: depth of field with bokeh, bloom, ghosts, grade, grain.

import type { Scene, MechVis } from "../scene";
import { plateBuf, inTop, wallBuf, pillarBuf, DECK, HAZARD, WALL_RAMP, PILLAR_RAMP, HEX_D, type PlateKind } from "../gfx/sprites";
import { plateKind, seeThrough } from "../scene";
import { fromHex, type RGBA } from "../gfx/pix";
import { PILLAR_HP } from "../../engine";
import { type Cam3, type RenderCam, type V3, renderCam, toWorld, FORESHORTEN, RISE, norm, dot, sub } from "./camera";
import * as S from "./shaders";

const KINDS: PlateKind[] = ["deck", "deck2", "core", "flagged"];
const CELL = 40;
const KEY_DIR: V3 = norm([0.45, -1.0, -0.55]);
/** Ground offset of a cast shadow per unit of height: long shadows thrown back and right by the low floodlights. */
const SHADOW = { x: 0.62, z: -0.62 };
const RIM_R = 760;
const RIM_Y = 430;

export interface StageFrame {
  scene: Scene;
  cam: Cam3;
  /** The scene canvas's size, in its pixels. */
  W: number;
  H: number;
  shake: { x: number; y: number };
  punch: number;
  impact: number;
  impactColor: string;
  time: number;
  /** Pull focus to the mech mid-frame rather than the shot's own focus point. */
  autofocus: boolean;
  /** Draws what lies flat on the deck in scene pixels (marks, paths, reticles), painted onto the plates. */
  decal?: (ctx: CanvasRenderingContext2D) => void;
  /** 0 = the full broadcast lens, 1 = the play view's cleaner one (less fringing and flare, fewer embers). */
  calm?: number;
  /** Draws more of what stands up off the deck (health bars, plan ghosts), after the effects. */
  air?: (ctx: CanvasRenderingContext2D) => void;
}

/** 0..1 display rgb from a packed pixel. */
const rgbOf = (c: RGBA): V3 => [(c & 255) / 255, ((c >>> 8) & 255) / 255, ((c >>> 16) & 255) / 255];
const lin = (c: V3): V3 => [c[0] ** 2.2, c[1] ** 2.2, c[2] ** 2.2];

class Prog {
  readonly p: WebGLProgram;
  private loc = new Map<string, WebGLUniformLocation | null>();
  constructor(private gl: WebGL2RenderingContext, vs: string, fs: string) {
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s)}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
    this.p = p;
  }
  use(): this {
    this.gl.useProgram(this.p);
    return this;
  }
  u(n: string): WebGLUniformLocation | null {
    if (!this.loc.has(n)) this.loc.set(n, this.gl.getUniformLocation(this.p, n));
    return this.loc.get(n)!;
  }
  f(n: string, ...v: number[]): this {
    const l = this.u(n);
    if (l === null) return this;
    const g = this.gl;
    if (v.length === 1) g.uniform1f(l, v[0]);
    else if (v.length === 2) g.uniform2f(l, v[0], v[1]);
    else if (v.length === 3) g.uniform3f(l, v[0], v[1], v[2]);
    else g.uniform4f(l, v[0], v[1], v[2], v[3]);
    return this;
  }
  v3(n: string, v: V3): this {
    return this.f(n, v[0], v[1], v[2]);
  }
  arr4(n: string, a: Float32Array): this {
    const l = this.u(n);
    if (l !== null) this.gl.uniform4fv(l, a);
    return this;
  }
  arr3(n: string, a: Float32Array): this {
    const l = this.u(n);
    if (l !== null) this.gl.uniform3fv(l, a);
    return this;
  }
  i(n: string, v: number): this {
    const l = this.u(n);
    if (l !== null) this.gl.uniform1i(l, v);
    return this;
  }
  m4(n: string, m: Float32Array): this {
    const l = this.u(n);
    if (l !== null) this.gl.uniformMatrix4fv(l, false, m);
    return this;
  }
  tex(n: string, unit: number, t: WebGLTexture): this {
    const g = this.gl;
    g.activeTexture(g.TEXTURE0 + unit);
    g.bindTexture(g.TEXTURE_2D, t);
    return this.i(n, unit);
  }
}

interface Target {
  fb: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

export class Stage {
  readonly canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext;
  private prism: Prog;
  private sprite: Prog;
  private air: Prog;
  private sky: Prog;
  private shaft: Prog;
  private ember: Prog;
  private coc: Prog;
  private bokeh: Prog;
  private dof: Prog;
  private bright: Prog;
  private down: Prog;
  private up: Prog;
  private final: Prog;
  private empty: WebGLVertexArrayObject;
  private prismVao: WebGLVertexArrayObject;
  private prismInst: WebGLBuffer;
  private spriteVao: WebGLVertexArrayObject;
  private spriteInst: WebGLBuffer;
  private shaftVao: WebGLVertexArrayObject;
  private shaftInst: WebGLBuffer;
  private emberVao: WebGLVertexArrayObject;
  private emberCount = 700;
  private airVao: WebGLVertexArrayObject;
  private airPos: WebGLBuffer;
  private airIdx = 0;
  private readonly GX = 64;
  private readonly GY = 36;
  private staticAtlas: WebGLTexture;
  private spriteAtlas: WebGLTexture;
  private airTex: WebGLTexture;
  private atlasCanvas = document.createElement("canvas");
  private actx: CanvasRenderingContext2D;
  readonly airCanvas = document.createElement("canvas");
  private decalCanvas = document.createElement("canvas");
  private decalCtx: CanvasRenderingContext2D;
  private decalTex: WebGLTexture;
  /** The camera of the last frame drawn, for picking. */
  lastCam: RenderCam | null = null;
  private airCtx: CanvasRenderingContext2D;
  private pxW = 0;
  private pxH = 0;
  private sceneT!: Target;
  private depthTex!: WebGLTexture;
  private dofT!: Target;
  private dofDepthFb!: WebGLFramebuffer;
  private cocT!: Target;
  private bokehT!: Target;
  private bloom: Target[] = [];
  private focusSm = -1;
  private lastT = 0;

  static create(): Stage | null {
    try {
      const canvas = document.createElement("canvas");
      const gl = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "high-performance", preserveDrawingBuffer: false });
      if (!gl || !gl.getExtension("EXT_color_buffer_float")) return null;
      return new Stage(canvas, gl);
    } catch (err) {
      console.warn("cinematic stage unavailable:", err);
      return null;
    }
  }

  private constructor(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext) {
    this.canvas = canvas;
    this.gl = gl;
    this.prism = new Prog(gl, S.PRISM_VS, S.PRISM_FS);
    this.sprite = new Prog(gl, S.SPRITE_VS, S.SPRITE_FS);
    this.air = new Prog(gl, S.AIR_VS, S.AIR_FS);
    this.sky = new Prog(gl, S.FULL_VS, S.SKY_FS);
    this.shaft = new Prog(gl, S.SHAFT_VS, S.SHAFT_FS);
    this.ember = new Prog(gl, S.EMBER_VS, S.EMBER_FS);
    this.coc = new Prog(gl, S.FULL_VS, S.COC_FS);
    this.bokeh = new Prog(gl, S.FULL_VS, S.BOKEH_FS);
    this.dof = new Prog(gl, S.FULL_VS, S.DOF_FS);
    this.bright = new Prog(gl, S.FULL_VS, S.BRIGHT_FS);
    this.down = new Prog(gl, S.FULL_VS, S.DOWN_FS);
    this.up = new Prog(gl, S.FULL_VS, S.UP_FS);
    this.final = new Prog(gl, S.FULL_VS, S.FINAL_FS);
    this.empty = gl.createVertexArray()!;
    this.actx = this.atlasCanvas.getContext("2d")!;
    this.atlasCanvas.width = 1024;
    this.atlasCanvas.height = 512;
    this.airCtx = this.airCanvas.getContext("2d")!;
    this.decalCtx = this.decalCanvas.getContext("2d")!;

    // ---- the hex slab: top, six sides, bottom; radius 1, top at 0, bottom at -1
    const v: number[] = [];
    const ring = (k: number): [number, number] => [Math.cos((k * Math.PI) / 3), Math.sin((k * Math.PI) / 3)];
    for (let k = 0; k < 6; k++) {
      const [ax, az] = ring(k), [bx, bz] = ring(k + 1);
      v.push(0, 0, 0, 0, 1, 0, 0, ax, 0, az, 0, 1, 0, 0, bx, 0, bz, 0, 1, 0, 0);
      const mid = ((k + 0.5) * Math.PI) / 3;
      const nx = Math.cos(mid), nz = Math.sin(mid);
      v.push(ax, 0, az, nx, 0, nz, 1, bx, 0, bz, nx, 0, nz, 1, bx, -1, bz, nx, 0, nz, 1);
      v.push(ax, 0, az, nx, 0, nz, 1, bx, -1, bz, nx, 0, nz, 1, ax, -1, az, nx, 0, nz, 1);
      v.push(0, -1, 0, 0, -1, 0, 2, bx, -1, bz, 0, -1, 0, 2, ax, -1, az, 0, -1, 0, 2);
    }
    this.prismVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.prismVao);
    this.buffer(new Float32Array(v), [
      [0, 3, 7, 0],
      [1, 3, 7, 3],
      [2, 1, 7, 6],
    ]);
    this.prismInst = this.instanceBuffer([
      [3, 4],
      [4, 4],
      [5, 4],
      [6, 4],
      [7, 4],
    ]);

    // ---- sprite quads
    this.spriteVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.spriteVao);
    this.buffer(new Float32Array([0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1]), [[0, 2, 2, 0]]);
    this.spriteInst = this.instanceBuffer([
      [1, 4],
      [2, 4],
      [3, 4],
    ]);

    // ---- light shafts
    this.shaftVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.shaftVao);
    this.buffer(new Float32Array([-1, 0, 1, 0, 1, 1, -1, 0, 1, 1, -1, 1]), [[0, 2, 2, 0]]);
    this.shaftInst = this.instanceBuffer([
      [1, 4],
      [2, 4],
      [3, 4],
    ]);

    // ---- embers (their motion is all in the shader)
    this.emberVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.emberVao);
    this.buffer(new Float32Array([-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1]), [[0, 2, 2, 0]]);
    const seeds = new Float32Array(this.emberCount * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random();
    const sb = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, sb);
    gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 16, 0);
    gl.vertexAttribDivisor(1, 1);

    // ---- the effects curtain: a grid whose points move every frame
    this.airVao = gl.createVertexArray()!;
    gl.bindVertexArray(this.airVao);
    this.airPos = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.airPos);
    gl.bufferData(gl.ARRAY_BUFFER, this.GX * this.GY * 5 * 4, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 20, 0);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 20, 12);
    const idx: number[] = [];
    for (let j = 0; j < this.GY - 1; j++)
      for (let i = 0; i < this.GX - 1; i++) {
        const a = j * this.GX + i;
        idx.push(a, a + 1, a + this.GX + 1, a, a + this.GX + 1, a + this.GX);
      }
    const ib = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(idx), gl.STATIC_DRAW);
    this.airIdx = idx.length;
    gl.bindVertexArray(null);

    this.staticAtlas = this.makeTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    this.uploadCanvas(this.staticAtlas, this.buildStaticAtlas(), false);
    this.spriteAtlas = this.makeTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    this.airTex = this.makeTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
    this.decalTex = this.makeTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST);
  }

  // ------------------------------------------------------------------------------------------ GL plumbing

  private buffer(data: Float32Array, attrs: [number, number, number, number][]): void {
    const gl = this.gl;
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    for (const [loc, n, stride, off] of attrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4);
    }
  }

  /** An instance buffer for the bound VAO: [location, floats] in order. */
  private instanceBuffer(attrs: [number, number][]): WebGLBuffer {
    const gl = this.gl;
    const b = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, b);
    const stride = attrs.reduce((s, a) => s + a[1], 0) * 4;
    let off = 0;
    for (const [loc, n] of attrs) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride, off);
      gl.vertexAttribDivisor(loc, 1);
      off += n * 4;
    }
    return b;
  }

  private makeTex(w: number, h: number, internal: number, format: number, type: number, filter: number): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }

  private uploadCanvas(t: WebGLTexture, c: HTMLCanvasElement, mips: boolean): void {
    const gl = this.gl;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    if (mips) {
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    }
  }

  private target(w: number, h: number): Target {
    const gl = this.gl;
    const tex = this.makeTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { fb, tex, w, h };
  }

  private freeTarget(t: Target | undefined): void {
    if (!t) return;
    this.gl.deleteFramebuffer(t.fb);
    this.gl.deleteTexture(t.tex);
  }

  /** Size the drawing buffer: device pixels, capped so a big phone screen stays smooth. */
  resize(cssW: number, cssH: number, pxW: number, pxH: number): void {
    const budget = 2_600_000;
    const k = Math.min(1, Math.sqrt(budget / Math.max(1, pxW * pxH)));
    const w = Math.max(64, Math.round(pxW * k)), h = Math.max(64, Math.round(pxH * k));
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    if (w === this.pxW && h === this.pxH) return;
    this.pxW = this.canvas.width = w;
    this.pxH = this.canvas.height = h;
    const gl = this.gl;
    this.freeTarget(this.sceneT);
    this.freeTarget(this.dofT);
    this.freeTarget(this.cocT);
    this.freeTarget(this.bokehT);
    for (const b of this.bloom) this.freeTarget(b);
    if (this.depthTex) gl.deleteTexture(this.depthTex);
    if (this.dofDepthFb) gl.deleteFramebuffer(this.dofDepthFb);
    this.sceneT = this.target(w, h);
    this.depthTex = this.makeTex(w, h, gl.DEPTH24_STENCIL8, gl.DEPTH_STENCIL, gl.UNSIGNED_INT_24_8, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneT.fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    this.dofT = this.target(w, h);
    this.dofDepthFb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dofDepthFb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.dofT.tex, 0);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.TEXTURE_2D, this.depthTex, 0);
    const hw = Math.max(1, w >> 1), hh = Math.max(1, h >> 1);
    this.cocT = this.target(hw, hh);
    this.bokehT = this.target(hw, hh);
    this.bloom = [];
    for (let i = 0; i < 6; i++) this.bloom.push(this.target(Math.max(1, w >> (i + 1)), Math.max(1, h >> (i + 1))));
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  // ------------------------------------------------------------------------------------------ atlases

  /** Plate tops (each kind and seed, sides cut away), the wall and the pillars. */
  private buildStaticAtlas(): HTMLCanvasElement {
    const c = document.createElement("canvas");
    c.width = CELL * 20;
    c.height = 64;
    const x = c.getContext("2d")!;
    KINDS.forEach((k, ki) => {
      for (let s = 0; s < 4; s++) x.drawImage(plateBuf(k, s).map((px, i, j) => (inTop(i, j) ? px : 0)).toCanvas(), (ki * 4 + s) * CELL, 0);
    });
    x.drawImage(wallBuf().toCanvas(), 16 * CELL, 0);
    for (let d = 0; d < 3; d++) x.drawImage(pillarBuf(d).toCanvas(), (17 + d) * CELL, 0);
    return c;
  }

  // ------------------------------------------------------------------------------------------ the frame

  render(fr: StageFrame): void {
    const gl = this.gl;
    if (!this.pxW) return;
    const { scene, W, H } = fr;
    const ox = scene.cx, oy = scene.cy;
    const rc = renderCam(fr.cam, ox, oy, H, this.pxW / this.pxH, this.pxH, fr.shake, fr.punch);
    this.lastCam = rc;
    const subject = toWorld(fr.cam.fx, fr.cam.fy, ox, oy);
    this.autofocus(scene, rc, fr.time, fr.autofocus);

    // the effects layer, drawn by the 2D code
    if (this.airCanvas.width !== W || this.airCanvas.height !== H) {
      this.airCanvas.width = W;
      this.airCanvas.height = H;
    }
    this.airCtx.clearRect(0, 0, W, H);
    this.airCtx.imageSmoothingEnabled = false;
    scene.drawAir(this.airCtx);
    fr.air?.(this.airCtx);
    this.uploadCanvas(this.airTex, this.airCanvas, true);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    if (fr.decal) {
      if (this.decalCanvas.width !== W || this.decalCanvas.height !== H) {
        this.decalCanvas.width = W;
        this.decalCanvas.height = H;
      }
      this.decalCtx.clearRect(0, 0, W, H);
      this.decalCtx.imageSmoothingEnabled = false;
      fr.decal(this.decalCtx);
      this.uploadCanvas(this.decalTex, this.decalCanvas, false);
    }

    const prisms = this.buildPrisms(scene, fr.time);
    const sprites = this.buildSprites(scene, rc);
    const lights = this.lights(scene, fr.time, subject);

    // ---------------------------------------------------------------- the scene
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.sceneT.fb);
    gl.viewport(0, 0, this.pxW, this.pxH);
    gl.clearColor(0, 0, 0, 1);
    gl.clearDepth(1);
    gl.clearStencil(0);
    gl.depthMask(true);
    gl.stencilMask(0xff);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    gl.disable(gl.CULL_FACE);

    // backdrop
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.disable(gl.STENCIL_TEST);
    gl.depthMask(false);
    this.sky.use().f("uShift", rc.shift[0], rc.shift[1]).v3("uEye", rc.viewEye).v3("uF", rc.f).v3("uRr", rc.rr).v3("uUr", rc.ur).f("uTanH", Math.tan(Math.max(rc.fov, 0.55) / 2)).f("uAspect", rc.aspect).f("uTime", fr.time).arr4("uFlood", lights.flood);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // the deck and the blocks on it
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.depthMask(true);
    gl.enable(gl.STENCIL_TEST);
    gl.stencilFunc(gl.ALWAYS, 1, 0xff);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.REPLACE);
    this.prism.use().m4("uVP", rc.vp).tex("uAtlas", 0, this.staticAtlas).tex("uDecal", 4, this.decalTex).f("uDecalOn", fr.decal ? 1 : 0);
    this.setLights(this.prism, lights, rc, ox, oy, W, H, fr.time);
    gl.bindVertexArray(this.prismVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.prismInst);
    gl.bufferData(gl.ARRAY_BUFFER, prisms.data, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 72, prisms.n);

    // shadows, only on the deck
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.stencilFunc(gl.EQUAL, 1, 0xff);
    const rh = norm([rc.r[0], 0, rc.r[2]]);
    this.sprite.use().m4("uVP", rc.vp).tex("uAtlas", 0, this.spriteAtlas).v3("uR", rc.r).v3("uU", rc.u).v3("uRh", rh).f("uShadow", SHADOW.x, SHADOW.z, 1);
    this.setLights(this.sprite, lights, rc, ox, oy, W, H, fr.time);
    this.sprite.f("uRimTop", 0.35, 0.5, 0.9).f("uRimSide", 0.5, 0.55, 0.8);
    gl.bindVertexArray(this.spriteVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.spriteInst);
    gl.bufferData(gl.ARRAY_BUFFER, sprites.data, gl.DYNAMIC_DRAW);
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.KEEP);
    this.sprite.i("uMode", 2);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, sprites.n);
    // a cast shadow darkens a spot once, however many fall on it
    gl.stencilOp(gl.KEEP, gl.KEEP, gl.ZERO);
    this.sprite.i("uMode", 1);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, sprites.n);
    gl.disable(gl.STENCIL_TEST);

    // the sprites, back to front
    gl.depthMask(true);
    this.sprite.i("uMode", 0);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, sprites.n);

    // searchlights
    gl.depthMask(false);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.shaft.use().m4("uVP", rc.vp).v3("uEye", rc.eye).f("uTime", fr.time);
    gl.bindVertexArray(this.shaftVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shaftInst);
    gl.bufferData(gl.ARRAY_BUFFER, lights.shafts, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, lights.shafts.length / 12);

    // the effects curtain, over everything like the 2D view draws it
    gl.disable(gl.DEPTH_TEST);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.updateAir(scene, rc, W, H, ox, oy);
    this.air.use().m4("uVP", rc.vp).tex("uAir", 0, this.airTex);
    gl.bindVertexArray(this.airVao);
    gl.drawElements(gl.TRIANGLES, this.airIdx, gl.UNSIGNED_SHORT, 0);
    gl.disable(gl.BLEND);

    // ---------------------------------------------------------------- the lens
    const half = (p: Prog, t: Target) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fb);
      gl.viewport(0, 0, t.w, t.h);
      p.use();
      return p;
    };
    gl.bindVertexArray(this.empty);
    // the shot's aperture is in pixels of a 720-line picture; the blur works at half resolution
    const scale = this.pxH / 2 / 360;
    const aperture = rc.aperture * scale;
    const maxCoc = Math.max(1, Math.min(18, 14 * scale));
    // a sharp lens (the play view) skips the blur
    if (aperture > 0.05) {
      half(this.coc, this.cocT).tex("uColor", 0, this.sceneT.tex).tex("uDepth", 1, this.depthTex).f("uNear", rc.near).f("uFar", rc.far).f("uFocus", rc.focus).f("uAperture", aperture).f("uMaxCoc", maxCoc);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      half(this.bokeh, this.bokehT).tex("uSrc", 0, this.cocT.tex).f("uTexel", 1 / this.cocT.w, 1 / this.cocT.h).f("uMaxCoc", maxCoc);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // a tent over the gather: smooths its sparse taps into round discs
      half(this.up, this.cocT).tex("uSrc", 0, this.bokehT.tex).f("uTexel", 0.6 / this.bokehT.w, 0.6 / this.bokehT.h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    half(this.dof, this.dofT).tex("uColor", 0, this.sceneT.tex).tex("uBlur", 1, this.cocT.tex).tex("uDepth", 2, this.depthTex).f("uNear", rc.near).f("uFar", rc.far).f("uFocus", rc.focus).f("uAperture", aperture);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    // embers, sized by their own blur so the out-of-focus ones open into discs
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.dofDepthFb);
    gl.viewport(0, 0, this.pxW, this.pxH);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(false);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.ember
      .use()
      .m4("uVP", rc.vp)
      .v3("uR", rc.r)
      .v3("uU", rc.u)
      .v3("uEye", rc.eye)
      .v3("uF", rc.f)
      .f("uTime", fr.time)
      .f("uFocus", rc.focus)
      .f("uAperture", aperture * 2)
      .f("uPx", rc.pxPerUnit);
    gl.bindVertexArray(this.emberVao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, Math.round(this.emberCount * (1 - 0.75 * (fr.calm ?? 0))));
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.bindVertexArray(this.empty);

    // bloom: bright pass, down the chain, back up adding
    const B = this.bloom;
    half(this.bright, B[0]).tex("uSrc", 0, this.dofT.tex).f("uTexel", 1 / this.pxW, 1 / this.pxH).f("uThresh", 0.9);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    for (let i = 1; i < B.length; i++) {
      half(this.down, B[i]).tex("uSrc", 0, B[i - 1].tex).f("uTexel", 1 / B[i - 1].w, 1 / B[i - 1].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE);
    for (let i = B.length - 1; i > 0; i--) {
      half(this.up, B[i - 1]).tex("uSrc", 0, B[i].tex).f("uTexel", 0.5 / B[i].w, 0.5 / B[i].h);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
    gl.disable(gl.BLEND);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.pxW, this.pxH);
    const ic = rgbOf(fromHex(fr.impactColor));
    this.final
      .use()
      .tex("uImg", 0, this.dofT.tex)
      .tex("uBloom", 1, B[0].tex)
      .tex("uFlare", 2, B[2].tex)
      .f("uAspect", rc.aspect)
      .f("uTime", fr.time)
      .f("uImpact", fr.impact > 0 ? (fr.impact < 0.05 ? 0.25 : 1) : 0)
      .f("uImpactCol", ic[0], ic[1], ic[2])
      .f("uBloomStr", 0.55 - 0.15 * (fr.calm ?? 0))
      .f("uCalm", fr.calm ?? 0)
      .f("uRes", this.pxW, this.pxH);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** Pull focus to the mech nearest the middle of the frame (or the shot's own focus point), easing between them
   *  so a cut or a mech crossing the frame racks focus like a camera operator would. */
  private autofocus(scene: Scene, rc: RenderCam, time: number, auto: boolean): void {
    const v = rc.vp;
    let want = rc.focus, bd = 0.32;
    if (auto) for (const m of scene.mechs.values()) {
      if (!m.visible) continue;
      const p = toWorld(m.x, m.y - 12, scene.cx, scene.cy, m.z);
      const w = v[3] * p[0] + v[7] * p[1] + v[11] * p[2] + v[15];
      if (w <= 1) continue;
      const nx = (v[0] * p[0] + v[4] * p[1] + v[8] * p[2] + v[12]) / w;
      const ny = (v[1] * p[0] + v[5] * p[1] + v[9] * p[2] + v[13]) / w;
      const d = Math.hypot(nx, ny * 0.8);
      if (d < bd) {
        bd = d;
        want = dot(sub(p, rc.eye), rc.f);
      }
    }
    const dt = Math.max(0, Math.min(0.1, time - this.lastT));
    this.lastT = time;
    this.focusSm = this.focusSm < 0 ? want : this.focusSm + (want - this.focusSm) * Math.min(1, dt * 5);
    rc.focus = Math.max(1, this.focusSm);
  }

  // ------------------------------------------------------------------------------------------ building the frame

  /** Plates and blocks: 20 floats each (position and spin, shape, atlas cell, side colour, tint). */
  private buildPrisms(scene: Scene, time: number): { data: Float32Array; n: number } {
    const out: number[] = [];
    const ox = scene.cx, oy = scene.cy;
    const rz = 16 * (Math.sqrt(3) / 2);
    const fall = (t: number) => -0.5 * 380 * t * t;
    for (const t of scene.tiles.values()) {
      if (t.state === "gone" && t.fall < 0) continue;
      if (t.fall > 4.5) continue;
      const p = scene.hexToScreen(t.h);
      const w = toWorld(p.x, p.y, ox, oy);
      const falling = t.fall >= 0;
      const kind: PlateKind = plateKind(t);
      const ki = KINDS.indexOf(kind) * 4 + t.seed;
      const side = rgbOf((kind === "flagged" ? HAZARD : DECK)[2]);
      const spinDir = (t.seed & 1 ? 1 : -1) * (1.4 + t.seed * 0.5);
      let tint: [number, number, number, number] = [0, 0, 0, 0];
      let glow = 0;
      if (kind === "flagged" && !falling) {
        const a = 0.18 + 0.14 * Math.sin(time * 6 + t.ring);
        const hz = rgbOf(HAZARD[4]);
        tint = [hz[0], hz[1], hz[2], a];
        glow = 0.25 + 0.2 * Math.sin(time * 6 + t.ring);
      }
      if (t.flash > 0) tint = [1, 1, 1, Math.max(tint[3], t.flash)];
      out.push(w[0], falling ? fall(t.fall) : 0, w[2], falling ? t.fall * spinDir : 0);
      out.push(16, HEX_D * RISE, t.seed * 1.7 + t.h.q, rz);
      out.push(ki * CELL, 0, falling ? 2 : 0, 0);
      out.push(side[0], side[1], side[2], glow);
      out.push(...tint);
    }
    for (const tv of scene.terrain.values()) {
      if (tv.fall > 4.5) continue;
      const p = scene.hexToScreen(tv.at);
      const w = toWorld(p.x, p.y, ox, oy);
      const wall = tv.kind === "wall";
      const rise = (wall ? 16 : 20) * RISE;
      const dmg = Math.max(0, Math.min(2, PILLAR_HP - tv.hp));
      const side = rgbOf((wall ? WALL_RAMP : PILLAR_RAMP)[2]);
      const drop = tv.fall >= 0 ? fall(tv.fall) : 0;
      out.push(w[0], rise + drop, w[2], tv.fall >= 0 ? tv.fall * 1.6 : 0);
      out.push(wall ? 16 : 10, rise, 0.6, rz);
      out.push((wall ? 16 : 17 + dmg) * CELL, 0, 1, (wall ? 6 : 7) * RISE);
      out.push(side[0], side[1], side[2], 0);
      out.push(1, 1, 1, tv.flash);
    }
    return { data: new Float32Array(out), n: out.length / 20 };
  }

  /** Everything that stands up: drawn into the sprite atlas by the 2D code, 12 floats each, back to front. */
  private buildSprites(scene: Scene, rc: RenderCam): { data: Float32Array; n: number } {
    const a = this.actx;
    a.setTransform(1, 0, 0, 1, 0, 0);
    a.clearRect(0, 0, this.atlasCanvas.width, this.atlasCanvas.height);
    a.imageSmoothingEnabled = false;
    const ox = scene.cx, oy = scene.cy;
    let cx = 0, cy = 0, rowH = 0;
    type Item = { foot: V3; alpha: number; rect: [number, number, number, number]; ax: number; ay: number; glow: number; shadow: number; depth: number };
    const items: Item[] = [];
    const cell = (w: number, h: number): [number, number] | null => {
      if (cx + w + 2 > this.atlasCanvas.width) {
        cx = 0;
        cy += rowH + 2;
        rowH = 0;
      }
      if (cy + h + 2 > this.atlasCanvas.height) return null;
      const at: [number, number] = [cx + 1, cy + 1];
      cx += w + 2;
      rowH = Math.max(rowH, h);
      return at;
    };
    const push = (foot: V3, alpha: number, at: [number, number], w: number, h: number, ax: number, ay: number, glow: number, shadow: number) =>
      items.push({ foot, alpha, rect: [at[0], at[1], w, h], ax, ay, glow, shadow, depth: dot(sub(foot, rc.eye), rc.f) });

    // mechs
    for (const m of scene.mechs.values()) {
      if (!m.visible) continue;
      const at = cell(64, 48);
      if (!at) break;
      this.drawMechCell(scene, m, at[0] + 32, at[1] + 42);
      const foot = toWorld(m.x, m.y + 2, ox, oy, m.z);
      push(foot, m.alpha * seeThrough(m, 0.12), at, 64, 48, 32, 42, m.status.recal * 0.6, m.alive && !m.falling ? 1 : 0.6);
    }
    // mines and barriers
    for (const ob of scene.objects.values()) {
      if (ob.fall > 3) continue;
      const p = scene.hexToScreen(ob.at);
      const drop = ob.fall >= 0 ? -0.5 * 380 * ob.fall * ob.fall : 0;
      if (ob.kind === "mine") {
        // drawn with its plate centre at (6, 12) of the cell; it stands on its bottom row, 5 px below that
        const at = cell(16, 18);
        if (!at) break;
        scene.drawMine(a, ob, at[0] + 6, at[1] + 12);
        push(toWorld(p.x, p.y + 5, ox, oy, drop), 1, at, 16, 18, 6, 17, 0.3, 0.6);
      } else {
        // plate centre at (13, 26); the wall of light stands on the row 2 px above it
        const at = cell(26, 28);
        if (!at) break;
        const fall = ob.fall;
        ob.fall = -1;
        scene.drawBarrier(a, ob, at[0] + 13, at[1] + 26);
        ob.fall = fall;
        push(toWorld(p.x, p.y - 2, ox, oy, drop), 1, at, 26, 28, 13, 24, 0.8, 0);
      }
    }
    items.sort((p, q) => q.depth - p.depth);
    const out = new Float32Array(items.length * 12);
    items.forEach((it, i) => {
      out.set([it.foot[0], it.foot[1], it.foot[2], it.alpha, ...it.rect, it.ax, it.ay, it.glow, it.shadow], i * 12);
    });
    this.uploadCanvas(this.spriteAtlas, this.atlasCanvas, false);
    return { data: out, n: items.length };
  }

  /** A mech drawn by the 2D code with its feet at (x, y) in the atlas: no shadow, no height. */
  private drawMechCell(scene: Scene, m: MechVis, x: number, y: number): void {
    const keep = { x: m.x, y: m.y, z: m.z };
    m.x = x;
    m.y = y - 2;
    m.z = 0;
    scene.drawMech(this.actx, m, false);
    m.x = keep.x;
    m.y = keep.y;
    m.z = keep.z;
  }

  /** The lights for this frame: the mechs' own glow, the searchlights and their pools, the rim's floodlights. */
  private lights(scene: Scene, time: number, subject: V3) {
    const ox = scene.cx, oy = scene.cy;
    const ml = new Float32Array(24), mlc = new Float32Array(18);
    let n = 0;
    for (const m of scene.mechs.values()) {
      if (n >= 6 || !m.visible || !m.alive || m.falling) continue;
      const w = toWorld(m.x, m.y, ox, oy, 14 + m.z);
      ml.set([w[0], w[1], w[2], 0.32 + m.flash * 1.5 + m.status.recal], n * 4);
      mlc.set(lin(rgbOf(fromHex(m.color))), n * 3);
      n++;
    }
    const spot = new Float32Array(16), spotC = new Float32Array(12);
    const shafts: number[] = [];
    const cols: V3[] = [
      [0.75, 0.85, 1.0],
      [0.7, 0.82, 1.0],
      [1.0, 0.78, 0.5],
      [0.72, 0.8, 1.0],
    ];
    for (let k = 0; k < 4; k++) {
      // one light follows whoever the camera is on; the others sweep
      const tgt: V3 =
        k === 0
          ? [subject[0], 0, subject[2]]
          : [Math.sin(time * 0.13 + k * 1.7) * 110, 0, Math.cos(time * 0.1 + k * 2.3) * 120];
      const ang = k * (Math.PI / 2) + 0.7 + Math.sin(time * 0.05 + k) * 0.1;
      const apex: V3 = [Math.cos(ang) * (RIM_R - 60), RIM_Y - 30, Math.sin(ang) * (RIM_R - 60)];
      const r = k === 0 ? 46 : 64;
      const s = k === 0 ? 1.1 : 0.75;
      spot.set([tgt[0], tgt[2], r, s], k * 4);
      spotC.set(lin(cols[k]), k * 3);
      shafts.push(apex[0], apex[1], apex[2], 5, tgt[0], tgt[1], tgt[2], r * 0.9, cols[k][0], cols[k][1], cols[k][2], k === 0 ? 0.1 : 0.06);
    }
    const flood = new Float32Array(32);
    for (let k = 0; k < 8; k++) {
      const ang = (k / 8) * Math.PI * 2 + 0.2;
      flood.set([Math.cos(ang) * RIM_R, RIM_Y + 18, Math.sin(ang) * RIM_R, 0.8 + 0.2 * Math.sin(time * 0.7 + k)], k * 4);
    }
    return { ml, mlc, n, spot, spotC, shafts: new Float32Array(shafts), flood };
  }

  private setLights(p: Prog, L: ReturnType<Stage["lights"]>, rc: RenderCam, ox: number, oy: number, W: number, H: number, time: number): void {
    p.v3("uKeyDir", KEY_DIR)
      .f("uKeyCol", 0.95, 0.98, 1.12)
      .f("uAmb", 0.2, 0.21, 0.33)
      .f("uUnder", 1.0, 0.33, 0.07)
      .arr4("uML", L.ml)
      .arr3("uMLC", L.mlc)
      .i("uNML", L.n)
      .arr4("uSpot", L.spot)
      .arr3("uSpotC", L.spotC)
      .tex("uAir", 3, this.airTex)
      .f("uAirMap", ox, oy, 1 / W, 1 / H)
      .f("uFore", FORESHORTEN)
      .v3("uEye", rc.viewEye)
      .f("uTime", time);
  }

  /** Hang the effects layer through the mechs: each point takes the feet of the mechs near it, and stands up from
   *  there facing the lens, as the mech sprites do. */
  private updateAir(scene: Scene, rc: RenderCam, W: number, H: number, ox: number, oy: number): void {
    // anchors: each mech is a column from above its head to below its health bar, so everything drawn around it
    // stands with it; each plate is a weaker point just above its centre, so effects on an empty plate stand there
    type A = { x: number; y: number; cx: number; y0: number; y1: number; k: number };
    const anchors: A[] = [];
    for (const m of scene.mechs.values()) if (m.visible) anchors.push({ x: m.x, y: m.y + 2, cx: m.x, y0: m.y - 46 - Math.max(0, m.z), y1: m.y + 14, k: 3 });
    for (const t of scene.tiles.values()) {
      if (t.state === "gone" || t.fall >= 0) continue;
      const p = scene.hexToScreen(t.h);
      anchors.push({ x: p.x, y: p.y, cx: p.x, y0: p.y - 8, y1: p.y - 8, k: 1 });
    }
    const GX = this.GX, GY = this.GY;
    const data = new Float32Array(GX * GY * 5);
    const fallback = { x: W / 2, y: H / 2 + 30 };
    for (let j = 0; j < GY; j++)
      for (let i = 0; i < GX; i++) {
        const X = (i / (GX - 1)) * W, Y = (j / (GY - 1)) * H;
        let ax = fallback.x, ay = fallback.y;
        if (anchors.length) {
          let sw = 0, sx = 0, sy = 0;
          for (const a of anchors) {
            const dy = Y < a.y0 ? a.y0 - Y : Y > a.y1 ? Y - a.y1 : 0;
            const d2 = (X - a.cx) ** 2 + dy * dy;
            const w = a.k / ((d2 + 60) * (d2 + 60));
            sw += w;
            sx += w * a.x;
            sy += w * a.y;
          }
          ax = sx / sw;
          ay = sy / sw;
        }
        const foot = toWorld(ax, ay, ox, oy);
        const dx = X - ax, up = ay - Y;
        const k = (j * GX + i) * 5;
        data[k] = foot[0] + dx * rc.r[0] + up * rc.u[0];
        data[k + 1] = foot[1] + dx * rc.r[1] + up * rc.u[1];
        data[k + 2] = foot[2] + dx * rc.r[2] + up * rc.u[2];
        data[k + 3] = i / (GX - 1);
        data[k + 4] = j / (GY - 1);
      }
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.airPos);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
  }
}
