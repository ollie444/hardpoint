// One match room. It has no idea what carries its messages: the Node server wires it to WebSockets, and solo
// play runs the very same class inside the browser.

import {
  newMatch,
  resolveRound,
  sanitizePlan,
  redactState,
  redactResolution,
  applyPlanning,
  anyPrebuilt,
  cleanLoadout,
  garageProblems,
  buildCost,
  buildName,
  COST_CAPS,
  ENERGY_CAPS,
  STANDARD_BUILDS,
  standardLoadout,
  MAX_PILOTS,
  PREBUILTS,
  VENUES,
  VENUE_ORDER,
  hashString,
  type Loadout,
  type MatchState,
  type Plan,
  type PlanningMove,
  type Resolution,
} from "../engine";
import { choosePlanWithMoves, playInstants, aiCallsign, PERSONALITIES, DIFFICULTIES, type Personality, type Difficulty } from "../ai/ai";
import type { ClientMsg, RoomPhase, RoomSummary, RoomView, Seat, ServerMsg, Settings } from "./protocol";
import { PILOT_COLORS } from "./protocol";

export interface Conn {
  id: string;
  send(msg: ServerMsg): void;
}

const RESOLVE_WAIT_MS = 45_000; // longest we wait for clients to finish the replay
const AI_STAGGER_MS = 30;

export function cleanName(raw: unknown, fallback = "PILOT"): string {
  const s = String(raw ?? "")
    .toUpperCase()
    .replace(/[^A-Z0-9 \-!?.]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 12);
  return s || fallback;
}

/** The seat id of a set-up room's bot: its place in the list and its name. Scripted matches name their mechs by it. */
export const botSeatId = (i: number, name: string): string => `ai-${i}-${hashString(name).toString(36)}`;

/** A room set up in advance: the career's fights run in a solo room with every seat, build and venue chosen. A bot
 *  with a `script` plays its plan for each round (round 1 first) instead of thinking. */
export interface RoomSetup {
  settings?: Partial<Settings>;
  /** Rivals (and the player's own mech, under `you`). */
  bots: { name: string; color: number; build: string; loadout?: Loadout; mechName?: string; personality?: Personality; difficulty?: Difficulty; script?: Plan[] }[];
  you?: { color?: number; loadout?: Loadout; mechName?: string; build?: string };
  /** Start straight away instead of showing the lobby. */
  autostart?: boolean;
  seed?: number;
  /** Where everyone starts (see startingSpots); the seed's choice by default. */
  turn?: number;
  /** A duel both mechs go out of at once is a draw (career duels). */
  evenOut?: boolean;
  /** Pick up a saved fight where it left off (the start of a round) instead of starting a new one. */
  resume?: MatchState;
}

export class Room {
  readonly id: string;
  private phase: RoomPhase = "lobby";
  private seats: Seat[] = [];
  private conns = new Map<string, { conn: Conn; playerId: string | null }>();
  private spectators = new Map<string, string>(); // connId -> name
  private settings: Settings = { planSeconds: 30, difficulty: "veteran", mode: "cards", venue: "random", garage: "open", mkCap: 2, energyCap: ENERGY_CAPS.at(-1)!, tierCap: 3, costCap: 0, peek: true, lurch: true, empty: "none", roundDraw: 1, recalRule: "both" };
  private setup: RoomSetup | null = null;
  /** Solo hooks: the career saves the match at the start of every round and tallies each one. */
  onPlanning: ((m: MatchState) => void) | null = null;
  onResolved: ((r: Resolution) => void) | null = null;
  private botDifficulty = new Map<string, Difficulty>();
  /** Scripted bots: their plan for each round. */
  private scripts = new Map<string, Plan[]>();
  private match: MatchState | null = null;
  private plans = new Map<string, Plan>();
  private deadline = 0;
  private resolution: (Resolution & { seq: number }) | null = null;
  private seq = 0;
  private matchNo = 0;
  private animDone = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private aiTimers: ReturnType<typeof setTimeout>[] = [];
  private personas = new Map<string, Personality>();
  private botCount = 0;
  lastActive = Date.now();

  constructor(id: string, private now: () => number = Date.now) {
    this.id = id;
  }

  get empty(): boolean {
    return this.conns.size === 0;
  }

  /** The player ids connected right now (a pilot or spectator on two tabs counts once). */
  people(): Set<string> {
    return new Set([...this.conns.values()].map((c) => c.playerId).filter((id): id is string => !!id));
  }

