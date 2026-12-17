// SFX: short recorded samples (public/audio, credited in public/audio/CREDITS.md) layered over or standing in for
// sounds synthesised from oscillators and filtered noise at play time. Browsers only start audio after a user
// gesture, so unlockAudio() runs on the first tap and only then fetches and decodes the samples. Until a sample has
// decoded (or if it is missing, or the browser can't decode it) its sound falls back to the synth.
import { load, save } from "./store";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let noiseBuf: AudioBuffer | null = null;
let muted = load("hp.muted") === "1";
/** The music's own bus: straight to the speakers, beside the effects' compressor (src/client/music.ts plays into it). */
let musicBus: GainNode | null = null;

/** A saved 0..1 volume, or the default when none is saved (or it doesn't parse). */
function loadVolume(key: string, fallback: number): number {
  const v = Number(load(key));
  return load(key) !== null && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}
let sfxVolume = loadVolume("hp.vol.sfx", 0.8);
let musicVolume = loadVolume("hp.vol.music", 0.6);
/** Full-scale gains. The effects were tuned at 0.5 (0.6 x the default 0.8); the music slider is squared, so its
 * default 0.6 puts the mastered tracks about 12 dB down, under the effects. */
const SFX_LEVEL = 0.6;
const MUSIC_LEVEL = 0.7;

function applyVolumes(): void {
  if (master) master.gain.value = muted ? 0 : SFX_LEVEL * sfxVolume;
  if (musicBus) musicBus.gain.value = muted ? 0 : MUSIC_LEVEL * musicVolume * musicVolume;
}

export function unlockAudio(): void {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    musicBus = ctx.createGain();
    musicBus.connect(ctx.destination);
    applyVolumes();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 1.5, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    loadSamples();
  }
  if (ctx.state === "suspended") void ctx.resume();
}

export function isMuted(): boolean {
  return muted;
}

export function setMuted(m: boolean): void {
  muted = m;
  save("hp.muted", m ? "1" : "0");
  applyVolumes();
}

/** Effects volume, 0..1 (saved). */
export function getSfxVolume(): number {
  return sfxVolume;
}

export function setSfxVolume(v: number): void {
  sfxVolume = Math.min(1, Math.max(0, v));
  save("hp.vol.sfx", sfxVolume.toFixed(2));
  applyVolumes();
}

/** Music volume, 0..1 (saved). */
export function getMusicVolume(): number {
  return musicVolume;
}

export function setMusicVolume(v: number): void {
  musicVolume = Math.min(1, Math.max(0, v));
  save("hp.vol.music", musicVolume.toFixed(2));
  applyVolumes();
}

/** The audio context and the music bus, once the first tap has unlocked audio. */
export function musicOutput(): { ctx: AudioContext; bus: GainNode } | null {
  return ctx && musicBus ? { ctx, bus: musicBus } : null;
}

type Env = { a?: number; d: number; v?: number };

function gainEnv(at: number, e: Env): GainNode {
  const g = ctx!.createGain();
  const v = e.v ?? 0.5, a = e.a ?? 0.004;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(v, at + a);
  g.gain.exponentialRampToValueAtTime(0.0001, at + a + e.d);
  return g;
}

/** While set, nothing plays: a replay fast-forwarding to its moment. */
let silent = false;
export function setSilent(s: boolean): void {
  silent = s;
}

/** While set, no effects play either: a replay running at 5x, where they would pile up. Music plays on. */
let hushed = false;
export function setHushed(on: boolean): void {
  hushed = on;
}

function tone(type: OscillatorType, f0: number, f1: number, e: Env, delay = 0): void {
  if (!ctx || !master || silent || hushed) return;
  const at = ctx.currentTime + delay;
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + (e.a ?? 0.004) + e.d);
  const g = gainEnv(at, e);
  o.connect(g).connect(master);
  o.start(at);
  o.stop(at + (e.a ?? 0.004) + e.d + 0.05);
}

function noise(filter: BiquadFilterType, f0: number, f1: number, e: Env, q = 1, delay = 0): void {
  if (!ctx || !master || !noiseBuf || silent || hushed) return;
  const at = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.Q.value = q;
  f.frequency.setValueAtTime(f0, at);
  f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + (e.a ?? 0.004) + e.d);
  const g = gainEnv(at, e);
  src.connect(f).connect(g).connect(master);
  src.start(at, Math.random() * 0.5);
  src.stop(at + (e.a ?? 0.004) + e.d + 0.05);
}

