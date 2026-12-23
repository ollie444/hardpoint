// One fight: what must be done to win it, and who is sent to prevent it. Every page runs its own copy. The host decides
// who arrives and when it is over; the rest follows from what everyone can see.

import { elderOf, isBeast, type BeastId } from "./beasts";
import type { BossId } from "./boss";
import { send } from "./forged";
import { hostOf, type Affix, type KindId, AFFIX_IDS, GREATS, KINDS } from "./foes/kinds";
import type { Game } from "./game";
import { FLAME, ORB, SPARK } from "./gl";
import type { Foe } from "./horde";
import { FIELD } from "./land";
import { hex, rng, type RGB } from "../pixel3d/models";
import { ranks, type Goal, type LandId, type Ranks, type Twist } from "./run";

export interface Plan { land: LandId; act: number; row: number; stop: number; host: number; goal: Goal; boss: BossId; beast?: BeastId; twist: Twist | null; seed: number; threat: number }
/** Some of them arriving. `h`: how much tougher than usual, or for one with a name, its health. */
export interface Bring { id: number; t: KindId; n: number; x: number; z: number; yaw: number; f?: number; r?: number; h: number; a?: Affix; nm?: string; /** The battle turns on it. */ m?: 1 }
/** Something worth pointing at when it is off the screen. */
export interface Pin { x: number; z: number; ink: string; art: "skull" | "crown" | "coin" | "sun" | "heart" }

const NAMES = [
  ["Grubb", "Skarg", "Mugwort", "Old Nib", "Tusk", "Bograt", "Lumpkin", "Snaggle"],
  ["Sir Aldous", "Captain Ferrow", "Dame Ysolde", "The Bastard", "Sir Corm", "Black Hadrin", "Sergeant Oake", "Lady Vane"],
  ["Hollow Tom", "King Barrow", "Nameless", "The Bride", "Ossian", "Pale Edda", "Rattlejack", "The Last Abbot"],
  ["Korghath", "Ember-Eye", "Vhul", "Mother Scourge", "Ashmaw", "Xirrel", "The Bellows", "Szarn"],
];
export const PACE = 2.5;
const BEACON = 11, GLOW: RGB = hex("#ffe27a"), HEALTH: Record<Exclude<BossId, BeastId>, number> = { warchief: 104000, lich: 240000, titan: 255000, prince: 560000 };

export class Battle {
  plan: Plan | null = null;
  phase: "idle" | "on" | "won" | "lost" = "idle";
  /** Seconds since it began, and since it ended. */
  t = 0;
  after = 0;
  /** Still to come, how many are to be on the field at once, and how hard this lot are. */
  pool = 0;
  all = 1;
  crowd = 0;
  tough = 1;
  /** How far the beacon has been lit. */
  fill = 0;
  /** Champions, totems and wagons, by id. */
  marks: number[] = [];
  got = 0;
  nextId = 1;
  private ranks!: Ranks;
  private some: KindId[] = [];
  private rand = rng(1);
  private lull = 0;
  private calls = 0;
  private path = { x: 0, z: 0, dx: 0, dz: 0 };
  private gilded = -1;
  private bolts = 0;
  private wards = 0;
  /** The first of them have come. A page that saw that can take the battle over as it stands, if the host leaves. */
  started = false;
  /** Seconds to the next salvo from behind their lines, and to the next of the great ones, and how many of those are to come. */
  private salvo = 0;
  private stride = 0;
  private great = 0;
  /** Whoever leads them has been sent on. */
  led = false;
  /** Told when it is over. */
  ended: (won: boolean) => void = () => {};

  constructor(private g: Game) {}

  private get players(): number { return Math.max(1, this.g.fighters.filter(Boolean).length); }
  get goal(): Goal { return this.plan?.goal ?? "rout"; }

