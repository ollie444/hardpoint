// A text front end for playtesting the card rules: one human (or agent) pilot, "you", against AI pilots, with the
// real engine, the real AI and any mix of the lobby's EXPERIMENTAL SETTINGS. The match lives in a JSON file, so each
// command is one call.
//
//   npx tsx tools/playcli.ts new  <file> [--empty refill|draw|none] [--draw 1|0] [--recal both|now|slot]
//                                       [--lurch on|off] [--next shown|hidden] [--pilots 2-4] [--ai rookie|veteran|ace] [--seed N]
//   npx tsx tools/playcli.ts show <file> [--json]   the board, your hand, the rules and your numbered plans (--json: as JSON)
//   npx tsx tools/playcli.ts play <file> <n>        lock in plan n (from the last show)
//   npx tsx tools/playcli.ts custom <file> '<json>' lock in a plan written by hand: [action, action]
//   npx tsx tools/playcli.ts recal <file> [card ...] RECALIBRATE at once (the SLOT 1 NOW rule), discarding these cards
//   npx tsx tools/playcli.ts rules <file>           the rules text a player sees for this match
//
// Under the DRAW 1 empty-hand rule, a plan that plays out your hand is committed first: you draw your top card and
// pick again with the cards that remain (the committed cards keep their slots).

import { readFileSync, writeFileSync } from "node:fs";
import {
  newMatch,
  resolveRound,
  applyPlanning,
  sanitizePlan,
  cardRules,
  actionLabel,
  CARDS,
  type MatchState,
  type Plan,
  type Action,
  type CardId,
  type EmptyRule,
  type RecalRule,
} from "../src/engine";
import { commitSlots } from "../src/engine/instant";
import { canRecal, handLimit } from "../src/engine/resolve";
import { DIR_NAMES, key, type Hex } from "../src/engine/hex";
import { allPlans, choosePlanWithMoves, playInstants, PERSONALITIES, type Difficulty, type Personality } from "../src/ai/ai";

interface Save {
  s: MatchState;
  opts: { empty: EmptyRule; roundDraw: number; recal: RecalRule; lurch: boolean; peek: boolean; ai: Difficulty; seed: number };
  persona: Record<string, Personality>;
  plans: Plan[];
  log: string[];
}

const ME = "you";
const [cmd, file, ...rest] = process.argv.slice(2);
if (!cmd || !file) {
  console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(0, 16).join("\n"));
  process.exit(1);
}
const load = (): Save => JSON.parse(readFileSync(file, "utf8"));
const save = (g: Save) => writeFileSync(file, JSON.stringify(g));
const flag = (name: string, def: string) => {
  const i = rest.indexOf(`--${name}`);
  return i >= 0 ? rest[i + 1] : def;
};
const hx = (h: Hex) => `(${h.q},${h.r})`;

function rulesText(o: Save["opts"]): string[] {
  const empty =
    o.empty === "refill"
      ? "EMPTY HAND: REFILL. Play out your hand and you draw back up to full at round end."
      : o.empty === "draw"
        ? "EMPTY HAND: DRAW 1. Whenever your hand runs out, even mid-turn, you draw your top card at once."
        : "EMPTY HAND: NOTHING. An empty hand waits for the round's draw.";
  const draw = o.roundDraw === 0 ? "ROUND DRAW: 0. No draw at round end. Only kit, the empty hand rule and RECALIBRATE draw." : "ROUND DRAW: 1. Everyone draws 1 card at the end of each round.";
  const recal =
    o.recal === "now"
      ? "RECAL: SLOT 1 NOW. Takes your first free action. Discard and draw up at once: can't be taken back."
      : o.recal === "slot"
        ? "RECAL: 1 ACTION. Takes either action. Discard and draw up at round end. No repair."
        : "RECAL: 2 ACTIONS. Takes both actions. At round end: repair 1, discard the marked cards, draw up to full.";
  const lurch = o.lurch ? "LURCH: ON. Any card can be played face down as LURCH: 1 AP, move 1, after strikes." : "LURCH: OFF. Cards play only as themselves.";
  const next = o.peek ? "NEXT CARD: SHOWN. Every pilot sees the top card of their own deck." : "NEXT CARD: HIDDEN. Decks stay face down.";
  return [
    "HOW A ROUND WORKS (cards mode)",
    "1 You start with 4 cards. Each round you fill two action slots (slot 1, then slot 2) with cards, or leave one empty (HOLD).",
    "2 Orders are revealed, then slot 1 and slot 2 play out. In each: braces, then dashes, then strikes.",
    "3 Aim at plates, not mechs. Guess where they will be.",
    "4 End of round: the red ring drops. Anyone on it is out. A push off the edge or into a hole is out too, except in round 1 (rails up).",
    "  Crashes: whoever got to a plate first keeps it (steps go before lurches), the other bounces back, 1 damage each.",
    "5 Unplayed cards stay in hand. RECALIBRATE discards cards you mark and draws back up to full.",
    "EXPERIMENTAL SETTINGS FOR THIS MATCH:",
    "  " + empty,
    "  " + draw,
    "  " + recal,
    "  " + lurch,
    "  " + next,
    "Board: flat-top hexes, axial (q,r). Directions: 0 N, 1 NE, 2 SE, 3 S, 4 SW, 5 NW.",
  ];
}

