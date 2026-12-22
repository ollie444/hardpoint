import { describe, expect, it } from "vitest";
import {
  newCareer,
  loadoutOf,
  buyModule,
  equip,
  energyUsed,
  energyOf,
  frameOf,
  setCopies,
  deckIssue,
  upgradeModule,
  sellModule,
  statUpgradeCost,
  upgradeStat,
  minDeckIn,
  topUpDecks,
  slotCost,
  slotsLeft,
  addSlot,
  upgradeFrame,
  frameUpgradeCost,
  repair,
  standing,
  addRep,
  acceptSponsor,
  sponsorOffers,
  shopModules,
  refreshBoard,
  makeBuild,
  startFight,
  finishFight,
  takeSalvage,
  salvageCredits,
  sellPrice,
  forfeit,
  ensureScrapBout,
  fightProblem,
  serialize,
  load,
  exportCode,
  importCode,
  migrate,
  tryModule,
  dropFromCart,
  checkout,
  cancelCart,
  cartOf,
  cartTotal,
  LEAGUES,
  BOARD_SIZE,
  bossesBeaten,
  scoreOf,
  PAR_FIGHTS,
  LEGENDS,
  REP_GAIN,
  fightPay,
  fameStakes,
  gradeOf,
  winChance,
  BRAWL_PAY,
  fitsMaker,
  PAY_RANGE,
  WATCHED_REP,
  type Career,
  type Tally,
  type Fight,
} from "./career";
import { FRAMES, hardpointsOf, fits, bareLoadout, loadoutProblems, kitOf, kitStructure, mulberry32, LEAGUE_ORDER, MAKER_ORDER, MODULES, CARDS, bossOf, modulePrice } from "../engine";

const tally = (over: Partial<Tally> = {}): Tally => ({ ringouts: 0, destroyed: 1, minHp: 2, startHp: 4, rounds: 6, played: [], ...over });

function rich(c: Career, n = 10_000): Career {
  c.credits = n;
  return c;
}

describe("a new career", () => {
  it("starts with a legal stock Journeyman and a full board", () => {
    const c = newCareer(1, "TESTER", 0, 42);
    expect(loadoutProblems(loadoutOf(c))).toEqual([]);
    expect(deckIssue(c)).toBeNull();
    expect(c.board.length).toBe(BOARD_SIZE);
    expect(c.rivals.length).toBe(3);
    for (const f of c.board) {
      expect(f.league).toBe("pit");
      expect(f.rivals.length).toBeGreaterThan(0);
      for (const r of f.rivals) expect(loadoutProblems(r.loadout)).toEqual([]);
      expect(f.rivals.every((r) => r.color !== c.color)).toBe(true);
    }
  });
  it("has no title bout until the fame mark", () => {
    const c = newCareer(1, "T", 0, 1);
    expect(c.board.some((f) => f.kind === "title")).toBe(false);
    c.fame = LEAGUES.pit.mark;
    refreshBoard(c);
    expect(c.board[0].kind).toBe("title");
  });
});

describe("fitting parts", () => {
  it("a part fitted to a mech brings its cards into the deck", () => {
    const c = newCareer(1, "T", 0, 5);
    c.credits = 1000;
    expect(buyModule(c, "missilepod")).toBeNull();
    const f = frameOf(c)!;
    const uid = c.modules[0].uid;
    const before = f.deck.length;
    expect(equip(c, f.uid, f.slots.length - 3, uid)).toBeNull();
    expect(f.deck.filter((x) => x === "missile").length).toBe(2);
    expect(f.deck.length).toBe(before + 2);
    // taking it out takes its cards with it
    expect(equip(c, f.uid, f.slots.length - 3, null)).toBeNull();
    expect(f.deck.includes("missile")).toBe(false);
  });
});

describe("the cart", () => {
  it("fits a part before paying, then pays for it", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    const credits = c.credits;
    const uid = tryModule(c, "bulldozer") as number;
    expect(typeof uid).toBe("number");
    const f = frameOf(c)!;
    expect(equip(c, f.uid, 1, uid)).toBeNull();
    expect(setCopies(c, f.uid, "bulldoze", 2)).toBeNull();
    expect(c.credits).toBe(credits);
    expect(cartTotal(c)).toBe(200);
    expect(fightProblem(c, c.board[0].id)).toMatch(/cart/);
    expect(upgradeModule(c, uid)).toMatch(/pay/);
    expect(checkout(c)).toBeNull();
    expect(c.credits).toBe(credits - 200);
    expect(cartOf(c)).toEqual([]);
    // reputation doesn't count in the Pit
    expect(c.rep.redledger).toBe(0);
    expect(f.slots[1]).toBe(uid);
    expect(c.cartRestore).toBeUndefined();
  });
  it("refuses to pay with too few credits", () => {
    const c = newCareer(1, "T", 0, 3);
    c.credits = 100;
    tryModule(c, "bulldozer");
    expect(checkout(c)).toMatch(/short/);
    expect(cartOf(c).length).toBe(1);
  });
  it("cancelling takes the parts away and puts the old fit and deck back", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    buyModule(c, "bulldozer");
    const old = c.modules.at(-1)!.uid;
    const f = frameOf(c)!;
    equip(c, f.uid, 1, old);
    setCopies(c, f.uid, "bulldoze", 2);
    const deck = [...f.deck];
    const credits = c.credits;
    const uid = tryModule(c, "reinforced") as number; // another chassis part replaces the bulldozer
    expect(equip(c, f.uid, 1, uid)).toBeNull();
    expect(f.deck).not.toContain("bulldoze");
    const spare = tryModule(c, "missilepod") as number;
    expect(dropFromCart(c, spare)).toBeNull();
    cancelCart(c);
    expect(c.modules.some((m) => m.uid === uid)).toBe(false);
    expect(f.slots[1]).toBe(old);
    expect([...f.deck].sort()).toEqual([...deck].sort());
    expect(c.credits).toBe(credits);
  });
  it("a cart left in a save is handed back when it loads", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    const uid = tryModule(c, "bulldozer") as number;
    equip(c, frameOf(c)!.uid, 1, uid);
    const back = load(serialize(c));
    expect(back.modules.some((m) => m.uid === uid)).toBe(false);
    expect(frameOf(back)!.slots[1]).toBeNull();
    expect(deckIssue(back)).toBeNull();
  });
});