  /** A line for the public room list. */
  summary(): RoomSummary {
    const host = this.seat(this.hostId() ?? "");
    return {
      phase: this.phase,
      people: this.people().size,
      seats: this.seats.length,
      hostName: host?.name ?? "PILOT",
      mode: this.settings.mode,
      venue: this.settings.venue,
      garage: this.settings.garage,
      costCap: this.settings.costCap ?? 0,
      listed: !!this.settings.listed,
    };
  }

  // ---------------------------------------------------------------- connections

  connect(conn: Conn): void {
    this.conns.set(conn.id, { conn, playerId: null });
    this.lastActive = this.now();
  }

  disconnect(connId: string): void {
    const c = this.conns.get(connId);
    this.conns.delete(connId);
    this.spectators.delete(connId);
    this.lastActive = this.now();
    if (!c?.playerId) return this.broadcast();
    const seat = this.seat(c.playerId);
    const stillHere = [...this.conns.values()].some((o) => o.playerId === c.playerId);
    if (seat && !stillHere) {
      if (this.phase === "lobby") this.seats = this.seats.filter((s) => s !== seat);
      else seat.connected = false;
    }
    this.maybeAdvance();
    this.broadcast();
  }

  receive(connId: string, msg: ClientMsg): void {
    const c = this.conns.get(connId);
    if (!c || !msg || typeof msg !== "object") return;
    this.lastActive = this.now();
    if (msg.type === "ping") return c.conn.send({ type: "pong", t: msg.t });
    if (msg.type === "hello") return this.hello(c, msg);
    const me = c.playerId ? this.seat(c.playerId) : undefined;
    const isHost = !!me && me.id === this.hostId();
    switch (msg.type) {
      case "settings":
        if (isHost && this.phase === "lobby") {
          const s = msg.settings ?? {};
          if (typeof s.listed === "boolean") this.settings.listed = s.listed;
          if (typeof s.peek === "boolean") this.settings.peek = s.peek;
          if (typeof s.lurch === "boolean") this.settings.lurch = s.lurch;
          if (s.empty === "refill" || s.empty === "draw" || s.empty === "none") this.settings.empty = s.empty;
          if (s.roundDraw === 0 || s.roundDraw === 1) this.settings.roundDraw = s.roundDraw;
          if (s.recalRule === "both" || s.recalRule === "now" || s.recalRule === "slot") this.settings.recalRule = s.recalRule;
          // 0: no turn timer (the round resolves once every pilot has locked in)
          if (typeof s.planSeconds === "number") this.settings.planSeconds = s.planSeconds <= 0 ? 0 : Math.max(15, Math.min(60, Math.round(s.planSeconds)));
          if (s.difficulty && DIFFICULTIES.includes(s.difficulty)) this.settings.difficulty = s.difficulty;
          if (s.mode === "cards" || s.mode === "classic") this.settings.mode = s.mode;
          if (typeof s.venue === "string" && (s.venue === "random" || VENUES[s.venue])) this.settings.venue = s.venue;
          if (s.garage === "standard" || s.garage === "open") {
            this.settings.garage = s.garage;
            // switching lobby type: everyone goes back to a fair pick
            for (const seat of this.seats)
              if (s.garage === "standard" && seat.build === "garage") this.refit(seat);
          }
          if (typeof s.mkCap === "number") this.settings.mkCap = Math.max(1, Math.min(2, Math.round(s.mkCap)));
          if (typeof s.tierCap === "number") this.settings.tierCap = Math.max(0, Math.min(3, Math.round(s.tierCap)));
          if (typeof s.energyCap === "number") this.settings.energyCap = Math.max(ENERGY_CAPS[0], Math.min(ENERGY_CAPS.at(-1)!, Math.round(s.energyCap)));
          if (typeof s.costCap === "number" && COST_CAPS.includes(s.costCap)) this.settings.costCap = s.costCap;
          // a lower cap sends mechs over it back to a fair pick
          for (const seat of this.seats) {
            const l = this.loadoutOf(seat);
            if (seat.build === "garage" && l && garageProblems(l, this.settings.mkCap, this.settings.energyCap, this.settings.tierCap).length) this.refit(seat);
            else if (!this.affordable(l)) this.refit(seat);
          }
        }
        break;
      case "build": {
        if (this.phase !== "lobby" || typeof msg.build !== "string") break;
        const target = msg.id && isHost ? this.seats.find((x) => x.id === msg.id && x.kind === "ai") : me;
        if (target && STANDARD_BUILDS.includes(msg.build)) {
          if (!this.affordable(standardLoadout(msg.build))) {
            c.conn.send({ type: "error", message: `${buildName(msg.build)} costs ${buildCost(standardLoadout(msg.build)!)} cr; this lobby allows ${this.settings.costCap}` });
            break;
          }
          target.build = msg.build;
          delete target.loadout;
          delete target.mechName;
          if (target === me) target.ready = false;
          if (target.kind === "ai") this.personas.set(target.id, anyPrebuilt(msg.build)?.personality ?? this.personas.get(target.id) ?? "cautious");
        }
        break;
      }
      case "loadout": {
        if (!me || this.phase !== "lobby") break;
        if (this.settings.garage !== "open") {
          c.conn.send({ type: "error", message: "the host allows prebuilts only" });
          break;
        }
        // your own mech, or (the host) a bot's
        const target = msg.id && isHost ? this.seats.find((x) => x.id === msg.id && x.kind === "ai") : msg.id ? undefined : me;
        if (!target) break;
        const l = cleanLoadout(msg.loadout);
        const problems = l ? garageProblems(l, this.settings.mkCap, this.settings.energyCap, this.settings.tierCap, this.settings.costCap ?? 0) : ["that isn't a mech"];
        if (l && !problems.length) {
          if (target === me) target.ready = false;
          target.build = "garage";
          target.loadout = l;
          target.mechName = typeof msg.name === "string" ? cleanName(msg.name, "") || undefined : undefined;
        } else c.conn.send({ type: "error", message: problems[0] });
        break;
      }
      case "planning":
        if (me && this.phase === "planning" && this.match && msg.move && typeof msg.move === "object") {
          const why = applyPlanning(this.match, me.id, msg.move as PlanningMove);
          // the hand changed: whatever was locked in has to be planned again
          if (!why) this.plans.delete(me.id);
          else c.conn.send({ type: "error", message: why });
        }
        break;
      case "addBot":
        if (isHost && this.phase === "lobby") this.addBot();
        break;
      case "removeBot":
        if (isHost && this.phase === "lobby") this.seats = this.seats.filter((s) => !(s.kind === "ai" && s.id === msg.id));
        break;
      case "color":
        if (me && this.phase === "lobby" && Number.isInteger(msg.color) && msg.color >= 0 && msg.color < PILOT_COLORS.length)
          if (!this.seats.some((s) => s.color === msg.color)) me.color = msg.color;
        break;
      case "ready":
        if (me && me.kind === "human" && this.phase === "lobby") me.ready = !!msg.ready;
        break;
      case "start":
        // from the lobby, every other pilot must be ready (the host starting is the host's ready); a rematch needs no ready
        if (isHost && this.phase === "lobby" && !this.unready().length) this.start();
        else if (isHost && this.phase === "over") this.start();
        break;
      case "plan":
        if (me && this.phase === "planning" && this.match) {
          const mech = this.match.mechs.find((m) => m.id === me.id);
          if (mech?.alive) {
            this.plans.set(me.id, sanitizePlan(this.match, mech, msg.plan));
            this.maybeResolve();
          }
        }
        break;
      case "unlock":
        if (me && this.phase === "planning") this.plans.delete(me.id);
        break;
      case "animDone":
        if (this.phase === "resolving" && msg.seq === this.seq && c.playerId) {
          this.animDone.add(c.playerId);
          this.maybeAdvance();
        }
        break;
      case "rematch":
        if (isHost && this.phase === "over") this.toLobby();
        break;
    }
    this.broadcast();
  }

