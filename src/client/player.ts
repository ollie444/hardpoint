// Plays a resolved round as a short action sequence. The server's event log is turned into timed beats; each
// beat animates the scene and fires the game-feel hooks (hit-stop, shake, impact frames, slams, sound).

import { type GameEvent, type Hex, type Hit, type Resolution, step, dirIndex, ring, key, isRecal, CARDS } from "../engine";
import type { Seat } from "../net/protocol";
import { PILOT_COLORS } from "../net/protocol";
import type { Scene, MechVis, Transient } from "./scene";
import { flipFor, mechSprite, visLook } from "./scene";
import { Juice } from "./juice";
import { PRIORITY, type CallKind } from "./commentary";
import { sfx, setSilent } from "./audio";
import { drawText } from "./gfx/font";
import { MECH_OX, MECH_OY, DECK, HAZARD } from "./gfx/sprites";
import { toCss } from "./gfx/pix";

interface Beat {
  dur: number;
  start?(): void;
  update?(k: number, dt: number): void;
  end?(): void;
}

const ease = {
  outCubic: (k: number) => 1 - Math.pow(1 - k, 3),
  outBack: (k: number) => 1 + 2.2 * Math.pow(k - 1, 3) + 1.2 * Math.pow(k - 1, 2),
  inQuad: (k: number) => k * k,
};

const DEBRIS = [toCss(DECK[3]), toCss(DECK[2]), toCss(DECK[1])];
const HAZ = [toCss(HAZARD[3]), toCss(HAZARD[2]), toCss(HAZARD[1])];

export class ResolutionPlayer {
  private beats: Beat[] = [];
  private i = -1;
  private t = 0;
  done = false;
  /** While true, the reveal telegraphs for every pilot are on screen. */
  reveal = false;
  /** The slot whose orders are shown dimmed while it plays, or null. */
  slot: number | null = null;
  /** Crowd excitement 0..1, for the broadcast overlay. */
  hype = 0;
  banner: { text: string; color: string; t: number } | null = null;
  /** Each pilot's hype points as the replay has counted them so far. */
  points = new Map<string, number>();
  /** Elimination order, so the results screen can rank pilots. */
  eliminated: string[] = [];
  /** The first beat of each event, by its index in the event log (for replaying one moment). */
  eventBeat: number[] = [];
  /** After a seek: the beat we stopped at hasn't started yet. */
  private pending = false;

  constructor(
    public res: Resolution & { seq: number },
    private scene: Scene,
    public juice: Juice,
    private seats: Seat[],
  ) {
    for (const m of res.before.mechs) this.points.set(m.id, m.hype?.points ?? 0);
    this.build(res.events);
  }

  /** The announcer comments as it plays (not on a rewatch or an action replay: he's seen it). */
  talk = true;

  private say(kind: CallKind, who?: string, by?: string): void {
    if (this.talk) this.juice.say(kind, { name: who ? this.name(who) : undefined, other: by ? this.name(by) : undefined });
  }

  private seat(id: string): Seat | undefined {
    return this.seats.find((s) => s.id === id);
  }
  private color(id: string): string {
    const s = this.seat(id);
    return s ? PILOT_COLORS[s.color] : "#ffffff";
  }
  private name(id: string): string {
    return this.seat(id)?.name ?? "PILOT";
  }
  private mech(id: string): MechVis | undefined {
    return this.scene.mechs.get(id);
  }
  private feet(h: Hex) {
    return this.scene.feet(h);
  }

  update(dt: number): void {
    if (this.done) return;
    if (this.banner) {
      this.banner.t += dt;
      if (this.banner.t > 1.4) this.banner = null;
    }
    if (this.i < 0) this.next();
    if (this.pending && !this.done) {
      this.pending = false;
      this.beats[this.i].start?.();
    }
    while (!this.done) {
      const b = this.beats[this.i];
      this.t += dt;
      const k = Math.min(1, this.t / b.dur);
      b.update?.(k, dt);
      if (this.t < b.dur) break;
      dt = this.t - b.dur;
      b.end?.();
      this.next();
      if (dt <= 0) break;
    }
  }

  private next(): void {
    this.i++;
    this.t = 0;
    if (this.i >= this.beats.length) {
      this.done = true;
      this.reveal = false;
      this.slot = null;
      return;
    }
    this.beats[this.i].start?.();
  }

  /** The beat playing now. */
  get beat(): number {
    return this.i;
  }

  /** The number of beats, for a moment that runs to the end. */
  get length(): number {
    return this.beats.length;
  }

  /**
   * Fast-forward to the start of beat `b`, silently and with no screen effects, so the board is exactly as it was
   * at that moment. Every beat on the way runs as it would live (mechs walk, plates drop), only unseen.
   */
  seek(b: number): void {
    const juice = this.juice;
    this.juice = new Juice();
    setSilent(true);
    try {
      if (this.i < 0) this.next();
      while (!this.done && this.i < b) {
        const beat = this.beats[this.i];
        while (this.t < beat.dur) {
          const dt = Math.min(1 / 30, beat.dur - this.t);
          this.t += dt;
          beat.update?.(Math.min(1, this.t / beat.dur), dt);
        }
        beat.end?.();
        if (this.i + 1 >= b) {
          // stop on the threshold: the moment's own beat starts live, on the next update
          this.i++;
          this.t = 0;
          if (this.i >= this.beats.length) this.skip();
          else this.pending = true;
        } else this.next();
      }
    } finally {
      setSilent(false);
      this.juice = juice;
      this.banner = null;
    }
  }

  /** Jump to the end: used when a replay is still playing as the next state arrives, or on skip. */
  skip(): void {
    this.done = true;
    this.reveal = false;
    this.slot = null;
  }

  private setBanner(text: string, color = "#ffffff"): void {
    this.banner = { text, color, t: 0 };
  }

  // ------------------------------------------------------------------------------------------- beats

