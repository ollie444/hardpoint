// Drives the lobby's EXPERIMENTAL SETTINGS, RECALIBRATE, LURCH and the face-up top card in a real browser: turn
// LURCH on in the experimental panel; order a RECALIBRATE (both slots), take it back, order it again with a card
// marked, lock in, and watch the discard and draw land at the next deal; flip a card to LURCH and play it; then, with
// LURCH off, check that cards don't flip and turn the top card off. Saves screenshots along the way.
// node tools/recal.mjs <baseUrl> <outDir> [w] [h]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700"] = process.argv.slice(2);
const tag = +w < +h ? "port" : "land";
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const logs = [];
page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on("pageerror", (e) => logs.push(`pageerror: ${e.stack ?? e.message}`));
const shot = (n) => page.screenshot({ path: `${out}/${tag}-${n}.png` });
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
const move = async (x, y) => {
  const [px, py] = await toPage(x, y);
  await page.mouse.move(px, py);
};
const click = async (x, y, button = "left") => {
  await move(x, y);
  await page.mouse.down({ button });
  await wait(40);
  await page.mouse.up({ button });
  await wait(80);
};
const centre = (r) => [r.x + r.w / 2, r.y + r.h / 2];

const state = () =>
  page.evaluate(() => {
    const a = window.__hp;
    const me = a.myMech();
    return {
      round: a.room?.match?.round,
      phase: a.room?.phase,
      peek: a.room?.match?.peek,
      hand: a.hand(),
      slots: a.plan.slots.map((s) => s && s.kind),
      shown: a.displaySlots().map((s) => s && { kind: s.kind, recal: !!s.recal }),
      recalMode: a.handUI.recalMode,
      plan: a.plan.slots.map((s) => s && { ...s }),
      hp: me?.hp,
      pos: me && { ...me.pos },
      said: a.handUI.recalSaid?.text ?? null,
      next: me?.cards?.draw.at(-1) ?? null,
      shownNext: a.handUI.shownNext(),
      draw: me?.cards?.draw.length,
      discard: me?.cards?.discard ?? [],
      cards: a.handUI.cards.map((c) => ({ id: c.id, zone: c.zone, x: Math.round(c.x), y: Math.round(c.y), toss: !!c.toss, flipped: !!c.flipped, fresh: c.fresh ?? 0 })),
      lastDraw: (a.room?.resolution?.events ?? []).filter((e) => e.t === "draw").flatMap((e) => e.draws).find((d) => d.id === a.you) ?? null,
      locked: a.locked(),
      replaying: a.replaying(),
      recalRect: a.handUI.recalRect(),
      lockRect: a.handUI.lockRect(),
      slot0: a.handUI.slotRect(0),
    };
  });

/** Put the first card in hand that has somewhere to go into the next slot, through the app's own planner. */
const playOne = () =>
  page.evaluate(() => {
    const a = window.__hp;
    for (const id of a.hand()) {
      if (!a.canPlay(id)) continue;
      const me = a.myMech();
      const slot = a.targetSlot();
      if (!a.handUI.host.needsAim(id)) {
        a.playFree(id);
        return id;
      }
      const ch = a.choices(id, slot).find((c) => c.done);
      if (ch) {
        a.setSlot(ch.action);
        return id;
      }
    }
    return null;
  });

// the flat board: headless WebGL runs the 3D view at a few frames a second, too slow for the hand's timing
await page.addInitScript(() => localStorage.setItem("hp.view3d", "0"));
await page.goto(base);
await wait(900);
await page.evaluate(() => window.__hp.solo());
await wait(500);
// the lobby: EXPERIMENTAL opens a panel of toggles; LURCH starts off
const exp = () => page.evaluate(() => ({ open: window.__hp.expOpen, rects: window.__hp.expRects, settings: { ...window.__hp.room.settings } }));
let e = await exp();
check(!!e.rects.button && e.settings.lurch === true && e.settings.empty === "none" && e.settings.peek === true && e.settings.recalRule === "both" && e.settings.roundDraw === 1,
  "the lobby has an EXPERIMENTAL button; by default LURCH on, no refill, next card shown, RECAL 2 ACTIONS, round draw 1");
