// Two browsers in one online room: checks lobby sync, start, simultaneous orders and the replay handshake.
// node tools/mp.mjs <baseUrl> <outDir>
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base, out] = process.argv.slice(2);
const browser = await pw.chromium.launch();
const logs = [];
const mk = async (tag) => {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => logs.push(`${tag} pageerror: ${e.stack ?? e.message}`));
  p.on("console", (m) => m.type() === "error" && logs.push(`${tag} console: ${m.text()}`));
  return p;
};
const a = await mk("A"), b = await mk("B");
const room = "T" + Math.floor(Math.random() * 9999);
await a.goto(`${base}?room=${room}`);
await a.waitForTimeout(800);
await b.goto(`${base}?room=${room}`);
await b.waitForTimeout(800);
const state = (p) => p.evaluate(() => { const r = window.__hp.room; return r && { phase: r.phase, seats: r.seats.map((s) => s.name), host: r.hostId === window.__hp.you, round: r.match?.round, locked: r.locked.length }; });
console.log("A", JSON.stringify(await state(a)));
console.log("B", JSON.stringify(await state(b)));
await a.evaluate(() => window.__hp.conn.send({ type: "addBot" }));
await a.waitForTimeout(300);
await a.evaluate(() => window.__hp.conn.send({ type: "start" }));
await a.waitForTimeout(1500);
const plan = (p) => p.evaluate(() => { const h = window.__hp; const o = h.optionsFor("dash", 0); h.setSlot(o[0]); h.plan.sel = 1; const m = h.optionsFor("missile", 1); h.setSlot(m[0]); h.sendPlan(); });
await plan(a);
await a.waitForTimeout(300);
console.log("after A locks", JSON.stringify(await state(b)));
await plan(b);
await a.waitForTimeout(1200);
console.log("A replaying", await a.evaluate(() => window.__hp.replaying()), "B replaying", await b.evaluate(() => window.__hp.replaying()));
await a.screenshot({ path: `${out}/mp-a.png` });
await a.waitForTimeout(16000);
console.log("A", JSON.stringify(await state(a)));
console.log("B", JSON.stringify(await state(b)));
console.log(logs.join("\n"));
await browser.close();
