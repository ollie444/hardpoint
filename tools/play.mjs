// Drives a solo match in a headless browser and screenshots each stage.
// node tools/play.mjs <baseUrl> <outDir> [w] [h] [dpr]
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
await page.waitForTimeout(900);
const shot = (n) => page.screenshot({ path: `${out}/${n}.png` });
await shot("1-title");
await page.evaluate(() => window.__hp.solo());
await page.waitForTimeout(600);
await shot("2-lobby");
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await page.waitForTimeout(700);
await shot("3-fight");
await page.waitForTimeout(1200);
// pick dash, hover a target
await page.keyboard.press("1");
await page.waitForTimeout(200);
await shot("4-plan-dash");
// choose first legal dash then a swipe via the app
await page.evaluate(() => {
  const a = window.__hp;
  const o = a.optionsFor("dash", 0);
  a.setSlot(o[Math.floor(o.length / 2)]);
  a.pickMove("swipe");
});
await page.waitForTimeout(200);
await shot("5-plan-swipe");
await page.evaluate(() => {
  const a = window.__hp;
  const o = a.optionsFor("swipe", 1);
  a.setSlot(o[0]);
});
await page.waitForTimeout(200);
await shot("6-planned");
await page.keyboard.press("Enter");
for (let i = 0; i < 14; i++) {
  await page.waitForTimeout(450);
  await shot(`7-replay-${String(i).padStart(2, "0")}`);
}
await page.waitForTimeout(6000);
await shot("8-after");
console.log(logs.filter((l) => !l.includes("[vite]")).join("\n"));
await browser.close();