  private hello(c: { conn: Conn; playerId: string | null }, msg: Extract<ClientMsg, { type: "hello" }>): void {
    const playerId = String(msg.playerId ?? "").slice(0, 64) || c.conn.id;
    c.playerId = playerId;
    const name = cleanName(msg.name);
    const existing = this.seat(playerId);
    if (existing) {
      existing.connected = true;
      existing.autopilot = false;
      existing.name = name;
      if (msg.avatar) existing.avatar = String(msg.avatar).slice(0, 300);
    } else if (this.phase === "lobby" && this.seats.length < MAX_PILOTS) {
      this.seats.push({
        id: playerId,
        name: this.uniqueName(name),
        color: this.freeColor(),
        kind: "human",
        connected: true,
        autopilot: false,
        avatar: msg.avatar ? String(msg.avatar).slice(0, 300) : undefined,
        build: this.fairPick(),
      });
      this.applySetupYou(playerId);
    } else if (this.phase === "lobby" && this.seats.some((s) => s.kind === "ai")) {
      // a full lobby with bots: a human bumps the last bot
      const bot = [...this.seats].reverse().find((s) => s.kind === "ai")!;
      this.seats = this.seats.filter((s) => s !== bot);
      this.seats.push({ id: playerId, name: this.uniqueName(name), color: bot.color, kind: "human", connected: true, autopilot: false, build: this.fairPick() });
    } else {
      this.spectators.set(c.conn.id, name);
    }
    this.broadcast();
  }

