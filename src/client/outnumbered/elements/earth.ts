// Earth: stones by the handful, ground that heaves up, and a wave of mud.

import * as THREE from "three";
import { Instances, chunkModel, hex, rng } from "../../pixel3d/models";
import * as GL from "../../pixel3d/shaders";
import { raw, u, type Stage } from "../../pixel3d/stage";
import { PROC } from "../spells";
import { still, type Foe } from "../horde";
import { STOMP_ART, SPRAY_ART, MUD_ART, TITAN_ART } from "../art";
import { Colossus } from "../titan";
import { Roller } from "../wave";
import { crowd, fromBoss, type Cast, type Element, type Held, type World } from "../world";

const rand = rng(77);

// ---- lifted ground ----

/** The largest circle a stomp can lift. */
export const WIDEST = 17;
let ground: THREE.BufferGeometry | null = null;
const PIECE = 1.75, DEEP = 5;

/** Ground cracked into uneven pieces: each point's own patch of a jittered grid, as a prism. */
function crackedGround(): THREE.BufferGeometry {
  const n = Math.ceil(WIDEST / PIECE) + 1, spot = new Map<string, [number, number]>();
  for (let i = -n - 2; i <= n + 2; i++) for (let j = -n - 2; j <= n + 2; j++) spot.set(`${i},${j}`, [(i + (rand() - 0.5) * 0.8) * PIECE, (j + (rand() - 0.5) * 0.8) * PIECE]);
  const pos: number[] = [], nrm: number[] = [], cell: number[] = [];
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const [x, z] = spot.get(`${i},${j}`)!, own = rand();
    if (Math.hypot(x, z) > WIDEST + 1) continue;
    let edge: [number, number][] = [[-4, -4], [4, -4], [4, 4], [-4, 4]].map(([a, b]) => [x + a, z + b]);
    for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) {
      if (!a && !b) continue;
      // Keep only what is nearer to this point than to that one.
      const [ox, oz] = spot.get(`${i + a},${j + b}`)!, dx = ox - x, dz = oz - z, mid = (dx * (x + ox) + dz * (z + oz)) / 2;
      const over = ([px, pz]: [number, number]) => px * dx + pz * dz - mid, next: [number, number][] = [];
      edge.forEach((p, k) => {
        const q = edge[(k + 1) % edge.length], d = over(p), e = over(q);
        if (d <= 0) next.push(p);
        if (d <= 0 !== e <= 0) next.push([p[0] + ((q[0] - p[0]) * d) / (d - e), p[1] + ((q[1] - p[1]) * d) / (d - e)]);
      });
      edge = next;
    }
    const put = (p: [number, number], y: number, nx: number, ny: number, nz: number) => { pos.push(p[0], y, p[1]); nrm.push(nx, ny, nz); cell.push(x, z, own); };
    edge.forEach((p, k) => {
      const q = edge[(k + 1) % edge.length], len = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1, nx = (q[1] - p[1]) / len, nz = -(q[0] - p[0]) / len;
      put([x, z], 0, 0, 1, 0); put(q, 0, 0, 1, 0); put(p, 0, 0, 1, 0);
      put(p, 0, nx, 0, nz); put(q, 0, nx, 0, nz); put(p, -DEEP, nx, 0, nz);
      put(p, -DEEP, nx, 0, nz); put(q, 0, nx, 0, nz); put(q, -DEEP, nx, 0, nz);
    });
  }
  const g = new THREE.BufferGeometry();
  for (const [name, data] of [["position", pos], ["normal", nrm], ["aCell", cell]] as const) g.setAttribute(name, new THREE.Float32BufferAttribute(data, 3));
  return g;
}

export class Lifts {
  private pool: { mesh: THREE.Mesh; at: THREE.Vector4; tall: { value: number } }[] = [];
  private next = 0;

  constructor(private stage: Stage) {
    const g = (ground ??= crackedGround());
    for (let i = 0; i < 6; i++) {
      const at = new THREE.Vector4(0, 0, 1, 9), own = { uLift: u(at), uTall: u(2.6) };
      const lit = raw(GL.liftVert, GL.earthFrag, { ...stage.ground, ...own }), mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.Material>(g, lit);
      mesh.frustumCulled = mesh.visible = false;
      stage.scene.add(mesh);
      stage.casters.push({ mesh, lit, depth: raw(GL.liftDepthVert, GL.depthFrag, own, { side: THREE.DoubleSide }) });
      this.pool.push({ mesh, at, tall: own.uTall });
    }
  }

