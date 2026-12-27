import "./style.css";
import {
  type Action,
  type Hex,
  type MatchState,
  type Mech,
  type Plan,
  CARDS,
  MOVE_ORDER,
  key,
  eq,
  newMatch,
  distance,
  handCounts,
  HIDDEN,
  IDLE,
  cardRules,
  type CardId,
  boardOf,
  sanitizePlan,
  slotFrames,
  type SlotFrame,
  footprint,
  isInstant,
  instantProblem,
  recalProblem,
  recalDraws,
  emptyRule,
  roundDraw,
  recalRule,
  commitSlots,
  recalPlan,
  isRecal,
  LURCH,
  echoable,
  pinnedIn,
  movesYou,
  costOf,
  extraKind,
  extraAllows,
  cardLevel,
  aimOf,
  pushPaths,
  dropsNow,
  dropCountdown,
  railsUp,
  plannedEnd,
  RULES,
  applyTuning,
  hasLocalTuning,
  type PlanningMove,
  type Resolution,
  PREBUILTS,
  VENUES,
  VENUE_ORDER,
  LEAGUE_ORDER,
  radiusFor,
  type League,
  kitOf,
  FRAMES,
  standardLoadout,
  buildName,
  buildCost,
  COST_CAPS,
  handLimit,
  idleName,
  type DrawEntry,
  hypeLines,
  SELF_DESTRUCT,
  bareLoadout,
} from "../engine";
import type { RoomView, ServerMsg, Seat, Settings } from "../net/protocol";
import { PILOT_COLORS, COLOR_NAMES } from "../net/protocol";
import { View, type Rect, inRect } from "./view";
import { Scene, mechSprite, drawPortrait, visLook, lookOf } from "./scene";
import { Juice } from "./juice";
import { UI, C, drawIcon, shade } from "./ui";
import { drawText, measure, wrap } from "./gfx/font";
import { ResolutionPlayer } from "./player";
import { markPlan, drawPlan, drawPushes, pushWord, badge, ghostPlate, type PlanView } from "./telegraph";
import { aimChoices, needsAim, type Choice } from "./aim";
import { sfx, unlockAudio, isMuted, setMuted, getMusicVolume, setMusicVolume, getSfxVolume, setSfxVolume, setHushed } from "./audio";
import { setMusic, unlockMusic, type Track } from "./music";
import { type Connection, LocalConnection, WsConnection, wsUrl, wakeServer, SERVER_URL } from "./net";
import { PeerHostConnection, PeerGuestConnection, lobby, cleanCode, ROOM_CAPACITY } from "./p2p";
import { inDiscord, discordLogin, type DiscordIdentity } from "./discord";
import { RemoteCareerStore } from "./careerstore";
import { LocalBuildStore, RemoteBuildStore, type BuildStore } from "./buildstore";
import { Hangar } from "./hangar";
import { DemoMatch } from "./demo";
import { clip } from "./careerwidgets";
import { drawVenueMap, venueMapSize } from "./venuemap";
import { MECH_OX, MECH_OY } from "./gfx/sprites";
import { DIFFICULTIES, type Difficulty } from "../ai/ai";
import { Cinematic, IDLE_SECONDS } from "./cinematic";
import { Stage } from "./stage/stage";
import { type Cam3, regularCam, lerpCam3, pickGround, projectTo, toWorld } from "./stage/camera";
import { ViewCam } from "./viewcam";
import { type Clip, knockouts, highlights } from "./replays";
import { roundLog, hurtsOf, howOut, type LogLine } from "./combatlog";
import { load, save } from "./store";
import { prefs, setSpeed, setReplays, SPEEDS, REPLAY_MODES } from "./prefs";
import { HandUI, SD_W } from "./hand";
import { icon as cardIcon, iconOf } from "./cardart";
import { Cutscene, drawCoach, drawPointer, forTouch } from "./cutscene";
import { ArtLayer, preloadPortraits } from "./portraits";
import { portraitOf, CHARACTERS, scriptProblems } from "../story/script";
import { CALL_KINDS } from "./commentary";
import { CALL_CPS } from "./juice";
import { Tutor } from "./tutor";
import { HEX_W, HEX_H } from "./gfx/sprites";
import { loadLocalTuning } from "./tuningstore";

// the balance editor's changes (tuning.html), before anything reads a card, part or frame
applyTuning(loadLocalTuning());

/** Action replays play at this speed: slow enough to see the blow, quick enough to keep the show moving. */
const REPLAY_SPEED = 0.75;
/** Seconds the right button is held to skip a replay: long enough that a right-click to cancel never does it. */
const SKIP_HOLD = 0.5;
/** How far the Self Destruct guard turns on its hinge, in degrees: past upright, so it stands above the switch. */
const SD_FLIP = 140;

/**
 * A card rule the host may bend for one match, in the lobby's EXPERIMENTAL SETTINGS: its choices, the first standard.
 * The toggle steps through them.
 */
interface Experiment {
  name: string;
  get(s: Settings): string;
  options: { v: string; label: string; text: string; set: Partial<Settings> }[];
}

const EXPERIMENTS: Experiment[] = [
  {
    name: "EMPTY HAND",
    get: (s) => s.empty ?? (s.refill === false ? "none" : "refill"),
    options: [
      { v: "none", label: "NOTHING", text: "AN EMPTY HAND WAITS FOR THE ROUND'S DRAW.", set: { empty: "none" } },
      { v: "refill", label: "REFILL", text: "PLAY OUT YOUR HAND AND YOU DRAW BACK UP TO FULL AT ROUND END.", set: { empty: "refill" } },
      { v: "draw", label: "DRAW 1", text: "WHENEVER YOUR HAND RUNS OUT, EVEN MID-TURN, YOU DRAW YOUR TOP CARD AT ONCE.", set: { empty: "draw" } },
    ],
  },
  {
    name: "ROUND DRAW",
    get: (s) => String(s.roundDraw === 0 ? 0 : 1),
    options: [
      { v: "1", label: "1", text: "EVERYONE DRAWS 1 CARD AT THE END OF EACH ROUND.", set: { roundDraw: 1 } },
      { v: "0", label: "0", text: "NO DRAW AT ROUND END. ONLY KIT, THE EMPTY HAND RULE AND RECALIBRATE DRAW.", set: { roundDraw: 0 } },
    ],
  },
  {
    name: "RECAL",
    get: (s) => s.recalRule ?? "both",
    options: [
      { v: "both", label: "2 ACTIONS", text: "TAKES BOTH ACTIONS. AT ROUND END: REPAIR 1, DISCARD THE MARKED CARDS, DRAW UP TO FULL.", set: { recalRule: "both" } },
      { v: "now", label: "SLOT 1 NOW", text: "TAKES YOUR FIRST FREE ACTION. DISCARD AND DRAW UP AT ONCE: CAN'T BE TAKEN BACK.", set: { recalRule: "now" } },
      { v: "slot", label: "1 ACTION", text: "TAKES EITHER ACTION. DISCARD AND DRAW UP AT ROUND END. NO REPAIR.", set: { recalRule: "slot" } },
    ],
  },
  {
    name: "LURCH",
    get: (s) => (s.lurch === false ? "off" : "on"),
    options: [
      { v: "on", label: "ON", text: "RIGHT-CLICK (OR HOLD) ANY CARD TO PLAY IT AS LURCH: 1 AP, MOVE 1, AFTER STRIKES.", set: { lurch: true } },
      { v: "off", label: "OFF", text: "CARDS PLAY ONLY AS THEMSELVES.", set: { lurch: false } },
    ],
  },
  {
    name: "NEXT CARD",
    get: (s) => (s.peek === false ? "hidden" : "shown"),
    options: [
      { v: "shown", label: "SHOWN", text: "EVERY PILOT SEES THE TOP CARD OF THEIR OWN DECK.", set: { peek: true } },
      { v: "hidden", label: "HIDDEN", text: "DECKS STAY FACE DOWN.", set: { peek: false } },
    ],
  },
];

/** An experiment's current choice. */
/** What each AI level plays like, for the lobby. */
const AI_NOTE: Record<Difficulty, string> = {
  rookie: "ROOKIE: SWINGS AT WHERE YOU STAND. KEEP MOVING.",
  veteran: "VETERAN: READS YOUR HAND AND PLANS AROUND WHAT YOU MIGHT DO.",
  ace: "ACE: LOOKS FURTHER AHEAD AND COUNTS YOUR CARDS.",
};
const expPick = (e: Experiment, s: Settings) => e.options.find((o) => o.v === e.get(s)) ?? e.options[0];

/** The experimental rules a room has changed from the standard ones, as short labels. */
const expChanges = (s: Settings): string[] => EXPERIMENTS.filter((e) => expPick(e, s) !== e.options[0]).map((e) => `${e.name} ${expPick(e, s).label}`);
import { drawInspect } from "./inspect";
import { CareerUI } from "./careerui";
import type { HubBackdrop } from "./hubbackdrop";
import { loadoutOf, STARTER } from "../career/career";
import { runDev, type DevHost } from "./dev";

type Screen = "title" | "online" | "connecting" | "room" | "error" | "career";

type Overlay = (c: CanvasRenderingContext2D) => void;
/** Board overlays: `flat` for the pixel board, and the same split for the 3D view into what lies on the deck and
 *  what stands in the air. */
interface Overlays {
  flat: Overlay[];
  ground: Overlay[];
  air: Overlay[];
}

/** The page's address without its query: invite links add ?room=CODE to it. */
const pageUrl = () => `${location.origin}${location.pathname}`;

function storedId(): string {
  let id = load("hp.playerId");
  if (!id) {
    id = `p:${crypto.randomUUID?.() ?? Math.random().toString(36).slice(2)}`;
    save("hp.playerId", id);
  }
  return id;
}

class App {
  view: View;
  ui: UI;
  scene: Scene;
  juice = new Juice();
  /** Painted art (portraits, the cutscenes' box) at the screen's full resolution, over the game's canvas. */
  art: ArtLayer;
  sceneCanvas = document.createElement("canvas");
  sctx: CanvasRenderingContext2D;
  screen: Screen = "title";
  error = "";
  conn: Connection | null = null;
  you = "";
  room: RoomView | null = null;
  playedSeq = 0;
  matchNo = -1;
  player: ResolutionPlayer | null = null;
  pendingAnimDone = 0;
  /**
   * The orders being planned. `slots` holds what the pilot chose for each slot (null: empty); windups, charges and
   * spent Instants are worked out from the match (see draft()). `move` is the card being aimed, `partial` what has
   * been picked so far for a card that needs several plates; `of`, for a LURCH, the hand card flipped to play it.
   * `saved`: the slots as they were when a RECALIBRATE was ordered (it fills both), put back if it's taken back.
   */
  plan: {
    slots: (Action | null)[];
    sel: number;
    move: CardId | null;
    of: CardId | null;
    partial: Action | null;
    round: number;
    sent: string;
    saved: (Action | null)[] | null;
    /** Marking cards to discard for a RECALIBRATE that isn't in both slots: a one-action one ("slot" rule), or one
     *  about to be made at once ("now" rule, with the marks in `toss` until CONFIRM). */
    marking?: boolean;
    toss?: CardId[];
    /** The "draw" EmptyRule: the cards last sent to be committed, so they're sent once. */
    committed?: string;
  } = {
    slots: [null, null],
    sel: 0,
    move: null,
    of: null,
    partial: null,
    round: -1,
    sent: "",
    saved: null,
  };
  planDeadline = 0;
  lastTick = -1;
  elims: string[] = [];
  playerId = storedId();
  name = load("hp.name") || `PILOT ${Math.floor(Math.random() * 90 + 10)}`;
  discord = inDiscord();
  roomCode = "";
  showHelp = false;
  /** The combat log is open, on this round of the match (an index into the history), scrolled this far. */
  logAt: number | null = null;
  private logScroll = 0;
  /** How you went out in the match whose history this is, for the results. */
  private outNote: { of: unknown; text: string | null } | null = null;
  /** The last round's log, worked out once, and when planning after it began. */
  private lastLog: { seq: number; lines: LogLine[]; at: number } | null = null;
  /** The lobby's EXPERIMENTAL SETTINGS panel is open. */
  expOpen = false;
  /** Where the lobby's EXPERIMENTAL button and the panel's toggles were last drawn (for the browser test). */
  expRects: { button: Rect | null; toggles: Rect[] } = { button: null, toggles: [] };
  /** The lobby's venue picker is open, on this league's page (or the random venues'). */
  venueOpen = false;
  venueTab: League | "random" = "pit";
  /** The settings panel (sound, round speed, action replays) is open over the screen. */
  audioPanel = false;
  copied = 0;
  /** The AI match playing behind the menus. */
  demo: DemoMatch;
  /** The crowd: it builds with what happens in a round, not with time. Each round's replay starts from where the last
   *  left it, cooled a notch, and climbs with the hits, knockouts and hype the round brings. */
  hype = 0;
  private hypeBase = 0;
  last = performance.now();
  input: HTMLInputElement | null = null;
  cine = new Cinematic();
  /** The 3D stage: made the first time it's needed; null where WebGL2 can't run it. */
  stage: Stage | null | undefined = undefined;
  /** The career hub's hangar backdrop: three.js, fetched the first time the hub opens. Null where it can't run. */
  hub: HubBackdrop | null | undefined = undefined;
  private hubLoading = false;
  /** Play in 3D (the stage draws the board) or on the flat pixel board. Saved per browser. */
  view3d = load("hp.view3d") !== "0";
  /** The idle cinematic: after a while with no input the broadcast cameras take over (kept between visits). */
  cineOn = load("hp.cine") !== "0";
  /** The player hid the interface (H, or the eye button): just the board. Action replays always hide it. */
  uiHidden = false;
  /** The lobby control last tapped, whose tip shows for a few seconds on a touch screen. */
  lobbyTip = { key: "", until: 0 };
  /** When the pointer last moved, for the "show UI" button that fades out while the interface is hidden. */
  private stirred = 0;
  /** 0 = flat, 1 = 3D: eases across when the view is switched. */
  m3 = 0;
  /** The player's camera in the 3D view. */
  vcam = new ViewCam();
  /** The 3D view's zoom to fill the arena with what's left of the deck (eases in as rings fall). */
  fitZoom = 1;
  /** What the replay on screen is: the round just resolved, a rewatch of the last one, or action replays. */
  replayKind: "live" | "rewatch" | "clips" = "live";
  /** Every round of this match so far, for the action replays and the highlights at the end. */
  history: (Resolution & { seq: number })[] = [];
  /** Action replays playing: the list, which one, how long since its moment, and whether the round they follow
   *  still has to be reported as watched. */
  /**
   * Action replays playing: the clips, the one on now, how long it has held on the aftermath, whether it's the end-of
   * match reel, and the round it follows. `intro`: seconds the board holds still while the cameras get into place
   * (and the announcer calls it); `line` is the announcer's call, `lineT` how long it has been up.
   */
  clips: { list: Clip[]; at: number; hold: number; reel: boolean; seq: number | null; intro: number; line: string | null; sub: string; lineT: number } | null = null;
  /** The Self Destruct warning is up. */
  sdAsk = false;
  /** The Self Destruct switch's guard is flipped up (the skull can be pressed), and how far it has turned (0-1). */
  sdGuard = false;
  private sdFlip = 0;
  /** Classic panel: where the switch sits this frame, right of LOCK IN (null while that isn't up). */
  private sdClassic: Rect | null = null;
  /** This frame's step, for things animated while drawing. */
  private dt = 0;
  /** Fast-forward: a replay plays at 2x while the left button (or space) is held. ffPress: the press can do it. */
  ff = false;
  private ffPress = false;
  /** Once no human is fighting, a right-button hold plays the AIs' replays at 5x, with the effects muted. */
  ff5 = false;
  /** Otherwise a right-button hold skips the replay: how far the hold has got (0-1), and held on since one skipped. */
  skipHold = 0;
  private skipLatch = false;
  /** SKIP TO THE RESULT: you're out and only AIs are left, so every round of theirs goes by unseen. */
  rushing = false;
  swallowPointer = false;
  swallowKeys = false;
  handUI: HandUI;
  /** The pilot whose info panel is open. */
  inspect: string | null = null;
  private inspectWas: string | null = null;
  career: CareerUI;
  /** The story's scenes: they play over anything. */
  story: Cutscene;
  /** The first bout's coach. */
  tutor: Tutor;
  /** Self Destruct pressed in the first bout: the mechanic has words. */
  private sdJokes = 0;
  /** The room on screen is a career fight. */
  careerFight = false;
  /** Lobby: the hangar, where a seat picks or designs what it flies. */
  hangar: Hangar;
  /** Your saved builds: this browser's outside Discord, your account's inside it. */
  builds: BuildStore = new LocalBuildStore();
  /** A line from the server (a refused mech, a refused order). */
  notice = { text: "", at: -10 };
  /** Signed in through Discord: who, and which activity room to go back to. */
  discordMe: DiscordIdentity | null = null;

  constructor() {
    const canvas = document.getElementById("game") as HTMLCanvasElement;
    this.view = new View(canvas);
    this.ui = new UI(this.view);
    this.sctx = this.sceneCanvas.getContext("2d")!;
    this.scene = new Scene(this.view.W, this.view.H);
    this.demo = new DemoMatch(this.scene, (id) => this.colorOf(id));
    this.handUI = this.makeHand();
    this.art = new ArtLayer(this.view);
    preloadPortraits();
    // a typo in story/script.txt: say where (the scene still plays without the line)
    const sp = scriptProblems(CALL_KINDS);
    if (sp.length) console.warn(`story/script.txt:\n${sp.join("\n")}`);
    this.story = new Cutscene({
      view: this.view,
      ui: this.ui,
      layer: this.art,
      pointAt: (name) => this.pointAt(name),
      keepClear: () => {
        if (this.screen === "career") return this.career.nextTarget();
        // on a phone the board leaves plenty of room above the hand the scene is talking about
        const L = this.view.layout;
        return this.screen === "room" && this.handActive() && L.portrait ? L.hand : null;
      },
      backdropShowing: () => !!this.hub && this.hub.canvas.style.display === "block",
    });
    this.tutor = this.makeTutor();
    this.career = new CareerUI({
      view: this.view,
      ui: this.ui,
      time: () => this.scene.time,
      get playerId() {
        return app.playerId;
      },
      get defaultName() {
        return app.name;
      },
      editText: (r, initial, max, done, placeholder) => this.editText(r, initial, max, done, placeholder),
      fight: (setup, pilot, hooks) => {
        this.roomCode = "";
        this.careerFight = true;
        this.connect(new LocalConnection({ type: "hello", playerId: this.playerId, name: pilot }, 0, { setup, ...hooks }));
      },
      // Discord players have no title screen: back to the activity's lobby
      exit: () => (this.discordMe ? this.joinDiscordRoom() : (this.screen = "title")),
      story: (id, vars, done) => this.story.play(id, vars, done),
      storyBusy: () => this.story.active,
    });
    const app = this;
    this.hangar = new Hangar({
      view: this.view,
      ui: this.ui,
      time: () => this.scene.time,
      room: () => this.room,
      you: () => this.you,
      send: (msg) => this.conn?.send(msg),
      builds: () => this.builds,
      careerMechs: () => {
        const s = this.room?.settings;
        return s ? this.career.garageMechs(s.mkCap, s.energyCap, s.tierCap ?? 3) : [];
      },
      unlockedBosses: () => this.career.unlockedBosses(),
      editText: (r, initial, max, done) => this.editText(r, initial, max, done),
      typing: () => !!this.input,
    });
    this.view.onResize = () => this.onResize();
    this.onResize();
    window.addEventListener(
      "pointerdown",
      () => {
        unlockAudio();
        unlockMusic();
      },
      { passive: true },
    );
    window.addEventListener("keydown", () => {
      unlockAudio();
      unlockMusic();
    });
    // anything the player does counts as being back: taps, keys, a moving mouse, the wheel
    window.addEventListener("pointerdown", () => this.onInput("pointer"), { capture: true, passive: true });
    window.addEventListener("keydown", () => this.onInput("key"), { capture: true });
    window.addEventListener("pointermove", (e) => e.pointerType === "mouse" && this.onInput("move"), { passive: true });
    window.addEventListener("wheel", () => this.onInput("move"), { passive: true });
    // dev commands: ` opens the console; window.hpdev("help") from the browser console does the same
    window.addEventListener("keydown", (e) => {
      if ((e.key === "`" || e.key === "~") && !this.input) {
        e.preventDefault();
        this.openDev();
      }
    });
    (window as unknown as { hpdev: (line: string) => string[] }).hpdev = (line) => this.dev(line);
    if (this.discord) {
      wakeServer();
      void this.startDiscord();
    } else {
      // online rooms run peer to peer: start looking for public ones straight away
      lobby.start();
      const room = new URLSearchParams(location.search).get("room");
      if (room) this.joinRoom(room);
    }
    requestAnimationFrame((t) => this.frame(t));
  }

  onResize(): void {
    this.sceneCanvas.width = this.view.W;
    this.sceneCanvas.height = this.view.H;
    this.sctx.imageSmoothingEnabled = false;
    this.scene.setArena(this.view.layout.arena, this.view.W, this.view.H);
    if (!this.player || this.player.done) this.scene.relayout(this.room?.match ?? (this.screen === "room" ? null : this.demo.shown), (id) => this.colorOf(id));
    this.juice.focusX = this.view.W / 2;
    this.juice.focusY = this.view.H / 2;
    if (this.stage) this.sizeStage(this.stage);
    if (this.hub) this.sizeHub(this.hub);
  }