  // ---------------------------------------------------------------- lobby

  addBot(): void {
    if (this.seats.length >= MAX_PILOTS) return;
    const seed = hashString(`${this.id}:${this.botCount++}`);
    const id = `ai-${seed.toString(36)}`;
    // bots fly a prebuilt within the cost cap, each a different one where possible
    const taken = new Set(this.seats.map((s) => s.build));
    const fair = PREBUILTS.filter((p) => this.affordable(p.loadout));
    const free = fair.filter((p) => !taken.has(p.id));
    const pool = free.length ? free : fair;
    const pb = pool.length ? pool[seed % pool.length] : undefined;
    this.personas.set(id, pb?.personality ?? PERSONALITIES[seed % PERSONALITIES.length]);
    this.seats.push({
      id,
      name: aiCallsign(seed, this.seats.map((s) => s.name)),
      color: this.freeColor(),
      kind: "ai",
      connected: true,
      autopilot: false,
      build: pb?.id ?? "basic",
    });
  }

  /** Within the host's cost cap (or no cap)? */
  private affordable(l: Loadout | undefined): boolean {
    const cap = this.settings.costCap ?? 0;
    return !l || cap <= 0 || buildCost(l) <= cap;
  }

  /** What a pilot flies until they pick: Standard Issue, or the cheap STOCK mech where the cost cap is under that. */
  private fairPick(): string {
    return this.affordable(standardLoadout("standard")) ? "standard" : "basic";
  }

  /** Back to a fair pick within the caps. */
  private refit(seat: Seat): void {
    seat.build = this.fairPick();
    delete seat.loadout;
    delete seat.mechName;
  }

  /** Set a room up in advance (career fights). Seats are filled as soon as the player says hello. */
  /** Single player: no turn timer. Take as long as you like. */
  untimed(): void {
    this.settings.planSeconds = 0;
  }

  configure(setup: RoomSetup): void {
    this.setup = setup;
    Object.assign(this.settings, setup.settings ?? {});
    this.seats = this.seats.filter((s) => s.kind === "human");
    this.scripts.clear();
    setup.bots.forEach((b, i) => {
      const id = botSeatId(i, b.name);
      if (b.script) this.scripts.set(id, b.script);
      this.personas.set(id, b.personality ?? anyPrebuilt(b.build)?.personality ?? "cautious");
      if (b.difficulty) this.botDifficulty.set(id, b.difficulty);
      this.seats.push({ id, name: b.name, color: b.color, kind: "ai", connected: true, autopilot: false, build: b.loadout ? "garage" : b.build, loadout: b.loadout, mechName: b.mechName });
    });
  }

  private applySetupYou(playerId: string): void {
    const you = this.setup?.you;
    const seat = this.seat(playerId);
    if (!you || !seat) return;
    if (you.color !== undefined) {
      const clash = this.seats.find((s) => s !== seat && s.color === you.color);
      if (clash) clash.color = seat.color;
      seat.color = you.color;
    }
    if (you.loadout) (seat.build = "garage"), (seat.loadout = you.loadout);
    else if (you.build) seat.build = you.build;
    seat.mechName = you.mechName;
    if (this.setup?.autostart) queueMicrotask(() => this.phase === "lobby" && (this.setup?.resume ? this.resumeMatch(this.setup.resume) : this.start()));
  }

  private freeColor(): number {
    for (let i = 0; i < PILOT_COLORS.length; i++) if (!this.seats.some((s) => s.color === i)) return i;
    return 0;
  }

  private uniqueName(name: string): string {
    let n = name, i = 2;
    while (this.seats.some((s) => s.name === n)) n = `${name.slice(0, 10)} ${i++}`;
    return n;
  }