  raise(x: number, z: number, r: number): void {
    const l = this.pool[this.next++ % this.pool.length];
    l.at.set(x, z, Math.min(r, WIDEST), 0);
    l.tall.value = 2.7 + Math.min(2.2, r * 0.12);
    l.mesh.visible = true;
  }

  step(dt: number): void {
    for (const l of this.pool) if (l.mesh.visible && (l.at.w += dt) > 1.3) {
      l.mesh.visible = false;
      this.stage.ground.uDecal.value[this.next % GL.MAX_DECALS].set(l.at.x, l.at.y, l.at.z * 0.5, 1);
    }
  }
}

// ---- the skills ----

const STOMP = { r: 5.5, harm: 46, boss: 430 };
const SPRAY = { rate: 38, harm: 19, speed: 46, far: 28, splash: 1.2, spread: 0.11 };
const MUD = { half: 6.5, harm: 18, far: 27, boss: 220 };
const STONES = [hex("#b5b1ba"), hex("#908c97"), hex("#a08a72")], STILL = new THREE.Quaternion();
const COLOSSUS = { lasts: 15, r: 6.4, harm: 130, boss: 620 };
interface Stone { p: THREE.Vector3; v: THREE.Vector3; life: number; size: number; big: boolean; up: boolean; turn: THREE.Quaternion; splash: number; harm: number; boulder: boolean; skip: number }

export class Earth implements Element {
  readonly id = "earth";
  private lifts: Lifts;
  private mud: Roller;
  private pebbles: Instances;
  private stones: Stone[] = [];
  private loading = 0;
  private thrown = 0;
  private mudHarm = 0;
  private colossus: Colossus;
  private might = 1;
  private spraying = false;

  constructor(private w: World) {
    this.lifts = new Lifts(w.stage);
    this.mud = new Roller(w.stage, "mud", w.debris, w.cards, w.pools, 4);
    this.colossus = new Colossus(w.stage, w.debris, (n) => w.shake(n));
    this.pebbles = w.stage.addModel(new Instances(chunkModel(), 1000), { outline: 1 });
  }

  held: Held = {
    id: "spray", name: "Pellet Spray", art: SPRAY_ART, part: "detonate", pose: "punch",
    hold: (dt, on, area, damage) => {
      this.spraying = on;
      if (on && rand() < dt * 9) this.w.sound("pebble", this.w.hero.p.x, this.w.hero.p.z, 0.5);
      if (on) for (this.loading += dt * SPRAY.rate * this.w.build.speed * (this.w.build.has("scatter") ? 2 : 1); this.loading >= 1; this.loading--) {
        this.shoot(area, damage);
        // Each brings another along, behind or to a side.
        if (this.w.build.has("gravel")) this.shoot(area, damage, [Math.PI, 1.57, -1.57][this.thrown % 3]);
      }
    },
  };