  /** Lay out a fight. Everyone does this alike; then the host brings them on. */
  begin(plan: Plan): void {
    const { g } = this, { act, row, goal, threat } = plan, depth = act * 7 + row, n = this.players;
    this.plan = plan;
    this.rand = rng(plan.seed * 31 + act * 97 + plan.stop * 7 + 5);
    Object.assign(this, { phase: "on", t: 0, after: 0, fill: 0, marks: [], got: 0, lull: 0, calls: 5, gilded: -1, bolts: 6, wards: 0, started: false, led: false, nextId: 1 });
    const leads = goal === "boss" ? plan.boss : plan.beast;
    if (leads && isBeast(leads)) void send(leads).catch(() => {});
    this.ranks = ranks(plan.host, row, act);
    this.tough = (2.7 + 0.24 * depth) * [1, 1.38, 2][act] * (1 + 0.16 * threat) * (1 + 0.14 * (n - 1));
    const swarm = plan.twist === "swarm" ? 1.5 : 1, size = (1050 + depth * 85) * (0.6 + 0.4 * n) * (1 + 0.05 * threat) * swarm * (depth ? 1 : 0.6);
    this.crowd = Math.round(Math.min(560, (310 + depth * 13) * (0.75 + 0.25 * n) * swarm));
    this.all = this.pool = goal === "rout" ? Math.round(size) : goal === "elite" ? Math.round(size * 0.5) : Infinity;
    if (goal !== "rout") this.crowd = Math.round(this.crowd * (goal === "boss" ? 0.55 : goal === "elite" ? 0.6 : 0.8));
    this.some = [];
    for (const [type, count] of this.ranks.some) for (let i = 0; i < Math.round(count * (1.7 + 0.03 * depth) * (0.75 + 0.25 * n)); i++) this.some.push(type);
    const late = goal === "boss" || plan.beast ? 0 : depth < 3 ? 0 : 1 + Math.floor((depth - 3) / 6);
    this.great = late && late + (n > 2 ? 1 : 0);
    this.stride = 11 + this.rand() * 7;
    this.salvo = 6;
    const { horde } = g;
    horde.lone = n < 2;
    horde.harm = (3 + 0.13 * depth) * (1 + 0.14 * (n - 1)) * (1 + 0.16 * threat) * [1.05, 1.3, 1.6][act];
    horde.pull = plan.twist === "thin" ? 0.6 : 1;
    if (goal === "caravan") { const a = this.rand() * 6.283, side = (this.rand() - 0.5) * 22, r = FIELD + 2; this.path = { x: -Math.sin(a) * r + Math.cos(a) * side, z: -Math.cos(a) * r - Math.sin(a) * side, dx: Math.sin(a), dz: Math.cos(a) }; }
    horde.ready([...this.ranks.crowd.map((c) => c[0]), ...this.ranks.some.filter((s) => s[1] > 0).map((s) => s[0]), this.ranks.caller, this.ranks.lead, "gilded",
      ...(goal === "caravan" ? ["wagon" as const] : []), ...(plan.twist === "powder" ? ["keg" as const] : []),
      // From the second land on any of them may turn up, and none may hold a frame up as it walks on.
      ...(this.great > 0 ? GREATS.filter((_, i) => i === plan.host || act > 0).flatMap((o) => (o.id === "ironhide" ? [o.id, "barehide" as const] : [o.id])) : [])]);
    g.glow.set(0, 0, goal === "stand" ? BEACON : 0, 0);
  }

  // ---- who arrives (the host only) ----

