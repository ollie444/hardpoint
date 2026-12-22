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
  /** Classic: the orders panel. Card mode: only the end-of-match results use it. */
  panel: Rect;
  /** Card mode: the strip along the bottom where the hand sits. Empty in classic mode. */
  hand: Rect;
  cardMode: boolean;
}

/** Height of the hand strip in card mode. */
export const HAND_STRIP = { land: 68, port: 118 };

const LAND_MIN = { w: 576, h: 312 };
/** Low enough that a phone's screen (360 to 430 points wide, at 3 pixels a point) shows the art four times life size:
 *  any smaller and the small print can't be read at arm's length. */
const PORT_MIN = { w: 268, h: 476 };

export class View {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  W = 640;
  H = 360;
  scale = 2;
  layout!: Layout;
  /** `downAt`/`upAt`: when the last press and release happened (ms), whatever the frame rate. */
  pointer = { x: -1, y: -1, down: false, pressed: false, released: false, moved: false, inside: false, rightPressed: false, wheel: 0, downAt: 0, upAt: 0 };
  /** Exact pointer position (not rounded to a pixel), for smooth camera drags. */
  fine = { x: -1, y: -1 };
  /** Right or middle button held: camera drags. */
  /** Right and middle buttons held. rightMoved: the right press has travelled (a camera turn, not a hold). */
  alt = { right: false, middle: false, rightMoved: false };
  /** Fingers on the screen, by pointer id: two of them pinch and twist the camera. */
  touches = new Map<number, { x: number; y: number }>();
  /** Keys held down right now (lower case), for camera keys that act while held. */
  held = new Set<string>();
  cardMode = true;
  /** The player is on a touch screen (the last press was a finger, or the device has no mouse): bigger buttons, and
   *  hints that say tap and hold. */
  touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  private portrait = false;
  private pendingRight = false;
  keys: string[] = [];
  private pendingPress = false;
  private pendingRelease = false;
  private pendingWheel = 0;
  onResize: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    // alpha: the cinematic stage shows through from underneath
    this.ctx = canvas.getContext("2d", { alpha: true })!;
    this.resize();
    window.addEventListener("resize", () => this.resize());
    const at = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: ((e.clientX - r.left) / r.width) * this.W, y: ((e.clientY - r.top) / r.height) * this.H };
    };
    const pos = (e: PointerEvent) => {
      const q = at(e);
      if (e.pointerType === "touch") {
        if (this.touches.has(e.pointerId)) this.touches.set(e.pointerId, q);
        // a second finger is a camera gesture: the first one's position stays the pointer
        if (this.touches.size > 1 && [...this.touches.keys()][0] !== e.pointerId) return;
      }
      this.fine = q;
      this.pointer.x = Math.floor(q.x);
      this.pointer.y = Math.floor(q.y);
      this.pointer.inside = true;
      this.pointer.moved = true;
    };
    let rightAt: { x: number; y: number } | null = null;
    let pressId = -1;
    canvas.addEventListener("pointerdown", (e) => {
      this.touch = e.pointerType === "touch";
      if (e.pointerType === "touch") this.touches.set(e.pointerId, at(e));
      pos(e);
      canvas.setPointerCapture(e.pointerId);
      if (e.button === 2) {
        // right-click cancels (on release, so a right-drag can turn the camera instead); it never presses anything
        this.alt.right = true;
        this.alt.rightMoved = false;
        rightAt = at(e);
        return;
      }
      if (e.button === 1) {
        this.alt.middle = true;
        e.preventDefault();
        return;
      }
      if (this.touches.size > 1) return;
      pressId = e.pointerId;
      this.pointer.down = true;
      this.pointer.downAt = performance.now();
      this.pendingPress = true;
    });
    canvas.addEventListener("pointermove", (e) => {
      pos(e);
      const q = at(e);
      if (rightAt && Math.hypot(q.x - rightAt.x, q.y - rightAt.y) >= 4) this.alt.rightMoved = true;
    });
    const up = (e: PointerEvent) => {
      pos(e);
      this.touches.delete(e.pointerId);
      if (e.button === 2) {
        const q = at(e);
        if (rightAt && Math.hypot(q.x - rightAt.x, q.y - rightAt.y) < 4) this.pendingRight = true;
        this.alt.right = false;
        rightAt = null;
        return;
      }
      if (e.button === 1) {
        this.alt.middle = false;
        return;
      }
      if (!this.pointer.down || e.pointerId !== pressId) return;
      this.pointer.down = false;
      this.pointer.upAt = performance.now();
      this.pendingRelease = true;
      if (e.pointerType !== "mouse") this.pointer.inside = false; // no hover on touch
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", () => (this.pointer.inside = false));
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("wheel", (e) => (this.pendingWheel += e.deltaY * (e.deltaMode === 1 ? 33 : 1)), { passive: true });
    window.addEventListener("keydown", (e) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT") return;
      this.keys.push(e.key);
      if (!e.ctrlKey && !e.metaKey && !e.altKey) this.held.add(e.key.toLowerCase());
      if (["Tab", " ", "Backspace"].includes(e.key)) e.preventDefault();
    });
    window.addEventListener("keyup", (e) => this.held.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => {
      this.held.clear();
      this.alt.right = this.alt.middle = false;
      this.touches.clear();
    });
  }

  /** Call once per frame before the UI reads input. */
  beginFrame(): void {
    this.pointer.pressed = this.pendingPress;
    this.pointer.released = this.pendingRelease;
    this.pointer.rightPressed = this.pendingRight;
    this.pointer.wheel = this.pendingWheel;
    this.pendingWheel = 0;
    this.pendingPress = this.pendingRelease = this.pendingRight = false;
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
    this.portrait = portrait;
    this.layout = computeLayout(this.W, this.H, portrait, this.cardMode);
    this.onResize?.();
  }

  /** Card mode puts the hand along the bottom and drops the orders panel. */
  setCardMode(on: boolean): void {
    if (on === this.cardMode) return;
    this.cardMode = on;
    this.layout = computeLayout(this.W, this.H, this.portrait, on);
    this.onResize?.();
  }
}