  first: Cast = {
    id: "stomp", name: "Stomp", art: STOMP_ART, part: "both", leaves: "airborne", wait: 2.2, act: "stomp", spot: { r: (area) => Math.min(WIDEST, STOMP.r * area), far: 18 },
    // Lift the ground, and everyone on it.
    say: "Heaves the ground up, and everyone on it.",
    cast: (at, angle, area, damage) => {
      const { hero, debris, build, combos } = this.w, r = this.first.spot!.r(area);
      debris.burst(hero.p.x, 0.3, hero.p.z, 8, 7, "dust", 0.8);
      this.w.caught(this.heave(at.x, at.z, r, damage, "stomp"), "launched");
      const away = Math.hypot(at.x - hero.p.x, at.z - hero.p.z) > 1 ? Math.atan2(at.x - hero.p.x, at.z - hero.p.z) : angle;
      if (build.has("faultline")) for (let i = 1; i <= 2; i++) combos.after(i * 0.17, () => this.heave(at.x + Math.sin(away) * r * 1.5 * i, at.z + Math.cos(away) * r * 1.5 * i, r * 0.9, damage * 0.8, "stomp"));
      if (build.has("aftershock")) combos.after(0.75, () => this.heave(at.x, at.z, Math.min(WIDEST, r * 1.5), damage * 0.55, "aftershock"));
    },
  };
  /** Lift a circle of ground. Returns how many went up with it. */
  private heave(x: number, z: number, r: number, damage: number, skill: string): number {
    const { horde, debris, boss, combos } = this.w, caught = horde.within(x, z, r, 16);
    combos.touch(x, z, r, "earth");
    this.lifts.raise(x, z, r);
    for (const f of caught) {
      const dx = f.p.x - x, dz = f.p.z - z, out = 1 + rand() * 2.4, d = Math.hypot(dx, dz) || 1, through = combos.detonate(f, "earth", skill, dx, dz);
      if (f.p.y > 4) continue;
      horde.hurt(f, STOMP.harm * damage * through, undefined, PROC["earth.first"]);
      horde.toss(f, (dx / d) * out, 15 + rand() * 6.5 - (d / r) * 3, (dz / d) * out);
      f.lifter = skill;
    }
    debris.burst(x, 0.5, z, Math.min(60, 16 + r * 3), 7, "rubble", r * 0.9, 1.2);
    for (let i = 0; i < Math.min(40, r * 4); i++) { const a = rand() * 6.283; debris.burst(x + Math.sin(a) * r, 0.3, z + Math.cos(a) * r, 1, 6, "dust", 0.4); }
    this.w.ring(x, z, r * 0.6);
    this.w.shake(0.6);
    this.w.sound("stomp", x, z);
    if (fromBoss(this.w, x, z) < r) boss.hurt(STOMP.boss * damage * combos.strikeBoss("earth", skill)), boss.rock();
    return caught.length;
  }

