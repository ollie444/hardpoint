// The music and most of the sounds, made here out of noise and simple waves. Each sound is cooked once into a few short
// buffers and then only played back, so that a hundred of them a second cost nothing. The recorded ones are in recorded.ts.

import { rng } from "../pixel3d/models";
import { bytes } from "./forged";
import { TAPES, loudness, minor } from "./recorded";
import type { LandId } from "./run";

type Wave = "sine" | "tri" | "saw" | "square" | "noise" | "crackle";
/** One layer: a wave that slides from one pitch to another, through a low pass that slides too. */
interface Layer { w: Wave; f?: [number, number]; t: number; at?: number; a?: number; g?: number; lp?: [number, number]; hp?: number; curve?: number; wob?: [number, number]; drive?: number }
const RATE = 32000;

function cook(layers: Layer[], seed: number): Float32Array {
  const long = Math.max(...layers.map((l) => (l.at ?? 0) + l.t)), out = new Float32Array(Math.ceil(long * RATE) + 1), rand = rng(seed), jig = 0.94 + rand() * 0.12;
  for (const l of layers) {
    const n = Math.floor(l.t * RATE), from = Math.floor((l.at ?? 0) * RATE), [f0, f1] = l.f ?? [200, 200], a = (l.a ?? 0.003) * RATE, curve = l.curve ?? 5, lp0 = l.lp?.[0] ?? 15000, lp1 = l.lp?.[1] ?? lp0, g = l.g ?? 1;
    let phase = rand(), y1 = 0, y2 = 0, h = 0, hx = 0, held = 0;
    for (let i = 0; i < n; i++) {
      const k = i / n, f = f0 * Math.pow(f1 / f0, k) * jig * (l.wob ? 1 + l.wob[1] * Math.sin((i / RATE) * l.wob[0] * 6.283) : 1);
      phase += f / RATE;
      const p = phase - Math.floor(phase);
      let v = l.w === "sine" ? Math.sin(p * 6.283) : l.w === "tri" ? 4 * Math.abs(p - 0.5) - 1 : l.w === "saw" ? 2 * p - 1 : l.w === "square" ? (p < 0.5 ? 1 : -1) : l.w === "noise" ? rand() * 2 - 1 : rand() < (f / RATE) * 1.6 ? (held = rand() * 2 - 1) : (held *= 0.7);
      const c = Math.min(0.95, (6.283 * lp0 * Math.pow(lp1 / lp0, k)) / RATE / (1 + (6.283 * lp0 * Math.pow(lp1 / lp0, k)) / RATE));
      y1 += (v - y1) * c;
      y2 += (y1 - y2) * c;
      v = y2;
      if (l.hp) { const r = 1 - Math.min(0.9, (6.283 * l.hp) / RATE); h = r * (h + v - hx); hx = v; v = h; }
      if (l.drive) v = Math.tanh(v * l.drive);
      out[from + i] += v * g * (i < a ? i / a : Math.exp((-curve * (i - a)) / n)) * Math.min(1, (n - i) / 200);
    }
  }
  let most = 0;
  for (const v of out) most = Math.max(most, Math.abs(v));
  // All as loud as each other, with a little squash; the book says how loud they are to be.
  for (let i = 0; i < out.length; i++) out[i] = Math.tanh((out[i] / (most || 1)) * 1.4);
  return out;
}

const n = (t: number, lp: [number, number], g = 1, more: Partial<Layer> = {}): Layer => ({ w: "noise", t, lp, g, ...more });
const s = (w: Wave, f: [number, number], t: number, g = 1, more: Partial<Layer> = {}): Layer => ({ w, f, t, g, ...more });
const chord = (w: Wave, base: number, steps: number[], t: number, g: number, gap = 0.06, more: Partial<Layer> = {}): Layer[] => steps.map((k, i) => s(w, [base * 2 ** (k / 12), base * 2 ** (k / 12)], t, g, { at: i * gap, ...more }));