  private hostId(): string | null {
    return this.seats.find((s) => s.kind === "human" && s.connected)?.id ?? null;
  }

  private seat(id: string): Seat | undefined {
    return this.seats.find((s) => s.id === id);
  }

  /** The pilots the host is waiting on: connected people, other than the host, who haven't readied up. */
  unready(): Seat[] {
    const host = this.hostId();
    return this.seats.filter((s) => s.kind === "human" && s.connected && s.id !== host && !s.ready);
  }

  private toLobby(): void {
    this.clearTimers();
    this.phase = "lobby";
    for (const s of this.seats) s.ready = false;
    this.match = null;
    this.resolution = null;
    this.plans.clear();
    // dropped pilots lose their seat; spectators take free seats
    this.seats = this.seats.filter((s) => s.kind === "ai" || s.connected);
    for (const [connId, name] of this.spectators) {
      const c = this.conns.get(connId);
      if (!c?.playerId || this.seats.length >= MAX_PILOTS) continue;
      this.seats.push({ id: c.playerId, name: this.uniqueName(name), color: this.freeColor(), kind: "human", connected: true, autopilot: false, build: this.fairPick() });
      this.spectators.delete(connId);
    }
  }

  start(): void {
    if (this.seats.length < 2) return;
    this.clearTimers();
    for (const s of this.seats) s.ready = false;
    this.matchNo++;
    const seed = this.setup?.seed ?? hashString(`${this.id}:${this.matchNo}:${Date.now()}`);
    const loadouts: Record<string, Loadout> = {};
    for (const s of this.seats) {
      const l = this.loadoutOf(s);
      if (l) loadouts[s.id] = l;
    }
    const venue = this.settings.venue === "random" ? VENUE_ORDER[seed % VENUE_ORDER.length] : this.settings.venue;
    this.match = newMatch(
      this.seats.map((s) => s.id),
      seed,
      {},
      this.settings.mode,
      { loadouts, venue, turn: this.setup?.turn ?? seed % 997, rails: true, evenOut: !!this.setup?.evenOut, peek: !!this.settings.peek, lurch: this.settings.lurch !== false, empty: this.settings.empty ?? "none", roundDraw: this.settings.roundDraw === 0 ? 0 : 1, recalRule: this.settings.recalRule ?? "both" },
    );
    this.resolution = null;
    this.beginPlanning();
  }

  /** Carry on a saved match from the start of its round. Seats must match the match's mechs. */
  resumeMatch(m: MatchState): void {
    if (!m.mechs.every((mech) => this.seat(mech.id))) return this.start();
    this.clearTimers();
    this.matchNo++;
    this.match = structuredClone(m);
    this.resolution = null;
    this.beginPlanning();
  }

  /** What a seat flies: their own mech (Open Garage or a career fight), a prebuilt, or a stock frame. */
  private loadoutOf(s: Seat): Loadout | undefined {
    if (this.settings.mode !== "cards") return undefined;
    if (s.build === "garage" && s.loadout) return s.loadout;
    return standardLoadout(s.build);
  }

  // ---------------------------------------------------------------- the round loop

  private beginPlanning(): void {
    this.phase = "planning";
    this.plans.clear();
    if (this.match) this.onPlanning?.(this.match);
    // no timer: the round waits for every pilot to lock in
    const secs = this.settings.planSeconds;
    this.deadline = secs > 0 ? this.now() + secs * 1000 : 0;
    if (secs > 0) this.setTimer(secs * 1000, () => this.resolve());
    // bots and autopilots plan one at a time so a server with several rooms never stalls for long
    const fliers = this.seats.filter((s) => s.kind === "ai" || s.autopilot);
    fliers.forEach((s, i) => {
      this.aiTimers.push(
        setTimeout(() => {
          if (this.phase !== "planning" || !this.match) return;
          const mech = this.match.mechs.find((m) => m.id === s.id);
          if (!mech?.alive || this.plans.has(s.id)) return;
          this.plans.set(s.id, this.aiPlan(s.id));
          this.maybeResolve();
          this.broadcast();
        }, 400 + i * AI_STAGGER_MS),
      );
    });
  }