function board(s: MatchState): string[] {
  const R = s.radius;
  const cell = new Map<string, string>();
  for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) if (Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r)) <= s.maxRing) cell.set(`${q},${r}`, " . ");
  for (const h of s.holes) cell.set(key(h), "   ");
  for (const h of s.voids) cell.set(key(h), "   ");
  for (const h of s.flagged) if (cell.get(key(h)) === " . ") cell.set(key(h), " ! ");
  for (const t of s.terrain) cell.set(key(t.at), t.kind === "pillar" ? " O " : " # ");
  for (const o of s.objects) cell.set(key(o.at), ` ${(o.kind as string)[0].toLowerCase()} `);
  const drops = new Set(s.flagged.map(key));
  for (const m of s.mechs) if (m.alive) cell.set(key(m.pos), m.id === ME ? (drops.has(key(m.pos)) ? "YU!" : "YOU") : ` ${m.id.toUpperCase()}${drops.has(key(m.pos)) ? "!" : " "}`);
  // flat-top: column by q, line by 2r + q
  const lines: string[] = [];
  for (let y = -2 * R; y <= 2 * R; y++) {
    let line = "";
    for (let q = -R; q <= R; q++) {
      if ((y - q) % 2 !== 0) {
        line += "   ";
        continue;
      }
      const r = (y - q) / 2;
      line += cell.get(`${q},${r}`) ?? "   ";
    }
    if (line.trim()) lines.push(line.replace(/\s+$/, ""));
  }
  return lines;
}

const fmtAction = (a: Action, s: MatchState): string => {
  if (a.kind === "lurch") return `LURCH (flip ${CARDS[a.of!]?.name}) ${DIR_NAMES[a.dir ?? 0]}`;
  let t = actionLabel(a, s.mode);
  if (a.dir !== undefined && a.kind !== "idle") t += ` ${DIR_NAMES[a.dir]}`;
  if (a.dir2 !== undefined) t += `/${DIR_NAMES[a.dir2]}`;
  if (a.target) t += ` @${hx(a.target)}`;
  if (a.targets) t += ` @${a.targets.map(hx).join(",")}`;
  if (a.recal && a.toss?.length) t += ` toss[${a.toss.join(",")}]`;
  if (a.x !== undefined) t += ` x=${a.x}`;
  if (a.fixed) t += " (committed)";
  return t;
};

