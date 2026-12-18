// Drives the module rebalance in a real browser: a Peregrine (FIRST FLIGHT: a move card in an extra action at the
// start of the round) with Strafe, Leap and Teleport. Checks the third order slot shows and takes move cards, Strafe
// aims in two steps (where to move, then what to hit from there), plays a few rounds through the app's own planner
// and watches for page errors. Saves screenshots along the way.
// node tools/rebalance.mjs <baseUrl> <outDir> [w] [h]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700"] = process.argv.slice(2);
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
const errors = [];
page.on("pageerror", (e) => errors.push(`pageerror: ${e.stack ?? e.message}`));
// (the online directory can't be reached from a sandbox: its socket errors aren't the game's)
page.on("console", (m) => m.type() === "error" && !/peerjs|WebSocket/.test(m.text()) && errors.push(`console: ${m.text()}`));
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
const fails = [];
const check = (ok, what) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${what}`);
  if (!ok) fails.push(what);
};

const loadout = {
  frame: "peregrine",
  mk: 1,
  slots: [null, { module: "blinkdrive", mk: 1 }, { module: "strafing", mk: 1 }, { module: "leapstruts", mk: 1 }],
  deck: ["leap", "leap", "leap", "strafe", "strafe", "strafe", "blink", "blink", "blink", "step", "step", "jab", "jab", "guard"],
};

await page.addInitScript(() => localStorage.setItem("hp.view3d", "0"));
await page.goto(base);
await wait(900);
await page.evaluate(() => window.__hp.solo());
await wait(500);
await page.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { garage: "open" } }));
await wait(200);
await page.evaluate((l) => window.__hp.conn.send({ type: "loadout", loadout: l, name: "Test" }), loadout);
await wait(300);
const seat = await page.evaluate(() => window.__hp.room.seats.find((s) => s.id === window.__hp.you));
check(seat?.build === "garage" && seat?.loadout?.frame === "peregrine", "the lobby takes a Peregrine with a 14-card deck");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await wait(2600);

const info = await page.evaluate(() => {
  const a = window.__hp;
  return {
    frames: a.frames().length,
    shown: a.displaySlots().length,
    leap: a.targetSlotFor("leap"),
    jab: a.targetSlotFor("jab"),
    guard: a.targetSlotFor("guard"),
  };
});
check(info.frames === 3 && info.shown === 3, `three order slots (frames ${info.frames}, shown ${info.shown})`);
check(info.leap === 2 && info.jab === 0 && info.guard === 0, `a move card goes to the extra slot, others to the first (leap ${info.leap}, jab ${info.jab})`);
await shot("01-three-slots");

// Strafe: first where to move (no choice completes it), then 2 plates from where it lands
const strafe = await page.evaluate(() => {
  const a = window.__hp;
  a.plan.move = "strafe";
  a.plan.partial = null;
  const first = a.choices("strafe", 0);
  const moveOk = first.length > 0 && first.every((c) => !c.done && c.action.dist >= 1);
  a.plan.partial = first[0].action;
  const second = a.choices("strafe", 0);
  const hint = a.aimHint();
  a.plan.partial = second[0].action;
  const third = a.choices("strafe", 0);
  const fin = third.find((c) => c.done && c.action.targets?.length === 2);
  a.plan.move = null;
  a.plan.partial = null;
  return { moveOk, second: second.length, secondDone: second.some((c) => c.done), hint, fin: !!fin, action: fin?.action };
});
check(strafe.moveOk, "Strafe first offers moves, none of which finishes it");
check(strafe.second > 0 && !strafe.secondDone && /FROM THERE/.test(strafe.hint), `then plates from where it lands (${strafe.second} offered; hint "${strafe.hint}")`);
check(strafe.fin && strafe.action.dir !== undefined, "a second plate completes it, with the move kept");

/** Put the first card in hand that has somewhere to go into the next slot, through the app's own planner. */
const playOne = () =>
  page.evaluate(() => {
    const a = window.__hp;
    for (const id of a.hand()) {
      if (!a.canPlay(id)) continue;
      const slot = a.targetSlotFor(id);
      a.plan.move = id;
      if (!a.handUI.host.needsAim(id)) {
        a.playFree(id);
        a.plan.move = null;
        return id;
      }
      let ch = a.choices(id, slot)[0];
      for (let k = 0; ch && !ch.done && k < 6; k++) {
        a.plan.partial = ch.action;
        ch = a.choices(id, slot)[0];
      }
      if (ch?.done) {
        a.setSlot(ch.action);
        return id;
      }
      a.plan.move = null;
      a.plan.partial = null;
    }
    return null;
  });

for (let round = 0; round < 4; round++) {
  const r0 = await page.evaluate(() => window.__hp.room?.match?.round);
  const played = [];
  for (let k = 0; k < 3; k++) {
    const id = await playOne();
    if (!id) break;
    played.push(id);
  }
  const slots = await page.evaluate(() => window.__hp.plan.slots.map((s) => s && s.kind));
  if (round === 0) {
    await wait(4000);
    await shot("02-planned");
  }
  console.log(`round ${r0}: played ${played.join(", ") || "nothing"}; slots ${JSON.stringify(slots)}`);
  await page.evaluate(() => window.__hp.sendPlan());
  for (let t = 0; t < 40; t++) {
    await wait(500);
    const r = await page.evaluate(() => ({ round: window.__hp.room?.match?.round, phase: window.__hp.room?.phase, replaying: window.__hp.replaying() }));
    if (r.phase === "over" || (r.round !== r0 && r.phase === "planning" && !r.replaying)) break;
  }
  if (await page.evaluate(() => window.__hp.room?.phase === "over")) break;
}
await shot("03-after");
check(errors.length === 0, `no page errors${errors.length ? `: ${errors.slice(0, 3).join(" | ")}` : ""}`);
await browser.close();
if (fails.length) {
  console.log(`${fails.length} failed`);
  process.exit(1);
}