  second: Cast = {
    id: "wave", name: "Mud Wave", art: MUD_ART, part: "prime", leaves: "grounded", wait: 4.5, act: "push",
    say: "Bowls a whole front over and coats it in mud.",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero;
      this.mudHarm = damage;
      for (const a of this.w.build.has("twinwave") ? [angle, angle + Math.PI] : [angle]) this.mud.roll(p.x, p.z, a, MUD.half * area, MUD.far * Math.max(1, Math.sqrt(area)));
      this.w.shake(0.35);
      this.w.sound("wave", p.x, p.z);
    },
  };

  ult: Cast = {
    id: "mountain", name: "Wake the Mountain", art: TITAN_ART, part: "both", leaves: "grounded", wait: 0, act: "raise", say: "A stone titan of your own climbs out of the ground and pounds the thickest of them.",
    cast: (_at, angle, _area, damage) => {
      const { p } = this.w.hero;
      this.might = damage;
      this.colossus.rise(p.x + Math.sin(angle) * 7, p.z + Math.cos(angle) * 7, angle, COLOSSUS.lasts);
      this.w.horde.blast(p.x + Math.sin(angle) * 7, p.z + Math.cos(angle) * 7, 8, 18, 60 * damage);
      this.w.sound("quake", p.x, p.z, 1.3);
      this.w.shake(1);
    },
  };
  /** One of the titan's fists has come down. */
  private pound(x: number, z: number): void {
    const { horde, combos, boss, debris } = this.w, r = COLOSSUS.r * (1 + this.w.build.stat.area);
    combos.touch(x, z, r, "earth");
    for (const f of horde.within(x, z, r, 14)) {
      const dx = f.p.x - x, dz = f.p.z - z, d = Math.hypot(dx, dz) || 1;
      horde.hurt(f, COLOSSUS.harm * this.might * combos.detonate(f, "earth", "mountain", dx, dz));
      if (f.p.y < 4 && !still(f)) horde.toss(f, (dx / d) * 11, 12 + rand() * 8, (dz / d) * 11), (f.lifter = "mountain");
    }
    if (fromBoss(this.w, x, z) < r + 2) boss.hurt(COLOSSUS.boss * this.might * combos.strikeBoss("earth", "mountain")), boss.rock();
    debris.burst(x, 0.5, z, 26, 16, "rubble", 1.6, 1.4);
    debris.burst(x, 0.4, z, 22, 17, "dust", 1.6, 1.2);
    this.w.crater(x, z, r * 0.7);
    this.w.ring(x, z, r * 0.6);
    this.w.shake(0.7);
    this.w.sound("slam", x, z);
  }

  step(dt: number): void {
    for (const w of this.mud.step(dt)) this.w.caught(w.hit.size, "swept away");
    this.sweep();
    this.lifts.step(dt);
    this.fly(dt);
    this.colossus.step(dt, () => crowd(this.w, this.colossus.at.x, this.colossus.at.y, 60, 6), (x, z) => this.pound(x, z));
    if (this.w.build.has("quicksand")) for (const f of this.w.horde.foes) if (f.coat === "mud" && !f.big && f.hp > 0 && f.primed === this.w.hero.slot && f.state !== "thrown" && f.hp < f.most * 0.34) {
      this.w.debris.burst(f.p.x, 0.3, f.p.z, 6, 6, "mud", 0.5);
      this.w.horde.finish(f);
    }
  }
  reset(): void {
    this.stones = [];
    this.colossus.reset();
    for (const w of this.mud.waves) w.mesh.visible = false;
  }

  private shoot(area: number, damage: number, off = 0): void {
    const { hero, aim, boss, debris } = this.w, wide = this.w.build.has("scatter") ? 3.4 : 1, s = ++this.thrown % 2 ? 1 : -1, c = Math.cos(hero.yaw + off), n = Math.sin(hero.yaw + off);
    const from = new THREE.Vector3(hero.p.x + n * 1.1 + c * 0.25 * s, 1.95, hero.p.z + c * 1.1 - n * 0.25 * s);
    const base = Math.atan2(aim.x - hero.p.x, aim.z - hero.p.z) + off, a = base + (rand() + rand() - 1) * SPRAY.spread * wide * (0.4 + 0.6 * area), v = new THREE.Vector3(Math.sin(a), -0.012, Math.cos(a));
    // Stones aimed the boss's way climb to meet its body, and every other one goes for somebody in the air.
    let big = false, up = false;
    const flying = this.thrown % 2 ? this.w.horde.cone(hero.p.x, hero.p.z, base, 0.2, SPRAY.far, 18).filter((f) => f.p.y > 2.6 && !f.struck) : [];
    if (flying.length) (up = true), v.copy(flying[Math.floor(rand() * flying.length)].p).sub(from).normalize();
    if (boss.open && !up) {
      const tx = boss.at.x - hero.p.x, tz = boss.at.y - hero.p.z, d = Math.hypot(tx, tz), ahead = Math.sin(base) * tx + Math.cos(base) * tz;
      if (ahead > 0 && Math.abs(Math.cos(base) * tx - Math.sin(base) * tz) < boss.girth && d < SPRAY.far + 9) (big = true), v.copy(boss.body(rand)).sub(from).normalize();
    }
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28);
    const boulder = this.w.build.has("boulders") && this.thrown % 10 === 0;
    this.stones.push({ p: from, v: v.multiplyScalar(SPRAY.speed), life: (big ? SPRAY.far + 12 : SPRAY.far) / SPRAY.speed, size: (boulder ? 1.7 : 0.42 + rand() * 0.34) * Math.sqrt(area), big, up, turn, splash: (boulder ? 3 : SPRAY.splash) * area, harm: SPRAY.harm * damage * (boulder ? 4 : 1), boulder, skip: this.w.build.has("skip") ? 1 : 0 });
    if (this.thrown % 3 === 0) debris.burst(hero.p.x, 0.2, hero.p.z, 1, 3, "dust", 1);
  }

  private fly(dt: number): void {
    const { horde, boss, debris, hero, stage, combos } = this.w, { stones, pebbles } = this;
    pebbles.count = 0;
    for (let i = stones.length - 1; i >= 0; i--) {
      const s = stones[i];
      let spent = (s.life -= dt) <= 0;
      for (let k = 0; k < 2 && !spent; k++) { // two short steps, so none slips through a soldier
        s.p.addScaledVector(s.v, dt / 2);
        const { x, z } = s.p, flat = Math.hypot(s.v.x, s.v.z);
        if (s.big && boss.open && Math.hypot(x - boss.at.x, z - boss.at.y) < boss.girth * 0.75) {
          boss.hurt(s.harm * 1.7 * combos.strikeBoss("earth", "spray"));
          debris.burst(x, s.p.y, z, 2, 6, "rubble", 0.3, 0.8);
          spent = true;
        } else if (s.up || s.p.y < 3.4) {
          const hit = s.up ? horde.within(x, z, 1.1, s.p.y + 1.5).find((f) => f.p.y > s.p.y - 2.2) : horde.within(x, z, 0.62 + s.size * 0.5, 3.4)[0];
          if (!hit) continue;
          for (const f of s.splash > 0.7 && !s.up ? horde.within(hit.p.x, hit.p.z, s.splash, 3.6) : [hit]) this.strike(f, s.harm, s.v.x / flat, s.v.z / flat, s.boulder);
          debris.burst(x, s.p.y, z, s.boulder ? 14 : 2, s.boulder ? 11 : 5, "rubble", 0.2, s.boulder ? 1.4 : 0.7);
          if (s.boulder) this.w.shake(0.2), this.w.sound("thud", x, z, 0.6), horde.blast(x, z, s.splash, 11, 0);
          // On to the next head, if there is one.
          const next = s.skip-- > 0 ? horde.within(x, z, 7, 3).find((f) => f !== hit && f.hp > 0 && Math.hypot(f.p.x - x, f.p.z - z) > 1.4) : undefined;
          if (next) s.v.set(next.p.x - x, 0, next.p.z - z).setLength(SPRAY.speed * 0.8), (s.life = 0.25), (s.harm *= 0.8), (s.up = false), s.p.addScaledVector(s.v, 0.02);
          else spent = true;
        }
      }
      combos.touch(s.p.x, s.p.z, 0.4, "earth");
      if (spent) { stones.splice(i, 1); continue; }
      pebbles.put(s.p, s.size, s.turn, STONES[i % 3]);
    }
    // Stones torn from the ground, circling the hero until they are thrown.
    if (this.spraying) for (let i = 0; i < 6; i++) {
      const a = stage.motion.clock * 5 + (i / 6) * 6.283, k = (stage.motion.clock * 1.7 + i / 6) % 1;
      pebbles.put({ x: hero.p.x + Math.sin(a) * (1.7 - k * 0.5), y: 0.2 + k * 2, z: hero.p.z + Math.cos(a) * (1.7 - k * 0.5) }, 0.3 + 0.22 * k, STILL, STONES[i % 3]);
    }
    pebbles.flush();
  }

  private strike(f: Foe, harm: number, vx: number, vz: number, heavy: boolean): void {
    const { horde, combos } = this.w;
    horde.main = true;
    const dead = horde.hurt(f, harm * combos.detonate(f, "earth", "spray", vx, vz), undefined, PROC["earth.held"] * (heavy ? 5 : 1));
    horde.main = false;
    if (still(f)) return;
    if (f.state === "thrown") f.v.set(f.v.x + vx * 3, Math.max(f.v.y, 2.5), f.v.z + vz * 3);
    else if (dead) horde.toss(f, vx * (9 + rand() * 7), 5 + rand() * 6, vz * (9 + rand() * 7));
    else {
      f.stun = 0.2;
      f.p.x += vx * 0.22;
      f.p.z += vz * 0.22;
    }
  }

  /** The mud knocks down whoever it reaches, once each. */
  private sweep(): void {
    const { horde, boss, combos } = this.w;
    for (const w of this.mud.waves) {
      if (!w.mesh.visible) continue;
      combos.touch(w.x + w.dx * w.dist, w.z + w.dz * w.dist, w.half * 0.7, "earth");
      for (const f of horde.foes) {
        if (f.state === "down" || f.p.y > 2.4 || w.hit.has(f) || !this.mud.on(w, f.p.x, f.p.z)) continue;
        w.hit.add(f);
        horde.hurt(f, MUD.harm * this.mudHarm, undefined, PROC["earth.second"]);
        horde.toss(f, w.dx * (8 + rand() * 6) + (rand() - 0.5) * 3, 4 + rand() * 4.5, w.dz * (8 + rand() * 6) + (rand() - 0.5) * 3, 0.7);
        combos.prime(f, "grounded", 9, "wave");
      }
      if (boss.open && !w.hit.has(boss) && this.mud.on(w, boss.at.x, boss.at.y, boss.girth * 0.7)) w.hit.add(boss), boss.hurt(MUD.boss * this.mudHarm), combos.primeBoss("grounded", 9, "wave"), (boss.slow = 4);
    }
  }
}