  private build(events: GameEvent[]): void {
    this.beats.push({
      dur: 1.6,
      start: () => {
        this.reveal = true;
        sfx.reveal();
        this.juice.slam("REVEAL", "#ffffff", 0.8, undefined, 2);
        // a RECALIBRATE: both slots, so it shows at the reveal; its work comes at the end of the round
        let i = 0;
        for (const [id, plan] of Object.entries(this.res.plans)) {
          const m = this.mech(id);
          if (!isRecal(plan[0]) || !m) continue;
          m.status.recal = 1;
          this.scene.particles.ring(m.x, m.y - 10, "#9fd8ff", 70, 0.3, 2);
          this.label(m.x, m.y - 46 - (i++ % 2) * 9, "RECALIBRATING", "#9fd8ff");
        }
      },
      end: () => (this.reveal = false),
    });
    const ends = events.some((e) => e.t === "end");
    events.forEach((e, idx) => {
      this.eventBeat[idx] = this.beats.length;
      const lastElim = ends && e.t === "elim" && !events.slice(idx + 1).some((x) => x.t === "elim");
      switch (e.t) {
        case "slot":
          this.beats.push({
            dur: 0.5,
            start: () => {
              this.slot = e.slot;
              this.setBanner(`SLOT ${e.slot + 1}`);
              for (const m of this.scene.mechs.values()) m.shield = 0;
            },
          });
          break;
        case "guard":
          this.guardBeat(e);
          break;
        case "status":
          this.statusBeat(e);
          break;
        case "place":
          this.beats.push({
            dur: 0.35,
            start: () => {
              sfx.clank();
              for (const o of e.objects) {
                const owner = this.mech(o.owner);
                this.scene.objects.set(key(o.at), { at: o.at, kind: o.kind, owner: o.owner, color: owner?.color ?? "#ffffff", age: 0, fall: -1 });
                const p = this.feet(o.at);
                this.scene.particles.ring(p.x, p.y, owner?.color ?? "#ffffff", 60, 0.25, 2);
              }
            },
          });
          break;
        case "mine":
          this.beats.push({
            dur: 0.5,
            start: () => {
              this.scene.objects.delete(key(e.at));
              const p = this.feet(e.at);
              this.scene.fx.spawn("smallExplosion", { x: p.x, y: p.y, size: 0.5 });
              this.scene.particles.debris(p.x, p.y, 10, DEBRIS);
              sfx.explosion();
              this.juice.shake(0.4);
              this.juice.hitstop(0.06);
              const m = this.mech(e.id);
              if (m) {
                m.hp = e.hp;
                m.flash = 1.2;
                this.scene.setPose(e.id, "hit", 0.4);
                this.damageNumber(m.x, m.y - 30, e.amount, false);
              }
              this.label(p.x, p.y - 20, "MINE!", "#ff8a6a");
              this.say("mine", e.id);
            },
          });
          break;
        case "terrain":
          this.beats.push({
            dur: e.broken ? 0.5 : 0.25,
            start: () => {
              const t = this.scene.terrain.get(key(e.at));
              const p = this.feet(e.at);
              if (t) {
                t.hp = e.hp;
                t.flash = 1;
              }
              this.scene.particles.debris(p.x, p.y - 12, e.broken ? 16 : 5, ["#d8c8a8", "#8a7a64", "#4a4038"], undefined, 80);
              if (e.broken) {
                this.scene.terrain.delete(key(e.at));
                this.scene.particles.smoke(p.x, p.y - 8, 6, "#4a4458", 20);
                this.label(p.x, p.y - 30, "PILLAR DOWN", "#d8c8a8");
                this.say("pillar");
                sfx.explosion();
                this.juice.shake(0.35);
              } else sfx.clank();
            },
          });
          break;
        case "brace":
          this.beats.push({
            dur: 0.35,
            start: () => {
              sfx.clank();
              for (const id of e.ids) {
                const m = this.mech(id);
                if (m) m.shield = 1.6;
                this.scene.setPose(id, "brace", 3);
              }
            },
          });
          break;
        case "move":
          this.moveBeat(e);
          break;
        case "bump":
          this.beats.push({ dur: 0, start: () => this.say("bump") });
          this.bumpBeat(e);
          break;
        case "strikes":
          this.strikeBeat(e);
          break;
        case "hits":
          this.hitBeat(e);
          break;
        case "push":
          this.pushBeat(e);
          break;
        case "hype": {
          const read = e.awards.find((a) => a.kind === "read");
          if (read) this.beats.push({ dur: 0, start: () => this.say("read", read.on, read.id) });
          this.hypeBeat(e);
          break;
        }
        case "elim":
          this.elimBeat(e, lastElim);
          break;
        case "cull":
          if (!e.fell.length) this.beats.push({ dur: 0, start: () => this.say("cull") });
          this.cullBeat(e);
          break;
        case "draw": {
          const recal = e.draws.find((d) => d.kind === "pass");
          if (recal) this.beats.push({ dur: 0, start: () => this.say("recal", recal.id) });
          this.drawBeat(e);
          break;
        }
        case "flag":
          this.beats.push({
            dur: 0.9,
            start: () => {
              sfx.alarm();
              const half = e.tiles.length < ring(e.ring).length;
              this.setBanner(half ? `CULL WARNING: HALF OF RING ${e.ring}` : `CULL WARNING: RING ${e.ring}`, toCss(HAZARD[4]));
              this.say("flag");
              for (const h of e.tiles) {
                const t = this.scene.tiles.get(`${h.q},${h.r}`);
                if (t && t.state !== "gone") {
                  t.state = "flagged";
                  t.flash = 1;
                }
              }
            },
          });
          break;
        case "end":
          this.beats.push({
            dur: 2.6,
            start: () => {
              this.slot = null;
              sfx.win();
              this.juice.punch(this.juice.focusX, this.juice.focusY, 1);
              if (e.draw) this.say("draw");
              else if (e.winner) this.say(e.decision ? "decision" : "win", e.winner);
              if (e.draw) this.juice.slam(e.decision ? "DRAW" : "DOUBLE KO", "#ffffff", 2.4, e.decision ? "TIED ON STRUCTURE" : undefined);
              else if (e.winner) {
                const m = this.mech(e.winner);
                this.juice.slam(this.name(e.winner), this.color(e.winner), 2.4, e.decision ? "WINS ON STRUCTURE" : "WINS");
                if (m) for (let k = 0; k < 4; k++) this.scene.particles.sparks(m.x, m.y - 14, 10, this.color(e.winner), 140, -Math.PI / 2, 2.2);
              }
              this.hype = 1;
              sfx.crowd(1);
            },
          });
          break;
      }
    });
    this.beats.push({ dur: 0.4 });
  }

