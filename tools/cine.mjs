// Forces cinematic mode in a solo match and captures frames, then checks a tap returns control cleanly.
// node tools/cine.mjs <baseUrl> <outDir> [w] [h]
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out, w = "1200", h = "700"] = process.argv.slice(2);
const browser = await pw.chromium.launch();
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const logs = [];
page.on("pageerror", (e) => logs.push(`pageerror: ${e.stack ?? e.message}`));
page.on("console", (m) => m.type() === "error" && logs.push(m.text()));
await page.goto(base);
await page.waitForTimeout(500);
await page.evaluate(() => window.__hp.solo());
await page.waitForTimeout(300);
await page.evaluate(() => window.__hp.conn.send({ type: "start" }));
await page.waitForTimeout(2500);
await page.evaluate(() => (window.__hp.cine.idle = 19.5));
for (let i = 0; i < 16; i++) {
  await page.waitForTimeout(i === 0 ? 300 : 1800);
  await page.screenshot({ path: `${out}/c-${String(i).padStart(2, "0")}.png` });
}
const before = await page.evaluate(() => ({ active: window.__hp.cine.active, slots: JSON.stringify(window.__hp.plan.slots) }));
await page.mouse.click(Math.round(+w / 2), Math.round(+h / 2));
await page.waitForTimeout(700);
await page.screenshot({ path: `${out}/c-back.png` });
const after = await page.evaluate(() => ({ active: window.__hp.cine.active, blend: window.__hp.cine.blend, slots: JSON.stringify(window.__hp.plan.slots) }));
console.log("before", JSON.stringify(before), "after", JSON.stringify(after));
console.log(logs.join("\n"));
await browser.close();