const jit = (x: number, k = 0.06) => x * (1 + (Math.random() * 2 - 1) * k);

/** Every sample in public/audio, by file name (without .mp3). */
const SAMPLE_NAMES = [
  "click", "select", "lock", "reveal", "dash", "swipe", "launch", "explosion", "explosion-big", "hit", "bump",
  "clank", "shove", "rumble", "alarm", "slam", "impact", "crowd", "card", "play", "unplay", "shuffle", "win",
] as const;
type SampleName = (typeof SAMPLE_NAMES)[number];
const samples = new Map<SampleName, AudioBuffer>();
let samplesRequested = false;

/** Fetch and decode every sample in the background; each one becomes playable as soon as it decodes. */
function loadSamples(): void {
  if (samplesRequested || !ctx || typeof fetch !== "function") return;
  samplesRequested = true;
  const c = ctx;
  // BASE_URL is "./" in the static build (served from a subpath), so the URL stays relative to the page.
  const base = import.meta.env.BASE_URL ?? "/";
  for (const name of SAMPLE_NAMES) {
    fetch(`${base}audio/${name}.mp3`)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`${r.status}`))))
      .then((data) => new Promise<AudioBuffer>((res, rej) => c.decodeAudioData(data, res, rej)))
      .then((buf) => void samples.set(name, buf))
      .catch(() => {
        // Missing or undecodable: this sound keeps using the synth.
      });
  }
}

/**
 * Play a sample with a little random pitch and volume so repeats don't sound identical.
 * Returns false when it can't (not loaded yet, missing, or silenced), so the caller can fall back to the synth.
 */
function sample(name: SampleName, v: number, o: { pitch?: number; delay?: number; rate?: number } = {}): boolean {
  if (!ctx || !master || silent || hushed) return silent || hushed;
  const buf = samples.get(name);
  if (!buf) return false;
  const at = ctx.currentTime + (o.delay ?? 0);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = jit(o.rate ?? 1, o.pitch ?? 0.05);
  const g = ctx.createGain();
  g.gain.value = jit(v, 0.12);
  src.connect(g).connect(master);
  src.start(at);
  return true;
}