/** [loudness, least seconds between two of them, layers] */
const BOOK: Record<string, [number, number, Layer[]]> = {
  // Blows and bangs
  boom: [0.9, 0.05, [n(0.7, [2400, 90], 1, { curve: 6 }), s("sine", [110, 34], 0.6, 1.2, { curve: 5 })]],
  slam: [1, 0.08, [n(0.5, [1500, 80], 0.9), s("sine", [92, 30], 0.55, 1.4), s("crackle", [900, 300], 0.6, 0.4, { at: 0.04 })]],
  quake: [0.8, 0.2, [n(1.3, [420, 60], 1.2, { a: 0.06, curve: 3.4 }), s("sine", [58, 28], 1.2, 1, { wob: [13, 0.12], curve: 3 }), s("crackle", [500, 90], 1.1, 0.5)]],
  thud: [0.7, 0.05, [n(0.2, [900, 120], 0.7), s("sine", [130, 48], 0.22, 1)]],
  step: [0.7, 0.12, [n(0.35, [500, 60], 0.8), s("sine", [70, 30], 0.4, 1.2)]],
  bat: [0.42, 0.07, [n(0.12, [3200, 500], 0.8), s("tri", [260, 90], 0.12, 0.8)]],
  pop: [0.5, 0.05, [n(0.18, [2600, 300], 0.8), s("sine", [300, 90], 0.15, 0.9)]],
  chop: [0.5, 0.06, [n(0.13, [5200, 700], 0.9, { hp: 300 }), s("saw", [210, 70], 0.11, 0.4)]],
  swing: [0.32, 0.12, [n(0.2, [700, 3200], 0.8, { a: 0.07, hp: 300, curve: 4 })]],
  star: [0.26, 0.05, [n(0.12, [5200, 2400], 0.7, { a: 0.02, hp: 1400 }), s("sine", [1900, 1300], 0.1, 0.25)]],
  bow: [0.4, 0.06, [s("tri", [190, 120], 0.13, 0.9, { wob: [38, 0.08] }), n(0.16, [2600, 5200], 0.5, { at: 0.02, hp: 900 })]],
  flick: [0.3, 0.06, [n(0.2, [700, 2200], 0.9, { a: 0.03 }), s("sine", [420, 210], 0.14, 0.4)]],
  slap: [0.36, 0.05, [n(0.09, [1900, 300], 1), s("sine", [170, 70], 0.12, 0.9)]],
  throw: [0.5, 0.1, [n(0.28, [900, 2800], 0.7, { a: 0.09, hp: 200 }), s("tri", [160, 320], 0.2, 0.3)]],
  whoosh: [0.55, 0.1, [n(0.5, [400, 2600], 0.9, { a: 0.2, hp: 150, curve: 3 })]],
  shatter: [0.6, 0.07, [n(0.35, [9000, 2500], 0.6, { hp: 2400 }), s("crackle", [5000, 900], 0.5, 0.7), ...chord("sine", 1600, [0, 5, 11], 0.3, 0.22, 0.02)]],
  blade: [0.5, 0.08, [n(0.22, [7000, 1500], 0.6, { hp: 1200 }), s("sine", [2100, 1500], 0.25, 0.3)]],
  // Elements
  stomp: [0.95, 0.1, [n(0.6, [1300, 70], 1), s("sine", [120, 32], 0.6, 1.4), s("crackle", [1500, 200], 0.8, 0.6, { at: 0.05 })]],
  pebble: [0.2, 0.05, [n(0.06, [3800, 900], 0.8, { hp: 500 }), s("tri", [520, 240], 0.05, 0.6)]],
  wave: [0.75, 0.15, [n(1.2, [300, 1100], 1, { a: 0.35, curve: 2.6 }), n(0.9, [2200, 500], 0.35, { at: 0.25, a: 0.2, hp: 700 })]],
  flame: [0.34, 0.11, [n(0.3, [1100, 500], 1, { a: 0.06, curve: 3 }), s("crackle", [420, 300], 0.28, 0.5)]],
  blaze: [0.75, 0.1, [n(0.9, [500, 1700], 1, { a: 0.12, curve: 3.6 }), s("sine", [90, 45], 0.5, 0.8), s("crackle", [600, 200], 0.9, 0.4)]],
  spray: [0.25, 0.11, [n(0.26, [4200, 2600], 0.8, { a: 0.05, hp: 900, curve: 3 })]],
  rain: [0.4, 0.4, [n(1.4, [5200, 3600], 0.7, { a: 0.3, hp: 1500, curve: 2 }), s("crackle", [2600, 1500], 1.3, 0.4)]],
  chill: [0.55, 0.1, [...chord("sine", 1250, [0, 7, 12, 16], 0.5, 0.3, 0.035), n(0.5, [9000, 5000], 0.3, { hp: 4000 })]],
  zap: [0.24, 0.06, [s("saw", [1700, 260], 0.09, 0.6, { wob: [90, 0.4] }), n(0.09, [8000, 2500], 0.6, { hp: 1800 })]],
  bolt: [0.5, 0.08, [s("saw", [900, 110], 0.22, 0.6, { wob: [60, 0.4] }), n(0.25, [7000, 900], 0.7, { hp: 700 })]],
  thunder: [1, 0.12, [n(0.12, [12000, 5000], 1, { hp: 1000 }), n(1.4, [1700, 70], 1.1, { at: 0.03, curve: 4 }), s("sine", [75, 30], 1, 1, { at: 0.03 })]],
  orb: [0.55, 0.2, [s("saw", [110, 90], 0.9, 0.5, { wob: [27, 0.18], lp: [900, 500], a: 0.08, curve: 2.4 }), s("sine", [520, 380], 0.7, 0.35, { wob: [9, 0.05] })]],
  wind: [0.28, 0.14, [n(0.4, [900, 1500], 1, { a: 0.14, hp: 250, curve: 2.6 })]],
  gale: [0.6, 0.2, [n(1.3, [500, 1500], 1, { a: 0.4, hp: 160, curve: 2.4 }), s("sine", [180, 250], 1, 0.18, { a: 0.3, wob: [6, 0.04] })]],
  lift: [0.6, 0.12, [n(0.6, [300, 3400], 0.9, { a: 0.25, hp: 200 }), s("sine", [130, 420], 0.5, 0.5, { a: 0.1 })]],
  rush: [0.65, 0.12, [n(0.55, [700, 2200], 0.9, { a: 0.1 }), s("saw", [70, 130], 0.4, 0.4, { lp: [600, 1200] })]],
  beam: [0.24, 0.13, [...chord("saw", 440, [0, 7], 0.24, 0.3, 0, { lp: [1500, 2200], a: 0.05, curve: 2.4 }), s("sine", [1320, 1330], 0.24, 0.2, { a: 0.05 })]],
  judge: [0.8, 0.1, [...chord("sine", 392, [0, 4, 7, 12, 19], 1, 0.35, 0.02, { curve: 4 }), n(0.5, [6000, 900], 0.5), s("sine", [130, 45], 0.5, 0.9)]],
  bless: [0.55, 0.2, [...chord("sine", 523, [0, 4, 7, 11, 14], 1.1, 0.28, 0.07, { a: 0.02, curve: 3.4 })]],
  siphon: [0.28, 0.14, [s("sine", [180, 120], 0.3, 0.7, { wob: [17, 0.12], a: 0.06, curve: 2.4 }), n(0.3, [500, 1200], 0.4, { a: 0.1 })]],
  rise: [0.5, 0.12, [n(0.7, [260, 700], 0.9, { a: 0.2 }), s("crackle", [900, 400], 0.7, 0.7), s("sine", [62, 110], 0.6, 0.6, { a: 0.1 })]],
  laugh: [0.6, 0.5, [0, 0.13, 0.26, 0.42].map((at, i) => s("saw", [190 - i * 22, 120 - i * 14], 0.14, 0.7, { at, lp: [1100, 500], drive: 2 }))],
  mix: [0.5, 0.12, [...chord("tri", 660, [0, 7, 12], 0.4, 0.3, 0.05), n(0.4, [1000, 4000], 0.3, { a: 0.1 })]],
  blink: [0.45, 0.1, [s("sine", [900, 2400], 0.18, 0.5, { a: 0.03 }), n(0.2, [2000, 7000], 0.3, { hp: 1500 })]],
  // Heroes
  roll: [0.45, 0.1, [n(0.32, [600, 1500], 0.9, { a: 0.09, hp: 150 })]],
  perfect: [0.8, 0.15, [...chord("sine", 880, [0, 7, 12, 19], 0.7, 0.35, 0.03), n(0.35, [2000, 8000], 0.3, { a: 0.1, hp: 1500 })]],
  heal: [0.4, 0.09, [...chord("sine", 700, [0, 4, 9], 0.4, 0.35, 0.05)]],
  nick: [0.35, 0.09, [n(0.09, [2000, 500], 0.8), s("tri", [240, 130], 0.09, 0.7)]],
  wound: [0.9, 0.12, [n(0.35, [1600, 150], 1), s("saw", [170, 55], 0.35, 0.8, { lp: [900, 200], drive: 2 })]],
  fallen: [0.9, 0.5, [...chord("tri", 220, [7, 3, 0, -5], 0.9, 0.5, 0.16, { curve: 3 }), s("sine", [80, 30], 1, 0.8)]],
  rally: [0.9, 0.4, [...chord("saw", 220, [0, 7, 12, 16, 19], 1, 0.26, 0.06, { lp: [2600, 1200], curve: 3 }), n(0.8, [300, 3000], 0.5, { a: 0.2 })]],
  bell: [0.5, 0.2, [...chord("sine", 660, [0, 12.1, 19.3, 27], 1.4, 0.35, 0, { curve: 5 })]],
  // Them
  roar: [0.95, 0.4, [s("saw", [125, 62], 1.1, 0.9, { a: 0.09, lp: [900, 260], wob: [31, 0.16], drive: 3, curve: 2.6 }), n(1, [800, 240], 0.6, { a: 0.1, curve: 3 })]],
  horn: [0.6, 0.6, [s("saw", [146, 147], 1.5, 0.6, { a: 0.12, lp: [500, 1100], curve: 1.6 }), s("saw", [219, 220.5], 1.4, 0.45, { at: 0.08, a: 0.14, lp: [500, 1000], curve: 1.8 })]],
  ward: [0.45, 0.2, [s("sine", [330, 660], 0.5, 0.4, { a: 0.08, wob: [8, 0.03] }), s("sine", [495, 990], 0.5, 0.3, { a: 0.1 })]],
  fall: [0.95, 0.2, [n(0.8, [900, 60], 1, { at: 0.12 }), s("sine", [80, 28], 0.8, 1.4, { at: 0.12 }), s("saw", [150, 50], 0.5, 0.6, { lp: [700, 200], drive: 2 })]],
  // The rest
  coin: [0.45, 0.05, [s("square", [1318, 1318], 0.07, 0.3), s("square", [1760, 1760], 0.3, 0.3, { at: 0.06, curve: 5 })]],
  victory: [0.9, 1, [...chord("saw", 294, [0, 4, 7, 12, 16], 1.6, 0.24, 0.1, { lp: [3000, 1400], curve: 2.6 }), ...chord("sine", 1175, [0, 4, 7], 1.2, 0.2, 0.12, { at: 0.5 })]],
  defeat: [0.8, 1, [...chord("saw", 196, [3, 0, -4, -9], 1.6, 0.35, 0.28, { lp: [900, 400], curve: 2.6 })]],
  fury: [0.55, 0.3, [...chord("saw", 330, [0, 5, 12], 0.45, 0.3, 0.05, { lp: [3500, 900] }), n(0.4, [600, 5000], 0.35, { a: 0.1 })]],
  combo: [0.2, 0.05, [s("tri", [740, 1110], 0.12, 0.6)]],
  find: [0.55, 0.3, [...chord("square", 784, [0, 5, 9, 12], 0.4, 0.16, 0.07, { lp: [4000, 2500] })]],
  tick: [0.22, 0.03, [s("tri", [900, 700], 0.05, 0.7)]],
  choose: [0.55, 0.05, [...chord("tri", 523, [0, 7, 12], 0.35, 0.35, 0.05), n(0.12, [3000, 800], 0.3)]],
  open: [0.4, 0.1, [n(0.25, [700, 2400], 0.5, { a: 0.08 }), s("tri", [330, 440], 0.2, 0.4)]],
  ready: [0.3, 0.1, [...chord("sine", 990, [0, 7], 0.25, 0.4, 0.05)]],
  drumlow: [0.9, 0, [s("sine", [150, 48], 0.42, 1.2, { curve: 5 }), n(0.09, [1500, 300], 0.6)]],
  drumhigh: [0.6, 0, [s("sine", [260, 120], 0.2, 1, { curve: 5 }), n(0.12, [3200, 700], 0.5)]],
  shake: [0.25, 0, [n(0.07, [9000, 6000], 0.8, { hp: 4500 })]],
  clap: [0.4, 0, [n(0.16, [4500, 1200], 0.9, { hp: 700 })]],
  string: [0.6, 0, [s("saw", [220, 220], 1.1, 0.5, { lp: [4200, 350], curve: 5 }), s("tri", [220.7, 220.7], 1.1, 0.5, { curve: 5 })]],
  reed: [0.5, 0, [s("square", [440, 440], 0.9, 0.35, { a: 0.03, lp: [1700, 1100], wob: [5.5, 0.006], curve: 2.6 }), s("sine", [440, 440], 0.9, 0.5, { a: 0.03, wob: [5.5, 0.006], curve: 2.6 })]],
  bass: [0.7, 0, [s("saw", [110, 110], 0.42, 0.7, { lp: [900, 220], curve: 4 }), s("sine", [55, 55], 0.42, 0.9, { curve: 3 })]],
  brass: [0.5, 0, [s("saw", [220, 220], 0.7, 0.5, { a: 0.05, lp: [500, 1500], curve: 2.4 }), s("saw", [221.4, 221.4], 0.7, 0.5, { a: 0.06, lp: [500, 1400], curve: 2.4 })]],
};

