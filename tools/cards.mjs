// Plays a few solo rounds with the hand of cards and checks that the hand, deck counts and PASS behave.
// node tools/cards.mjs <baseUrl> <outDir> [w] [h]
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
await page.goto(base);
await page.waitForTimeout(900);
await page.evaluate(() => window.__hp.solo());
await page.waitForTimeout(500);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await page.waitForTimeout(1800);
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });

const info = () =>
  page.evaluate(() => {
    const a = window.__hp;
    const me = a.myMech();
    const rivals = a.room.match.mechs.filter((m) => m.id !== me.id);
    return {
      round: a.room.match.round,
      phase: a.room.phase,
      hand: a.hand(),
      draw: me.cards.draw.length,
      discard: me.cards.discard.length,
      rivalHands: rivals.map((m) => m.cards.hand.join(",")),
      over: a.room.match.over,
    };
  });

for (let round = 0; round < 4; round++) {
  const before = await info();
  console.log(JSON.stringify(before));
  if (before.over) break;
  await shot(`r${round}-hand`);
  // slot 1: the first card in hand on its first legal target (brace has none); slot 2: PASS
  await page.keyboard.press("1");
  await page.waitForTimeout(150);
  await page.evaluate(() => {
    const a = window.__hp;
    if (a.plan.move) {
      const o = a.optionsFor(a.plan.move, 0);
      a.setSlot(o[Math.floor(o.length / 2)]);
    }
  });
  await page.keyboard.press(String(before.hand.length + 1)); // PASS
  await page.waitForTimeout(150);
  await shot(`r${round}-planned`);
  const slots = await page.evaluate(() => window.__hp.plan.slots.map((s) => s && s.kind));
  console.log("planned", JSON.stringify(slots));
  await page.keyboard.press("Enter");
  // wait for the replay and the next planning phase
  for (let i = 0; i < 40; i++) {
    await page.waitForTimeout(500);
    const now = await info();
    if (now.over || (now.phase === "planning" && now.round > before.round && !(await page.evaluate(() => window.__hp.replaying())))) break;
  }
}
await shot("end");
console.log(logs.filter((l) => !l.includes("[vite]")).join("\n"));
await browser.close();
