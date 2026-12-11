// Plays a whole solo match with random legal orders and screenshots the ending.
// node tools/full.mjs <baseUrl> <outDir> [w] [h] [dpr]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700", dpr = "1"] = process.argv.slice(2);
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: +dpr });
const logs = [];
page.on("console", (m) => logs.push(`${m.type()}: ${m.text()}`));
page.on("pageerror", (e) => logs.push(`pageerror: ${e.stack ?? e.message}`));
await page.goto(base);
await page.waitForTimeout(500);
await page.evaluate(() => window.__hp.solo());
await page.waitForTimeout(300);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
let shots = 0;
for (let t = 0; t < 1200; t++) {
  await page.waitForTimeout(250);
  const st = await page.evaluate(() => {
    const a = window.__hp, r = a.room;
    if (!r) return "none";
    if (r.phase === "planning" && !a.replaying() && !a.locked() && a.myMech()?.alive) {
      for (const [s, mv] of [[0, ["dash", "swipe", "missile"][Math.floor(Math.random() * 3)]], [1, ["dash", "swipe", "missile"][Math.floor(Math.random() * 3)]]]) {
        a.plan.sel = s;
        const o = a.optionsFor(mv, s);
        if (o.length) a.setSlot(o[Math.floor(Math.random() * o.length)]);
      }
      a.sendPlan();
    }
    return `${r.phase}${a.replaying() ? "+replay" : ""} r${r.match?.round} alive=${a.myMech()?.alive}`;
  });
  if (t % 40 === 0) console.log(st);
  if (st.includes("replay") && t % 3 === 0 && shots < 30) await page.screenshot({ path: `${out}/m-${String(shots++).padStart(2, "0")}.png` });
  if (st.startsWith("over") && !st.includes("replay")) {
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `${out}/results.png` });
    break;
  }
}
console.log(logs.filter((l) => !l.includes("[vite]")).join("\n"));
await browser.close();