export type Mood = "title" | "rest" | "fight" | "boss" | "quiet";
interface Tune { beat: number; scale: number[]; root: number; chords: number[][]; lead: string }
const MINOR = [0, 2, 3, 5, 7, 8, 10], DORIAN = [0, 2, 3, 5, 7, 9, 10], PHRYG = [0, 1, 3, 5, 7, 8, 10], MIXO = [0, 2, 4, 5, 7, 9, 10];
/** Chords as steps of the scale. */
const TUNES: Record<LandId | "title", Tune> = {
  title: { beat: 0.62, scale: DORIAN, root: 0, chords: [[0, 2, 4], [3, 5, 0], [6, 1, 3], [0, 2, 4]], lead: "reed" },
  greenwood: { beat: 0.46, scale: DORIAN, root: 0, chords: [[0, 2, 4], [6, 1, 3], [3, 5, 0], [0, 2, 4]], lead: "reed" },
  barrows: { beat: 0.5, scale: MINOR, root: -3, chords: [[0, 2, 4], [5, 0, 2], [3, 5, 0], [4, 6, 1]], lead: "bellish" },
  road: { beat: 0.44, scale: MIXO, root: 2, chords: [[0, 2, 4], [6, 1, 3], [3, 5, 0], [4, 6, 1]], lead: "brass" },
  gate: { beat: 0.4, scale: PHRYG, root: -1, chords: [[0, 2, 4], [1, 3, 5], [0, 2, 4], [6, 1, 3]], lead: "brass" },
};