  sizeHub(hb: HubBackdrop): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 4), v = this.view;
    hb.resize((v.W * v.scale) / dpr, (v.H * v.scale) / dpr, dpr);
  }

  /** The career hub shows the pilot's mech in its hangar bay, and so do story scenes set in the workshop; everything
   *  else keeps the backdrop match. */
  hubBackdrop(): HubBackdrop | null {
    const c = this.career.career;
    const want = (this.screen === "career" && this.career.page === "hub" && !!c) || this.story.backdrop === "workshop";
    if (!want) {
      if (this.hub) this.hub.canvas.style.display = "none";
      return null;
    }
    if (this.hub === undefined && !this.hubLoading) {
      this.hubLoading = true;
      import("./hubbackdrop")
        .then(({ createHubBackdrop }) => {
          const hb = createHubBackdrop();
          if (hb) {
            Object.assign(hb.canvas.style, { position: "fixed", left: "0", top: "0", zIndex: "0", pointerEvents: "none" });
            this.view.canvas.parentElement?.insertBefore(hb.canvas, this.view.canvas);
            this.sizeHub(hb);
          }
          this.hub = hb;
        })
        .catch(() => (this.hub = null));
    }
    if (!this.hub) return null;
    // a story scene stages it: alone in the workshop, and the mech idling once it's been powered on
    const scene = this.story.backdrop === "workshop";
    this.hub.setStage({ alone: scene && this.story.staging.includes("alone"), live: this.story.cueAge("power on") });
    if (c) this.hub.setMech(loadoutOf(c), c.color);
    else this.hub.setMech(bareLoadout(STARTER), 0);
    this.hub.canvas.style.display = "block";
    return this.hub;
  }

  /** The cinematic stage, made on first use and laid exactly under the game canvas. */
  getStage(): Stage | null {
    if (this.stage !== undefined) return this.stage;
    const st = (this.stage = Stage.create());
    this.cine.gl = !!st;
    if (st) {
      st.canvas.id = "cine";
      this.view.canvas.parentElement?.insertBefore(st.canvas, this.view.canvas);
      this.sizeStage(st);
    }
    return st;
  }

  sizeStage(st: Stage): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 4);
    const v = this.view;
    st.resize((v.W * v.scale) / dpr, (v.H * v.scale) / dpr, v.W * v.scale, v.H * v.scale);
  }

  // ------------------------------------------------------------------------------------------ network

  async startDiscord(): Promise<void> {
    this.screen = "connecting";
    try {
      const me = await discordLogin();
      this.discordMe = me;
      this.playerId = me.playerId;
      this.name = me.name;
      // careers follow the Discord account: they live on the game server
      this.career.store = new RemoteCareerStore("/.proxy/api", me.token);
      // and so do their saved builds
      this.builds = new RemoteBuildStore("/.proxy/api", me.token);
      this.joinDiscordRoom();
    } catch (err) {
      this.screen = "error";
      this.error = String((err as Error)?.message ?? err);
    }
  }

  joinDiscordRoom(): void {
    const me = this.discordMe!;
    this.roomCode = "";
    this.careerFight = false;
    this.connect(new WsConnection(wsUrl(me.room, true), { type: "hello", playerId: me.playerId, name: me.name, avatar: me.avatar }));
  }

  /** Discord: step out of the activity's lobby into career mode (the lobby keeps going without you). */
  openCareer(): void {
    this.conn?.close();
    this.conn = null;
    this.room = null;
    this.player = null;
    this.hangar.close();
    this.showHelp = false;
    this.expOpen = false;
    this.venueOpen = false;
    this.career.open();
    this.screen = "career";
  }

  connect(c: Connection): void {
    this.conn?.close();
    this.conn = c;
    this.room = null;
    this.player = null;
    this.matchNo = -1;
    this.screen = "connecting";
    c.onStatus = (s) => {
      if (this.conn !== c) return;
      if (s === "open" && c instanceof PeerHostConnection) {
        this.roomCode = c.code;
        history.replaceState(null, "", `?room=${c.code}`);
      }
      if (s === "open" && this.screen === "connecting") this.screen = "room";
      if (s === "closed" && this.screen === "room" && !c.local) this.notice = { text: "LINK TO THE HOST LOST. RECONNECTING...", at: this.scene.time };
    };
    c.onFail = (why) => {
      if (this.conn !== c) return;
      this.conn = null;
      this.room = null;
      this.player = null;
      this.hangar.close();
      this.inspect = null;
      this.error = why;
      this.screen = "error";
      history.replaceState(null, "", location.pathname);
      this.backToMenus();
    };
    // a closed connection can still have messages in flight: drop them
    c.onMessage = (m) => this.conn === c && this.onMessage(m);
  }

  hello() {
    return { type: "hello" as const, playerId: this.playerId, name: this.name };
  }

  solo(): void {
    this.roomCode = "";
    this.connect(new LocalConnection(this.hello(), 3));
  }

  /** Join an online room by its code: a direct link to the host's browser. */
  joinRoom(code: string): void {
    code = cleanCode(code);
    if (!code) return;
    this.roomCode = code;
    this.careerFight = false;
    history.replaceState(null, "", `?room=${code}`);
    this.connect(new PeerGuestConnection(code, this.hello()));
  }

  /** Host an online room in this tab: public rooms show in everyone's room list, private ones are joined by code. */
  hostRoom(listed: boolean): void {
    this.roomCode = "";
    this.careerFight = false;
    this.connect(new PeerHostConnection(this.hello(), listed, lobby));
  }

  /** Out of a career fight, back to the career screens (the fight stays saved until it ends). */
  leaveCareerFight(): void {
    const over = this.room?.phase === "over";
    this.story.clear();
    this.conn?.close();
    this.conn = null;
    this.room = null;
    this.player = null;
    this.careerFight = false;
    this.inspect = null;
    this.showHelp = false;
    this.screen = "career";
    this.backToMenus();
    if (over) this.career.matchOver();
    else this.career.leftFight();
  }

  leave(): void {
    this.careerFight = false;
    this.conn?.close();
    this.conn = null;
    this.room = null;
    this.player = null;
    this.screen = "title";
    this.roomCode = "";
    history.replaceState(null, "", location.pathname);
    this.backToMenus();
  }

  onMessage(m: ServerMsg): void {
    if (m.type === "error") {
      this.notice = { text: m.message.toUpperCase(), at: this.scene.time };
      sfx.clank();
      return;
    }
    if (m.type !== "state") return;
    this.screen = "room";
    this.you = m.you;
    const prev = this.room;
    this.room = m.room;
    const r = m.room;
    this.view.setCardMode((r.match?.mode ?? r.settings.mode) === "cards");
    if (r.matchNo !== this.matchNo) {
      // a new match: fresh board
      this.matchNo = r.matchNo;
      this.elims = [];
      this.inspect = null;
      this.player = null;
      this.history = [];
      this.stopClips();
      this.replayKind = "live";
      this.rushing = false;
      this.logAt = null;
      this.lastLog = null;
      this.uiHidden = false;
      this.hype = this.hypeBase = 0;
      this.vcam.reset();
      this.scene.tiles.clear();
      this.scene.particles.clear();
      this.scene.fx.clear();
      this.scene.transients = [];
      if (r.match) this.scene.sync(r.resolution ? r.resolution.before : r.match, (id) => this.colorOf(id));
      if (r.phase === "planning") {
        this.juice.slam("FIGHT!", C.gold, 1.2, `ROUND ${r.match?.round ?? 1}`);
        this.juice.say("start");
      }
    }
    if (r.phase === "planning") {
      this.planDeadline = performance.now() + r.planMsLeft;
      const round = r.match?.round ?? 0;
      if (round !== this.plan.round) {
        this.plan = { slots: [null, null], sel: 0, move: null, of: null, partial: null, round, sent: "", saved: null };
        if ((prev?.phase === "resolving" || prev?.phase === "planning") && this.myMech()?.alive && !this.replaying()) this.juice.slam(`ROUND ${round}`, "#ffffff", 0.9, undefined, 3);
      }
    }
    if (r.resolution && r.resolution.seq !== this.playedSeq) {
      this.playedSeq = r.resolution.seq;
      if (!this.history.some((h) => h.seq === r.resolution!.seq)) this.history.push(r.resolution);
      // whatever was playing (a rewatch, action replays) gives way to the new round
      this.stopClips();
      this.replayKind = "live";
      this.logAt = null;
      this.player?.skip();
      this.scene.sync(r.resolution.before, (id) => this.colorOf(id));
      this.player = new ResolutionPlayer(r.resolution, this.scene, this.juice, r.seats);
      // a new round: the crowd settles a notch from the last one, then this round's action builds it again
      this.hypeBase = this.hype * 0.6;
      this.hype = this.hypeBase;
    } else if (!this.player || this.player.done) {
      if (r.match) this.scene.sync(r.match, (id) => this.colorOf(id));
    }
    // the hand can change mid-round (Instants): drop orders it no longer allows
    if (r.phase === "planning") this.prune();
  }

  colorOf(id: string): number {
    const s = this.room?.seats.find((x) => x.id === id);
    if (s) return s.color;
    const d = /^d(\d)$/.exec(id);
    return d ? Number(d[1]) : 0;
  }

  seat(id: string): Seat | undefined {
    return this.room?.seats.find((s) => s.id === id);
  }

  myMech() {
    return this.room?.match?.mechs.find((m) => m.id === this.you);
  }

  /** A menu is up (the title, the career, the lobby...): the backdrop match plays behind it. */
  get menuShowing(): boolean {
    return this.screen !== "room" || !this.room?.match || this.room.phase === "lobby";
  }
  private wasMenu = true;

  /** Back to the menus: a fresh backdrop match. */
  backToMenus(): void {
    this.demo.restart();
    this.wasMenu = true;
  }

  replaying(): boolean {
    return !!this.clips || (!!this.player && !this.player.done);
  }

  /** No human pilot fought the round on screen (or, between replays, is still fighting): the AIs are settling it. */
  aiOnly(): boolean {
    const r = this.room;
    const m = this.player && !this.player.done ? this.player.res.before : r?.match;
    if (!r || !m) return false;
    return !m.mechs.some((x) => x.alive && r.seats.find((s) => s.id === x.id)?.kind === "human");
  }

  /** Skip whatever is playing: the round's replay, a rewatch, or the action replays (all of them). */
  skipReplay(): void {
    if (this.clips) return this.endClips();
    if (!this.player || this.player.done) return;
    this.player.skip();
    // the title cards and the announcer's call belong to what was skipped
    this.juice.slams = [];
    this.juice.hush();
    this.onReplayDone();
  }

  /** You're out and the AIs are settling it: their rounds can be skipped all the way to the result. */
  canRush(): boolean {
    const r = this.room;
    return this.screen === "room" && !!r?.match && (r.phase === "planning" || r.phase === "resolving") && !this.rushing && this.aiOnly();
  }

  rush(): void {
    this.rushing = true;
    sfx.click();
    if (this.replaying()) this.skipReplay();
  }

  // ------------------------------------------------------------------------------------------ loop

  frame(now: number): void {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.dt = dt;
    this.last = now;
    this.view.beginFrame();
    this.art.begin();
    // the input that ended a cinematic doesn't also press whatever was underneath
    if (this.swallowPointer) {
      const p = this.view.pointer;
      if (!p.down && !p.pressed) this.swallowPointer = false;
      p.pressed = p.released = false;
    }
    if (this.swallowKeys) {
      this.view.keys.length = 0;
      this.swallowKeys = false;
    }
    // the audio panel owns the pointer and keys: hide them from everything drawn under it
    const held = this.audioPanel ? this.holdInput() : null;
    // a story scene owns them too (the audio panel, opened over it, comes first)
    const vn = !held && this.story.active ? this.holdInput() : null;
    setMusic(this.musicTrack());
    // the public room list only matters on the menus that show it, and to a room hosted here
    lobby.quiet = this.screen === "career" || (this.screen === "room" && !!this.conn?.local);
    // left the room mid-replay (out of a career fight, back to the title): the cameras come home
    if (this.clips && (this.screen !== "room" || !this.room)) {
      this.stopClips();
      this.replayKind = "live";
    }
    const want3d = this.view3d && (this.screen === "room" || this.screen === "title");
    if ((this.cine.active || want3d) && this.stage === undefined) this.getStage();
    this.m3 = want3d && this.stage ? Math.min(1, this.m3 + dt / 0.6) : Math.max(0, this.m3 - dt / 0.6);
    // the camera reads drags before the buttons see the pointer: a drag's release is not a click
    this.cameraInput(dt);
    // hold the left button anywhere (not on a button, a card or a camera drag), or space, and replays run at 2x;
    // hold the right button still (a right-drag turns the camera) and they skip, or run at 5x if only AIs are left
    {
      const p = this.view.pointer, alt = this.view.alt;
      if (p.pressed) this.ffPress = !this.ui.overButton(p.x, p.y) && !this.handUI.overCard(p.x, p.y);
      const playing = this.replaying(), still = alt.right && !alt.rightMoved;
      this.ff = playing && ((p.down && this.ffPress && !this.vcam.dragging) || this.view.held.has(" "));
      const ai = playing && this.aiOnly();
      this.ff5 = ai && still;
      if (!alt.right) this.skipLatch = false;
      this.skipHold = playing && !ai && still && !this.skipLatch ? Math.min(1, this.skipHold + dt / SKIP_HOLD) : 0;
      if (this.skipHold >= 1) {
        // the next thing to play (a knockout replay after the round) waits for a fresh hold
        this.skipHold = 0;
        this.skipLatch = true;
        sfx.click();
        this.skipReplay();
      }
      setHushed(this.ff5);
      // Esc skips too, unless something it would close first is up
      if (playing && !this.input && !this.inspect && !this.showHelp && !this.sdAsk && this.view.keys.includes("Escape")) {
        this.view.keys.length = 0;
        sfx.click();
        this.skipReplay();
      }
      if (this.rushing && this.replaying()) this.skipReplay();
    }
    const fdt = dt * (this.ff5 ? 5 : this.ff ? 2 : 1) * (this.replaying() ? prefs.speed : 1);
    this.ui.begin();
    const gdt = this.juice.step(fdt);
    this.juice.speak(dt);
    this.updateCinematic(fdt);
    const cine = this.cine.blend > 0;
    // no interface: the player hid it, or an action replay is on
    const bare = this.bare;
    const stage = cine || this.m3 > 0 ? this.stage ?? null : null;
    const glA = stage ? Math.max(this.cine.glAlpha, Math.min(1, this.m3 / 0.12)) : 0;
    if (this.player && !this.player.done) {
      // action replays run in slow motion
      // action replays: the board holds while the announcer calls it, then plays in slow motion
      if (!this.clips) this.player.update(gdt);
      else if (this.clips.intro <= 0) this.player.update(gdt * REPLAY_SPEED);
      // only the round as it happens moves the crowd: a rewatch or an action replay has been seen already
      if (this.replayKind === "live" && !this.clips) this.hype = Math.min(1, this.hypeBase + this.player.hype);
      if (!this.clips && this.player.done) this.onReplayDone();
    }
    if (this.clips) this.clipTick(fdt);
    // behind the menus, the AI match plays on
    const hub = this.hubBackdrop();
    this.career.veil = hub ? 0.4 : 0.88;
    if (this.menuShowing && !hub) this.demo.tick(gdt);
    this.scene.update(gdt);
    this.idleAnim();

    if (this.handActive()) {
      this.autoCommit();
      this.handUI.update(dt, !bare && !this.inspect && !this.showHelp && !this.sdAsk && this.logAt === null);
    }
    const L = this.view.layout, ctx = this.view.ctx;
    this.scene.marks.clear();
    this.scene.inTheWay.clear();
    this.boardWords = [];
    this.scene.you = null;
    const ov: Overlays = { flat: [], ground: [], air: [] };
    this.fitFlat(dt);
    if (!bare) this.boardMarks(ov);
    if (!hub && glA < 1) {
      this.scene.drawBackground(this.sctx, L.W, L.H);
      const { cx, cy } = this.scene, z = this.flatZoom;
      this.sctx.save();
      this.sctx.imageSmoothingEnabled = false;
      this.sctx.setTransform(z, 0, 0, z, cx * (1 - z), cy * (1 - z));
      this.scene.draw(this.sctx, (c) => {
        for (const o of ov.flat) o(c);
        c.setTransform(1, 0, 0, 1, 0, 0);
        if (!bare) this.scene.drawHud(c, glA > 0 ? undefined : (m) => this.hudAt(m));
      });
      this.sctx.restore();
    }
    if (hub) {
      // the hangar canvas lies under the game canvas: clear this one through to it
      if (this.stage) this.stage.canvas.style.display = "none";
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      ctx.restore();
      hub.render(dt);
    } else if (stage && glA > 0) {
      stage.canvas.style.display = "block";
      // the 3D view: marks and paths painted on the deck, ghosts, badges and health bars standing in the air
      const play = this.m3 > 0 || cine;
      stage.render({
        scene: this.scene,
        cam: this.cine.cam,
        W: L.W,
        H: L.H,
        shake: this.juice.offset(),
        punch: this.juice.zoom,
        impact: this.juice.impact,
        impactColor: this.juice.impactColor,
        time: this.scene.time,
        autofocus: cine && this.cine.autofocus,
        decal: play
          ? (c) => {
              this.scene.drawDecals(c);
              for (const o of ov.ground) o(c);
            }
          : undefined,
        air: play && !bare
          ? (c) => {
              for (const o of ov.air) o(c);
            }
          : undefined,
        calm: this.m3 * (1 - this.cine.blend),
      });
      this.juice.present(ctx, this.sceneCanvas, L.W, L.H, undefined, { alpha: 1 - glA });
      // health and statuses stay crisp pixel art, pinned over each mech on screen
      if (!bare && glA >= 1 && !this.menuShowing) this.scene.drawHud(ctx, (m) => this.hudAt(m));
    } else {
      if (this.stage) this.stage.canvas.style.display = "none";
      this.juice.present(ctx, this.sceneCanvas, L.W, L.H, cine && !stage ? (...a) => this.cine.blit(...a) : undefined);
    }
    this.planClock();
    if (bare && this.screen === "room") {
      this.cine.drawOverlay(ctx, L.W, L.H);
      if (!this.clips) this.drawShowUi();
      else this.drawAnnouncer();
    } else {
      this.drawScreen();
      // the idle cameras keep the interface: just a small camera bug says which one is live
      if (cine && !this.cine.directing && !this.menuShowing) this.cine.drawBug(ctx, L.arena.x + 6, L.arena.y + 24);
    }
    if (this.screen === "room" && (!bare || this.clips)) this.drawReplayBar(dt);
    this.juice.drawSlams(ctx, L.W, L.H);
    // (under the audio panel a scene just waits: its art would cover the panel)
    if (vn) this.story.draw(vn, dt);
    if (this.story.active) this.juice.hush();
    else this.drawCall();
    if (held) this.drawAudioPanel(held);
    this.drawDevLog(ctx, L.W);
    // the broadcast scanlines: over the flat board and the 3D play view; the cinematic cameras and replays have
    // their own lens (grain, grade) instead. Menus (the title, the career, the lobby) always keep the scanlines.
    const menu = this.screen !== "room" || !this.room?.match || this.room.phase === "lobby";
    if (glA < 0.5 || this.cine.blend <= 0 || menu) this.drawCrt(ctx, L.W, L.H);
    this.view.canvas.style.cursor = this.ui.hot ? "pointer" : "default";
    this.view.endFrame();
    requestAnimationFrame((t) => this.frame(t));
  }

  /** The last seconds of the plan timer: ticks, and sending whatever is planned before time runs out. */
  planClock(): void {
    const r = this.room;
    if (this.screen !== "room" || r?.phase !== "planning" || (this.replaying() && this.replayKind === "live")) return;
    if (r.settings.planSeconds <= 0) return; // no timer
    const left = Math.max(0, this.planDeadline - performance.now());
    const secs = Math.ceil(left / 1000);
    if (secs <= 5 && secs !== this.lastTick && left > 0) {
      this.lastTick = secs;
      sfx.tick();
    }
    // never miss a round because the clock ran out: send what you have
    if (left < 600 && !this.locked() && this.myMech()?.alive && !this.plan.sent) this.sendPlan();
  }

  /** Any real input: ends the cinematic (and is swallowed if that's all it did). */
  onInput(kind: "pointer" | "key" | "move"): void {
    if (kind !== "key") this.stirred = performance.now();
    if (this.menuShowing) return; // the menus' backdrop never cuts away
    if (!this.cine.poke()) return;
    // with the interface up, the cameras just come home and the input does what it says
    if (!this.bare) return;
    if (kind === "pointer") this.swallowPointer = true;
    if (kind === "key") this.swallowKeys = true;
  }

  updateCinematic(dt: number): void {
    const centre = this.scene.feet({ q: 0, r: 0 });
    // frame what's left of the arena, not what it started as
    let radius = 40;
    for (const t of this.scene.tiles.values()) {
      if (t.state === "gone") continue;
      const p = this.scene.feet(t.h);
      radius = Math.max(radius, Math.hypot(p.x - centre.x, p.y - centre.y) + 16);
    }
    // not while you're mid-aim or holding the camera: the broadcast waits for you to let go
    const busy = this.vcam.dragging || this.plan.move !== null || (this.handActive() && this.handUI.holding);
    // behind the menus the cameras are always rolling; in a match they wait for the player to leave it be
    const menu = this.menuShowing;
    const allowed = menu ? !this.input : this.cineOn && !this.input && !busy;
    if (menu && allowed) this.cine.start();
    // into a match: the cameras come home for the fight
    if (!menu && this.wasMenu) this.cine.poke();
    // out of a match (back to its lobby, say): a fresh match behind the menus
    if (menu && !this.wasMenu) this.demo.restart();
    this.wasMenu = menu;
    const subjects = () => [...this.scene.mechs.values()].filter((m) => m.alive);
    this.cine.update(dt, allowed, this.view.W, this.view.H, centre, radius, subjects, this.baseCam());
  }

  /** The camera the player sees when nothing cinematic is happening: the flat view, or the 3D play camera. */
  baseCam(): Cam3 {
    const W = this.view.W, H = this.view.H;
    const { cx, cy } = this.scene;
    const flat = { ...regularCam(W, H), ...(this.flatZoom > 1 ? { tx: cx, ty: cy, sx: cx, sy: cy, zoom: this.flatZoom } : {}) };
    if (this.m3 <= 0) return flat;
    const k = this.m3 * this.m3 * (3 - 2 * this.m3);
    return lerpCam3(flat, this.vcam.cam(this.scene.cx, this.scene.cy, this.fitZoom), k);
  }

  /** The deck's reach from the arena centre, in scene pixels. */
  deckRadius(): number {
    const centre = this.scene.feet({ q: 0, r: 0 });
    let radius = 40;
    for (const t of this.scene.tiles.values()) {
      if (t.state === "gone") continue;
      const p = this.scene.feet(t.h);
      radius = Math.max(radius, Math.hypot(p.x - centre.x, p.y - centre.y) + 16);
    }
    return radius;
  }

  /** The flat view is drawn this many times life size about the arena's centre: a whole number (its pixels stay
   *  square), as big as the deck fits. It grows as the rings fall, easing over a moment. */
  flatZoom = 1;

  private fitFlat(dt: number): void {
    const r = this.room, A = this.view.layout.arena, R = this.deckRadius();
    const inMatch = this.screen === "room" && !!r?.match && r.phase !== "lobby";
    // (tall enough for a mech standing on the back row, and clear of the hint line under the deck)
    const want = inMatch ? Math.max(1, Math.min(3, Math.floor(Math.min(A.w / (2 * R - 14), (A.h - 24) / (2 * R * 0.62 + 26))))) : 1;
    const step = dt * 4;
    this.flatZoom = Math.abs(want - this.flatZoom) <= step || !inMatch ? want : this.flatZoom + Math.sign(want - this.flatZoom) * step;
  }

  /** Is the 3D view on screen (for picking and the camera)? */
  get in3d(): boolean {
    return this.m3 >= 0.5 && !!this.stage?.lastCam;
  }

  /** Camera input: drags, the wheel, pinches and keys, in the 3D view during a match. */
  cameraInput(dt: number): void {
    const L = this.view.layout, r = this.room;
    // fill the arena with the deck: wide on a phone, closer in as the rings fall
    const R = this.deckRadius(), A = L.arena;
    const fit = Math.max(1, Math.min(2.2, (A.w * 0.9) / (2 * R), (A.h * 0.9) / (2 * R * 0.62 + 56)));
    this.fitZoom += (fit - this.fitZoom) * (1 - Math.exp(-dt * 1.5));
    const live = this.in3d && this.screen === "room" && !!r?.match && r.phase !== "lobby" && !this.inspect && !this.showHelp && this.logAt === null && !this.input && !this.cine.directing && !(this.cine.blend > 0);
    // V switches the view any time the board is up; H hides the interface in a match
    if (!this.input && (this.screen === "room" || this.screen === "title") && this.view.keys.some((k) => k === "v" || k === "V")) this.toggle3d();
    if (!this.input && this.screen === "room" && r?.match && this.view.keys.some((k) => k === "h" || k === "H")) this.toggleUi();
    if (!live) {
      this.vcam.relax(dt);
      return;
    }
    const onBoard = (x: number, y: number) =>
      inRect(L.arena, x, y) && !inRect(L.hand, x, y) && !inRect(L.pilots, x, y) && !(!this.view.cardMode && inRect(L.panel, x, y)) && !this.ui.overButton(x, y) && !this.handUI.overCard(x, y);
    this.vcam.update(dt, { view: this.view, rc: this.stage!.lastCam, cx: this.scene.cx, cy: this.scene.cy, radius: this.deckRadius(), onBoard, keys: true });
    if (this.vcam.touched) this.cine.poke();
  }

  /** The view switch and, in 3D, the camera buttons: top right of the board. (On a touch screen fingers zoom and turn,
   *  so there are fewer buttons, and they're big enough for a thumb.) */
  drawCamBar(): void {
    const r = this.room, L = this.view.layout, ctx = this.view.ctx, touch = this.view.touch;
    if (!r?.match || r.phase === "lobby" || this.inspect || this.showHelp || (r.phase === "over" && !this.replaying())) return;
    const A = L.arena;
    const w = touch ? 30 : 18, h = touch ? 26 : 12;
    const x = A.x + A.w - 4 - w;
    // (clear of the round and the countdown, which run across the top on a phone)
    let y = A.y + (L.portrait ? 12 : 6);
    const btn = (label: string, tip: string, o: { icon?: string; selected?: boolean; loud?: boolean } = {}) => {
      const rr = { x, y, w, h };
      const hit = this.ui.button(rr, label, { font: "mini", quiet: !o.loud, selected: o.selected, color: C.gold, icon: o.icon });
      if (this.ui.hover(rr)) drawText(ctx, tip, x - 4, y + Math.round((h - 5) / 2), "#ffffff", { font: "mini", align: "right", outline: C.ink });
      y += h + 3;
      return { hit, held: this.ui.held(rr) };
    };
    // (the button wears the view you're in, so the tip says that first)
    if (btn(this.view3d ? "3D" : "2D", this.view3d ? "3D VIEW. V SWITCHES TO 2D" : "2D VIEW. V SWITCHES TO 3D", { selected: this.view3d, loud: true }).hit) this.toggle3d();
    if (btn("", "HIDE THE INTERFACE (H)", { icon: "eye" }).hit) this.toggleUi();
    if (btn("", `CINEMATIC CAMERAS AFTER ${IDLE_SECONDS}S IDLE: ${this.cineOn ? "ON" : "OFF"}`, { icon: "cine", selected: this.cineOn, loud: this.cineOn }).hit) this.toggleCine();
    if (!this.in3d) return;
    y += 3;
    if (!touch) {
      if (btn("+", "ZOOM IN (WHEEL, +)").hit) this.vcam.zoomBy(1.25);
      if (btn("-", "ZOOM OUT (WHEEL, -)").hit) this.vcam.zoomBy(0.8);
      if (btn("<", "TURN (HOLD, Q, RIGHT-DRAG)").held) this.vcam.hold = -1;
      if (btn(">", "TURN (HOLD, E, RIGHT-DRAG)").held) this.vcam.hold = 1;
    }
    if (this.vcam.panX || this.vcam.panY || this.vcam.zoom !== 1) {
      if (btn("", "RECENTRE (R). DRAG THE BOARD TO PAN", { icon: "recenter" }).hit) this.vcam.reset();
    }
  }

  /** True while there's no interface: the player hid it, or an action replay is playing. */
  get bare(): boolean {
    const r = this.room;
    return this.screen === "room" && !!r?.match && r.phase !== "lobby" && (this.uiHidden || !!this.cine.directing);
  }

  toggleUi(): void {
    this.uiHidden = !this.uiHidden;
    this.stirred = performance.now();
    if (this.uiHidden) {
      this.handUI.cancel();
      this.plan.move = null;
      this.plan.partial = null;
    }
    sfx.click();
  }

  toggleCine(): void {
    this.cineOn = !this.cineOn;
    save("hp.cine", this.cineOn ? "1" : "0");
    if (!this.cineOn) this.cine.poke();
    sfx.click();
  }

  /** While the interface is hidden: a small button to bring it back, shown while the pointer moves. */
  drawShowUi(): void {
    const L = this.view.layout, ctx = this.view.ctx;
    const quiet = (performance.now() - this.stirred) / 1000;
    // it fades once you've been still a while, but never quite away: it's the way back
    const a = this.cine.blend > 0 ? 0 : Math.max(this.uiHidden ? 0.4 : 0, Math.min(1, 3 - quiet));
    const h = this.tapH(), r = { x: L.W - 80, y: 6, w: 74, h };
    if (a <= 0) return;
    ctx.globalAlpha = a;
    if (this.ui.button(r, "SHOW UI", { font: "mini", quiet: true, icon: "eye", hotkey: L.portrait ? undefined : "H" })) this.toggleUi();
    ctx.globalAlpha = 1;
  }

  toggle3d(): void {
    this.view3d = !this.view3d;
    save("hp.view3d", this.view3d ? "1" : "0");
    if (this.view3d && this.stage === undefined) this.getStage();
    if (this.view3d && !this.stage) this.notice = { text: "3D NEEDS WEBGL2, WHICH THIS BROWSER CAN'T RUN", at: this.scene.time };
    sfx.click();
  }

  /** The deck point under a screen point (scene pixels): through the 3D camera when it's up. */
  boardXY(x: number, y: number): { x: number; y: number } | null {
    if (!this.in3d) {
      const { cx, cy } = this.scene, z = this.flatZoom;
      return { x: cx + (x - cx) / z, y: cy + (y - cy) / z };
    }
    return pickGround(this.stage!.lastCam!, x, y, this.view.W, this.view.H, this.scene.cx, this.scene.cy);
  }

  /** Where a mech's health bar and status line go on screen. */
  hudAt(m: { x: number; y: number; z: number }): { x: number; y: number; head: number } | null {
    if (!this.in3d) {
      const { cx, cy } = this.scene, z = this.flatZoom, y = cy + (m.y - m.z - cy) * z;
      return { x: cx + (m.x - cx) * z, y, head: y - 40 * z };
    }
    const rc = this.stage?.lastCam;
    if (!rc) return null;
    const { W, H } = this.view, ox = this.scene.cx, oy = this.scene.cy;
    const foot = toWorld(m.x, m.y + 2, ox, oy, m.z);
    const f = projectTo(rc, foot, W, H), h = projectTo(rc, [foot[0] + rc.u[0] * 42, foot[1] + rc.u[1] * 42, foot[2] + rc.u[2] * 42], W, H);
    if (!f || !h) return null;
    return { x: f.x, y: f.y - 2, head: h.y };
  }

  /** Where an aim arrow starts: my mech's body, or (for slot 2 after a move) the plate slot 1 leaves it on. */
  aimFrom(): { x: number; y: number } | null {
    const me = this.myMech(), s = this.targetSlot(), v = this.scene.mechs.get(this.you);
    if (!me || s < 0) return null;
    const o = this.frames()[s].origin;
    const there = !eq(o, me.pos) || !v;
    const at = there ? { ...this.scene.feet(o), z: 0 } : { x: v.x, y: v.y, z: v.z };
    const p = this.hudAt(at);
    return p ? { x: p.x, y: Math.round(p.y + (p.head - p.y) * (there ? 0.1 : 0.45)) } : null;
  }

  /** The plate under a screen point. */
  hexAt(x: number, y: number): Hex | null {
    const g = this.boardXY(x, y);
    return g ? this.scene.screenToHex(g.x, g.y) : null;
  }

  onReplayDone(): void {
    if (!this.player || !this.room) return;
    const pl = this.player;
    if (this.replayKind === "rewatch") {
      this.replayKind = "live";
      if (this.room.match) this.scene.sync(this.room.match, (id) => this.colorOf(id));
      return;
    }
    this.elims.push(...pl.eliminated);
    // knockouts get an action replay before the next round; the round that ends the match plays the highlights
    const over = pl.res.after.over;
    const wanted = !this.rushing && (over ? prefs.replays !== "off" : prefs.replays === "all");
    const clips = !wanted ? [] : over ? highlights(this.history) : knockouts(pl.res);
    if (clips.length) {
      this.startClips(clips, over, pl.res.seq);
      return;
    }
    this.finishRound(pl.res.seq);
  }

  /** Tell the room this round has been watched (it starts the next one when everyone has), and show the board as
   *  it stands now. */
  finishRound(seq: number): void {
    this.conn?.send({ type: "animDone", seq });
    // the result has the stage now: "X WINS" doesn't hang over it
    if (this.room?.match?.over) this.juice.slams = [];
    if (this.room?.match) this.scene.sync(this.room.match, (id) => this.colorOf(id));
  }

  /** Watch the last round again, from the reveal. Planning carries on meanwhile; the clock still runs. */
  startRewatch(): void {
    const res = this.history[this.history.length - 1] ?? this.room?.resolution;
    if (!res || !this.room || this.replaying()) return;
    this.plan.move = null;
    this.plan.partial = null;
    this.replayKind = "rewatch";
    this.scene.particles.clear();
    this.scene.fx.clear();
    this.scene.transients = [];
    this.scene.sync(res.before, (id) => this.colorOf(id));
    this.player = new ResolutionPlayer(res, this.scene, this.juice, this.room.seats);
    this.player.talk = false;
    sfx.click();
  }

  startClips(list: Clip[], reel: boolean, seq: number | null): void {
    this.clips = { list, at: -1, hold: 0, reel, seq, intro: 0, line: null, sub: "", lineT: 0 };
    this.replayKind = "clips";
    this.nextClip();
  }

  /** Set the board up as it was when the next moment began, and point the cameras at it. */
  nextClip(): void {
    const c = this.clips;
    if (!c || !this.room) return;
    c.at++;
    c.hold = 0;
    const clip = c.list[c.at];
    if (!clip) return this.endClips();
    this.scene.sync(clip.res.before, (id) => this.colorOf(id));
    const pl = new ResolutionPlayer(clip.res, this.scene, this.juice, this.room.seats);
    pl.talk = false;
    pl.seek(pl.eventBeat[clip.from] ?? 1);
    this.scene.particles.clear();
    this.scene.fx.clear();
    this.scene.transients = [];
    this.player = pl;
    // the cameras track the fighters as they move, and hold the last place they were seen
    const track = (id: string) => {
      let last: { x: number; y: number } | null = null;
      return () => {
        const m = this.scene.mechs.get(id);
        if (m && m.visible) last = { x: m.x, y: m.y - Math.max(0, m.z) };
        return last;
      };
    };
    const name = (id: string) => this.seat(id)?.name ?? "PILOT";
    const both = clip.victims.length > 1;
    const what = clip.kind === "hit" ? "BIG HIT" : both ? (clip.victims.length > 2 ? "MULTI KO" : "DOUBLE KO") : clip.cause === "ringout" ? "RING OUT" : "KNOCKOUT";
    const by = clip.attacker && !both ? ` BY ${name(clip.attacker)}` : "";
    const label = `${c.reel ? `HIGHLIGHT ${c.at + 1}/${c.list.length}: ` : ""}${what}: ${clip.victims.map(name).join(" + ")}${by}`;
    // the announcer calls the first one; the rest just cut in
    c.lineT = 0;
    if (c.at === 0) {
      // the band says what it is; the announcer says the rest
      c.line = c.reel ? "THE HIGHLIGHTS" : what;
      c.sub = "";
      c.intro = 1.5;
      this.juice.hush();
      this.juice.say(c.reel ? "highlights" : clip.cause === "ringout" ? "ringoutReplay" : "replay");
      sfx.announce();
      sfx.crowd(1);
    } else {
      c.line = null;
      c.intro = 0.55;
    }
    if (this.stage === undefined) this.getStage();
    this.cine.direct({ victim: track(clip.victim), attacker: clip.attacker ? track(clip.attacker) : null, label, ringout: clip.cause === "ringout" });
  }

  /**
   * The announcer reacts to a moment: his portrait slides up in the bottom right corner and what he says types out
   * in a speech box beside him, like the story's dialogue (the title cards in the middle say only what happened).
   */
  drawCall(): void {
    const c = this.juice.call;
    if (!c || this.screen !== "room" || this.menuShowing) return;
    const p = portraitOf("announcer", c.mood);
    if (!p) return;
    const { W, H, portrait } = this.view.layout;
    const ease = (k: number) => 1 - Math.pow(1 - k, 3);
    const inK = ease(Math.min(1, c.t / 0.2)), out = c.t > c.dur - 0.3 ? ease(Math.min(1, (c.t - (c.dur - 0.3)) / 0.3)) : 0;
    const L = this.view.layout, A = L.arena;
    const film = !!this.clips, results = this.room?.phase === "over" && !this.replaying();
    const k = Math.min(H / 1500, W / 2100) * (film ? 0.85 : portrait ? 0.8 : 0.62);
    const slide = (1 - inK + out) * 360 * k;
    // he stands on the edge of the hand, clear of the orders and LOCK IN (over a replay's letterbox, on the bottom of
    // the screen; beside the results, not over them). A last word that runs into planning is said above the buttons.
    const planning = this.room?.phase === "planning" && !this.replaying() && this.view.cardMode && !portrait;
    const foot = film ? H : results ? (portrait ? L.panel.y : H) : planning ? this.handUI.recalRect().y - 3 : A.y + A.h + (portrait || !this.view.cardMode ? 0 : 14);
    const edge = results && !portrait ? L.panel.x : W;
    const ex = edge - 330 * k + slide;
    this.art.stand(p, { x: ex, y: foot - (800 - p.eyes[1]) * k + 30 * k, k, look: "left", lit: true, alpha: Math.min(1, inK * 1.5) * (1 - out * 0.6) }, { x: 0, y: 0, w: edge, h: foot });
    // his speech box, to his left, low on the screen: it slides in with him and fades with him
    const px = this.art.pixels();
    const right = Math.round(ex - 110 * k + slide * 0.2);
    const bw = Math.min(portrait ? W - 16 : 300, right - 8, Math.max(measure(CHARACTERS.announcer.name) + 30, measure(c.text) + 18));
    const rows = wrap(c.text, bw - 16, "big");
    const bh = rows.length * 10 + 10;
    // just above the hand, clear of the cards and of the line that says what's resolving
    const low = film ? H - 40 : results && !portrait ? H - 24 : planning ? foot : this.view.cardMode && !portrait ? this.handUI.hintTop() : foot;
    const box: Rect = { x: right - bw, y: Math.round(low - bh - 6), w: bw, h: bh };
    px.globalAlpha = Math.min(1, inK * 2) * (1 - out);
    const ctx = this.view.ctx;
    this.view.ctx = px;
    try {
      this.ui.panel(box, CHARACTERS.announcer.color, "#0f0d1c");
    } finally {
      this.view.ctx = ctx;
    }
    const name = CHARACTERS.announcer.name;
    const nw = measure(name) + 12;
    px.fillStyle = C.ink;
    px.fillRect(box.x + box.w - nw - 9, box.y - 12, nw + 2, 13);
    px.fillStyle = CHARACTERS.announcer.color;
    px.fillRect(box.x + box.w - nw - 8, box.y - 11, nw, 11);
    drawText(px, name, box.x + box.w - nw - 2, box.y - 9, C.ink);
    let left = Math.floor(Math.max(0, c.t - 0.12) * CALL_CPS);
    rows.forEach((r, i) => {
      if (left <= 0) return;
      drawText(px, r.slice(0, left), box.x + 8, box.y + 6 + i * 10, "#ffffff");
      left -= r.length + 1;
    });
    px.globalAlpha = 1;
    this.art.flush();
  }

  /** The announcer's call over the first replay: a slanted band slams across and the line is shouted out. */
  drawAnnouncer(): void {
    const c = this.clips;
    if (!c?.line) return;
    const D = 1.7, t = c.lineT;
    if (t >= D) return;
    const ctx = this.view.ctx, { W, H } = this.view.layout;
    const ease = (k: number) => 1 - (1 - k) * (1 - k) * (1 - k);
    const inK = ease(Math.min(1, t / 0.16));
    const out = t > D - 0.25 ? (t - (D - 0.25)) / 0.25 : 0;
    let scale = 3;
    while (scale > 1 && measure(c.line, "big", scale) > W - 40) scale--;
    const tw = measure(c.line, "big", scale);
    const bandH = 7 * scale + 16;
    const y = Math.round(H * 0.42 - bandH / 2 - (1 - inK) * 10);
    const bw = Math.round((tw + 56) * inK * (1 - out));
    // the band leans forward, in hazard red with gold edges, sliding in from the left
    const lean = Math.round(bandH * 0.45);
    const bx = Math.round(W / 2 - bw / 2 - (1 - inK) * 60 + out * 80);
    ctx.globalAlpha = 0.92;
    for (let r = 0; r < bandH; r++) {
      const off = Math.round(((bandH - r) / bandH) * lean) - Math.round(lean / 2);
      ctx.fillStyle = r < 2 || r >= bandH - 2 ? C.gold : r % 4 === 0 ? "#c2301c" : C.hazard;
      ctx.fillRect(bx + off, y + r, bw, 1);
    }
    ctx.globalAlpha = 1;
    if (out >= 1 || inK < 0.5) return;
    // shouted out fast, word by word, flickering gold and white while it lands
    const n = Math.min(c.line.length, Math.ceil(c.line.length * Math.min(1, (t - 0.08) / 0.3)));
    const shown = c.line.slice(0, Math.max(0, n));
    const shake = t < 0.5 ? Math.round((Math.random() - 0.5) * 3) : 0;
    const col = t < 0.5 && Math.floor(t * 14) % 2 ? "#ffffff" : "#ffe08a";
    drawText(ctx, shown, Math.round(W / 2 - tw / 2) + shake + Math.round(out * 30), y + 8 + shake, col, { scale, outline: "#07060d", shadow: "#000000" });
    // a tag over the band, and the sub-line under it
    drawText(ctx, "ACTION REPLAY", W / 2, y - 9, C.gold, { font: "mini", align: "center", outline: C.ink });
    if (t > 0.45 && c.sub) drawText(ctx, c.sub, W / 2, y + bandH + 4, "#ffffff", { align: "center", outline: C.ink });
  }

  /** The clip playing has shown its moment: hold on the aftermath a moment, then the next one. */
  clipTick(dt: number): void {
    const c = this.clips, pl = this.player;
    if (!c || !pl) return;
    c.lineT += dt;
    if (c.intro > 0) {
      c.intro -= dt;
      return;
    }
    const clip = c.list[c.at];
    const end = pl.eventBeat[clip.key + 1] ?? pl.length;
    if (pl.done || pl.beat >= end) {
      c.hold += dt;
      if (c.hold > (clip.kind === "hit" ? 0.6 : 1.0)) this.nextClip();
    }
  }

  /** The replays are over (or skipped): hand the cameras back, and carry on with the round they followed. */
  endClips(): void {
    const c = this.clips;
    this.stopClips();
    this.replayKind = "live";
    if (c?.seq !== null && c?.seq !== undefined) this.finishRound(c.seq);
    else if (this.room?.match) this.scene.sync(this.room.match, (id) => this.colorOf(id));
  }

  /** Drop any action replays without reporting anything (a new round or match took over). */
  stopClips(): void {
    if (!this.clips) return;
    this.clips = null;
    this.player?.skip();
    this.cine.direct(null);
    this.scene.particles.clear();
    this.scene.fx.clear();
    this.scene.transients = [];
  }

  /** How tall the small buttons over the board are: thumb-sized on a touch screen. */
  tapH(): number {
    return this.view.touch ? 24 : 13;
  }

  /** Where the buttons over the board's top left start: under the countdown line. */
  barY(): number {
    return this.view.layout.arena.y + (this.view.layout.portrait ? 12 : 14);
  }

  /** The LAST TURN button, while it shows (planning, with a round behind you). */
  lastTurnRect(): Rect | null {
    const r = this.room, A = this.view.layout.arena;
    if (!r || r.phase !== "planning" || !this.history.length || this.bare || this.replaying()) return null;
    return { x: A.x + 6, y: this.barY(), w: 70, h: this.tapH() };
  }

  /**
   * While a replay plays: a quiet hint that holding the left button (or space) anywhere plays it at 2x. While
   * planning: a button to watch the last round again.
   */
  drawReplayBar(_dt: number): void {
    const r = this.room, ctx = this.view.ctx, L = this.view.layout, A = L.arena;
    if (!r || r.phase === "lobby" || this.inspect || this.showHelp) return;
    const playing = this.replaying();
    if (!playing) {
      const rr = this.lastTurnRect();
      if (this.canRush() && !this.bare) this.drawRush(rr ? rr.y + rr.h + 5 : this.barY());
      else if (this.rushing && (r.phase === "planning" || r.phase === "resolving")) drawText(ctx, "SKIPPING TO THE RESULT...", A.x + 6, this.barY() + 4, C.gold, { font: "mini", outline: C.ink });
      if (!rr) return;
      if (this.logAt !== null) return;
      if (this.ui.button(rr, "LAST TURN", { font: "mini", quiet: true, icon: "replay" })) return this.startRewatch();
      const lr = { x: rr.x + rr.w + 4, y: rr.y, w: this.view.touch ? 36 : 30, h: rr.h };
      if (this.ui.button(lr, "LOG", { font: "mini", quiet: true }) || (!this.input && this.view.keys.some((k) => k === "l" || k === "L"))) this.openLog();
      if (this.ui.hover(rr)) drawText(ctx, "WATCH LAST ROUND'S ORDERS PLAY OUT AGAIN", rr.x, rr.y + rr.h + 4, "#ffffff", { font: "mini", outline: C.ink });
      else if (this.ui.hover(lr)) drawText(ctx, "WHO DID WHAT TO WHOM (L)", rr.x, rr.y + rr.h + 4, "#ffffff", { font: "mini", outline: C.ink });
      else if (!this.canRush()) this.drawHurts(rr.x, rr.y + rr.h + 4);
      return;
    }
    // SKIP, and beside it the hold that plays it faster (anywhere on screen). A right-button hold still skips too.
    const ai = this.aiOnly(), fast = this.ff5 || this.ff, touch = this.view.touch;
    const h = this.tapH();
    const word = this.clips ? (this.clips.reel ? "SKIP HIGHLIGHTS" : "SKIP REPLAY") : "SKIP";
    const label = touch ? word : `${word} (ESC)`;
    const sw = measure(label, "mini") + (touch ? 28 : 14);
    const hint = this.ff5 ? "5X (MUTED)" : this.skipHold > 0 ? "SKIPPING..." : this.ff ? "2X" : ai && !touch ? "HOLD: 2X. RIGHT-HOLD: 5X" : "HOLD: 2X";
    const hw = measure(hint, "mini");
    let sr: Rect;
    if (this.clips) {
      // in the letterbox, under the replay
      const bar = Math.round(Math.min(L.H * 0.11, 44) * Math.min(1, this.cine.blend * 1.5));
      sr = { x: Math.round(L.W / 2 - (sw + 6 + hw) / 2), y: Math.round(L.H - bar / 2 - h / 2), w: sw, h };
    } else sr = { x: A.x + 6 + (L.portrait ? 0 : this.ordersWidth()), y: this.barY(), w: sw, h };
    if (this.ui.button(sr, label, { font: "mini", color: C.gold })) return this.skipReplay();
    if (this.skipHold > 0) {
      ctx.fillStyle = C.gold;
      ctx.fillRect(sr.x, sr.y + sr.h - 2, Math.round(sr.w * this.skipHold), 2);
    }
    drawText(ctx, hint, sr.x + sr.w + 6, sr.y + Math.round((h - 5) / 2), fast ? C.gold : "#ffffff", { font: "mini", outline: C.ink });
    if (this.canRush() && !this.clips) this.drawRush(sr.y + sr.h + 5, sr.x);
  }

  /** SKIP TO THE RESULT: out of the match, with only AIs left in it. */
  drawRush(y: number, x = this.view.layout.arena.x + 6): void {
    if (this.ui.button({ x, y, w: 92, h: this.tapH() }, "SKIP TO THE RESULT", { font: "mini", color: C.gold })) this.rush();
  }

  /** A pilot's name in the combat log: you're "YOU". */
  logName = (id: string): string => (id === this.you ? "YOU" : this.seat(id)?.name ?? "PILOT");

  openLog(): void {
    this.logAt = this.history.length - 1;
    this.logScroll = 0;
    this.plan.move = null;
    this.plan.partial = null;
    this.handUI.cancel();
    sfx.click();
  }

  /** The last round's log (worked out once a round). */
  latestLog(): { lines: LogLine[]; at: number } | null {
    const res = this.history[this.history.length - 1];
    if (!res) return null;
    if (this.lastLog?.seq !== res.seq) this.lastLog = { seq: res.seq, lines: roundLog(res, this.logName), at: this.scene.time };
    return this.lastLog;
  }

  /** As a new round opens: what cost you Structure in the last one, for a few seconds. */
  drawHurts(x: number, y: number): void {
    const log = this.latestLog();
    if (!log || !this.myMech()?.alive) return;
    const age = this.scene.time - log.at;
    if (age > 9) return;
    const ctx = this.view.ctx;
    ctx.globalAlpha = Math.min(1, 9 - age);
    hurtsOf(log.lines, this.you).slice(0, 4).forEach((l, i) => drawText(ctx, l.text, x, y + i * 8, "#ff9a8a", { font: "mini", outline: C.ink }));
    ctx.globalAlpha = 1;
  }

  /** The combat log: a round of the match in words, with the rounds before it a click away. */
  drawLog(): void {
    const at = this.logAt;
    const res = at === null ? null : this.history[at];
    if (at === null || !res) return;
    const { W, H } = this.view.layout, ctx = this.view.ctx, ui = this.ui, touch = this.view.touch;
    const w = Math.min(280, W - 12), h = Math.min(230, H - 60), bh = touch ? 24 : 13;
    const r: Rect = { x: Math.round(W / 2 - w / 2), y: Math.round((H - h) / 2), w, h };
    ctx.globalAlpha = 0.5;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    ui.panel(r, C.gold, "#100e1e");
    drawText(ctx, `ROUND ${res.before.round}`, r.x + 8, r.y + 7, C.gold);
    const bw = touch ? 26 : 18;
    const go = (d: number) => {
      this.logAt = Math.max(0, Math.min(this.history.length - 1, at + d));
      this.logScroll = 0;
    };
    if (ui.button({ x: r.x + r.w - 2 * bw - 60, y: r.y + 4, w: bw, h: bh }, "<", { font: "mini", disabled: at <= 0 })) go(-1);
    if (ui.button({ x: r.x + r.w - bw - 56, y: r.y + 4, w: bw, h: bh }, ">", { font: "mini", disabled: at >= this.history.length - 1 })) go(1);
    const shut = ui.button({ x: r.x + r.w - 50, y: r.y + 4, w: 44, h: bh }, "CLOSE", { font: "mini", color: C.gold });
    // the lines, in the order things happened, under a heading for each action
    const lines = roundLog(res, this.logName);
    const color = (l: LogLine) => (l.kind === "ko" ? C.gold : l.kind === "hurt" ? (l.who[0] === this.you ? "#ff9a8a" : "#ffffff") : l.kind === "order" ? "#9fd8ff" : C.dim);
    const rows: { text: string; color: string; head?: boolean }[] = [];
    let slot: number | null = null;
    for (const l of lines) {
      if (l.slot !== slot) {
        slot = l.slot;
        rows.push({ text: slot < 0 ? "END OF ROUND" : slot === 2 ? "EXTRA ACTION" : `ACTION ${slot + 1}`, color: C.gold, head: true });
      }
      wrap(l.text, w - 26, "mini").forEach((t, i) => rows.push({ text: i ? `  ${t}` : t, color: color(l) }));
    }
    const top = r.y + bh + 12, room = Math.floor((r.y + r.h - 6 - top) / 8);
    const most = Math.max(0, rows.length - room);
    const p = this.view.pointer;
    this.logScroll = Math.max(0, Math.min(most, this.logScroll + Math.sign(p.wheel) * 2));
    rows.slice(this.logScroll, this.logScroll + room).forEach((row, i) => drawText(ctx, row.text, r.x + (row.head ? 8 : 14), top + i * 8, row.color, { font: "mini" }));
    if (most > 0) {
      if (ui.button({ x: r.x + r.w - bw - 4, y: r.y + r.h - 2 * bh - 8, w: bw, h: bh }, "^", { font: "mini", disabled: this.logScroll <= 0 })) this.logScroll -= Math.min(room - 2, this.logScroll);
      if (ui.button({ x: r.x + r.w - bw - 4, y: r.y + r.h - bh - 5, w: bw, h: bh }, "V", { font: "mini", disabled: this.logScroll >= most })) this.logScroll = Math.min(most, this.logScroll + room - 2);
    }
    for (const k of this.view.keys) {
      if (k === "ArrowLeft") go(-1);
      if (k === "ArrowRight") go(1);
    }
    const away = p.pressed && !inRect(r, p.x, p.y);
    if (shut || away || this.view.keys.some((k) => k === "Escape" || k === "l" || k === "L")) {
      this.logAt = null;
      this.swallowPointer = away;
      this.view.keys.length = 0;
    }
  }

  idleAnim(): void {
    const t = this.scene.time;
    let i = 0;
    for (const m of this.scene.mechs.values()) {
      i++;
      if (m.poseHold > 0 || (m.pose !== "idle0" && m.pose !== "idle1")) continue;
      m.pose = Math.floor(t * 2.2 + i * 0.37) % 2 ? "idle1" : "idle0";
    }
  }

  // ------------------------------------------------------------------------------------------ board

  boardMarks(ov: Overlays): void {
    const show = (pv: PlanView) => {
      ov.flat.push((c) => drawPlan(c, this.scene, pv));
      ov.ground.push((c) => drawPlan(c, this.scene, pv, "ground"));
      ov.air.push((c) => drawPlan(c, this.scene, pv, "air"));
    };
    const r = this.room;
    if (this.screen !== "room" || !r?.match) return;
    const m = r.match;
    if (this.player && !this.player.done && (this.player.reveal || this.player.slot !== null)) {
      if (!this.player.reveal) return; // during the slots the action itself is the telegraph
      const before = this.player.res.before;
      for (const mech of before.mechs) {
        if (!mech.alive) continue;
        const plan = this.player.res.plans[mech.id];
        if (!plan) continue;
        const ci = this.colorOf(mech.id);
        const vis = this.scene.mechs.get(mech.id);
        const pv = { state: before, mech, plan, color: PILOT_COLORS[ci], colorIndex: ci, flip: vis?.flip ?? false };
        markPlan(this.scene, pv);
        show(pv);
      }
      return;
    }
    if (r.phase !== "planning" || this.replaying()) return;
    // charging cards are public: everyone sees what's coming, and where
    for (const mech of m.mechs) {
      if (!mech.alive || mech.id === this.you || !(mech.st.charge || mech.st.salvo)) continue;
      const ci = this.colorOf(mech.id);
      const pv = { state: m, mech, plan: [null, null], color: PILOT_COLORS[ci], colorIndex: ci, flip: this.scene.mechs.get(mech.id)?.flip ?? false, chargesOnly: true, dim: true };
      markPlan(this.scene, pv);
      show(pv);
    }
    const me = this.myMech();
    if (!me?.alive) return;
    const ci = this.colorOf(me.id);
    const color = PILOT_COLORS[ci];
    const vis = this.scene.mechs.get(me.id);
    const pv = { state: m, mech: me, plan: this.draft(), color, colorIndex: ci, flip: vis?.flip ?? false };
    markPlan(this.scene, pv);
    show(pv);
    // where the planned attacks would push whoever stands there now
    const pushes = (a: Action, from: Hex, aim: SlotFrame["aim"]) => {
      const paths = pushPaths(m, me, a, from, aim);
      if (!paths.length) return;
      ov.flat.push((c) => drawPushes(c, this.scene, paths));
      ov.ground.push((c) => drawPushes(c, this.scene, paths, "ground"));
      ov.air.push((c) => drawPushes(c, this.scene, paths, "air"));
      for (const p of paths) {
        const w = pushWord(p, m);
        if (w && !this.boardWords.some((o) => o.text === w.text && eq(o.at, w.at))) this.boardWords.push(w);
      }
    };
    const planned = this.draft(), fr = this.frames();
    let end = me.pos;
    for (const k of extraKind(m, me) === "pre" ? [2, 0, 1] : [0, 1, 2]) {
      const a = planned[k];
      if (!a || !fr[k]?.open || a.kind === "idle" || a.kind === "wind") continue;
      pushes(a, fr[k].origin, fr[k].aim);
      if (movesYou(me, a)) end = plannedEnd(boardOf(m), me, a, fr[k].origin);
    }
    // the plan is set and you'd still be standing on a plate that drops
    if (this.targetSlot() < 0 || this.locked()) this.dropWarning(end);
    this.scene.you = me.id;
    if (this.locked()) return;

    // plates to pick for the card being aimed
    const slot = this.targetSlot();
    if (slot < 0 || !this.plan.move) return;
    const f = this.frames()[slot];
    const opts = this.choices(this.plan.move, slot);
    const ptr = this.view.pointer;
    const hov = ptr.inside && !this.vcam.dragging ? this.pickChoice(opts, ptr.x, ptr.y) : null;
    const b = boardOf(m);
    // a mech standing in front of a plate you could pick turns see-through
    for (const ch of opts)
      for (const mech of m.mechs) {
        const n = mech.pos.r - ch.at.r;
        if (mech.alive && mech.pos.q === ch.at.q && (n === 1 || (n === 2 && this.in3d))) this.scene.inTheWay.add(mech.id);
      }
    for (const ch of opts) {
      const k = key(ch.at);
      const hot = !!hov && eq(hov.at, ch.at);
      if (ch.ghost) {
        const g = (c: CanvasRenderingContext2D) => ghostPlate(c, this.scene, ch.at, hot ? "#ffffff" : color, hot ? 1 : 0.55 + 0.3 * Math.sin(this.scene.time * 6), hot);
        ov.flat.push(g);
        ov.air.push(g);
        continue;
      }
      if (this.scene.marks.get(k)?.fill === "#ffffff") continue;
      this.scene.marks.set(k, { ...this.scene.marks.get(k), fill: color, fillAlpha: hot ? 0.5 : 0.16, ring: hot ? "#ffffff" : color, ringAlpha: hot ? 1 : 0.55 + 0.3 * Math.sin(this.scene.time * 6) });
    }
    // what the hovered choice would cover
    if (hov?.done) {
      for (const ar of footprint(b, me, hov.action, f.origin, f.aim)) this.scene.marks.set(key(ar.at), { fill: "#ffffff", fillAlpha: ar.dmg > 0 ? 0.35 : 0.2, ring: "#ffffff", ringAlpha: 1 });
      pushes(hov.action, f.origin, f.aim);
      if (movesYou(me, hov.action)) this.dropWarning(plannedEnd(b, me, hov.action, f.origin));
    }
    // what's been picked so far
    const part = this.plan.partial;
    if (part) {
      const picked = part.targets ?? (part.dir !== undefined ? [this.stepFrom(f.origin, part.dir)] : []);
      for (const h of picked) this.scene.marks.set(key(h), { fill: "#ffffff", fillAlpha: 0.45, ring: color, ringAlpha: 1 });
    }
    // ghost of the origin for a later slot
    if (slot > 0 && !eq(f.origin, me.pos)) {
      const o = this.scene.feet(f.origin);
      const g = (c: CanvasRenderingContext2D) => badge(c, o.x - 3, o.y + 9, 1, color);
      ov.flat.push(g);
      ov.air.push(g);
    }
    // classic: taps on the board place the order (card mode aims with the hand)
    const p = this.view.pointer;
    if (!this.view.cardMode && !this.inspect && !this.sdAsk && p.released && inRect(this.view.layout.arena, p.x, p.y) && !this.ui.hot) {
      if (this.aimAt(this.plan.move, p.x, p.y)) this.tapUsed = true;
    }
  }

  /** Standing here when the round ends means going down with the plate: say so over it. */
  dropWarning(at: Hex): void {
    if (dropsNow(this.room!.match!, at)) this.boardWords.push({ at, text: "DROPS THIS ROUND", color: Math.floor(this.scene.time * 4) % 2 ? "#ffffff" : C.hazard });
  }

  /** Short warnings floating over plates this frame (a ring-out, a crash, a plate about to drop). */
  private boardWords: { at: Hex; text: string; color: string }[] = [];

  /** Drawn on the interface rather than the board, so they stay crisp and clear of the hint line under the board. */
  drawBoardWords(): void {
    const A = this.view.layout.arena, floor = Math.min(A.y + A.h, this.view.cardMode ? this.handUI.hintTop() : Infinity) - 8;
    const done: Rect[] = [];
    for (const o of this.boardWords) {
      const p = this.plateRect(o.at);
      if (!p) continue;
      const w = measure(o.text, "mini");
      const r = { x: Math.max(A.x + 3, Math.min(A.x + A.w - w - 3, Math.round(p.x + p.w / 2 - w / 2))), y: Math.max(A.y + 12, Math.min(floor, Math.round(p.y + p.h) - 3)), w, h: 7 }; // (clear of the cursor and the mech there)
      for (let n = 0; n < 6 && done.some((d) => d.x < r.x + r.w && r.x < d.x + d.w && d.y < r.y + r.h && r.y < d.y + d.h); n++) r.y -= 8;
      done.push(r);
      drawText(this.view.ctx, o.text, r.x, r.y, o.color, { font: "mini", outline: C.ink });
    }
  }

  stepFrom(h: Hex, dir: number): Hex {
    const d = [[0, -1], [1, -1], [1, 0], [0, 1], [-1, 1], [-1, 0]][dir];
    return { q: h.q + d[0], r: h.r + d[1] };
  }

  /** Did a board tap this frame place an order? Then it doesn't also open a pilot's info. */
  tapUsed = false;

  handActive(): boolean {
    const r = this.room;
    return this.screen === "room" && this.view.cardMode && !!r?.match && r.phase !== "lobby";
  }

  firstEmpty(): number {
    return this.plan.slots.findIndex((a) => !a);
  }

  /** The hand's window on the app. */
  makeHand(): HandUI {
    return new HandUI({
      view: this.view,
      ui: this.ui,
      matchNo: () => this.matchNo,
      round: () => this.room?.match?.round ?? 0,
      hand: () => this.hand(),
      piles: () => {
        const me = this.myMech(), d = me?.cards;
        // still in the fight (or just knocked out, while the replay plays): your piles; otherwise nothing to show
        const inReplay = this.replaying() && !!this.player!.res.before.mechs.find((m) => m.id === this.you)?.alive;
        return d && (me.alive || inReplay) ? { draw: d.draw.length, discard: d.discard.length } : null;
      },
      planning: () => this.room?.phase === "planning" && !this.replaying() && !!this.myMech()?.alive,
      locked: () => this.locked(),
      // during a replay, the orders being played out; otherwise the ones being planned
      slots: () => (this.replaying() ? (this.player!.res.plans[this.you] ?? [null, null]) : this.displaySlots()),
      nextSlot: () => this.targetSlot(),
      level: (id) => cardLevel(this.myMech()?.kit, id),
      canPlay: (id, of) => this.canPlay(id, of),
      needsAim: (id) => {
        const me = this.myMech();
        if (!me) return false;
        const slot = this.targetSlot();
        return needsAim(me, id, id === "echo" && slot >= 0 ? this.frames()[slot].prev : null);
      },
      canAim: (id, x, y) => this.choiceAt(id, x, y) !== null,
      aimFrom: () => this.aimFrom(),
      aimAt: (id, x, y) => this.aimAt(id, x, y),
      setTargeting: (id, of) => {
        this.plan.move = id;
        this.plan.of = id === LURCH ? (of ?? null) : null;
        this.plan.partial = null;
      },
      aimHint: () => this.aimHint(),
      playFree: (id) => this.playFree(id),
      topCards: () => this.myMech()?.priv.top ?? [],
      reorder: (order) => this.planning({ kind: "order", order }),
      unplay: (s) => this.clearSlot(s),
      recalProblem: () => {
        const me = this.myMech(), m = this.room?.match;
        if (this.tutorOn && !this.tutor.allowRecal()) return "not yet: do what the mechanic says";
        return me && m ? recalProblem(m, me) : "no match";
      },
      recalOn: () => this.recalOn(),
      recalRule: () => (this.room?.match ? recalRule(this.room.match) : "both"),
      emptyRule: () => (this.room?.match ? emptyRule(this.room.match) : "refill"),
      recalDraws: (toss) => {
        const me = this.myMech(), m = this.room?.match;
        if (!me || !m) return 0;
        // a one-action RECALIBRATE draws after the other slot's card has left the hand
        const other = recalRule(m) === "slot" ? this.plan.slots.filter((a) => a && !isRecal(a) && a.kind !== "idle").length : 0;
        return recalDraws(me, toss, other);
      },
      setRecal: (on) => (on ? this.beginRecal() : this.cancelRecal()),
      confirmRecal: () => this.confirmRecal(),
      setToss: (toss) => {
        const rule = this.room?.match ? recalRule(this.room.match) : "both";
        if (rule === "now") this.plan.toss = [...toss];
        else if (rule === "slot") {
          const k = this.plan.slots.findIndex(isRecal);
          if (k >= 0) this.plan.slots[k] = { kind: "idle", recal: true, toss: [...toss] };
        } else if (isRecal(this.plan.slots[0])) this.plan.slots = recalPlan(toss);
      },
      // last round's RECALIBRATE, from the resolution that ended it
      recalLast: () => {
        const res = this.room?.resolution, m = this.room?.match;
        if (!res || !m || res.after.round !== m.round) return null;
        for (const e of res.events) {
          if (e.t !== "draw") continue;
          const d = e.draws.find((x) => x.id === this.you && x.kind === "pass");
          if (d) return { tossed: d.tossed?.length ?? 0, drew: d.n, repaired: d.repaired ?? 0 };
        }
        return null;
      },
      hp: () => {
        const me = this.myMech();
        return me ? { hp: me.hp, max: me.maxHp } : null;
      },
      lurchOk: () => this.room?.match?.mode === "cards" && !!this.room.match.lurch && (!this.tutorOn || this.tutor.allowFlip()),
      tossOk: (id) => !this.tutorOn || this.tutor.allowToss(id),
      coached: () => this.tutorOn,
      nextCard: () => {
        const top = this.myMech()?.cards?.draw.at(-1);
        return top && top !== HIDDEN ? top : null;
      },
      limit: () => {
        const me = this.myMech();
        return me ? handLimit(me) : 4;
      },
      // still in this match and alive: between rounds (replays, waiting on the others) the hand stays on the table
      inFight: () => (this.room?.phase === "planning" || this.room?.phase === "resolving") && !!this.myMech()?.alive,
      lock: () => this.sendPlan(),
      unlock: () => {
        this.conn?.send({ type: "unlock" });
        this.plan.sent = "";
      },
      color: () => {
        const seat = this.seat(this.you);
        return seat ? PILOT_COLORS[seat.color] : "#ffffff";
      },
      replay: () => (this.player && !this.player.done ? { seq: this.player.res.seq, slot: this.player.slot, reveal: this.player.reveal } : null),
      idleText: () => {
        if (this.room?.phase === "over") return "";
        if (!this.seat(this.you) || !this.myMech()) return "SPECTATING. YOU CAN JOIN WHEN THIS MATCH ENDS.";
        if (!this.myMech()!.alive) return "YOU'RE OUT. YOUR PILOT EJECTED SAFELY. WATCH THE REST OF THE SHOW.";
        return "";
      },
      inspectSelf: () => (this.inspect = this.you),
    });
  }

  // ------------------------------------------------------------------------------------------ planning

  /** The plan as the resolver will see it: windups, charges and spent Instants filled in, illegal orders dropped. */
  draft(): Plan {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m) return [IDLE, IDLE];
    return sanitizePlan(m, me, this.outgoing());
  }

  frames(): SlotFrame[] {
    const me = this.myMech()!, m = this.room!.match!;
    return slotFrames(m, me, this.draft());
  }

  /** Drop orders the plan no longer allows (slot 1 planned from a slot 0 that changed, a card that left the hand). */
  prune(): void {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m || !me.alive) return;
    for (let pass = 0; pass < 3; pass++) {
      const d = this.draft();
      const f = slotFrames(m, me, d);
      for (let k = 0; k < this.plan.slots.length; k++) {
        if (!f[k]) {
          this.plan.slots[k] = null;
          continue;
        }
        const a = this.plan.slots[k];
        if (!a) continue;
        if (!f[k].open || (a.kind !== "idle" && d[k].kind !== a.kind) || (isRecal(a) && !isRecal(d[k]))) this.plan.slots[k] = null;
      }
    }
  }

  /** The slot the next card goes into: the first open, empty one (card mode), or the selected one (classic). */
  targetSlot(): number {
    return this.targetSlotFor(this.plan.move);
  }

  /**
   * The slot a card would go into. A frame's extra action (FIRST FLIGHT, READY GUARD: before the first; LAST STAND:
   * after the second) takes the cards it allows: first, when it comes first; once both actions are set, when it comes
   * last. A card that takes both actions goes in the first, with the second free.
   */
  targetSlotFor(card: CardId | null): number {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m) return -1;
    const f = this.frames();
    if (!this.view.cardMode) return f[this.plan.sel]?.open ? this.plan.sel : -1;
    const open = (k: number) => !!f[k]?.open && !this.plan.slots[k];
    const x = extraKind(m, me);
    const real = card === LURCH ? LURCH : card;
    const extraOk = (c: CardId | null) => !!c && extraAllows(me, c);
    if (x === "pre" && open(2) && extraOk(real)) return 2;
    const main = [0, 1].find(open);
    if (main !== undefined) {
      if (real && costOf(me, real) > 1 && (main !== 0 || !open(1))) return -1;
      return main;
    }
    if (x && open(2) && (!real || extraOk(real))) return 2;
    return -1;
  }

  /** What the order slots show: chosen cards, windups, charges and spent Instants. */
  displaySlots(): (Action | null)[] {
    const me = this.myMech();
    if (!me || !this.room?.match) return this.plan.slots;
    const d = this.draft();
    const f = slotFrames(this.room.match, me, d);
    return f.map((_, k) => {
      if (f[k].held === "charge") return { kind: "lock", of: me.st.charge?.action.kind };
      if (f[k].held === "wind") return { kind: "wind", of: k > 0 ? d[k - 1].kind : undefined };
      if (f[k].held === "spent" || f[k].held === "fixed") return d[k];
      return this.plan.slots[k];
    });
  }

  /** Plates to pick for a card in a slot, given what's been picked so far. */
  choices(card: CardId, slot: number): Choice[] {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m || slot < 0) return [];
    if (this.missileSpent(slot) && card === "missile") return [];
    const f = this.frames()[slot];
    const all = aimChoices(boardOf(m), me, card, f.origin, f.aim, this.plan.partial, card === "echo" ? f.prev : null);
    return this.tutorOn ? all.filter((c) => this.tutor.allowChoice(card, c.action)) : all;
  }

  choiceAt(card: CardId, x: number, y: number): Choice | null {
    if (!inRect(this.view.layout.arena, x, y) || (this.view.cardMode && inRect(this.view.layout.hand, x, y))) return null;
    return this.pickChoice(this.choices(card, this.targetSlotFor(card)), x, y);
  }

  /** The choice under a screen point. A mech's body counts as the plate it stands on; past that, the plate itself. */
  pickChoice(opts: Choice[], x: number, y: number): Choice | null {
    const id = this.mechAt(x, y);
    const on = id ? this.room?.match?.mechs.find((m) => m.id === id)?.pos : null;
    const mech = on ? opts.find((c) => eq(c.at, on)) : undefined;
    if (mech) return mech;
    const h = this.hexAt(x, y);
    return (h && opts.find((c) => eq(c.at, h))) || null;
  }

  /** Pick the plate under the pointer for the card being aimed. */
  aimAt(card: CardId, x: number, y: number): "done" | "step" | null {
    const ch = this.choiceAt(card, x, y);
    if (!ch) return null;
    if (!ch.done) {
      this.plan.partial = ch.action;
      sfx.select();
      return "step";
    }
    this.setSlot(ch.action);
    return "done";
  }

  aimHint(): string {
    const me = this.myMech(), card = this.plan.move;
    if (!me || !card) return "";
    const slot = this.targetSlot();
    const real = card === "echo" ? this.frames()[slot]?.prev : card;
    if (!real) return "";
    const aim = aimOf(me, real);
    const part = this.plan.partial;
    const twice = "dup" in aim && aim.dup ? " (ONE PLATE MAY BE PICKED TWICE)" : "";
    const volley = (n: number, of: number) => (n ? `${n}/${of} PICKED. PICK ANOTHER, OR CLICK A PICKED PLATE TO FIRE${twice}` : `PICK UP TO ${of} PLATES${twice}`);
    if (aim.type === "tiles") return volley(part?.targets?.length ?? 0, aim.n);
    if (aim.type === "strafe") return part?.dist === undefined ? "PICK WHERE TO MOVE" : `FROM THERE: ${volley(part?.targets?.length ?? 0, aim.n)}`;
    if (aim.type === "scoot") {
      const n = part?.targets?.length ?? 0;
      return n >= aim.n || part?.dist === 0 ? "NOW PICK WHERE TO MOVE AFTER FIRING" : volley(n, aim.n);
    }
    if (aim.type === "allin") return part ? `NOW PICK X: ${cardLevel(me.kit, real) >= 2 ? "X-1" : "X"} DAMAGE TO YOU IF IT HITS` : "PICK WHO TO HIT";
    return "";
  }

  /** Can this card go into the next slot right now? `of`: for a LURCH, the hand card flipped to play it. */
  canPlay(id: CardId, of?: CardId): boolean {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m || !me.alive) return false;
    if (this.tutorOn && !this.tutor.allowCard(id)) return false;
    // a RECALIBRATE needs both actions: no Instant may spend one
    if (isInstant(id)) return m.mode === "cards" && !instantProblem(m, me, id) && !(isRecal(this.plan.slots[0]) && costOf(me, id) > 0);
    const slot = this.targetSlotFor(id);
    if (slot < 0) return false;
    const card = id === LURCH ? of : id;
    if (!card || (id === LURCH && (m.mode !== "cards" || !m.lurch))) return false;
    // copies already planned, as themselves or flipped
    const used = this.plan.slots.filter((a) => a && (a.kind === LURCH ? a.of : a.kind) === card).length;
    if (me.cards && (this.handCount().get(card) ?? 0) <= used) return false;
    const f = this.frames()[slot];
    if (id === "echo" && !echoable(me, f.prev)) return false;
    if (pinnedIn(m, me, slot) && costOf(me, id) - me.priv.discount <= 1 && movesYou(me, { kind: id, of: f.prev ?? undefined })) return false;
    if (!needsAim(me, id, id === "echo" ? f.prev : null)) return true;
    const saved = this.plan.partial;
    this.plan.partial = null;
    const ok = this.choices(id, slot).length > 0;
    this.plan.partial = saved;
    return ok;
  }

  /** Play a card that needs no plate: straight into the next slot, or, for an Instant, right now. */
  playFree(id: CardId): void {
    if (isInstant(id)) {
      this.planning({ kind: "instant", card: id });
      sfx.play();
      return;
    }
    const slot = this.targetSlotFor(id);
    if (slot < 0) return;
    const prev = this.frames()[slot].prev;
    this.setSlot(id === "echo" ? { kind: "echo", of: prev ?? undefined } : { kind: id });
  }

  /**
   * The "draw" EmptyRule: once the plan plays every card left in the hand, those cards are committed and the top card
   * drawn at once (the room does it). Sent once per set of cards.
   */
  autoCommit(): void {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m || emptyRule(m) !== "draw" || this.room?.phase !== "planning" || this.locked() || this.replaying() || this.plan.marking) return;
    const add = commitSlots(m, me, this.outgoing());
    if (!add.some(Boolean)) return;
    const key = `${m.round}:${JSON.stringify(add)}`;
    if (this.plan.committed === key) return;
    this.plan.committed = key;
    this.planning({ kind: "commit", plan: this.outgoing() });
    this.handUI.say("HAND EMPTY: DREW YOUR TOP CARD. THE CARDS YOU PLAYED ARE SET.");
  }

  /** A planning move the room applies at once: Instants, Forecast's order, Stash's picks. */
  planning(move: PlanningMove): void {
    this.conn?.send({ type: "planning", move });
    this.plan.sent = "";
  }

  /** Empty a slot. Slot 2 was planned from slot 1's end, so it goes too if it no longer makes sense. */
  clearSlot(s: number): void {
    if (isRecal(this.plan.slots[s]) && this.room?.match && recalRule(this.room.match) === "slot") {
      this.plan.slots[s] = null;
      this.plan.marking = false;
      this.prune();
      sfx.unplay();
      return;
    }
    if (isRecal(this.plan.slots[s])) return this.cancelRecal();
    this.plan.slots[s] = null;
    this.prune();
    this.plan.sel = this.view.cardMode ? Math.max(0, this.targetSlot()) : s;
    this.plan.move = null;
    this.plan.partial = null;
  }

  /** The mech whose sprite is under a screen point, front-most first. */
  mechAt(x: number, y: number): string | null {
    let best: string | null = null, by = -Infinity;
    const rc = this.in3d ? this.stage!.lastCam! : null;
    if (!rc) ({ x, y } = this.boardXY(x, y)!);
    for (const v of this.scene.mechs.values()) {
      if (!v.alive || !v.visible) continue;
      if (rc) {
        // the sprite stands up off the deck: box it on screen from its feet to its head, nearest first
        const { W, H } = this.view, ox = this.scene.cx, oy = this.scene.cy;
        const fw = toWorld(v.x, v.y + 2, ox, oy, v.z);
        const foot = projectTo(rc, fw, W, H), head = projectTo(rc, [fw[0] + rc.u[0] * 30, fw[1] + rc.u[1] * 30, fw[2] + rc.u[2] * 30], W, H);
        if (!foot || !head) continue;
        const s = Math.abs(foot.y - head.y) / 30;
        if (x >= foot.x - 11 * s && x <= foot.x + 11 * s && y >= head.y && y <= foot.y + 3 * s && -foot.depth > by) (best = v.id), (by = -foot.depth);
        continue;
      }
      const top = v.y - v.z;
      if (x >= v.x - 11 && x <= v.x + 11 && y >= top - 26 && y <= top + 3 && v.sortY > by) (best = v.id), (by = v.sortY);
    }
    return best;
  }

  /** Classic: the missile pod fires once a round, so if the other slot fires it, this one can't. */
  missileSpent(slot: number): boolean {
    return this.room?.match?.mode === "classic" && this.plan.slots[1 - slot]?.kind === "missile";
  }

  setSlot(a: Action, sound = true): void {
    const s = this.targetSlotFor(a.kind);
    if (s < 0) return;
    if (a.kind === LURCH) {
      if (!this.plan.of) return;
      a = { ...a, of: this.plan.of };
    }
    this.plan.slots[s] = a;
    if (sound) sfx.select();
    this.prune();
    if (!this.view.cardMode && s === 0 && !this.plan.slots[1]) this.plan.sel = 1;
    this.plan.move = null;
    this.plan.of = null;
    this.plan.partial = null;
  }

  /** My hand this round. Cards I can't see (never mine) are left out. */
  hand(): CardId[] {
    const me = this.myMech();
    return (me?.cards?.hand ?? []).filter((c): c is CardId => c !== HIDDEN);
  }

  handCount(): Map<CardId, number> {
    return handCounts(this.hand());
  }

  locked(): boolean {
    return !!this.room?.locked.includes(this.you);
  }

  /** The plan as it goes to the room: an empty slot holds. */
  outgoing(): Plan {
    const out = [this.plan.slots[0] ?? IDLE, this.plan.slots[1] ?? IDLE];
    if (this.plan.slots[2]) out.push(this.plan.slots[2]);
    return out as Plan;
  }

  /** Are cards in hand being marked to discard for a RECALIBRATE? */
  recalOn(): boolean {
    const m = this.room?.match;
    const rule = m ? recalRule(m) : "both";
    if (rule === "both") return isRecal(this.plan.slots[0]);
    if (rule === "slot") return !!this.plan.marking && this.plan.slots.some(isRecal);
    return !!this.plan.marking;
  }

  /**
   * Order a RECALIBRATE, by the match's rule. "both": it fills both slots, so the planned cards go back to the hand,
   * kept aside in case it's taken back; cards marked in the hand ride on slot 1 as its discards. "slot": it goes in
   * the next free slot, and cards can be marked until DONE. "now": the planned cards go back to the hand while cards
   * are marked; CONFIRM makes it.
   */
  beginRecal(): void {
    const me = this.myMech(), m = this.room?.match;
    if (!me || !m || recalProblem(m, me)) return;
    if (this.tutorOn && !this.tutor.allowRecal()) return;
    const rule = recalRule(m);
    if (rule === "slot") {
      // one already planned: mark more cards
      if (this.plan.slots.some(isRecal)) {
        this.plan.marking = true;
        return;
      }
      const k = this.targetSlot();
      if (k < 0) return;
      this.plan.slots[k] = { kind: "idle", recal: true, toss: [] };
      this.plan.marking = true;
      this.plan.move = null;
      this.plan.of = null;
      this.plan.partial = null;
      sfx.reload();
      return;
    }
    if (!this.plan.saved) this.plan.saved = [...this.plan.slots];
    if (rule === "now") {
      this.plan.slots = [null, null];
      this.plan.marking = true;
      this.plan.toss = [];
      this.plan.move = null;
      this.plan.of = null;
      this.plan.partial = null;
      sfx.reload();
      return;
    }
    this.plan.slots = recalPlan();
    this.plan.move = null;
    this.plan.of = null;
    this.plan.partial = null;
    this.plan.sel = 0;
    sfx.reload();
  }

  /** "now" rule: make the RECALIBRATE. The room discards the marked cards and draws back up at once. */
  confirmRecal(): void {
    if (!this.plan.marking) return;
    this.planning({ kind: "recal", toss: this.plan.toss ?? [] });
    this.plan.marking = false;
    this.plan.toss = [];
    this.plan.saved = null;
    this.plan.slots = [null, null];
    sfx.reload();
  }

  /**
   * Take a RECALIBRATE back: the planned cards return to their slots, if they still fit. ("slot" rule: this only
   * finishes marking cards; the slot takes it back.)
   */
  cancelRecal(): void {
    const rule = this.room?.match ? recalRule(this.room.match) : "both";
    if (rule === "slot") {
      this.plan.marking = false;
      return;
    }
    if (rule === "now") {
      if (!this.plan.marking) return;
      this.plan.marking = false;
      this.plan.toss = [];
      this.plan.slots = this.plan.saved ? [...this.plan.saved] : [null, null];
      this.plan.saved = null;
      this.prune();
      sfx.unplay();
      return;
    }
    if (!isRecal(this.plan.slots[0])) return;
    this.plan.slots = this.plan.saved ? [...this.plan.saved] : [null, null];
    this.plan.saved = null;
    this.prune();
    sfx.unplay();
  }

  sendPlan(): void {
    // the first bout locks in only the plan the mechanic asked for
    if (this.tutorOn && !this.tutor.allowLock()) {
      sfx.clank();
      return;
    }
    // a volley with a plate or more picked already fires as it stands: locking in or running out of time doesn't lose it
    const part = this.plan.partial;
    if (part?.targets?.length) this.setSlot(part, false);
    this.plan.move = null;
    this.plan.partial = null;
    const plan = this.outgoing();
    this.conn?.send({ type: "plan", plan });
    this.plan.sent = JSON.stringify(plan);
    sfx.lock();
  }

  // ------------------------------------------------------------------------------------------ the story

  /** The first bout, planning: the coach is on. */
  get tutorOn(): boolean {
    return this.careerFight && this.career.inTutorialFight() && this.room?.phase === "planning" && !!this.myMech()?.alive && !this.replaying() && !this.locked();
  }

  /** Between rounds of a career fight (no replay running): the story's scene for this moment, if it has one. */
  storyBeats(): void {
    const m = this.room?.match;
    if (!this.careerFight || !m || this.story.active || this.replaying()) return;
    const id = this.career.fightBeat(m);
    if (!id) return;
    this.handUI.cancel();
    this.story.play(id, this.career.sceneVars(id));
  }

  makeTutor(): Tutor {
    return new Tutor({
      round: () => this.room?.match?.round ?? 0,
      slots: () => this.plan.slots,
      targetSlot: () => this.targetSlot(),
      origin: (slot) => this.frames()[slot].origin,
      held: () => this.handUI.heldId(),
      flipped: () => this.handUI.anyFlipped(),
      recalOn: () => isRecal(this.plan.slots[0]),
      cardRect: (id) => this.handUI.cardRect(id),
      handRect: () => this.handUI.handRect(),
      plateRect: (h) => this.plateRect(h),
      playRect: () => {
        const p = this.aimFrom();
        return p ? { x: p.x - 10, y: p.y - 14, w: 20, h: 20 } : null;
      },
      lockRect: () => this.handUI.lockRect(),
      recalRect: () => this.handUI.recalRect(),
    });
  }

  /** A plate's outline on screen, flat or in 3D (its six corners), or null when it can't be placed. */
  plateOutline(h: Hex): { x: number; y: number }[] | null {
    const c = this.scene.hexToScreen(h);
    const corners = [[-HEX_W / 2, 0], [-HEX_W / 4, -HEX_H / 2], [HEX_W / 4, -HEX_H / 2], [HEX_W / 2, 0], [HEX_W / 4, HEX_H / 2], [-HEX_W / 4, HEX_H / 2]];
    const pts = corners.map(([dx, dy]) => this.hudAt({ x: c.x + dx, y: c.y + dy - 2, z: 0 }));
    return pts.every((p) => !!p) ? pts.map((p) => ({ x: p!.x, y: p!.y + 2 })) : null;
  }

  /** A plate's box on screen, flat or in 3D. */
  plateRect(h: Hex): Rect | null {
    const pts = this.plateOutline(h);
    if (!pts) return null;
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const x = Math.round(Math.min(...xs)), y = Math.round(Math.min(...ys));
    return { x, y, w: Math.round(Math.max(...xs)) - x, h: Math.round(Math.max(...ys)) - y };
  }

  /** What a story line can point at, by name. */
  pointAt(name: string): Rect | null {
    if (this.screen === "career") return this.career.pointAt(name);
    if (this.screen !== "room" || !this.handActive()) return null;
    const hu = this.handUI;
    if (name === "slots") {
      const a = hu.slotRect(0), b = hu.slotRect(1);
      return { x: Math.min(a.x, b.x), y: Math.min(a.y, b.y), w: Math.max(a.x + a.w, b.x + b.w) - Math.min(a.x, b.x), h: Math.max(a.h, b.h) };
    }
    if (name === "drawpile") return hu.drawPile();
    if (name === "hand") return hu.handRect();
    if (name === "recal") return hu.recalRect();
    if (name === "lock") return hu.lockRect();
    if (name === "flagged") {
      const rs = (this.room?.match?.flagged ?? []).map((h) => this.plateRect(h)).filter((r): r is Rect => !!r);
      if (!rs.length) return null;
      const x0 = Math.min(...rs.map((r) => r.x)), y0 = Math.min(...rs.map((r) => r.y));
      return { x: x0, y: y0, w: Math.max(...rs.map((r) => r.x + r.w)) - x0, h: Math.max(...rs.map((r) => r.y + r.h)) - y0 };
    }
    return null;
  }

  /** The coach's box and its arrow, while you plan the first bout. */
  drawTutor(): void {
    const now = this.tutor.now();
    if (!now) return;
    const ctx = this.view.ctx, L = this.view.layout, t = this.scene.time;
    const mark = now.mark ? this.plateOutline(now.mark) : null;
    if (mark) {
      ctx.beginPath();
      mark.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.closePath();
      ctx.lineWidth = 3;
      ctx.strokeStyle = C.ink;
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = Math.floor(t * 4) % 2 ? C.gold : "#ffffff";
      ctx.stroke();
    }
    if (now.at) drawPointer(ctx, now.at, t);
    // up top under the countdown, below LAST TURN if it's in the way, else just above the hand. On a phone the camera
    // buttons have the right edge, so it's narrower and keeps left.
    const A = L.arena, port = L.portrait, x = (w: number) => (port ? 6 : L.W / 2 - w / 2);
    drawCoach(ctx, this.ui, port ? L.W - 36 : L.W, this.view.touch ? forTouch(now.text) : now.text, t, (w, h) => [[x(w), A.y + 12], [x(w), this.barY() + this.tapH() + 4], [x(w), A.y + A.h - h - 4]], now.at, [now.mark ? this.plateRect(now.mark) : null, this.lastTurnRect()]);
  }

  // ------------------------------------------------------------------------------------------ screens

  drawScreen(): void {
    if (this.screen === "title") return this.drawTitle();
    if (this.screen === "career") {
      this.career.draw();
      return this.muteButton();
    }
    if (this.screen === "online") return this.drawOnline();
    if (this.screen === "connecting") {
      if (this.discord) return this.drawCentered("SIGNING IN WITH DISCORD...", SERVER_URL ? "THE FREE SERVER CAN TAKE A MINUTE TO WAKE UP" : undefined);
      if (this.conn instanceof PeerHostConnection) return this.drawCentered("OPENING YOUR ROOM...", undefined, true);
      if (this.conn instanceof PeerGuestConnection) return this.drawCentered(`LINKING TO ROOM ${this.conn.code}...`, "CONNECTING STRAIGHT TO THE HOST'S BROWSER", true);
      return this.drawCentered("LINKING TO THE ARENA...");
    }
    if (this.screen === "error") return this.drawError();
    const r = this.room;
    if (!r) return this.drawCentered("WAITING FOR THE SERVER...");
    this.drawTopBar();
    if (this.screen !== "room" || !this.room) return;
    if (r.phase === "lobby") {
      this.drawLobby();
      return this.drawNotice();
    }
    // the Self Destruct warning owns the pointer while it's up
    if (this.sdAsk && !this.canSelfDestruct()) this.sdAsk = false;
    this.ui.muted = this.sdAsk || this.logAt !== null;
    this.drawBoardWords();
    this.drawPilots();
    if (r.phase === "over" && !this.replaying()) this.drawResults();
    else if (this.view.cardMode) this.handUI.draw();
    else this.drawPanel();
    this.drawCamBar();
    this.drawSelfDestruct();
    this.ui.muted = false;
    if (this.sdAsk) this.drawSelfDestructAsk();
    this.storyBeats();
    if (this.tutorOn && !this.story.active && !this.showHelp && !this.inspect) this.drawTutor();
    if (this.logAt === null) this.inspectClicks();
    if (this.inspect) {
      const opened = this.inspect !== this.inspectWas;
      this.inspect = drawInspect({ view: this.view, ui: this.ui, room: this.room, you: this.you, time: this.scene.time }, this.inspect, opened);
    }
    this.inspectWas = this.inspect;
    if (this.showHelp) this.drawHelp();
    else if (this.logAt !== null) this.drawLog();
    this.drawNotice();
    this.tapUsed = false;
  }

  /** Self Destruct is on offer while you plan: alive, not locked in, and a free first slot to wind up from. */
  canSelfDestruct(): boolean {
    const r = this.room, me = this.myMech();
    if (this.screen !== "room" || r?.phase !== "planning" || !me?.alive || this.locked() || (this.replaying() && this.replayKind === "live")) return false;
    // it takes both actions of one round
    const f = this.frames();
    return f[0].open && f[1].open;
  }

  /** Where the Self Destruct switch sits this frame: right of RECALIBRATE (or of LOCK IN, classic), while you plan. */
  sdRect(): Rect | null {
    const r = this.room;
    if (this.screen !== "room" || r?.phase !== "planning" || !this.myMech()?.alive || this.locked() || this.replaying()) return null;
    if (this.bare || this.inspect || this.showHelp) return null;
    if (!this.view.cardMode) return this.sdClassic;
    return this.handActive() ? this.handUI.sdRect() : null;
  }

  /**
   * Self Destruct: a small skull right of RECALIBRATE under a striped guard, hinged at the top. A click flips the
   * guard up (another flips it back down); then the skull asks before anything happens.
   */
  drawSelfDestruct(): void {
    const R = this.sdRect();
    if (!R) {
      this.sdGuard = false;
      this.sdFlip = 0;
      return;
    }
    const armed = this.canSelfDestruct();
    if (!armed) this.sdGuard = false;
    this.sdFlip = this.sdGuard ? Math.min(1, this.sdFlip + this.dt / 0.12) : Math.max(0, this.sdFlip - this.dt / 0.12);
    const ctx = this.view.ctx, f = this.sdFlip, p = this.view.pointer;
    // flipped all the way, the guard stands up above the switch: its underside is what you click to close it
    const raised = Math.round(Math.abs(Math.cos((SD_FLIP * Math.PI) / 180)) * R.h);
    const tab: Rect = { x: R.x - 1, y: R.y - raised - 1, w: R.w + 2, h: raised + 1 };
    const open = this.sdGuard && f >= 1;
    const overSkull = open && this.ui.hover(R), overTab = this.sdGuard && this.ui.hover(tab), overGuard = !this.sdGuard && this.ui.hover(R);
    // the housing, and the skull button inside it once the guard lifts
    ctx.fillStyle = C.ink;
    ctx.fillRect(R.x - 1, R.y - 1, R.w + 2, R.h + 2);
    if (f > 0) {
      const glow = 0.5 + 0.5 * Math.sin(this.scene.time * 6);
      ctx.fillStyle = overSkull ? "#5a1420" : "#2a0a10";
      ctx.fillRect(R.x, R.y, R.w, R.h);
      ctx.fillStyle = shade(C.live, -0.6 + glow * 0.35);
      ctx.fillRect(R.x, R.y + R.h - 1, R.w, 1);
      const dy = overSkull && p.down ? 1 : 0;
      // the skull's pixels fill 7x7 of its 9x9 icon: centre those
      drawIcon(ctx, "skull", R.x + Math.floor((R.w - 7) / 2), R.y + Math.floor((R.h - 7) / 2) + dy, overSkull ? "#ff8a80" : C.live);
    }
    // the guard turns about its top edge: its striped face shrinks toward the hinge, then its underside rises above it
    const c = Math.cos((f * SD_FLIP * Math.PI) / 180);
    const gh = Math.round(Math.abs(c) * R.h);
    if (c >= 0 && gh > 0) {
      ctx.globalAlpha = armed ? 1 : 0.45;
      for (let y = 0; y < gh; y++) {
        const sy = Math.floor((y * R.h) / gh);
        for (let x = 0; x < R.w; x++) {
          ctx.fillStyle = (x + sy) % 6 < 3 ? (overGuard ? "#ffe680" : C.gold) : "#1a1622";
          ctx.fillRect(R.x + x, R.y + y, 1, 1);
        }
      }
      ctx.fillStyle = overGuard ? "#ffffff" : shade(C.gold, -0.45);
      ctx.fillRect(R.x, R.y + gh - 1, R.w, 1);
      ctx.globalAlpha = 1;
    } else if (gh > 0) {
      ctx.fillStyle = C.ink;
      ctx.fillRect(R.x - 1, R.y - gh - 1, R.w + 2, gh + 1);
      ctx.fillStyle = overTab ? "#4a4468" : "#34304a";
      ctx.fillRect(R.x, R.y - gh, R.w, gh);
      ctx.fillStyle = overTab ? C.gold : "#5a5478";
      ctx.fillRect(R.x, R.y - gh, R.w, 1);
    }
    // the hinge pin
    ctx.fillStyle = "#8a83a8";
    ctx.fillRect(R.x - 1, R.y - 1, R.w + 2, 1);
    // clicks: the closed guard lifts; up, the guard drops back down and the skull asks
    if (!this.sdGuard) {
      if (this.ui.zone(R) && armed) {
        this.sdGuard = true;
        sfx.clank();
      }
    } else {
      if (this.ui.zone(tab)) {
        this.sdGuard = false;
        sfx.clank();
      } else if (this.ui.zone(R) && open) {
        this.ui.consume();
        if (this.career.inTutorialFight()) {
          // not in the first bout: the mechanic has words
          this.sdGuard = false;
          sfx.clank();
          this.story.play(this.sdJokes++ ? "tut:sd2" : "tut:sd1", this.career.sceneVars("tut:sd1"));
          return;
        }
        this.sdAsk = true;
        sfx.alarm();
      }
    }
  }

  drawSelfDestructAsk(): void {
    const { W, H } = this.view.layout, ctx = this.view.ctx;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const pw = Math.min(250, W - 16), ph = 104;
    const P = { x: Math.round(W / 2 - pw / 2), y: Math.round(H / 2 - ph / 2), w: pw, h: ph };
    this.ui.panel(P, C.live, "#1a0d16");
    // hazard stripes along the top
    for (let x = 0; x < P.w - 4; x += 8) {
      ctx.fillStyle = (x / 8) % 2 ? C.ink : C.live;
      ctx.fillRect(P.x + 2 + x, P.y + 2, Math.min(8, P.w - 4 - x), 3);
    }
    drawIcon(ctx, "skull", P.x + 8, P.y + 11, C.live);
    drawText(ctx, "SELF DESTRUCT?", P.x + 22, P.y + 12, C.live);
    const lines = [
      "YOUR MECH WILL BE DESTROYED. NOTHING CAN SAVE IT.",
      "EVERY ADJACENT MECH TAKES 1 AND IS SHOVED 1.",
      "IT TAKES BOTH ACTIONS AND LOCKS YOU IN.",
      "TAKE THE LAST RIVAL WITH YOU AND IT'S A DRAW.",
    ];
    let y = P.y + 28;
    for (const l of wrap(lines.join(" "), P.w - 16, "mini")) {
      drawText(ctx, l, P.x + 8, y, C.text, { font: "mini" });
      y += 8;
    }
    const bw = Math.floor((P.w - 24) / 2);
    const yes = { x: P.x + 8, y: P.y + P.h - 24, w: bw, h: 16 };
    const no = { x: P.x + P.w - 8 - bw, y: P.y + P.h - 24, w: bw, h: 16 };
    if (this.ui.button(no, "CANCEL", { font: "mini" }) || this.view.keys.includes("Escape")) {
      this.sdAsk = false;
      sfx.click();
      return;
    }
    if (this.ui.button(yes, "DETONATE", { font: "mini", color: C.live, selected: true })) {
      this.sdAsk = false;
      this.selfDestruct();
    }
  }

  /** Plan Self Destruct (it takes both actions of the round) and lock in. */
  selfDestruct(): void {
    if (!this.canSelfDestruct()) return;
    this.plan.slots = [{ kind: SELF_DESTRUCT }, null];
    this.plan.saved = null;
    this.plan.move = null;
    this.plan.partial = null;
    this.prune();
    this.sendPlan();
    this.juice.slam("SELF DESTRUCT ARMED", C.live, 1.2, "NO TURNING BACK... UNLESS YOU UNLOCK", 2);
  }

  drawNotice(): void {
    const age = this.scene.time - this.notice.at;
    if (age > 3 || !this.notice.text) return;
    const { W, H } = this.view.layout, ctx = this.view.ctx;
    const lines = wrap(this.notice.text, Math.min(300, W - 24), "mini");
    const w = Math.min(310, W - 12), h = lines.length * 7 + 8, x = Math.round(W / 2 - w / 2), y = Math.round(H * 0.3);
    ctx.globalAlpha = Math.min(1, (3 - age) * 3);
    this.ui.panel({ x, y, w, h }, C.hazard, C.ink);
    lines.forEach((l, i) => drawText(ctx, l, W / 2, y + 5 + i * 7, "#ffffff", { font: "mini", align: "center" }));
    ctx.globalAlpha = 1;
  }

  /** Click a mech on the board to open its info panel. */
  inspectClicks(): void {
    const p = this.view.pointer;
    if (this.inspect || this.showHelp || !this.room?.match || this.bare) return;
    const aiming = this.view.cardMode ? this.handUI.consumed || this.handUI.holding || this.plan.move !== null : this.plan.move !== null;
    if (aiming || !inRect(this.view.layout.arena, p.x, p.y) || inRect(this.view.layout.hand, p.x, p.y)) return;
    const id = this.mechAt(p.x, p.y);
    if (!id) return;
    if (!this.ui.hot && p.inside) {
      this.ui.hot = true;
      // a quiet label under the pointer: what clicking does
      const seat = this.seat(id);
      if (seat) drawText(this.view.ctx, `${seat.name}: INFO`, p.x + 6, p.y + 10, "#ffffff", { font: "mini", outline: C.ink });
    }
    if (p.released && !this.tapUsed) {
      this.inspect = id;
      sfx.click();
    }
  }

  drawCentered(text: string, sub?: string, cancel = false): void {
    const { W, H } = this.view.layout, ctx = this.view.ctx;
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    drawText(ctx, text, W / 2, H / 2 - 4, C.text, { align: "center", outline: C.ink });
    if (sub) drawText(ctx, sub, W / 2, H / 2 + 10, C.dim, { font: "mini", align: "center" });
    const dots = Math.floor(this.scene.time * 4) % 4;
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = i < dots ? C.gold : C.faint;
      ctx.fillRect(W / 2 - 8 + i * 6, H / 2 + 22, 3, 3);
    }
    if (cancel && this.ui.button({ x: W / 2 - 40, y: H / 2 + 36, w: 80, h: 16 }, "CANCEL", { font: "mini", quiet: true })) this.leave();
  }

  drawError(): void {
    const { W, H } = this.view.layout, ctx = this.view.ctx;
    ctx.fillStyle = "rgba(7,6,13,0.85)";
    ctx.fillRect(0, 0, W, H);
    drawText(ctx, this.discord ? "CONNECTION LOST" : "NO LINK", W / 2, H / 2 - 30, C.hazard, { align: "center", scale: 2 });
    wrap(this.error.toUpperCase(), W - 40, "mini").forEach((l, i) => drawText(ctx, l, W / 2, H / 2 - 6 + i * 8, C.dim, { font: "mini", align: "center" }));
    if (this.discord) {
      if (this.ui.button({ x: W / 2 - 50, y: H / 2 + 24, w: 100, h: 18 }, "TRY AGAIN", { color: C.gold })) location.reload();
    } else if (this.ui.button({ x: W / 2 - 50, y: H / 2 + 24, w: 100, h: 18 }, "BACK", { color: C.gold })) {
      this.leave();
      this.screen = "online";
    }
  }

  /** The logo's letters as a mask (per scale), and a scratch layer the glint is cut out on. */
  private logoMask: { scale: number; cv: HTMLCanvasElement } | null = null;
  private glintLayer: HTMLCanvasElement | null = null;

  logo(cx: number, y: number, scale: number): void {
    const ctx = this.view.ctx;
    const t = this.scene.time;
    // the letters a touch off white, so a white glint can show on them
    drawText(ctx, "HARDPOINT", cx, y, "#e2dcf2", { scale, align: "center", outline: C.ink, shadow: "#ff4d3d" });
    // a glint that sweeps across the letters, and only the letters (cut out by their mask)
    const w = Math.ceil(measure("HARDPOINT", "big", scale)), h = 7 * scale;
    if (!this.logoMask || this.logoMask.scale !== scale) {
      const cv = document.createElement("canvas");
      cv.width = w;
      cv.height = h;
      const mc = cv.getContext("2d")!;
      mc.imageSmoothingEnabled = false;
      drawText(mc, "HARDPOINT", 0, 0, "#ffffff", { scale });
      this.logoMask = { scale, cv };
    }
    const g = (this.glintLayer ??= document.createElement("canvas"));
    if (g.width !== w || g.height !== h) (g.width = w), (g.height = h);
    const gc = g.getContext("2d")!;
    gc.globalCompositeOperation = "source-over";
    gc.clearRect(0, 0, w, h);
    const sweep = w + h + 60;
    const gx = ((t * 110) % (sweep + 120)) - h - 30;
    for (let i = 0; i < h; i++) {
      // leaning like a light streak: a bright core with a soft edge either side
      const x = Math.round(gx + (h - i) * 0.6);
      gc.fillStyle = "rgba(255,255,255,0.45)";
      gc.fillRect(x - scale, i, scale * 4, 1);
      gc.fillStyle = "#ffffff";
      gc.fillRect(x, i, scale * 2, 1);
    }
    gc.globalCompositeOperation = "destination-in";
    gc.drawImage(this.logoMask.cv, 0, 0);
    ctx.drawImage(g, Math.round(cx - w / 2), Math.round(y));
    drawText(ctx, "THE CRUCIBLE CIRCUIT", cx, y + 7 * scale + 5, C.gold, { align: "center", outline: C.ink });
  }

  drawTitle(): void {
    const { W, H } = this.view.layout, ctx = this.view.ctx;
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const scale = W < 400 ? 4 : 6;
    const y0 = Math.round(H * 0.16);
    this.logo(W / 2, y0, scale);
    drawText(ctx, "PLAN IN SECRET. STRIKE AT ONCE. LAST MECH STANDING.", W / 2, y0 + 7 * scale + 18, C.dim, { font: "mini", align: "center" });

    const bw = Math.min(200, W - 40), bx = Math.round(W / 2 - bw / 2);
    let y = Math.round(H * 0.5);
    // callsign field
    drawText(ctx, "CALLSIGN", bx, y - 9, C.dim, { font: "mini" });
    const nameRect = { x: bx, y, w: bw, h: 16 };
    this.ui.panel(nameRect, undefined, C.ink);
    drawText(ctx, this.name, bx + 6, y + 5, "#ffffff");
    if (Math.floor(this.scene.time * 2) % 2) drawText(ctx, "EDIT", bx + bw - 6, y + 6, C.faint, { font: "mini", align: "right" });
    if (this.ui.clicked(nameRect)) this.editText(nameRect, this.name, 12, (v) => {
      this.name = v.toUpperCase().replace(/[^A-Z0-9 \-!?.]/g, "").trim().slice(0, 12) || this.name;
      save("hp.name", this.name);
    });
    if (this.ui.hover(nameRect)) this.ui.hot = true;
    y += 26;
    if (this.ui.button({ x: bx, y, w: bw, h: 20 }, "CAREER", { color: C.gold, icon: "plate", selected: true })) {
      this.career.open();
      this.screen = "career";
    }
    y += 26;
    if (this.ui.button({ x: bx, y, w: bw, h: 20 }, "SOLO VS AI", { color: C.gold, icon: "dash" })) this.solo();
    y += 26;
    if (this.ui.button({ x: bx, y, w: bw, h: 20 }, "PLAY ONLINE", { color: "#33c4ff", icon: "swipe" })) this.screen = "online";
    const open = lobby.rooms.filter((l) => l.phase === "lobby" && l.people < ROOM_CAPACITY).length;
    if (open) drawText(ctx, `${open} OPEN`, bx + bw - 6, y + 8, "#5bff8a", { font: "mini", align: "right" });
    // the balance editor: every card, part and frame's numbers
    const tested = hasLocalTuning();
    if (this.ui.button({ x: 4, y: H - 18, w: 92, h: 14 }, "BALANCE EDITOR", { font: "mini", quiet: !tested, color: tested ? C.hazard : undefined })) location.href = "tuning.html";
    if (tested) drawText(ctx, "TEST VALUES ON: SOLO, CAREER AND ROOMS YOU HOST USE YOUR EDITS", 100, H - 13, C.hazard, { font: "mini" });
    this.muteButton();
  }

  /** Online: the public room list, and ways to open a room or join one by code. */
  drawOnline(): void {
    const { W, H } = this.view.layout, ctx = this.view.ctx;
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const scale = W < 400 ? 3 : 4;
    this.logo(W / 2, 14, scale);
    const pw = Math.min(340, W - 16), px = Math.round(W / 2 - pw / 2);
    let y = 14 + 7 * scale + 22;
    drawText(ctx, "ONLINE ROOMS", px, y, "#ffffff");
    // (small print goes on as many rows as the screen needs)
    const print = (text: string, color: string) => {
      for (const l of wrap(text, pw, "mini")) (drawText(ctx, l, px, y, color, { font: "mini" }), (y += 7));
    };
    y += 12;
    print(`UP TO ${ROOM_CAPACITY} PEOPLE A ROOM. EMPTY SEATS CAN BE AI PILOTS.`, C.dim);
    y += 5;
    const third = Math.floor((pw - 8) / 3);
    if (this.ui.button({ x: px, y, w: third, h: 20 }, "PUBLIC ROOM", { font: "mini", color: "#33c4ff", icon: "swipe" })) this.hostRoom(true);
    if (this.ui.button({ x: px + third + 4, y, w: third, h: 20 }, "PRIVATE ROOM", { font: "mini", color: C.gold, icon: "plate" })) this.hostRoom(false);
    const joinRect = { x: px + 2 * (third + 4), y, w: pw - 2 * (third + 4), h: 20 };
    if (this.ui.button(joinRect, "JOIN BY CODE", { font: "mini", color: "#5bff8a", icon: "missile" }))
      this.editText(joinRect, "", 8, (v) => v && this.joinRoom(v), "ROOM CODE");
    y += 24;
    print("PUBLIC ROOMS SHOW HERE FOR ANYONE TO JOIN. PRIVATE ROOMS NEED THEIR CODE OR INVITE LINK.", C.faint);
    y += 6;
    // the list
    const rooms = lobby.rooms;
    const status =
      lobby.status === "down"
        ? "CAN'T REACH THE MATCHMAKING SERVICE. RETRYING..."
        : lobby.status === "connecting"
          ? "LOOKING FOR PUBLIC ROOMS..."
          : rooms.length
            ? `${rooms.length} PUBLIC ROOM${rooms.length === 1 ? "" : "S"}`
            : "NO PUBLIC ROOMS RIGHT NOW. OPEN ONE AND IT SHOWS UP HERE FOR EVERYONE.";
    print(status, lobby.status === "down" ? C.hazard : C.dim);
    y += 3;
    const foot = wrap("ROOMS RUN IN THE HOST'S BROWSER: IF THE HOST LEAVES, THE ROOM CLOSES.", pw - 70, "mini");
    const rowH = 20, bottom = H - 30;
    const fit = Math.max(1, Math.floor((bottom - y) / (rowH + 2)));
    const shown = rooms.slice(0, fit);
    shown.forEach((l, i) => {
      const rect = { x: px, y: y + i * (rowH + 2), w: pw, h: rowH };
      const full = l.people >= ROOM_CAPACITY;
      this.ui.panel(rect, full ? C.faint : l.phase === "lobby" ? "#33c4ff" : C.gold, C.panel);
      drawText(ctx, `${l.host}'S ROOM`, rect.x + 6, rect.y + 4, "#ffffff");
      const venue = l.venue === "random" ? "RANDOM" : VENUES[l.venue]?.name ?? "";
      const what = [l.phase === "lobby" ? "IN LOBBY" : l.phase === "over" ? "MATCH ENDING" : "MATCH ON", l.mode === "cards" ? "CARDS" : "CLASSIC", l.garage === "open" ? "OPEN GARAGE" : "", venue.toUpperCase()].filter(Boolean).join("  ");
      drawText(ctx, `${l.code}  ${what}`, rect.x + 6, rect.y + 13, C.dim, { font: "mini" });
      const bwJ = 46;
      drawText(ctx, `${l.people}/${ROOM_CAPACITY}`, rect.x + pw - bwJ - 10, rect.y + 7, full ? C.hazard : "#ffffff", { align: "right" });
      const label = full ? "FULL" : l.phase === "lobby" ? "JOIN" : "WATCH";
      if (this.ui.button({ x: rect.x + pw - bwJ - 4, y: rect.y + 3, w: bwJ, h: rowH - 6 }, label, { font: "mini", disabled: full, color: l.phase === "lobby" ? "#5bff8a" : C.gold })) this.joinRoom(l.code);
    });
    if (rooms.length > shown.length) drawText(ctx, `+${rooms.length - shown.length} MORE`, W / 2, y + shown.length * (rowH + 2) + 2, C.dim, { font: "mini", align: "center" });
    if (this.ui.button({ x: px, y: H - 22, w: 60, h: 14 }, "BACK", { font: "mini", quiet: true }) || (!this.input && this.view.keys.includes("Escape"))) this.screen = "title";
    foot.forEach((l, i) => drawText(ctx, l, px + pw, H - 15 - (foot.length * 7) / 2 + i * 7, C.faint, { font: "mini", align: "right" }));
    this.muteButton();
  }

  // ---------------------------------------------------------------- dev commands

  private devLog: { text: string; at: number }[] = [];
  private devHistory: string[] = [];

  /** Run a dev command and keep its output on screen for a while. */
  dev(line: string): string[] {
    const host: DevHost = {
      career: this.career,
      room: () => (this.conn?.local && this.screen === "room" ? (this.conn as LocalConnection).room : null),
      play: (id) => this.story.play(id, this.career.sceneVars(id)),
    };
    const out = runDev(host, line);
    const at = performance.now();
    this.devLog.push({ text: `> ${line.toUpperCase()}`, at }, ...out.map((text) => ({ text, at })));
    this.devLog = this.devLog.slice(-14);
    if (line.trim()) this.devHistory = [line, ...this.devHistory.filter((x) => x !== line)].slice(0, 20);
    return out;
  }

  private openDev(): void {
    const { W } = this.view.layout;
    this.editText({ x: 4, y: 2, w: Math.min(300, W - 8), h: 12 }, "", 60, (v) => v && this.dev(v), "DEV: TYPE HELP (UP FOR LAST)");
    const el = this.input;
    if (!el) return;
    let k = -1;
    el.addEventListener("keydown", (e) => {
      if (e.key === "`" || e.key === "~") e.preventDefault();
      if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
      k = Math.max(-1, Math.min(this.devHistory.length - 1, k + (e.key === "ArrowUp" ? 1 : -1)));
      el.value = k < 0 ? "" : this.devHistory[k];
      e.preventDefault();
    });
  }

  private drawDevLog(ctx: CanvasRenderingContext2D, W: number): void {
    const now = performance.now();
    this.devLog = this.devLog.filter((l) => now - l.at < 9000);
    if (!this.devLog.length) return;
    const y0 = 16;
    const w = Math.min(W - 8, 460);
    ctx.fillStyle = "rgba(10,10,20,0.85)";
    ctx.fillRect(4, y0, w, this.devLog.length * 7 + 4);
    this.devLog.forEach((l, i) => {
      ctx.globalAlpha = Math.min(1, (9000 - (now - l.at)) / 1000);
      drawText(ctx, l.text.slice(0, Math.floor((w - 6) / 4)), 7, y0 + 3 + i * 7, l.text.startsWith(">") ? "#9d8cff" : "#ffffff", { font: "mini" });
      ctx.globalAlpha = 1;
    });
  }

  /** A real text input over the canvas, so phones get their keyboard. */
  editText(r: Rect, initial: string, max: number, done: (v: string) => void, placeholder = ""): void {
    this.input?.remove();
    const el = document.createElement("input");
    const cv = this.view.canvas.getBoundingClientRect();
    const k = cv.width / this.view.W;
    Object.assign(el.style, {
      position: "fixed",
      left: `${cv.left + r.x * k}px`,
      top: `${cv.top + r.y * k}px`,
      width: `${r.w * k}px`,
      height: `${r.h * k}px`,
      font: `${Math.round(9 * k)}px monospace`,
    });
    el.className = "overlay-input";
    el.maxLength = max;
    el.value = initial;
    el.placeholder = placeholder;
    el.autocapitalize = "characters";
    el.spellcheck = false;
    document.body.appendChild(el);
    this.input = el;
    setTimeout(() => el.focus(), 0);
    let finished = false;
    const finish = (ok: boolean) => {
      if (finished) return;
      finished = true;
      const v = el.value.trim();
      el.remove();
      this.input = null;
      if (ok) done(v);
    };
    el.addEventListener("keydown", (e) => {
      if (e.key === "Enter") finish(true);
      if (e.key === "Escape") finish(false);
    });
    el.addEventListener("blur", () => finish(true));
  }

  /** The speaker in the top right corner: opens the audio settings. */
  muteButton(): void {
    const { W } = this.view.layout;
    const r = { x: W - 14, y: 3, w: 11, h: 11 };
    drawIcon(this.view.ctx, isMuted() ? "mute" : "sound", r.x + 1, r.y + 1, this.ui.hover(r) || this.audioPanel ? "#ffffff" : C.dim);
    if (this.ui.hover(r)) {
      this.ui.hot = true;
      drawText(this.view.ctx, "SETTINGS: SOUND, SPEED, REPLAYS", W - 4, 20, "#ffffff", { font: "mini", align: "right", outline: C.ink });
    }
    if (this.ui.clicked(r)) {
      this.audioPanel = true;
      this.ui.consume();
      sfx.click();
    }
  }

  /** Which music fits what's on screen: the career hub, a match being fought, or the menus (lobbies included). */
  musicTrack(): Track | null {
    // story scenes play in silence (except in a fight, where the match music carries on under the champion's lines)
    if (this.story.active && this.screen !== "room") return null;
    if (this.screen === "career") return "career";
    const r = this.room;
    if (this.screen === "room" && r?.match && r.phase !== "lobby") return "battle";
    return "menu";
  }

  /** Take this frame's pointer and keys away from the screen under the audio panel; the panel gets them back. */
  holdInput(): { pointer: View["pointer"]; keys: string[] } {
    const p = this.view.pointer;
    const held = { pointer: { ...p }, keys: [...this.view.keys] };
    p.pressed = p.released = p.down = p.rightPressed = p.inside = false;
    p.wheel = 0;
    this.view.keys.length = 0;
    return held;
  }

  /** The settings: music and effects volume, mute, and how replays play. Drawn last, over everything. */
  drawAudioPanel(held: { pointer: View["pointer"]; keys: string[] }): void {
    Object.assign(this.view.pointer, held.pointer);
    this.view.keys.push(...held.keys);
    this.ui.begin();
    this.ui.muted = false;
    const { W, H } = this.view.layout, ctx = this.view.ctx, p = this.view.pointer;
    const pw = Math.min(230, W - 12), ph = 136;
    const r = { x: Math.round(W / 2 - pw / 2), y: Math.round(H / 2 - ph / 2), w: pw, h: ph };
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    this.ui.panel(r, C.gold, "#100e1e");
    drawText(ctx, "SETTINGS", r.x + 8, r.y + 7, C.gold);
    const row = (label: string, y: number, value: number, set: (v: number) => void) => {
      drawText(ctx, label, r.x + 8, y + 4, C.text, { font: "mini" });
      const bx = r.x + 56, bw = r.w - 56 - 34;
      const minus = { x: bx, y, w: 12, h: 12 }, plus = { x: bx + bw - 12, y, w: 12, h: 12 };
      const bar = { x: bx + 16, y: y + 2, w: bw - 32, h: 8 };
      let v = value;
      if (this.ui.button(minus, "-", { font: "mini" })) v -= 0.1;
      if (this.ui.button(plus, "+", { font: "mini" })) v += 0.1;
      // press or drag on the bar to set it
      const grab = { x: bar.x - 3, y: bar.y - 3, w: bar.w + 6, h: bar.h + 6 };
      if (this.ui.held(grab) || ((p.down || p.pressed) && this.ui.hover(grab))) v = (p.x - bar.x) / bar.w;
      if (this.ui.hover(grab)) this.ui.hot = true;
      v = Math.round(Math.min(1, Math.max(0, v)) * 20) / 20;
      if (v !== value) set(v);
      ctx.fillStyle = C.ink;
      ctx.fillRect(bar.x - 1, bar.y - 1, bar.w + 2, bar.h + 2);
      ctx.fillStyle = C.panel2;
      ctx.fillRect(bar.x, bar.y, bar.w, bar.h);
      ctx.fillStyle = isMuted() ? C.faint : C.gold;
      ctx.fillRect(bar.x, bar.y, Math.round(bar.w * v), bar.h);
      drawText(ctx, `${Math.round(v * 100)}%`, r.x + r.w - 8, y + 4, C.dim, { font: "mini", align: "right" });
    };
    row("MUSIC", r.y + 24, getMusicVolume(), setMusicVolume);
    row("EFFECTS", r.y + 44, getSfxVolume(), (v) => {
      setSfxVolume(v);
      sfx.click();
    });
    // how rounds play out, and which action replays run
    const pick = <T extends string | number>(label: string, y: number, opts: readonly { v: T; label: string }[], now: T, set: (v: T) => void) => {
      drawText(ctx, label, r.x + 8, y + 4, C.text, { font: "mini" });
      const x0 = r.x + 74, w = Math.floor((r.x + r.w - 8 - x0 - 2 * (opts.length - 1)) / opts.length);
      opts.forEach((o, i) => {
        if (this.ui.button({ x: x0 + i * (w + 2), y, w, h: 12 }, o.label, { font: "mini", color: C.gold, selected: o.v === now })) set(o.v);
      });
    };
    pick("ROUND SPEED", r.y + 64, SPEEDS.map((v) => ({ v, label: `${v}X` })), prefs.speed, setSpeed);
    const MODE = { all: "ALL", end: "END ONLY", off: "OFF" };
    pick("ACTION REPLAYS", r.y + 82, REPLAY_MODES.map((v) => ({ v, label: MODE[v] })), prefs.replays, setReplays);
    const bw = Math.round((r.w - 24) / 2), by = r.y + r.h - 28;
    const m = isMuted();
    if (this.ui.button({ x: r.x + 8, y: by, w: bw, h: 18 }, m ? "SOUND ON" : "MUTE ALL", { font: "mini", icon: m ? "sound" : "mute" })) setMuted(!m);
    const done = this.ui.button({ x: r.x + r.w - 8 - bw, y: by, w: bw, h: 18 }, "DONE", { font: "mini", color: C.gold });
    // a press outside the panel, or Escape, closes it too
    if (done || (p.pressed && !inRect(r, p.x, p.y)) || this.view.keys.includes("Escape")) {
      this.audioPanel = false;
      this.swallowPointer = !done;
    }
  }

  drawTopBar(): void {
    const { W } = this.view.layout, ctx = this.view.ctx, r = this.room!;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, 16);
    ctx.fillStyle = C.edge;
    ctx.fillRect(0, 16, W, 1);
    // the broadcast is only on air once a match is: no LIVE bug in the lobby
    const onAir = r.phase !== "lobby";
    if (onAir) {
      const blink = Math.floor(this.scene.time * 2) % 2 === 0;
      ctx.fillStyle = blink ? C.live : "#5a1410";
      ctx.fillRect(5, 5, 5, 5);
      drawText(ctx, "LIVE", 13, 4, "#ffffff");
    }
    const lx = onAir ? 40 : 6;
    if (this.careerFight) {
      if (this.ui.button({ x: lx - 2, y: 2, w: 54, h: 11 }, "< HANGAR", { font: "mini", quiet: true })) return this.leaveCareerFight();
    }
    // hype meter: the crowd, once there is a show to cheer
    const hx = this.careerFight ? lx + 60 : lx;
    if (onAir && W > 300 && !this.view.layout.portrait) {
      drawText(ctx, "HYPE", hx, 5, C.faint, { font: "mini" });
      for (let i = 0; i < 8; i++) {
        ctx.fillStyle = i < Math.round(this.hype * 8) ? (i > 5 ? C.live : C.gold) : "#221e33";
        ctx.fillRect(hx + 18 + i * 3, 5, 2, 5);
      }
      if (this.ui.hover({ x: hx, y: 2, w: 42, h: 11 })) drawText(ctx, "HOW LOUD THE CROWD IS: BIG HITS, GOOD READS AND RING-OUTS", hx, 20, "#ffffff", { font: "mini", outline: C.ink });
    }
    let center = "";
    if (r.phase === "lobby") center = r.roomId === "solo" ? "SOLO EXHIBITION" : r.roomId === "career" ? "CAREER FIGHT" : "PRE-SHOW LOBBY";
    // (once it's over the match has already counted on to a round nobody plays)
    else if (r.match) center = `ROUND ${this.replaying() ? this.player!.res.before.round : r.match.over ? r.match.round - 1 : r.match.round}`;
    if (!this.view.layout.portrait || r.phase === "lobby") drawText(ctx, center, W / 2, 4, "#ffffff", { align: "center" });
    if (r.match && (r.phase === "planning" || this.replaying()) && !this.player?.banner) this.drawCountdown(center);
    // a rewatch doesn't stop the clock: keep it in view
    if (r.phase === "planning" && r.settings.planSeconds > 0 && (!this.replaying() || this.replayKind !== "live")) {
      const left = Math.max(0, this.planDeadline - performance.now());
      const secs = Math.ceil(left / 1000);
      const total = r.settings.planSeconds * 1000;
      const bw = this.view.layout.portrait ? 60 : 90;
      const bx = W - bw - 52;
      ctx.fillStyle = "#221e33";
      ctx.fillRect(bx, 6, bw, 4);
      ctx.fillStyle = secs <= 5 ? C.live : C.gold;
      ctx.fillRect(bx, 6, Math.round((bw * left) / total), 4);
      drawText(ctx, `${secs}`, bx + bw + 4, 4, secs <= 5 ? C.live : "#ffffff");
    } else if (this.replaying()) drawText(ctx, "REPLAY", W - 40, 4, C.dim, { align: "right" });
    const help = { x: W - 28, y: 3, w: 11, h: 11 };
    if (r.phase !== "lobby") {
      drawIcon(ctx, "help", help.x + 1, help.y + 1, this.showHelp ? C.gold : C.dim);
      if (this.ui.hover(help)) this.ui.hot = true;
      if (this.ui.clicked(help)) this.showHelp = !this.showHelp;
    }
    this.muteButton();
    if (this.player?.banner && this.replaying()) {
      const b = this.player.banner;
      const a = b.t < 0.1 ? b.t / 0.1 : b.t > 1.1 ? Math.max(0, 1 - (b.t - 1.1) / 0.3) : 1;
      const y = this.view.layout.arena.y + 6;
      const tw = measure(b.text) + 16;
      ctx.globalAlpha = a;
      ctx.fillStyle = C.ink;
      ctx.fillRect(Math.round(W / 2 - tw / 2), y, tw, 13);
      ctx.fillStyle = b.color;
      ctx.fillRect(Math.round(W / 2 - tw / 2), y, 2, 13);
      ctx.fillRect(Math.round(W / 2 + tw / 2 - 2), y, 2, 13);
      drawText(ctx, b.text, W / 2, y + 3, b.color, { align: "center" });
      ctx.globalAlpha = 1;
    }
  }

  /** Under the top bar: which plates drop next, and when. (On a narrow screen, with the round in front.) */
  drawCountdown(round: string): void {
    const m = this.replaying() ? this.player!.res.before : this.room!.match!;
    const L = this.view.layout, ctx = this.view.ctx;
    const drop = dropCountdown(m);
    const text = drop ? drop.text : `DECISION AFTER ROUND ${RULES.maxRounds}`;
    if (!drop && m.round < RULES.maxRounds - 4 && !L.portrait) return;
    // (round 1 says why nobody can be shoved off yet)
    const line = railsUp(m) ? (L.portrait ? `${round}  RAILS UP: NO RING-OUTS YET` : "RAILS UP: NO RING-OUTS THIS ROUND") : L.portrait ? `${round}  ${drop || m.round >= RULES.maxRounds - 4 ? text : ""}`.trim() : text;
    const hot = !!drop?.now;
    drawText(ctx, line, L.portrait ? L.W / 2 : L.W / 2, L.portrait ? L.arena.y + 2 : 20, hot ? (Math.floor(this.scene.time * 2) % 2 ? "#ffffff" : C.hazard) : C.dim, { font: "mini", align: "center", outline: C.ink });
  }

  /** A pilot's hype points: what the replay has counted so far, or the match's total. */
  hypeOf(id: string): number {
    if (this.replaying()) return this.player!.points.get(id) ?? 0;
    return this.room?.match?.mechs.find((m) => m.id === id)?.hype?.points ?? 0;
  }

  drawPilots(): void {
    const L = this.view.layout, ctx = this.view.ctx, r = this.room!;
    const seats = r.seats;
    const portrait = L.portrait;
    const cols = portrait ? 3 : 1;
    const cw = portrait ? Math.floor((L.pilots.w - 4) / 3) : L.pilots.w;
    const ch = portrait ? 26 : 30;
    seats.forEach((s, i) => {
      const x = L.pilots.x + (i % cols) * (cw + 2), y = L.pilots.y + Math.floor(i / cols) * (ch + 3);
      const vis = this.scene.mechs.get(s.id);
      const mech = r.match?.mechs.find((m) => m.id === s.id);
      const alive = vis ? vis.alive : !!mech?.alive;
      const hp = vis ? vis.hp : (mech?.hp ?? 0);
      const color = PILOT_COLORS[s.color];
      const me = s.id === this.you;
      this.ui.panel({ x, y, w: cw, h: ch }, alive ? color : C.faint, me ? "#1f1a3a" : C.panel);
      ctx.globalAlpha = alive ? 1 : 0.45;
      if (!portrait) drawPortrait(ctx, mechSprite(s.color, "idle0", vis ? visLook(vis) : lookOf(mech?.kit)), x + 2, y + 1, 30, ch - 2);
      const tx = portrait ? x + 5 : x + 34;
      drawText(ctx, s.name, tx, y + 3, alive ? "#ffffff" : C.dim, { font: portrait ? "mini" : "big" });
      // structure pips
      const py = portrait ? y + 11 : y + 13;
      const maxHp = mech?.maxHp ?? 4;
      if (maxHp > 10) {
        // too many to count: a bar and the number
        const w = portrait ? 34 : 48, h = portrait ? 3 : 4, tint = hp <= 1 ? C.live : color;
        ctx.fillStyle = "#2a2638";
        ctx.fillRect(tx, py, w, h);
        ctx.fillStyle = tint;
        ctx.fillRect(tx, py, Math.round((w * hp) / maxHp), h);
        drawText(ctx, `${hp}/${maxHp}`, tx + w + 3, py - 1, tint, { font: "mini" });
      } else
        for (let k = 0; k < maxHp; k++) {
          ctx.fillStyle = k < hp ? (hp <= 1 ? C.live : color) : "#2a2638";
          ctx.fillRect(tx + k * (portrait ? 5 : 7), py, portrait ? 4 : 6, portrait ? 3 : 4);
        }
      ctx.globalAlpha = 1;
      let tag = "";
      let tagColor = C.dim;
      if (!alive && mech) (tag = "OUT"), (tagColor = C.live);
      else if (r.phase === "planning" && !this.replaying()) {
        if (r.locked.includes(s.id)) (tag = "LOCKED"), (tagColor = C.gold);
        else if (!s.connected) (tag = "OFFLINE"), (tagColor = C.live);
        else tag = s.kind === "ai" || s.autopilot ? "THINKING" : "PLANNING";
      } else if (s.kind === "ai") tag = "AI";
      else if (s.autopilot) tag = "AUTOPILOT";
      if (me && !tag && portrait) tag = "YOU";
      if (tag) drawText(ctx, tag, portrait ? x + cw - 3 : x + cw - 4, portrait ? y + 11 : y + 21, tagColor, { font: "mini", align: "right" });
      if (me && !portrait) drawText(ctx, "YOU", tx, y + 21, C.faint, { font: "mini" });
      // during a replay: what they ordered, the action playing now lit
      if (this.replaying()) this.drawOrders(s.id, { x, y, w: cw, h: ch });
      const pts = mech ? this.hypeOf(s.id) : 0;
      if (pts > 0 && !portrait) {
        const at = tx + (me ? 16 : 0), long = `HYPE ${pts}`;
        drawText(ctx, at + measure(long, "mini") + 4 <= x + cw - 4 - measure(tag, "mini") ? long : `${pts}`, at, y + 21, C.gold, { font: "mini" });
      }
      else if (pts > 0 && measure(s.name, "mini") + measure(`${pts}`, "mini") + 12 < cw) drawText(ctx, `${pts}`, x + cw - 3, y + 3, C.gold, { font: "mini", align: "right" });
      // click a pilot for their info panel
      const row = { x, y, w: cw, h: ch };
      if (mech && !this.inspect && !this.showHelp) {
        if (this.ui.hover(row)) {
          this.ui.hot = true;
          ctx.fillStyle = color;
          ctx.fillRect(x + cw - 1, y, 1, ch);
        }
        if (this.ui.clicked(row)) {
          this.inspect = s.id;
          sfx.click();
        }
      }
    });
    if (r.spectators.length && !portrait) {
      const y = L.pilots.y + seats.length * 33 + 4;
      drawText(ctx, `WATCHING: ${r.spectators.length}`, L.pilots.x + 2, y, C.faint, { font: "mini" });
    }
  }

  /** What a pilot ordered in the round being replayed, action by action. */
  ordersOf(id: string): { k: number; text: string }[] {
    const { plans, before } = this.player!.res;
    const plan = plans[id], mech = before.mechs.find((m) => m.id === id);
    if (!plan || !mech?.alive) return [];
    const word = (a: Action | undefined) => (!a || (a.kind === "idle" && !a.recal) ? "HOLD" : a.recal ? "RECAL" : a.kind === "wind" ? "..." : a.kind === LURCH ? "LURCH" : (CARDS[a.kind]?.name ?? a.kind.toUpperCase()));
    // a frame's extra action goes where it falls: before the two, or after them
    const order = plan[2] && plan[2].kind !== "idle" ? (extraKind(before, mech) === "pre" ? [2, 0, 1] : [0, 1, 2]) : [0, 1];
    return order.map((k) => ({ k, text: word(plan[k]) }));
  }

  /** The room the lists beside the pilots' cards take: the same all through a replay, so nothing beside them jumps. */
  ordersWidth(): number {
    const all = Object.keys(this.player?.res.plans ?? {}).flatMap((id) => this.ordersOf(id));
    return all.length ? Math.max(...all.map((o) => measure(o.text, "mini"))) + 10 : 0;
  }

  /** A pilot's orders for the round being replayed: beside their card, or on its last line on a narrow screen. */
  drawOrders(id: string, r: Rect): void {
    const pl = this.player!, ctx = this.view.ctx;
    const list = this.ordersOf(id);
    if (!list.length) return;
    const ink = (k: number) => (pl.reveal ? "#ffffff" : pl.slot === k ? C.gold : C.faint);
    if (this.view.layout.portrait) {
      const t = list.map((o) => o.text).join(">");
      drawText(ctx, clip(t, r.w - 8, "mini"), r.x + 5, r.y + r.h - 6, "#ffffff", { font: "mini", outline: C.ink });
      return;
    }
    const w = Math.max(...list.map((o) => measure(o.text, "mini"))) + 8, h = list.length * 8 + 4;
    const x = r.x + r.w + 3, y = r.y + Math.round((r.h - h) / 2);
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = C.ink;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = PILOT_COLORS[this.colorOf(id)];
    ctx.fillRect(x, y, 1, h);
    list.forEach((o, i) => drawText(ctx, o.text, x + 4, y + 3 + i * 8, ink(o.k), { font: "mini" }));
  }

  drawPanel(): void {
    const L = this.view.layout, ctx = this.view.ctx, r = this.room!;
    const P = L.panel;
    const me = this.myMech();
    const mySeat = this.seat(this.you);
    this.sdClassic = null;
    const color = mySeat ? PILOT_COLORS[mySeat.color] : "#ffffff";
    this.ui.panel(P, undefined, "#100e1e");

    if (this.replaying()) {
      drawText(ctx, "REPLAY", P.x + P.w / 2, P.y + 6, C.dim, { align: "center" });
      const pl = this.player!;
      const label = pl.reveal ? "ORDERS REVEALED" : pl.slot !== null ? `SLOT ${pl.slot + 1} RESOLVING` : "RESOLVING";
      drawText(ctx, label, P.x + P.w / 2, P.y + 18, "#ffffff", { font: "mini", align: "center" });

      return;
    }
    if (!mySeat || !me) {
      drawText(ctx, "SPECTATING", P.x + P.w / 2, P.y + 8, C.gold, { align: "center" });
      wrap("YOU CAN JOIN WHEN THIS MATCH ENDS.", P.w - 12, "mini").forEach((l, i) => drawText(ctx, l, P.x + 6, P.y + 22 + i * 8, C.dim, { font: "mini" }));
      return;
    }
    if (!me.alive) {
      drawText(ctx, "YOU'RE OUT", P.x + P.w / 2, P.y + 8, C.live, { align: "center" });
      wrap("YOUR PILOT EJECTED SAFELY. WATCH THE REST OF THE SHOW.", P.w - 12, "mini").forEach((l, i) => drawText(ctx, l, P.x + 6, P.y + 22 + i * 8, C.dim, { font: "mini" }));
      return;
    }
    if (r.phase !== "planning") return;
    const locked = this.locked();
    const portrait = L.portrait;
    const pad = 5;
    let y = P.y + pad;
    if (!portrait) {
      drawText(ctx, "ORDERS", P.x + pad + 2, y + 1, "#ffffff");
      y += 12;
    }
    // slot cards
    const slotW = portrait ? Math.floor((P.w - pad * 3) / 2) : P.w - pad * 2;
    for (let s = 0; s < 2; s++) {
      const rect = portrait ? { x: P.x + pad + s * (slotW + pad), y, w: slotW, h: 20 } : { x: P.x + pad, y: y + s * 24, w: slotW, h: 20 };
      const a = this.plan.slots[s];
      const sel = this.plan.sel === s && !locked;
      const label = a ? (a.kind === "dash" ? `DASH ${a.dist}` : CARDS[a.kind]?.name ?? idleName(this.room?.match?.mode)) : "EMPTY";
      if (this.ui.button(rect, "", { color, selected: false, disabled: locked, quiet: !sel })) {
        this.plan.sel = s;
        this.plan.move = null;
        this.plan.partial = null;
      }
      ctx.fillStyle = sel ? color : C.faint;
      ctx.fillRect(rect.x, rect.y, rect.w, 1);
      badge(ctx, rect.x + 4, rect.y + 6, s, sel ? color : C.dim);
      if (a) drawIcon(ctx, a.kind, rect.x + 14, rect.y + 5, color);
      drawText(ctx, label, rect.x + 27, rect.y + 7, a ? "#ffffff" : C.faint, { font: "mini" });
      if (a && !locked) {
        const xr = { x: rect.x + rect.w - 12, y: rect.y + 4, w: 10, h: 11 };
        drawText(ctx, "X", xr.x + 3, xr.y + 3, this.ui.hover(xr) ? C.live : C.faint, { font: "mini" });
        if (this.ui.hover(xr)) this.ui.hot = true;
        if (this.ui.clicked(xr)) this.clearSlot(s);
      }
    }
    y += portrait ? 25 : 52;
    // classic: one button per move, every round; the missile pod fires once a round
    const cols = portrait ? 4 : 2;
    const bw = Math.floor((P.w - pad * (cols + 1)) / cols), bh = portrait ? 24 : 26;
    const spent = this.missileSpent(this.plan.sel);
    MOVE_ORDER.forEach((id, i) => {
      const def = CARDS[id];
      const rect = { x: P.x + pad + (i % cols) * (bw + pad), y: y + Math.floor(i / cols) * (bh + pad), w: bw, h: bh };
      const disabled = locked || (id === "missile" && spent);
      const sub = id === "missile" && spent ? "USED" : undefined;
      if (this.ui.button(rect, def.name, { color, icon: id, selected: this.plan.move === id, disabled, font: "mini", hotkey: String(i + 1), sub })) this.pickMove(id);
    });
    y += Math.ceil(MOVE_ORDER.length / cols) * (bh + pad);
    // hint / move card
    if (!portrait) {
      const hy = y + 2, maxY = P.y + P.h - 50;
      const mv = this.plan.move ? CARDS[this.plan.move] : null;
      const lines = locked
        ? wrap("ORDERS LOCKED. WAITING FOR THE OTHER PILOTS.", P.w - 14, "mini")
        : mv
          ? [...wrap(mv.flavour.toUpperCase(), P.w - 14, "mini"), "", ...wrap(cardRules(mv.id, 1, "classic").toUpperCase(), P.w - 14, "mini")]
          : wrap(this.plan.slots[0] && this.plan.slots[1] ? "BOTH SLOTS SET. LOCK IN WHEN READY." : `PICK A MOVE FOR SLOT ${this.plan.sel + 1}, THEN TAP A GLOWING PLATE.`, P.w - 14, "mini");
      lines.forEach((l, i) => hy + i * 8 < maxY && drawText(ctx, l, P.x + pad + 2, hy + i * 8, i >= (mv ? wrap(mv.flavour.toUpperCase(), P.w - 14, "mini").length + 1 : 99) ? C.text : C.dim, { font: "mini" }));
    } else {
      const hint = locked ? "LOCKED. WAITING FOR OTHERS." : this.plan.move ? "TAP A GLOWING PLATE" : `PICK A MOVE FOR SLOT ${this.plan.sel + 1}`;
      drawText(ctx, hint, P.x + P.w / 2, y, C.dim, { font: "mini", align: "center" });
    }
    // lock in, and the Self Destruct switch on its right
    const lr = { x: P.x + pad, y: P.y + P.h - 26, w: P.w - pad * 2, h: 20 };
    if (!locked) {
      lr.w -= SD_W + 3;
      this.sdClassic = { x: lr.x + lr.w + 3, y: lr.y + 3, w: SD_W, h: SD_W };
    }
    if (locked) {
      if (this.ui.button(lr, "UNLOCK", { color: C.dim })) {
        this.conn?.send({ type: "unlock" });
        this.plan.sent = "";
      }
    } else if (this.ui.button(lr, "LOCK IN", { color, selected: true, hotkey: "ENTER" })) this.sendPlan();

    // keyboard
    for (const k of this.view.keys) {
      if (locked) {
        if (k === "Escape") this.conn?.send({ type: "unlock" });
        continue;
      }
      const mv = MOVE_ORDER[Number(k) - 1];
      if (mv && !(mv === "missile" && spent)) this.pickMove(mv);
      if (k === "Enter") this.sendPlan();
      if (k === "Tab") this.plan.sel = 1 - this.plan.sel;
      if (k === "Backspace") this.clearSlot(this.plan.sel);
      if (k === "Escape") (this.plan.move = null), (this.plan.partial = null);
    }
  }

  pickMove(id: CardId): void {
    if (id === "brace") {
      this.setSlot({ kind: "brace" });
      return;
    }
    this.plan.move = this.plan.move === id ? null : id;
    this.plan.partial = null;
    sfx.select();
  }

  drawLobby(): void {
    const L = this.view.layout, ctx = this.view.ctx, r = this.room!;
    const { W, H } = L;
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 17, W, H);
    ctx.globalAlpha = 1;
    const pw = Math.min(300, W - 16), px = Math.round(W / 2 - pw / 2);
    const scale = H < 350 ? 3 : 4, logoY = H < 350 ? 22 : 26;
    this.logo(W / 2, logoY, scale);
    let y = logoY + 7 * scale + 20;
    // what the control under the pointer does (on a touch screen, the last one tapped), said in one place
    let tip = "";
    const explain = (key: string, rect: Rect, text: string) => {
      if (this.view.pointer.pressed && inRect(rect, this.view.pointer.x, this.view.pointer.y)) this.lobbyTip = { key, until: this.scene.time + 5 };
      if (this.view.touch ? this.lobbyTip.key === key && this.scene.time < this.lobbyTip.until : this.ui.hover(rect)) tip = text;
    };
    const isHost = r.hostId === this.you;
    const solo = r.roomId === "solo";
    // an open hangar owns the pointer
    if (this.hangar.seat && !r.seats.some((s) => s.id === this.hangar.seat)) this.hangar.close();
    if (r.settings.mode !== "cards") this.expOpen = false;
    this.ui.muted = this.hangar.isOpen || this.expOpen || this.venueOpen;
    if (!solo && !this.discord) {
      const link = `${pageUrl()}?room=${r.roomId}`;
      drawText(ctx, `ROOM ${r.roomId}`, px, y, C.gold);
      // public rooms are in everyone's room list; private ones need the code
      const listed = !!r.settings.listed, vx = px + measure(`ROOM ${r.roomId}`) + 8;
      if (isHost) {
        if (this.ui.button({ x: vx, y: y - 4, w: 56, h: 14 }, listed ? "PUBLIC" : "PRIVATE", { font: "mini", color: listed ? "#33c4ff" : C.gold }))
          this.conn?.send({ type: "settings", settings: { listed: !listed } });
        explain("listed", { x: vx, y: y - 4, w: 56, h: 14 }, listed ? "IN THE PUBLIC ROOM LIST. PRESS TO HIDE IT." : "CODE ONLY. PRESS TO LIST IT PUBLICLY.");
      } else drawText(ctx, listed ? "PUBLIC" : "PRIVATE", vx, y + 1, C.dim, { font: "mini" });
      if (this.ui.button({ x: px + pw - 92, y: y - 4, w: 92, h: 14 }, this.copied > this.scene.time ? "LINK COPIED" : "COPY INVITE", { font: "mini", color: C.gold })) {
        void navigator.clipboard?.writeText(link);
        this.copied = this.scene.time + 2;
      }
      y += 16;
    } else if (this.discord) {
      drawText(ctx, "EVERYONE IN THIS ACTIVITY JOINS THIS LOBBY", W / 2, y, C.dim, { font: "mini", align: "center" });
      y += 12;
    }
    // seats
    const rowH = 19;
    for (let i = 0; i < 6; i++) {
      const s = r.seats[i];
      const rect = { x: px, y: y + i * (rowH + 2), w: pw, h: rowH };
      if (!s) {
        ctx.fillStyle = "#0f0d1c";
        ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
        drawText(ctx, "OPEN SEAT", rect.x + 26, rect.y + 6, C.faint, { font: "mini" });
        continue;
      }
      const col = PILOT_COLORS[s.color];
      const me = s.id === this.you;
      this.ui.panel(rect, col, me ? "#1f1a3a" : C.panel);
      const build = r.settings.mode === "cards" ? (s.build === "garage" ? s.loadout : standardLoadout(s.build)) : undefined;
      const spr = mechSprite(s.color, Math.floor(this.scene.time * 2 + i) % 2 ? "idle1" : "idle0", lookOf(build && kitOf(build)));
      drawPortrait(ctx, spr, rect.x + 2, rect.y - 1, 28, 20);
      drawText(ctx, s.name, rect.x + 32, rect.y + 6, "#ffffff");
      // what they fly: tap to change your own (the host changes the bots')
      if (r.settings.mode === "cards") {
        const label = s.build === "garage" ? (s.mechName ?? "OWN MECH") : buildName(s.build);
        const br = { x: rect.x + pw - 140, y: rect.y + 3, w: 100, h: 13 };
        const can = me || (isHost && s.kind === "ai");
        const hot = can && this.ui.hover(br);
        if (can) {
          // a chip: what they fly and what it costs; tap it to open the hangar
          ctx.fillStyle = hot ? "#2a2450" : "#151229";
          ctx.fillRect(br.x, br.y, br.w, br.h);
          ctx.fillStyle = hot ? C.gold : C.edge;
          ctx.fillRect(br.x, br.y + br.h - 1, br.w, 1);
        }
        const l = s.build === "garage" ? s.loadout : standardLoadout(s.build);
        const cost = l ? buildCost(l) : 0;
        const cap = r.settings.costCap ?? 0;
        const cl = cost ? `${cost.toLocaleString("en-US")}` : "";
        const cw = cl ? measure(cl, "mini") + 4 : 0;
        drawText(ctx, clip(label, br.w - cw - (can ? 14 : 4)), br.x + 3, br.y + 4, hot ? "#ffffff" : s.build === "garage" ? "#5bff8a" : C.gold, { font: "mini" });
        if (cl) drawText(ctx, cl, br.x + br.w - (can ? 10 : 3), br.y + 4, cap && cost > cap ? C.hazard : C.dim, { font: "mini", align: "right" });
        if (can) drawText(ctx, ">", br.x + br.w - 6, br.y + 4, hot ? C.gold : C.faint, { font: "mini" });
        if (hot) {
          this.ui.hot = true;
          tip = me ? "OPEN THE HANGAR: INSPECT BUILDS OR MAKE YOUR OWN." : `PICK WHAT ${s.name} FLIES.`;
        }
        if (can && this.ui.clicked(br)) {
          // building a mech: not ready until you say so again
          if (me && s.ready) this.conn?.send({ type: "ready", ready: false });
          this.hangar.open(s.id);
          sfx.select();
          // the click that opened the hangar mustn't also pick whatever lies under it
          this.ui.consume();
        }
      }
      const tags = [s.id === r.hostId && !solo ? "HOST" : "", s.kind === "ai" ? "AI" : "", me ? "YOU" : ""].filter(Boolean).join(" ");
      drawText(ctx, tags, rect.x + pw - (isHost && s.kind === "ai" ? 22 : 6), rect.y + 7, C.dim, { font: "mini", align: "right" });
      // ready: a light by the portrait (the host is ready when they press START)
      if (s.kind === "human" && s.id !== r.hostId && !solo) {
        ctx.fillStyle = C.ink;
        ctx.fillRect(rect.x + 1, rect.y + rowH - 7, 6, 6);
        ctx.fillStyle = s.ready ? "#5bff8a" : "#5a2030";
        ctx.fillRect(rect.x + 2, rect.y + rowH - 6, 4, 4);
      }
      if (me) {
        // tap your row to cycle colours
        const sw = { x: rect.x + 32 + measure(s.name) + 6, y: rect.y + 5, w: 30, h: 9 };
        drawText(ctx, COLOR_NAMES[s.color], sw.x, sw.y + 2, col, { font: "mini" });
        if (this.ui.hover(sw)) this.ui.hot = true;
        if (this.ui.clicked(sw)) {
          for (let k = 1; k < 6; k++) {
            const c = (s.color + k) % 6;
            if (!r.seats.some((o) => o.color === c)) {
              this.conn?.send({ type: "color", color: c });
              break;
            }
          }
        }
      }
      if (isHost && s.kind === "ai") {
        const xr = { x: rect.x + pw - 16, y: rect.y + 4, w: 12, h: 11 };
        drawText(ctx, "X", xr.x + 4, xr.y + 3, this.ui.hover(xr) ? C.live : C.dim, { font: "mini" });
        if (this.ui.hover(xr)) this.ui.hot = true;
        if (this.ui.clicked(xr)) this.conn?.send({ type: "removeBot", id: s.id });
      }
    }
    y += 6 * (rowH + 2) + 6;
    const quarter = Math.floor((pw - 12) / 4);
    const modeName = r.settings.mode === "cards" ? "CARDS" : "CLASSIC";
    if (isHost) {
      const ab = { x: px, y, w: quarter, h: 18 };
      if (this.ui.button(ab, "+ AI PILOT", { font: "mini", disabled: r.seats.length >= 6 })) this.conn?.send({ type: "addBot" });
      explain("bot", ab, r.seats.length >= 6 ? "ALL SIX SEATS ARE TAKEN." : "FILL A SEAT WITH AN AI PILOT. MORE PILOTS, BIGGER ARENA.");
      // 15, 30, 45, 60, off; single player has no timer at all
      const ps = r.settings.planSeconds;
      const nextTimer = ps <= 0 ? 15 : ps >= 60 ? 0 : ps + 15;
      const tb = { x: px + quarter + 4, y, w: quarter, h: 18 };
      if (this.conn?.local) this.ui.button(tb, "NO TIMER", { font: "mini", disabled: true });
      else if (this.ui.button(tb, ps > 0 ? `TIMER ${ps}S` : "NO TIMER", { font: "mini" })) this.conn?.send({ type: "settings", settings: { planSeconds: nextTimer } });
      explain("timer", tb, this.conn?.local ? "SINGLE PLAYER HAS NO TURN TIMER." : "SECONDS TO PLAN EACH ROUND. NO TIMER WAITS FOR EVERY PILOT TO LOCK IN.");
      const di = DIFFICULTIES.indexOf(r.settings.difficulty);
      const db = { x: px + 2 * (quarter + 4), y, w: quarter, h: 18 }, mb = { x: px + 3 * (quarter + 4), y, w: quarter, h: 18 };
      explain("ai", db, AI_NOTE[r.settings.difficulty]);
      explain("mode", mb, r.settings.mode === "cards" ? "CARDS: PLAY FROM THE DECK YOUR MECH'S PARTS GIVE YOU." : "CLASSIC: NO CARDS. EVERY PILOT HAS THE SAME FOUR MOVES EVERY ROUND.");
      if (this.ui.button(db, `AI ${r.settings.difficulty.toUpperCase()}`, { font: "mini" }))
        this.conn?.send({ type: "settings", settings: { difficulty: DIFFICULTIES[(di + 1) % DIFFICULTIES.length] } });
      if (this.ui.button(mb, `MODE ${modeName}`, { font: "mini", color: C.gold }))
        this.conn?.send({ type: "settings", settings: { mode: r.settings.mode === "cards" ? "classic" : "cards" } });
      y += 22;
      const vName = r.settings.venue === "random" ? "RANDOM" : VENUES[r.settings.venue]?.name ?? "THE PIT";
      const cards = r.settings.mode === "cards";
      // card mode shares the row with the next-card rule, so the venue button keeps to a quarter
      const vb = { x: px, y, w: cards ? quarter : quarter * 2 + 4, h: 18 };
      const vLabel = measure(`VENUE ${vName}`, "mini") <= vb.w - 8 ? `VENUE ${vName}` : vName;
      if (this.ui.button(vb, vLabel, { font: "mini" })) {
        const cur = VENUES[r.settings.venue];
        this.venueTab = r.settings.venue === "random" || cur?.random ? "random" : cur?.league ?? "pit";
        this.venueOpen = true;
        this.ui.consume();
        sfx.select();
      }
      explain("venue", vb, `${VENUE_ORDER.length} VENUES TO PICK FROM.`);
      if (cards) {
        // the card rules a host may bend for this match (the next card, auto-refill, Lurch): a panel of their own
        const nb = { x: px + quarter + 4, y, w: quarter, h: 18 };
        const changed = expChanges(r.settings);
        this.expRects.button = nb;
        if (this.ui.button(nb, "EXPERIMENTAL", { font: "mini", color: "#c58aff", selected: changed.length > 0 })) {
          this.expOpen = true;
          sfx.select();
        }
        explain("exp", nb, changed.length ? `CHANGED: ${changed.join(", ")}.` : "CHANGE THE CARD RULES FOR THIS MATCH.");
      }
      if (r.settings.mode === "cards") {
        const open = r.settings.garage === "open";
        const gb = { x: px + 2 * (quarter + 4), y, w: quarter, h: 18 };
        if (this.ui.button(gb, open ? "OPEN HANGAR" : "PREBUILTS", { font: "mini", color: open ? "#5bff8a" : undefined }))
          this.conn?.send({ type: "settings", settings: { garage: open ? "standard" : "open" } });
        explain("garage", gb, open ? "PILOTS MAY FLY THEIR OWN BUILDS. PRESS FOR PREBUILTS ONLY." : "PREBUILTS AND STOCK FRAMES ONLY. PRESS TO ALLOW OWN BUILDS.");
        // the cost cap: what a build may cost, frame and parts at shop prices
        const cap = r.settings.costCap ?? 0;
        const cb = { x: px + 3 * (quarter + 4), y, w: quarter, h: 18 };
        if (this.ui.button(cb, cap ? `CAP ${cap.toLocaleString("en-US")}` : "NO COST CAP", { font: "mini", color: C.gold, selected: cap > 0 }))
          this.conn?.send({ type: "settings", settings: { costCap: COST_CAPS[(COST_CAPS.indexOf(cap) + 1) % COST_CAPS.length] } });
        explain("cap", cb, "THE MOST A BUILD MAY COST: FRAME AND PARTS AT SHOP PRICES.");
      }
      y += 24;
      // the tip: a strip of its own, so nothing is drawn over it
      const tips = wrap(tip, pw, "mini");
      tips.slice(0, 2).forEach((l, i) => drawText(ctx, l, W / 2, y + i * 7, C.text, { font: "mini", align: "center" }));
      y += L.portrait ? 18 : 11;
      // every other pilot readies up first
      const waiting = r.seats.filter((s) => s.kind === "human" && s.connected && s.id !== r.hostId && !s.ready);
      const can = r.seats.length >= 2 && !waiting.length;
      const label = r.seats.length < 2 ? "NEED 2 PILOTS" : waiting.length ? `WAITING FOR ${waiting.length === 1 ? waiting[0].name : `${waiting.length} PILOTS`} TO READY` : "START MATCH";
      if (this.ui.button({ x: px, y, w: pw, h: 22 }, label, { color: C.gold, selected: can, disabled: !can, scale: 1 })) this.conn?.send({ type: "start" });
    } else {
      drawText(ctx, `${r.settings.planSeconds > 0 ? `TIMER ${r.settings.planSeconds}S` : "NO TIMER"}   AI ${r.settings.difficulty.toUpperCase()}   MODE ${modeName}`, W / 2, y + 4, C.dim, { font: "mini", align: "center" });
      const vName = r.settings.venue === "random" ? "RANDOM" : VENUES[r.settings.venue]?.name ?? "THE PIT";
      const cap = r.settings.costCap ?? 0;
      drawText(ctx, `VENUE ${vName}   ${r.settings.garage === "open" ? "OPEN HANGAR" : "PREBUILTS ONLY"}   ${cap ? `BUILDS UP TO ${cap.toLocaleString("en-US")} CR` : "NO COST CAP"}`, W / 2, y + 14, C.dim, { font: "mini", align: "center" });
      if (r.settings.mode === "cards") {
        // the experimental card rules, in purple when the host has changed any; tap to read them
        const ex = expChanges(r.settings);
        const line = ex.length ? `EXPERIMENTAL: ${ex.join("  ")}` : "EXPERIMENTAL: STANDARD RULES";
        const lw = measure(line, "mini"), lr = { x: Math.round(W / 2 - lw / 2) - 2, y: y + 21, w: lw + 4, h: 9 };
        drawText(ctx, line, W / 2, y + 24, ex.length ? "#c58aff" : C.dim, { font: "mini", align: "center" });
        if (this.ui.hover(lr)) this.ui.hot = true;
        if (this.ui.clicked(lr)) this.expOpen = true;
        y += 10;
      }
      y += 26;
      // ready up: the host can't start until you do; opening the hangar takes it back
      const mine = r.seats.find((s) => s.id === this.you);
      if (mine) {
        const ready = !!mine.ready;
        if (this.ui.button({ x: px, y, w: pw, h: 22 }, ready ? "READY!  (TAP TO UNREADY)" : "READY UP", { color: "#5bff8a", selected: ready, scale: 1 })) {
          this.conn?.send({ type: "ready", ready: !ready });
          sfx.select();
        }
        const others = r.seats.filter((s) => s.kind === "human" && s.connected && s.id !== r.hostId && !s.ready && s.id !== this.you).length;
        drawText(ctx, !ready ? "READY UP WHEN YOUR MECH IS SET" : others ? `WAITING FOR ${others} MORE PILOT${others > 1 ? "S" : ""} TO READY` : "WAITING FOR THE HOST TO START", W / 2, y + 26, C.dim, { font: "mini", align: "center" });
        y += 10;
      } else drawText(ctx, "WAITING FOR THE HOST TO START", W / 2, y + 6, C.gold, { align: "center" });
    }
    y += 28;
    if (!isHost && tip) drawText(ctx, tip, W / 2, y - 3, C.text, { font: "mini", align: "center" });
    if (!isHost) y += 8;
    if (!this.discord && this.ui.button({ x: px, y, w: 60, h: 14 }, "LEAVE", { font: "mini", quiet: true })) this.leave();
    if (!this.discord && isHost && this.conn instanceof PeerHostConnection && r.seats.some((s) => s.kind === "human" && s.id !== this.you))
      drawText(ctx, "YOU HOST: LEAVING CLOSES THE ROOM", px + 66, y + 4, C.faint, { font: "mini" });
    // Discord has no title screen: career mode opens from here
    if (this.discord && this.ui.button({ x: px, y, w: 60, h: 14 }, "CAREER", { font: "mini", color: C.gold })) this.openCareer();
    if (this.ui.button({ x: px + pw - 80, y, w: 80, h: 14 }, "HOW TO PLAY", { font: "mini", quiet: true })) this.showHelp = !this.showHelp;
    this.ui.muted = false;
    if (this.hangar.isOpen) this.hangar.draw();
    else if (this.expOpen) this.drawExperimental(isHost);
    else if (this.venueOpen) this.drawVenuePicker();
    if (this.showHelp) this.drawHelp();
  }

  /**
   * The lobby's venue picker, for the host: a page of venues per league, each with its map at the size this room
   * would play it, plus a page for the venues that are new every match and RANDOM, which draws any venue.
   */
  drawVenuePicker(): void {
    const r = this.room;
    if (!r) return;
    const { W, H } = this.view.layout, ctx = this.view.ctx, p = this.view.pointer;
    const tabs: (League | "random")[] = [...LEAGUE_ORDER, "random"];
    const list = VENUE_ORDER.map((id) => VENUES[id]).filter((v) => (this.venueTab === "random" ? v.random : !v.random && v.league === this.venueTab));
    const R = radiusFor(Math.max(2, r.seats.length));
    const pw = Math.min(380, W - 8), cols = pw >= 300 ? 2 : 1;
    const tw = Math.floor((pw - 12 - (cols - 1) * 4) / cols);
    const rows = Math.ceil((list.length + (this.venueTab === "random" ? 1 : 0)) / cols);
    // the biggest maps that fit the screen
    let cell = 6;
    while (cell > 2 && 50 + rows * (Math.max(30, venueMapSize(R, cell).h + 6) + 3) + 22 > H - 8) cell--;
    const map = venueMapSize(R, cell), th = Math.max(30, map.h + 6);
    const ph = 50 + rows * (th + 3) + 22;
    const box = { x: Math.round(W / 2 - pw / 2), y: Math.max(4, Math.round(H / 2 - ph / 2)), w: pw, h: ph };
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    this.ui.panel(box, C.gold, "#100e1e");
    drawText(ctx, "PICK A VENUE", box.x + 8, box.y + 7, C.gold);
    drawText(ctx, `MAPS SHOWN AT THE SIZE THIS ROOM PLAYS (${r.seats.length < 3 ? "A DUEL" : `${r.seats.length} PILOTS`})`, box.x + 8, box.y + 19, C.dim, { font: "mini" });
    // the league tabs
    const tabW = Math.floor((pw - 16 - 4 * (tabs.length - 1)) / tabs.length);
    tabs.forEach((t, i) => {
      const b = { x: box.x + 8 + i * (tabW + 4), y: box.y + 28, w: tabW, h: 14 };
      const label = t === "random" ? "NEW EACH TIME" : t.toUpperCase();
      if (this.ui.button(b, measure(label, "mini") <= tabW - 4 ? label : t === "random" ? "RANDOM" : label.slice(0, 5), { font: "mini", color: t === "random" ? "#c58aff" : C.gold, selected: this.venueTab === t })) {
        this.venueTab = t;
        sfx.select();
      }
    });
    const pick = (id: string) => {
      this.conn?.send({ type: "settings", settings: { venue: id } });
      sfx.select();
    };
    const tiles: { id: string; name: string; blurb: string; random: boolean }[] = list.map((v) => ({ id: v.id, name: v.name, blurb: v.blurb, random: !!v.random }));
    if (this.venueTab === "random") tiles.unshift({ id: "random", name: "ANY VENUE", blurb: `A DIFFERENT ONE OF ALL ${VENUE_ORDER.length} VENUES EVERY MATCH.`, random: true });
    tiles.forEach((t, i) => {
      const tr = { x: box.x + 6 + (i % cols) * (tw + 4), y: box.y + 48 + Math.floor(i / cols) * (th + 3), w: tw, h: th };
      const on = r.settings.venue === t.id;
      const hover = this.ui.hover(tr);
      ctx.fillStyle = on ? "#2a2440" : hover ? "#1d1a30" : "#151226";
      ctx.fillRect(tr.x, tr.y, tr.w, tr.h);
      ctx.fillStyle = on ? C.gold : hover ? C.edgeLit : C.edge;
      ctx.fillRect(tr.x, tr.y, on ? 2 : 1, tr.h);
      if (t.id === "random") drawText(ctx, "?", tr.x + 4 + map.w / 2, tr.y + th / 2 - 3, "#c58aff", { align: "center" });
      else drawVenueMap(ctx, tr.x + 4 + map.w / 2, tr.y + Math.round((th - map.h) / 2), t.id, R, cell);
      const tx = tr.x + map.w + 10, textW = tr.w - map.w - 14;
      drawText(ctx, t.name, tx, tr.y + 4, on ? C.gold : t.random ? "#c58aff" : C.text, { font: "mini" });
      let ly = tr.y + 12;
      for (const l of wrap(t.blurb.toUpperCase(), textW, "mini").slice(0, Math.floor((th - 12) / 7))) (drawText(ctx, l, tx, ly, C.dim, { font: "mini" }), (ly += 7));
      if (this.ui.zone(tr)) pick(t.id);
    });
    const by = box.y + box.h - 20;
    const cur = r.settings.venue === "random" ? "ANY VENUE" : VENUES[r.settings.venue]?.name ?? "THE PIT";
    drawText(ctx, `PLAYING: ${cur}`, box.x + 8, by + 4, C.text, { font: "mini" });
    const done = this.ui.button({ x: box.x + box.w - 56, y: by, w: 50, h: 14 }, "DONE", { font: "mini" });
    if (done || (p.pressed && !inRect(box, p.x, p.y)) || this.view.keys.includes("Escape")) {
      this.venueOpen = false;
      this.ui.consume();
    }
  }

  /**
   * The lobby's EXPERIMENTAL SETTINGS: card rules the host may bend for this match, each a toggle with one line on
   * what it does. Everyone else sees the same panel, read only.
   */
  drawExperimental(isHost: boolean): void {
    const r = this.room;
    if (!r) return;
    const { W, H } = this.view.layout, ctx = this.view.ctx, p = this.view.pointer;
    const st = r.settings;
    const rows = EXPERIMENTS.map((e) => ({ e, pick: expPick(e, st) }));
    const pw = Math.min(320, W - 12), ph = 40 + rows.length * 28 + 22;
    const box = { x: Math.round(W / 2 - pw / 2), y: Math.round(H / 2 - ph / 2), w: pw, h: ph };
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    this.ui.panel(box, "#c58aff", "#100e1e");
    drawText(ctx, "EXPERIMENTAL SETTINGS", box.x + 8, box.y + 7, "#c58aff");
    drawText(ctx, isHost ? "CARD RULES FOR THIS MATCH. TAP ONE TO CHANGE IT." : "THE HOST SETS THESE FOR THIS MATCH.", box.x + 8, box.y + 19, C.dim, { font: "mini" });
    let y = box.y + 32;
    const bw = 96;
    this.expRects.toggles = [];
    for (const { e, pick } of rows) {
      const b = { x: box.x + 8, y, w: bw, h: 16 };
      this.expRects.toggles.push(b);
      const std = pick === e.options[0];
      if (this.ui.button(b, `${e.name} ${pick.label}`, { font: "mini", color: "#c58aff", selected: !std, disabled: !isHost }) && isHost) {
        const next = e.options[(e.options.indexOf(pick) + 1) % e.options.length];
        this.conn?.send({ type: "settings", settings: next.set });
        sfx.select();
      }
      let ty = y + 1;
      for (const l of wrap(pick.text, box.w - bw - 22, "mini").slice(0, 3)) {
        drawText(ctx, l, b.x + bw + 6, ty, std ? C.dim : C.text, { font: "mini" });
        ty += 7;
      }
      y += 28;
    }
    const by = box.y + box.h - 20;
    if (isHost) {
      const std = expChanges(st).length === 0;
      if (this.ui.button({ x: box.x + 8, y: by, w: 70, h: 14 }, "STANDARD", { font: "mini", quiet: true, disabled: std }) && !std) {
        this.conn?.send({ type: "settings", settings: Object.assign({}, ...EXPERIMENTS.map((e) => e.options[0].set)) });
        sfx.select();
      }
    }
    const done = this.ui.button({ x: box.x + box.w - 56, y: by, w: 50, h: 14 }, "DONE", { font: "mini" });
    // a press outside the panel, or Escape, closes it too
    if (done || (p.pressed && !inRect(box, p.x, p.y)) || this.view.keys.includes("Escape")) {
      this.expOpen = false;
      this.ui.consume();
    }
  }

  drawHelp(): void {
    const { W, H } = this.view.layout, ctx = this.view.ctx, touch = this.view.touch;
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = C.ink;
    ctx.fillRect(0, 0, W, H);
    ctx.globalAlpha = 1;
    const match = this.room?.match;
    const classic = (match?.mode ?? this.room?.settings.mode) === "classic";
    const lurch = match ? !!match.lurch : !!this.room?.settings.lurch;
    // the card rules: the match's, or in the lobby the room's settings
    const st: Settings = match
      ? { ...(this.room!.settings ?? {}), empty: emptyRule(match), roundDraw: roundDraw(match), recalRule: recalRule(match) }
      : (this.room?.settings ?? ({} as Settings));
    const [empty, perRound, recal] = EXPERIMENTS.slice(0, 3).map((e) => expPick(e, st).v);
    const tap = touch ? "TAP" : "CLICK";
    const draw = `${perRound === "0" ? "NO DRAW AT ROUND END" : "DRAW 1 AT ROUND END"}${empty === "refill" ? ", OR UP TO FULL IF YOU PLAYED THEM ALL" : empty === "draw" ? ". AN EMPTY HAND DRAWS ITS TOP CARD AT ONCE" : ""}`;
    const recalText =
      recal === "now"
        ? "ONE ACTION. DISCARD THE CARDS YOU MARK AND DRAW UP TO FULL AT ONCE"
        : recal === "slot"
          ? "ONE ACTION. AT ROUND END, DISCARD THE CARDS YOU MARK AND DRAW UP TO FULL"
          : `BOTH ACTIONS. AT ROUND END, REPAIR ${RULES.recalRepair}, DISCARD THE CARDS YOU MARK AND DRAW UP TO FULL`;
    // each rule: the word it explains, then what it does
    const rules: [string, string][] = [
      ["PLAN", classic ? "PICK A MOVE FOR EACH OF YOUR TWO ACTIONS. EVERYONE PLANS IN SECRET." : `${tap} A CARD, THEN A GLOWING PLATE. YOU HAVE TWO ACTIONS. EVERYONE PLANS IN SECRET.`],
      ["ORDER", `ACTION 1 PLAYS FOR EVERYONE, THEN ACTION 2. IN EACH: ${classic ? "BRACES, DASHES, STRIKES, PUSHES." : "DEFENDS, FAST ATTACKS, MOVES, ATTACKS, SLOW CARDS, PUSHES."}`],
      ["AIM", "YOU HIT PLATES, NOT MECHS. GUESS WHERE THEY WILL BE."],
      ["RING-OUT", "OFF THE EDGE, DOWN A HOLE OR ON A RED PLATE WHEN IT DROPS: YOU'RE OUT. THE RAILS SAVE YOU IN ROUND 1."],
      ["CRASH", `MOVE OR GET PUSHED INTO A MECH AND YOU BOTH TAKE ${RULES.bump}. INTO A WALL, JUST YOU.`],
      ["TIME", `LAST MECH STANDING WINS. AFTER ROUND ${RULES.maxRounds}, THE MOST STRUCTURE WINS.`],
    ];
    if (!classic) {
      rules.push(["AP", "HOW MANY ACTIONS A CARD TAKES. A 2 AP CARD FILLS THE ROUND."]);
      rules.push(["HAND", `UNPLAYED CARDS STAY. ${draw}.`]);
      rules.push(["RECALIBRATE", `${recalText}.`]);
      if (lurch) rules.push(["LURCH", `${touch ? "HOLD" : "RIGHT-CLICK"} A CARD TO FLIP IT: MOVE 1, AFTER ATTACKS.`]);
    }
    rules.push(["HYPE", "THE CROWD'S SCORE FOR YOUR SHOW. IN CAREER IT PAYS."]);
    rules.push([
      "VIEW",
      touch
        ? "THE 3D BUTTON SWITCHES VIEW, THE EYE HIDES THE INTERFACE (TAP THE BOARD FOR IT BACK). DRAG TO PAN, PINCH TO ZOOM."
        : `V SWITCHES 2D/3D, H HIDES THE INTERFACE.${this.in3d ? " DRAG TO PAN, WHEEL TO ZOOM, RIGHT-DRAG TO TURN, R TO RECENTRE." : ""} ESC SKIPS A REPLAY.`,
    ]);
    const cards: CardId[] = classic ? MOVE_ORDER : ["step", "jab", "potshot", "guard"];

    const pw = Math.min(W > 500 ? 420 : 330, W - 12), tw = pw - 16;
    // the word sits on the first row of its rule, and the rows run on under it
    const rows = rules.flatMap(([word, text]) => wrap(`${word}: ${text}`, tw, "mini").map((t, i) => ({ word: i ? "" : `${word}:`, t, first: !i })));
    const cols = pw > 380 ? 2 : 1, cw = Math.floor((tw - (cols - 1) * 8) / cols);
    const legend = cards.map((id) => ({ id, lines: wrap(cardRules(id, 1, classic ? "classic" : "cards").toUpperCase(), cw - 14, "mini") }));
    const legendH = (i: number) => 9 + 7 * Math.max(...legend.slice(i, i + cols).map((l) => l.lines.length)) + 2;
    let lh = 0;
    for (let i = 0; i < legend.length; i += cols) lh += legendH(i);
    const fixed = 22 + rows.length * 7 + 5 + lh + (touch ? 32 : 22);
    // the space between rules is what's left over, up to 3
    const gap = Math.max(0, Math.min(3, Math.floor((H - 24 - fixed) / rules.length)));
    const ph = Math.min(H - 20, fixed + gap * rules.length);
    const r = { x: Math.round(W / 2 - pw / 2), y: Math.max(18, Math.round(H / 2 - ph / 2)), w: pw, h: ph };
    this.ui.panel(r, C.gold, "#100e1e");
    let y = r.y + 7;
    drawText(ctx, "HOW A ROUND WORKS", r.x + 8, y, C.gold);
    y += 13;
    for (const row of rows) {
      if (row.first) y += gap;
      drawText(ctx, row.t, r.x + 8, y, C.text, { font: "mini" });
      if (row.word) drawText(ctx, row.word, r.x + 8, y, C.gold, { font: "mini" });
      y += 7;
    }
    y += 5;
    for (let i = 0; i < legend.length; i += cols) {
      legend.slice(i, i + cols).forEach((l, k) => {
        const x = r.x + 8 + k * (cw + 8);
        cardIcon(ctx, iconOf(l.id), x, y, C.gold, 1);
        drawText(ctx, CARDS[l.id].name, x + 14, y + 1, "#ffffff", { font: "mini" });
        l.lines.forEach((t, n) => drawText(ctx, t, x + 14, y + 9 + n * 7, C.dim, { font: "mini" }));
      });
      y += legendH(i);
    }
    const ch = touch ? 24 : 14;
    if (this.ui.button({ x: r.x + r.w - 56, y: r.y + r.h - ch - 4, w: 50, h: ch }, "CLOSE", { font: "mini" }) || this.view.keys.includes("Escape")) this.showHelp = false;
  }

  drawResults(): void {
    const L = this.view.layout, ctx = this.view.ctx, r = this.room!;
    const P = L.panel;
    const m = r.match!;
    this.ui.panel(P, undefined, "#100e1e");
    const winner = m.winner ? this.seat(m.winner) : undefined;
    let left = P.x + 8;
    let y = P.y + 6;
    drawText(ctx, m.draw ? "DOUBLE KO" : "WINNER", P.x + P.w / 2, y, C.gold, { align: "center" });
    y += 12;
    if (winner) {
      const spr = mechSprite(winner.color, Math.floor(this.scene.time * 2) % 2 ? "idle1" : "idle0");
      const s = L.portrait ? 1 : 2;
      // a phone's panel is short and wide: the mech goes to the left, and what's below sits beside it
      ctx.drawImage(spr.n, L.portrait ? P.x + 8 : Math.round(P.x + P.w / 2 - (spr.buf.w * s) / 2), y, spr.buf.w * s, spr.buf.h * s);
      if (!L.portrait) y += spr.buf.h * s + 2;
      else left += spr.buf.w + 8;
      drawText(ctx, winner.name, P.x + P.w / 2, y, PILOT_COLORS[winner.color], { align: "center" });
      y += L.portrait ? 11 : 16;
    }
    // standings: winner, then the last to fall first
    const order = [...(m.winner ? [m.winner] : []), ...[...this.elims].reverse().filter((id) => id !== m.winner)];
    for (const s of r.seats) if (!order.includes(s.id)) order.push(s.id);
    // hype: every pilot's points, and what made yours
    const best = Math.max(0, ...order.map((id) => this.hypeOf(id)));
    if (!L.portrait) {
      if (best > 0) drawText(ctx, "HYPE", P.x + P.w - 8, y - 8, C.dim, { font: "mini", align: "right" });
      order.forEach((id, i) => {
        const s = this.seat(id);
        if (!s) return;
        const pts = this.hypeOf(id);
        drawText(ctx, `${i + 1}`, P.x + 8, y, i === 0 ? C.gold : C.dim, { font: "mini" });
        drawText(ctx, s.name, P.x + 18, y, PILOT_COLORS[s.color], { font: "mini" });
        if (best > 0) drawText(ctx, `${pts}`, P.x + P.w - 8, y, pts === best ? C.gold : C.text, { font: "mini", align: "right" });
        y += 8;
      });
    }
    const stars = best > 0 ? order.filter((id) => this.hypeOf(id) === best).flatMap((id) => this.seat(id)?.name ?? []) : [];
    const mine = m.mechs.find((x) => x.id === this.you)?.hype;
    const notes: [string, string][] = [];
    // how you went out: the blow, and who gets the credit
    if (this.outNote?.of !== this.history) this.outNote = { of: this.history, text: m.winner !== this.you ? howOut(this.history, this.you, this.logName) : null };
    if (this.outNote.text) notes.push([this.outNote.text, "#ff9a8a"]);
    if (stars.length) notes.push([`CROWD FAVOURITE: ${stars.join(", ")}`, C.gold]);
    if (mine) notes.push([mine.points ? `YOUR HYPE ${mine.points}: ${hypeLines(mine).map((l) => `${l.n} ${l.label} +${l.points}`).join(", ")}` : "YOUR HYPE 0: LAND A CARD TO SCORE", C.text]);
    y += L.portrait ? 0 : 4;
    const floor = P.y + P.h - 54;
    for (const [text, col] of notes)
      for (const l of wrap(text, P.x + P.w - 8 - left, "mini")) {
        if (y > floor) break;
        drawText(ctx, l, left, y, col, { font: "mini" });
        y += 8;
      }
    if (this.history.length && this.logAt === null && this.ui.button({ x: P.x + P.w - 33, y: P.y + 4, w: 28, h: this.view.touch ? 20 : 11 }, "LOG", { font: "mini", quiet: true })) this.openLog();
    const by = P.y + P.h - 24;
    if (this.careerFight) {
      if (this.ui.button({ x: P.x + 5, y: by - 22, w: P.w - 10, h: 18 }, "REWARDS", { color: C.gold, selected: true })) this.leaveCareerFight();
      return;
    }
    const isHost = r.hostId === this.you;
    if (isHost) {
      if (this.ui.button({ x: P.x + 5, y: by - 22, w: P.w - 10, h: 18 }, "REMATCH", { color: C.gold, selected: true })) this.conn?.send({ type: "start" });
      if (this.ui.button({ x: P.x + 5, y: by, w: P.w - 10, h: 16 }, "LOBBY", { font: "mini", quiet: true })) this.conn?.send({ type: "rematch" });
    } else drawText(ctx, "WAITING FOR HOST", P.x + P.w / 2, by - 12, C.dim, { font: "mini", align: "center" });
    if (!this.discord && !isHost && this.ui.button({ x: P.x + 5, y: by, w: P.w - 10, h: 16 }, "LEAVE", { font: "mini", quiet: true })) this.leave();
  }

  /** Light scanlines and a vignette: the match is a broadcast. */
  drawCrt(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    ctx.fillStyle = "rgba(0,0,0,0.10)";
    for (let y = 1; y < H; y += 2) ctx.fillRect(0, y, W, 1);
    ctx.fillStyle = "rgba(0,0,0,0.25)";
    for (let i = 0; i < 4; i++) {
      ctx.fillRect(0, 0, W, i);
      ctx.fillRect(0, H - i, W, i);
      ctx.fillRect(0, 0, i, H);
      ctx.fillRect(W - i, 0, i, H);
    }
  }
}

void distance;
void shade;
const app = new App();
if (import.meta.env.DEV) Object.assign(window as unknown as { __hp: App; __hpLobby: typeof lobby }, { __hp: app, __hpLobby: lobby });