  private bring(t: KindId, n: number, x: number, z: number, yaw: number, more: Partial<Bring> = {}): void {
    this.g.bring({ id: this.nextId, t, n, x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, yaw: Math.round(yaw * 100) / 100, h: Math.round(this.tough * 100) / 100, ...more });
  }
  private kind(): KindId {
    let k = this.rand() * this.ranks.crowd.reduce((n, c) => n + c[1], 0);
    for (const [t, share] of this.ranks.crowd) if ((k -= share) < 0) return t;
    return this.ranks.crowd[0][0];
  }
  /** Where the heroes are, on the whole. */
  private middle(): { x: number; z: number } {
    const up = this.g.world.heroes.filter((h) => h.alive), n = up.length || 1;
    return { x: up.reduce((s, h) => s + h.p.x, 0) / n, z: up.reduce((s, h) => s + h.p.z, 0) / n };
  }
  /** A place at the edge, away from the heroes. */
  private edge(): { x: number; z: number; yaw: number } {
    const m = this.middle(), r = FIELD + 3;
    let a = 0;
    for (let i = 0; i < 9; i++) { a = this.rand() * 6.283; if (Math.hypot(Math.sin(a) * r - m.x, Math.cos(a) * r - m.z) > 27) break; }
    const x = Math.sin(a) * r, z = Math.cos(a) * r;
    return { x, z, yaw: Math.atan2(m.x - x, m.z - z) };
  }
  /** About `n` more of them, in blocks, with a share of the clever and the large. */
  send(n: number, how: "edge" | "near" | "host" = "host", special = true): void {
    const { rand, plan } = this;
    n = Math.min(n, this.pool);
    if (how === "host") how = plan!.host === 2 ? (rand() < 0.65 ? "near" : "edge") : plan!.host === 3 ? (rand() < 0.4 ? "near" : "edge") : "edge";
    const share = special ? Math.ceil(this.some.length * Math.min(1, this.pool === Infinity ? 0.4 : (n * 1.25) / Math.max(1, this.pool))) : 0;
    this.pool -= n;
    for (let left = n; left > 0;) {
      const some = Math.min(left, how === "near" ? 9 + Math.floor(rand() * 6) : 16 + Math.floor(rand() * 9)), m = this.middle(), t = this.kind();
      left -= some;
      if (how === "near") {
        const a = rand() * 6.283, r = 10 + rand() * 13, k = Math.min(1, (FIELD - 3) / (Math.hypot(m.x + Math.sin(a) * r, m.z + Math.cos(a) * r) || 1)), x = (m.x + Math.sin(a) * r) * k, z = (m.z + Math.cos(a) * r) * k;
        this.bring(t, some, x, z, a + Math.PI, { f: 4, r: 1.3 });
      } else { const e = this.edge(); this.bring(t, some, e.x, e.z, e.yaw, { f: 5 }); }
    }
    for (let i = 0; i < share; i++) {
      const j = Math.floor(rand() * this.some.length), t = this.pool === Infinity ? this.some[j] : this.some.splice(j, 1)[0], e = this.edge();
      if (KINDS[t].poise && this.pool === Infinity && this.g.horde.foes.filter((f) => f.type === t && f.hp > 0).length > 2) continue;
      const late = this.plan!.act * 7 + this.plan!.row;
      if (KINDS[t].poise > 60 && rand() < (late - 4) * 0.022) this.champion(t, KINDS[t].hp * 1.8 * this.tough, e.x * 0.96, e.z * 0.96, e.yaw);
      else this.bring(t, 1, e.x * 0.96 + (rand() - 0.5) * 9, e.z * 0.96 + (rand() - 0.5) * 9, e.yaw, { h: this.tough * (1 + 0.05 * late) });
    }
  }
  /** One with a name. */
  private champion(t: KindId, health: number, x: number, z: number, yaw: number, marked = false): void {
    const { rand } = this, a = AFFIX_IDS[Math.floor(rand() * AFFIX_IDS.length)], names = NAMES[hostOf(t)];
    this.bring(t, 1, x, z, yaw, { h: Math.round(health), a, nm: names[Math.floor(rand() * names.length)], ...(marked && { m: 1 as const }) });
  }
  /** What a boss, a gravecaller or a totem brings on. */
  call(who: Partial<Record<KindId, number>>, x: number, z: number, how: "rise" | "ring" | "edge"): void {
    if (!this.g.host || this.phase !== "on" || this.g.horde.standing > this.crowd * 1.7 + 60) return;
    for (const [t, all] of Object.entries(who) as [KindId, number][]) for (let left = all, i = 0; left > 0; left -= 14, i++) {
      const some = Math.min(14, left), a = this.rand() * 6.283, r = how === "ring" ? 6 + this.rand() * 4 : 3 + this.rand() * 6;
      if (how === "edge") { const e = this.edge(); this.bring(t, some, e.x, e.z, e.yaw); }
      else this.bring(t, some, x + Math.sin(a) * r, z + Math.cos(a) * r, a, { f: 4, r: how === "rise" ? 1.4 : 0.5 });
    }
  }