describe("the shop and the hangar", () => {
  it("buys a walk-in module, fits it and unlocks its card", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    expect(buyModule(c, "bulldozer")).toBeNull(); // chassis, 1 energy
    const m = c.modules.at(-1)!;
    const f = frameOf(c)!;
    expect(equip(c, f.uid, 1, m.uid)).toBeNull();
    expect(energyUsed(c, f)).toBe(1);
    expect(setCopies(c, f.uid, "bulldoze", 2)).toBeNull();
    expect(f.deck.filter((x) => x === "bulldoze").length).toBe(2);
    expect(loadoutProblems(loadoutOf(c))).toEqual([]);
    expect(c.rep.redledger).toBe(0);
  });
  it("reputation counts from the Regional League on", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    expect(addRep(c, "brannock", 40)).toBe(0);
    c.rep.calder = 700;
    expect(sponsorOffers(c)).toEqual([]);
    c.league = "regional";
    topUpDecks(c);
    expect(buyModule(c, "bulldozer")).toBeNull();
    expect(c.rep.redledger).toBe(REP_GAIN.buy);
    expect(sponsorOffers(c)).toContain("calder");
  });
  it("refuses partner parts, wrong slots and too much energy", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    expect(buyModule(c, "stomp")).toMatch(/PARTNER/);
    buyModule(c, "bulldozer");
    const f = frameOf(c)!;
    expect(equip(c, f.uid, 0, c.modules.at(-1)!.uid)).toMatch(/fit/); // chassis module in the head slot
    expect(buyModule(c, "blinkdrive")).toMatch(/CUSTOMER/); // Tier 2
    c.rep.kestrel = 100;
    buyModule(c, "blinkdrive"); // chassis, 2
    buyModule(c, "wings"); // back, 2
    expect(equip(c, f.uid, 1, c.modules.at(-2)!.uid)).toBeNull();
    expect(equip(c, f.uid, 2, c.modules.at(-1)!.uid)).toMatch(/energy/); // 4 > 2
  });
  it("drops cards the new fit no longer allows", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    buyModule(c, "bulldozer");
    const f = frameOf(c)!;
    equip(c, f.uid, 1, c.modules.at(-1)!.uid);
    setCopies(c, f.uid, "bulldoze", 3);
    equip(c, f.uid, 1, null);
    expect(f.deck.includes("bulldoze")).toBe(false);
    expect(deckIssue(c)).toBeNull();
  });
  it("standing opens partner parts and discounts them", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    c.league = "regional";
    topUpDecks(c);
    addRep(c, "brannock", 300);
    expect(standing(c, "brannock")).toBe("partner");
    expect(buyModule(c, "stomp")).toBeNull();
    const item = shopModules(c).find((i) => i.id === "stomp")!;
    expect(item.price).toBe(Math.round(1500 * 0.9));
  });
  it("sponsors halve their rival's reputation", () => {
    const c = newCareer(1, "T", 0, 3);
    c.league = "regional";
    topUpDecks(c);
    c.rep.calder = 700;
    expect(sponsorOffers(c)).toContain("calder");
    expect(acceptSponsor(c, "calder")).toBeNull();
    expect(standing(c, "calder")).toBe("sponsor");
    // Calder's rival is Bastion
    expect(addRep(c, "bastion", 40)).toBe(20);
  });
  it("upgrades a module to Mk II at Customer standing, for the part's price and 1 more energy", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    buyModule(c, "bulldozer");
    const m = c.modules.at(-1)!;
    expect(upgradeModule(c, m.uid)).toMatch(/CUSTOMER/);
    c.rep.redledger = 100;
    const f = frameOf(c)!;
    equip(c, f.uid, 1, m.uid);
    expect(upgradeModule(c, m.uid)).toBeNull();
    expect(m.mk).toBe(2);
    expect(energyUsed(c, f)).toBe(2);
    // no energy left on the frame: a second part can't go to Mk II
    equip(c, f.uid, 1, null);
    buyModule(c, "visor");
    const v = c.modules.at(-1)!;
    buyModule(c, "reinforced");
    expect(equip(c, f.uid, 0, v.uid)).toBeNull();
    expect(equip(c, f.uid, 1, c.modules.at(-1)!.uid)).toBeNull();
    expect(upgradeModule(c, v.uid)).toMatch(/energy/);
  });
  it("sells for half and unfits first", () => {
    const c = rich(newCareer(1, "T", 0, 3), 200);
    buyModule(c, "bulldozer");
    const f = frameOf(c)!;
    equip(c, f.uid, 1, c.modules.at(-1)!.uid);
    expect(sellModule(c, c.modules.at(-1)!.uid)).toBeNull();
    expect(c.credits).toBe(100);
    expect(f.slots[1]).toBeNull();
  });
  it("starts every career in the Revenant, which upgrades without limit, energy and Structure each on their own rising price", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    const f = frameOf(c)!;
    expect(f.frame).toBe("revenant");
    expect(loadoutProblems(loadoutOf(c))).toEqual([]);
    expect(frameUpgradeCost(f)).toBeNull();
    const paid: number[] = [];
    for (const stat of ["energy", "hp", "energy", "energy", "energy", "hp"] as const) {
      const before = c.credits;
      expect(upgradeStat(c, f.uid, stat)).toBeNull();
      paid.push(before - c.credits);
    }
    expect(paid).toEqual([200, 300, 275, 350, 425, 500]);
    expect([statUpgradeCost(f, "energy"), statUpgradeCost(f, "hp")]).toEqual([500, 700]);
    expect(f.up).toEqual({ energy: 4, hp: 2 });
    expect(energyOf(f)).toBe(6);
    expect(kitStructure(kitOf(loadoutOf(c)))).toBe(6);
    c.credits = 1e9;
    for (let k = 0; k < 30; k++) expect(upgradeStat(c, f.uid, "hp")).toBeNull();
    expect(kitStructure(kitOf(loadoutOf(c)))).toBe(36);
    expect(loadoutProblems(loadoutOf(c))).toEqual([]);
    c.credits = 0;
    expect(upgradeStat(c, f.uid, "hp")).toMatch(/credits/);
  });
  it("asks for a bigger deck in each league, whatever the mech's energy", () => {
    expect(LEAGUE_ORDER.map(minDeckIn)).toEqual([8, 10, 12, 14]);
    const c = rich(newCareer(1, "T", 0, 3));
    for (let k = 0; k < 6; k++) upgradeStat(c, frameOf(c)!.uid, "energy");
    expect(deckIssue(c)).toBeNull();
    // moving up tops the deck up with stock cards and says so
    c.fame = LEAGUES.pit.mark;
    refreshBoard(c);
    const title = c.board.find((f) => f.kind === "title")!;
    expect(startFight(c, title.id, 1)).not.toBeTypeOf("string");
    const r = finishFight(c, 1, tally({ ringouts: 1 }))!;
    expect(r.promoted).toBe("regional");
    expect(frameOf(c)!.deck.length).toBe(10);
    expect(r.lines.join()).toMatch(/DECKS NEED 10 CARDS HERE. 2 STOCK CARDS ADDED/);
    expect(setCopies(c, frameOf(c)!.uid, "step", 0)).toBeNull();
    expect(deckIssue(c)).toMatch(/at least 10/);
  });
  it("adds hardpoints to the Revenant, once each, and parts fit them", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    const f = frameOf(c)!;
    buyModule(c, "jumpjets");
    const jets = c.modules.at(-1)!.uid;
    expect(addSlot(c, f.uid, "head")).toMatch(/can't/);
    expect(slotCost(f)).toBe(500);
    expect(addSlot(c, f.uid, "legs")).toBeNull();
    expect(slotCost(f)).toBe(1000);
    expect(addSlot(c, f.uid, "legs")).toMatch(/can't/);
    expect(equip(c, f.uid, 5, jets)).toBeNull();
    expect(loadoutProblems(loadoutOf(c))).toEqual([]);
    // a hardpoint added with parts on trial stays, and cancelling the cart still puts the old fit back
    const pod = tryModule(c, "missilepod") as number;
    expect(equip(c, f.uid, 2, pod)).toBeNull();
    expect(addSlot(c, f.uid, "armL")).toBeNull();
    cancelCart(c);
    expect(f.slots).toEqual([null, null, null, null, null, jets, null]);
    for (const h of slotsLeft(f)) expect(addSlot(c, f.uid, h)).toBeNull();
    expect(slotCost(f)).toBeNull();
    const back = load(serialize(c));
    expect(loadoutOf(back)).toEqual(loadoutOf(c));
  });
  it("other frames still go to Mk II once, and take no other upgrades", () => {
    const c = rich(newCareer(1, "T", 0, 3));
    c.frames.push({ uid: 90, frame: "rampart", mk: 1, slots: FRAMES.rampart.hardpoints.map(() => null), deck: [...bareLoadout("rampart").deck], bills: 0, owed: 0, name: "OLD" });
    const ramp = c.frames.at(-1)!;
    expect(statUpgradeCost(ramp, "energy")).toBeNull();
    expect(statUpgradeCost(ramp, "hp")).toBeNull();
    expect(slotCost(ramp)).toBeNull();
    expect(upgradeStat(c, 90, "energy")).toMatch(/can't/);
    expect(frameUpgradeCost(ramp)).toBe(700);
    expect(upgradeFrame(c, 90)).toBeNull();
    expect(energyOf(ramp)).toBe(4);
    expect(upgradeFrame(c, 90)).toMatch(/Mk II/);
  });
  it("turns an old save's Journeyman into the Revenant, and leaves frames bought before alone", () => {
    const raw = JSON.parse(serialize(newCareer(1, "OLD", 0, 5)));
    raw.modules = [{ uid: 50, id: "visor", mk: 1 }, { uid: 51, id: "missilepod", mk: 1 }, { uid: 52, id: "jumpjets", mk: 1 }];
    raw.frames[0] = { ...raw.frames[0], frame: "journeyman", mk: 2, name: "STOCK JOURNEYMAN", slots: [50, null, 51, null, 52] };
    delete raw.frames[0].up;
    delete raw.frames[0].extra;
    raw.frames.push({ uid: 90, frame: "citadel", mk: 2, slots: [null, null, null, null, null], deck: [], bills: 0, owed: 0, name: "MY WALL" });
    const back = migrate(raw);
    expect(back.frames[0]).toMatchObject({ frame: "revenant", mk: 1, up: { energy: 1, hp: 0 }, name: "REVENANT", slots: [50, null, 51, null, 52] });
    expect(back.frames[1]).toMatchObject({ frame: "citadel", mk: 2, name: "MY WALL" });
    expect(loadoutProblems(loadoutOf(back, 1))).toEqual([]);
    expect(migrate(JSON.parse(serialize(back))).frames[0]).toEqual(back.frames[0]);
  });
});

