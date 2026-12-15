// Drives the card hand with a real mouse (drag onto a plate, click then plate, right-click cancel, take a card
// back), opens a rival's info panel, and checks classic mode's button panel. Saves screenshots along the way.
// node tools/hand.mjs <baseUrl> <outDir> [w] [h]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700"] = process.argv.slice(2);
const browser = await pw.chromium.launch();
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
      cards: a.handUI.cards.map((c) => ({ id: c.id, zone: c.zone, x: Math.round(c.x), y: Math.round(c.y), slot: c.slot })),
      draw: me?.cards?.draw.length,
      discard: me?.cards?.discard.length,
      shown: [a.handUI.drawShown, a.handUI.discardShown],
      over: a.room?.match?.over,
      cardMode: a.view.cardMode,
      replaying: a.replaying(),
    };
  });

/** A plate the given card can be played on (screen point), for the first empty slot. */
const targetFor = (id) =>
  page.evaluate((id) => {
    const a = window.__hp;
    const f = a.firstEmpty();
    const opts = a.optionsFor(id, f);
    if (!opts.length) return null;
    const o = opts[Math.floor(opts.length / 2)];
    const t = a.targetOf(a.slotOrigin(f), o);
    const p = a.scene.hexToScreen(t);
    return [p.x, p.y];
  }, id);

await page.goto(base);
await wait(900);
await page.evaluate(() => window.__hp.solo());
await wait(500);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(250);
await shot("01-dealing");
await wait(1600);
let s = await state();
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

// drag a card that needs a target onto a plate
s = await state();
const handCards = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x);
const aimable = handCards.find((c) => c.id !== "brace");
const tgt = await targetFor(aimable.id);
await move(aimable.x + 22, aimable.y + 30);
await page.mouse.down();
await move(aimable.x + 22, aimable.y - 30, 6);
await move(tgt[0], tgt[1], 10);
await wait(200);
const mid = await state();
check(mid.move === aimable.id, "dragging a card shows its plates");
await shot("04-drag-arrow");
await page.mouse.up();
await wait(120);
await shot("05-played-flying");
await wait(500);
s = await state();
check(s.slots[0] === aimable.id, `dragged ${aimable.id} into slot 1`);
check(s.cards.some((c) => c.zone === "slot" && c.slot === 0 && c.id === aimable.id), "its card sits in slot 1");
check(s.cards.filter((c) => c.zone === "hand").length === 3, "three cards left in hand");

// click a card, then right-click: it goes back
let next = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await click(next.x + 22, next.y + 30);
await wait(250);
s = await state();
check(s.cards.length && (await page.evaluate(() => window.__hp.handUI.held !== null)), "a click picks a card up");
await shot("06-held");
await click(300, 150, "right");
await wait(250);
check(await page.evaluate(() => window.__hp.handUI.held === null), "right-click puts it back");

// click then plate (or above the hand for brace)
s = await state();
next = s.cards.filter((c) => c.zone === "hand").sort((a, b) => a.x - b.x)[0];
await click(next.x + 22, next.y + 30);
await wait(200);
if (next.id === "brace") await click(Math.round((await page.evaluate(() => window.__hp.view.W)) / 2), 120);
else {
  const t2 = await targetFor(next.id);
  check(!!t2, `${next.id} has a plate from slot 1's end`);
  if (t2) await click(t2[0], t2[1]);
}
await wait(600);
s = await state();
check(s.slots[1] === next.id, `click-played ${next.id} into slot 2`);
await shot("07-both-slots");

// take slot 1 back by clicking it
const inSlot = s.cards.find((c) => c.zone === "slot" && c.slot === 1);
await click(inSlot.x + 23, inSlot.y + 31);
await wait(500);
s = await state();
check(!s.slots[1], "clicking a played card takes it back");
check(s.cards.filter((c) => c.zone === "hand").length === 3, "and it returns to the hand");
// C opens RECALIBRATE's set-up (tools/recal.mjs drives the rest); Esc backs out with the plan intact
await page.keyboard.press("c");
await wait(300);
check(await page.evaluate(() => window.__hp.handUI.recalMode), "C opens the RECALIBRATE set-up");
await page.keyboard.press("Escape");
await wait(300);
check(!(await page.evaluate(() => window.__hp.handUI.recalMode)), "Esc backs out of it");

// lock in and watch the discard
await page.keyboard.press("Enter");
for (let i = 0; i < 20; i++) {
  await wait(100);
  if ((await state()).replaying) break;
}
await wait(150);
await shot("08-replay-discard");
s = await state();
check(s.cards.filter((c) => c.zone === "hand").length === 0, "unplayed cards leave for the discard pile when the replay starts");
for (let i = 0; i < 60; i++) {
  await wait(300);
  s = await state();
  if (!s.replaying && s.phase === "planning") break;
}
await wait(150);
await shot("09-redraw");
await wait(1700);
s = await state();
check(s.round === 2 && s.cards.filter((c) => c.zone === "hand").length === s.hand.length, `round 2 dealt ${s.hand.length} cards`);
check(s.shown[0] === s.draw && s.shown[1] === s.discard, `pile counts settle (draw ${s.draw}, discard ${s.discard})`);

// open a rival's info panel by clicking their mech
const rival = await page.evaluate(() => {
  const a = window.__hp;
  const v = [...a.scene.mechs.values()].find((m) => m.id !== a.you && m.alive);
  return v && { id: v.id, x: v.x, y: v.y - 12 };
});
await click(rival.x, rival.y);
await wait(200);
s = await state();
check(s.inspect === rival.id, "clicking a rival mech opens its info panel");
await shot("10-inspect");
await page.keyboard.press("ArrowRight");
await wait(120);
await shot("11-inspect-next");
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
await shot("12-lobby-classic");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(1500);
s = await state();
check(s.mode === "classic" && !s.cardMode, "classic match uses the button panel");
await page.keyboard.press("3");
await wait(100);
await page.evaluate(() => {
  const a = window.__hp;
  const o = a.optionsFor("missile", 0);
  a.setSlot(o[0]);
});
await wait(100);
const spent = await page.evaluate(() => window.__hp.optionsFor("missile", 1).length);
check(spent === 0, "classic: no second missile in the same round");
await shot("13-classic");
// click a pilot row
const L = await page.evaluate(() => window.__hp.view.layout.pilots);
await click(L.x + 30, L.y + 40);
await wait(150);
check((await state()).inspect !== null, "clicking a pilot row opens the info panel");
await shot("14-classic-inspect");

console.log(logs.filter((l) => !l.includes("[vite]") && !l.includes("willReadFrequently")).join("\n"));
console.log(fails.length ? `${fails.length} FAILED` : "all checks passed");
await browser.close();
