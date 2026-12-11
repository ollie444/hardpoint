# HARDPOINT

A simultaneous-turn mech arena brawler in pixel art. Two to six pilots plan their moves in secret, then every
order plays out at once on a hex arena that drops away ring by ring. Last mech standing takes the crowd.

Play solo against AI in the browser, online with a room link, or with friends as a Discord Activity.

## Run it

Needs Node 22 or newer.

```bash
npm install
```

```bash
npm run dev
```

This starts the game server on port 8787 and the Vite client on <http://localhost:5173>. **SOLO VS AI** runs
entirely in the browser. **CREATE ROOM** makes a room on the server; share the invite link (`?room=CODE`).

Other scripts:

| Script | What it does |
| --- | --- |
| `npm test` | Rules engine golden tests (vitest) |
| `npm run typecheck` | TypeScript check |
| `npm run build` | Client to `dist/`, server bundle to `dist-server/` |
| `npm start` | Production server: serves `dist/` and the WebSocket rooms on `$PORT` |
| `npm run sim -- 50 4 veteran cards` | AI-vs-AI balance simulation: matches, pilots, difficulty, mode (`cards` or `classic`) |

## How to play

There are two modes; the host picks one in the lobby.

- **Cards** (default): every pilot fights with a **deck** of 8 cards: two each of the four below. Each round you
  draw 4, play one card into each of your **two slots** (or PASS), and the rest of the hand is discarded. The
  discard pile is reshuffled when the draw pile runs out. Your hand is secret; your deck list, discard pile and
  every card you have played are public.
- **Classic**: no deck. Every move is available every round, from a panel of buttons, but the missile fires only
  once per round.

When everyone has locked in (or the timer runs out), the orders are revealed and play out slot by slot. In each
slot, braces go up, then all dashes move together, then all strikes land at once.

| Card | Effect |
| --- | --- |
| DASH | Move 1–2 plates in a straight line. Moves resolve before strikes, so it dodges. |
| SWIPE | Hits the 3 plates in front: 1 damage and a shove 1 plate away. |
| MISSILE | Hits 1 plate 1–2 away for 2 damage. |
| BRACE | This slot: 1 less damage from each hit, and you can't be shoved. |
| PASS | Not a card: does nothing, always available. |

- Every mech has 4 Structure.
- Running into another mech deals 1 damage to both and neither moves.
- A shove off the edge is an instant **ring-out**.
- The outer ring glows red at the end of round 1 and drops at the end of round 2, then one more ring each round.
  The last ring to go drops in two halves over two rounds, and the arena never shrinks below 7 plates.
- If nobody is left standing alone by the end of round 15, the most Structure wins.
- Leave the game alone for 20 seconds and the broadcast switches to its roaming cameras. Any tap or key brings
  you back.

### Controls

**Cards.** Your hand sits along the bottom of the screen, with the draw pile on the left, the discard pile on the right
and your two order slots beside it. Hover a card to lift it and read its full rules.

- Drag a card onto a glowing plate, or click the card and then the plate. A curved arrow shows where it will go.
- Brace needs no plate: drag it up out of your hand, or click it and then click above your hand.
- Right-click or `Esc` puts a held card back. Click a card in a slot to take it back.
- `1`–`4` pick up a card (Brace plays at once), `P` passes, `Backspace` takes back the last card, `Enter` locks in.

**Classic.** Pick a move in the right-hand panel (`1`–`4`), tap a glowing plate, then `Enter` to lock in. `Tab`
switches slot and `Backspace` clears it.

**Pilot info.** Click any mech, or its row in the pilot list, for its info panel: Structure, frame, modules and
passives (stock for now), its whole deck list, hand, draw and discard sizes, and every card it has played this
match. `←`/`→` step through the pilots; `Esc` or a click outside closes it.

## Deploy

The server is one Node process: it serves the built client, the Discord token exchange and the WebSocket rooms.

- **Fly.io:** `fly launch --copy-config` then `fly deploy` (see `fly.toml`).
- **Any Docker host:** `docker build -t hardpoint .` and run it with `PORT` set.

For the Discord Activity, follow [docs/DISCORD_SETUP.md](docs/DISCORD_SETUP.md).

## Project layout

```
src/engine    rules: hex maths, moves, the resolver (pure, deterministic, tested)
src/ai        AI pilots: plan search scored with the real resolver
src/net       protocol and the authoritative Room (used by the server and by solo play)
src/server    Node HTTP + WebSocket server, Discord OAuth exchange
src/client    canvas renderer, juice (shake, hitstop, impact frames), UI, audio
src/vendor    vendored pixelfx effects (MIT)
tools         balance sim, sprite preview, Playwright scripts
```

New moves go in `src/engine/moves.ts` (definition and targeting) and `src/engine/resolve.ts` (effects).

## Licence

Code is MIT (see `LICENSE`). Third-party credits are in `NOTICE.md`.