describe("fights and rewards", () => {
  it("a win pays, earns fame and offers salvage", () => {
    const c = newCareer(1, "T", 0, 5);
    const duel = c.board.find((f) => f.kind === "duel") ?? c.board[0];
    expect(typeof startFight(c, duel.id, 9)).toBe("object");
    expect(c.pending).not.toBeNull();
    expect(fightProblem(c, c.board[0].id)).toMatch(/progress/);
    const before = c.credits;
    const r = finishFight(c, 1, tally({ ringouts: 1 }))!;
    expect(r.won).toBe(true);
    expect(c.credits).toBe(before + fightPay(duel));
    expect(r.fame).toBe(LEAGUES.pit.fame);
    expect(c.history.at(-1)).toMatchObject({ fame: LEAGUES.pit.fame, league: "pit", won: true });
    expect(r.salvage.length).toBeGreaterThan(0);
    expect(c.pending).toBeNull();
    expect(c.board.length).toBe(BOARD_SIZE);
    expect(c.board.some((f) => f.id === duel.id)).toBe(false);
    takeSalvage(c, r.salvage[0]);
  });
  it("salvage scrap beats selling the salvaged part, and never pays for buying it with change left over", () => {
    for (const L of Object.values(LEAGUES))
      for (const def of Object.values(MODULES)) {
        if (modulePrice(def) === 0) continue;
        const cash = salvageCredits(L.pay[0], def.id);
        expect(cash).toBeGreaterThan(sellPrice({ uid: 0, id: def.id, mk: 1 }));
        expect(cash).toBeLessThan(Math.round(modulePrice(def) * 0.9));
      }
  });
  it("hype pays a share of the winning purse (up to 60%) and of its fame (up to 100%)", () => {
    const fight = (over: Partial<Tally>, place = 1) => {
      const c = newCareer(1, "T", 0, 5);
      c.fame = 60;
      const f = c.board.find((x) => x.kind === "duel")!;
      startFight(c, f.id);
      const had = c.credits;
      const r = finishFight(c, place, tally(over))!;
      expect(c.credits - had).toBe(r.credits + r.hype.credits + (r.stipend ?? 0));
      return r;
    };
    const hype = (points: number, kos = 1) => ({ points, hits: 0, reads: 0, kos, ringouts: 0 });
    const L = LEAGUES.pit;
    const purse = fightPay(newCareer(1, "T", 0, 5).board.find((x) => x.kind === "duel")!);
    const quiet = fight({});
    expect([quiet.hype.points, quiet.hype.credits, quiet.hype.fame]).toEqual([0, 0, 0]);
    const loud = fight({ hype: hype(100) });
    expect([loud.hype.bonus, loud.hype.credits, loud.fame - quiet.fame]).toEqual([0.2, Math.round(purse * 0.2), Math.round(L.fame * 0.33)]);
    expect(fight({ hype: hype(5000) }).hype.bonus).toBe(0.6);
    expect(fight({ hype: hype(5000) }).fame).toBe(L.fame * 2);
    // a flawless win or a comeback is a show only if you knocked someone out
    expect(fight({ minHp: 4, hype: hype(100) }).hype.points).toBe(150);
    expect(fight({ minHp: 1, hype: hype(100) }).hype.points).toBe(150);
    expect(fight({ minHp: 4, hype: hype(0, 0) }).hype.points).toBe(0);
    // a loss: the crowd still pays, and softens the fame you lose without ever turning it into a gain
    const flat = fight({ minHp: 0 }, 2), show = fight({ minHp: 0, hype: hype(100) }, 2), epic = fight({ minHp: 0, hype: hype(5000) }, 2);
    expect(flat.lost).toBe(true);
    // (its share is of what you were paid, so the same show earns more when you win)
    expect(show.hype.credits).toBe(Math.round(show.credits * 0.2));
    expect(show.credits + show.hype.credits).toBeLessThan((loud.credits + loud.hype.credits) * 0.5);
    expect(show.fame).toBeGreaterThan(flat.fame);
    expect(show.fame - flat.fame).toBe(show.hype.fame);
    expect(epic.fame).toBeLessThanOrEqual(0);
  });

  it("a loss in the Pit costs fame but the pit crew patches you up free", () => {
    const c = newCareer(1, "T", 0, 5);
    c.fame = 120;
    const duel = c.board.find((f) => f.rivals.length === 1)!;
    startFight(c, duel.id);
    const r = finishFight(c, 2, tally())!;
    expect(r.lost).toBe(true);
    expect(c.fame).toBe(120 - LEAGUES.pit.fameLoss);
    expect(r.bill).toBe(0);
    expect(frameOf(c)!.bills).toBe(0);
  });
  it("a loss past the Pit costs fame, never below the floor, and leaves a repair bill", () => {
    const c = newCareer(1, "T", 0, 5);
    c.league = "regional";
    topUpDecks(c);
    c.fame = LEAGUES.regional.floor + 50;
    c.credits = 500;
    refreshBoard(c);
    const duel = c.board.find((f) => f.rivals.length === 1)!;
    startFight(c, duel.id);
    const r = finishFight(c, 2, tally())!;
    expect(r.lost).toBe(true);
    expect(c.fame).toBe(LEAGUES.regional.floor);
    const f = frameOf(c)!;
    expect(f.bills).toBe(1);
    expect(f.owed).toBe(80);
    // damaged frames fight with 1 less Structure and faulty parts
    const l = loadoutOf(c);
    expect(kitStructure(kitOf(l), l.damaged)).toBe(3);
    expect(kitOf(l).faulty).toBeGreaterThan(0);
    c.credits = 1000;
    expect(repair(c, f.uid)).toBeNull();
    expect(f.bills).toBe(0);
    expect(c.credits).toBe(920);
  });
  it("each fight's purse is scaled a little, and from the Regional Division a maker watches", () => {
    const c = newCareer(1, "T", 0, 5);
    const pays = new Set<number>();
    for (let i = 0; i < 8; i++) {
      c.board = [];
      refreshBoard(c);
      for (const f of c.board) {
        expect(f.pay! % 5).toBe(0);
        expect(f.pay).toBeGreaterThanOrEqual(PAY_RANGE[0]);
        expect(f.pay).toBeLessThanOrEqual(PAY_RANGE[1]);
        // a brawl pays a quarter of the purse more for each rival past the first
        expect(fightPay(f)).toBe(Math.round(((LEAGUES.pit.pay[0] * f.pay!) / 100) * (1 + BRAWL_PAY * (f.rivals.length - 1))));
        // nobody watches the Pit
        expect(f.watcher).toBeUndefined();
        pays.add(f.pay!);
      }
    }
    expect(pays.size).toBeGreaterThan(3);
    // an older save's fight has no scale: the usual purse
    expect(fightPay({ ...c.board.find((f) => f.kind === "duel")!, pay: undefined })).toBe(LEAGUES.pit.pay[0]);
    c.league = "regional";
    topUpDecks(c);
    c.fame = 500;
    c.board = [];
    refreshBoard(c);
    expect(c.board.every((f) => f.watcher && f.watcher !== "circuit")).toBe(true);
    for (const f of c.board) if (f.contract) expect(f.watcher).toBe(f.contract.maker);
  });
  it("winning on the watching maker's parts earns bonus reputation with them", () => {
    const c = newCareer(1, "T", 0, 5);
    c.league = "regional";
    topUpDecks(c);
    c.fame = 500;
    c.credits = 1000;
    c.board = [];
    refreshBoard(c);
    const f = c.board.find((x) => !x.contract)!;
    expect(f.watcher).toBeDefined();
    const maker = (f.watcher = "bastion");
    // stock parts only: no bonus
    expect(fitsMaker(c, maker)).toBe(false);
    startFight(c, f.id);
    let r = finishFight(c, 1, tally())!;
    expect(r.lines.some((l) => l.includes("WAS WATCHING"))).toBe(false);
    // now with one of their parts fitted
    const part = Object.values(MODULES).find((m) => m.maker === maker && m.tier === 1)!;
    const g = c.board.find((x) => !x.contract)!;
    g.watcher = maker;
    c.modules.push({ uid: c.nextUid++, id: part.id, mk: 1 });
    frameOf(c)!.slots[0] = c.modules.at(-1)!.uid;
    expect(fitsMaker(c, maker)).toBe(true);
    const rep = c.rep[maker] ?? 0;
    startFight(c, g.id);
    r = finishFight(c, 1, tally())!;
    expect(r.lines.some((l) => l.includes("WAS WATCHING"))).toBe(true);
    expect((c.rep[maker] ?? 0) - rep).toBe(REP_GAIN.win + WATCHED_REP);
  });
  it("a broke pilot always has a free scrap bout, for half pay", () => {
    const c = newCareer(1, "T", 0, 5);
    c.league = "national";
    topUpDecks(c);
    c.fame = 500;
    c.credits = 1000;
    refreshBoard(c);
    expect(c.board.some((f) => f.scrap)).toBe(false);
    c.credits = 40;
    ensureScrapBout(c);
    const s = c.board.find((f) => f.scrap)!;
    expect(s.entry).toBe(0);
    expect(c.board.length).toBe(BOARD_SIZE);
    expect(fightProblem(c, s.id)).toBeNull();
    startFight(c, s.id);
    const r = finishFight(c, 1, tally())!;
    expect(r.credits).toBe(Math.round((LEAGUES.national.pay[0] * s.pay!) / 100 * 0.5));
    // flush again: the safety net goes
    expect(c.board.some((f) => f.scrap)).toBe(false);
  });
  it("fame is worth ten times more in each league, and the marks climb with it", () => {
    for (let i = 1; i < LEAGUE_ORDER.length; i++) {
      const L = LEAGUES[LEAGUE_ORDER[i]], below = LEAGUES[LEAGUE_ORDER[i - 1]];
      expect(L.fame).toBe(below.fame * 10);
      expect(L.floor).toBe(below.mark);
      expect(L.mark).toBeGreaterThan(L.floor);
    }
  });
  it("the first two champions fight at veteran skill, the last two at ace", () => {
    const c = newCareer(1, "T", 0, 5);
    for (const [league, skill] of [["pit", "veteran"], ["regional", "veteran"], ["national", "ace"], ["crucible", "ace"]] as const) {
      c.league = league;
      topUpDecks(c);
      c.fame = LEAGUES[league].mark;
      c.board = [];
      refreshBoard(c);
      expect(c.board.find((f) => f.kind === "title")!.rivals[0].difficulty).toBe(skill);
    }
  });
  it("the title bout is a free duel with the league's champion in their own mech", () => {
    const c = newCareer(1, "T", 0, 5);
    expect(c.board.some((f) => f.kind === "title")).toBe(false);
    c.fame = LEAGUES.pit.mark;
    c.credits = 0;
    refreshBoard(c);
    const t = c.board.find((f) => f.kind === "title")!;
    const boss = bossOf("pit");
    expect(t.entry).toBe(0);
    expect(t.rivals).toHaveLength(1);
    expect(t.rivals[0]).toMatchObject({ name: boss.name, mechName: boss.mech, boss: boss.id });
    expect(t.rivals[0].loadout.skin).toBe(boss.id);
    expect(kitOf(t.rivals[0].loadout).skin).toBe(boss.id);
    expect(fightProblem(c, t.id)).toBeNull();
  });
  it("a title win promotes and unlocks the champion's mech; the Crucible's crowns you", () => {
    const c = newCareer(1, "T", 0, 5);
    c.fame = LEAGUES.pit.mark;
    refreshBoard(c);
    const t = c.board.find((f) => f.kind === "title")!;
    startFight(c, t.id);
    const r = finishFight(c, 1, tally())!;
    expect(r.promoted).toBe("regional");
    expect(c.league).toBe("regional");
    expect(c.board.every((f) => f.league === "regional")).toBe(true);
    expect(bossesBeaten(c).map((b) => b.id)).toEqual(["boss:gravelking"]);
    expect(c.bosses.pit).toEqual({ tries: 1, beatenAt: 1 });
    c.league = "crucible";
    topUpDecks(c);
    c.fame = LEAGUES.crucible.mark;
    c.credits = 1000;
    refreshBoard(c);
    const final = c.board.find((f) => f.kind === "title")!;
    startFight(c, final.id);
    expect(finishFight(c, 1, tally())!.champion).toBe(true);
    expect(c.champion).toBe(true);
    expect(c.champAt).toBe(2);
    expect(scoreOf(c)).toMatchObject({ fights: 2, grade: "S" });
    // endless mode: the board fills with Crucible fights and no more title bouts
    expect(c.board.length).toBe(BOARD_SIZE);
    expect(c.board.some((f) => f.kind === "title")).toBe(false);
    const f = c.board[0];
    startFight(c, f.id);
    finishFight(c, 1, tally());
    expect(c.champAt).toBe(2);
    expect(c.fame).toBeGreaterThan(LEAGUES.crucible.mark);
  });
  it("losses are cheap: a tenth of a win, a fifth on a streak, and the next win is a comeback worth half again", () => {
    const c = newCareer(1, "T", 0, 5);
    c.fame = 300;
    const L = LEAGUES.pit;
    const duel = () => {
      do {
        c.board = [];
        refreshBoard(c);
      } while (!c.board.some((x) => x.kind === "duel"));
      const f = c.board.find((x) => x.kind === "duel")!;
      const stakes = fameStakes(c, f);
      startFight(c, f.id);
      return stakes;
    };
    expect(duel()).toEqual({ win: L.fame, lose: L.fameLoss });
    const first = finishFight(c, 2, tally({ minHp: 0 }))!;
    expect(first.fame).toBe(-L.fameLoss);
    expect(first.lines.join(" ")).toMatch(/EVERY PILOT LOSES SOME/);
    expect([first.fameWas, first.fameNow]).toEqual([300, 300 - L.fameLoss]);
    // the board says what's at stake before you take the fight: a streak doubles the loss, a comeback adds half a win
    expect(duel()).toEqual({ win: L.fame * 1.5, lose: 2 * L.fameLoss });
    expect(finishFight(c, 2, tally({ minHp: 0 }))!.fame).toBe(-2 * L.fameLoss);
    duel();
    expect(finishFight(c, 2, tally({ minHp: 0 }))!.fame).toBe(-2 * L.fameLoss);
    duel();
    const back = finishFight(c, 1, tally())!;
    expect(back.fame).toBe(L.fame * 1.5);
    duel();
    expect(finishFight(c, 1, tally())!.fame).toBe(L.fame);
  });
  it("going down together in a duel is a draw: no fame lost, no win, and the streak stands", () => {
    const c = newCareer(1, "T", 0, 5);
    c.fame = 300;
    c.streak = 1;
    const f = c.board.find((x) => x.kind === "duel")!;
    startFight(c, f.id);
    const r = finishFight(c, 2, tally({ minHp: 0 }), true)!;
    expect([r.won, r.lost, r.drawn, r.fame]).toEqual([false, false, true, 0]);
    expect(r.credits).toBe(fightPay(f, 2));
    expect([c.fame, c.streak, c.stats.wins, c.stats.losses, c.stats.fights]).toEqual([300, 1, 0, 0, 1]);
    // the last two of a brawl going down together are second: ahead of whoever fell before them
    const b = c.board.find((x) => x.kind === "brawl")!;
    startFight(c, b.id);
    const two = finishFight(c, 2, tally({ minHp: 0 }), true)!;
    expect([two.drawn, two.lost, two.place]).toEqual([undefined, false, 2]);
    // a title bout nobody won leaves the champion waiting
    c.fame = LEAGUES.pit.mark;
    refreshBoard(c);
    startFight(c, c.board.find((x) => x.kind === "title")!.id);
    expect(finishFight(c, 2, tally({ minHp: 0 }), true)!.lost).toBe(false);
    expect(c.league).toBe("pit");
    expect(c.board.some((x) => x.kind === "title")).toBe(true);
  });
  it("the board always offers a choice of odds, and the purse follows them", () => {
    for (let seed = 1; seed <= 12; seed++) {
      const c = newCareer(1, "T", 0, seed);
      const grades = new Set(c.board.map((f) => gradeOf(winChance(c, f))));
      expect(grades.has("SOFT"), `seed ${seed}: ${[...grades]}`).toBe(true);
      expect(grades.has("TOUGH"), `seed ${seed}: ${[...grades]}`).toBe(true);
      const pay = (g: string) => c.board.filter((f) => gradeOf(winChance(c, f)) === g).map((f) => fightPay(f));
      expect(Math.min(...pay("TOUGH"))).toBeGreaterThan(Math.max(...pay("SOFT")));
    }
  });
  it("grades a fight by the chance of winning it: Structure, fitted parts, pilots and head count", () => {
    const c = rich(newCareer(1, "T", 0, 5));
    const f = c.board.find((x) => x.kind === "duel")!;
    const stock = { ...bareLoadout("journeyman") };
    const duel = (difficulty: "rookie" | "veteran" | "ace"): Fight => ({ ...f, rivals: [{ ...f.rivals[0], loadout: stock, difficulty }] });
    // the same mech and the same skill is a coin toss, and rookies and aces tip it
    expect(winChance(c, duel("veteran"))).toBeCloseTo(0.5, 5);
    expect([winChance(c, duel("rookie")), winChance(c, duel("ace"))].map(gradeOf)).toEqual(["SOFT", "TOUGH"]);
    // so is every seat of a brawl between equals
    expect(winChance(c, { ...f, rivals: Array(3).fill(duel("veteran").rivals[0]) })).toBeCloseTo(0.25, 5);
    // energy with nothing fitted to it changes nothing; Structure and parts do
    const uid = frameOf(c)!.uid;
    upgradeStat(c, uid, "energy");
    expect(winChance(c, duel("veteran"))).toBeCloseTo(0.5, 5);
    upgradeStat(c, uid, "hp");
    const hp = winChance(c, duel("veteran"));
    expect(hp).toBeGreaterThan(0.5);
    expect(buyModule(c, "missilepod")).toBeNull();
    expect(equip(c, uid, hardpointsOf(frameOf(c)!).findIndex((h) => fits(MODULES.missilepod, h)), c.modules.at(-1)!.uid)).toBeNull();
    expect(winChance(c, duel("veteran"))).toBeGreaterThan(hp);
  });
  it("losing the title bout costs a win, and the champion waits until you earn the shot again", () => {
    const c = newCareer(1, "T", 0, 5);
    c.league = "regional";
    topUpDecks(c);
    c.fame = LEAGUES.regional.mark + 200;
    c.credits = 1000;
    refreshBoard(c);
    const t = c.board.find((f) => f.kind === "title")!;
    startFight(c, t.id);
    const r = finishFight(c, 2, tally({ hype: { points: 5000, hits: 0, reads: 0, kos: 1, ringouts: 0 } }))!;
    expect(r.lost).toBe(true);
    // a win's worth, and the crowd can't soften it
    expect(c.fame).toBe(LEAGUES.regional.mark + 200 - LEAGUES.regional.bossLoss);
    expect(c.league).toBe("regional");
    expect(c.board.some((f) => f.kind === "title")).toBe(false);
    expect(c.bosses.regional).toEqual({ tries: 1 });
    expect(bossesBeaten(c)).toEqual([]);
  });
  it("scores a champion by how few fights it took", () => {
    const c = newCareer(1, "T", 0, 5);
    expect(scoreOf(c)).toBeNull();
    const at = (n: number) => ((c.champAt = n), scoreOf(c)!);
    expect(at(PAR_FIGHTS).grade).toBe("S");
    expect(at(PAR_FIGHTS).points).toBe(100_000);
    expect(at(PAR_FIGHTS * 2).points).toBe(50_000);
    expect(at(PAR_FIGHTS * 4).grade).toBe("D");
    expect(at(1).points).toBe(150_000);
  });
  it("contracts pay out when their goal is met", () => {
    const c = newCareer(1, "T", 0, 11);
    c.league = "regional";
    topUpDecks(c);
    c.rep.lumen = 100;
    for (let k = 0; k < 20 && !c.board.some((f) => f.contract); k++) {
      c.board = [];
      refreshBoard(c);
    }
    const f = c.board.find((x) => x.contract)!;
    expect(f).toBeDefined();
    f.contract = { maker: "lumen", goal: "ringout", rep: 80, credits: 50 };
    startFight(c, f.id);
    const r = finishFight(c, 1, tally({ ringouts: 1 }))!;
    expect(r.contract).toEqual({ done: true, rep: 80, credits: 50 });
    expect(c.rep.lumen).toBe(180);
  });
  it("beaten named rivals come back built to counter you", () => {
    const c = rich(newCareer(1, "T", 0, 5));
    c.league = "national";
    topUpDecks(c);
    c.fame = LEAGUES.national.floor;
    c.stats.makerUse.calder = 5;
    c.stats.fights = 3;
    c.board = [];
    refreshBoard(c);
    const g = c.board.find((f) => f.kind === "grudge")!;
    expect(g).toBeDefined();
    startFight(c, g.id);
    finishFight(c, 1, tally());
    const nr = c.rivals.find((r) => r.id === g.rivals[0].rival)!;
    expect(nr.counter).toBe("bastion");
  });
  it("walking out of a fight counts as a loss", () => {
    const c = newCareer(1, "T", 0, 5);
    startFight(c, c.board[0].id);
    c.pending!.tally = tally({ hype: { points: 200, hits: 12, reads: 0, kos: 2, ringouts: 0 } });
    const r = forfeit(c)!;
    expect(r.won).toBe(false);
    expect([r.hype.points, r.hype.credits, r.hype.fame]).toEqual([0, 0, 0]);
    expect(c.pending).toBeNull();
  });
});