  private moveBeat(e: Extract<GameEvent, { t: "move" }>): void {
    const tele = new Set(e.teleports ?? []);
    if (tele.size) {
      // blink out, blink in
      const jumps = e.moves.filter((mv) => tele.has(mv.id));
      this.beats.push({
        dur: 0.4,
        start: () => {
          sfx.dash();
          for (const mv of jumps) {
            const m = this.mech(mv.id);
            if (!m) continue;
            m.flip = flipFor(dirOf(mv.from, mv.to), m.flip);
            this.scene.particles.ring(m.x, m.y - 10, m.color, 70, 0.25, 3);
            this.scene.particles.sparks(m.x, m.y - 14, 10, m.color, 90);
          }
        },
        update: (k) => {
          for (const mv of jumps) {
            const m = this.mech(mv.id);
            if (!m) continue;
            if (k < 0.45) m.alpha = 1 - k / 0.45;
            else {
              if (m.alpha < 0.05 && k < 0.6) {
                this.place(mv.id, mv.to);
                this.scene.particles.ring(m.x, m.y - 10, m.color, 70, 0.25, 3);
              }
              m.alpha = Math.min(1, (k - 0.45) / 0.4);
            }
          }
        },
        end: () => {
          for (const mv of jumps) {
            this.place(mv.id, mv.to);
            const m = this.mech(mv.id);
            if (m) m.alpha = 1;
          }
        },
      });
      const rest = e.moves.filter((mv) => !tele.has(mv.id));
      if (!rest.length && !e.blocked.length) return;
      e = { ...e, moves: rest, teleports: [] };
    }
    const ghostEvery = 0.035;
    let ghostT = 0;
    this.beats.push({
      dur: 0.22,
      start: () => {
        if (e.moves.length || e.blocked.length) sfx.dash();
        for (const mv of [...e.moves, ...e.blocked.map((b) => ({ id: b.id, from: b.from, to: b.toward }))]) {
          const m = this.mech(mv.id);
          if (!m) continue;
          const dir = dirOf(mv.from, mv.to);
          m.flip = flipFor(dir, m.flip);
          m.pose = "dash";
          m.poseHold = 0.5;
        }
      },
      update: (k, dt) => {
        ghostT += dt;
        const spawnGhost = ghostT > ghostEvery;
        if (spawnGhost) ghostT = 0;
        const go = (id: string, from: Hex, to: Hex, kk: number) => {
          const m = this.mech(id);
          if (!m) return;
          const A = this.feet(from), B = this.feet(to);
          m.x = A.x + (B.x - A.x) * kk;
          m.y = A.y + (B.y - A.y) * kk;
          m.z = Math.sin(Math.min(1, kk) * Math.PI) * 3;
          // thruster wash behind the mech
          const back = m.flip ? 1 : -1;
          this.scene.particles.flame(m.x + back * 9, m.y - 12 - m.z, back * 60, 10, m.color);
          if (spawnGhost) {
            const set = mechSprite(m.colorIndex, "dash", visLook(m));
            this.scene.particles.ghost(m.flip ? set.wf : set.wn, m.x, m.y - m.z, m.flip ? set.buf.w - MECH_OX : MECH_OX, MECH_OY, 0.18);
          }
        };
        for (const mv of e.moves) go(mv.id, mv.from, mv.to, ease.outCubic(k));
        // blocked: lunge most of the way, then bounce back
        for (const b of e.blocked) go(b.id, b.from, b.toward, k < 0.5 ? ease.outCubic(k * 2) * 0.45 : 0.45 * (1 - ease.outCubic((k - 0.5) * 2)));
      },
      end: () => {
        for (const mv of e.moves) this.place(mv.id, mv.to);
        for (const b of e.blocked) this.place(b.id, b.from);
      },
    });
  }

  private place(id: string, h: Hex): void {
    const m = this.mech(id);
    if (!m) return;
    const p = this.feet(h);
    m.x = p.x;
    m.y = p.y;
    m.z = 0;
  }

  private damageNumber(x: number, y: number, amount: number, braced: boolean): void {
    let t = 0;
    const text = braced && amount === 0 ? "BLOCK" : `-${amount}`;
    const color = braced && amount === 0 ? "#9fe8ff" : amount >= 2 ? "#ffd23d" : "#ffffff";
    const tr: Transient = {
      update: (dt) => (t += dt) < 1.0,
      draw: (ctx) => {
        const rise = ease.outBack(Math.min(1, t / 0.25)) * 16 + t * 6;
        const s = t < 0.08 ? 3 : 2;
        if (t > 0.8 && Math.floor(t * 30) % 2) return;
        drawText(ctx, text, x, y - rise, color, { scale: s, align: "center", outline: "#07060d" });
      },
    };
    this.scene.transients.push(tr);
  }

  /** A floating word over the board: MISS, JAMMED, +1 and the like. */
  private label(x: number, y: number, text: string, color: string): void {
    let t = 0;
    this.scene.transients.push({
      update: (dt) => (t += dt) < 1.1,
      draw: (ctx) => {
        if (t > 0.9 && Math.floor(t * 30) % 2) return;
        drawText(ctx, text, x, y - ease.outCubic(Math.min(1, t / 0.3)) * 10 - t * 4, color, { font: "mini", align: "center", outline: "#07060d" });
      },
    });
  }

