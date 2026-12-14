// Online rooms end to end: seven browsers on one machine. A host opens a public room, the others find it in the room
// list and join until it is full (6), a seventh is turned away, a round is played, a guest drops and gets its seat
// back, and the host leaving closes the room for everyone. Needs the dev server (it uses window.__hp):
//   npx peerjs --port 9000          (a local signalling server, from the `peer` package)
//   VITE_PEER_HOST=localhost VITE_PEER_PORT=9000 VITE_PEER_PATH=/ VITE_PEER_SECURE=0 npx vite --port 5199
//   node tools/online.mjs http://localhost:5199/ shots
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
let pw;
try { pw = require("playwright"); } catch { pw = require(`${process.env.PW_ROOT ?? "/usr/local/lib/node_modules"}/playwright`); }
const [base = "http://localhost:5199/", out = "."] = process.argv.slice(2);
const browser = await pw.chromium.launch({ args: ["--disable-features=WebRtcHideLocalIpsWithMdns"] });
const logs = [];
const pages = {};
const mk = async (tag) => {
  const ctx = await browser.newContext({ viewport: { width: 1000, height: 600 } });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => logs.push(`${tag} pageerror: ${e.stack ?? e.message}`));
  p.on("console", (m) => m.type() === "error" && logs.push(`${tag} console: ${m.text()}`));
  await p.goto(base);
  pages[tag] = p;
  return p;
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(p, fn, arg, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const v = await p.evaluate(fn, arg).catch(() => null);
    if (v) return v;
    await wait(200);
  }
  throw new Error(`timeout waiting: ${fn}`);
}
const st = (p) => p.evaluate(() => { const h = window.__hp, r = h.room; return { screen: h.screen, error: h.error, phase: r?.phase, seats: r?.seats.map((s) => s.name), spectators: r?.spectators, round: r?.match?.round, you: h.you, host: r?.hostId === h.you }; });
const listOf = (p) => p.evaluate(() => window.__hpLobby.rooms.map((l) => `${l.code}:${l.people}:${l.phase}`).join(","));
const check = (cond, msg) => { console.log(cond ? "PASS" : "FAIL", msg); if (!cond) process.exitCode = 1; };

const A = await mk("A");
await wait(1500);
await A.evaluate(() => { window.__hp.name = "ALICE"; window.__hp.hostRoom(true); });
const code = await until(A, () => window.__hp.screen === "room" && window.__hp.roomCode);
console.log("room code", code);
const B = await mk("B");
await B.evaluate(() => { window.__hp.name = "BOB"; window.__hp.screen = "online"; });
const listed = await until(B, (c) => window.__hpLobby.rooms.some((l) => l.code === c), code);
console.log("B sees list:", await listOf(B));
check(!!listed, "public room shows in another browser's room list");
await B.screenshot({ path: `${out}/online-list.png` });
await B.evaluate((c) => window.__hp.joinRoom(c), code);
await until(B, () => window.__hp.screen === "room" && window.__hp.room?.seats.length === 2);
check((await st(A)).seats.join() === "ALICE,BOB", "host sees guest seated: " + (await st(A)).seats.join());
// private toggle
await A.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { listed: false } }));
const C = await mk("C");
await wait(2500);
console.log("C list after private:", await listOf(C));
check(!(await listOf(C)).includes(code), "private room leaves the list");
await A.evaluate(() => window.__hp.conn.send({ type: "settings", settings: { listed: true } }));
await until(C, (c) => window.__hpLobby.rooms.some((l) => l.code === c), code);
check(true, "public again: back in the list");
// fill to 6
await C.evaluate((c) => { window.__hp.name = "CAROL"; window.__hp.joinRoom(c); }, code);
const rest = [];
for (const t of ["D", "E", "F"]) {
  const p = await mk(t);
  await p.evaluate(([c, n]) => { window.__hp.name = n; window.__hp.joinRoom(c); }, [code, t + "AVE"]);
  rest.push(p);
}
await until(A, () => window.__hp.room?.seats.length === 6, null, 25000);
check(true, "6 pilots seated: " + (await st(A)).seats.join());
await until(B, (c) => window.__hpLobby.rooms.some((l) => l.code === c && l.people === 6), code);
check(true, "list shows 6/6");
const G = await mk("G");
await G.evaluate((c) => { window.__hp.name = "GREG"; window.__hp.joinRoom(c); }, code);
const gErr = await until(G, () => window.__hp.screen === "error" && window.__hp.error);
check(/FULL/.test(gErr), "7th person turned away: " + gErr);
await G.screenshot({ path: `${out}/full.png` });
// bad code
await G.evaluate(() => window.__hp.joinRoom("ZZZZZ"));
const badErr = await until(G, () => window.__hp.screen === "error" && window.__hp.error.includes("ZZZZZ") && window.__hp.error);
check(/NO ROOM/.test(badErr), "unknown code: " + badErr);
await A.screenshot({ path: `${out}/lobby-host.png` });
await B.screenshot({ path: `${out}/lobby-guest.png` });
// play a round: every guest readies up, then the host starts
for (const p of [B, C, ...rest]) await p.evaluate(() => window.__hp.conn.send({ type: "ready", ready: true }));
await new Promise((r) => setTimeout(r, 500));
await A.evaluate(() => window.__hp.conn.send({ type: "start" }));
await until(B, () => window.__hp.room?.phase === "planning");
check(true, "match started for guests");
for (const p of [A, B, C, ...rest]) await p.evaluate(() => { const h = window.__hp; h.plan.slots = [null, null]; h.sendPlan(); });
await until(rest.at(-1), () => window.__hp.room?.match?.round === 2 || window.__hp.room?.phase === "resolving", null, 20000);
const sB = await st(B);
check(sB.phase === "resolving" || sB.round === 2, `round resolved on a guest (phase ${sB.phase}, round ${sB.round})`);
await B.screenshot({ path: `${out}/match-guest.png` });
// guest drops and comes back to its seat
const bId = (await st(B)).you;
await B.evaluate((c) => { window.__hp.leave(); window.__hp.joinRoom(c); }, code);
await until(B, () => window.__hp.screen === "room" && !!window.__hp.room?.match);
const seatB = await A.evaluate((id) => window.__hp.room.seats.find((s) => s.id === id), bId);
check(seatB && seatB.connected, "guest rejoins its own seat mid-match");
// directory handover: close whoever holds the list, the others should rebuild it
const holders = [];
for (const [t, p] of Object.entries(pages)) if (await p.evaluate(() => !!window.__hpLobby.server?.open).catch(() => false)) holders.push(t);
console.log("directory held by", holders);
if (holders[0] && holders[0] !== "A") {
  await pages[holders[0]].context().close();
  delete pages[holders[0]];
  const watcher = Object.entries(pages).find(([t]) => t !== "A")[1];
  await until(watcher, (c) => window.__hpLobby.rooms.some((l) => l.code === c), code, 20000);
  check(true, "room list survives its keeper leaving");
}
// host leaves: guests are told
await A.evaluate(() => window.__hp.leave());
const cErr = await until(C, () => window.__hp.screen === "error" && window.__hp.error, null, 10000);
check(/CLOSED/.test(cErr), "guests learn the host closed the room: " + cErr);
await wait(2000);
const lst = await listOf(C);
check(!lst.includes(code), "closed room leaves the list: [" + lst + "]");
console.log(logs.filter((l) => !/favicon/.test(l)).join("\n"));
await browser.close();