  private open(): void {
    const { g, rand, plan } = this, { goal, twist, boss, beast } = plan!, start = Math.PI + g.stage.look.angle, ahead = (off: number, far: number) => ({ x: g.start.x + Math.sin(start + off) * far, z: g.start.z + Math.cos(start + off) * far });
    this.started = true;
    // The first of them are there already, drawn up in ranks.
    const first = Math.min(this.crowd, this.pool, 300);
    this.pool -= first;
    for (let left = first, i = 0; left > 0; left -= 24, i++) {
      const row = Math.floor(i / 5), at = ahead(0, 30 + row * 9), side = ((i % 5) - 2) * 10.5, c = Math.cos(start), s = Math.sin(start);
      this.bring(this.kind(), Math.min(24, left), at.x + c * side, at.z - s * side, start + Math.PI);
    }
    const big = this.some.findIndex((t) => KINDS[t].poise > 60);
    if (big >= 0 && plan!.row > 1) { const t = this.pool === Infinity ? this.some[big] : this.some.splice(big, 1)[0], at = ahead(0, 24); this.bring(t, 1, at.x, at.z, start + Math.PI); }
    const each = 0.68 + 0.32 * this.players;
    if (goal === "totems") for (let i = 0; i < 3; i++) { const a = start + i * 2.094 + 0.5, r = 31; this.bring(this.ranks.caller, 1, Math.sin(a) * r, Math.cos(a) * r, a + Math.PI, { h: this.tough * each * 0.9, m: 1 }); }
    // One of the lesser beasts leads them, in place of a champion.
    if (beast) { const at = ahead(goal === "elite" ? -0.35 : 0, 27); g.lead(beast, at.x, at.z, start + Math.PI, Math.round(HEALTH[elderOf(beast)] * 0.3 * (0.55 + 0.07 * plan!.row) * (0.4 + 0.6 * this.players) * (1 + 0.22 * plan!.threat))); }
    if (goal === "warlord" && !beast) { const at = ahead(0, 27); this.champion(this.ranks.lead, 2500 * this.tough * each, at.x, at.z, start + Math.PI, true); }
    if (goal === "elite") this.ranks.elite.slice(beast ? 1 : 0).forEach((t, i) => { const at = ahead(i || beast ? 0.35 : -0.35, 26); this.champion(t, (KINDS[t].poise > 60 ? 2100 : 1400) * this.tough * each, at.x, at.z, start + Math.PI, true); });
    if (goal === "caravan") for (let i = 0; i < 4; i++) this.bring("wagon", 1, this.path.x - this.path.dx * i * 9, this.path.z - this.path.dz * i * 9, Math.atan2(this.path.dx, this.path.dz), { h: this.tough * each * 0.85, m: 1 });
    if (goal === "boss") { const at = ahead(0, 27); g.lead(boss, at.x, at.z, start + Math.PI, Math.round(HEALTH[elderOf(boss)] * (isBeast(boss) ? 1.05 : 1) * (0.4 + 0.6 * this.players) * (1 + 0.22 * plan!.threat) * [1, 1, 1.05][plan!.act])); }
    if (twist === "powder") for (let i = 0; i < 16; i++) { const a = rand() * 6.283, r = 9 + Math.sqrt(rand()) * 36; this.bring("keg", 1, Math.sin(a) * r, Math.cos(a) * r, rand() * 6.283, { h: 1 }); }
    if (twist === "gilded" || (goal !== "boss" && goal !== "elite" && plan!.row > 0 && rand() < 0.2)) this.gilded = 7 + rand() * 12;
  }

  // ---- how it goes ----