describe("rival builds", () => {
  it("are legal for every maker in every league", () => {
    const rand = mulberry32(7);
    for (const league of LEAGUE_ORDER)
      for (const maker of MAKER_ORDER) {
        if (maker === "circuit") continue;
        for (let k = 0; k < 5; k++) {
          const l = makeBuild(rand, league, maker);
          expect(loadoutProblems(l)).toEqual([]);
          expect(l.deck.length).toBeGreaterThanOrEqual(minDeckIn(league));
        }
      }
  });
  it("in the Undercard fly the stock deck and at most one cheap part, and always carry Steps", () => {
    const rand = mulberry32(9);
    for (const maker of MAKER_ORDER) {
      if (maker === "circuit") continue;
      for (let k = 0; k < 10; k++) {
        const l = makeBuild(rand, "pit", maker);
        const parts = l.slots.filter(Boolean);
        expect(parts.length).toBeLessThanOrEqual(1);
        for (const e of parts) expect(MODULES[e!.module].tier).toBe(1);
        expect(l.deck.filter((c) => c === "step").length).toBeGreaterThanOrEqual(2);
      }
    }
    // every league's rivals keep a move card
    for (const league of LEAGUE_ORDER) for (let k = 0; k < 10; k++) expect(makeBuild(rand, league, "lumen").deck.some((c) => CARDS[c].phase === "move")).toBe(true);
  });
  it("keep to their league's tier cap: one part at the top tier, the rest below", () => {
    const rand = mulberry32(8);
    LEAGUE_ORDER.forEach((league, t) => {
      for (let k = 0; k < 30; k++) {
        const l = makeBuild(rand, league, "brannock");
        const tiers = l.slots.filter(Boolean).map((e) => MODULES[e!.module].tier);
        const top = Math.min(3, t + 1);
        expect(Math.max(0, ...tiers)).toBeLessThanOrEqual(top);
        if (t < 3) expect(tiers.filter((x) => x === top).length).toBeLessThanOrEqual(1);
      }
    });
  });
});