  /** End-of-round draws: hand counts update. A RECALIBRATE pays out here: the repair, and the cards it swapped. */
  private drawBeat(e: Extract<GameEvent, { t: "draw" }>): void {
    const recals = e.draws.filter((d) => d.kind === "pass");
    const refills = e.draws.filter((d) => d.kind === "clean");
    this.beats.push({
      dur: recals.length ? 0.9 : refills.length ? 0.5 : 0.05,
      start: () => {
        for (const d of e.draws) {
          const m = this.mech(d.id);
          if (!m) continue;
          m.status.cards = d.hand;
          // an empty hand drawn back up to full
          if (d.kind === "clean") this.label(m.x, m.y - 37, `REFILL +${d.n}`, "#9fd8ff");
          if (d.kind !== "pass") continue;
          if (d.hp !== undefined) m.hp = d.hp;
          m.status.recal = 1;
          this.scene.particles.ring(m.x, m.y - 10, "#9fd8ff", 70, 0.3, 2);
          if (d.repaired) this.label(m.x, m.y - 46, `+${d.repaired} REPAIR`, "#8affc4");
          this.label(m.x, m.y - 37, `${d.tossed?.length ? `-${d.tossed.length} ` : ""}+${d.n} CARDS`, "#9fd8ff");
        }
        if (recals.length) sfx.reload();
      },
    });
  }

  private guardBeat(e: Extract<GameEvent, { t: "guard" }>): void {
    this.beats.push({
      dur: 0.45,
      start: () => {
        sfx.clank();
        for (const g of e.guards) {
          const m = this.mech(g.id);
          if (!m) continue;
          if (g.dir !== undefined) m.flip = flipFor(g.dir, m.flip);
          const y = m.y - 36;
          switch (g.kind) {
            case "brace":
            case "guard":
            case "shield":
              m.shield = g.kind === "guard" ? 1.1 : 1.6;
              this.scene.setPose(g.id, "brace", g.kind === "guard" ? 2 : 3);
              if (g.kind === "shield") this.label(m.x, y, "SHIELD WALL", "#b9c8d8");
              if (g.kind === "guard") this.label(m.x, y, "GUARD", "#b9c8d8");
              break;
            case "plating":
              m.shield = 1.2;
              m.status.plating += g.amount ?? 1;
              this.scene.setPose(g.id, "brace", 1);
              this.label(m.x, y, `+${g.amount ?? 1} PLATING`, "#9fe8ff");
              break;
            case "anchor":
              m.status.anchored = true;
              this.scene.setPose(g.id, "brace", 1.5);
              this.scene.particles.debris(m.x, m.y, 6, DEBRIS);
              this.label(m.x, y, "ANCHORED", "#b9c8d8");
              break;
            case "dodge":
              m.jitter = 0.4;
              this.label(m.x, y, "DODGE", "#8fdcff");
              break;
            case "restore":
              if (g.hp !== undefined) m.hp = g.hp;
              this.scene.particles.sparks(m.x, m.y - 14, 12, "#5bff8a", 70, -Math.PI / 2, 1.6);
              this.label(m.x, y, g.amount ? `+${g.amount}` : "CAPPED", "#5bff8a");
              break;
            case "steady":
              this.label(m.x, y, "STEADY", C_DIM);
              break;
            case "parry":
              m.shield = 1.2;
              this.scene.setPose(g.id, "brace", 1.5);
              this.label(m.x, y, "PARRY", "#ff8a7a");
              break;
            case "stance":
              m.status.anchored = true;
              this.scene.setPose(g.id, "brace", 2);
              this.label(m.x, y, "IRON STANCE", "#ff8a7a");
              break;
          }
        }
      },
    });
  }

  private statusBeat(e: Extract<GameEvent, { t: "status" }>): void {
    const words: Record<string, [string, string]> = {
      jam: ["JAMMED", "#ffd23d"],
      jammed: ["JAMMED!", "#ffd23d"],
      mark: ["MARKED", "#ff3b30"],
      cancel: ["CANCELLED", "#ff8a6a"],
      malfunction: ["MALFUNCTION", "#ff8a6a"],
      martyr: ["SAVED", "#ffffff"],
      restore: ["+1", "#5bff8a"],
      charge: ["CHARGING", "#ffffff"],
      pin: ["PINNED", "#d9c2ff"],
      pinned: ["PINNED!", "#d9c2ff"],
      ward: ["SHRUGGED OFF", "#8affc4"],
    };
    this.beats.push({
      dur: 0.45,
      start: () => {
        e.notes.forEach((n, i) => {
          const m = this.mech(n.id);
          if (!m) return;
          const [word, color] = words[n.kind] ?? [n.kind.toUpperCase(), "#ffffff"];
          const card = n.card && (n.kind === "charge" || n.kind === "cancel" || n.kind === "malfunction") ? ` ${CARDS[n.card]?.name ?? ""}` : "";
          const text = n.kind === "restore" ? `+${n.amount ?? 1}` : word + card;
          this.label(m.x, m.y - 38 - (i % 2) * 8, text, color);
          if (n.hp !== undefined) m.hp = n.hp;
          if (n.kind === "jam") m.status.jammed = true;
          if (n.kind === "jammed") m.status.jammed = false;
          if (n.kind === "mark") m.status.marked = true;
          if (n.kind === "pin") m.status.pinned = true;
          if (n.kind === "pinned") m.status.pinned = false;
          if (n.kind === "charge") m.status.charge = n.card ?? null;
          if (n.kind === "cancel") m.status.charge = null;
          if (n.kind === "jam" || n.kind === "malfunction" || n.kind === "jammed" || n.kind === "pinned") {
            m.jitter = 0.3;
            this.scene.particles.sparks(m.x, m.y - 16, 8, "#ffd23d", 60);
          }
        });
        if (e.notes.some((n) => n.kind === "jam" || n.kind === "malfunction")) sfx.bump();
        else if (e.notes.some((n) => n.kind === "charge")) sfx.windup();
      },
    });
  }