// this script drives the two-action RECALIBRATE with auto-refill on and LURCH starting off
await page.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { lurch: false, empty: "refill" } }));
await wait(300);
e = await exp();
await shot("00-lobby");
await click(...centre(e.rects.button));
await wait(300);
e = await exp();
check(e.open && e.rects.toggles.length === 5, "EXPERIMENTAL opens the panel with five toggles");
await shot("01-experimental");
await click(...centre(e.rects.toggles[3]));
await wait(300);
e = await exp();
check(e.open && e.settings.lurch === true, "the LURCH toggle turns it on");
await shot("02-experimental-lurch");
await page.keyboard.press("Escape");
await wait(300);
e = await exp();
check(!e.open, "Escape closes the panel");
await shot("03-lobby-changed");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);
// (the deal takes longer than that where the 3D view runs slowly)
await page.waitForFunction(() => window.__hp.handUI.shownNext(), null, { timeout: 15000 }).catch(() => {});
let s = await state();
check(await page.evaluate(() => window.__hp.room.match.lurch === true && !window.__hp.room.match.empty), "the match carries LURCH on and auto-refill on");
check(s.peek === true, "the top card is shown when NEXT CARD is SHOWN");
check(s.next && s.next !== "hidden" && s.shownNext === s.next, `the top card (${s.next}) lies face up on the draw pile`);
await shot("01-hand");

const played = await playOne();
await wait(500);
s = await state();
check(!!played && s.slots[0] === played, `planned ${played} in slot 1`);
await move(...centre(s.recalRect));
await wait(200);
await shot("02-recal-tooltip");

// order it: both slots, the planned card back in hand, nothing drawn yet
await page.keyboard.press("c");
await wait(500);
s = await state();
check(s.recalMode && s.plan.every((a) => a?.kind === "idle" && a.recal), "C orders RECALIBRATE into both slots");
check(s.cards.filter((c) => c.zone === "hand").length === 4 && s.hand.length === 4, "the planned card goes back to the hand, nothing is drawn yet");
// take it back: the plan comes back
await page.keyboard.press("Escape");
await wait(400);
s = await state();
check(!s.recalMode && s.slots[0] === played, "Esc takes it back and slot 1 gets its card back");

// order it again with the button, mark a card
await click(...centre(s.recalRect));
await wait(400);
s = await state();
check(s.recalMode, "the RECALIBRATE button orders it");
const victim = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await click(victim.x + 22, victim.y + 40);
await wait(250);
s = await state();
check(s.cards.filter((c) => c.toss).length === 1 && s.plan[0].toss?.length === 1 && s.plan[0].toss[0] === victim.id, `a click marks ${victim.id}, and the order carries it`);
check(s.hand.length === 4 && !s.discard.includes(victim.id), "the marked card stays in hand until the round ends");
await move(...centre(s.slot0));
await wait(200);
await shot("03-recal-marked");
// a click on the slot takes it back too; C orders it again and the mark has to be made again
await click(...centre(s.slot0));
await wait(300);
check(!(await state()).recalMode, "clicking a RECALIBRATE slot takes it back");
await page.keyboard.press("c");
await wait(300);
s = await state();
const v2 = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await click(v2.x + 22, v2.y + 40);
await wait(250);
const hpBefore = (await state()).hp;

// lock in, watch the reveal and the end of round
await page.keyboard.press("Enter");
for (let i = 0; i < 30; i++) {
  await wait(100);
  if ((await state()).replaying) break;
}
await wait(500);
await shot("04-reveal");
for (let i = 0; i < 80; i++) {
  await wait(250);
  s = await state();
  if (!s.replaying && s.phase === "planning" && s.round === 2) break;
}
let fresh = false;
for (let i = 0; i < 16; i++) {
  if (i === 2) await shot("05-deal-discard");
  if (i === 6) await shot("06-deal-new");
  fresh ||= (await state()).cards.some((c) => c.fresh > 0);
  await wait(150);
}
s = await state();
check(s.round === 2, "round 2");
check(s.lastDraw?.kind === "pass" && s.lastDraw.tossed?.[0] === v2.id, `the end of round 1 discarded ${v2.id}`);
check(s.discard.includes(v2.id), "the marked card is in the discard pile");
check(s.hand.length === 4, `drew back up to 4 (drew ${s.lastDraw?.n})`);
check(s.lastDraw?.hp === s.hp && s.lastDraw.repaired === (s.lastDraw.hp - (s.lastDraw.hp - s.lastDraw.repaired)), `repair: +${s.lastDraw?.repaired} (Structure ${hpBefore} before the round, ${s.hp} now)`);
check(fresh, "the new cards are edged in blue");
check(!!s.said && s.said.startsWith("RECALIBRATED"), `the hand says what happened: ${s.said}`);
await shot("07-round2");