describe("saves", () => {
  it("round-trip through JSON and the text code", () => {
    const c = rich(newCareer(2, "SAVER", 3, 9));
    buyModule(c, "visor");
    const back = load(serialize(c));
    expect(back.modules).toEqual(c.modules);
    expect(back.board).toEqual(c.board);
    const moved = importCode(exportCode(c), 3);
    expect(moved.slot).toBe(3);
    expect(moved.pilot).toBe("SAVER");
  });
  it("keeps a mid-fight resume", () => {
    const c = newCareer(1, "T", 0, 5);
    startFight(c, c.board[0].id, 77);
    const back = load(serialize(c));
    expect(back.pending?.seed).toBe(77);
    expect(back.pending?.fight.id).toBe(c.board[0].id);
  });
  it("drops parts the catalogue no longer has", () => {
    const c = rich(newCareer(1, "T", 0, 5));
    buyModule(c, "bulldozer");
    equip(c, c.active, 1, c.modules[0].uid);
    const raw = JSON.parse(serialize(c));
    raw.modules[0].id = "retired_part";
    const back = migrate(raw);
    expect(back.modules.length).toBe(0);
    expect(back.frames[0].slots[1]).toBeNull();
    expect(loadoutProblems(loadoutOf(back))).toEqual([]);
  });
  it("a v1 save gets the parts that carry its old basic cards, fitted where they go", () => {
    const c = newCareer(1, "OLD", 0, 5);
    const raw = JSON.parse(serialize(c));
    raw.version = 1;
    raw.frames[0].deck = ["dash", "dash", "dash", "swipe", "swipe", "missile", "missile", "brace", "brace"];
    const back = migrate(raw);
    expect(back.version).toBe(4);
    expect(back.modules.map((m) => m.id).sort()).toEqual(["armblade", "bracingstruts", "jumpjets", "missilepod"]);
    // the Journeyman's 2 energy fits the two it used most: Jump Jets, then the first of the 2-copy cards
    const fitted = back.frames[0].slots.filter((u) => u !== null).map((u) => back.modules.find((m) => m.uid === u)!.id);
    expect(fitted.length).toBe(2);
    expect(fitted).toContain("jumpjets");
    const l = loadoutOf(back);
    expect(loadoutProblems(l)).toEqual([]);
    expect(l.deck.filter((x) => x === "dash").length).toBe(3);
    expect(l.deck.length).toBe(9);
    expect(back.log.join()).toMatch(/OLD BASICS AS PARTS/);
  });
  it("sheds parts a frame no longer has the energy for", () => {
    const c = rich(newCareer(1, "T", 0, 5));
    const raw = JSON.parse(serialize(c));
    raw.modules = [{ uid: 50, id: "visor", mk: 1 }, { uid: 51, id: "missilepod", mk: 1 }, { uid: 52, id: "reinforced", mk: 1 }];
    raw.frames[0].slots = [50, 52, 51, null, null];
    const back = migrate(raw);
    expect(energyUsed(back, frameOf(back)!)).toBeLessThanOrEqual(2);
    expect(loadoutProblems(loadoutOf(back))).toEqual([]);
  });
  it("moves parts to a hardpoint that fits when a frame's hardpoints change, and tops the deck up to the league's minimum", () => {
    const c = rich(newCareer(1, "T", 0, 5));
    const raw = JSON.parse(serialize(c));
    raw.modules = [{ uid: 50, id: "blinkdrive", mk: 1 }];
    raw.frames[0].frame = "swiftlet";
    raw.frames[0].slots = [null, null, null, 50];
    raw.league = "national";
    const back = migrate(raw);
    expect(frameOf(back)!.slots).toEqual([null, 50, null, null]);
    expect(frameOf(back)!.deck.length).toBeGreaterThanOrEqual(12);
    expect(loadoutProblems(loadoutOf(back))).toEqual([]);
  });
  it("a v2 save moves to the new leagues, keeping how far it was toward its mark", () => {
    const c = newCareer(1, "OLD", 0, 5);
    const raw = JSON.parse(serialize(c));
    raw.version = 2;
    raw.league = "prime";
    raw.fame = 725; // halfway from the old Prime floor (450) to its mark (1000)
    delete raw.history;
    delete raw.bosses;
    raw.stats = { fights: 20, wins: 12, losses: 8, ringouts: 3, titles: 2, makerUse: {} };
    raw.board = [{ ...raw.board[0], league: "undercard", below: true }];
    const back = migrate(raw);
    expect(back.league).toBe("national");
    const L = LEAGUES.national;
    expect(back.fame).toBe(Math.round((L.floor + L.mark) / 2));
    expect(bossesBeaten(back).map((b) => b.league)).toEqual(["pit", "regional"]);
    expect(back.board.every((f) => f.league === "national" && !f.below)).toBe(true);
    expect(back.stats.earned).toBe(0);
    expect(back.history).toEqual([]);
  });
  it("refuses newer saves and junk", () => {
    expect(() => migrate({ version: 99, frames: [] })).toThrow(/newer/);
    expect(() => load("{}")).toThrow();
    expect(() => importCode("hello", 1)).toThrow();
  });
});