export class Sound {
  volume = 0.7;
  music = 0.5;
  /** Where the ears are. */
  ear = { x: 0, z: 0, angle: 0 };
  /** 0 calm to 1 frantic: more of the band plays. */
  heat = 0;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private band!: GainNode;
  private cooked = new Map<string, AudioBuffer[]>();
  private last = new Map<string, number>();
  private voices = 0;
  private mood: Mood = "quiet";
  private land: LandId | "title" = "title";
  private next = 0;
  private step16 = 0;
  private motif: number[] = [];
  private rand = rng(5);
  /** The air of the land they are in, played over and over. */
  private air: { of: string; src: AudioBufferSourceNode; gain: GainNode } | null = null;
  private list: string[] = Object.keys(BOOK);

  /** Browsers let a page make noise only after a click or a key. */
  wake(): void {
    if (this.ctx) return void (this.ctx.state === "suspended" && this.ctx.resume());
    try {
      const ctx = (this.ctx = new AudioContext()), squash = ctx.createDynamicsCompressor();
      this.out = ctx.createGain();
      this.band = ctx.createGain();
      squash.threshold.value = -16;
      squash.ratio.value = 6;
      this.out.connect(squash);
      this.band.connect(squash);
      squash.connect(ctx.destination);
      this.levels();
      this.next = ctx.currentTime + 0.1;
      // The rest are cooked a few at a time, so that nothing waits for them.
      const more = () => { const name = this.list.pop(); if (!name) return; this.get(name); setTimeout(more, 24); };
      setTimeout(more, 300);
      this.unspool(ctx);
    } catch { this.ctx = null; }
  }
  /** Fetch the recordings, a few at a time. */
  private unspool(ctx: AudioContext): void {
    const left = Object.keys(TAPES).reverse();
    const next = async (): Promise<void> => {
      for (let name = left.pop(); name; name = left.pop()) {
        const takes = await Promise.all(TAPES[name].map((url) => bytes(url).then((b) => ctx.decodeAudioData(b)).catch((e) => { console.warn(`The sound ${name} did not arrive`, e); return null; })));
        const good = takes.filter((b): b is AudioBuffer => !!b);
        if (good.length) this.cooked.set(name, good);
      }
    };
    for (let i = 0; i < 5; i++) void next();
  }
  sleep(): void { if (this.ctx?.state === "running") void this.ctx.suspend(); }
  levels(): void {
    if (!this.ctx) return;
    this.out.gain.setTargetAtTime(this.volume * 0.8, this.ctx.currentTime, 0.05);
    this.band.gain.setTargetAtTime(this.music * 0.42, this.ctx.currentTime, 0.2);
  }
  private get(name: string): AudioBuffer[] {
    let all = this.cooked.get(name);
    if (!all) {
      all = [];
      for (let i = 0; i < (BOOK[name][1] === 0 ? 1 : 2); i++) { const data = cook(BOOK[name][2], 7 + i * 31 + name.length), b = this.ctx!.createBuffer(1, data.length, RATE); b.copyToChannel(data as Float32Array<ArrayBuffer>, 0); all.push(b); }
      this.cooked.set(name, all);
    }
    return all;
  }