// LURCH: a long press flips a card (touch), a right-click flips it back
{
  const c0 = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
  await move(c0.x + 22, c0.y + 40);
  await page.mouse.down();
  await wait(700);
  await page.mouse.up();
  await wait(300);
  const t = await state();
  const held = await page.evaluate(() => window.__hp.handUI.holding);
  check(t.cards.find((c) => c.zone === "hand" && c.flipped)?.id === c0.id && !held, `a long press flips ${c0.id} without picking it up (held ${held}, flipped ${JSON.stringify(t.cards.filter((c) => c.flipped))})`);
  await click(c0.x + 22, c0.y + 40, "right");
  await wait(400);
  check((await state()).cards.every((c) => !c.flipped), "a right-click flips it back");
  s = await state();
}
// LURCH: right-click a card to flip it
const target = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[1];
await move(target.x + 22, target.y + 40);
await wait(200);
await click(target.x + 22, target.y + 40, "right");
await wait(400);
s = await state();
const flipped = s.cards.find((c) => c.zone === "hand" && c.flipped);
check(!!flipped && flipped.id === target.id, `right-click flips ${target.id} to LURCH`);
await move(flipped.x + 22, flipped.y + 30);
await wait(250);
await shot("08-lurch-flipped");
// pick it up: the plates it can reach glow, one plate away
await click(flipped.x + 22, flipped.y + 40);
await wait(250);
const aim = await page.evaluate(() => {
  const a = window.__hp;
  return { move: a.plan.move, of: a.plan.of, n: a.choices("lurch", a.targetSlot()).filter((c) => c.done).length };
});
check(aim.move === "lurch" && aim.of === target.id && aim.n > 0, `picking it up aims a LURCH (${aim.n} plates)`);
await move(240, 200);
await wait(200);
await shot("09-lurch-aiming");
await page.evaluate(() => {
  const a = window.__hp;
  const ch = a.choices("lurch", a.targetSlot()).find((c) => c.done);
  a.setSlot(ch.action);
});
await wait(500);
s = await state();
check(s.plan[0]?.kind === "lurch" && s.plan[0].of === target.id, "slot 1 holds the LURCH, played with that card");
check(s.cards.some((c) => c.zone === "slot" && c.flipped && c.id === target.id), "the card sits in the slot, LURCH side up");
await wait(1200);
await shot("10-lurch-slot");
const posBefore = s.pos;
await page.keyboard.press("Enter");
for (let i = 0; i < 80; i++) {
  await wait(250);
  s = await state();
  if (!s.replaying && s.phase === "planning" && s.round === 3) break;
}
await wait(1500);
s = await state();
check(s.round === 3 && (s.pos.q !== posBefore.q || s.pos.r !== posBefore.r || s.hp <= 0), `the LURCH moved the mech (${JSON.stringify(posBefore)} to ${JSON.stringify(s.pos)})`);
check(s.discard.includes(target.id), `${target.id} went to the discard pile`);
check(s.cards.filter((c) => c.zone === "hand").every((c) => !c.flipped), `flips reset with the new round ${JSON.stringify(s.cards.filter((c) => c.flipped))}`);

// LURCH off, and the lobby option hides the top card
await page.evaluate(() => {
  window.__hp.leave();
  window.__hp.solo();
});
await wait(700);
await page.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { peek: false, lurch: false } }));
await wait(200);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);
s = await state();
check(!s.peek && s.next === "hidden" && !s.shownNext, "with the option off the deck stays face down");
check(await page.evaluate(() => !window.__hp.room.match.lurch), "a match with LURCH off has no LURCH");
{
  const c0 = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
  await move(c0.x + 22, c0.y + 40);
  await wait(200);
  await click(c0.x + 22, c0.y + 40, "right");
  await wait(400);
  check((await state()).cards.every((c) => !c.flipped), "a right-click doesn't flip a card");
  await shot("11-standard");
}

console.log(logs.filter((l) => !l.includes("[vite]") && !l.includes("willReadFrequently")).join("\n"));
console.log(fails.length ? `${fails.length} FAILED` : "all checks passed");
await browser.close();
process.exit(fails.length ? 1 : 0);