  /** Those the fight turns on, still alive. */
  get targets(): Foe[] { return this.marks.map((id) => this.g.horde.find(id)).filter((f): f is Foe => !!f && f.hp > 0); }
  get left(): number { return this.goal === "rout" || this.goal === "elite" ? (this.pool === Infinity ? 0 : this.pool) + this.g.horde.standing : this.targets.length; }
  /** Whether a beast leads them here and is still to be beaten. */
  private get beastLeft(): boolean { return !!this.plan?.beast && (!this.led || this.g.world.boss.there); }
  /** How far along, from 0 to 1, and in words. */
  get told(): { k: number; text: string } {
    const { goal } = this, n = this.targets.length;
    if (goal === "stand") return { k: this.fill, text: `${Math.round(this.fill * 100)}% lit` };
    if (goal === "totems") return { k: this.marks.length ? 1 - n / this.marks.length : 0, text: `${n} left standing` };
    if (goal === "caravan") return { k: Math.min(1, this.t / 46), text: `${this.got} of 4 smashed` };
    if (this.beastLeft) {
      const b = this.g.world.boss, f = this.targets;
      return { k: 1 - ((b.there ? b.hp / b.most : 1) + f.reduce((s, o) => s + o.hp / o.most, 0)) / (this.marks.length + 1), text: f.length ? `With ${f.map((o) => o.name).join(" and ")}` : "" };
    }
    if (goal === "warlord" || goal === "elite") { const f = this.targets; return { k: f.length ? 1 - f.reduce((s, o) => s + o.hp / o.most, 0) / this.marks.length : 1, text: f.length ? f.map((o) => o.name).join(" and ") : "Down" }; }
    if (goal === "boss") return { k: 1 - this.g.world.boss.hp / this.g.world.boss.most, text: "" };
    return { k: 1 - this.left / this.all, text: `${this.left.toLocaleString("en")} left` };
  }
  get pins(): Pin[] {
    const { goal, g } = this, out: Pin[] = this.targets.map((f) => ({ x: f.p.x, z: f.p.z, ink: goal === "caravan" ? "#ffd257" : "#ff8a6a", art: goal === "caravan" ? "coin" : goal === "totems" ? "skull" : "crown" }));
    if (goal === "stand") out.push({ x: 0, z: 0, ink: "#ffe27a", art: "sun" });
    for (const f of g.horde.foes) if (f.type === "gilded" && f.hp > 0) out.push({ x: f.p.x, z: f.p.z, ink: "#ffd257", art: "coin" });
    for (const f of this.greats) out.push({ x: f.p.x, z: f.p.z, ink: "#ffb35c", art: "skull" });
    if (g.world.boss.there) out.push({ x: g.world.boss.at.x, z: g.world.boss.at.y, ink: "#ff8a6a", art: "crown" });
    for (const h of g.world.heroes) if (!h.alive) out.push({ x: h.p.x, z: h.p.z, ink: "#ff9ad0", art: "heart" });
    return out;
  }

  step(dt: number, live: boolean): void {
    if (this.phase === "idle" || !this.plan) return;
    if (!live) return;
    this.t += dt;
    const { g, plan } = this, { horde } = g, { goal } = plan;
    if (this.phase !== "on") return void (this.after += dt);
    if (g.host && !this.started) this.open();
    if (goal === "caravan") this.roll();
    if (goal === "stand") this.light(dt);
    this.twist(dt);
    if ((this.wards -= dt) <= 0) { this.wards = 4; for (const f of horde.foes) if (f.affix === "warding" && f.hp > 0 && f.state === "up") horde.shield(f, 9, 14); }
    if (!g.host || !this.started) return;
    this.direct(dt);
    if (this.over()) this.finish(true);
    else if (g.world.heroes.length && g.world.heroes.every((h) => !h.alive)) {
      if ((this.after += dt) > 1.5) { if (g.lives > 0) (this.after = 0), g.rally(); else this.finish(false); }
    } else this.after = 0;
  }

  private over(): boolean {
    const { goal } = this;
    if (this.t < 2) return false;
    if (goal === "rout") return this.left <= Math.max(3, this.all * 0.02) && !this.greats.length && !(this.great > 0 && this.t < 40);
    if (goal === "totems" || goal === "warlord" || goal === "elite") return !this.targets.length && !this.beastLeft;
    if (goal === "caravan") return !this.targets.length;
    if (goal === "stand") return this.fill >= 1;
    return !this.g.world.boss.there;
  }