  private bumpBeat(e: Extract<GameEvent, { t: "bump" }>): void {
    this.beats.push({
      dur: 0.4,
      start: () => {
        sfx.bump();
        this.juice.hitstop(0.07);
        this.juice.shake(0.35);
        for (const b of e.bumps) {
          // impact at the meeting point of the mechs involved
          const ms = b.ids.map((id) => this.mech(id)).filter((m): m is MechVis => !!m);
          const at = this.feet(b.at);
          const x = ms.length > 1 ? ms.reduce((s, m) => s + m.x, 0) / ms.length : (ms[0].x + at.x) / 2;
          const y = ms.length > 1 ? ms.reduce((s, m) => s + m.y, 0) / ms.length : (ms[0].y + at.y) / 2;
          this.scene.fx.spawn("bluntHit", { x: Math.round(x), y: Math.round(y), height: 10 });
          this.scene.particles.sparks(x, y - 10, 12, "#ffd23d", 110);
          this.scene.particles.ring(x, y, "#ffffff", 90, 0.25, 3);
        }
        for (const d of e.damage) {
          const m = this.mech(d.id);
          if (!m) continue;
          m.hp = d.hp;
          m.flash = 1;
          m.jitter = 0.2;
          if (d.amount > 0 || d.braced) this.damageNumber(m.x, m.y - 30, d.amount, d.braced);
          if (m.pose !== "brace") this.scene.setPose(d.id, "hit", 0.35);
        }
        this.hype = Math.min(1, this.hype + 0.1);
      },
    });
  }

  private strikeBeat(e: Extract<GameEvent, { t: "strikes" }>): void {
    const LAND = 0.55;
    const fired = new Set<string>();
    let landed = false;
    const melee = (fx: string) => fx === "slash" || fx === "throw" || fx === "ram";
    this.beats.push({
      dur: 0.66,
      start: () => {
        for (const s of e.strikes) {
          const m = this.mech(s.id);
          if (!m) continue;
          m.flip = flipFor(s.dir, m.flip);
          if (m.status.charge === s.move) m.status.charge = null;
          this.scene.setPose(s.id, melee(s.fx) ? "windup" : "fire", 0.8);
          // name the card over the attacker, so it's clear which action each attack went in
          const name = CARDS[s.move]?.name;
          if (name) this.label(m.x, m.y - 46, name, m.color);
        }
        if (e.strikes.some((s) => melee(s.fx))) sfx.windup();
      },
      update: (k) => {
        const t = k * 0.66;
        e.strikes.forEach((s, i) => {
          const m = this.mech(s.id);
          const id = `${s.id}:${i}`;
          if (!m || fired.has(id)) return;
          if (s.fx === "shell" && t >= 0.06) {
            fired.add(id);
            sfx.launch();
            // one shell per plate for volleys (Missile, Salvo, Mortar); one big one for a blast (Cluster, Siege)
            const spread = CARDS[s.move]?.aim[0].type === "tiles";
            for (const tg of spread ? s.tiles : [s.target]) this.missile(m, tg, LAND - 0.06);
          } else if (melee(s.fx) && t >= LAND - 0.17) {
            fired.add(id);
            this.scene.setPose(s.id, "strike", 0.5);
            sfx.swipe();
            this.swipeArc(m, s.dir, s.move === "cleave" ? 1.9 : s.move === "haymaker" || s.move === "allin" ? 0.8 : 1.25);
          } else if ((s.fx === "beam" || s.fx === "zap") && t >= LAND - 0.12) {
            fired.add(id);
            sfx.launch();
            if (s.fx === "zap") for (const tg of s.tiles.length ? s.tiles : [s.target]) this.beam(m, tg, "#ffd23d", true);
            else this.beam(m, s.tiles.length ? s.tiles[s.tiles.length - 1] : s.target, m.color, false);
          } else if (s.fx === "pulse" && t >= LAND - 0.2) {
            fired.add(id);
            const c = s.move === "singularity" ? this.feet(s.target) : { x: m.x, y: m.y };
            sfx.rumble();
            for (let r = 0; r < 3; r++) this.scene.particles.ring(c.x, c.y, r ? m.color : "#ffffff", 70 + r * 40, 0.35, 3);
            this.juice.shake(0.25);
            if (s.move === "selfdestruct") {
              // the whole mech goes up
              this.scene.fx.spawn("plasmaExplosion", { x: c.x, y: c.y - 8, size: 1 });
              this.scene.particles.ring(c.x, c.y, "#ffc23d", 160, 0.45, 6);
              this.scene.particles.debris(c.x, c.y - 8, 14, DEBRIS);
              this.scene.particles.sparks(c.x, c.y - 10, 24, "#ffd23d", 160);
              sfx.explosion(true);
              this.juice.shake(0.7);
              this.juice.punch(c.x, c.y, 1);
            }
          }
        });
        if (!landed && t >= LAND) {
          landed = true;
          for (const s of e.strikes) {
            if (s.fx !== "shell") continue;
            for (const tg of s.tiles.length ? s.tiles : [s.target]) {
              const p = this.feet(tg);
              const big = s.move === "siege" && tg.q === s.target.q && tg.r === s.target.r;
              this.scene.fx.spawn("smallExplosion", { x: p.x, y: p.y, size: big ? 0.8 : s.tiles.length > 2 ? 0.3 : 0.42 });
              this.scene.particles.ring(p.x, p.y, "#ffc23d", 120, 0.3, 4);
              this.scene.particles.debris(p.x, p.y, 6, DEBRIS);
              const tile = this.scene.tiles.get(`${tg.q},${tg.r}`);
              if (tile) tile.flash = 0.9;
            }
            sfx.explosion(s.move === "siege");
            this.juice.shake(s.move === "siege" ? 0.6 : 0.3);
          }
        }
      },
    });
  }

