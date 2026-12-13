// Drives the card hand with a real mouse (drag onto a plate, click then plate, right-click cancel, take a card
// back, RECALIBRATE and its discard tabs), opens a rival's info panel, and checks classic mode's button panel.
// Saves screenshots along the way. Needs the dev server (it uses window.__hp): npx vite --port 5173 --strictPort
// node tools/hand.mjs <baseUrl> <outDir> [w] [h]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700"] = process.argv.slice(2);
// extra Chromium flags, space-separated: e.g. a container without a GPU needs
// HP_CHROMIUM_ARGS="--use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader" for the 3D view's WebGL2
const browser = await pw.chromium.launch({ args: (process.env.HP_CHROMIUM_ARGS ?? "").split(/\s+/).filter(Boolean) });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on("pageerror", (e) => logs.push(`pageerror: ${e.stack ?? e.message}`));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const fails = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) fails.push(what);
};

/** Internal canvas pixels to page pixels. */
const toPage = (x, y) =>
  page.evaluate(([x, y]) => {
    const a = window.__hp, r = a.view.canvas.getBoundingClientRect();
    return [r.left + ((x + 0.5) * r.width) / a.view.W, r.top + ((y + 0.5) * r.height) / a.view.H];
  }, [x, y]);
const move = async (x, y, steps = 1) => {
  const [px, py] = await toPage(x, y);
  await page.mouse.move(px, py, { steps });
};
const click = async (x, y, button = "left") => {
  await move(x, y);
  await page.mouse.down({ button });
  await wait(40);
  await page.mouse.up({ button });
  await wait(60);
};

/** Poll the state until `ok` holds (animations settle on the app's clock, slower than real time on a slow renderer). */
const until = async (ok, ms = 15000) => {
  const t0 = Date.now();
  let s = await state();
  while (!ok(s) && Date.now() - t0 < ms) {
    await wait(150);
    s = await state();
  }
  return s;
};

/** Wait for the hand to stop moving (cards fly, respace and sink on the app's clock). */
const settled = async () => {
  let prev = "";
  return until((s) => {
    const k = JSON.stringify(s.cards.map((c) => [c.zone, c.x, c.y]));
    const same = k === prev;
    prev = k;
    return same && s.cards.filter((c) => c.zone === "hand").every((c) => c.ready);
  });
};

/** Take the view back from the cinematic cameras, which roll in after a few idle seconds (say, a replay watched
 *  hands-off): a mouse move ends them, then wait for the play camera to blend back in. */
const takeControl = async () => {
  await move(200, 120);
  await move(210, 125);
  await page.waitForFunction(() => !window.__hp.cine.active && window.__hp.cine.blend === 0, null, { timeout: 20000 });
};

const state = () =>
  page.evaluate(() => {
    const a = window.__hp;
    const me = a.myMech();
    return {
      round: a.room?.match?.round,
      phase: a.room?.phase,
      mode: a.room?.match?.mode,
      hand: a.hand(),
      slots: a.plan.slots.map((s) => s && s.kind),
      move: a.plan.move,
      inspect: a.inspect,
      cards: a.handUI.cards.map((c) => ({ uid: c.uid, id: c.id, zone: c.zone, x: Math.round(c.x), y: Math.round(c.y), slot: c.slot, ready: c.launched && c.face >= 1 })),
      draw: me?.cards?.draw.length,
      discard: me?.cards?.discard.length,
      shown: [a.handUI.drawShown, a.handUI.discardShown],
      over: a.room?.match?.over,
      cardMode: a.view.cardMode,
      replaying: a.replaying(),
    };
  });

/**
 * A plate to click for the card being aimed into the next open slot, as a canvas point well inside it, or null.
 * Sweeps the board with the app's own picking (`hexAt`, the same path as `choiceAt`), so it works in the flat and
 * the 3D view alike, and keeps clear of the hand, the pilot strip and buttons. Prefers a plate that finishes the card
 * (`done`), then a step towards it (Salvo's first plate, Grab's who); real plates over ghost ones; then the plate
 * with the most of itself on screen.
 */