  /** The great ones on the field. */
  get greats(): Foe[] { return this.g.horde.foes.filter((f) => f.great && f.hp > 0); }
  /** One of the great ones comes on, with its fellow if it has one. */
  loose(host = this.plan!.host): void {
    const { id, n } = GREATS[host], e = this.edge(), late = this.plan!.act * 7 + this.plan!.row, h = this.tough * (0.72 + 0.28 * this.players) * (1 + 0.02 * late);
    this.bring(id, n, e.x * 0.94, e.z * 0.94, e.yaw, { f: 2, h: Math.round(h * 100) / 100 });
  }
  /** Stones, arrows, bones or fire, where a hero is or is about to be. */
  private volley(dt: number): void {
    const { g, plan, rand } = this, depth = plan!.act * 7 + plan!.row;
    if ((this.salvo -= dt) > 0) return;
    const up = g.world.heroes.filter((h) => h.alive), h = up[Math.floor(rand() * up.length)];
    // Closer together the deeper in, the longer the fight and the more there are to send them at.
    this.salvo = (Math.max(2.4, 6.4 - depth * 0.25) * (this.goal === "boss" ? 1.9 : 1) * (1 - Math.min(0.25, this.t / 400)) * (0.8 + rand() * 0.4)) / (0.68 + 0.32 * up.length) / (1 + 0.06 * plan!.threat);
    if (!h) return;
    const lead = rand() < 0.5 ? 0.9 : 0, x = Math.round((h.p.x + h.going.x * lead) * 10) / 10, z = Math.round((h.p.z + h.going.y * lead) * 10) / 10;
    const level = Math.min(3, Math.floor((depth + (rand() - 0.3) * 5 + plan!.threat) / 5.5)), host = plan!.act > 0 && rand() < 0.2 ? Math.floor(rand() * 4) : plan!.host, s: [number, number, number, number, number] = [host, x, z, Math.floor(rand() * 1e6), Math.max(0, level)];
    g.barrage.send(s);
    g.tell(["v", s]);
  }

  private direct(dt: number): void {
    this.volley(dt);
    if (this.great > 0 && (this.stride -= dt) <= 0) {
      const now = this.greats.length, late = this.plan!.act;
      if (now > (late > 1 ? 2 : 0)) this.stride = 3;
      else { this.great--; this.stride = 21 - late * 4; this.loose(late > 0 && this.rand() < 0.3 ? Math.floor(this.rand() * 4) : undefined); }
    }
    const { g, goal } = this, { horde } = g, standing = horde.standing;
    if (this.gilded > 0 && (this.gilded -= dt) <= 0) { const e = this.edge(); this.bring("gilded", 1, e.x * 0.86, e.z * 0.86, e.yaw); if (this.plan!.twist === "gilded" && this.t < 45) this.gilded = 9; }
    if (goal === "totems" && (this.calls -= dt) <= 0) {
      this.calls = 6.5;
      for (const f of this.targets) if (horde.standing < this.crowd * 1.5) this.call({ [this.ranks.crowd[0][0]]: 12 }, f.p.x, f.p.z, "ring");
    }
    if ((this.lull -= dt) > 0 || this.pool <= 0) return;
    const want = this.crowd * (goal === "stand" ? 0.7 + this.fill * 0.6 : 1);
    if (standing > want * (this.pool === Infinity ? 0.7 : 0.66)) return;
    this.lull = this.pool === Infinity ? 4.5 : 1.3;
    // When only a few are left to come they all come.
    this.send(this.pool - (want - standing) < 40 ? this.pool : Math.min(want - standing, 170));
  }