  /** A beam (Railshot, Harpoon) or a crackle of static (Jam, Disrupt, Spot, placements). */
  private beam(m: MechVis, target: Hex, color: string, zap: boolean): void {
    const B = this.feet(target);
    const sx = m.x + (m.flip ? -8 : 8), sy = m.y - 16;
    let t = 0;
    const D = zap ? 0.25 : 0.3;
    this.scene.transients.push({
      update: (dt) => (t += dt) < D,
      draw: (ctx) => {
        const fade = 1 - t / D;
        const n = Math.max(4, Math.round(Math.hypot(B.x - sx, B.y - 6 - sy) / 2));
        for (let i = 0; i <= n; i++) {
          const k = i / n;
          let x = sx + (B.x - sx) * k, y = sy + (B.y - 6 - sy) * k;
          if (zap) {
            x += (Math.random() - 0.5) * 4;
            y += (Math.random() - 0.5) * 4;
          }
          ctx.globalAlpha = fade;
          ctx.fillStyle = i % 3 ? color : "#ffffff";
          ctx.fillRect(Math.round(x), Math.round(y), zap ? 1 : 2, zap ? 1 : 2);
          if (!zap) {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(Math.round(x), Math.round(y), 1, 1);
          }
        }
        ctx.globalAlpha = 1;
      },
    });
    this.scene.particles.sparks(B.x, B.y - 6, 8, color, 90);
    if (!zap) this.juice.shake(0.2);
  }

  private missile(m: MechVis, target: Hex, flight: number): void {
    const sx = m.x + (m.flip ? 6 : -6), sy = m.y - 24;
    const B = this.feet(target);
    let t = 0;
    const scene = this.scene;
    const color = m.color;
    const pos = (k: number) => ({ x: sx + (B.x - sx) * k, y: sy + (B.y - 2 - sy) * k - Math.sin(k * Math.PI) * 30 });
    scene.particles.smoke(sx, sy, 4, "#4a4458", 20);
    const tr: Transient = {
      update: (dt) => {
        t += dt;
        const k = Math.min(1, t / flight);
        const p = pos(k), q = pos(Math.max(0, k - 0.05));
        scene.particles.flame(p.x - (p.x - q.x) * 0.5, p.y - (p.y - q.y) * 0.5, (q.x - p.x) * 8, (q.y - p.y) * 8, color);
        if (Math.random() < 0.6) scene.particles.smoke(q.x, q.y, 1, "#3c3650", 4);
        return t < flight;
      },
      draw: (ctx) => {
        const k = Math.min(1, t / flight);
        const p = pos(k), q = pos(Math.max(0, k - 0.04));
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(Math.round(p.x) - 1, Math.round(p.y) - 1, 3, 3);
        ctx.fillStyle = color;
        ctx.fillRect(Math.round(q.x), Math.round(q.y), 2, 2);
      },
    };
    scene.transients.push(tr);
  }

  private swipeArc(m: MechVis, dir: number, spread = 1.25): void {
    const scene = this.scene;
    const c = this.feet(step(scene.screenToHex(m.x, m.y - 2), dir));
    const ang = Math.atan2(c.y - m.y, c.x - m.x);
    const cx = m.x, cy = m.y - 6;
    let t = 0;
    const D = 0.22;
    const color = m.color;
    // sweep from the side the blade was raised on
    const from = m.flip ? 1 : -1;
    const tr: Transient = {
      sortY: m.y + 20,
      update: (dt) => (t += dt) < D,
      draw: (ctx) => {
        const k = ease.outCubic(Math.min(1, t / 0.12));
        const fade = t > 0.12 ? 1 - (t - 0.12) / (D - 0.12) : 1;
        const a0 = ang + from * spread, a1 = ang - from * spread;
        const head = a0 + (a1 - a0) * k;
        for (let s = 0; s <= 40; s++) {
          const u = s / 40;
          const a = a0 + (head - a0) * u;
          const thick = Math.round(1 + u * 4 * fade);
          for (let r = 0; r < thick; r++) {
            const rr = 20 - r;
            const x = Math.round(cx + Math.cos(a) * rr), y = Math.round(cy + Math.sin(a) * rr * 0.65);
            ctx.fillStyle = r === 0 || u > 0.85 ? "#ffffff" : color;
            ctx.globalAlpha = Math.max(0, fade) * (0.4 + u * 0.6);
            ctx.fillRect(x, y, 1, 1);
          }
        }
        ctx.globalAlpha = 1;
      },
    };
    scene.transients.push(tr);
    scene.particles.sparks(c.x, c.y - 8, 6, "#ffffff", 80, ang, 1.4);
  }

  /** The announcer picks the biggest thing in a volley of hits. */
  private commentHits(hits: Hit[]): void {
    let best: { kind: CallKind; who: string; by?: string } | null = null;
    const rank = (k: CallKind) => PRIORITY[k];
    for (const h of hits) {
      if (h.hp <= 0) continue; // the knockout speaks for itself
      const kind: CallKind | null =
        h.note === "miss" ? "miss" : h.note === "parry" || h.note === "block" ? "parry" : h.note === "self" && h.amount > 0 ? "selfHit" : h.amount > 0 && h.hp === 1 ? "lastLegs" : h.amount >= 2 ? "bigHit" : h.braced ? "guarded" : null;
      if (kind && (!best || rank(kind) > rank(best.kind))) best = { kind, who: h.target, by: h.src };
    }
    if (best) this.say(best.kind, best.who, best.by);
  }