const targetFor = (id) =>
  page.evaluate((id) => {
    const a = window.__hp, L = a.view.layout;
    const opts = a.choices(id, a.targetSlot());
    if (!opts.length) return null;
    const byKey = new Map(opts.map((c) => [`${c.at.q},${c.at.r}`, { c, pts: [] }]));
    const inR = (r, x, y) => !!r && x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    const bottom = Math.min(L.arena.y + L.arena.h, a.handUI.handBand().top - 8);
    for (let y = L.arena.y; y < bottom; y += 2)
      for (let x = L.arena.x; x < L.arena.x + L.arena.w; x += 2) {
        if (inR(L.pilots, x, y) || (a.view.cardMode && inR(L.hand, x, y)) || a.ui.overButton(x, y) || a.handUI.overCard(x, y)) continue;
        const h = a.hexAt(x, y);
        const e = h && byKey.get(`${h.q},${h.r}`);
        if (e) e.pts.push([x, y]);
      }
    const rank = (e) => (e.c.done ? 2 : 0) + (e.c.ghost ? 0 : 1);
    const seen = [...byKey.values()].filter((e) => e.pts.length >= 6).sort((p, q) => rank(q) - rank(p) || q.pts.length - p.pts.length);
    for (const e of seen) {
      // the point of the plate nearest its middle, checked against the app's own test
      const mx = e.pts.reduce((s, p) => s + p[0], 0) / e.pts.length, my = e.pts.reduce((s, p) => s + p[1], 0) / e.pts.length;
      const [x, y] = e.pts.reduce((b, p) => (Math.hypot(p[0] - mx, p[1] - my) < Math.hypot(b[0] - mx, b[1] - my) ? p : b));
      if (a.choiceAt(id, x, y)) return { x, y, done: e.c.done };
    }
    return null;
  }, id);

/** Finish aiming the held card: click plates until it lands in a slot (cards like Salvo or Grab take more than one). */
const aimRest = async (id) => {
  for (let i = 0; i < 4; i++) {
    const still = await page.evaluate((id) => window.__hp.plan.move === id && window.__hp.handUI.held !== null, id);
    if (!still) return;
    const t = await targetFor(id);
    if (!t) return;
    await click(t.x, t.y);
    await wait(120);
  }
};

/**
 * The hand's cards, left to right, with what each can do now: `aim`, it goes in the next slot and has plates to
 * pick; `free`, it goes in the next slot with no plate (Brace); `cost`, its AP (a 2-AP card winds up into slot 2,
 * leaving nothing open after it).
 */
const handInfo = () =>
  page.evaluate(async () => {
    const E = await import("/src/engine/index.ts");
    const a = window.__hp, me = a.myMech(), slot = a.targetSlot();
    return a.handUI.cards
      .filter((c) => c.zone === "hand")
      .sort((p, q) => p.x - q.x)
      .map((c) => {
        const can = a.canPlay(c.id) && !E.isInstant(c.id);
        return {
          id: c.id, x: Math.round(c.x), y: Math.round(c.y),
          aim: can && a.handUI.host.needsAim(c.id) && a.choices(c.id, slot).length > 0,
          free: can && !a.handUI.host.needsAim(c.id),
          cost: E.costOf(me, c.id),
        };
      });
  });

await page.goto(base);
await wait(900);
await page.evaluate(() => window.__hp.solo());
await wait(500);
// the longest round timer the room allows: the planning clock runs in real time, while on a slow renderer (a
// software GL with the 3D view up) the app's own clock and so every animation runs slower
await page.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { planSeconds: 60 } }));
await wait(100);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(250);
await shot("01-dealing");
await wait(1600);
let s = await until((s) => s.shown[0] === s.draw && s.cards.filter((c) => c.zone === "hand" && c.ready).length === s.hand.length);
check(s.cardMode && s.mode === "cards", "card mode is on for a card match");
check(s.cards.filter((c) => c.zone === "hand").length === s.hand.length && s.hand.length === 4, "four cards dealt into the hand");
check(s.shown[0] === s.draw, `draw pile count settles on ${s.draw}`);
await shot("02-hand");

// hover the first card: it lifts and shows its rules
const first = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await move(first.x + 20, first.y + 30);
await wait(300);
const lifted = (await state()).cards.find((c) => c.x === first.x || Math.abs(c.x - first.x) < 12);
check(lifted && lifted.y < first.y, "hovered card lifts");
await shot("03-hover");

