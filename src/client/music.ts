// Background music: one looping track per part of the game (public/music, see public/music/CREDITS.md). The game
// says which track it wants every frame with setMusic(); a change fades the old track out, swaps, and fades the new
// one in. Tracks stream through an <audio> element routed into the music bus of the Web Audio graph (audio.ts), so
// the volume slider works everywhere, iOS included, and nothing is downloaded until a track is wanted.
import { musicOutput } from "./audio";

/** Every track, by the part of the game it plays in. */
const TRACKS = {
  menu: "crucible-circuit",
  battle: "hardpoint",
  career: "welcome-to-the-circuit",
} as const;
export type Track = keyof typeof TRACKS;

const FADE_OUT = 0.8;
const FADE_IN = 1.2;

let el: HTMLAudioElement | null = null;
let fade: GainNode | null = null;
/** The track the game wants now, and the one loaded in the element. */
let want: Track | null = null;
let current: Track | null = null;
/** When the fade-out toward a new track started (audio clock), or null when not fading out. */
let fadingSince: number | null = null;

function url(t: Track): string {
  // BASE_URL is "./" in the static build, so the URL stays relative to the page
  return `${import.meta.env.BASE_URL ?? "/"}music/${TRACKS[t]}.mp3`;
}

/** Build the element and its route into the music bus, once audio is unlocked. */
function ensure(): boolean {
  if (el && fade) return true;
  const out = musicOutput();
  if (!out || typeof Audio === "undefined") return false;
  el = new Audio();
  el.loop = true;
  el.preload = "auto";
  el.crossOrigin = "anonymous";
  fade = out.ctx.createGain();
  fade.gain.value = 0;
  out.ctx.createMediaElementSource(el).connect(fade).connect(out.bus);
  // the music stops while the tab is hidden and picks up where it was
  document.addEventListener("visibilitychange", () => {
    if (!el || !current) return;
    if (document.hidden) el.pause();
    else void el.play().catch(() => {});
  });
  return true;
}

function ramp(to: number, seconds: number): void {
  const out = musicOutput();
  if (!out || !fade) return;
  const now = out.ctx.currentTime, g = fade.gain;
  g.cancelScheduledValues(now);
  g.setValueAtTime(g.value, now);
  g.linearRampToValueAtTime(to, now + seconds);
}

/** Load the wanted track and fade it in (or stop, when nothing is wanted). */
function swap(): void {
  if (!el) return;
  fadingSince = null;
  current = want;
  if (!current) {
    el.pause();
    return;
  }
  el.src = url(current);
  if (fade) fade.gain.value = 0;
  if (!document.hidden) void el.play().catch(() => {});
  ramp(1, FADE_IN);
}

/** Say which track should be playing. Call it every frame; it only acts on a change. */
export function setMusic(t: Track | null): void {
  want = t;
  if (!ensure() || !el) return;
  if (want === current) {
    // changed its mind mid-fade: bring the same track back up
    if (fadingSince !== null) {
      fadingSince = null;
      ramp(1, FADE_IN / 2);
    }
    return;
  }
  // nothing audible to fade: swap straight away
  if (!current || el.paused) return swap();
  const now = musicOutput()!.ctx.currentTime;
  if (fadingSince === null) {
    fadingSince = now;
    ramp(0, FADE_OUT);
  } else if (now - fadingSince >= FADE_OUT) swap();
}

/**
 * Call from a tap or key handler: browsers only let media start inside a user gesture, so the first tap starts the
 * music (or restarts it, if the browser refused it earlier).
 */
export function unlockMusic(): void {
  if (!ensure() || !el) return;
  if (want !== current) return setMusic(want);
  if (current && el.paused && !document.hidden) {
    void el.play().catch(() => {});
    ramp(1, FADE_IN);
  }
}