  private hitBeat(e: Extract<GameEvent, { t: "hits" }>): void {
    const max = Math.max(0, ...e.hits.map((h) => h.amount));
    const lethal = e.hits.some((h) => h.hp <= 0);
    this.beats.push({
      dur: 0.55,
      start: () => {
        this.juice.hitstop(0.05 + 0.05 * max + (lethal ? 0.06 : 0));
        this.commentHits(e.hits);
        let kx = 0, ky = 0;
        for (const h of e.hits) {
          const m = this.mech(h.target), src = this.mech(h.src);
          if (!m) continue;
          const dx = src ? m.x - src.x : 0, dy = src ? m.y - src.y : 0;
          const len = Math.hypot(dx, dy) || 1;
          kx += dx / len;
          ky += dy / len;
          m.hp = h.hp;
          if (h.note === "miss") {
            this.label(m.x, m.y - 34, "MISS", "#8fdcff");
            continue;
          }
          if (h.note === "parry" || h.note === "block") {
            // steel on steel: no damage, a bright spark at the blade
            this.label(m.x, m.y - 34, h.note === "parry" ? "PARRIED" : "BLOCKED", "#ff8a7a");
            this.scene.particles.sparks(m.x + (m.flip ? -8 : 8), m.y - 16, 14, "#fff1c2", 120);
            continue;
          }
          m.flash = 1.2;
          m.jitter = 0.25;
          if (m.pose !== "brace") this.scene.setPose(h.target, "hit", 0.4);
          if (h.note === "plating") m.status.plating = Math.max(0, m.status.plating - 1);
          if (h.amount > 0) m.status.marked = false;
          this.damageNumber(m.x, m.y - 30, h.amount, h.braced);
          const tag = h.note === "shield" ? "SHIELD" : h.note === "plating" ? "PLATED" : h.note === "retaliate" ? "RETALIATE" : h.note === "riposte" ? "RIPOSTE" : h.note === "self" ? "" : "";
          if (tag) this.label(m.x, m.y - 44, tag, "#9fe8ff");
          if (h.amount > 0) {
            this.scene.fx.spawn("hitSpark", { x: Math.round(m.x), y: Math.round(m.y - 2), flip: dx < 0, height: 12 });
            this.scene.particles.sparks(m.x, m.y - 14, 10 + h.amount * 8, this.color(h.src), 130, Math.atan2(dy, dx), 1.6);
          } else this.scene.particles.sparks(m.x + (m.flip ? -10 : 10), m.y - 14, 8, "#9fe8ff", 90);
        }
        this.juice.shake(0.25 + 0.2 * max, kx / e.hits.length, ky / e.hits.length);
        sfx.hit(max >= 2);
        const big = e.hits.find((h) => h.amount >= 2 || h.hp <= 0);
        if (big) {
          const m = this.mech(big.target);
          if (m) {
            this.juice.impactFrame(m.x, m.y - 14, this.color(big.src), 0.1);
            sfx.impact();
          }
        }
        this.hype = Math.min(1, this.hype + 0.15 * e.hits.length);
      },
    });
  }

  /** Points go up over the pilot that earned them, one line for each kind. The action doesn't wait for them. */
  private hypeBeat(e: Extract<GameEvent, { t: "hype" }>): void {
    const WORD = { hit: "HYPE", read: "READ!", ko: "KO", ringout: "RING-OUT" } as const;
    this.beats.push({
      dur: 0.05,
      start: () => {
        const lines = new Map<string, { id: string; kind: keyof typeof WORD; n: number }>();
        for (const a of e.awards) {
          this.points.set(a.id, (this.points.get(a.id) ?? 0) + a.n);
          const k = `${a.id}|${a.kind}`;
          lines.set(k, { id: a.id, kind: a.kind, n: (lines.get(k)?.n ?? 0) + a.n });
        }
        const row = new Map<string, number>();
        for (const l of lines.values()) {
          const m = this.mech(l.id);
          if (!m?.visible || !m.alive) continue;
          const i = row.get(l.id) ?? 0;
          row.set(l.id, i + 1);
          this.label(m.x, m.y - 46 - i * 8, `+${l.n} ${WORD[l.kind]}`, l.kind === "hit" ? "#ffe9a0" : "#ffd23d");
        }
        this.hype = Math.min(1, this.hype + 0.004 * e.awards.reduce((n, a) => n + a.n, 0));
      },
    });
  }

  private pushBeat(e: Extract<GameEvent, { t: "push" }>): void {
    const hasFall = e.fell.length > 0;
    const thrown = new Set(e.throws ?? []);
    this.beats.push({
      dur: hasFall ? 1.0 : 0.3,
      start: () => {
        if (e.moves.length || e.fell.length) sfx.shove();
        for (const id of e.pinned) {
          const m = this.mech(id);
          if (m) m.jitter = 0.35;
        }
        for (const f of e.fell) {
          sfx.fall();
          const m = this.mech(f.id);
          if (m) m.sortY = this.feet(f.from).y;
        }
      },
      update: (k) => {
        const t = k * (hasFall ? 1.0 : 0.3);
        const slide = Math.min(1, t / 0.18);
        for (const mv of e.moves) {
          this.lerp(mv.id, mv.from, mv.to, thrown.has(mv.id) ? slide : ease.outCubic(slide));
          const m = this.mech(mv.id);
          if (m && thrown.has(mv.id)) m.z = Math.sin(slide * Math.PI) * 18;
        }
        for (const b of e.blocked) this.lerp(b.id, b.from, b.toward, slide < 0.5 ? slide * 0.7 : (1 - slide) * 0.7);
        for (const f of e.fell) {
          const m = this.mech(f.id);
          if (!m) continue;
          this.lerp(f.id, f.from, f.to, ease.outCubic(slide));
          if (t > 0.18) {
            // over the edge and down the shaft
            m.falling = true;
            const ft = t - 0.18;
            m.z = -0.5 * 500 * ft * ft;
            m.alpha = Math.max(0, 1 - ft / 0.75);
          }
        }
      },
      end: () => {
        for (const mv of e.moves) this.place(mv.id, mv.to);
        for (const b of e.blocked) this.place(b.id, b.from);
      },
    });
  }