function computeLayout(W: number, H: number, portrait: boolean, cardMode: boolean): Layout {
  const top: Rect = { x: 0, y: 0, w: W, h: 16 };
  const none: Rect = { x: 0, y: H, w: W, h: 0 };
  if (!portrait) {
    const side = Math.min(132, Math.max(112, Math.floor((W - 330) / 2)));
    if (cardMode) {
      const hh = HAND_STRIP.land;
      const hand: Rect = { x: 0, y: H - hh, w: W, h: hh };
      const pilots: Rect = { x: 4, y: 20, w: side - 4, h: H - 24 - hh };
      const panel: Rect = { x: W - side, y: 20, w: side - 4, h: H - 24 - hh };
      const arena: Rect = { x: side, y: 16, w: W - side, h: H - 16 - hh };
      return { W, H, portrait, top, arena, pilots, panel, hand, cardMode };
    }
    const pilots: Rect = { x: 4, y: 20, w: side - 4, h: H - 24 };
    const panel: Rect = { x: W - side, y: 20, w: side - 4, h: H - 24 };
    const arena: Rect = { x: side, y: 16, w: W - side * 2, h: H - 16 };
    return { W, H, portrait, top, arena, pilots, panel, hand: none, cardMode };
  }
  const pilots: Rect = { x: 4, y: 19, w: W - 8, h: 46 };
  const panelH = cardMode ? HAND_STRIP.port : 118;
  const panel: Rect = { x: 4, y: H - panelH - 4, w: W - 8, h: panelH };
  const hand: Rect = cardMode ? { x: 0, y: H - HAND_STRIP.port, w: W, h: HAND_STRIP.port } : none;
  const bottom = cardMode ? hand.y : panel.y;
  const arena: Rect = { x: 0, y: pilots.y + pilots.h, w: W, h: bottom - (pilots.y + pilots.h) };
  return { W, H, portrait, top, arena, pilots, panel, hand, cardMode };
}
