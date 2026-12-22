// Earth: stones by the handful, ground that heaves up, and a wave of mud.

import * as THREE from "three";
import { Instances, chunkModel, hex, rng } from "../models";
import * as GL from "../shaders";
import { raw, u, type Stage } from "../stage";
import { still, type Foe } from "./horde";
import { STOMP_ART, SPRAY_ART, MUD_ART } from "./art";
import { Roller } from "./wave";
import { fromTitan, type Cast, type Element, type Held, type World } from "./world";

const rand = rng(77);

// ---- lifted ground ----

/** The largest circle a stomp can lift. */
export const WIDEST = 17;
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
    const g = crackedGround();
    for (let i = 0; i < 4; i++) {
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

const STOMP = { r: 5.5, harm: 46, titan: 300 };
const SPRAY = { rate: 38, harm: 13, speed: 46, far: 28, splash: 0.95, spread: 0.11 };
const MUD = { half: 6.5, harm: 18, far: 27, titan: 220 };
const STONES = [hex("#b5b1ba"), hex("#908c97"), hex("#a08a72")], STILL = new THREE.Quaternion();
interface Stone { p: THREE.Vector3; v: THREE.Vector3; life: number; size: number; big: boolean; up: boolean; turn: THREE.Quaternion; splash: number; harm: number }

export class Earth implements Element {
  readonly id = "earth";
  readonly name = "Earth";
  readonly ink = "#fff2c7";
  private lifts: Lifts;
  private mud: Roller;
  private pebbles: Instances;
  private stones: Stone[] = [];
  private loading = 0;
  private thrown = 0;
  private mudHarm = 0;

  constructor(private w: World) {
    this.lifts = new Lifts(w.stage);
    this.mud = new Roller(w.stage, "mud", w.debris, w.cards, w.pools);
    this.pebbles = w.stage.addModel(new Instances(chunkModel(), 500), { outline: 1 });
  }

  held: Held = {
    id: "spray", name: "Pellet Spray", art: SPRAY_ART, part: "detonate", steady: false,
    hold: (dt, on, area, damage) => {
      if (on) for (this.loading += dt * SPRAY.rate; this.loading >= 1; this.loading--) this.shoot(area, damage);
    },
  };

  first: Cast = {
    id: "stomp", name: "Stomp", art: STOMP_ART, part: "both", leaves: "airborne", wait: 2.2, act: "stomp", spot: { r: (area) => Math.min(WIDEST, STOMP.r * area), far: 18 },
    // Lift the ground, and everyone on it.
    cast: (at, _angle, area, damage) => {
      const { horde, debris, hero, titan, combos } = this.w, r = this.first.spot!.r(area), caught = horde.within(at.x, at.z, r, 16);
      combos.touch(at.x, at.z, r, "earth");
      this.lifts.raise(at.x, at.z, r);
      for (const f of caught) {
        const dx = f.p.x - at.x, dz = f.p.z - at.z, out = 1 + rand() * 2.4, d = Math.hypot(dx, dz) || 1;
        const through = combos.detonate(f, "earth", "stomp", dx, dz);
        if (f.p.y > 4) continue;
        horde.hurt(f, STOMP.harm * damage * through);
        horde.toss(f, (dx / d) * out, 15 + rand() * 6.5 - (d / r) * 3, (dz / d) * out);
        f.lifter = "stomp";
      }
      debris.burst(hero.p.x, 0.3, hero.p.z, 8, 7, "dust", 0.8);
      debris.burst(at.x, 0.5, at.z, Math.min(60, 16 + r * 3), 7, "rubble", r * 0.9, 1.2);
      for (let i = 0; i < Math.min(40, r * 4); i++) { const a = rand() * 6.283; debris.burst(at.x + Math.sin(a) * r, 0.3, at.z + Math.cos(a) * r, 1, 6, "dust", 0.4); }
      this.w.ring(at.x, at.z, r * 0.6);
      this.w.shake(0.6);
      if (fromTitan(this.w, at.x, at.z) < r) titan.hurt(STOMP.titan * damage * combos.strikeTitan("earth", "stomp")), titan.rock();
      this.w.caught(caught.length, "launched");
    },
  };

  second: Cast = {
    id: "wave", name: "Mud Wave", art: MUD_ART, part: "prime", leaves: "grounded", wait: 4.5, act: "push",
    cast: (_at, angle, area, damage) => {
      const { p } = this.w.hero;
      this.mudHarm = damage;
      this.mud.roll(p.x, p.z, angle, MUD.half * area, MUD.far * Math.max(1, Math.sqrt(area)));
      this.w.shake(0.35);
    },
  };

  step(dt: number): void {
    for (const w of this.mud.step(dt)) this.w.caught(w.hit.size, "swept away");
    this.sweep();
    this.lifts.step(dt);
    this.fly(dt);
  }
  reset(): void {
    this.stones = [];
  }

  private shoot(area: number, damage: number): void {
    const { hero, aim, titan, debris } = this.w, s = ++this.thrown % 2 ? 1 : -1, c = Math.cos(hero.yaw), n = Math.sin(hero.yaw);
    const from = new THREE.Vector3(hero.p.x + n * 1.1 + c * 0.25 * s, 1.95, hero.p.z + c * 1.1 - n * 0.25 * s);
    const base = Math.atan2(aim.x - hero.p.x, aim.z - hero.p.z), a = base + (rand() + rand() - 1) * SPRAY.spread * (0.4 + 0.6 * area), v = new THREE.Vector3(Math.sin(a), -0.012, Math.cos(a));
    // Stones aimed the titan's way climb to meet its body, and every other one goes for somebody in the air.
    let big = false, up = false;
    const flying = this.thrown % 2 ? this.w.horde.cone(hero.p.x, hero.p.z, base, 0.2, SPRAY.far, 18).filter((f) => f.p.y > 2.6 && !f.struck) : [];
    if (flying.length) (up = true), v.copy(flying[Math.floor(rand() * flying.length)].p).sub(from).normalize();
    if (titan.there && !up) {
      const tx = titan.at.x - hero.p.x, tz = titan.at.y - hero.p.z, d = Math.hypot(tx, tz), ahead = Math.sin(base) * tx + Math.cos(base) * tz;
      if (ahead > 0 && Math.abs(Math.cos(base) * tx - Math.sin(base) * tz) < 7.5 && d < SPRAY.far + 9) (big = true), v.copy(titan.body(rand)).sub(from).normalize();
    }
    const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rand() * 6.28);
    this.stones.push({ p: from, v: v.multiplyScalar(SPRAY.speed), life: (big ? SPRAY.far + 12 : SPRAY.far) / SPRAY.speed, size: (0.42 + rand() * 0.34) * Math.sqrt(area), big, up, turn, splash: SPRAY.splash * area, harm: SPRAY.harm * damage });
    if (this.thrown % 3 === 0) debris.burst(hero.p.x, 0.2, hero.p.z, 1, 3, "dust", 1);
  }

  private fly(dt: number): void {
    const { horde, titan, debris, hero, stage, combos } = this.w, { stones, pebbles } = this;
    pebbles.count = 0;
    for (let i = stones.length - 1; i >= 0; i--) {
      const s = stones[i];
      let spent = (s.life -= dt) <= 0;
      for (let k = 0; k < 2 && !spent; k++) { // two short steps, so none slips through a soldier
        s.p.addScaledVector(s.v, dt / 2);
        const { x, z } = s.p, flat = Math.hypot(s.v.x, s.v.z);
        if (s.big && titan.there && Math.hypot(x - titan.at.x, z - titan.at.y) < 5.2) {
          titan.hurt(s.harm * combos.strikeTitan("earth", "spray"));
          debris.burst(x, s.p.y, z, 2, 6, "rubble", 0.3, 0.8);
          spent = true;
        } else if (s.up || s.p.y < 3.4) {
          const hit = s.up ? horde.within(x, z, 1.1, s.p.y + 1.5).find((f) => f.p.y > s.p.y - 2.2) : horde.within(x, z, 0.62 + s.size * 0.5, 3.4)[0];
          if (!hit) continue;
          for (const f of s.splash > 0.7 && !s.up ? horde.within(hit.p.x, hit.p.z, s.splash, 3.6) : [hit]) this.strike(f, s.harm, s.v.x / flat, s.v.z / flat);
          debris.burst(x, s.p.y, z, 2, 5, "rubble", 0.2, 0.7);
          spent = true;
        }
      }
      combos.touch(s.p.x, s.p.z, 0.4, "earth");
      if (spent) { stones.splice(i, 1); continue; }
      pebbles.put(s.p, s.size, s.turn, STONES[i % 3]);
    }
    // Stones torn from the ground, circling the hero until they are thrown.
    if (hero.spraying && hero.element === "earth") for (let i = 0; i < 6; i++) {
      const a = stage.motion.clock * 5 + (i / 6) * 6.283, k = (stage.motion.clock * 1.7 + i / 6) % 1;
      pebbles.put({ x: hero.p.x + Math.sin(a) * (1.7 - k * 0.5), y: 0.2 + k * 2, z: hero.p.z + Math.cos(a) * (1.7 - k * 0.5) }, 0.3 + 0.22 * k, STILL, STONES[i % 3]);
    }
    pebbles.flush();
  }

  private strike(f: Foe, harm: number, vx: number, vz: number): void {
    const { horde, combos } = this.w, dead = horde.hurt(f, harm * combos.detonate(f, "earth", "spray", vx, vz));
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
    const { horde, titan, combos } = this.w;
    for (const w of this.mud.waves) {
      if (!w.mesh.visible) continue;
      combos.touch(w.x + w.dx * w.dist, w.z + w.dz * w.dist, w.half * 0.7, "earth");
      for (const f of horde.foes) {
        if (f.state === "down" || f.p.y > 2.4 || w.hit.has(f) || !this.mud.on(w, f.p.x, f.p.z)) continue;
        w.hit.add(f);
        horde.hurt(f, MUD.harm * this.mudHarm);
        horde.toss(f, w.dx * (8 + rand() * 6) + (rand() - 0.5) * 3, 4 + rand() * 4.5, w.dz * (8 + rand() * 6) + (rand() - 0.5) * 3, 0.7);
        combos.prime(f, "grounded", 9, "wave");
      }
      if (titan.there && !w.hit.has(titan) && this.mud.on(w, titan.at.x, titan.at.y, 5)) w.hit.add(titan), titan.hurt(MUD.titan * this.mudHarm), combos.primeTitan("grounded", 9, "wave"), (titan.slow = 4);
    }
  }
}