  private lerp(id: string, from: Hex, to: Hex, k: number): void {
    const m = this.mech(id);
    if (!m) return;
    const A = this.feet(from), B = this.feet(to);
    m.x = A.x + (B.x - A.x) * k;
    m.y = A.y + (B.y - A.y) * k;
  }

  private elimBeat(e: Extract<GameEvent, { t: "elim" }>, final: boolean): void {
    this.beats.push({
      dur: final ? 1.6 : 1.2,
      start: () => {
        const first = e.elims[0];
        for (const x of e.elims) {
          this.eliminated.push(x.id);
          const m = this.mech(x.id);
          if (!m) continue;
          m.alive = false;
          if (x.cause === "destroyed") {
            m.wreck = true;
            m.flash = 1.5;
            this.scene.fx.spawn("smallExplosion", { x: Math.round(m.x), y: Math.round(m.y), size: 0.85 });
            this.scene.fx.spawn("plasmaExplosion", { x: Math.round(m.x), y: Math.round(m.y - 12), palette: plasmaPalette(m.color) });
            this.scene.particles.debris(m.x, m.y - 10, 16, [m.color, "#3a3448", "#1d1a2c"], undefined, 120);
            this.scene.particles.embers(m.x, m.y - 6, 10, "#ff8a2a");
          }
        }
        const m = this.mech(first.id);
        const label = e.elims.length > 1 ? "DOUBLE KNOCKOUT" : first.cause === "ringout" ? "RING OUT" : "DESTROYED";
        this.say(e.elims.length > 1 ? "double" : first.cause === "ringout" ? "ringout" : "destroyed", first.id);
        const sub = e.elims.map((x) => this.name(x.id)).join(" + ");
        this.juice.slam(label, first.cause === "ringout" ? "#ffd23d" : this.color(first.id), final ? 1.5 : 1.15, sub);
        this.juice.hitstop(0.12);
        this.juice.shake(first.cause === "destroyed" ? 0.9 : 0.6);
        this.juice.flash("#ffffff", 0.45);
        if (m) {
          this.juice.impactFrame(m.x, m.y - 14, this.color(first.id), 0.12);
          if (final) {
            this.juice.slowmo(0.35, 0.9);
            this.juice.punch(m.x, m.y - 12, 1.5);
          }
        }
        sfx.impact();
        if (first.cause === "destroyed") sfx.explosion(true);
        this.hype = Math.min(1, this.hype + 0.5);
      },
      update: (k) => {
        for (const x of e.elims) {
          const m = this.mech(x.id);
          if (m && x.cause === "destroyed") {
            m.alpha = k < 0.6 ? 1 : 1 - (k - 0.6) / 0.4;
            if (Math.random() < 0.3) this.scene.particles.smoke(m.x, m.y - 10, 1, "#2a2438", 18);
          }
        }
      },
      end: () => {
        for (const x of e.elims) {
          const m = this.mech(x.id);
          if (m) m.visible = false;
        }
        if (final) this.juice.punch(this.juice.focusX, this.juice.focusY, 1);
      },
    });
  }

  private cullBeat(e: Extract<GameEvent, { t: "cull" }>): void {
    const order = [...e.tiles];
    const started = new Set<number>();
    this.beats.push({
      dur: 1.8,
      start: () => {
        sfx.rumble();
        const half = e.tiles.length < ring(e.ring).length;
        this.setBanner(half ? `CULL PROTOCOL: HALF OF RING ${e.ring} RELEASED` : `CULL PROTOCOL: RING ${e.ring} RELEASED`, toCss(HAZARD[4]));
        for (const id of e.fell) {
          const m = this.mech(id);
          if (m) m.sortY = m.y;
        }
      },
      update: (k, dt) => {
        const t = k * 1.8;
        this.juice.trauma = Math.max(this.juice.trauma, 0.18);
        order.forEach((h, i) => {
          const delay = (i / order.length) * 0.7;
          if (t >= delay && !started.has(i)) {
            started.add(i);
            const tile = this.scene.tiles.get(`${h.q},${h.r}`);
            if (tile) {
              tile.fall = 0;
              tile.state = "gone";
            }
            const tv = this.scene.terrain.get(key(h));
            if (tv) tv.fall = 0;
            const ob = this.scene.objects.get(key(h));
            if (ob) ob.fall = 0;
            const p = this.scene.hexToScreen(h);
            this.scene.particles.debris(p.x, p.y, 4, Math.random() < 0.5 ? HAZ : DEBRIS, p.y + 10, 30);
            if (i % 5 === 0) this.scene.particles.smoke(p.x, p.y + 4, 2, "#2a2438", 8);
          }
        });
        for (const id of e.fell) {
          const m = this.mech(id);
          if (!m) continue;
          // the plate under the mech: nearest by feet position (positions are fractional mid-animation)
          let tile: (typeof this.scene.tiles extends Map<string, infer T> ? T : never) | undefined;
          let best = 1e9;
          for (const tt of this.scene.tiles.values()) {
            const p = this.scene.feet(tt.h);
            const d = (p.x - m.x) ** 2 + (p.y - m.y) ** 2;
            if (d < best) (best = d), (tile = tt);
          }
          if (best > 12 * 12) tile = undefined;
          if (tile && tile.fall >= 0) {
            m.falling = true;
            m.z = -0.5 * 420 * tile.fall * tile.fall;
            m.alpha = Math.max(0, 1 - tile.fall / 1.2);
          }
        }
        void dt;
      },
    });
  }
}

const C_DIM = "#8a83a8";

function dirOf(a: Hex, b: Hex): number {
  const dq = b.q - a.q, dr = b.r - a.r;
  const dirs = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]];
  const i = dirs.findIndex(([q, r]) => Math.sign(dq) === q && Math.sign(dr) === r);
  return i >= 0 ? i : dirIndex(0);
}

function plasmaPalette(color: string): string[] {
  return ["#0b0a14", "#2a1d3a", color, color, "#ffe26b", "#fff3a6", "#ffffff", "#ffffff"];
}