  /** Wagons keep to the road. */
  private roll(): void {
    this.marks.forEach((id, i) => {
      const f = this.g.horde.find(id);
      if (!f || f.hp <= 0) return;
      const far = this.t * PACE - i * 9;
      f.p.set(this.path.x + this.path.dx * far, 0, this.path.z + this.path.dz * far);
      f.yaw = Math.atan2(this.path.dx, this.path.dz);
      f.q.set(0, Math.sin(f.yaw / 2), 0, Math.cos(f.yaw / 2));
      if (far > FIELD * 2 + 7) f.gone = true, (f.hp = 0);
    });
  }
  private light(dt: number): void {
    const { g } = this, { cards, rand, stage } = g.world, inside = g.world.heroes.filter((h) => h.alive && Math.hypot(h.p.x, h.p.z) < BEACON + 0.4).length, { clock } = stage.motion;
    this.fill = Math.max(0, Math.min(1, this.fill + dt * (inside ? (0.75 + 0.25 * inside) / 38 : -0.003)));
    g.glow.w = this.fill;
    const high = 1.6 + this.fill * 9;
    cards.show(ORB, 0, high, 0, 0.8 + this.fill * 1.5 + 0.1 * Math.sin(clock * 6), 0, 0.4, GLOW);
    if (rand() < dt * (8 + this.fill * 30)) { const a = rand() * 6.283, r = 1 + rand() * 6; cards.add(SPARK, Math.sin(a) * r, 0.2, Math.cos(a) * r, -Math.sin(a) * r * 0.7, high * 0.8, -Math.cos(a) * r * 0.7, 0.22, 1.1, { tint: GLOW }); }
  }
  private twist(dt: number): void {
    const { g, plan } = this, { horde, danger, world } = g;
    if (plan!.twist === "rain") {
      const { cards, rand } = world, { look } = g.stage;
      for (let i = 0; i < 5; i++) { const x = look.x + (rand() - 0.5) * 76, z = look.z + (rand() - 0.5) * 76; cards.add(SPARK, x, 14 + rand() * 8, z, -3, -46, 1, 0.14, 0.42, { tint: [0.6, 0.8, 1.1] }); }
      if (Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2)) for (const f of horde.foes) if (f.hp > 0 && !f.coat && f.burn <= 0 && !f.kind.thing && f.poise !== Infinity && f.seed * 4 < 1 + (this.t % 4)) f.coat = "wet", (f.coated = 5), (f.primer = "rain"), (f.primed = -1);
    }
    if (plan!.twist !== "storm" || (this.bolts -= dt) > 0) return;
    this.bolts = 1.5;
    const m = this.middle(), { rand } = world, near = horde.foes.filter((f) => f.hp > 0 && Math.hypot(f.p.x - m.x, f.p.z - m.z) < 26), f = near[Math.floor(rand() * near.length)], x = f ? f.p.x : m.x + (rand() - 0.5) * 30, z = f ? f.p.z : m.z + (rand() - 0.5) * 30;
    danger.add({ shape: "disc", x, z, r: 3.6, time: 1.1, harm: 22 * horde.harm, land: () => {
      for (let i = 0; i < 2; i++) world.arcs.add({ x: x + (rand() - 0.5) * 8, y: 42, z }, { x, y: 0, z }, 1.2 - i * 0.4, 1.3, 0.13);
      for (const o of horde.within(x, z, 4.4, 3)) { if (!o.big) horde.toss(o, (o.p.x - x) * 3, 10 + rand() * 6, (o.p.z - z) * 3); if (o.hp > 0 && !o.coat && o.poise !== Infinity) (o.coat = "volt"), (o.coated = 6), (o.primer = "storm"), (o.primed = -1); }
      world.pools.splash("burnt", x, z, 2, 5);
      world.shake(0.35);
      world.sound("thunder", x, z, 0.8);
    } });
  }

  /** Won, or lost. The host says so. */
  finish(won: boolean): void {
    if (this.phase !== "on") return;
    this.phase = won ? "won" : "lost";
    this.after = 0;
    if (this.g.host) this.g.tell(["w", won ? 1 : 0]);
    if (won) {
      const f = this.g.world.heroes.find((h) => h.alive) ?? this.g.world.heroes[0], at = this.goal === "stand" ? { x: 0, z: 0 } : this.g.last ?? { x: f?.p.x ?? 0, z: f?.p.z ?? 0 };
      if (this.goal === "stand") this.burn();
      this.g.sweep(at.x, at.z);
    }
    this.ended(won);
  }
  private burn(): void {
    const { arcs, cards, sound, shake, ring } = this.g.world;
    for (let i = 0; i < 3; i++) arcs.add({ x: 0, y: 0, z: 0 }, { x: 0, y: 48, z: 0 }, 5 - i * 1.5, 0, 0.6 + i * 0.2, i ? [1, 1, 1] : GLOW);
    cards.burst(FLAME, 0, 2, 0, 80, 34, 1.6, 0.9, { grow: 1, drag: 3, tint: GLOW }, 2);
    sound("judge", 0, 0, 1.4);
    shake(1);
    ring(0, 0, 8);
    this.g.glow.z = 0;
  }
  /** One of the marked ones is down. */
  slain(f: Foe): void {
    if (this.marks.includes(f.id)) this.got++;
    if (f.affix === "splitting" && this.g.host && this.phase === "on") this.call({ [this.ranks.crowd[0][0]]: 16 }, f.p.x, f.p.z, "ring");
  }
}