// Each sound tries its sample first and falls back to the synth; some keep a synth layer under the sample.
export const sfx = {
  click() {
    if (!sample("click", 0.3, { pitch: 0.08 })) tone("square", jit(880), 660, { d: 0.04, v: 0.12 });
  },
  select() {
    if (!sample("select", 0.35, { pitch: 0.08 })) tone("square", jit(520), 780, { d: 0.06, v: 0.14 });
  },
  lock() {
    // a latch catching under the rising three-note chime
    sample("lock", 0.45);
    tone("square", 440, 440, { d: 0.05, v: 0.16 });
    tone("square", 660, 660, { d: 0.05, v: 0.16 }, 0.06);
    tone("square", 990, 990, { d: 0.12, v: 0.16 }, 0.12);
  },
  tick() {
    tone("square", 1200, 1200, { d: 0.02, v: 0.08 });
  },
  reveal() {
    if (!sample("reveal", 0.45)) noise("bandpass", 300, 4000, { a: 0.15, d: 0.25, v: 0.25 }, 2);
    tone("sawtooth", 110, 220, { a: 0.1, d: 0.35, v: 0.12 });
    tone("square", 880, 880, { d: 0.08, v: 0.1 }, 0.38);
  },
  dash() {
    if (!sample("dash", 0.5)) noise("bandpass", 600, 2600, { a: 0.02, d: 0.22, v: 0.35 }, 1.5);
    tone("sawtooth", jit(90), 180, { a: 0.02, d: 0.2, v: 0.12 });
  },
  windup() {
    noise("highpass", 2000, 6000, { a: 0.06, d: 0.08, v: 0.12 });
  },
  swipe() {
    if (!sample("swipe", 0.55)) noise("bandpass", 4500, 700, { a: 0.005, d: 0.2, v: 0.5 }, 3);
    tone("triangle", jit(300), 90, { d: 0.18, v: 0.15 });
  },
  launch() {
    if (!sample("launch", 0.45)) noise("bandpass", 900, 2500, { a: 0.01, d: 0.4, v: 0.3 }, 1.2);
    tone("square", jit(220), 660, { d: 0.25, v: 0.07 });
  },
  explosion(big = false) {
    // the recorded boom over a synth sub thump; the full synth version if the sample isn't there
    if (!sample(big ? "explosion-big" : "explosion", big ? 0.9 : 0.7, { pitch: 0.08 })) {
      noise("lowpass", 2400, 80, { a: 0.003, d: big ? 1.4 : 0.7, v: big ? 0.9 : 0.6 });
      noise("highpass", 3000, 1200, { d: 0.12, v: 0.25 });
    } else noise("lowpass", 2400, 80, { a: 0.003, d: big ? 1.0 : 0.5, v: big ? 0.4 : 0.25 });
    tone("sine", big ? 90 : 120, 32, { a: 0.003, d: big ? 0.9 : 0.5, v: big ? 0.9 : 0.6 });
  },
  hit(heavy = false) {
    if (!sample("hit", heavy ? 0.7 : 0.55, { rate: heavy ? 0.85 : 1 })) {
      tone("square", jit(heavy ? 160 : 240), 50, { d: heavy ? 0.22 : 0.12, v: 0.35 });
      noise("bandpass", 1800, 300, { d: 0.12, v: 0.45 }, 1.5);
    } else tone("square", jit(heavy ? 160 : 240), 50, { d: heavy ? 0.22 : 0.12, v: 0.15 });
    tone("sine", 70, 40, { d: 0.25, v: 0.5 });
  },
  bump() {
    if (sample("bump", 0.6)) return;
    tone("sine", jit(110), 45, { d: 0.18, v: 0.6 });
    noise("lowpass", 900, 120, { d: 0.12, v: 0.4 });
    tone("square", jit(180), 120, { d: 0.05, v: 0.12 });
  },
  clank() {
    if (sample("clank", 0.3, { pitch: 0.1 })) return;
    tone("square", jit(1300), 1200, { d: 0.05, v: 0.12 });
    tone("triangle", jit(620), 600, { d: 0.25, v: 0.18 });
    noise("highpass", 5000, 3000, { d: 0.05, v: 0.15 });
  },
  shove() {
    if (!sample("shove", 0.5)) noise("lowpass", 1200, 200, { a: 0.01, d: 0.2, v: 0.35 });
  },
  fall() {
    tone("sawtooth", 500, 40, { a: 0.02, d: 1.0, v: 0.18 });
    noise("lowpass", 1500, 100, { a: 0.05, d: 0.9, v: 0.3 });
  },
  rumble() {
    if (sample("rumble", 0.8)) return;
    noise("lowpass", 300, 60, { a: 0.08, d: 1.3, v: 0.7 });
    tone("sine", 55, 30, { a: 0.05, d: 1.2, v: 0.5 });
  },
  /** The cull warning: a low, quiet two-tone alarm, pitched well down so it warns without piercing. */
  alarm() {
    if (sample("alarm", 0.1, { pitch: 0.02, rate: 0.6 })) return;
    for (let i = 0; i < 3; i++) {
      tone("triangle", 440, 440, { d: 0.09, v: 0.07 }, i * 0.18);
      tone("triangle", 370, 370, { d: 0.07, v: 0.07 }, i * 0.18 + 0.09);
    }
  },
  slam() {
    if (!sample("slam", 0.6)) {
      noise("bandpass", 300, 120, { d: 0.35, v: 0.5 }, 0.8);
      tone("square", 140, 130, { d: 0.25, v: 0.12 });
    }
    tone("sawtooth", 70, 50, { a: 0.003, d: 0.5, v: 0.5 });
  },
  impact() {
    // the impact frame: a crack of white noise and a sub drop, with a big drum hit under it
    sample("impact", 0.7, { pitch: 0.03 });
    noise("highpass", 8000, 2000, { a: 0.001, d: 0.15, v: 0.6 });
    tone("sine", 160, 30, { a: 0.001, d: 0.6, v: 0.9 });
  },
  /** The announcer's call into an action replay: a rising two-tone fanfare. */
  announce() {
    tone("sawtooth", 220, 440, { a: 0.02, d: 0.22, v: 0.12 });
    tone("square", 440, 660, { a: 0.01, d: 0.12, v: 0.09 }, 0.16);
    tone("square", 660, 990, { a: 0.01, d: 0.3, v: 0.1 }, 0.3);
    noise("bandpass", 1400, 3200, { a: 0.05, d: 0.5, v: 0.12 }, 1.2);
  },
  crowd(level: number) {
    if (sample("crowd", 0.15 + 0.35 * level, { pitch: 0.04 })) return;
    noise("bandpass", 900, 700, { a: 0.25, d: 1.4 + level, v: 0.06 + 0.12 * level }, 0.6);
    noise("bandpass", 2400, 1800, { a: 0.3, d: 1.2 + level, v: 0.04 + 0.08 * level }, 0.8);
  },
  /** A card leaving a pile: a soft paper flick. */
  card() {
    if (!sample("card", 0.35, { pitch: 0.12 })) noise("bandpass", jit(3200, 0.15), 5200, { a: 0.003, d: 0.06, v: 0.16 }, 2);
  },
  /** A card snapping into an order slot. */
  play() {
    if (!sample("play", 0.35, { pitch: 0.08 })) noise("bandpass", 2600, 900, { a: 0.003, d: 0.09, v: 0.22 }, 1.5);
    tone("square", jit(660), 990, { d: 0.06, v: 0.1 });
  },
  /** A card going back to the hand. */
  unplay() {
    if (!sample("unplay", 0.35, { pitch: 0.08 })) noise("bandpass", 900, 2600, { a: 0.003, d: 0.08, v: 0.16 }, 1.5);
    tone("square", jit(700), 440, { d: 0.05, v: 0.08 });
  },
  /** RECALIBRATE: a rising chime and the riffle of a fresh hand. */
  reload() {
    [523, 659, 784, 1046].forEach((f, i) => tone("triangle", f, f * 1.01, { d: 0.12, v: 0.16 }, i * 0.07));
    tone("square", 1568, 1568, { d: 0.25, v: 0.07 }, 0.3);
    if (!sample("shuffle", 0.3, { delay: 0.05 }))
      for (let i = 0; i < 4; i++) noise("bandpass", jit(3200, 0.2), 5200, { a: 0.003, d: 0.03, v: 0.08 }, 2, 0.05 + i * 0.05);
  },
  /** An old mech's reactor starting, in three parts: the breaker's clunk, ... */
  clunkOn() {
    sample("clank", 0.4, { rate: 0.7 });
    tone("square", 90, 60, { d: 0.12, v: 0.15 });
  },
  /** ... a few coughs as it tries to catch, ... */
  sputter() {
    for (const at of [0, 0.3, 0.55]) {
      noise("lowpass", 900, 150, { a: 0.01, d: 0.14, v: 0.4 }, 1, at);
      tone("square", jit(70), 45, { d: 0.1, v: 0.14 }, at);
    }
  },
  /** ... and it catches: the hum rises. */
  powerOn() {
    sample("rumble", 0.45);
    tone("sawtooth", 45, 110, { a: 0.25, d: 1.1, v: 0.14 });
    tone("sine", 60, 120, { a: 0.2, d: 1.2, v: 0.35 });
    tone("triangle", 300, 900, { a: 0.1, d: 0.6, v: 0.06 }, 0.1);
  },
  shuffle() {
    if (sample("shuffle", 0.45)) return;
    for (let i = 0; i < 5; i++) noise("bandpass", jit(2800, 0.2), 4400, { a: 0.003, d: 0.04, v: 0.12 }, 2, i * 0.045);
  },
  win() {
    const notes = [392, 523, 659, 784];
    notes.forEach((f, i) => tone("square", f, f, { d: 0.16, v: 0.13 }, i * 0.11));
    tone("square", 1046, 1046, { d: 0.6, v: 0.13 }, 0.5);
    tone("triangle", 262, 262, { d: 0.9, v: 0.2 }, 0.5);
    sample("win", 0.4, { delay: 0.5 });
  },
};