describe("league mechanics", () => {
  it("grudge matches with named rivals start in the National League", () => {
    for (const league of ["pit", "regional", "national"] as const) {
      const c = newCareer(1, "T", 0, 5);
      c.league = league;
      topUpDecks(c);
      c.fame = LEAGUES[league].floor;
      c.stats.fights = 7;
      c.board = [];
      refreshBoard(c);
      expect(c.board.some((f) => f.kind === "grudge"), league).toBe(league === "national");
    }
  });

  it("the Crucible's Hall of Champions offers one legend at a time; beating one pays double fame", () => {
    const c = rich(newCareer(1, "T", 0, 5));
    c.league = "crucible";
    topUpDecks(c);
    c.fame = LEAGUES.crucible.floor;
    refreshBoard(c);
    const hall = c.board.filter((f) => f.kind === "legend");
    expect(hall.length).toBe(1);
    expect(hall[0].rivals[0].legend).toBe(LEGENDS[0].id);
    expect(hall[0].entry).toBe(0);
    expect(loadoutProblems(hall[0].rivals[0].loadout)).toEqual([]);
    startFight(c, hall[0].id);
    const before = c.fame;
    finishFight(c, 1, tally());
    expect(c.hall).toEqual([LEGENDS[0].id]);
    expect(c.fame - before).toBeGreaterThanOrEqual(2 * LEAGUES.crucible.fame);
    refreshBoard(c);
    expect(c.board.filter((f) => f.kind === "legend").map((f) => f.rivals[0].legend)).toEqual([LEGENDS[1].id]);
    c.hall = LEGENDS.map((l) => l.id);
    refreshBoard(c);
    expect(c.board.some((f) => f.kind === "legend")).toBe(false);
  });

  it("there's no Hall below the Crucible", () => {
    const c = newCareer(1, "T", 0, 5);
    c.league = "national";
    topUpDecks(c);
    refreshBoard(c);
    expect(c.board.some((f) => f.kind === "legend")).toBe(false);
  });
});