// drag a card that needs a target onto a plate (a 1-AP one, so slot 2 stays open for the next step)
let info = await handInfo();
console.log(`     hand: ${info.map((c) => `${c.id}${c.aim ? "" : c.free ? " (free)" : " (-)"} ${c.cost}AP`).join(", ")}`);
const aimable = info.find((c) => c.aim && c.cost <= 1) ?? info.find((c) => c.aim);
if (!aimable) throw new Error(`no card in this hand needs a plate (${info.map((c) => c.id).join(", ")}): run it again`);
const tgt = await targetFor(aimable.id);
check(!!tgt, `${aimable.id} has a plate to drag onto`);
await move(aimable.x + 22, aimable.y + 30);
await page.mouse.down();
await move(aimable.x + 22, aimable.y - 30, 6);
await move(tgt.x, tgt.y, 10);
await wait(200);
const mid = await state();
check(mid.move === aimable.id, "dragging a card shows its plates");
await shot("04-drag-arrow");
await page.mouse.up();
await wait(120);
await shot("05-played-flying");
// a card that takes more than one plate stays in hand to click the rest
if (!tgt.done) await aimRest(aimable.id);
await wait(500);
s = await state();
check(s.slots[0] === aimable.id, `dragged ${aimable.id} into slot 1`);
check(s.cards.some((c) => c.zone === "slot" && c.slot === 0 && c.id === aimable.id), "its card sits in slot 1");
check(s.cards.filter((c) => c.zone === "hand").length === 3, "three cards left in hand");

// click a card, then right-click: it goes back
let next = (await handInfo()).find((c) => c.aim || c.free);
await click(next.x + 22, next.y + 30);
await wait(250);
s = await state();
check(s.cards.length && (await page.evaluate(() => window.__hp.handUI.held !== null)), "a click picks a card up");
await shot("06-held");
await click(300, 150, "right");
await wait(250);
check(await page.evaluate(() => window.__hp.handUI.held === null), "right-click puts it back");

// click then plate (or above the hand, for a card that needs no plate)
info = await handInfo();
next = info.find((c) => c.aim) ?? info.find((c) => c.free);
check(!!next, `a card in hand can go in slot 2 (${info.map((c) => c.id).join(", ")})`);
await click(next.x + 22, next.y + 30);
await wait(200);
if (!next.aim) await click(Math.round((await page.evaluate(() => window.__hp.view.W)) / 2), 120);
else {
  const t2 = await targetFor(next.id);
  check(!!t2, `${next.id} has a plate from slot 1's end`);
  if (t2) await click(t2.x, t2.y);
  if (t2 && !t2.done) await aimRest(next.id);
}
await wait(600);
s = await state();
check(s.slots[1] === next.id, `click-played ${next.id} into slot 2`);
await shot("07-both-slots");

// take slot 2's card back by clicking the slot (its card may still be flying in)
const slot2 = await page.evaluate(() => window.__hp.handUI.slotRect(1));
await click(slot2.x + Math.round(slot2.w / 2), slot2.y + Math.round(slot2.h / 2));
await wait(500);
s = await state();
check(!s.slots[1], "clicking a played card takes it back");
check(s.cards.filter((c) => c.zone === "hand").length === 3, "and it returns to the hand");
await page.keyboard.press("c");
await wait(300);
s = await settled();
check(s.slots[1] === "idle", "C recalibrates the open slot");

// RECALIBRATE: an X tab on each hand card marks it to discard before the draw back up
const tossKey = () => page.evaluate(() => window.__hp.plan.toss.join());
/** Click a hand card's X tab, with the pointer off the hand first: a hovered card lifts, and a marked one sinks. */
const clickTab = async (uid) => {
  await move(200, 120);
  const c = (await settled()).cards.find((c) => c.uid === uid);
  await click(c.x + 7, c.y - 4);
  await wait(300);
};
const tossed = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await clickTab(tossed.uid);
check((await tossKey()) === tossed.id, `clicking ${tossed.id}'s X tab marks it for discard`);
await clickTab(tossed.uid);
check((await tossKey()) === "", "clicking the tab again keeps it");
await clickTab(tossed.uid);
check((await tossKey()) === tossed.id && (await page.evaluate(() => window.__hp.handUI.held === null)), "and again marks it");
const order = await page.evaluate(() => window.__hp.outgoing()[1]);
check(order.kind === "idle" && order.toss?.join() === tossed.id, "the discard rides on the RECALIBRATE order");
await shot("08-recalibrate-toss");

