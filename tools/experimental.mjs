// Drives the lobby's EXPERIMENTAL SETTINGS and the experimental card rules in a real browser: the panel's five
// toggles; a RECALIBRATE made at once (mark a card, CONFIRM: the hand changes during planning and the RECALIBRATE
// holds slot 1); the "draw 1" empty hand (playing the last cards commits them and draws the top card); no round draw;
// and a one-action RECALIBRATE that draws at the end of the round. Saves screenshots along the way.
// node tools/experimental.mjs <baseUrl> <outDir> [w] [h]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700"] = process.argv.slice(2);
const tag = +w < +h ? "port" : "land";
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on("pageerror", (e) => logs.push(`pageerror: ${e.stack ?? e.message}`));
const shot = (n) => page.screenshot({ path: `${out}/${tag}-exp-${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const fails = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) fails.push(what);
};
const toPage = (x, y) =>
  page.evaluate(([x, y]) => {
    const a = window.__hp, r = a.view.canvas.getBoundingClientRect();
    return [r.left + ((x + 0.5) * r.width) / a.view.W, r.top + ((y + 0.5) * r.height) / a.view.H];
  }, [x, y]);
const click = async (x, y, button = "left") => {
  const [px, py] = await toPage(x, y);
  await page.mouse.move(px, py);
  await page.mouse.down({ button });
  await wait(40);
  await page.mouse.up({ button });
  await wait(120);
};
const centre = (r) => [r.x + r.w / 2, r.y + r.h / 2];
const state = () =>
  page.evaluate(() => {
    const a = window.__hp, me = a.myMech();
    return {
      round: a.room?.match?.round,
      phase: a.room?.phase,
      hand: a.hand(),
      discard: me?.cards?.discard ?? [],
      draft: a.draft(),
      frames: a.frames(),
      slots: a.plan.slots,
      marking: !!a.plan.marking,
      fixed: me?.priv.fixed ?? null,
      recal: me?.priv.recal ?? null,
      hp: me?.hp,
      cards: a.handUI.cards.map((c) => ({ id: c.id, zone: c.zone, x: Math.round(c.x), y: Math.round(c.y), toss: !!c.toss })),
      lastDraw: (a.room?.resolution?.events ?? []).filter((e) => e.t === "draw").flatMap((e) => e.draws).find((d) => d.id === a.you) ?? null,
      replaying: a.replaying(),
      recalRect: a.handUI.recalRect(),
    };
  });
/** Put the first card in hand that has somewhere to go into the next slot, aimed at its first legal plate(s). */
const playOne = () =>
  page.evaluate(async () => {
    const a = window.__hp, E = await import("/src/engine/index.ts");
    const used = a.plan.slots.filter(Boolean).map((x) => x.kind);
    for (const id of a.hand()) {
      if (used.includes(id) && a.hand().filter((c) => c === id).length <= used.filter((c) => c === id).length) continue;
      if (!a.canPlay(id)) continue;
      if (!a.handUI.host.needsAim(id)) {
        a.playFree(id);
        return id;
      }
      const f = a.frames()[a.targetSlot()];
      const act = E.aimActions(E.boardOf(a.room.match), a.myMech(), id, f.origin, f.movedBefore)[0];
      if (act) {
        a.setSlot(act);
        return id;
      }
    }
    return null;
  });
/** Lock in and wait for the next round's planning (or, with `quick`, only for the round to resolve). */
const nextRound = async (round, quick = false) => {
  await page.keyboard.press("Enter");
  for (let i = 0; i < 280; i++) {
    await wait(250);
    const s = await state();
    if (s.round === round && (quick || (!s.replaying && s.phase === "planning"))) break;
  }
  if (!quick) await wait(1500);
};
const send = (settings) => page.evaluate((st) => window.__hp.conn.send({ type: "settings", settings: st }), settings);

// the flat board: headless WebGL runs the 3D view at a few frames a second, too slow for the hand's timing
await page.addInitScript(() => localStorage.setItem("hp.view3d", "0"));
await page.goto(base);
await wait(900);
await page.evaluate(() => window.__hp.solo());
await wait(500);

// ---- the panel
let e = await page.evaluate(() => window.__hp.expRects);
await click(...centre(e.button));
await wait(300);
e = await page.evaluate(() => window.__hp.expRects);
check(e.toggles.length === 5, "the panel has five toggles (empty hand, round draw, recalibrate, lurch, next card)");
let st = await page.evaluate(() => ({ ...window.__hp.room.settings }));
check(st.empty === "none" && st.roundDraw === 1 && st.recalRule === "both" && st.lurch === true && st.peek === true && st.garage === "open" && st.venue === "random",
  `standard rules: no refill, round draw 1, RECAL 2 ACTIONS, Lurch on, next card shown, open hangar, random venue (${JSON.stringify(st)})`);
await click(...centre(e.toggles[0]));
await wait(200);
await click(...centre(e.toggles[0]));
await wait(200);
await click(...centre(e.toggles[2]));
await wait(300);
st = await page.evaluate(() => ({ ...window.__hp.room.settings }));
check(st.empty === "draw" && st.recalRule === "now", `EMPTY HAND steps to DRAW 1 and RECAL to SLOT 1 NOW (${st.empty}, ${st.recalRule})`);
await shot("01-panel");
await page.keyboard.press("Escape");
await wait(200);

// ---- RECALIBRATE at once
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);
let s = await state();
await click(...centre(s.recalRect));
await wait(300);
s = await state();
check(s.marking, "RECALIBRATE opens marking");
const victim = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await click(victim.x + 22, victim.y + 40);
await wait(300);
s = await state();
check(s.cards.filter((c) => c.toss).length === 1, `a click marks ${victim.id}`);
await shot("02-now-marking");
const handBefore = s.hand.length;
await click(...centre(s.recalRect));
await wait(1500);
s = await state();
check(!!s.recal && s.recal.toss[0] === victim.id && s.discard.includes(victim.id), `CONFIRM discards ${victim.id} at once`);
check(s.hand.length === handBefore && s.recal.drew === 1, `and draws back up (${s.hand.length} cards, drew ${s.recal?.drew})`);
check(s.draft[0].recal && s.draft[0].now && s.frames[0].held === "spent" && s.frames[1].open, "it holds slot 1; slot 2 is open");
await click(...centre(s.recalRect));
await wait(200);
check(!(await state()).marking, "once a round: the button does nothing now");
const p2 = await playOne();
await wait(600);
s = await state();
check(!!p2 && s.slots[1]?.kind, `slot 2 takes ${p2}`);
await shot("03-now-done");

// ---- the "draw 1" empty hand, with no round draw, and the one-action RECALIBRATE
await page.evaluate(() => {
  window.__hp.leave();
  window.__hp.solo();
});
await wait(700);
await send({ empty: "draw", roundDraw: 0, recalRule: "slot" });
await wait(200);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);
await playOne();
await playOne();
await wait(300);
s = await state();
check(s.hand.length === 4 && !s.fixed, "round 1: two cards planned from four, nothing committed");
await nextRound(2);
s = await state();
check(s.hand.length === 2 && s.lastDraw?.n === 0, `no round draw: 2 cards left (drew ${s.lastDraw?.n})`);
const first = await playOne();
await wait(400);
s = await state();
check(!s.fixed, `one card planned (${first}): not committed yet`);
const last = await playOne();
await wait(1200);
s = await state();
check(!!s.fixed && s.fixed.filter(Boolean).length === 2 && s.hand.length === 3, `the last card (${last}) empties the hand: both committed, top card drawn (${s.hand.length} in hand)`);
check(s.frames.every((f) => f.held === "fixed"), "both slots are held");
await shot("04-draw-committed");
// a committed card can't be taken back
const sr = await page.evaluate(() => window.__hp.handUI.slotRect(0));
await click(...centre(sr));
await wait(400);
s = await state();
check(s.draft[0].fixed && s.cards.filter((c) => c.zone === "slot").length === 2, `clicking a committed slot doesn't take it back (${JSON.stringify(s.draft)} ${JSON.stringify(s.cards)})`);
await nextRound(3);
s = await state();
check(s.hand.length === 1, `round 3: the drawn card is the hand (${s.hand.join()})`);
// one-action RECALIBRATE: slot 1, mark, DONE, slot 2 stays open
await click(...centre(s.recalRect));
await wait(300);
s = await state();
check(s.marking && s.slots[0]?.recal && !s.slots[1], "RECALIBRATE takes slot 1 and opens marking");
const keep = s.cards.find((c) => c.zone === "hand");
await click(keep.x + 22, keep.y + 40);
await wait(300);
await shot("05-slot-marking");
await click(...centre(s.recalRect));
await wait(300);
s = await state();
check(!s.marking && s.slots[0]?.toss?.length === 1 && s.frames[1].open, "DONE keeps it, with the mark; slot 2 stays open");
await shot("06-slot-done");
const hp0 = s.hp;
await nextRound(4, true);
s = await state();
const res = await page.evaluate(() => ({ alive: window.__hp.myMech()?.alive, plan: window.__hp.room?.resolution?.plans?.[window.__hp.you] }));
check(!!res.plan?.[0]?.recal && res.plan[0].toss?.length === 1, "the round's orders carry the RECALIBRATE and its mark");
// a pilot rung out or destroyed that round doesn't draw (the engine tests cover the draw itself)
if (res.alive)
  check(s.lastDraw?.kind === "pass" && s.lastDraw.repaired === 0 && s.lastDraw.hand === 4, `round end: discarded ${s.lastDraw?.tossed?.join()} and drew ${s.lastDraw?.n} to 4, no repair (hp ${hp0} -> ${s.hp})`);
else console.log("skip the round-end draw check: the pilot went out that round");
await wait(2500);
await shot("07-slot-after");

console.log(logs.join("\n"));
console.log(fails.length ? `${fails.length} FAILED` : "all checks passed");
await browser.close();
process.exit(fails.length ? 1 : 0);
