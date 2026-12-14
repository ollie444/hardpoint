// The match behind the menus: AI pilots in prebuilt mechs on a random venue, played out round after round on the
// shared scene with the sound off, under the cinematic cameras. No replays. When it ends, a new one starts on another
// venue with other mechs.
//
// The AI plans the next round one pilot per frame while the last round plays, so the menus never wait on it.

import { newMatch, resolveRound, applyPlanning, PREBUILTS, VENUE_ORDER, type MatchState, type Plan } from "../engine";
import { choosePlan, playInstants, aiCallsign, type Personality } from "../ai/ai";
import type { Seat } from "../net/protocol";
import { ResolutionPlayer } from "./player";
import { Juice } from "./juice";
import { setSilent } from "./audio";
import type { Scene } from "./scene";

/** A breath between rounds, and a longer one on the winner before the next match. */
const BETWEEN_ROUNDS = 0.8;
const AFTER_MATCH = 3;

export class DemoMatch {
  match!: MatchState;
  seats: Seat[] = [];
  private player: ResolutionPlayer | null = null;
  private plans: Record<string, Plan> = {};
  private toPlan: string[] = [];
  private personas = new Map<string, Personality>();
  private wait = 0;
  private seq = 0;
  private games = 0;
  /** Its own juice: the backdrop's shakes and slams never reach the menus. */
  private juice = new Juice();

  constructor(
    private scene: Scene,
    private colorOf: (id: string) => number,
  ) {
    this.restart(false);
  }

  /** The state the scene should show when it's laid out again (a resize): the round playing, or the match. */
  get shown(): MatchState {
    return this.player && !this.player.done ? this.player.res.before : this.match;
  }

  /** A new match: 3 or 4 pilots, each in a different random prebuilt and colour, on a random venue. */
  restart(sync = true): void {
    const seed = (Date.now() ^ (++this.games * 0x9e3779b1)) >>> 0;
    let r = seed;
    const rand = () => ((r = (Math.imul(r ^ (r >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) >>> 0) / 4294967296);
    const shuffle = <T>(xs: T[]): T[] => {
      const a = [...xs];
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(rand() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      return a;
    };
    const n = rand() < 0.5 ? 3 : 4;
    // ids carry the colour: the app colours "d<k>" with colour k
    const colors = shuffle([0, 1, 2, 3, 4, 5]).slice(0, n);
    const builds = shuffle(PREBUILTS).slice(0, n);
    const ids = colors.map((c) => `d${c}`);
    const venue = VENUE_ORDER[Math.floor(rand() * VENUE_ORDER.length)];
    this.match = newMatch(ids, seed, {}, "cards", { loadouts: Object.fromEntries(ids.map((id, i) => [id, builds[i % builds.length].loadout])), venue });
    const taken: string[] = [];
    this.seats = ids.map((id, i) => {
      const name = aiCallsign(seed + i * 977, taken);
      taken.push(name);
      this.personas.set(id, builds[i % builds.length].personality ?? "brawler");
      return { id, name, color: colors[i], kind: "ai", connected: true, autopilot: false, build: builds[i % builds.length].id };
    });
    this.player = null;
    this.plans = {};
    this.toPlan = this.match.mechs.filter((m) => m.alive).map((m) => m.id);
    this.wait = 1;
    if (sync) this.scene.sync(this.match, this.colorOf);
  }

  tick(dt: number): void {
    // the round playing: silently
    if (this.player && !this.player.done) {
      setSilent(true);
      this.player.update(dt);
      setSilent(false);
    }
    // the next round's plans, one pilot a frame
    const id = this.toPlan.shift();
    if (id) {
      const m = this.match;
      playInstants(m, id, (mv) => applyPlanning(m, id, mv));
      this.plans[id] = choosePlan(m, id, { difficulty: "rookie", personality: this.personas.get(id), seed: (this.seq * 31 + id.charCodeAt(1)) >>> 0 });
      return;
    }
    if (this.player && !this.player.done) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    if (this.match.over) return this.restart();
    // every plan is in: play the round
    const res = resolveRound(this.match, this.plans);
    this.scene.sync(res.before, this.colorOf);
    this.player = new ResolutionPlayer({ ...res, seq: ++this.seq }, this.scene, this.juice, this.seats);
    // plan the next round on a copy: the round playing keeps its own state
    this.match = structuredClone(res.after);
    this.plans = {};
    this.toPlan = this.match.over ? [] : this.match.mechs.filter((m) => m.alive).map((m) => m.id);
    this.wait = this.match.over ? AFTER_MATCH : BETWEEN_ROUNDS;
  }
}