  private aiPlan(id: string): Plan {
    const script = this.scripts.get(id);
    if (script) return structuredClone(script[this.match!.round - 1] ?? [{ kind: "idle" }, { kind: "idle" }]);
    const seat = this.seat(id);
    const difficulty = seat?.kind === "human" ? "veteran" : this.botDifficulty.get(id) ?? this.settings.difficulty;
    // Instants first: they change the hand the plan is built from
    playInstants(this.match!, id, (mv) => applyPlanning(this.match!, id, mv));
    return choosePlanWithMoves(
      this.match!,
      id,
      { difficulty, personality: this.personas.get(id), seed: hashString(`${this.id}:${this.matchNo}:${this.match!.round}:${id}`) },
      (mv) => applyPlanning(this.match!, id, mv),
    );
  }

  private alivePilots(): Seat[] {
    if (!this.match) return [];
    const alive = new Set(this.match.mechs.filter((m) => m.alive).map((m) => m.id));
    return this.seats.filter((s) => alive.has(s.id));
  }

  /** Resolve early once everyone who can plan has locked in. */
  private maybeResolve(): void {
    if (this.phase !== "planning") return;
    const waiting = this.alivePilots().filter((s) => !this.plans.has(s.id) && (s.kind === "ai" || s.autopilot || s.connected));
    if (!waiting.length) this.resolve();
  }

  private resolve(): void {
    if (this.phase !== "planning" || !this.match) return;
    this.clearTimers();
    // pilots who never locked in: the autopilot flies a dropped pilot; a present one just holds
    for (const s of this.alivePilots()) {
      if (this.plans.has(s.id)) continue;
      if (s.kind === "ai" || s.autopilot) this.plans.set(s.id, this.aiPlan(s.id));
      else if (!s.connected) {
        s.autopilot = true; // they missed a round: the AI takes the stick from now on
        this.plans.set(s.id, this.aiPlan(s.id));
      }
    }
    const res = resolveRound(this.match, Object.fromEntries(this.plans));
    this.match = res.after;
    this.onResolved?.(res);
    this.resolution = { ...res, seq: ++this.seq };
    this.phase = "resolving";
    this.animDone.clear();
    this.setTimer(RESOLVE_WAIT_MS, () => this.advance());
    this.broadcast();
  }

  private maybeAdvance(): void {
    if (this.phase !== "resolving") return;
    const watchers = [...this.conns.values()].map((c) => c.playerId).filter((id): id is string => !!id);
    if (watchers.every((id) => this.animDone.has(id))) this.advance();
  }

  private advance(): void {
    if (this.phase !== "resolving" || !this.match) return;
    this.clearTimers();
    if (this.match.over) this.phase = "over";
    else this.beginPlanning();
    this.broadcast();
  }

  private setTimer(ms: number, fn: () => void): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(fn, ms);
  }

  private clearTimers(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.aiTimers.forEach(clearTimeout);
    this.aiTimers = [];
  }

  // ---------------------------------------------------------------- dev commands (local rooms only)

  /** The first human seat: the player in a solo or career fight. */
  devYou(): string {
    return this.seats.find((s) => s.kind === "human")?.id ?? "";
  }

  /** Change the match in place; with `resolveNow`, play the round at once (mechs at 0 Structure just hold). */
  devPoke(fn: (m: MatchState) => void, resolveNow = true): string {
    if (!this.match || this.phase !== "planning") return "wait for the planning phase";
    fn(this.match);
    if (resolveNow) {
      for (const m of this.match.mechs) if (m.alive && m.hp <= 0) this.plans.set(m.id, {} as Plan);
      this.resolve();
      return "resolved the round";
    }
    this.broadcast();
    return "done";
  }

  dispose(): void {
    this.clearTimers();
  }

  // ---------------------------------------------------------------- views

  /** The room as `viewer` may see it: rivals' hands and every draw order are face down. */
  view(viewer = ""): RoomView {
    return {
      roomId: this.id,
      phase: this.phase,
      hostId: this.hostId(),
      settings: { ...this.settings },
      seats: this.seats.map((s) => ({ ...s })),
      spectators: [...this.spectators.values()],
      match: this.match && redactState(this.match, viewer),
      planMsLeft: this.phase === "planning" && this.deadline ? Math.max(0, this.deadline - this.now()) : 0,
      locked: this.phase === "planning" ? [...this.plans.keys()] : [],
      resolution: this.resolution && { ...redactResolution(this.resolution, viewer), seq: this.resolution.seq },
      matchNo: this.matchNo,
    };
  }

  broadcast(): void {
    for (const { conn, playerId } of this.conns.values()) {
      const you = playerId ?? conn.id;
      conn.send({ type: "state", you, room: this.view(you) });
    }
  }
}
