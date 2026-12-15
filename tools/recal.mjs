// Drives RECALIBRATE and the face-up top card in a real browser: open the set-up, back out, mark a card, confirm,
// check the spent slot and the reveal, then turn the top card off in the lobby. Saves screenshots along the way.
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
      recal: me?.priv.recal ?? null,
      next: me?.cards?.draw.at(-1) ?? null,
      shownNext: a.handUI.shownNext(),
      draw: me?.cards?.draw.length,
      discard: me?.cards?.discard ?? [],
      cards: a.handUI.cards.map((c) => ({ id: c.id, zone: c.zone, x: Math.round(c.x), y: Math.round(c.y), toss: !!c.toss })),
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

await page.goto(base);
await wait(900);
await page.evaluate(() => window.__hp.solo());
await wait(500);
await shot("00-lobby");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);
let s = await state();
check(s.peek === true, "the top card is shown by default");
check(s.next && s.next !== "hidden" && s.shownNext === s.next, `the top card (${s.next}) lies face up on the draw pile`);
await shot("01-hand-next-card");
// hover the face-up card: its rules
const dp = await page.evaluate(() => window.__hp.handUI.nextRect());
await move(...centre(dp));
await wait(200);
await shot("02-next-card-tooltip");

const played = await playOne();
await wait(500);
s = await state();
check(!!played && s.slots[0] === played, `planned ${played} in slot 1`);
await move(...centre(s.recalRect));
await wait(200);
await shot("03-recal-button-tooltip");

// open the set-up: planned cards go back, slot 1 shows what it would spend
await page.keyboard.press("c");
await wait(500);
s = await state();
check(s.recalMode, "C opens the RECALIBRATE set-up");
check(s.slots.every((x) => !x), "the planned card goes back to the hand");
check(s.cards.filter((c) => c.zone === "hand").length === 4, "four cards in hand to choose from");
await shot("04-recal-setup");
// Enter must not lock in while setting up
await page.keyboard.press("Enter");
await wait(150);
check(!(await state()).locked, "Enter doesn't lock in during the set-up");
// back out: the plan comes back
await page.keyboard.press("Escape");
await wait(400);
s = await state();
check(!s.recalMode && s.slots[0] === played, "Esc backs out and slot 1 gets its card back");

// set it up again with the button, mark a card, confirm with the button
await click(...centre(s.recalRect));
await wait(400);
s = await state();
check(s.recalMode, "the RECALIBRATE button opens the set-up");
const victim = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await click(victim.x + 22, victim.y + 40);
await wait(250);
s = await state();
check(s.cards.filter((c) => c.toss).length === 1, `a click marks ${victim.id} to discard`);
await move(10, 10);
await wait(150);
await shot("05-recal-marked");
const before = s.hand.length;
await click(...centre(s.lockRect));
await wait(400);
await shot("06-recal-dealing");
await wait(1400);
s = await state();
check(!!s.recal && s.recal.toss.length === 1 && s.recal.toss[0] === victim.id, "CONFIRM discards the marked card");
check(s.hand.length === 4, `and draws back up to 4 (had ${before}, drew ${s.recal?.drew})`);
check(s.discard.includes(victim.id), "the discarded card is in the discard pile");
check(s.shown[0]?.recal === true, "slot 1 shows the spent RECALIBRATE");
check(s.cards.filter((c) => c.zone === "hand").length === 4, "the hand shows 4 cards");
await move(...centre(s.slot0));
await wait(200);
await shot("07-recal-done");
// no second go, no take-back
await page.keyboard.press("c");
await wait(200);
check(!(await state()).recalMode, "a second RECALIBRATE can't be opened");
await click(...centre(s.slot0));
await wait(200);
check((await state()).shown[0]?.recal === true, "clicking the spent slot doesn't take it back");

// play a new card into slot 2, lock in, watch the reveal
const p2 = await playOne();
await wait(400);
s = await state();
check(!!p2 && s.slots[1] === p2, `the new hand plays ${p2} into slot 2`);
await page.keyboard.press("Enter");
for (let i = 0; i < 30; i++) {
  await wait(100);
  if ((await state()).replaying) break;
}
await wait(500);
await shot("08-reveal");
for (let i = 0; i < 80; i++) {
  await wait(300);
  s = await state();
  if (!s.replaying && s.phase === "planning" && s.round === 2) break;
}
await wait(1800);
s = await state();
check(s.round === 2 && !s.recal, "round 2: RECALIBRATE is ready again");
check(s.hand.length === 4, `round 2 hand: ${s.hand.length} (3 kept + 1 drawn)`);
await shot("09-round2");

// the lobby option: hide the top card
await page.evaluate(() => {
  window.__hp.leave();
  window.__hp.solo();
});
await wait(700);
await page.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { peek: false } }));
await wait(200);
await shot("10-lobby-hidden");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);
s = await state();
check(!s.peek && s.next === "hidden" && !s.shownNext, "with the option off the deck stays face down");
await shot("11-hidden");

console.log(logs.filter((l) => !l.includes("[vite]") && !l.includes("willReadFrequently")).join("\n"));
console.log(fails.length ? `${fails.length} FAILED` : "all checks passed");
await browser.close();
process.exit(fails.length ? 1 : 0);