function show(g: Save) {
  const s = g.s;
  const me = s.mechs.find((m) => m.id === ME)!;
  console.log(`ROUND ${s.round}${s.over ? " (MATCH OVER)" : ""}`);
  console.log(board(s).join("\n"));
  console.log("Legend: YOU / A,B,C rivals (YU! or A! = standing on a plate that drops), ! drops at round end (ring out), # wall, O pillar, blank = hole.");
  for (const m of s.mechs)
    console.log(
      `  ${m.id === ME ? "YOU" : m.id.toUpperCase()}: ${m.alive ? `at ${hx(m.pos)} facing ${DIR_NAMES[m.facing]}, structure ${m.hp}/${m.maxHp}, hand ${m.cards?.hand.length ?? 0}, draw pile ${m.cards?.draw.length ?? 0}` : "OUT"}` +
        (m.id !== ME && m.alive ? ` (${g.persona[m.id]})` : ""),
    );
  if (s.over) {
    console.log(s.winner === ME ? "YOU WON." : s.winner ? `${s.winner.toUpperCase()} WON.` : "DRAW.");
    return;
  }
  if (!me.alive) {
    console.log("You are out. Use `play <file> 0` to let the rest of the match run out, or start a new one.");
    return;
  }
  const d = me.cards!;
  console.log(`YOUR HAND (limit ${handLimit(me)}):`);
  const seen = new Set<string>();
  for (const c of d.hand) {
    if (seen.has(c)) continue;
    seen.add(c);
    const n = d.hand.filter((x) => x === c).length;
    console.log(`  ${CARDS[c].name}${n > 1 ? ` x${n}` : ""} [${c}] ${CARDS[c].ap[0]} AP: ${cardRules(c, 1, "cards")}`);
  }
  if (g.opts.peek && d.draw.length) console.log(`NEXT CARD (top of your deck): ${CARDS[d.draw[d.draw.length - 1]].name}`);
  console.log(`Discard pile: ${d.discard.length}. Deck list: ${me.deckList?.join(", ")}`);
  if (me.priv.fixed?.some(Boolean)) console.log(`Committed this round: ${me.priv.fixed.map((a, i) => (a ? `slot ${i + 1} ${fmtAction(a, s)}` : null)).filter(Boolean).join("; ")}`);
  if (me.priv.recal) console.log(`You RECALIBRATED this round (tossed ${me.priv.recal.toss.join(",") || "nothing"}, drew ${me.priv.recal.drew}).`);
  if (g.opts.recal === "now" && canRecal(s, me)) console.log("You may RECALIBRATE now: `recal <file> [cards to discard]` (takes your first free action).");
  const plans = allPlans(s, me, s.round * 7 + 1);
  const uniq = new Map<string, Plan>();
  for (const p of plans) uniq.set(JSON.stringify(sanitizePlan(s, me, p)), p);
  g.plans = [...uniq.values()];
  console.log(`YOUR PLANS (${g.plans.length}): slot 1 | slot 2`);
  const json = process.argv.includes("--json");
  g.plans.forEach((p, i) => console.log(`  ${i}: ${fmtAction(p[0], s)} | ${fmtAction(p[1], s)}${json ? `   ${JSON.stringify(p)}` : ""}`));
  if (g.opts.lurch) console.log("LURCH plans aren't all listed: write one with `custom`, e.g. [{\"kind\":\"lurch\",\"of\":\"jab\",\"dir\":2,\"dist\":1},{\"kind\":\"idle\"}]");
  save(g);
}

