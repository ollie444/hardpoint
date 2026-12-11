// The canvas, its internal pixel resolution, and pointer input. The game draws at a low internal resolution and
// the canvas is scaled up by a whole number with nearest-neighbour filtering, so pixels stay square and crisp.
// The internal size adapts to the window: landscape on desktop, portrait on phones.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const inRect = (r: Rect, x: number, y: number): boolean => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

export interface Layout {
  W: number;
  H: number;
  portrait: boolean;
  top: Rect; // broadcast bar
  arena: Rect;
  pilots: Rect;
  panel: Rect;
}

const LAND_MIN = { w: 576, h: 312 };
const PORT_MIN = { w: 336, h: 560 };

export class View {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  W = 640;
  H = 360;
  scale = 2;
  layout!: Layout;
  pointer = { x: -1, y: -1, down: false, pressed: false, released: false, moved: false, inside: false };
  keys: string[] = [];
  private pendingPress = false;
  private pendingRelease = false;
  onResize: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d", { alpha: false })!;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    const pos = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      this.pointer.x = Math.floor(((e.clientX - r.left) / r.width) * this.W);
      this.pointer.y = Math.floor(((e.clientY - r.top) / r.height) * this.H);
      this.pointer.inside = true;
      this.pointer.moved = true;
    };
    canvas.addEventListener("pointerdown", (e) => {
      pos(e);
      this.pointer.down = true;
      this.pendingPress = true;
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", pos);
    canvas.addEventListener("pointerup", (e) => {
      pos(e);
      this.pointer.down = false;
      this.pendingRelease = true;
      if (e.pointerType !== "mouse") this.pointer.inside = false; // no hover on touch
    });
    canvas.addEventListener("pointerleave", () => (this.pointer.inside = false));
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      this.keys.push(e.key);
      if (["Tab", " ", "Backspace"].includes(e.key)) e.preventDefault();
    });
  }

  /** Call once per frame before the UI reads input. */
  beginFrame(): void {
    this.pointer.pressed = this.pendingPress;
    this.pointer.released = this.pendingRelease;
    this.pendingPress = this.pendingRelease = false;
  }

  endFrame(): void {
    this.keys.length = 0;
    this.pointer.moved = false;
  }

  resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 4);
    const cw = Math.floor(window.innerWidth * dpr), ch = Math.floor(window.innerHeight * dpr);
    const portrait = ch > cw * 1.15;
    const min = portrait ? PORT_MIN : LAND_MIN;
    this.scale = Math.max(1, Math.floor(Math.min(cw / min.w, ch / min.h)));
    this.W = Math.floor(cw / this.scale);
    this.H = Math.floor(ch / this.scale);
    this.canvas.width = this.W;
    this.canvas.height = this.H;
    this.canvas.style.width = `${(this.W * this.scale) / dpr}px`;
    this.canvas.style.height = `${(this.H * this.scale) / dpr}px`;
    this.ctx.imageSmoothingEnabled = false;
    this.layout = computeLayout(this.W, this.H, portrait);
    this.onResize?.();
  }
}

function computeLayout(W: number, H: number, portrait: boolean): Layout {
  const top: Rect = { x: 0, y: 0, w: W, h: 16 };
  if (!portrait) {
    const side = Math.min(132, Math.max(112, Math.floor((W - 330) / 2)));
    const pilots: Rect = { x: 4, y: 20, w: side - 4, h: H - 24 };
    const panel: Rect = { x: W - side, y: 20, w: side - 4, h: H - 24 };
    const arena: Rect = { x: side, y: 16, w: W - side * 2, h: H - 16 };
    return { W, H, portrait, top, arena, pilots, panel };
  }
  const pilots: Rect = { x: 4, y: 19, w: W - 8, h: 46 };
  const panelH = 118;
  const panel: Rect = { x: 4, y: H - panelH - 4, w: W - 8, h: panelH };
  const arena: Rect = { x: 0, y: pilots.y + pilots.h, w: W, h: panel.y - (pilots.y + pilots.h) };
  return { W, H, portrait, top, arena, pilots, panel };
}