// lock in and watch the round
await page.keyboard.press("Enter");
for (let i = 0; i < 20; i++) {
  await wait(100);
  if ((await state()).replaying) break;
}
await wait(150);
await shot("09-replay");
s = await state();
check(s.replaying && s.cards.filter((c) => c.zone === "hand").length === 3, "unplayed cards stay in hand through the replay");
// skip the rest as a player can, by holding Space (once for the round, again for any knockout replays): the room
// waits at most 45 s for everyone to finish watching, which a slow renderer's replay can outlast
for (let i = 0; i < 6 && (await state()).replaying; i++) {
  await page.keyboard.down("Space");
  await page.waitForFunction(() => window.__hp.skipLatch || !window.__hp.replaying(), null, { timeout: 20000 });
  await page.keyboard.up("Space");
  await wait(150);
}
s = await until((s) => !s.replaying && s.phase === "planning", 30000);
check(!s.replaying && s.round === 2, "holding Space skips the replay into round 2");
await shot("10-redraw");
s = await until((s) => s.round === 2 && s.shown[0] === s.draw && s.shown[1] === s.discard && s.cards.filter((c) => c.zone === "hand" && c.ready).length === s.hand.length);
check(s.round === 2 && s.cards.filter((c) => c.zone === "hand").length === s.hand.length, `round 2 dealt ${s.hand.length} cards`);
const drew = await page.evaluate(() => ({ last: window.__hp.handUI.host.lastDraw(), limit: window.__hp.handUI.host.limit() }));
const recal = drew.last?.kind === "pass" && drew.last.tossed?.join() === tossed.id && s.hand.length === drew.limit;
check(recal, `RECALIBRATE discarded ${tossed.id}, then drew back up to ${drew.limit}${recal ? "" : ` (drew ${JSON.stringify(drew.last)})`}`);
check(s.shown[0] === s.draw && s.shown[1] === s.discard, `pile counts settle (draw ${s.draw}, discard ${s.discard})`);

// open a rival's info panel by clicking their mech
await takeControl();
const rival = await page.evaluate(() => {
  const a = window.__hp;
  const v = [...a.scene.mechs.values()].find((m) => m.id !== a.you && m.alive);
  if (!v) return null;
  if (!a.in3d) return { id: v.id, x: v.x, y: v.y - 12 };
  // the 3D view: up the sprite from its feet, as projected on screen
  const h = a.hudAt(v);
  return { id: v.id, x: Math.round(h.x), y: Math.round(h.y - (h.y - h.head) * 0.35) };
});
await click(rival.x, rival.y);
await wait(200);
s = await state();
check(s.inspect === rival.id, "clicking a rival mech opens its info panel");
await shot("11-inspect");
await page.keyboard.press("ArrowRight");
await wait(120);
await shot("12-inspect-next");
await page.keyboard.press("Escape");
await wait(120);
check((await state()).inspect === null, "Esc closes it");

// classic mode: same match, button panel
await page.evaluate(() => {
  window.__hp.leave();
  window.__hp.solo();
});
await wait(600);
await page.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { mode: "classic" } }));
await wait(200);
await shot("13-lobby-classic");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(1500);
s = await state();
check(s.mode === "classic" && !s.cardMode, "classic match uses the button panel");
await page.keyboard.press("3");
await wait(100);
await page.evaluate(() => {
  const a = window.__hp;
  const ch = a.choices("missile", 0).find((c) => c.done);
  a.setSlot(ch.action);
});
await wait(100);
const spent = await page.evaluate(() => window.__hp.choices("missile", 1).length);
check(spent === 0, "classic: no second missile in the same round");
await shot("14-classic");
// click a pilot row
const L = await page.evaluate(() => window.__hp.view.layout.pilots);
await click(L.x + 30, L.y + 40);
await wait(150);
check((await state()).inspect !== null, "clicking a pilot row opens the info panel");
await shot("15-classic-inspect");

console.log(logs.filter((l) => !l.includes("[vite]") && !l.includes("willReadFrequently")).join("\n"));
console.log(fails.length ? `${fails.length} FAILED` : "all checks passed");
await browser.close();