  play = (name: string, x?: number, z?: number, loud = 1): void => {
    const { ctx } = this, tape = name in TAPES, what = tape ? loudness(name) : BOOK[name];
    if (!ctx || !what || (tape && !this.cooked.has(name)) || ctx.state !== "running" || this.volume <= 0) return;
    const now = ctx.currentTime;
    if (now - (this.last.get(name) ?? -9) < what[1] * 0.9 || this.voices > (minor(name) ? 20 : 42)) return;
    let g = what[0] * loud, pan = 0;
    if (x !== undefined && z !== undefined) {
      const dx = x - this.ear.x, dz = z - this.ear.z, d = Math.hypot(dx, dz);
      g *= Math.max(0, 1 - Math.max(0, d - 12) / 46);
      pan = Math.max(-0.8, Math.min(0.8, (dx * Math.cos(this.ear.angle) - dz * Math.sin(this.ear.angle)) / 28));
    }
    if (g < 0.02) return;
    this.last.set(name, now);
    this.voice(name, now, g, 0.93 + Math.random() * 0.14, pan, this.out);
  };
  private voice(name: string, at: number, g: number, rate: number, pan: number, to: AudioNode): void {
    const ctx = this.ctx!, all = this.get(name), src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = all[Math.floor(Math.random() * all.length)];
    src.playbackRate.value = rate;
    gain.gain.value = g;
    if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; src.connect(gain).connect(p).connect(to); } else src.connect(gain).connect(to);
    this.voices++;
    src.onended = () => { this.voices--; };
    src.start(at);
  }

  // ---- music ----

  score(mood: Mood, land: LandId | "title", seed = 1): void {
    if (mood === this.mood && land === this.land) return;
    const other = land !== this.land;
    this.mood = mood;
    this.land = land;
    if (!other && this.motif.length) return;
    const rand = rng(seed * 7 + land.length);
    // Eight notes that start on the chord, wander by a step or two and come home.
    this.motif = Array.from({ length: 16 }, (_, i) => (i % 4 === 0 ? [0, 2, 4, 7][Math.floor(rand() * 4)] : rand() < 0.45 ? -99 : Math.floor(rand() * 8)));
    this.step16 = 0;
  }
  /** Write the next few notes. Call every frame. */
  tick(): void {
    const { ctx } = this;
    if (!ctx || ctx.state !== "running") return;
    this.breathe(ctx);
    if (this.music <= 0) return;
    if (this.next < ctx.currentTime - 0.3) this.next = ctx.currentTime + 0.05;
    while (this.next < ctx.currentTime + 0.18) {
      const tune = TUNES[this.land], beat = tune.beat * (this.mood === "boss" ? 0.86 : this.mood === "rest" ? 1.2 : 1);
      this.sixteenth(tune, this.next, this.step16++);
      this.next += beat / 4 * (this.step16 % 2 ? 1.06 : 0.94);
    }
  }
  /** Quieter on the title screen and under a great one's music. */
  private breathe(ctx: AudioContext): void {
    const of = `amb_${this.land === "title" ? "greenwood" : this.land}`, now = ctx.currentTime, buffer = this.cooked.get(of)?.[0];
    if (buffer && this.air?.of !== of) {
      const was = this.air;
      if (was) was.gain.gain.setTargetAtTime(0, now, 0.8), was.src.stop(now + 4);
      const src = ctx.createBufferSource(), gain = ctx.createGain();
      // The file has a little silence at both ends.
      Object.assign(src, { buffer, loop: true, loopStart: 0.2, loopEnd: 0.2 + Math.round((buffer.duration - 0.5) * 2) / 2 });
      gain.gain.value = 0;
      src.connect(gain).connect(this.out);
      src.start(0, 0.2);
      this.air = { of, src, gain };
    }
    this.air?.gain.gain.setTargetAtTime(this.land === "title" ? 0.35 : this.mood === "boss" ? 0.42 : 0.7, now, 1.2);
  }
  private sixteenth(tune: Tune, at: number, i: number): void {
    const { mood, band, heat, rand } = this;
    if (mood === "quiet") return;
    const step = i % 16, bar = Math.floor(i / 16), chord = tune.chords[bar % 4], fight = mood === "fight" || mood === "boss", part = Math.floor(bar / 8) % 4;
    const pitch = (degree: number, octave: number) => { const k = ((degree % 7) + 7) % 7; return 2 ** ((tune.root + tune.scale[k] + 12 * (Math.floor(degree / 7) + octave)) / 12); };
    // 1 is the A the buffers were cooked at.
    const note = (name: string, degree: number, octave: number, g: number, pan = 0, from = 220) => this.voice(name, at, g, (pitch(degree, octave) * 220) / from, pan, band);
    if (fight) {
      const hot = mood === "boss" ? 1 : heat;
      if (step === 0 || step === 6 || (step === 10 && hot > 0.3)) this.voice("drumlow", at, 0.75, 1, 0, band);
      if (step === 8 || (step === 14 && hot > 0.5) || (step === 3 && hot > 0.75) || (bar % 4 === 3 && step > 11 && hot > 0.2)) this.voice("drumhigh", at, 0.5, 0.95 + (step % 3) * 0.08, 0.15, band);
      if (step % 2 === 0 ? hot > 0.15 : hot > 0.6) this.voice("shake", at, step % 4 === 2 ? 0.32 : 0.18, 1, -0.3, band);
      if (step === 4 || step === 12) this.voice("clap", at, 0.22 + hot * 0.2, 1, 0.1, band);
      if ([0, 3, 6, 8, 11, 14].includes(step)) note("bass", chord[0] - (chord[0] > 3 ? 7 : 0), step === 14 ? 0 : -1, 0.5, 0, 110);
      if (step % 2 === 0 && part !== 0) note("string", chord[(step / 2) % 3] + (step % 8 === 6 ? 7 : 0), 0, 0.14 + hot * 0.06, step % 4 ? 0.35 : -0.35);
    } else {
      if (step % 4 === 0) note("string", chord[(step / 4) % 3] + (step === 12 ? 7 : 0), step === 0 ? -1 : 0, 0.3, step % 8 ? 0.25 : -0.25);
      if (step === 10 && rand() < 0.6) note("string", chord[2] + 7, 0, 0.16, 0.3);
      if (step === 0 && bar % 2 === 0) note("bass", chord[0] - 7, 0, 0.28, 0, 110);
    }
    // The tune: silent for a while, then twice the same, then a little higher.
    const sing = fight ? (mood === "boss" || heat > 0.35) && part % 2 === 1 : part !== 1, m = this.motif[(step >> 1) + (bar % 2) * 8];
    if (sing && step % 2 === 0 && m > -50) {
      const lead = tune.lead === "bellish" ? "bell" : tune.lead, up = part === 3 ? 2 : 0;
      note(lead, chord[0] + m + up, lead === "brass" ? 0 : 1, lead === "bell" ? 0.12 : 0.2, 0.05, lead === "bell" ? 660 : lead === "reed" ? 440 : 220);
    }
  }
}