function lockIn(g: Save, plan: Plan) {
  const s = g.s;
  const me = s.mechs.find((m) => m.id === ME)!;
  if (me.alive && !s.over) {
    // DRAW 1: a plan that plays out the hand is committed, then you draw and pick again
    if (commitSlots(s, me, plan).some(Boolean)) {
      const err = applyPlanning(s, ME, { kind: "commit", plan });
      if (!err && (me.priv.fixed ?? []).every(Boolean)) {
        console.log(`Committed: ${plan.map((a) => fmtAction(a, s)).join(" | ")}. Your hand ran out: you drew ${CARDS[me.cards!.hand.at(-1)!]?.name} for next round.`);
      } else if (!err) {
        console.log(`Committed: ${plan.map((a) => fmtAction(a, s)).join(" | ")}. Your hand ran out: you drew ${CARDS[me.cards!.hand.at(-1)!]?.name}. Pick again.`);
        show(g);
        return;
      }
    }
  }
  const plans: Record<string, Plan> = {};
  if (me.alive) {
    plans[ME] = sanitizePlan(s, me, plan);
    plan.forEach((a, k) => {
      if (a && a.kind !== "idle" && plans[ME][k].kind === "idle") console.log(`(slot ${k + 1}: ${JSON.stringify(a)} wasn't legal, so it became HOLD)`);
    });
  }
  let i = 0;
  for (const m of s.mechs) {
    if (!m.alive || m.id === ME) continue;
    playInstants(s, m.id, (mv) => applyPlanning(s, m.id, mv));
    plans[m.id] = choosePlanWithMoves(s, m.id, { difficulty: g.opts.ai, personality: g.persona[m.id], seed: g.opts.seed * 1000 + s.round * 10 + ++i }, (mv) => applyPlanning(s, m.id, mv));
  }
  const r = resolveRound(s, plans);
  const out: string[] = [`ROUND ${s.round} RESULT`];
  for (const [id, p] of Object.entries(r.plans)) out.push(`  ${id === ME ? "YOU" : id.toUpperCase()} played: ${p.map((a) => fmtAction(a, s)).join(" | ")}`);
  for (const e of r.events) {
    if (e.t === "slot") out.push(`  -- slot ${e.slot + 1}`);
    else if (e.t === "move") for (const m of e.moves) out.push(`    ${m.id} moves ${hx(m.from)} -> ${hx(m.to)}`);
    else if (e.t === "push") {
      for (const m of e.moves) out.push(`    ${m.id} pushed ${hx(m.from)} -> ${hx(m.to)}`);
      for (const m of e.fell) out.push(`    ${m.id} pushed off ${hx(m.from)} -> ${hx(m.to)}`);
    } else if (e.t === "bump") {
      for (const b of e.bumps) out.push(`    crash at ${hx(b.at)}: ${b.ids.join(" and ")}`);
      for (const d of e.damage) out.push(`    ${d.id} takes ${d.amount} from the crash${d.braced ? " (braced)" : ""} -> ${d.hp}`);
    }
    else if (e.t === "hits") for (const h of e.hits) out.push(`    ${h.src} ${CARDS[h.move]?.name ?? h.move} hits ${h.target} for ${h.amount}${h.braced ? " (braced)" : ""}${h.note ? ` [${h.note}]` : ""} -> ${h.hp}`);
    else if (e.t === "elim") for (const x of e.elims) out.push(`    ${x.id} OUT (${x.cause})`);
    else if (e.t === "cull") out.push(`  ring ${e.ring} drops${e.fell.length ? `, taking ${e.fell.join(", ")}` : ""}`);
    else if (e.t === "flag") out.push(`  ring ${e.ring} glows red: it drops at the end of next round`);
    else if (e.t === "end") out.push(`  MATCH OVER: ${e.winner ?? "draw"}`);
  }
  g.s = r.after;
  g.log.push(...out);
  console.log(out.join("\n"));
  console.log("");
  show(g);
}

if (cmd === "new") {
  const pilots = Number(flag("pilots", "2"));
  const ids = [ME, ...["a", "b", "c", "d", "e"].slice(0, pilots - 1)];
  const opts: Save["opts"] = {
    empty: flag("empty", "none") as EmptyRule,
    roundDraw: Number(flag("draw", "1")),
    recal: flag("recal", "both") as RecalRule,
    lurch: flag("lurch", "on") === "on",
    peek: flag("next", "shown") === "shown",
    ai: flag("ai", "veteran") as Difficulty,
    seed: Number(flag("seed", String(Math.floor(Math.random() * 1e6)))),
  };
  const s = newMatch(ids, opts.seed, {}, "cards", { peek: opts.peek, lurch: opts.lurch, empty: opts.empty, roundDraw: opts.roundDraw, recalRule: opts.recal, turn: opts.seed % 997, rails: true });
  const persona = Object.fromEntries(ids.slice(1).map((id, i) => [id, PERSONALITIES[(opts.seed + i) % PERSONALITIES.length]]));
  const g: Save = { s, opts, persona, plans: [], log: [] };
  console.log(rulesText(opts).join("\n"));
  console.log("");
  show(g);
} else if (cmd === "show") show(load());
else if (cmd === "rules") console.log(rulesText(load().opts).join("\n"));
else if (cmd === "play") {
  const g = load();
  const p = g.plans[Number(rest[0])];
  if (!p) throw new Error("no such plan: run show first");
  lockIn(g, p);
} else if (cmd === "custom") {
  const g = load();
  lockIn(g, JSON.parse(rest[0]) as Plan);
} else if (cmd === "recal") {
  const g = load();
  const err = applyPlanning(g.s, ME, { kind: "recal", toss: rest as CardId[] });
  console.log(err ? `Can't: ${err}` : "RECALIBRATED.");
  show(g);
} else console.log("unknown command");
